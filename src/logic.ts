export const CAT_MOVE_MS = 1100;
export const MIN_NAME_PAUSE_MS = 800;
export const MAX_NAME_PAUSE_MS = 2000;
export const BITE_MS = 650;
export const DEFAULT_DRAW_MS = 20000;
export const PLAN_SLACK_MS = 250;
export const DRAW_LENGTH_OPTIONS: readonly number[] = [15000, 20000, 30000, 45000];

// The cat's collision box. Tickets are laid out with a gap wide enough for
// the cat to pass through; the cat moves through continuous free space.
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

// ---------------------------------------------------------------------------
// Random scatter: names are placed at random positions, never in shelves/rows.
// If the natural sizes do not fit, the whole layout scales down and retries.
// The gap keeps a cat-sized lane above every ticket.
// ---------------------------------------------------------------------------

function findRandomSpot(
  w: number,
  h: number,
  placed: readonly Rect[],
  area: Area,
  gap: number,
  random: () => number,
  attempts: number,
): { x: number; y: number } | null {
  if (w <= 0 || h <= 0) return null;
  const test = (x: number, y: number) => {
    const candidate: Rect = { x, y, w, h };
    return !placed.some((p) => overlaps(candidate, p, gap));
  };

  for (let i = 0; i < attempts; i += 1) {
    const x = area.minX + random() * Math.max(0, area.maxX - area.minX - w);
    const y = area.minY + random() * Math.max(0, area.maxY - area.minY - h);
    if (test(x, y)) return { x, y };
  }

  // Shuffled grid fallback: keeps crowded boards fillable without producing
  // aligned rows.
  const step = 8;
  const candidates: { x: number; y: number }[] = [];
  for (let y = area.minY; y <= area.maxY - h; y += step) {
    for (let x = area.minX; x <= area.maxX - w; x += step) candidates.push({ x, y });
  }
  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  for (const candidate of candidates) {
    if (test(candidate.x, candidate.y)) return candidate;
  }
  return null;
}

// Scatter every name at a random position. If the natural sizes do not fit,
// scale the whole layout down and try again; the result is always random, never
// a row of shelves. The gap leaves room for the cat to hover above each ticket.
export function scatterRandom(
  items: readonly LayoutItem[],
  area: Area,
  baseGap: number,
  random: () => number = Math.random,
  minScale = 0.02,
): LayoutTile[] {
  if (items.length === 0) return [];
  const scales: number[] = [];
  let scale = 1;
  for (let i = 0; i < 40; i += 1) {
    scales.push(scale);
    if (scale <= minScale) break;
    scale = Math.max(minScale, scale * 0.88);
  }

  for (const s of scales) {
    const catH = CAT_HEIGHT * s;
    const gap = Math.max(catH + 40, baseGap * s);
    const tileArea: Area = {
      minX: area.minX,
      minY: area.minY + catH + 40,
      maxX: area.maxX,
      maxY: area.maxY,
    };
    const order = items.map((_, index) => index);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }

    const placed: { name: string; x: number; y: number; w: number; h: number }[] = [];
    let ok = true;
    for (const index of order) {
      const item = items[index];
      const w = item.w * s;
      const h = item.h * s;
      const spotBounds: Area = {
        minX: tileArea.minX,
        minY: tileArea.minY,
        maxX: tileArea.maxX - w,
        maxY: tileArea.maxY - h,
      };
      const spot = findRandomSpot(w, h, placed, spotBounds, gap, random, s <= minScale ? 2000 : 400);
      if (!spot) {
        ok = false;
        break;
      }
      placed.push({ name: item.name, x: spot.x, y: spot.y, w, h });
    }
    if (ok) return placed.map((tile) => ({ ...tile, scale: s }));
  }

  // At the minimum scale the tiles are tiny but the board is large enough; if
  // the random placement still misses, fall back to a dense shuffled scan so no
  // name is dropped.
  const s = minScale;
  const gap = Math.max(CAT_HEIGHT * s + 40, baseGap * s);
  const tileArea: Area = {
    minX: area.minX,
    minY: area.minY + CAT_HEIGHT * s + 40,
    maxX: area.maxX,
    maxY: area.maxY,
  };
  const placed: { name: string; x: number; y: number; w: number; h: number }[] = [];
  for (const item of items) {
    const w = item.w * s;
    const h = item.h * s;
    const spotBounds: Area = {
      minX: tileArea.minX,
      minY: tileArea.minY,
      maxX: tileArea.maxX - w,
      maxY: tileArea.maxY - h,
    };
    const spot = findRandomSpot(w, h, placed, spotBounds, gap, random, 5000);
    if (!spot) return [];
    placed.push({ name: item.name, x: spot.x, y: spot.y, w, h });
  }
  return placed.map((tile) => ({ ...tile, scale: s }));
}

