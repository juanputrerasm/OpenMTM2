import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createLevelBox, createRamp } from "../src/vendor/openphotex/sim/mtm2/index.js";

// Only drawing needs the browser's import map. Exercise the real size and placement calculations in Node.
const hooks = registerHooks({
  resolve(id, context, next) {
    return id === "three" ? { url: "data:text/javascript,export {}", shortCircuit: true } : next(id, context);
  },
});
const { overlaySize, overlayBoxSceneMatrix, overlayItems } = await import("../src/render/collision-overlay.js");
hooks.deregister();

const base = { positionFt: [0, 0, 0], theta: 0, phi: 0, psi: 0.71, mass: 0, type: 0 };
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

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

test("a moved box's overlay pose is drawn between steps and its drawOffset undone", () => {
  const box = { bounds: { min: [-1, -1, -1], max: [1, 1, 1] }, drawOffset: [0, 2, 0] };
  // The pose is the model's origin; the collision box's centre is 2 ft below it.
  const still = overlayBoxSceneMatrix(box, { pos: [10, 12, 20], matrix: I3 });
  assert.deepEqual(still.slice(12), [10, 10, -20, 1]);
  assert.deepEqual([still[0], still[5], still[10]], [2, 2, 2]);
  const half = overlayBoxSceneMatrix(box, {
    previousPos: [0, 12, 20], previousMatrix: I3, pos: [10, 12, 20], matrix: I3,
  }, 0.5, 8192);
  assert.deepEqual(half.slice(12), [5, 10, -20, 1]);
});

test("moving boxes and animated objects have GOLD boxes, and tree walls are indexed for leans", () => {
  const boxes = [{ ...base, sitIndex: 4, bounds: { min: [-1, -1, -1], max: [1, 1, 1] } }];
  const objects = [
    { sitIndex: 4, model: "PLANE.BIN", matrix: new Array(16).fill(0) },
    { sitIndex: 9, model: "ROTOR.BIN", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 40, 30, -50, 1] },
    { sitIndex: "t7", model: "PINE.SMF", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, -6, 1] },
  ];
  const models = {
    "PLANE.BIN": { bounds: { min: [-2, -2, -2], max: [2, 2, 2] } },
    "ROTOR.BIN": {
      bounds: { min: [-1, -1, -1], max: [1, 1, 1] },
      meshes: [{ positions: [-1, -1, -1, 1, 1, 1] }],
      keyframes: [
        { meshes: [{ positions: [-1, -1, -1, 1, 1, 1] }] },
        { meshes: [{ positions: [-2, -1, -1, 2, 1, 1] }] },
      ],
    },
  };
  const walls = [{ pos: [5, 5, 6], size: [2, 10, 2], psi: 0, tree: "t7" }];
  const { items, trees } = overlayItems(boxes, [], { objects, models, walls });
  assert.deepEqual(items.map((i) => [i.kind, i.key]), [["box", 4], ["object", 9]]);
  const rotor = items[1];
  assert.deepEqual(rotor.size, [4, 2, 2], "the animated object's box spans all of its frames");
  assert.ok(trees.has("t7"));
  assert.deepEqual(trees.get("t7").size, [2, 10, 2]);
});
