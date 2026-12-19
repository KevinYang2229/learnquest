import { Button } from '@learnquest/ui';
import { useId, useState, type FormEvent } from 'react';
import { AdminLayout } from './AdminLayout';
import { useAdminServices, type AdminServices } from './admin-services';

function LoginForm({ services }: { services: AdminServices | null }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!services) {
      setError('教材後台尚未設定。');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await services.auth.sendLink(
      email.trim(),
      new URL('/admin/levels', window.location.origin).toString(),
    );
    setBusy(false);
    if (result.ok) setSent(true);
    else
      setError(
        result.reason === 'invalid_email' ? '請輸入有效的電子信箱。' : '目前無法連線，請稍後再試。',
      );
  }

  if (sent) {
    return (
      <p className="text-parent" aria-live="polite">
        若這個信箱已開通教材後台，會收到登入連結。請在這個瀏覽器開啟。
      </p>
    );
  }
  return (
    <form
      className="flex w-full max-w-md flex-col gap-3"
      onSubmit={(e) => void submit(e)}
      noValidate
    >
      <label htmlFor={`${id}-email`} className="text-parent font-bold">
        工作人員電子信箱
      </label>
      <input
        id={`${id}-email`}
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="min-h-touch rounded-lg border border-ink/30 bg-white px-3 text-parent"
      />
      <Button type="submit" size="parent" disabled={busy} data-testid="primary-button">
        寄送登入連結
      </Button>
      <p role="alert" className="text-parent font-bold">
        {error ?? ''}
      </p>
    </form>
  );
}

export function LoginRoute() {
  const services = useAdminServices();
  return (
    <AdminLayout title="登入">
      <LoginForm services={services} />
    </AdminLayout>
  );
}

export default LoginRoute;
