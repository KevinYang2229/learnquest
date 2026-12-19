import { villageStop as stop } from '@learnquest/contracts';
import { GAME_WIDTH } from '../config/constants';
import { z } from 'zod';
import source from '@/features/learning/demo/art/v01-map-v1.json';

export type Point = { x: number; y: number };
const point = z.object({ x: z.number(), y: z.number() });
const map = z
  .object({
    orientation: z.literal('isometric'),
    width: z.literal(40),
    tilewidth: z.literal(40),
    tileheight: z.literal(20),
    layers: z.tuple([
      z.object({ name: z.literal('meadow'), offsety: z.number() }),
      z.object({
        name: z.literal('paths'),
        objects: z.array(point.extend({ polyline: z.array(point).min(2) })),
      }),
      z.object({ name: z.literal('stops'), objects: z.array(point.extend({ name: stop })) }),
      z.object({
        name: z.literal('foreground'),
        objects: z.array(
          point.extend({
            name: z.string().min(1),
            polygon: z.array(point).min(3),
            properties: z.tuple([z.object({ name: z.literal('depth'), value: z.number() })]),
          }),
        ),
      }),
      z.object({
        name: z.literal('collision'),
        objects: z
          .array(
            point.extend({
              name: z.string().min(1),
              polygon: z.array(point).min(3),
              properties: z.tuple([z.object({ name: z.literal('destination'), value: stop })]),
            }),
          )
          .min(1),
      }),
    ]),
  })
  .parse(source);

// Tiled isometric object coordinates to the 1280 × 720 game plane.
function project({ x, y }: Point): Point {
  const scale = GAME_WIDTH / (map.width * map.tilewidth);
  return { x: GAME_WIDTH / 2 + (x - y) * scale, y: ((x + y) / 2 - map.layers[0].offsety) * scale };
}
export const stops = z
  .record(stop, point)
  .parse(Object.fromEntries(map.layers[2].objects.map((p) => [p.name, project(p)])));
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// Convex footprints in the ground plane. Each edge normal separates the
// obstacle from points on its outside. Reject invalid winding or concavity.
const obstacles = map.layers[4].objects.map((object) => {
  const vertices = object.polygon.map((p) => project({ x: object.x + p.x, y: object.y + p.y }));
  const sides = vertices.map((a, i) => {
    const b = vertices[(i + 1) % vertices.length]!;
    const side = (p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (
      vertices.some((p) => side(p) < 0) ||
      !vertices.some((p) => side(p) > 0) ||
      distance(a, b) === 0
    )
      throw new Error('Invalid clockwise collision polygon: ' + object.name);
    return side;
  });
  return { vertices, sides, destination: object.properties[0].value };
});

export function destinationAt(p: Point) {
  return obstacles.find((o) => o.sides.every((side) => side(p) >= 0))?.destination;
}

// Separating axis test includes the segment normal, so a trail can pass
// around a corner but cannot cut across one between two clear endpoints.
export function blocked(a: Point, b: Point) {
  const side = (p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  return obstacles.some(
    (o) =>
      !o.sides.some((edge) => edge(a) < 0 && edge(b) < 0) &&
      !o.vertices.every((p) => side(p) > 0) &&
      !o.vertices.every((p) => side(p) < 0),
  );
}

// Only connected trail segments are walkable. Sample between junctions so taps
// can stop along a path without letting a shortcut cross the river or buildings.
const nodes: Point[] = [];
const edges = new Map<Point, Set<Point>>();
function node(p: Point) {
  const found = nodes.find((q) => distance(q, p) < 0.01);
  if (found) return found;
  nodes.push(p);
  edges.set(p, new Set());
  return p;
}
for (const path of map.layers[1].objects) {
  let previous: Point | undefined;
  for (const vertex of path.polyline) {
    const end = project({ x: path.x + vertex.x, y: path.y + vertex.y });
    if (previous) {
      const start: Point = previous;
      if (blocked(start, end))
        throw new Error('Village trail intersects terrain: ' + JSON.stringify([start, end]));
      const steps = Math.ceil(distance(start, end) / 20);
      for (let i = 1; i <= steps; i++) {
        const next = node({
          x: start.x + ((end.x - start.x) * i) / steps,
          y: start.y + ((end.y - start.y) * i) / steps,
        });
        edges.get(previous)?.add(next);
        edges.get(next)?.add(previous);
        previous = next;
      }
    } else previous = node(end);
  }
}
export function closest(p: Point) {
  return nodes.reduce((a, b) => (distance(a, p) <= distance(b, p) ? a : b));
}
export function route(from: Point, to: Point): Point[] {
  const start = closest(from),
    goal = closest(to);
  const costs = new Map([[start, 0]]),
    parents = new Map<Point, Point>(),
    open = new Set([start]);
  const cost = (p: Point) => costs.get(p) ?? Infinity;
  while (open.size) {
    const current = [...open].reduce((a, b) => (cost(a) < cost(b) ? a : b));
    if (current === goal) {
      const path = [goal];
      let p = parents.get(goal);
      while (p) {
        path.unshift(p);
        p = parents.get(p);
      }
      return path;
    }
    open.delete(current);
    for (const next of edges.get(current) ?? []) {
      const length = cost(current) + distance(current, next);
      if (length >= cost(next)) continue;
      costs.set(next, length);
      parents.set(next, current);
      open.add(next);
    }
  }
  return [];
}

export const foreground = map.layers[3].objects.map((object) => {
  const vertices = object.polygon.map((p) => project({ x: object.x + p.x, y: object.y + p.y }));
  const xs = vertices.map((p) => p.x),
    ys = vertices.map((p) => p.y);
  return {
    name: object.name,
    vertices,
    depth: object.properties[0].value,
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
});

// Let low props cover the boots. Soften props that reach the torso or face.
export function foregroundAlpha(prop: (typeof foreground)[number], feet: Point) {
  return feet.y <= prop.depth &&
    feet.y - 42 > prop.top &&
    feet.y - 136 < prop.bottom &&
    feet.x + 40 > prop.left &&
    feet.x - 40 < prop.right
    ? 0.35
    : 1;
}
