import { BILLING_PLANS } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ApiFailure } from '@/services/api/client';
import { ParentGate } from './ParentGate';
import { NotConfigured, ParentLayout } from './ParentLayout';
import { useParentServices, type ParentServices } from './parent-services';

const ERROR_MESSAGE: Record<string, string> = {
  forbidden: '找不到這筆付款。',
  invalid_transition: '這筆付款已結束或逾時，請回訂閱頁重新開始。',
  already_exists: '這個家庭已經有訂閱了。',
};

/**
 * Stand-in for a provider's hosted payment page (sandbox provider only, ADR-026). The choice is
 * sent to the server, which signs it as a provider event; nothing is charged and no card data
 * exists anywhere.
 */
function SandboxCheckout({
  services,
  checkoutId,
}: {
  services: ParentServices;
  checkoutId: string;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = BILLING_PLANS[0];

  async function finish(result: 'paid' | 'failed') {
    setBusy(true);
    setError(null);
    try {
      const { status } = await services.billing.completeSandbox(checkoutId, result);
      await navigate(`/parent/billing?checkout=${status}`, { replace: true });
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.unauthenticated) {
        await navigate('/login', { replace: true });
        return;
      }
      const code = failure instanceof ApiFailure ? failure.code : '';
      setError(ERROR_MESSAGE[code] ?? '目前無法完成，請稍後再試。');
      setBusy(false);
    }
  }

  return (
    <section className="flex w-full flex-col gap-4 rounded-xl bg-white p-4 text-left text-parent">
      <p className="font-bold" data-testid="sandbox-checkout">
        測試付款頁（sandbox）：不會扣款，也不需要輸入卡號。
      </p>
      {plan ? <p>月費 NT${plan.priceTwd}，可隨時取消。</p> : null}
      {error ? (
        <p role="alert" data-testid="sandbox-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button size="parent" disabled={busy} onClick={() => void finish('paid')}>
          模擬付款成功
        </Button>
        <Button
          variant="secondary"
          size="parent"
          disabled={busy}
          onClick={() => void finish('failed')}
        >
          模擬付款失敗
        </Button>
        <Button
          variant="secondary"
          size="parent"
          disabled={busy}
          onClick={() => void navigate('/parent/billing', { replace: true })}
        >
          返回訂閱頁
        </Button>
      </div>
    </section>
  );
}

/** /parent/billing/sandbox/:checkoutId */
export function ParentSandboxCheckoutRoute() {
  const services = useParentServices();
  const { checkoutId = '' } = useParams();
  return (
    <ParentLayout title="付款">
      {services ? (
        <ParentGate services={services}>
          <SandboxCheckout services={services} checkoutId={checkoutId} />
        </ParentGate>
      ) : (
        <NotConfigured />
      )}
    </ParentLayout>
  );
}

export default ParentSandboxCheckoutRoute;
