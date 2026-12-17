import { describe, expect, it } from 'vitest';
import { summarizeSkill, type MasteryAttempt } from './mastery';

let clock = Date.UTC(2026, 11, 1);
function attempt(overrides: Partial<MasteryAttempt> = {}): MasteryAttempt {
  clock += 60_000;
  return {
    isFirst: true,
    hints: 0,
    correct: true,
    context: 'level-a',
    at: new Date(clock).toISOString(),
    ...overrides,
  };
}
const mixed = (correct: boolean[]) =>
  correct.map((c, i) => attempt({ correct: c, context: i % 2 ? 'level-a' : 'level-b' }));

describe('summarizeSkill (LEARNING-ENGINE cases)', () => {
  it('4/5 correct across two contexts → initial mastery', () => {
    expect(summarizeSkill(mixed([true, true, false, true, true]))).toEqual({
      status: 'initial_mastery',
      size: 5,
      correct: 4,
      contexts: 2,
    });
  });

  it('3/5 → practicing', () => {
    expect(summarizeSkill(mixed([true, false, true, false, true])).status).toBe('practicing');
  });

  it('5/5 in a single context → practicing', () => {
    const one = Array.from({ length: 5 }, () => attempt({ context: 'level-a' }));
    expect(summarizeSkill(one)).toMatchObject({ status: 'practicing', correct: 5, contexts: 1 });
  });

  it('fewer than 5 samples → insufficient, whatever the score', () => {
    expect(summarizeSkill(mixed([true, true, true, true]))).toMatchObject({
      status: 'insufficient',
      size: 4,
    });
    expect(summarizeSkill([])).toEqual({
      status: 'insufficient',
      size: 0,
      correct: 0,
      contexts: 0,
    });
  });

  it('hinted first attempts are excluded (T09 acceptance)', () => {
    const attempts = [...mixed([true, true, true, true]), attempt({ hints: 1 })];
    expect(summarizeSkill(attempts)).toMatchObject({ status: 'insufficient', size: 4 });
  });

  it('retries (not first attempts) are excluded, so resends never count twice', () => {
    const attempts = [
      ...mixed([true, true, true, true]),
      attempt({ isFirst: false }),
      attempt({ isFirst: false, correct: false }),
    ];
    expect(summarizeSkill(attempts)).toMatchObject({ status: 'insufficient', size: 4 });
  });

  it('only the most recent 5 samples count', () => {
    const old = mixed([false, false, false]); // created first → older
    const recent = mixed([true, true, true, true, true]);
    // Input order does not matter: the time decides.
    expect(summarizeSkill([...recent, ...old])).toMatchObject({
      status: 'initial_mastery',
      correct: 5,
    });
    const earlierRight = mixed([true, true, true, true, true]);
    const laterWrong = mixed([false, false, false, true, true]);
    expect(summarizeSkill([...laterWrong, ...earlierRight]).status).toBe('practicing');
  });
});
