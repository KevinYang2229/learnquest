import {
  MASTERY_MIN_CONTEXTS,
  MASTERY_MIN_CORRECT,
  MASTERY_SAMPLE_SIZE,
  type SkillReport,
} from '@learnquest/contracts';

/**
 * Skill mastery for the parent report (LEARNING-ENGINE, DEVELOPMENT-SPEC §3). Pure and
 * deterministic. Only server-confirmed first attempts made without a hint count: the most recent
 * MASTERY_SAMPLE_SIZE of them, with at least MASTERY_MIN_CORRECT correct across at least
 * MASTERY_MIN_CONTEXTS contexts, mark "initial mastery". Fewer samples → insufficient data.
 * This is an observation for parents, never a clinical or formal assessment.
 */
export type MasteryStatus = SkillReport['status'];

export interface MasteryAttempt {
  /** First attempt at this task in its session (server-recorded). */
  isFirst: boolean;
  /** Hints shown before this attempt (server-recorded hint events). */
  hints: number;
  correct: boolean;
  /** The situation of the task: the server-recorded context key (task type, T07). */
  context: string;
  /** ISO 8601 time the server recorded the attempt. */
  at: string;
}

export interface SkillMastery {
  status: MasteryStatus;
  /** Size of the sample used (0…MASTERY_SAMPLE_SIZE). */
  size: number;
  correct: number;
  contexts: number;
}

/** First attempts without a hint: the only ones that count as evidence. */
export function isMasteryEvidence(attempt: MasteryAttempt): boolean {
  return attempt.isFirst && attempt.hints === 0;
}

export function summarizeSkill(attempts: readonly MasteryAttempt[]): SkillMastery {
  const sample = attempts
    .filter(isMasteryEvidence)
    .map((attempt, index) => ({ attempt, index, time: Date.parse(attempt.at) }))
    // Most recent first; equal times keep input order (later input = more recent).
    .sort((a, b) => b.time - a.time || b.index - a.index)
    .slice(0, MASTERY_SAMPLE_SIZE)
    .map(({ attempt }) => attempt);
  const correct = sample.filter((a) => a.correct).length;
  const contexts = new Set(sample.map((a) => a.context)).size;
  const status: MasteryStatus =
    sample.length < MASTERY_SAMPLE_SIZE
      ? 'insufficient'
      : correct >= MASTERY_MIN_CORRECT && contexts >= MASTERY_MIN_CONTEXTS
        ? 'initial_mastery'
        : 'practicing';
  return { status, size: sample.length, correct, contexts };
}
