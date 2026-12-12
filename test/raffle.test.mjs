import assert from "node:assert/strict";
import { build } from "esbuild";

const result = await build({
  entryPoints: ["src/logic.ts"],
  bundle: true,
  format: "esm",
  write: false,
});

const {
  BITE_MS,
  CAT_HEIGHT,
  CAT_MOVE_MS,
  CAT_WIDTH,
  DEFAULT_DRAW_MS,
  buildCatGrid,
  DRAW_LENGTH_OPTIONS,
  firstFreeCell,
  findBestVisitSpot,
  findCatPath,
  gridIndexAt,
  findSpot,
  fontFor,
  layoutIsNavigable,
  LAYOUT_GAP,
  MAX_NAME_PAUSE_MS,
  MIN_NAME_PAUSE_MS,
  normalizeNames,
  overlaps,
  pickIndex,
  planDraw,
  packTiles,
  clamp,
} = await import(
  `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
);

// Overlap maths: touching edges do not overlap, gap has to be exceeded.
assert.equal(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 0, w: 10, h: 10 }), false);
assert.equal(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }), false);
assert.equal(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 0, w: 10, h: 10 }), true);
assert.equal(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 0, w: 10, h: 10 }, 5), false);
assert.equal(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 12, y: 0, w: 10, h: 10 }, 10), true);

// findSpot never returns a rectangle that overlaps a placed tile.
// area.maxX/maxY are the largest allowed top-left coordinates.
const area = { minX: 0, minY: 0, maxX: 900, maxY: 750 }; // 1000x800 ground for a 100x50 tile
const placed = [{ x: 0, y: 0, w: 100, h: 100 }];
const spot = findSpot(100, 50, placed, area, 20, () => 0.5);
assert.equal(spot.ok, true);
assert.ok(spot.x >= 0 && spot.y >= 0 && spot.x <= 900 && spot.y <= 750);
assert.equal(
  overlaps(
    { x: spot.x, y: spot.y, w: 100, h: 50 },
    placed[0],
    20,
  ),
  false,
);

// No room at all -> ok false.
const tiny = { minX: 0, minY: 0, maxX: 20, maxY: 20 };
const none = findSpot(100, 100, [{ x: 0, y: 0, w: 100, h: 100 }], tiny, 0, () => 0.5);
assert.equal(none.ok, false);

// Custom min/max bounds are respected (top-left limits).
const bounded = { minX: 50, minY: 60, maxX: 160, maxY: 260 };
const boundedSpot = findSpot(80, 40, [], bounded, 0, () => 0.999);
assert.equal(boundedSpot.ok, true);
assert.ok(boundedSpot.x >= 50 && boundedSpot.x <= 160);
assert.ok(boundedSpot.y >= 60 && boundedSpot.y <= 260);

// Pick index stays in range and honours an injected random source.
assert.equal(pickIndex(5, () => 0), 0);
assert.equal(pickIndex(5, () => 0.999999999), 4);
for (let i = 0; i < 500; i += 1) {
  const index = pickIndex(7);
  assert.ok(index >= 0 && index < 7, "index in range");
}
assert.equal(pickIndex(0), -1);

// Normalisation: trims, collapses whitespace, drops blanks, dedupes case-insensitively.
assert.deepEqual(
  normalizeNames(["  Ann ", "ann", "Bob\t  Smith", "", "   ", 42, null, {}]),
  ["Ann", "Bob Smith"],
);

// Font sizing shrinks long names but never below the readable minimum.
assert.equal(fontFor("Alex"), 19);
assert.equal(fontFor("x".repeat(14)), 19);
assert.equal(fontFor("x".repeat(30)), 11);

// Clamping handles min > max safely.
assert.equal(clamp(5, 0, 10), 5);
assert.equal(clamp(-1, 0, 10), 0);
assert.equal(clamp(99, 0, 10), 10);
assert.equal(clamp(5, 10, 0), 10);

// Draw planner: winner last, random subset, planned time within the budget.
const manyNames = Array.from({ length: 200 }, (_, i) => `Name ${i + 1}`);
const winner = manyNames[42];
const lengths = new Set();
for (let i = 0; i < 200; i += 1) {
  const plan = planDraw(manyNames, winner, DEFAULT_DRAW_MS);
  assert.equal(plan.tour[plan.tour.length - 1].name, winner, "winner must be last");
  assert.ok(plan.tour.length > 1, "should visit more than just the winner");
  assert.ok(plan.tour.length < manyNames.length, "should not visit every name");
  assert.ok(plan.plannedMs <= DEFAULT_DRAW_MS, "plan must stay within the time budget");
  assert.equal(new Set(plan.tour.map((stop) => stop.name)).size, plan.tour.length);
  for (const stop of plan.tour) {
    assert.ok(
      stop.pauseMs >= MIN_NAME_PAUSE_MS && stop.pauseMs < MAX_NAME_PAUSE_MS,
      "pause should be between 0.8 and 2 seconds",
    );
  }
  const sum =
    plan.tour.reduce((total, stop) => total + CAT_MOVE_MS + stop.pauseMs, 0) + BITE_MS;
  assert.ok(Math.abs(sum - plan.plannedMs) < 1e-9, "planned time should match the tour");
  lengths.add(plan.tour.length);
}
assert.ok(lengths.size > 1, "tour length should vary between draws");

assert.equal(DRAW_LENGTH_OPTIONS[0], 15000, "15s must be the shortest option");
assert.ok(DRAW_LENGTH_OPTIONS.includes(DEFAULT_DRAW_MS));

const shortPlan = planDraw(manyNames, winner, 15000);
const longPlan = planDraw(manyNames, winner, 30000);
assert.ok(shortPlan.tour.length < longPlan.tour.length, "a longer budget should visit more names");
assert.ok(shortPlan.plannedMs <= 15000);
assert.ok(longPlan.plannedMs <= 30000);

// A single name still produces a valid one-stop plan.
const soloPlan = planDraw(["Solo"], "Solo", DEFAULT_DRAW_MS);
assert.deepEqual(soloPlan.tour.map((stop) => stop.name), ["Solo"]);
assert.ok(soloPlan.plannedMs <= DEFAULT_DRAW_MS);

// Packing: shelves never overlap, and tight boards scale instead of colliding.
function assertPacked(tiles, bounds) {
  for (const tile of tiles) {
    assert.ok(tile.x >= bounds.minX - 0.001, `${tile.name} is left of the board`);
    assert.ok(tile.y >= bounds.minY - 0.001, `${tile.name} is above the board`);
    assert.ok(tile.x + tile.w <= bounds.maxX + 0.001, `${tile.name} is past the right edge`);
    assert.ok(tile.y + tile.h <= bounds.maxY + 0.001, `${tile.name} is past the bottom edge`);
  }
  for (let i = 0; i < tiles.length; i += 1) {
    for (let j = i + 1; j < tiles.length; j += 1) {
      const a = tiles[i];
      const b = tiles[j];
      const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      assert.ok(x <= 0.001 || y <= 0.001, `${a.name} and ${b.name} overlap`);
    }
  }
}

const smallBounds = { minX: 18, minY: 18, maxX: 780 - 18, maxY: 380 - 208 - 18 };
const smallItems = Array.from({ length: 12 }, (_, i) => ({ name: `N${i}`, w: 84, h: 45 }));
const smallPacked = packTiles(smallItems, smallBounds, 18);
assert.equal(smallPacked.length, 12);
assertPacked(smallPacked, smallBounds);

const tightBounds = { minX: 0, minY: 0, maxX: 200, maxY: 100 };
const tightItems = Array.from({ length: 50 }, (_, i) => ({ name: `N${i}`, w: 80, h: 40 }));
const tightPacked = packTiles(tightItems, tightBounds, 10);
assert.equal(tightPacked.length, 50);
assertPacked(tightPacked, tightBounds);
const packedScale = tightPacked[0].scale ?? 1;
assert.ok(packedScale < 1, "an oversized board should be scaled");
for (const tile of tightPacked) {
  const item = tightItems.find((entry) => entry.name === tile.name);
  assert.ok(item);
  assert.ok(Math.abs(tile.w - item.w * packedScale) < 0.001);
  assert.ok(Math.abs(tile.h - item.h * packedScale) < 0.001);
}
assert.ok(smallPacked.every((tile) => (tile.scale ?? 1) === 1), "a fitting board should stay natural size");

for (let i = 0; i < 200; i += 1) {
  const bounds = {
    minX: 0,
    minY: 0,
    maxX: 100 + Math.random() * 400,
    maxY: 100 + Math.random() * 300,
  };
  const items = Array.from({ length: 5 + Math.floor(Math.random() * 30) }, (_, j) => ({
    name: `N${j}`,
    w: 20 + Math.random() * 120,
    h: 20 + Math.random() * 60,
  }));
  const laid = packTiles(items, bounds, 10);
  assert.equal(laid.length, items.length);
  assertPacked(laid, bounds);
}

function rectsOverlap(a, b, gap = 0) {
  return (
    a.x < b.x + b.w + gap &&
    b.x < a.x + a.w + gap &&
    a.y < b.y + b.h + gap &&
    b.y < a.y + a.h + gap
  );
}

function assertPathClear(grid, path, tiles) {
  for (const point of path) {
    const box = { x: point.x, y: point.y, w: grid.catW, h: grid.catH };
    for (const tile of tiles) {
      assert.equal(
        rectsOverlap(box, tile, 0),
        false,
        `cat path at ${point.x},${point.y} overlaps a ticket`,
      );
    }
  }
}

// The cat routes around a wall instead of walking through it. Every other
// ticket is in the grid too, so a full board cannot be walked through.
{
  const area = { minX: 0, minY: 0, maxX: 400 - 40, maxY: 200 - 30 };
  const wall = { x: 180, y: 40, w: 20, h: 120 };
  const grid = buildCatGrid([wall], area, 40, 30);
  const path = findCatPath(grid, { x: 10, y: 85 }, { x: 330, y: 85 });
  assert.ok(path, "path should exist around the wall");
  assert.ok(path.length > 2, "path should go around rather than straight through");
  assertPathClear(grid, path, [wall]);
  for (const point of path) {
    const crossesWallX = point.x < 180 + 40 && point.x + 40 > 180;
    if (crossesWallX) {
      assert.ok(
        point.y + 30 <= 40 || point.y >= 160,
        `path crosses the wall at ${point.x},${point.y}`,
      );
    }
  }
}

// A visit spot is free and sits beside its ticket, not on top of it.
{
  const tile = { x: 100, y: 100, w: 80, h: 45 };
  const area = { minX: 0, minY: 0, maxX: 400 - 40, maxY: 200 - 30 };
  const grid = buildCatGrid([tile], area, 40, 30);
  const spot = findBestVisitSpot(grid, tile);
  assert.ok(spot, "should find a visit spot");
  const box = { x: spot.x, y: spot.y, w: 40, h: 30 };
  assert.equal(rectsOverlap(box, tile, 0), false, "visit spot must not overlap the ticket");
  assert.ok(
    spot.y + 30 <= tile.y ||
      spot.y >= tile.y + tile.h ||
      spot.x + 40 <= tile.x ||
      spot.x >= tile.x + tile.w,
    "visit spot should be beside the ticket",
  );
}

// An open board is navigable; a wall that splits the free space is not.
{
  const openArea = { minX: 0, minY: 0, maxX: 400 - 110, maxY: 300 - 92 };
  const openTiles = [
    { x: 20, y: 20, w: 80, h: 45 },
    { x: 240, y: 20, w: 80, h: 45 },
    { x: 20, y: 180, w: 80, h: 45 },
    { x: 240, y: 180, w: 80, h: 45 },
  ];
  assert.equal(
    layoutIsNavigable(openTiles, openArea, 110, 92),
    true,
    "open board should be navigable",
  );

  const sealedArea = { minX: 0, minY: 0, maxX: 300 - 40, maxY: 200 - 30 };
  const sealedTiles = [
    { x: 180, y: 0, w: 20, h: 200 },
    { x: 20, y: 80, w: 60, h: 40 },
    { x: 220, y: 80, w: 60, h: 40 },
  ];
  assert.equal(
    layoutIsNavigable(sealedTiles, sealedArea, 40, 30),
    false,
    "sealed free space should not be navigable",
  );
}

// A packed board scales down and still leaves the cat a route through the gaps.
{
  const bounds = { minX: 0, minY: 0, maxX: 420, maxY: 320 };
  const items = Array.from({ length: 24 }, (_, i) => ({ name: `D${i}`, w: 90, h: 50 }));
  const packed = packTiles(items, bounds, LAYOUT_GAP);
  assert.equal(packed.length, 24);
  assertPacked(packed, bounds);
  const scale = packed[0].scale ?? 1;
  assert.ok(scale < 1, "a dense board should be scaled");
  const catW = CAT_WIDTH * scale;
  const catH = CAT_HEIGHT * scale;
  const catArea = { minX: 0, minY: 0, maxX: 420 - catW, maxY: 320 - catH };
  assert.ok(
    layoutIsNavigable(packed, catArea, catW, catH),
    "packed board should leave a cat route",
  );
}

// The first free cell is genuinely free and its grid index round-trips.
{
  const area = { minX: 0, minY: 0, maxX: 300 - 40, maxY: 200 - 30 };
  const grid = buildCatGrid([{ x: 100, y: 80, w: 60, h: 40 }], area, 40, 30);
  const free = firstFreeCell(grid);
  assert.ok(free, "should have a free cell");
  assert.equal(grid.blocked[gridIndexAt(grid, free.x, free.y)], 0);
  const path = findCatPath(grid, free, free);
  assert.ok(path && path.length === 1, "a cell should path to itself");
}

console.log("logic: all tests passed");