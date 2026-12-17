import { Button } from '@learnopia/ui';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Outlet, useNavigate } from 'react-router';
import { createPlayApi } from '@/features/adventure/api/play-api';
import {
  childSessionStore,
  isExpired,
  useChildSession,
  type ChildSession,
} from '@/features/adventure/model/child-session';
import { apiBaseUrl, createApiClient } from '@/services/api/client';
import { usePlayApiFactory, type PlayContext } from './play-context';

const EXPIRED_PATH = '/parent/children?play=expired';

function defaultFactory() {
  const baseUrl = apiBaseUrl();
  if (!baseUrl) return null;
  const client = createApiClient(baseUrl);
  return (session: ChildSession) => createPlayApi(client, session);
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
 * Child mode (/play/*): needs a child token issued from the parent area. Without one, or once it
 * expires, the child goes back to the parent entry (USER-FLOW). Leaving clears the token.
 */
export function PlayLayout() {
  const session = useChildSession();
  const injected = usePlayApiFactory();
  const { leaving, leave } = useLeave();
  const factory = useMemo(() => (injected === undefined ? defaultFactory() : injected), [injected]);
  const expire = useCallback(() => leave(EXPIRED_PATH), [leave]);

  const context = useMemo<PlayContext | null>(
    () => (session && factory ? { session, api: factory(session), expire } : null),
    [session, factory, expire],
  );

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
