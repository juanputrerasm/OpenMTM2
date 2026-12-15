import test from "node:test";
import assert from "node:assert/strict";
import { raceLinePoints } from "../src/game/race-line.js";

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
