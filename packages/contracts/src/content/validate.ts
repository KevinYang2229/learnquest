import type { z } from 'zod';
import { derivedCompareIndex, derivedOrder } from './answers';
import { levelSchema, type Level, type LevelTask } from './level-schema';
import { formatPath, type ContentIssue, type ContentResult } from './result';
import { scoringRulesSchema, type ScoringRule, type ScoringRules } from './scoring-schema';

function schemaIssues(error: z.ZodError): ContentIssue[] {
  return error.issues.map((issue) => ({
    code: 'schema',
    path: formatPath(issue.path),
    message: issue.message,
  }));
}

/** Semantic checks that JSON Schema cannot express for public level content. */
function levelSemanticIssues(level: Level): ContentIssue[] {
  const issues: ContentIssue[] = [];
  const seen = new Set<string>();
  level.tasks.forEach((task, index) => {
    if (seen.has(task.id)) {
      issues.push({
        code: 'duplicate_task_id',
        path: `tasks[${index}].id`,
        message: `Task id "${task.id}" is not unique`,
      });
    }
    seen.add(task.id);
    issues.push(...groupIssues(task, index));
  });
  return issues;
}

/** compare/order: groups must agree with targets/objects and give one unambiguous answer. */
function groupIssues(task: LevelTask, index: number): ContentIssue[] {
  if (task.type === 'distribute') return [];
  const issues: ContentIssue[] = [];
  const path = `tasks[${index}].groups`;
  if (task.groups.length !== task.targets) {
    issues.push({
      code: 'groups_target_mismatch',
      path,
      message: `Expected ${task.targets} groups (targets) but got ${task.groups.length}`,
    });
  }
  const total = task.groups.reduce((sum, value) => sum + value, 0);
  if (total !== task.objects) {
    issues.push({
      code: 'groups_total_mismatch',
      path,
      message: `Groups sum to ${total} but the task has ${task.objects} objects`,
    });
  }
  const answer = task.type === 'compare' ? derivedCompareIndex(task) : derivedOrder(task);
  if (answer === undefined) {
    issues.push({
      code: 'ambiguous_answer',
      path,
      message:
        task.type === 'compare'
          ? `More than one group has the ${task.pick === 'more' ? 'most' : 'fewest'} objects`
          : 'Groups must have distinct quantities to be ordered unambiguously',
    });
  }
  return issues;
}

/** Validates public level content: schema first, then semantic rules. */
export function parseLevel(input: unknown): ContentResult<Level> {
  const parsed = levelSchema.safeParse(input);
  if (!parsed.success) return { ok: false, issues: schemaIssues(parsed.error) };
  const issues = levelSemanticIssues(parsed.data);
  return issues.length > 0 ? { ok: false, issues } : { ok: true, value: parsed.data };
}

/** Validates the shape of private scoring rules (no cross-check with the level). */
export function parseScoringRules(input: unknown): ContentResult<ScoringRules> {
  const parsed = scoringRulesSchema.safeParse(input);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, issues: schemaIssues(parsed.error) };
}

/**
 * Cross-checks a valid level against its private rules: every task has exactly one rule of the
 * matching shape and the expected answer is reachable / consistent with the public content.
 */
export function checkAnswerReachability(level: Level, scoring: ScoringRules): ContentIssue[] {
  const issues: ContentIssue[] = [];
  if (scoring.levelId !== level.levelId) {
    issues.push({
      code: 'level_id_mismatch',
      path: 'levelId',
      message: `Scoring levelId "${scoring.levelId}" does not match level "${level.levelId}"`,
    });
  }

  const taskIds = new Set(level.tasks.map((task) => task.id));
  for (const ruleTaskId of Object.keys(scoring.rules)) {
    if (!taskIds.has(ruleTaskId)) {
      issues.push({
        code: 'unknown_rule_task',
        path: `rules.${ruleTaskId}`,
        message: `Rule references unknown task "${ruleTaskId}"`,
      });
    }
  }

  level.tasks.forEach((task, index) => {
    const rule = Object.hasOwn(scoring.rules, task.id) ? scoring.rules[task.id] : undefined;
    if (!rule) {
      issues.push({
        code: 'missing_rule',
        path: `tasks[${index}]`,
        message: `Task "${task.id}" has no scoring rule`,
      });
      return;
    }
    issues.push(...ruleIssues(task, rule, index));
  });
  return issues;
}

function ruleIssues(task: LevelTask, rule: ScoringRule, index: number): ContentIssue[] {
  const path = `rules.${task.id}`;
  const typeMismatch = (): ContentIssue[] => [
    {
      code: 'rule_type_mismatch',
      path,
      message: `Rule shape does not match the "${task.type}" task at tasks[${index}]`,
    },
  ];

  switch (task.type) {
    case 'distribute': {
      if (!('expectedCounts' in rule)) return typeMismatch();
      const issues: ContentIssue[] = [];
      if (rule.expectedCounts.length !== task.targets) {
        issues.push({
          code: 'rule_target_count_mismatch',
          path: `${path}.expectedCounts`,
          message: `Expected ${task.targets} counts (targets) but got ${rule.expectedCounts.length}`,
        });
      }
      const total = rule.expectedCounts.reduce((sum, count) => sum + count, 0);
      if (total !== task.objects) {
        issues.push({
          code: 'rule_total_mismatch',
          path: `${path}.expectedCounts`,
          message: `Expected counts sum to ${total} but the task has ${task.objects} objects`,
        });
      }
      return issues;
    }
    case 'compare': {
      if (!('expectedIndex' in rule)) return typeMismatch();
      const expected = derivedCompareIndex(task);
      return expected === undefined || rule.expectedIndex === expected
        ? []
        : [
            {
              code: 'rule_answer_mismatch',
              path: `${path}.expectedIndex`,
              message: `Rule expects group ${rule.expectedIndex} but the content implies group ${expected}`,
            },
          ];
    }
    case 'order': {
      if (!('expectedOrder' in rule)) return typeMismatch();
      const expected = derivedOrder(task);
      const same =
        expected !== undefined &&
        rule.expectedOrder.length === expected.length &&
        rule.expectedOrder.every((value, i) => value === expected[i]);
      return expected === undefined || same
        ? []
        : [
            {
              code: 'rule_answer_mismatch',
              path: `${path}.expectedOrder`,
              message: `Rule order [${rule.expectedOrder.join(',')}] does not match the content`,
            },
          ];
    }
  }
}

/** Fixture/authoring loader: validates public content and private rules together. */
export function loadLevelWithScoring(
  levelInput: unknown,
  scoringInput: unknown,
): ContentResult<{ level: Level; scoring: ScoringRules }> {
  const level = parseLevel(levelInput);
  const scoring = parseScoringRules(scoringInput);
  if (!level.ok || !scoring.ok) {
    const prefix = (scope: string, list: readonly ContentIssue[]) =>
      list.map((issue) => ({ ...issue, path: issue.path ? `${scope}.${issue.path}` : scope }));
    return {
      ok: false,
      issues: [
        ...(level.ok ? [] : prefix('level', level.issues)),
        ...(scoring.ok ? [] : prefix('scoring', scoring.issues)),
      ],
    };
  }
  const issues = checkAnswerReachability(level.value, scoring.value);
  return issues.length > 0
    ? { ok: false, issues }
    : { ok: true, value: { level: level.value, scoring: scoring.value } };
}
