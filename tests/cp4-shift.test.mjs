import test from "node:test";
import assert from "node:assert/strict";
import { LOW_SPEED_NEUTRAL_FT_S, lowSpeedNeutral } from "../src/game/cp4-shift.js";

const GEARS = { PARK: 1, REVERSE: 2, NEUTRAL: 3, FIRST: 4 };
const box = (gear, shiftRequest = -1) => ({ gear, shiftRequest });

test("CP4 beta 0.55: First to Neutral and Neutral to Reverse while rolling at up to 44 ft/s", () => {
  let c = box(GEARS.FIRST);
  assert.equal(lowSpeedNeutral(c, false, 20, GEARS), true);
  assert.deepEqual(c, { gear: GEARS.NEUTRAL, shiftRequest: 0 });
  c = box(GEARS.NEUTRAL);
  assert.equal(lowSpeedNeutral(c, false, LOW_SPEED_NEUTRAL_FT_S, GEARS), true);
  assert.equal(c.gear, GEARS.REVERSE);
});

test("CP4 beta 0.55: faster, stopped, automatic, Reverse to Park and upshifts are left to the gearbox", () => {
  for (const [c, auto, vf] of [
    [box(GEARS.FIRST), false, 44.5], [box(GEARS.FIRST), false, 0], [box(GEARS.FIRST), true, 20],
    [box(GEARS.REVERSE), false, 20], [box(GEARS.FIRST, 1), false, 20], [box(GEARS.FIRST, 0), false, 20],
  ]) {
    const before = { ...c };
    assert.equal(lowSpeedNeutral(c, auto, vf, GEARS), false);
    assert.deepEqual(c, before);
  }
});
