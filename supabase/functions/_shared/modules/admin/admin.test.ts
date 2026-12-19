import {
  adminLevelDetailResponseSchema,
  adminLevelListResponseSchema,
  adminLevelSummarySchema,
  adminMeResponseSchema,
  apiErrorSchema,
  levelListResponseSchema,
  publishVersionResponseSchema,
  saveDraftResponseSchema,
  versionTransitionResponseSchema,
} from '@learnquest/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '../../app';
import { createChildTokens } from '../../auth/child-token';
import { FakeAdminStore } from '../../testing/fake-admin';
import { FakeParents, FakeStore } from '../../testing/fakes';

const FAMILY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CHILD = 'aaaaaaaa-0000-4000-8000-000000000001';
const SLUG = 'equal-groups-01';
const content = (prompt = '把12顆水果平均放進3個籃子') => ({
  schemaVersion: 1,
  levelId: SLUG,
  grade: 3,
  tasks: [
    {
      id: 't1',
      type: 'distribute',
      skill: 'division_equal_groups',
      prompt,
      objects: 12,
      targets: 3,
      hints: ['每個籃子要一樣多'],
    },
  ],
});
const scoring = { levelId: SLUG, rules: { t1: { expectedCounts: [4, 4, 4] } } };
const CHECKS = { curriculum: true, assets: true, device: true };

let store: FakeStore;
let admin: FakeAdminStore;
let api: (request: Request) => Promise<Response>;

beforeEach(async () => {
  store = new FakeStore();
  admin = new FakeAdminStore(store);
  const parents = new FakeParents(store);
  // Staff sign in with Supabase Auth like parents; roles come from staff_roles only.
  for (const [jwt, userId] of [
    ['jwt-editor', 'user-editor'],
    ['jwt-reviewer', 'user-reviewer'],
    ['jwt-both', 'user-both'],
    ['jwt-parent', 'user-parent'],
  ] as const) {
    parents.users.set(jwt, { userId, familyId: FAMILY, consented: true });
  }
  admin.grant('user-editor', 'editor');
  admin.grant('user-reviewer', 'reviewer');
  admin.grant('user-both', 'editor', 'reviewer');
  store.addChild({ childId: CHILD, familyId: FAMILY, grade: 3 });
  const tokens = await createChildTokens('test-signing-key-0123456789abcdef-xyz');
  api = createApi({ parents, store, admin, tokens, allowedOrigins: [] });
});

