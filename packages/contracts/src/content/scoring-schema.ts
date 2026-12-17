import { z } from 'zod';

/** Private scoring rules (server-only; never sent to the browser). Shape depends on task type. */
export const distributeRuleSchema = z.strictObject({
  /** Objects expected in each basket, index-aligned with targets. */
  expectedCounts: z.array(z.int().min(0)).min(1),
});

export const compareRuleSchema = z.strictObject({
  /** Index of the group that must be picked. */
  expectedIndex: z.int().min(0),
});

export const orderRuleSchema = z.strictObject({
  /** Group indices in the expected arrangement (a permutation of 0..groups-1). */
  expectedOrder: z.array(z.int().min(0)).min(2),
});

export const scoringRuleSchema = z.union([distributeRuleSchema, compareRuleSchema, orderRuleSchema]);

export const scoringRulesSchema = z.strictObject({
  levelId: z.string().min(1),
  rules: z.record(z.string(), scoringRuleSchema),
});

export type DistributeRule = z.infer<typeof distributeRuleSchema>;
export type CompareRule = z.infer<typeof compareRuleSchema>;
export type OrderRule = z.infer<typeof orderRuleSchema>;
export type ScoringRule = z.infer<typeof scoringRuleSchema>;
export type ScoringRules = z.infer<typeof scoringRulesSchema>;
