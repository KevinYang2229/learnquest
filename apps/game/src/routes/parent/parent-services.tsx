import { createContext, useContext } from 'react';
import { createParentAuth, type ParentAuth } from '@/features/auth/api/auth';
import { createFamilyApi, type FamilyApi } from '@/features/parent/api/family';
import { getSupabase } from '@/services/supabase';

export interface ParentServices {
  auth: ParentAuth;
  family: FamilyApi;
}

let defaults: ParentServices | null | undefined;

function defaultServices(): ParentServices | null {
  if (defaults === undefined) {
    const db = getSupabase();
    defaults = db ? { auth: createParentAuth(db), family: createFamilyApi(db) } : null;
  }
  return defaults;
}

/** Tests inject fakes here; production falls back to the Supabase-backed services. */
export const ParentServicesContext = createContext<ParentServices | null | undefined>(undefined);

/** null means the parent area is not configured (no public Supabase settings). */
export function useParentServices(): ParentServices | null {
  const injected = useContext(ParentServicesContext);
  return injected === undefined ? defaultServices() : injected;
}
