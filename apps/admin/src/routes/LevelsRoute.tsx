import type { AdminLevelSummary, StaffRole } from '@learnquest/contracts';
import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { CreateLevelForm } from '@/features/levels/components/CreateLevelForm';
import { LevelTable } from '@/features/levels/components/LevelTable';
import { AdminLayout } from './AdminLayout';
import { useAdminServices, type AdminServices } from './admin-services';
import { PasswordSettings } from '@/features/auth/components/PasswordSettings';
import { StaffGate } from './StaffGate';

function Levels({ services, roles }: { services: AdminServices; roles: StaffRole[] }) {
  const navigate = useNavigate();
  const [levels, setLevels] = useState<AdminLevelSummary[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(
    () =>
      services.api.listLevels().then(
        (list) => setLevels(list.levels),
        () => setFailed(true),
      ),
    [services],
  );
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <p className="text-parent" data-testid="staff-roles">
        你的角色：{roles.map((r) => (r === 'editor' ? '編輯' : '審核者')).join('、')}
      </p>
      <PasswordSettings auth={services.auth} />
      {failed ? (
        <p role="alert" className="text-parent">
          目前無法載入關卡。
        </p>
      ) : levels === null ? (
        <p role="status" className="text-parent">
          載入中…
        </p>
      ) : (
        <LevelTable levels={levels} />
      )}
      {roles.includes('editor') ? (
        <CreateLevelForm
          onCreate={async (input) => {
            const { levelId } = await services.api.createLevel(input);
            await navigate(`/admin/levels/${levelId}`);
          }}
        />
      ) : null}
    </>
  );
}

/** /admin/levels (PAGE-INVENTORY): every level and its review state. */
export function LevelsRoute() {
  const services = useAdminServices();
  return (
    <AdminLayout title="教材管理" services={services}>
      {services ? (
        <StaffGate services={services}>
          {(roles) => <Levels services={services} roles={roles} />}
        </StaffGate>
      ) : (
        <Navigate to="/admin/login" replace />
      )}
    </AdminLayout>
  );
}

export default LevelsRoute;
