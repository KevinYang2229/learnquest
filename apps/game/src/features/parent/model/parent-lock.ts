import { useSyncExternalStore } from 'react';

/**
 * Parent-area lock (ADR-035, PRD F03 家長區重新驗證). Starting child mode locks the parent area on
 * this device for that parent; only the family PIN (checked by the server) unlocks it. The lock
 * is kept in localStorage so leaving child mode, an expired child token, a reload or typing a
 * parent URL all land on the PIN screen. It is a UI gate against children, not a security
 * boundary: payments and data rights still need a fresh sign-in on the server.
 */
export const PARENT_LOCK_KEY = 'learnquest.parent-lock';

const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function emit() {
  for (const listener of listeners) listener();
}

export const parentLockStore = {
  /** The user id the parent area is locked for, or null when unlocked. */
  get: (): string | null => storage()?.getItem(PARENT_LOCK_KEY) ?? null,
  lock: (userId: string) => {
    storage()?.setItem(PARENT_LOCK_KEY, userId);
    emit();
  },
  unlock: () => {
    storage()?.removeItem(PARENT_LOCK_KEY);
    emit();
  },
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    // Another tab locking or unlocking the parent area.
    const onStorage = (event: StorageEvent) => {
      if (event.key === PARENT_LOCK_KEY || event.key === null) listener();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', onStorage);
    };
  },
};

/** Whether the parent area is locked for this signed-in parent. */
export function isLockedFor(lockedUser: string | null, userId: string | null): boolean {
  return lockedUser !== null && userId !== null && lockedUser === userId;
}

export function useParentLock(): string | null {
  return useSyncExternalStore(parentLockStore.subscribe, parentLockStore.get, () => null);
}
