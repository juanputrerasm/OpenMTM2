/*
  Community Patch 4 beta 0.54 hotfix 4 (docs/CP4_EXE_ANALYSIS.md 21; its author published no source code): the session
  reports its surface boxes, the chase cameras keep their line of sight out of the surface models and follow a truck
  round a loop of them, the racing line lies on them, and in a CP4 room the host's cancel ends the results barrier.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { createSession } from "../src/worker/sim-worker.js";
import {
  clearSight, createLineHeights, createLoopView, LOOP_VIEW, RACE_LINE_SURFACE, SURFACE_SIGHT, surfaceModelsFromBuild,
} from "../src/game/surface-models.js";
import { raceLinePoints, RACE_LINE_MAX_PIECES } from "../src/game/race-line.js";
import { createChaseCamera } from "../src/game/cameras.js";
import { createLoopbackNetwork } from "./helpers/loopback-transport.mjs";
import { createLegacySession } from "../src/net/legacy-session.js";
import { PROFILES, EXIT_CANCELLED } from "../src/net/vendor/mtmnet/mtm2-packets.js";

/** A closed box's triangles, half sizes `h`, centred on the origin. */
function boxSoup(h) {
  const c = (x, y, z) => [x * h[0], y * h[1], z * h[2]];
  const quads = [
    [c(-1, 1, -1), c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1)], [c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1)],
    [c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1), c(1, -1, -1)], [c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)],
    [c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)], [c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), c(1, -1, 1)],
  ];
  return Float32Array.from(quads.flatMap(([a, b, d, e]) => [...a, ...b, ...d, ...a, ...d, ...e]));
}
const placed = (name, pos, half, extra = {}) => ({
  positionFt: pos, theta: 0, phi: 0, psi: 0, sizeFt: null, mass: 0, type: 0, priority: 0,
  bounds: { min: half.map((v) => -v), max: half }, sitIndex: 0, modelName: name, bvel: null, hitSound: null, ...extra,
});

// A deck with a .SRF (typed faces), one without, and a pushable crate with one: only the first is a surface box.
const DECK = { positions: boxSoup([20, 2, 20]), surfaceTypes: new Int16Array(12).fill(100) };
const PLAIN = { positions: boxSoup([20, 2, 20]), surfaceTypes: null };
const build = {
  sim: {
    cp4Track: true,
    collisionSoups: { DECK, PLAIN, CRATE: { positions: boxSoup([2, 2, 2]), surfaceTypes: new Int16Array(12).fill(100) } },
    boxes: [
      placed("DECK", [1000, 120, 1000], [20, 2, 20], { sitIndex: 0 }),
      placed("PLAIN", [2000, 120, 1000], [20, 2, 20], { sitIndex: 1 }),
      placed("CRATE", [3000, 102, 1000], [2, 2, 2], { sitIndex: 2, mass: 5 }),
    ],
  },
};

function session(rules, cp4Collision = "triangles", flags = { cp4TrackTriangles: true }) {
  return createSession({
    heights: new Uint8Array(65536).fill(50).buffer, clr: new Uint8Array(131072).buffer, textureValues: new Uint8Array(256).buffer,
    boxes: build.sim.boxes, waterLevelFt: 0, weather: 0, difficulty: 1, rules, cp4Collision,
    collisionSoups: build.sim.collisionSoups, ...flags,
    trucks: [{ truck: {}, start: { pos: [500, 110, 500], heading: 0 }, autopilot: false }], race: null,
  });
}

test("the session reports the static .SRF models it registered as surface boxes (21.1)", () => {
  assert.deepEqual(session("cp4").surfaceBoxSources(), [0]);
  assert.deepEqual(session("omtm2").surfaceBoxSources(), [0]);
  // No triangles, no surfaces: the MTM2 physics, and CP4 collisions as Classic boxes.
  assert.deepEqual(session("mtm2").surfaceBoxSources(), []);
  assert.deepEqual(session("cp4", "classic").surfaceBoxSources(), []);
});

test("the OpenMTM2 physics on any track: its surface models collide by their triangles (OpenMTM2's rule)", () => {
  assert.deepEqual(session("omtm2", "triangles", { surfaceTriangles: true }).surfaceBoxSources(), [0]);
  // Neither flag (MTM2 or MTM1 physics, Classic boxes): the game's boxes.
  assert.deepEqual(session("omtm2", "triangles", {}).surfaceBoxSources(), []);
  // The flag is the OpenMTM2 physics' own.
  assert.deepEqual(session("mtm2", "triangles", { surfaceTriangles: true }).surfaceBoxSources(), []);
});

const mesh = surfaceModelsFromBuild(build, [0], { terrainHeight: () => 100 });

