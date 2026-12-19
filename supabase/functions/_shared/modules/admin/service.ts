import {
  createLevelRequestSchema,
  reviewAttemptSchema,
  type ReviewResult,
  loadLevelWithScoring,
  parseLevel,
  parseScoringRules,
  publishVersionRequestSchema,
  rejectVersionRequestSchema,
  saveDraftRequestSchema,
  updateLevelSettingsRequestSchema,
  type AdminLevelDetailResponse,
  type AdminLevelListResponse,
  type AdminLevelSummary,
  type AdminMeResponse,
  type AdminVersion,
  type PublishVersionResponse,
  type SaveDraftResponse,
  type StaffRole,
  type VersionTransitionResponse,
} from '@learnquest/contracts';
import { grade } from '@learnquest/learning';
import type { AdminLevelRow, AdminStore, ParentGateway } from '../../db/ports';
import { HttpError } from '../../http/errors';
import { readJson } from '../../http/json';

export interface Staff {
  userId: string;
  roles: StaffRole[];
}

/** Supabase Auth user + a role from staff_roles (server data, never the client's claim). */
export async function requireStaff(
  parents: ParentGateway,
  admin: AdminStore,
  jwt: string,
  role?: StaffRole,
): Promise<Staff> {
  const userId = await parents.userId(jwt);
  if (!userId) throw new HttpError('unauthenticated', 'Sign-in required');
  const roles = await admin.staffRoles(userId);
  if (roles.length === 0 || (role && !roles.includes(role))) {
    throw new HttpError('forbidden', role ? `The ${role} role is required` : 'Staff only');
  }
  return { userId, roles };
}

function summary(level: AdminLevelRow): AdminLevelSummary {
  const published = level.versions.find((v) => v.status === 'published');
  return {
    levelId: level.levelId,
    slug: level.slug,
    grade: level.grade,
    accessTier: level.accessTier,
    publishedVersion: published?.version ?? null,
    inReview: level.versions.filter((v) => v.status === 'in_review').length,
    drafts: level.versions.filter((v) => v.status === 'draft').length,
  };
}

export function adminMe(staff: Staff): AdminMeResponse {
  return { roles: staff.roles };
}

export async function listAdminLevels(admin: AdminStore): Promise<AdminLevelListResponse> {
  return { levels: (await admin.listLevels()).map(summary) };
}

async function findLevel(admin: AdminStore, levelId: string): Promise<AdminLevelRow> {
  const level = await admin.findLevel(levelId);
  if (!level) throw new HttpError('not_found', 'Level not found');
  return level;
}

export async function adminLevelDetail(
  admin: AdminStore,
  staff: Staff,
  levelId: string,
): Promise<AdminLevelDetailResponse> {
  const level = await findLevel(admin, levelId);
  const versions = level.versions.map((v): AdminVersion => {
    const content = parseLevel(v.publicPayload);
    const scoring = parseScoringRules(v.privateScoring);
    if (!content.ok || !scoring.ok)
      throw new HttpError('content_error', 'Stored version is invalid');
    return {
      versionId: v.versionId,
      version: v.version,
      status: v.status,
      authoredByMe: v.authorId === staff.userId,
      reviewedByMe: v.reviewerId === staff.userId,
      submittedAt: v.submittedAt,
      publishedAt: v.publishedAt,
      reviewNote: v.reviewNote,
      publicPayload: content.value,
      privateScoring: scoring.value,
    };
  });
  return { level: summary(level), versions };
}

/** Grade (only before review/publish; drafts follow) and access tier (ADR-036). */
export async function updateLevelSettings(
  admin: AdminStore,
  staff: Staff,
  levelId: string,
  request: Request,
): Promise<AdminLevelSummary> {
  const input = await readJson(request, updateLevelSettingsRequestSchema);
  const result = await admin.updateLevel(staff.userId, levelId, input);
  switch (result.outcome) {
    case 'ok':
      return summary(await findLevel(admin, levelId));
    case 'forbidden':
      throw new HttpError('forbidden', 'The editor role is required');
    case 'not_found':
      throw new HttpError('not_found', 'Level not found');
    case 'grade_locked':
      throw new HttpError(
        'invalid_transition',
        'The grade changes only while no version is in review or published',
      );
  }
}

export async function createLevel(admin: AdminStore, staff: Staff, request: Request) {
  const input = await readJson(request, createLevelRequestSchema);
  const result = await admin.createLevel(staff.userId, input);
  switch (result.outcome) {
    case 'ok':
      return { levelId: result.levelId };
    case 'slug_taken':
      throw new HttpError('already_exists', 'Slug is taken');
    case 'forbidden':
      throw new HttpError('forbidden', 'The editor role is required');
  }
}

/**
 * The full release validation (schema, semantics, answer reachability) runs before a draft is
 * stored; the content must also belong to this level (slug and grade).
 */
