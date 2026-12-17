import { useSyncExternalStore } from 'react';

/** Child mode credentials: in memory only, cleared when leaving child mode (FRONTEND-ARCHITECTURE). */
export interface ChildSession {
  childId: string;
  nickname: string;
  token: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

let current: ChildSession | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export const childSessionStore = {
  get: (): ChildSession | null => current,
  set: (session: ChildSession) => {
    current = session;
    emit();
  },
  clear: () => {
    if (current === null) return;
    current = null;
    emit();
  },
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function isExpired(session: ChildSession, now = Date.now()): boolean {
  return session.expiresAt <= now;
}

export function useChildSession(): ChildSession | null {
  return useSyncExternalStore(childSessionStore.subscribe, childSessionStore.get);
}
