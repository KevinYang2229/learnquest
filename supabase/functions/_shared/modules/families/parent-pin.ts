import {
  PARENT_PIN_LOCK_SECONDS,
  PARENT_PIN_MAX_ATTEMPTS,
  setParentPinRequestSchema,
  verifyParentPinRequestSchema,
  type ParentPinStatusResponse,
  type VerifyParentPinResponse,
} from '@learnquest/contracts';
import type { ParentGateway, PinStore } from '../../db/ports';
import { readJson } from '../../http/json';
import { parentFamily, requireRecentSignIn } from './parent-auth';

/**
 * Parent PIN (ADR-035, PRD F03 家長區重新驗證). The family comes from the parent JWT only, so
 * one family can never read, check or set another family's PIN.
 */

/** GET /family/pin */
export async function pinStatus(
  parents: ParentGateway,
  pins: PinStore,
  jwt: string,
  now: Date,
): Promise<ParentPinStatusResponse> {
  const { familyId } = await parentFamily(parents, jwt);
  return pins.status(familyId, now);
}

/**
 * POST /family/pin: the first PIN needs no fresh sign-in. Changing an existing one ("forgot PIN"
 * included) needs a sign-in within RECENT_AUTH_MAX_AGE_SECONDS, then clears any lock.
 */
export async function setPin(
  parents: ParentGateway,
  pins: PinStore,
  jwt: string,
  request: Request,
  now: Date,
): Promise<ParentPinStatusResponse> {
  const { familyId } = await parentFamily(parents, jwt);
  const { pin } = await readJson(request, setParentPinRequestSchema);
  if ((await pins.set(familyId, pin, false)) === 'exists') {
    await requireRecentSignIn(parents, jwt, now);
    await pins.set(familyId, pin, true);
  }
  return { isSet: true, lockedUntil: null };
}

/** POST /family/pin/verify: one entry; the database counts wrong entries and locks. */
export async function verifyPin(
  parents: ParentGateway,
  pins: PinStore,
  jwt: string,
  request: Request,
  now: Date,
): Promise<VerifyParentPinResponse> {
  const { familyId } = await parentFamily(parents, jwt);
  const { pin } = await readJson(request, verifyParentPinRequestSchema);
  return pins.verify(familyId, pin, now, {
    maxAttempts: PARENT_PIN_MAX_ATTEMPTS,
    lockSeconds: PARENT_PIN_LOCK_SECONDS,
  });
}
