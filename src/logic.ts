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
  isValid?: (x: number, y: number) => boolean,
): { x: number; y: number; ok: boolean } {
  if (w <= 0 || h <= 0) return { x: area.minX, y: area.minY, ok: false };
  if (area.maxX < area.minX || area.maxY < area.minY) {
    return { x: area.minX, y: area.minY, ok: false };
  }

  const test = (x: number, y: number) => {
    const candidate: Rect = { x, y, w, h };
    if (placed.some((p) => overlaps(candidate, p, gap))) return null;
    if (isValid && !isValid(x, y)) return null;
    return { x, y, ok: true };
  };

  for (let i = 0; i < 200; i += 1) {
    const x = area.minX + random() * Math.max(0, area.maxX - area.minX);
    const y = area.minY + random() * Math.max(0, area.maxY - area.minY);
    const spot = test(x, y);
    if (spot) return spot;
  }

  const step = 8;
  // Cap the grid scan: on a world that is too small for the names, 200 random
  // misses usually mean there is no fit, and scanning the whole area per ticket
  // would freeze the tab.
  const maxGridChecks = 3000;
  let checks = 0;
  for (let y = area.minY; y <= area.maxY && checks < maxGridChecks; y += step) {
    for (let x = area.minX; x <= area.maxX && checks < maxGridChecks; x += step) {
      checks += 1;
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