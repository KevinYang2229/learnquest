import type {
  InteractionAction,
  InteractionSnapshot,
  InteractionStatus,
  LevelTask,
  TaskResponse,
} from '@learnquest/contracts';

/**
 * Pure interaction models for the three task templates. They hold only what the player did;
 * no correctness or scoring rules live here (scoring is server-side, T04).
 * Every function returns a new state, or the same reference when an action does not apply.
 */
export interface DistributeState {
  kind: 'distribute';
  status: InteractionStatus;
  pool: number;
  counts: number[];
}
export interface CompareState {
  kind: 'compare';
  status: InteractionStatus;
  groups: number[];
  selected: number | null;
}
export interface OrderState {
  kind: 'order';
  status: InteractionStatus;
  groups: number[];
  /** Group indices in current display order. */
  sequence: number[];
}
export type InteractionState = DistributeState | CompareState | OrderState;

export function createInteraction(task: LevelTask): InteractionState {
  switch (task.type) {
    case 'distribute':
      return {
        kind: 'distribute',
        status: 'interact',
        pool: task.objects,
        counts: Array.from({ length: task.targets }, () => 0),
      };
    case 'compare':
      return { kind: 'compare', status: 'interact', groups: [...task.groups], selected: null };
    case 'order':
      return {
        kind: 'order',
        status: 'interact',
        groups: [...task.groups],
        sequence: task.groups.map((_, index) => index),
      };
  }
}

const inRange = (index: number, length: number) =>
  Number.isInteger(index) && index >= 0 && index < length;

export function canSubmit(state: InteractionState): boolean {
  if (state.status !== 'interact') return false;
  switch (state.kind) {
    case 'distribute':
      // Completeness only (every object placed), not correctness.
      return state.pool === 0;
    case 'compare':
      return state.selected !== null;
    case 'order':
      return true;
  }
}

function reduceDistribute(state: DistributeState, action: InteractionAction): DistributeState {
  const { counts } = state;
  const update = (pool: number, next: number[]): DistributeState => ({
    ...state,
    pool,
    counts: next,
  });
  switch (action.type) {
    case 'place': {
      if (state.pool === 0 || !inRange(action.target, counts.length)) return state;
      return update(
        state.pool - 1,
        counts.map((c, i) => (i === action.target ? c + 1 : c)),
      );
    }
    case 'remove': {
      if (!inRange(action.target, counts.length) || counts[action.target] === 0) return state;
      return update(
        state.pool + 1,
        counts.map((c, i) => (i === action.target ? c - 1 : c)),
      );
    }
    case 'move': {
      const { from, to } = action;
      if (from === to || !inRange(from, counts.length) || !inRange(to, counts.length)) return state;
      if (counts[from] === 0) return state;
      return update(
        state.pool,
        counts.map((c, i) => (i === from ? c - 1 : i === to ? c + 1 : c)),
      );
    }
    case 'reset':
      return update(
        state.pool + counts.reduce((sum, c) => sum + c, 0),
        counts.map(() => 0),
      );
    default:
      return state;
  }
}

function reduceCompare(state: CompareState, action: InteractionAction): CompareState {
  switch (action.type) {
    case 'select':
      if (!inRange(action.group, state.groups.length) || state.selected === action.group)
        return state;
      return { ...state, selected: action.group };
    case 'reset':
      return state.selected === null ? state : { ...state, selected: null };
    default:
      return state;
  }
}

function reduceOrder(state: OrderState, action: InteractionAction): OrderState {
  switch (action.type) {
    case 'swap': {
      const { a, b } = action;
      const n = state.sequence.length;
      if (a === b || !inRange(a, n) || !inRange(b, n)) return state;
      const sequence = [...state.sequence];
      const first = sequence[a];
      const second = sequence[b];
      if (first === undefined || second === undefined) return state;
      sequence[a] = second;
      sequence[b] = first;
      return { ...state, sequence };
    }
    case 'reset': {
      const sequence = state.groups.map((_, index) => index);
      return sequence.every((v, i) => v === state.sequence[i]) ? state : { ...state, sequence };
    }
    default:
      return state;
  }
}

/** Applies a user intent. Ignored once submitted (locked until feedback reopens the task). */
export function reduceInteraction(
  state: InteractionState,
  action: InteractionAction,
): InteractionState {
  if (state.status !== 'interact') return state;
  if (action.type === 'submit') {
    return canSubmit(state) ? { ...state, status: 'submitted' } : state;
  }
  switch (state.kind) {
    case 'distribute':
      return reduceDistribute(state, action);
    case 'compare':
      return reduceCompare(state, action);
    case 'order':
      return reduceOrder(state, action);
  }
}

/** After incorrect feedback the player may try again with their current arrangement. */
export function reopenInteraction(state: InteractionState): InteractionState {
  return state.status === 'submitted' ? { ...state, status: 'interact' } : state;
}

export function toResponse(state: InteractionState): TaskResponse {
  switch (state.kind) {
    case 'distribute':
      return { kind: 'distribute', counts: [...state.counts] };
    case 'compare':
      if (state.selected === null) throw new Error('No group selected');
      return { kind: 'compare', selectedIndex: state.selected };
    case 'order':
      return { kind: 'order', sequence: [...state.sequence] };
  }
}

/** Serialisable copy for the React host (never the live state object). */
export function toSnapshot(state: InteractionState): InteractionSnapshot {
  const ready = canSubmit(state);
  switch (state.kind) {
    case 'distribute':
      return {
        kind: 'distribute',
        status: state.status,
        pool: state.pool,
        counts: [...state.counts],
        canSubmit: ready,
      };
    case 'compare':
      return {
        kind: 'compare',
        status: state.status,
        groups: [...state.groups],
        selected: state.selected,
        canSubmit: ready,
      };
    case 'order':
      return {
        kind: 'order',
        status: state.status,
        groups: [...state.groups],
        sequence: [...state.sequence],
        canSubmit: ready,
      };
  }
}
