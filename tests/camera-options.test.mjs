// The camera options and controls of OpenMetalCrush PR #20 (och-dx), its tests in camera_rig.rs, cameras.rs, camera_look.rs,
// settings.rs, input/bindings.rs, input/gamepad.rs, input/pad_bindings.rs and panels/options.rs: the number keys and
// the short cycle, the views' names with their camera systems, the zoom keys and the cockpit's lens, the mouse wheel
// and right stick switches, and the actions' groups.
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SHORT_VIEWS, HOOD_MODE, SHORT_VIEW_CHOICES, cameraDisplayName, cameraMode, fovFor, modeForShortcut, nextInList, shortViews, shortcutView,
  shortcutViews, zoomToFov,
} from "../src/game/cameras.js";
import { COCKPIT_ZOOM_MAX, COCKPIT_ZOOM_MIN, ZOOM_MIN, cameraWheelAction, cameraWheelDelta, createCameraLook, keyZoomFactor, storedZooms } from "../src/game/camera-look.js";
import { DEFAULT_SETTINGS, migrateSettings } from "../src/app/settings.js";
import { ACTIONS, mergeBindings } from "../src/game/input/bindings.js";
import { PAD, PAD_ACTIONS, bindPadButton, mergePadBindings } from "../src/game/input/pad-bindings.js";
import { padCamera } from "../src/game/input/gamepad.js";
import { createStrings } from "../src/game/strings.js";

const key = (code, extra = {}) => ({ code, ctrlKey: false, altKey: false, metaKey: false, ...extra });
const plain = createStrings();

test("number keys follow the selected short cycle, in the list's order, and the camera system's views without it", () => {
  const short = [0, 19, 14, 17, 18];
  const pick = (code, extra) => shortcutView("omtm2", short, modeForShortcut(key(code, extra)));
  assert.equal(pick("Digit1"), 0);
  assert.equal(pick("Digit2"), 19);
  assert.equal(pick("Numpad3"), 14);
  assert.equal(pick("Digit4"), 17);
  assert.equal(pick("Numpad5"), 18);
  assert.equal(pick("Digit6"), null);
  assert.equal(pick("Digit4", { ctrlKey: true }), null);
  assert.equal(cameraDisplayName(cameraMode(17), plain), "Chase Near (EVO)");
  // Back from Chase Near (EVO) in the short cycle is OMTM2's Chase Far.
  assert.equal(nextInList(17, shortViews(short), true), 14);
  assert.equal(cameraDisplayName(cameraMode(14), plain), "Chase Far (OMTM2)");
  const all = SHORT_VIEW_CHOICES.map((m) => m.id);
  assert.equal(shortcutView("omtm2", all, modeForShortcut(key("Digit0"))), 9);
  assert.equal(shortcutView("omtm2", all, modeForShortcut(key("Numpad0"))), 9);
  assert.equal(nextInList(9, shortViews(all)), 10, "V still reaches the eleventh selected view");
  assert.equal(shortcutView("omtm2", null, modeForShortcut(key("Digit2"))), 19);
  assert.equal(shortcutView("omtm2", null, modeForShortcut(key("Digit4"))), null);
});

