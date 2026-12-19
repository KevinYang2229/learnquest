import type { ChildReportResponse } from '@learnquest/contracts';
import { Button, buttonClasses } from '@learnquest/ui';
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router';
import { ChildReport } from '@/features/parent/components/ChildReport';
import { ApiFailure } from '@/services/api/client';
import { ParentGate } from './ParentGate';
import { NotConfigured, ParentLayout } from './ParentLayout';
import { useParentServices, type ParentServices } from './parent-services';

type View =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'forbidden' }
  | { status: 'error' }
  | { status: 'ready'; report: ChildReportResponse };

const backLinkClass = buttonClasses({ variant: 'secondary', size: 'parent' });

function nicknameFrom(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('nickname' in state)) return null;
  return typeof state.nickname === 'string' ? state.nickname : null;
}

function Report({ services, childId }: { services: ParentServices; childId: string }) {
  const [view, setView] = useState<View>({ status: 'loading' });

  const fetchView = useCallback(async (): Promise<View> => {
    try {
      if (!(await services.auth.currentUserId())) return { status: 'signed-out' };
      return { status: 'ready', report: await services.loadReport(childId) };
    } catch (error) {
      if (error instanceof ApiFailure && error.unauthenticated) return { status: 'signed-out' };
      // Not this family's child, unknown or malformed id: one answer, no probing.
      if (error instanceof ApiFailure && error.status === 403) return { status: 'forbidden' };
      return { status: 'error' };
    }
  }, [services, childId]);

  useEffect(() => {
    let active = true;
    void fetchView().then((next) => {
      if (active) setView(next);
    });
    return () => {
      active = false;
    };
  }, [fetchView]);

  switch (view.status) {
    case 'signed-out':
      return <Navigate to="/login" replace />;
    case 'loading':
      return (
        <p className="text-parent" role="status">
          載入中…
        </p>
      );
    case 'forbidden':
      return (
        <p className="text-parent" role="alert" data-testid="report-forbidden">
          找不到這位兒童的報告。
        </p>
      );
    case 'error':
      return (
        <div className="flex flex-col items-center gap-3">
          <p className="text-parent" role="alert">
            目前無法載入報告。
          </p>
          <Button
            size="parent"
            onClick={() => {
              setView({ status: 'loading' });
              void fetchView().then(setView);
            }}
          >
            重試
          </Button>
        </div>
      );
    case 'ready':
      return <ChildReport report={view.report} />;
  }
}

/** /parent/report/:childId (PAGE-INVENTORY): one child's learning report for the parent. */
export function ParentReportRoute() {
  const services = useParentServices();
  const { childId = '' } = useParams();
  const nickname = nicknameFrom(useLocation().state as unknown);
  return (
    <ParentLayout title={nickname ? `${nickname} 的學習報告` : '學習報告'}>
      {services ? (
        <ParentGate services={services}>
          <Report services={services} childId={childId} />
        </ParentGate>
      ) : (
        <NotConfigured />
      )}
      <Link to="/parent/children" className={backLinkClass}>
        回家長中心
      </Link>
    </ParentLayout>
  );
}

export default ParentReportRoute;
