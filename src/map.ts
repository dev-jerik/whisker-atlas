import { clamp, overlaps, type Rect } from "./logic";

export interface Point {
  x: number;
  y: number;
}

export interface WorldSize {
  w: number;
  h: number;
}

export const CAT_WIDTH = 84;
export const CAT_HEIGHT = 70;
export const WORLD_MARGIN = 18;
export const TILE_GAP = 18;
export const GRID_SIZE = 28;

export function worldSizeFor(names: readonly string[]): WorldSize {
  const n = Math.max(1, names.length);
  return {
    w: Math.max(1800, Math.min(5200, Math.round(n * 34))),
    h: Math.max(1400, Math.min(4000, Math.round(n * 24))),
  };
}

export function boxAt(cx: number, cy: number, w: number, h: number): Rect {
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

export function isInsideWorld(
  point: Point,
  catW: number,
  catH: number,
  world: WorldSize,
): boolean {
  const box = boxAt(point.x, point.y, catW, catH);
  return (
    box.x >= WORLD_MARGIN &&
    box.y >= WORLD_MARGIN &&
    box.x + box.w <= world.w - WORLD_MARGIN &&
    box.y + box.h <= world.h - WORLD_MARGIN
  );
}

export function isCatFree(
  point: Point,
  catW: number,
  catH: number,
  obstacles: readonly Rect[],
  world: WorldSize,
  gap = TILE_GAP,
): boolean {
  if (!isInsideWorld(point, catW, catH, world)) return false;
  const box = boxAt(point.x, point.y, catW, catH);
  return !obstacles.some((obstacle) => overlaps(box, obstacle, gap));
}

export type CatPreference = "top" | "left" | "on";

export function findCatTarget(
  tile: Rect,
  obstacles: readonly Rect[],
  catW: number,
  catH: number,
  world: WorldSize,
  preference: CatPreference = "top",
): Point | null {
  if (preference === "on") {
    // Visits land on the upper part of the ticket, close to the name.
    return {
      x: tile.x + tile.w / 2,
      y: tile.y + Math.min(tile.h * 0.3, catH * 0.45),
    };
  }

  const cx = tile.x + tile.w / 2;
  const cy = tile.y + tile.h / 2;
  const gap = TILE_GAP;
  const top = { x: cx, y: tile.y - catH / 2 - gap };
  const left = { x: tile.x - catW / 2 - gap, y: cy };
  const right = { x: tile.x + tile.w + catW / 2 + gap, y: cy };
  const bottom = { x: cx, y: tile.y + tile.h + catH / 2 + gap };
  const topLeft = { x: tile.x - catW / 2 - gap, y: tile.y - catH / 2 - gap };
  const topRight = { x: tile.x + tile.w + catW / 2 + gap, y: tile.y - catH / 2 - gap };
  const bottomLeft = { x: tile.x - catW / 2 - gap, y: tile.y + tile.h + catH / 2 + gap };
  const bottomRight = { x: tile.x + tile.w + catW / 2 + gap, y: tile.y + tile.h + catH / 2 + gap };

  // Visits prefer a spot above the ticket; the winner keeps the left-side
  // position requested earlier when that spot is clear.
  const aboveSpots = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map(
    (fraction) => ({ x: cx + fraction * tile.w, y: tile.y - catH / 2 - gap }),
  );
  const candidates =
    preference === "left"
      ? [left, topLeft, bottomLeft, top, right, bottom, topRight, bottomRight]
      : [top, ...aboveSpots, topLeft, topRight, left, right, bottom, bottomLeft, bottomRight];

  for (const point of candidates) {
    if (isCatFree(point, catW, catH, obstacles, world, gap)) return point;
  }

  // Fallback: search a wider ring around the ticket for a clear spot.
  for (let radius = 80; radius <= 320; radius += 40) {
    for (let i = 0; i < 16; i += 1) {
      const angle = (i / 16) * Math.PI * 2;
      const point = {
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
      };
      if (isCatFree(point, catW, catH, obstacles, world, gap)) return point;
    }
  }

  return null;
}

interface GridData {
  blocked: Uint8Array;
  cols: number;
  rows: number;
  grid: number;
}

export function buildBlockedGrid(
  obstacles: readonly Rect[],
  world: WorldSize,
  catW: number,
  catH: number,
  gap = TILE_GAP,
  gridSize = GRID_SIZE,
): GridData {
  const cols = Math.max(1, Math.ceil(world.w / gridSize));
  const rows = Math.max(1, Math.ceil(world.h / gridSize));
  const blocked = new Uint8Array(cols * rows);
  const padX = catW / 2 + gap;
  const padY = catH / 2 + gap;

  for (let gy = 0; gy < rows; gy += 1) {
    for (let gx = 0; gx < cols; gx += 1) {
      // Block the whole cell if it touches the cat's inflated footprint. A
      // center-only test can let a two-cell path cut through a ticket corner.
      const cell = { x: gx * gridSize, y: gy * gridSize, w: gridSize, h: gridSize };
      let blockedCell = false;
      for (const obstacle of obstacles) {
        const inflated = {
          x: obstacle.x - padX,
          y: obstacle.y - padY,
          w: obstacle.w + padX * 2,
          h: obstacle.h + padY * 2,
        };
        if (overlaps(cell, inflated, 0)) {
          blockedCell = true;
          break;
        }
      }
      if (blockedCell) blocked[gy * cols + gx] = 1;
    }
  }

  return { blocked, cols, rows, grid: gridSize };
}

interface HeapItem {
  index: number;
  f: number;
}

class MinHeap {
  private items: HeapItem[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: HeapItem): void {
    this.items.push(item);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.items[parent].f <= this.items[index].f) break;
      [this.items[parent], this.items[index]] = [this.items[index], this.items[parent]];
      index = parent;
    }
  }

  pop(): HeapItem {
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < this.items.length && this.items[left].f < this.items[smallest].f) {
          smallest = left;
        }
        if (right < this.items.length && this.items[right].f < this.items[smallest].f) {
          smallest = right;
        }
        if (smallest === index) break;
        [this.items[index], this.items[smallest]] = [this.items[smallest], this.items[index]];
        index = smallest;
      }
    }
    return top;
  }
}

