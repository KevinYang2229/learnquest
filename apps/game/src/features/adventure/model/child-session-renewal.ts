import { childSessionStore } from './child-session';

/** Renew this long before the child token expires (tokens live 15 minutes, ADR-028). */
export const RENEW_LEAD_MS = 2 * 60_000;
/** After a transient failure (network, 5xx), try again this much later while the token lasts. */
export const RENEW_RETRY_MS = 30_000;

/** Issues a fresh child token for the same child with the parent's sign-in on this device. */
export type RenewChildToken = (childId: string) => Promise<{ token: string; expiresAt: number }>;

export interface RenewalTimers {
  now: () => number;
  setTimeout: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (handle: ReturnType<typeof setTimeout>) => void;
}

const browserTimers: RenewalTimers = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle),
};

/**
 * Keeps the child token in childSessionStore fresh while child mode is open. A refusal
 * (`isFatal`: the parent signed out or lost access) stops renewal for that token, so it simply
 * expires and the child goes back to the parent area as before. Returns a stop function.
 */
export function startChildTokenRenewal(
  renew: RenewChildToken,
  isFatal: (error: unknown) => boolean,
  timers: RenewalTimers = browserTimers,
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  /** The token a failure stopped renewal for; a new token (e.g. a new child) starts again. */
  let gaveUpOn: string | null = null;

  const cancel = () => {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
  };

  const attempt = (childId: string, token: string) => {
    timer = null;
    renew(childId).then(
      (next) => {
        const current = childSessionStore.get();
        if (stopped || current?.childId !== childId || current.token !== token) return;
        // A token that would need renewing again at once means the clocks disagree: keep it, but
        // stop here instead of looping; it then expires like before.
        if (next.expiresAt - timers.now() <= RENEW_LEAD_MS) gaveUpOn = next.token;
        childSessionStore.set({ ...current, token: next.token, expiresAt: next.expiresAt });
      },
      (error: unknown) => {
        const current = childSessionStore.get();
        if (stopped || current?.childId !== childId || current.token !== token) return;
        if (isFatal(error) || timers.now() + RENEW_RETRY_MS >= current.expiresAt) {
          gaveUpOn = token;
          return;
        }
        timer = timers.setTimeout(() => attempt(childId, token), RENEW_RETRY_MS);
      },
    );
  };

  const schedule = () => {
    cancel();
    const session = childSessionStore.get();
    if (stopped || !session || session.token === gaveUpOn) return;
    const delay = Math.max(0, session.expiresAt - RENEW_LEAD_MS - timers.now());
    const { childId, token } = session;
    timer = timers.setTimeout(() => attempt(childId, token), delay);
  };

  const unsubscribe = childSessionStore.subscribe(schedule);
  schedule();
  return () => {
    stopped = true;
    cancel();
    unsubscribe();
  };
}
