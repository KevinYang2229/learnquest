import * as Phaser from 'phaser';
import type { VillageEvents, VillageStop } from '@learnquest/contracts';
import type { EventBus } from '@learnquest/game-core';
import {
  destinationAt,
  foreground,
  foregroundAlpha,
  distance,
  route,
  stops,
  type Point,
} from './village-paths';
import {
  detectEffectsLevel,
  MAX_SPARKLES,
  SPARKLE_FADE_MS,
  type EffectsLevel,
} from '../config/effects';
import type { PhaserTheme } from '../config/phaser-theme';

export interface VillageOptions {
  start: VillageStop;
  active: VillageStop;
  meadow: string;
  walker: string;
  villagers: string;
  companion: string | null;
  /** Decorative effects budget; detected from the device when omitted (ADR-030). */
  effects?: EffectsLevel;
}
const hosts = [
  { stop: 'rabbit', x: 254, y: 346 },
  { stop: 'squirrel', x: 685, y: 207 },
  { stop: 'owl', x: 1003, y: 476 },
] as const;
const spots = [
  { stop: 'mill', x: 1089, y: 78 },
  { stop: 'bridge', x: 267, y: 484 },
  { stop: 'ring', x: 635, y: 372 },
] as const;

export class VillageScene extends Phaser.Scene {
  private scenery: Phaser.GameObjects.Image[] = [];
  private path: Point[] = [];
  private target: VillageStop | null = null;
  private player?: Phaser.GameObjects.Sprite;
  private companion?: Phaser.GameObjects.Image;
  private cheerStart = -10;
  private shadow?: Phaser.GameObjects.Ellipse;
  private arrow?: Phaser.GameObjects.Graphics;
  private mill?: Phaser.GameObjects.Graphics;
  private butterflies: Phaser.GameObjects.Graphics[] = [];
  private friends: Phaser.GameObjects.Sprite[] = [];
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  private clock = 0;
  private readonly ripples: Phaser.GameObjects.Ellipse[] = [];
  private sparklesUntil = 0;
  private sparkles = 0;
  private sparklePeak = 0;
  private sparkleBursts = 0;
  readonly effects: EffectsLevel;
  constructor(
    private readonly bus: EventBus<VillageEvents>,
    private readonly options: VillageOptions,
    private readonly theme: PhaserTheme,
  ) {
    super('Village');
    this.effects = options.effects ?? detectEffectsLevel();
  }

