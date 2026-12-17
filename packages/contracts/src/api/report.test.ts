import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { childReportQuerySchema, childReportResponseSchema } from './report';

const openapi = JSON.parse(
  readFileSync(new URL('../../../../contracts/openapi.json', import.meta.url), 'utf8'),
) as { components: { schemas: Record<string, object> } };
const ajv = new Ajv2020({ strict: true, allErrors: true, formats: { uuid: true, 'date-time': true } });
const validate = ajv.compile(openapi.components.schemas.ChildReportResponse ?? {});

const ID = '6f1c2b8e-3d4a-4f5b-9c6d-7e8f9a0b1c2d';
const skill = {
  skill: 'division_equal_groups',
  status: 'insufficient',
  sample: { size: 4, correct: 4, contexts: 2 },
  firstAttempts: { total: 5, correct: 5, withHints: 1 },
  retries: 2,
  errorTags: { quantity: 0, relation: 1, operation: 0, unknown: 0 },
};
const report = {
  childId: ID,
  from: '2026-11-17T12:00:00.000Z',
  to: '2026-12-17T12:00:00.000Z',
  practice: { sessionsStarted: 3, levelsCompleted: 1, attempts: 7, hintsUsed: 1 },
  skills: [skill],
};

describe('ChildReportResponse: Zod ⇔ OpenAPI component', () => {
  it.each([
    ['full', report],
    ['no data', { ...report, skills: [] }],
  ])('both accept %s', (_label, sample) => {
    expect(validate(sample), JSON.stringify(validate.errors)).toBe(true);
    expect(childReportResponseSchema.safeParse(sample).success).toBe(true);
  });

  it.each([
    ['unknown status', { ...report, skills: [{ ...skill, status: 'mastered' }] }],
    ['sample over 5', { ...report, skills: [{ ...skill, sample: { ...skill.sample, size: 6 } }] }],
    ['negative count', { ...report, practice: { ...report.practice, attempts: -1 } }],
    ['missing hint split', { ...report, skills: [{ ...skill, firstAttempts: { total: 1, correct: 1 } }] }],
    ['extra field (e.g. a score)', { ...report, score: 90 }],
    ['child name leak', { ...report, nickname: '小明' }],
  ])('both reject %s', (_label, sample) => {
    expect(validate(sample)).toBe(false);
    expect(childReportResponseSchema.safeParse(sample).success).toBe(false);
  });
});

describe('childReportQuerySchema', () => {
  it('accepts no range, one end or both', () => {
    for (const q of [{}, { from: report.from }, { from: report.from, to: report.to }]) {
      expect(childReportQuerySchema.safeParse(q).success).toBe(true);
    }
  });
  it('rejects non-ISO times, from after to and unknown parameters', () => {
    for (const q of [
      { from: '2026-12-01' },
      { from: report.to, to: report.from },
      { childId: ID },
    ]) {
      expect(childReportQuerySchema.safeParse(q).success).toBe(false);
    }
  });
});
