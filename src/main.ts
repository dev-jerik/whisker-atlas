import { SAMPLE_NAMES } from "./names";
import { layoutGrid, normalizeNames, pickIndex } from "./raffle";

const board = document.querySelector<HTMLElement>("#board")!;
const drawBtn = document.querySelector<HTMLButtonElement>("#drawBtn")!;
const addForm = document.querySelector<HTMLFormElement>("#addForm")!;
const nameInput = document.querySelector<HTMLInputElement>("#nameInput")!;
const countEl = document.querySelector<HTMLElement>("#count")!;
const resetBtn = document.querySelector<HTMLButtonElement>("#resetBtn")!;
const banner = document.querySelector<HTMLElement>("#banner")!;
const winnerNameEl = document.querySelector<HTMLElement>("#winnerName")!;
const emptyEl = document.querySelector<HTMLElement>("#empty")!;

const STORAGE_KEY = "raffle-picker.names.v1";
const MAX_NAMES = 200;
const DRAW_TIME = 1050;

interface Point {
  x: number;
  y: number;
}

let names: string[] = loadNames();
let tiles: HTMLElement[] = [];
let busy = false;
let layoutFrame = 0;

const cat = document.createElement("div");
cat.className = "cat";
cat.setAttribute("aria-hidden", "true");
cat.innerHTML = `
  <svg viewBox="0 0 120 100" xmlns="http://www.w3.org/2000/svg">
    <path d="M86 74c16 2 24-10 20-26" fill="none" stroke="#f08a3c" stroke-width="9" stroke-linecap="round"/>
    <ellipse cx="60" cy="72" rx="31" ry="24" fill="#ffb46b"/>
    <ellipse cx="60" cy="76" rx="19" ry="15" fill="#ffe0bd"/>
    <ellipse cx="41" cy="87" rx="11" ry="7" fill="#f49a4e"/>
    <ellipse cx="79" cy="87" rx="11" ry="7" fill="#f49a4e"/>
    <circle cx="60" cy="42" r="24" fill="#ffb46b"/>
    <path d="M42 26 34 4 60 18Z" fill="#ffb46b"/>
    <path d="M78 26 86 4 60 18Z" fill="#ffb46b"/>
    <path d="M46 22 41 11 56 19Z" fill="#ff9db0"/>
    <path d="M74 22 79 11 64 19Z" fill="#ff9db0"/>
    <circle cx="51" cy="40" r="3.4" fill="#2b1a12"/>
    <circle cx="69" cy="40" r="3.4" fill="#2b1a12"/>
    <circle cx="52" cy="39" r="1.1" fill="#ffffff"/>
    <circle cx="70" cy="39" r="1.1" fill="#ffffff"/>
    <path d="M60 45l-4 4h8z" fill="#ff7b93"/>
    <path d="M60 49q-4 5-8 1M60 49q4 5 8 1" fill="none" stroke="#2b1a12" stroke-width="1.6" stroke-linecap="round"/>
    <g stroke="#2b1a12" stroke-width="1.4" stroke-linecap="round" opacity="0.4">
      <path d="M36 45h-11M36 50h-11"/>
      <path d="M84 45h11M84 50h11"/>
    </g>
  </svg>
`;
board.appendChild(cat);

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

function gapFor(width: number, height: number): number {
  return Math.round(Math.max(8, Math.min(16, Math.min(width, height) * 0.03)));
}

function tileCenter(tile: HTMLElement): Point {
  const boardRect = board.getBoundingClientRect();
  const tileRect = tile.getBoundingClientRect();
  return {
    x: tileRect.left - boardRect.left + tileRect.width / 2 - cat.offsetWidth / 2,
    y: tileRect.top - boardRect.top + tileRect.height / 2 - cat.offsetHeight / 2,
  };
}

function randomTileCenter(): Point {
  const tile = tiles[Math.floor(Math.random() * tiles.length)];
  return tile ? tileCenter(tile) : { x: 0, y: 0 };
}

