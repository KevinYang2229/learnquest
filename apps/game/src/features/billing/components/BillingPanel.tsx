import type { BillingStatusResponse } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useId, useState } from 'react';

const dateFormat = new Intl.DateTimeFormat('zh-TW', { dateStyle: 'long' });
export const formatDate = (iso: string) => dateFormat.format(new Date(iso));

export interface BillingPanelProps {
  status: BillingStatusResponse;
  busy: boolean;
  onSubscribe: () => void;
  onCancel: () => void;
}

/**
 * Plan, status and cancellation for the parent (F07: 家長確認價格、取消；取消後保留免費關與紀錄).
 * The price is shown before the parent continues; cancelling needs a second, explicit step.
 */
export function BillingPanel({ status, busy, onSubscribe, onCancel }: BillingPanelProps) {
  const id = useId();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const plan = status.plans[0];
  const sub = status.subscription;

  return (
    <section className="flex w-full flex-col gap-4 text-left" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-2xl font-bold">
        訂閱方案
      </h2>
      {status.provider === 'sandbox' ? (
        <p className="rounded-xl bg-white p-4 text-parent" data-testid="sandbox-notice">
          目前是測試環境：付款為模擬流程，不會實際扣款，也不需要輸入卡號。
        </p>
      ) : null}

      {status.premium && sub ? (
        <div className="flex flex-col gap-3 rounded-xl bg-white p-4 text-parent">
          <p className="font-bold" data-testid="billing-status">
            {sub.cancelAtPeriodEnd ? '已取消續訂' : '訂閱中'}
          </p>
          <p data-testid="billing-period">
            {sub.cancelAtPeriodEnd
              ? `付費關卡可使用到 ${formatDate(sub.currentPeriodEnd)}。到期後仍可玩免費關卡，學習紀錄都會保留。`
              : `月費 NT$${plan?.priceTwd ?? ''}，下次續訂日：${formatDate(sub.currentPeriodEnd)}。`}
          </p>
          {sub.cancelAtPeriodEnd ? null : confirmCancel ? (
            <div className="flex flex-col gap-3" role="group" aria-label="確認取消訂閱">
              <p>
                確定要取消嗎？取消後不會再續訂，付費關卡可使用到 {formatDate(sub.currentPeriodEnd)}
                ；免費關卡和學習紀錄都會保留。
              </p>
              <div className="flex flex-wrap gap-3">
                <Button size="parent" disabled={busy} onClick={onCancel}>
                  確定取消訂閱
                </Button>
                <Button variant="secondary" size="parent" onClick={() => setConfirmCancel(false)}>
                  先不要
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="secondary" size="parent" onClick={() => setConfirmCancel(true)}>
              取消訂閱
            </Button>
          )}
        </div>
      ) : plan ? (
        <div className="flex flex-col gap-3 rounded-xl bg-white p-4 text-parent">
          {sub ? (
            <p data-testid="billing-ended">先前的訂閱已結束，目前可玩免費關卡。</p>
          ) : (
            <p data-testid="billing-status">目前使用免費方案，可玩所有免費關卡。</p>
          )}
          <p className="font-bold" data-testid="billing-price">
            月費 NT${plan.priceTwd}：開放全部付費關卡，可隨時取消。
          </p>
          <Button size="parent" disabled={busy} onClick={onSubscribe}>
            確認 NT${plan.priceTwd}／月，前往付款
          </Button>
        </div>
      ) : null}
    </section>
  );
}
