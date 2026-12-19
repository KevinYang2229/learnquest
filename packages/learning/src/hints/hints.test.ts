import type { DistributeTask } from '@learnquest/contracts';
import { describe, expect, it } from 'vitest';
import { countHints, nextHint, type HintEvent } from './hints';

const task: DistributeTask = {
  id: 't1',
  type: 'distribute',
  skill: 'division_equal_groups',
  prompt: '把12顆水果平均放進3個籃子',
  objects: 12,
  targets: 3,
  hints: ['先每個籃子放一顆', '每個籃子要一樣多', '12 ÷ 3 = ?'],
};
const ev = (clientEventId: string, taskId = 't1'): HintEvent => ({ taskId, clientEventId });

describe('nextHint', () => {
  it('gives hints progressively from concrete to expression', () => {
    expect(nextHint(task, [], ev('a'))).toEqual({
      ok: true,
      index: 0,
      text: '先每個籃子放一顆',
      remaining: 2,
      duplicate: false,
    });
    expect(nextHint(task, [ev('a')], ev('b'))).toMatchObject({ index: 1, remaining: 1 });
    expect(nextHint(task, [ev('a'), ev('b')], ev('c'))).toMatchObject({ index: 2, remaining: 0 });
  });

  it('returns the same hint for a resent request without advancing', () => {
    const prior = [ev('a'), ev('b')];
    expect(nextHint(task, prior, ev('a'))).toMatchObject({ index: 0, duplicate: true });
    expect(nextHint(task, prior, ev('b'))).toMatchObject({ index: 1, duplicate: true });
  });

  it('stops when hints run out', () => {
    expect(nextHint(task, [ev('a'), ev('b'), ev('c')], ev('d'))).toEqual({
      ok: false,
      error: 'no_more_hints',
    });
    expect(nextHint({ ...task, hints: [] }, [], ev('a'))).toEqual({
      ok: false,
      error: 'no_more_hints',
    });
  });

  it('ignores hint events from other tasks and rejects mismatched requests', () => {
    expect(nextHint(task, [ev('x', 't2'), ev('y', 't2')], ev('a'))).toMatchObject({ index: 0 });
    expect(nextHint(task, [], ev('a', 't2'))).toEqual({ ok: false, error: 'task_mismatch' });
  });
});

describe('countHints', () => {
  it('counts distinct server-recorded requests per task (resends excluded)', () => {
    const events = [ev('a'), ev('a'), ev('b'), ev('c', 't2'), ev('b')];
    expect(countHints(events, 't1')).toBe(2);
    expect(countHints(events, 't2')).toBe(1);
    expect(countHints([], 't1')).toBe(0);
  });
});
