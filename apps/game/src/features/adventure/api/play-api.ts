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
} from '@learnquest/contracts';
import type { ApiClient } from '@/services/api/client';

/** Who is playing, and how to read the current child token (it is renewed while playing). */
export interface ChildCredentials {
  childId: string;
  token: () => string;
}

/** Child-mode API (child token only; scoring, hints and rewards are decided by the server). */
export interface PlayApi {
  levels: () => Promise<LevelListResponse>;
  startSession: (levelId: string) => Promise<CreateSessionResponse>;
  submitAttempt: (sessionId: string, body: AttemptRequest) => Promise<AttemptResponse>;
  requestHint: (sessionId: string, body: HintRequest) => Promise<HintResponse>;
  complete: (sessionId: string) => Promise<CompleteSessionResponse>;
}

export function createPlayApi(client: ApiClient, child: ChildCredentials): PlayApi {
  const sessionPath = (id: string, action: string) =>
    `/sessions/${encodeURIComponent(id)}/${action}`;
  return {
    levels: () =>
      client.request('GET', '/levels', levelListResponseSchema, { token: child.token() }),
    startSession: (levelId) =>
      client.request('POST', '/sessions', createSessionResponseSchema, {
        token: child.token(),
        body: { childId: child.childId, levelId },
      }),
    submitAttempt: (id, body) =>
      client.request('POST', sessionPath(id, 'attempts'), attemptResponseSchema, {
        token: child.token(),
        body,
      }),
    requestHint: (id, body) =>
      client.request('POST', sessionPath(id, 'hints'), hintResponseSchema, {
        token: child.token(),
        body,
      }),
    complete: (id) =>
      client.request('POST', sessionPath(id, 'complete'), completeSessionResponseSchema, {
        token: child.token(),
      }),
  };
}
