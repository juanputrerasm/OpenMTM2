/* Realistic car crushing (src/game/car-crush.js): the split meshes, what a tire and the simulation's crush do to a car. */
import test from "node:test";
import assert from "node:assert/strict";
import { CAR_CRUSH, createCarCrush, crushMost, refineCar, refineMeshes } from "../src/game/car-crush.js";

/** A box as six faces with their own normals, from `min` to `max`. */
function box(min, max) {
  const positions = [], normals = [], uvs = [], indices = [];
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, first = positions.length / 3;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const p = [0, 0, 0], n = [0, 0, 0];
      p[axis] = side > 0 ? max[axis] : min[axis]; p[u] = a ? max[u] : min[u]; p[v] = b ? max[v] : min[v]; n[axis] = side;
      positions.push(...p); normals.push(...n); uvs.push(a, b);
    }
    indices.push(...(side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => first + i));
  }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), indices: Uint32Array.from(indices) };
}
/** The stock wreck's sizes: a body 6.26 by 2 by 15 ft, and a cab that stands 1.66 ft over it. */
const car = () => {
  const [body, cab] = refineCar([[box([-3.13, -1, -7.5], [3.13, 1, 7.5])], [box([-2.7, -2.34, -3], [2.7, 1.66, 3])]]);
  return { body, cab, car: createCarCrush({ body, cab, cabOffset: [0, 1, 0] }) };
};
const tops = (meshes, inside = () => true) => { let top = -Infinity; for (const { positions: p } of meshes) for (let i = 0; i < p.length; i += 3) if (inside(p[i], p[i + 1], p[i + 2])) top = Math.max(top, p[i + 1]); return top; };
/** A tire whose tread is at `y`, `x` off the car's middle, `z` along it; its axle across the car. */
const tire = (x, y, z) => ({ hub: [x, y + 3, z], axle: [1, 0, 0], radius: 3, width: 2 });

test("the most a cab can lose is down to 0.25 ft over the body", () => {
  assert.equal(crushMost(2, 4), 0.4375);
  assert.equal(crushMost(4, 4), 0);
  assert.equal(crushMost(2, 0), 0);
});

