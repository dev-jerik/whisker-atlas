export const CAT_MOVE_MS = 1100;
export const MIN_NAME_PAUSE_MS = 800;
export const MAX_NAME_PAUSE_MS = 2000;
export const BITE_MS = 650;
export const DEFAULT_DRAW_MS = 20000;
export const PLAN_SLACK_MS = 250;
export const DRAW_LENGTH_OPTIONS: readonly number[] = [15000, 20000, 30000, 45000];

// The cat's collision box. Tickets are laid out with a gap wide enough for
// the cat to pass through, and the cat moves only on a grid of free cells.
export const CAT_WIDTH = 110;
export const CAT_HEIGHT = 92;
export const LAYOUT_GAP = 140;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Area {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Point {
  x: number;
  y: number;
}

export function overlaps(a: Rect, b: Rect, gap = 0): boolean {
  return (
    a.x < b.x + b.w + gap &&
    b.x < a.x + a.w + gap &&
    a.y < b.y + b.h + gap &&
    b.y < a.y + a.h + gap
  );
}

export function findSpot(
  w: number,
  h: number,
  placed: readonly Rect[],
  area: Area,
  gap: number,
  random: () => number = Math.random,
): { x: number; y: number; ok: boolean } {
  if (w <= 0 || h <= 0) return { x: area.minX, y: area.minY, ok: false };
  if (area.maxX < area.minX || area.maxY < area.minY) {
    return { x: area.minX, y: area.minY, ok: false };
  }

  const test = (x: number, y: number) => {
    const candidate: Rect = { x, y, w, h };
    if (!placed.some((p) => overlaps(candidate, p, gap))) {
      return { x, y, ok: true };
    }
    return null;
  };

  for (let i = 0; i < 200; i += 1) {
    const x = area.minX + random() * Math.max(0, area.maxX - area.minX);
    const y = area.minY + random() * Math.max(0, area.maxY - area.minY);
    const spot = test(x, y);
    if (spot) return spot;
  }

  const step = 8;
  for (let y = area.minY; y <= area.maxY; y += step) {
    for (let x = area.minX; x <= area.maxX; x += step) {
      const spot = test(x, y);
      if (spot) return spot;
    }
  }

  return { x: area.minX, y: area.minY, ok: false };
}

export function pickIndex(count: number, random: () => number = Math.random): number {
  if (count <= 0) return -1;
  const safeRandom = Math.min(Math.max(random(), 0), 0.999999999);
  return Math.floor(safeRandom * count);
}

export interface TourStop {
  name: string;
  pauseMs: number;
}

export interface DrawPlan {
  tour: TourStop[];
  plannedMs: number;
}

function randomPauseMs(): number {
  return MIN_NAME_PAUSE_MS + Math.random() * (MAX_NAME_PAUSE_MS - MIN_NAME_PAUSE_MS);
}

// Build a random subset of names that fits the time budget, with the winner
// last. Each stop plans the same pause the draw will use, so the total time
// (travel + pauses + bite) stays within the limit.
export function planDraw(
  names: readonly string[],
  winnerName: string,
  budgetMs: number,
): DrawPlan {
  const limit = Math.max(0, budgetMs - PLAN_SLACK_MS);
  const others = names.filter((name) => name !== winnerName);
  for (let i = others.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }

  const winnerPause = randomPauseMs();
  const tour: TourStop[] = [];
  let elapsed = CAT_MOVE_MS + winnerPause + BITE_MS;

  for (const name of others) {
    const pause = randomPauseMs();
    const cost = CAT_MOVE_MS + pause;
    if (elapsed + cost > limit) break;
    tour.push({ name, pauseMs: pause });
    elapsed += cost;
  }

  tour.push({ name: winnerName, pauseMs: winnerPause });
  return { tour, plannedMs: elapsed };
}

export interface LayoutItem {
  name: string;
  w: number;
  h: number;
}

export interface LayoutTile {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  scale?: number;
}

interface ShelfLayout {
  tiles: LayoutTile[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

// Pack tiles into rows, wrapping when a row would overflow. This is the
// fallback when free spots run out: it guarantees a non-overlapping board
// instead of stacking tiles at the same corner.
function shelfLayout(items: readonly LayoutItem[], bounds: Area, gap: number): ShelfLayout {
  const sorted = [...items].sort((a, b) => b.h - a.h || b.w - a.w);
  const contentWidth = Math.max(0, bounds.maxX - bounds.minX);
  const tiles: LayoutTile[] = [];
  let x = bounds.minX;
  let y = bounds.minY;
  let rowHeight = 0;
  let rowWidth = 0;

  for (const item of sorted) {
    const w = Math.max(0, item.w);
    const h = Math.max(0, item.h);
    if (w === 0 || h === 0) continue;

    if (rowWidth > 0 && x + gap + w > bounds.minX + contentWidth) {
      y += rowHeight + gap;
      x = bounds.minX;
      rowWidth = 0;
      rowHeight = 0;
    }

    tiles.push({ name: item.name, x, y, w, h, scale: 1 });
    x += w;
    rowWidth = x - bounds.minX;
    rowHeight = Math.max(rowHeight, h);
  }

  return {
    tiles,
    minX: bounds.minX,
    minY: bounds.minY,
    maxX: tiles.reduce((max, tile) => Math.max(max, tile.x + tile.w), bounds.minX),
    maxY: tiles.reduce((max, tile) => Math.max(max, tile.y + tile.h), bounds.minY),
  };
}

// Pack every tile without overlaps. If the board is too small for the natural
// sizes, scale the whole layout down rather than letting tiles collide.
export function packTiles(
  items: readonly LayoutItem[],
  bounds: Area,
  gap: number,
): LayoutTile[] {
  if (items.length === 0) return [];
  const natural = shelfLayout(items, bounds, gap);
  if (natural.tiles.length === 0) return [];
  if (natural.maxX <= bounds.maxX && natural.maxY <= bounds.maxY) {
    return natural.tiles;
  }

  const scale = Math.min(
    1,
    (bounds.maxX - bounds.minX) / Math.max(1, natural.maxX - natural.minX),
    (bounds.maxY - bounds.minY) / Math.max(1, natural.maxY - natural.minY),
  );

  return natural.tiles.map((tile) => ({
    name: tile.name,
    x: bounds.minX + (tile.x - natural.minX) * scale,
    y: bounds.minY + (tile.y - natural.minY) * scale,
    w: tile.w * scale,
    h: tile.h * scale,
    scale,
  }));
}

// ---------------------------------------------------------------------------
// Cat navigation: an occupancy grid where every ticket blocks the cells its
// body (plus the cat's box) would cover. The cat can only stand on free cells
// and only walks along paths of free cells, so it can never overlap a name.
// ---------------------------------------------------------------------------

export interface CatGrid {
  cols: number;
  rows: number;
  cell: number;
  minX: number;
  minY: number;
  blocked: Uint8Array;
  catW: number;
  catH: number;
}

export function catGridCell(catW: number): number {
  // Finer cells when the cat is small (packed boards), so the grid can
  // represent the gaps between tickets instead of blurring them out.
  return Math.max(1, Math.min(8, catW / 16));
}

export function buildCatGrid(
  tiles: readonly Rect[],
  area: Area,
  catW: number,
  catH: number,
  margin = 0,
  cell = 0,
): CatGrid {
  const step = cell > 0 ? cell : catGridCell(catW);
  const cols = Math.max(1, Math.floor((area.maxX - area.minX) / step) + 1);
  const rows = Math.max(1, Math.floor((area.maxY - area.minY) / step) + 1);
  const blocked = new Uint8Array(cols * rows);

  // A cat whose top-left is at (x, y) covers [x, x+catW] x [y, y+catH].
  // For each ticket, every top-left position that would overlap it (or come
  // within margin) is blocked. Marking the expanded rectangle is exact and
  // cheap, and considers every other name on the board.
  const mark = (x: number, y: number, w: number, h: number): void => {
    const c0 = Math.max(0, Math.floor((x - area.minX) / step));
    const c1 = Math.min(cols - 1, Math.floor((x + w - area.minX) / step));
    const r0 = Math.max(0, Math.floor((y - area.minY) / step));
    const r1 = Math.min(rows - 1, Math.floor((y + h - area.minY) / step));
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) blocked[r * cols + c] = 1;
    }
  };

  for (const tile of tiles) {
    mark(
      tile.x - catW - margin,
      tile.y - catH - margin,
      tile.w + catW + margin * 2,
      tile.h + catH + margin * 2,
    );
  }

  return { cols, rows, cell: step, minX: area.minX, minY: area.minY, blocked, catW, catH };
}

export function gridIndexAt(grid: CatGrid, x: number, y: number): number {
  const c = Math.floor((x - grid.minX) / grid.cell);
  const r = Math.floor((y - grid.minY) / grid.cell);
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return -1;
  return r * grid.cols + c;
}

export function gridPointAt(grid: CatGrid, index: number): Point {
  return {
    x: grid.minX + (index % grid.cols) * grid.cell,
    y: grid.minY + Math.floor(index / grid.cols) * grid.cell,
  };
}

// Shortest 4-directional path through free cells, or null when the target is
// sealed off. Every point on the path is a free cell, so the cat's box never
// touches a ticket along the route.
export function findCatPath(grid: CatGrid, start: Point, target: Point): Point[] | null {
  const startIndex = gridIndexAt(grid, start.x, start.y);
  const targetIndex = gridIndexAt(grid, target.x, target.y);
  if (startIndex < 0 || targetIndex < 0) return null;
  if (grid.blocked[startIndex] === 1 || grid.blocked[targetIndex] === 1) return null;

  const total = grid.cols * grid.rows;
  const parent = new Int32Array(total);
  parent.fill(-1);
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  queue[tail] = startIndex;
  tail += 1;
  seen[startIndex] = 1;

  while (head < tail) {
    const index = queue[head];
    head += 1;
    if (index === targetIndex) break;
    const r = Math.floor(index / grid.cols);
    const c = index % grid.cols;
    const neighbours = [
      [c - 1, r],
      [c + 1, r],
      [c, r - 1],
      [c, r + 1],
    ];
    for (const [nc, nr] of neighbours) {
      if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
      const next = nr * grid.cols + nc;
      if (seen[next] === 1 || grid.blocked[next] === 1) continue;
      seen[next] = 1;
      parent[next] = index;
      queue[tail] = next;
      tail += 1;
    }
  }

  if (seen[targetIndex] !== 1) return null;

  const path: Point[] = [];
  let cursor = targetIndex;
  while (cursor !== -1) {
    path.push(gridPointAt(grid, cursor));
    if (cursor === startIndex) break;
    cursor = parent[cursor];
  }
  path.reverse();
  return path;
}

// First free cell in scan order, used before the cat has a valid position.
export function firstFreeCell(grid: CatGrid): Point | null {
  for (let i = 0; i < grid.blocked.length; i += 1) {
    if (grid.blocked[i] === 0) return gridPointAt(grid, i);
  }
  return null;
}

// Closest free cell to a point (used as a fallback when the chosen spot is
// sealed off, so the cat can still get near a name without crossing it).
export function nearestFreeCell(grid: CatGrid, x: number, y: number): Point | null {
  const start = gridIndexAt(grid, x, y);
  const total = grid.cols * grid.rows;
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  if (start >= 0) {
    seen[start] = 1;
    queue[tail] = start;
    tail += 1;
  }

  while (head < tail) {
    const index = queue[head];
    head += 1;
    if (grid.blocked[index] === 0) return gridPointAt(grid, index);
    const r = Math.floor(index / grid.cols);
    const c = index % grid.cols;
    const neighbours = [
      [c - 1, r],
      [c + 1, r],
      [c, r - 1],
      [c, r + 1],
    ];
    for (const [nc, nr] of neighbours) {
      if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
      const next = nr * grid.cols + nc;
      if (seen[next] === 1) continue;
      seen[next] = 1;
      queue[tail] = next;
      tail += 1;
    }
  }
  return null;
}

// Pick the free cell closest to a ticket (prefer directly above when tied).
// Scans a neighbourhood first, then the whole grid, so a ticket surrounded by
// other names still gets a reachable visit spot.
export function findBestVisitSpot(grid: CatGrid, tile: Rect): Point | null {
  const { catW, catH, cell, minX, minY, cols, rows, blocked } = grid;

  const score = (index: number): { point: Point; gap: number } | null => {
    if (blocked[index] === 1) return null;
    const point = gridPointAt(grid, index);
    const overlapX = point.x < tile.x + tile.w && tile.x < point.x + catW;
    const overlapY = point.y < tile.y + tile.h && tile.y < point.y + catH;
    let gap = Number.POSITIVE_INFINITY;

    if (point.y + catH <= tile.y && overlapX) {
      gap = Math.min(gap, tile.y - (point.y + catH));
    }
    if (point.y >= tile.y + tile.h && overlapX) {
      gap = Math.min(gap, point.y - (tile.y + tile.h));
    }
    if (point.x + catW <= tile.x && overlapY) {
      gap = Math.min(gap, tile.x - (point.x + catW));
    }
    if (point.x >= tile.x + tile.w && overlapY) {
      gap = Math.min(gap, point.x - (tile.x + tile.w));
    }

    return Number.isFinite(gap) ? { point, gap } : null;
  };

  let bestPoint: Point | null = null;
  let bestGap = Number.POSITIVE_INFINITY;
  const consider = (index: number): void => {
    const scored = score(index);
    if (!scored) return;
    if (scored.gap < bestGap - 0.001) {
      bestGap = scored.gap;
      bestPoint = scored.point;
    }
  };

  const radius = 320;
  const c0 = Math.max(0, Math.floor((tile.x - catW - radius - minX) / cell));
  const c1 = Math.min(cols - 1, Math.floor((tile.x + tile.w + radius - minX) / cell));
  const r0 = Math.max(0, Math.floor((tile.y - catH - radius - minY) / cell));
  const r1 = Math.min(rows - 1, Math.floor((tile.y + tile.h + radius - minY) / cell));
  for (let r = r0; r <= r1; r += 1) {
    for (let c = c0; c <= c1; c += 1) consider(r * cols + c);
  }

  if (bestPoint) return bestPoint;

  const centerX = tile.x + tile.w / 2;
  const centerY = tile.y + tile.h / 2;
  let bestDistance = Number.POSITIVE_INFINITY;
  let fallback: Point | null = null;
  for (let i = 0; i < blocked.length; i += 1) {
    if (blocked[i] === 1) continue;
    const point = gridPointAt(grid, i);
    const distance = (point.x - centerX) ** 2 + (point.y - centerY) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      fallback = point;
    }
  }
  return fallback;
}

