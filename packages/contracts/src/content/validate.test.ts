import { describe, expect, it } from 'vitest';
import type { CompareTask, Level, LevelTask, OrderTask } from './level-schema';
import type { ScoringRules } from './scoring-schema';
import {
  checkAnswerReachability,
  loadLevelWithScoring,
  parseLevel,
  parseScoringRules,
} from './validate';

const task: LevelTask = {
  id: 't1',
  type: 'distribute',
  skill: 'division_equal_groups',
  prompt: '把12顆水果平均放進3個籃子',
  objects: 12,
  targets: 3,
  hints: ['每個籃子要一樣多'],
};
const level: Level = { schemaVersion: 1, levelId: 'equal-groups-01', grade: 3, tasks: [task] };
const scoring: ScoringRules = { levelId: 'equal-groups-01', rules: { t1: { expectedCounts: [4, 4, 4] } } };
const codes = (issues: readonly { code: string }[]) => issues.map((i) => i.code);

describe('parseLevel', () => {
  it('accepts valid content and returns typed data', () => {
    expect(parseLevel(level)).toEqual({ ok: true, value: level });
  });

  it('reports schema issues with a readable path', () => {
    const result = parseLevel({ ...level, tasks: [{ ...task, objects: 0 }] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]).toMatchObject({ code: 'schema', path: 'tasks[0].objects' });
  });

  it('rejects duplicate task ids', () => {
    const result = parseLevel({ ...level, tasks: [task, task] });
    expect(result).toEqual({
      ok: false,
      issues: [expect.objectContaining({ code: 'duplicate_task_id', path: 'tasks[1].id' })],
    });
  });
});

describe('parseScoringRules', () => {
  it('accepts the distribute rule shape', () => {
    expect(parseScoringRules(scoring).ok).toBe(true);
  });

  it.each([
    ['negative count', { ...scoring, rules: { t1: { expectedCounts: [-1, 13] } } }],
    ['empty counts', { ...scoring, rules: { t1: { expectedCounts: [] } } }],
    ['extra rule property', { ...scoring, rules: { t1: { expectedCounts: [12], extra: true } } }],
    ['missing levelId', { rules: scoring.rules }],
  ])('rejects %s', (_name, input) => {
    expect(parseScoringRules(input).ok).toBe(false);
  });
});

describe('checkAnswerReachability', () => {
  it('passes when counts match targets and sum to objects', () => {
    expect(checkAnswerReachability(level, scoring)).toEqual([]);
  });

  it('rejects mismatched levelId', () => {
    expect(codes(checkAnswerReachability(level, { ...scoring, levelId: 'other' }))).toEqual([
      'level_id_mismatch',
    ]);
  });

  it('rejects wrong number of targets and unreachable totals', () => {
    expect(codes(checkAnswerReachability(level, { ...scoring, rules: { t1: { expectedCounts: [4, 4] } } }))).toEqual([
      'rule_target_count_mismatch',
      'rule_total_mismatch',
    ]);
    expect(codes(checkAnswerReachability(level, { ...scoring, rules: { t1: { expectedCounts: [4, 4, 5] } } }))).toEqual([
      'rule_total_mismatch',
    ]);
  });

  it('rejects missing and unknown rules', () => {
    expect(codes(checkAnswerReachability(level, { ...scoring, rules: { t9: { expectedCounts: [12] } } }))).toEqual([
      'unknown_rule_task',
      'missing_rule',
    ]);
  });

  it('does not treat inherited object keys as rules', () => {
    const tricky: Level = { ...level, tasks: [{ ...task, id: 'toString' }] };
    expect(codes(checkAnswerReachability(tricky, { ...scoring, rules: {} }))).toEqual(['missing_rule']);
  });

  it('rejects a rule whose shape does not match the task type', () => {
    expect(codes(checkAnswerReachability(level, { ...scoring, rules: { t1: { expectedIndex: 0 } } }))).toEqual([
      'rule_type_mismatch',
    ]);
  });
});

describe('loadLevelWithScoring', () => {
  it('returns both documents when valid', () => {
    expect(loadLevelWithScoring(level, scoring)).toEqual({ ok: true, value: { level, scoring } });
  });

  it('prefixes issue paths with the document they came from', () => {
    const result = loadLevelWithScoring({ ...level, grade: 5 }, { rules: {} });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((i) => i.path)).toEqual(['level.grade', 'scoring.levelId']);
    }
  });
});

const compareTask: CompareTask = {
  id: 'c1',
  type: 'compare',
  skill: 'add_compare',
  prompt: '哪一籃的蘋果比較多？',
  objects: 12,
  targets: 2,
  groups: [5, 7],
  pick: 'more',
  hints: ['一個一個數數看'],
};
const orderTask: OrderTask = {
  id: 'o1',
  type: 'order',
  skill: 'add_compare',
  prompt: '把籃子由少排到多',
  objects: 6,
  targets: 3,
  groups: [3, 1, 2],
  direction: 'ascending',
  hints: [],
};
const mixedLevel: Level = { ...level, tasks: [task, compareTask, orderTask] };
const mixedScoring: ScoringRules = {
  levelId: level.levelId,
  rules: {
    t1: { expectedCounts: [4, 4, 4] },
    c1: { expectedIndex: 1 },
    o1: { expectedOrder: [1, 2, 0] },
  },
};

describe('compare/order content', () => {
  it('accepts a mixed level with consistent rules', () => {
    expect(loadLevelWithScoring(mixedLevel, mixedScoring).ok).toBe(true);
  });

  it.each([
    ['groups/targets mismatch', { ...compareTask, targets: 3 }, ['groups_target_mismatch']],
    ['groups/objects mismatch', { ...compareTask, objects: 13 }, ['groups_total_mismatch']],
    ['tied extreme for compare', { ...compareTask, groups: [6, 6] }, ['ambiguous_answer']],
    ['tied fewest for compare', { ...compareTask, groups: [2, 2, 8], targets: 3, pick: 'fewer' as const }, ['ambiguous_answer']],
    ['duplicate quantities for order', { ...orderTask, groups: [2, 2, 2] }, ['ambiguous_answer']],
  ])('rejects %s', (_name, badTask, expected) => {
    const result = parseLevel({ ...level, tasks: [badTask] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(codes(result.issues)).toEqual(expected);
  });

  it('allows a tie that does not affect the compare answer', () => {
    const result = parseLevel({ ...level, tasks: [{ ...compareTask, groups: [2, 2, 8], targets: 3 }] });
    expect(result.ok).toBe(true);
  });

  it('rejects rules that disagree with the public content', () => {
    const wrong: ScoringRules = {
      ...mixedScoring,
      rules: { ...mixedScoring.rules, c1: { expectedIndex: 0 }, o1: { expectedOrder: [0, 1, 2] } },
    };
    expect(codes(checkAnswerReachability(mixedLevel, wrong))).toEqual([
      'rule_answer_mismatch',
      'rule_answer_mismatch',
    ]);
  });

  it('rejects an order rule with the wrong length', () => {
    const wrong: ScoringRules = { ...mixedScoring, rules: { ...mixedScoring.rules, o1: { expectedOrder: [1, 2] } } };
    expect(codes(checkAnswerReachability(mixedLevel, wrong))).toEqual(['rule_answer_mismatch']);
  });
});
