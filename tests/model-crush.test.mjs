// Vehicles that crush by their model's own record (Community Patch 4 beta 0.56's MCRU, docs/CP4_056_FEATURES.md 5.1):
// the decoder keeps the crushed places, the session makes a crush car of the box, and its dents follow the tires.

import test from "node:test";
import assert from "node:assert/strict";
import { decodeModel } from "../src/worker/models.js";
import { createSession, crushShare } from "../src/worker/sim-worker.js";
import { refineCar } from "../src/game/car-crush.js";
import { createModelCrush, MODEL_CRUSH } from "../src/game/model-crush.js";
import { createCrushedCars } from "../src/game/crush-effects.js";

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

/** A box of loose triangles from `min` to `max`, crushed to `flatTop` in height. */
function boxMesh(min, max, flatTop) {
  const c = (i) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]];
  const faces = [[[2, 6, 7, 3], [0, 1, 0]], [[0, 1, 5, 4], [0, -1, 0]], [[0, 4, 6, 2], [-1, 0, 0]], [[1, 3, 7, 5], [1, 0, 0]], [[0, 2, 3, 1], [0, 0, -1]], [[4, 5, 7, 6], [0, 0, 1]]];
  const positions = [], normals = [], uvs = [], crushed = [];
  for (const [[a, b, d, e], n] of faces) for (const i of [a, b, d, a, d, e]) {
    const p = c(i);
    positions.push(...p); normals.push(...n); uvs.push(p[0], p[2]);
    crushed.push(p[0], p[1] === max[1] ? flatTop : p[1], p[2]);
  }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), crushed: Float32Array.from(crushed) };
}
const car = () => refineCar([[boxMesh([-3, 0, -8], [3, 5, 8], 1.5)]], 1, MODEL_CRUSH)[0];
/** The drawn height of the car's top about (x, z). */
const topAt = (meshes, x, z, r = 0.8) => {
  let y = -Infinity;
  for (const { positions: p } of meshes) for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - x) < r && Math.abs(p[i + 2] - z) < r) y = Math.max(y, p[i + 1]);
  return y;
};
const tire = (x, bottom, z, from = null) => ({ hub: [x, bottom + 3, z], axle: [1, 0, 0], radius: 3, width: 2, from });

test("a model's crushed places are kept beside its own, in the scene's frame", () => {
  const V = [0, 0, 0, 512, 0, 0, 0, 1024, 256], F = [0, 200, 0, 512, 0, 0, 0, 300, 256];
  // A flat-coloured face (MRGL_FACET's form differs by type: 0x19, solid colour) over the three vertices.
  const face = [0x19, 3, 0, 0, 65536, 0, 0, 1, 2];
  const record = [1, 0, 300, 0, 0, 0, 0, 3, ...[0, 1, 2].flatMap((i) => [...F.slice(i * 3, i * 3 + 3), 0]), 92, 0x5552434d, 0];
  const words = [20, 65536, 2, 0, 3, ...V, ...face, 0, ...record];
  const model = decodeModel(new Uint8Array(Int32Array.from(words).buffer), "CAR.BIN");
  // 1/256 ft a word at this scale.
  near(model.crush.sinkFt, 300 / 256);
  for (const mesh of model.meshes) {
    assert.equal(mesh.crushed.length, mesh.positions.length);
    for (let i = 0; i < mesh.positions.length; i += 3) if (mesh.positions[i + 1] === 4) { near(mesh.crushed[i + 1], 300 / 256); near(mesh.crushed[i + 2], -1); }
  }
  assert.ok(model.meshes.length, "the face was read");
  assert.equal(decodeModel(new Uint8Array(Int32Array.from([20, 65536, 2, 0, 3, ...V, ...face, 0]).buffer), "CAR.BIN").crush, undefined);
});

test("splitting a mesh splits its crushed places alike", () => {
  const [mesh] = car();
  assert.equal(mesh.crushed.length, mesh.positions.length);
  for (let i = 0; i < mesh.positions.length; i += 3) near(mesh.crushed[i + 1], (mesh.positions[i + 1] / 5) * 1.5, 1e-5);
});

test("a tire presses the metal down to itself, there and little elsewhere", () => {
  const meshes = car(), shape = createModelCrush(meshes), was = meshes[0].normals.slice();
  assert.equal(shape.update(0), null);
  shape.press(tire(0, 3, 5));
  const lost = shape.update(0);
  assert.ok(lost.volume > 0 && Math.abs(lost.pos[2] - 5) < 1);
  const under = topAt(meshes, 0, 5);
  assert.ok(under < 3.3 && under > 2.5, `pressed to ${under}`);
  assert.equal(topAt(meshes, 0, -6), 5);
  assert.ok(meshes[0].normals.some((v, i) => v !== was[i]));
  // The same tire again changes nothing, and lifted off it the dent stays.
  shape.press(tire(0, 3, 5));
  assert.equal(shape.update(0), null);
  shape.press(tire(0, 4.5, 5));
  assert.equal(shape.update(0), null);
  assert.ok(shape.cabLost > 0 && shape.cabLost < 0.5);
});

