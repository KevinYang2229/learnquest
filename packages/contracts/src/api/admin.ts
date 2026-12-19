import { z } from 'zod';
import { levelSchema } from '../content/level-schema';
import { scoringRulesSchema } from '../content/scoring-schema';

/**
 * Content admin API (T10, F08): draft → in_review → published → archived. Staff sign in with
 * Supabase Auth; roles come from the server (staff_roles), never from the client.
 */
export const STAFF_ROLES = ['editor', 'reviewer'] as const;
export const staffRoleSchema = z.enum(STAFF_ROLES);
export type StaffRole = z.infer<typeof staffRoleSchema>;

export const VERSION_STATUSES = ['draft', 'in_review', 'published', 'archived'] as const;
export const versionStatusSchema = z.enum(VERSION_STATUSES);
export type VersionStatus = z.infer<typeof versionStatusSchema>;

const slugSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);
const gradeSchema = z.union([z.literal(2), z.literal(3)]);
const accessTierSchema = z.enum(['free', 'premium']);
const count = z.int().min(0);

// GET /admin/me
export const adminMeResponseSchema = z.strictObject({ roles: z.array(staffRoleSchema) });
export type AdminMeResponse = z.infer<typeof adminMeResponseSchema>;

// GET /admin/levels
export const adminLevelSummarySchema = z.strictObject({
  levelId: z.uuid(),
  slug: slugSchema,
  grade: gradeSchema,
  accessTier: accessTierSchema,
  /** Version number the game serves, or null when nothing is published. */
  publishedVersion: z.int().min(1).nullable(),
  inReview: count,
  drafts: count,
});
export type AdminLevelSummary = z.infer<typeof adminLevelSummarySchema>;
export const adminLevelListResponseSchema = z.strictObject({
  levels: z.array(adminLevelSummarySchema),
});
export type AdminLevelListResponse = z.infer<typeof adminLevelListResponseSchema>;

// GET /admin/levels/{id}: every version, newest first, with its content (staff only).
export const adminVersionSchema = z.strictObject({
  versionId: z.uuid(),
  version: z.int().min(1),
  status: versionStatusSchema,
  /** The caller wrote it: they may edit and submit it, and can never publish it. */
  authoredByMe: z.boolean(),
  reviewedByMe: z.boolean(),
  submittedAt: z.iso.datetime().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  reviewNote: z.string().nullable(),
  publicPayload: levelSchema,
  privateScoring: scoringRulesSchema,
});
export type AdminVersion = z.infer<typeof adminVersionSchema>;
export const adminLevelDetailResponseSchema = z.strictObject({
  level: adminLevelSummarySchema,
  versions: z.array(adminVersionSchema),
});
export type AdminLevelDetailResponse = z.infer<typeof adminLevelDetailResponseSchema>;

// POST /admin/levels (editor)
export const createLevelRequestSchema = z.strictObject({
  slug: slugSchema,
  grade: gradeSchema,
  accessTier: accessTierSchema,
});
export type CreateLevelRequest = z.infer<typeof createLevelRequestSchema>;
export const createLevelResponseSchema = z.strictObject({ levelId: z.uuid() });

// POST /admin/levels/{id}/settings (editor): grade and access tier. The grade is part of the
// reviewed content, so it changes only while no version is in review or published (ADR-036).
export const updateLevelSettingsRequestSchema = z.strictObject({
  grade: gradeSchema,
  accessTier: accessTierSchema,
});
export type UpdateLevelSettingsRequest = z.infer<typeof updateLevelSettingsRequestSchema>;

// POST /admin/levels/{id}/drafts (editor): a new draft, or an edit of the caller's own draft.
// The server runs the full content validation (schema, semantics, answer reachability).
export const saveDraftRequestSchema = z.strictObject({
  versionId: z.uuid().optional(),
  publicPayload: z.unknown(),
  privateScoring: z.unknown(),
});
export type SaveDraftRequest = z.infer<typeof saveDraftRequestSchema>;
export const saveDraftResponseSchema = z.strictObject({
  versionId: z.uuid(),
  version: z.int().min(1),
});
export type SaveDraftResponse = z.infer<typeof saveDraftResponseSchema>;

// POST /admin/versions/{id}/submit (author) · /reject (reviewer) · /archive (reviewer)
export const rejectVersionRequestSchema = z.strictObject({
  note: z.string().trim().min(1).max(500),
});
export const versionTransitionResponseSchema = z.strictObject({
  versionId: z.uuid(),
  status: versionStatusSchema,
});
export type VersionTransitionResponse = z.infer<typeof versionTransitionResponseSchema>;

/** Checks the reviewer confirms before publishing (CONTENT-SCHEMA release steps). */
export const REVIEW_CHECKS = ['curriculum', 'assets', 'device'] as const;
// POST /admin/levels/{id}/publish (reviewer ≠ author) — DEVELOPMENT-SPEC §6.
export const publishVersionRequestSchema = z.strictObject({
  versionId: z.uuid(),
  checks: z.strictObject({
    curriculum: z.literal(true),
    assets: z.literal(true),
    device: z.literal(true),
  }),
});
export type PublishVersionRequest = z.infer<typeof publishVersionRequestSchema>;
export const publishVersionResponseSchema = z.strictObject({
  versionId: z.uuid(),
  publishedAt: z.iso.datetime(),
  duplicate: z.boolean(),
});
export type PublishVersionResponse = z.infer<typeof publishVersionResponseSchema>;
