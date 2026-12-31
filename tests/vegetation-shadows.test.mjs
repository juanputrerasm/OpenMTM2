/*
  Which of a track's plants cast into a shadow cascade, and how large the chunks they are drawn in are
  (game/vegetation.js, render/vegetation.js; docs/VISUALS.md, "Vegetation").
*/
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, migrateSettings } from "../src/app/settings.js";
import { GRASS_SHADOW_FT, MODEL_CHUNK_FT, THICK_GRASS_CHUNK_FT, castBand, castsInto, grassChunkFt } from "../src/game/vegetation.js";

const clumps = (n, side) => Float32Array.from({ length: n * 8 }, (_, i) => (i % 8 === 0 ? (i / 8 % 64) * side / 64 : i % 8 === 2 ? -Math.floor(i / 8 / 64) * side / 64 : 1));

test("vegetation shadows are on by default, in settings saved before the switch too", () => {
  assert.equal(DEFAULT_SETTINGS.cp4VegetationShadows, true);
  assert.equal(migrateSettings({ version: 17 }).cp4VegetationShadows ?? true, true);
  assert.equal(migrateSettings({ version: 17, cp4VegetationShadows: false }).cp4VegetationShadows, false);
});

test("thick grass is cut into smaller chunks, thin grass is not", () => {
  assert.equal(grassChunkFt(clumps(4096, 500), 8), THICK_GRASS_CHUNK_FT);
  assert.equal(grassChunkFt(clumps(4096, 4096), 8), MODEL_CHUNK_FT);
  assert.equal(grassChunkFt(new Float32Array(0), 8), MODEL_CHUNK_FT);
});

test("grass casts out to GRASS_SHADOW_FT, everything else as far as it is drawn", () => {
  assert.deepEqual(castBand([0, 0, 750, 1000], true), [0, 0, GRASS_SHADOW_FT, GRASS_SHADOW_FT]);
  assert.deepEqual(castBand([0, 0, 225, 300], true), [0, 0, 225, 300]);
  assert.deepEqual(castBand([950, 950, Infinity, Infinity], false), [950, 950, Infinity, Infinity]);
});

test("a plant casts into a cascade within its band and the eye's way to the next copy, where its shadow can fall", () => {
  const near = { margin: 20, bandNear: 0, sunHeight: 1 }, far = { margin: 300, bandNear: 1700, sunHeight: 1 };
  const tree = { reach: 951, tall: 60 }, grass = { reach: 500, tall: 2, grass: true }, card = { reach: Infinity, tall: 60 };
  assert.equal(castsInto(tree, 940, near), true);
  assert.equal(castsInto(tree, 965, near), true, "it comes into its band before the copy is drawn again");
  assert.equal(castsInto(tree, 980, near), false);
  assert.equal(castsInto(tree, 100, far), false, "its shadow ends before the cascade is read");
  assert.equal(castsInto(tree, 100, { ...far, sunHeight: 0.05 }), true, "a low sun's reaches it");
  assert.equal(castsInto(card, 5000, far), true);
  assert.equal(castsInto(grass, 100, near), true);
  assert.equal(castsInto(grass, 100, { ...near, bandNear: 500, sunHeight: 0.01 }), false);
});
