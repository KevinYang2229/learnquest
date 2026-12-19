import { Button } from '@learnquest/ui';
import { useId, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { AuthResult } from '@/features/auth/api/auth';
import { AdminLayout } from './AdminLayout';
import { useAdminServices, type AdminServices } from './admin-services';

const messages = {
  unconfigured: '教材後台尚未設定。',
  invalid_credentials: '信箱或密碼不正確。首次登入或忘記密碼時，請改用登入連結。',
  login_limit: '登入嘗試次數過多，請稍後再試。',
  invalid_email: '請輸入有效的電子信箱。',
  rate_limited: '登入信已達寄送上限。請先查看收件匣和垃圾郵件，稍後再試。',
  unavailable: '目前無法連線，請稍後再試。',
} satisfies Record<Extract<AuthResult, { ok: false }>['reason'] | 'unconfigured', string>;

function LoginForm({ services }: { services: AdminServices | null }) {
  const id = useId();
  const navigate = useNavigate();
  const [byLink, setByLink] = useState(false);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<keyof typeof messages | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!services) {
      setError('unconfigured');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const password = new FormData(event.currentTarget).get('password');
      const result = byLink
        ? await services.auth.sendLink(
            email.trim(),
            new URL('/admin/levels', window.location.origin).toString(),
          )
        : await services.auth.signIn(email.trim(), typeof password === 'string' ? password : '');
      if (!result.ok) setError(result.reason);
      else if (byLink) setSent(true);
      else await navigate('/admin/levels', { replace: true });
    } catch {
      setError('unavailable');
    } finally {
      setBusy(false);
    }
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
        autoComplete={byLink ? 'email' : 'username'}
        disabled={busy || sent}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="min-h-touch rounded-lg border border-ink/30 bg-white px-3 text-parent"
      />
      {!byLink && (
        <>
          <label htmlFor={`${id}-password`} className="text-parent font-bold">
            密碼
          </label>
          <input
            id={`${id}-password`}
            type="password"
            name="password"
            autoComplete="current-password"
            className="min-h-touch rounded-lg border border-ink/30 bg-white px-3 text-parent"
          />
        </>
      )}
      {sent ? (
        <p role="status" className="text-parent">
          若這個信箱已開通教材後台，會收到登入連結。請在這個瀏覽器開啟。
        </p>
      ) : (
        <Button type="submit" size="parent" disabled={busy} data-testid="primary-button">
          {byLink ? '寄送登入連結' : '密碼登入'}
        </Button>
      )}
      <Button
        type="button"
        variant="secondary"
        size="parent"
        disabled={busy}
        onClick={() => {
          setByLink(!byLink);
          setError(null);
          setSent(false);
        }}
      >
        {byLink ? '改用密碼登入' : '首次登入或忘記密碼？改用登入連結'}
      </Button>
      {byLink && <p className="text-parent">登入後可在「教材管理」設定密碼。</p>}
      <p role="alert" className="text-parent font-bold">
        {error ? messages[error] : ''}
      </p>
      {byLink && (
        <Link to="/admin/levels" className="text-parent underline">
          已在此瀏覽器登入？前往教材管理
        </Link>
      )}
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
