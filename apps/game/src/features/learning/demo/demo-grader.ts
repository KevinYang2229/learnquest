import type {
  ErrorTag,
  FeedbackCode,
  LevelTask,
  ScoringRule,
  TaskResponse,
} from '@learnquest/contracts';

export interface DemoGrade {
  correct: boolean;
  feedbackCode: FeedbackCode;
}

/**
 * Independent public demo grader (MODULE-DEPENDENCIES: guest play may use a separate public
 * example grader; it must not load private rules or grant official rewards). It only ever sees
 * DEMO_ANSWER_KEY. Its verdicts are checked against the official server grader in
 * tests/integration/demo-grader-parity.test.ts.
 */
export function gradeDemo(task: LevelTask, response: TaskResponse, rule: ScoringRule): DemoGrade {
  const wrong = (feedbackCode: ErrorTag): DemoGrade => ({ correct: false, feedbackCode });
  const right: DemoGrade = { correct: true, feedbackCode: 'correct' };

  if (response.kind === 'distribute' && task.type === 'distribute' && 'expectedCounts' in rule) {
    const total = response.counts.reduce((sum, c) => sum + c, 0);
    if (total !== task.objects) return wrong('quantity');
    const same =
      response.counts.length === rule.expectedCounts.length &&
      response.counts.every((c, i) => c === rule.expectedCounts[i]);
    return same ? right : wrong('relation');
  }
  if (response.kind === 'compare' && task.type === 'compare' && 'expectedIndex' in rule) {
    return response.selectedIndex === rule.expectedIndex ? right : wrong('relation');
  }
  if (response.kind === 'order' && task.type === 'order' && 'expectedOrder' in rule) {
    const same =
      response.sequence.length === rule.expectedOrder.length &&
      response.sequence.every((g, i) => g === rule.expectedOrder[i]);
    return same ? right : wrong('relation');
  }
  return wrong('unknown');
}