function validateContent(level: AdminLevelRow, publicPayload: unknown, privateScoring: unknown) {
  const loaded = loadLevelWithScoring(publicPayload, privateScoring);
  if (!loaded.ok) throw new HttpError('invalid_request', 'Content failed validation');
  if (loaded.value.level.levelId !== level.slug || loaded.value.level.grade !== level.grade) {
    throw new HttpError('invalid_request', 'Content levelId and grade must match the level');
  }
}

export async function saveDraft(
  admin: AdminStore,
  staff: Staff,
  levelId: string,
  request: Request,
): Promise<SaveDraftResponse> {
  const input = await readJson(request, saveDraftRequestSchema);
  const level = await findLevel(admin, levelId);
  validateContent(level, input.publicPayload, input.privateScoring);
  const result = await admin.saveDraft(staff.userId, {
    levelId,
    versionId: input.versionId ?? null,
    publicPayload: input.publicPayload,
    privateScoring: input.privateScoring,
  });
  switch (result.outcome) {
    case 'ok':
      return { versionId: result.versionId, version: result.version };
    case 'forbidden':
      throw new HttpError('forbidden', 'The editor role is required');
    case 'not_author':
      throw new HttpError('forbidden', 'Only the author can edit this draft');
    case 'invalid_state':
      throw new HttpError('invalid_transition', 'Only drafts can be edited');
    case 'not_found':
      throw new HttpError('not_found', 'Version not found');
  }
}

export async function transitionVersion(
  admin: AdminStore,
  staff: Staff,
  versionId: string,
  action: 'submit' | 'reject' | 'archive',
  request: Request,
): Promise<VersionTransitionResponse> {
  const note =
    action === 'reject' ? (await readJson(request, rejectVersionRequestSchema)).note : null;
  const result = await admin.transition(staff.userId, versionId, action, note);
  switch (result.outcome) {
    case 'ok':
      return { versionId, status: result.status };
    case 'forbidden':
      throw new HttpError('forbidden', 'Your role cannot do this');
    case 'not_author':
      throw new HttpError('forbidden', 'Only the author can submit this draft');
    case 'invalid_state':
      throw new HttpError('invalid_transition', `Cannot ${action} a version in this state`);
    case 'not_found':
      throw new HttpError('not_found', 'Version not found');
  }
}

/** POST /admin/levels/{id}/publish: reviewed by someone other than the author (T10). */
export async function publishVersion(
  admin: AdminStore,
  staff: Staff,
  levelId: string,
  request: Request,
): Promise<PublishVersionResponse> {
  const input = await readJson(request, publishVersionRequestSchema);
  const level = await findLevel(admin, levelId);
  const version = level.versions.find((v) => v.versionId === input.versionId);
  if (!version) throw new HttpError('not_found', 'Version not found');
  // Re-validated at the gate: nothing invalid reaches children.
  if (!loadLevelWithScoring(version.publicPayload, version.privateScoring).ok) {
    throw new HttpError('content_error', 'Version failed validation');
  }
  const result = await admin.publish(staff.userId, {
    levelId,
    versionId: input.versionId,
    checks: input.checks,
  });
  switch (result.outcome) {
    case 'ok':
    case 'already_published':
      return {
        versionId: input.versionId,
        publishedAt: result.publishedAt,
        duplicate: result.outcome === 'already_published',
      };
    case 'forbidden':
      throw new HttpError('forbidden', 'The reviewer role is required');
    case 'same_person':
      throw new HttpError('forbidden', 'A different reviewer must publish this version');
    case 'invalid_state':
      throw new HttpError('invalid_transition', 'Only a version in review can be published');
    case 'not_found':
      throw new HttpError('not_found', 'Version not found');
  }
}

// Re-read on every attempt. A reviewer can return a version for editing during a preview.
export async function previewAttempt(
  admin: AdminStore,
  levelId: string,
  request: Request,
): Promise<ReviewResult> {
  const input = await readJson(request, reviewAttemptSchema);
  const level = await findLevel(admin, levelId);
  const version = level.versions.find((v) => v.versionId === input.versionId);
  if (!version) throw new HttpError('not_found', 'Version not found');
  if (version.status !== 'in_review')
    throw new HttpError('invalid_transition', 'Version is not in review');
  const loaded = loadLevelWithScoring(version.publicPayload, version.privateScoring);
  if (!loaded.ok) throw new HttpError('content_error', 'Invalid content');
  const task = loaded.value.level.tasks.find((t) => t.id === input.taskId);
  if (!task) throw new HttpError('invalid_request', 'Unknown task');
  const rule = loaded.value.scoring.rules[task.id];
  if (!rule) throw new HttpError('content_error', 'Missing scoring rule');
  const result = grade(task, input.response, rule);
  if (!result.ok)
    throw new HttpError(
      result.error === 'invalid_response' ? 'invalid_request' : 'content_error',
      'Invalid review attempt',
    );
  return { correct: result.correct, feedbackCode: result.feedbackCode };
}
