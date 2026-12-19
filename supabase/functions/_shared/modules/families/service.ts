import { childInputSchema, childSessionRequestSchema } from '@learnquest/contracts';
import type { ChildTokens } from '../../auth/child-token';
import type { ParentGateway } from '../../db/ports';
import { HttpError } from '../../http/errors';
import { readJson } from '../../http/json';

async function requireParent(parents: ParentGateway, jwt: string): Promise<void> {
  if (!(await parents.userId(jwt)))
    throw new HttpError('unauthenticated', 'Parent sign-in required');
}

/** POST /children: RLS decides ownership and consent; the API only validates and maps errors. */
export async function createChild(parents: ParentGateway, jwt: string, request: Request) {
  await requireParent(parents, jwt);
  const input = await readJson(request, childInputSchema);
  const result = await parents.createChild(jwt, input);
  if (result === 'no_family' || result === 'consent_required') {
    throw new HttpError('forbidden', 'Parent consent is required before creating a child');
  }
  return result;
}

/** POST /child-sessions: a parent hands a short-lived play token to one of their children. */
export async function issueChildSession(
  parents: ParentGateway,
  tokens: ChildTokens,
  jwt: string,
  request: Request,
) {
  await requireParent(parents, jwt);
  const { childId } = await readJson(request, childSessionRequestSchema);
  const child = await parents.findOwnChild(jwt, childId);
  // Same answer for "not yours" and "does not exist": no cross-family probing.
  if (!child) throw new HttpError('forbidden', 'Child is not part of your family');
  const { token, expiresAt } = await tokens.sign(child);
  return { scopedToken: token, expiresAt: expiresAt.toISOString() };
}
