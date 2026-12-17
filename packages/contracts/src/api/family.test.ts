import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { childInputSchema } from './family';

interface OpenApiDoc {
  components: { schemas: { ChildInput: object } };
}
const openapiRaw = readFileSync(
  new URL('../../../../contracts/openapi.json', import.meta.url),
  'utf8',
);
const openapi = JSON.parse(openapiRaw) as OpenApiDoc;
const ajv = new Ajv2020({ strict: true, allErrors: true, unicodeRegExp: true });
const validateOpenApi = ajv.compile(openapi.components.schemas.ChildInput);

const valid: Record<string, unknown> = {
  chinese: { nickname: '小明', grade: 2 },
  'twelve chars': { nickname: '一二三四五六七八九十一二', grade: 3 },
  'inner space': { nickname: 'Little Bee', grade: 2 },
  'short number': { nickname: '小兔 12345', grade: 3 },
};

const invalid: Record<string, unknown> = {
  empty: { nickname: '', grade: 2 },
  'thirteen chars': { nickname: '一二三四五六七八九十一二三', grade: 2 },
  'leading space': { nickname: ' 小明', grade: 2 },
  'trailing space': { nickname: '小明 ', grade: 2 },
  email: { nickname: 'a@b.tw', grade: 2 },
  'phone-like digits': { nickname: '0912345', grade: 2 },
  'grade 1': { nickname: '小明', grade: 1 },
  'grade as string': { nickname: '小明', grade: '2' },
  'missing grade': { nickname: '小明' },
  'extra field (birthday)': { nickname: '小明', grade: 2, birthday: '2018-01-01' },
};

describe('ChildInput Zod ⇔ openapi components.schemas.ChildInput', () => {
  it.each(Object.entries(valid))('both accept: %s', (_name, sample) => {
    expect(validateOpenApi(sample), JSON.stringify(validateOpenApi.errors)).toBe(true);
    expect(childInputSchema.safeParse(sample).success).toBe(true);
  });

  it.each(Object.entries(invalid))('both reject: %s', (_name, sample) => {
    expect(validateOpenApi(sample)).toBe(false);
    expect(childInputSchema.safeParse(sample).success).toBe(false);
  });

  it('POST /children references the shared schema', () => {
    expect(openapiRaw).toContain('"$ref": "#/components/schemas/ChildInput"');
  });
});
