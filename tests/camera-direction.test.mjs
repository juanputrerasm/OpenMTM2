// The camera's controls (OpenMetalCrush PR #4 by och-dx, camera_rig.rs tests): the cockpit's head angle, the view
// direction shortcuts, the recentre, and the BlimpCam and RaceCam turning their gaze.
import test from "node:test";
import assert from "node:assert/strict";
import {
  COCKPIT_HEAD, CAMERA_PITCH_MAX, CAMERA_PITCH_MIN, HOOD_MODE, cockpitHeadTurn, cockpitPanelTurn, createChaseCamera, directionTurn,
  forgetKept, keepTurn, keptTurn, stepCockpitHead, tiltRange, turnsWithKeys, viewTurnWay,
} from "../src/game/cameras.js";
import { LOOK_PITCH_MAX } from "../src/game/camera-look.js";
import { LOOK_YAW_MAX, LOOK_PITCH_MAX as COCKPIT_PITCH_MAX } from "../src/game/cockpit3d.js";

const flat = () => 0;
const none = {};

test("cockpit head: Camera Left and Right turn it, Up and Down tilt it, and none is the look behind", () => {
  const right = stepCockpitHead(COCKPIT_HEAD, { viewRight: true }, null, 0.1);
  assert.ok(right.yaw > 0 && !right.back);
  const left = stepCockpitHead(COCKPIT_HEAD, { viewLeft: true }, null, 0.1);
  assert.ok(left.yaw < 0);
  const up = stepCockpitHead(COCKPIT_HEAD, { cameraUp: true }, null, 0.25);
  assert.ok(up.pitch > 0 && up.yaw === 0 && !up.back, "Camera Up is not the forward or back shortcut");
  const down = stepCockpitHead(COCKPIT_HEAD, { cameraDown: true }, null, 0.25);
  assert.ok(down.pitch < 0 && !down.back, "Camera Down does not look behind");
  // Reverse camera tilt swaps the keys in the cockpit too; Shift (the zoom's) leaves the tilt to the stick.
  assert.ok(stepCockpitHead(COCKPIT_HEAD, { cameraUp: true }, null, 0.25, true).pitch < 0);
  assert.equal(stepCockpitHead(COCKPIT_HEAD, { cameraUp: true, shift: true }, null, 0.25).pitch, 0);
});

test("cockpit head: View Backward held looks behind whatever the stick, and letting go looks ahead again", () => {
  let head = stepCockpitHead(COCKPIT_HEAD, { viewBackward: true }, { turn: 1, tilt: 1 }, 0.016);
  assert.deepEqual(head, { back: true, yaw: 0, pitch: 0, keys: true });
  assert.equal(cockpitHeadTurn(head), Math.PI);
  assert.equal(cockpitPanelTurn(head), 0x8000);
  head = stepCockpitHead(head, none, null, 0.016);
  assert.deepEqual(head, COCKPIT_HEAD);
  // The stick gives an angle: held still, the head stays where it went.
  const half = stepCockpitHead(head, none, { turn: 0.5, tilt: 0 }, 0.25);
  assert.deepEqual(stepCockpitHead(half, none, { turn: 0.5, tilt: 0 }, 0.25), half);
  assert.equal(half.yaw, LOOK_YAW_MAX * 0.5);
  // View Forward held centres it.
  const held = { ...COCKPIT_HEAD, keys: true };
  assert.deepEqual(stepCockpitHead(half, { viewForward: true }, { turn: 0.5, tilt: 0 }, 0.016), held);
  assert.deepEqual(stepCockpitHead(half, { viewForward: true, viewBackward: true }, null, 0.016), held, "forward wins");
});

test("cockpit head: the Camera keys turn the head at once, and letting go faces ahead at once", () => {
  const right = stepCockpitHead(COCKPIT_HEAD, { viewRight: true }, null, 0.001);
  assert.deepEqual(right, { back: false, yaw: LOOK_YAW_MAX, pitch: 0, keys: true });
  const up = stepCockpitHead(right, { cameraUp: true }, null, 0.001);
  assert.deepEqual(up, { back: false, yaw: 0, pitch: COCKPIT_PITCH_MAX, keys: true });
  assert.deepEqual(stepCockpitHead(up, none, null, 0.001), COCKPIT_HEAD);
  // The stick still eases the head.
  const eased = stepCockpitHead(COCKPIT_HEAD, none, { turn: 1, tilt: 0 }, 0.016);
  assert.ok(eased.yaw > 0 && eased.yaw < LOOK_YAW_MAX);
});

