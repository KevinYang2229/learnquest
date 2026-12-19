import { apiErrorSchema, childReportResponseSchema } from '@learnquest/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '../../app';
import { createChildTokens, type ChildTokens } from '../../auth/child-token';
import { FakeParents, FakeStore } from '../../testing/fakes';
import { FakeAdminStore } from '../../testing/fake-admin';

const SECRET = 'test-signing-key-0123456789abcdef-xyz';
const FAMILY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FAMILY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CHILD_A = 'aaaaaaaa-0000-4000-8000-000000000001';
const CHILD_B = 'bbbbbbbb-0000-4000-8000-000000000002';
const NOW = new Date('2026-12-17T12:00:00.000Z');

// One skill seen in two contexts (task types): distribute and compare.
const level = {
  schemaVersion: 1,
  levelId: 'report-test',
  grade: 3,
  tasks: [
    {
      id: 't1',
      type: 'distribute',
      skill: 'division_equal_groups',
      prompt: '把12顆水果平均放進3個籃子',
      objects: 12,
      targets: 3,
      hints: ['每個籃子要一樣多'],
    },
    {
      id: 't2',
      type: 'compare',
      skill: 'division_equal_groups',
      prompt: '哪一籃比較多？',
      objects: 8,
      targets: 2,
      groups: [3, 5],
      pick: 'more',
      hints: ['一個一個數數看'],
    },
  ],
};
const scoring = {
  levelId: 'report-test',
  rules: { t1: { expectedCounts: [4, 4, 4] }, t2: { expectedIndex: 1 } },
};
const RIGHT = {
  t1: { kind: 'distribute', counts: [4, 4, 4] },
  t2: { kind: 'compare', selectedIndex: 1 },
} as const;
const WRONG = {
  t1: { kind: 'distribute', counts: [5, 4, 3] },
  t2: { kind: 'compare', selectedIndex: 0 },
} as const;

let store: FakeStore;
let tokens: ChildTokens;
let api: (request: Request) => Promise<Response>;
let clock: number;

beforeEach(async () => {
  store = new FakeStore();
  clock = Date.parse('2026-12-10T08:00:00.000Z');
  store.clock = () => new Date(clock);
  const parents = new FakeParents(store);
  parents.users.set('jwt-a', { userId: 'parent-a', familyId: FAMILY_A, consented: true });
  parents.users.set('jwt-b', { userId: 'parent-b', familyId: FAMILY_B, consented: true });
  store.addChild({ childId: CHILD_A, familyId: FAMILY_A, grade: 3 });
  store.addChild({ childId: CHILD_B, familyId: FAMILY_B, grade: 3 });
  store.publish('report-test', {
    versionId: crypto.randomUUID(),
    version: 1,
    publicPayload: level,
    privateScoring: scoring,
  });
  tokens = await createChildTokens(SECRET);
  api = createApi({
    parents,
    store,
    admin: new FakeAdminStore(store),
    tokens,
    allowedOrigins: [],
    now: () => NOW,
  });
});

