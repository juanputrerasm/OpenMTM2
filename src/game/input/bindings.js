/*
  Keyboard bindings: each action maps to the key codes (KeyboardEvent.code) that trigger it.
  The options screen stores only what the player changed, in `settings.bindings`.
*/
import { msg } from "../strings.js";
/**
 * The groups the actions are listed in on Options' Keyboard and Gamepad pages, by what they are for (OMC
 * input/bindings.rs `ActionGroup`, OpenMetalCrush PR #20 by och-dx); `label` is the page's heading.
 */
export const ACTION_GROUPS = Object.freeze({
  driving: Object.freeze({ id: "driving", label: msg("Driving Controls") }),
  camera: Object.freeze({ id: "camera", label: msg("Camera Controls") }),
  misc: Object.freeze({ id: "misc", label: msg("Miscellaneous Controls") }),
  multiplayer: Object.freeze({ id: "multiplayer", label: msg("Multiplayer & Chat") }),
});
const action = (id, label, group) => Object.freeze({ id, label, group });
/**
 * The actions in the order the options list them, each group together, the opposite camera actions in pairs. `label`
 * is the game's own tag for the action (the options screen shows it through `context.t`). The ids are what the saved
 * bindings keep.
 */
export const ACTIONS = Object.freeze([
  action("accelerate", msg("Accelerate"), "driving"),
  action("brake", msg("Brake"), "driving"),
  action("left", msg("Turn Left"), "driving"),
  action("right", msg("Turn Right"), "driving"),
  action("shiftUp", msg("Shift Up"), "driving"),
  action("shiftDown", msg("Shift Down"), "driving"),
  // 4x4 Evolution's own (its "Emergency Brake"): held, the rear brakes lock; only an Evolution truck has one.
  action("handbrake", msg("Emergency Brake"), "driving"),
  // 4x4 Evolution's own: the transfer case, 2WD, 4WD High, 4WD Low, round again (Evo physics, a four-wheel-drive vehicle).
  action("driveMode", msg("Drive Mode"), "driving"),
  // Held, for the imported extensions (docs/EXTENSIONS.md, `truck.action`): what it does is theirs to say.
  action("extra", msg("Extension Action"), "driving"),

  // The game's four View keys (MONSTER_EXE_ANALYSIS.md 11) as continuous camera rotation, apart from the forward and
  // backward view shortcuts, the recentre and the rear-view mirror (OpenMetalCrush PR #4 by och-dx): held, they swing a
  // chase camera round the truck and tilt it, and in the cockpit they set the head's angle. The distance keys (PR #20)
  // zoom the view as the wheel does; the FOV keys narrow and widen the lens without moving the camera (game/z-zoom.js).
  action("viewLeft", msg("Camera Left"), "camera"),
  action("viewRight", msg("Camera Right"), "camera"),
  action("cameraUp", msg("Camera Up"), "camera"),
  action("cameraDown", msg("Camera Down"), "camera"),
  action("zoomIn", msg("Camera Distance In"), "camera"),
  action("zoomOut", msg("Camera Distance Out"), "camera"),
  action("fovZoomIn", msg("Camera FOV Zoom In"), "camera"),
  action("fovZoomOut", msg("Camera FOV Zoom Out"), "camera"),
  action("viewBackward", msg("Look Back"), "camera"),
  action("viewForward", msg("Look Forward"), "camera"),
  action("camera", msg("Camera"), "camera"),
  action("recenterCamera", msg("Recenter Camera"), "camera"),
  // The game's Camera key (MONSTER_EXE_ANALYSIS.md 11): the camera to the truck before, with Shift to the next one.
  action("nextTruck", msg("Next truck"), "camera"),
  action("dashboard", msg("Dashboard"), "camera"),
  action("toggleMirror", msg("Toggle Rearview Mirror"), "camera"),
  // Not one of the game's: in a headset, makes where the head is the driving position (docs/VR.md).
  action("recenter", msg("Recentre VR view"), "camera"),

  action("autoStage", msg("Auto Stage"), "misc"),
  action("horn", msg("Horn"), "misc"),
  action("headlights", msg("Headlights"), "misc"),
  action("helicopter", msg("Helicopter"), "misc"),
  action("crashDamage", msg("Crash Damage"), "misc"),
  action("yeehaw", msg("YeeHaw"), "misc"),
  action("hud", msg("Timing display"), "misc"),
  action("fps", msg("FPS counter"), "misc"),
  action("map", msg("Map"), "misc"),
  // Not one of the game's: the OpenMTM2 map's zoom (render/open-map.js), a step in or out a press.
  action("mapZoomIn", msg("Map zoom in"), "misc"),
  action("mapZoomOut", msg("Map zoom out"), "misc"),
  action("names", msg("Names"), "misc"),
  action("finder", msg("Finder"), "misc"),
  action("dragBeams", msg("Drag beam lines"), "misc"),
  action("pause", msg("Pause"), "misc"),

  // The game's Chat key: in a network race, opens the box to type a line (ui/race-chat.js), where Tab turns it to the team.
  action("chat", msg("Chat"), "multiplayer"),
]);

