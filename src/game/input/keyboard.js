/*
  Keyboard driving input (the actions of MONSTER_EXE_ANALYSIS.md section 7): arrows or WASD to
  drive, Q / Z (or Page Up / Down) to shift, B for an Evolution truck's handbrake, H for the helicopter. The keys come from the
  bindings (bindings.js), rebindable in the options.
*/
import { mergeBindings } from "./bindings.js";

/**
 * `saved` is the player's bindings (`settings.bindings`), or a function giving them now: then a change saved in Options
 * mid-race drives at once (OMC app.rs, OpenMetalCrush PR #20 by och-dx).
 */
export function createKeyboardInput(target = window, saved = {}) {
  let from, BINDINGS, SHIFT_UP, SHIFT_DOWN, HELICOPTER, AUTO_STAGE, DRIVE_MODE;
  const fresh = () => {
    const now = typeof saved === "function" ? saved() : saved;
    if (BINDINGS && now === from) return;
    from = now;
    const bindings = mergeBindings(now);
    BINDINGS = { accelerate: bindings.accelerate, brake: bindings.brake, left: bindings.left, right: bindings.right, handbrake: bindings.handbrake };
    SHIFT_UP = bindings.shiftUp; SHIFT_DOWN = bindings.shiftDown; HELICOPTER = bindings.helicopter; AUTO_STAGE = bindings.autoStage;
    DRIVE_MODE = bindings.driveMode;
  };
  fresh();
  const down = new Set();
  let shiftUp = false, shiftDown = false, helicopter = false, autoStage = false, driveMode = false;
  const onDown = (e) => {
    fresh();
    // A combination (Ctrl, Alt or Cmd with a key) is never a single key's action.
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    down.add(e.code);
    const bound = Object.values(BINDINGS).some((codes) => codes.includes(e.code));
    // A repeat re-holds a key the window lost track of (a focus change or a panel taking events) without firing its
    // press again.
    if (e.repeat) {
      if (bound) e.preventDefault();
      return;
    }
    if (SHIFT_UP.includes(e.code)) shiftUp = true;
    if (SHIFT_DOWN.includes(e.code)) shiftDown = true;
    if (HELICOPTER.includes(e.code)) helicopter = true;
    if (AUTO_STAGE.includes(e.code)) autoStage = true;
    if (DRIVE_MODE.includes(e.code)) driveMode = true;
    if (bound) e.preventDefault();
  };
  const onUp = (e) => down.delete(e.code);
  target.addEventListener("keydown", onDown);
  target.addEventListener("keyup", onUp);
  return {
    /** The held keys, plus shift, helicopter, Auto Stage and Drive Mode presses since the last call. */
    sample() {
      fresh();
      const held = {};
      for (const [action, codes] of Object.entries(BINDINGS)) held[action] = codes.some((c) => down.has(c));
      held.shiftUp = shiftUp; held.shiftDown = shiftDown; held.helicopter = helicopter; held.autoStage = autoStage; held.driveMode = driveMode;
      shiftUp = shiftDown = helicopter = autoStage = driveMode = false;
      return held;
    },
    dispose() {
      target.removeEventListener("keydown", onDown);
      target.removeEventListener("keyup", onUp);
    },
  };
}
