import test from "node:test";
import assert from "node:assert/strict";
import { SLOPE_MOST, createChaseCamera, keepTurn, keptTurn, startView, truckSlope } from "../src/game/cameras.js";
import { DEFAULT_SETTINGS, HILL_FOLLOWING, applyMtm1Classic, applyMtm2Classic, applyOpenMtm2, hillFollowing, migrateSettings, setHillFollowing } from "../src/app/settings.js";

const deep = () => -1000;
const rad = (deg) => (deg * Math.PI) / 180;
/** A truck pitched nose up by `deg` degrees, heading +z (row-major, body to world). */
const pitched = (deg) => {
  const s = Math.sin(rad(deg)), c = Math.cos(rad(deg));
  return [1, 0, 0, 0, c, s, 0, -s, c];
};

test("the truck's slope along the view: dead band, held to 35 degrees, level upside down or looking across", () => {
  assert.equal(truckSlope(pitched(0), 0, 0), 0);
  assert.ok(Math.abs(truckSlope(pitched(20), 0, 0) - rad(20)) < 1e-9);
  assert.ok(Math.abs(truckSlope(pitched(-15), 0, 0) + rad(15)) < 1e-9);
  assert.equal(truckSlope(pitched(1), 0, 0), 0, "a bump under the dead band");
  assert.ok(Math.abs(truckSlope(pitched(60), 0, 0) - SLOPE_MOST) < 1e-9, "held to the most it follows");
  assert.equal(truckSlope(pitched(180), 0, 0), 0, "upside down: level");
  assert.ok(Math.abs(truckSlope(pitched(20), 0, Math.PI / 2)) < 1e-9, "looking across a slope: level");
});

test("following the slope keeps the camera's angle to the truck; on the flat it changes nothing", () => {
  const pos = [0, 0, 0];
  const settle = (matrix, followSlope) => {
    const cam = createChaseCamera();
    let last = null;
    for (let i = 0; i < 300; i++) last = cam.update(2, pos, 0, deep, 1 / 60, { matrix, followSlope }).position;
    return last;
  };
  const elevation = (c) => Math.atan2(c[1] - pos[1], Math.hypot(c[0] - pos[0], c[2] - pos[2]));
  const flatOff = settle(pitched(0), false);
  assert.deepEqual(settle(pitched(0), true), flatOff);
  const hillOff = settle(pitched(20), false), hillOn = settle(pitched(20), true);
  assert.ok(Math.abs(elevation(hillOff) - elevation(flatOff)) < 1e-9, "MTM2's camera ignores the hill");
  assert.ok(Math.abs(elevation(hillOn) - (elevation(flatOff) - rad(20))) < 1e-3, "uphill it drops by the slope");
  const downOn = settle(pitched(-20), true);
  assert.ok(Math.abs(elevation(downOn) - (elevation(flatOff) + rad(20))) < 1e-3, "downhill it rises by the slope");
});

test("the slope is eased in, not taken at once", () => {
  const cam = createChaseCamera();
  const level = cam.update(2, [0, 0, 0], 0, deep, 1 / 60, { matrix: pitched(0), followSlope: true }).position;
  const hill = { matrix: pitched(20), followSlope: true };
  const next = cam.update(2, [0, 0, 0], 0, deep, 1 / 60, hill).position;
  let settled = next;
  for (let i = 0; i < 300; i++) settled = cam.update(2, [0, 0, 0], 0, deep, 1 / 60, hill).position;
  assert.ok(next[1] < level[1] && next[1] > settled[1], "one frame moves it a little way only");
});

test("Hill Following: Aggressive by default and in the OpenMTM2 preset, off in the classic presets; an old Off stays off", () => {
  assert.equal(hillFollowing(DEFAULT_SETTINGS), "aggressive");
  assert.equal(hillFollowing(applyMtm1Classic({ cameraFollowSlope: true, advancedFollowHill: true, balancedFollowHill: true })), "off");
  assert.equal(hillFollowing(applyMtm2Classic({ cameraFollowSlope: true, advancedFollowHill: true })), "off");
  assert.equal(hillFollowing(applyOpenMtm2({ cameraFollowSlope: true, balancedFollowHill: true })), "aggressive");
  const kept = (stored) => hillFollowing(migrateSettings(stored));
  assert.equal(kept({}), "aggressive");
  assert.equal(kept({ version: 13, cameraFollowSlope: true }), "aggressive");
  assert.equal(kept({ version: 13, cameraFollowSlope: false }), "off");
  assert.equal(kept({ version: 13, cameraFollowSlope: false, advancedFollowHill: false, balancedFollowHill: true }), "off", "nothing to balance");
  for (const choice of HILL_FOLLOWING) {
    const s = setHillFollowing({ version: 13 }, choice);
    assert.ok(!(s.cameraFollowSlope && s.advancedFollowHill));
    assert.equal(kept(JSON.parse(JSON.stringify(s))), choice);
  }
});

test("each chase view's turn round the truck is kept for the next races", () => {
  assert.deepEqual(DEFAULT_SETTINGS.cameraTurn, {});
  let turns = keepTurn(undefined, 2, 1.25);
  turns = keepTurn(turns, 1, -0.5);
  // As saved and read back (the keys become strings).
  turns = JSON.parse(JSON.stringify(turns));
  assert.equal(keptTurn(turns, 2), 1.25);
  assert.equal(keptTurn(turns, 1), -0.5);
  assert.equal(keptTurn(turns, 14), 0, "a view never turned starts from behind");
  assert.equal(keptTurn({ 0: 1 }, 0), 0, "the cockpit is not a chase view");
  assert.equal(keptTurn({ 2: "x" }, 2), 0);
});

test("a view the short camera cycle picked is the next race's view too", () => {
  assert.equal(startView("omtm2", false, 1, true, [0, 1, 2]), 1, "MTM2's Chase Near under OMTM2's cameras");
  assert.equal(startView("omtm2", false, 1, false, [0, 1, 2]), 14, "not a view the Camera key reaches");
  assert.equal(startView("omtm2", false, 5, true, [0, 1, 2]), 14);
  assert.equal(startView("omtm2", false, 19, false), 19, "the system's own views as before");
  assert.equal(startView("omtm2", false, NaN), 14, "nothing saved: the system's third");
});
