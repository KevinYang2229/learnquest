import type { GameEvents, HostToSceneEvents, SceneToHostEvents } from '@learnquest/contracts';
import { createEventBus, type EventBusOptions, type Handler, type Unsubscribe } from './event-bus';

/** What a scene may do: emit scene events, listen to host events. */
export interface ScenePort {
  readonly emit: <K extends keyof SceneToHostEvents>(
    event: K,
    payload: SceneToHostEvents[K],
  ) => void;
  readonly on: <K extends keyof HostToSceneEvents>(
    event: K,
    handler: Handler<HostToSceneEvents[K]>,
  ) => Unsubscribe;
}

/** What the React host may do: emit host events, listen to scene events. */
export interface HostPort {
  readonly emit: <K extends keyof HostToSceneEvents>(
    event: K,
    payload: HostToSceneEvents[K],
  ) => void;
  readonly on: <K extends keyof SceneToHostEvents>(
    event: K,
    handler: Handler<SceneToHostEvents[K]>,
  ) => Unsubscribe;
}

export interface GameChannel {
  readonly host: HostPort;
  readonly scene: ScenePort;
  readonly listenerCount: (event?: keyof GameEvents) => number;
  readonly dispose: () => void;
  readonly disposed: boolean;
}

// Exhaustive by type: adding a scene→host event without listing it here fails typecheck.
const SCENE_TO_HOST: Record<keyof SceneToHostEvents, true> = {
  'level:ready': true,
  'interaction:state': true,
  'task:submit': true,
  'scene:dispose': true,
};
const isSceneEvent = (event: keyof GameEvents): event is keyof SceneToHostEvents =>
  Object.hasOwn(SCENE_TO_HOST, event);

/**
 * One channel per game instance. Each direction has its own bus, so the two ports enforce event
 * direction at compile time and at runtime.
 */
export function createGameChannel(options?: EventBusOptions): GameChannel {
  const toHost = createEventBus<SceneToHostEvents>(options);
  const toScene = createEventBus<HostToSceneEvents>(options);

  return {
    host: { emit: toScene.emit, on: toHost.on },
    scene: { emit: toHost.emit, on: toScene.on },
    listenerCount(event) {
      if (event === undefined) return toHost.listenerCount() + toScene.listenerCount();
      return isSceneEvent(event) ? toHost.listenerCount(event) : toScene.listenerCount(event);
    },
    dispose() {
      toHost.dispose();
      toScene.dispose();
    },
    get disposed() {
      return toHost.disposed && toScene.disposed;
    },
  };
}
