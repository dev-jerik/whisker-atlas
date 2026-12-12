import assert from "node:assert/strict";
import { build } from "esbuild";

const result = await build({
  entryPoints: ["src/raffle.ts"],
  bundle: true,
  format: "esm",
  write: false,
});

const raffleUrl = `data:text/javascript;base64,${Buffer.from(
  result.outputFiles[0].text,
).toString("base64")}`;
const { layoutGrid, normalizeNames, pickIndex } = await import(raffleUrl);

// A 4x3 grid of squares should beat tall/narrow alternatives on a landscape screen.
const landscape = layoutGrid(12, 1200, 800, 12);
assert.equal(landscape.cols, 4, "12 names -> 4 columns");
assert.equal(landscape.rows, 3, "12 names -> 3 rows");
assert.ok(landscape.size > 200, "tiles stay large");
assert.ok(4 * landscape.size + 3 * 12 <= 1200, "fits width");
assert.ok(3 * landscape.size + 2 * 12 <= 800, "fits height");

// Portrait phone: 3 columns of squares beats 4 narrow columns.
const phone = layoutGrid(12, 390, 700, 8);
assert.equal(phone.cols, 3, "12 names -> 3 columns on a phone");
assert.ok(3 * phone.size + 2 * 8 <= 390, "fits phone width");
assert.ok(4 * phone.size + 3 * 8 <= 700, "fits phone height");

// More names than a single row can hold.
const many = layoutGrid(40, 1200, 800, 12);
assert.ok(many.cols * many.rows >= 40);
assert.ok(many.cols * many.size + (many.cols - 1) * 12 <= 1200);
assert.ok(many.rows * many.size + (many.rows - 1) * 12 <= 800);

// Zero / degenerate input must not throw or produce a negative size.
assert.deepEqual(layoutGrid(0, 800, 600, 12), { cols: 0, rows: 0, size: 0 });
assert.deepEqual(layoutGrid(5, 0, 600, 12), { cols: 0, rows: 0, size: 0 });

// Cap on tile size (for a single name).
const single = layoutGrid(1, 1200, 800, 12, 420);
assert.equal(single.size, 420);
assert.equal(single.cols, 1);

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

console.log("raffle logic: all tests passed");