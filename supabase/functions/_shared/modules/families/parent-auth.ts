import { RECENT_AUTH_MAX_AGE_SECONDS } from '@learnquest/contracts';
import type { ParentGateway } from '../../db/ports';
import { HttpError } from '../../http/errors';

/** The signed-in parent and their family (created by consent); errors map to 401 / 403. */
export async function parentFamily(
  parents: ParentGateway,
  jwt: string,
): Promise<{ userId: string; familyId: string }> {
  const userId = await parents.userId(jwt);
  if (!userId) throw new HttpError('unauthenticated', 'Parent sign-in required');
  const familyId = await parents.familyOf(jwt);
  if (!familyId) throw new HttpError('forbidden', 'Parent consent is required first');
  return { userId, familyId };
}

/** 家長重新驗證: the action needs a sign-in within RECENT_AUTH_MAX_AGE_SECONDS. */
export async function requireRecentSignIn(
  parents: ParentGateway,
  jwt: string,
  now: Date,
): Promise<void> {
  const signedInAt = await parents.authenticatedAt(jwt);
  if (!signedInAt) throw new HttpError('unauthenticated', 'Parent sign-in required');
  if (now.getTime() - signedInAt.getTime() > RECENT_AUTH_MAX_AGE_SECONDS * 1000) {
    throw new HttpError('reauth_required', 'Sign in again to confirm it is you');
  }
}