function call(method: string, path: string, jwt?: string, body?: unknown) {
  return api(
    new Request(`https://edge.test/functions/v1/api/v1${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

async function ok<T>(response: Response, schema: { parse: (v: unknown) => T }): Promise<T> {
  expect(response.status, await response.clone().text()).toBe(200);
  return schema.parse(await response.json());
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(apiErrorSchema.parse(await response.json()).code).toBe(code);
}

async function newLevel(jwt = 'jwt-editor') {
  const response = await call('POST', '/admin/levels', jwt, {
    slug: SLUG,
    grade: 3,
    accessTier: 'free',
  });
  return ((await response.json()) as { levelId: string }).levelId;
}

async function draft(levelId: string, jwt = 'jwt-editor', body: object = {}) {
  return ok(
    await call('POST', `/admin/levels/${levelId}/drafts`, jwt, {
      publicPayload: content(),
      privateScoring: scoring,
      ...body,
    }),
    saveDraftResponseSchema,
  );
}

const submit = (versionId: string, jwt = 'jwt-editor') =>
  call('POST', `/admin/versions/${versionId}/submit`, jwt);
const publish = (levelId: string, versionId: string, jwt = 'jwt-reviewer', checks = CHECKS) =>
  call('POST', `/admin/levels/${levelId}/publish`, jwt, { versionId, checks });

async function gameLevels() {
  const issued = await call('POST', '/child-sessions', 'jwt-parent', { childId: CHILD });
  const { scopedToken } = (await issued.json()) as { scopedToken: string };
  return (await ok(await call('GET', '/levels', scopedToken), levelListResponseSchema)).levels;
}

describe('admin access', () => {
  it('needs a sign-in and a staff role from the server', async () => {
    await expectError(await call('GET', '/admin/me'), 401, 'unauthenticated');
    await expectError(await call('GET', '/admin/levels', 'jwt-parent'), 403, 'forbidden');
    expect(await ok(await call('GET', '/admin/me', 'jwt-both'), adminMeResponseSchema)).toEqual({
      roles: ['editor', 'reviewer'],
    });
  });

  it('editors cannot review and reviewers cannot write', async () => {
    const levelId = await newLevel();
    const { versionId } = await draft(levelId);
    expect((await submit(versionId)).status).toBe(200);
    await expectError(await publish(levelId, versionId, 'jwt-editor'), 403, 'forbidden');
    await expectError(
      await call('POST', `/admin/versions/${versionId}/reject`, 'jwt-editor', { note: 'x' }),
      403,
      'forbidden',
    );
    await expectError(
      await call('POST', '/admin/levels', 'jwt-reviewer', {
        slug: 'x',
        grade: 2,
        accessTier: 'free',
      }),
      403,
      'forbidden',
    );
  });
});

describe('drafts', () => {
  it('rejects a taken slug, invalid content and content of another level', async () => {
    const levelId = await newLevel();
    await expectError(
      await call('POST', '/admin/levels', 'jwt-editor', {
        slug: SLUG,
        grade: 3,
        accessTier: 'free',
      }),
      409,
      'already_exists',
    );
    const save = (publicPayload: unknown, privateScoring: unknown = scoring) =>
      call('POST', `/admin/levels/${levelId}/drafts`, 'jwt-editor', {
        publicPayload,
        privateScoring,
      });
    // Unreachable answer: rule counts do not add up to the objects.
    await expectError(
      await save(content(), { levelId: SLUG, rules: { t1: { expectedCounts: [5, 4, 4] } } }),
      400,
      'invalid_request',
    );
    await expectError(await save({ ...content(), grade: 2 }), 400, 'invalid_request');
    await expectError(await save({ ...content(), levelId: 'other' }), 400, 'invalid_request');
    expect(admin.versions.size).toBe(0);
  });

  it('only the author edits a draft; versions are numbered per level', async () => {
    const levelId = await newLevel();
    admin.grant('user-both', 'editor');
    const first = await draft(levelId);
    const second = await draft(levelId, 'jwt-both');
    expect([first.version, second.version]).toEqual([1, 2]);
    await expectError(
      await call('POST', `/admin/levels/${levelId}/drafts`, 'jwt-both', {
        versionId: first.versionId,
        publicPayload: content('改寫'),
        privateScoring: scoring,
      }),
      403,
      'forbidden',
    );
    const edited = await draft(levelId, 'jwt-editor', {
      versionId: first.versionId,
      publicPayload: content('改寫'),
    });
    expect(edited).toEqual(first);
    await expectError(await submit(first.versionId, 'jwt-both'), 403, 'forbidden');
  });
});

describe('review and publishing (T10: 未審核不可發布)', () => {
  it('a draft that was never submitted cannot be published', async () => {
    const levelId = await newLevel();
    const { versionId } = await draft(levelId);
    await expectError(await publish(levelId, versionId), 409, 'invalid_transition');
    expect(await gameLevels()).toEqual([]);
  });

  it('the author can never publish their own version, even as a reviewer', async () => {
    const levelId = await newLevel('jwt-both');
    const { versionId } = await draft(levelId, 'jwt-both');
    expect((await submit(versionId, 'jwt-both')).status).toBe(200);
    await expectError(await publish(levelId, versionId, 'jwt-both'), 403, 'forbidden');
    expect(await gameLevels()).toEqual([]);
  });

  it('every release check must be confirmed', async () => {
    const levelId = await newLevel();
    const { versionId } = await draft(levelId);
    await submit(versionId);
    await expectError(
      await publish(levelId, versionId, 'jwt-reviewer', { ...CHECKS, device: false }),
      400,
      'invalid_request',
    );
  });

  it('in review the content is locked; a rejection returns it to the author with a note', async () => {
    const levelId = await newLevel();
    const { versionId } = await draft(levelId);
    await submit(versionId);
    await expectError(
      await call('POST', `/admin/levels/${levelId}/drafts`, 'jwt-editor', {
        versionId,
        publicPayload: content('偷偷改'),
        privateScoring: scoring,
      }),
      409,
      'invalid_transition',
    );
    await expectError(
      await call('POST', `/admin/versions/${versionId}/reject`, 'jwt-reviewer', { note: ' ' }),
      400,
      'invalid_request',
    );
    const rejected = await ok(
      await call('POST', `/admin/versions/${versionId}/reject`, 'jwt-reviewer', {
        note: '提示太直接，請改成先數數',
      }),
      versionTransitionResponseSchema,
    );
    expect(rejected.status).toBe('draft');
    const detail = await ok(
      await call('GET', `/admin/levels/${levelId}`, 'jwt-editor'),
      adminLevelDetailResponseSchema,
    );
    expect(detail.versions[0]).toMatchObject({
      status: 'draft',
      authoredByMe: true,
      reviewNote: '提示太直接，請改成先數數',
    });
  });

  it('another reviewer publishes; the game serves it; a retry changes nothing', async () => {
    const levelId = await newLevel();
    const { versionId } = await draft(levelId);
    await submit(versionId);
    const first = await ok(await publish(levelId, versionId), publishVersionResponseSchema);
    expect(first.duplicate).toBe(false);
    const retry = await ok(await publish(levelId, versionId), publishVersionResponseSchema);
    expect(retry).toEqual({ ...first, duplicate: true });
    expect(await gameLevels()).toMatchObject([{ levelId: SLUG, version: 1 }]);

    const list = await ok(
      await call('GET', '/admin/levels', 'jwt-reviewer'),
      adminLevelListResponseSchema,
    );
    expect(list.levels).toEqual([
      {
        levelId,
        slug: SLUG,
        grade: 3,
        accessTier: 'free',
        publishedVersion: 1,
        inReview: 0,
        drafts: 0,
      },
    ]);
    expect(admin.audit.map((a) => a.action)).toEqual([
      'level_created',
      'draft_saved',
      'submitted',
      'published',
    ]);
  });

  it('a new version replaces the old one; archiving takes the level off the map', async () => {
    const levelId = await newLevel();
    const v1 = await draft(levelId);
    await submit(v1.versionId);
    await publish(levelId, v1.versionId);
    const v2 = await draft(levelId, 'jwt-editor', { publicPayload: content('新版題目') });
    await submit(v2.versionId);
    await publish(levelId, v2.versionId);
    const detail = await ok(
      await call('GET', `/admin/levels/${levelId}`, 'jwt-reviewer'),
      adminLevelDetailResponseSchema,
    );
    expect(detail.versions.map((v) => [v.version, v.status, v.reviewedByMe])).toEqual([
      [2, 'published', true],
      [1, 'archived', true],
    ]);
    expect(await gameLevels()).toMatchObject([{ version: 2 }]);

    await expectError(
      await call('POST', `/admin/versions/${v1.versionId}/archive`, 'jwt-reviewer'),
      409,
      'invalid_transition',
    );
    await ok(
      await call('POST', `/admin/versions/${v2.versionId}/archive`, 'jwt-reviewer'),
      versionTransitionResponseSchema,
    );
    expect(await gameLevels()).toEqual([]);
  });

  it('unknown ids are 404 and malformed ids are not routes', async () => {
    await expectError(
      await call('GET', `/admin/levels/${crypto.randomUUID()}`, 'jwt-editor'),
      404,
      'not_found',
    );
    await expectError(await call('GET', '/admin/levels/nope', 'jwt-editor'), 404, 'not_found');
    await expectError(
      await call('POST', `/admin/versions/${crypto.randomUUID()}/submit`, 'jwt-editor'),
      404,
      'not_found',
    );
  });
});

describe('level settings (ADR-036)', () => {
  const settings = (levelId: string, body: unknown, jwt = 'jwt-editor') =>
    call('POST', `/admin/levels/${levelId}/settings`, jwt, body);

  it('an editor moves a live level behind the subscription; the map locks it at once', async () => {
    const levelId = await newLevel();
    const v1 = await draft(levelId);
    await submit(v1.versionId);
    await publish(levelId, v1.versionId);
    expect(await gameLevels()).toMatchObject([{ levelId: SLUG, locked: false }]);

    const summary = await ok(
      await settings(levelId, { grade: 3, accessTier: 'premium' }),
      adminLevelSummarySchema,
    );
    expect(summary).toMatchObject({ accessTier: 'premium', grade: 3, publishedVersion: 1 });
    expect(await gameLevels()).toMatchObject([
      { levelId: SLUG, accessTier: 'premium', locked: true },
    ]);
    expect(admin.audit.at(-1)).toMatchObject({ action: 'settings_changed', targetId: levelId });
  });

  it('the grade changes while there are only drafts, and the drafts follow it', async () => {
    const levelId = await newLevel();
    const v1 = await draft(levelId);
    await ok(await settings(levelId, { grade: 2, accessTier: 'free' }), adminLevelSummarySchema);
    const detail = await ok(
      await call('GET', `/admin/levels/${levelId}`, 'jwt-editor'),
      adminLevelDetailResponseSchema,
    );
    expect(detail.level.grade).toBe(2);
    expect(detail.versions[0]?.publicPayload.grade).toBe(2);
    // The next save validates against the new grade.
    await draft(levelId, 'jwt-editor', {
      versionId: v1.versionId,
      publicPayload: { ...content(), grade: 2 },
    });
  });

  it('reviewed content never moves to another grade', async () => {
    const levelId = await newLevel();
    const v1 = await draft(levelId);
    await submit(v1.versionId);
    await expectError(
      await settings(levelId, { grade: 2, accessTier: 'free' }),
      409,
      'invalid_transition',
    );
    await publish(levelId, v1.versionId);
    await expectError(
      await settings(levelId, { grade: 2, accessTier: 'premium' }),
      409,
      'invalid_transition',
    );
    // Nothing changed, not even the access tier of the refused request.
    expect(await gameLevels()).toMatchObject([{ grade: 3, accessTier: 'free' }]);
  });

  it('only editors; unknown levels and bad bodies are refused', async () => {
    const levelId = await newLevel();
    const body = { grade: 3, accessTier: 'premium' };
    await expectError(await settings(levelId, body, 'jwt-reviewer'), 403, 'forbidden');
    await expectError(await settings(levelId, body, 'jwt-parent'), 403, 'forbidden');
    await expectError(
      await call('POST', `/admin/levels/${levelId}/settings`, undefined, body),
      401,
      'unauthenticated',
    );
    await expectError(await settings(crypto.randomUUID(), body), 404, 'not_found');
    await expectError(
      await settings(levelId, { grade: 4, accessTier: 'free' }),
      400,
      'invalid_request',
    );
    expect(admin.audit.filter((a) => a.action === 'settings_changed')).toHaveLength(0);
  });
});

it('grades only a reviewer’s pending version without publishing, recording progress or exposing answers', async () => {
  const id = await newLevel();
  const { versionId } = await draft(id);
  const path = '/admin/levels/' + id + '/preview';
  const input = {
    versionId,
    clientEventId: crypto.randomUUID(),
    taskId: 't1',
    response: { kind: 'distribute', counts: [4, 4, 4] },
  };
  const attempt = (body: object = input) => call('POST', path, 'jwt-reviewer', body);
  await expectError(await attempt(), 409, 'invalid_transition');
  await submit(versionId);
  await expectError(await call('POST', path, undefined, input), 401, 'unauthenticated');
  for (const jwt of ['jwt-parent', 'jwt-editor'])
    await expectError(await call('POST', path, jwt, input), 403, 'forbidden');
  await expectError(await attempt({ ...input, versionId: crypto.randomUUID() }), 404, 'not_found');
  await expectError(await attempt({ ...input, taskId: 'absent' }), 400, 'invalid_request');
  await expectError(await attempt({ ...input, correct: true }), 400, 'invalid_request');
  const before = await ok(
    await call('GET', '/admin/levels/' + id, 'jwt-reviewer'),
    adminLevelDetailResponseSchema,
  );
  expect(
    await (await attempt({ ...input, response: { kind: 'distribute', counts: [3, 4, 5] } })).json(),
  ).toMatchObject({ correct: false });
  expect(await (await attempt()).json()).toEqual({ correct: true, feedbackCode: 'correct' });
  expect(await (await call('GET', '/admin/levels/' + id, 'jwt-reviewer')).json()).toEqual(before);
  await publish(id, versionId);
  await expectError(await attempt(), 409, 'invalid_transition');
});
