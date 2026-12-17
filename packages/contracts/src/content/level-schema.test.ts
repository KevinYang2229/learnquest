import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { levelSchema } from './level-schema';

const jsonSchema: unknown = JSON.parse(
  readFileSync(new URL('../../../../contracts/level.schema.json', import.meta.url), 'utf8'),
);
const ajv = new Ajv2020({
  strict: true,
  // Conditional `required` inside if/then/not (type-specific fields) is valid 2020-12; Ajv flags it as style.
  strictRequired: false,
  allErrors: true,
});
const validateJsonSchema = ajv.compile(jsonSchema as object);

const task = {
  id: 't1',
  type: 'distribute',
  skill: 'division_equal_groups',
  prompt: '把12顆水果平均放進3個籃子',
  objects: 12,
  targets: 3,
  hints: ['每個籃子要一樣多'],
};
const level = { schemaVersion: 1, levelId: 'equal-groups-01', grade: 3, tasks: [task] };
const withTask = (patch: Record<string, unknown>) => ({ ...level, tasks: [{ ...task, ...patch }] });
const without = <T extends object>(obj: T, key: keyof T) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const valid: Record<string, unknown> = {
  'baseline fixture': level,
  'grade 2': { ...level, grade: 2 },
  'compare task': withTask({ type: 'compare', groups: [5, 7], pick: 'more', targets: 2 }),
  'compare fewer': withTask({ type: 'compare', groups: [5, 7], pick: 'fewer' }),
  'order task': withTask({ type: 'order', groups: [3, 1, 2], direction: 'ascending' }),
  'order descending': withTask({ type: 'order', groups: [3, 1], direction: 'descending' }),
  'groups with zero and 20 items': withTask({
    type: 'order',
    groups: Array.from({ length: 20 }, (_, i) => i),
    direction: 'ascending',
  }),
  'empty hints': withTask({ hints: [] }),
  'objects/targets lower bound': withTask({ objects: 1, targets: 1 }),
  'objects/targets upper bound': withTask({ objects: 100, targets: 20 }),
  'multiple tasks': { ...level, tasks: [task, { ...task, id: 't2' }] },
};

const invalid: Record<string, unknown> = {
  null: null,
  'non-object': 'level',
  'missing tasks': without(level, 'tasks'),
  'missing levelId': without(level, 'levelId'),
  'empty tasks': { ...level, tasks: [] },
  'tasks not array': { ...level, tasks: {} },
  'schemaVersion 2': { ...level, schemaVersion: 2 },
  'grade 4': { ...level, grade: 4 },
  'grade as string': { ...level, grade: '3' },
  'empty levelId': { ...level, levelId: '' },
  'extra top-level property': { ...level, answer: 4 },
  'extra task property': withTask({ expectedCounts: [4, 4, 4] }),
  'unknown task type': withTask({ type: 'match' }),
  'objects 0': withTask({ objects: 0 }),
  'objects 101': withTask({ objects: 101 }),
  'objects non-integer': withTask({ objects: 1.5 }),
  'targets 21': withTask({ targets: 21 }),
  'hints with non-string': withTask({ hints: [1] }),
  'missing hints': { ...level, tasks: [without(task, 'hints')] },
  'compare without groups': withTask({ type: 'compare', pick: 'more' }),
  'compare without pick': withTask({ type: 'compare', groups: [1, 2] }),
  'compare with direction': withTask({
    type: 'compare',
    groups: [1, 2],
    pick: 'more',
    direction: 'ascending',
  }),
  'order without direction': withTask({ type: 'order', groups: [1, 2] }),
  'order with pick': withTask({ type: 'order', groups: [1, 2], direction: 'ascending', pick: 'more' }),
  'distribute with groups': withTask({ groups: [6, 6] }),
  'distribute with pick': withTask({ pick: 'more' }),
  'distribute with direction': withTask({ direction: 'ascending' }),
  'single group': withTask({ type: 'order', groups: [1], direction: 'ascending' }),
  '21 groups': withTask({ type: 'order', groups: Array.from({ length: 21 }, (_, i) => i), direction: 'ascending' }),
  'negative group': withTask({ type: 'compare', groups: [-1, 2], pick: 'more' }),
  'group over 100': withTask({ type: 'compare', groups: [101, 2], pick: 'more' }),
  'non-integer group': withTask({ type: 'compare', groups: [1.5, 2], pick: 'more' }),
  'unknown pick': withTask({ type: 'compare', groups: [1, 2], pick: 'most' }),
  'unknown direction': withTask({ type: 'order', groups: [1, 2], direction: 'up' }),
};

describe('level Zod schema ⇔ contracts/level.schema.json', () => {
  it.each(Object.entries(valid))('both accept: %s', (_name, sample) => {
    expect(validateJsonSchema(sample), JSON.stringify(validateJsonSchema.errors)).toBe(true);
    expect(levelSchema.safeParse(sample).success).toBe(true);
  });

  it.each(Object.entries(invalid))('both reject: %s', (_name, sample) => {
    expect(validateJsonSchema(sample)).toBe(false);
    expect(levelSchema.safeParse(sample).success).toBe(false);
  });
});
