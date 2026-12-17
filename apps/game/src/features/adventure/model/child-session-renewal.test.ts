import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { childSessionStore, type ChildSession } from './child-session';
import {
  RENEW_LEAD_MS,
  RENEW_RETRY_MS,
  startChildTokenRenewal,
  type RenewChildToken,
} from './child-session-renewal';

const MINUTE = 60_000;
const START = Date.parse('2026-12-17T08:00:00Z');

function child(overrides: Partial<ChildSession> = {}): ChildSession {
  return {
    childId: '33333333-3333-4333-8333-333333333333',
    nickname: '小兔',
    token: 'token-1',
    expiresAt: START + 15 * MINUTE,
    ...overrides,
  };
}

const fatal = (error: unknown) => error instanceof Error && error.message === 'refused';

let stop: (() => void) | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});

afterEach(() => {
  stop?.();
  stop = null;
  childSessionStore.clear();
  vi.useRealTimers();
});

describe('startChildTokenRenewal', () => {
  it('renews two minutes before expiry and keeps renewing the new token', async () => {
    childSessionStore.set(child());
    let issued = 1;
    const renew = vi.fn<RenewChildToken>(() => {
      issued += 1;
      return Promise.resolve({ token: `token-${issued}`, expiresAt: Date.now() + 15 * MINUTE });
    });
    stop = startChildTokenRenewal(renew, fatal);

    await vi.advanceTimersByTimeAsync(15 * MINUTE - RENEW_LEAD_MS - 1);
    expect(renew).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(renew).toHaveBeenCalledWith(child().childId);
    expect(childSessionStore.get()?.token).toBe('token-2');
    expect(childSessionStore.get()?.nickname).toBe('小兔');

    // A 40-minute level: the token keeps being replaced and never runs out.
    await vi.advanceTimersByTimeAsync(27 * MINUTE);
    expect(renew).toHaveBeenCalledTimes(3);
    const session = childSessionStore.get();
    expect(session?.token).toBe('token-4');
    expect(session && session.expiresAt > Date.now()).toBe(true);
  });

  it('stops for that token when the parent sign-in is refused', async () => {
    childSessionStore.set(child());
    const renew = vi.fn<RenewChildToken>(() => Promise.reject(new Error('refused')));
    stop = startChildTokenRenewal(renew, fatal);

    await vi.advanceTimersByTimeAsync(15 * MINUTE);
    expect(renew).toHaveBeenCalledOnce();
    // The old token is left to expire; PlayLayout then sends the child back (unchanged flow).
    expect(childSessionStore.get()?.token).toBe('token-1');
  });

  it('retries transient failures while the token still lasts', async () => {
    childSessionStore.set(child());
    const renew = vi
      .fn<RenewChildToken>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue({ token: 'token-2', expiresAt: START + 30 * MINUTE });
    stop = startChildTokenRenewal(renew, fatal);

    await vi.advanceTimersByTimeAsync(15 * MINUTE - RENEW_LEAD_MS);
    expect(renew).toHaveBeenCalledOnce();
    expect(childSessionStore.get()?.token).toBe('token-1');
    await vi.advanceTimersByTimeAsync(RENEW_RETRY_MS);
    expect(renew).toHaveBeenCalledTimes(2);
    expect(childSessionStore.get()?.token).toBe('token-2');
  });

  it('gives up when no retry fits before expiry', async () => {
    childSessionStore.set(child({ expiresAt: START + RENEW_RETRY_MS - 1 }));
    const renew = vi.fn<RenewChildToken>(() => Promise.reject(new Error('network')));
    stop = startChildTokenRenewal(renew, fatal);

    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(renew).toHaveBeenCalledOnce();
  });

  it('does not loop when a fresh token is already due (clock skew)', async () => {
    childSessionStore.set(child());
    // The server's expiry looks only a minute away on this device's clock.
    const renew = vi.fn<RenewChildToken>(() =>
      Promise.resolve({ token: 'skewed', expiresAt: Date.now() + MINUTE }),
    );
    stop = startChildTokenRenewal(renew, fatal);

    await vi.advanceTimersByTimeAsync(15 * MINUTE);
    expect(renew).toHaveBeenCalledOnce();
    expect(childSessionStore.get()?.token).toBe('skewed');
  });

  it('ignores a late answer for a child who already left or changed', async () => {
    childSessionStore.set(child());
    let resolve: (value: { token: string; expiresAt: number }) => void = () => undefined;
    const renew = vi.fn<RenewChildToken>(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    stop = startChildTokenRenewal(renew, fatal);
    await vi.advanceTimersByTimeAsync(15 * MINUTE - RENEW_LEAD_MS);
    expect(renew).toHaveBeenCalledOnce();

    childSessionStore.set(child({ childId: '66666666-6666-4666-8666-666666666666', token: 'b' }));
    resolve({ token: 'late', expiresAt: Date.now() + 15 * MINUTE });
    await vi.advanceTimersByTimeAsync(0);
    expect(childSessionStore.get()?.token).toBe('b');
  });

  it('stop() cancels the pending renewal', async () => {
    childSessionStore.set(child());
    const renew = vi.fn<RenewChildToken>();
    startChildTokenRenewal(renew, fatal)();

    await vi.advanceTimersByTimeAsync(15 * MINUTE);
    expect(renew).not.toHaveBeenCalled();
  });

  it('does nothing without a child session', async () => {
    const renew = vi.fn<RenewChildToken>();
    stop = startChildTokenRenewal(renew, fatal);
    await vi.advanceTimersByTimeAsync(30 * MINUTE);
    expect(renew).not.toHaveBeenCalled();
  });
});
