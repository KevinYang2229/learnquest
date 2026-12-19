import type {
  CompareTask,
  DistributeTask,
  LevelTask,
  OrderTask,
  ScoringRule,
} from '@learnquest/contracts';
import { describe, expect, it } from 'vitest';
import { grade } from './grade';

const base = { skill: 's', prompt: 'p', hints: [] };
const distribute: DistributeTask = {
  ...base,
  id: 'd',
  type: 'distribute',
  objects: 12,
  targets: 3,
};
const compare: CompareTask = {
  ...base,
  id: 'c',
  type: 'compare',
  objects: 15,
  targets: 3,
  groups: [5, 7, 3],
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

const distributeRule = { expectedCounts: [4, 4, 4] };
const compareRule = { expectedIndex: 1 };
const orderRule = { expectedOrder: [1, 2, 0] };

describe('grade: distribute', () => {
  it('is correct when every basket matches', () => {
    expect(grade(distribute, { kind: 'distribute', counts: [4, 4, 4] }, distributeRule)).toEqual({
      ok: true,
      correct: true,
      feedbackCode: 'correct',
    });
  });

  it.each([
    ['too few placed', [4, 4, 3]],
    ['too many placed', [5, 4, 4]],
    ['nothing placed', [0, 0, 0]],
  ])('tags %s as quantity', (_name, counts) => {
    expect(grade(distribute, { kind: 'distribute', counts }, distributeRule)).toMatchObject({
      correct: false,
      feedbackCode: 'quantity',
    });
  });

  it.each([
    ['unequal split', [6, 3, 3]],
    ['all in one basket', [12, 0, 0]],
  ])('tags %s (right total) as relation', (_name, counts) => {
    expect(grade(distribute, { kind: 'distribute', counts }, distributeRule)).toMatchObject({
      correct: false,
      feedbackCode: 'relation',
    });
  });

  it('rejects a response with the wrong number of baskets', () => {
    expect(grade(distribute, { kind: 'distribute', counts: [6, 6] }, distributeRule)).toMatchObject(
      {
        ok: false,
        error: 'invalid_response',
      },
    );
  });
});

describe('grade: compare', () => {
  it('is correct only for the expected group', () => {
    expect(grade(compare, { kind: 'compare', selectedIndex: 1 }, compareRule)).toMatchObject({
      correct: true,
    });
    expect(grade(compare, { kind: 'compare', selectedIndex: 2 }, compareRule)).toMatchObject({
      correct: false,
      feedbackCode: 'relation',
    });
  });

  it('rejects a group that does not exist', () => {
    expect(grade(compare, { kind: 'compare', selectedIndex: 3 }, compareRule)).toMatchObject({
      ok: false,
      error: 'invalid_response',
    });
  });
});

describe('grade: order', () => {
  it('is correct only for the expected arrangement', () => {
    expect(grade(order, { kind: 'order', sequence: [1, 2, 0] }, orderRule)).toMatchObject({
      correct: true,
    });
    expect(grade(order, { kind: 'order', sequence: [0, 2, 1] }, orderRule)).toMatchObject({
      correct: false,
      feedbackCode: 'relation',
    });
  });

  it.each([
    ['missing a group', [1, 2]],
    ['duplicate group', [1, 1, 0]],
    ['unknown group', [1, 2, 3]],
  ])('rejects a sequence %s', (_name, sequence) => {
    expect(grade(order, { kind: 'order', sequence }, orderRule)).toMatchObject({
      ok: false,
      error: 'invalid_response',
    });
  });
});

describe('grade: contract and rule checks', () => {
  it.each([
    ['malformed payload', { counts: [4, 4, 4] }],
    ['client-claimed correctness', { kind: 'distribute', counts: [4, 4, 4], correct: true }],
    ['wrong kind for the task', { kind: 'compare', selectedIndex: 0 }],
    ['null', null],
  ])('rejects %s as invalid_response', (_name, response) => {
    expect(grade(distribute, response, distributeRule)).toMatchObject({
      ok: false,
      error: 'invalid_response',
    });
  });

  const ruleCases: [string, LevelTask, unknown, ScoringRule][] = [
    ['rule of another type', distribute, { kind: 'distribute', counts: [4, 4, 4] }, compareRule],
    [
      'wrong rule length',
      distribute,
      { kind: 'distribute', counts: [4, 4, 4] },
      { expectedCounts: [6, 6] },
    ],
    [
      'rule index out of range',
      compare,
      { kind: 'compare', selectedIndex: 0 },
      { expectedIndex: 5 },
    ],
    [
      'rule not a permutation',
      order,
      { kind: 'order', sequence: [0, 1, 2] },
      { expectedOrder: [0, 0, 1] },
    ],
  ];
  it.each(ruleCases)(
    'reports %s as rule_mismatch (content bug, not the child)',
    (_name, task, response, rule) => {
      expect(grade(task, response, rule)).toMatchObject({ ok: false, error: 'rule_mismatch' });
    },
  );

  it('is deterministic and does not mutate inputs', () => {
    const response = { kind: 'distribute', counts: [4, 4, 4] };
    const rule = { expectedCounts: [4, 4, 4] };
    const snapshot = JSON.stringify([distribute, response, rule]);
    expect(grade(distribute, response, rule)).toEqual(grade(distribute, response, rule));
    expect(JSON.stringify([distribute, response, rule])).toBe(snapshot);
  });
});
