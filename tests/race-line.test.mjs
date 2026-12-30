import test from "node:test";
import assert from "node:assert/strict";
import { raceLinePoints } from "../src/game/race-line.js";
import { createLineGround } from "../src/game/line-ground.js";
import { createLineHeights } from "../src/game/surface-models.js";

test("the racing line cuts each line into 24 ft pieces (at most 128), 0.35 ft over the height found (CP4 beta 0.54 hotfix 4)", () => {
  // One straight: out to its end and back to its start, 5 pieces each way.
  const pts = raceLinePoints([{ startFt: [0, 0, 0], endFt: [100, 0, 0] }], () => 10);
  assert.equal(pts.length, 2 * 10);
  assert.deepEqual(pts[0], [0, 10.35, 0]);
  assert.deepEqual(pts[9], [100, 10.35, 0]);
  assert.equal(raceLinePoints([{ startFt: [0, 0, 0], endFt: [10000, 0, 0] }], () => 0).length, 2 * 2 * 128);
});

test("the height is asked with the course's own height there, twice round the course", () => {
  const asked = [];
  raceLinePoints([{ startFt: [0, 10, 0], endFt: [24, 34, 0] }], (x, z, c) => { asked.push(c); return 0; });
  // Two lines of two pieces, three samples each, two passes.
  assert.equal(asked.length, 2 * 2 * 3);
  assert.deepEqual(asked.slice(0, 6), [10, 22, 34, 34, 22, 10]);
});

// CP4 beta 0.56 hotfix 2 (docs/CP4_056_FEATURES.md 9.1): ground boxes and ramps.
/** A 256-cell world, terrain at `floor`(x), with boxes of `[lower, upper]` steps of 2 ft in the cells along x at z 0. */
function decks(cells, floor = () => 0) {
  const ra0 = new Uint8Array(65536), ra1 = new Uint8Array(65536);
  for (const [cx, [lo, hi]] of Object.entries(cells)) { ra0[cx] = lo; ra1[cx] = hi; }
  const ground = (x) => floor(x);
  return createLineHeights(ground, null, createLineGround(ground, { ra0, ra1 }));
}
const along = (from, to, y = 0) => [{ startFt: [from, y, 8], endFt: [to, y, 8] }];
/** The line's heights over the ground lift, by x, on its way out. */
const out = (height, from, to) => new Map(raceLinePoints(along(from, to), height).slice(0, -1).filter((p, i, all) => all.indexOf(p) === i && i < all.length / 2)
  .map((p) => [Math.round(p[0]), Math.round((p[1] - 0.35) * 1000) / 1000]));

test("0.56: the line stands on a ground box it can step onto, and stays under one it drives below", () => {
  const low = out(decks({ 2: [0, 5], 3: [0, 5] }), 0, 191);
  assert.equal(low.get(0), 0);
  assert.equal(low.get(72), 10, "a 10 ft box");
  assert.equal(low.get(167), 0);
  const roof = out(decks({ 2: [8, 10], 3: [8, 10] }), 0, 191);
  assert.deepEqual([...new Set(roof.values())], [0], "a roof 20 ft up is not driven on");
});

test("0.56: a gap flown over between two decks is bridged; one the line comes down in is not", () => {
  // A deck 100 ft over a gully with one 32 ft cell missing (0.36 s at 90 ft/s: 2 ft of fall).
  const floor = (x) => (x >= 32 && x < 160 ? 0 : 100);
  const gap = out(decks({ 1: [48, 50], 2: [48, 50], 4: [48, 50] }, floor), 0, 191);
  assert.deepEqual([...new Set(gap.values())], [100]);
  const wide = decks({ 1: [3, 4] }, () => 0);
  const down = out(wide, 32, 223);
  assert.equal(down.get(56), 8);
  assert.equal(down.get(199), 0);
});

test("0.56: a level without boxes or ramps has no such ground; a ramp's top is driven on", () => {
  assert.equal(createLineGround(() => 0, { ra0: new Uint8Array(65536), ra1: new Uint8Array(65536) }), null);
  const ramp = { positionFt: [100, 0, 8], theta: 0, phi: 0, psi: 0, sizeFt: [40, 20, 10] };
  const g = createLineGround(() => 0, null, [ramp]);
  assert.equal(g.step(100, 8, 0), 5);
  assert.equal(g.footing(), 1);
  assert.equal(g.step(100, 60, 24), 0);
});
