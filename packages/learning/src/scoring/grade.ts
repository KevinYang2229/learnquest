import {
  taskResponseSchema,
  type ErrorTag,
  type LevelTask,
  type ScoringRule,
  type TaskResponse,
} from '@learnquest/contracts';

/**
 * - invalid_response: malformed, wrong kind for the task, or out of range for this task.
 *   Not an attempt: the API answers 400 and nothing is recorded.
 * - rule_mismatch: the private rule does not fit the task (content bug; server error, not the child's).
 */
export type GradeError = 'invalid_response' | 'rule_mismatch';

export type GradeResult =
  | { ok: true; correct: true; feedbackCode: 'correct' }
  | { ok: true; correct: false; feedbackCode: ErrorTag }
  | { ok: false; error: GradeError; message: string };

const correct: GradeResult = { ok: true, correct: true, feedbackCode: 'correct' };
const wrong = (feedbackCode: ErrorTag): GradeResult => ({ ok: true, correct: false, feedbackCode });
const invalid = (message: string): GradeResult => ({
  ok: false,
  error: 'invalid_response',
  message,
});
const ruleMismatch = (message: string): GradeResult => ({
  ok: false,
  error: 'rule_mismatch',
  message,
});

const sameArray = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

const isPermutation = (sequence: readonly number[], length: number) =>
  sequence.length === length &&
  new Set(sequence).size === length &&
  sequence.every((v) => v >= 0 && v < length);

/**
 * Pure server-side grading: grade(task, response, privateRule) → correct / feedbackCode.
 * Error tags are observation hypotheses (LDD), never a diagnosis:
 * - distribute: total placed ≠ objects → quantity; right total, wrong split → relation.
 * - compare / order: wrong choice or arrangement → relation (misjudged more/fewer).
 * - operation is reserved for expression tasks (not in the current templates).
 */
export function grade(task: LevelTask, response: unknown, rule: ScoringRule): GradeResult {
  const parsed = taskResponseSchema.safeParse(response);
  if (!parsed.success) return invalid('Response does not match the TaskResponse contract');
  const answer: TaskResponse = parsed.data;
  if (answer.kind !== task.type) {
    return invalid(`Expected a "${task.type}" response but got "${answer.kind}"`);
  }

  switch (task.type) {
    case 'distribute': {
      if (answer.kind !== 'distribute') return invalid('kind mismatch');
      if (!('expectedCounts' in rule)) return ruleMismatch('Distribute task needs expectedCounts');
      if (rule.expectedCounts.length !== task.targets) {
        return ruleMismatch('expectedCounts length differs from targets');
      }
      if (answer.counts.length !== task.targets) {
        return invalid(`Expected ${task.targets} counts but got ${answer.counts.length}`);
      }
      const total = answer.counts.reduce((sum, c) => sum + c, 0);
      if (total !== task.objects) return wrong('quantity');
      return sameArray(answer.counts, rule.expectedCounts) ? correct : wrong('relation');
    }
    case 'compare': {
      if (answer.kind !== 'compare') return invalid('kind mismatch');
      if (!('expectedIndex' in rule)) return ruleMismatch('Compare task needs expectedIndex');
      if (rule.expectedIndex >= task.groups.length)
        return ruleMismatch('expectedIndex out of range');
      if (answer.selectedIndex >= task.groups.length) {
        return invalid(`Group ${answer.selectedIndex} does not exist`);
      }
      return answer.selectedIndex === rule.expectedIndex ? correct : wrong('relation');
    }
    case 'order': {
      if (answer.kind !== 'order') return invalid('kind mismatch');
      if (!('expectedOrder' in rule)) return ruleMismatch('Order task needs expectedOrder');
      const n = task.groups.length;
      if (!isPermutation(rule.expectedOrder, n))
        return ruleMismatch('expectedOrder is not a permutation');
      if (!isPermutation(answer.sequence, n)) {
        return invalid('Sequence must contain every group exactly once');
      }
      return sameArray(answer.sequence, rule.expectedOrder) ? correct : wrong('relation');
    }
  }
}
