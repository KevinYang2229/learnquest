import {
  billingStatusResponseSchema,
  checkoutResponseSchema,
  sandboxCompleteResponseSchema,
  type BillingPlanId,
  type BillingStatusResponse,
  type CheckoutResponse,
  type SandboxCompleteResponse,
} from '@learnquest/contracts';
import type { ApiClient } from '@/services/api/client';

/**
 * Parent billing calls (T12). The entitlement itself is never written here: the server applies
 * verified provider events, and the page only reads the result.
 */
export interface BillingApi {
  status: () => Promise<BillingStatusResponse>;
  checkout: (planId: BillingPlanId) => Promise<CheckoutResponse>;
  cancel: () => Promise<BillingStatusResponse>;
  /** The sandbox provider's payment page result (sandbox only; nothing is charged). */
  completeSandbox: (
    checkoutId: string,
    result: 'paid' | 'failed',
  ) => Promise<SandboxCompleteResponse>;
}

export function createBillingApi(
  client: ApiClient,
  parentToken: () => Promise<string>,
): BillingApi {
  return {
    status: async () =>
      client.request('GET', '/billing/subscription', billingStatusResponseSchema, {
        token: await parentToken(),
      }),
    checkout: async (planId) =>
      client.request('POST', '/billing/checkout', checkoutResponseSchema, {
        token: await parentToken(),
        body: { planId },
      }),
    cancel: async () =>
      client.request('POST', '/billing/cancel', billingStatusResponseSchema, {
        token: await parentToken(),
      }),
    completeSandbox: async (checkoutId, result) =>
      client.request(
        'POST',
        `/billing/sandbox/checkouts/${encodeURIComponent(checkoutId)}/complete`,
        sandboxCompleteResponseSchema,
        { token: await parentToken(), body: { result } },
      ),
  };
}
