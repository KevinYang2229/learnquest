import { z } from 'zod';
import { levelSchema } from '../content/level-schema';
import { attemptRequestSchema, attemptResponseSchema } from './sessions';

export const reviewAttemptSchema = attemptRequestSchema.extend({ versionId: z.uuid() });
export type ReviewAttempt = z.infer<typeof reviewAttemptSchema>;
export const reviewResultSchema = attemptResponseSchema.pick({ correct: true, feedbackCode: true });
export type ReviewResult = z.infer<typeof reviewResultSchema>;

// Only public content crosses the frame boundary. The parent owns the staff session and version ID.
export const reviewGameMessage = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ready') }),
  z.strictObject({ type: z.literal('exit') }),
  z.strictObject({ type: z.literal('answer'), attempt: attemptRequestSchema }),
]);
export const reviewHostMessage = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('start'), level: levelSchema, version: z.int().positive() }),
  z.strictObject({
    type: z.literal('feedback'),
    id: z.uuid(),
    result: reviewResultSchema.nullable(),
  }),
]);
