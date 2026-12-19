import type { ChildProfile } from '@learnquest/contracts';
import { Button, buttonClasses } from '@learnquest/ui';
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { childSessionStore } from '@/features/adventure/model/child-session';
import { ChildrenPanel } from '@/features/parent/components/ChildrenPanel';
import { ConsentPanel } from '@/features/parent/components/ConsentPanel';
import { NotConfigured, ParentLayout } from './ParentLayout';
import { useParentServices, type ParentServices } from './parent-services';

type View =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'error' }
  | { status: 'consent' }
  | { status: 'ready'; familyId: string; profiles: ChildProfile[] };

function ParentChildren({ services }: { services: ParentServices }) {
  const { auth, family } = services;
  const navigate = useNavigate();
  // A failed magic link comes back with ?error=… (or #error=…): send the parent to re-request it.
  const { search, hash } = useLocation();
  const linkFailed = /(^|[?&#])error=/.test(`${search}${hash}`);
  const playExpired = new URLSearchParams(search).get('play') === 'expired';
  const [view, setView] = useState<View>({ status: 'loading' });

  const fetchView = useCallback(async (): Promise<View> => {
    try {
      const userId = await auth.currentUserId();
      if (!userId) return { status: 'signed-out' };
      const state = await family.loadFamily();
      if (state.familyId === null || !state.consented) return { status: 'consent' };
      const profiles = await family.listChildren(state.familyId);
      return { status: 'ready', familyId: state.familyId, profiles };
    } catch {
      return { status: 'error' };
    }
  }, [auth, family]);

  const reload = useCallback(() => fetchView().then(setView), [fetchView]);

  useEffect(() => {
    let active = true;
    void fetchView().then((next) => {
      if (active) setView(next);
    });
    const unsubscribe = auth.onChange((userId) => {
      if (!userId) setView({ status: 'signed-out' });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [auth, fetchView]);

  if (view.status === 'signed-out') {
    return <Navigate to={linkFailed ? '/login?link=expired' : '/login'} replace />;
  }

  return (
    <>
      {playExpired ? (
        <p className="text-parent" role="status" data-testid="play-expired">
          遊玩時間到了，已完成的題目都已保存。需要時請再按「開始遊玩」。
        </p>
      ) : null}
      {view.status === 'loading' ? (
        <p className="text-parent" role="status">
          載入中…
        </p>
      ) : null}
      {view.status === 'error' ? (
        <div className="flex flex-col items-center gap-3">
          <p className="text-parent" role="alert">
            目前無法載入資料。
          </p>
          <Button size="parent" onClick={() => void reload()}>
            重試
          </Button>
        </div>
      ) : null}
      {view.status === 'consent' ? (
        <ConsentPanel
          onAccept={async () => {
            await family.acceptConsent();
            await reload();
          }}
        />
      ) : null}
      {view.status === 'ready' ? (
        <ChildrenPanel
          profiles={view.profiles}
          showReports
          onCreate={async (input) => {
            const created = await family.createChild(view.familyId, input);
            setView({ ...view, profiles: [...view.profiles, created] });
          }}
          onPlay={async (child) => {
            const issued = await services.startChildSession(child.id);
            childSessionStore.set({
              childId: child.id,
              nickname: child.nickname,
              token: issued.scopedToken,
              expiresAt: Date.parse(issued.expiresAt),
            });
            await navigate('/play/map');
          }}
        />
      ) : null}
      {view.status === 'ready' ? (
        <Link
          to="/parent/billing"
          className={buttonClasses({ variant: 'secondary', size: 'parent' })}
          data-testid="billing-link"
        >
          訂閱方案
        </Link>
      ) : null}
      <Button
        variant="secondary"
        size="parent"
        onClick={() => {
          void auth.signOut().then(() => navigate('/login', { replace: true }));
        }}
      >
        登出
      </Button>
    </>
  );
}

export function ParentChildrenRoute() {
  const services = useParentServices();
  return (
    <ParentLayout title="家長中心">
      {services ? <ParentChildren services={services} /> : <NotConfigured />}
    </ParentLayout>
  );
}

export default ParentChildrenRoute;
