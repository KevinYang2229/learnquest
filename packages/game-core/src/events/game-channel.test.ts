import { describe, expect, it, vi } from 'vitest';
import { createGameChannel } from './game-channel';

describe('createGameChannel', () => {
  it('routes scene events to the host and host events to scenes', () => {
    const channel = createGameChannel();
    const onSubmit = vi.fn();
    const onFeedback = vi.fn();
    channel.host.on('task:submit', onSubmit);
    channel.scene.on('task:feedback', onFeedback);

    const submit = {
      taskId: 't1',
      clientEventId: 'e1',
      response: { kind: 'distribute', counts: [4, 4, 4] },
    } as const;
    channel.scene.emit('task:submit', {
      ...submit,
      response: { ...submit.response, counts: [4, 4, 4] },
    });
    channel.host.emit('task:feedback', {
      taskId: 't1',
      clientEventId: 'e1',
      correct: true,
      feedbackCode: 'correct',
    });

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onFeedback).toHaveBeenCalledOnce();
  });

  it('enforces event direction at compile time', () => {
    const channel = createGameChannel();
    // @ts-expect-error scenes cannot emit host events
    channel.scene.emit('task:feedback', {
      taskId: 't',
      clientEventId: 'e',
      correct: true,
      feedbackCode: 'correct',
    });
    // @ts-expect-error the host cannot emit scene events
    channel.host.emit('level:ready', { levelId: 'l' });
    expect(channel.listenerCount()).toBe(0);
  });

  it('dispose releases every listener', () => {
    const channel = createGameChannel();
    channel.host.on('level:ready', () => undefined);
    channel.scene.on('level:complete', () => undefined);
    channel.dispose();
    expect(channel.listenerCount()).toBe(0);
    expect(channel.disposed).toBe(true);
  });
});

describe('createGameChannel listenerCount', () => {
  it('counts per event on the correct direction', () => {
    const channel = createGameChannel();
    channel.host.on('task:submit', () => undefined);
    channel.scene.on('task:feedback', () => undefined);
    channel.scene.on('task:feedback', () => undefined);
    expect(channel.listenerCount('task:submit')).toBe(1);
    expect(channel.listenerCount('task:feedback')).toBe(2);
    expect(channel.listenerCount('level:ready')).toBe(0);
    expect(channel.listenerCount()).toBe(3);
  });
});
