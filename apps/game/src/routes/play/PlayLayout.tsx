import { Button } from '@learnquest/ui';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, Outlet, useNavigate } from 'react-router';
import { createPlayApi, type ChildCredentials } from '@/features/adventure/api/play-api';
import {
  childSessionStore,
  isExpired,
  useChildSession,
} from '@/features/adventure/model/child-session';
import {
  startChildTokenRenewal,
  type RenewChildToken,
} from '@/features/adventure/model/child-session-renewal';
import { ApiFailure, apiBaseUrl, createApiClient } from '@/services/api/client';
import { useParentServices } from '../parent/parent-services';
import { ChildTokenRenewerContext, usePlayApiFactory, type PlayContext } from './play-context';

const EXPIRED_PATH = '/parent/children?play=expired';

function defaultFactory() {
  const baseUrl = apiBaseUrl();
  if (!baseUrl) return null;
  const client = createApiClient(baseUrl);
  return (child: ChildCredentials) => createPlayApi(client, child);
}

/** The parent signed out or lost access to this child: stop renewing and let the token expire. */
function refused(error: unknown): boolean {
  return error instanceof ApiFailure && (error.status === 401 || error.status === 403);
}

/** Renewal through the parent's sign-in on this device, unless a test injected one. */
function useRenewer(): RenewChildToken | null {
  const injected = useContext(ChildTokenRenewerContext);
  const services = useParentServices();
  return useMemo(() => {
    if (injected !== undefined) return injected;
    if (!services) return null;
    return async (childId) => {
      const issued = await services.startChildSession(childId);
      return { token: issued.scopedToken, expiresAt: Date.parse(issued.expiresAt) };
    };
  }, [injected, services]);
}

/**
 * Leaves child mode: navigate first, then drop the token. While leaving, the layout renders
 * nothing, so the "no token" redirect cannot override the destination.
 */
function useLeave() {
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const leave = useCallback(
    (to: string) => {
      setLeaving(true);
      void Promise.resolve(navigate(to, { replace: true })).then(() => childSessionStore.clear());
    },
    [navigate],
  );
  return { leaving, leave };
}

function ExpiredRedirect({ leave }: { leave: (to: string) => void }) {
  useEffect(() => leave(EXPIRED_PATH), [leave]);
  return null;
}

/**
 * Child mode (/play/*): needs a child token issued from the parent area. While playing, the token
 * is renewed in the background with the parent's sign-in (ADR-028). Without a token, or once it
 * expires, the child goes back to the parent entry (USER-FLOW). Leaving clears the token.
 */
export function PlayLayout() {
  const session = useChildSession();
  const injected = usePlayApiFactory();
  const { leaving, leave } = useLeave();
  const factory = useMemo(() => (injected === undefined ? defaultFactory() : injected), [injected]);
  const expire = useCallback(() => leave(EXPIRED_PATH), [leave]);
  const renew = useRenewer();
  const childId = session?.childId ?? null;

  // One API per child: it reads the newest token per request, so a renewal never reloads a level.
  const api = useMemo(
    () =>
      childId && factory
        ? factory({ childId, token: () => childSessionStore.get()?.token ?? '' })
        : null,
    [childId, factory],
  );
  const context = useMemo<PlayContext | null>(
    () => (session && api ? { session, api, expire } : null),
    [session, api, expire],
  );

  useEffect(() => {
    if (!childId || !renew) return undefined;
    return startChildTokenRenewal(renew, refused);
  }, [childId, renew]);

  if (!session) return leaving ? null : <Navigate to="/parent/children" replace />;
  if (isExpired(session)) return <ExpiredRedirect leave={leave} />;

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col items-center gap-6 px-4 py-6 text-center">
      <header className="flex w-full flex-wrap items-center justify-between gap-3">
        <p className="text-child font-bold" data-testid="player-name">
          {session.nickname} 的冒險
        </p>
        <Button variant="secondary" size="parent" onClick={() => leave('/parent/children')}>
          離開兒童模式
        </Button>
      </header>
      {context ? (
        <Outlet context={context} />
      ) : (
        <p className="text-parent">遊戲服務尚未設定，請稍後再試。</p>
      )}
    </main>
  );
}

export default PlayLayout;