test("number slots: the short cycle's first ten, or the camera system's views", () => {
  assert.deepEqual(shortcutViews("omtm2", null), [0, 19, 14]);
  assert.deepEqual(shortcutViews("evo", null), [HOOD_MODE.id, 0, 15, 16, 17, 18]);
  assert.deepEqual(shortcutViews("omtm2", [18, 0, 19, 16]), [0, 19, 16, 18]);
  assert.deepEqual(shortcutViews("omtm2", []), [...DEFAULT_SHORT_VIEWS]);
  const all = SHORT_VIEW_CHOICES.map((m) => m.id);
  assert.deepEqual(shortcutViews("omtm2", all), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(shortViews(all).length, 21, "V still reaches every selected camera");
});

test("a view's name carries the camera systems that list it, whatever a language's wording says", () => {
  const loc = createStrings([{ tag: "Chase Near", text: "Chase Close (EVO)" }, { tag: "Chase Far", text: "Chase Far (EVO)" }]);
  assert.equal(cameraDisplayName(cameraMode(19), loc), "Chase Close (OMTM2)");
  assert.equal(cameraDisplayName(cameraMode(14), loc), "Chase Far (OMTM2)");
  assert.equal(cameraDisplayName(cameraMode(17), loc), "Chase Close (EVO)");
  assert.equal(cameraDisplayName(cameraMode(2), loc), "Chase Far (MTM2)");
  assert.equal(cameraDisplayName(cameraMode(0), plain), "Cockpit (OMTM2 / MTM2 / MTM1 / EVO)");
  assert.equal(cameraDisplayName(HOOD_MODE, plain), "Hood", "in every system");
  // The Z-mode cameras option's Inertia view is the port's own (OMC's says "OMC / Z-mode").
  assert.equal(cameraDisplayName(cameraMode(10), plain), "Inertia (OpenMTM2 / Z-mode)");
});

test("the short cycle's choices are named apart, each but the Hood with its camera systems", () => {
  const labels = SHORT_VIEW_CHOICES.map((m) => cameraDisplayName(m, plain));
  assert.equal(labels.length, 21);
  assert.equal(new Set(labels).size, 21);
  for (const name of ["Cockpit (OMTM2 / MTM2 / MTM1 / EVO)", "RaceCam (MTM2 / MTM1)", "Chase Near (EVO)", "Chase Near (OMTM2)",
    "Chase Near (MTM1)", "Chase Near (MTM2)", "Inertia (OpenMTM2 / Z-mode)", "Inertia (EVO)"]) {
    assert.ok(labels.includes(name), `${name}: ${labels}`);
  }
});

test("camera zoom: the zoom keys and the wheel share a view's zoom, the cockpit's is its lens, and Recenter Camera resets it", () => {
  let kept = null;
  const look = createCameraLook(undefined, { onZoom: (zooms) => { kept = zooms; } });
  for (let i = 0; i < 10; i++) look.scaleZoom(14, keyZoomFactor(true, false, 0.1));
  assert.ok(Math.abs(look.zoom(14) - 0.5) < 1e-8);
  look.wheel(14, 100);
  assert.ok(look.zoom(14) > 0.5);
  const zoom = look.zoom(14);
  assert.equal(keyZoomFactor(true, true, 0.1), 1);
  assert.equal(look.scaleZoom(14, keyZoomFactor(true, true, 0.1)), false);
  assert.equal(look.zoom(14), zoom);
  // The cockpit: the eye stays, the lens narrows.
  const base = fovFor(0);
  look.wheel(0, -100);
  assert.ok(zoomToFov(look.zoom(0), base) < base);
  for (let i = 0; i < 100; i++) look.scaleZoom(0, keyZoomFactor(true, false, 0.1));
  assert.equal(look.zoom(0), COCKPIT_ZOOM_MIN);
  look.resetZoom(0);
  assert.equal(look.zoom(0), 1);
  assert.equal(look.zoom(14), zoom);
  look.resetZoom(14);
  assert.equal(look.zoom(14), 1);
  assert.deepEqual(kept, {}, "the zooms kept for the next races follow");
  // A held key's step is time based, and nothing for no time or no key.
  assert.equal(keyZoomFactor(false, false, 0.1), 1);
  assert.equal(keyZoomFactor(false, true, 0), 1);
  assert.equal(keyZoomFactor(false, true, 1), 2 ** 0.1, "a long frame counts as a tenth of a second");
  // The wheel's turn of nothing, or of no number, changes nothing.
  assert.equal(look.wheel(14, 0), false);
  assert.equal(look.wheel(14, Number.NaN), false);
});

test("the zooms kept from the last races are held to each view's range, the cockpit's narrower", () => {
  const zooms = storedZooms({ 0: 0.1, 14: 0.1, 2: 9 });
  assert.equal(zooms.get(0), COCKPIT_ZOOM_MIN);
  assert.equal(zooms.get(14), ZOOM_MIN);
  assert.equal(storedZooms({ 0: 3 }).get(0), COCKPIT_ZOOM_MAX);
  assert.equal(zooms.get(2), 4);
});

test("the camera's device options: on by default, kept, and the wheel's way with its Reverse", () => {
  const old = migrateSettings({ freeLook: false });
  assert.equal(old.freeLook, false);
  assert.ok(old.mouseWheelZoom && old.mouseWheelFovZoom);
  assert.equal(old.mouseWheelZoomReverse, false);
  assert.equal(cameraWheelDelta(old, 100), 100);
  assert.equal(cameraWheelDelta(old, -100), -100);
  const custom = { ...DEFAULT_SETTINGS, mouseWheelZoom: false, mouseWheelZoomReverse: true };
  const read = migrateSettings(JSON.parse(JSON.stringify(custom)));
  assert.ok(!read.mouseWheelZoom);
  assert.equal(read.mouseWheelZoomReverse, true);
  assert.equal(cameraWheelDelta(read, 100), null);
  const reversed = { ...read, mouseWheelZoom: true };
  assert.equal(cameraWheelDelta(reversed, 100), -100);
  assert.equal(cameraWheelDelta(reversed, 0), null);
  assert.equal(cameraWheelDelta(reversed, Number.NaN), null);
});

// OMC settings.rs `shifted_wheel_routes_to_fov_only_and_respects_independent_switches`.
test("Shift sends the wheel to the FOV zoom alone, each with its own switch and one Reverse", () => {
  const s = migrateSettings({ freeLook: false });
  assert.deepEqual(cameraWheelAction(s, -100, false), { fov: false, delta: -100 });
  assert.deepEqual(cameraWheelAction(s, -100, true), { fov: true, delta: -100 });
  s.mouseWheelZoom = false;
  assert.equal(cameraWheelAction(s, -100, false), null);
  assert.deepEqual(cameraWheelAction(s, -100, true), { fov: true, delta: -100 });
  s.mouseWheelZoomReverse = true;
  assert.deepEqual(cameraWheelAction(s, 100, true), { fov: true, delta: -100 });
  assert.equal(cameraWheelAction(s, 0, true), null);
  assert.equal(cameraWheelAction(s, Infinity, true), null);
  s.mouseWheelFovZoom = false;
  assert.equal(cameraWheelAction(s, 100, true), null);
  s.mouseWheelZoom = true;
  assert.deepEqual(cameraWheelAction(s, 100, true), { fov: false, delta: -100 }, "with it off Shift changes nothing");
});

// OMC settings.rs `fov_zoom_migration_respects_previously_visible_lens_and_persists`.
test("the FOV zoom starts from the lens the last version showed, and is kept from then on", () => {
  assert.equal(migrateSettings({ zModeCameras: true, zModeZoom: 32768 }).cameraFovZoom, 32768);
  assert.equal(migrateSettings({ zModeCameras: false, zModeZoom: 32768 }).cameraFovZoom, 65536, "a zoom that was not shown");
  assert.equal(migrateSettings({ zModeCameras: true, zModeZoom: 5 }).cameraFovZoom, 65536);
  assert.equal(migrateSettings({ zModeCameras: false, zModeZoom: 65536, cameraFovZoom: 40000 }).cameraFovZoom, 40000);
});

// OMC settings.rs: the right stick's ways in place of the "Enable Right Stick Camera Control" switch.
test("the right stick's ways join a save's camera buttons, or stay unbound where its switch was off", () => {
  const on = migrateSettings({ padCameraRotation: true, padBindings: { cameraUp: [1], viewLeft: [] } });
  const b = mergePadBindings(on.padBindings);
  assert.deepEqual([b.cameraUp, b.viewLeft, b.viewRight, b.cameraDown], [[1, 34], [32], [33], [35]]);
  assert.equal("padCameraRotation" in on, false);
  const off = migrateSettings({ padCameraRotation: false, padBindings: { cameraUp: [1] } });
  const o = mergePadBindings(off.padBindings);
  assert.deepEqual([o.cameraUp, o.viewLeft, o.viewRight, o.cameraDown, o.zoomIn], [[1], [], [], [], [15]]);
  // Once only: a way taken off stays off.
  assert.deepEqual(migrateSettings({ ...on, padBindings: { viewLeft: [] } }).padBindings, { viewLeft: [] });
});

test("the right stick turns and tilts the camera beside the pad's zoom buttons, by the ways bound to it", () => {
  const pad = { mapping: "standard", axes: [0, 0, 1, 1], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === PAD.RIGHT, value: 0 })) };
  const full = padCamera(pad);
  assert.deepEqual(full, { tilt: -1, zoom: 1, turn: 1 });
  const none = mergePadBindings({ viewLeft: [], viewRight: [], cameraUp: [], cameraDown: [] });
  assert.deepEqual(padCamera(pad, none), { tilt: 0, zoom: 1, turn: 0 });
});

