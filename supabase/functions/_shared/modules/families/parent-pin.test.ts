import {
  PARENT_PIN_LOCK_SECONDS,
  PARENT_PIN_MAX_ATTEMPTS,
  RECENT_AUTH_MAX_AGE_SECONDS,
  apiErrorSchema,
  parentPinStatusResponseSchema,
  verifyParentPinResponseSchema,
} from '@learnquest/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '../../app';
import { createChildTokens } from '../../auth/child-token';
import { FakeAdminStore } from '../../testing/fake-admin';
import { FakePinStore } from '../../testing/fake-pins';
import { FakeParents, FakeStore } from '../../testing/fakes';

const FAMILY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FAMILY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

let time: number;
let parents: FakeParents;
let pins: FakePinStore;
let api: (request: Request) => Promise<Response>;

beforeEach(async () => {
  time = Date.parse('2026-12-19T09:00:00.000Z');
  const store = new FakeStore();
  parents = new FakeParents(store);
  pins = new FakePinStore();
  // Signed in an hour ago: fine for the first PIN, too old to change one.
  const longAgo = new Date(time - 3600 * 1000);
  parents.users.set('jwt-a', {
    userId: 'parent-a',
    familyId: FAMILY_A,
    consented: true,
    signedInAt: longAgo,
  });
  parents.users.set('jwt-b', {
    userId: 'parent-b',
    familyId: FAMILY_B,
    consented: true,
    signedInAt: longAgo,
  });
  parents.users.set('jwt-new', { userId: 'parent-new', familyId: null, consented: false });
  api = createApi({
    parents,
    store,
    admin: new FakeAdminStore(store),
    pins,
    tokens: await createChildTokens('test-signing-key-0123456789abcdef-xyz'),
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

async function verify(token: string, pin: string) {
  const response = await call('POST', '/family/pin/verify', token, { pin });
  expect(response.status).toBe(200);
  return verifyParentPinResponseSchema.parse(await response.json());
}

async function errorCode(response: Response) {
  return apiErrorSchema.parse(await response.json()).code;
}

function signInNow(token: string) {
  const user = parents.users.get(token);
  if (!user) throw new Error(`unknown ${token}`);
  parents.users.set(token, { ...user, signedInAt: new Date(time) });
}

describe('parent PIN (ADR-035)', () => {
  it('needs a signed-in parent with a family', async () => {
    expect((await call('GET', '/family/pin')).status).toBe(401);
    const noFamily = await call('GET', '/family/pin', 'jwt-new');
    expect(noFamily.status).toBe(403);
    expect(await errorCode(noFamily)).toBe('forbidden');
  });

  it('sets the first PIN without a fresh sign-in', async () => {
    const before = await call('GET', '/family/pin', 'jwt-a');
    expect(parentPinStatusResponseSchema.parse(await before.json())).toEqual({
      isSet: false,
      lockedUntil: null,
    });
    const set = await call('POST', '/family/pin', 'jwt-a', { pin: '2468' });
    expect(set.status).toBe(200);
    expect(parentPinStatusResponseSchema.parse(await set.json()).isSet).toBe(true);
    expect(await verify('jwt-a', '2468')).toEqual({ outcome: 'ok' });
  });

  it('rejects malformed PINs without counting them', async () => {
    await call('POST', '/family/pin', 'jwt-a', { pin: '2468' });
    for (const pin of ['123', '1234567', 'abcd']) {
      expect((await call('POST', '/family/pin', 'jwt-a', { pin })).status).toBe(400);
      expect((await call('POST', '/family/pin/verify', 'jwt-a', { pin })).status).toBe(400);
    }
    expect(await verify('jwt-a', '1111')).toEqual({
      outcome: 'incorrect',
      remainingAttempts: PARENT_PIN_MAX_ATTEMPTS - 1,
    });
  });

  it('changing a PIN needs a recent sign-in, then clears the lock', async () => {
    await call('POST', '/family/pin', 'jwt-a', { pin: '2468' });
    const stale = await call('POST', '/family/pin', 'jwt-a', { pin: '1357' });
    expect(stale.status).toBe(403);
    expect(await errorCode(stale)).toBe('reauth_required');
    expect(await verify('jwt-a', '2468')).toEqual({ outcome: 'ok' });

    for (let i = 0; i < PARENT_PIN_MAX_ATTEMPTS; i += 1) await verify('jwt-a', '0000');
    expect((await verify('jwt-a', '2468')).outcome).toBe('locked');

    signInNow('jwt-a');
    time += (RECENT_AUTH_MAX_AGE_SECONDS - 1) * 1000;
    expect((await call('POST', '/family/pin', 'jwt-a', { pin: '1357' })).status).toBe(200);
    expect(await verify('jwt-a', '1357')).toEqual({ outcome: 'ok' });
    expect((await verify('jwt-a', '2468')).outcome).toBe('incorrect');
  });

  it('locks after too many wrong entries, even for the right PIN, until the lock ends', async () => {
    await call('POST', '/family/pin', 'jwt-a', { pin: '2468' });
    for (let left = PARENT_PIN_MAX_ATTEMPTS - 1; left >= 1; left -= 1) {
      expect(await verify('jwt-a', '0000')).toEqual({
        outcome: 'incorrect',
        remainingAttempts: left,
      });
    }
    const until = new Date(time + PARENT_PIN_LOCK_SECONDS * 1000).toISOString();
    expect(await verify('jwt-a', '0000')).toEqual({ outcome: 'locked', lockedUntil: until });
    expect(await verify('jwt-a', '2468')).toEqual({ outcome: 'locked', lockedUntil: until });
    const status = await call('GET', '/family/pin', 'jwt-a');
    expect(parentPinStatusResponseSchema.parse(await status.json()).lockedUntil).toBe(until);

    time += PARENT_PIN_LOCK_SECONDS * 1000;
    expect(await verify('jwt-a', '2468')).toEqual({ outcome: 'ok' });
  });

  it('a right PIN resets the count of wrong entries', async () => {
    await call('POST', '/family/pin', 'jwt-a', { pin: '2468' });
    await verify('jwt-a', '0000');
    await verify('jwt-a', '0000');
    await verify('jwt-a', '2468');
    expect(await verify('jwt-a', '0000')).toEqual({
      outcome: 'incorrect',
      remainingAttempts: PARENT_PIN_MAX_ATTEMPTS - 1,
    });
  });

  it('never reaches another family: status, check, set and lock stay per family', async () => {
    await call('POST', '/family/pin', 'jwt-a', { pin: '2468' });
    expect(await verify('jwt-b', '2468')).toEqual({ outcome: 'not_set' });
    const statusB = await call('GET', '/family/pin', 'jwt-b');
    expect(parentPinStatusResponseSchema.parse(await statusB.json()).isSet).toBe(false);

    // B's first PIN is B's own; A's PIN is unchanged.
    expect((await call('POST', '/family/pin', 'jwt-b', { pin: '1357' })).status).toBe(200);
    expect(await verify('jwt-a', '2468')).toEqual({ outcome: 'ok' });
    expect((await verify('jwt-a', '1357')).outcome).toBe('incorrect');

    // B locking its own PIN does not lock A.
    for (let i = 0; i < PARENT_PIN_MAX_ATTEMPTS; i += 1) await verify('jwt-b', '0000');
    expect((await verify('jwt-b', '1357')).outcome).toBe('locked');
    expect(await verify('jwt-a', '2468')).toEqual({ outcome: 'ok' });
  });

  it('answers internal when the PIN store is not configured', async () => {
    const store = new FakeStore();
    const plain = createApi({
      parents,
      store,
      admin: new FakeAdminStore(store),
      tokens: await createChildTokens('test-signing-key-0123456789abcdef-xyz'),
      allowedOrigins: [],
    });
    const response = await plain(
      new Request('https://edge.test/functions/v1/api/v1/family/pin', {
        headers: { Authorization: 'Bearer jwt-a' },
      }),
    );
    expect(response.status).toBe(500);
  });
});
