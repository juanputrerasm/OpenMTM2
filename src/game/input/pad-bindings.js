/*
  Gamepad bindings (the port's own): each action a pad button can press, and the buttons that press it, in the standard
  mapping's numbering. The left stick steers and the triggers or stick work the pedals (Options, Keys, Gamepad pedals);
  those stay fixed. The options screen stores only what the player changed, in `settings.padBindings`.

  The defaults are the layout the port has always had: RB / LB shift, D-pad down is the Emergency Brake, Y the
  helicopter, X the camera, A the dashboard, B the map, Start pauses, D-pad up is Drive Mode, D-pad left and right zoom, Back shows the drag beam lines,
  the right stick turns and tilts the camera, and pressing it recentres it. Each way the right stick goes is an input of
  its own, the virtual buttons 32 to 35, that any camera action can have (OMC input/pad_bindings.rs).
*/
import { msg } from "../strings.js";
import { ACTIONS, editBinding } from "./bindings.js";

/** Standard-mapping button numbers. */
export const PAD = Object.freeze({
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, HOME: 16,
  RS_LEFT: 32, RS_RIGHT: 33, RS_UP: 34, RS_DOWN: 35,
});

/** A readable name for each standard-mapping button. */
export const PAD_BUTTON_NAMES = Object.freeze([
  "A", "B", "X", "Y", "LB", "RB", "LT", "RT", msg("Back"), msg("Start"), msg("Left stick click"), msg("Right stick click"),
  msg("D-pad up"), msg("D-pad down"), msg("D-pad left"), msg("D-pad right"), msg("Home"),
]);

const STICK_NAMES = Object.freeze({
  [PAD.RS_LEFT]: msg("Right stick left"), [PAD.RS_RIGHT]: msg("Right stick right"), [PAD.RS_UP]: msg("Right stick up"), [PAD.RS_DOWN]: msg("Right stick down"),
});
/** A button's name; buttons past the standard ones are numbered, as the browser numbers them. */
export const padButtonLabel = (i) => PAD_BUTTON_NAMES[i] ?? STICK_NAMES[i] ?? `${i + 1}`;

/** The actions read by the driving input itself (game/input/gamepad.js), not as keys. */
export const PAD_DRIVE_ACTIONS = Object.freeze(["shiftUp", "shiftDown", "handbrake", "extra", "zoomIn", "zoomOut"]);

/**
 * The camera actions the race reads from the pad itself (ui/screens/race.js), so that the pad's camera buttons work
 * whatever keys the keyboard has for them (OMC input/pad_bindings.rs `PAD_CAMERA_ACTIONS`). The rear-view mirror's
 * switch is read there too. These are never pressed as keys.
 */
export const PAD_CAMERA_ACTIONS = Object.freeze(["viewLeft", "viewRight", "cameraUp", "cameraDown", "viewForward", "viewBackward", "recenterCamera", "fovZoomIn", "fovZoomOut"]);
const PAD_READ_BY_RACE = new Set([...PAD_CAMERA_ACTIONS, "toggleMirror"]);

/**
 * The actions a button can be given: the keys' actions, in their groups and order, less the ones the sticks and triggers
 * do (OMC input/pad_bindings.rs `pad_actions`). The camera's zoom is a key's action too since OpenMetalCrush PR #20.
 */
const NOT_ON_BUTTONS = new Set(["accelerate", "brake", "left", "right", "chat"]);
export const PAD_ACTIONS = Object.freeze(ACTIONS.filter((a) => !NOT_ON_BUTTONS.has(a.id)));

export const DEFAULT_PAD_BINDINGS = Object.freeze({
  shiftUp: Object.freeze([PAD.RB]),
  shiftDown: Object.freeze([PAD.LB]),
  handbrake: Object.freeze([PAD.DOWN]),
  helicopter: Object.freeze([PAD.Y]),
  camera: Object.freeze([PAD.X]),
  // The right stick turns and tilts the camera; pressing it recentres it.
  viewLeft: Object.freeze([PAD.RS_LEFT]),
  viewRight: Object.freeze([PAD.RS_RIGHT]),
  cameraUp: Object.freeze([PAD.RS_UP]),
  cameraDown: Object.freeze([PAD.RS_DOWN]),
  recenterCamera: Object.freeze([PAD.RS]),
  dashboard: Object.freeze([PAD.A]),
  map: Object.freeze([PAD.B]),
  pause: Object.freeze([PAD.START]),
  driveMode: Object.freeze([PAD.UP]),
  zoomOut: Object.freeze([PAD.LEFT]),
  zoomIn: Object.freeze([PAD.RIGHT]),
  dragBeams: Object.freeze([PAD.BACK]),
});

/** Whether an input is one of the right stick's four ways and not a button. */
export const isRightStickDirection = (b) => b >= PAD.RS_LEFT && b <= PAD.RS_DOWN;
const CAMERA_GROUP = new Set(ACTIONS.filter((a) => a.group === "camera").map((a) => a.id));
/** Whether the right stick's ways can be given to `action`: the camera's actions, since the stick drives nothing. */
export const supportsStickDirections = (action) => CAMERA_GROUP.has(action);
/** Whether `action` can have input `b`. A steering wheel can have many buttons, up to 128. */
export const isBindablePadInput = (action, b) => Number.isInteger(b) && b >= 0 && b < 128 && (!isRightStickDirection(b) || supportsStickDirections(action));

