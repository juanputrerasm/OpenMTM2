/*
  A model part lying on another of its parts in the same plane (lane marks over a road, CTARCADE.POD's CA119 over CA84)
  is drawn with a depth offset, so the two do not fight (shared/coplanar-overlays.js, render/track-scene.js).
*/
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { OVERLAY_MAX_LAYER, overlayLayers, sharedArea } from "../src/shared/coplanar-overlays.js";

/** A flat quad at height y, from (x0, z0) to (x1, z1), facing up, as two triangles. */
const quad = (x0, z0, x1, z1, y = 99.9) => [x0, y, z0, x0, y, z1, x1, y, z0, x1, y, z0, x0, y, z1, x1, y, z1];
const part = (...quads) => Float32Array.from(quads.flat());

test("two triangles of one plane share the area of their overlap, none where they only meet at an edge", () => {
  assert.equal(sharedArea([0, 0, 2, 0, 0, 2], [0, 0, 2, 0, 0, 2]), 2);
  assert.ok(Math.abs(sharedArea([0, 0, 2, 0, 0, 2], [0, 0, 0, 1, 1, 0]) - 0.5) < 1e-12);
  // Either winding.
  assert.ok(Math.abs(sharedArea([0, 0, 0, 2, 2, 0], [0, 0, 1, 0, 0, 1]) - 0.5) < 1e-12);
  assert.equal(sharedArea([0, 0, 1, 0, 0, 1], [1, 0, 1, 1, 0, 1]), 0);
});

test("a lane mark on the road in the same plane is drawn over it, whichever comes first", () => {
  const road = part(quad(0, 0, 100, 20)), mark = part(quad(10, 9, 30, 10));
  assert.deepEqual(overlayLayers([road, mark]), [0, 1]);
  assert.deepEqual(overlayLayers([mark, road]), [1, 0]);
  // A mark on the mark: one more layer.
  const arrow = part(quad(12, 9.2, 14, 9.8));
  assert.deepEqual(overlayLayers([road, mark, arrow]), [0, 1, 2]);
});

test("parts that only meet, lie in other planes or face the other way are drawn as they are", () => {
  const road = part(quad(0, 0, 100, 20));
  // Streets meeting at an edge.
  assert.deepEqual(overlayLayers([road, part(quad(100, 0, 200, 20))]), [0, 0]);
  // A mark lifted off the road (a converter's 0.25 ft).
  assert.deepEqual(overlayLayers([road, part(quad(10, 9, 30, 10, 100.15))]), [0, 0]);
  // A face back to back with the road (opposite winding): not an overlay.
  const back = [10, 99.9, 9, 30, 99.9, 9, 10, 99.9, 10];
  assert.deepEqual(overlayLayers([road, Float32Array.from(back)]), [0, 0]);
  // One part alone, and no parts.
  assert.deepEqual(overlayLayers([road]), [0]);
  assert.deepEqual(overlayLayers([]), []);
});

test("two equal faces in one plane: the later part is over, and a ring of parts stops at the cap", () => {
  const a = part(quad(0, 0, 10, 10)), b = part(quad(0, 0, 10, 10));
  assert.deepEqual(overlayLayers([a, b]), [0, 1]);
  const many = Array.from({ length: 8 }, () => part(quad(0, 0, 10, 10)));
  assert.ok(Math.max(...overlayLayers(many)) <= OVERLAY_MAX_LAYER);
});

test("the model library offsets an overlay part's depth, and joining parts keeps it apart", () => {
  const scene = readFileSync(new URL("../src/render/track-scene.js", import.meta.url), "utf8");
  assert.match(scene, /const layers = overlayLayers\(\(model\.dentedFrom \?\? model\.meshes\)\.map\(\(mesh\) => mesh\.positions\)\);/);
  assert.match(scene, /liftOverlay\(modelMaterial\(mesh, map, normalFor\(mesh\), normalFor\(mesh, "_AO"\), look, glowingCycles && frames\.length > 1\), layers\[meshIndex\]\)/);
  // A track's parts with a texture cycle glow (CP4_EXE_ANALYSIS.md 25.6); trucks and the helicopter do not ask for it.
  assert.match(scene, /createModelLibrary\(build\.models, build\.modelTextures, look, \{ cleanEdges: naturalLight, glowingCycles: true \}\)/);
  assert.match(scene, /material\.polygonOffset = true;/);
  const merge = readFileSync(new URL("../src/render/part-merge.js", import.meta.url), "utf8");
  assert.match(merge, /m\.polygonOffset \? `\$\{m\.polygonOffsetFactor\},\$\{m\.polygonOffsetUnits\}` : 0/);
});

test("a small model of many faces (CP4's 3D cab, 23,309 triangles in 6 ft) is spread over cells, not compared pair by pair", () => {
  // Two parts of 80 x 80 quads each (12,800 triangles) in a 6 ft square, one 0.5 ft over the other, and a decal on the
  // lower one: in a single cell their pairs across parts were some 164 million, past what a Set holds (16,777,216).
  const tiles = (y) => {
    const step = 6 / 80, quads = [];
    for (let i = 0; i < 80; i++) for (let j = 0; j < 80; j++) quads.push(quad(i * step, j * step, (i + 1) * step, (j + 1) * step, y));
    return part(...quads);
  };
  const started = performance.now();
  assert.deepEqual(overlayLayers([tiles(1), tiles(1.5), part(quad(2, 2, 3, 3, 1))]), [0, 0, 1]);
  assert.ok(performance.now() - started < 5000);
});
