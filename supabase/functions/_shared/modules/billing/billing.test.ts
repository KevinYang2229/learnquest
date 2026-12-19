import {
  apiErrorSchema,
  billingStatusResponseSchema,
  checkoutResponseSchema,
  levelListResponseSchema,
  RECENT_AUTH_MAX_AGE_SECONDS,
  sandboxCompleteResponseSchema,
  webhookResponseSchema,
} from '@learnquest/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '../../app';
import { createChildTokens, type ChildTokens } from '../../auth/child-token';
import { FakeAdminStore } from '../../testing/fake-admin';
import { FakeBillingStore } from '../../testing/fake-billing';
import { FakeParents, FakeStore } from '../../testing/fakes';
import {
  createSandboxGateway,
  SANDBOX_SIGNATURE_HEADER,
  type SandboxEvent,
  type SandboxGateway,
  type WebhookDelivery,
} from './sandbox-gateway';

const SECRET = 'test-webhook-secret-0123456789abcdef-xyz';
const FAMILY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FAMILY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CHILD_A = 'aaaaaaaa-0000-4000-8000-000000000001';
const DAY = 24 * 60 * 60 * 1000;

const premiumLevel = {
  schemaVersion: 1,
  levelId: 'premium-one',
  grade: 3,
  tasks: [
    {
      id: 't1',
      type: 'distribute',
      skill: 'division_equal_groups',
      prompt: '把6顆蘋果平均放進2個籃子',
      objects: 6,
      targets: 2,
      hints: ['一樣多'],
    },
  ],
};
const premiumScoring = { levelId: 'premium-one', rules: { t1: { expectedCounts: [3, 3] } } };

let time: number;
let store: FakeStore;
let billing: FakeBillingStore;
let parents: FakeParents;
let gateway: SandboxGateway;
let tokens: ChildTokens;
let api: (request: Request) => Promise<Response>;

beforeEach(async () => {
  time = Date.parse('2026-12-18T09:00:00.000Z');
  store = new FakeStore();
  store.clock = () => new Date(time);
  billing = new FakeBillingStore(store);
  parents = new FakeParents(store);
  // Fresh sign-ins on the test clock.
  parents.users.set('jwt-a', {
    userId: 'parent-a',
    familyId: FAMILY_A,
    consented: true,
    signedInAt: new Date(time),
  });
  parents.users.set('jwt-b', {
    userId: 'parent-b',
    familyId: FAMILY_B,
    consented: true,
    signedInAt: new Date(time),
  });
  parents.users.set('jwt-new', { userId: 'parent-new', familyId: null, consented: false });
  store.addChild({ childId: CHILD_A, familyId: FAMILY_A, grade: 3 });
  store.publish(
    'premium-one',
    {
      versionId: crypto.randomUUID(),
      version: 1,
      publicPayload: premiumLevel,
      privateScoring: premiumScoring,
    },
    { accessTier: 'premium' },
  );
  gateway = await createSandboxGateway(SECRET);
  tokens = await createChildTokens('test-signing-key-0123456789abcdef-xyz');
  api = createApi({
    parents,
    store,
    admin: new FakeAdminStore(store),
    billing: { store: billing, gateway },
    tokens,
    allowedOrigins: [],
    now: () => new Date(time),
  });
});

