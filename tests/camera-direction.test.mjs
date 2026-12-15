// The camera's controls (OpenMetalCrush PR #4 by och-dx, camera_rig.rs tests): the cockpit's head angle, the view
// direction shortcuts, the recentre, and the BlimpCam and RaceCam turning their gaze.
import test from "node:test";
import assert from "node:assert/strict";
import {
  COCKPIT_HEAD, CAMERA_PITCH_MAX, CAMERA_PITCH_MIN, HOOD_MODE, cockpitHeadTurn, cockpitPanelTurn, createChaseCamera, directionTurn,
  forgetKept, keepTurn, keptTurn, stepCockpitHead, tiltRange, turnsWithKeys, viewTurnWay,
} from "../src/game/cameras.js";
import { LOOK_PITCH_MAX } from "../src/game/camera-look.js";
import { LOOK_YAW_MAX } from "../src/game/cockpit3d.js";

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
  assert.deepEqual(head, { back: true, yaw: 0, pitch: 0 });
  assert.equal(cockpitHeadTurn(head), Math.PI);
  assert.equal(cockpitPanelTurn(head), 0x8000);
  head = stepCockpitHead(head, none, null, 0.016);
  assert.deepEqual(head, COCKPIT_HEAD);
  // The stick gives an angle: held still, the head stays where it went.
  const half = stepCockpitHead(head, none, { turn: 0.5, tilt: 0 }, 0.25);
  assert.deepEqual(stepCockpitHead(half, none, { turn: 0.5, tilt: 0 }, 0.25), half);
  assert.equal(half.yaw, LOOK_YAW_MAX * 0.5);
  // View Forward held centres it.
  assert.deepEqual(stepCockpitHead(half, { viewForward: true }, { turn: 0.5, tilt: 0 }, 0.016), COCKPIT_HEAD);
  assert.deepEqual(stepCockpitHead(half, { viewForward: true, viewBackward: true }, null, 0.016), COCKPIT_HEAD, "forward wins");
});

test("cockpit head: the 2D cockpit shows the panel of the nearest quarter turn", () => {
  assert.equal(cockpitPanelTurn(COCKPIT_HEAD), 0);
  assert.equal(cockpitPanelTurn({ back: false, yaw: 0.7, pitch: 0 }), 0);
  assert.equal(cockpitPanelTurn({ back: false, yaw: 0.9, pitch: 0 }), 0x4000);
  assert.equal(cockpitPanelTurn({ back: false, yaw: -1.6, pitch: 0 }), 0xc000);
  assert.equal(cockpitPanelTurn({ back: false, yaw: LOOK_YAW_MAX, pitch: 0 }), 0x8000);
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
