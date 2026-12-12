import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CatArt } from "./components/CatArt";
import { Dock } from "./components/Dock";
import { Ticket, type TileLayout } from "./components/Ticket";
import { WinnerCard } from "./components/WinnerCard";
import {
  CAT_HEIGHT,
  CAT_MOVE_MS,
  CAT_WIDTH,
  LAYOUT_GAP,
  clamp,
  DEFAULT_DRAW_MS,
  DRAW_LENGTH_OPTIONS,
  buildCatGrid,
  catGridCell,
  findBestVisitSpot,
  findCatPath,
  firstFreeCell,
  gridIndexAt,
  findSpot,
  layoutIsNavigable,
  nearestFreeCell,
  normalizeNames,
  packTiles,
  pickIndex,
  planDraw,
  overlaps,
  type Area,
  type CatGrid,
  type Rect,
} from "./logic";
import { SAMPLE_NAMES } from "./names";

const STORAGE_KEY="***";
const MAX_NAMES = 200;
const GAP = 18;
const MARGIN = 18;

type Size = { w: number; h: number; dockH: number };
type Point = { x: number; y: number };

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

const DRAW_LENGTH_KEY = "whisker-atlas:draw-length-ms";

function loadDrawLength(): number {
  try {
    const raw = localStorage.getItem(DRAW_LENGTH_KEY);
    const value = Number(raw);
    return DRAW_LENGTH_OPTIONS.includes(value) ? value : DEFAULT_DRAW_MS;
  } catch {
    return DEFAULT_DRAW_MS;
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function pathLength(path: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  }
  return total;
}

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
  const [drawMs, setDrawMs] = useState<number>(loadDrawLength);
  const [tiles, setTiles] = useState<TileLayout[]>([]);
  const [winner, setWinner] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [bitingName, setBitingName] = useState<string | null>(null);
  const [showCard, setShowCard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [size, setSize] = useState<{ w: number; h: number; dockH: number }>({ w: 0, h: 0, dockH: 0 });

  const groundRef = useRef<HTMLElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const catRef = useRef<HTMLDivElement>(null);
  const catPos = useRef<Point>({ x: 0, y: 0 });
  const catPositionedRef = useRef(false);
  const catSize = useRef({ w: 110, h: 92 });
  const busyRef = useRef(false);
  const drawIdRef = useRef(0);
  const catRafRef = useRef(0);
  const catTimerRef = useRef(0);
  const catResolveRef = useRef<((value: boolean) => void) | null>(null);
  const catQueueRef = useRef<Promise<void>>(Promise.resolve());
  const idleHoldRef = useRef(0);

  const scatter = useCallback((list: string[], area: { w: number; h: number; dockH: number }): TileLayout[] => {
    const ground = groundRef.current;
    if (!ground) return [];

    const byName = new Map(
      Array.from(ground.querySelectorAll<HTMLElement>(".ticket")).map((el) => [
        el.dataset.name ?? "",
        el,
      ]),
    );

    const entries = list
      .map((name) => {
        const el = byName.get(name);
        if (!el) return null;
        return { name, w: el.offsetWidth, h: el.offsetHeight };
      })
      .filter((entry): entry is { name: string; w: number; h: number } => entry !== null);
    if (entries.length === 0) return [];

    const tileBounds: Area = {
      minX: MARGIN,
      minY: MARGIN,
      maxX: area.w - MARGIN,
      maxY: area.h - area.dockH - MARGIN,
    };
    const catArea: Area = {
      minX: MARGIN,
      minY: MARGIN,
      maxX: area.w - MARGIN - CAT_WIDTH,
      maxY: area.h - area.dockH - MARGIN - CAT_HEIGHT,
    };

    const placed: Rect[] = [];
    const random: TileLayout[] = [];

    for (const entry of entries) {
      const spotBounds: Area = {
        minX: MARGIN,
        minY: MARGIN,
        maxX: area.w - MARGIN - entry.w,
        maxY: area.h - area.dockH - MARGIN - entry.h,
      };
      const spot = findSpot(entry.w, entry.h, placed, spotBounds, LAYOUT_GAP, Math.random);
      if (!spot.ok) {
        // Free spots ran out: repack on shelves with a gap the cat can use.
        return packTiles(entries, tileBounds, LAYOUT_GAP);
      }

      placed.push({ x: spot.x, y: spot.y, w: entry.w, h: entry.h });
      random.push({ name: entry.name, x: spot.x, y: spot.y, w: entry.w, h: entry.h });
    }

    // Keep the scattered layout only for boards that can actually use it.
    // Larger boards pack into shelves with a gap the cat can use; checking
    // every name on a 162-tile board would be wasted work.
    if (entries.length > 60) return packTiles(entries, tileBounds, LAYOUT_GAP);
    if (layoutIsNavigable(random, catArea, CAT_WIDTH, CAT_HEIGHT)) return random;
    return packTiles(entries, tileBounds, LAYOUT_GAP);
  }, []);

  useLayoutEffect(() => {
    const ground = groundRef.current;
    const dock = dockRef.current;
    if (!ground || !dock) return;

    const update = () => {
      const next = {
        w: ground.clientWidth,
        h: ground.clientHeight,
        dockH: dock.getBoundingClientRect().height || 80,
      };
      // Bail out when the numbers are unchanged: the dock width changes when the
      // button label switches, and re-scattering on that would move the winner
      // under the cat after a draw.
      setSize((prev) =>
        prev.w === next.w && prev.h === next.h && prev.dockH === next.dockH ? prev : next,
      );
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(ground);
    observer.observe(dock);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (size.w <= 0 || size.h <= 0) return;
    if (names.length === 0) {
      setTiles([]);
      return;
    }
    setTiles(scatter(names, size));
  }, [names, size, scatter]);

  useEffect(() => {
    try {
      localStorage.setItem(DRAW_LENGTH_KEY, String(drawMs));
    } catch {
      // Private mode / quota: the draw still works for this session.
    }
  }, [drawMs]);

  const areaFor = useCallback((w: number, h: number): Area => {
    const ground = groundRef.current;
    const dock = dockRef.current;
    if (!ground || !dock) {
      return { minX: MARGIN, minY: MARGIN, maxX: w, maxY: h };
    }
    return {
      minX: MARGIN,
      minY: MARGIN,
      maxX: ground.clientWidth - MARGIN - w,
      maxY: ground.clientHeight - dock.getBoundingClientRect().height - MARGIN - h,
    };
  }, []);

  const freeSpot = useCallback(
    (w: number, h: number): Point | null => {
      const placed: Rect[] = tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h }));
      const spot = findSpot(w, h, placed, areaFor(w, h), GAP, Math.random);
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
    resolve?.(false);
  }, []);

  const moveCat = useCallback(
    (target: Point, opts: { grid?: CatGrid; duration?: number } = {}): Promise<boolean> => {
      const cat = catRef.current;
      if (!cat) return Promise.resolve(false);

      const w = cat.offsetWidth || CAT_WIDTH;
      const h = cat.offsetHeight || CAT_HEIGHT;
      catSize.current = { w, h };

      const bounds = areaFor(w, h);
      const end: Point = {
        x: clamp(target.x, bounds.minX, Math.max(bounds.minX, bounds.maxX)),
        y: clamp(target.y, bounds.minY, Math.max(bounds.minY, bounds.maxY)),
      };
      cat.classList.remove("is-flipped");

      const grid =
        opts.grid ??
        buildCatGrid(
          tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h })),
          bounds,
          w,
          h,
          0,
          catGridCell(w),
        );

      let start = { ...catPos.current };
      const startIndex = gridIndexAt(grid, start.x, start.y);
      if (startIndex < 0 || grid.blocked[startIndex] === 1) {
        // The cat was never placed (or the board changed under it): start the
        // route from the nearest free cell instead of failing the move.
        const fallback = nearestFreeCell(grid, start.x, start.y) ?? firstFreeCell(grid);
        if (!fallback) return Promise.resolve(false);
        start = fallback;
        catPos.current = start;
        cat.style.transform = `translate3d(${start.x}px, ${start.y}px, 0)`;
      }

      let path = findCatPath(grid, start, end);
      if (!path) {
        // Never cut a corner: if the chosen spot is sealed off, walk to the
        // closest free cell instead and let the caller highlight from there.
        const nearest = nearestFreeCell(grid, end.x, end.y);
        if (nearest) path = findCatPath(grid, start, nearest);
      }
      if (!path) return Promise.resolve(false);

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        catPos.current = path[path.length - 1];
        cat.style.transform = `translate3d(${catPos.current.x}px, ${catPos.current.y}px, 0)`;
        return Promise.resolve(true);
      }

      const distance = pathLength(path);
      if (distance === 0) {
        catPos.current = path[path.length - 1];
        cat.style.transform = `translate3d(${catPos.current.x}px, ${catPos.current.y}px, 0)`;
        return Promise.resolve(true);
      }

      const duration = opts.duration ?? Math.min(1600, Math.max(750, distance * 1.2));

      return new Promise<boolean>((resolve) => {
        cancelAnimationFrame(catRafRef.current);
        window.clearTimeout(catTimerRef.current);
        cat.classList.remove("is-walking", "is-jumping");
        cat.classList.add("is-walking");

        const started = performance.now();
        const cumulative = [0];
        for (let i = 1; i < path.length; i += 1) {
          cumulative.push(
            cumulative[i - 1] +
              Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y),
          );
        }
        let settled = false;

        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(catTimerRef.current);
          cat.classList.remove("is-walking", "is-jumping");
          catPos.current = path[path.length - 1];
          cat.style.transform = `translate3d(${catPos.current.x}px, ${catPos.current.y}px, 0)`;
          catResolveRef.current = null;
          resolve(true);
        };

        const step = (now: number) => {
          const t = Math.min(1, (now - started) / duration);
          const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          const travelled = eased * distance;
          // Snap to the free cell the cat is standing on, so the rendered box
          // is always one the matrix verified free (no interpolated overlaps).
          let index = 0;
          while (index < cumulative.length - 2 && cumulative[index + 1] <= travelled) {
            index += 1;
          }
          catPos.current = path[index];
          cat.style.transform = `translate3d(${catPos.current.x}px, ${catPos.current.y}px, 0)`;

          if (t < 1) {
            catRafRef.current = requestAnimationFrame(step);
          } else {
            cancelAnimationFrame(catRafRef.current);
            finish();
          }
        };

        catResolveRef.current = resolve;
        catRafRef.current = requestAnimationFrame(step);
        // Safety net: if the browser throttles frames (hidden/background tab),
        // still finish the move on time so a draw cannot hang.
        catTimerRef.current = window.setTimeout(finish, duration + 150);
      });
    },
    [tiles, areaFor],
  );

  // Serialize cat moves so an idle wander can never interrupt or cancel a draw.
  const runCatMove = useCallback(
    (target: Point, opts?: { grid?: CatGrid; duration?: number }) => {
      const run = catQueueRef.current.then(() => moveCat(target, opts));
      catQueueRef.current = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    [moveCat],
  );

  // Keep the cat in a free cell when the board changes, and pick the largest
  // cat size that can still reach every name through the gaps.
  useLayoutEffect(() => {
    if (tiles.length === 0 || size.w <= 0) return;
    const cat = catRef.current;
    if (!cat) return;

    const scale = tiles[0]?.scale ?? 1;
    const w = CAT_WIDTH * scale;
    const h = CAT_HEIGHT * scale;
    cat.style.width = `${w}px`;
    cat.style.height = `${h}px`;
    catSize.current = { w, h };

    const grid = buildCatGrid(
      tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h })),
      areaFor(w, h),
      w,
      h,
      0,
      catGridCell(w),
    );

    const target = catPositionedRef.current
      ? nearestFreeCell(grid, catPos.current.x, catPos.current.y) ?? firstFreeCell(grid)
      : firstFreeCell(grid);
    if (!target) return;

    if (!catPositionedRef.current) {
      catPos.current = target;
      cat.style.transform = `translate3d(${target.x}px, ${target.y}px, 0)`;
      catPositionedRef.current = true;
      return;
    }

    const onScreen =
      catPos.current.x >= 0 &&
      catPos.current.y >= 0 &&
      catPos.current.x < size.w &&
      catPos.current.y < size.h;

    if (onScreen) {
      void runCatMove(target, { duration: 900 });
    } else {
      catPos.current = target;
      cat.style.transform = `translate3d(${target.x}px, ${target.y}px, 0)`;
    }
  }, [tiles, size, areaFor, runCatMove]);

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

  const draw = useCallback(async () => {
    if (busyRef.current || names.length === 0) return;

    const cat = catRef.current;
    const catW = cat?.offsetWidth || CAT_WIDTH;
    const catH = cat?.offsetHeight || CAT_HEIGHT;
    catSize.current = { w: catW, h: catH };

    // Build the occupancy matrix once for this draw. Every ticket blocks the
    // cells its body (plus the cat's box) covers, so no path can cross a name.
    const grid = buildCatGrid(
      tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h })),
      areaFor(catW, catH),
      catW,
      catH,
      0,
      catGridCell(catW),
    );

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

    // Plan a random subset that fits the selected draw time, with the winner last.
    const plan = planDraw(names, winnerName, drawMs);

    for (const stop of plan.tour) {
      if (id !== drawIdRef.current) return;

      const tile = tiles.find((t) => t.name === stop.name);
      if (!tile) continue;

      // Walk to the nearest free cell beside the name, then pause there.
      const spot = findBestVisitSpot(grid, {
        x: tile.x,
        y: tile.y,
        w: tile.w,
        h: tile.h,
      });
      if (!spot) continue;

      const moved = await runCatMove(spot, { grid, duration: CAT_MOVE_MS });
      if (!moved) continue;

      if (id !== drawIdRef.current) return;
      // Pause on the name so the stop reads as a visit, not a fly-by.
      setHighlighted(stop.name);
      // Reuse the planned pause so the draw stays within the time budget.
      await sleep(stop.pauseMs);
    }

    if (id !== drawIdRef.current) return;

    // Bite the winner, then move the cat to a front spot for the reveal.
    cat?.classList.remove("is-flipped");
    setBitingName(winnerName);
    await sleep(650);
    if (id !== drawIdRef.current) return;

    setBitingName(null);
    setHighlighted(null);
    setWinner(winnerName);
    setShowCard(true);
    confetti();
    idleHoldRef.current = Number.POSITIVE_INFINITY;
    busyRef.current = false;
    setBusy(false);
  }, [names, tiles, confetti, drawMs]);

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
      cat.style.width = "110px";
      cat.style.height = "92px";
      cat.classList.remove("is-flipped");
    }
    catSize.current = { w: 110, h: 92 };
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
      <main id="ground" ref={groundRef} aria-label="Raffle tickets scattered on the ground">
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
      </main>

      {showCard && winner && <WinnerCard name={winner} showCat />}
      <Dock
        count={names.length}
        busy={busy}
        drawMs={drawMs}
        onAdd={addName}
        onDraw={() => void draw()}
        onDrawLengthChange={setDrawMs}
        onReset={reset}
        dockRef={dockRef}
      />
    </>
  );
}