export function findPath(
  start: Point,
  end: Point,
  grid: GridData,
): Point[] | null {
  const { blocked, cols, rows, grid: size } = grid;
  const startCell = {
    x: clamp(Math.floor(start.x / size), 0, cols - 1),
    y: clamp(Math.floor(start.y / size), 0, rows - 1),
  };
  const endCell = {
    x: clamp(Math.floor(end.x / size), 0, cols - 1),
    y: clamp(Math.floor(end.y / size), 0, rows - 1),
  };

  const startIndex = startCell.y * cols + startCell.x;
  const endIndex = endCell.y * cols + endCell.x;

  // The start and end are free by construction; allow their cells even when the
  // coarse cell centre is close to a ticket.
  const walkable = blocked.slice();
  walkable[startIndex] = 0;
  walkable[endIndex] = 0;

  const gScore = new Float64Array(cols * rows).fill(Infinity);
  const cameFrom = new Int32Array(cols * rows).fill(-1);
  const closed = new Uint8Array(cols * rows);
  const heap = new MinHeap();

  const heuristic = (index: number): number => {
    const x = index % cols;
    const y = Math.floor(index / cols);
    return Math.abs(x - endCell.x) + Math.abs(y - endCell.y);
  };

  gScore[startIndex] = 0;
  heap.push({ index: startIndex, f: heuristic(startIndex) });

  const neighbors = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  while (heap.size > 0) {
    const current = heap.pop().index;
    if (closed[current]) continue;
    closed[current] = 1;
    if (current === endIndex) break;

    const cx = current % cols;
    const cy = Math.floor(current / cols);
    for (const neighbor of neighbors) {
      const nx = cx + neighbor.x;
      const ny = cy + neighbor.y;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const next = ny * cols + nx;
      if (walkable[next] || closed[next]) continue;

      const tentative = gScore[current] + size;
      if (tentative < gScore[next]) {
        gScore[next] = tentative;
        cameFrom[next] = current;
        heap.push({ index: next, f: tentative + heuristic(next) });
      }
    }
  }

  if (gScore[endIndex] === Infinity) return null;

  const cells: Point[] = [];
  let cursor = endIndex;
  while (cursor !== -1) {
    cells.push({
      x: (cursor % cols) * size + size / 2,
      y: Math.floor(cursor / cols) * size + size / 2,
    });
    cursor = cameFrom[cursor];
  }
  cells.reverse();

  if (cells.length > 0) {
    cells[0] = { ...start };
    cells[cells.length - 1] = { ...end };
  }

  return cells;
}

function segmentIntersectsRect(a: Point, b: Point, rect: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const p = [-dx, dx, -dy, dy];
  const q = [
    a.x - rect.x,
    rect.x + rect.w - a.x,
    a.y - rect.y,
    rect.y + rect.h - a.y,
  ];

  for (let i = 0; i < 4; i += 1) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
      continue;
    }
    const t = q[i] / p[i];
    if (p[i] < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
  }

  return t0 <= t1;
}

// Remove grid stair-steps by jumping straight between path points when the
// line stays clear of every ticket (inflated by the cat body plus the gap).
export function smoothPath(
  points: readonly Point[],
  obstacles: readonly Rect[],
  catW: number,
  catH: number,
  gap: number,
): Point[] {
  if (points.length <= 2) return points.map((point) => ({ ...point }));

  const padX = catW / 2 + gap;
  const padY = catH / 2 + gap;
  const clear = (a: Point, b: Point): boolean =>
    !obstacles.some((obstacle) =>
      segmentIntersectsRect(a, b, {
        x: obstacle.x - padX,
        y: obstacle.y - padY,
        w: obstacle.w + padX * 2,
        h: obstacle.h + padY * 2,
      }),
    );

  const smoothed: Point[] = [{ ...points[0] }];
  let current = 0;
  while (current < points.length - 1) {
    let farthest = current + 1;
    for (let i = points.length - 1; i > current; i -= 1) {
      if (clear(points[current], points[i])) {
        farthest = i;
        break;
      }
    }
    smoothed.push({ ...points[farthest] });
    current = farthest;
  }
  return smoothed;
}