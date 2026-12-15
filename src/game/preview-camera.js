/*
  Driver Check-in's truck preview camera (render/truck-preview.js, "orbit"): the port's own, as OpenMetalCrush has it
  (menu_preview.rs). The camera circles the truck in the mini garage (MODELS\GARAGE.BIN) from 14 ft over the floor,
  looking at the truck 2.5 ft up. A drag across the preview turns it round the truck, and the circling comes back 3 s
  after the press is let go, easing up to speed over 1.5 s. The wheel zooms: the circle from 8 ft out to the garage's
  walls (its box less 1.5 ft), then past them the lens widens from 60 degrees up to the widest the Field of view option
  gives (120 degrees across a 4:3 screen). Zooming back in narrows the lens first. The exact camera of classic MTM2's
  preview is not known (MONSTER_EXE_ANALYSIS.md, "Driver Check-in truck preview").

  Game feet, the garage's own axes. No three.js here: the render side places its camera from these figures.
*/
import { FOV_ACROSS_MAX, fovBase } from "./cameras.js";

/** Radians a second the camera goes round the truck. */
export const ORBIT_RATE = 0.3;
/** Where the truck stands in the garage, game feet. */
export const STAND = Object.freeze([2, 0, 3]);
/** The circle's radius as the preview opens, feet. */
export const ORBIT_RADIUS_FT = 20;
/** The turn camera's eye over the floor, and the height on the truck it looks at, feet. */
export const TURN_EYE_FT = 14;
export const TURN_AIM_FT = 2.5;
/** The preview's vertical field of view as it opens, degrees. */
export const TURN_FOV = 60;
/** The closest the camera comes to the truck, and how far it keeps from the garage's walls, feet. */
export const ZOOM_NEAREST_FT = 8;
export const WALL_CLEAR_FT = 1.5;
/** A wheel line's zoom: the circle's radius by this factor, or past the walls the field of view by these degrees. */
export const ZOOM_STEP = 1.12;
export const FOV_STEP = 4;
/** Radians the camera turns for a stage pixel (of the 640 x 480 menu stage) dragged across the preview. */
export const DRAG_RATE = 0.012;
/** Seconds after the press is let go before the circling starts again, and the seconds it takes to come up to speed. */
export const RESUME_S = 3;
export const RESUME_EASE_S = 1.5;

/** The widest vertical field of view the Field of view option gives (120 degrees across a 4:3 screen, about 104.8). */
export const widestFov = () => fovBase({ chaseFov: FOV_ACROSS_MAX });

/** The zoom as the preview opens. */
export const defaultZoom = () => ({ radius: ORBIT_RADIUS_FT, fov: TURN_FOV });

/**
 * The widest circle round the stand that keeps the camera `WALL_CLEAR_FT` inside the garage's walls. `room`: the
 * garage's box, `[[minX, minY, minZ], [maxX, maxY, maxZ]]` in game feet, or null (twice the opening circle).
 */
export function farthest(room) {
  const far = room
    ? Math.min(STAND[0] - room[0][0], room[1][0] - STAND[0], STAND[2] - room[0][2], room[1][2] - STAND[2]) - WALL_CLEAR_FT
    : ORBIT_RADIUS_FT * 2;
  return Math.max(far, ZOOM_NEAREST_FT);
}

/**
 * `lines` of the wheel (out positive): the circle widens up to `far`, then the lens up to `widest`; zooming in narrows
 * the lens back to `TURN_FOV` first, then the circle down to `ZOOM_NEAREST_FT`.
 */
export function zoomed({ radius, fov }, lines, far, widest = widestFov()) {
  if (lines > 0) {
    const wanted = radius * ZOOM_STEP ** lines;
    if (wanted <= far) radius = wanted;
    else {
      const used = radius < far ? Math.log(far / radius) / Math.log(ZOOM_STEP) : 0;
      radius = Math.max(radius, far);
      fov = Math.min(fov + (lines - used) * FOV_STEP, Math.max(widest, fov));
    }
  } else if (lines < 0) {
    let left = -lines;
    if (fov > TURN_FOV) {
      const narrow = Math.min(left, (fov - TURN_FOV) / FOV_STEP);
      fov -= narrow * FOV_STEP;
      left -= narrow;
    }
    radius = Math.max(radius / ZOOM_STEP ** left, Math.min(ZOOM_NEAREST_FT, radius));
  }
  return { radius, fov };
}

/**
 * The circling's speed, radians a second, `sinceHeld` seconds after the press was let go (null: not held since the
 * preview opened): none for `RESUME_S`, then easing up to `ORBIT_RATE` over `RESUME_EASE_S`.
 */
export function orbitRate(sinceHeld) {
  if (sinceHeld === null || sinceHeld === undefined) return ORBIT_RATE;
  return ORBIT_RATE * Math.min(1, Math.max(0, (sinceHeld - RESUME_S) / RESUME_EASE_S));
}

/** Wheel lines from a browser wheel event's `deltaY` and `deltaMode` (down, zoom out, positive). */
export function wheelLines(deltaY, deltaMode = 0) {
  if (!Number.isFinite(deltaY)) return 0;
  // Pixels as OpenMetalCrush reads a pixel scroll (40 a line); a page as 3 lines.
  return deltaMode === 1 ? deltaY : deltaMode === 2 ? deltaY * 3 : deltaY / 40;
}

/**
 * The turn camera at `angle` round the stand and the zoom `{ radius, fov }`: `{ eye, at, fov }`, game feet (x right,
 * y up, z forward, the garage's axes).
 */
export function turnCamera(angle, zoom = defaultZoom()) {
  return {
    eye: [STAND[0] + Math.sin(angle) * zoom.radius, TURN_EYE_FT, STAND[2] - Math.cos(angle) * zoom.radius],
    at: [STAND[0], TURN_AIM_FT, STAND[2]],
    fov: zoom.fov,
  };
}

/**
 * The player's hand on the turn camera: `drag(stagePixels)` turns it (right positive) while the press is held,
 * `release()` lets go, `wheel(lines)` zooms, `step(dt)` moves the circling on. `room` as `farthest` takes it.
 */
export function createPreviewCamera({ angle = 0.8, room = null } = {}) {
  let zoom = defaultZoom(), sinceHeld = null, held = false, far = farthest(room);
  return {
    get angle() { return angle; },
    get zoom() { return { ...zoom }; },
    get held() { return held; },
    setRoom(next) { far = farthest(next); },
    press() { held = true; sinceHeld = 0; },
    drag(stagePixels) { if (held) angle -= stagePixels * DRAG_RATE; },
    release() { held = false; },
    wheel(lines) { if (lines) zoom = zoomed(zoom, lines, far); },
    step(dt) {
      if (held) sinceHeld = 0;
      else if (sinceHeld !== null) sinceHeld += dt;
      angle += dt * orbitRate(sinceHeld);
    },
    camera() { return turnCamera(angle, zoom); },
  };
}
