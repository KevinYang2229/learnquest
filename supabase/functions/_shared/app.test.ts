import {
  apiErrorSchema,
  attemptResponseSchema,
  createSessionResponseSchema,
} from '@learnopia/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApi } from './app';
import { createChildTokens, type ChildTokens } from './auth/child-token';
import { FakeParents, FakeStore } from './testing/fakes';

const SECRET = 'test-signing-key-0123456789abcdef-xyz';
const FAMILY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FAMILY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CHILD_A = 'aaaaaaaa-0000-4000-8000-000000000001';
const CHILD_B = 'bbbbbbbb-0000-4000-8000-000000000002';
const ORIGIN = 'http://localhost:5273';

const levelV1 = {
  schemaVersion: 1,
  levelId: 'pin-test',
  grade: 3,
  tasks: [
    {
      id: 't1',
      type: 'distribute',
      skill: 'division_equal_groups',
      prompt: '把12顆水果平均放進3個籃子',
      objects: 12,
      targets: 3,
      hints: ['每個籃子要一樣多', '12 分成 3 份'],
    },
  ],
};
const scoringV1 = { levelId: 'pin-test', rules: { t1: { expectedCounts: [4, 4, 4] } } };
// v2 changes the task to 2 baskets: a session pinned to v1 must keep grading on v1.
const levelV2 = {
  ...levelV1,
  tasks: [{ ...levelV1.tasks[0], prompt: '把12顆水果平均放進2個籃子', targets: 2 }],
};
const scoringV2 = { levelId: 'pin-test', rules: { t1: { expectedCounts: [6, 6] } } };

let store: FakeStore;
let tokens: ChildTokens;
let api: (request: Request) => Promise<Response>;

beforeEach(async () => {
  store = new FakeStore();
  const parents = new FakeParents(store);
  parents.users.set('jwt-a', { userId: 'parent-a', familyId: FAMILY_A, consented: true });
  parents.users.set('jwt-b', { userId: 'parent-b', familyId: FAMILY_B, consented: true });
  parents.users.set('jwt-new', { userId: 'parent-new', familyId: null, consented: false });
  store.addChild({ childId: CHILD_A, familyId: FAMILY_A, grade: 3 });
  store.addChild({ childId: CHILD_B, familyId: FAMILY_B, grade: 3 });
  store.publish('pin-test', {
    versionId: crypto.randomUUID(),
    version: 1,
    publicPayload: levelV1,
    privateScoring: scoringV1,
  });
  tokens = await createChildTokens(SECRET);
  api = createApi({ parents, store, tokens, allowedOrigins: [ORIGIN] });
});

