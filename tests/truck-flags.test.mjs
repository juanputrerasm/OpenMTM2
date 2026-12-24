// A .TR2's flags (docs/DESTRUCTIBLE_TRUCKS.md): how the cloth moves, and how it goes with the truck's parts.
import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../src/vendor/openphotex/sim/mtm2/index.js";
import { FLAG, FLAG_FLOATS, createFlagCloth, flagPlace, flagTriangles } from "../src/game/flag-cloth.js";

const CORNER = [0, 6, -10], UP = [0, 1, 0], SIZE = { length: 4, height: 2.5, phase: 0 };
const turned = (heading = 0, pitch = 0, bank = 0) => S.eulerToMatrix(heading, pitch, bank, new Float64Array(9));
const world = (m, pos, v) => [0, 1, 2].map((r) => pos[r] + m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2]);
/** Drive a flag for `seconds` at `fps`, the truck forward (+z) at `speed` ft/s, and drape it: its vertices in body axes. */
function drive({ speed, seconds, fps = 60, m = turned(), flag = createFlagCloth(SIZE), from = 0, near = false }) {
  const frames = Math.round(seconds * fps), positions = new Float32Array(FLAG_FLOATS), normals = new Float32Array(FLAG_FLOATS);
  for (let n = 0; n <= frames; n++) {
    const p = world(m, [0, 0, from + (speed * n) / fps], CORNER);
    flag.follow(...p, n || from ? 1 / fps : 0, near ? world(m, [0, 0, 0], UP) : null);
    if (near) flag.drape(m, CORNER, UP, positions, normals);
  }
  flag.drape(m, CORNER, UP, positions, normals);
  const at = (r, c) => { const o = (r * FLAG.columns + c) * 3; return [positions[o], positions[o + 1], -positions[o + 2]]; };
  return { flag, at, positions, normals, end: from + speed * seconds };
}
const last = { c: FLAG.columns - 1, r: FLAG.rows - 1 };

test("a parked flag hangs down, no farther below its corner than its diagonal, and its edge stays on the pole", () => {
  const { at, positions, normals } = drive({ speed: 0, seconds: 3 });
  assert.ok(at(0, last.c)[1] < CORNER[1] - 3.9, `${at(0, last.c)}`);
  const lowest = Math.min(...positions.filter((_, i) => i % 3 === 1));
  assert.ok(lowest >= CORNER[1] - Math.hypot(4, 2.5) - 1e-3, `${lowest}`);
  assert.deepEqual(at(0, 0).map((v) => Math.round(v * 1e3) / 1e3), CORNER);
  assert.ok(Math.abs(at(last.r, 0)[1] - (CORNER[1] - 2.5)) < 1e-3);
  for (let i = 0; i < normals.length; i += 3) assert.ok(Math.abs(Math.hypot(normals[i], normals[i + 1], normals[i + 2]) - 1) < 1e-3);
});

test("at speed it streams out behind, and hangs again within seconds of a stop", () => {
  const fast = drive({ speed: 90, seconds: 3 });
  const [, y, z] = fast.at(0, last.c);
  assert.ok(z < CORNER[2] - 3.7 && y > CORNER[1] - 1, `${fast.at(0, last.c)}`);
  const stopped = drive({ speed: 0, seconds: 7, flag: fast.flag, from: fast.end });
  assert.ok(stopped.at(0, last.c)[1] < CORNER[1] - 3.7, `${stopped.at(0, last.c)}`);
});

test("it waves alike at any frame rate", () => {
  const [slow, fast] = [30, 144].map((fps) => drive({ speed: 60, seconds: 2, fps }).positions);
  // The two draw at the same moment, to within a step.
  assert.ok(Math.max(...slow.map((v, i) => Math.abs(v - fast[i]))) < 0.08);
});

test("held or put elsewhere it keeps its shape", () => {
  const { flag, positions, end } = drive({ speed: 90, seconds: 3 });
  const again = () => { const p = new Float32Array(FLAG_FLOATS); flag.drape(turned(), CORNER, UP, p, new Float32Array(FLAG_FLOATS)); return p; };
  const corner = world(turned(), [0, 0, end], CORNER);
  for (let n = 0; n < 100; n++) flag.follow(...corner, 0);
  assert.deepEqual(again(), positions);
  // Across the world's seam, in one frame. The ripple goes on; nothing is flung.
  flag.follow(corner[0], corner[1], corner[2] - 8192, 1 / 60);
  assert.ok(Math.max(...again().map((v, i) => Math.abs(v - positions[i]))) < 1e-3);
  assert.ok(again().every(Number.isFinite));
});

test("on an overturned truck it still falls down in the world", () => {
  const m = turned(0, Math.PI), { at } = drive({ speed: 0, seconds: 3, m });
  assert.ok(m[4] < -0.99);
  // Down in the world is up in the truck's axes.
  assert.ok(at(0, last.c)[1] > CORNER[1] + 3.5, `${at(0, last.c)}`);
});

test("a flag drawn at a quarter size moves in the world at that size", () => {
  const { at } = drive({ speed: 0, seconds: 3, flag: createFlagCloth({ ...SIZE, scale: 0.25 }) });
  assert.ok(Math.abs(Math.hypot(...at(0, last.c).map((v, a) => v - CORNER[a])) - 4) < 0.1);
});

