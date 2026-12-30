// The cockpit's look round the cab and the View keys (MONSTER_EXE_ANALYSIS.md 11, "Looking round the cab").
import { test } from "node:test";
import assert from "node:assert/strict";
import { panelForLook } from "../src/render/cockpit.js";
import {
  COCKPIT_SHADE, buildPaletteLookup, loadCockpit, nearestEntry, raceColours, raceShadeRow, shadeIndices, shadeRow, toRacePalette,
} from "../src/worker/cockpit-art.js";
import { skipWithoutStock, stockVfs } from "./helpers/stock.mjs";
import { ACTIONS, DEFAULT_BINDINGS } from "../src/game/input/bindings.js";

test("cockpit: a head turn shows that side's panel (0x4000 right, 0x8000 back, 0xc000 left)", () => {
  assert.equal(panelForLook(0), "front");
  assert.equal(panelForLook(0x4000), "right");
  assert.equal(panelForLook(0x8000), "back");
  assert.equal(panelForLook(0xc000), "left");
  assert.equal(panelForLook(0x1234), "front");
});

test("cockpit: the Camera keys are the game's Insert and keypad minus and plus; End turns right, Delete recentres", () => {
  assert.deepEqual([...DEFAULT_BINDINGS.viewLeft], ["Insert"]);
  assert.deepEqual([...DEFAULT_BINDINGS.viewRight], ["End"]);
  assert.deepEqual([...DEFAULT_BINDINGS.recenterCamera], ["Delete"]);
  assert.ok(DEFAULT_BINDINGS.cameraUp.includes("NumpadSubtract"));
  assert.ok(DEFAULT_BINDINGS.cameraDown.includes("NumpadAdd"));
  const ids = ["viewLeft", "viewRight", "cameraUp", "cameraDown", "viewForward", "viewBackward", "recenterCamera", "toggleMirror"];
  for (const id of ids) assert.ok(ACTIONS.some((a) => a.id === id), id);
  // No key does two of the camera's actions.
  const keys = ids.flatMap((id) => DEFAULT_BINDINGS[id]);
  assert.equal(new Set(keys).size, keys.length);
});

test("cockpit: the weather's shade levels and the table's rows (0x4ec530, FOG\\VGA.LTE)", () => {
  assert.deepEqual([...COCKPIT_SHADE], [null, 13, 14, 12, 13, 14, 11, 8, 5]);
  const lte = new Uint8Array(32 * 256);
  for (let r = 0; r < 32; r++) for (let i = 0; i < 256; i++) lte[r * 256 + i] = (i + r) & 0xff;
  // Level n is the file's row n - 1.
  assert.equal(shadeRow(lte, 8)[10], 17);
  assert.equal(shadeRow(lte, 1)[10], 10);
  assert.equal(shadeRow(new Uint8Array(10), 8), null);
  // Index 0, the cutout, stays 0.
  assert.deepEqual([...shadeIndices(new Uint8Array([0, 1, 2]), shadeRow(lte, 5))], [0, 5, 6]);
});

// The night cockpit's colours (MONSTER_EXE_ANALYSIS.md 11, "Which palette the cockpit art is in").
const greyRamp = () => {
  // A level-like palette: 0 black, 10..245 a grey ramp, the rest white.
  const p = new Uint8Array(768).fill(255);
  p.fill(0, 0, 30);
  for (let i = 10; i <= 245; i++) p.fill(Math.round(((i - 10) * 255) / 235), i * 3, i * 3 + 3);
  return p;
};

test("cockpit night: the game's nearest colour weighs red 0.3, green 0.59, blue 0.11, first of equals", () => {
  const p = new Uint8Array(768);
  p.set([60, 0, 0], 10 * 3);
  p.set([0, 60, 0], 11 * 3);
  p.set([0, 60, 0], 12 * 3);
  // From black, 60 off in red costs less than 60 off in green.
  assert.equal(nearestEntry(p, 0, 0, 0, 10, 11), 10);
  assert.equal(nearestEntry(p, 0, 0, 0, 11, 12), 11);
  assert.equal(nearestEntry(p, 0, 60, 0, 10, 12), 11);
});