test("cockpit head: the 2D cockpit shows the panel of the nearest quarter turn", () => {
  assert.equal(cockpitPanelTurn(COCKPIT_HEAD), 0);
  assert.equal(cockpitPanelTurn({ back: false, yaw: 0.7, pitch: 0 }), 0);
  assert.equal(cockpitPanelTurn({ back: false, yaw: 0.9, pitch: 0 }), 0x4000);
  assert.equal(cockpitPanelTurn({ back: false, yaw: -1.6, pitch: 0 }), 0xc000);
  // View Left or View Right held all the way: the side window's panel, a quarter turn (user 2026-12-18).
  assert.equal(cockpitPanelTurn({ back: false, yaw: LOOK_YAW_MAX, pitch: 0 }), 0x4000);
  assert.equal(cockpitPanelTurn({ back: false, yaw: -LOOK_YAW_MAX, pitch: 0 }), 0xc000);
  assert.equal(cockpitPanelTurn({ back: true, yaw: -0.2, pitch: 0 }), 0x8000);
});

test("view direction: View Forward and View Backward face any external view straight ahead or back", () => {
  assert.equal(directionTurn(1, false), 0);
  assert.equal(directionTurn(1, true), Math.PI);
  // Chase Front looks from the front by itself: forward takes its own heading off.
  assert.equal(directionTurn(5, false), -Math.PI);
  assert.equal(directionTurn(5, true), 0);
  assert.equal(directionTurn(6, false), -Math.PI / 2);
  // The chase camera keeps its height and distance, facing the way asked for.
  const behind = createChaseCamera().update(1, [0, 0, 0], 0, flat, 0.016, { turn: directionTurn(1, false) }).position;
  const ahead = createChaseCamera().update(1, [0, 0, 0], 0, flat, 0.016, { turn: directionTurn(1, true) }).position;
  assert.ok(behind[2] < 0 && ahead[2] > 0, `${behind} ${ahead}`);
  assert.ok(Math.abs(behind[1] - ahead[1]) < 1e-6);
  assert.ok(Math.abs(Math.hypot(behind[0], behind[2]) - Math.hypot(ahead[0], ahead[2])) < 1e-6);
});

test("view turn: a key over the stick, and the BlimpCam and RaceCam turn their gaze the other way", () => {
  assert.equal(viewTurnWay(1, true, false, 0), 1);
  assert.equal(viewTurnWay(1, false, true, 0), -1);
  assert.equal(viewTurnWay(1, false, false, 1), -1, "the stick pushed right turns as Camera Right");
  assert.equal(viewTurnWay(1, true, false, 1), 1, "a key over the stick");
  assert.equal(viewTurnWay(3, true, false, 0), -1);
  assert.equal(viewTurnWay(4, false, false, 1), 1);
  assert.ok(turnsWithKeys(1) && turnsWithKeys(3) && turnsWithKeys(4));
  assert.ok(!turnsWithKeys(0) && !turnsWithKeys(HOOD_MODE.id), "not the cockpit nor the Hood");
});

test("view tilt: a chase view keeps the game's pitches; the BlimpCam and RaceCam tilt their gaze as the mouse may", () => {
  assert.deepEqual(tiltRange(1), [CAMERA_PITCH_MIN - 0x800, CAMERA_PITCH_MAX - 0x800]);
  const limit = (LOOK_PITCH_MAX / (Math.PI * 2)) * 65536;
  assert.deepEqual(tiltRange(3), [-limit, limit]);
  assert.deepEqual(tiltRange(4), [-limit, limit]);
  assert.equal(tiltRange(0), null, "the cockpit's head tilts instead");
  assert.equal(tiltRange(HOOD_MODE.id), null);
});

