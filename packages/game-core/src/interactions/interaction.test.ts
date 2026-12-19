import type {
  CompareTask,
  DistributeTask,
  InteractionAction,
  OrderTask,
} from '@learnquest/contracts';
import { describe, expect, it } from 'vitest';
import {
  canSubmit,
  createInteraction,
  reduceInteraction,
  reopenInteraction,
  toResponse,
  toSnapshot,
  type InteractionState,
} from './interaction';

const base = { skill: 's', prompt: 'p', hints: [] };
const distribute: DistributeTask = { ...base, id: 'd', type: 'distribute', objects: 6, targets: 3 };
const compare: CompareTask = {
  ...base,
  id: 'c',
  type: 'compare',
  objects: 12,
  targets: 2,
  groups: [5, 7],
  pick: 'more',
};
const order: OrderTask = {
  ...base,
  id: 'o',
  type: 'order',
  objects: 9,
  targets: 3,
  groups: [4, 2, 3],
  direction: 'ascending',
};

const run = (state: InteractionState, ...actions: InteractionAction[]) =>
  actions.reduce(reduceInteraction, state);

describe('distribute interaction', () => {
  it('places, moves and removes objects while conserving the total', () => {
    const s = run(
      createInteraction(distribute),
      { type: 'place', target: 0 },
      { type: 'place', target: 0 },
      { type: 'move', from: 0, to: 2 },
      { type: 'remove', target: 2 },
      { type: 'place', target: 1 },
    );
    expect(s).toMatchObject({ pool: 4, counts: [1, 1, 0] });
  });

  it('ignores impossible actions and returns the same state', () => {
    const s = createInteraction(distribute);
    for (const action of [
      { type: 'remove', target: 0 },
      { type: 'move', from: 0, to: 1 },
      { type: 'place', target: 3 },
      { type: 'place', target: -1 },
      { type: 'place', target: 0.5 },
      { type: 'select', group: 0 },
      { type: 'swap', a: 0, b: 1 },
    ] as const) {
      expect(reduceInteraction(s, action)).toBe(s);
    }
  });

  it('cannot place more objects than exist', () => {
    const places = Array.from({ length: 10 }, (): InteractionAction => ({
      type: 'place',
      target: 1,
    }));
    const s = run(createInteraction(distribute), ...places);
    expect(s).toMatchObject({ pool: 0, counts: [0, 6, 0] });
  });

  it('requires every object to be placed before submitting (completeness, not correctness)', () => {
    let s = run(createInteraction(distribute), { type: 'place', target: 0 });
    expect(canSubmit(s)).toBe(false);
    expect(reduceInteraction(s, { type: 'submit' })).toBe(s);
    s = run(
      s,
      ...Array.from({ length: 5 }, (): InteractionAction => ({ type: 'place', target: 2 })),
    );
    s = run(s, { type: 'submit' });
    expect(s.status).toBe('submitted');
    expect(toResponse(s)).toEqual({ kind: 'distribute', counts: [1, 0, 5] });
  });

  it('reset returns everything to the pool', () => {
    const s = run(createInteraction(distribute), { type: 'place', target: 0 }, { type: 'reset' });
    expect(s).toMatchObject({ pool: 6, counts: [0, 0, 0] });
  });
});

describe('compare interaction', () => {
  it('selects a group and submits it', () => {
    const s = run(
      createInteraction(compare),
      { type: 'select', group: 0 },
      { type: 'select', group: 1 },
      { type: 'submit' },
    );
    expect(toResponse(s)).toEqual({ kind: 'compare', selectedIndex: 1 });
  });

  it('cannot submit without a selection or select out of range', () => {
    const s = createInteraction(compare);
    expect(reduceInteraction(s, { type: 'submit' })).toBe(s);
    expect(reduceInteraction(s, { type: 'select', group: 2 })).toBe(s);
    expect(() => toResponse(s)).toThrow();
  });
});

describe('order interaction', () => {
  it('starts in authored order and swaps positions', () => {
    const s = run(
      createInteraction(order),
      { type: 'swap', a: 0, b: 1 },
      { type: 'swap', a: 1, b: 2 },
    );
    expect(toResponse(s)).toEqual({ kind: 'order', sequence: [1, 2, 0] });
  });

  it('ignores invalid swaps and can reset', () => {
    const s = createInteraction(order);
    expect(reduceInteraction(s, { type: 'swap', a: 0, b: 0 })).toBe(s);
    expect(reduceInteraction(s, { type: 'swap', a: 0, b: 3 })).toBe(s);
    expect(reduceInteraction(s, { type: 'reset' })).toBe(s);
    const swapped = run(s, { type: 'swap', a: 0, b: 2 }, { type: 'reset' });
    expect(toResponse(swapped)).toEqual({ kind: 'order', sequence: [0, 1, 2] });
  });
});

describe('submit lock', () => {
  it('ignores actions after submit until reopened', () => {
    const submitted = run(createInteraction(order), { type: 'submit' });
    expect(reduceInteraction(submitted, { type: 'swap', a: 0, b: 1 })).toBe(submitted);
    expect(canSubmit(submitted)).toBe(false);
    const reopened = reopenInteraction(submitted);
    expect(reopened.status).toBe('interact');
    expect(reduceInteraction(reopened, { type: 'swap', a: 0, b: 1 })).not.toBe(reopened);
  });
});

describe('toSnapshot', () => {
  it('returns a detached copy with canSubmit', () => {
    const state = createInteraction(distribute);
    const snap = toSnapshot(state);
    expect(snap).toEqual({
      kind: 'distribute',
      status: 'interact',
      pool: 6,
      counts: [0, 0, 0],
      canSubmit: false,
    });
    if (snap.kind === 'distribute') snap.counts[0] = 99;
    expect(state.kind === 'distribute' && state.counts[0]).toBe(0);
  });
});
