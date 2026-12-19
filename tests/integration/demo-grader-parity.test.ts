import type { LevelTask, TaskResponse } from '@learnquest/contracts';
import { grade } from '@learnquest/learning';
import { describe, expect, it } from 'vitest';
import { gradeDemo } from '../../apps/game/src/features/learning/demo/demo-grader';
import { DEMO_ANSWER_KEY, DEMO_LEVEL } from '../../apps/game/src/features/learning/demo/demo-level';

/** Every response the scene can produce for a task (counts are bounded by the object pool). */
function* responsesFor(task: LevelTask): Generator<TaskResponse> {
  if (task.type === 'compare') {
    for (let i = 0; i < task.groups.length; i += 1) yield { kind: 'compare', selectedIndex: i };
    return;
  }
  if (task.type === 'order') {
    const permute = function* (rest: number[], prefix: number[]): Generator<number[]> {
      if (rest.length === 0) yield prefix;
      for (const [i, value] of rest.entries()) {
        yield* permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...prefix, value]);
      }
    };
    for (const sequence of permute([...task.groups.keys()], [])) yield { kind: 'order', sequence };
    return;
  }
  const fill = function* (slots: number, left: number): Generator<number[]> {
    if (slots === 0) {
      yield [];
      return;
    }
    for (let c = 0; c <= left; c += 1)
      for (const rest of fill(slots - 1, left - c)) yield [c, ...rest];
  };
  for (const counts of fill(task.targets, task.objects)) {
    if (counts.some((c) => c > 0)) yield { kind: 'distribute', counts };
  }
}

/**
 * The public demo grader is a separate implementation (the browser must not load the official
 * one); it must agree with the official server grader on every reachable demo response.
 */
describe('demo grader parity with the official grader', () => {
  it.each(DEMO_LEVEL.tasks.map((t) => [t.id, t] as const))('%s', (_id, task) => {
    const rule = DEMO_ANSWER_KEY.rules[task.id];
    if (!rule) throw new Error(`missing demo rule ${task.id}`);
    let checked = 0;
    let correct = 0;
    for (const response of responsesFor(task)) {
      const official = grade(task, response, rule);
      if (!official.ok) throw new Error(`official grader rejected ${JSON.stringify(response)}`);
      const demo = gradeDemo(task, response, rule);
      expect(demo, JSON.stringify(response)).toEqual({
        correct: official.correct,
        feedbackCode: official.feedbackCode,
      });
      checked += 1;
      if (demo.correct) correct += 1;
    }
    expect(checked).toBeGreaterThan(1);
    expect(correct).toBe(1);
  });
});
