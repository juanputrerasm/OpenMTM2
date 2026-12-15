/*
  Community Patch 4 beta 0.55's shift rule (CP4_EXE_ANALYSIS.md 24.5), an option (`cp4LowSpeedNeutral`): with manual
  shifting, First to Neutral and Neutral to Reverse may be selected while rolling forward at up to
  `LOW_SPEED_NEUTRAL_FT_S` (30 mph). MTM2 and earlier CP4 builds take them only when the truck is not rolling forward.
  Reverse to Park still needs a truck that is not rolling forward. Requests in automatic are left to the gearbox.

  Runs on the controls after the keys and before the truck step, whose gearbox would refuse the shift. Pure.
*/

/** The highest forward speed at which First to Neutral and Neutral to Reverse are taken, ft/s. */
export const LOW_SPEED_NEUTRAL_FT_S = 44;

/** Take a pending manual downshift out of First or Neutral now when the rule allows it. `gears`: { FIRST, NEUTRAL }. */
export function lowSpeedNeutral(controls, autoShift, forwardSpeed, gears) {
  if (autoShift || controls.shiftRequest >= 0) return false;
  if (controls.gear !== gears.FIRST && controls.gear !== gears.NEUTRAL) return false;
  if (!(forwardSpeed > 0 && forwardSpeed <= LOW_SPEED_NEUTRAL_FT_S)) return false;
  controls.gear -= 1;
  controls.shiftRequest = 0;
  return true;
}