test("the surface models: the boxes the session named, met either side", () => {
  assert.equal(mesh.boxes.length, 1);
  assert.equal(surfaceModelsFromBuild(build, [], { terrainHeight: () => 100 }), null);
  // Down onto the deck's top (122 ft) and up into its underside (118 ft).
  assert.ok(Math.abs(mesh.segmentHit([1000, 130, 1000], [1000, 110, 1000]) - 8 / 20) < 1e-6);
  assert.ok(Math.abs(mesh.segmentHit([1000, 110, 1000], [1000, 130, 1000]) - 8 / 20) < 1e-6);
  assert.equal(mesh.segmentHit([2000, 130, 1000], [2000, 110, 1000]), null, "no .SRF, no surface model");
});

test("the line of sight: from 1 ft over the truck to 1.5 ft short of the first surface face (21.3)", () => {
  assert.equal(SURFACE_SIGHT.liftFt, 1);
  assert.equal(SURFACE_SIGHT.marginFt, 1.5);
  const blocked = (a, b) => mesh.segmentHit(a, b);
  // A truck under the deck, the camera above it: the camera stops 1.5 ft under the deck's underside (118 ft).
  const cam = clearSight(blocked, [1000, 100, 1000], [1000, 140, 1000]);
  assert.ok(Math.abs(cam[1] - 116.5) < 1e-6, String(cam));
  // Nothing in the way, or no surface models: the camera as placed.
  assert.deepEqual(clearSight(blocked, [1500, 100, 1000], [1500, 140, 1000]), [1500, 140, 1000]);
  assert.deepEqual(clearSight(null, [1000, 100, 1000], [1000, 140, 1000]), [1000, 140, 1000]);
});

/** A truck matrix (row-major, body to world) rolled `a` about the forward (z) axis: up = (-sin a, cos a, 0). */
const rolled = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];

test("the chase view on a loop: the states, the share and the truck's own frame (21.4)", () => {
  assert.deepEqual([LOOP_VIEW.leave, LOOP_VIEW.stay, LOOP_VIEW.flip, LOOP_VIEW.probeFt], [0.5, 0.95, 0.1, 10]);
  const always = () => 0.5, never = () => null;
  const view = createLoopView();
  const at = (u, blocked, dt = 0.1) => view.update({ pos: [0, 0, 0], matrix: rolled(Math.acos(u)), dist: 20, pitch: 0, offset: 0, dt, blocked });
  // Upright: nothing.
  assert.equal(at(1, always).share, 0);
  // Tipped to u = 0.3 over a surface model: state 1, wanted (0.5 - 0.3) / 0.4 = 0.5, eased by 4 x 0.1.
  let r = at(0.3, always);
  assert.ok(Math.abs(r.share - 0.4 * 0.5) < 1e-9);
  // Upside down: state 2, wanted min((0.95 + 1) / 0.3, 1) = 1.
  const before = r.share;
  r = at(-1, always);
  assert.ok(Math.abs(r.share - (before + 0.4 * (1 - before))) < 1e-9);
  // Upside down, the camera 20 ft behind in the truck's frame: forward is +z, so it stands at -20 z.
  assert.ok(Math.abs(r.position[2] + 20) < 1e-9 && Math.abs(r.position[0]) < 1e-9);
  // Coming back up past 0.95 lets go (the share eases out); no surface model under the truck lets go too.
  r = at(0.97, always);
  assert.ok(r.share < before + 0.4 * (1 - before));
  const other = createLoopView();
  assert.equal(other.update({ pos: [0, 0, 0], matrix: rolled(Math.PI), dist: 20, pitch: 0, offset: 0, dt: 0.1, blocked: never }).share, 0);
  // The ease takes at most a quarter second of a frame.
  const slow = createLoopView();
  assert.ok(Math.abs(slow.update({ pos: [0, 0, 0], matrix: rolled(Math.PI), dist: 20, pitch: 0, offset: 0, dt: 5, blocked: always }).share - 1) < 1e-9);
});

test("the chase view on a loop: pitch up the truck's up axis, heading offset round it", () => {
  const view = createLoopView();
  // Upside down (up = (0, -1, 0) rolled 180 degrees), pitch 30 degrees: 10 ft along the truck's up, i.e. down.
  const r = view.update({ pos: [0, 100, 0], matrix: rolled(Math.PI), dist: 20, pitch: Math.PI / 6, offset: 0, dt: 1, blocked: () => 0.5 });
  assert.ok(Math.abs(r.position[1] - 90) < 1e-9, String(r.position));
  assert.ok(Math.abs(r.position[2] + 20 * Math.cos(Math.PI / 6)) < 1e-9);
});

test("the chase camera takes the loop view and the line of sight when given surface models", () => {
  const plain = createChaseCamera(), cp4 = createChaseCamera();
  const flat = () => 0;
  // Upright over open ground: the same view.
  const a = plain.update(1, [0, 10, 0], 0, flat, 1 / 60);
  const b = cp4.update(1, [0, 10, 0], 0, flat, 1 / 60, { surfaces: () => null, matrix: rolled(0) });
  assert.deepEqual(b.position, a.position);
  // Upside down over a surface model for a second: the camera moves into the truck's frame, under it.
  let v;
  for (let i = 0; i < 60; i++) v = cp4.update(1, [0, 500, 0], 0, flat, 1 / 60, { surfaces: (p, q) => (q[1] > p[1] ? 0.9 : null), matrix: rolled(Math.PI) });
  assert.ok(v.position[1] < 500, String(v.position));
});

