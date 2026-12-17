import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  BILLING_PLANS,
  billingStatusResponseSchema,
  checkoutRequestSchema,
  checkoutResponseSchema,
  sandboxCompleteRequestSchema,
  sandboxCompleteResponseSchema,
  webhookResponseSchema,
} from './billing';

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
const subscription = {
  planId: 'monthly',
  status: 'active',
  currentPeriodEnd: '2027-01-17T09:00:00.000Z',
  cancelAtPeriodEnd: false,
};
const status = { provider: 'sandbox', plans: [...BILLING_PLANS], subscription, premium: true };

const cases: { name: string; zod: z.ZodType; valid: unknown[]; invalid: unknown[] }[] = [
  {
    name: 'BillingStatusResponse',
    zod: billingStatusResponseSchema,
    valid: [status, { ...status, subscription: null, premium: false }],
    invalid: [
      { ...status, provider: 'stripe' },
      { ...status, subscription: { ...subscription, status: 'canceled' } },
      { ...status, plans: [{ planId: 'monthly', priceTwd: 0, interval: 'month' }] },
    ],
  },
  {
    name: 'CheckoutRequest',
    zod: checkoutRequestSchema,
    valid: [{ planId: 'monthly' }],
    invalid: [{ planId: 'yearly' }, { planId: 'monthly', priceTwd: 1 }],
  },
  {
    name: 'CheckoutResponse',
    zod: checkoutResponseSchema,
    valid: [{ checkoutId: ID, checkoutUrl: `/parent/billing/sandbox/${ID}` }],
    invalid: [{ checkoutId: 'c1', checkoutUrl: '/x' }, { checkoutId: ID, checkoutUrl: '' }],
  },
  {
    name: 'SandboxCompleteRequest',
    zod: sandboxCompleteRequestSchema,
    valid: [{ result: 'paid' }, { result: 'failed' }],
    invalid: [{ result: 'refunded' }, {}],
  },
  {
    name: 'SandboxCompleteResponse',
    zod: sandboxCompleteResponseSchema,
    valid: [{ status: 'completed' }],
    invalid: [{ status: 'open' }],
  },
  {
    name: 'WebhookResponse',
    zod: webhookResponseSchema,
    valid: [{ received: true, duplicate: false }],
    invalid: [{ received: false, duplicate: false }],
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

describe('billing plans', () => {
  it('P0 offers one monthly plan at the trial price (PRODUCT-PROPOSAL 試算 299)', () => {
    expect(BILLING_PLANS).toEqual([{ planId: 'monthly', priceTwd: 299, interval: 'month' }]);
  });
});
