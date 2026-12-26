// A track's own ambience (track format version 6 "Ambience", game/ambience.js): the .TXV's keys,
// the sky texture they make for Clear weather, and the haze scaled to the view.
import test from "node:test";
import assert from "node:assert/strict";
import { readAmbience, chosenAmbience, skyTurns, ambientSky, ambientFog } from "../src/game/ambience.js";

const TXV = "formatVersion=2\r\nskyTopColor=71,13,14\r\nskyBottomColor=129,38,15\r\nskyHorizon=0.24\r\nfogColor=130,39,16\r\nfogStartFt=157\r\nfogEndFt=785\r\nlightTint=0.89,1.19,1.34\r\n";
const px = (sky, x, row) => [...sky.rgba.subarray((row * sky.width + x) * 4, (row * sky.width + x) * 4 + 3)];

test("the keys are read; a .TXV without them has no ambience", () => {
  const a = readAmbience(TXV);
  assert.deepEqual(a.skyTop, [71, 13, 14]);
  assert.equal(a.sky, true);
  assert.equal(readAmbience("formatVersion=1\r\n"), null);
  assert.equal(readAmbience(null), null);
});

test("the sky texture: the bottom colour on the horizon row, the top colour from skyHorizon up", () => {
  const sky = ambientSky(readAmbience(TXV));
  assert.equal(sky.width, 256);
  assert.equal(sky.height, 256);
  assert.deepEqual(px(sky, 0, 255), [129, 38, 15]); // the horizon (the texture's bottom row)
  assert.deepEqual(px(sky, 0, 0), [71, 13, 14]); // 67.5 degrees up, past skyHorizon
});

test("the picture sits on the horizon, its top fading into the gradient", () => {
  const image = { width: 2, height: 2, rgba: new Uint8Array(16).fill(255) };
  const sky = ambientSky(readAmbience(TXV), image);
  assert.deepEqual(px(sky, 10, 255), [255, 255, 255]);
  assert.deepEqual(px(sky, 10, 0), [71, 13, 14]); // above the picture
});

test("a wide picture goes once round, any other four times", () => {
  const a = readAmbience(TXV);
  const sky = (width, height) => ambientSky(a, { width, height, rgba: new Uint8Array(width * height * 4).fill(255) });
  const quarter = sky(640, 196); // Motorhead's
  assert.deepEqual([quarter.width, quarter.height, skyTurns(quarter)], [1024, 1024, 4]);
  const full = sky(512, 64);
  assert.deepEqual([full.width, full.height, skyTurns(full)], [2048, 512, 1]);
  assert.deepEqual(px(full, 2047, 511), [255, 255, 255]);
  assert.deepEqual(px(full, 0, 0), [71, 13, 14]);
});

test("a picture without sky colours lies over the level's own sky", () => {
  const a = chosenAmbience(readAmbience(TXV.replace("fogColor", "skyImage=ART\\X.PNG\r\nfogColor")), { sky: false });
  const picture = { width: 2, height: 1, rgba: new Uint8Array([9, 9, 9, 0, 255, 255, 255, 255]) }; // its left half clear
  const sky = ambientSky(a, picture, { width: 1, height: 1, rgba: new Uint8Array([10, 20, 30, 255]) });
  assert.deepEqual([px(sky, 64, 255), px(sky, 191, 255), px(sky, 191, 0)], [[11, 21, 31], [254, 254, 254], [10, 20, 30]]);
});

test("the switches leave out a track's sky colours, picture and haze", () => {
  const a = readAmbience(TXV);
  assert.deepEqual(chosenAmbience(a, {}), a);
  const none = chosenAmbience(a, { sky: false, image: false, fog: false });
  assert.equal(none.sky, false);
  assert.deepEqual(none.lightTint, a.lightTint);
  assert.equal(ambientFog(none, 7000), null);
  assert.equal(chosenAmbience(readAmbience("fogColor=1,2,3\r\n"), { fog: false }), null);
  assert.equal(chosenAmbience(null, {}), null);
});

test("the haze keeps its colour and proportions over the view's range", () => {
  const haze = ambientFog(readAmbience(TXV), 7000);
  assert.deepEqual(haze.color, [130, 39, 16]);
  assert.equal(haze.endFt, 7000);
  assert.ok(Math.abs(haze.startFt - (157 / 785) * 7000) < 1e-9);
  assert.equal(ambientFog(null, 7000), null);
});
