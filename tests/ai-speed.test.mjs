/*
  AI Speed, from Community Patch 3 (docs/CP3_EXE_ANALYSIS.md 5; game/ai-speed.js).
*/
import test from "node:test";
import assert from "node:assert/strict";
import { AI_SPEED, aiSpeedFactor, aiSpeedPercent, defaultAiSpeed, effectiveAiSpeed, trackAiSpeed } from "../src/game/ai-speed.js";
import { DEFAULT_SETTINGS } from "../src/app/settings.js";
import { hostRules } from "../src/game/host-rules.js";

test("AI Speed is a whole percent, 50 to 130, default 100", () => {
  assert.equal(AI_SPEED.default, 100);
  assert.equal(DEFAULT_SETTINGS.aiSpeed, 100);
  assert.equal(aiSpeedPercent(40), 50);
  assert.equal(aiSpeedPercent(200), 130);
  assert.equal(aiSpeedPercent(114.6), 115);
  assert.equal(aiSpeedPercent(undefined), 100);
  assert.equal(aiSpeedPercent("x"), 100);
});

test("the simulation scales only when the factor is not 1", () => {
  assert.equal(aiSpeedFactor(100), null);
  assert.equal(aiSpeedFactor(70), 0.7);
  assert.equal(aiSpeedFactor(130), 1.3);
  assert.equal(aiSpeedFactor(10), 0.5);
});

test("a running tournament's AI Speed comes first and is shown locked", () => {
  assert.deepEqual(effectiveAiSpeed({ setting: 90 }), { percent: 90, locked: false });
  assert.deepEqual(effectiveAiSpeed({ setting: 90, tournament: 120 }), { percent: 120, locked: true });
  assert.deepEqual(effectiveAiSpeed({ setting: 90, tournament: null }), { percent: 90, locked: false });
  assert.deepEqual(effectiveAiSpeed({ setting: 90, room: 75 }), { percent: 75, locked: true });
});

test("drags and rumbles follow the races' AI Speed until they have their own; a track keeps the one set for it (CP4 beta 0.56)", () => {
  const settings = { ...DEFAULT_SETTINGS, aiSpeed: 90 };
  assert.deepEqual(["circuit", "rally", "drag", "summit"].map((type) => defaultAiSpeed(settings, type)), [90, 90, 90, 90]);
  Object.assign(settings, { aiSpeedDrag: 110, aiSpeedRumble: 60, trackAiSpeeds: { "TPARK.SIT": 75 } });
  assert.deepEqual(["circuit", "rally", "drag", "summit"].map((type) => defaultAiSpeed(settings, type)), [90, 90, 110, 60]);
  assert.equal(trackAiSpeed(settings, "circuit", "TPARK.SIT"), 75);
  assert.equal(trackAiSpeed(settings, "drag", "OTHER.SIT"), 110);
  // A room is told the one its owner has for the room's track.
  assert.equal(hostRules(settings, null, { key: "TPARK.SIT", raceType: "circuit" }).aiSpeed, 75);
  assert.equal(hostRules(settings).aiSpeed, 90);
});
