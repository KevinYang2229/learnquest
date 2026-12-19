import { createGameChannel, type HostPort } from '@learnquest/game-core';
import * as Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, SCENE_KEYS } from '@/game/config/constants';
import { readPhaserTheme } from '@/game/config/phaser-theme';
import { BootScene, type BootData, type OrchardArt } from '@/game/scenes/BootScene';
import { LevelScene } from '@/game/scenes/LevelScene';
import { recordTeardown, registerDiagnostics } from './diagnostics';

export interface GameHandle {
  readonly host: HostPort;
  listenerCount(): number;
  /** Idempotent. Releases bus listeners synchronously; Phaser tears down on its next frame. */
  destroy(): void;
}

export interface MountGameOptions {
  levelId: string;
  artwork?: OrchardArt | undefined;
}

/** Creates one Phaser game inside `parent`. Call once per React mount and destroy on unmount. */
export function mountGame(parent: HTMLElement, { levelId, artwork }: MountGameOptions): GameHandle {
  const channel = createGameChannel();
  const theme = readPhaserTheme();
  const levelScene = new LevelScene(channel.scene, theme, !!artwork);
  const game = new Phaser.Game({
    type: artwork ? Phaser.CANVAS : Phaser.AUTO,
    parent,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    transparent: !!artwork,
    backgroundColor: theme.surface,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    audio: { noAudio: true },
    banner: false,
    scene: [new BootScene(artwork), levelScene],
  });
  game.scene.start(SCENE_KEYS.boot, { levelId } satisfies BootData);

  let destroyed = false;
  const unregister = registerDiagnostics(channel, {
    hitAreas: () => levelScene.hitAreas(),
  });

  return {
    host: channel.host,
    listenerCount: () => channel.listenerCount(),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      try {
        // Stop scenes first so their scopes release their own listeners.
        for (const scene of game.scene.getScenes(true)) {
          game.scene.stop(scene.sys.settings.key);
        }
        // Scenes must have released their host→scene listeners; the bus dispose is a backstop.
        recordTeardown(
          channel.listenerCount('task:feedback') +
            channel.listenerCount('level:complete') +
            channel.listenerCount('task:start') +
            channel.listenerCount('interaction:action'),
        );
      } finally {
        channel.dispose();
        game.destroy(true);
        unregister();
      }
    },
  };
}
