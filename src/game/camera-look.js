/*
  The port's own mouse on the external cameras (not the game's): moving the mouse looks round the truck, the wheel
  zooms (the cockpit's lens too, in a narrower range), and Backspace held looks back in the instant replay (in a race
  Look Back turns the camera back, ui/screens/race.js `selectDirection`). A look eases back to the view's own after
  LOOK_RETURN_S seconds without moving the mouse; the zoom stays, for each view on its own, until the view is chosen
  again with the wheel, and is kept for the next games (`settings.cameraZoom`, by view).
  Options, Keys, Mouse: "Enable Mouse Camera Control" (`freeLook`) off leaves the mouse's movement alone, and "Enable
  Mouse Wheel Zoom" is apart from it (`cameraWheelDelta`). Options, Advanced, Cameras: "Reverse free look" turns the
  look the other way on both axes, "Hold free look" keeps a look where it was left, with no easing back, and "Click to
  look" (`drag`) looks only while a mouse button is held on the picture.
  Pure: the screen feeds it the mouse and the keys and reads `yaw`, `pitch`, `zoom` and `back` each frame.
*/

/** Radians of look per pixel of mouse movement. */
export const LOOK_PER_PIXEL = 0.006;
/** How far a look may turn up or down, radians (about 70 degrees). */
export const LOOK_PITCH_MAX = 1.2;
/** Seconds without mouse movement before the look eases back, and how fast it does (per second of the remaining). */
export const LOOK_RETURN_S = 2, LOOK_RETURN_RATE = 3;
/** The zoom a wheel notch changes by, and its range (a factor on the view's distance; under 1 is nearer). */
export const ZOOM_STEP = 1.1, ZOOM_MIN = 0.35, ZOOM_MAX = 4;
/**
 * The cockpit's narrower range, where the zoom is a factor on the lens rather than on the distance (OMC camera_look.rs,
 * OpenMetalCrush PR #20 by och-dx).
 */
export const COCKPIT_ZOOM_MIN = 0.65, COCKPIT_ZOOM_MAX = 1.4;
/** The zoom's range on view `mode`. */
export const zoomLimits = (mode) => (Number(mode) === 0 ? [COCKPIT_ZOOM_MIN, COCKPIT_ZOOM_MAX] : [ZOOM_MIN, ZOOM_MAX]);
/**
 * The wheel's turn as the camera's zoom takes it (OMC settings.rs `camera_wheel_delta`): null with "Enable Mouse Wheel
 * Zoom" off (`mouseWheelZoom`, on by default) or no turn, else `deltaY`, the other way round with "Reverse Mouse Wheel
 * Zoom" (`mouseWheelZoomReverse`). Down (positive) draws the camera out. The wheel is apart from the mouse's look.
 */
export function cameraWheelDelta(settings, deltaY) {
  const d = Number(deltaY);
  if (settings?.mouseWheelZoom === false || !Number.isFinite(d) || d === 0) return null;
  return settings?.mouseWheelZoomReverse === true ? -d : d;
}
/**
 * What a wheel turn does in a race (OMC settings.rs `camera_wheel_action`): null for nothing, else `{ fov, delta }`. With
 * "Enable Shift + Mouse Wheel FOV Zoom" (`mouseWheelFovZoom`, on by default) Shift sends the wheel to the lens zoom
 * alone (z-zoom.js), whether the plain wheel zooms or not; off, the wheel does as usual with Shift held.
 */
export function cameraWheelAction(settings, deltaY, shift) {
  const fov = !!shift && settings?.mouseWheelFovZoom !== false;
  const delta = cameraWheelDelta(fov ? { ...settings, mouseWheelZoom: true } : settings, deltaY);
  return delta === null ? null : { fov, delta };
}
/**
 * A wheel event's turn in pixels, down positive: a browser gives Shift and the wheel as a sideways scroll, and some
 * count lines instead of pixels.
 */
export const wheelPixels = (event) => (event.deltaY || (event.shiftKey ? event.deltaX : 0) || 0) * (event.deltaMode === 1 ? 100 / 3 : event.deltaMode === 2 ? 100 : 1);
/** How long a zoom's readout stays, seconds, and the readout itself: every zoom shows it afresh, at the limits too. */
export const ZOOM_READOUT_S = 3;
export function createZoomReadout() {
  let text = "", until = 0;
  return {
    show(words, now) { text = words; until = now + ZOOM_READOUT_S; },
    /** What it shows at `now` (seconds), "" for nothing. */
    visible: (now) => (now < until ? text : ""),
  };
}
/**
 * The factor held zoom keys (Camera Distance In and Out, or the pad's buttons for them) take a view's zoom by
 * over `dt` seconds (OMC camera_rig.rs `step_zoom`): twice as far out a second, or half as far in; 1 with none, or both.
 */
export function keyZoomFactor(zoomIn, zoomOut, dt) {
  const way = (zoomOut ? 1 : 0) - (zoomIn ? 1 : 0);
  return dt > 0 && way !== 0 ? 2 ** (way * Math.min(dt, 0.1)) : 1;
}
/** The key held to look back. */
export const LOOK_BACK_KEY = "Backspace";

/** The look's options from the settings: `freeLook` (default on), `freeLookInvert`, `freeLookHold` and `freeLookDrag` (default off). */
export function lookOptions(settings = {}) {
  return { enabled: settings.freeLook !== false, invert: settings.freeLookInvert === true, hold: settings.freeLookHold === true, drag: settings.freeLookDrag === true };
}