test("cockpit night: the light table row maps each colour to its level / 16, keeping 0 to 9 and 246 to 255", () => {
  const p = greyRamp();
  const row8 = raceShadeRow(p, 8), row16 = raceShadeRow(p, 16);
  for (const i of [0, 5, 9, 246, 255]) assert.equal(row8[i], i);
  // Level 16 is the colour itself; level 8 the entry nearest half of it.
  assert.equal(row16[200], 200);
  const half = Math.trunc(p[200 * 3] / 2);
  assert.ok(Math.abs(p[row8[200] * 3] - half) <= 1, `${p[row8[200] * 3]} vs ${half}`);
  // Darker levels never come out brighter.
  for (let i = 10; i <= 245; i++) assert.ok(p[raceShadeRow(p, 5)[i] * 3] <= p[row8[i] * 3]);
});

test("cockpit night: the art's own colours go into the race palette through the RGB555 lookup; 0 stays the cutout", () => {
  const lookup = new Uint8Array(32768);
  lookup[(31 << 10) | (0 << 5) | 2] = 77;
  lookup[(1 << 10) | (2 << 5) | 3] = 88;
  const own = new Uint8Array(768);
  own.set([255, 0, 20], 1 * 3);
  own.set([8, 16, 24], 2 * 3);
  own.set([9, 9, 9], 0);
  assert.deepEqual([...toRacePalette(new Uint8Array([0, 1, 2, 1]), own, lookup)], [0, 77, 88, 77]);
});

test("cockpit night: a missing .MAP is built as the game builds it (cell corners, entries 10 to 229, entry 0 is 0)", () => {
  const p = greyRamp();
  const { lookup, bright } = buildPaletteLookup(p);
  assert.equal(lookup.length, 32768);
  assert.equal(lookup[0], 0);
  assert.ok(lookup.every((v, i) => i === 0 || (v >= 10 && v <= 229)));
  assert.equal(lookup[(31 << 10) | (31 << 5) | 31] <= 229, true);
  assert.ok(Math.abs(bright[200] - Math.hypot(p[600], p[601], p[602]) * 0.57735027) < 1e-3);
});

test("cockpit night: at night the art is drawn in the track's palette, darkened through the race's light table", async () => {
  // Art of index 1, pure red in its own .ACT; the track's palette is a red ramp, which the lookup tops at entry 229.
  const level = greyRamp();
  for (let i = 10; i <= 245; i++) level.set([Math.round(((i - 10) * 255) / 235), 0, 0], i * 3);
  const { lookup } = buildPaletteLookup(level);
  const own = new Uint8Array(768);
  own.set([255, 0, 0], 3);
  const moved = toRacePalette(new Uint8Array([1, 0]), own, lookup);
  assert.deepEqual([...moved], [229, 0]);
  const night = shadeIndices(moved, raceShadeRow(level, 8));
  // Night (level 8) is the entry nearest half that red, no other hue, and the cutout stays.
  assert.ok(Math.abs(level[night[0] * 3] - Math.trunc(level[229 * 3] / 2)) <= 1);
  assert.equal(level[night[0] * 3 + 1], 0);
  assert.equal(night[1], 0);
  // Without the install's layout there is no cockpit.
  assert.equal((await loadCockpit({ read: async () => null }, { weather: 7, race: { act: level, palette: level, lookup, bright: null } })).layout, null);
});

test("cockpit night: stock TPARK's built lookup is its FOG\\TPARK.MAP, and Night shading stays near half each colour", { skip: skipWithoutStock() }, async () => {
  const vfs = await stockVfs();
  const map = await vfs.read("FOG\\TPARK.MAP");
  assert.deepEqual(buildPaletteLookup(await vfs.read("ART\\TPARK.ACT")).lookup, map);
  const race = await raceColours(vfs, "WORLD\\TPARK.SIT");
  assert.ok(race);
  const clear = await loadCockpit(vfs, { weather: 0 }), night = await loadCockpit(vfs, { weather: 7, race });
  const a = clear.panels.front.rgba, b = night.panels.front.rgba;
  let off = 0, n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (!a[i + 3]) continue;
    n++;
    if (Math.hypot(b[i] - a[i] / 2, b[i + 1] - a[i + 1] / 2, b[i + 2] - a[i + 2] / 2) > 48) off++;
  }
  // No speckle: no pixel lands far from half its colour.
  assert.equal(off, 0, `${off} of ${n} pixels`);
});
