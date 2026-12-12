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
  DRAW_LENGTH_OPTIONS,
  buildObstacles,
  findContinuousPath,
  findSpot,
  fontFor,
  hoverSpotAbove,
  isFree,
  LAYOUT_GAP,
  MAX_NAME_PAUSE_MS,
  MIN_NAME_PAUSE_MS,
  normalizeNames,
  pointInRect,
  randomFreePoint,
  scatterRandom,
  segmentIntersectsRect,
  overlaps,
  pickIndex,
  planDraw,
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

// Random scatter: every name placed, no overlaps, never shelf rows.
function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function assertRandomScatter(tiles, items, bounds) {
  assert.equal(tiles.length, items.length, "every name must be placed");
  const scales = new Set(tiles.map((tile) => tile.scale));
  assert.equal(scales.size, 1, "the whole layout should share one scale");

  for (const tile of tiles) {
    const item = items.find((entry) => entry.name === tile.name);
    assert.ok(item, `missing item ${tile.name}`);
    assert.ok(tile.x >= bounds.minX - 0.001, `${tile.name} is left of the board`);
    assert.ok(tile.y >= bounds.minY - 0.001, `${tile.name} is above the board`);
    assert.ok(tile.x + tile.w <= bounds.maxX + 0.001, `${tile.name} is past the right edge`);
    assert.ok(tile.y + tile.h <= bounds.maxY + 0.001, `${tile.name} is past the bottom edge`);
    assert.ok(Math.abs(tile.w - item.w * tile.scale) < 0.001, "width should be scaled");
    assert.ok(Math.abs(tile.h - item.h * tile.scale) < 0.001, "height should be scaled");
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

  const distinctRows = new Set(tiles.map((tile) => Math.round(tile.y / 4)));
  assert.ok(distinctRows.size > 3, "names should be scattered vertically, not in one row");
}

{
  const bounds = { minX: 0, minY: 0, maxX: 600, maxY: 400 };
  const items = Array.from({ length: 50 }, (_, i) => ({ name: `N${i}`, w: 80, h: 40 }));
  const tiles = scatterRandom(items, bounds, 140, mulberry32(1));
  assertRandomScatter(tiles, items, bounds);
  assert.ok(tiles.every((tile) => tile.scale <= 1), "a fitting board stays natural or scaled");
}

{
  const bounds = { minX: 0, minY: 0, maxX: 1280, maxY: 700 };
  const items = Array.from({ length: 200 }, (_, i) => ({ name: `D${i}`, w: 80, h: 40 }));
  const tiles = scatterRandom(items, bounds, 140, mulberry32(2));
  assertRandomScatter(tiles, items, bounds);
  assert.ok(tiles[0].scale < 1, "a dense board should scale down");
  const distinctRows = new Set(tiles.map((tile) => Math.round(tile.y / 4)));
  assert.ok(distinctRows.size > 10, "a dense board should still scatter, not stack rows");
}

// A clear route is the direct two-point move, not a grid detour.
{
  const catW = 40;
  const catH = 30;
  const area = { minX: 0, minY: 0, maxX: 400 - catW, maxY: 300 - catH };
  const start = { x: 20, y: 100 };
  const target = { x: 300, y: 100 };
  const path = findContinuousPath(start, target, area, []);
  assert.ok(path, "clear route should exist");
  assert.deepEqual(path, [start, target], "a clear route should be direct");
}

// Continuous paths avoid expanded tickets and connect start to target.
function assertPathClear(path, obstacles, start, target) {
  assert.deepEqual(path[0], start, "path should start where the cat is");
  assert.deepEqual(path[path.length - 1], target, "path should end at the target");
  for (let i = 1; i < path.length; i += 1) {
    for (const rect of obstacles) {
      assert.equal(
        segmentIntersectsRect(path[i - 1], path[i], rect, 0),
        false,
        `path crosses an obstacle between ${path[i - 1].x},${path[i - 1].y} and ${path[i].x},${path[i].y}`,
      );
    }
  }
}

{
  const catW = 40;
  const catH = 30;
  const tiles = [{ x: 180, y: 20, w: 20, h: 180 }];
  const area = { minX: 0, minY: 0, maxX: 400 - catW, maxY: 300 - catH };
  const obstacles = buildObstacles(tiles, catW, catH);
  const start = { x: 10, y: 150 };
  const target = { x: 330, y: 150 };
  const path = findContinuousPath(start, target, area, obstacles, mulberry32(3), 600, 40);
  assert.ok(path, "path should exist around the wall");
  assert.ok(path.length > 2, "path should go around rather than straight through");
  assertPathClear(path, obstacles, start, target);
  const pathLength = path.reduce(
    (total, point, index) =>
      index === 0
        ? total
        : total + Math.hypot(point.x - path[index - 1].x, point.y - path[index - 1].y),
    0,
  );
  const expected =
    Math.hypot(139 - start.x, 201 - start.y) +
    Math.hypot(201 - 139, 0) +
    Math.hypot(330 - 201, 150 - 201);

  assert.ok(
    Math.abs(pathLength - expected) < 1,
    "path should be the shortest route around the wall",
  );
  for (const point of path) {
    assert.equal(isFree(point, obstacles), true, "every cat position must be free");
  }
}

// A target sealed inside four walls has no continuous route.
{
  const catW = 40;
  const catH = 30;
  const tiles = [
    { x: 100, y: 20, w: 200, h: 20 },
    { x: 100, y: 160, w: 200, h: 20 },
    { x: 100, y: 20, w: 20, h: 160 },
    { x: 280, y: 20, w: 20, h: 160 },
  ];
  const area = { minX: 0, minY: 0, maxX: 400 - catW, maxY: 300 - catH };
  const obstacles = buildObstacles(tiles, catW, catH);
  const start = { x: 10, y: 10 };
  const target = { x: 200, y: 100 };
  assert.equal(isFree(target, obstacles), true, "the sealed target should be free");
  assert.equal(
    findContinuousPath(start, target, area, obstacles, mulberry32(4), 300, 40),
    null,
    "a sealed target should have no path",
  );
}

// Hover spots sit above the ticket and stay clear of it.
{
  const tile = { x: 100, y: 100, w: 80, h: 45 };
  const catW = 40;
  const catH = 30;
  const area = { minX: 0, minY: 0, maxX: 400 - catW, maxY: 200 - catH };
  const obstacles = buildObstacles([tile], catW, catH);
  const spot = hoverSpotAbove(tile, catW, catH, area, obstacles, 24);
  assert.ok(spot, "should find a hover spot");
  assert.ok(spot.y + catH <= tile.y, "cat should be above the ticket");
  assert.equal(isFree(spot, obstacles), true, "hover spot must be free");
  assert.ok(spot.x >= area.minX && spot.x + catW <= area.maxX, "hover spot in bounds");
}

// Free-point sampling never returns an occupied cat box.
{
  const area = { minX: 0, minY: 0, maxX: 400, maxY: 200 };
  const obstacles = buildObstacles([{ x: 100, y: 100, w: 80, h: 45 }], 40, 30);
  for (let i = 0; i < 50; i += 1) {
    const point = randomFreePoint(area, obstacles, mulberry32(5 + i));
    assert.ok(point, "should find a free point");
    assert.equal(isFree(point, obstacles), true, "sampled point must be free");
  }
}

// Obstacles expand tickets by the cat box, so a cat corner cannot clip a name.
{
  const tile = { x: 100, y: 100, w: 80, h: 45 };
  const obstacles = buildObstacles([tile], 40, 30);
  assert.equal(pointInRect({ x: 120, y: 110 }, obstacles[0]), true, "inside ticket blocked");
  assert.equal(pointInRect({ x: 60, y: 70 }, obstacles[0]), true, "expanded corner blocked");
  assert.equal(pointInRect({ x: 50, y: 60 }, obstacles[0]), false, "outside expansion free");
  assert.equal(pointInRect({ x: 120, y: 110 }, tile), true, "ticket itself blocked");
}

console.log("logic: all tests passed");