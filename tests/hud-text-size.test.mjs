import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HUD_TEXT_SIZE, hudFontScale, hudTextScale } from "../src/render/bitmap-text.js";
import { gaugeLayout } from "../src/render/race-gauges.js";
import { DEFAULT_SETTINGS } from "../src/app/settings.js";

test("HUD text size runs 50% to 150% in steps of 10, 100% the game's", () => {
  assert.deepEqual({ ...HUD_TEXT_SIZE }, { min: 50, max: 150, step: 10 });
  assert.equal(DEFAULT_SETTINGS.hudTextSize, 100);
  assert.equal(hudTextScale(DEFAULT_SETTINGS.hudTextSize), 1);
  assert.equal(hudTextScale(undefined), 1);
  assert.equal(hudTextScale(70), 0.7);
  assert.equal(hudTextScale(10), 0.5);
  assert.equal(hudTextScale(400), 1.5);
  assert.equal(hudTextScale("nonsense"), 1);
});

test("the gauges' figures take the HUD text size; the dials and the gear strip's spacing keep the font scale", () => {
  const s = hudFontScale(1440);
  const plain = gaugeLayout(2560, 1440, s);
  assert.equal(plain.textScale, s);
  const small = gaugeLayout(2560, 1440, s, s * hudTextScale(60));
  assert.equal(small.textScale, s * 0.6);
  assert.equal(small.gear.pitch, plain.gear.pitch);
  assert.equal(small.labelR, plain.labelR);
  assert.equal(small.needleR, plain.needleR);
});

test("the race scales the timing boards, the drive mode, the gauges' figures and the end loading board; the version mark does not", () => {
  const race = readFileSync(new URL("../src/ui/screens/race.js", import.meta.url), "utf8");
  assert.match(race, /const k = s \* hudTextScale\(context\.settings\.hudTextSize\)/);
  for (const panel of ["hud", "flyHud", "driveHud"]) assert.match(race, new RegExp(`${panel}\\.setScale\\(k, ratio\\)`));
  assert.match(race, /gauges\.setSize\(width, height, s, k\)/);
  assert.match(race, /board\.setTextScale\(hudTextScale\(context\.settings\.hudTextSize\)\)/);
  const watermark = readFileSync(new URL("../src/ui/watermark.js", import.meta.url), "utf8");
  assert.doesNotMatch(watermark, /hudTextScale|hudTextSize/);
});
