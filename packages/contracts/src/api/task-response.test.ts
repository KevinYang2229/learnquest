import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { taskResponseSchema } from './task-response';

interface OpenApiDoc {
  components: { schemas: { TaskResponse: object } };
}
const openapi = JSON.parse(
  readFileSync(new URL('../../../../contracts/openapi.json', import.meta.url), 'utf8'),
) as OpenApiDoc;
const ajv = new Ajv2020({ strict: true, allErrors: true });
const validateOpenApi = ajv.compile(openapi.components.schemas.TaskResponse);

const valid: Record<string, unknown> = {
  distribute: { kind: 'distribute', counts: [4, 4, 4] },
  'distribute zeros': { kind: 'distribute', counts: [0] },
  'distribute 20 targets': { kind: 'distribute', counts: Array.from({ length: 20 }, () => 5) },
  compare: { kind: 'compare', selectedIndex: 0 },
  'compare last group': { kind: 'compare', selectedIndex: 19 },
  order: { kind: 'order', sequence: [1, 2, 0] },
};

const invalid: Record<string, unknown> = {
  null: null,
  'missing kind': { counts: [1] },
  'unknown kind': { kind: 'match', counts: [1] },
  'distribute empty': { kind: 'distribute', counts: [] },
  'distribute negative': { kind: 'distribute', counts: [-1] },
  'distribute fraction': { kind: 'distribute', counts: [1.5] },
  'distribute 21 targets': { kind: 'distribute', counts: Array.from({ length: 21 }, () => 1) },
  'distribute over 100': { kind: 'distribute', counts: [101] },
  'distribute extra field': { kind: 'distribute', counts: [1], correct: true },
  'compare negative': { kind: 'compare', selectedIndex: -1 },
  'compare too large': { kind: 'compare', selectedIndex: 20 },
  'compare string index': { kind: 'compare', selectedIndex: '1' },
  'compare with counts': { kind: 'compare', selectedIndex: 1, counts: [1] },
  'order single item': { kind: 'order', sequence: [0] },
  'order too large index': { kind: 'order', sequence: [0, 20] },
  'kind/payload mismatch': { kind: 'order', selectedIndex: 1 },
};

describe('TaskResponse Zod ⇔ openapi components.schemas.TaskResponse', () => {
  it.each(Object.entries(valid))('both accept: %s', (_name, sample) => {
    expect(validateOpenApi(sample), JSON.stringify(validateOpenApi.errors)).toBe(true);
    expect(taskResponseSchema.safeParse(sample).success).toBe(true);
  });

  it.each(Object.entries(invalid))('both reject: %s', (_name, sample) => {
    expect(validateOpenApi(sample)).toBe(false);
    expect(taskResponseSchema.safeParse(sample).success).toBe(false);
  });

  it('the attempts endpoint references the shared schema', () => {
    const raw = readFileSync(new URL('../../../../contracts/openapi.json', import.meta.url), 'utf8');
    expect(raw).toContain('"$ref": "#/components/schemas/TaskResponse"');
  });
});
