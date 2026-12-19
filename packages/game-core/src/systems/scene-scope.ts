import type { HostToSceneEvents } from '@learnquest/contracts';
import type { Handler } from '../events/event-bus';
import type { ScenePort } from '../events/game-channel';

/** Phaser scene lifecycle event names (Phaser.Scenes.Events.SHUTDOWN / DESTROY). */
export const SCENE_SHUTDOWN = 'shutdown';
export const SCENE_DESTROY = 'destroy';

/** Structural subset of Phaser.Scene used here, so this module stays Phaser-free and testable. */
export interface SceneLike {
  readonly sys: { readonly settings: { readonly key: string } };
  readonly events: {
    once(event: string, fn: () => void): unknown;
    off(event: string, fn: () => void): unknown;
  };
}

export interface SceneScope {
  /** Subscribe to a host event for the lifetime of the current scene run. */
  listen<K extends keyof HostToSceneEvents>(event: K, handler: Handler<HostToSceneEvents[K]>): void;
  /** Register any cleanup (timers, tweens, DOM listeners); run LIFO on shutdown/destroy. */
  track(dispose: () => void): void;
  readonly size: number;
}

/**
 * Create in a scene's `create()`. Everything registered is released on SHUTDOWN or DESTROY,
 * after which `scene:dispose` is emitted. A restarted scene creates a new scope.
 */
export function createSceneScope(scene: SceneLike, port: ScenePort): SceneScope {
  const disposers: (() => void)[] = [];
  let released = false;

  const release = () => {
    if (released) return;
    released = true;
    scene.events.off(SCENE_SHUTDOWN, release);
    scene.events.off(SCENE_DESTROY, release);
    const errors: unknown[] = [];
    while (disposers.length > 0) {
      try {
        disposers.pop()?.();
      } catch (error) {
        errors.push(error);
      }
    }
    port.emit('scene:dispose', { sceneKey: scene.sys.settings.key });
    if (errors.length > 0) throw new AggregateError(errors, 'Scene cleanup failed');
  };

  scene.events.once(SCENE_SHUTDOWN, release);
  scene.events.once(SCENE_DESTROY, release);

  const track = (dispose: () => void) => {
    if (released) {
      dispose();
      return;
    }
    disposers.push(dispose);
  };

  return {
    listen(event, handler) {
      track(port.on(event, handler));
    },
    track,
    get size() {
      return disposers.length;
    },
  };
}
