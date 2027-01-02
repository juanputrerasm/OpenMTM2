/*
  Where between the simulation's last two steps a frame draws the trucks (docs/ARCHITECTURE.md, "Frame pacing"). Pure.

  A frame asks the simulation worker to step to its own time and draws the answer in the next frame, so a frame draws
  the race as it was at the frame before. The answer comes back while the frame is drawn, as a rule; when the worker or
  the page is slow it comes after the next frame has started (on a 60 Hz screen about 12 frames a second, measured on
  a MacBook Air M5 with the developer tools open), and that frame drew the answer before it again: the trucks stood
  still for a frame and then jumped two, which a turn shows as the whole picture jerking. So every frame draws the race
  at the time of the frame before, from whichever answer it has: an answer for that time is drawn as it came, and an
  older one is carried on along its last step, by one step at most.
*/

/** The furthest a frame carries an answer on past its time, in the simulation's steps. */
export const DRAW_AHEAD_STEPS = 1;
/** An answer older than this (ms) is not late but held (a pause, a hidden page): it is drawn as it came. */
export const DRAW_STALE_MS = 100;

/**
 * The share of a step to draw the trucks at, between the answer's `previous` (0) and `current` (1) poses: the answer's
 * own `alpha` carried on to `drawMs`, the time the frame draws the race at (the frame before's time, ms). `tMs` is the
 * time the answer was asked for, `stepS` the simulation's step (s). Never back before the answer's own time, nor
 * on more than `DRAW_AHEAD_STEPS`; an answer without its time or step, or older than `DRAW_STALE_MS`, is drawn as it
 * came.
 */
export function drawAlpha(alpha, tMs, stepS, drawMs, ahead = DRAW_AHEAD_STEPS) {
  if (!Number.isFinite(tMs) || !(stepS > 0) || !Number.isFinite(drawMs) || drawMs - tMs > DRAW_STALE_MS) return alpha;
  const extra = Math.min(ahead, Math.max(0, (drawMs - tMs) / 1000 / stepS));
  return alpha + extra;
}

/**
 * The session time a frame draws `trucks` at: the newest simulation time carried back one step to its `previous`
 * pose, then forward by the draw alpha (`0` is previous, `1` is current, over `1` is carried ahead). The drawn pose
 * and recorded ghosts share this clock.
 */
export function drawnTime(frameTime, alpha, stepS) {
  return frameTime + (Math.max(0, Math.min(2, alpha)) - 1) * stepS;
}
