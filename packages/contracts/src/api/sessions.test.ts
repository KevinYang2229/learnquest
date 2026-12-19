import { reviewAttemptSchema, reviewResultSchema } from './review-play';
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import type { FeedbackCode } from '../events';
import {
  apiErrorSchema,
  attemptRequestSchema,
  attemptResponseSchema,
  childSessionRequestSchema,
  childSessionResponseSchema,
  completeSessionResponseSchema,
  createSessionRequestSchema,
  hintRequestSchema,
  hintResponseSchema,
  levelListResponseSchema,
} from './sessions';

const openapi = JSON.parse(
  readFileSync(new URL('../../../../contracts/openapi.json', import.meta.url), 'utf8'),
) as { components: object };
const ajv = new Ajv2020({
  strict: true,
  allErrors: true,
  // Formats are enforced by the patterns Zod emits; Ajv only needs to know the names.
  formats: { uuid: true, 'date-time': true },
});
// OpenAPI's components object is not a JSON Schema keyword: expose it under $defs instead.
const { schemas } = openapi.components as { schemas: Record<string, object> };
const rewired = JSON.parse(
  JSON.stringify(schemas).replaceAll('#/components/schemas/', 'openapi#/$defs/'),
) as Record<string, object>;
ajv.addSchema({ $id: 'openapi', $defs: rewired });
const component = (name: string) => ajv.compile({ $ref: `openapi#/$defs/${name}` });

const ID = '6f1c2b8e-3d4a-4f5b-9c6d-7e8f9a0b1c2d';

interface Case {
  name: string;
  zod: z.ZodType;
  valid: unknown[];
  invalid: unknown[];
}

const cases: Case[] = [
  {
    name: 'ApiError',
    zod: apiErrorSchema,
    valid: [
      { code: 'event_conflict', message: 'x', requestId: 'r1' },
      { code: 'level_incomplete', message: 'x', requestId: 'r1' },
    ],
    invalid: [{ code: 'teapot', message: 'x', requestId: 'r1' }, { code: 'internal' }],
  },
  {
    name: 'ChildSessionRequest',
    zod: childSessionRequestSchema,
    valid: [{ childId: ID }],
    invalid: [{ childId: 'kid-1' }, {}, { childId: ID, familyId: ID }],
  },
  {
    name: 'ChildSessionResponse',
    zod: childSessionResponseSchema,
    valid: [{ scopedToken: 'a.b.c', expiresAt: '2026-12-17T08:00:00.000Z' }],
    invalid: [{ scopedToken: 'a.b.c', expiresAt: 'tomorrow' }],
  },
  {
    name: 'LevelListResponse',
    zod: levelListResponseSchema,
    valid: [
      { levels: [], totalStars: 0 },
      {
        levels: [
          { levelId: 'equal-groups-01', grade: 3, accessTier: 'free', version: 1, completed: true, stars: 10, locked: false },
          { levelId: 'equal-groups-02', grade: 3, accessTier: 'premium', version: 1, completed: false, stars: 0, locked: true },
        ],
        totalStars: 10,
      },
    ],
    invalid: [
      { levels: [] },
      { levels: [{ levelId: 'equal-groups-01', grade: 3, accessTier: 'free', version: 1 }], totalStars: 0 },
      // `locked` is required (T12): the map must not guess the entitlement.
      {
        levels: [{ levelId: 'equal-groups-01', grade: 3, accessTier: 'free', version: 1, completed: false, stars: 0 }],
        totalStars: 0,
      },
      {
        levels: [{ levelId: 'Bad Slug', grade: 3, accessTier: 'free', version: 1, completed: false, stars: 0 }],
        totalStars: 0,
      },
      { levels: [], totalStars: -1 },
    ],
  },
  {
    name: 'CompleteSessionResponse',
    zod: completeSessionResponseSchema,
    valid: [
      { firstCompletion: true, starsAwarded: 10, totalStars: 30, duplicate: false },
      { firstCompletion: false, starsAwarded: 0, totalStars: 30, duplicate: true },
    ],
    invalid: [
      { firstCompletion: true, starsAwarded: -10, totalStars: 0, duplicate: false },
      { firstCompletion: true, starsAwarded: 10, totalStars: 10 },
      { firstCompletion: true, starsAwarded: 1.5, totalStars: 10, duplicate: false },
    ],
  },
  {
    name: 'CreateSessionRequest',
    zod: createSessionRequestSchema,
    valid: [{ childId: ID, levelId: 'equal-groups-01' }],
    invalid: [{ childId: ID }, { childId: ID, levelId: '../etc' }],
  },
  {
    name: 'ReviewAttempt',
    zod: reviewAttemptSchema,
    valid: [
      {
        versionId: ID,
        taskId: 't1',
        clientEventId: ID,
        response: { kind: 'distribute', counts: [4, 4, 4] },
      },
    ],
    invalid: [
      { taskId: 't1', clientEventId: ID, response: { kind: 'compare', selectedIndex: 0 } },
      {
        versionId: ID,
        taskId: 't1',
        clientEventId: ID,
        response: { kind: 'compare', selectedIndex: 1 },
        correct: true,
      },
    ],
  },
  {
    name: 'ReviewResult',
    zod: reviewResultSchema,
    valid: [{ correct: true, feedbackCode: 'correct' }],
    invalid: [{ correct: true, feedbackCode: 'correct', expectedCounts: [4, 4, 4] }],
  },
  {
    name: 'AttemptRequest',
    zod: attemptRequestSchema,
    valid: [{ taskId: 't1', clientEventId: ID, response: { kind: 'distribute', counts: [4, 4, 4] } }],
    invalid: [
      { taskId: 't1', clientEventId: 'e1', response: { kind: 'distribute', counts: [4] } },
      { taskId: 't1', clientEventId: ID, response: { kind: 'distribute', counts: [4] }, correct: true },
      { taskId: 't1', clientEventId: ID, hintCount: 0, response: { kind: 'compare', selectedIndex: 0 } },
    ],
  },
  {
    name: 'AttemptResponse',
    zod: attemptResponseSchema,
    valid: [{ attemptId: ID, correct: false, feedbackCode: 'relation', duplicate: true }],
    invalid: [{ attemptId: ID, correct: false, feedbackCode: 'wrong', duplicate: false }],
  },
  {
    name: 'HintRequest',
    zod: hintRequestSchema,
    valid: [{ taskId: 't1', clientEventId: ID }],
    invalid: [{ taskId: '', clientEventId: ID }, { taskId: 't1' }],
  },
  {
    name: 'HintResponse',
    zod: hintResponseSchema,
    valid: [{ hint: '每個籃子要一樣多', index: 0, remaining: 1, duplicate: false }],
    invalid: [{ hint: 'x', index: -1, remaining: 0, duplicate: false }],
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

it('attempt feedback codes equal the event contract FeedbackCode', () => {
  expectTypeOf<z.infer<typeof attemptResponseSchema>['feedbackCode']>().toEqualTypeOf<FeedbackCode>();
});