// ---------------------------------------------------------------------------
// Free-space cat movement. The cat is a rectangle; tickets are obstacles
// expanded by the cat's size. Paths are continuous polylines, not grid cells,
// so the cat can hover directly above a name and is not bound to cell corners.
// ---------------------------------------------------------------------------

export function buildObstacles(
  tiles: readonly Rect[],
  catW: number,
  catH: number,
): Rect[] {
  return tiles.map((tile) => ({
    x: tile.x - catW,
    y: tile.y - catH,
    w: tile.w + catW,
    h: tile.h + catH,
  }));
}

export function pointInRect(point: Point, rect: Rect, pad = 0): boolean {
  return (
    point.x >= rect.x - pad &&
    point.x <= rect.x + rect.w + pad &&
    point.y >= rect.y - pad &&
    point.y <= rect.y + rect.h + pad
  );
}

export function isFree(point: Point, obstacles: readonly Rect[]): boolean {
  return !obstacles.some((rect) => pointInRect(point, rect));
}

// Liang-Barsky clipping: does the segment a-b enter the rectangle (expanded
// by pad)? Used to verify every piece of a cat path against every ticket.
export function segmentIntersectsRect(
  a: Point,
  b: Point,
  rect: Rect,
  pad = 0,
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [
    a.x - (rect.x - pad),
    rect.x + rect.w + pad - a.x,
    a.y - (rect.y - pad),
    rect.y + rect.h + pad - a.y,
  ];

  for (let i = 0; i < 4; i += 1) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

export function segmentBlocked(
  a: Point,
  b: Point,
  obstacles: readonly Rect[],
): boolean {
  return obstacles.some((rect) => segmentIntersectsRect(a, b, rect));
}

export function randomFreePoint(
  area: Area,
  obstacles: readonly Rect[],
  random: () => number = Math.random,
): Point | null {
  const width = area.maxX - area.minX;
  const height = area.maxY - area.minY;
  if (width <= 0 || height <= 0) return null;
  for (let i = 0; i < 300; i += 1) {
    const point = {
      x: area.minX + random() * width,
      y: area.minY + random() * height,
    };
    if (isFree(point, obstacles)) return point;
  }
  return null;
}

function clipRectToArea(rect: Rect, area: Area): Rect | null {
  const x = Math.max(rect.x, area.minX);
  const y = Math.max(rect.y, area.minY);
  const right = Math.min(rect.x + rect.w, area.maxX);
  const bottom = Math.min(rect.y + rect.h, area.maxY);
  if (right <= x || bottom <= y) return null;
  return { x, y, w: right - x, h: bottom - y };
}

// Shortest clear path between two cat positions via a visibility graph of the
// expanded ticket corners. The direct line is used when it is clear; otherwise
// the path bends only at obstacle corners (plus ground corners), so it is the
// shortest route and never follows a grid or a long RRT detour.
export function findContinuousPath(
  start: Point,
  target: Point,
  area: Area,
  obstacles: readonly Rect[],
): Point[] | null {
  if (start.x === target.x && start.y === target.y) return [start];
  if (!isFree(start, obstacles) || !isFree(target, obstacles)) return null;
  if (area.maxX <= area.minX || area.maxY <= area.minY) return null;

  const clipped = obstacles
    .map((rect) => clipRectToArea(rect, area))
    .filter((rect): rect is Rect => rect !== null);
  if (!clipped.some((rect) => segmentIntersectsRect(start, target, rect))) {
    return [start, target];
  }

  const EPS = 1;
  const buildNodes = (rects: readonly Rect[]): Point[] => {
    const nodes: Point[] = [];
    const add = (point: Point): void => {
      if (
        point.x < area.minX ||
        point.x > area.maxX ||
        point.y < area.minY ||
        point.y > area.maxY
      ) {
        return;
      }
      if (!isFree(point, clipped)) return;
      if (nodes.some((node) => Math.hypot(node.x - point.x, node.y - point.y) < 0.01)) {
        return;
      }
      nodes.push({ x: point.x, y: point.y });
    };
    add(start);
    add(target);
    add({ x: area.minX, y: area.minY });
    add({ x: area.maxX, y: area.minY });
    add({ x: area.minX, y: area.maxY });
    add({ x: area.maxX, y: area.maxY });
    for (const rect of rects) {
      add({ x: rect.x - EPS, y: rect.y - EPS });
      add({ x: rect.x + rect.w + EPS, y: rect.y - EPS });
      add({ x: rect.x - EPS, y: rect.y + rect.h + EPS });
      add({ x: rect.x + rect.w + EPS, y: rect.y + rect.h + EPS });
    }
    return nodes;
  };

  const shortest = (rects: readonly Rect[]): Point[] | null => {
    const nodes = buildNodes(rects);
    const startIndex = nodes.findIndex(
      (node) => node.x === start.x && node.y === start.y,
    );
    const targetIndex = nodes.findIndex(
      (node) => node.x === target.x && node.y === target.y,
    );
    if (startIndex < 0 || targetIndex < 0) return null;

    const dist = new Array<number>(nodes.length).fill(Infinity);
    const previous = new Array<number>(nodes.length).fill(-1);
    const done = new Array<boolean>(nodes.length).fill(false);
    dist[startIndex] = 0;

    for (let iteration = 0; iteration < nodes.length; iteration += 1) {
      let current = -1;
      let best = Infinity;
      for (let i = 0; i < nodes.length; i += 1) {
        if (!done[i] && dist[i] < best) {
          best = dist[i];
          current = i;
        }
      }
      if (current === -1) break;
      if (current === targetIndex) break;
      done[current] = true;

      for (let j = 0; j < nodes.length; j += 1) {
        if (done[j]) continue;
        if (segmentBlocked(nodes[current], nodes[j], rects)) continue;
        const next = dist[current] + Math.hypot(
          nodes[j].x - nodes[current].x,
          nodes[j].y - nodes[current].y,
        );
        if (next < dist[j]) {
          dist[j] = next;
          previous[j] = current;
        }
      }
    }

    if (!Number.isFinite(dist[targetIndex])) return null;
    const path: Point[] = [];
    for (let cursor = targetIndex; cursor !== -1; cursor = previous[cursor]) {
      path.push(nodes[cursor]);
    }
    path.reverse();

    // Drop collinear points so the cat follows the shortest polyline, not a
    // staircase of redundant corners.
    const cleaned = [path[0]];
    for (let i = 1; i < path.length - 1; i += 1) {
      const last = cleaned[cleaned.length - 1];
      const middle = path[i];
      const next = path[i + 1];
      const cross =
        (middle.x - last.x) * (next.y - middle.y) -
        (middle.y - last.y) * (next.x - middle.x);
      if (Math.abs(cross) < 0.001) continue;
      cleaned.push(middle);
    }
    cleaned.push(path[path.length - 1]);
    return cleaned;
  };

  // On crowded boards use the obstacles near the direct line first, then verify
  // the result against the whole board; fall back to every corner if it is not
  // actually clear.
  const margin = 80;
  const minX = Math.min(start.x, target.x) - margin;
  const maxX = Math.max(start.x, target.x) + margin;
  const minY = Math.min(start.y, target.y) - margin;
  const maxY = Math.max(start.y, target.y) + margin;
  const local = clipped.filter(
    (rect) =>
      rect.x < maxX &&
      rect.x + rect.w > minX &&
      rect.y < maxY &&
      rect.y + rect.h > minY,
  );
  const path = shortest(local.length < clipped.length ? local : clipped);
  if (
    path &&
    path.every(
      (point, index) => index === 0 || !segmentBlocked(path[index - 1], point, clipped),
    )
  ) {
    return path;
  }
  return shortest(clipped);
}

// A spot directly above the ticket (the cat floats over the name, leaving the
// name visible). Tries centered/left/right alignments and a tighter gap if a
// neighbour crowds the direct hover spot.
export function hoverSpotAbove(
  tile: Rect,
  catW: number,
  catH: number,
  area: Area,
  obstacles: readonly Rect[],
  gap = 24,
): Point | null {
  const maxX = Math.max(area.minX, area.maxX - catW);
  const maxY = Math.max(area.minY, area.maxY - catH);
  const add = (x: number, y: number): Point | null => {
    const point = {
      x: Math.min(Math.max(x, area.minX), maxX),
      y: Math.min(Math.max(y, area.minY), maxY),
    };
    return isFree(point, obstacles) ? point : null;
  };

  const candidates = [
    add(tile.x + tile.w / 2 - catW / 2, tile.y - catH - gap),
    add(tile.x + (tile.w - catW) / 2, tile.y - catH - gap),
    add(tile.x + tile.w - catW, tile.y - catH - gap),
    add(tile.x + tile.w / 2 - catW / 2, tile.y - catH - Math.max(0, gap - 12)),
    add(tile.x + tile.w / 2 - catW / 2, tile.y - catH),
  ];
  for (const candidate of candidates) if (candidate) return candidate;
  return null;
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