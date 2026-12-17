import {
  CONSENT_POLICY_VERSION,
  apiErrorSchema,
  attemptResponseSchema,
  childSessionResponseSchema,
  createSessionResponseSchema,
  hintResponseSchema,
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
) {
  const { data, error } = await admin
    .from('level_versions')
    .insert({
      level_id: levelUuid,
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
    .eq('id', levelUuid);
  if (update.error) throw update.error;
  return data.id;
}

async function childToken(jwt = jwtA, childId = childA): Promise<string> {
  const response = await call('POST', '/child-sessions', jwt, { childId });
  expect(response.status).toBe(200);
  return childSessionResponseSchema.parse(await response.json()).scopedToken;
}

async function startSession(token: string) {
  const response = await call('POST', '/sessions', token, { childId: childA, levelId: SLUG });
  expect(response.status).toBe(200);
  return createSessionResponseSchema.parse(await response.json());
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
});

afterAll(async () => {
  await cleanup(); // users → families → children → sessions → attempts/hints (cascade)
  if (levelUuid) {
    await admin.from('levels').update({ current_version_id: null }).eq('id', levelUuid);
    await admin.from('level_versions').delete().in('id', versionIds);
    await admin.from('levels').delete().eq('id', levelUuid);
  }
});

describe('POST /children through RLS', () => {
  it('creates a child with the parent JWT', async () => {
    const response = await call('POST', '/children', jwtA, { nickname: '小兔', grade: 3 });
    expect(response.status).toBe(200);
    childA = ((await response.json()) as { childId: string }).childId;
    const row = await admin.from('children').select('nickname').eq('id', childA).single();
    expect(row.data).toEqual({ nickname: '小兔' });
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
    const body = (await response.json()) as { levels: { levelId: string; version: number }[] };
    expect(body.levels).toContainEqual({ levelId: SLUG, grade: 3, accessTier: 'free', version: 1 });
  });
});

describe('attempts: dedupe and pinning (T07 acceptance)', () => {
  it('concurrent resends of one clientEventId store exactly one attempt', async () => {
    const token = await childToken();
    const { sessionId } = await startSession(token);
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
    const { sessionId } = await startSession(token);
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
    const pinned = await startSession(token);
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

    const fresh = await startSession(token);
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
    const { sessionId } = await startSession(token);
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
  it('a parent JWT cannot read sessions, attempts, hints or private scoring', async () => {
    for (const table of [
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
