import assert from "node:assert/strict";
import { build } from "esbuild";

const result = await build({
  entryPoints: ["src/logic.ts"],
  bundle: true,
  format: "esm",
  write: false,
});

const { findSpot, normalizeNames, overlaps, pickIndex, fontFor, clamp } = await import(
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

// findSpot can also honour an extra constraint (e.g. a cat's clear stand).
const constrainedSpot = findSpot(100, 50, [], area, 0, () => 0.999, (x) => x < 400);
assert.equal(constrainedSpot.ok, true);
assert.ok(constrainedSpot.x < 400);
const impossible = findSpot(100, 50, [], area, 0, () => 0.5, () => false);
assert.equal(impossible.ok, false);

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

console.log("logic: all tests passed");