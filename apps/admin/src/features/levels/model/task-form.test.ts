import { loadLevelWithScoring } from '@learnquest/contracts';
import { describe, expect, it } from 'vitest';
import {
  answerSummary,
  fromDraft,
  newTask,
  parseNumbers,
  toDraft,
  type FormTask,
} from './task-form';

const LEVEL = { slug: 'mixed-01', grade: 3 } as const;

function task(overrides: Partial<FormTask>): FormTask {
  return { ...newTask([]), prompt: '題目', ...overrides };
}

describe('task form → draft (ADR-038)', () => {
  it('builds valid level and scoring JSON for all three task types', () => {
    const tasks = [
      task({ id: 't1', objects: '12', targets: '4', hints: '先一籃放一個\n\n每籃一樣多' }),
      task({ id: 't2', type: 'compare', skill: 'add_compare', groups: '5, 3，8', pick: 'more' }),
      task({ id: 't3', type: 'order', groups: '7 2 9', direction: 'descending' }),
    ];
    const result = toDraft(LEVEL, tasks);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.publicPayload).toEqual({
      schemaVersion: 1,
      levelId: 'mixed-01',
      grade: 3,
      tasks: [
        {
          id: 't1',
          type: 'distribute',
          skill: 'division_equal_groups',
          prompt: '題目',
          objects: 12,
          targets: 4,
          hints: ['先一籃放一個', '每籃一樣多'],
        },
        {
          id: 't2',
          type: 'compare',
          skill: 'add_compare',
          prompt: '題目',
          objects: 16,
          targets: 3,
          groups: [5, 3, 8],
          pick: 'more',
          hints: [],
        },
        {
          id: 't3',
          type: 'order',
          skill: 'division_equal_groups',
          prompt: '題目',
          objects: 18,
          targets: 3,
          groups: [7, 2, 9],
          direction: 'descending',
          hints: [],
        },
      ],
    });
    expect(result.draft.privateScoring).toEqual({
      levelId: 'mixed-01',
      rules: {
        t1: { expectedCounts: [3, 3, 3, 3] },
        t2: { expectedIndex: 2 },
        t3: { expectedOrder: [2, 0, 1] },
      },
    });
    // The same release validation the server runs accepts it.
    expect(loadLevelWithScoring(result.draft.publicPayload, result.draft.privateScoring).ok).toBe(
      true,
    );
  });

  it('a custom distribute answer must have one count per basket summing to the objects', () => {
    const custom = (counts: string) =>
      toDraft(LEVEL, [task({ objects: '12', targets: '3', customCounts: true, counts })]);
    expect(custom('3, 3, 6')).toMatchObject({ ok: true });
    expect(custom('3, 3')).toEqual({
      ok: false,
      issues: [
        '第 1 題：每籃答案要填 3 個數字（一籃一個）。',
        '第 1 題：每籃答案加起來是 6，要等於物品數量 12。',
      ],
    });
    expect(custom('3, x, 6')).toMatchObject({ ok: false });
  });

  it('reports readable issues per task instead of schema paths', () => {
    const result = toDraft(LEVEL, [
      task({ prompt: '  ', objects: '10', targets: '3' }),
      task({ id: 't2', type: 'compare', groups: '4, 8, 8', pick: 'more' }),
      task({ id: 't3', type: 'order', groups: '2, 2, 5' }),
      task({ id: 't4', objects: '0', targets: '2' }),
    ]);
    expect(result).toEqual({
      ok: false,
      issues: [
        '第 1 題：請填寫題目。',
        '第 1 題：10 個不能平均分成 3 籃。請修改數量，或勾選「答案不是平均分」並填每籃答案。',
        '第 2 題：有兩組以上一樣最多，答案不唯一。',
        '第 3 題：排順序的各組數量不能重複，否則答案不唯一。',
        '第 4 題：物品數量要是 1 到 100 的整數。',
      ],
    });
    expect(toDraft(LEVEL, [])).toEqual({ ok: false, issues: ['至少要有一題。'] });
  });
});

describe('draft → task form', () => {
  it('round-trips stored content, keeping ids and a custom distribute answer', () => {
    const tasks = [
      task({ id: 'a', objects: '6', targets: '2' }),
      task({ id: 'b', objects: '6', targets: '2', customCounts: true, counts: '2, 4' }),
      task({ id: 'c', type: 'compare', groups: '1, 9', pick: 'fewer' }),
    ];
    const result = toDraft(LEVEL, tasks);
    if (!result.ok) throw new Error('expected a draft');
    const form = fromDraft(result.draft.publicPayload, result.draft.privateScoring);
    expect(form?.map((t) => [t.id, t.customCounts, t.counts, t.groups, t.pick])).toEqual([
      ['a', false, '3, 3', '', 'more'],
      ['b', true, '2, 4', '', 'more'],
      ['c', false, '', '1, 9', 'fewer'],
    ]);
    expect(toDraft(LEVEL, form ?? [])).toEqual(result);
  });

  it('an empty skeleton starts with no tasks; invalid JSON has no form', () => {
    expect(fromDraft({ schemaVersion: 1, levelId: 'x', grade: 2, tasks: [] }, {})).toEqual([]);
    expect(fromDraft({ tasks: [{ id: 't1' }] }, {})).toBeNull();
  });

  it('new tasks get the next free id', () => {
    expect(newTask([task({ id: 't1' }), task({ id: 't2' })]).id).toBe('t3');
    expect(newTask([task({ id: 't2' })]).id).toBe('t3');
  });
});

describe('helpers', () => {
  it('parses whole numbers separated by commas or spaces', () => {
    expect(parseNumbers('5, 3，8 、2')).toEqual([5, 3, 8, 2]);
    expect(parseNumbers('5, -3')).toBeNull();
    expect(parseNumbers('  ')).toBeNull();
  });

  it('summarises the expected answer for reviewers', () => {
    expect(answerSummary(task({ objects: '6', targets: '3' }))).toBe(
      '標準答案：每籃依序 2, 2, 2 個',
    );
    expect(answerSummary(task({ type: 'compare', groups: '5, 3', pick: 'fewer' }))).toBe(
      '標準答案：第 2 組（3 個）',
    );
    expect(answerSummary(task({ type: 'order', groups: '5, 3, 9' }))).toBe(
      '標準答案：第 2 組 → 第 1 組 → 第 3 組',
    );
    expect(answerSummary(task({ objects: '' }))).toBeNull();
  });
});
