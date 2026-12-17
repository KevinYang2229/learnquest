import * as Phaser from 'phaser';
import type { VillageEvents } from '@learnopia/contracts';
import type { EventBus } from '@learnopia/game-core';
import { VillageScene, type VillageOptions } from '../scenes/VillageScene';
import { GAME_WIDTH, GAME_HEIGHT } from '../config/constants';
import { readPhaserTheme } from '../config/phaser-theme';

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
  return () => {
    resize.disconnect();
    bus.dispose();
    game.destroy(true);
  };
}