function call(method: string, path: string, token?: string, body?: unknown) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return api(
    new Request(`https://edge.test/functions/v1/api/v1${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

async function childToken(jwt = 'jwt-a', childId = CHILD_A) {
  const response = await call('POST', '/child-sessions', jwt, { childId });
  return ((await response.json()) as { scopedToken: string }).scopedToken;
}

type Step = { task: 't1' | 't2'; correct: boolean; hint?: boolean };

/**
 * Plays one session through the API (each step is the task's first attempt unless repeated),
 * then leaves it, so the next play starts a new session instead of resuming this one.
 */
async function play(steps: Step[], childId = CHILD_A, jwt = 'jwt-a') {
  const token = await childToken(jwt, childId);
  const created = await call('POST', '/sessions', token, { childId, levelId: 'report-test' });
  const { sessionId } = (await created.json()) as { sessionId: string };
  for (const step of steps) {
    clock += 60_000;
    if (step.hint) {
      const hint = { taskId: step.task, clientEventId: crypto.randomUUID() };
      expect((await call('POST', `/sessions/${sessionId}/hints`, token, hint)).status).toBe(200);
    }
    const body = {
      taskId: step.task,
      clientEventId: crypto.randomUUID(),
      response: (step.correct ? RIGHT : WRONG)[step.task],
    };
    expect((await call('POST', `/sessions/${sessionId}/attempts`, token, body)).status).toBe(200);
  }
  const session = store.sessions.get(sessionId);
  if (session) session.status = 'abandoned';
  return { token, sessionId };
}

async function report(jwt = 'jwt-a', childId = CHILD_A, query = '') {
  const response = await call('GET', `/children/${childId}/report${query}`, jwt);
  expect(response.status).toBe(200);
  return childReportResponseSchema.parse(await response.json());
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(apiErrorSchema.parse(await response.json()).code).toBe(code);
}

describe('GET /children/{id}/report', () => {
  it('reports no data as an empty list, with a 30-day default range', async () => {
    const body = await report();
    expect(body).toEqual({
      childId: CHILD_A,
      from: '2026-11-17T12:00:00.000Z',
      to: NOW.toISOString(),
      practice: { sessionsStarted: 0, levelsCompleted: 0, attempts: 0, hintsUsed: 0 },
      skills: [],
    });
  });

  it('marks fewer than 5 first attempts as insufficient even when all are right', async () => {
    await play([
      { task: 't1', correct: true },
      { task: 't2', correct: true },
    ]);
    await play([
      { task: 't1', correct: true },
      { task: 't2', correct: true },
    ]);
    const [skill] = (await report()).skills;
    expect(skill).toMatchObject({
      skill: 'division_equal_groups',
      status: 'insufficient',
      sample: { size: 4, correct: 4, contexts: 2 },
      firstAttempts: { total: 4, correct: 4, withHints: 0 },
    });
  });

  it('excludes hinted first attempts from mastery but still shows them', async () => {
    await play([
      { task: 't1', correct: true },
      { task: 't2', correct: true },
    ]);
    await play([
      { task: 't1', correct: true },
      { task: 't2', correct: true, hint: true },
    ]);
    await play([{ task: 't1', correct: true }]);
    const body = await report();
    expect(body.skills[0]).toMatchObject({
      status: 'insufficient',
      sample: { size: 4 },
      firstAttempts: { total: 5, correct: 5, withHints: 1 },
    });
    expect(body.practice).toEqual({
      sessionsStarted: 3,
      levelsCompleted: 0,
      attempts: 5,
      hintsUsed: 1,
    });
  });

  it('reaches initial mastery with 4/5 over two contexts; retries never count', async () => {
    await play([
      { task: 't1', correct: false },
      { task: 't1', correct: true }, // retry: practice only
      { task: 't2', correct: true },
    ]);
    await play([
      { task: 't1', correct: true },
      { task: 't2', correct: true },
    ]);
    await play([{ task: 't1', correct: true }]);
    const [skill] = (await report()).skills;
    expect(skill).toMatchObject({
      status: 'initial_mastery',
      sample: { size: 5, correct: 4, contexts: 2 },
      firstAttempts: { total: 5, correct: 4, withHints: 0 },
      retries: 1,
      errorTags: { quantity: 0, relation: 1, operation: 0, unknown: 0 },
    });
  });

  it('3/5 stays practicing', async () => {
    await play([
      { task: 't1', correct: false },
      { task: 't2', correct: false },
    ]);
    await play([
      { task: 't1', correct: true },
      { task: 't2', correct: true },
    ]);
    await play([{ task: 't1', correct: true }]);
    expect((await report()).skills[0]?.status).toBe('practicing');
  });

  it('counts only the requested range but keeps earlier evidence for mastery', async () => {
    await play([
      { task: 't1', correct: true },
      { task: 't2', correct: true },
    ]);
    await play([
      { task: 't1', correct: true },
      { task: 't2', correct: true },
    ]);
    clock = Date.parse('2026-12-15T08:00:00.000Z');
    await play([{ task: 't1', correct: true }]);
    const body = await report('jwt-a', CHILD_A, '?from=2026-12-15T00:00:00.000Z');
    expect(body.practice).toMatchObject({ sessionsStarted: 1, attempts: 1 });
    expect(body.skills[0]).toMatchObject({
      status: 'initial_mastery',
      firstAttempts: { total: 1 },
    });
  });

  it('requires a parent sign-in (a child token is not enough)', async () => {
    await expectError(await call('GET', `/children/${CHILD_A}/report`), 401, 'unauthenticated');
    const token = await childToken();
    await expectError(
      await call('GET', `/children/${CHILD_A}/report`, token),
      401,
      'unauthenticated',
    );
  });

  it('denies another family the same way as a missing or malformed child id', async () => {
    await play([{ task: 't1', correct: true }], CHILD_B, 'jwt-b');
    await expectError(await call('GET', `/children/${CHILD_B}/report`, 'jwt-a'), 403, 'forbidden');
    await expectError(
      await call('GET', `/children/${crypto.randomUUID()}/report`, 'jwt-a'),
      403,
      'forbidden',
    );
    await expectError(await call('GET', '/children/not-a-uuid/report', 'jwt-a'), 403, 'forbidden');
    // Family B's own report is unaffected by A, and A's play never leaks into B's.
    await play([{ task: 't1', correct: false }]);
    const b = await report('jwt-b', CHILD_B);
    expect(b.skills[0]?.firstAttempts).toEqual({ total: 1, correct: 1, withHints: 0 });
  });

  it('rejects bad ranges', async () => {
    for (const query of [
      '?from=yesterday',
      '?from=2026-12-10T00:00:00.000Z&to=2026-12-01T00:00:00.000Z',
      '?from=2025-01-01T00:00:00.000Z&to=2026-12-01T00:00:00.000Z',
      '?extra=1',
    ]) {
      await expectError(
        await call('GET', `/children/${CHILD_A}/report${query}`, 'jwt-a'),
        400,
        'invalid_request',
      );
    }
  });
});