export const DEFAULT_BINDINGS = Object.freeze({
  accelerate: Object.freeze(["ArrowUp", "KeyW"]),
  brake: Object.freeze(["ArrowDown", "KeyS"]),
  left: Object.freeze(["ArrowLeft", "KeyA"]),
  right: Object.freeze(["ArrowRight", "KeyD"]),
  shiftUp: Object.freeze(["KeyQ", "PageUp"]),
  shiftDown: Object.freeze(["KeyZ", "PageDown"]),
  handbrake: Object.freeze(["KeyB"]),
  driveMode: Object.freeze(["KeyR"]),
  extra: Object.freeze(["KeyE"]),
  helicopter: Object.freeze(["KeyH"]),
  // The game's own key is S, which is Brake here (WASD).
  autoStage: Object.freeze(["KeyT"]),
  horn: Object.freeze(["Space"]),
  yeehaw: Object.freeze(["KeyY"]),
  camera: Object.freeze(["KeyV"]),
  // The game's own K.
  nextTruck: Object.freeze(["KeyK"]),
  dashboard: Object.freeze(["KeyG"]),
  hud: Object.freeze(["KeyO"]),
  fps: Object.freeze(["KeyU"]),
  // The game's Insert; End in place of the game's Delete, which recentres the camera.
  viewLeft: Object.freeze(["Insert"]),
  viewRight: Object.freeze(["End"]),
  recenterCamera: Object.freeze(["Delete"]),
  // The camera's zoom, as the wheel's (OMC input/bindings.rs `default_keys`, OpenMetalCrush PR #20 by och-dx).
  zoomIn: Object.freeze(["NumpadMultiply"]),
  zoomOut: Object.freeze(["NumpadDivide"]),
  fovZoomIn: Object.freeze(["Shift+Equal", "Shift+NumpadAdd"]),
  fovZoomOut: Object.freeze(["Shift+Minus", "Shift+NumpadSubtract"]),
  // Held: the chase camera tilts (game/cameras.js `CAMERA_PITCH_RATE`), as the game's keypad minus and plus: Camera Up
  // raises the camera to look down on the truck, Camera Down lowers it. In the cockpit they tilt the head up and down.
  cameraUp: Object.freeze(["Minus", "NumpadSubtract"]),
  cameraDown: Object.freeze(["Equal", "NumpadAdd"]),
  // Look Forward and Look Back: held, Look Back looks behind (or pressed, with the Momentary Look Back options off);
  // Look Forward faces the view ahead.
  viewForward: Object.freeze(["Home"]),
  viewBackward: Object.freeze(["Backspace"]),
  toggleMirror: Object.freeze(["KeyM"]),
  map: Object.freeze(["Tab"]),
  mapZoomIn: Object.freeze(["BracketRight"]),
  mapZoomOut: Object.freeze(["BracketLeft"]),
  names: Object.freeze(["KeyN"]),
  finder: Object.freeze(["KeyF"]),
  // Shows and hides the drag strip's beam lines mid-race (render/drag-beams.js; the port's key, L is Headlights).
  dragBeams: Object.freeze(["KeyI"]),
  headlights: Object.freeze(["KeyL"]),
  crashDamage: Object.freeze(["KeyX"]),
  pause: Object.freeze(["Escape", "KeyP"]),
  chat: Object.freeze(["Enter", "NumpadEnter"]),
  recenter: Object.freeze(["KeyC"]),
});

/** The two lens zoom actions, the only ones whose keys may be a chord: "Shift+" and a key's code (OMC `FOV_ACTIONS`). */
export const FOV_ACTIONS = Object.freeze(["fovZoomIn", "fovZoomOut"]);
export const isFovAction = (id) => FOV_ACTIONS.includes(id);
const SHIFT_CHORD = "Shift+";
/** Whether Shift with `code` is a lens zoom chord. Shift is a modifier for these alone; any other held key stays its own. */
export const shiftFovUses = (bindings, code) => FOV_ACTIONS.some((id) => !!bindings?.[id]?.includes(SHIFT_CHORD + code));
/**
 * Whether one of `action`'s keys is held, `down` having the codes held and `shift` whether Shift is (OMC keyboard.rs
 * `held`): a "Shift+" chord counts only for a lens zoom action, and a key that is such a chord with Shift is not its own.
 */
export function actionHeld(bindings, action, down, shift = false) {
  return !!bindings?.[action]?.some((code) => (code.startsWith(SHIFT_CHORD)
    ? isFovAction(action) && shift && down.has(code.slice(SHIFT_CHORD.length))
    : down.has(code) && !(shift && shiftFovUses(bindings, code))));
}
/** The keys GOLD mode (`gold`) and Z mode (`zKeys`) take with Ctrl, only while they are on (OMC gold.rs `claims_chord`). */
export const goldClaimsChord = (code, { gold = false, zKeys = false } = {}) => (zKeys && code === "KeyL") || (gold && ["KeyT", "KeyB", "KeyW", "KeyY"].includes(code));

