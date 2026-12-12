import { SAMPLE_NAMES } from "./names";
import { findSpot, normalizeNames, overlaps, pickIndex } from "./logic";
import type { Area, Rect } from "./logic";

const ground = document.querySelector<HTMLElement>("#ground")!;
const dock = document.querySelector<HTMLElement>("#dock")!;
const drawBtn = document.querySelector<HTMLButtonElement>("#drawBtn")!;
const addForm = document.querySelector<HTMLFormElement>("#addForm")!;
const nameInput = document.querySelector<HTMLInputElement>("#nameInput")!;
const countEl = document.querySelector<HTMLElement>("#count")!;
const resetBtn = document.querySelector<HTMLButtonElement>("#resetBtn")!;
const banner = document.querySelector<HTMLElement>("#banner")!;
const winnerNameEl = document.querySelector<HTMLElement>("#winnerName")!;
const catEl = document.querySelector<HTMLElement>("#cat")!;

const STORAGE_KEY = "raffle-picker.names.v2";
const MAX_NAMES = 200;
const GAP = 18;
const MARGIN = 18;
const CAT_FALLBACK = { w: 140, h: 105 };

interface Ticket {
  el: HTMLElement;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Point {
  x: number;
  y: number;
}

const cat = {
  el: catEl,
  x: 0,
  y: 0,
  w: CAT_FALLBACK.w,
  h: CAT_FALLBACK.h,
  raf: 0,
  busy: false,
  resolve: null as (() => void) | null,
};

let names: string[] = loadNames();
let tiles: Ticket[] = [];
let busy = false;
let drawId = 0;
let idleTimer = 0;
let resizeTimer = 0;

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

function saveNames(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(names));
  } catch {
    // Private mode / quota: the raffle still works for this session.
  }
}

function fontFor(name: string): number {
  const overflow = Math.max(0, name.length - 14);
  return Math.max(11, Math.round(19 - overflow * 0.55));
}

function clamp(value: number, min: number, max: number): number {
  return max < min ? min : Math.min(Math.max(value, min), max);
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function measureCat(): { w: number; h: number } {
  cat.w = catEl.offsetWidth || CAT_FALLBACK.w;
  cat.h = catEl.offsetHeight || CAT_FALLBACK.h;
  return { w: cat.w, h: cat.h };
}

function setCatTransform(): void {
  catEl.style.transform = `translate3d(${cat.x}px, ${cat.y}px, 0)`;
}

function areaFor(w: number, h: number): Area {
  const width = ground.clientWidth || window.innerWidth;
  const height = ground.clientHeight || window.innerHeight;
  const dockHeight = dock.getBoundingClientRect().height || 80;
  return {
    minX: MARGIN,
    minY: MARGIN,
    maxX: width - MARGIN - w,
    maxY: height - dockHeight - MARGIN - h,
  };
}

function createTile(name: string): Ticket {
  const el = document.createElement("div");
  el.className = "ticket";
  el.style.fontSize = `${fontFor(name)}px`;

  const text = document.createElement("span");
  text.className = "ticket__text";
  text.textContent = name;
  el.append(text);

  el.style.transform = "translate3d(-9999px, -9999px, 0)";
  el.style.visibility = "hidden";
  ground.appendChild(el);

  return {
    el,
    name,
    x: 0,
    y: 0,
    w: el.offsetWidth,
    h: el.offsetHeight,
  };
}

function placeTile(tile: Ticket): void {
  tile.el.style.transform = `translate3d(${tile.x}px, ${tile.y}px, 0)`;
  tile.el.style.visibility = "visible";
}

function scatterAll(): void {
  const placed: Rect[] = [];

  for (const tile of tiles) {
    const area = areaFor(tile.w, tile.h);
    const spot = findSpot(tile.w, tile.h, placed, area, GAP, Math.random);
    if (spot.ok) {
      tile.x = spot.x;
      tile.y = spot.y;
    } else {
      tile.x = area.minX + Math.random() * Math.max(0, area.maxX - area.minX);
      tile.y = area.minY + Math.random() * Math.max(0, area.maxY - area.minY);
    }
    placed.push({ x: tile.x, y: tile.y, w: tile.w, h: tile.h });
    placeTile(tile);
  }

  keepCatInBounds();
}

function buildTiles(): void {
  for (const tile of tiles) tile.el.remove();
  tiles = names.map((name) => createTile(name));
  scatterAll();
}

function updateCount(): void {
  const noun = names.length === 1 ? "name" : "names";
  countEl.textContent = `${names.length} ${noun}`;
  drawBtn.disabled = busy || names.length === 0;
}

function clearWinner(): void {
  for (const tile of tiles) tile.el.classList.remove("is-winner");
  banner.hidden = true;
}

function shakeInput(): void {
  nameInput.classList.remove("is-shake");
  void nameInput.offsetWidth;
  nameInput.classList.add("is-shake");
  nameInput.focus();
}

function addName(raw: string): void {
  const name = raw.replace(/\s+/g, " ").trim().slice(0, 40);
  if (!name) {
    nameInput.focus();
    return;
  }

  const duplicate = names.some(
    (existing) => existing.toLocaleLowerCase() === name.toLocaleLowerCase(),
  );

  if (duplicate || names.length >= MAX_NAMES) {
    shakeInput();
    return;
  }

  names.push(name);
  saveNames();

  const tile = createTile(name);
  tiles.push(tile);

  const placed = tiles.slice(0, -1).map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h }));
  const spot = findSpot(tile.w, tile.h, placed, areaFor(tile.w, tile.h), GAP, Math.random);

  if (spot.ok) {
    tile.x = spot.x;
    tile.y = spot.y;
    placeTile(tile);
  } else {
    scatterAll();
  }

  nameInput.value = "";
  updateCount();
  nameInput.focus();
}

