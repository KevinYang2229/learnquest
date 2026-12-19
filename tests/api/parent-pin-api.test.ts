import {
  CONSENT_POLICY_VERSION,
  PARENT_PIN_LOCK_SECONDS,
  PARENT_PIN_MAX_ATTEMPTS,
  RECENT_AUTH_MAX_AGE_SECONDS,
  apiErrorSchema,
  parentPinStatusResponseSchema,
  verifyParentPinResponseSchema,
} from '@learnquest/contracts';
import {
  createAdminStore,
  createApi,
  createChildTokens,
  createParentGateway,
  createPinStore,
  createPlayStore,
} from '@learnquest/edge';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, anonClient, cleanup, createParent, env, type TestParent } from '../rls/support';

// Parent PIN (ADR-035) against the DEV database: the real bcrypt hash, the counting and locking
// transaction, least privilege on family_pins, and no reach into another family.
let clock = () => new Date();
let api: (request: Request) => Promise<Response>;
let a: TestParent;
let b: TestParent;
let jwtA: string;
let jwtB: string;
let familyA: string;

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

async function verify(token: string, pin: string) {
  const response = await call('POST', '/family/pin/verify', token, { pin });
  expect(response.status).toBe(200);
  return verifyParentPinResponseSchema.parse(await response.json());
}

/** Minutes after the parents signed in (sign-in time is in the JWT, refreshes do not move it). */
function minutesLater(minutes: number) {
  const at = Date.now() + minutes * 60_000;
  clock = () => new Date(at);
}

beforeAll(async () => {
  api = createApi({
    parents: createParentGateway(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY),
    store: createPlayStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY),
    admin: createAdminStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY),
    pins: createPinStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY),
    tokens: await createChildTokens(`api-test-${crypto.randomUUID()}-${crypto.randomUUID()}`),
    allowedOrigins: [],
    now: () => clock(),
  });
  a = await createParent('pin-a');
  b = await createParent('pin-b');
  const consent = await a.db.rpc('accept_consent', { p_policy_version: CONSENT_POLICY_VERSION });
  if (consent.error) throw consent.error;
  familyA = consent.data;
  const consentB = await b.db.rpc('accept_consent', { p_policy_version: CONSENT_POLICY_VERSION });
  if (consentB.error) throw consentB.error;
  jwtA = await jwtOf(a);
  jwtB = await jwtOf(b);
});

afterAll(async () => {
  await cleanup(); // users → families → family_pins (cascade)
});

describe('parent PIN (ADR-035, DEV database)', () => {
  it('sets the first PIN and stores only a bcrypt hash', async () => {
    clock = () => new Date();
    const before = await call('GET', '/family/pin', jwtA);
    expect(parentPinStatusResponseSchema.parse(await before.json())).toEqual({
      isSet: false,
      lockedUntil: null,
    });
    expect((await call('POST', '/family/pin', jwtA, { pin: '2468' })).status).toBe(200);
    const row = await admin
      .from('family_pins')
      .select('pin_hash, failed_attempts')
      .eq('family_id', familyA)
      .single();
    if (row.error) throw row.error;
    expect(row.data.pin_hash).not.toContain('2468');
    expect(row.data.pin_hash).toMatch(/^\$2[aby]\$08\$/);
    expect(await verify(jwtA, '2468')).toEqual({ outcome: 'ok' });
  });

  it('counts wrong entries, locks even the right PIN, and opens again after the lock', async () => {
    clock = () => new Date();
    for (let left = PARENT_PIN_MAX_ATTEMPTS - 1; left >= 1; left -= 1) {
      expect(await verify(jwtA, '0000')).toEqual({
        outcome: 'incorrect',
        remainingAttempts: left,
      });
    }
    const locked = await verify(jwtA, '0000');
    expect(locked.outcome).toBe('locked');
    expect((await verify(jwtA, '2468')).outcome).toBe('locked');
    const status = parentPinStatusResponseSchema.parse(
      await (await call('GET', '/family/pin', jwtA)).json(),
    );
    expect(status.lockedUntil).not.toBeNull();

    minutesLater(PARENT_PIN_LOCK_SECONDS / 60 + 1);
    expect(await verify(jwtA, '2468')).toEqual({ outcome: 'ok' });
  });

  it('changing the PIN needs a recent sign-in', async () => {
    minutesLater(RECENT_AUTH_MAX_AGE_SECONDS / 60 + 1);
    const stale = await call('POST', '/family/pin', jwtA, { pin: '1357' });
    expect(stale.status).toBe(403);
    expect(apiErrorSchema.parse(await stale.json()).code).toBe('reauth_required');
    expect(await verify(jwtA, '2468')).toEqual({ outcome: 'ok' });

    clock = () => new Date();
    expect((await call('POST', '/family/pin', jwtA, { pin: '1357' })).status).toBe(200);
    expect(await verify(jwtA, '1357')).toEqual({ outcome: 'ok' });
  });

  it('never reaches another family', async () => {
    clock = () => new Date();
    expect(await verify(jwtB, '1357')).toEqual({ outcome: 'not_set' });
    expect((await call('POST', '/family/pin', jwtB, { pin: '9753' })).status).toBe(200);
    expect(await verify(jwtA, '1357')).toEqual({ outcome: 'ok' });
    expect((await verify(jwtA, '9753')).outcome).toBe('incorrect');
    expect(await verify(jwtA, '1357')).toEqual({ outcome: 'ok' });
  });

  it('family_pins and the PIN functions are server-only', async () => {
    for (const db of [a.db, b.db, anonClient()]) {
      const read = await db.from('family_pins').select('*');
      expect(read.error?.code).toBe('42501');
      const write = await db.from('family_pins').insert({ family_id: familyA, pin_hash: 'x' });
      expect(write.error?.code).toBe('42501');
      const set = await db.rpc('set_family_pin', {
        p_family_id: familyA,
        p_pin: '0000',
        p_replace: true,
      });
      expect(set.error?.code).toBe('42501');
      const check = await db.rpc('verify_family_pin', {
        p_family_id: familyA,
        p_pin: '1357',
        p_now: new Date().toISOString(),
        p_max_attempts: 5,
        p_lock_seconds: 900,
      });
      expect(check.error?.code).toBe('42501');
      const status = await db.rpc('family_pin_status', {
        p_family_id: familyA,
        p_now: new Date().toISOString(),
      });
      expect(status.error?.code).toBe('42501');
    }
    clock = () => new Date();
    expect(await verify(jwtA, '1357')).toEqual({ outcome: 'ok' });
  });
});
