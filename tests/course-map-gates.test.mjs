/*
  The course maps' course and checkpoint bars (game/course-map-gates.js): the maps draw course 0 whichever course is
  raced, and a wide gate's shortened bar sits where the course crosses it, not round the gate's centre.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { gateBarSpan, gateCrossing, mapCourse } from "../src/game/course-map-gates.js";

const near = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

test("the maps draw course 0 whichever course the trucks race; a race with none keeps none", () => {
  const course0 = [{ startFt: [0, 0, 0], endFt: [0, 0, 100] }];
  const pro = [{ startFt: [50, 0, 0], endFt: [50, 0, 100] }];
  assert.equal(mapCourse(course0, pro), course0, "the Professional course raced, course 0 drawn");
  assert.deepEqual(mapCourse(course0, []), [], "Hockey and Soccer clear the course: no course on the map");
  assert.deepEqual(mapCourse(course0, null), [], "no raced course: none");
  assert.equal(mapCourse([], pro), pro, "a track without a course 0 shows the raced one");
});

test("a gate's crossing is the point along its width nearest the course line", () => {
  // A gate 400 ft wide (half 200) at the origin, psi 0: its width runs along x. The course runs north-south at x = 150.
  const line = [[150, -500], [150, 500]];
  near(gateCrossing([0, 0, 0], 0, 200, line, true, 8192), 150);
  // Turned half a turn, the width's way is reversed: the same line lies at -150 along it.
  near(gateCrossing([0, 0, 0], Math.PI, 200, line, true, 8192), -150);
  // A line past the gate's end: its nearest end.
  near(gateCrossing([0, 0, 0], 0, 200, [[400, -500], [400, 500]], true, 8192), 200);
  // Across the world's edge: the line's copy nearest the gate.
  near(gateCrossing([8100, 0, 0], 0, 200, [[58, -500], [58, 500]], true, 8192), 150);
  assert.equal(gateCrossing([0, 0, 0], 0, 200, [], true, 8192), 0, "no course");
  assert.equal(gateCrossing([0, 0, 0], 0, 0, line, true, 8192), 0, "no width");
});

test("a closed course's last edge counts; an open one's does not", () => {
  // A square whose closing edge (the last point back to the first) passes the gate at x = 120.
  const square = [[120, 300], [-500, 300], [-500, -300], [120, -300]];
  near(gateCrossing([0, 0, 0], 0, 200, square, false, 8192), 120);
  // Open, the nearest edges are the top and bottom ones, reached at their x = 120 end too, so put the gate off them.
  const open = gateCrossing([0, 0, 0], 0, 200, [[120, 300], [-500, 300], [-500, -300], [-180, -300]], true, 8192);
  assert.ok(open < 0, "open: the nearest point is toward the far edges");
});

test("a shortened bar is centred on the crossing and kept inside the gate", () => {
  assert.deepEqual(gateBarSpan(20, 15, 60), [-20, 20], "a gate under the limit: its whole width");
  assert.deepEqual(gateBarSpan(200, 150, 30), [120, 180], "round the crossing");
  assert.deepEqual(gateBarSpan(200, 190, 30), [140, 200], "kept inside the gate's end");
  assert.deepEqual(gateBarSpan(200, -199, 30), [-200, -140], "and its other end");
  assert.deepEqual(gateBarSpan(200, 0, 30), [-30, 30], "a course through the centre: as before");
});
