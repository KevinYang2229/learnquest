import { z } from 'zod';
import { levelSchema } from '../content/level-schema';
import { taskResponseSchema } from './task-response';

/** Error body of every API failure (API-SPECIFICATION). */
export const API_ERROR_CODES = [
  'invalid_request',
  'unauthenticated',
  'forbidden',
  'not_found',
  'event_conflict',
  'session_closed',
  'no_more_hints',
  'entitlement_required',
  'level_incomplete',
  'invalid_transition',
  'already_exists',
  'reauth_required',
  'content_error',
  'internal',
] as const;
export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;
export const apiErrorSchema = z.strictObject({
  code: apiErrorCodeSchema,
  message: z.string(),
  requestId: z.string(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

/** Client-generated idempotency key of an attempt or hint request. */
export const clientEventIdSchema = z.uuid();
const taskIdSchema = z.string().min(1).max(64);
const levelSlugSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);

// POST /child-sessions (parent JWT) → short-lived child token.
export const childSessionRequestSchema = z.strictObject({ childId: z.uuid() });
export type ChildSessionRequest = z.infer<typeof childSessionRequestSchema>;
export const childSessionResponseSchema = z.strictObject({
  scopedToken: z.string(),
  expiresAt: z.iso.datetime(),
});
export type ChildSessionResponse = z.infer<typeof childSessionResponseSchema>;

/** Stars for the first completion of a level (GDD: 10, provisional). Replays earn nothing. */
export const FIRST_COMPLETION_STARS = 10;
const starsSchema = z.int().min(0);

// GET /levels (child token): the map, with this child's progress (T08).
export const levelSummarySchema = z.strictObject({
  levelId: levelSlugSchema,
  grade: z.union([z.literal(2), z.literal(3)]),
  accessTier: z.enum(['free', 'premium']),
  version: z.int().min(1),
  /** The child completed this level at least once. */
  completed: z.boolean(),
  /** Stars this child earned on this level. */
  stars: starsSchema,
  /** Premium level and the family has no active subscription (T12); free levels never lock. */
  locked: z.boolean(),
});
export type LevelSummary = z.infer<typeof levelSummarySchema>;
export const levelListResponseSchema = z.strictObject({
  levels: z.array(levelSummarySchema),
  totalStars: starsSchema,
});
export type LevelListResponse = z.infer<typeof levelListResponseSchema>;

// POST /sessions (child token): the session is pinned to the published version at start.
// An unfinished session of the same level is resumed instead of starting over (GDD).
export const createSessionRequestSchema = z.strictObject({
  childId: z.uuid(),
  levelId: levelSlugSchema,
});
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;
export const createSessionResponseSchema = z.strictObject({
  sessionId: z.uuid(),
  versionId: z.uuid(),
  version: z.int().min(1),
  /** Public payload only; private scoring never leaves the server. */
  level: levelSchema,
  /** True when an unfinished session was resumed. */
  resumed: z.boolean(),
  /** Server-recorded progress of this session: solved tasks and hints already shown. */
  progress: z.strictObject({
    solvedTaskIds: z.array(taskIdSchema),
    hintsUsed: z.record(taskIdSchema, z.int().min(0)),
  }),
});
export type CreateSessionResponse = z.infer<typeof createSessionResponseSchema>;

// POST /sessions/{id}/attempts (child token).
export const attemptRequestSchema = z.strictObject({
  taskId: taskIdSchema,
  clientEventId: clientEventIdSchema,
  response: taskResponseSchema,
});
export type AttemptRequest = z.infer<typeof attemptRequestSchema>;
export const attemptResponseSchema = z.strictObject({
  attemptId: z.uuid(),
  correct: z.boolean(),
  feedbackCode: z.enum(['correct', 'quantity', 'relation', 'operation', 'unknown']),
  /** True when this clientEventId was already recorded: the original result is returned. */
  duplicate: z.boolean(),
});
export type AttemptResponse = z.infer<typeof attemptResponseSchema>;

// POST /sessions/{id}/hints (child token).
export const hintRequestSchema = z.strictObject({
  taskId: taskIdSchema,
  clientEventId: clientEventIdSchema,
});
export type HintRequest = z.infer<typeof hintRequestSchema>;
export const hintResponseSchema = z.strictObject({
  hint: z.string(),
  index: z.int().min(0),
  remaining: z.int().min(0),
  duplicate: z.boolean(),
});
export type HintResponse = z.infer<typeof hintResponseSchema>;

// POST /children (parent JWT) → created profile.
export const createChildResponseSchema = z.strictObject({
  childId: z.uuid(),
});
export type CreateChildResponse = z.infer<typeof createChildResponseSchema>;

// POST /sessions/{id}/complete (child token): completes the level and grants the reward once.
export const completeSessionResponseSchema = z.strictObject({
  /** This session earned the first-completion reward. */
  firstCompletion: z.boolean(),
  starsAwarded: starsSchema,
  totalStars: starsSchema,
  /** True when the session was already completed: the original result is returned. */
  duplicate: z.boolean(),
});
export type CompleteSessionResponse = z.infer<typeof completeSessionResponseSchema>;
