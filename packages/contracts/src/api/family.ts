import { z } from 'zod';

/**
 * Consent policy version in force. Must equal private.current_policy_version() in
 * supabase/migrations (verified by tests/rls). Draft text pending legal review (SECURITY-PRIVACY).
 */
export const CONSENT_POLICY_VERSION = 'draft-2026-12-17' as const;

/**
 * Nickname rules shared with the DB check constraint: already trimmed, 1–12 characters, and
 * shaped to discourage identifying data (no e-mail addresses, no long digit runs like phone
 * numbers). Children never need an e-mail (F02).
 */
export const NICKNAME_PATTERN = '^(?!\\s)(?!.*\\s$)(?!.*@)(?!.*[0-9]{6})';
export const NICKNAME_MAX_LENGTH = 12;

export const childGradeSchema = z.union([z.literal(2), z.literal(3)]);
export type ChildGrade = z.infer<typeof childGradeSchema>;

/** Request body of POST /children (OpenAPI components.schemas.ChildInput). */
export const childInputSchema = z
  .object({
    nickname: z.string().min(1).max(NICKNAME_MAX_LENGTH).regex(new RegExp(NICKNAME_PATTERN, 'u')),
    grade: childGradeSchema,
  })
  .strict();
export type ChildInput = z.infer<typeof childInputSchema>;

/** A child profile as returned to the parent (public fields only). */
export const childProfileSchema = z.object({
  id: z.uuid(),
  nickname: z.string(),
  grade: childGradeSchema,
  avatarId: z.string().nullable(),
});
export type ChildProfile = z.infer<typeof childProfileSchema>;
