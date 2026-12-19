import {
  CONSENT_POLICY_VERSION,
  RECENT_AUTH_MAX_AGE_SECONDS,
  apiErrorSchema,
  billingStatusResponseSchema,
  checkoutResponseSchema,
  childSessionResponseSchema,
  levelListResponseSchema,
  webhookResponseSchema,
} from '@learnquest/contracts';
import {
  createAdminStore,
  createApi,
  createBillingStore,
  createChildTokens,
  createParentGateway,
  createPlayStore,
  createSandboxGateway,
  SANDBOX_SIGNATURE_HEADER,
  type SandboxEvent,
  type SandboxGateway,
} from '@learnquest/edge';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, anonClient, cleanup, createParent, env, type TestParent } from '../rls/support';
import { deleteLevels, grantStaff, publishVersion } from '../support/content-admin';

// T12 against the DEV database: the real billing_apply_event transaction, RLS on the billing
// tables, and the entitlement as the child's API sees it. Event ids carry RUN for cleanup.
const RUN = `t12-${crypto.randomUUID().slice(0, 8)}`;
const SLUG = `api-premium-${crypto.randomUUID().slice(0, 8)}`;
const SECRET = `api-test-webhook-${crypto.randomUUID()}`;
const level = {
  schemaVersion: 1,
  levelId: SLUG,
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
const scoring = { levelId: SLUG, rules: { t1: { expectedCounts: [3, 3] } } };

let gateway: SandboxGateway;
let clock = () => new Date();
let api: (request: Request) => Promise<Response>;
let a: TestParent;
let b: TestParent;
let jwtA: string;
let jwtB: string;
let childA: string;
let childB: string;
let levelUuid: string;

async function jwtOf(parent: TestParent): Promise<string> {
  const { data } = await parent.db.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('no parent session');
  return token;
}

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

async function send(event: SandboxEvent, signedAt = clock()) {
  const delivery = await gateway.sign(event, signedAt);
  return api(
    new Request('https://edge.test/functions/v1/api/v1/billing/webhook', {
      method: 'POST',
      headers: { [SANDBOX_SIGNATURE_HEADER]: delivery.signature },
      body: delivery.body,
    }),
  );
}

const event = (
  type: SandboxEvent['type'],
  data: SandboxEvent['data'],
  created = clock(),
): SandboxEvent => ({
  id: `evt_${RUN}-${crypto.randomUUID()}`,
  created: created.toISOString(),
  type,
  data,
});

async function code(response: Response) {
  return apiErrorSchema.parse(await response.json()).code;
}

async function status(jwt = jwtA) {
  const response = await call('GET', '/billing/subscription', jwt);
  expect(response.status).toBe(200);
  return billingStatusResponseSchema.parse(await response.json());
}

async function childToken(jwt: string, childId: string) {
  const response = await call('POST', '/child-sessions', jwt, { childId });
  return childSessionResponseSchema.parse(await response.json()).scopedToken;
}

async function premiumLevel(jwt: string, childId: string) {
  const token = await childToken(jwt, childId);
  const map = levelListResponseSchema.parse(await (await call('GET', '/levels', token)).json());
  const play = await call('POST', '/sessions', token, { childId, levelId: SLUG });
  return { locked: map.levels.find((l) => l.levelId === SLUG)?.locked, play: play.status };
}

async function subscriptionOf(parent: TestParent) {
  const family = await admin
    .from('family_members')
    .select('family_id')
    .eq('user_id', parent.userId)
    .single();
  if (family.error) throw family.error;
  const sub = await admin
    .from('subscriptions')
    .select('external_id, status, cancel_at_period_end')
    .eq('family_id', family.data.family_id)
    .order('created_at', { ascending: false })
    .limit(1)
    .single();
  if (sub.error) throw sub.error;
  return sub.data;
}

beforeAll(async () => {
  gateway = await createSandboxGateway(SECRET, () => `${RUN}-${crypto.randomUUID()}`);
  api = createApi({
    parents: createParentGateway(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY),
    store: createPlayStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY),
    admin: createAdminStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY),
    billing: { store: createBillingStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY), gateway },
    tokens: await createChildTokens(`api-test-${crypto.randomUUID()}-${crypto.randomUUID()}`),
    allowedOrigins: [],
    now: () => clock(),
  });
  const [author, reviewer] = [await createParent('t12-author'), await createParent('t12-reviewer')];
  const staff = { authorId: author.userId, reviewerId: reviewer.userId };
  await grantStaff(admin, staff);
  a = await createParent('t12-a');
  b = await createParent('t12-b');
  for (const parent of [a, b]) {
    const { error } = await parent.db.rpc('accept_consent', {
      p_policy_version: CONSENT_POLICY_VERSION,
    });
    if (error) throw error;
  }
  jwtA = await jwtOf(a);
  jwtB = await jwtOf(b);
  for (const [jwt, set] of [
    [jwtA, (id: string) => (childA = id)],
    [jwtB, (id: string) => (childB = id)],
  ] as const) {
    const response = await call('POST', '/children', jwt, { nickname: '小鹿', grade: 3 });
    set(((await response.json()) as { childId: string }).childId);
  }
  const row = await admin
    .from('levels')
    .insert({ slug: SLUG, grade: 3, access_tier: 'premium' })
    .select('id')
    .single();
  if (row.error) throw row.error;
  levelUuid = row.data.id;
  await publishVersion(admin, staff, levelUuid, level, scoring);
});

afterAll(async () => {
  const events = await admin.from('payment_events').delete().like('event_id', `evt_${RUN}-%`);
  if (events.error) throw events.error;
  await cleanup(); // users → families → checkouts, subscriptions (cascade)
  await deleteLevels(admin, [levelUuid]);
});