/** The defaults with the player's changes on top. A saved empty list unbinds the action; unknown actions are ignored. */
export function mergePadBindings(saved) {
  const merged = {};
  for (const { id } of PAD_ACTIONS) {
    const list = saved?.[id];
    merged[id] = Array.isArray(list) && list.every((b) => isBindablePadInput(id, b)) ? [...list] : [...(DEFAULT_PAD_BINDINGS[id] ?? [])];
  }
  return merged;
}

/** The action already on `button`, other than `except`, or null. */
export function padConflictFor(bindings, button, except) {
  return PAD_ACTIONS.find((a) => a.id !== except && bindings[a.id]?.includes(button))?.id ?? null;
}

/**
 * Gives `button` to `action` alone: the button leaves any other action (which may be left with none), and the action
 * keeps only this button. Returns the changes to store (`settings.padBindings`).
 */
export function bindPadButton(saved, action, button) {
  const next = { ...(saved ?? {}) };
  if (!PAD_ACTIONS.some((a) => a.id === action) || !isBindablePadInput(action, button)) return next;
  const merged = mergePadBindings(saved);
  for (const { id } of PAD_ACTIONS) {
    if (id !== action && merged[id].includes(button)) next[id] = merged[id].filter((b) => b !== button);
  }
  next[action] = [button];
  return next;
}

/**
 * Adds a button to an action (`slot` null) or replaces one of its buttons, keeping its others (OMC `edit_pad_binding`).
 * Returns the changes to store (`settings.padBindings`).
 */
export function editPadBinding(saved, action, slot, button) {
  const next = { ...(saved ?? {}) };
  if (!PAD_ACTIONS.some((a) => a.id === action) || !isBindablePadInput(action, button)) return next;
  const before = mergePadBindings(saved), merged = mergePadBindings(saved);
  editBinding(merged, action, slot, button);
  for (const { id } of PAD_ACTIONS) if (merged[id].join() !== before[id].join()) next[id] = merged[id];
  return next;
}

/** How far the right stick is pushed the way `input` (32 to 35) names, 0 to 1; 0 on a pad without the standard mapping. */
export function rightStickDirection(pad, input) {
  if (pad?.mapping !== "standard" || !isRightStickDirection(input)) return 0;
  const v = pad.axes[input <= PAD.RS_RIGHT ? 2 : 3] ?? 0;
  const way = input === PAD.RS_LEFT || input === PAD.RS_UP ? -v : v;
  return Number.isFinite(way) ? Math.min(1, Math.max(0, way)) : 0;
}
/** How far the right stick is pushed to count as a button held. */
const STICK_BUTTON_THRESHOLD = 0.65;
/** Whether a pad's input is held: a button, or the right stick pushed that way. */
const inputHeld = (pad, i) => (isRightStickDirection(i) ? rightStickDirection(pad, i) >= STICK_BUTTON_THRESHOLD : !!pad?.buttons[i]?.pressed);
/** Every input's state by its number, the right stick's four ways among the buttons (OMC gamepad.rs `binding_buttons`). */
export const bindingButtons = (pad) => Array.from({ length: Math.max(PAD.RS_DOWN + 1, pad.buttons.length) }, (_, i) => inputHeld(pad, i));

/** Whether any of `buttons` is held on `pad`. */
export const padHeld = (pad, buttons) => !!buttons?.some((i) => inputHeld(pad, i));
/** The same of the real buttons alone, for the camera's turn and tilt, which take the stick by how far it is pushed. */
export const padPressed = (pad, buttons) => !!buttons?.some((i) => !isRightStickDirection(i) && pad?.buttons[i]?.pressed);

/**
 * The button presses that act as keys while driving: `{ button: action }` for every bound action but the driving
 * input's and the camera's, which are read from the pad directly.
 */
export function padKeyButtons(bindings) {
  const out = new Map();
  for (const { id } of PAD_ACTIONS) {
    if (PAD_DRIVE_ACTIONS.includes(id) || PAD_READ_BY_RACE.has(id)) continue;
    for (const b of bindings[id] ?? []) if (!out.has(b)) out.set(b, id);
  }
  return out;
}

/**
 * The actions whose keys go down or up between two samples (`bindingButtons`), as [action, down] (OMC `pad_key_changes`):
 * an action is held while any of its buttons is, so a second one neither presses it again nor lets it go.
 */
export function padKeyChanges(bindings, before, now) {
  const states = new Map();
  for (const [i, action] of padKeyButtons(bindings)) {
    const state = states.get(action) ?? [false, false];
    states.set(action, [state[0] || !!before[i], state[1] || !!now[i]]);
  }
  return [...states].filter(([, [was, is]]) => was !== is).map(([action, [, is]]) => [action, is]);
}

/** The first input newly pressed between two samples of a pad (`bindingButtons`) that `action` can have, or -1 (Options' capture). */
export function newPress(before, now, action = null) {
  for (let i = 0; i < now.length; i++) if (now[i] && !before[i] && isBindablePadInput(action, i)) return i;
  return -1;
}
