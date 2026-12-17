import { createContext, useContext } from 'react';
import { createStaffAuth, type StaffAuth } from '@/features/auth/api/auth';
import { createAdminApi, type AdminApi } from '@/features/levels/api/admin-api';
import { apiBaseUrl, createApiClient } from '@/services/api/client';
import { getSupabase } from '@/services/supabase';

export interface AdminServices {
  auth: StaffAuth;
  api: AdminApi;
}

let defaults: AdminServices | null | undefined;

function defaultServices(): AdminServices | null {
  if (defaults === undefined) {
    const db = getSupabase();
    const baseUrl = apiBaseUrl();
    if (db && baseUrl) {
      const auth = createStaffAuth(db);
      defaults = { auth, api: createAdminApi(createApiClient(baseUrl), auth.accessToken) };
    } else {
      defaults = null;
    }
  }
  return defaults;
}

/** Tests inject fakes here; production falls back to the Supabase-backed services. */
export const AdminServicesContext = createContext<AdminServices | null | undefined>(undefined);

/** null: the admin app is not configured (no public Supabase settings). */
export function useAdminServices(): AdminServices | null {
  const injected = useContext(AdminServicesContext);
  return injected === undefined ? defaultServices() : injected;
}