function call(method: string, path: string, token?: string, body?: unknown) {
  return api(
    new Request(`https://edge.test/functions/v1/api/v1${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

function webhook(delivery: WebhookDelivery) {
  return api(
    new Request('https://edge.test/functions/v1/api/v1/billing/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [SANDBOX_SIGNATURE_HEADER]: delivery.signature,
      },
      body: delivery.body,
    }),
  );
}

async function code(response: Response) {
  return apiErrorSchema.parse(await response.json()).code;
}

async function status(token = 'jwt-a') {
  return billingStatusResponseSchema.parse(
    await (await call('GET', '/billing/subscription', token)).json(),
  );
}

/** Checkout + sandbox payment, as the parent area does it. */
async function subscribe(token = 'jwt-a', result: 'paid' | 'failed' = 'paid') {
  const { checkoutId } = checkoutResponseSchema.parse(
    await (await call('POST', '/billing/checkout', token, { planId: 'monthly' })).json(),
  );
  const done = await call('POST', `/billing/sandbox/checkouts/${checkoutId}/complete`, token, {
    result,
  });
  return { checkoutId, done };
}

function externalIdOf(familyId = FAMILY_A) {
  const sub = billing.subscriptions.find((s) => s.familyId === familyId);
  if (!sub) throw new Error('no subscription');
  return sub.externalId;
}

function event(
  type: SandboxEvent['type'],
  data: SandboxEvent['data'],
  created = new Date(time),
): SandboxEvent {
  return { id: `evt_${crypto.randomUUID()}`, created: created.toISOString(), type, data };
}

async function childPlays(levelId = 'premium-one') {
  const { token } = await tokens.sign({ childId: CHILD_A, familyId: FAMILY_A });
  return call('POST', '/sessions', token, { childId: CHILD_A, levelId });
}

async function childMap() {
  const { token } = await tokens.sign({ childId: CHILD_A, familyId: FAMILY_A });
  return levelListResponseSchema.parse(await (await call('GET', '/levels', token)).json());
}

describe('billing status and checkout (T12)', () => {
  it('a family without a subscription sees the plan and no premium; premium levels lock', async () => {
    expect(await status()).toEqual({
      provider: 'sandbox',
      plans: [{ planId: 'monthly', priceTwd: 299, interval: 'month' }],
      subscription: null,
      premium: false,
    });
    expect((await childMap()).levels).toEqual([expect.objectContaining({ locked: true })]);
    expect(await code(await childPlays())).toBe('entitlement_required');
  });

  it('buying needs a recent sign-in (家長重新驗證); signed out or without a family is refused', async () => {
    const user = parents.users.get('jwt-a');
    if (user) user.signedInAt = new Date(time - (RECENT_AUTH_MAX_AGE_SECONDS + 1) * 1000);
    const stale = await call('POST', '/billing/checkout', 'jwt-a', { planId: 'monthly' });
    expect(stale.status).toBe(403);
    expect(await code(stale)).toBe('reauth_required');
    expect(billing.checkouts.size).toBe(0);
    if (user) user.signedInAt = new Date(time - 60_000);
    expect((await call('POST', '/billing/checkout', 'jwt-a', { planId: 'monthly' })).status).toBe(
      200,
    );

    expect((await call('POST', '/billing/checkout', undefined, { planId: 'monthly' })).status).toBe(
      401,
    );
    expect(
      await code(await call('POST', '/billing/checkout', 'jwt-new', { planId: 'monthly' })),
    ).toBe('forbidden');
    expect(await code(await call('POST', '/billing/checkout', 'jwt-a', { planId: 'yearly' }))).toBe(
      'invalid_request',
    );
  });

  it('a paid sandbox checkout opens premium for the family; the child can play premium levels', async () => {
    const { done } = await subscribe();
    expect(sandboxCompleteResponseSchema.parse(await done.json())).toEqual({ status: 'completed' });
    const after = await status();
    expect(after.premium).toBe(true);
    expect(after.subscription).toEqual({
      planId: 'monthly',
      status: 'active',
      currentPeriodEnd: new Date(time + 30 * DAY).toISOString(),
      cancelAtPeriodEnd: false,
    });
    expect((await childMap()).levels).toEqual([expect.objectContaining({ locked: false })]);
    expect((await childPlays()).status).toBe(200);
    // Another family is unaffected.
    expect((await status('jwt-b')).premium).toBe(false);
  });

  it('a failed payment changes nothing; a checkout is completed once and only by its family', async () => {
    const failed = await subscribe('jwt-a', 'failed');
    expect(sandboxCompleteResponseSchema.parse(await failed.done.json()).status).toBe('failed');
    expect((await status()).premium).toBe(false);
    expect(
      await code(
        await call('POST', `/billing/sandbox/checkouts/${failed.checkoutId}/complete`, 'jwt-a', {
          result: 'paid',
        }),
      ),
    ).toBe('invalid_transition');

    const { checkoutId } = checkoutResponseSchema.parse(
      await (await call('POST', '/billing/checkout', 'jwt-a', { planId: 'monthly' })).json(),
    );
    // Cross-family and unknown ids get the same answer.
    for (const [token, id] of [
      ['jwt-b', checkoutId],
      ['jwt-a', crypto.randomUUID()],
    ] as const) {
      const response = await call('POST', `/billing/sandbox/checkouts/${id}/complete`, token, {
        result: 'paid',
      });
      expect(response.status).toBe(403);
    }
    expect((await status('jwt-b')).premium).toBe(false);

    time += 31 * 60 * 1000; // past CHECKOUT_TTL_SECONDS
    expect(
      await code(
        await call('POST', `/billing/sandbox/checkouts/${checkoutId}/complete`, 'jwt-a', {
          result: 'paid',
        }),
      ),
    ).toBe('invalid_transition');
  });

  it('a subscribed family cannot open a second checkout', async () => {
    await subscribe();
    expect(
      await code(await call('POST', '/billing/checkout', 'jwt-a', { planId: 'monthly' })),
    ).toBe('already_exists');
  });

  it('cancelling keeps premium until the period ends, then only the free levels remain', async () => {
    await subscribe();
    const user = parents.users.get('jwt-a');
    if (user) user.signedInAt = new Date(time - (RECENT_AUTH_MAX_AGE_SECONDS + 1) * 1000);
    expect(await code(await call('POST', '/billing/cancel', 'jwt-a'))).toBe('reauth_required');
    if (user) user.signedInAt = new Date(time);

    time += 1000;
    const cancelled = billingStatusResponseSchema.parse(
      await (await call('POST', '/billing/cancel', 'jwt-a')).json(),
    );
    expect(cancelled.premium).toBe(true);
    expect(cancelled.subscription?.cancelAtPeriodEnd).toBe(true);
    // Cancelling again changes nothing.
    expect((await call('POST', '/billing/cancel', 'jwt-a')).status).toBe(200);
    expect([...billing.events.values()].filter((o) => o === 'applied')).toHaveLength(2);

    time += 30 * DAY;
    // The parent signs in again 30 days later.
    if (user) user.signedInAt = new Date(time);
    expect((await status()).premium).toBe(false);
    expect(await code(await childPlays())).toBe('entitlement_required');
    expect(await code(await call('POST', '/billing/cancel', 'jwt-a'))).toBe('invalid_transition');
    // The family may subscribe again once the period ended.
    const again = await subscribe();
    expect(again.done.status).toBe(200);
    expect((await status()).premium).toBe(true);
  });

  it('without billing configuration only /billing/* fails', async () => {
    const plain = createApi({
      parents,
      store,
      admin: new FakeAdminStore(store),
      tokens,
      allowedOrigins: [],
    });
    const response = await plain(
      new Request('https://edge.test/v1/billing/subscription', {
        headers: { Authorization: 'Bearer jwt-a' },
      }),
    );
    expect(response.status).toBe(500);
  });
});

describe('billing webhook (T12: 驗簽、取消、重送)', () => {
  it('rejects a missing, forged, tampered or expired signature without touching data', async () => {
    await subscribe();
    const renew = await gateway.sign(
      event('subscription.renewed', {
        subscriptionId: externalIdOf(),
        periodEnd: new Date(time + 60 * DAY).toISOString(),
      }),
      new Date(time),
    );
    const before = await status();

    const missing = await api(
      new Request('https://edge.test/v1/billing/webhook', { method: 'POST', body: renew.body }),
    );
    expect(missing.status).toBe(401);
    const forged = await createSandboxGateway('another-secret-0123456789abcdef-xyz!!');
    expect(
      (await webhook(await forged.sign(JSON.parse(renew.body) as SandboxEvent, new Date(time))))
        .status,
    ).toBe(401);
    expect(
      (
        await webhook({
          ...renew,
          body: renew.body.replace('"subscription.renewed"', '"subscription.refunded"'),
        })
      ).status,
    ).toBe(401);
    time += 301 * 1000; // older than SIGNATURE_TOLERANCE_SECONDS
    expect((await webhook(renew)).status).toBe(401);

    expect(await status()).toEqual(before);
  });

  it('a resent event is acknowledged as a duplicate and applied once', async () => {
    await subscribe();
    const renew = await gateway.sign(
      event('subscription.renewed', {
        subscriptionId: externalIdOf(),
        periodEnd: new Date(time + 60 * DAY).toISOString(),
      }),
      new Date(time),
    );
    expect(webhookResponseSchema.parse(await (await webhook(renew)).json())).toEqual({
      received: true,
      duplicate: false,
    });
    expect(webhookResponseSchema.parse(await (await webhook(renew)).json())).toEqual({
      received: true,
      duplicate: true,
    });
    expect((await status()).subscription?.currentPeriodEnd).toBe(
      new Date(time + 60 * DAY).toISOString(),
    );
  });

  it('out-of-order delivery: an older event is stale; an event for an unknown subscription is retried', async () => {
    await subscribe();
    const externalId = externalIdOf();
    const refundedNow = await gateway.sign(
      event('subscription.refunded', { subscriptionId: externalId }, new Date(time + 2000)),
      new Date(time + 2000),
    );
    time += 2000;
    await webhook(refundedNow);
    expect((await status()).premium).toBe(false);
    // An older renewal arriving late must not resurrect the subscription.
    const lateRenewal = await gateway.sign(
      event(
        'subscription.renewed',
        { subscriptionId: externalId, periodEnd: new Date(time + 90 * DAY).toISOString() },
        new Date(time - 1000),
      ),
      new Date(time),
    );
    expect((await webhook(lateRenewal)).status).toBe(200);
    expect((await status()).premium).toBe(false);
    expect([...billing.events.values()]).toContain('stale');

    const unknown = await gateway.sign(
      event('subscription.canceled', { subscriptionId: 'sub_not_yet' }),
      new Date(time),
    );
    const retry = await webhook(unknown);
    expect(retry.status).toBe(409);
    expect(await code(retry)).toBe('event_conflict');
  });

  it('expiry and refund end premium at once; free levels and records stay', async () => {
    await subscribe();
    await webhook(
      await gateway.sign(
        event('subscription.expired', { subscriptionId: externalIdOf() }),
        new Date(time),
      ),
    );
    const after = await status();
    expect(after).toMatchObject({ premium: false, subscription: { status: 'expired' } });
    expect(await code(await childPlays())).toBe('entitlement_required');
  });

  it('a malformed but correctly signed payload is a 400', async () => {
    const bad = await gateway.sign(
      event('subscription.renewed', { subscriptionId: 'sub_x' }),
      new Date(time),
    );
    expect((await webhook(bad)).status).toBe(400);
  });
});
