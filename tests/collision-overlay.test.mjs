import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createLevelBox, createRamp } from "../src/vendor/openphotex/sim/mtm2/index.js";

// Only drawing needs the browser's import map. Exercise the real size calculation in Node.
const hooks = registerHooks({
  resolve(id, context, next) {
    return id === "three" ? { url: "data:text/javascript,export {}", shortCircuit: true } : next(id, context);
  },
});
const { overlaySize } = await import("../src/render/collision-overlay.js");
hooks.deregister();

const base = { positionFt: [0, 0, 0], theta: 0, phi: 0, psi: 0.71, mass: 0, type: 0 };

test("GOLD draws a tall SIT post with the same local axes as the simulation", () => {
  const post = { ...base, sizeFt: [2, 2, 22] };
  assert.deepEqual(overlaySize(post), Array.from(createLevelBox(post).half, (v) => 2 * v));
});

test("GOLD draws a SIT ramp in width, height, length order", () => {
  const source = { ...base, sizeFt: [7, 3, 5] };
  const ramp = createRamp(source);
  assert.deepEqual(overlaySize(source), [ramp.width, ramp.height, ramp.length]);
});

test("GOLD keeps model bounds in XYZ order and skips missing sizes", () => {
  const bounds = { min: [-1, -1, -1], max: [3, 5, 7] };
  assert.deepEqual(overlaySize({ bounds, sizeFt: [7, 3, 5] }), [4, 6, 8]);
  assert.deepEqual(overlaySize({}), [0, 0, 0]);
});
