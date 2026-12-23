// Tiny trucks (docs/EXTENSIONS.md; game/extensions/tiny.js, game/truck-scale.js).
import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../src/vendor/openphotex/sim/mtm2/index.js";
import * as E from "../src/vendor/openphotex/sim/evo/index.js";
import * as Cp from "../src/vendor/openphotex/sim/cpr/index.js";
import { createSession } from "../src/worker/sim-worker.js";
import { extensionById, extensionTruckScale } from "../src/game/extensions/loader.js";
import { fullHull, scaleParts, scaleTire, scaleTruckParams } from "../src/game/truck-scale.js";
import { TINY_SCALE } from "../src/game/extensions/tiny.js";
import { createChaseCamera } from "../src/game/cameras.js";

const HUBS = [[4, -4, 6], [-4, -4, 6], [4, -4, -6], [-4, -4, -6]];
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} against ${b}`);

/** A truck standing, then driven flat out, on level dirt. */
function drive(truckScale, seconds, rules = "mtm2", steer = 0) {
  const session = createSession({
    heights: new Uint8Array(65536).fill(50).buffer, clr: new Uint8Array(131072).buffer, textureValues: new Uint8Array(256).buffer,
    boxes: [], waterLevelFt: 0, weather: 0, difficulty: 1, rules, race: null, truckScale,
    trucks: [{ truck: { anchors: HUBS }, start: { pos: [2000, 110, 2000], heading: 0 }, autopilot: false }],
  });
  let r, time = 0;
  const run = (s, input) => { for (let k = 0; k < s * 20; k++) r = session.advance(time += 0.05, input); };
  run(3, {});
  const rest = { y: session.state.pos[1], up: session.state.matrix[4] };
  run(seconds, { accelerate: true, joystick: steer ? { x: steer, y: -1, deadZone: 0.1 } : null });
  return { session, r, rest, params: session.params ?? null };
}

test("Tiny trucks races the track's own race with trucks a quarter of their size", () => {
  const tiny = extensionById("tiny");
  assert.equal(tiny.keepsRace, true);
  assert.equal(extensionTruckScale(tiny), TINY_SCALE);
  assert.equal(TINY_SCALE, 0.25);
  assert.equal(extensionTruckScale(extensionById("combat")), 1);
  assert.equal(extensionTruckScale(null), 1);
  assert.ok(tiny.acceptsTrack({ file: "A.SIT", raceType: "rally" }));
  assert.ok(!tiny.acceptsTrack({ file: "A.SIT", raceType: "drag" }));
});

test("a scaled truck keeps its weight, its push and its road speed for an engine speed", () => {
  const full = S.createTruckParams({ wheelAnchors: HUBS }, {}), p = scaleTruckParams(full, 0.25);
  assert.equal(scaleTruckParams(full, 1), full);
  assert.equal(p.massSlug, full.massSlug);
  near(p.hubs[0][0], full.hubs[0][0] / 4);
  near(p.tireRadiusFt, full.tireRadiusFt / 4);
  near(p.transferRatio / p.tireRadiusFt, full.transferRatio / full.tireRadiusFt);
  // The same load over a quarter of the sag, damped alike.
  near(p.spring[0] * p.sagFt, full.spring[0] * full.sagFt, 1e-6);
  near(p.damper[0] / Math.sqrt(p.spring[0]), full.damper[0] / Math.sqrt(full.spring[0]), 1e-9);
  near(p.inertia[1], full.inertia[1] / 16, 1e-9);
  assert.equal(full.hubs[0][0], S.createTruckParams({ wheelAnchors: HUBS }, {}).hubs[0][0], "the truck's own figures are left alone");
});

test("an Evo vehicle's final drive and a CPR car's gears and dampers go with it", () => {
  const spec = E.evoSpecFromMtm2({ wheelAnchors: HUBS, scrapePoints: [] });
  const evo = E.createEvoParams(spec, E.EVO1_RULES ?? E.evoRules?.(1) ?? { defaultCgZ: 0 });
  near(scaleTruckParams(evo, 0.25).evo.spec.finalDrive, evo.evo.spec.finalDrive / 4);
  const cpr = Cp.createCprParams(Cp.cprSpec(HUBS, []));
  const small = scaleTruckParams(cpr, 0.25);
  near(small.cpr.gears[0], cpr.cpr.gears[0] / 4);
  near(small.cpr.wheelRate[0], cpr.cpr.wheelRate[0] * 4);
  near(small.cpr.spec.setup.dampingSlowBump[0], cpr.cpr.spec.setup.dampingSlowBump[0] * 2);
});

test("a tire's size and a destructible truck's parts", () => {
  assert.deepEqual(scaleTire(null, 0.25), { radiusFt: 0.75, widthFt: 1 });
  assert.equal(scaleTire(null, 1), null);
  assert.deepEqual(scaleParts([{ box: { min: [-4, 0, 0], max: [4, 4, 8] }, pivot: [0, 4, 8], zones: [1] }], 0.25), [{ box: { min: [-1, 0, 0], max: [1, 1, 2] }, pivot: [0, 1, 2], zones: [1] }]);
  assert.equal(scaleParts(null, 0.25), null);
});

for (const rules of ["mtm2", "omtm2", "evo2"]) {
  test(`a tiny truck stands and drives under ${rules} physics as fast as a full one`, () => {
    const full = drive(1, 12, rules), tiny = drive(0.25, 12, rules);
    const speed = (d) => Math.hypot(d.session.state.bvel[0], d.session.state.bvel[2]);
    assert.ok(tiny.rest.up > 0.99 && tiny.session.state.matrix[4] > 0.95, "on its wheels");
    near((tiny.rest.y - 100) * 4, full.rest.y - 100, 0.6);
    assert.ok(Math.abs(speed(tiny) / speed(full) - 1) < 0.1);
    const turn = drive(0.25, 6, rules, 0.5);
    assert.ok(turn.session.state.matrix[4] > 0.8, "a hard turn does not roll it over");
  });
}

test("the chase cameras stand a quarter as far off and aim a quarter as high", () => {
  const at = (truckScale, mode) => createChaseCamera().update(mode, [0, 100, 0], 0, () => 0, 0.016, { truckScale });
  for (const mode of [1, 2, 17]) {
    const full = at(1, mode), tiny = at(0.25, mode);
    for (let k = 0; k < 3; k++) near((tiny.position[k] - [0, 100, 0][k]) * 4, full.position[k] - [0, 100, 0][k], 1e-9);
  }
});

test("a checkpoint judges a tiny truck by the full-size hull standing in its place", () => {
  const params = { tireRadiusFt: 0.75, hubs: [[1, -1, 2], [-1, -1, 2], [1, -1, -2], [-1, -1, -2]] };
  const points = new Float64Array(48);
  points[1] = 1; points[37] = 7;
  const judged = fullHull(points, params, 0.25);
  // 4 ft over an origin that stands 7 ft up, seen from one that stands 1.75 ft up.
  assert.equal(judged[1], 4 + 7 - 1.75);
  assert.equal(judged[37], 7);
  assert.equal(points[1], 1);
  assert.deepEqual(fullHull(points, params, 1), points);
});
