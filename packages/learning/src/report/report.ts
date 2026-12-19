import type { FeedbackCode, SkillReport } from '@learnquest/contracts';
import { summarizeSkill, type MasteryAttempt } from '../mastery/mastery';

/** A server-recorded attempt with the skill of its task (from the session's pinned version). */
export interface ReportAttempt extends MasteryAttempt {
  skill: string;
  feedbackCode: FeedbackCode;
}

export interface ReportRange {
  /** ISO 8601, inclusive. */
  from: string;
  /** ISO 8601, inclusive. */
  to: string;
}

const inRange = (at: number, from: number, to: number) => at >= from && at <= to;

/**
 * Per-skill report (F05): mastery from evidence up to `to`; counts in [from, to] that keep
 * first attempts, hinted first attempts, retries and error tags apart. Sorted by skill code.
 */
export function summarizeSkills(
  attempts: readonly ReportAttempt[],
  range: ReportRange,
): SkillReport[] {
  const from = Date.parse(range.from);
  const to = Date.parse(range.to);
  const bySkill = new Map<string, ReportAttempt[]>();
  for (const attempt of attempts) {
    if (Date.parse(attempt.at) > to) continue;
    const list = bySkill.get(attempt.skill) ?? [];
    list.push(attempt);
    bySkill.set(attempt.skill, list);
  }
  return [...bySkill.keys()].sort().map((skill) => {
    const all = bySkill.get(skill) ?? [];
    const mastery = summarizeSkill(all);
    const current = all.filter((a) => inRange(Date.parse(a.at), from, to));
    const first = current.filter((a) => a.isFirst);
    const errorTags = { quantity: 0, relation: 0, operation: 0, unknown: 0 };
    for (const a of current) if (a.feedbackCode !== 'correct') errorTags[a.feedbackCode] += 1;
    return {
      skill,
      status: mastery.status,
      sample: { size: mastery.size, correct: mastery.correct, contexts: mastery.contexts },
      firstAttempts: {
        total: first.length,
        correct: first.filter((a) => a.correct).length,
        withHints: first.filter((a) => a.hints > 0).length,
      },
      retries: current.length - first.length,
      errorTags,
    };
  });
}
