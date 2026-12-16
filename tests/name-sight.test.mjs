/*
  Name tags hide behind the world (game/name-sight.js): no tag when the ground or a fixed box stands between the
  camera and both the truck's body and its tag.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { fileSightBoxes, lineBlocked, makeSightBox, sightBoxes, truckHidden } from "../src/game/name-sight.js";

const WORLD = 8192;
const flat = () => 0;
const none = fileSightBoxes([]);
const cube = (pos, half) => makeSightBox(pos, 0, 0, 0, [-half - 0.5, -half - 0.5, -half - 0.5], [half + 0.5, half + 0.5, half + 0.5]);
const hidden = (eye, pos, height, boxes) => truckHidden(eye, pos, { bodyUpFt: 3, tagUpFt: 9, height, worldFt: WORLD, boxes });

test("a hill between hides the truck; level ground does not", () => {
  const hill = (x) => (x >= 400 && x < 600 ? 100 : 0);
  assert.ok(hidden([100, 10, 100], [900, 0, 100], hill, none));
  assert.ok(!hidden([100, 10, 100], [900, 0, 100], flat, none));
});

test("a building between hides the truck, one beside the line does not", () => {
  assert.ok(hidden([100, 10, 100], [900, 0, 100], flat, fileSightBoxes([cube([500, 20, 100], 30)])));
  assert.ok(!hidden([100, 10, 100], [900, 0, 100], flat, fileSightBoxes([cube([500, 20, 300], 30)])));
});

test("a rotated SIT post hides a truck behind it and leaves a truck beside it visible", () => {
  const post = sightBoxes([{ positionFt: [100, 11, 110], psi: Math.PI / 2, sizeFt: [2, 4, 22] }]);
  assert.ok(hidden([100, 6, 100], [100, 5, 200], flat, post));
  assert.ok(!hidden([108, 11, 100], [108, 5, 200], flat, post));
});

test("a box round the truck (a shed it is in) does not hide it", () => {
  assert.ok(!hidden([100, 10, 100], [900, 0, 100], flat, fileSightBoxes([cube([900, 0, 100], 40)])));
});

test("the ground the truck stands on does not hide it", () => {
  const slope = (x) => x * 0.1;
  assert.ok(!hidden([100, 40, 100], [900, 90, 100], slope, none));
});

test("only one of body and tag hidden keeps the tag: a low wall hides the body, the tag above it is seen", () => {
  const wall = fileSightBoxes([makeSightBox([500, 2.5, 100], 0, 0, 0, [-5, -3, -50], [5, 3, 50])]);
  assert.ok(lineBlocked([100, 4, 100], [900, 3, 100], flat, WORLD, wall));
  assert.ok(!hidden([100, 4, 100], [900, 0, 100], flat, wall));
});

test("the track's fixed boxes: no mass and no path, the model's bounds or the SIT size (length z, width x, height)", () => {
  const filed = sightBoxes([
    { positionFt: [500, 20, 100], theta: 0, phi: 0, psi: 0, mass: 0, bvel: null, bounds: { min: [-30, -30, -30], max: [30, 30, 30] } },
    { positionFt: [500, 20, 500], theta: 0, phi: 0, psi: 0, mass: 5, bvel: null, bounds: { min: [-30, -30, -30], max: [30, 30, 30] } },
    { positionFt: [500, 20, 900], theta: 0, phi: 0, psi: 0, mass: 0, bvel: [1, 0, 0], bounds: { min: [-30, -30, -30], max: [30, 30, 30] } },
    { positionFt: [500, 20, 1300], theta: 0, phi: 0, psi: 0, mass: 0, bvel: null, sizeFt: [100, 4, 60] },
  ]);
  assert.equal(filed.boxes.length, 2, "the crushable and the moving box are left out");
  assert.ok(hidden([100, 10, 100], [900, 0, 100], flat, filed));
  assert.ok(!hidden([100, 10, 500], [900, 0, 500], flat, filed));
  // The SIT box is 4 ft wide along x and 100 ft long along z: a line along x crosses it, one past its end along z does not.
  assert.ok(hidden([100, 10, 1300], [900, 0, 1300], flat, filed));
  assert.ok(!hidden([100, 10, 1360], [900, 0, 1360], flat, filed));
});

test("a turned box is tested in its own frame", () => {
  // A thin wall 200 ft long along x, turned a quarter (psi): it then runs along z and stands across a line along x.
  const wall = fileSightBoxes([makeSightBox([500, 20, 100], 0, 0, Math.PI / 2, [-100, -30, -2], [100, 30, 2])]);
  assert.ok(hidden([100, 10, 160], [900, 0, 160], flat, wall));
  const unturned = fileSightBoxes([makeSightBox([500, 20, 100], 0, 0, 0, [-100, -30, -2], [100, 30, 2])]);
  assert.ok(!hidden([100, 10, 160], [900, 0, 160], flat, unturned));
});

test("the ground and the boxes are found in the world's copy the line is in", () => {
  const hill = (x) => (x >= 400 && x < 600 ? 100 : 0);
  assert.ok(hidden([100 + WORLD, 10, 100], [900 + WORLD, 0, 100], hill, none));
  assert.ok(hidden([100 - WORLD, 10, 100 + WORLD], [900 - WORLD, 0, 100 + WORLD], flat, fileSightBoxes([cube([500, 20, 100], 30)])));
});
