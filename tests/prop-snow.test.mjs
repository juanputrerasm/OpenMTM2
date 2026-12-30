/* Snow on props (docs/VISUALS.md): what a model's own roof and what stands over a prop keep off it. */
import test from "node:test";
import assert from "node:assert/strict";
import { NO_COVER_FT } from "../src/game/ground-maps.js";
import { openToSky, propSnowKept } from "../src/game/prop-snow.js";

const square = (half, y) => [-half, y, -half, half, y, -half, half, y, half, -half, y, half];
const quad = (b) => [b, b + 1, b + 2, b, b + 2, b + 3];

test("a model's own roof shelters its floor, and a steep roof not itself", () => {
  const [floor, roof] = openToSky([{ positions: square(20, 0), indices: quad(0) }, { positions: square(20, 12), indices: quad(0) }]);
  assert.deepEqual([...floor], [0, 0, 0, 0]);
  assert.deepEqual([...roof], [1, 1, 1, 1]);
  assert.deepEqual([...openToSky([{ positions: square(20, 0), indices: quad(0) }])[0]], [1, 1, 1, 1]);
  const steep = [-20, 0, -20, 20, 40, -20, 20, 40, 20, -20, 0, 20];
  assert.deepEqual([...openToSky([{ positions: steep, indices: quad(0) }])[0]], [1, 1, 1, 1]);
  assert.deepEqual([...openToSky([{ positions: [0, 0, 0, 5, 0, 0, 5, 5, 0], indices: null }])[0]], [1, 1, 1]);
});

test("a prop keeps less under a roof and along the course", () => {
  const side = 256, top = new Float32Array(side * side).fill(NO_COVER_FT);
  top[10 * side + 10] = 30;
  const kept = (x, z, y, share = 1) => propSnowKept({ side, top }, x, z, y, share);
  assert.equal(kept(336, 336, 8), 0);
  assert.equal(kept(336, 336, 30), 1);
  assert.equal(kept(1000, 1000, 8), 1);
  assert.equal(kept(336 + 8192, 336 - 8192, 8), 0);
  assert.equal(kept(320, 336, 8), 0.5);
  assert.ok(Math.abs(propSnowKept(null, 0, 0, 0, 0) - 0.55 / 0.9) < 1e-12);
});
