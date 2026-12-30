/*
  A gamepad or wheel as the game's analog joystick (MONSTER_EXE_ANALYSIS.md section 7, mode 2):
  the left stick steers, RB / LB shift up and down, and the D-pad's down, held, is an Evolution truck's handbrake.
  The camera (the port's own, `camera()`): the right stick turns and tilts the camera as the Camera keys do, and the
  D-pad's left and right change its distance as the Camera Distance keys do.
  The other buttons are the race's keys (ui/gamepad-nav.js). Every button is the player's to change (Options, Keys,
  Gamepad; game/input/pad-bindings.js); the layout above is the default.
  Browsers report every axis already centred to -1..1, so the game's calibration reduces to the
  dead zone, which the simulation applies.

  The pedal axis (up is throttle) depends on the Gamepad pedals option (`PAD_PEDALS`):
  - "triggers": the left trigger (brake) less the right trigger (throttle). The left stick only
    steers, so a thumb that drifts up or down while steering does not move the truck (a false
    start in a drag race).
  - "stick": the left stick's y, as the game's joystick mode reads it.
  - "both": the triggers while one is pressed, else the left stick's y.
  A pad without the standard mapping always uses the left stick's y: its buttons 6 and 7 need not
  be triggers (USB adapters for older pads often number them their own way).

  A steering wheel set up in Options (game/input/wheel.js) comes before any pad: it steers and its pedals drive.

  Uses the first connected pad in the standard mapping, else the first connected pad; `sample()`
  returns null when there is none, and the keyboard then drives alone.
*/
import { PAD, mergePadBindings, padHeld, padPressed, rightStickDirection } from "./pad-bindings.js";
import { mergeWheel, wheelPad } from "./wheel.js";

const TRIGGER_LEFT = 6, TRIGGER_RIGHT = 7;
const DEAD_ZONE = 0.12;
/**
 * The Gamepad dead zone option (percent, 0 to 25; Community Patch 3's dead zone slider reaches a quarter of the throw)
 * as a fraction of the throw. The port's default is 12 %.
 */
export const padDeadZone = (percent) => {
  const v = Number(percent);
  return Number.isFinite(v) ? Math.min(25, Math.max(0, v)) / 100 : DEAD_ZONE;
};
/** The right stick's dead zone for the camera's tilt: larger, so a thumb resting on it does not drift the camera. */
const TILT_DEAD_ZONE = 0.25;

/**
 * A pad's camera input: `tilt` -1..1 (the way bound to Camera Up is +1, by default the right stick up), `turn` -1..1
 * (Camera Right is +1), both by how far the right stick is pushed the ways they are bound to, and `zoom` -1 (D-pad left,
 * out), +1 (right, in) or 0. A pad without the standard mapping has none (OMC gamepad.rs `pad_camera`).
 */
export function padCamera(pad, bindings = mergePadBindings(null)) {
  if (!pad || pad.mapping !== "standard") return { tilt: 0, zoom: 0, turn: 0 };
  const analog = (id) => Math.max(0, ...(bindings[id] ?? []).map((b) => (rightStickDirection(pad, b) - TILT_DEAD_ZONE) / (1 - TILT_DEAD_ZONE)));
  const tilt = analog("cameraUp") - analog("cameraDown");
  // The cockpit's head angle (game/cockpit3d.js) and the camera's turn, right positive.
  const turn = analog("viewRight") - analog("viewLeft");
  const zoom = (padHeld(pad, bindings.zoomIn) ? 1 : 0) - (padHeld(pad, bindings.zoomOut) ? 1 : 0);
  return { tilt, zoom, turn };
}

/** A pad with its right stick at rest, for the camera while the stick picks a quick message (ui/race-chat.js). */
export const withoutRightStick = (pad) => pad && { connected: pad.connected, mapping: pad.mapping, buttons: pad.buttons, axes: [pad.axes[0] ?? 0, pad.axes[1] ?? 0, 0, 0] };
/** Whether the right stick is back at rest: inside the camera's dead zone both ways. */
export const rightStickRests = (pad) => Math.abs(pad?.axes[2] ?? 0) <= TILT_DEAD_ZONE && Math.abs(pad?.axes[3] ?? 0) <= TILT_DEAD_ZONE;

