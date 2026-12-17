import { z } from 'zod';

/**
 * Public level content. Must stay equivalent to contracts/level.schema.json
 * (verified by level-schema.test.ts). Do not extend one without the other; changes need an ADR.
 */
export const TASK_TYPES = ['distribute', 'compare', 'order'] as const;
export const GRADES = [2, 3] as const;
export const COMPARE_PICKS = ['more', 'fewer'] as const;
export const ORDER_DIRECTIONS = ['ascending', 'descending'] as const;

export const taskTypeSchema = z.enum(TASK_TYPES);

const taskBase = {
  id: z.string(),
  skill: z.string(),
  prompt: z.string(),
  /** Total number of objects in the task. */
  objects: z.int().min(1).max(100),
  /** distribute: baskets; compare/order: number of groups (= groups.length). */
  targets: z.int().min(1).max(20),
  hints: z.array(z.string()),
};

/** Quantities shown per group (compare/order); index = group id. */
const groupsSchema = z.array(z.int().min(0).max(100)).min(2).max(20);

export const distributeTaskSchema = z.strictObject({
  ...taskBase,
  type: z.literal('distribute'),
});

export const compareTaskSchema = z.strictObject({
  ...taskBase,
  type: z.literal('compare'),
  groups: groupsSchema,
  /** Pick the group with more / fewer objects. */
  pick: z.enum(COMPARE_PICKS),
});

export const orderTaskSchema = z.strictObject({
  ...taskBase,
  type: z.literal('order'),
  groups: groupsSchema,
  /** ascending = fewest first. */
  direction: z.enum(ORDER_DIRECTIONS),
});

export const levelTaskSchema = z.discriminatedUnion('type', [
  distributeTaskSchema,
  compareTaskSchema,
  orderTaskSchema,
]);

export const levelSchema = z.strictObject({
  schemaVersion: z.literal(1),
  levelId: z.string().min(1),
  grade: z.union([z.literal(2), z.literal(3)]),
  tasks: z.array(levelTaskSchema).min(1),
});

export type TaskType = z.infer<typeof taskTypeSchema>;
export type ComparePick = (typeof COMPARE_PICKS)[number];
export type OrderDirection = (typeof ORDER_DIRECTIONS)[number];
export type DistributeTask = z.infer<typeof distributeTaskSchema>;
export type CompareTask = z.infer<typeof compareTaskSchema>;
export type OrderTask = z.infer<typeof orderTaskSchema>;
export type LevelTask = z.infer<typeof levelTaskSchema>;
export type Level = z.infer<typeof levelSchema>;
