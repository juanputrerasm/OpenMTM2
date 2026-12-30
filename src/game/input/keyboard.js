/*
  Keyboard driving input (the actions of MONSTER_EXE_ANALYSIS.md section 7): arrows or WASD to
  drive, Q / Z (or Page Up / Down) to shift, B for an Evolution truck's handbrake, H for the helicopter. The keys come from the
  bindings (bindings.js), rebindable in the options.
*/
import { actionHeld, mergeBindings, raceKeyCombination, shiftFovUses } from "./bindings.js";

/**
 * `saved` is the player's bindings (`settings.bindings`), or a function giving them now: then a change saved in Options
 * mid-race drives at once (OMC app.rs, OpenMetalCrush PR #20 by och-dx). `claims(code)` says whether GOLD or Z mode
 * takes a key with Ctrl (ui/gold-mode.js `claimsChord`): any other is an ordinary key where Ctrl itself is one of the
 * player's keys (bindings.js `raceKeyCombination`).
 */
export function createKeyboardInput(target = window, saved = {}, claims = null) {
  let from, all, BINDINGS, SHIFT_UP, SHIFT_DOWN, HELICOPTER, AUTO_STAGE, DRIVE_MODE;
  const fresh = () => {
    const now = typeof saved === "function" ? saved() : saved;
    if (BINDINGS && now === from) return;
    from = now;
    const bindings = all = mergeBindings(now);
    BINDINGS = { accelerate: bindings.accelerate, brake: bindings.brake, left: bindings.left, right: bindings.right, handbrake: bindings.handbrake, extra: bindings.extra };
    SHIFT_UP = bindings.shiftUp; SHIFT_DOWN = bindings.shiftDown; HELICOPTER = bindings.helicopter; AUTO_STAGE = bindings.autoStage;
    DRIVE_MODE = bindings.driveMode;
  };
  fresh();
  const down = new Set();
  // Shift as every key event reports it: one pressed before the page had the focus counts too.
  let shift = false;
  let shiftUp = false, shiftDown = false, helicopter = false, autoStage = false, driveMode = false;
  const onDown = (e) => {
    fresh();
    shift = !!e.shiftKey;
    // A combination (Alt or Cmd with a key, or Ctrl with a key that is not the race's) is never a single key's action.
    if (raceKeyCombination(e, all, claims)) return;
    down.add(e.code);
    const bound = Object.values(BINDINGS).some((codes) => codes.includes(e.code));
    // A repeat re-holds a key the window lost track of (a focus change or a panel taking events) without firing its
    // press again.
    if (e.repeat) {
      if (bound) e.preventDefault();
      return;
    }
    // Shift with a lens zoom's key is that zoom (ui/screens/race.js), not the key's own action.
    if (shift && shiftFovUses(all, e.code)) return;
    if (SHIFT_UP.includes(e.code)) shiftUp = true;
    if (SHIFT_DOWN.includes(e.code)) shiftDown = true;
    if (HELICOPTER.includes(e.code)) helicopter = true;
    if (AUTO_STAGE.includes(e.code)) autoStage = true;
    if (DRIVE_MODE.includes(e.code)) driveMode = true;
    if (bound) e.preventDefault();
  };
  const onUp = (e) => { shift = !!e.shiftKey; down.delete(e.code); };
  target.addEventListener("keydown", onDown);
  target.addEventListener("keyup", onUp);
  return {
    /** The held keys, plus shift, helicopter, Auto Stage and Drive Mode presses since the last call. */
    sample() {
      fresh();
      const held = {};
      for (const action of Object.keys(BINDINGS)) held[action] = actionHeld(all, action, down, shift);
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