test("the actions: each once, in their groups, the groups in order", () => {
  const seen = new Set(), groups = [];
  for (const action of ACTIONS) {
    assert.ok(!seen.has(action.id), action.id);
    seen.add(action.id);
    if (groups.at(-1) !== action.group) groups.push(action.group);
  }
  assert.deepEqual(groups, ["driving", "camera", "misc", "multiplayer"]);
});

test("Shift Up and Shift Down share a row on both pages", () => {
  const keyboard = ACTIONS.filter((a) => a.group === "driving").map((a) => a.id);
  assert.deepEqual(keyboard, ["accelerate", "brake", "left", "right", "shiftUp", "shiftDown", "handbrake", "driveMode", "extra"]);
  assert.deepEqual(PAD_ACTIONS.map((a) => a.id).filter((id) => keyboard.includes(id)), ["shiftUp", "shiftDown", "handbrake", "driveMode", "extra"]);
});

test("the camera's controls come in opposite pairs on both pages", () => {
  const expected = ["viewLeft", "viewRight", "cameraUp", "cameraDown", "zoomIn", "zoomOut", "fovZoomIn", "fovZoomOut", "viewBackward", "viewForward",
    "camera", "recenterCamera", "nextTruck", "dashboard", "toggleMirror", "recenter"];
  const keyboard = ACTIONS.filter((a) => a.group === "camera").map((a) => a.id);
  assert.deepEqual(keyboard, expected);
  assert.deepEqual(PAD_ACTIONS.map((a) => a.id).filter((id) => keyboard.includes(id)), expected);
  assert.equal(ACTIONS.find((a) => a.id === "autoStage").group, "misc");
});