function call(method: string, path: string, token?: string, body?: unknown, origin?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (origin) headers.Origin = origin;
  return api(
    new Request(`https://edge.test/functions/v1/api/v1${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

async function json(response: Response): Promise<unknown> {
  return (await response.json()) as unknown;
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const body = apiErrorSchema.parse(await json(response));
  expect(body.code).toBe(code);
  expect(body.requestId).toBe(response.headers.get('X-Request-Id'));
}

async function childToken(jwt = 'jwt-a', childId = CHILD_A): Promise<string> {
  const response = await call('POST', '/child-sessions', jwt, { childId });
  expect(response.status).toBe(200);
  return ((await json(response)) as { scopedToken: string }).scopedToken;
}

async function startSession(token: string, childId = CHILD_A): Promise<string> {
  const response = await call('POST', '/sessions', token, { childId, levelId: 'pin-test' });
  expect(response.status).toBe(200);
  return createSessionResponseSchema.parse(await json(response)).sessionId;
}

const attempt = (counts: number[], clientEventId: string = crypto.randomUUID()) => ({
  taskId: 't1',
  clientEventId,
  response: { kind: 'distribute', counts },
});

describe('child sessions (parent → child token)', () => {
  it('rejects missing or unknown parent tokens', async () => {
    await expectError(
      await call('POST', '/child-sessions', undefined, { childId: CHILD_A }),
      401,
      'unauthenticated',
    );
    await expectError(
      await call('POST', '/child-sessions', 'jwt-x', { childId: CHILD_A }),
      401,
      'unauthenticated',
    );
  });

  it('a parent cannot get a token for another family’s child', async () => {
    await expectError(
      await call('POST', '/child-sessions', 'jwt-b', { childId: CHILD_A }),
      403,
      'forbidden',
    );
  });

  it('a child token is not accepted as a parent token', async () => {
    const token = await childToken();
    await expectError(
      await call('POST', '/child-sessions', token, { childId: CHILD_A }),
      401,
      'unauthenticated',
    );
  });
});

describe('POST /children', () => {
  it('creates a child for a consented parent and refuses without consent', async () => {
    const ok = await call('POST', '/children', 'jwt-a', { nickname: '小鹿', grade: 2 });
    expect(ok.status).toBe(200);
    await expectError(
      await call('POST', '/children', 'jwt-new', { nickname: '小鹿', grade: 2 }),
      403,
      'forbidden',
    );
    await expectError(
      await call('POST', '/children', 'jwt-a', {
        nickname: '小鹿',
        grade: 2,
        birthday: '2018-01-01',
      }),
      400,
      'invalid_request',
    );
  });
});

describe('levels and sessions', () => {
  it('lists published levels for the child’s grade', async () => {
    const response = await call('GET', '/levels', await childToken());
    expect(await json(response)).toEqual({
      levels: [{ levelId: 'pin-test', grade: 3, accessTier: 'free', version: 1 }],
    });
  });

  it('returns the public payload only, never the private scoring', async () => {
    const response = await call('POST', '/sessions', await childToken(), {
      childId: CHILD_A,
      levelId: 'pin-test',
    });
    const text = await response.text();
    expect(text).not.toContain('expectedCounts');
    expect(createSessionResponseSchema.parse(JSON.parse(text)).version).toBe(1);
  });

  it('a token for one child cannot start a session for another child', async () => {
    const response = await call('POST', '/sessions', await childToken(), {
      childId: CHILD_B,
      levelId: 'pin-test',
    });
    await expectError(response, 403, 'forbidden');
  });

  it('premium levels stay locked until billing exists; unknown levels are 404', async () => {
    store.publish(
      'premium-1',
      {
        versionId: crypto.randomUUID(),
        version: 1,
        publicPayload: { ...levelV1, levelId: 'premium-1' },
        privateScoring: { ...scoringV1, levelId: 'premium-1' },
      },
      { accessTier: 'premium' },
    );
    const token = await childToken();
    await expectError(
      await call('POST', '/sessions', token, { childId: CHILD_A, levelId: 'premium-1' }),
      403,
      'entitlement_required',
    );
    await expectError(
      await call('POST', '/sessions', token, { childId: CHILD_A, levelId: 'nope' }),
      404,
      'not_found',
    );
  });

  it('expired or forged child tokens are 401', async () => {
    const expired = await (
      await createChildTokens(SECRET, () => Date.now() - 16 * 60_000)
    ).sign({ childId: CHILD_A, familyId: FAMILY_A });
    await expectError(await call('GET', '/levels', expired.token), 401, 'unauthenticated');
    const forged = await (
      await createChildTokens(`${SECRET}-forged`)
    ).sign({ childId: CHILD_A, familyId: FAMILY_A });
    await expectError(await call('GET', '/levels', forged.token), 401, 'unauthenticated');
  });
});

describe('attempts', () => {
  it('grades on the server and returns no answer key', async () => {
    const token = await childToken();
    const sessionId = await startSession(token);
    const wrong = attemptResponseSchema.parse(
      await json(await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([5, 4, 3]))),
    );
    expect(wrong).toMatchObject({ correct: false, feedbackCode: 'relation', duplicate: false });
    const right = attemptResponseSchema.parse(
      await json(await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([4, 4, 4]))),
    );
    expect(right).toMatchObject({ correct: true, feedbackCode: 'correct' });
    expect(store.attempts.map((a) => a.isFirst)).toEqual([true, false]);
  });

  it('a resent clientEventId returns the original result and is stored once', async () => {
    const token = await childToken();
    const sessionId = await startSession(token);
    const body = attempt([4, 4, 4]);
    const first = attemptResponseSchema.parse(
      await json(await call('POST', `/sessions/${sessionId}/attempts`, token, body)),
    );
    // Same payload with different key order is still the same event.
    const resent = {
      clientEventId: body.clientEventId,
      response: { counts: [4, 4, 4], kind: 'distribute' },
      taskId: 't1',
    };
    const second = attemptResponseSchema.parse(
      await json(await call('POST', `/sessions/${sessionId}/attempts`, token, resent)),
    );
    expect(second).toEqual({ ...first, duplicate: true });
    expect(store.attempts).toHaveLength(1);
  });

  it('reusing a clientEventId with another payload is 409 and changes nothing', async () => {
    const token = await childToken();
    const sessionId = await startSession(token);
    const id = crypto.randomUUID();
    await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([4, 4, 4], id));
    await expectError(
      await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([6, 3, 3], id)),
      409,
      'event_conflict',
    );
    expect(store.attempts).toHaveLength(1);
  });

  it('malformed or out-of-range answers are 400 and never stored', async () => {
    const token = await childToken();
    const sessionId = await startSession(token);
    await expectError(
      await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([4, 4])),
      400,
      'invalid_request',
    );
    await expectError(
      await call('POST', `/sessions/${sessionId}/attempts`, token, {
        ...attempt([4, 4, 4]),
        correct: true,
      }),
      400,
      'invalid_request',
    );
    await expectError(
      await call('POST', `/sessions/${sessionId}/attempts`, token, {
        ...attempt([4, 4, 4]),
        taskId: 'nope',
      }),
      400,
      'invalid_request',
    );
    expect(store.attempts).toHaveLength(0);
  });

  it('another child cannot answer in this session', async () => {
    const sessionId = await startSession(await childToken());
    const other = await childToken('jwt-b', CHILD_B);
    await expectError(
      await call('POST', `/sessions/${sessionId}/attempts`, other, attempt([4, 4, 4])),
      403,
      'forbidden',
    );
  });

  it('a session stays pinned to its version after a new version is published', async () => {
    const token = await childToken();
    const sessionId = await startSession(token);
    store.publish('pin-test', {
      versionId: crypto.randomUUID(),
      version: 2,
      publicPayload: levelV2,
      privateScoring: scoringV2,
    });

    const pinned = attemptResponseSchema.parse(
      await json(await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([4, 4, 4]))),
    );
    expect(pinned.correct).toBe(true);
    await expectError(
      await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([6, 6])),
      400,
      'invalid_request',
    );

    const fresh = await call('POST', '/sessions', token, { childId: CHILD_A, levelId: 'pin-test' });
    expect(createSessionResponseSchema.parse(await json(fresh)).version).toBe(2);
  });

  it('closed sessions refuse new attempts but still replay old ones', async () => {
    const token = await childToken();
    const sessionId = await startSession(token);
    const body = attempt([4, 4, 4]);
    await call('POST', `/sessions/${sessionId}/attempts`, token, body);
    const session = store.sessions.get(sessionId);
    if (session) session.status = 'completed';
    expect((await call('POST', `/sessions/${sessionId}/attempts`, token, body)).status).toBe(200);
    await expectError(
      await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([4, 4, 4])),
      409,
      'session_closed',
    );
  });

  it('records the server-side hint count with the attempt', async () => {
    const token = await childToken();
    const sessionId = await startSession(token);
    const hint = { taskId: 't1', clientEventId: crypto.randomUUID() };
    await call('POST', `/sessions/${sessionId}/hints`, token, hint);
    await call('POST', `/sessions/${sessionId}/hints`, token, hint);
    await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([4, 4, 4]));
    expect(store.attempts[0]?.hints).toBe(1);
  });
});

describe('hints', () => {
  it('gives hints in order, replays resends and stops at the last one', async () => {
    const token = await childToken();
    const sessionId = await startSession(token);
    const first = { taskId: 't1', clientEventId: crypto.randomUUID() };
    const r1 = await json(await call('POST', `/sessions/${sessionId}/hints`, token, first));
    expect(r1).toEqual({ hint: '每個籃子要一樣多', index: 0, remaining: 1, duplicate: false });
    expect(await json(await call('POST', `/sessions/${sessionId}/hints`, token, first))).toEqual({
      ...(r1 as object),
      duplicate: true,
    });
    const r2 = await json(
      await call('POST', `/sessions/${sessionId}/hints`, token, {
        taskId: 't1',
        clientEventId: crypto.randomUUID(),
      }),
    );
    expect(r2).toMatchObject({ index: 1, remaining: 0 });
    await expectError(
      await call('POST', `/sessions/${sessionId}/hints`, token, {
        taskId: 't1',
        clientEventId: crypto.randomUUID(),
      }),
      409,
      'no_more_hints',
    );
  });

  it('a hint clientEventId cannot be reused for another task', async () => {
    const token = await childToken();
    const sessionId = await startSession(token);
    const id = crypto.randomUUID();
    await call('POST', `/sessions/${sessionId}/hints`, token, { taskId: 't1', clientEventId: id });
    await expectError(
      await call('POST', `/sessions/${sessionId}/hints`, token, {
        taskId: 't2',
        clientEventId: id,
      }),
      409,
      'event_conflict',
    );
  });
});

describe('HTTP surface', () => {
  it('unknown routes and malformed session ids are 404 with the error contract', async () => {
    await expectError(await call('GET', '/nope'), 404, 'not_found');
    await expectError(
      await call('POST', '/sessions/not-a-uuid/attempts', 'x', {}),
      404,
      'not_found',
    );
  });

  it('invalid JSON is 400', async () => {
    const response = await api(
      new Request('https://edge.test/functions/v1/api/v1/children', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-a' },
        body: '{nope',
      }),
    );
    await expectError(response, 400, 'invalid_request');
  });

  it('CORS headers only for allow-listed origins', async () => {
    const allowed = await call('OPTIONS', '/levels', undefined, undefined, ORIGIN);
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    const denied = await call('OPTIONS', '/levels', undefined, undefined, 'https://evil.example');
    expect(denied.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('a broken stored version is a content error, not the child’s fault', async () => {
    store.publish('broken', {
      versionId: crypto.randomUUID(),
      version: 1,
      publicPayload: { ...levelV1, levelId: 'broken' },
      privateScoring: { levelId: 'broken', rules: {} },
    });
    const response = await call('POST', '/sessions', await childToken(), {
      childId: CHILD_A,
      levelId: 'broken',
    });
    await expectError(response, 500, 'content_error');
  });
});
