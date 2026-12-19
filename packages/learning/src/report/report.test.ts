import { skillReportSchema } from '@learnquest/contracts';
import { describe, expect, it } from 'vitest';
import { summarizeSkills, type ReportAttempt } from './report';

const day = (d: number, minute = 0) => new Date(Date.UTC(2026, 11, d, 8, minute)).toISOString();
const RANGE = { from: day(10), to: day(20, 59) };

function attempt(overrides: Partial<ReportAttempt>): ReportAttempt {
  return {
    skill: 'division_equal_groups',
    isFirst: true,
    hints: 0,
    correct: true,
    feedbackCode: 'correct',
    context: 'level-a',
    at: day(15),
    ...overrides,
  };
}

describe('summarizeSkills', () => {
  it('keeps first attempts, hinted first attempts and retries apart', () => {
    const [report] = summarizeSkills(
      [
        attempt({ at: day(15, 1) }),
        attempt({ at: day(15, 2), hints: 2, correct: false, feedbackCode: 'relation' }),
        attempt({ at: day(15, 3), isFirst: false }),
        attempt({ at: day(15, 4), isFirst: false, correct: false, feedbackCode: 'quantity' }),
      ],
      RANGE,
    );
    expect(report).toEqual({
      skill: 'division_equal_groups',
      status: 'insufficient',
      sample: { size: 1, correct: 1, contexts: 1 },
      firstAttempts: { total: 2, correct: 1, withHints: 1 },
      retries: 2,
      errorTags: { quantity: 1, relation: 1, operation: 0, unknown: 0 },
    });
    expect(skillReportSchema.safeParse(report).success).toBe(true);
  });

  it('mastery uses evidence before the range too, counts only the range', () => {
    const before = ['level-a', 'level-b', 'level-a', 'level-b'].map((context, i) =>
      attempt({ context, at: day(2, i) }),
    );
    const [report] = summarizeSkills([...before, attempt({ at: day(12) })], RANGE);
    expect(report?.status).toBe('initial_mastery');
    expect(report?.firstAttempts.total).toBe(1);
  });

  it('ignores anything after the range end', () => {
    const later = Array.from({ length: 5 }, (_, i) =>
      attempt({ at: day(25, i), context: i % 2 ? 'a' : 'b' }),
    );
    expect(summarizeSkills(later, RANGE)).toEqual([]);
  });

  it('groups by skill, sorted by code', () => {
    const skills = summarizeSkills(
      [attempt({ skill: 'two_step' }), attempt({ skill: 'add_compare' })],
      RANGE,
    ).map((r) => r.skill);
    expect(skills).toEqual(['add_compare', 'two_step']);
  });
});