/** Whether a pointer movement looks round: always, or with "Click to look" only while a button is held (`buttons` of the event). */
export const looksWith = (options, buttons) => !options.drag || (buttons ?? 0) !== 0;

/** The zooms kept from the last games (`settings.cameraZoom`, `{ [view]: factor }`), each held to the range. */
export function storedZooms(stored) {
  const zooms = new Map();
  for (const [mode, value] of Object.entries(stored && typeof stored === "object" ? stored : {})) {
    const v = Number(value);
    if (!Number.isFinite(v) || v <= 0 || !/^\d+$/.test(mode)) continue;
    const [min, max] = zoomLimits(mode);
    zooms.set(Number(mode), Math.max(min, Math.min(max, v)));
  }
  return zooms;
}

/**
 * `options`: a function giving `lookOptions` now, read on every movement and step, so a change in Options applies at once.
 * `saved`: the zooms to start from (`storedZooms`' input), and `onZoom(zooms)`, told of each wheel change with every
 * view's zoom as `{ [view]: factor }`, to keep them.
 */
export function createCameraLook(options = () => ({ enabled: true, invert: false, hold: false }), { saved = null, onZoom = null } = {}) {
  let yaw = 0, pitch = 0, idle = Infinity, back = false;
  const zooms = storedZooms(saved);
  /**
   * The zoom of view `mode` times `factor`, held to its range (`zoomLimits`); `onZoom` is told when it changed, which the
   * return says too (OMC camera_look.rs `scale_zoom`).
   */
  const scaleZoom = (mode, factor) => {
    if (!Number.isFinite(factor) || factor <= 0) return false;
    const now = zooms.get(mode) ?? 1;
    const [min, max] = zoomLimits(mode);
    const next = Math.max(min, Math.min(max, now * factor));
    if (next === now) return false;
    zooms.set(mode, next);
    onZoom?.(Object.fromEntries(zooms));
    return true;
  };
  return {
    /** The mouse moved by `dx`, `dy` pixels: look round (right and down positive on the screen). */
    move(dx, dy) {
      if (!dx && !dy) return;
      const o = options();
      if (!o.enabled) return;
      if (o.invert) { dx = -dx; dy = -dy; }
      yaw -= dx * LOOK_PER_PIXEL;
      // Wrapped to a half turn either way, so the return is the short way round.
      yaw = ((yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      pitch = Math.max(-LOOK_PITCH_MAX, Math.min(LOOK_PITCH_MAX, pitch - dy * LOOK_PER_PIXEL));
      idle = 0;
    },
    /**
     * A wheel turn on view `mode`: down (positive `deltaY`) draws the camera out, up brings it in. Returns whether the
     * zoom changed.
     */
    wheel(mode, deltaY) {
      if (!Number.isFinite(deltaY) || deltaY === 0) return false;
      return scaleZoom(mode, deltaY > 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
    },
    scaleZoom,
    /** View `mode`'s zoom back to 1 (Recenter Camera), kept so. */
    resetZoom(mode) {
      if (!zooms.delete(mode)) return;
      onZoom?.(Object.fromEntries(zooms));
    },
    /** Every view's zoom back to 1 (the console's `camera reset`), kept so. */
    resetZooms() {
      if (!zooms.size) return;
      zooms.clear();
      onZoom?.({});
    },
    /** Backspace down or up. */
    setBack(on) { back = !!on; },
    /** Ease the look back once the mouse has rested `LOOK_RETURN_S` seconds. */
    step(dt) {
      idle += dt;
      const o = options();
      // Free look off: a look left from before eases back at once; held: it stays.
      if (o.enabled && (o.hold || idle < LOOK_RETURN_S)) return;
      const k = Math.min(1, LOOK_RETURN_RATE * dt);
      yaw -= yaw * k;
      pitch -= pitch * k;
      if (Math.abs(yaw) < 1e-4) yaw = 0;
      if (Math.abs(pitch) < 1e-4) pitch = 0;
    },
    /** The look now, radians: `yaw` round the truck (with half a turn while looking back), `pitch` up. */
    get yaw() { return yaw + (back ? Math.PI : 0); },
    get pitch() { return pitch; },
    /** The mouse's own yaw, without the half turn of looking back (the cockpit and the Hood, which look back their way). */
    get mouseYaw() { return yaw; },
    get back() { return back; },
    /** The zoom of view `mode`, 1 until the wheel changes it. */
    zoom(mode) { return zooms.get(mode) ?? 1; },
    /** The look let go at once (a new view, a new truck); the zooms stay. */
    reset() { yaw = 0; pitch = 0; idle = Infinity; },
  };
}

/**
 * A point to look at from `position` toward `target` (game feet), the direction turned by `yaw` round the vertical and
 * tilted by `pitch` (radians): the BlimpCam's and RaceCam's look, which stand still and turn their gaze.
 */
export function turnedTarget(position, target, yaw, pitch) {
  const d = [target[0] - position[0], target[1] - position[1], target[2] - position[2]];
  const length = Math.hypot(...d) || 1;
  const heading = Math.atan2(d[0], d[2]) + yaw;
  const up = Math.max(-1.5, Math.min(1.5, Math.atan2(d[1], Math.hypot(d[0], d[2])) + pitch));
  return [position[0] + Math.sin(heading) * Math.cos(up) * length, position[1] + Math.sin(up) * length, position[2] + Math.cos(heading) * Math.cos(up) * length];
}
