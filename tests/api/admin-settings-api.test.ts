import {
  CONSENT_POLICY_VERSION,
  adminLevelSummarySchema,
  apiErrorSchema,
  childSessionResponseSchema,
  createChildResponseSchema,
  levelListResponseSchema,
} from '@learnquest/contracts';
import {
  createAdminStore,
  createApi,
  createChildTokens,
  createParentGateway,
  createPlayStore,
} from '@learnquest/edge';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, anonClient, cleanup, createParent, env, type TestParent } from '../rls/support';
import { deleteLevels, grantStaff, publishVersion, type Reviewers } from '../support/content-admin';

// Level settings (ADR-036) against the DEV database: the access tier reaches the game map at once;
// reviewed content never moves to another grade (function and trigger); editors only.
const tag = crypto.randomUUID().slice(0, 8);
const content = (slug: string, grade: 2 | 3 = 3) => ({
  schemaVersion: 1,
  levelId: slug,
  grade,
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
  ],
});
const scoring = (slug: string) => ({ levelId: slug, rules: { t1: { expectedCounts: [4, 4, 4] } } });

let api: (request: Request) => Promise<Response>;
let staff: Reviewers;
let editorJwt: string;
let reviewerJwt: string;
let parent: TestParent;
let parentJwt: string;
let childId: string;
const levelIds: string[] = [];

async function jwtOf(p: TestParent): Promise<string> {
  const { data } = await p.db.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('no session');
  return token;
}

function call(method: string, path: string, token?: string, body?: unknown) {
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

async function errorCode(response: Response) {
  return apiErrorSchema.parse(await response.json()).code;
}

async function newLevel(name: string, grade: 2 | 3 = 3): Promise<{ id: string; slug: string }> {
  const slug = `api-settings-${name}-${tag}`;
  const { data, error } = await admin.rpc('admin_create_level', {
    p_actor: staff.authorId,
    p_slug: slug,
    p_grade: grade,
    p_access_tier: 'free',
  });
  if (error) throw error;
  const id = data[0]?.level_id;
  if (!id) throw new Error('no level');
  levelIds.push(id);
  return { id, slug };
}

async function mapEntry(slug: string) {
  const issued = await call('POST', '/child-sessions', parentJwt, { childId });
  const { scopedToken } = childSessionResponseSchema.parse(await issued.json());
  const map = levelListResponseSchema.parse(
    await (await call('GET', '/levels', scopedToken)).json(),
  );
  return map.levels.find((l) => l.levelId === slug);
}

beforeAll(async () => {
  api = createApi({
    parents: createParentGateway(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY),
    store: createPlayStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY),
    admin: createAdminStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY),
    tokens: await createChildTokens(`api-test-${crypto.randomUUID()}-${crypto.randomUUID()}`),
    allowedOrigins: [],
  });
  const editor = await createParent('settings-editor');
  const reviewer = await createParent('settings-reviewer');
  staff = { authorId: editor.userId, reviewerId: reviewer.userId };
  await grantStaff(admin, staff);
  editorJwt = await jwtOf(editor);
  reviewerJwt = await jwtOf(reviewer);

  parent = await createParent('settings-parent');
  const consent = await parent.db.rpc('accept_consent', {
    p_policy_version: CONSENT_POLICY_VERSION,
  });
  if (consent.error) throw consent.error;
  parentJwt = await jwtOf(parent);
  const child = await call('POST', '/children', parentJwt, { nickname: '小兔', grade: 3 });
  childId = createChildResponseSchema.parse(await child.json()).childId;
});

afterAll(async () => {
  await deleteLevels(admin, levelIds);
  await cleanup();
});

describe('level settings (ADR-036, DEV database)', () => {
  it('moving a live level behind the subscription locks it on the map at once', async () => {
    const level = await newLevel('tier');
    await publishVersion(admin, staff, level.id, content(level.slug), scoring(level.slug));
    expect(await mapEntry(level.slug)).toMatchObject({ accessTier: 'free', locked: false });

    const response = await call('POST', `/admin/levels/${level.id}/settings`, editorJwt, {
      grade: 3,
      accessTier: 'premium',
    });
    expect(response.status, await response.clone().text()).toBe(200);
    expect(adminLevelSummarySchema.parse(await response.json())).toMatchObject({
      accessTier: 'premium',
      publishedVersion: 1,
    });
    expect(await mapEntry(level.slug)).toMatchObject({ accessTier: 'premium', locked: true });

    const audit = await admin
      .from('audit_logs')
      .select('actor_id, action, detail')
      .eq('target_id', level.id)
      .eq('action', 'settings_changed');
    expect(audit.data).toEqual([
      {
        actor_id: staff.authorId,
        action: 'settings_changed',
        detail: { from: { grade: 3, accessTier: 'free' }, to: { grade: 3, accessTier: 'premium' } },
      },
    ]);
  });

  it('reviewed content never moves to another grade: API, function and trigger refuse', async () => {
    const level = await newLevel('locked');
    await publishVersion(admin, staff, level.id, content(level.slug), scoring(level.slug));
    const response = await call('POST', `/admin/levels/${level.id}/settings`, editorJwt, {
      grade: 2,
      accessTier: 'free',
    });
    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe('invalid_transition');

    // Even the service role cannot change the grade behind the function's back.
    const direct = await admin.from('levels').update({ grade: 2 }).eq('id', level.id);
    expect(direct.error?.message).toContain('level_grade_locked');
    const row = await admin.from('levels').select('grade').eq('id', level.id).single();
    expect(row.data?.grade).toBe(3);
  });

  it('with drafts only, the grade changes and the drafts follow it', async () => {
    const level = await newLevel('drafts');
    const draft = await admin.rpc('admin_save_draft', {
      p_actor: staff.authorId,
      p_level_id: level.id,
      p_public: content(level.slug),
      p_scoring: scoring(level.slug),
    });
    if (draft.error) throw draft.error;
    const response = await call('POST', `/admin/levels/${level.id}/settings`, editorJwt, {
      grade: 2,
      accessTier: 'free',
    });
    expect(response.status, await response.clone().text()).toBe(200);
    const versions = await admin
      .from('level_versions')
      .select('public_payload')
      .eq('level_id', level.id);
    expect(versions.data?.map((v) => (v.public_payload as { grade: number }).grade)).toEqual([2]);
  });

  it('only editors; client roles cannot call the function', async () => {
    const level = await newLevel('roles');
    const body = { grade: 3, accessTier: 'premium' };
    for (const jwt of [reviewerJwt, parentJwt]) {
      const response = await call('POST', `/admin/levels/${level.id}/settings`, jwt, body);
      expect(response.status).toBe(403);
      expect(await errorCode(response)).toBe('forbidden');
    }
    const args = {
      p_actor: staff.authorId,
      p_level_id: level.id,
      p_grade: 3,
      p_access_tier: 'premium',
    };
    for (const db of [parent.db, anonClient()]) {
      const { error } = await db.rpc('admin_update_level', args);
      expect(error?.code).toBe('42501');
    }
    const row = await admin.from('levels').select('access_tier').eq('id', level.id).single();
    expect(row.data?.access_tier).toBe('free');
  });
});
