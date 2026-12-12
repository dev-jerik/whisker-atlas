import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CatArt } from "./components/CatArt";
import { Dock } from "./components/Dock";
import { Ticket, type TileLayout } from "./components/Ticket";
import { WinnerCard } from "./components/WinnerCard";
import {
  CAT_MOVE_MS,
  clamp,
  DEFAULT_DRAW_MS,
  DRAW_LENGTH_OPTIONS,
  findSpot,
  normalizeNames,
  packTiles,
  pickIndex,
  planDraw,
  overlaps,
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
  const catSize = useRef({ w: 110, h: 92 });
  const busyRef = useRef(false);
  const drawIdRef = useRef(0);
  const catRafRef = useRef(0);
  const catTimerRef = useRef(0);
  const catResolveRef = useRef<(() => void) | null>(null);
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

    const placed: Rect[] = [];
    const out: TileLayout[] = [];

    for (const entry of entries) {
      const bounds: Area = {
        minX: MARGIN,
        minY: MARGIN,
        maxX: area.w - MARGIN - entry.w,
        maxY: area.h - area.dockH - MARGIN - entry.h,
      };
      const spot = findSpot(entry.w, entry.h, placed, bounds, GAP, Math.random);
      if (!spot.ok) {
        // Free spots ran out: repack everything on shelves so no names overlap.
        return packTiles(
          entries,
          {
            minX: MARGIN,
            minY: MARGIN,
            maxX: area.w - MARGIN,
            maxY: area.h - area.dockH - MARGIN,
          },
          GAP,
        );
      }

      placed.push({ x: spot.x, y: spot.y, w: entry.w, h: entry.h });
      out.push({ name: entry.name, x: spot.x, y: spot.y, w: entry.w, h: entry.h });
    }

    return out;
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

  // A clear spot near the bottom, so the cat can present the winner below the card.
  const presentationSpot = useCallback(
    (w: number, h: number): Point | null => {
      const ground = groundRef.current;
      const dock = dockRef.current;
      if (!ground || !dock) return null;

      const dockH = dock.getBoundingClientRect().height || 80;
      const placed: Rect[] = tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h }));
      const maxX = ground.clientWidth - MARGIN - w;
      const maxY = ground.clientHeight - dockH - MARGIN - h;
      const candidates: Point[] = [
        { x: (ground.clientWidth - w) / 2, y: maxY },
        { x: (ground.clientWidth - w) / 2, y: MARGIN },
        { x: MARGIN, y: (ground.clientHeight - dockH - h) / 2 },
        { x: maxX, y: (ground.clientHeight - dockH - h) / 2 },
      ];

      for (const point of candidates) {
        if (point.x < MARGIN || point.y < MARGIN || point.x > maxX || point.y > maxY) continue;
        const rect: Rect = { x: point.x, y: point.y, w, h };
        if (!placed.some((p) => overlaps(rect, p, GAP))) return point;
      }

      return freeSpot(w, h);
    },
    [tiles, freeSpot],
  );

  const cancelCat = useCallback(() => {
    cancelAnimationFrame(catRafRef.current);
    window.clearTimeout(catTimerRef.current);
    catRef.current?.classList.remove("is-walking", "is-jumping");
    const resolve = catResolveRef.current;
    catResolveRef.current = null;
    resolve?.();
  }, []);

  const moveCat = useCallback(
    (target: Point, opts: { jump?: boolean; duration?: number } = {}): Promise<void> => {
      const cat = catRef.current;
      if (!cat) return Promise.resolve();

      const w = cat.offsetWidth || 110;
      const h = cat.offsetHeight || 92;
      catSize.current = { w, h };

      const bounds = areaFor(w, h);
      const end: Point = {
        x: clamp(target.x, bounds.minX, Math.max(bounds.minX, bounds.maxX)),
        y: clamp(target.y, bounds.minY, Math.max(bounds.minY, bounds.maxY)),
      };
      const start = { ...catPos.current };
      // The cat stays left of each ticket, looking right at the name.
      cat.classList.remove("is-flipped");
      const dist = Math.hypot(end.x - start.x, end.y - start.y);

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        catPos.current = end;
        cat.style.transform = `translate3d(${end.x}px, ${end.y}px, 0)`;
        return Promise.resolve();
      }

      const jump = false;
      const duration = opts.duration ?? (jump ? 980 : Math.min(1400, Math.max(750, dist * 1.6)));

      return new Promise<void>((resolve) => {
        cancelAnimationFrame(catRafRef.current);
        window.clearTimeout(catTimerRef.current);
        cat.classList.remove("is-walking", "is-jumping");
        cat.classList.add(jump ? "is-jumping" : "is-walking");

        const started = performance.now();
        const arc = Math.min(170, 70 + dist * 0.5);
        let settled = false;

        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(catTimerRef.current);
          cat.classList.remove("is-walking", "is-jumping");
          catPos.current = end;
          cat.style.transform = `translate3d(${end.x}px, ${end.y}px, 0)`;
          catResolveRef.current = null;
          resolve();
        };

        const step = (now: number) => {
          const t = Math.min(1, (now - started) / duration);
          const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          const x = start.x + (end.x - start.x) * eased;
          const baseY = start.y + (end.y - start.y) * eased;
          const y = jump ? baseY - Math.sin(Math.PI * t) * arc : baseY;

          catPos.current = { x, y };
          cat.style.transform = `translate3d(${x}px, ${y}px, 0)`;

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
    [areaFor],
  );

  // Serialize cat moves so an idle wander can never interrupt or cancel a draw.
  const runCatMove = useCallback(
    (target: Point, opts?: { jump?: boolean; duration?: number }) => {
      const run = catQueueRef.current.then(() => moveCat(target, opts));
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
    if (tiles.length === 0 || size.w <= 0) return;
    const cat = catRef.current;
    if (!cat) return;

    const w = cat.offsetWidth || 160;
    const h = cat.offsetHeight || 160;
    catSize.current = { w, h };

    const point = freeSpot(w, h);
    if (!point) return;

    catPos.current = point;
    cat.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
  }, [tiles, size, freeSpot]);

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
          const w = cat.offsetWidth || 160;
          const h = cat.offsetHeight || 160;
          const spot = freeSpot(w, h);
          if (spot) {
            void runCatMove(spot, { jump: Math.random() < 0.45 });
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

    // Plan a random subset that fits the selected draw time, with the winner last.
    const plan = planDraw(names, winnerName, drawMs);

    for (const stop of plan.tour) {
      if (id !== drawIdRef.current) return;

      const tile = tiles.find((t) => t.name === stop.name);
      if (!tile) continue;

      const catW = cat?.offsetWidth || 84;
      const catH = cat?.offsetHeight || 70;
      catSize.current = { w: catW, h: catH };

      // Stop above the name so the ticket stays readable.
      const aboveY = Math.max(8, tile.y - catH - 8);
      await runCatMove(
        {
          x: tile.x + tile.w / 2 - catW / 2,
          y: aboveY,
        },
        { duration: CAT_MOVE_MS },
      );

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