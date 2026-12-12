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
  buildObstacles,
  findContinuousPath,
  hoverSpotAbove,
  isFree,
  normalizeNames,
  randomFreePoint,
  scatterRandom,
  pickIndex,
  planDraw,
  type Area,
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

    const tileArea: Area = {
      minX: MARGIN,
      minY: MARGIN,
      maxX: area.w - MARGIN,
      maxY: area.h - area.dockH - MARGIN,
    };

    // Always random scatter; if the board is full, scatterRandom scales the
    // whole layout down instead of stacking names into shelves/rows.
    return scatterRandom(entries, tileArea, LAYOUT_GAP, Math.random);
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

  const cancelCat = useCallback(() => {
    cancelAnimationFrame(catRafRef.current);
    window.clearTimeout(catTimerRef.current);
    catRef.current?.classList.remove("is-walking", "is-jumping");
    const resolve = catResolveRef.current;
    catResolveRef.current = null;
    resolve?.(false);
  }, []);

  const moveCatPath = useCallback(
    (path: readonly Point[], opts: { duration?: number } = {}): Promise<boolean> => {
      const cat = catRef.current;
      if (!cat || path.length === 0) return Promise.resolve(false);

      const w = cat.offsetWidth || CAT_WIDTH;
      const h = cat.offsetHeight || CAT_HEIGHT;
      catSize.current = { w, h };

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
            cumulative[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y),
          );
        }
        let settled = false;

        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(catTimerRef.current);
          catPos.current = path[path.length - 1];
          cat.style.transform = `translate3d(${catPos.current.x}px, ${catPos.current.y}px, 0)`;
          catResolveRef.current = null;
          resolve(true);
        };

        const step = (now: number) => {
          const t = Math.min(1, (now - started) / duration);
          const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          const travelled = eased * distance;
          let index = 0;
          while (index < cumulative.length - 2 && cumulative[index + 1] <= travelled) index += 1;
          const segStart = path[index];
          const segEnd = path[Math.min(index + 1, path.length - 1)];
          const segLength = cumulative[index + 1] - cumulative[index];
          const local = segLength > 0 ? (travelled - cumulative[index]) / segLength : 0;
          catPos.current = {
            x: segStart.x + (segEnd.x - segStart.x) * local,
            y: segStart.y + (segEnd.y - segStart.y) * local,
          };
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
    [],
  );

  // Serialize cat moves so an idle wander can never interrupt or cancel a draw.
  const runCatMovePath = useCallback(
    (path: readonly Point[], opts?: { duration?: number }) => {
      const run = catQueueRef.current.then(() => moveCatPath(path, opts));
      catQueueRef.current = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    [moveCatPath],
  );

  // Move to a point with continuous pathfinding. The draw passes the obstacles
  // and area it already built so every stop reuses one matrix.
  const moveToSpot = useCallback(
    (
      target: Point,
      opts: { obstacles?: Rect[]; area?: Area; duration?: number } = {},
    ): Promise<boolean> => {
      const cat = catRef.current;
      if (!cat) return Promise.resolve(false);

      const w = cat.offsetWidth || CAT_WIDTH;
      const h = cat.offsetHeight || CAT_HEIGHT;
      catSize.current = { w, h };
      const area = opts.area ?? areaFor(w, h);
      const obstacles = opts.obstacles ?? buildObstacles(tiles, w, h);

      let start = catPos.current;
      if (!isFree(start, obstacles)) {
        // The board changed under the cat: snap to a free point, then route.
        const free = randomFreePoint(area, obstacles, Math.random) ?? target;
        start = free;
        catPos.current = free;
        cat.style.transform = `translate3d(${free.x}px, ${free.y}px, 0)`;
      }

      if (start.x === target.x && start.y === target.y) {
        catPos.current = target;
        cat.style.transform = `translate3d(${target.x}px, ${target.y}px, 0)`;
        return Promise.resolve(true);
      }

      const path = findContinuousPath(start, target, area, obstacles, Math.random);
      if (path) return runCatMovePath(path, { duration: opts.duration });

      // Fallback: a free point somewhere on the board, so a draw never stalls.
      const fallback = randomFreePoint(area, obstacles, Math.random);
      if (!fallback) return Promise.resolve(false);
      const alt = findContinuousPath(start, fallback, area, obstacles, Math.random);
      if (!alt) return Promise.resolve(false);
      return runCatMovePath(alt, { duration: opts.duration });
    },
    [areaFor, runCatMovePath, tiles],
  );

  // Keep the cat above a name / in free space when the board changes.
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

    const area = areaFor(w, h);
    const obstacles = buildObstacles(tiles, w, h);

    if (!catPositionedRef.current) {
      const tile = tiles[Math.floor(Math.random() * tiles.length)];
      const spot =
        (tile ? hoverSpotAbove(tile, w, h, area, obstacles, 24) : null) ??
        randomFreePoint(area, obstacles, Math.random);
      if (spot) {
        catPos.current = spot;
        cat.style.transform = `translate3d(${spot.x}px, ${spot.y}px, 0)`;
        catPositionedRef.current = true;
      }
      return;
    }

    if (isFree(catPos.current, obstacles)) return;

    const tile = tiles[Math.floor(Math.random() * tiles.length)];
    const target =
      (tile ? hoverSpotAbove(tile, w, h, area, obstacles, 24) : null) ??
      randomFreePoint(area, obstacles, Math.random);
    if (!target) return;
    void moveToSpot(target, { duration: 900 });
  }, [tiles, size, areaFor, moveToSpot]);

  // Idle wandering: occasionally float above a random name.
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
          const area = areaFor(w, h);
          const obstacles = buildObstacles(tiles, w, h);
          const tile = tiles[Math.floor(Math.random() * tiles.length)];
          const spot =
            (tile ? hoverSpotAbove(tile, w, h, area, obstacles, 24) : null) ??
            randomFreePoint(area, obstacles, Math.random);
          if (spot) void moveToSpot(spot, { duration: 1200 });
        }
      }
      timer = window.setTimeout(tick, 14000 + Math.random() * 12000);
    };

    timer = window.setTimeout(tick, 14000 + Math.random() * 8000);
    return () => window.clearTimeout(timer);
  }, [tiles, areaFor, moveToSpot]);

  const draw = useCallback(async () => {
    if (busyRef.current || names.length === 0) return;

    const cat = catRef.current;
    const catW = cat?.offsetWidth || CAT_WIDTH;
    const catH = cat?.offsetHeight || CAT_HEIGHT;
    catSize.current = { w: catW, h: catH };

    const area = areaFor(catW, catH);
    const obstacles = buildObstacles(tiles, catW, catH);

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

      // Float above the name; the ticket/name stays visible below the cat.
      let spot = hoverSpotAbove(tile, catW, catH, area, obstacles, 24);
      if (!spot && stop.name === winnerName) {
        spot = randomFreePoint(area, obstacles, Math.random);
      }
      if (!spot) continue;

      const moved = await moveToSpot(spot, { obstacles, area, duration: CAT_MOVE_MS });
      if (!moved) continue;

      if (id !== drawIdRef.current) return;
      // Pause on the name so the stop reads as a visit, not a fly-by.
      setHighlighted(stop.name);
      // Reuse the planned pause so the draw stays within the time budget.
      await sleep(stop.pauseMs);
    }

    if (id !== drawIdRef.current) return;

    // Bite the winner while floating above it, then reveal the card.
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
  }, [names, tiles, confetti, drawMs, moveToSpot]);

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
    catPositionedRef.current = false;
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
          className={`cat${showCard ? " is-hidden" : ""}${highlighted || bitingName ? " is-above" : ""}${bitingName ? " is-biting" : ""}`}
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