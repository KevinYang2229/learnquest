import type { LevelTask } from '@learnquest/contracts';

/** A hint request as recorded by the server (POST /sessions/{id}/hints). */
export interface HintEvent {
  taskId: string;
  clientEventId: string;
}

export type HintResult =
  | {
      ok: true;
      /** 0-based index into task.hints. */
      index: number;
      text: string;
      remaining: number;
      /** True when this clientEventId was already served: the same hint is returned again. */
      duplicate: boolean;
    }
  | { ok: false; error: 'task_mismatch' | 'no_more_hints' };

/** Distinct hint requests for one task, in first-seen order (resends are ignored). */
export function uniqueHintEvents(events: readonly HintEvent[], taskId: string): HintEvent[] {
  const seen = new Set<string>();
  const unique: HintEvent[] = [];
  for (const event of events) {
    if (event.taskId !== taskId || seen.has(event.clientEventId)) continue;
    seen.add(event.clientEventId);
    unique.push(event);
  }
  return unique;
}

/** Server-confirmed hint count for a task; never trust a client-sent hintCount. */
export function countHints(events: readonly HintEvent[], taskId: string): number {
  return uniqueHintEvents(events, taskId).length;
}

/**
 * Progressive hints: the n-th distinct request gets task.hints[n] (authored concrete → relation →
 * expression, LDD). A resent request returns the hint it already received. Hints never reveal
 * the private answer and never reduce rewards.
 */
export function nextHint(
  task: LevelTask,
  prior: readonly HintEvent[],
  request: HintEvent,
): HintResult {
  if (request.taskId !== task.id) return { ok: false, error: 'task_mismatch' };
  const unique = uniqueHintEvents(prior, task.id);
  const existing = unique.findIndex((e) => e.clientEventId === request.clientEventId);
  const index = existing >= 0 ? existing : unique.length;
  const text = task.hints[index];
  if (text === undefined) return { ok: false, error: 'no_more_hints' };
  return {
    ok: true,
    index,
    text,
    remaining: task.hints.length - index - 1,
    duplicate: existing >= 0,
  };
}