// True when every name has at least one free visit spot reachable from the
// free space, and the free space itself is connected (so the cat can travel
// anywhere without crossing a ticket).
export function layoutIsNavigable(
  tiles: readonly Rect[],
  area: Area,
  catW: number,
  catH: number,
): boolean {
  const grid = buildCatGrid(tiles, area, catW, catH);
  const total = grid.cols * grid.rows;
  let firstFree = -1;
  let freeCount = 0;
  for (let i = 0; i < total; i += 1) {
    if (grid.blocked[i] === 0) {
      freeCount += 1;
      if (firstFree < 0) firstFree = i;
    }
  }
  if (freeCount === 0) return false;

  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  queue[tail] = firstFree;
  tail += 1;
  seen[firstFree] = 1;
  let visited = 0;
  while (head < tail) {
    const index = queue[head];
    head += 1;
    visited += 1;
    const r = Math.floor(index / grid.cols);
    const c = index % grid.cols;
    const neighbours = [
      [c - 1, r],
      [c + 1, r],
      [c, r - 1],
      [c, r + 1],
    ];
    for (const [nc, nr] of neighbours) {
      if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
      const next = nr * grid.cols + nc;
      if (seen[next] === 1 || grid.blocked[next] === 1) continue;
      seen[next] = 1;
      queue[tail] = next;
      tail += 1;
    }
  }
  if (visited !== freeCount) return false;

  const start = gridPointAt(grid, firstFree);
  for (const tile of tiles) {
    const spot = findBestVisitSpot(grid, tile);
    if (!spot) return false;
    if (!findCatPath(grid, start, spot)) return false;
  }
  return true;
}

export function normalizeNames(raw: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const item of raw) {
    if (typeof item !== "string") continue;
    const name = item.replace(/\s+/g, " ").trim().slice(0, 40);
    if (!name) continue;
    const key = name.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }

  return out;
}

export function fontFor(name: string): number {
  const overflow = Math.max(0, name.length - 14);
  return Math.max(11, Math.round(19 - overflow * 0.55));
}

export function clamp(value: number, min: number, max: number): number {
  return max < min ? min : Math.min(Math.max(value, min), max);
}