test("a split mesh has no long edge, keeps its area and has no gaps", () => {
  const whole = box([-3, -1, -7], [3, 1, 7]), [mesh] = refineMeshes([whole], 0.75);
  const p = mesh.positions, edges = new Map();
  let area = 0;
  const key = (i) => [0, 1, 2].map((k) => p[i * 3 + k].toFixed(4)).join();
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => mesh.indices[t + k]), at = v.map((i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
    const u = at[1].map((x, k) => x - at[0][k]), w = at[2].map((x, k) => x - at[0][k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    area += Math.hypot(...n) / 2;
    // Still wound the way its normal faces.
    assert.ok(n[0] * mesh.normals[v[0] * 3] + n[1] * mesh.normals[v[0] * 3 + 1] + n[2] * mesh.normals[v[0] * 3 + 2] > 0);
    for (let k = 0; k < 3; k++) {
      assert.ok(Math.hypot(...at[k].map((x, i) => x - at[(k + 1) % 3][i])) <= 0.75 + 1e-6);
      const e = [key(v[k]), key(v[(k + 1) % 3])].sort().join("|");
      edges.set(e, (edges.get(e) ?? 0) + 1);
    }
  }
  assert.ok(Math.abs(area - 2 * (6 * 2 + 6 * 14 + 2 * 14)) < 1e-3);
  assert.ok([...edges.values()].every((n) => n === 2), "every edge is met by two triangles");
});

test("many cars are split less finely", () => {
  const parts = [[box([-3, -1, -7], [3, 1, 7])]];
  const count = (n) => refineCar(parts, n)[0][0].indices.length / 3;
  assert.ok(count(1) <= CAR_CRUSH.mostTriangles);
  assert.ok(count(1000) <= CAR_CRUSH.allTriangles / 1000);
});

test("a car nothing has touched keeps its shape", () => {
  const { car: c, cab } = car(), was = cab[0].positions.slice();
  c.press(tire(0, 5, 0));
  assert.equal(c.update(0), null);
  assert.deepEqual(cab[0].positions, was);
  // Nor does a tire that stands on the ground beside it, or against it.
  c.press(tire(4, -1, 0));
  assert.equal(c.update(0), null);
});

test("the simulation's full crush alone brings the roof to 0.25 ft over the body", () => {
  const { car: c, cab } = car();
  const lost = c.update(1);
  assert.ok(lost.volume > 20 && Math.abs(lost.volume - lost.cabVolume) < 1e-9);
  const roof = tops(cab) + 1;
  assert.ok(roof <= 1.25 + 1e-6 && roof > 1.05, `the roof is at ${roof}`);
  assert.ok(c.cabLost > 0.8);
  // Nothing more to lose.
  assert.equal(c.update(1), null);
});

test("one wheel leaves a track: low where it went, higher beside it", () => {
  const { car: c, cab } = car();
  for (let z = -6, last = null; z <= 6; z += 0.8) {
    const t = tire(-1.8, 1.1, z);
    c.press({ ...t, from: last });
    last = t.hub;
    c.update((z + 6) / 12);
  }
  const under = tops(cab, (x) => x > -2.4 && x < -1.2) + 1, beside = tops(cab, (x) => x > 1.8) + 1;
  assert.ok(under < 1.25, `under the tire ${under}`);
  assert.ok(beside > under + 0.5, `beside it ${beside}`);
  // A second pass over the other side flattens it.
  for (let z = -6; z <= 6; z += 0.8) { c.press(tire(1.8, 1.1, z)); c.update(1); }
  assert.ok(tops(cab, (x) => x > 1.8) + 1 < 1.25);
});

test("the body dents where a tire sinks into it, and no lower than its middle", () => {
  const { car: c, body } = car();
  c.press(tire(0, 0.6, 5.5));
  const lost = c.update(0);
  assert.ok(lost.volume > 0 && lost.cabVolume < lost.volume);
  assert.ok(lost.pos[2] > 3);
  const dent = tops(body, (x, y, z) => Math.abs(x) < 0.5 && Math.abs(z - 5.5) < 0.4);
  assert.ok(dent < 0.4 && dent >= 0, `the dent is at ${dent}`);
  assert.ok(Math.abs(tops(body, (x, y, z) => z < -5) - 1) < 1e-6, "its other end is as it was");
  for (const { positions, normals } of body) {
    for (let i = 0; i < positions.length; i += 3) {
      assert.ok(positions[i + 1] >= -1 - 1e-6);
      assert.ok(Math.abs(Math.hypot(normals[i], normals[i + 1], normals[i + 2]) - 1) < 1e-3);
    }
  }
});

test("the crush going back makes the car whole again", () => {
  const { car: c, cab } = car(), was = cab[0].positions.slice();
  c.press(tire(0, 1.1, 0));
  c.update(1);
  assert.notDeepEqual(cab[0].positions, was);
  c.update(0);
  assert.deepEqual(cab[0].positions, was);
  assert.equal(c.cabLost, 0);
});

test("reset takes the dents out, and keeps the crush it is given", () => {
  const { car: c, cab, body } = car(), whole = body[0].positions.slice();
  c.press(tire(0, 0.6, 5.5));
  c.update(0);
  assert.notDeepEqual(body[0].positions, whole);
  c.reset();
  c.update(0);
  assert.deepEqual(body[0].positions, whole);
  c.reset();
  assert.equal(c.update(0), null, "nothing to take out");
  c.update(1);
  c.reset();
  c.update(1);
  assert.ok(tops(cab) + 1 <= 1.25 + 1e-6);
});

test("a decoded model's loose triangles split as an indexed mesh does", () => {
  const whole = box([-3, -1, -7], [3, 1, 7]), loose = { positions: [], normals: [], uvs: [] };
  for (const i of whole.indices) {
    loose.positions.push(...whole.positions.slice(i * 3, i * 3 + 3));
    loose.normals.push(...whole.normals.slice(i * 3, i * 3 + 3));
    loose.uvs.push(...whole.uvs.slice(i * 2, i * 2 + 2));
  }
  const [a] = refineMeshes([whole], 0.75), [b] = refineMeshes([loose], 0.75);
  assert.equal(b.indices.length, a.indices.length);
  assert.equal(b.positions.length, a.positions.length);
});
