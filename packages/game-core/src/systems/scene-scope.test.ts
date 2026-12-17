import { describe, expect, it, vi } from 'vitest';
import { createGameChannel } from '../events/game-channel';
import { SCENE_DESTROY, SCENE_SHUTDOWN, createSceneScope, type SceneLike } from './scene-scope';

/** Minimal stand-in for Phaser's scene event emitter. */
function fakeScene(key = 'Level') {
  const listeners = new Map<string, Set<() => void>>();
  const events = {
    once(event: string, fn: () => void) {
      const set = listeners.get(event) ?? new Set();
      set.add(fn);
      listeners.set(event, set);
    },
    off(event: string, fn: () => void) {
      listeners.get(event)?.delete(fn);
    },
    fire(event: string) {
      const set = listeners.get(event);
      if (!set) return;
      listeners.delete(event);
      for (const fn of set) fn();
    },
    count() {
      let total = 0;
      for (const set of listeners.values()) total += set.size;
      return total;
    },
  };
  const scene: SceneLike = { sys: { settings: { key } }, events };
  return { scene, events };
}

describe('createSceneScope', () => {
  it.each([SCENE_SHUTDOWN, SCENE_DESTROY])(
    'releases host listeners and tracked resources on %s',
    (event) => {
      const channel = createGameChannel();
      const { scene, events } = fakeScene();
      const scope = createSceneScope(scene, channel.scene);
      const timerRemoved = vi.fn();
      scope.listen('task:feedback', () => undefined);
      scope.listen('level:complete', () => undefined);
      scope.track(timerRemoved);
      expect(channel.listenerCount()).toBe(2);

      events.fire(event);

      expect(channel.listenerCount()).toBe(0);
      expect(timerRemoved).toHaveBeenCalledOnce();
      expect(scope.size).toBe(0);
      expect(events.count()).toBe(0);
    },
  );

  it('emits scene:dispose once even if shutdown and destroy both fire', () => {
    const channel = createGameChannel();
    const onDispose = vi.fn();
    channel.host.on('scene:dispose', onDispose);
    const { scene, events } = fakeScene('Level');
    createSceneScope(scene, channel.scene);
    events.fire(SCENE_SHUTDOWN);
    events.fire(SCENE_DESTROY);
    expect(onDispose).toHaveBeenCalledExactlyOnceWith({ sceneKey: 'Level' });
  });

  it('runs cleanups in reverse order and immediately after release', () => {
    const order: string[] = [];
    const { scene, events } = fakeScene();
    const scope = createSceneScope(scene, createGameChannel().scene);
    scope.track(() => order.push('first'));
    scope.track(() => order.push('second'));
    events.fire(SCENE_SHUTDOWN);
    scope.track(() => order.push('late'));
    expect(order).toEqual(['second', 'first', 'late']);
  });

  it('keeps no listeners across repeated scene runs', () => {
    const channel = createGameChannel();
    const { scene, events } = fakeScene();
    for (let run = 0; run < 5; run += 1) {
      const scope = createSceneScope(scene, channel.scene);
      scope.listen('task:feedback', () => undefined);
      events.fire(SCENE_SHUTDOWN);
    }
    expect(channel.listenerCount()).toBe(0);
    expect(events.count()).toBe(0);
  });

  it('still releases everything when one cleanup throws', () => {
    const channel = createGameChannel();
    const { scene, events } = fakeScene();
    const scope = createSceneScope(scene, channel.scene);
    scope.listen('task:feedback', () => undefined);
    scope.track(() => {
      throw new Error('boom');
    });
    expect(() => events.fire(SCENE_SHUTDOWN)).toThrow('Scene cleanup failed');
    expect(channel.listenerCount()).toBe(0);
  });
});
