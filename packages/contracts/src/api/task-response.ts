import { z } from 'zod';
import type { TaskResponse } from '../events/game-events';

/**
 * Wire format of a task response (POST /sessions/{id}/attempts `response`).
 * Must stay equivalent to components.schemas.TaskResponse in contracts/openapi.json and to the
 * TaskResponse event type. Task-specific checks (lengths vs targets) happen in grading.
 */
export const distributeResponseSchema = z.strictObject({
  kind: z.literal('distribute'),
  counts: z.array(z.int().min(0).max(100)).min(1).max(20),
});

export const compareResponseSchema = z.strictObject({
  kind: z.literal('compare'),
  selectedIndex: z.int().min(0).max(19),
});

export const orderResponseSchema = z.strictObject({
  kind: z.literal('order'),
  sequence: z.array(z.int().min(0).max(19)).min(2).max(20),
});

export const taskResponseSchema = z.discriminatedUnion('kind', [
  distributeResponseSchema,
  compareResponseSchema,
  orderResponseSchema,
]);

// Compile-time guarantee that the wire schema and the event type are the same shape.
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const sameShape: Equal<z.infer<typeof taskResponseSchema>, TaskResponse> = true;
void sameShape;
