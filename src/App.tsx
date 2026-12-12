import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CatArt } from "./components/CatArt";
import { Dock } from "./components/Dock";
import { Ticket, type TileLayout } from "./components/Ticket";
import { WinnerCard } from "./components/WinnerCard";
import {
  CAT_HEIGHT,
  CAT_WIDTH,
  TILE_GAP,
  WORLD_MARGIN,
  buildBlockedGrid,
  findCatTarget,
  findPath,
  smoothPath,
  type Point,
  type WorldSize,
} from "./map";
import {
  clamp,
  findSpot,
  normalizeNames,
  pickIndex,
  overlaps,
  type Area,
  type Rect,
} from "./logic";
import { SAMPLE_NAMES } from "./names";

const STORAGE_KEY="***";
const MAX_NAMES = 500;
const DRAW_CARD_LINGER = 650;
const VISIT_MIN_MS = 800;
const VISIT_MAX_MS = 2000;
const CAT_SPEED = 300;

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function tightenLayout(
  layouts: TileLayout[],
  bbox: BBox,
): { layouts: TileLayout[]; world: WorldSize } {
  const shiftX = WORLD_MARGIN - bbox.minX;
  const shiftY = WORLD_MARGIN - bbox.minY;
  return {
    layouts: layouts.map((tile) => ({ ...tile, x: tile.x + shiftX, y: tile.y + shiftY })),
    world: {
      w: Math.max(1, Math.ceil(bbox.maxX - bbox.minX + WORLD_MARGIN * 2)),
      h: Math.max(1, Math.ceil(bbox.maxY - bbox.minY + WORLD_MARGIN * 2)),
    },
  };
}

