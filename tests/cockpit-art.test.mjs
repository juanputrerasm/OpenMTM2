import test from "node:test";
import assert from "node:assert/strict";
import { loadCockpit, recolourShifter } from "../src/worker/cockpit-art.js";
import { skipWithoutStock, stockVfs } from "./helpers/stock.mjs";

test("stock cockpit art: panels, 15 wheel frames, 6 shifter frames, light, mirror and the finder", { skip: skipWithoutStock("COCKPIT.POD") }, async () => {
  const art = await loadCockpit(stockVfs());
  assert.ok(art);
  assert.deepEqual(art.layout.window3d, [0, 88, 640, 240]);
  for (const name of ["front", "left", "right", "back"]) assert.deepEqual([art.panels[name]?.width, art.panels[name]?.height], [640, 480], name);
  assert.equal(Object.values(art.wheel).filter(Boolean).length, 15);
  assert.equal(Object.values(art.shifter).filter(Boolean).length, 6);
  assert.deepEqual([art.shiftLight.width, art.shiftLight.height], [18, 19]);
  assert.deepEqual([art.mirror.width, art.mirror.height], [108, 56]);
  for (const key of ["ring", "arrowGreen", "arrowRed", "dotGreen", "dotRed"]) assert.ok(art.finder[key], key);
  assert.equal(art.panels.front.rgba.length, 640 * 480 * 4);
  // Pure black is cut out: the front panel has both opaque and transparent texels.
  const alphas = new Set(Array.from(art.panels.front.rgba.filter((_, i) => i % 4 === 3)));
  assert.ok(alphas.has(0) && alphas.has(255));
});

// OMC hud_art.rs `the_finder_is_drawn_without_its_art`.
test("the finder without its art (Community Patch 4 beta 0.56's cockpit.pod): plain shapes of the same size, darker in the weather", async () => {
  const none = { read: async () => null };
  const { layout, finder } = await loadCockpit(none), night = (await loadCockpit(none, { weather: 7 })).finder;
  assert.equal(layout, null);
  const at = ({ width, rgba }, x, y) => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
  assert.deepEqual([finder.ring.width, finder.arrowRed.width, finder.arrowRed.height, finder.dotRed.width], [60, 12, 6, 6]);
  assert.deepEqual([at(finder.ring, 30, 4), at(finder.ring, 30, 30)], [[0, 0, 128, 255], [0, 0, 0, 0]]);
  assert.deepEqual([at(finder.arrowGreen, 5, 0), at(finder.arrowGreen, 0, 0), at(finder.arrowGreen, 0, 5)], [[0, 128, 0, 255], [0, 0, 0, 0], [0, 128, 0, 255]]);
  assert.deepEqual([at(finder.dotRed, 3, 3), at(finder.dotRed, 0, 0)], [[255, 0, 0, 255], [0, 0, 0, 0]]);
  assert.deepEqual(at(night.ring, 30, 4), [0, 0, 64, 255]);
});

// OMC hud_art.rs `shifter_frames_recolour_only_the_moving_legend`.
test("the 2D shifter: only the letter that lights in one frame alone takes its gear's colour", () => {
  const keys = ["P", "R", "N", "1", "2", "3"], colours = [[255, 255, 255], [255, 40, 40], [55, 255, 95], [255, 255, 255], [255, 255, 255], [255, 255, 255]];
  const frames = Object.fromEntries(keys.map((key, g) => {
    const rgba = new Uint8ClampedArray(13 * 4);
    for (let i = 0; i < 13; i++) rgba.set([10, 10, 10, 255], i * 4);
    rgba.set([255, 0, 0, 255], g * 4);
    rgba.set([255, 0, 0, 255], 24); // red in all six: not a gear
    rgba.set([95, 0, 0, 255], 28 + g * 4); // the letter's faint fringe
    return [key, { width: 13, height: 1, rgba }];
  }));
  const out = recolourShifter(frames, frames);
  keys.forEach((key, g) => {
    const at = (i) => [...out[key].rgba.subarray(i * 4, i * 4 + 4)];
    assert.deepEqual(at(g), [...colours[g], 255]);
    assert.deepEqual(at(6), [255, 0, 0, 255]);
    assert.deepEqual(at((g + 1) % 6), [10, 10, 10, 255]);
    assert.deepEqual(at(7 + g), [10, 10, 10, 255]);
  });
  const missing = { ...frames, N: null };
  assert.equal(recolourShifter(missing, missing), missing, "without all six, as they are");
});
