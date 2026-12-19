import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ParentPinSetup } from '@/features/parent/components/ParentPinSetup';
import { ParentPinUnlock } from '@/features/parent/components/ParentPinUnlock';
import { isLockedFor, parentLockStore, useParentLock } from '@/features/parent/model/parent-lock';
import type { ParentServices } from './parent-services';

/** "Forgot PIN" sign-in links return here; the page then asks for a new PIN. */
export const PIN_RESET_PATH = '/parent/children?pin=reset';

function resetUrl(): string {
  return new URL(PIN_RESET_PATH, window.location.origin).toString();
}

/**
 * Parent-area gate (ADR-035, PRD F03 家長區重新驗證). After child mode the parent area of this
 * device is locked for that parent until the family PIN is entered. `?pin=reset` (the "forgot
 * PIN" link) asks for a new PIN; the server accepts it only after a fresh sign-in.
 */
export function ParentGate({
  services,
  children,
}: {
  services: ParentServices;
  children: ReactNode;
}) {
  const { auth, pins } = services;
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const lockedUser = useParentLock();
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [needsFirstPin, setNeedsFirstPin] = useState(false);
  const resetting = new URLSearchParams(search).get('pin') === 'reset';

  useEffect(() => {
    let active = true;
    void auth.currentUserId().then((id) => {
      if (active) setUserId(id);
    });
    const unsubscribe = auth.onChange((id) => setUserId(id));
    return () => {
      active = false;
      unsubscribe();
    };
  }, [auth]);

  const unlockAndStay = () => {
    parentLockStore.unlock();
    setNeedsFirstPin(false);
    if (resetting) void navigate(pathname, { replace: true });
  };

  if (userId === undefined) {
    return (
      <p className="text-parent" role="status">
        載入中…
      </p>
    );
  }
  // Signed out: the page itself sends the parent to /login; nothing of the family is shown.
  if (userId === null) return children;

  if (resetting || needsFirstPin) {
    return (
      <ParentPinSetup
        pins={pins}
        auth={auth}
        returnTo={resetUrl()}
        heading={resetting ? '設定新的家長 PIN' : '設定家長 PIN'}
        intro="孩子離開兒童模式後，要輸入這組 PIN 才能回到家長中心。"
        submitLabel="儲存 PIN"
        onDone={unlockAndStay}
      />
    );
  }

  if (isLockedFor(lockedUser, userId)) {
    return (
      <ParentPinUnlock
        pins={pins}
        auth={auth}
        resetReturnTo={resetUrl()}
        onUnlocked={unlockAndStay}
        onNotSet={() => setNeedsFirstPin(true)}
        onSignOut={() => {
          void auth.signOut().then(() => {
            parentLockStore.unlock();
            return navigate('/login', { replace: true });
          });
        }}
      />
    );
  }
  return children;
}