const farthest = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

test("near, a parked flag's cloth hangs still, and at speed it streams out, waves and does not stretch", () => {
  const parked = drive({ speed: 0, seconds: 7, near: true });
  assert.ok(parked.at(0, last.c)[1] < CORNER[1] - 3, `${parked.at(0, last.c)}`);
  assert.deepEqual(drive({ speed: 0, seconds: 0.5, near: true, flag: parked.flag, from: 1e-9 }).positions, parked.positions);
  const fast = drive({ speed: 90, seconds: 3, near: true });
  assert.ok(fast.at(0, last.c)[2] < CORNER[2] - 3 && fast.at(0, last.c)[1] > CORNER[1] - 2, `${fast.at(0, last.c)}`);
  const later = drive({ speed: 90, seconds: 0.2, near: true, flag: fast.flag, from: fast.end });
  assert.ok(farthest(fast.positions, later.positions) > 0.1);
  for (let r = 0; r <= last.r; r++) {
    assert.ok(fast.at(r, 0).every((v, a) => Math.abs(v - (CORNER[a] - (UP[a] * 2.5 * r) / last.r)) < 1e-3));
    for (let c = 1; c <= last.c; c++) assert.ok(Math.hypot(...fast.at(r, c).map((v, a) => v - fast.at(r, c - 1)[a])) < (4 / last.c) * 1.07);
  }
  for (const n of [parked.normals, fast.normals]) for (let i = 0; i < n.length; i += 3) assert.ok(Math.abs(Math.hypot(n[i], n[i + 1], n[i + 2]) - 1) < 1e-3);
});

test("near, held or put elsewhere the cloth keeps its shape, and a quarter-size truck's is a quarter the size", () => {
  const { flag, positions, end } = drive({ speed: 90, seconds: 3, near: true }), corner = world(turned(), [0, 0, end], CORNER);
  const again = () => { const p = new Float32Array(FLAG_FLOATS); flag.drape(turned(), CORNER, UP, p, new Float32Array(FLAG_FLOATS)); return p; };
  for (let n = 0; n < 100; n++) flag.follow(...corner, 0, UP);
  assert.deepEqual(again(), positions);
  flag.follow(corner[0], corner[1], corner[2] - 8192, 1 / 60, UP);
  assert.ok(farthest(again(), positions) < 1e-3);
  const { at } = drive({ speed: 0, seconds: 5, near: true, flag: createFlagCloth({ ...SIZE, scale: 0.25 }) });
  const far = Math.hypot(...at(0, last.c).map((v, a) => v - CORNER[a]));
  assert.ok(far > 3 && far < 4.1, `${far}`);
});

test("the cloth and the line take over from each other without a jump", () => {
  const line = drive({ speed: 60, seconds: 3 });
  const p = new Float32Array(FLAG_FLOATS), n = new Float32Array(FLAG_FLOATS), z = (k) => line.end + 60 * k / 60 + CORNER[2];
  const frame = (k, pole) => { line.flag.follow(0, CORNER[1], z(k), 1 / 60, pole); line.flag.drape(turned(), CORNER, UP, p, n); return p.slice(); };
  let was = line.positions;
  for (let k = 1; k < 20; k++) { const now = frame(k, UP); assert.ok(farthest(now, was) < 0.8, `to cloth, frame ${k}: ${farthest(now, was)}`); was = now; }
  const top = (a) => a.slice(0, FLAG.columns * 3);
  for (let k = 20; k < 30; k++) { const now = frame(k, null); assert.ok(farthest(top(now), top(was)) < 0.8, `to the line, frame ${k}: ${farthest(top(now), top(was))}`); was = now; }
});

test("the triangles cover the sheet once", () => {
  const list = flagTriangles(10);
  assert.equal(list.length, (FLAG.columns - 1) * (FLAG.rows - 1) * 6);
  assert.deepEqual([Math.min(...list), Math.max(...list)], [10, 10 + FLAG_FLOATS / 3 - 1]);
});

test("a flag hangs with its part, goes with it, and follows a bent pole; one on the frame stays", () => {
  const part = { pivot: [0, 2, -10], hinge: { axis: [1, 0, 0], angle: -Math.PI / 2 } };
  const flag = { pos: CORNER, pole: UP, part: 0 }, whole = { off: 0, hanging: 0 };
  const round = (place) => [...place.corner, ...place.pole].map((v) => Math.round(v * 1e6) / 1e6 + 0);
  assert.deepEqual(round(flagPlace(flag, part, whole)), [...CORNER, ...UP]);
  assert.deepEqual(round(flagPlace(flag, part, whole, [0.5, -1, 0.25])), [0.5, 5, -9.75, ...UP]);
  // Four feet over the pivot, turned a quarter back: four feet behind it.
  assert.deepEqual(round(flagPlace(flag, part, { off: 0, hanging: 1 })), [0, 2, -14, 0, 0, -1]);
  assert.deepEqual(round(flagPlace(flag, { ...part, hinge: null }, { off: 0, hanging: 1 })), [...CORNER, ...UP]);
  assert.equal(flagPlace(flag, part, { off: 1, hanging: 0 }), null);
  assert.deepEqual(round(flagPlace({ ...flag, part: null }, undefined, { off: 1, hanging: 1 })), [...CORNER, ...UP]);
});