function reset(): void {
  drawId += 1;
  busy = false;
  cancelCatMotion();

  names = SAMPLE_NAMES.slice();
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }

  clearWinner();
  buildTiles();
  placeCatIdle();
  updateCount();
  scheduleIdle(2000);
}

function moveTo(target: Point, opts: { jump?: boolean; duration?: number } = {}): Promise<void> {
  const { w, h } = measureCat();
  const area = areaFor(w, h);
  const end = {
    x: clamp(target.x, area.minX, Math.max(area.minX, area.maxX)),
    y: clamp(target.y, area.minY, Math.max(area.minY, area.maxY)),
  };
  const start = { x: cat.x, y: cat.y };
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy);

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    cat.x = end.x;
    cat.y = end.y;
    cat.el.classList.remove("is-walking", "is-jumping");
    setCatTransform();
    cat.busy = false;
    return Promise.resolve();
  }

  const jump = opts.jump ?? (dist > 180 && Math.random() < 0.45);
  const duration = opts.duration ?? (jump ? 620 : Math.min(1100, Math.max(300, dist * 1.1)));

  return new Promise<void>((resolve) => {
    cat.busy = true;
    cat.el.classList.toggle("is-left", dx < -6);
    cat.el.classList.remove("is-walking", "is-jumping");
    cat.el.classList.add(jump ? "is-jumping" : "is-walking");
    cancelAnimationFrame(cat.raf);

    const started = performance.now();
    const arc = Math.min(140, 45 + dist * 0.35);

    const step = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const x = start.x + (end.x - start.x) * eased;
      const baseY = start.y + (end.y - start.y) * eased;
      const y = jump ? baseY - Math.sin(Math.PI * t) * arc : baseY;

      cat.x = x;
      cat.y = y;
      setCatTransform();

      if (t < 1) {
        cat.raf = requestAnimationFrame(step);
      } else {
        cat.el.classList.remove("is-walking", "is-jumping");
        cat.busy = false;
        cat.raf = 0;
        cat.resolve = null;
        resolve();
      }
    };

    cat.resolve = resolve;
    cat.raf = requestAnimationFrame(step);
  });
}

function cancelCatMotion(): void {
  cancelAnimationFrame(cat.raf);
  cat.el.classList.remove("is-walking", "is-jumping");

  const { w, h } = measureCat();
  const area = areaFor(w, h);
  cat.x = clamp(cat.x, area.minX, Math.max(area.minX, area.maxX));
  cat.y = clamp(cat.y, area.minY, Math.max(area.minY, area.maxY));
  setCatTransform();

  cat.busy = false;
  cat.raf = 0;
  const resolve = cat.resolve;
  cat.resolve = null;
  resolve?.();
}

function keepCatInBounds(): void {
  if (cat.busy) {
    cancelCatMotion();
    return;
  }

  const { w, h } = measureCat();
  const area = areaFor(w, h);
  cat.x = clamp(cat.x, area.minX, Math.max(area.minX, area.maxX));
  cat.y = clamp(cat.y, area.minY, Math.max(area.minY, area.maxY));
  setCatTransform();
}

