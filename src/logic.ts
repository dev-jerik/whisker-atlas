export const CAT_MOVE_MS = 1100;
export const MIN_NAME_PAUSE_MS = 800;
export const MAX_NAME_PAUSE_MS = 2000;
export const BITE_MS = 650;
export const DEFAULT_DRAW_MS = 20000;
export const PLAN_SLACK_MS = 250;
export const DRAW_LENGTH_OPTIONS: readonly number[] = [15000, 20000, 30000, 45000];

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