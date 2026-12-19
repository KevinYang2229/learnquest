import { createContext, useContext } from 'react';
import type { ChildReportResponse, ChildSessionResponse } from '@learnquest/contracts';
import { createParentAuth, type ParentAuth } from '@/features/auth/api/auth';
import { createBillingApi, type BillingApi } from '@/features/billing/api/billing-api';
import { issueChildSession } from '@/features/parent/api/child-session';
import { createFamilyApi, type FamilyApi } from '@/features/parent/api/family';
import { createPinApi, type PinApi } from '@/features/parent/api/parent-pin';
import { fetchChildReport } from '@/features/parent/api/report';
import { ApiFailure, apiBaseUrl, createApiClient } from '@/services/api/client';
import { getSupabase } from '@/services/supabase';

export interface ParentServices {
  auth: ParentAuth;
  family: FamilyApi;
  /** Issues a child token for one of the parent's children (starts child mode). */
  startChildSession: (childId: string) => Promise<ChildSessionResponse>;
  /** The last 30 days of one child's learning (T09). */
  loadReport: (childId: string) => Promise<ChildReportResponse>;
  /** Subscription status, checkout and cancellation (T12). */
  billing: BillingApi;
  /** Family PIN that unlocks the parent area after child mode (ADR-035). */
  pins: PinApi;
}

let defaults: ParentServices | null | undefined;

function defaultServices(): ParentServices | null {
  if (defaults === undefined) {
    const db = getSupabase();
    const baseUrl = apiBaseUrl();
    if (db && baseUrl) {
      const auth = createParentAuth(db);
      const client = createApiClient(baseUrl);
      const parentToken = async () => {
        const token = await auth.accessToken();
        if (!token) throw new ApiFailure('unauthenticated', 401);
        return token;
      };
      defaults = {
        auth,
        family: createFamilyApi(db),
        startChildSession: async (childId) =>
          issueChildSession(client, await parentToken(), childId),
        loadReport: async (childId) => fetchChildReport(client, await parentToken(), childId),
        billing: createBillingApi(client, parentToken),
        pins: createPinApi(client, parentToken),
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
