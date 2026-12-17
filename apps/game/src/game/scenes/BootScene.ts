import * as Phaser from 'phaser';
import { SCENE_KEYS } from '@/game/config/constants';

export interface BootData {
  levelId: string;
}

export interface OrchardArt {
  apple: string;
  tray: string;
}
export class BootScene extends Phaser.Scene {
  private levelId = '';

  constructor(private readonly artwork?: OrchardArt) {
    super(SCENE_KEYS.boot);
  }

  init(data: BootData): void {
    this.levelId = data.levelId;
  }

  preload(): void {
    if (this.artwork) {
      // Load same-origin sprites directly without creating intermediate blob URLs.
      this.load.imageLoadType = 'HTMLImageElement';
      this.load.image('market-apple', this.artwork.apple);
      this.load.image('market-tray', this.artwork.tray);
    }
  }
  create(): void {
    this.scene.start(SCENE_KEYS.level, { levelId: this.levelId });
  }
}
