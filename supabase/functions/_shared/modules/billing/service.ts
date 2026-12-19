import {
  BILLING_PLANS,
  CHECKOUT_TTL_SECONDS,
  RECENT_AUTH_MAX_AGE_SECONDS,
  checkoutRequestSchema,
  sandboxCompleteRequestSchema,
  type BillingStatusResponse,
  type CheckoutResponse,
  type SandboxCompleteResponse,
  type WebhookResponse,
} from '@learnquest/contracts';
import type {
  ApplyEventOutcome,
  BillingStore,
  ParentGateway,
  SubscriptionRow,
} from '../../db/ports';
import { HttpError } from '../../http/errors';
import { readJson } from '../../http/json';
import type { SandboxGateway, WebhookDelivery } from './sandbox-gateway';

export interface BillingDeps {
  store: BillingStore;
  gateway: SandboxGateway;
}

const MAX_WEBHOOK_BYTES = 16 * 1024;

/** Premium is open while an active subscription's paid period has not ended. */
export function isPremium(row: SubscriptionRow | null, now: Date): boolean {
  return (
    row !== null && row.status === 'active' && Date.parse(row.currentPeriodEnd) > now.getTime()
  );
}

async function parentFamily(
  parents: ParentGateway,
  jwt: string,
): Promise<{ userId: string; familyId: string }> {
  const userId = await parents.userId(jwt);
  if (!userId) throw new HttpError('unauthenticated', 'Parent sign-in required');
  const familyId = await parents.familyOf(jwt);
  if (!familyId) throw new HttpError('forbidden', 'Parent consent is required first');
  return { userId, familyId };
}

/** 家長重新驗證: buying or cancelling needs a sign-in within RECENT_AUTH_MAX_AGE_SECONDS. */
async function requireRecentSignIn(parents: ParentGateway, jwt: string, now: Date): Promise<void> {
  const signedInAt = await parents.authenticatedAt(jwt);
  if (!signedInAt) throw new HttpError('unauthenticated', 'Parent sign-in required');
  if (now.getTime() - signedInAt.getTime() > RECENT_AUTH_MAX_AGE_SECONDS * 1000) {
    throw new HttpError('reauth_required', 'Sign in again to confirm it is you');
  }
}

function status(
  billing: BillingDeps,
  row: SubscriptionRow | null,
  now: Date,
): BillingStatusResponse {
  return {
    provider: billing.gateway.provider,
    plans: [...BILLING_PLANS],
    subscription: row && {
      planId: row.planId,
      status: row.status,
      currentPeriodEnd: row.currentPeriodEnd,
      cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    },
    premium: isPremium(row, now),
  };
}

/** Verifies and applies one provider delivery (webhook or sandbox provider). */
async function deliver(
  billing: BillingDeps,
  delivery: WebhookDelivery,
  now: Date,
): Promise<ApplyEventOutcome> {
  const event = await billing.gateway.verify(delivery, now);
  if (event === 'bad_signature') throw new HttpError('unauthenticated', 'Invalid signature');
  if (event === 'bad_payload') throw new HttpError('invalid_request', 'Unknown event payload');
  return billing.store.applyEvent(event);
}

/** GET /billing/subscription */
export async function billingStatus(
  parents: ParentGateway,
  billing: BillingDeps,
  jwt: string,
  now: Date,
): Promise<BillingStatusResponse> {
  const { familyId } = await parentFamily(parents, jwt);
  return status(billing, await billing.store.latestSubscription(familyId), now);
}

/** POST /billing/checkout: opens a checkout for the parent's family. */
export async function createCheckout(
  parents: ParentGateway,
  billing: BillingDeps,
  jwt: string,
  request: Request,
  now: Date,
): Promise<CheckoutResponse> {
  const { userId, familyId } = await parentFamily(parents, jwt);
  await requireRecentSignIn(parents, jwt, now);
  const { planId } = await readJson(request, checkoutRequestSchema);
  if (isPremium(await billing.store.latestSubscription(familyId), now)) {
    throw new HttpError('already_exists', 'The family already has a subscription');
  }
  const { checkoutId } = await billing.store.createCheckout({
    familyId,
    createdBy: userId,
    provider: billing.gateway.provider,
    planId,
    expiresAt: new Date(now.getTime() + CHECKOUT_TTL_SECONDS * 1000).toISOString(),
  });
  return { checkoutId, checkoutUrl: billing.gateway.checkoutUrl(checkoutId) };
}

/**
 * POST /billing/sandbox/checkouts/{id}/complete: the sandbox payment page. The result becomes a
 * signed provider event; the entitlement changes only when that event is verified and applied.
 */
export async function completeSandboxCheckout(
  parents: ParentGateway,
  billing: BillingDeps,
  jwt: string,
  checkoutId: string,
  request: Request,
  now: Date,
): Promise<SandboxCompleteResponse> {
  const { familyId } = await parentFamily(parents, jwt);
  const { result } = await readJson(request, sandboxCompleteRequestSchema);
  const checkout = await billing.store.findCheckout(checkoutId);
  // Another family's checkout and an unknown id get the same answer.
  if (!checkout || checkout.familyId !== familyId) {
    throw new HttpError('forbidden', 'Checkout is not part of your family');
  }
  if (checkout.status !== 'open' || Date.parse(checkout.expiresAt) <= now.getTime()) {
    throw new HttpError('invalid_transition', 'Checkout is no longer open');
  }
  const outcome = await deliver(
    billing,
    await billing.gateway.checkoutResult(checkoutId, result, now),
    now,
  );
  if (outcome === 'already_subscribed') {
    throw new HttpError('already_exists', 'The family already has a subscription');
  }
  return { status: result === 'paid' ? 'completed' : 'failed' };
}

/** POST /billing/cancel: premium stays until the paid period ends; free levels stay forever. */
export async function cancelSubscription(
  parents: ParentGateway,
  billing: BillingDeps,
  jwt: string,
  now: Date,
): Promise<BillingStatusResponse> {
  const { familyId } = await parentFamily(parents, jwt);
  await requireRecentSignIn(parents, jwt, now);
  const current = await billing.store.latestSubscription(familyId);
  if (!current || !isPremium(current, now)) {
    throw new HttpError('invalid_transition', 'There is no active subscription');
  }
  if (!current.cancelAtPeriodEnd) {
    await deliver(billing, await billing.gateway.cancellation(current.externalId, now), now);
  }
  return status(billing, await billing.store.latestSubscription(familyId), now);
}

/** POST /billing/webhook: signature first, then dedupe and apply in one transaction. */
export async function receiveWebhook(
  billing: BillingDeps,
  request: Request,
  now: Date,
): Promise<WebhookResponse> {
  const signature = request.headers.get(billing.gateway.signatureHeader);
  if (!signature) throw new HttpError('unauthenticated', 'Missing signature');
  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > MAX_WEBHOOK_BYTES) {
    throw new HttpError('invalid_request', 'Body too large');
  }
  const outcome = await deliver(billing, { body, signature }, now);
  // Not recorded: the provider retries until the subscription it refers to exists.
  if (outcome === 'unknown_subscription') {
    throw new HttpError('event_conflict', 'Subscription not known yet; retry later');
  }
  return { received: true, duplicate: outcome === 'duplicate' };
}
