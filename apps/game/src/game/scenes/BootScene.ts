import * as Phaser from 'phaser';
import { SCENE_KEYS } from '@/game/config/constants';

export interface BootData {
  levelId: string;
}

/** Loads shared assets (none yet: chapter manifests arrive with content) then starts the level. */
export class BootScene extends Phaser.Scene {
  private levelId = '';

  constructor() {
    super(SCENE_KEYS.boot);
  }

  init(data: BootData): void {
    this.levelId = data.levelId;
  }

  create(): void {
    this.scene.start(SCENE_KEYS.level, { levelId: this.levelId });
  }
}