function randomPoint(area: Area): Point {
  return {
    x: area.minX + Math.random() * Math.max(0, area.maxX - area.minX),
    y: area.minY + Math.random() * Math.max(0, area.maxY - area.minY),
  };
}

function randomTileCenter(exclude: Ticket | null = null): Point {
  const pool = tiles.filter((t) => t !== exclude);
  const source = pool.length > 0 ? pool : tiles;
  if (source.length === 0) return randomPoint(areaFor(cat.w, cat.h));

  const tile = source[Math.floor(Math.random() * source.length)];
  return {
    x: tile.x + tile.w / 2 - cat.w / 2,
    y: tile.y + tile.h / 2 - cat.h / 2,
  };
}

function spotBesideWinner(tile: Ticket): Point {
  const { w, h } = measureCat();
  const gap = 24;
  const options: Point[] = [
    { x: tile.x + tile.w + gap, y: tile.y + tile.h / 2 - h / 2 },
    { x: tile.x - gap - w, y: tile.y + tile.h / 2 - h / 2 },
    { x: tile.x + tile.w / 2 - w / 2, y: tile.y - gap - h },
    { x: tile.x + tile.w / 2 - w / 2, y: tile.y + tile.h + gap },
  ];
  const area = areaFor(w, h);

  for (const option of options) {
    if (
      option.x >= area.minX &&
      option.x <= area.maxX &&
      option.y >= area.minY &&
      option.y <= area.maxY
    ) {
      return option;
    }
  }

  return {
    x: tile.x + tile.w / 2 - w / 2,
    y: tile.y + tile.h / 2 - h / 2,
  };
}

function placeCatIdle(): void {
  const { w, h } = measureCat();
  const placed: Rect[] = tiles.map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h }));
  const spot = findSpot(w, h, placed, areaFor(w, h), GAP, Math.random);
  const point = spot.ok ? spot : randomPoint(areaFor(w, h));

  cat.x = point.x;
  cat.y = point.y;
  cat.el.classList.remove("is-left");
  setCatTransform();
}

function wander(): Promise<void> {
  const { w, h } = measureCat();
  return moveTo(randomPoint(areaFor(w, h)), { jump: Math.random() < 0.45 });
}

function scheduleIdle(delay: number): void {
  window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => {
    if (!busy && !cat.busy) void wander();
    scheduleIdle(8000 + Math.random() * 9000);
  }, delay);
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

async function draw(): Promise<void> {
  if (busy || tiles.length === 0) return;

  const id = ++drawId;
  busy = true;
  updateCount();
  clearWinner();
  banner.hidden = true;

  const winner = tiles[pickIndex(tiles.length)];
  const moves = tiles.length === 1 ? 1 : 2 + Math.floor(Math.random() * 2);

  for (let i = 0; i < moves; i += 1) {
    if (id !== drawId) return;

    const last = i === moves - 1;
    const target = last
      ? spotBesideWinner(winner)
      : Math.random() < 0.75
        ? randomTileCenter(winner)
        : randomPoint(areaFor(cat.w, cat.h));

    await moveTo(target, { jump: Math.random() < (last ? 0.55 : 0.4) });
  }

  if (id !== drawId) return;
  await sleep(120);
  if (id !== drawId) return;

  winner.el.classList.add("is-winner");
  winnerNameEl.textContent = winner.name;
  banner.hidden = false;
  banner.classList.remove("is-pop");
  void banner.offsetWidth;
  banner.classList.add("is-pop");
  confetti();

  busy = false;
  updateCount();
  scheduleIdle(3000);
}

drawBtn.addEventListener("click", () => void draw());

addForm.addEventListener("submit", (event) => {
  event.preventDefault();
  addName(nameInput.value);
});

resetBtn.addEventListener("click", reset);

document.addEventListener("keydown", (event) => {
  if (event.key !== " " && event.key !== "Enter") return;
  const target = event.target as HTMLElement | null;
  if (target?.closest("input, button, textarea, select")) return;
  event.preventDefault();
  void draw();
});

window.addEventListener("resize", () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    scatterAll();
  }, 200);
});

measureCat();
buildTiles();
placeCatIdle();
updateCount();
scheduleIdle(5000);