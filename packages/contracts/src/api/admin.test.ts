import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  adminLevelDetailResponseSchema,
  adminLevelListResponseSchema,
  adminMeResponseSchema,
  createLevelRequestSchema,
  updateLevelSettingsRequestSchema,
  publishVersionRequestSchema,
  rejectVersionRequestSchema,
  saveDraftRequestSchema,
  versionTransitionResponseSchema,
} from './admin';

const openapi = JSON.parse(
  readFileSync(new URL('../../../../contracts/openapi.json', import.meta.url), 'utf8'),
) as { components: { schemas: Record<string, object> } };
const ajv = new Ajv2020({
  strict: true,
  allErrors: true,
  formats: { uuid: true, 'date-time': true },
});
const component = (name: string) => ajv.compile(openapi.components.schemas[name] ?? {});

const ID = '6f1c2b8e-3d4a-4f5b-9c6d-7e8f9a0b1c2d';
const level = {
  levelId: ID,
  slug: 'equal-groups-01',
  grade: 3,
  accessTier: 'free',
  publishedVersion: null,
  inReview: 1,
  drafts: 0,
};
const version = {
  versionId: ID,
  version: 1,
  status: 'in_review',
  authoredByMe: false,
  reviewedByMe: false,
  submittedAt: '2026-12-17T12:00:00.000Z',
  publishedAt: null,
  reviewNote: null,
  publicPayload: {
    schemaVersion: 1,
    levelId: 'equal-groups-01',
    grade: 3,
    tasks: [
      {
        id: 't1',
        type: 'distribute',
        skill: 'division_equal_groups',
        prompt: '把12顆水果平均放進3個籃子',
        objects: 12,
        targets: 3,
        hints: [],
      },
    ],
  },
  privateScoring: { levelId: 'equal-groups-01', rules: { t1: { expectedCounts: [4, 4, 4] } } },
};
const checks = { curriculum: true, assets: true, device: true };

const cases: { name: string; zod: z.ZodType; valid: unknown[]; invalid: unknown[] }[] = [
  {
    name: 'AdminMeResponse',
    zod: adminMeResponseSchema,
    valid: [{ roles: [] }, { roles: ['editor', 'reviewer'] }],
    invalid: [{ roles: ['admin'] }],
  },
  {
    name: 'AdminLevelListResponse',
    zod: adminLevelListResponseSchema,
    valid: [{ levels: [level, { ...level, publishedVersion: 2 }] }],
    invalid: [{ levels: [{ ...level, grade: 4 }] }, { levels: [{ ...level, drafts: -1 }] }],
  },
  {
    name: 'AdminLevelDetailResponse',
    zod: adminLevelDetailResponseSchema,
    valid: [{ level, versions: [version] }],
    invalid: [
      { level, versions: [{ ...version, status: 'approved' }] },
      { level, versions: [{ ...version, authorId: ID }] },
    ],
  },
  {
    name: 'CreateLevelRequest',
    zod: createLevelRequestSchema,
    valid: [{ slug: 'equal-groups-02', grade: 2, accessTier: 'premium' }],
    invalid: [{ slug: 'Bad Slug', grade: 2, accessTier: 'free' }],
  },
  {
    name: 'UpdateLevelSettingsRequest',
    zod: updateLevelSettingsRequestSchema,
    valid: [{ grade: 3, accessTier: 'free' }],
    invalid: [
      { grade: 4, accessTier: 'free' },
      { grade: 2, accessTier: 'gold' },
      { slug: 'x', grade: 2, accessTier: 'free' },
      { grade: 2 },
    ],
  },
  {
    name: 'SaveDraftRequest',
    zod: saveDraftRequestSchema,
    valid: [{ publicPayload: {}, privateScoring: {} }, { versionId: ID, publicPayload: 1, privateScoring: [] }],
    invalid: [{ versionId: 'v1', publicPayload: {}, privateScoring: {} }, { status: 'published', publicPayload: {}, privateScoring: {} }],
  },
  {
    name: 'VersionTransitionResponse',
    zod: versionTransitionResponseSchema,
    valid: [{ versionId: ID, status: 'draft' }],
    invalid: [{ versionId: ID }],
  },
  {
    name: 'PublishVersionRequest',
    zod: publishVersionRequestSchema,
    valid: [{ versionId: ID, checks }],
    invalid: [
      { versionId: ID },
      { versionId: ID, checks: { ...checks, device: false } },
      { versionId: ID, checks: { curriculum: true, assets: true } },
      { versionId: ID, checks, reviewerId: ID },
    ],
  },
];

describe.each(cases)('$name: Zod ⇔ OpenAPI component', ({ name, zod, valid, invalid }) => {
  const validate = component(name);
  it.each(valid.map((v) => [JSON.stringify(v), v]))('both accept %s', (_label, sample) => {
    expect(validate(sample), JSON.stringify(validate.errors)).toBe(true);
    expect(zod.safeParse(sample).success).toBe(true);
  });
  it.each(invalid.map((v) => [JSON.stringify(v), v]))('both reject %s', (_label, sample) => {
    expect(validate(sample)).toBe(false);
    expect(zod.safeParse(sample).success).toBe(false);
  });
});

describe('RejectVersionRequest', () => {
  it('needs a non-blank note of at most 500 characters', () => {
    expect(rejectVersionRequestSchema.safeParse({ note: '請改提示' }).success).toBe(true);
    expect(rejectVersionRequestSchema.safeParse({ note: '   ' }).success).toBe(false);
    expect(rejectVersionRequestSchema.safeParse({ note: 'x'.repeat(501) }).success).toBe(false);
  });
});
