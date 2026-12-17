import { z } from 'zod';

/**
 * Billing (T12, ADR-026). P0 runs on the built-in sandbox provider only: nothing is ever charged.
 * A real provider is a later adapter behind the same API (CROSS-PLATFORM-BILLING: 供應商待選).
 */
export const PAYMENT_PROVIDERS = ['sandbox'] as const;
export const paymentProviderSchema = z.enum(PAYMENT_PROVIDERS);
export type PaymentProvider = z.infer<typeof paymentProviderSchema>;

export const BILLING_PLAN_IDS = ['monthly'] as const;
export const billingPlanIdSchema = z.enum(BILLING_PLAN_IDS);
export type BillingPlanId = z.infer<typeof billingPlanIdSchema>;

export const billingPlanSchema = z.strictObject({
  planId: billingPlanIdSchema,
  /** NT$ per period; 299 is the trial assumption of PRODUCT-PROPOSAL, not a final price. */
  priceTwd: z.int().min(1),
  interval: z.literal('month'),
});
export type BillingPlan = z.infer<typeof billingPlanSchema>;

export const BILLING_PLANS: readonly BillingPlan[] = [
  { planId: 'monthly', priceTwd: 299, interval: 'month' },
];

/** A purchase or a cancellation needs a sign-in within this many seconds (家長重新驗證). */
export const RECENT_AUTH_MAX_AGE_SECONDS = 600;
/** An unpaid checkout expires after this many seconds. */
export const CHECKOUT_TTL_SECONDS = 1800;

export const SUBSCRIPTION_STATUSES = ['active', 'expired', 'refunded'] as const;
export const subscriptionStatusSchema = z.enum(SUBSCRIPTION_STATUSES);
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;

export const subscriptionSummarySchema = z.strictObject({
  planId: billingPlanIdSchema,
  status: subscriptionStatusSchema,
  currentPeriodEnd: z.iso.datetime(),
  /** Cancelled: premium stays until currentPeriodEnd, then the family keeps the free levels. */
  cancelAtPeriodEnd: z.boolean(),
});
export type SubscriptionSummary = z.infer<typeof subscriptionSummarySchema>;

// GET /billing/subscription (parent JWT): the family's plan and entitlement.
export const billingStatusResponseSchema = z.strictObject({
  provider: paymentProviderSchema,
  plans: z.array(billingPlanSchema),
  /** The family's latest subscription, or null if it never subscribed. */
  subscription: subscriptionSummarySchema.nullable(),
  /** Premium levels are open to the family's children right now. */
  premium: z.boolean(),
});
export type BillingStatusResponse = z.infer<typeof billingStatusResponseSchema>;

// POST /billing/checkout (parent JWT, recent sign-in) → where the parent pays.
export const checkoutRequestSchema = z.strictObject({ planId: billingPlanIdSchema });
export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;
export const checkoutResponseSchema = z.strictObject({
  checkoutId: z.uuid(),
  /** Absolute provider URL, or an app path for the sandbox provider's page. */
  checkoutUrl: z.string().min(1),
});
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;

// POST /billing/sandbox/checkouts/{id}/complete (parent JWT; sandbox provider only): the
// sandbox "payment page" result. The server turns it into a signed provider event.
export const sandboxCompleteRequestSchema = z.strictObject({
  result: z.enum(['paid', 'failed']),
});
export type SandboxCompleteRequest = z.infer<typeof sandboxCompleteRequestSchema>;
export const sandboxCompleteResponseSchema = z.strictObject({
  status: z.enum(['completed', 'failed']),
});
export type SandboxCompleteResponse = z.infer<typeof sandboxCompleteResponseSchema>;

// POST /billing/webhook (provider; signature header, no bearer token).
export const webhookResponseSchema = z.strictObject({
  received: z.literal(true),
  duplicate: z.boolean(),
});
export type WebhookResponse = z.infer<typeof webhookResponseSchema>;
