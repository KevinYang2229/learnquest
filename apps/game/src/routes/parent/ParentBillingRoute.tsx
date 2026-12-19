import type { BillingStatusResponse } from '@learnquest/contracts';
import { Button, buttonClasses } from '@learnquest/ui';
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { BillingPanel } from '@/features/billing/components/BillingPanel';
import { ReauthPrompt } from '@/features/billing/components/ReauthPrompt';
import { ApiFailure } from '@/services/api/client';
import { ParentGate } from './ParentGate';
import { NotConfigured, ParentLayout } from './ParentLayout';
import { useParentServices, type ParentServices } from './parent-services';

type View =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'no-family' }
  | { status: 'error' }
  | { status: 'ready'; billing: BillingStatusResponse };

const RESULT_MESSAGE: Record<string, string> = {
  completed: '付款完成，付費關卡已開放。',
  failed: '付款沒有完成，沒有任何扣款。可以再試一次。',
};

const backLinkClass = buttonClasses({ variant: 'secondary', size: 'parent' });

function Billing({ services }: { services: ParentServices }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const result = RESULT_MESSAGE[params.get('checkout') ?? ''];
  const [view, setView] = useState<View>({ status: 'loading' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'reauth' | 'subscribed' | 'failed' | null>(null);

  const fetchView = useCallback(async (): Promise<View> => {
    try {
      if (!(await services.auth.currentUserId())) return { status: 'signed-out' };
      return { status: 'ready', billing: await services.billing.status() };
    } catch (error) {
      if (error instanceof ApiFailure && error.unauthenticated) return { status: 'signed-out' };
      if (error instanceof ApiFailure && error.code === 'forbidden') return { status: 'no-family' };
      return { status: 'error' };
    }
  }, [services]);

  useEffect(() => {
    let active = true;
    void fetchView().then((next) => {
      if (active) setView(next);
    });
    return () => {
      active = false;
    };
  }, [fetchView]);

  /** Payment changes: reauth_required shows the confirmation-link prompt instead of failing. */
  async function act(run: () => Promise<void>) {
    setBusy(true);
    setNotice(null);
    try {
      await run();
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'reauth_required') setNotice('reauth');
      else if (error instanceof ApiFailure && error.code === 'already_exists') {
        setNotice('subscribed');
        setView(await fetchView());
      } else if (error instanceof ApiFailure && error.unauthenticated) {
        setView({ status: 'signed-out' });
      } else setNotice('failed');
    } finally {
      setBusy(false);
    }
  }

  switch (view.status) {
    case 'signed-out':
      return <Navigate to="/login" replace />;
    case 'loading':
      return (
        <p className="text-parent" role="status">
          載入中…
        </p>
      );
    case 'no-family':
      return (
        <p className="text-parent" role="alert" data-testid="billing-no-family">
          請先在家長中心完成同意，才能訂閱。
        </p>
      );
    case 'error':
      return (
        <div className="flex flex-col items-center gap-3">
          <p className="text-parent" role="alert">
            目前無法載入訂閱資訊。
          </p>
          <Button
            size="parent"
            onClick={() => {
              setView({ status: 'loading' });
              void fetchView().then(setView);
            }}
          >
            重試
          </Button>
        </div>
      );
    case 'ready':
      return (
        <>
          {result ? (
            <p className="text-parent" role="status" data-testid="checkout-result">
              {result}
            </p>
          ) : null}
          {notice === 'reauth' ? (
            <ReauthPrompt
              auth={services.auth}
              returnTo={new URL('/parent/billing', window.location.origin).toString()}
            />
          ) : null}
          {notice === 'subscribed' ? (
            <p className="text-parent" role="status">
              這個家庭已經有訂閱了。
            </p>
          ) : null}
          {notice === 'failed' ? (
            <p className="text-parent" role="alert">
              目前無法完成，請稍後再試。
            </p>
          ) : null}
          <BillingPanel
            status={view.billing}
            busy={busy}
            onSubscribe={() =>
              void act(async () => {
                const { checkoutUrl } = await services.billing.checkout('monthly');
                // The sandbox provider's page is part of this app; a real provider is external.
                if (checkoutUrl.startsWith('/')) await navigate(checkoutUrl);
                else window.location.assign(checkoutUrl);
              })
            }
            onCancel={() =>
              void act(async () => {
                setView({ status: 'ready', billing: await services.billing.cancel() });
              })
            }
          />
        </>
      );
  }
}

/** /parent/billing (PAGE-INVENTORY 家長入口→重新驗證→訂閱): the family's subscription. */
export function ParentBillingRoute() {
  const services = useParentServices();
  return (
    <ParentLayout title="訂閱方案">
      {services ? (
        <ParentGate services={services}>
          <Billing services={services} />
        </ParentGate>
      ) : (
        <NotConfigured />
      )}
      <Link to="/parent/children" className={backLinkClass}>
        回家長中心
      </Link>
    </ParentLayout>
  );
}

export default ParentBillingRoute;
