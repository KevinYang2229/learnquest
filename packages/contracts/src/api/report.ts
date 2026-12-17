import { z } from 'zod';

/** Mastery thresholds (LEARNING-ENGINE); the learning package computes with these. */
export const MASTERY_SAMPLE_SIZE = 5;
export const MASTERY_MIN_CORRECT = 4;
export const MASTERY_MIN_CONTEXTS = 2;

/** Longest range a report covers (one school year and a bit). */
export const REPORT_MAX_DAYS = 366;
export const REPORT_DEFAULT_DAYS = 30;

// GET /children/{id}/report?from&to (parent JWT). Both optional: default is the last 30 days.
export const childReportQuerySchema = z
  .strictObject({ from: z.iso.datetime().optional(), to: z.iso.datetime().optional() })
  .refine(
    ({ from, to }) => !from || !to || Date.parse(from) <= Date.parse(to),
    'from must not be after to',
  );
export type ChildReportQuery = z.infer<typeof childReportQuerySchema>;

const count = z.int().min(0);

export const masteryStatusSchema = z.enum(['insufficient', 'practicing', 'initial_mastery']);

export const skillReportSchema = z.strictObject({
  skill: z.string().min(1).max(64),
  /** Based on the most recent first attempts without a hint, up to `to` (LEARNING-ENGINE). */
  status: masteryStatusSchema,
  sample: z.strictObject({
    size: count.max(MASTERY_SAMPLE_SIZE),
    correct: count.max(MASTERY_SAMPLE_SIZE),
    contexts: count.max(MASTERY_SAMPLE_SIZE),
  }),
  /** First attempts in the range; withHints were made after a hint and never count as evidence. */
  firstAttempts: z.strictObject({ total: count, correct: count, withHints: count }),
  /** Further attempts at a task after the first one (practice), in the range. */
  retries: count,
  /** Observed error tags in the range: hypotheses for parents, not a diagnosis (LDD). */
  errorTags: z.strictObject({ quantity: count, relation: count, operation: count, unknown: count }),
});
export type SkillReport = z.infer<typeof skillReportSchema>;

export const childReportResponseSchema = z.strictObject({
  childId: z.uuid(),
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  practice: z.strictObject({
    sessionsStarted: count,
    levelsCompleted: count,
    attempts: count,
    hintsUsed: count,
  }),
  skills: z.array(skillReportSchema),
});
export type ChildReportResponse = z.infer<typeof childReportResponseSchema>;
