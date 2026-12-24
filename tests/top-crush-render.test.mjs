/*
  A top-crush car's cab is drawn at its crush, never played in time (render/track-scene.js). The animated objects are
  placed by `placeAnimatedObjects` and moved by the `parts.morphing` loop; both must carry and honour `crushCar`
  (lost once in a refactor, which made MTM1 Hill Climb's cab loop from intact to flat).
*/
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crushWeights } from "../src/shared/keyframe-spline.js";

const scene = readFileSync(new URL("../src/render/track-scene.js", import.meta.url), "utf8");

test("the animated objects' meshes carry their top-crush car", () => {
  const place = scene.slice(scene.indexOf("export function placeAnimatedObjects"), scene.indexOf("export function createForest"));
  assert.match(place, /Object\.assign\(mesh\.userData, \{ crushCar: object\.crushCar, crushMost: object\.crushMost \}\)/);
});

test("the morphing loop stands a cab at its crush instead of playing it", () => {
  const loop = scene.slice(scene.indexOf("for (const mesh of parts.morphing)"));
  const crush = loop.indexOf("mesh.userData.crushCar !== undefined");
  const played = loop.indexOf("world.userData.animationTime");
  assert.ok(crush >= 0 && crush < played, "the crush is checked before the frames are played in time");
});

test("a flat cab stands level with the body, as the game's frame clock puts it", () => {
  // The stock wreck: a body 2 ft high under a cab 4 ft high, two frames of a second, 1.66 ft and -2.34 ft over its middle.
  const w = crushWeights(1, 0.4375, 2, 1);
  assert.ok(Math.abs(w[1] - 0.407) < 1e-3 && Math.abs(w[0] + w[1] - 1) < 1e-6);
  assert.ok(Math.abs(62 + 1.6640625 * w[0] - 2.3359375 * w[1] - 62.03) < 0.01);
  assert.deepEqual([...crushWeights(0, 0.4375, 2, 1)], [1, 0]);
});