function loadNames(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return SAMPLE_NAMES.slice();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return SAMPLE_NAMES.slice();
    const stored = normalizeNames(parsed.filter((x): x is string => typeof x === "string"));
    return stored.length > 0 ? stored.slice(0, MAX_NAMES) : SAMPLE_NAMES.slice();
  } catch {
    return SAMPLE_NAMES.slice();
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function confetti(): void {
  const colors = ["#ffb020", "#ffe9a8", "#ff7b93", "#7cc6ff", "#b6ffcf"];
  for (let i = 0; i < 44; i += 1) {
    const piece = document.createElement("span");
    piece.className = "confetti";
    piece.style.left = `${50 + (Math.random() - 0.5) * 30}%`;
    piece.style.background = colors[i % colors.length];
    piece.style.setProperty("--dx", `${(Math.random() - 0.5) * 260}px`);
    piece.style.setProperty("--dy", `${80 + Math.random() * 220}px`);
    piece.style.setProperty("--rot", `${Math.random() * 720 - 360}deg`);
    piece.style.animationDelay = `${Math.random() * 0.12}s`;
    document.body.appendChild(piece);
    piece.addEventListener("animationend", () => piece.remove(), { once: true });
  }
}

export default function App() {
  const [names, setNames] = useState<string[]>(loadNames);
  const [tiles, setTiles] = useState<TileLayout[]>([]);
  const [world, setWorld] = useState<WorldSize>({ w: 0, h: 0 });
  const [winner, setWinner] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [bitingName, setBitingName] = useState<string | null>(null);
  const [showCard, setShowCard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drawSeconds, setDrawSeconds] = useState(30);
  const [groundBottom, setGroundBottom] = useState(0);

  const obstacles = useMemo(
    () => tiles.map((tile) => ({ x: tile.x, y: tile.y, w: tile.w, h: tile.h })),
    [tiles],
  );
  const blockedGrid = useMemo(
    () => buildBlockedGrid(obstacles, world, CAT_WIDTH, CAT_HEIGHT, TILE_GAP),
    [obstacles, world],
  );

  const dockRef = useRef<HTMLDivElement>(null);
  const groundRef = useRef<HTMLElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const catRef = useRef<HTMLDivElement>(null);
  const catPos = useRef<Point>({ x: 0, y: 0 });
  const catSize = useRef({ w: CAT_WIDTH, h: CAT_HEIGHT });
  const busyRef = useRef(false);
  const drawIdRef = useRef(0);
  const catRafRef = useRef(0);
  const catTimerRef = useRef(0);
  const catResolveRef = useRef<(() => void) | null>(null);
  const catQueueRef = useRef<Promise<void>>(Promise.resolve());
  const idleHoldRef = useRef(0);

  const planScatter = useCallback(
    (list: string[], world: WorldSize): {
      layouts: TileLayout[];
      ok: boolean;
      bbox: BBox | null;
    } => {
      const worldEl = worldRef.current;
      if (!worldEl) return { layouts: [], ok: false, bbox: null };

      const byName = new Map(
        Array.from(worldEl.querySelectorAll<HTMLElement>(".ticket")).map((el) => [
          el.dataset.name ?? "",
          el,
        ]),
      );

      // Skip worlds that are too small for the tickets and the cat stands they
      // need. Without this, the placer scans a dense tiny world ticket by ticket
      // and the tab freezes while the caller could just try a bigger world.
      let ticketArea = 0;
      for (const name of list) {
        const el = byName.get(name);
        if (!el) continue;
        ticketArea += el.offsetWidth * el.offsetHeight;
      }
      const catFootprint = list.length * CAT_WIDTH * (CAT_HEIGHT + TILE_GAP + 13);
      if (world.w * world.h < (ticketArea + catFootprint) * 1.5) {
        return { layouts: [], ok: false, bbox: null };
      }

      // Measure each name's text inside its ticket once. Visits target the
      // text and the cat stands above it, so clearance is checked around that
      // exact box rather than the whole ticket.
      const textMetrics = new Map<string, { cx: number; top: number }>();
      for (const name of list) {
        const el = byName.get(name);
        if (!el) continue;
        const ticketRect = el.getBoundingClientRect();
        const textEl = el.querySelector<HTMLElement>(".ticket__text");
        const textRect = textEl?.getBoundingClientRect();
        textMetrics.set(name, {
          cx: textRect ? textRect.left - ticketRect.left + textRect.width / 2 : el.offsetWidth / 2,
          top: textRect ? textRect.top - ticketRect.top : 13,
        });
      }

      const attempt = (order: string[]): {
        layouts: TileLayout[];
        ok: boolean;
        placedAll: boolean;
        bbox: BBox;
      } => {
        const placed: Rect[] = [];
        const catBoxes: Rect[] = [];
        const out: TileLayout[] = [];
        let placedAll = true;

        for (const name of order) {
          const el = byName.get(name);
          if (!el) continue;

          const w = el.offsetWidth;
          const h = el.offsetHeight;
          const metrics = textMetrics.get(name);
          if (!metrics) {
            placedAll = false;
            continue;
          }

          // Keep room for the cat above each ticket. Without this, names near
          // the top edge make the usual "above the name" target invalid and
          // the cat falls back to a side spot at the name's centre (what used
          // to look like the cat standing on the ticket).
          const catClearance = CAT_HEIGHT + TILE_GAP;
          const bounds: Area = {
            minX: WORLD_MARGIN + CAT_WIDTH / 2 + TILE_GAP,
            minY: WORLD_MARGIN + catClearance,
            maxX: world.w - WORLD_MARGIN - w / 2 - CAT_WIDTH / 2,
            maxY: world.h - WORLD_MARGIN - h,
          };

          const catBox = (x: number, y: number): Rect => ({
            x: x + metrics.cx - CAT_WIDTH / 2,
            y: y + metrics.top - TILE_GAP - CAT_HEIGHT,
            w: CAT_WIDTH,
            h: CAT_HEIGHT,
          });

          const spot = findSpot(
            w,
            h,
            placed,
            bounds,
            TILE_GAP,
            Math.random,
            (x, y) => {
              const ticket: Rect = { x, y, w, h };
              // Don't take another name's cat stand (it needs the same 18px clearance).
              if (catBoxes.some((box) => overlaps(ticket, box, TILE_GAP))) return false;
              const box = catBox(x, y);
              if (
                box.x < WORLD_MARGIN ||
                box.y < WORLD_MARGIN ||
                box.x + CAT_WIDTH > world.w - WORLD_MARGIN ||
                box.y + CAT_HEIGHT > world.h - WORLD_MARGIN
              ) {
                return false;
              }
              // And keep this name's own cat stand clear of existing tickets.
              return !placed.some((other) => overlaps(box, other, TILE_GAP));
            },
          );

          if (!spot.ok) placedAll = false;
          const x = spot.ok ? spot.x : bounds.minX;
          const y = spot.ok ? spot.y : bounds.minY;

          placed.push({ x, y, w, h });
          catBoxes.push(catBox(x, y));
          out.push({ name, x, y, w, h });
        }

        // The tight ground is the content plus a margin: every ticket and the cat
        // stand above it. This removes empty space from the map.
        const bbox = out.reduce<BBox>((acc, tile) => {
          const metrics = textMetrics.get(tile.name);
          if (!metrics) return acc;
          const box: Rect = {
            x: tile.x + metrics.cx - CAT_WIDTH / 2,
            y: tile.y + metrics.top - TILE_GAP - CAT_HEIGHT,
            w: CAT_WIDTH,
            h: CAT_HEIGHT,
          };
          return {
            minX: Math.min(acc.minX, tile.x, box.x),
            minY: Math.min(acc.minY, tile.y, box.y),
            maxX: Math.max(acc.maxX, tile.x + tile.w, box.x + box.w),
            maxY: Math.max(acc.maxY, tile.y + tile.h, box.y + box.h),
          };
        }, { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

        return { layouts: out, ok: placedAll, placedAll, bbox };
      };

      let best = attempt(list);
      let tries = 0;
      // Large lists get fewer retries: a dense small world is not fixable by
      // reshuffling, and the caller should move on to a bigger world.
      const maxTries = list.length > 300 ? 2 : list.length > 150 ? 4 : 30;
      while (!best.ok && best.placedAll && tries < maxTries) {
        // Reshuffle the placement order; a ticket placed early can claim the
        // open space a later name would have used.
        const shuffled = [...list];
        for (let i = shuffled.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        best = attempt(shuffled);
        tries += 1;
      }

      // For small lists, a few more shuffles can find a tighter cluster of
      // names, which keeps the ground compact without changing its size.
      if (best.ok && list.length <= 80) {
        const area = (bbox: BBox) =>
          Math.max(0, bbox.maxX - bbox.minX) * Math.max(0, bbox.maxY - bbox.minY);
        let tightest = best;
        for (let i = 0; i < 8; i += 1) {
          const shuffled = [...list];
          for (let j = shuffled.length - 1; j > 0; j -= 1) {
            const k = Math.floor(Math.random() * (j + 1));
            [shuffled[j], shuffled[k]] = [shuffled[k], shuffled[j]];
          }
          const candidate = attempt(shuffled);
          if (candidate.ok && area(candidate.bbox) < area(tightest.bbox)) {
            tightest = candidate;
          }
        }
        best = tightest;
      }

      return { layouts: best.layouts, ok: best.ok, bbox: best.bbox };
    },
    [],
  );

  useLayoutEffect(() => {
    if (names.length === 0) {
      setTiles([]);
      setWorld({ w: 0, h: 0 });
      return;
    }
    const ground = groundRef.current;
    if (!ground) return;

    const baseW = Math.max(320, ground.clientWidth);
    const baseH = Math.max(240, groundBottom || ground.clientHeight);
    // Start small and grow: the ground should be as small as the names allow,
    // not the full viewport. The aspect follows the ground so the scatter keeps
    // its natural shape, and the final layout is cropped to its content.
    // Large lists get a ground-sized start instead: trying tiny worlds first
    // wastes time re-scanning a dense map before reaching the size that fits.
    const sizes: WorldSize[] = [];
    if (names.length > 150) {
      let w = baseW;
      let h = baseH;
      for (let i = 0; i < 8; i += 1) {
        sizes.push({ w, h });
        w = Math.round(w * 1.5);
        h = Math.round(h * 1.5);
      }
    } else {
      const aspect = baseW / baseH;
      let startW = 320;
      let startH = startW / aspect;
      if (startH < 240) {
        startH = 240;
        startW = startH * aspect;
      }
      let w = startW;
      let h = startH;
      for (let i = 0; i < 28; i += 1) {
        sizes.push({ w: Math.max(320, Math.round(w)), h: Math.max(240, Math.round(h)) });
        w *= 1.2;
        h *= 1.2;
      }
    }

    let fallback: { layouts: TileLayout[]; ok: boolean; bbox: BBox | null } | null = null;
    // A wider world can sometimes pack the names into a smaller bounding box
    // than a tighter one (more rows, less spread), so look a few sizes ahead
    // and keep the layout with the smallest content box. Large lists only use
    // the first valid size: extra passes cost too much at that density.
    const lookahead = names.length > 150 ? 1 : 3;
    let okIndex = -1;
    let bestChoice: { layouts: TileLayout[]; bbox: BBox; world: WorldSize; area: number } | null = null;
    for (let i = 0; i < sizes.length; i += 1) {
      const result = planScatter(names, sizes[i]);
      fallback = result;
      if (result.ok && result.bbox) {
        const tightened = tightenLayout(result.layouts, result.bbox);
        const area =
          Math.max(0, result.bbox.maxX - result.bbox.minX) *
          Math.max(0, result.bbox.maxY - result.bbox.minY);
        if (!bestChoice || area < bestChoice.area) {
          bestChoice = { layouts: tightened.layouts, bbox: result.bbox, world: tightened.world, area };
        }
        if (i >= okIndex + lookahead) break;
        okIndex = i;
      }
    }
    if (bestChoice) {
      setTiles(bestChoice.layouts);
      setWorld(bestChoice.world);
    } else if (fallback) {
      const last = sizes[sizes.length - 1];
      setWorld(last);
      setTiles(fallback.layouts);
    }
  }, [names, planScatter, groundBottom]);

  useLayoutEffect(() => {
    const ground = groundRef.current;
    const dock = dockRef.current;
    if (!ground || !dock) return;
    const update = () => {
      const top = dock.getBoundingClientRect().top;
      ground.style.bottom = `${window.innerHeight - top}px`;
      setGroundBottom(top);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(dock);
    return () => observer.disconnect();
  }, []);

  const areaFor = useCallback(
    (w: number, h: number): Area => ({
      minX: WORLD_MARGIN,
      minY: WORLD_MARGIN,
      maxX: world.w - WORLD_MARGIN - w,
      maxY: world.h - WORLD_MARGIN - h,
    }),
    [world],
  );

  const freeSpot = useCallback(
    (w: number, h: number): Point | null => {
      const placed: Rect[] = tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h }));
      const spot = findSpot(w, h, placed, areaFor(w, h), TILE_GAP, Math.random);
      return spot.ok ? { x: spot.x, y: spot.y } : null;
    },
    [tiles, areaFor],
  );

  const cancelCat = useCallback(() => {
    cancelAnimationFrame(catRafRef.current);
    window.clearTimeout(catTimerRef.current);
    catRef.current?.classList.remove("is-walking", "is-jumping");
    const resolve = catResolveRef.current;
    catResolveRef.current = null;
    resolve?.();
  }, []);

  const moveCat = useCallback((target: Point): Promise<void> => {
    const cat = catRef.current;
    if (!cat) return Promise.resolve();

    const w = cat.offsetWidth || CAT_WIDTH;
    const h = cat.offsetHeight || CAT_HEIGHT;
    catSize.current = { w, h };

    const startCenter: Point = {
      x: catPos.current.x + w / 2,
      y: catPos.current.y + h / 2,
    };
    const bounds = {
      minX: WORLD_MARGIN + w / 2,
      minY: WORLD_MARGIN + h / 2,
      maxX: world.w - WORLD_MARGIN - w / 2,
      maxY: world.h - WORLD_MARGIN - h / 2,
    };
    const end: Point = {
      x: clamp(target.x, bounds.minX, Math.max(bounds.minX, bounds.maxX)),
      y: clamp(target.y, bounds.minY, Math.max(bounds.minY, bounds.maxY)),
    };

    cat.classList.remove("is-flipped");

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      catPos.current = { x: end.x - w / 2, y: end.y - h / 2 };
      cat.style.transform = `translate3d(${catPos.current.x}px, ${catPos.current.y}px, 0)`;
      return Promise.resolve();
    }

    const path = findPath(startCenter, end, blockedGrid) ?? [startCenter, end];
    path[0] = { ...startCenter };
    path[path.length - 1] = { ...end };
    const smoothedPath = smoothPath(
      path,
      obstacles,
      w,
      h,
      TILE_GAP,
    );
    const route = smoothedPath.length > 1 ? smoothedPath : path;

    let distance = 0;
    for (let i = 1; i < route.length; i += 1) {
      distance += Math.hypot(route[i].x - route[i - 1].x, route[i].y - route[i - 1].y);
    }

    const place = (center: Point) => {
      catPos.current = { x: center.x - w / 2, y: center.y - h / 2 };
      cat.style.transform = `translate3d(${catPos.current.x}px, ${catPos.current.y}px, 0)`;
    };

    if (distance < 1) {
      place(end);
      return Promise.resolve();
    }

    const duration = Math.min(9000, Math.max(700, distance / CAT_SPEED));

    return new Promise<void>((resolve) => {
      cancelAnimationFrame(catRafRef.current);
      window.clearTimeout(catTimerRef.current);
      cat.classList.remove("is-walking", "is-jumping");
      cat.classList.add("is-walking");

      const started = performance.now();
      let settled = false;

      const pointAt = (traveled: number): Point => {
        let remaining = traveled;
        for (let i = 1; i < route.length; i += 1) {
          const a = route[i - 1];
          const b = route[i];
          const length = Math.hypot(b.x - a.x, b.y - a.y);
          if (remaining <= length || i === route.length - 1) {
            const t = length === 0 ? 0 : Math.min(1, remaining / length);
            return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
          }
          remaining -= length;
        }
        return route[route.length - 1];
      };

      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(catTimerRef.current);
        cat.classList.remove("is-walking", "is-jumping");
        place(end);
        catResolveRef.current = null;
        resolve();
      };

      const step = (now: number) => {
        const t = Math.min(1, (now - started) / duration);
        const pos = pointAt(distance * t);
        place(pos);

        if (t < 1) {
          catRafRef.current = requestAnimationFrame(step);
        } else {
          cancelAnimationFrame(catRafRef.current);
          finish();
        }
      };

      catResolveRef.current = resolve;
      catRafRef.current = requestAnimationFrame(step);
      // Safety net: if the browser throttles frames, still finish the move.
      catTimerRef.current = window.setTimeout(finish, duration + 150);
    });
  }, [blockedGrid, world, obstacles]);

  // Serialize cat moves so an idle wander can never interrupt or cancel a draw.
  const runCatMove = useCallback(
    (target: Point) => {
      const run = catQueueRef.current.then(() => moveCat(target));
      catQueueRef.current = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    [moveCat],
  );

  // Keep the cat out of the way of a fresh layout, but never snap it during a draw.
  useLayoutEffect(() => {
    if (tiles.length === 0 || world.w <= 0) return;
    const cat = catRef.current;
    if (!cat) return;

    const w = cat.offsetWidth || CAT_WIDTH;
    const h = cat.offsetHeight || CAT_HEIGHT;
    catSize.current = { w, h };

    const point = freeSpot(w, h);
    if (!point) return;

    catPos.current = point;
    cat.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
  }, [tiles, world, freeSpot]);

  // Idle wandering: calm and occasional.
  useEffect(() => {
    let timer = 0;

    const tick = () => {
      if (Date.now() < idleHoldRef.current) {
        timer = window.setTimeout(tick, 1000);
        return;
      }
      if (!busyRef.current) {
        const cat = catRef.current;
        if (cat) {
          const w = cat.offsetWidth || CAT_WIDTH;
          const h = cat.offsetHeight || CAT_HEIGHT;
          const spot = freeSpot(w, h);
          if (spot) {
            void runCatMove(spot);
          }
        }
      }
      timer = window.setTimeout(tick, 14000 + Math.random() * 12000);
    };

    timer = window.setTimeout(tick, 14000 + Math.random() * 8000);
    return () => window.clearTimeout(timer);
  }, [freeSpot, runCatMove]);

  // Keep the map centered on the cat, with a little smoothing so panning feels
  // attached to the cat instead of lagging behind it.
  useEffect(() => {
    const worldEl = worldRef.current;
    if (!worldEl) return;

    let frame = 0;
    let last = performance.now();
    let cameraX = 0;
    let cameraY = 0;
    let initialized = false;

    const loop = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      const cat = catRef.current;

      if (cat) {
        const w = cat.offsetWidth || CAT_WIDTH;
        const h = cat.offsetHeight || CAT_HEIGHT;
        const ground = groundRef.current;
        const viewportW = ground?.clientWidth || window.innerWidth;
        const viewportH = ground?.clientHeight || window.innerHeight;
        const focusX = viewportW / 2;
        const focusY = viewportH * 0.44;
        const centerX = catPos.current.x + w / 2;
        const centerY = catPos.current.y + h / 2;

        let desiredX = focusX - centerX;
        let desiredY = focusY - centerY;

        if (world.w > viewportW) desiredX = clamp(desiredX, viewportW - world.w, 0);
        else desiredX = (viewportW - world.w) / 2;

        if (world.h > viewportH) desiredY = clamp(desiredY, viewportH - world.h, 0);
        else desiredY = (viewportH - world.h) / 2;

        if (!initialized) {
          cameraX = desiredX;
          cameraY = desiredY;
          initialized = true;
        } else {
          const k = 1 - Math.pow(0.001, dt / 1000);
          cameraX += (desiredX - cameraX) * k;
          cameraY += (desiredY - cameraY) * k;
        }

        worldEl.style.transform = `translate3d(${cameraX}px, ${cameraY}px, 0)`;
      }

      frame = requestAnimationFrame(loop);
    };

    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [world]);

  const draw = useCallback(async () => {
    if (busyRef.current || names.length === 0) return;

    const cat = catRef.current;
    if (cat) catSize.current = { w: cat.offsetWidth || 160, h: cat.offsetHeight || 160 };

    const id = ++drawIdRef.current;
    busyRef.current = true;
    setBusy(true);
    setWinner(null);
    setShowCard(false);
    setHighlighted(null);
    setBitingName(null);
    idleHoldRef.current = 0;

    const winnerName = names[pickIndex(names.length)];
    const winnerTile = tiles.find((t) => t.name === winnerName) ?? tiles[0];

    if (!winnerTile) {
      busyRef.current = false;
      setBusy(false);
      return;
    }

    // Visit as many names as the timer allows, with the winner last.
    const obstacles = tiles.map((tile) => ({
      x: tile.x,
      y: tile.y,
      w: tile.w,
      h: tile.h,
    }));
    const catW = cat?.offsetWidth || CAT_WIDTH;
    const catH = cat?.offsetHeight || CAT_HEIGHT;
    catSize.current = { w: catW, h: catH };

    const deadline = performance.now() + drawSeconds * 1000;
    const pool = names.filter((n) => n !== winnerName);
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const tour = pool.concat(winnerName);
    let lastVisited: string | null = null;

    for (const name of tour) {
      if (id !== drawIdRef.current) return;
      if (performance.now() >= deadline) break;

      const tile = tiles.find((t) => t.name === name);
      if (!tile) continue;

      const ticketEl = worldRef.current
        ? Array.from(worldRef.current.querySelectorAll<HTMLElement>(".ticket")).find(
            (el) => el.dataset.name === name,
          )
        : undefined;
      const textEl = ticketEl?.querySelector<HTMLElement>(".ticket__text");
      // Use the text's actual screen box relative to the ticket. offsetLeft/Top
      // are measured from the ticket's padding box, which would put the visit
      // target 10-15px above the visible name because of the ticket's padding.
      const targetRect = textEl && ticketEl
        ? (() => {
            const ticketRect = ticketEl.getBoundingClientRect();
            const textRect = textEl.getBoundingClientRect();
            return {
              x: tile.x + (textRect.left - ticketRect.left),
              y: tile.y + (textRect.top - ticketRect.top),
              w: textRect.width,
              h: textRect.height,
            };
          })()
        : tile;
      // The ticket itself is an obstacle for every other name, but the cat
      // stands above this name's text, only a few px above the ticket's top
      // border. Leave the visited ticket out of its own target check, otherwise
      // the ideal "above the name" spot is rejected and the cat falls back to a
      // random ring position (often below or beside the name).
      const visitObstacles = obstacles.filter(
        (o) => !(o.x === tile.x && o.y === tile.y && o.w === tile.w && o.h === tile.h),
      );
      const target = findCatTarget(targetRect, visitObstacles, catW, catH, world, "top");
      if (!target) continue;

      await runCatMove(target);

      if (id !== drawIdRef.current) return;
      if (performance.now() >= deadline) break;

      setHighlighted(name);
      lastVisited = name;
      const thinkTime = VISIT_MIN_MS + Math.random() * (VISIT_MAX_MS - VISIT_MIN_MS);
      await sleep(Math.min(thinkTime, Math.max(0, deadline - performance.now())));
    }

    if (id !== drawIdRef.current) return;

    if (lastVisited !== winnerName) {
      const winnerTarget = findCatTarget(winnerTile, obstacles, catW, catH, world, "left");
      if (winnerTarget) await runCatMove(winnerTarget);
      if (id !== drawIdRef.current) return;
    }

    // Bite the winner, then reveal the card.
    cat?.classList.remove("is-flipped");
    setBitingName(winnerName);
    await sleep(DRAW_CARD_LINGER);
    if (id !== drawIdRef.current) return;

    setBitingName(null);
    setHighlighted(null);
    setWinner(winnerName);
    setShowCard(true);
    confetti();
    idleHoldRef.current = Number.POSITIVE_INFINITY;
    busyRef.current = false;
    setBusy(false);
  }, [names, tiles, world, confetti, drawSeconds]);

  const addName = useCallback(
    (raw: string): boolean => {
      const name = raw.replace(/\s+/g, " ").trim().slice(0, 40);
      if (!name) return false;

      const duplicate = names.some(
        (existing) => existing.toLocaleLowerCase() === name.toLocaleLowerCase(),
      );

      if (duplicate || names.length >= MAX_NAMES) {
        const input = document.getElementById("nameInput") as HTMLInputElement | null;
        if (input) {
          input.classList.remove("is-shake");
          void input.offsetWidth;
          input.classList.add("is-shake");
          input.focus();
        }
        return false;
      }

      const next = [...names, name];
      setNames(next);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Private mode / quota: the raffle still works for this session.
      }
      return true;
    },
    [names],
  );

  const reset = useCallback(() => {
    drawIdRef.current += 1;
    busyRef.current = false;
    setBusy(false);
    cancelCat();
    const cat = catRef.current;
    if (cat) {
      cat.style.width = "84px";
      cat.style.height = "70px";
      cat.classList.remove("is-flipped");
    }
    catSize.current = { w: CAT_WIDTH, h: CAT_HEIGHT };
    setWinner(null);
    setShowCard(false);
    setHighlighted(null);
    setBitingName(null);
    idleHoldRef.current = 0;
    setNames(SAMPLE_NAMES.slice());
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }, [cancelCat]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== " " && event.key !== "Enter") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, button, textarea, select")) return;
      event.preventDefault();
      void draw();
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [draw]);

  useEffect(
    () => () => {
      drawIdRef.current += 1;
      cancelCat();
    },
    [cancelCat],
  );

  const layoutByName = new Map(tiles.map((tile) => [tile.name, tile]));

  return (
    <>
      <main
        id="ground"
        ref={groundRef}
        aria-label="Names scattered across a map"
      >
        <div
          ref={worldRef}
          className="world"
          style={{ width: world.w, height: world.h }}
        >
          {names.map((name) => (
            <Ticket
              key={name}
              name={name}
              layout={layoutByName.get(name) ?? null}
              isWinner={winner === name}
              isHighlighted={highlighted === name}
              isBiting={bitingName === name}
            />
          ))}
          <div
            ref={catRef}
            className={`cat${showCard ? " is-hidden" : ""}${bitingName ? " is-biting" : ""}`}
          >
            <CatArt />
          </div>
        </div>
      </main>

      {showCard && winner && <WinnerCard name={winner} showCat />}
      <Dock
        count={names.length}
        busy={busy}
        drawSeconds={drawSeconds}
        onDrawSecondsChange={setDrawSeconds}
        onAdd={addName}
        onDraw={() => void draw()}
        onReset={reset}
        dockRef={dockRef}
      />
    </>
  );
}