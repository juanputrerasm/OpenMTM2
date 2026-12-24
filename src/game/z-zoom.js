/*
  The lens zoom (the port's FOV zoom, OMC rules/z_zoom.rs): it narrows or widens the field of view and leaves the camera
  where it is, apart from the distance zoom (camera-look.js). It has the value, step and range of the game's Z mode zoom.
  Pure, so it runs under Node.
*/

/** Z mode's zoom (MONSTER_EXE_ANALYSIS.md 11): the camera's 16.16 zoom value moves by 0x1000 within 0x1000..0x20000. */
export const ZOOM_ONE = 0x10000, ZOOM_STEP = 0x1000, ZOOM_MIN = 0x1000, ZOOM_MAX = 0x20000;
/** How much nearer a zoom value brings the view: 16 at 0x1000, a half at 0x20000. */
export const zoomFactor = (value) => ZOOM_ONE / value;
/**
 * A zoom key held (the port's own): after ZOOM_HOLD_S seconds the zoom goes on at ZOOM_HOLD_DOUBLINGS a second (from 1x
 * to 0.5x in one second), changing by the same proportion all the way.
 */
export const ZOOM_HOLD_S = 0.25, ZOOM_HOLD_DOUBLINGS = 1;
/** The next zoom value for a hold of `way` (-1 out, +1 in) over `dt` seconds, held to the game's range. */
export function heldZoom(value, way, dt) {
  if (!way || !(dt > 0)) return value;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, value * 2 ** (-way * ZOOM_HOLD_DOUBLINGS * dt)));
}
/** A kept zoom value (`settings.cameraFovZoom`) if it is one, else null. */
export const keptZoom = (value) => (Number.isFinite(value) && value >= ZOOM_MIN && value <= ZOOM_MAX ? value : null);
/** The zoom value `value` moved one of the game's steps `way` (-1 out, +1 in), held to the range. */
const stepped = (value, steps) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, value - steps * ZOOM_STEP));
/**
 * The FOV zoom keys and buttons over time (OMC `FovZoomInput`): a press is one of the game's steps, and held past
 * ZOOM_HOLD_S it zooms on smoothly. `step(value, way, dt)` gives the new value, or null when nothing changes.
 */
export function createFovZoomInput() {
  let held = 0, heldFor = 0;
  return {
    step(value, way, dt) {
      way = Math.sign(way || 0);
      if (way === 0) { held = 0; heldFor = 0; return null; }
      if (!(dt > 0) || !Number.isFinite(dt)) return null;
      let next;
      if (way !== held) {
        held = way; heldFor = 0;
        next = stepped(value, way);
      } else {
        const before = heldFor;
        heldFor += Math.min(dt, 0.1);
        next = heldZoom(value, way, Math.max(heldFor - ZOOM_HOLD_S, 0) - Math.max(before - ZOOM_HOLD_S, 0));
      }
      return next === value ? null : next;
    },
  };
}
/** Shift and the wheel (OMC `wheel_zoom`): a step a notch of 100, in proportion; null when nothing changes. */
export function wheelZoom(value, deltaY) {
  if (keptZoom(value) === null || !Number.isFinite(deltaY) || deltaY === 0) return null;
  const next = stepped(value, -deltaY / 100);
  return next === value ? null : next;
}
/** The factor as the readout has it: two decimals at most ("1.07"). */
export const zoomFigure = (value) => Math.round(zoomFactor(value) * 100) / 100;
