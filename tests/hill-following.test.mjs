// Hill Following's Aggressive and Balanced (game/cameras.js `hillPreview`, game/camera-decks.js), from OpenMetalCrush's cameras.rs and race_ground.rs tests.
import test from "node:test";
import assert from "node:assert/strict";
import { createChaseCamera, hillPreview } from "../src/game/cameras.js";
import { createCameraDecks } from "../src/game/camera-decks.js";

const flat = () => 0;
const place = (mode, pos, height, o) => createChaseCamera().update(mode, pos, 0, height, 0.016, o);

test("the preview sees both breaks of a hill while the truck is level", () => {
  const p = [0, 5, 0], o = { advancedHill: true, clearFt: 6, speedFt: 60 };
  const base = place(2, p, flat, o).position;
  const rise = (_, z) => Math.max(0, z - 12) * 0.5;
  const up = place(2, p, rise, o);
  assert.ok(up.position[1] < base[1] && up.target[1] > p[1]);
  const down = place(2, p, (x, z) => -rise(x, z), o).position;
  assert.ok(down[1] > base[1] + 6);
  // The line to the road 60 ft ahead clears the lip at z = 12.
  const lip = (a) => a[1] + ((-24 - a[1]) * (12 - a[2])) / (60 - a[2]);
  assert.ok(lip(base) < 0 && lip(down) > 0);
});

test("it follows the bridge the truck is on, its exit, and the road under it", () => {
  const deck = (x, z, ceiling) => (Math.abs(x) <= 10 && z <= 100 && ceiling >= 30 ? 30 : null);
  const grade = (x, y, z) => hillPreview([x, y, z], [x, y, z - 1], 0, 60, 1 / 60, flat, deck)[0];
  assert.ok(Math.abs(grade(0, 35, 0)) === 0 && Math.abs(grade(9, 35, 0)) === 0 && Math.abs(grade(0, 5, 0)) === 0);
  assert.ok(grade(0, 35, 45) < -0.1);
});

test("the faster the farther, and only the views from behind", () => {
  const h = (_, z) => -Math.max(0, z - 55), p = [0, 5, 0];
  const base = place(1, p, h, { advancedHill: true });
  assert.deepEqual(base, place(1, p, h, {}));
  const fast = { advancedHill: true, speedFt: 90 };
  assert.ok(place(1, p, h, fast).position[1] > base.position[1] + 2);
  for (const mode of [5, 6, 7, 9, 13, 16]) assert.deepEqual(place(mode, p, h, fast), place(mode, p, h, { speedFt: 90 }), `view ${mode}`);
});

test("in the air it goes by the truck's flight, not its nose", () => {
  const flight = (deg) => {
    const s = Math.sin((deg * Math.PI) / 180), c = Math.cos((deg * Math.PI) / 180), cam = createChaseCamera();
    let last;
    for (let i = 0; i < 10; i++) last = cam.update(2, [0, 30, i], 0, flat, 1 / 60, { matrix: [1, 0, 0, 0, c, s, 0, -s, c], advancedHill: true, followSlope: true });
    return last;
  };
  assert.deepEqual(flight(30), flight(-30));
  assert.ok(hillPreview([0, 30, 9], [0, 30, 8], 0, 60, 1 / 60, flat)[0] < -0.1);
});

test("Balanced is halfway between Standard and Aggressive, each eased by itself, and looks by half the framing", () => {
  const ground = (_, z) => (z < 12 ? 0 : z < 40 ? (z - 12) * 0.4 : 11.2 - (z - 40) * 0.5);
  const cams = [{ followSlope: true }, { advancedHill: true, balancedHill: true }, { advancedHill: true }].map((o) => [createChaseCamera(), o]);
  const angle = (p, c) => Math.atan2(c[1] - p[1], Math.hypot(c[0] - p[0], c[2] - p[2]));
  for (let i = 0; i < 90; i++) {
    const p = [0, ground(0, i) + 30, i], a = (Math.sin(i * 0.15) * 12 * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
    const [standard, balanced, aggressive] = cams.map(([cam, o]) => cam.update(2, p, 0, ground, 1 / 60, { matrix: [1, 0, 0, 0, c, s, 0, -s, c], speedFt: 60, ...o }));
    assert.ok(Math.abs(angle(p, balanced.position) - (angle(p, standard.position) + angle(p, aggressive.position)) / 2) < 1e-9, `frame ${i}`);
    const framing = (v) => Math.atan2(v.target[1] - p[1], Math.hypot(v.position[0] - p[0], v.position[2] - p[2]));
    assert.ok(Math.abs(framing(balanced) - framing(aggressive) / 2) < 1e-9, `framing ${i}`);
  }
});

test("Balanced in a front view takes half the truck's slope and reads no road; without Aggressive's reading it is nothing", () => {
  const p = [0, 30, 0], h = (_, z) => -Math.max(0, z - 12), s = Math.sin(0.35), c = Math.cos(0.35), body = { matrix: [1, 0, 0, 0, c, s, 0, -s, c], speedFt: 60 };
  const pitch = (o) => { const v = place(5, p, h, { ...body, ...o }); assert.deepEqual(v.target, p); return Math.atan2(v.position[1] - p[1], Math.hypot(v.position[0], v.position[2])); };
  assert.ok(Math.abs(pitch({ advancedHill: true, balancedHill: true }) - (pitch({ followSlope: true }) + pitch({ advancedHill: true })) / 2) < 1e-9);
  assert.deepEqual(place(2, p, h, { ...body, balancedHill: true }), place(2, p, h, body));
});

test("decks: an Evolution crossing keeps both its roads apart and its rails out; ground boxes and flat boxes count, props do not", () => {
  const wall = (pos, size) => ({ pos, size, psi: 0 });
  const walls = [wall([120, 98, 120], [42, 4, 200]), wall([120, 62, 120], [240, 4, 42]), wall([140, 102, 120], [2, 4, 200])];
  const evo = createCameraDecks({ sim: { evoWorld: true, walls }, worldFt: 8192 });
  assert.equal(evo(120, 120, 105), 100);
  assert.equal(evo(140, 120, 105), 100);
  assert.equal(evo(120, 120, 69), 64);
  assert.equal(evo(120, 120, 50), null);
  assert.equal(evo(120, 221, 105), null);
  assert.equal(evo(120 + 8192, 120, 105), 100, "a world away");
  const box = (o) => ({ positionFt: [100, 20, 100], theta: 0, phi: 0, psi: 0, sizeFt: [40, 40, 4], mass: 0, type: 0, ...o });
  const top = (b, meshed) => createCameraDecks({ sim: { boxes: [b] }, meshed })(100, 100, 30);
  assert.equal(top(box()), 22);
  for (const o of [{ mass: 5 }, { bvel: [0, 0, 9] }, { type: 6 }, { sizeFt: [40, 40, 20] }]) assert.equal(top(box(o)), null, JSON.stringify(o));
  assert.equal(top(box(), () => true), null);
  const ra0 = new Uint8Array(65536), ra1 = new Uint8Array(65536);
  ra0[0] = 5; ra1[0] = 10;
  const ground = createCameraDecks({ sim: {}, grids: { ra0, ra1 } });
  assert.deepEqual([ground(4, 4, 20), ground(4, 4, 9), ground(40, 4, 25)], [20, null, null]);
});
