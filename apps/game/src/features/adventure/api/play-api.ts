import {
  attemptResponseSchema,
  completeSessionResponseSchema,
  createSessionResponseSchema,
  hintResponseSchema,
  levelListResponseSchema,
  type AttemptRequest,
  type AttemptResponse,
  type CompleteSessionResponse,
  type CreateSessionResponse,
  type HintRequest,
  type HintResponse,
  type LevelListResponse,
} from '@learnopia/contracts';
import type { ApiClient } from '@/services/api/client';
import type { ChildSession } from '../model/child-session';

/** Child-mode API (child token only; scoring, hints and rewards are decided by the server). */
export interface PlayApi {
  levels: () => Promise<LevelListResponse>;
  startSession: (levelId: string) => Promise<CreateSessionResponse>;
  submitAttempt: (sessionId: string, body: AttemptRequest) => Promise<AttemptResponse>;
  requestHint: (sessionId: string, body: HintRequest) => Promise<HintResponse>;
  complete: (sessionId: string) => Promise<CompleteSessionResponse>;
}

export function createPlayApi(client: ApiClient, session: ChildSession): PlayApi {
  const token = session.token;
  const sessionPath = (id: string, action: string) =>
    `/sessions/${encodeURIComponent(id)}/${action}`;
  return {
    levels: () => client.request('GET', '/levels', levelListResponseSchema, { token }),
    startSession: (levelId) =>
      client.request('POST', '/sessions', createSessionResponseSchema, {
        token,
        body: { childId: session.childId, levelId },
      }),
    submitAttempt: (id, body) =>
      client.request('POST', sessionPath(id, 'attempts'), attemptResponseSchema, { token, body }),
    requestHint: (id, body) =>
      client.request('POST', sessionPath(id, 'hints'), hintResponseSchema, { token, body }),
    complete: (id) =>
      client.request('POST', sessionPath(id, 'complete'), completeSessionResponseSchema, {
        token,
      }),
  };
}