function setCatPos(point: Point): void {
  const maxX = Math.max(0, board.clientWidth - cat.offsetWidth);
  const maxY = Math.max(0, board.clientHeight - cat.offsetHeight);
  const x = Math.min(Math.max(0, point.x), maxX);
  const y = Math.min(Math.max(0, point.y), maxY);
  cat.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

function contentSize(): { width: number; height: number } {
  const styles = getComputedStyle(board);
  const horizontal =
    parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
  const vertical = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
  return {
    width: Math.max(0, board.clientWidth - horizontal),
    height: Math.max(0, board.clientHeight - vertical),
  };
}

function applyLayout(): void {
  const { width, height } = contentSize();
  const gap = gapFor(width, height);
  const layout = layoutGrid(names.length, width, height, gap, 420);
  const size = layout.size;

  board.style.setProperty("--cols", String(layout.cols));
  board.style.setProperty("--rows", String(layout.rows));
  board.style.setProperty("--size", `${size}px`);
  board.style.setProperty("--gap", `${gap}px`);

  const compact = size < 84;
  for (const tile of tiles) {
    tile.classList.toggle("is-compact", compact);
    tile.style.fontSize = `${Math.max(10, Math.min(24, size * 0.16))}px`;
  }
}

function renderTiles(): void {
  for (const tile of tiles) tile.remove();
  tiles = names.map((name, index) => {
    const tile = document.createElement("div");
    tile.className = "ticket";

    const number = document.createElement("span");
    number.className = "ticket__no";
    number.textContent = String(index + 1).padStart(2, "0");

    const label = document.createElement("span");
    label.className = "ticket__name";
    label.textContent = name;

    tile.append(number, label);
    board.insertBefore(tile, cat);
    return tile;
  });

  emptyEl.hidden = names.length > 0;
  applyLayout();
  updateCount();
}

function updateCount(): void {
  const noun = names.length === 1 ? "name" : "names";
  countEl.textContent = `${names.length} ${noun}`;
  drawBtn.disabled = busy || names.length === 0;
}

function clearWinner(): void {
  for (const tile of tiles) tile.classList.remove("is-winner");
  banner.hidden = true;
}

function prepareCat(): void {
  if (!cat.dataset.started) {
    cat.dataset.started = "1";
    setCatPos({ x: 8, y: Math.max(0, board.clientHeight - cat.offsetHeight - 8) });
  }
  cat.classList.add("is-working");
  window.requestAnimationFrame(() => cat.classList.add("is-visible"));
}

function walkCatTo(tile: HTMLElement, duration: number): Promise<void> {
  const target = tileCenter(tile);
  const points: Point[] = [getCatPos()];

  let guard = 0;
  while (points.length < 6 && guard < 30) {
    points.push(randomTileCenter());
    guard += 1;
  }
  points.push(target);

  return new Promise<void>((resolve) => {
    const segment = duration / points.length;
    points.forEach((point, index) => {
      window.setTimeout(() => {
        setCatPos(point);
        if (index === points.length - 1) {
          window.setTimeout(resolve, 120);
        }
      }, index * segment);
    });
  });
}

function getCatPos(): Point {
  const transform = cat.style.transform;
  const match = /translate3d\(\s*(-?[\d.]+)px,\s*(-?[\d.]+)px/.exec(transform);
  return match
    ? { x: Number(match[1]), y: Number(match[2]) }
    : { x: 0, y: 0 };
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
  if (busy || names.length === 0) return;

  busy = true;
  drawBtn.disabled = true;
  drawBtn.textContent = "Drawing…";
  board.classList.add("is-drawing");
  clearWinner();
  prepareCat();

  const winnerIndex = pickIndex(names.length);
  const winnerTile = tiles[winnerIndex];

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    setCatPos(tileCenter(winnerTile));
  } else {
    await walkCatTo(winnerTile, DRAW_TIME);
  }

  tiles.forEach((tile) => tile.classList.remove("is-winner"));
  winnerTile?.classList.add("is-winner");

  board.classList.remove("is-drawing");
  winnerNameEl.textContent = names[winnerIndex];
  banner.hidden = false;
  banner.classList.remove("is-pop");
  void banner.offsetWidth;
  banner.classList.add("is-pop");
  confetti();

  drawBtn.textContent = "Draw again";
  busy = false;
  updateCount();
}

addForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = nameInput.value.replace(/\s+/g, " ").trim().slice(0, 40);

  if (!name) {
    nameInput.focus();
    return;
  }

  const duplicate = names.some(
    (existing) => existing.toLocaleLowerCase() === name.toLocaleLowerCase(),
  );

  if (duplicate) {
    nameInput.classList.remove("is-shake");
    void nameInput.offsetWidth;
    nameInput.classList.add("is-shake");
    nameInput.focus();
    return;
  }

  if (names.length >= MAX_NAMES) {
    nameInput.classList.remove("is-shake");
    void nameInput.offsetWidth;
    nameInput.classList.add("is-shake");
    nameInput.focus();
    return;
  }

  names.push(name);
  saveNames();
  nameInput.value = "";
  renderTiles();
  nameInput.focus();
});

resetBtn.addEventListener("click", () => {
  names = SAMPLE_NAMES.slice();
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  clearWinner();
  renderTiles();
});

drawBtn.addEventListener("click", () => void draw());

document.addEventListener("keydown", (event) => {
  if (event.key !== " " && event.key !== "Enter") return;
  const target = event.target as HTMLElement | null;
  if (target?.closest("input, button, textarea, select")) return;
  event.preventDefault();
  void draw();
});

const resizeObserver = new ResizeObserver(() => {
  if (layoutFrame) return;
  layoutFrame = window.requestAnimationFrame(() => {
    layoutFrame = 0;
    applyLayout();
  });
});
resizeObserver.observe(board);

renderTiles();