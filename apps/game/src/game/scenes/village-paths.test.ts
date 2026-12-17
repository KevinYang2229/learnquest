import { expect, it } from 'vitest';
import {
  blocked,
  destinationAt,
  closest,
  distance,
  foreground,
  foregroundAlpha,
  route,
  stops,
} from './village-paths';
it('connects every stop in both directions without jumping between trails', () => {
  for (const a of Object.values(stops))
    for (const b of Object.values(stops)) {
      const steps = route(a, b);
      expect(steps[0]).toEqual(a);
      expect(steps.at(-1)).toEqual(b);
      let last = a;
      for (const step of steps) {
        expect(distance(last, step)).toBeLessThanOrEqual(20.01);
        expect(blocked(last, step)).toBe(false);
        last = step;
      }
    }
});
it('snaps water and building clicks to a path and crosses the river via the bridge', () => {
  for (const p of [
    { x: 300, y: 552 },
    { x: 1060, y: 360 },
  ])
    expect(distance(closest(p), p)).toBeGreaterThan(30);
  expect(route(stops.owl, { x: 180, y: 537 })).toContainEqual(stops.bridge);
});
it('keeps the bridge rail at boot height and softens it on the downhill approach', () => {
  const rail = foreground.find((p) => p.name === 'bridge-rail')!;
  expect(rail.left).toBe(214);
  expect(rail.top).toBe(448);
  expect(foregroundAlpha(rail, stops.bridge)).toBe(1);
  expect(foregroundAlpha(rail, closest({ x: 215, y: 515 }))).toBeLessThan(1);
  expect(foregroundAlpha(rail, { x: 215, y: 552 })).toBe(1);
  expect(foregroundAlpha(rail, stops.gate)).toBe(1);
});

it('blocks shortcuts across the stream even with two dry endpoints', () => {
  const a = { x: 220, y: 560 },
    b = { x: 530, y: 560 };
  expect(destinationAt(a)).toBeUndefined();
  expect(destinationAt(b)).toBeUndefined();
  expect(blocked(a, b)).toBe(true);
  expect(blocked(b, a)).toBe(true);
  expect(destinationAt(stops.bridge)).toBeUndefined();
  expect(destinationAt({ x: 242, y: 558 })).toBe('bridge');
});
it('redirects terrain taps to safe destinations', () => {
  expect(destinationAt({ x: 85, y: 460 })).toBe('bridge');
  expect(destinationAt({ x: 350, y: 580 })).toBe('bridge');
  expect(destinationAt({ x: 125, y: 210 })).toBe('rabbit');
  expect(destinationAt({ x: 510, y: 90 })).toBe('squirrel');
  expect(destinationAt({ x: 1100, y: 180 })).toBe('mill');
  expect(destinationAt({ x: 1170, y: 280 })).toBe('owl');
});
