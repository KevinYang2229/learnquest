import { createContext, useContext } from 'react';
import type { ChildSessionResponse } from '@learnopia/contracts';
import { createParentAuth, type ParentAuth } from '@/features/auth/api/auth';
import { issueChildSession } from '@/features/parent/api/child-session';
import { createFamilyApi, type FamilyApi } from '@/features/parent/api/family';
import { ApiFailure, apiBaseUrl, createApiClient } from '@/services/api/client';
import { getSupabase } from '@/services/supabase';

export interface ParentServices {
  auth: ParentAuth;
  family: FamilyApi;
  /** Issues a child token for one of the parent's children (starts child mode). */
  startChildSession: (childId: string) => Promise<ChildSessionResponse>;
}

let defaults: ParentServices | null | undefined;

function defaultServices(): ParentServices | null {
  if (defaults === undefined) {
    const db = getSupabase();
    const baseUrl = apiBaseUrl();
    if (db && baseUrl) {
      const auth = createParentAuth(db);
      const client = createApiClient(baseUrl);
      defaults = {
        auth,
        family: createFamilyApi(db),
        async startChildSession(childId) {
          const token = await auth.accessToken();
          if (!token) throw new ApiFailure('unauthenticated', 401);
          return issueChildSession(client, token, childId);
        },
      };
    } else {
      defaults = null;
    }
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
