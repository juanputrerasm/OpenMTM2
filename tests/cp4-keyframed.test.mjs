/*
  Community Patch 4 beta 0.54 hotfix 2's keyframed collision (docs/CP4_EXE_ANALYSIS.md 20; its author provided no
  source code): an animated collision model's key frames as soups (src/worker/models.js `keyframedCollisionSoup`), one
  shape a model under the CommPatch4 physics with CP4 collisions only (src/worker/sim-worker.js), posed once a tick on
  the race clock, drawn on the same clock (`keyframeClock` in the reply, render/track-scene.js).
*/
import test from "node:test";
import assert from "node:assert/strict";
import { createSession } from "../src/worker/sim-worker.js";
import { KEYFRAMED_COLLISION_FRAMES, keyframedCollisionSoup } from "../src/worker/models.js";

/** A closed 40 x 4 x 40 ft slab's triangles, centred on `y` (scene frame: the soups mirror z back). */
function slab(y = 0) {
  const h = [20, 2, 20];
  const c = (x, yy, z) => [x * h[0], yy * h[1] + y, z * h[2]];
  const quads = [
    [c(-1, 1, -1), c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1)], [c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1)],
    [c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1), c(1, -1, -1)], [c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)],
    [c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)], [c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), c(1, -1, 1)],
  ];
  return Float32Array.from(quads.flatMap(([a, b, d, e]) => [...a, ...b, ...d, ...a, ...d, ...e]));
}

/** A resolved animated model (worker/keyframes.js): frame 0's meshes, every frame's positions, the control file's frame time. */
function animated(frameYs, frameSeconds = 0.5) {
  const frames = frameYs.map((y) => ({ meshes: [{ positions: slab(y), normals: new Float32Array(slab(y).length) }] }));
  return {
    name: "REX.BIN", meshes: [{ textureName: "REX.RAW", positions: frames[0].meshes[0].positions }],
    frameNames: frameYs.map((_, i) => `REX${i}.BIN`), frameSeconds, keyframes: frames,
  };
}

test("an animated model's key frames as collision soups", () => {
  const kf = keyframedCollisionSoup(animated([0, 4]));
  assert.equal(kf.frameTicks, 32768);
  assert.equal(kf.frames.length, 2);
  assert.equal(kf.frames[0].length, 12 * 9);
  // The second frame 4 ft higher; z back in the game frame.
  assert.equal(kf.frames[1][1] - kf.frames[0][1], 4);
  assert.equal(kf.frames[0][2], -slab(0)[2]);
  // CP4 takes the first 16 frames of a record.
  assert.equal(keyframedCollisionSoup(animated(Array.from({ length: 20 }, (_, i) => i))).frames.length, KEYFRAMED_COLLISION_FRAMES);
  // No frame time, a frame missing, a still model: none.
  assert.equal(keyframedCollisionSoup(animated([0, 4], null)), null);
  assert.equal(keyframedCollisionSoup({ ...animated([0, 4]), frameNames: ["A", "B", "C"] }), null);
  assert.equal(keyframedCollisionSoup({ name: "BOX", meshes: [{ positions: slab() }] }), null);
});

function session({ rules = "cp4", cp4Collision = "triangles", keyframed = true, race = null } = {}) {
  const kf = keyframedCollisionSoup(animated([0, 4]));
  return createSession({
    heights: new Uint8Array(65536).fill(50).buffer, clr: new Uint8Array(131072).buffer, textureValues: new Uint8Array(256).buffer,
    boxes: [{
      positionFt: [1000, 120, 1000], theta: 0, phi: 0, psi: 0, sizeFt: null, mass: 0, type: 0, priority: 0,
      bounds: { min: [-20, -2, -20], max: [20, 2, 20] }, sitIndex: 0, modelName: "REX.BIN", bvel: null, hitSound: null,
    }],
    waterLevelFt: 0, weather: 0, difficulty: 1, rules, cp4Collision,
    collisionSoups: { "REX.BIN": { positions: kf.frames[0], surfaceTypes: new Int16Array(12).fill(800) } },
    keyframedSoups: keyframed ? { "REX.BIN": kf } : null,
    trucks: [{ truck: {}, start: { pos: [500, 110, 500], heading: 0 }, autopilot: false }], race,
  });
}

test("under the CommPatch4 physics an animated box collides by its moving triangles, and is no surface", () => {
  const s = session();
  const shape = s.levelBoxes[0].shape;
  assert.equal(shape?.keyframed, true);
  assert.equal(shape.clock, 0);
  // The deck's surface type does not count: a moving shape is no .SRF surface.
  assert.equal(s.ground.tireSurface?.(1000, 123, 1000) ?? null, null);
  assert.equal(session({ keyframed: false }).ground.tireSurface(1000, 123, 1000), 800);
});

test("Classic boxes, the OpenMTM2 physics and no key frames keep the old shapes", () => {
  assert.equal(session({ cp4Collision: "classic" }).levelBoxes[0].shape, undefined);
  assert.notEqual(session({ keyframed: false }).levelBoxes[0].shape?.keyframed, true);
  assert.equal(session({ rules: "omtm2" }).levelBoxes[0].shape, undefined);
});

test("the pose moves one tick before each tick's physics, and the reply draws it on that clock", () => {
  const s = session();
  const shape = s.levelBoxes[0].shape;
  const top = () => Math.max(...Array.from(shape.tris).filter((_, i) => i % 3 === 1));
  let r = null;
  // At most four ticks a frame (CP4_EXE_ANALYSIS.md 10.2).
  for (const at of [0.16, 0.32, 0.42]) r = s.advance(at, null);
  assert.equal(shape.clock, 10 * 0xa3d);
  assert.ok(top() > 2, `the deck has risen: ${top()}`);
  // Drawn between the last two ticks: the clock less a tick, plus the time past the last one.
  const tick = 0xa3d / 65536;
  assert.ok(Math.abs(r.keyframeClock - (9 * tick + (0.42 - 10 * tick))) < 1e-9, `${r.keyframeClock}`);
  assert.equal(session({ cp4Collision: "classic" }).advance(0.1, null).keyframeClock, null);
});
