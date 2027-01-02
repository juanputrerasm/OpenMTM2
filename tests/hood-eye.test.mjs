import { test } from "node:test";
import assert from "node:assert/strict";
import { CP4_HOOD_DEFAULT, cp4HoodEye, hoodEye } from "../src/game/hood-eye.js";

/** Meshes from points in the game's frame (z forward), as the scene holds them (z mirrored). */
const body = (...points) => [{ positions: points.flatMap(([x, y, z]) => [x, y, -z]) }];
const near = (a, b) => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9), `${a} against ${b}`);
const CLEAR = 6 * Math.tan((14 * Math.PI) / 180);

test("CP4's hood eye: the back of the front 30 %, over the highest point near the middle", () => {
  // 20 ft long, 4 ft half wide: a cab roof at 8 ft, a hood at 5, a mirror at 7 out by the side.
  near(cp4HoodEye(body([-4, 1, -10], [4, 1, 10], [0, 8, 0], [1, 5, 6], [3, 7, 6])), [0, 5 + CLEAR, 4]);
  // Nothing within the middle: the highest point at any width.
  near(cp4HoodEye(body([-4, 1, -10], [4, 1, 10], [3, 7, 6])), [0, 7 + CLEAR, 4]);
});

test("CP4's hood eye: the clearance held to 0.75 and 3 ft, and the default for a body too short, too long or missing", () => {
  near(cp4HoodEye(body([0, 2, 0], [0, 2, 5])), [0, 2.75, 3.5]);
  near(cp4HoodEye(body([0, 2, 0], [0, 2, 70])), [0, 5, 49]);
  for (const meshes of [[], undefined, body([0, 2, 0], [0, 2, 2]), body([0, 2, 0], [0, 2, 90])]) assert.deepEqual(cp4HoodEye(meshes), [...CP4_HOOD_DEFAULT]);
});

test("a truck's hood eye: a destructible truck's parts count, an Evolution vehicle keeps its own, no truck has none", () => {
  const frame = { meshes: body([-4, 1, -10], [4, 1, 10]) };
  const truck = { parts: { body: frame }, destructible: [{ model: { meshes: body([0, 5, 6]) } }, { model: null }] };
  near(hoodEye(truck), [0, 5 + CLEAR, 4]);
  assert.equal(hoodEye(truck), hoodEye(truck), "worked out once");
  near(hoodEye(truck, [-1.25, 3.3, -0.05]), [0, 3.967, 2.85]);
  assert.equal(hoodEye(undefined), null);
});
