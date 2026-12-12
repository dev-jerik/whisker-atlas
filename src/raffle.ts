export interface GridLayout {
  cols: number;
  rows: number;
  size: number;
}

/**
 * Find a square grid that fits `count` tiles into `width x height`.
 * Returns the layout with the largest possible square tile.
 */
export function layoutGrid(
  count: number,
  width: number,
  height: number,
  gap: number,
  maxSize = Number.POSITIVE_INFINITY,
): GridLayout {
  if (count <= 0 || width <= 0 || height <= 0 || gap < 0) {
    return { cols: 0, rows: 0, size: 0 };
  }

  let best: GridLayout = { cols: 0, rows: 0, size: -1 };

  for (let cols = 1; cols <= count; cols += 1) {
    const rows = Math.ceil(count / cols);
    const usableWidth = width - gap * (cols - 1);
    const usableHeight = height - gap * (rows - 1);
    if (usableWidth <= 0 || usableHeight <= 0) continue;

    const size = Math.floor(
      Math.min(usableWidth / cols, usableHeight / rows, maxSize),
    );
    if (size > best.size) best = { cols, rows, size };
  }

  return best;
}

export function pickIndex(count: number, random: () => number = Math.random): number {
  if (count <= 0) return -1;
  const safeRandom = Math.min(Math.max(random(), 0), 0.999999999);
  return Math.floor(safeRandom * count);
}

/** Trim, collapse spaces, drop blanks and de-duplicate case-insensitively. */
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