test("Recenter Camera forgets a view's kept turn and tilt; the gaze of the fixed views is kept as a chase view's", () => {
  const turns = keepTurn(keepTurn(undefined, 2, 1.25), 3, -0.5);
  assert.equal(keptTurn(turns, 3), -0.5);
  assert.equal(keptTurn({ [HOOD_MODE.id]: 1 }, HOOD_MODE.id), 0);
  const left = forgetKept(turns, 2);
  assert.equal(keptTurn(left, 2), 0);
  assert.equal(keptTurn(left, 3), -0.5);
  assert.deepEqual(forgetKept(undefined, 2), {});
});

/*
  Look Back held or latched (OpenMetalCrush PR #25 by och-dx and its follow-ups 1469a25 and 762a4e8; OMC camera_rig.rs
  tests `gameplay_look_back_modes_are_independent`, `hood_uses_the_external_look_back_preference`,
  `momentary_external_view_releases_on_forward_or_camera_change`, `look_back_on_a_chase_view_is_held_not_kept`). The
  race (ui/screens/race.js `placeCamera`) takes each frame's press and held keys through `raceDirection`, a press setting
  the direction for good through `selectDirection`; `rig` below does the same with the camera's state.
*/
import { lookBackModes, raceDirection } from "../src/game/cameras.js";

const rig = (settings, view) => {
  const r = { view, lastView: null, headingBy: 0, head: COCKPIT_HEAD, heldBack: false, press: null, turns: {} };
  const select = (back) => {
    if (r.view === 0 || r.view === HOOD_MODE.id) { r.head = { ...r.head, back, yaw: 0, pitch: 0 }; return; }
    r.headingBy = directionTurn(r.view, back);
    r.turns = keepTurn(r.turns, r.view, r.headingBy);
  };
  r.pressDirection = (back) => { r.press = { view: r.view, back }; };
  /** One frame with `keys` held: the cockpit's (or the Hood's) look back, or a chase view's position. */
  r.frame = (keys = {}) => {
    if (r.view !== r.lastView) { r.lastView = r.view; r.headingBy = keptTurn(r.turns, r.view); r.head = COCKPIT_HEAD; r.heldBack = false; }
    const modes = lookBackModes(settings);
    const d = raceDirection(r.view, r.press, keys, r.heldBack, modes);
    r.press = null;
    if (d.select !== null) select(d.select);
    if (d.edge) { r.heldBack = d.back; if (r.view === HOOD_MODE.id) r.head = COCKPIT_HEAD; }
    if (r.view === 0) { r.head = stepCockpitHead(r.head, keys, null, 0.016, false, modes.cockpit); return { back: r.head.back }; }
    if (r.view === HOOD_MODE.id) return { back: r.heldBack || r.head.back };
    const turn = r.heldBack ? directionTurn(r.view, true) : r.headingBy;
    return { position: createChaseCamera().update(r.view, [0, 0, 0], 0, flat, 0.016, { turn }).position };
  };
  return r;
};
const held = { viewBackward: true }, frontHeld = { viewForward: true };

test("Look Back: the cockpit's and the other views' held or latched options are each their own", () => {
  for (const [cockpitHold, outsideHold] of [[true, true], [true, false], [false, true], [false, false]]) {
    const r = rig({ momentaryCockpitLookBack: cockpitHold, momentaryExternalLookBack: outsideHold }, 0);
    // A press before the first frame is taken up once the view is set up.
    r.pressDirection(true);
    assert.equal(r.frame(held).back, true);
    assert.equal(r.frame().back, !cockpitHold, "let go: ahead when held only, still back when latched");
    r.pressDirection(false);
    assert.equal(r.frame(frontHeld).back, false);

    r.view = 5;
    r.pressDirection(false);
    assert.ok(r.frame().position[2] < 0, "Look Forward: Chase Front from behind");
    r.pressDirection(true);
    assert.ok(r.frame(held).position[2] > 0, "Look Back: from the front");
    if (outsideHold) {
      // The view held back is not kept as its turn.
      assert.equal(keptTurn(r.turns, 5), directionTurn(5, false));
      assert.equal(r.heldBack, true);
    }
    assert.equal(r.frame().position[2] < 0, outsideHold, "let go: as it was when held only, still back when latched");
    assert.equal(r.heldBack, false);
    r.pressDirection(false);
    assert.ok(r.frame(frontHeld).position[2] < 0);
  }
});

