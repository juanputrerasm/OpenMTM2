/*
  AI Speed, from Community Patch 3 (docs/CP3_EXE_ANALYSIS.md 5): a whole percent, default 100. It
  multiplies each computer truck's autopilot target speed and engine torque by percent / 100. The player's
  truck and trucks another machine drives are never scaled. A running tournament's own value takes its place.

  From Community Patch 4 beta 0.56 (docs/CP4_056_FEATURES.md 6.1): 50 to 130 (70 before), a value of its own for drag
  races and for Summit Rumbles, and one remembered for each track it was changed on.
*/

export const AI_SPEED = Object.freeze({ min: 50, max: 130, step: 5, default: 100 });

/** The setting as the game reads it: a whole percent clamped to 50..130; anything unreadable is 100. */
export function aiSpeedPercent(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return AI_SPEED.default;
  return Math.min(AI_SPEED.max, Math.max(AI_SPEED.min, n));
}

/** The factor the simulation applies, or null at 100 % (the game scales only when the factor is not 1). */
export function aiSpeedFactor(value) {
  const percent = aiSpeedPercent(value);
  return percent === 100 ? null : percent / 100;
}

/**
 * The AI Speed in force and whether something other than the Options value set it: a running tournament's
 * own value comes first, then an online room's, then the player's setting.
 */
export function effectiveAiSpeed({ setting, tournament = null, room = null } = {}) {
  if (Number.isFinite(Number(tournament)) && tournament !== null) return { percent: aiSpeedPercent(tournament), locked: true };
  if (Number.isFinite(Number(room)) && room !== null) return { percent: aiSpeedPercent(room), locked: true };
  return { percent: aiSpeedPercent(setting), locked: false };
}

/** The AI Speed of races of `raceType` that have none of their own: drags and rumbles take the races' until set. */
export function defaultAiSpeed(settings, raceType) {
  const own = raceType === "drag" ? settings?.aiSpeedDrag : raceType === "summit" ? settings?.aiSpeedRumble : null;
  return aiSpeedPercent(own ?? settings?.aiSpeed);
}

/** The AI Speed of a race on the track `key` (app/catalog `trackKey`): the one set for it, else its race type's. */
export function trackAiSpeed(settings, raceType, key) {
  const own = key ? settings?.trackAiSpeeds?.[key] : null;
  return Number.isFinite(own) ? aiSpeedPercent(own) : defaultAiSpeed(settings, raceType);
}
