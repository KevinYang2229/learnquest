import { loadLevelWithScoring } from '@learnquest/contracts';
import { describe, expect, it } from 'vitest';
import { DEMO_ANSWER_KEY, DEMO_LEVEL } from './demo-level';

describe('guest demo level', () => {
  it('passes schema, semantic and answer-consistency checks', () => {
    const result = loadLevelWithScoring(DEMO_LEVEL, DEMO_ANSWER_KEY);
    expect(result.ok, JSON.stringify(result)).toBe(true);
  });

  it('covers every template type with at least one hint each', () => {
    expect(new Set(DEMO_LEVEL.tasks.map((t) => t.type))).toEqual(
      new Set(['distribute', 'compare', 'order']),
    );
    for (const task of DEMO_LEVEL.tasks) expect(task.hints.length).toBeGreaterThan(0);
  });
});
