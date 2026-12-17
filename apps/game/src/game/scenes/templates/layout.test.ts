import { describe, expect, it } from 'vitest';
import { compareGrid, contains, dotGrid, rowLayout } from './layout';

describe('rowLayout', () => {
  it('centres a single row and keeps boxes inside bounds', () => {
    const rects = rowLayout(3, { top: 400, bottom: 600 });
    expect(rects).toHaveLength(3);
    for (const r of rects) {
      expect(r.x - r.w / 2).toBeGreaterThanOrEqual(40);
      expect(r.x + r.w / 2).toBeLessThanOrEqual(1240);
      expect(r.y).toBe(500);
    }
    expect((rects[0]?.x ?? 0) + (rects[2]?.x ?? 0)).toBeCloseTo(1280);
  });

  it('wraps into two rows above maxPerRow without overlap', () => {
    const rects = rowLayout(20, { top: 380, bottom: 680 });
    expect(new Set(rects.map((r) => r.y)).size).toBe(2);
    for (let i = 1; i < 10; i += 1) {
      const a = rects[i - 1];
      const b = rects[i];
      if (!a || !b) throw new Error('missing rect');
      expect(b.x - b.w / 2).toBeGreaterThan(a.x + a.w / 2);
    }
  });

  it('returns nothing for zero items', () => {
    expect(rowLayout(0, { top: 0, bottom: 100 })).toEqual([]);
  });
});

describe('dotGrid', () => {
  it.each([1, 7, 12, 100])('places %i dots inside the rect without overlap', (count) => {
    const rect = { x: 300, y: 300, w: 200, h: 160 };
    const dots = dotGrid(count, rect, 20);
    expect(dots).toHaveLength(count);
    for (const d of dots) expect(contains(rect, d.x, d.y)).toBe(true);
    const [a, b] = dots;
    if (a && b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r * 2);
  });
});

it('compares equal-size apples with a centred final row, including empty groups', () => {
  const cards = rowLayout(3, { top: 250, bottom: 690, maxItemWidth: 510 });
  const grids = compareGrid([5, 7, 0], cards);
  expect(grids.map((grid) => grid.length)).toEqual([5, 7, 0]);
  expect(new Set(grids.flat().map((dot) => dot.r)).size).toBe(1);
  grids.forEach((grid, index) => {
    if (!grid.length) return;
    const last = grid.filter((dot) => dot.y === grid.at(-1)?.y);
    expect(last.reduce((sum, dot) => sum + dot.x, 0) / last.length).toBeCloseTo(
      cards[index]?.x ?? 0,
    );
  });
});
