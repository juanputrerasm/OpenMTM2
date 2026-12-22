import test from "node:test";
import assert from "node:assert/strict";
import { ACTIONS, DEFAULT_BINDINGS, codeLabel, conflictFor, mergeBindings } from "../src/game/input/bindings.js";
import { createKeyboardInput } from "../src/game/input/keyboard.js";

test("bindings: defaults, overrides, and bad saved data falls back", () => {
  assert.deepEqual(mergeBindings({}).accelerate, ["ArrowUp", "KeyW"]);
  assert.deepEqual(mergeBindings({}).horn, ["Space"]);
  assert.deepEqual(mergeBindings({}).camera, ["KeyV"]);
  // The game's Camera key (exe analysis 11): K steps the truck the camera is on.
  assert.deepEqual(mergeBindings({}).nextTruck, ["KeyK"]);
  assert.deepEqual(mergeBindings({ accelerate: ["KeyI"] }).accelerate, ["KeyI"]);
  // A saved empty list unbinds the action (OMC input/bindings.rs `merge_bindings`).
  assert.deepEqual(mergeBindings({ accelerate: [] }).accelerate, []);
  assert.deepEqual(mergeBindings({ brake: "x", bogus: ["KeyZ"] }).brake, [...DEFAULT_BINDINGS.brake]);
  assert.equal(Object.keys(mergeBindings(null)).length, ACTIONS.length);
});

test("bindings: K is the game's Camera key alone; team chat is the chat box's Tab, not a key of its own", () => {
  const b = mergeBindings({});
  assert.equal(conflictFor(b, "KeyK", "nextTruck"), null);
  assert.equal(ACTIONS.some((a) => a.id === "teamChat"), false);
  // A Team chat key saved by an earlier version is dropped, not kept on K.
  assert.equal("teamChat" in mergeBindings({ teamChat: ["KeyK"] }), false);
  assert.deepEqual(b.chat, ["Enter", "NumpadEnter"]);
});

test("bindings: conflicts and labels", () => {
  const b = mergeBindings({});
  assert.equal(conflictFor(b, "KeyW", "brake"), "accelerate");
  assert.equal(conflictFor(b, "KeyW", "accelerate"), null);
  assert.equal(codeLabel("KeyW"), "W");
  assert.equal(codeLabel("ArrowUp"), "Up Arrow");
  assert.equal(codeLabel("PageUp"), "Page Up");
});

test("the keyboard follows rebinding", () => {
  const listeners = {};
  const target = { addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener() {} };
  const input = createKeyboardInput(target, { accelerate: ["KeyI"], helicopter: ["KeyJ"] });
  listeners.keydown({ code: "KeyI", repeat: false, preventDefault() {} });
  listeners.keydown({ code: "KeyW", repeat: false, preventDefault() {} });
  listeners.keydown({ code: "KeyJ", repeat: false, preventDefault() {} });
  const held = input.sample();
  assert.equal(held.accelerate, true);
  assert.equal(held.helicopter, true);
  listeners.keyup({ code: "KeyI" });
  assert.equal(input.sample().accelerate, false);
});

test("the keyboard: held keys survive a focus change, and a repeat re-holds a key without firing its press again", () => {
  const listeners = {};
  const target = { addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener() {} };
  const input = createKeyboardInput(target, {});
  listeners.keydown({ code: "ArrowUp", repeat: false, preventDefault() {} });
  listeners.keydown({ code: "KeyQ", repeat: false, preventDefault() {} });
  assert.equal(input.sample().shiftUp, true);
  assert.equal(input.sample().accelerate, true, "the held throttle stays down after the press");
  // No blur event is registered: the browser delivers no repeat to the page after Cmd-Tab returns, so held keys
  // must stay held through the focus change.
  assert.equal(listeners.blur, undefined);
  listeners.keydown({ code: "ArrowUp", repeat: true, preventDefault() {} });
  listeners.keydown({ code: "KeyQ", repeat: true, preventDefault() {} });
  const held = input.sample();
  assert.equal(held.accelerate, true);
  assert.equal(held.shiftUp, false, "a repeat must not fire a one-shot press");
  // A reserved combination is still ignored.
  const otherListeners = {};
  const other = createKeyboardInput({ addEventListener: (t, f) => { otherListeners[t] = f; }, removeEventListener() {} }, {});
  otherListeners.keydown({ code: "KeyW", repeat: true, ctrlKey: true, preventDefault() {} });
  assert.equal(other.sample().accelerate, false);
});

// OpenMetalCrush PR #4 (och-dx): the camera's actions apart from the view shortcuts, and the old saves brought over.
test("bindings: the mirror has M and the map keeps Tab; an old Tab and M map pair gives M up, a custom M is kept", () => {
  const b = mergeBindings({});
  assert.deepEqual(b.map, ["Tab"]);
  assert.deepEqual(b.toggleMirror, ["KeyM"]);
  const saved = { map: ["Tab", "KeyM"], cameraUp: ["Home"] };
  const old = mergeBindings(saved);
  assert.deepEqual(old.map, ["Tab"]);
  assert.deepEqual(old.toggleMirror, ["KeyM"]);
  assert.deepEqual(old.cameraUp, ["Home"]);
  assert.deepEqual(mergeBindings({ ...saved, horn: ["KeyM"] }).toggleMirror, [], "M given to another action stays there");
  assert.deepEqual(mergeBindings({ ...saved, horn: ["KeyM"], toggleMirror: ["KeyJ"] }).toggleMirror, ["KeyJ"]);
});

test("bindings: the camera's turn and tilt keys and the direction keys are apart; new defaults take no custom key", () => {
  const b = mergeBindings(null);
  assert.deepEqual(b.cameraUp, ["Minus", "NumpadSubtract"]);
  assert.deepEqual(b.cameraDown, ["Equal", "NumpadAdd"]);
  assert.deepEqual(b.viewLeft, ["Insert"]);
  assert.deepEqual(b.viewRight, ["End"]);
  assert.deepEqual(b.viewForward, ["Home"]);
  assert.deepEqual(b.viewBackward, ["Backspace"]);
  assert.deepEqual(b.recenterCamera, ["Delete"]);
  const migrated = mergeBindings({ cameraUp: ["Home"] });
  assert.deepEqual(migrated.cameraUp, ["Home"]);
  assert.deepEqual(migrated.viewForward, [], "Home stays the player's Camera Up");
  assert.deepEqual(migrated.viewBackward, ["Backspace"]);
  // No key does two things by default.
  const keys = ACTIONS.flatMap((a) => b[a.id]);
  assert.equal(new Set(keys).size, keys.length);
});

test("bindings: the old default Delete on View Right moves to Recenter Camera; a custom View Right stays", () => {
  const old = mergeBindings({ viewRight: ["Delete"] });
  assert.deepEqual(old.viewRight, ["End"]);
  assert.deepEqual(old.recenterCamera, ["Delete"]);
  assert.deepEqual(mergeBindings({ viewRight: ["Delete"], recenterCamera: ["KeyJ"] }).viewRight, ["Delete"]);
  assert.deepEqual(mergeBindings({ viewRight: ["KeyL"] }).viewRight, ["KeyL"]);
});