test("the racing line: a closed line through the straights' ends, at most 128 pieces a line (21.5)", () => {
  assert.equal(RACE_LINE_MAX_PIECES, 128);
  const ground = () => 10;
  const pts = raceLinePoints([{ startFt: [0, 0, 0], endFt: [100, 0, 0] }], createLineHeights(ground, null));
  // 100 ft out and 100 ft back: 5 pieces each way, 0.35 ft over the ground.
  assert.equal(pts.length, 2 * 10);
  assert.deepEqual(pts[0], [0, 10.35, 0]);
  assert.deepEqual(pts[9], [100, 10.35, 0]);
  assert.deepEqual(pts.at(-1), [0, 10.35, 0]);
  // Two straights: the chord from the first's end to the second's start is drawn too.
  const two = raceLinePoints([{ startFt: [0, 0, 0], endFt: [48, 0, 0] }, { startFt: [48, 0, 48], endFt: [0, 0, 48] }], createLineHeights(ground, null));
  assert.equal(two.length, 2 * 3 * 4);
  assert.equal(raceLinePoints([{ startFt: [0, 0, 0], endFt: [10000, 0, 0] }], createLineHeights(ground, null)).length, 2 * 2 * 128);
  // A course entry of another type is not a straight.
  assert.deepEqual(raceLinePoints([{ startFt: [0, 0, 0], endFt: [100, 0, 0], ctype: 2 }], ground), []);
});

test("the racing line's heights: the surface under the line, kept near the last, the ground's when it jumps (21.5)", () => {
  assert.deepEqual(Object.values(RACE_LINE_SURFACE), [6, 24, 12, 30, 40, 30]);
  const blocked = (a, b) => mesh.segmentHit(a, b);
  const terrain = () => 100;
  // On the deck (top 122) with the course's height 121: the deck.
  let h = createLineHeights(terrain, blocked);
  assert.ok(Math.abs(h(1000, 1000, 121) - 122) < 1e-6);
  // The course's height far above the deck (130 - 24 > 122): the deck is not looked for there; with no last, the ground.
  h = createLineHeights(terrain, blocked);
  assert.equal(h(1000, 1000, 160), 100);
  // With a last height on the deck, the deck is found again near it (122 within 12 up, 30 down of 122).
  assert.ok(Math.abs(h(1000, 1000, 121) - 122) < 1e-6);
  assert.ok(Math.abs(h(1000, 1000, 160) - 122) < 1e-6, "kept near the last");
  // Off the deck, the ground 22 ft under the last: under 30, the ground.
  assert.equal(h(2000, 1000, 160), 100);
  // Without surface models: the ground, always.
  assert.equal(createLineHeights(terrain, null)(1000, 1000, 121), 100);
});

test("the racing line's holds: the last height over a drop of more than 30 ft, the ground over a jump of more than 40", () => {
  let surface = null;
  const blocked = (a, b) => (surface === null || surface > a[1] || surface < b[1] ? null : (a[1] - surface) / (a[1] - b[1]));
  let ground = 100;
  const h = createLineHeights(() => ground, blocked);
  surface = 150;
  assert.equal(h(0, 0, 150), 150);
  surface = null;
  // The ground 50 ft under the last height, no surface: the last is held.
  assert.equal(h(0, 0, 150), 150);
  ground = 140;
  assert.equal(h(0, 0, 150), 140, "within 30 ft: the ground");
  // A surface 60 ft over the last (found under the line's own height) with the ground nearer the last: the ground.
  surface = 200;
  assert.equal(h(0, 0, 200), 140);
});

test("a CP4 room: the host's cancel (0x0e 9) ends the results barrier without results (21.6)", async () => {
  const network = createLoopbackNetwork();
  const sessions = ["Host", "Ann", "Ben"].map((name) => createLegacySession({
    transport: network.join(name), me: { name, truck: "BIGFOOT.TRK", skill: 1 }, hasTrack: () => true, trackCrc: async () => 0x1234, profile: PROFILES.cp4,
  }));
  network.flush();
  const [host, ann, ben] = sessions;
  host.setTrack({ sit: "TPARK.SIT", name: "Farm Road 29" });
  ann.setReady(true);
  ben.setReady(true);
  network.flush();
  host.start();
  network.flush();
  // Ann waits on Ben's results; the host cancels the game meanwhile.
  const waiting = ann.raceLink().exchangeResults({ laps: 3, total: 190, best: 61 });
  network.flush();
  host.raceLink().finish(EXIT_CANCELLED);
  network.flush();
  const got = await waiting;
  assert.equal(got.cancelled, true);
});
