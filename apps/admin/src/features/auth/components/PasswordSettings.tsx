import { Button } from '@learnquest/ui';
import { useId, useState, type FormEvent } from 'react';
import type { StaffAuth } from '../api/auth';

export function PasswordSettings({ auth }: { auth: StaffAuth }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = data.get('password');
    if (typeof password !== 'string' || password.length < 12) {
      setMessage('請使用至少 12 個字元。');
      return;
    }
    if (password !== data.get('confirm')) {
      setMessage('兩次輸入的密碼不同。');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const saved = await auth.setPassword(password);
      if (saved) form.reset();
      setMessage(
        saved
          ? '密碼已設定，下次可使用信箱和密碼登入。'
          : '無法設定密碼。請確認使用新的高強度密碼，或重新登入後再試。',
      );
    } catch {
      setMessage('連線失敗，請稍後再試。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (!e.currentTarget.open) {
          e.currentTarget.querySelector('form')?.reset();
          setMessage('');
        }
      }}
    >
      <summary className="min-h-touch cursor-pointer text-parent font-bold">設定登入密碼</summary>
      <form className="flex w-full max-w-md flex-col gap-3" onSubmit={(e) => void submit(e)}>
        <p className="text-parent">此密碼適用於目前的 LearnQuest 帳號。請使用至少 12 個字元。</p>
        <label htmlFor={id}>新密碼</label>
        <input
          id={id}
          name="password"
          type="password"
          autoComplete="new-password"
          required
          disabled={busy}
          className="min-h-touch rounded-lg border border-ink/30 bg-white px-3 text-parent"
        />
        <label htmlFor={`${id}-confirm`}>確認新密碼</label>
        <input
          id={`${id}-confirm`}
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          disabled={busy}
          className="min-h-touch rounded-lg border border-ink/30 bg-white px-3 text-parent"
        />
        <Button type="submit" size="parent" disabled={busy}>
          儲存密碼
        </Button>
        <p role="status" className="text-parent">
          {message}
        </p>
      </form>
    </details>
  );
}
