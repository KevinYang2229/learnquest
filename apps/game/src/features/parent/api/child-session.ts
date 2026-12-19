import { childSessionResponseSchema, type ChildSessionResponse } from '@learnquest/contracts';
import type { ApiClient } from '@/services/api/client';

/** POST /child-sessions with the parent's JWT → a short-lived child token (15 minutes). */
export function issueChildSession(
  client: ApiClient,
  parentToken: string,
  childId: string,
): Promise<ChildSessionResponse> {
  return client.request('POST', '/child-sessions', childSessionResponseSchema, {
    token: parentToken,
    body: { childId },
  });
}
