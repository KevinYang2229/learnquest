import { Button } from '@learnquest/ui';
import { useEffect, useState } from 'react';
import type { ParentAuth } from '@/features/auth/api/auth';

/** Hides most of the address: enough for the parent to recognise it. */
function masked(email: string): string {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 2)}***@${domain}`;
}

export interface ReauthPromptProps {
  auth: ParentAuth;
  /** Where the confirmation link returns (this page). */
  returnTo: string;
}

/** 家長重新驗證 (T12): payment changes need a fresh sign-in through an e-mailed link. */
export function ReauthPrompt({ auth, returnTo }: ReauthPromptProps) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  return (
    <div
      className="flex flex-col items-center gap-3 rounded-xl bg-white p-4 text-parent"
      role="alert"
    >
      <p data-testid="reauth-required">
        為了保護付款與帳號安全，請先用登入連結確認是本人，再回到這裡繼續。
      </p>
      {state === 'sent' ? (
        <p role="status" data-testid="reauth-sent">
          登入連結已寄出，請到信箱點擊連結。
        </p>
      ) : (
        <Button
          size="parent"
          disabled={state === 'sending'}
          onClick={() => {
            setState('sending');
            void auth.currentEmail().then(async (email) => {
              if (!email) return setState('failed');
              const result = await auth.sendLink(email, returnTo);
              setState(result.ok ? 'sent' : 'failed');
            });
          }}
        >
          寄送登入連結
        </Button>
      )}
      {state === 'failed' ? <p>目前無法寄送，請稍後再試，或登出後重新登入。</p> : null}
      <EmailHint auth={auth} />
    </div>
  );
}

function EmailHint({ auth }: { auth: ParentAuth }) {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void auth.currentEmail().then((value) => {
      if (active) setEmail(value);
    });
    return () => {
      active = false;
    };
  }, [auth]);
  return email ? <p>寄到：{masked(email)}</p> : null;
}