describe('billing tables are server-only (T12)', () => {
  it('parents and anonymous clients cannot read billing data or apply events', async () => {
    for (const db of [a.db, anonClient()]) {
      for (const table of ['subscriptions', 'billing_checkouts', 'payment_events'] as const) {
        const read = await db.from(table).select('*');
        expect(read.error?.code).toBe('42501');
      }
      const forged = await db.rpc('billing_apply_event', {
        p_provider: 'sandbox',
        p_event_id: `evt_${RUN}-forged`,
        p_type: 'subscription.renewed',
        p_occurred_at: new Date().toISOString(),
        p_external_id: 'sub_x',
        p_period_end: '2099-01-01T00:00:00Z',
      });
      expect(forged.error?.code).toBe('42501');
    }
    const insert = await a.db.from('subscriptions').insert({
      family_id: crypto.randomUUID(),
      provider: 'sandbox',
      external_id: 'sub_self',
      plan_id: 'monthly',
      status: 'active',
      current_period_end: '2099-01-01T00:00:00Z',
      last_event_at: new Date().toISOString(),
    });
    expect(insert.error?.code).toBe('42501');
  });
});

describe('subscription lifecycle against the database (T12: 驗簽、取消、重送)', () => {
  it('premium is locked until a paid checkout; only that family is entitled', async () => {
    expect((await status()).premium).toBe(false);
    expect(await premiumLevel(jwtA, childA)).toEqual({ locked: true, play: 403 });

    const { checkoutId } = checkoutResponseSchema.parse(
      await (await call('POST', '/billing/checkout', jwtA, { planId: 'monthly' })).json(),
    );
    // Another family cannot pay for, or learn about, this checkout.
    expect(
      (
        await call('POST', `/billing/sandbox/checkouts/${checkoutId}/complete`, jwtB, {
          result: 'paid',
        })
      ).status,
    ).toBe(403);
    const paid = await call('POST', `/billing/sandbox/checkouts/${checkoutId}/complete`, jwtA, {
      result: 'paid',
    });
    expect(paid.status).toBe(200);

    expect((await status()).premium).toBe(true);
    expect(await premiumLevel(jwtA, childA)).toEqual({ locked: false, play: 200 });
    expect((await status(jwtB)).premium).toBe(false);
    expect(await premiumLevel(jwtB, childB)).toEqual({ locked: true, play: 403 });
    expect(await code(await call('POST', '/billing/checkout', jwtA, { planId: 'monthly' }))).toBe(
      'already_exists',
    );
  });

  it('a stale sign-in must re-verify before cancelling', async () => {
    const real = clock;
    clock = () => new Date(Date.now() + (RECENT_AUTH_MAX_AGE_SECONDS + 60) * 1000);
    try {
      expect(await code(await call('POST', '/billing/cancel', jwtA))).toBe('reauth_required');
    } finally {
      clock = real;
    }
    expect((await subscriptionOf(a)).cancel_at_period_end).toBe(false);
  });

  it('webhooks: duplicates once, older events stale, unknown subscriptions retried, forgeries refused', async () => {
    const { external_id: externalId } = await subscriptionOf(a);
    const renewal = event('subscription.renewed', {
      subscriptionId: externalId,
      periodEnd: new Date(Date.now() + 60 * 86_400_000).toISOString(),
    });
    expect(webhookResponseSchema.parse(await (await send(renewal)).json()).duplicate).toBe(false);
    expect(webhookResponseSchema.parse(await (await send(renewal)).json()).duplicate).toBe(true);
    const stored = await admin.from('payment_events').select('outcome').eq('event_id', renewal.id);
    expect(stored.data).toEqual([{ outcome: 'applied' }]);

    const old = event(
      'subscription.expired',
      { subscriptionId: externalId },
      new Date(Date.now() - 3_600_000),
    );
    expect((await send(old)).status).toBe(200);
    expect((await status()).premium).toBe(true);

    const unknown = event('subscription.canceled', { subscriptionId: `sub_${RUN}-unknown` });
    const retry = await send(unknown);
    expect(retry.status).toBe(409);
    const notRecorded = await admin
      .from('payment_events')
      .select('event_id')
      .eq('event_id', unknown.id);
    expect(notRecorded.data).toEqual([]);

    const forged = await createSandboxGateway(`another-${SECRET}`);
    const delivery = await forged.sign(
      event('subscription.refunded', { subscriptionId: externalId }),
      clock(),
    );
    const refused = await api(
      new Request('https://edge.test/v1/billing/webhook', {
        method: 'POST',
        headers: { [SANDBOX_SIGNATURE_HEADER]: delivery.signature },
        body: delivery.body,
      }),
    );
    expect(refused.status).toBe(401);
    expect((await status()).premium).toBe(true);
  });

  it('cancel keeps premium to the period end; a refund ends it, free levels and records stay', async () => {
    const cancelled = billingStatusResponseSchema.parse(
      await (await call('POST', '/billing/cancel', jwtA)).json(),
    );
    expect(cancelled.premium).toBe(true);
    expect(cancelled.subscription?.cancelAtPeriodEnd).toBe(true);

    const { external_id: externalId } = await subscriptionOf(a);
    await send(event('subscription.refunded', { subscriptionId: externalId }));
    expect(await status()).toMatchObject({ premium: false, subscription: { status: 'refunded' } });
    expect(await premiumLevel(jwtA, childA)).toEqual({ locked: true, play: 403 });
    // The child's earlier session and records are untouched.
    const sessions = await admin.from('sessions').select('id').eq('child_id', childA);
    expect(sessions.data?.length).toBeGreaterThan(0);
  });
});
