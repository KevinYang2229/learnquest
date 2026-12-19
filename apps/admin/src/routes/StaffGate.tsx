import type { StaffRole } from '@learnquest/contracts';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import type { AdminServices } from './admin-services';
import { useStaff } from './use-staff';

/** Renders children only for signed-in staff; roles are passed down for per-action checks. */
export function StaffGate({
  services,
  children,
}: {
  services: AdminServices;
  children: (roles: StaffRole[]) => ReactNode;
}) {
  const staff = useStaff(services);
  switch (staff.status) {
    case 'signed-out':
      return <Navigate to="/admin/login" replace />;
    case 'loading':
      return (
        <p className="text-parent" role="status">
          載入中…
        </p>
      );
    case 'not-staff':
      return (
        <p className="text-parent" role="alert" data-testid="not-staff">
          這個帳號沒有教材後台權限，請聯絡管理員開通。
        </p>
      );
    case 'error':
      return (
        <p className="text-parent" role="alert">
          目前無法連線，請稍後再試。
        </p>
      );
    case 'ready':
      return <>{children(staff.roles)}</>;
  }
}
