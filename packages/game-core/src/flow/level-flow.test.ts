import { describe, expect, it } from 'vitest';
import {
  createLevelFlow,
  currentTaskId,
  reduceLevelFlow,
  resumeLevelFlow,
  type LevelFlowEvent,
  type LevelFlowState,
} from './level-flow';

const run = (state: LevelFlowState, ...events: LevelFlowEvent[]) =>
  events.reduce(reduceLevelFlow, state);
const submit = (taskId: string, clientEventId: string): LevelFlowEvent => ({
  type: 'submit',
  taskId,
  clientEventId,
});
const result = (taskId: string, clientEventId: string, correct: boolean): LevelFlowEvent => ({
  type: 'result',
  feedback: { taskId, clientEventId, correct, feedbackCode: correct ? 'correct' : 'relation' },
});

describe('level flow', () => {
  it('walks INTRO → INTERACT → CHECK → FEEDBACK → COMPLETE for a two-task level', () => {
    let s = createLevelFlow(['t1', 't2']);
    expect(s.phase).toBe('intro');
    s = run(s, { type: 'start' }, submit('t1', 'e1'));
    expect(s).toMatchObject({ phase: 'check', pending: { clientEventId: 'e1' } });
    s = run(s, result('t1', 'e1', true));
    expect(s).toMatchObject({ phase: 'feedback', attempts: 1, pending: null });
    s = run(s, { type: 'next' });
    expect(s).toMatchObject({ phase: 'interact', taskIndex: 1, attempts: 0, feedback: null });
    s = run(s, submit('t2', 'e2'), result('t2', 'e2', true), { type: 'next' });
    expect(s.phase).toBe('complete');
  });

  it('returns to INTERACT after a wrong answer and keeps the feedback', () => {
    const s = run(
      createLevelFlow(['t1']),
      { type: 'start' },
      submit('t1', 'e1'),
      result('t1', 'e1', false),
    );
    expect(s).toMatchObject({ phase: 'interact', attempts: 1, feedback: { correct: false } });
    expect(run(s, { type: 'next' })).toBe(s);
  });

  it('ignores results that do not match the pending submission', () => {
    const s = run(createLevelFlow(['t1']), { type: 'start' }, submit('t1', 'e1'));
    expect(run(s, result('t1', 'other', true))).toBe(s);
  });

  it('ignores submissions for a task that is not current', () => {
    const s = run(createLevelFlow(['t1', 't2']), { type: 'start' });
    expect(currentTaskId(s)).toBe('t1');
    expect(run(s, submit('t2', 'e1'))).toBe(s);
  });

  it('locks submissions while checking and outside INTERACT', () => {
    const checking = run(createLevelFlow(['t1']), { type: 'start' }, submit('t1', 'e1'));
    expect(run(checking, submit('t1', 'e2'))).toBe(checking);
    const intro = createLevelFlow(['t1']);
    expect(run(intro, submit('t1', 'e1'))).toBe(intro);
  });

  it('counts hints per task and resets them on the next task', () => {
    let s = run(
      createLevelFlow(['t1', 't2']),
      { type: 'start' },
      { type: 'hint' },
      { type: 'hint' },
    );
    expect(s.hintsShown).toBe(2);
    s = run(s, submit('t1', 'e1'), { type: 'hint' });
    expect(s.hintsShown).toBe(2);
    s = run(s, result('t1', 'e1', true), { type: 'next' });
    expect(s.hintsShown).toBe(0);
  });

  it('restart returns to INTRO', () => {
    const s = run(
      createLevelFlow(['t1']),
      { type: 'start' },
      submit('t1', 'e1'),
      result('t1', 'e1', true),
      { type: 'next' },
    );
    expect(run(s, { type: 'restart' })).toEqual(createLevelFlow(['t1']));
  });

  it('rejects an empty level', () => {
    expect(() => createLevelFlow([])).toThrow();
  });
});

describe('resumeLevelFlow (T08)', () => {
  const ids = ['t1', 't2', 't3'];

  it('starts at the first unsolved task with its hints already shown', () => {
    const state = resumeLevelFlow(ids, ['t1'], { t1: 2, t2: 1 });
    expect(state).toMatchObject({ phase: 'intro', taskIndex: 1, hintsShown: 1, attempts: 0 });
    expect(currentTaskId(reduceLevelFlow(state, { type: 'start' }))).toBe('t2');
  });

  it('nothing solved behaves like a new level', () => {
    expect(resumeLevelFlow(ids, [], {})).toEqual(createLevelFlow(ids));
  });

  it('an unsolved task before a solved one is not skipped', () => {
    expect(resumeLevelFlow(ids, ['t2'], {}).taskIndex).toBe(0);
  });

  it('every task solved → complete (the host then completes the session)', () => {
    expect(resumeLevelFlow(ids, ['t3', 't1', 't2'], {}).phase).toBe('complete');
  });
});
