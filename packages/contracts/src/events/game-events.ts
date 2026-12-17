import type { LevelTask } from '../content/level-schema';

/**
 * Typed event contract between React (host) and Phaser scenes (GAME-ENGINE, ADR-016/017).
 * Events are split by direction so each side can only emit what it owns. Payloads are plain
 * serialisable data: React and Phaser never share mutable objects.
 */

export interface DistributeResponse {
  kind: 'distribute';
  /** Objects placed in each target, index-aligned with the task's targets. */
  counts: number[];
}
export interface CompareResponse {
  kind: 'compare';
  /** Index of the chosen group. */
  selectedIndex: number;
}
export interface OrderResponse {
  kind: 'order';
  /** Group indices in the arranged order. */
  sequence: number[];
}
export type TaskResponse = DistributeResponse | CompareResponse | OrderResponse;

/** Observation tags from LDD; never a diagnosis. */
export type ErrorTag = 'quantity' | 'relation' | 'operation' | 'unknown';
export type FeedbackCode = 'correct' | ErrorTag;

/** User intents for a task, from canvas gestures or the accessible DOM controls. */
export type InteractionAction =
  /** distribute: move one object from the pool into a target. */
  | { type: 'place'; target: number }
  /** distribute: move one object from a target back to the pool. */
  | { type: 'remove'; target: number }
  /** distribute: move one object between targets. */
  | { type: 'move'; from: number; to: number }
  /** compare: choose a group. */
  | { type: 'select'; group: number }
  /** order: swap two positions in the arrangement. */
  | { type: 'swap'; a: number; b: number }
  | { type: 'reset' }
  | { type: 'submit' };

export type InteractionStatus = 'interact' | 'submitted';

/** Read-only snapshot of the current task interaction, mirrored to the DOM controls. */
export type InteractionSnapshot =
  | { kind: 'distribute'; status: InteractionStatus; pool: number; counts: number[]; canSubmit: boolean }
  | { kind: 'compare'; status: InteractionStatus; groups: number[]; selected: number | null; canSubmit: boolean }
  | { kind: 'order'; status: InteractionStatus; groups: number[]; sequence: number[]; canSubmit: boolean };

/** Emitted by scenes, handled by the React host. */
export interface SceneToHostEvents {
  'level:ready': { levelId: string };
  'interaction:state': { taskId: string; state: InteractionSnapshot };
  'task:submit': { taskId: string; clientEventId: string; response: TaskResponse };
  'scene:dispose': { sceneKey: string };
}

/** Emitted by the React host, handled by scenes. */
export interface HostToSceneEvents {
  /** Show a task (public content only; private scoring never reaches the browser). */
  'task:start': { task: LevelTask };
  'interaction:action': { taskId: string; action: InteractionAction };
  'task:feedback': {
    taskId: string;
    clientEventId: string;
    correct: boolean;
    feedbackCode: FeedbackCode;
  };
  'level:complete': { levelId: string };
}

export type GameEvents = SceneToHostEvents & HostToSceneEvents;
export type GameEventName = keyof GameEvents;

export const GAME_EVENT_NAMES = [
  'level:ready',
  'interaction:state',
  'task:submit',
  'scene:dispose',
  'task:start',
  'interaction:action',
  'task:feedback',
  'level:complete',
] as const satisfies readonly GameEventName[];