  /** Sparkle particles alive now, the most ever alive at once, and bursts shown (E2E diagnostics). */
  sparkleStats(): { live: number; peak: number; bursts: number } {
    return { live: this.sparkles, peak: this.sparklePeak, bursts: this.sparkleBursts };
  }
  preload() {
    this.load.imageLoadType = 'HTMLImageElement';
    if (this.options.companion)
      this.load.spritesheet('starling', this.options.companion, {
        frameWidth: 256,
        frameHeight: 256,
      });
    this.load.image('meadow', this.options.meadow);
    this.load.spritesheet('walker', this.options.walker, { frameWidth: 224, frameHeight: 224 });
    this.load.spritesheet('villagers', this.options.villagers, {
      frameWidth: 256,
      frameHeight: 256,
    });
  }
  create() {
    if (this.bus.disposed) return;
    if (
      !this.textures.exists('meadow') ||
      !this.textures.exists('walker') ||
      !this.textures.exists('villagers')
    ) {
      this.bus.emit('village:ready', false);
      return;
    }
    const { brand, surface } = this.theme;
    const mill = this.add.graphics().setPosition(1089, 78);
    for (const sign of [1, -1]) {
      mill.fillStyle(0x874c28).fillRect(-4, sign * 41 - 41, 8, 82);
      mill.fillStyle(0xffdfa2).fillRect(-4, sign * 55 - 26, 21, 52);
      mill.lineStyle(3, 0x874c28).strokeRect(-4, sign * 55 - 26, 21, 52);
      mill.fillStyle(0x874c28).fillRect(sign * 41 - 41, -4, 82, 8);
      mill.fillStyle(0xffdfa2).fillRect(sign * 55 - 26, -4, 52, 21);
      mill.lineStyle(3, 0x874c28).strokeRect(sign * 55 - 26, -4, 52, 21);
    }
    this.mill = mill
      .fillStyle(0xb56c31)
      .fillCircle(0, 0, 14)
      .fillStyle(0xffcf70)
      .fillCircle(0, 0, 8)
      .setAngle(35);
    for (const color of [0xffd763, 0xc69cff, 0xfff6de]) {
      const wings = this.add
        .graphics()
        .fillStyle(color)
        .fillEllipse(-7, 0, 14, 18)
        .fillEllipse(7, 0, 14, 18)
        .lineStyle(2, brand)
        .strokeEllipse(-7, 0, 14, 18)
        .strokeEllipse(7, 0, 14, 18);
      this.butterflies.push(wings);
    }
    for (const [x, y] of [
      [64, 462],
      [103, 477],
      [294, 550],
      [353, 571],
      [406, 594],
    ] as const) {
      this.ripples.push(this.add.ellipse(x, y, 23, 3, surface, 0.55));
    }
    hosts.forEach(({ x, y, stop }, i) => {
      this.add.ellipse(x, y, 110, 22, 0x613813, 0.25).setDepth(y - 1);
      const sprite = this.add
        .sprite(x, y, 'villagers', i)
        .setDisplaySize(158, 158)
        .setOrigin(0.5, 0.95)
        .setDepth(y);
      this.friends.push(sprite);
      if (stop === this.options.active) {
        this.add.circle(x, y - 166, 25, surface).setStrokeStyle(4, brand);
        this.add.star(x, y - 166, 5, 10, 19, brand);
      }
    });
    // Clip once at load time. Only the small cutouts participate in depth sorting.
    const meadow = this.textures.get('meadow').getSourceImage();
    if (!(meadow instanceof HTMLImageElement)) {
      this.bus.emit('village:ready', false);
      return;
    }
    for (const prop of foreground) {
      const { left, top, right, bottom, depth, vertices } = prop;
      const texture = this.textures.createCanvas('prop-' + prop.name, right - left, bottom - top);
      if (!texture) {
        this.bus.emit('village:ready', false);
        return;
      }
      const ctx = texture.context;
      ctx.save();
      ctx.beginPath();
      for (const p of vertices) ctx.lineTo(p.x - left, p.y - top);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(meadow, -left, -top, this.scale.width, this.scale.height);
      ctx.restore();
      texture.refresh();
      this.scenery.push(this.add.image(left, top, texture.key).setOrigin(0).setDepth(depth));
    }
    const start = stops[this.options.start];
    this.shadow = this.add.ellipse(start.x, start.y, 73, 16, 0x542c0c, 0.27);
    this.player = this.add
      .sprite(start.x, start.y, 'walker', 8)
      .setOrigin(0.5, 0.96)
      .setDisplaySize(148, 148);
    if (this.options.companion && this.textures.exists('starling')) {
      this.companion = this.add
        .image(start.x + 88, start.y - 78, 'starling', 1)
        .setDisplaySize(88, 88)
        .setDepth(750);
    }
    this.arrow = this.add.graphics();
    for (let i = 0; i < 4; i++)
      this.anims.create({
        key: 'walk' + i,
        frames: this.anims.generateFrameNumbers('walker', { start: 4 * i, end: 4 * i + 3 }),
        frameRate: 9,
        repeat: -1,
      });
    const visit = (stop: VillageStop) => this.walk(stops[stop], stop);
    const off = this.bus.on('village:visit', visit);
    const pause = this.bus.on('village:pause', (paused) => {
      if (paused) this.scene.pause();
      else this.scene.resume();
    });
    // The HUD can recenter the canvas without resizing it. Refresh its offset
    // before Phaser translates the first touch or mouse event to world space.
    const canvas = this.game.canvas;
    const refreshBounds = () => {
      // A tap can arrive after rotation but before the ResizeObserver callback.
      if (this.scale.getParentBounds()) this.scale.refresh();
      else this.scale.updateBounds();
    };
    canvas.addEventListener('touchstart', refreshBounds, { capture: true, passive: true });
    canvas.addEventListener('mousedown', refreshBounds, true);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      canvas.removeEventListener('touchstart', refreshBounds, true);
      canvas.removeEventListener('mousedown', refreshBounds, true);
      off();
      pause();
    });
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      const p = { x: pointer.worldX, y: pointer.worldY };
      const host = hosts.find((h) => Math.abs(p.x - h.x) < 80 && p.y > h.y - 193 && p.y < h.y + 24);
      const place = destinationAt(p) ?? spots.find((s) => distance(s, p) < 85)?.stop;
      if (host) visit(host.stop);
      else if (place) visit(place);
      else this.walk(p, null);
    });
    this.bus.emit('village:ready', true);
  }

  private walk(point: Point, target: VillageStop | null) {
    if (!this.player) return;
    this.cheerStart = -10;
    this.target = target;
    this.path = route(this.player, point);
    this.bus.emit('village:depart', target);
    const marker = this.arrow?.clear().fillStyle(this.theme.brand, 0.9);
    this.path.forEach((node, i) => {
      if (i % 2 === 0) marker?.fillCircle(node.x, node.y, 5);
    });
  }

  override update(_time: number, delta: number) {
    const player = this.player;
    if (!player) return;
    const still = this.reduced.matches;
    const seconds = still ? 0 : Math.min(delta, 80) / 1000;
    this.clock += seconds;
    const t = this.clock;
    if (this.mill) this.mill.angle += seconds * (this.target === 'mill' ? 65 : 14);
    // Low effects: water and butterflies stay where they were drawn (no per-frame work).
    const decor = this.effects === 'full' && seconds > 0;
    if (decor)
      this.ripples.forEach((r, i) => {
        const phase = t * 1.9 + i * 2;
        r.setScale(1 + 0.38 * Math.cos(phase), 1).setAlpha(0.36 + 0.25 * Math.sin(phase));
      });
    if (decor)
      this.butterflies.forEach((wing, i) => {
        const phase = i * 2.1 + t * 1.6;
        wing
          .setPosition(
            245 + 60 * Math.sin(phase),
            426 + 23 * Math.cos(phase * 2) - (this.target === 'bridge' ? 37 : 0),
          )
          .setScale(0.72 + 0.28 * Math.sin(phase * 6), 0.82)
          .setAngle(16 * Math.sin(phase));
      });
    this.friends.forEach((sprite, i) => {
      const greeting = hosts[i]?.stop === this.target;
      const wave = greeting || (!still && hosts[i]?.stop === this.options.active && t % 3 < 1);
      sprite.setFrame(i + (wave ? 3 : 0));
    });
    const next = this.path[0];
    if (next) {
      const dx = next.x - player.x,
        dy = next.y - player.y;
      const direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 0 : 2;
      const length = distance(player, next);
      if (length > 0 && !still) player.play('walk' + direction, true);
      const step = Math.min(delta, 80) * 0.36;
      if (still || length <= step) {
        const dest = still ? (this.path.at(-1) ?? next) : next;
        player.setPosition(dest.x, dest.y);
        if (still) this.path = [];
        else this.path.shift();
        if (!this.path.length) {
          this.arrow?.clear();
          player
            .stop()
            .setFrame(
              this.target === 'rabbit'
                ? 12
                : this.target === 'owl'
                  ? 4
                  : this.target === 'squirrel'
                    ? 8
                    : direction * 4,
            );
          this.cheerStart = t;
          this.bus.emit('village:arrive', this.target);
          if (
            this.target === 'ring' &&
            !still &&
            this.effects === 'full' &&
            this.sparkles === 0 &&
            t >= this.sparklesUntil
          ) {
            this.sparklesUntil = t + 0.7;
            this.sparkleBursts += 1;
            // One burst at a time: a slow fade, never a strobe (≤ 3 flashes per second).
            for (let i = 0; i < MAX_SPARKLES; i++) {
              const a = (i * 2 * Math.PI) / MAX_SPARKLES;
              const sparkle = this.add
                .star(638 + 78 * Math.cos(a), 365 + 42 * Math.sin(a), 4, 4, 13, 0xffef85)
                .setDepth(800);
              this.sparkles += 1;
              this.sparklePeak = Math.max(this.sparklePeak, this.sparkles);
              this.tweens.add({
                targets: sparkle,
                y: sparkle.y - 38,
                alpha: 0,
                duration: SPARKLE_FADE_MS,
                onComplete: () => {
                  this.sparkles -= 1;
                  sparkle.destroy();
                },
              });
            }
          }
        }
      } else player.setPosition(player.x + (dx * step) / length, player.y + (dy * step) / length);
    }
    const bird = this.companion;
    if (bird) {
      const phase = Math.min(1, (t - this.cheerStart) / 1.2);
      const arc = still ? 0 : Math.sin(Math.PI * phase);
      const flutter = this.target === 'bridge' ? arc * 38 : 0;
      const hop = this.target === 'ring' ? Math.abs(Math.sin(phase * Math.PI * 3)) * arc * 44 : 0;
      const spin = this.target === 'mill' && !still ? 360 * phase : 0;
      const follow = still ? 1 : 1 - Math.exp(-seconds * 14);
      const side = player.x > 860 ? -88 : 88;
      const y = player.y - 78 - flutter - hop + (still ? 0 : 5 * Math.sin(t * 4));
      bird
        .setPosition(
          Phaser.Math.Linear(bird.x, player.x + side, follow),
          Phaser.Math.Linear(bird.y, y, follow),
        )
        .setAngle(spin + (still ? 0 : Math.sin(t * 5) * (flutter ? 16 : 5)));
    }
    player.setDepth(player.y);
    foreground.forEach((prop, index) => {
      const image = this.scenery[index];
      if (!image) return;
      const alpha = foregroundAlpha(prop, player);
      image.setAlpha(
        still ? alpha : Phaser.Math.Linear(image.alpha, alpha, Math.min(1, seconds * 16)),
      );
    });
    this.shadow?.setPosition(player.x, player.y).setDepth(player.y - 1);
  }
}
