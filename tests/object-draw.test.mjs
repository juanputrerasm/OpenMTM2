/*
  The level objects the trucks knock about, drawn between the simulation's last two steps as the trucks are
  (render/object-pose.js `interpolateObject`).
*/
import test from "node:test";
import assert from "node:assert/strict";
import { interpolateObject } from "../src/render/object-pose.js";

const STILL = [1, 0, 0, 0, 1, 0, 0, 0, 1], QUARTER = [0, 0, 1, 0, 1, 0, -1, 0, 0];

test("a moved object is drawn between its steps, across the world's seam too", () => {
  const { pos, matrix } = interpolateObject({ previousPos: [8190, 10, 5], previousMatrix: STILL, pos: [0, 12, 5], matrix: QUARTER }, 0.5, 8192);
  assert.deepEqual(pos, [-1, 11, 5]);
  assert.ok(Math.abs(matrix[0] - Math.SQRT1_2) < 1e-9 && Math.abs(matrix[2] - Math.SQRT1_2) < 1e-9, String(matrix));
});

test("one at rest keeps its pose, and one put somewhere else is drawn there at once", () => {
  const rest = { previousPos: [1, 1, 1], previousMatrix: QUARTER, pos: [1, 1, 1], matrix: QUARTER };
  assert.deepEqual(interpolateObject(rest, 1.7, 8192), { pos: [1, 1, 1], matrix: QUARTER });
  const put = { previousPos: [0, 0, 0], previousMatrix: STILL, pos: [500, 0, 0], matrix: QUARTER };
  assert.deepEqual(interpolateObject(put, 0.5, 8192), { pos: [500, 0, 0], matrix: QUARTER });
});
