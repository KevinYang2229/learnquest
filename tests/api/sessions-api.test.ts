import {
  CONSENT_POLICY_VERSION,
  apiErrorSchema,
  attemptResponseSchema,
  childReportResponseSchema,
  childSessionResponseSchema,
  completeSessionResponseSchema,
  createSessionResponseSchema,
  hintResponseSchema,
  levelListResponseSchema,
} from '@learnopia/contracts';
import {
  createApi,
  createChildTokens,
  createParentGateway,
  createPlayStore,
} from '@learnopia/edge';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Json } from '../../supabase/types/database';
import { admin, cleanup, createParent, env, type TestParent } from '../rls/support';

const SLUG = `api-pin-${crypto.randomUUID().slice(0, 8)}`;
// T08 tests use their own level so they do not depend on the pinning test's versions.
const REWARD_SLUG = `api-reward-${crypto.randomUUID().slice(0, 8)}`;
const levelV1 = {
  schemaVersion: 1,
  levelId: SLUG,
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
const scoringV1 = { levelId: SLUG, rules: { t1: { expectedCounts: [4, 4, 4] } } };
const levelV2 = {
  ...levelV1,
  tasks: [{ ...levelV1.tasks[0], targets: 2, prompt: '平均放進2個籃子' }],
};
const scoringV2 = { levelId: SLUG, rules: { t1: { expectedCounts: [6, 6] } } };

let api: (request: Request) => Promise<Response>;
let a: TestParent;
let b: TestParent;
let jwtA: string;
let jwtB: string;
let childA: string;
let levelUuid: string;
let rewardLevelUuid: string;
let childB: string;
const versionIds: string[] = [];

async function jwtOf(parent: TestParent): Promise<string> {
  const { data } = await parent.db.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('no parent session');
  return token;
}

function call(method: string, path: string, token: string | undefined, body?: unknown) {
  return api(
    new Request(`https://edge.test/functions/v1/api/v1${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

async function errorCode(response: Response): Promise<string> {
  return apiErrorSchema.parse(await response.json()).code;
}

async function publish(
  version: number,
  publicPayload: NonNullable<Json>,
  privateScoring: NonNullable<Json>,
  level = () => levelUuid,
) {
  const { data, error } = await admin
    .from('level_versions')
    .insert({
      level_id: level(),
      version,
      status: 'published',
      public_payload: publicPayload,
      private_scoring: privateScoring,
      published_at: new Date().toISOString(),
    })
    .select('id')
    .single();
  if (error) throw error;
  versionIds.push(data.id);
  const update = await admin
    .from('levels')
    .update({ current_version_id: data.id })
    .eq('id', level());
  if (update.error) throw update.error;
  return data.id;
}

async function childToken(jwt = jwtA, childId = childA): Promise<string> {
  const response = await call('POST', '/child-sessions', jwt, { childId });
  expect(response.status).toBe(200);
  return childSessionResponseSchema.parse(await response.json()).scopedToken;
}

/** POST /sessions (resumes the unfinished session of the level, if any). */
async function startSession(token: string, levelId = SLUG, childId = childA) {
  const response = await call('POST', '/sessions', token, { childId, levelId });
  expect(response.status).toBe(200);
  return createSessionResponseSchema.parse(await response.json());
}

/** A new session: earlier unfinished sessions of this child are set aside first (test setup). */
async function freshSession(token: string, levelId = SLUG, childId = childA) {
  const { error } = await admin
    .from('sessions')
    .update({ status: 'abandoned' })
    .eq('child_id', childId)
    .eq('status', 'active');
  if (error) throw error;
  const session = await startSession(token, levelId, childId);
  expect(session.resumed).toBe(false);
  return session;
}

const attempt = (counts: number[], clientEventId: string = crypto.randomUUID()) => ({
  taskId: 't1',
  clientEventId,
  response: { kind: 'distribute', counts },
});

beforeAll(async () => {
  api = createApi({
    parents: createParentGateway(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY),
    store: createPlayStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY),
    tokens: await createChildTokens(`api-test-${crypto.randomUUID()}-${crypto.randomUUID()}`),
    allowedOrigins: [],
  });
  a = await createParent('api-a');
  b = await createParent('api-b');
  for (const parent of [a, b]) {
    const { error } = await parent.db.rpc('accept_consent', {
      p_policy_version: CONSENT_POLICY_VERSION,
    });
    if (error) throw error;
  }
  jwtA = await jwtOf(a);
  jwtB = await jwtOf(b);

  const level = await admin
    .from('levels')
    .insert({ slug: SLUG, grade: 3, access_tier: 'free' })
    .select('id')
    .single();
  if (level.error) throw level.error;
  levelUuid = level.data.id;
  await publish(1, levelV1, scoringV1);

  const rewardLevel = await admin
    .from('levels')
    .insert({ slug: REWARD_SLUG, grade: 3, access_tier: 'free' })
    .select('id')
    .single();
  if (rewardLevel.error) throw rewardLevel.error;
  rewardLevelUuid = rewardLevel.data.id;
  await publish(
    1,
    { ...levelV1, levelId: REWARD_SLUG },
    { ...scoringV1, levelId: REWARD_SLUG },
    () => rewardLevelUuid,
  );
});

afterAll(async () => {
  await cleanup(); // users → families → children → sessions → attempts/hints (cascade)
  const levelIds = [levelUuid, rewardLevelUuid].filter(Boolean);
  if (levelIds.length > 0) {
    await admin.from('levels').update({ current_version_id: null }).in('id', levelIds);
    await admin.from('level_versions').delete().in('id', versionIds);
    await admin.from('levels').delete().in('id', levelIds);
  }
});

describe('POST /children through RLS', () => {
  it('creates a child with the parent JWT', async () => {
    const response = await call('POST', '/children', jwtA, { nickname: '小兔', grade: 3 });
    expect(response.status).toBe(200);
    childA = ((await response.json()) as { childId: string }).childId;
    const row = await admin.from('children').select('nickname').eq('id', childA).single();
    expect(row.data).toEqual({ nickname: '小兔' });
    const other = await call('POST', '/children', jwtB, { nickname: '小熊', grade: 3 });
    childB = ((await other.json()) as { childId: string }).childId;
  });

  it('a parent without consent is refused', async () => {
    const c = await createParent('api-no-consent');
    const response = await call('POST', '/children', await jwtOf(c), {
      nickname: '小熊',
      grade: 2,
    });
    expect(response.status).toBe(403);
  });
});

describe('child sessions', () => {
  it('another family cannot get a token for this child', async () => {
    const response = await call('POST', '/child-sessions', jwtB, { childId: childA });
    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('forbidden');
  });

  it('lists the published level for the child grade', async () => {
    const response = await call('GET', '/levels', await childToken());
    const body = levelListResponseSchema.parse(await response.json());
    expect(body.levels).toContainEqual({
      levelId: SLUG,
      grade: 3,
      accessTier: 'free',
      version: 1,
      completed: false,
      stars: 0,
    });
    expect(body.totalStars).toBe(0);
  });
});

describe('attempts: dedupe and pinning (T07 acceptance)', () => {
  it('concurrent resends of one clientEventId store exactly one attempt', async () => {
    const token = await childToken();
    const { sessionId } = await freshSession(token);
    const body = attempt([4, 4, 4]);
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => call('POST', `/sessions/${sessionId}/attempts`, token, body)),
    );
    const results = await Promise.all(
      responses.map(async (r) => attemptResponseSchema.parse(await r.json())),
    );
    expect(new Set(results.map((r) => r.attemptId)).size).toBe(1);
    expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
    const rows = await admin.from('attempts').select('id, is_first').eq('session_id', sessionId);
    expect(rows.data).toHaveLength(1);
    expect(rows.data?.[0]?.is_first).toBe(true);
  });

  it('same clientEventId with another payload is 409', async () => {
    const token = await childToken();
    const { sessionId } = await freshSession(token);
    const id = crypto.randomUUID();
    expect(
      (await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([5, 4, 3], id))).status,
    ).toBe(200);
    const conflict = await call(
      'POST',
      `/sessions/${sessionId}/attempts`,
      token,
      attempt([4, 4, 4], id),
    );
    expect(conflict.status).toBe(409);
    expect(await errorCode(conflict)).toBe('event_conflict');
  });

  it('a running session keeps grading on its version after v2 is published', async () => {
    const token = await childToken();
    const pinned = await freshSession(token);
    expect(pinned.version).toBe(1);

    await publish(2, levelV2, scoringV2);
    const archived = await admin
      .from('level_versions')
      .update({ status: 'archived' })
      .eq('id', pinned.versionId);
    expect(archived.error).toBeNull();

    const ok = await call(
      'POST',
      `/sessions/${pinned.sessionId}/attempts`,
      token,
      attempt([4, 4, 4]),
    );
    expect(attemptResponseSchema.parse(await ok.json()).correct).toBe(true);
    const v2Shape = await call(
      'POST',
      `/sessions/${pinned.sessionId}/attempts`,
      token,
      attempt([6, 6]),
    );
    expect(v2Shape.status).toBe(400);

    const fresh = await freshSession(token);
    expect(fresh.version).toBe(2);
    const v2 = await call('POST', `/sessions/${fresh.sessionId}/attempts`, token, attempt([6, 6]));
    expect(attemptResponseSchema.parse(await v2.json()).correct).toBe(true);
  });

  it('published content cannot be edited in place', async () => {
    const { error } = await admin
      .from('level_versions')
      .update({ private_scoring: { levelId: SLUG, rules: { t1: { expectedCounts: [1, 1, 10] } } } })
      .eq('id', versionIds[0] ?? '');
    expect(error?.code).toBe('55000');
  });
});

describe('hints are recorded by the server', () => {
  it('resends return the same hint and attempts carry the server hint count', async () => {
    const token = await childToken();
    const { sessionId } = await freshSession(token);
    const hint = { taskId: 't1', clientEventId: crypto.randomUUID() };
    const first = hintResponseSchema.parse(
      await (await call('POST', `/sessions/${sessionId}/hints`, token, hint)).json(),
    );
    const again = hintResponseSchema.parse(
      await (await call('POST', `/sessions/${sessionId}/hints`, token, hint)).json(),
    );
    expect(again).toEqual({ ...first, duplicate: true });
    await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([6, 6]));
    const rows = await admin.from('attempts').select('hints').eq('session_id', sessionId);
    expect(rows.data).toEqual([{ hints: 1 }]);
    const events = await admin.from('hint_events').select('hint_index').eq('session_id', sessionId);
    expect(events.data).toEqual([{ hint_index: 0 }]);
  });
});

describe('play data never reaches client roles directly', () => {
  it('a parent JWT cannot read rewards, sessions, attempts, hints or private scoring', async () => {
    for (const table of [
      'reward_ledger',
      'sessions',
      'attempts',
      'hint_events',
      'level_versions',
      'levels',
    ] as const) {
      const { data, error } = await a.db.from(table).select('*').limit(1);
      expect(data ?? [], table).toEqual([]);
      expect(error === null || error.code === '42501', table).toBe(true);
    }
  });
});

describe('completion and rewards (T08 acceptance: replays never pay twice)', () => {
  const complete = (sessionId: string, token: string) =>
    call('POST', `/sessions/${sessionId}/complete`, token);
  const ledger = async () =>
    (await admin.from('reward_ledger').select('session_id, amount, reason').eq('child_id', childA))
      .data ?? [];

  it('refuses to complete before every task has a correct answer', async () => {
    const token = await childToken();
    const { sessionId } = await freshSession(token, REWARD_SLUG);
    await call('POST', `/sessions/${sessionId}/attempts`, token, attempt([5, 4, 3]));
    const response = await complete(sessionId, token);
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('level_incomplete');
    expect(await ledger()).toEqual([]);
  });

  it('resuming returns the same session with its solved tasks and hints', async () => {
    const token = await childToken();
    const first = await freshSession(token, REWARD_SLUG);
    await call('POST', `/sessions/${first.sessionId}/hints`, token, {
      taskId: 't1',
      clientEventId: crypto.randomUUID(),
    });
    await call('POST', `/sessions/${first.sessionId}/attempts`, token, attempt([4, 4, 4]));
    const again = await startSession(token, REWARD_SLUG);
    expect(again).toMatchObject({
      sessionId: first.sessionId,
      resumed: true,
      progress: { solvedTaskIds: ['t1'], hintsUsed: { t1: 1 } },
    });
  });

  it('concurrent completions pay once; a retry returns the original result', async () => {
    const token = await childToken();
    const { sessionId } = await startSession(token, REWARD_SLUG); // the solved, resumed session
    const results = await Promise.all(
      Array.from({ length: 5 }, async () =>
        completeSessionResponseSchema.parse(await (await complete(sessionId, token)).json()),
      ),
    );
    expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
    expect(results.every((r) => r.firstCompletion && r.starsAwarded === 10)).toBe(true);
    expect(await ledger()).toEqual([
      { session_id: sessionId, amount: 10, reason: 'first_completion' },
    ]);
    const session = await admin.from('sessions').select('status').eq('id', sessionId).single();
    expect(session.data?.status).toBe('completed');
  });

  it('a replay completes again without a second reward', async () => {
    const token = await childToken();
    const replay = await startSession(token, REWARD_SLUG);
    expect(replay.resumed).toBe(false); // the completed session is not resumed
    await call('POST', `/sessions/${replay.sessionId}/attempts`, token, attempt([4, 4, 4]));
    const result = completeSessionResponseSchema.parse(
      await (await complete(replay.sessionId, token)).json(),
    );
    expect(result).toEqual({
      firstCompletion: false,
      starsAwarded: 0,
      totalStars: 10,
      duplicate: false,
    });
    expect(await ledger()).toHaveLength(1);

    const map = levelListResponseSchema.parse(await (await call('GET', '/levels', token)).json());
    expect(map.levels).toContainEqual(
      expect.objectContaining({ levelId: REWARD_SLUG, completed: true, stars: 10 }),
    );
    expect(map.totalStars).toBe(10);
  });

  it('concurrent starts create a single active session (unique index)', async () => {
    const token = await childToken();
    const sessions = await Promise.all(
      Array.from({ length: 4 }, () => startSession(token, REWARD_SLUG)),
    );
    expect(new Set(sessions.map((x) => x.sessionId)).size).toBe(1);
    const active = await admin
      .from('sessions')
      .select('id')
      .eq('child_id', childA)
      .eq('level_id', rewardLevelUuid)
      .eq('status', 'active');
    expect(active.data).toHaveLength(1);
  });

  it('another family cannot complete the session; its child has no stars', async () => {
    const tokenA = await childToken();
    const { sessionId } = await startSession(tokenA, REWARD_SLUG);
    const tokenB = await childToken(jwtB, childB);
    const response = await complete(sessionId, tokenB);
    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('forbidden');
    const mapB = levelListResponseSchema.parse(await (await call('GET', '/levels', tokenB)).json());
    expect(mapB.totalStars).toBe(0);
  });

  it('client roles cannot call complete_session directly', async () => {
    const { error } = await a.db.rpc('complete_session', {
      p_session_id: crypto.randomUUID(),
      p_reward: 1000,
    });
    expect(error).not.toBeNull();
  });
});

describe('parent report (T09: insufficient data shown, hints excluded, ownership enforced)', () => {
  async function report(jwt: string, childId: string, query = '') {
    const response = await call('GET', `/children/${childId}/report${query}`, jwt);
    expect(response.status).toBe(200);
    return childReportResponseSchema.parse(await response.json());
  }

  /** What the database holds for the child: the report must agree with it. */
  async function firstAttemptsInDb(childId: string) {
    const { data, error } = await admin
      .from('attempts')
      .select('correct, hints, is_first, sessions!inner(child_id)')
      .eq('sessions.child_id', childId);
    if (error) throw error;
    const first = data.filter((row) => row.is_first);
    return {
      all: data.length,
      total: first.length,
      correct: first.filter((row) => row.correct).length,
      withHints: first.filter((row) => row.hints > 0).length,
      evidence: first.filter((row) => row.hints === 0).length,
    };
  }

  it('matches the stored first attempts and keeps hinted ones out of the sample', async () => {
    const body = await report(jwtA, childA);
    const db = await firstAttemptsInDb(childA);
    expect(db.withHints).toBeGreaterThan(0); // earlier tests used hints before answering
    expect(body.childId).toBe(childA);
    expect(body.practice.attempts).toBe(db.all);
    expect(body.skills).toHaveLength(1);
    const [skill] = body.skills;
    expect(skill?.skill).toBe('division_equal_groups');
    expect(skill?.firstAttempts).toEqual({
      total: db.total,
      correct: db.correct,
      withHints: db.withHints,
    });
    expect(skill?.retries).toBe(db.all - db.total);
    expect(skill?.sample.size).toBe(Math.min(5, db.evidence));
    // Every task of this suite is a distribute task: one context, so never mastered.
    expect(skill?.status).toBe(db.evidence < 5 ? 'insufficient' : 'practicing');
  });

  it('a range before any play has no data', async () => {
    const body = await report(
      jwtA,
      childA,
      '?from=2026-01-01T00:00:00.000Z&to=2026-01-31T00:00:00.000Z',
    );
    expect(body.skills).toEqual([]);
    expect(body.practice).toEqual({
      sessionsStarted: 0,
      levelsCompleted: 0,
      attempts: 0,
      hintsUsed: 0,
    });
  });

  it('another family, an unknown id and a child token are all refused', async () => {
    const other = await call('GET', `/children/${childA}/report`, jwtB);
    expect(other.status).toBe(403);
    expect(await errorCode(other)).toBe('forbidden');
    const unknown = await call('GET', `/children/${crypto.randomUUID()}/report`, jwtB);
    expect(unknown.status).toBe(403);
    const childOnly = await call('GET', `/children/${childA}/report`, await childToken());
    expect(childOnly.status).toBe(401);
  });

  it("family B's report holds only its own child's play", async () => {
    const body = await report(jwtB, childB);
    const db = await firstAttemptsInDb(childB);
    expect(body.practice.attempts).toBe(db.all);
    expect(body.skills.reduce((sum, s) => sum + s.firstAttempts.total, 0)).toBe(db.total);
  });
});