test("the camera zoom keys' defaults never take a key the player gave to another action", () => {
  const defaults = mergeBindings(null);
  assert.deepEqual(defaults.zoomIn, ["NumpadMultiply"]);
  assert.deepEqual(defaults.zoomOut, ["NumpadDivide"]);
  const migrated = mergeBindings({ handbrake: ["NumpadMultiply"], zoomOut: ["KeyJ"] });
  assert.deepEqual(migrated.handbrake, ["NumpadMultiply"]);
  assert.deepEqual(migrated.zoomIn, []);
  assert.deepEqual(migrated.zoomOut, ["KeyJ"]);
  assert.equal(Object.keys(migrated).length, ACTIONS.length);
});

test("the pad's zoom actions are listed once and keep their buttons", () => {
  assert.equal(PAD_ACTIONS.filter((a) => a.id === "zoomIn").length, 1);
  assert.equal(PAD_ACTIONS.filter((a) => a.id === "zoomOut").length, 1);
  const b = mergePadBindings(null);
  assert.deepEqual(b.zoomIn, [PAD.RIGHT]);
  assert.deepEqual(b.zoomOut, [PAD.LEFT]);
  const moved = mergePadBindings(bindPadButton(null, "zoomIn", PAD.A));
  assert.deepEqual(moved.zoomIn, [PAD.A]);
  assert.deepEqual(moved.dashboard, []);
});