const TURN_ACTIONS = new Set(["viewLeft", "viewRight", "cameraUp", "cameraDown"]);

/** The Gamepad pedals choices, the first the default. */
export const PAD_PEDALS = Object.freeze(["triggers", "stick", "both"]);

/** The pedal axis of a pad (negative is throttle) for a Gamepad pedals choice. */
export function padPedalAxis(pad, pedals = PAD_PEDALS[0]) {
  if (pad.wheel) return pad.wheel.brake - pad.wheel.throttle;
  const stickY = pad.axes[1] ?? 0;
  if (pad.mapping !== "standard" || pedals === "stick") return stickY;
  const throttle = pad.buttons[TRIGGER_RIGHT]?.value ?? 0, brake = pad.buttons[TRIGGER_LEFT]?.value ?? 0;
  if (pedals === "both" && throttle <= 0 && brake <= 0) return stickY;
  return brake - throttle;
}

let wheelSettings = () => null;
/** The wheel's axes that have said something since the page opened (wheel.js `wheelSample`). */
const wheelMoved = new Set();
/** Where the steering wheel's settings are read (`settings.wheel`), at every sample; null for none. */
export function useWheel(read) { wheelSettings = read ?? (() => null); }

/** The pad to use: the steering wheel when one is set up and connected, else the first connected one in the standard mapping, else the first connected one, else null. */
export function choosePad(pads) {
  const connected = (pads ?? []).filter((p) => p && p.connected);
  const wheel = wheelSettings();
  const driven = wheel?.on ? wheelPad(mergeWheel(wheel), connected, wheelMoved) : null;
  if (driven) return driven;
  return connected.find((p) => p.mapping === "standard") ?? connected[0] ?? null;
}

/** A motor barely turns below about this; any level asked for is lifted over it, so a soft rumble is still felt. */
const MOTOR_START = 0.12;
/**
 * Each effect plays `EFFECT_MS` and is sent again `RESEND_MS` in when its levels hold. Two sends are never closer than
 * `MIN_GAP_MS`, however the levels move: on Windows the browser hands a rumble to the pad on the thread that reads it,
 * and a pad on Bluetooth can hold that thread up, so a steady stream of sends left the stick and triggers unread for
 * seconds at a time.
 */
const EFFECT_MS = 450, RESEND_MS = 300, MIN_GAP_MS = 120, LEVEL_STEP = 0.08;
export const RUMBLE_TIMING = Object.freeze({ EFFECT_MS, RESEND_MS, MIN_GAP_MS, LEVEL_STEP });

/** The level sent to a motor for one asked for (0..1): 0 stays 0, anything else starts where the motor turns. */
export const motorLevel = (v) => (v > 0.01 ? MOTOR_START + (1 - MOTOR_START) * Math.min(1, v) : 0);

/**
 * Options, Keys, Test rumble: half a second of the strong motor, then half a second of the weak one. Resolves to
 * "ok", "no gamepad" or "no rumble" (the browser or the pad has none).
 */
export async function testRumble(nav = navigator) {
  const actuator = choosePad(nav.getGamepads ? [...nav.getGamepads()] : [])?.vibrationActuator;
  if (!choosePad(nav.getGamepads ? [...nav.getGamepads()] : [])) return "no gamepad";
  if (!actuator?.playEffect) return "no rumble";
  try {
    await actuator.playEffect("dual-rumble", { startDelay: 0, duration: 500, strongMagnitude: 1, weakMagnitude: 0 });
    await actuator.playEffect("dual-rumble", { startDelay: 100, duration: 500, strongMagnitude: 0, weakMagnitude: 1 });
    return "ok";
  } catch {
    return "no rumble";
  }
}

/**
 * `pedals` gives the Gamepad pedals choice and `bindings` the player's button changes (`settings.padBindings`), both read
 * at every sample so that a change in the options takes effect at once. `quickChat` says whether View and the right stick
 * pick quick messages now.
 */
