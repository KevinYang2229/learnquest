import { z } from 'zod';

/**
 * Parent PIN (ADR-035, PRD F03 家長區重新驗證). After child mode the parent area on this device
 * stays locked until the family PIN is entered. The server keeps only a hash, compares the PIN and
 * counts failures; the lock of the parent area itself is a UI gate in the browser.
 */
export const PARENT_PIN_PATTERN = '^[0-9]{4,6}$';
/** Consecutive wrong PINs before the PIN locks. */
export const PARENT_PIN_MAX_ATTEMPTS = 5;
/** How long the PIN stays locked after too many wrong entries. */
export const PARENT_PIN_LOCK_SECONDS = 900;

export const parentPinSchema = z.string().regex(new RegExp(PARENT_PIN_PATTERN));

// GET /family/pin (parent JWT): whether the family has a PIN and whether it is locked now.
export const parentPinStatusResponseSchema = z.strictObject({
  isSet: z.boolean(),
  /** Set while too many wrong entries keep the PIN locked; null otherwise. */
  lockedUntil: z.iso.datetime().nullable(),
});
export type ParentPinStatusResponse = z.infer<typeof parentPinStatusResponseSchema>;

// POST /family/pin (parent JWT): the first PIN needs no fresh sign-in; changing an existing PIN
// (also "forgot PIN") needs a sign-in within RECENT_AUTH_MAX_AGE_SECONDS.
export const setParentPinRequestSchema = z.strictObject({ pin: parentPinSchema });
export type SetParentPinRequest = z.infer<typeof setParentPinRequestSchema>;

// POST /family/pin/verify (parent JWT): one PIN entry. Wrong entries are counted by the server.
export const verifyParentPinRequestSchema = z.strictObject({ pin: parentPinSchema });
export type VerifyParentPinRequest = z.infer<typeof verifyParentPinRequestSchema>;

export const verifyParentPinResponseSchema = z.discriminatedUnion('outcome', [
  z.strictObject({ outcome: z.literal('ok') }),
  z.strictObject({
    outcome: z.literal('incorrect'),
    remainingAttempts: z.int().min(1).max(PARENT_PIN_MAX_ATTEMPTS),
  }),
  z.strictObject({ outcome: z.literal('locked'), lockedUntil: z.iso.datetime() }),
  z.strictObject({ outcome: z.literal('not_set') }),
]);
export type VerifyParentPinResponse = z.infer<typeof verifyParentPinResponseSchema>;
