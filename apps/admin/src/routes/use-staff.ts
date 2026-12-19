import type { StaffRole } from '@learnquest/contracts';
import { useEffect, useState } from 'react';
import { ApiFailure } from '@/services/api/client';
import type { AdminServices } from './admin-services';

export type StaffState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'not-staff' }
  | { status: 'error' }
  | { status: 'ready'; roles: StaffRole[] };

/** Roles come from GET /admin/me (server data); 401 → sign in, 403 → not a staff account. */
export function useStaff(services: AdminServices): StaffState {
  const [state, setState] = useState<StaffState>({ status: 'loading' });
  useEffect(() => {
    let active = true;
    void services.api
      .me()
      .then(
        ({ roles }): StaffState => ({ status: 'ready', roles }),
        (error: unknown): StaffState => {
          if (error instanceof ApiFailure && error.status === 401) return { status: 'signed-out' };
          if (error instanceof ApiFailure && error.status === 403) return { status: 'not-staff' };
          return { status: 'error' };
        },
      )
      .then((next) => {
        if (active) setState(next);
      });
    return () => {
      active = false;
    };
  }, [services]);
  return state;
}
