import {
  CONSENT_POLICY_VERSION,
  childProfileSchema,
  type ChildInput,
  type ChildProfile,
} from '@learnquest/contracts';
import type { ParentDb } from '@/services/supabase';

export type FamilyState = { familyId: null } | { familyId: string; consented: boolean };

/** Family, consent and child profiles of the signed-in parent. RLS limits every query. */
export interface FamilyApi {
  loadFamily: () => Promise<FamilyState>;
  acceptConsent: () => Promise<string>;
  listChildren: (familyId: string) => Promise<ChildProfile[]>;
  createChild: (familyId: string, input: ChildInput) => Promise<ChildProfile>;
}

export class FamilyApiError extends Error {
  constructor(readonly reason: 'consent_required' | 'invalid' | 'unavailable') {
    super(reason);
  }
}

const CHILD_COLUMNS = 'id, nickname, grade, avatar_id' as const;

function toProfile(row: { id: string; nickname: string; grade: number; avatar_id: string | null }) {
  return childProfileSchema.parse({
    id: row.id,
    nickname: row.nickname,
    grade: row.grade,
    avatarId: row.avatar_id,
  });
}

export function createFamilyApi(db: ParentDb): FamilyApi {
  return {
    async loadFamily() {
      const { data, error } = await db.from('families').select('id').maybeSingle();
      if (error) throw new FamilyApiError('unavailable');
      if (!data) return { familyId: null };
      const consent = await db
        .from('consents')
        .select('id')
        .eq('family_id', data.id)
        .eq('policy_version', CONSENT_POLICY_VERSION)
        .maybeSingle();
      if (consent.error) throw new FamilyApiError('unavailable');
      return { familyId: data.id, consented: consent.data !== null };
    },
    async acceptConsent() {
      const { data, error } = await db.rpc('accept_consent', {
        p_policy_version: CONSENT_POLICY_VERSION,
      });
      if (error) throw new FamilyApiError('unavailable');
      return data;
    },
    async listChildren(familyId) {
      const { data, error } = await db
        .from('children')
        .select(CHILD_COLUMNS)
        .eq('family_id', familyId)
        .order('created_at');
      if (error) throw new FamilyApiError('unavailable');
      return data.map(toProfile);
    },
    async createChild(familyId, input) {
      const { data, error } = await db
        .from('children')
        .insert({ family_id: familyId, nickname: input.nickname, grade: input.grade })
        .select(CHILD_COLUMNS)
        .single();
      if (error) {
        // 42501: RLS rejected the row (no current consent); 23514: check constraint.
        if (error.code === '42501') throw new FamilyApiError('consent_required');
        if (error.code === '23514') throw new FamilyApiError('invalid');
        throw new FamilyApiError('unavailable');
      }
      return toProfile(data);
    },
  };
}
