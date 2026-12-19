import { Button } from '@learnquest/ui';
import { useId, useState, type FormEvent } from 'react';
import type { AuthFailure, ParentAuth } from '../api/auth';

const MESSAGES: Record<AuthFailure, string> = {
  rate_limited: '寄送太頻繁了，請稍候幾分鐘再試。',
  invalid_email: '請輸入有效的電子信箱。',
  unavailable: '目前無法連線，請稍後再試。',
};

export interface LoginFormProps {
  auth: ParentAuth;
  /** Absolute URL the e-mail link returns to (same browser). */
  redirectTo: string;
  /** Set when a previous link was expired or invalid. */
  linkExpired?: boolean;
}

/** Parent sign-in with an e-mail magic link. Children never sign in with e-mail (F02). */
export function LoginForm({ auth, redirectTo, linkExpired = false }: LoginFormProps) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    linkExpired ? '登入連結已失效或已使用過，請重新寄送。' : null,
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    const address = email.trim();
    setBusy(true);
    setError(null);
    const result = await auth.sendLink(address, redirectTo);
    setBusy(false);
    if (result.ok) setSentTo(address);
    else setError(MESSAGES[result.reason]);
  }

  const errorId = `${id}-error`;

  if (sentTo) {
    return (
      <section className="flex w-full max-w-md flex-col gap-4 text-left" aria-live="polite">
        <h2 className="text-2xl font-bold">請到信箱收信</h2>
        <p className="text-parent">已寄送登入連結到 {sentTo}。</p>
        <p className="text-parent">請在這台裝置、這個瀏覽器開啟信中的連結；連結只能使用一次。</p>
        <Button variant="secondary" size="parent" onClick={() => setSentTo(null)}>
          沒收到？重新寄送
        </Button>
      </section>
    );
  }

  return (
    <form
      className="flex w-full max-w-md flex-col gap-3 text-left"
      onSubmit={(e) => void submit(e)}
      noValidate
    >
      <label htmlFor={`${id}-email`} className="text-parent font-bold">
        家長電子信箱
      </label>
      <input
        id={`${id}-email`}
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        aria-describedby={error ? errorId : undefined}
        className="min-h-touch rounded-lg border border-ink/30 bg-white px-3 text-parent"
      />
      <Button type="submit" size="parent" disabled={busy || email.trim() === ''}>
        寄送登入連結
      </Button>
      <p id={errorId} role="alert" className="text-parent font-bold">
        {error ?? ''}
      </p>
    </form>
  );
}
