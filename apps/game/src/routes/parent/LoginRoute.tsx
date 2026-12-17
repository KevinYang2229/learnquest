import { useSearchParams } from 'react-router';
import { LoginForm } from '@/features/auth/components/LoginForm';
import { NotConfigured, ParentLayout } from './ParentLayout';
import { useParentServices } from './parent-services';

export function LoginRoute() {
  const services = useParentServices();
  const [params] = useSearchParams();
  return (
    <ParentLayout title="家長登入">
      {services ? (
        <LoginForm
          auth={services.auth}
          redirectTo={new URL('/parent/children', window.location.origin).toString()}
          linkExpired={params.get('link') === 'expired'}
        />
      ) : (
        <NotConfigured />
      )}
    </ParentLayout>
  );
}

export default LoginRoute;