/**
 * Whether a key event is a combination and not a race key (OMC app.rs `race_key_combination`): Alt or Cmd with any key,
 * and Ctrl with the keys GOLD and Z mode claim (`claims(code)`). Any other key with Ctrl is a race key only where the
 * player gave Ctrl to an action: elsewhere the browser's own shortcuts (Ctrl+R, Ctrl+F) press nothing in the race.
 */
export function raceKeyCombination(event, bindings, claims = null) {
  if (event.altKey || event.metaKey) return true;
  if (!event.ctrlKey) return false;
  if (claims?.(event.code)) return true;
  return !Object.values(bindings ?? {}).some((codes) => codes.includes("ControlLeft") || codes.includes("ControlRight"));
}

/** The keys an action has from its saved list, or null to take its defaults: a saved empty list unbinds it. */
const savedCodes = (codes) => (Array.isArray(codes) && codes.every((c) => typeof c === "string") ? codes : null);

/**
 * The defaults with the player's changes on top; unknown actions are ignored and a saved empty list unbinds the action
 * (OMC input/bindings.rs `merge_bindings`). Settings saved before the separate camera actions are brought over: the old
 * default Delete on View Right gives way to Recenter Camera, the old Tab and M pair of the map leaves M to the
 * rear-view mirror, and the new Look Forward, Look Back and camera zoom defaults never take a key the player gave to
 * another action. A lens zoom chord may share the tilt keys' own key, and no other action's.
 */
export function mergeBindings(saved) {
  const merged = {};
  const has = (id) => saved != null && Object.hasOwn(saved, id);
  for (const { id } of ACTIONS) {
    let codes = savedCodes(saved?.[id]);
    // Migrate the old default Delete binding when introducing camera recenter.
    if (id === "viewRight" && !has("recenterCamera") && codes?.length === 1 && codes[0] === "Delete") codes = null;
    merged[id] = codes ? [...codes] : [...DEFAULT_BINDINGS[id]];
  }
  // Old options saved every action, including the former Tab and M map default: keep a custom M, move only that pair.
  if (!has("toggleMirror")) {
    if (merged.map.length === 2 && merged.map.includes("Tab") && merged.map.includes("KeyM")) merged.map = merged.map.filter((c) => c !== "KeyM");
    if (ACTIONS.some(({ id }) => id !== "toggleMirror" && merged[id].includes("KeyM"))) merged.toggleMirror = [];
  }
  // Do not steal a custom key from an older control when adding the new defaults.
  for (const id of ["extra", "viewForward", "viewBackward", "zoomIn", "zoomOut"]) {
    if (has(id)) continue;
    merged[id] = merged[id].filter((code) => !ACTIONS.some((other) => other.id !== id && merged[other.id].includes(code)));
  }
  for (const id of FOV_ACTIONS) {
    if (has(id)) continue;
    merged[id] = merged[id].filter((code) => !ACTIONS.some((other) => other.id !== id && merged[other.id].some((key) => key === code
      || (other.id !== "cameraUp" && other.id !== "cameraDown" && SHIFT_CHORD + key === code))));
  }
  return merged;
}

/**
 * Changes one of an action's inputs and leaves its others (OMC input/bindings.rs `edit_binding`): `slot` replaces that
 * one, null adds another. The input leaves the action that had it, which keeps its own others. `bindings` (the merged
 * keys or pad buttons) is changed in place.
 */
export function editBinding(bindings, action, slot, input) {
  const inputs = bindings[action];
  if (!inputs || (slot !== null && !(slot >= 0 && slot < inputs.length))) return;
  for (const other of Object.keys(bindings)) if (other !== action && bindings[other].includes(input)) bindings[other] = bindings[other].filter((v) => v !== input);
  if (inputs.includes(input)) return;
  if (slot === null) inputs.push(input); else inputs[slot] = input;
}

/** The action already using `code`, other than `except`, or null. */
export function conflictFor(bindings, code, except) {
  return ACTIONS.find((a) => a.id !== except && bindings[a.id].includes(code))?.id ?? null;
}

/** A readable name for a key code: "KeyW" is "W", "ArrowUp" is "Up Arrow", "Shift+Equal" is "Shift + +". */
export function codeLabel(code) {
  if (code.startsWith(SHIFT_CHORD)) {
    const base = code.slice(SHIFT_CHORD.length);
    return `Shift + ${base === "Equal" ? "+" : base === "Minus" ? "-" : codeLabel(base)}`;
  }
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Arrow")) return `${code.slice(5)} Arrow`;
  if (code.startsWith("Numpad")) return `Numpad ${code.slice(6)}`;
  return code.replace(/([a-z])([A-Z])/g, "$1 $2");
}