test("it never goes past the crushed shape, and a tire's whole way is pressed", () => {
  const meshes = car(), shape = createModelCrush(meshes);
  shape.press(tire(0, -2, 7, [0, 1, -7]));
  shape.update(1);
  for (const z of [-6, -2, 2, 6]) near(topAt(meshes, 0, z, 0.5), 1.5, 0.05);
  for (const { positions, crushed } of meshes) for (let i = 1; i < positions.length; i += 3) assert.ok(positions[i] >= crushed[i] - 1e-5);
  // Put there from far off: only where it now stands.
  const other = car(), put = createModelCrush(other);
  put.press(tire(0, 1, 6, [0, 1, -20]));
  put.update(0);
  assert.equal(topAt(other, 0, -6), 5);
});

test("a hull point presses a narrow place", () => {
  const meshes = car(), shape = createModelCrush(meshes);
  shape.pressPoint([0.5, 3, 0.5]);
  assert.ok(shape.update(0).volume > 0);
  assert.ok(topAt(meshes, 0.5, 0.5) < 4.5);
  assert.equal(topAt(meshes, 0, 6), 5);
});

test("crushed unseen it goes down evenly; back in time it is whole again", () => {
  const meshes = car(), shape = createModelCrush(meshes), first = meshes[0].positions.slice();
  shape.update(0.5);
  near(topAt(meshes, 0, 0), 3.25, 1e-4);
  near(shape.cabLost, 0.5, 1e-9);
  shape.update(0);
  assert.deepEqual(meshes[0].positions, first);
});

const session = (rules) => createSession({
  heights: new Uint8Array(65536).fill(50).buffer, weather: 0, difficulty: 1, ramps: [], course: [], rules,
  boxes: [{ positionFt: [500, 100, 500], theta: 0, phi: 0, psi: 0, sizeFt: null, mass: 0, type: 5, priority: 0, bounds: { min: [-7, 0, -15], max: [7, 6, 15] }, sitIndex: 0, bvel: null, modelName: "CAR.BIN", crush: { car: 0, sinkFt: 2.5 } }],
  trucks: [{ truck: {}, start: { pos: [500, 114, 500], heading: 0 }, autopilot: false }],
});

test("under the CommPatch4 and OpenMTM2 physics the vehicle is a crush car; under MTM2's a solid box", () => {
  for (const rules of ["omtm2", "cp4"]) {
    const s = session(rules);
    assert.equal(s.crushCars.length, 1);
    assert.equal(s.levelBoxes.length, 0);
    for (let i = 0; i < 300; i++) s.step({});
    assert.ok(crushShare(s.crushCars[0]) > 0.3, `${rules}: crushed ${crushShare(s.crushCars[0])}`);
    assert.ok(s.state.pos[1] > 103 && Number.isFinite(s.state.pos[1]), `${rules}: stands at ${s.state.pos[1]}`);
  }
  const solid = session("mtm2");
  assert.equal(solid.crushCars.length, 0);
  assert.equal(solid.levelBoxes.length, 1);
});

test("a car the simulation keeps solid is not dented, and without the option nothing flies off", () => {
  const matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 500, 100, -500, 1];
  const run = (shares, bare) => {
    const body = car(), cars = createCrushedCars([{ crushCar: 0, record: true, bare, matrix, colour: [90, 20, 20], body, cab: null, cabOffset: [0, 0, 0] }]);
    const hubs = [[498, 104.5, 505], [502, 104.5, 505], [498, 104.5, 495], [502, 104.5, 495]];
    const out = cars.frame({ dt: 1 / 60, shares, trucks: [{ hubs, radius: 3, width: 2, points: [[500, 102, 500]] }], near: (p) => p, floorAt: () => 100 });
    return { out, cars, body };
  };
  const solid = run([], false);
  assert.equal(solid.out.changed.length, 0);
  const full = run([0], false), bare = run([0], true);
  assert.equal(full.out.changed.length, 1);
  assert.ok(topAt(full.body, 2, -5) < 2.2, "under the front right tire (the scene mirrors z)");
  assert.ok(full.cars.shards.length > 0);
  assert.equal(bare.cars.shards.length + bare.cars.puffs.length + bare.out.sparks.length, 0);
  assert.equal(bare.out.sounds.length, 1);
});