export function createGamepadInput(nav = navigator, pedals = () => PAD_PEDALS[0], bindings = () => null, deadZone = () => DEAD_ZONE, quickChat = () => false) {
  let upHeld = false, downHeld = false, rumbling = false, sentStrong = 0, sentWeak = 0, sentAt = 0;
  const sends = [];
  const padNow = () => choosePad(nav.getGamepads ? [...nav.getGamepads()] : []);
  // The quick messages take the right stick (View held, ui/race-chat.js), and the camera has it back once it has come to rest.
  let stickTaken = false;
  const cameraPad = () => {
    const pad = padNow();
    if (pad?.mapping !== "standard") { stickTaken = false; return pad; }
    if (quickChat() && pad.buttons[PAD.BACK]?.pressed) stickTaken = true;
    else if (stickTaken && rightStickRests(pad)) stickTaken = false;
    return stickTaken ? withoutRightStick(pad) : pad;
  };
  return {
    /** The pad's camera input this frame (`padCamera`). */
    camera() { return padCamera(cameraPad(), mergePadBindings(bindings())); },
    /**
     * Whether an input bound to `action` is held now (the camera's buttons, read apart from the keys). The turn and tilt
     * take the right stick by how far it is pushed (`camera`), so only real buttons hold them.
     */
    held(action) {
      const inputs = mergePadBindings(bindings())[action];
      return TURN_ACTIONS.has(action) ? padPressed(cameraPad(), inputs) : padHeld(cameraPad(), inputs);
    },
    /** The joystick input for the simulation, or null with no pad. */
    sample() {
      const pad = choosePad(nav.getGamepads ? [...nav.getGamepads()] : []);
      if (!pad) return null;
      const choice = pedals();
      const y = padPedalAxis(pad, PAD_PEDALS.includes(choice) ? choice : PAD_PEDALS[0]);
      const b = mergePadBindings(bindings());
      const up = padHeld(pad, b.shiftUp), down = padHeld(pad, b.shiftDown);
      // Shifts are edges, like the keys.
      const shiftUp = up && !upHeld, shiftDown = down && !downHeld;
      upHeld = up; downHeld = down;
      return { x: pad.wheel?.steer ?? pad.axes[0] ?? 0, y, deadZone: pad.wheel?.deadZone ?? deadZone(), wheel: !!pad.wheel, shiftUp, shiftDown, handbrake: padHeld(pad, b.handbrake), extra: padHeld(pad, b.extra) };
    },
    /**
     * The pad's two motors, 0..1 (game/input/rumble.js), for the next tenth of a second, or off with both 0. A browser or
     * pad without rumble (Firefox, most adapters) is left alone.
     */
    /** For the rumble readout: the pad in use, whether it can rumble, the levels last sent and the sends in the last second. */
    rumbleInfo() {
      const pad = padNow(), now = performance.now();
      while (sends.length && now - sends[0] > 1000) sends.shift();
      return { pad: pad?.id ?? null, canRumble: !!pad?.vibrationActuator?.playEffect, sent: rumbling ? { strong: sentStrong, weak: sentWeak } : null, perSecond: sends.length };
    },
    /**
     * The pad's two motors, 0..1 (game/input/rumble.js), or off with both 0. A level is lifted to where a motor turns
     * (`motorLevel`). An effect is sent again only when a level moves or it is about to end, and never sooner than
     * `MIN_GAP_MS` after the last (`RUMBLE_TIMING`): sent every frame, a pad on Bluetooth drops them or starts over before
     * its motors spin up, and its input can stall. A browser or pad
     * without rumble (Firefox, most adapters) is left alone.
     */
    rumble(strong, weak, now = performance.now()) {
      const actuator = padNow()?.vibrationActuator;
      if (!actuator?.playEffect) return;
      const s = motorLevel(strong), w = motorLevel(weak);
      if (s === 0 && w === 0) {
        if (!rumbling) return;
        rumbling = false;
        (actuator.reset?.() ?? actuator.playEffect("dual-rumble", { startDelay: 0, duration: 0, strongMagnitude: 0, weakMagnitude: 0 }))?.catch?.(() => {});
        return;
      }
      if (rumbling && now - sentAt < MIN_GAP_MS) return;
      if (rumbling && Math.abs(s - sentStrong) < LEVEL_STEP && Math.abs(w - sentWeak) < LEVEL_STEP && now - sentAt < RESEND_MS) return;
      rumbling = true; sentStrong = s; sentWeak = w; sentAt = now; sends.push(now);
      actuator.playEffect("dual-rumble", { startDelay: 0, duration: EFFECT_MS, strongMagnitude: s, weakMagnitude: w })?.catch?.(() => {});
    },
  };
}
