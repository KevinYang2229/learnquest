/**
 * Public entry of @learnquest/game-core — reusable game logic.
 * Must not depend on React, learning private scoring, DB, Auth or billing.
 */
export {
  createEventBus,
  type EventBus,
  type EventBusOptions,
  type Handler,
  type Unsubscribe,
} from './events/event-bus';
export {
  createGameChannel,
  type GameChannel,
  type HostPort,
  type ScenePort,
} from './events/game-channel';
export {
  SCENE_DESTROY,
  SCENE_SHUTDOWN,
  createSceneScope,
  type SceneLike,
  type SceneScope,
} from './systems/scene-scope';
export * from './interactions';
export * from './flow';
