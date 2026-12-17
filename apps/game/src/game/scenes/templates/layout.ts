/** Pure layout helpers in logical game coordinates (1280×720). Rects are centre-based. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Dot {
  x: number;
  y: number;
  r: number;
}

export interface RowOptions {
  top: number;
  bottom: number;
  left?: number;
  right?: number;
  gap?: number;
  maxPerRow?: number;
  maxItemWidth?: number;
}

/** Lays out `count` equal boxes in up to two rows inside [left,right]×[top,bottom]. */
export function rowLayout(count: number, options: RowOptions): Rect[] {
  const {
    top,
    bottom,
    left = 40,
    right = 1240,
    gap = 16,
    maxPerRow = 10,
    maxItemWidth = 240,
  } = options;
  if (count <= 0) return [];
  const rows = Math.ceil(count / maxPerRow);
  const perRow = Math.ceil(count / rows);
  const rowHeight = (bottom - top - gap * (rows - 1)) / rows;
  const width = Math.min(maxItemWidth, (right - left - gap * (perRow - 1)) / perRow);
  const rects: Rect[] = [];
  for (let i = 0; i < count; i += 1) {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, count - row * perRow);
    const col = i - row * perRow;
    const rowWidth = inRow * width + (inRow - 1) * gap;
    const startX = (left + right) / 2 - rowWidth / 2;
    rects.push({
      x: startX + col * (width + gap) + width / 2,
      y: top + row * (rowHeight + gap) + rowHeight / 2,
      w: width,
      h: rowHeight,
    });
  }
  return rects;
}

/** Packs `count` dots into a rect, as large as possible up to `maxRadius`. */
export function dotGrid(count: number, rect: Rect, maxRadius: number, padding = 8): Dot[] {
  if (count <= 0) return [];
  const w = Math.max(1, rect.w - padding * 2);
  const h = Math.max(1, rect.h - padding * 2);
  const cols = Math.max(1, Math.ceil(Math.sqrt((count * w) / h)));
  const rows = Math.ceil(count / cols);
  const cell = Math.min(w / cols, h / rows);
  const r = Math.max(2, Math.min(maxRadius, cell * 0.42));
  const gridW = cols * cell;
  const gridH = rows * cell;
  const x0 = rect.x - gridW / 2 + cell / 2;
  const y0 = rect.y - gridH / 2 + cell / 2;
  return Array.from({ length: count }, (_, i) => ({
    x:
      x0 +
      (i % cols) * cell +
      (Math.floor(i / cols) === rows - 1 ? ((cols * rows - count) * cell) / 2 : 0),
    y: y0 + Math.floor(i / cols) * cell,
    r,
  }));
}

export function contains(rect: Rect, x: number, y: number): boolean {
  return Math.abs(x - rect.x) <= rect.w / 2 && Math.abs(y - rect.y) <= rect.h / 2;
}

/** Keep fruit size consistent so quantity is the only difference children compare. */
export function compareGrid(groups: number[], cards: Rect[]): Dot[][] {
  const grids = cards.map((rect, index) =>
    dotGrid(groups[index] ?? 0, { ...rect, h: rect.h - 40 }, 62, 32),
  );
  const radius = Math.min(62, ...grids.map((grid) => grid[0]?.r ?? 62));
  return grids.map((grid) => grid.map((dot) => ({ ...dot, r: radius })));
}
