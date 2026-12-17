import type Phaser from 'phaser';
import type { Dot, Rect } from './layout';

// Rasterise the two illustrations once per game. Scene colours are local to the artwork.
export function paintOrchard(scene: Phaser.Scene) {
  if (
    scene.textures.exists('v01-apple') ||
    (scene.textures.exists('market-apple') && scene.textures.exists('market-tray'))
  )
    return;
  const fruit = scene.textures.createCanvas('v01-apple', 128, 128);
  const tray = scene.textures.createCanvas('v01-tray', 512, 448);
  if (!fruit || !tray) throw new Error('Cannot create orchard textures');
  const c = fruit.context;
  c.fillStyle = '#64311442';
  c.beginPath();
  c.ellipse(66, 116, 40, 8, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#634029';
  c.fill(new Path2D('M61 43 Q62 21 50 10 L59 6 Q70 22 67 43Z'));
  c.fillStyle = '#508333';
  c.fill(new Path2D('M65 30 Q72 1 106 8 Q99 33 65 30'));
  const skin = c.createRadialGradient(40, 50, 4, 60, 70, 60);
  skin.addColorStop(0, '#ff9957');
  skin.addColorStop(0.54, '#ed4930');
  skin.addColorStop(1, '#a52921');
  c.fillStyle = skin;
  const apple = new Path2D(
    'M64 38 C12 12 -4 77 33 111 Q44 123 64 116 Q86 124 98 108 C131 61 109 16 64 38',
  );
  c.fill(apple);
  c.strokeStyle = '#942c21';
  c.lineWidth = 3;
  c.stroke(apple);
  c.fillStyle = '#fff6da';
  c.beginPath();
  c.ellipse(36, 54, 6, 11, 0.65, 0, Math.PI * 2);
  c.fill();
  fruit.refresh();

  const b = tray.context;
  const rim = new Path2D();
  rim.roundRect(12, 12, 488, 424, 96);
  b.fillStyle = '#f9dda6';
  b.fill(rim);
  b.save();
  b.clip();
  for (let row = 0; row < 23; row++) {
    for (let x = (row % 2) * -26; x < 512; x += 52) {
      b.fillStyle = row % 2 ? '#edbd7644' : '#fff5cf66';
      b.fillRect(x, row * 20, 48, 17);
    }
  }
  b.restore();
  for (const [width, color] of [
    [24, '#8e512c'],
    [18, '#e59e50'],
    [9, '#ffdc94'],
  ] as const) {
    b.strokeStyle = color;
    b.lineWidth = width;
    b.stroke(rim);
  }
  b.setLineDash([5, 30]);
  b.strokeStyle = '#a56133';
  b.lineWidth = 18;
  b.stroke(rim);
  tray.refresh();
}

export function fruitAt(scene: Phaser.Scene, dot: Dot, selected = false) {
  const { x, y, r } = dot;
  const token = scene.add.container(x, y).setSize(r * 2, r * 2);
  if (selected) token.add(scene.add.circle(0, 0, r, 0xffffff).setStrokeStyle(4, 0x57301a));
  token.add(
    scene.add
      .image(0, 0, scene.textures.exists('market-apple') ? 'market-apple' : 'v01-apple')
      .setDisplaySize(r * 2, r * 2),
  );
  return token;
}
export function trayAt(scene: Phaser.Scene, rect: Rect) {
  return scene.add
    .image(rect.x, rect.y, scene.textures.exists('market-tray') ? 'market-tray' : 'v01-tray')
    .setDisplaySize(rect.w, rect.h);
}
