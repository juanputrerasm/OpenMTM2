/*
  Keyboard bindings: each action maps to the key codes (KeyboardEvent.code) that trigger it.
  The options screen stores only what the player changed, in `settings.bindings`.
*/
import { msg } from "../strings.js";
/** `label` is the game's own tag for the action (the options screen shows it through `context.t`). */
export const ACTIONS = Object.freeze([
  { id: "accelerate", label: msg("Accelerate") },
  { id: "brake", label: msg("Brake") },
  { id: "left", label: msg("Turn Left") },
  { id: "right", label: msg("Turn Right") },
  { id: "shiftUp", label: msg("Shift Up") },
  { id: "shiftDown", label: msg("Shift Down") },
  // 4x4 Evolution's own (its "Emergency Brake"): held, the rear brakes lock; only an Evolution truck has one.
  { id: "handbrake", label: msg("Emergency Brake") },
  // 4x4 Evolution's own: the transfer case, 2WD, 4WD High, 4WD Low, round again (Evo physics, a four-wheel-drive vehicle).
  { id: "driveMode", label: msg("Drive Mode") },
  { id: "helicopter", label: msg("Helicopter") },
  { id: "autoStage", label: msg("Auto Stage") },
  { id: "horn", label: msg("Horn") },
  { id: "yeehaw", label: msg("YeeHaw") },
  { id: "camera", label: msg("Camera") },
  // The game's Camera key (MONSTER_EXE_ANALYSIS.md 11): the camera to the truck before, with Shift to the next one.
  { id: "nextTruck", label: msg("Next truck") },
  { id: "dashboard", label: msg("Dashboard") },
  { id: "hud", label: msg("Timing display") },
  { id: "fps", label: msg("FPS counter") },
  // The game's four View keys (MONSTER_EXE_ANALYSIS.md 11) as continuous camera rotation, apart from the forward and
  // backward view shortcuts, the recentre and the rear-view mirror (OpenMetalCrush PR #4 by och-dx): held, they swing a
  // chase camera round the truck and tilt it, and in the cockpit they set the head's angle.
  { id: "cameraUp", label: msg("Camera Up") },
  { id: "cameraDown", label: msg("Camera Down") },
  { id: "viewLeft", label: msg("Camera Left") },
  { id: "viewRight", label: msg("Camera Right") },
  { id: "viewForward", label: msg("View Forward") },
  { id: "viewBackward", label: msg("View Backward") },
  { id: "recenterCamera", label: msg("Recenter Camera") },
  { id: "toggleMirror", label: msg("Toggle Rearview Mirror") },
  { id: "map", label: msg("Map") },
  // Not one of the game's: the OpenMTM2 map's zoom (render/open-map.js), a step in or out a press.
  { id: "mapZoomIn", label: msg("Map zoom in") },
  { id: "mapZoomOut", label: msg("Map zoom out") },
  { id: "names", label: msg("Names") },
  { id: "finder", label: msg("Finder") },
  { id: "dragBeams", label: msg("Drag beam lines") },
  { id: "headlights", label: msg("Headlights") },
  { id: "crashDamage", label: msg("Crash Damage") },
  { id: "pause", label: msg("Pause") },
  // The game's Chat key: in a network race, opens the box to type a line (ui/race-chat.js), where Tab turns it to the team.
  { id: "chat", label: msg("Chat") },
  // Not one of the game's: in a headset, makes where the head is the driving position (docs/VR.md).
  { id: "recenter", label: msg("Recentre VR view") },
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
  // Held: the chase camera tilts (game/cameras.js `CAMERA_PITCH_RATE`), as the game's keypad minus and plus: Camera Up
  // raises the camera to look down on the truck, Camera Down lowers it. In the cockpit they tilt the head up and down.
  cameraUp: Object.freeze(["Minus", "NumpadSubtract"]),
  cameraDown: Object.freeze(["Equal", "NumpadAdd"]),
  // Pressed in a chase view they face the camera forward or back; in the cockpit View Backward looks behind while held.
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

/** The keys an action has from its saved list, or null to take its defaults: a saved empty list unbinds it. */
const savedCodes = (codes) => (Array.isArray(codes) && codes.every((c) => typeof c === "string") ? codes : null);

/**
 * The defaults with the player's changes on top; unknown actions are ignored and a saved empty list unbinds the action
 * (OMC input/bindings.rs `merge_bindings`). Settings saved before the separate camera actions are brought over: the old
 * default Delete on View Right gives way to Recenter Camera, the old Tab and M pair of the map leaves M to the
 * rear-view mirror, and the new View Forward and View Backward defaults never take a key the player gave to another action.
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
  for (const id of ["viewForward", "viewBackward"]) {
    if (has(id)) continue;
    merged[id] = merged[id].filter((code) => !ACTIONS.some((other) => other.id !== id && merged[other.id].includes(code)));
  }
  return merged;
}

/** The action already using `code`, other than `except`, or null. */
export function conflictFor(bindings, code, except) {
  return ACTIONS.find((a) => a.id !== except && bindings[a.id].includes(code))?.id ?? null;
}

/** A readable name for a key code: "KeyW" is "W", "ArrowUp" is "Up Arrow". */
export function codeLabel(code) {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Arrow")) return `${code.slice(5)} Arrow`;
  if (code.startsWith("Numpad")) return `Numpad ${code.slice(6)}`;
  return code.replace(/([a-z])([A-Z])/g, "$1 $2");
}
