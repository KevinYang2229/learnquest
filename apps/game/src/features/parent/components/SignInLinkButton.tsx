import { Button } from '@learnquest/ui';
import { useEffect, useState } from 'react';
import type { ParentAuth } from '@/features/auth/api/auth';

/** Hides most of the address: enough for the parent to recognise it. */
function masked(email: string): string {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 2)}***@${domain}`;
}

/** Sends a sign-in link to the signed-in parent's own address (家長重新驗證, ADR-035). */
export function SignInLinkButton({ auth, returnTo }: { auth: ParentAuth; returnTo: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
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

  return (
    <div className="flex flex-col gap-2">
      {state === 'sent' ? (
        <p role="status" className="text-parent" data-testid="pin-link-sent">
          登入連結已寄出，請到信箱點擊連結。
        </p>
      ) : (
        <Button
          type="button"
          variant="secondary"
          size="parent"
          disabled={state === 'sending' || !email}
          onClick={() => {
            if (!email) return;
            setState('sending');
            void auth.sendLink(email, returnTo).then((result) => {
              setState(result.ok ? 'sent' : 'failed');
            });
          }}
        >
          寄送登入連結
        </Button>
      )}
      {email ? <p className="text-parent">寄到：{masked(email)}</p> : null}
      {state === 'failed' ? (
        <p role="alert" className="text-parent">
          目前無法寄送，請稍後再試。
        </p>
      ) : null}
    </div>
  );
}
