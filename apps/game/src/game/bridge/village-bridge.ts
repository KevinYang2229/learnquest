import * as Phaser from 'phaser';
import type { VillageEvents } from '@learnquest/contracts';
import type { EventBus } from '@learnquest/game-core';
import { VillageScene, type VillageOptions } from '../scenes/VillageScene';
import { GAME_WIDTH, GAME_HEIGHT } from '../config/constants';
import { readPhaserTheme } from '../config/phaser-theme';
import { recordVillageTeardown, registerVillage } from './diagnostics';

export function mountVillage(
  parent: HTMLElement,
  bus: EventBus<VillageEvents>,
  options: VillageOptions,
) {
  const scene = new VillageScene(bus, options, readPhaserTheme());
  const game = new Phaser.Game({
    type: Phaser.CANVAS,
    parent,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    transparent: true,
    scale: { mode: Phaser.Scale.FIT },
    audio: { noAudio: true },
    banner: false,
    scene: [scene],
  });
  // The HUD can change the map size before Phaser's next periodic scale check.
  const resize = new ResizeObserver(() => {
    if (!game.isBooted) return;
    game.scale.getParentBounds();
    game.scale.refresh();
  });
  resize.observe(parent);
  const unregister = registerVillage({
    effects: scene.effects,
    sparkles: () => scene.sparkleStats(),
  });
  let destroyed = false;
  return () => {
    if (destroyed) return;
    destroyed = true;
    resize.disconnect();
    try {
      // Stop the scene first so its SHUTDOWN handler releases listeners and tweens.
      if (game.isBooted && scene.sys.isActive()) {
        game.scene.stop(scene.sys.settings.key);
        recordVillageTeardown({
          tweens: scene.tweens.getTweens().length,
          sceneListeners: bus.listenerCount('village:visit') + bus.listenerCount('village:pause'),
        });
      }
    } finally {
      bus.dispose();
      game.destroy(true);
      unregister();
    }
  };
}
