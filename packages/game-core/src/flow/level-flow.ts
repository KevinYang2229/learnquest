import type { FeedbackCode } from '@learnquest/contracts';

/**
 * Level flow (GAME-ENGINE): INTRO → INTERACT → CHECK → FEEDBACK → COMPLETE.
 * Pure reducer; the host decides how a submission is checked (public demo grader or server API).
 * - A wrong answer returns to INTERACT (the scene reopens the task) and keeps the feedback.
 * - A correct answer waits in FEEDBACK until the player continues.
 */
export type LevelPhase = 'intro' | 'interact' | 'check' | 'feedback' | 'complete';

export interface TaskFeedback {
  taskId: string;
  clientEventId: string;
  correct: boolean;
  feedbackCode: FeedbackCode;
}

export interface LevelFlowState {
  phase: LevelPhase;
  taskIds: readonly string[];
  taskIndex: number;
  /** Submission awaiting a result. */
  pending: { taskId: string; clientEventId: string } | null;
  feedback: TaskFeedback | null;
  /** Hints shown for the current task. */
  hintsShown: number;
  /** Checked submissions for the current task. */
  attempts: number;
}

export type LevelFlowEvent =
  | { type: 'start' }
  | { type: 'submit'; taskId: string; clientEventId: string }
  | { type: 'result'; feedback: TaskFeedback }
  | { type: 'hint' }
  | { type: 'next' }
  | { type: 'restart' };

export function createLevelFlow(taskIds: readonly string[]): LevelFlowState {
  if (taskIds.length < 1) throw new Error('A level needs at least one task');
  return {
    phase: 'intro',
    taskIds,
    taskIndex: 0,
    pending: null,
    feedback: null,
    hintsShown: 0,
    attempts: 0,
  };
}

/**
 * Rebuilds the flow from server-recorded progress (T08: leaving and coming back resumes the level).
 * Starts at the first unsolved task with its hints already shown; all solved → complete.
 */
export function resumeLevelFlow(
  taskIds: readonly string[],
  solvedTaskIds: readonly string[],
  hintsUsed: Readonly<Record<string, number>>,
): LevelFlowState {
  const fresh = createLevelFlow(taskIds);
  const solved = new Set(solvedTaskIds);
  const index = taskIds.findIndex((id) => !solved.has(id));
  if (index < 0) return { ...fresh, phase: 'complete', taskIndex: taskIds.length - 1 };
  const taskId = taskIds[index] ?? '';
  return { ...fresh, taskIndex: index, hintsShown: Math.max(0, hintsUsed[taskId] ?? 0) };
}

export function currentTaskId(state: LevelFlowState): string {
  const id = state.taskIds[state.taskIndex];
  if (id === undefined) throw new Error('Level flow task index out of range');
  return id;
}

export function reduceLevelFlow(state: LevelFlowState, event: LevelFlowEvent): LevelFlowState {
  switch (event.type) {
    case 'start':
      return state.phase === 'intro' ? { ...state, phase: 'interact' } : state;
    case 'submit':
      // Only the current task may be submitted; stale scene events are ignored.
      if (state.phase !== 'interact' || event.taskId !== currentTaskId(state)) return state;
      return {
        ...state,
        phase: 'check',
        pending: { taskId: event.taskId, clientEventId: event.clientEventId },
      };
    case 'result': {
      const { pending } = state;
      if (state.phase !== 'check' || !pending) return state;
      if (
        pending.clientEventId !== event.feedback.clientEventId ||
        pending.taskId !== event.feedback.taskId
      ) {
        return state;
      }
      return {
        ...state,
        phase: event.feedback.correct ? 'feedback' : 'interact',
        pending: null,
        feedback: event.feedback,
        attempts: state.attempts + 1,
      };
    }
    case 'hint':
      return state.phase === 'interact' ? { ...state, hintsShown: state.hintsShown + 1 } : state;
    case 'next': {
      if (state.phase !== 'feedback' || !state.feedback?.correct) return state;
      const last = state.taskIndex >= state.taskIds.length - 1;
      return last
        ? { ...state, phase: 'complete', feedback: null }
        : {
            ...state,
            phase: 'interact',
            taskIndex: state.taskIndex + 1,
            feedback: null,
            hintsShown: 0,
            attempts: 0,
          };
    }
    case 'restart':
      return createLevelFlow(state.taskIds);
  }
}