test("Look Back: the Hood takes the other views' option", () => {
  for (const momentary of [true, false]) {
    const r = rig({ momentaryExternalLookBack: momentary }, HOOD_MODE.id);
    assert.equal(r.frame().back, false);
    r.pressDirection(true);
    assert.equal(r.frame(held).back, true);
    assert.equal(r.frame().back, !momentary);
    r.pressDirection(false);
    assert.equal(r.frame().back, false);
  }
});

test("Look Back held: Look Forward or another view lets it go", () => {
  const r = rig({}, 2);
  r.frame(held);
  assert.equal(r.heldBack, true);
  r.pressDirection(false);
  assert.ok(r.frame({ ...held, viewForward: true }).position[2] < 0);
  r.frame(held);
  assert.equal(r.heldBack, true);
  r.view = 0;
  assert.equal(r.frame().back, false);
  r.view = 2;
  assert.ok(r.frame().position[2] < 0);
});

test("Look Back held on a chase view looks straight back, and let go it faces as it did, nothing kept", () => {
  for (const view of [1, 2]) {
    const r = rig({}, view);
    assert.ok(r.frame().position[2] < 0, `view ${view} from behind`);
    assert.ok(r.frame(held).position[2] > 0, `view ${view} held back`);
    assert.ok(r.frame().position[2] < 0, `view ${view} let go`);
    assert.deepEqual(r.turns, {}, "nothing kept");
  }
  // A view turned to the side looks straight back while held, and to its side again once let go.
  const r = rig({}, 2);
  r.turns = { 2: Math.PI / 2 };
  const side = r.frame().position;
  assert.ok(Math.abs(side[2]) < 1e-6 && Math.abs(side[0]) > 1, `${side}`);
  assert.ok(r.frame(held).position[2] > 0);
  assert.deepEqual(r.frame().position, side);
});

test("Look Back options: held by default, each kept on its own", async () => {
  const { migrateSettings } = await import("../src/app/settings.js");
  assert.deepEqual(lookBackModes(migrateSettings({ freeLook: false })), { cockpit: true, external: true });
  for (const [cockpit, external] of [[true, true], [true, false], [false, true], [false, false]]) {
    const saved = migrateSettings(JSON.parse(JSON.stringify({ momentaryCockpitLookBack: cockpit, momentaryExternalLookBack: external })));
    assert.deepEqual(lookBackModes(saved), { cockpit, external });
  }
});

// OMC camera_rig.rs `only_legacy_zoom_shift_suppresses_vertical_camera_input` and gold.rs
// `shift_only_reserves_camera_tilt_when_z_zoom_is_enabled` (OpenMetalCrush PR #25 by och-dx).
test("Shift reserves the camera's tilt keys for Z mode's zoom only where that zoom is", async () => {
  const { legacyZoomShift } = await import("../src/game/z-zoom.js");
  assert.equal(legacyZoomShift({ offline: true }), false);
  assert.equal(legacyZoomShift({ offline: true, shift: true }), false, "normal racing does not reserve Shift");
  assert.equal(legacyZoomShift({ offline: true, zMode: true }), true, "Z mode's own zoom keys, as before");
  assert.equal(legacyZoomShift({ offline: true, zCameras: true, shift: true }), true, "the Z-mode cameras option keeps Shift's zoom");
  assert.equal(legacyZoomShift({ offline: true, zCameras: true }), false);
  assert.equal(legacyZoomShift({ offline: false, zCameras: true, shift: true }), false, "a network race has no GOLD mode");
  // The cockpit's tilt keys turn the head unless they are the zoom's.
  assert.ok(stepCockpitHead(COCKPIT_HEAD, { cameraUp: true, shift: false }, null, 0.1).pitch > 0);
  assert.equal(stepCockpitHead(COCKPIT_HEAD, { cameraUp: true, shift: true }, null, 0.1).pitch, 0);
});
