import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '../../supabase/types/database';

type Admin = SupabaseClient<Database>;

/**
 * Test content goes live the only way the database allows since T10: a draft by its author,
 * submitted, then published by a different reviewer (admin_* functions, service role).
 */
export interface Reviewers {
  authorId: string;
  reviewerId: string;
}

export async function grantStaff(admin: Admin, { authorId, reviewerId }: Reviewers): Promise<void> {
  const { error } = await admin.from('staff_roles').upsert([
    { user_id: authorId, role: 'editor' },
    { user_id: reviewerId, role: 'reviewer' },
  ]);
  if (error) throw error;
}

function outcome(operation: string, rows: { outcome: string }[] | null): void {
  const row = rows?.[0];
  if (row?.outcome !== 'ok') throw new Error(`${operation}: ${row?.outcome ?? 'no row'}`);
}

/** Publishes a new version of an existing level and returns its id. */
export async function publishVersion(
  admin: Admin,
  staff: Reviewers,
  levelId: string,
  publicPayload: Json,
  privateScoring: Json,
): Promise<string> {
  const draft = await admin.rpc('admin_save_draft', {
    p_actor: staff.authorId,
    p_level_id: levelId,
    p_public: publicPayload,
    p_scoring: privateScoring,
  });
  if (draft.error) throw draft.error;
  outcome('admin_save_draft', draft.data);
  const versionId = draft.data[0]?.version_id;
  if (!versionId) throw new Error('admin_save_draft returned no version');
  const submitted = await admin.rpc('admin_transition_version', {
    p_actor: staff.authorId,
    p_version_id: versionId,
    p_action: 'submit',
  });
  if (submitted.error) throw submitted.error;
  outcome('submit', submitted.data);
  const published = await admin.rpc('admin_publish_version', {
    p_actor: staff.reviewerId,
    p_level_id: levelId,
    p_version_id: versionId,
    p_checks: { curriculum: true, assets: true, device: true },
  });
  if (published.error) throw published.error;
  outcome('admin_publish_version', published.data);
  return versionId;
}

/** Removes test levels, their versions and the audit rows about them. */
export async function deleteLevels(admin: Admin, levelIds: string[]): Promise<void> {
  const ids = levelIds.filter(Boolean);
  if (ids.length === 0) return;
  const versions = await admin.from('level_versions').select('id').in('level_id', ids);
  const targets = [...ids, ...(versions.data ?? []).map((v) => v.id)];
  await admin.from('audit_logs').delete().in('target_id', targets);
  await admin.from('levels').update({ current_version_id: null }).in('id', ids);
  await admin.from('level_versions').delete().in('level_id', ids);
  await admin.from('levels').delete().in('id', ids);
}
