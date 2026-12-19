import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  parentPinStatusResponseSchema,
  setParentPinRequestSchema,
  verifyParentPinRequestSchema,
  verifyParentPinResponseSchema,
} from './parent-pin';

const openapi = JSON.parse(
  readFileSync(new URL('../../../../contracts/openapi.json', import.meta.url), 'utf8'),
) as { components: { schemas: Record<string, object> } };
const ajv = new Ajv2020({ strict: true, allErrors: true, formats: { 'date-time': true } });
const component = (name: string) => ajv.compile(openapi.components.schemas[name] ?? {});

const AT = '2026-12-19T04:00:00.000Z';
const pins = {
  valid: [{ pin: '1234' }, { pin: '00000' }, { pin: '987654' }],
  invalid: [
    { pin: '123' },
    { pin: '1234567' },
    { pin: '12a4' },
    { pin: ' 1234' },
    { pin: 1234 },
    {},
    { pin: '1234', extra: true },
  ],
};

const cases: { name: string; zod: z.ZodType; valid: unknown[]; invalid: unknown[] }[] = [
  {
    name: 'ParentPinStatusResponse',
    zod: parentPinStatusResponseSchema,
    valid: [
      { isSet: false, lockedUntil: null },
      { isSet: true, lockedUntil: AT },
    ],
    invalid: [{ isSet: true }, { isSet: 'yes', lockedUntil: null }],
  },
  { name: 'SetParentPinRequest', zod: setParentPinRequestSchema, ...pins },
  { name: 'VerifyParentPinRequest', zod: verifyParentPinRequestSchema, ...pins },
  {
    name: 'VerifyParentPinResponse',
    zod: verifyParentPinResponseSchema,
    valid: [
      { outcome: 'ok' },
      { outcome: 'incorrect', remainingAttempts: 4 },
      { outcome: 'locked', lockedUntil: AT },
      { outcome: 'not_set' },
    ],
    invalid: [
      { outcome: 'incorrect', remainingAttempts: 0 },
      { outcome: 'incorrect' },
      { outcome: 'locked' },
      { outcome: 'ok', remainingAttempts: 5 },
      { outcome: 'maybe' },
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
