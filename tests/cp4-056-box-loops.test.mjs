/*
  Community Patch 4 beta 0.56's loops built of flat boxes (docs/CP4_056_FEATURES.md 5.3; its author published no source
  code): the session finds them under the OpenMTM2 and CommPatch4 physics, and the chase cameras meet them.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { createSession, OMTM2_EXTRAS } from "../src/worker/sim-worker.js";
import { cameraSight, clearSight, loopPlatesFromBuild } from "../src/game/surface-models.js";

const R = 45, CY = 100 + R, CZ = 1000;
/** A ring of 24 flat boxes facing in, after a crate with a model and a flat slab beside it. */
const placed = (pos, theta, sizeFt, extra = {}) => ({
  positionFt: pos, theta, phi: 0, psi: 0, sizeFt, mass: 0, type: 0, priority: 0, bounds: null, sitIndex: 0, modelName: "", bvel: null, hitSound: null, ...extra,
});
const boxes = [
  placed([3000, 102, 1000], 0, null, { modelName: "CRATE", bounds: { min: [-2, -2, -2], max: [2, 2, 2] } }),
  placed([3000, 100, 2000], 0, [40, 40, 1]),
  ...Array.from({ length: 24 }, (_, i) => {
    const a = (i * 15 * Math.PI) / 180;
    // A box turned by theta about x has its top toward (0, cos, -sin) or (0, cos, sin): the ring is the same either way round.
    return placed([1000, CY - Math.cos(a) * (R + 0.5), CZ + Math.sin(a) * (R + 0.5)], -a, [2 * (R + 1) * Math.tan(Math.PI / 24) + 0.4, 60, 1]);
  }),
];
const build = { sim: { boxes } };
const RING = Array.from({ length: 24 }, (_, i) => i + 2);

function session(rules, extra = {}, list = boxes) {
  return createSession({
    heights: new Uint8Array(65536).fill(50).buffer, clr: new Uint8Array(131072).buffer, textureValues: new Uint8Array(256).buffer,
    boxes: list, waterLevelFt: 0, weather: 0, difficulty: 1, rules, ...extra,
    trucks: [{ truck: {}, start: { pos: [500, 110, 500], heading: 0 }, autopilot: false }], race: null,
  });
}

test("the session finds the loop under the OpenMTM2 and CommPatch4 physics only", () => {
  const s = session("omtm2");
  assert.deepEqual(s.loopBoxSources(), RING);
  assert.ok(s.levelBoxes.slice(2).every((b) => b.loop) && !s.levelBoxes[0].loop && !s.levelBoxes[1].loop);
  assert.deepEqual(session("cp4").loopBoxSources(), RING);
  assert.deepEqual(session("cp4", { cp4Collision: "classic" }).loopBoxSources(), []);
  assert.deepEqual(session("mtm2").loopBoxSources(), []);
  assert.deepEqual(session("mtm1").loopBoxSources(), []);
  assert.equal(OMTM2_EXTRAS.edgeDepthRadii, 2);
});

test("boxes with a model, or that move, make no loop", () => {
  const with_ = (extra) => session("omtm2", {}, boxes.map((b, i) => (i < 2 ? b : { ...b, ...extra }))).loopBoxSources();
  assert.deepEqual(with_({ modelName: "PLATE" }), []);
  assert.deepEqual(with_({ bvel: [0, 0, 10] }), []);
});

test("the chase cameras' line of sight stops at the loop's boxes and at surface models, whichever is nearer", () => {
  const plates = loopPlatesFromBuild(build, RING);
  assert.equal(plates.length, 24);
  const from = [1000, CY, CZ], to = [1000, CY - 2 * R, CZ];
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
  near(cameraSight(null, plates, 8192)(from, to), 0.5);
  near(cameraSight(() => 0.25, plates, 8192)(from, to), 0.25);
  near(cameraSight(() => 0.75, plates, 8192)(from, to), 0.5);
  near(cameraSight(() => null, plates, 8192)([1000 + 8192, CY, CZ], [1000 + 8192, CY - 2 * R, CZ]), 0.5);
  assert.equal(cameraSight(null, plates, 8192)(from, [1000, CY - R / 2, CZ]), null);
  // Without a loop the surface models' own, or nothing.
  const surface = () => 0.1;
  assert.equal(cameraSight(surface, []), surface);
  assert.equal(cameraSight(null, loopPlatesFromBuild(build, undefined)), null);
  // A camera outside the loop comes in to 1.5 ft from its side.
  const cam = clearSight(cameraSight(null, plates, 8192), [1000, CY, CZ], [1000, CY, CZ - 100]);
  assert.ok(cam[2] > CZ - R && cam[2] < CZ - R + 3, String(cam));
});
