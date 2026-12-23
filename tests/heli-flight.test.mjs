import test from "node:test";
import assert from "node:assert/strict";
import {
  APPROACH_FT, APPROACH_S, CARRY_S, CLEARANCE_FT, HANG_FT, RESCUE_BEHIND_FT, SET_DOWN_S, clearWater, courseLookAhead, courseSpotBehind, createFlight,
  createRescuePath, departVisual, fitRescuePath, flightVisual, heliTiming, nearestCourseSpot, pathTravel, stepFlight, terrainClearance, timerVisual, wrapPi,
} from "../src/game/heli-flight.js";

const flat = () => 0;
const straight = { ctype: 1, start: [0, 0, 0], end: [0, 0, 100] };

test("the nearest spot on a straight is the foot of the perpendicular and runs along the straight", () => {
  const spot = nearestCourseSpot([straight], [30, 5, 40], flat);
  assert.deepEqual(spot.pos, [0, 0, 40]);
  assert.equal(spot.heading, 0);
  assert.equal(Math.round(spot.distance), 30);
});

test("past the end of a straight the spot is its end; the nearest of several wins", () => {
  const other = { ctype: 1, start: [200, 0, 0], end: [300, 0, 0] };
  assert.deepEqual(nearestCourseSpot([straight], [0, 0, 150], flat).pos, [0, 0, 100]);
  assert.equal(nearestCourseSpot([straight, other], [190, 0, 10], flat).pos[0], 200);
  assert.equal(nearestCourseSpot([], [0, 0, 0], flat), null);
});

test("on an arc the spot lies on the circle and the heading is the tangent in the travel direction", () => {
  const arc = { ctype: 2, centre: [0, 0, 0], radius: 50, entryAngle: 0, exitAngle: Math.PI / 2 };
  const spot = nearestCourseSpot([arc], [100, 0, 100], flat);
  assert.ok(Math.abs(spot.pos[0] - 50 * Math.sin(Math.PI / 4)) < 1e-9);
  assert.ok(Math.abs(wrapPi(spot.heading - (Math.PI / 4 + Math.PI / 2))) < 1e-9);
  const back = { ...arc, entryAngle: Math.PI / 2, exitAngle: 0 };
  assert.ok(Math.abs(wrapPi(nearestCourseSpot([back], [100, 0, 100], flat).heading - (Math.PI / 4 - Math.PI / 2))) < 1e-9);
});

test("the rescue spot is 200 ft back along the course, across segments and with the course's heading and height there", () => {
  assert.equal(RESCUE_BEHIND_FT, 200);
  const flatCourse = [{ ctype: 1, start: [0, 10, 0], end: [0, 20, 1000] }];
  const asked = [];
  const ground = (x, z, y) => { asked.push([x, z, y]); return 5; };
  const one = courseSpotBehind(flatCourse, [20, 0, 600], 200, ground);
  assert.deepEqual(one.pos.map((v) => Math.round(v * 1e6) / 1e6), [0, 5, 400]);
  assert.equal(one.heading, 0);
  assert.equal(one.distance, 20);
  assert.equal(one.segment, 0);
  assert.equal(asked.length, 1, "the ground is asked once, at the spot chosen");
  // Back across the start of the second segment: 100 ft to its start, then 100 ft back along the first.
  const first = { ctype: 1, start: [0, 0, 0], end: [0, 0, 300] };
  const second = { ctype: 1, start: [0, 0, 300], end: [300, 0, 300] };
  const two = courseSpotBehind([first, second], [100, 0, 310], 200, flat, { around: 1 });
  assert.ok(Math.abs(two.pos[0]) < 1e-9 && Math.abs(two.pos[2] - 200) < 1e-9, JSON.stringify(two));
  assert.equal(two.heading, 0);
  assert.equal(two.segment, 0);
  // No course, or walking back with none behind: null.
  assert.equal(courseSpotBehind([], [0, 0, 0], 200, flat), null);
});

test("the flight holds the truck for the approach, then carries it to the spot, level and facing along the course", () => {
  const s = { pos: [30, 3, 40], euler: [0.8, -0.6, 2] };
  const flight = createFlight(s, { pos: [0, 0, 100], heading: 0 }, { height: flat });
  let done = false, steps = 0;
  while (!done && steps < 2000) {
    done = stepFlight(flight, s, 1 / 60);
    steps++;
    if (flight.t < APPROACH_S - 0.05) assert.deepEqual(s.pos, [30, 3, 40]);
  }
  assert.ok(done);
  assert.ok(Math.abs(steps / 60 - (APPROACH_S + CARRY_S + SET_DOWN_S)) < 0.05);
  assert.ok(Math.abs(s.pos[0]) < 1e-6 && Math.abs(s.pos[2] - 100) < 1e-6);
  assert.ok(s.pos[1] > 0);
  assert.ok(Math.abs(s.euler[0]) < 1e-9 && Math.abs(s.euler[1]) < 1e-9 && Math.abs(wrapPi(s.euler[2])) < 1e-9);
});

test("the truck never dips below the ground on the way, and keeps 8 ft over it past the first 16 ft", () => {
  const hill = (x) => Math.max(0, 60 - Math.abs(x - 15) * 4);
  const s = { pos: [0, 2, 0], euler: [0, 0, 0] };
  const flight = createFlight(s, { pos: [30, hill(30), 0], heading: 1 }, { height: hill });
  while (!stepFlight(flight, s, 1 / 60)) {
    if (flight.t <= APPROACH_S) continue;
    assert.ok(s.pos[1] >= hill(s.pos[0]) - 1e-9);
    if (s.pos[0] >= 16) assert.ok(s.pos[1] >= hill(s.pos[0]) + 7.9);
  }
});

test("helicopter placement: spiralling in, hanging over the truck, leaving", () => {
  const s = { pos: [0, 0, 0], euler: [0, 0, 1] };
  const flight = createFlight(s, { pos: [10, 0, 10], heading: 0 }, { height: flat, teryl: true });
  const start = flightVisual(flight, s);
  assert.ok(start.pos[1] > 60);
  assert.equal(start.teryl, true);
  flight.t = APPROACH_S + 1;
  assert.deepEqual(flightVisual(flight, s).pos, [0, 12, 0]);
  assert.equal(departVisual({ t: 4, pos: [0, 0, 0], heading: 0 }), null);
  assert.ok(departVisual({ t: 1, pos: [0, 0, 0], heading: 0 }).pos[1] > 12);
  assert.equal(timerVisual(0, [0, 0, 0], 0), null);
  assert.deepEqual(timerVisual(5, [1, 2, 3], 0.5).pos, [1, 14, 3]);
  assert.ok(timerVisual(11, [0, 0, 0], 0).pos[1] > 12);
});

test("the ground is asked with the height the course runs at, so a deck is told from what lies under it", async () => {
  const { courseHeight } = await import("../src/game/heli-flight.js");
  // A bridge: a straight climbing from 10 ft to 30 ft, an arc, a straight level at 30 ft.
  const up = { ctype: 1, start: [0, 10, 0], end: [0, 30, 100] };
  const bend = { ctype: 2, centre: [50, 0, 100], radius: 50, entryAngle: -Math.PI / 2, exitAngle: 0 };
  const level = { ctype: 1, start: [50, 30, 150], end: [200, 40, 150] };
  const course = [up, bend, level];
  assert.equal(courseHeight(course, 0, 0.25), 15);
  assert.equal(courseHeight(course, 2, 0.5), 35);
  // Round an arc: between the end of the straight before it and the start of the one after.
  assert.equal(courseHeight(course, 1, 0.5), 30);
  // A ground of meshes: the deck where it is asked at the deck's height, the water under it otherwise.
  const asked = [];
  const ground = (x, z, y) => { asked.push(y); return y > 12 ? y : 0; };
  const spot = nearestCourseSpot(course, [5, 0, 50], ground);
  assert.deepEqual(spot.pos, [0, 20, 50]);
  assert.deepEqual(asked, [20], "asked once, for the spot chosen, at the course's height there");
  // A ground that takes no height (the terrain) is asked as before.
  assert.deepEqual(nearestCourseSpot(course, [5, 0, 50], () => 7).pos, [0, 7, 50]);
});

test("in the air the truck clears what lies under the height it flies at", () => {
  const seen = [];
  const s = { pos: [0, 50, 0], euler: [0, 0, 0] };
  const flight = createFlight(s, { pos: [100, 50, 0], heading: 0 }, { height: (x, z, y) => { seen.push(y); return 50; } });
  for (let t = 0; t < APPROACH_S + CARRY_S + SET_DOWN_S + 0.1; t += 1 / 60) stepFlight(flight, s, 1 / 60);
  assert.ok(seen.length > 0 && seen.every((y) => Number.isFinite(y)), "every question carries the flight's height");
  assert.ok(Math.abs(s.pos[1] - 58) < 0.01, "set down from the clearance over the spot's own surface");
});

test("the worker sets a truck down on the course's surface on a track of meshes, and counts one lying there at rest", async () => {
  const { readFileSync } = await import("node:fs");
  const worker = readFileSync(new URL("../src/worker/sim-worker.js", import.meta.url), "utf8");
  assert.match(worker, /courseSpotBehind\(driven, here, RESCUE_BEHIND_FT, courseGround,/);
  assert.match(worker, /createFlight\(t\.state, \{ pos: target, heading: spot\.heading \}, \{ teryl: heliCalls === 2, height: flightGround \}\)/);
  // Up to 15 ft over the course (spawn-ground.js `REF_ABOVE_FT`), and the mesh over a course that runs inside the ground.
  assert.match(worker, /const found = triMeshes\.surfaceBelow\(x, y \+ REF_ABOVE_FT, z, 80 \+ REF_ABOVE_FT\);/);
  assert.match(worker, /return \(buried !== null && meshCoversRound\(x, z\) \? buried : found\) \?\? ground\.height\(x, z\);/);
  // The helicopter carries a computer truck over the surface under the course height or the truck, 15 ft up, and
  // over the top of any ground box there.
  assert.match(worker, /const heliGround = triMeshes \|\| \(ra0 && ra1\) \? Object\.create\(ownGround,/);
  assert.match(worker, /return Math\.max\(triMeshes\.surfaceBelow\(x, from \+ REF_ABOVE_FT, z, 400\) \?\? base, groundBoxTop\(x, z\)\);/);
  assert.match(worker, /const LYING_FT_S = 10, LYING_S = 0\.5;/);
  assert.match(worker, /if \(triMeshes\) resetLying\(t\);/);
});

test("CP4 beta 0.55: the look-ahead point is 100 ft on along the course from its nearest point, into the next segment", () => {
  const straight = (start, end) => ({ ctype: 1, start, end });
  // North 200 ft, a quarter arc of radius 50 turning east, then east.
  const arc = { ctype: 2, centre: [50, 0, 200], radius: 50, entryAngle: -Math.PI / 2, exitAngle: 0 };
  const course = [straight([0, 0, 0], [0, 0, 200]), arc, straight([50, 0, 250], [300, 0, 250])];
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
  // From beside the straight at z 50: 100 ft on is z 150, on the same straight; y is the truck's own.
  const a = courseLookAhead(course, [10, 7, 50], 100);
  near(a[0], 0); near(a[1], 7); near(a[2], 150);
  // From z 180: 20 ft of straight, then 80 ft round the arc (78.5 ft long), then 1.46 ft east.
  const b = courseLookAhead(course, [0, 0, 180], 100);
  near(b[2], 250);
  near(b[0], 50 + (100 - 20 - Math.PI * 25));
  assert.equal(courseLookAhead([], [0, 0, 0], 100), null);
});

// OpenMetalCrush heli_flight.rs `underwater_rescue_clears_water`.
test("the helicopter over a truck under water is kept 4 ft over the waves", () => {
  const truck = [10, 140, 20];
  const heli = timerVisual(9, truck, 0);
  clearWater(heli, null);
  assert.equal(heli.pos[1], 152);
  clearWater(heli, 185);
  assert.deepEqual(heli.pos, [10, 189, 20]);
  const high = clearWater(timerVisual(14, truck, 0), 185);
  assert.equal(high.pos[1], 312);
});

// OpenMetalCrush heli_flight.rs `both_responses_synchronise_pickup_and_release_on_the_same_path`.
test("Fast and Classic: the same route on their own clocks, picked up and let go in step", () => {
  const flat = () => 0;
  for (const [response, approach, carry] of [["fast", 1.5, 5.5], ["classic", 5, 10]]) {
    assert.deepEqual(heliTiming(response), [approach, carry]);
    const s = { pos: [0, 8, 0], euler: [0, 0, 0] };
    const f = createFlight(s, { pos: [100, 0, 0], heading: 0 }, { height: flat, response });
    fitRescuePath(f.path, [[0.5, 30]]);
    assert.equal(stepFlight(f, s, approach / 2), false);
    assert.equal(flightVisual(f, s).pos[1], 8 + HANG_FT + APPROACH_FT / 2);
    assert.equal(stepFlight(f, s, approach / 2), false);
    assert.deepEqual(s.pos, [0, 8, 0]);
    assert.deepEqual(flightVisual(f, s).pos, [0, 8 + HANG_FT, 0]);
    assert.equal(stepFlight(f, s, carry / 2), false);
    assert.deepEqual(s.pos, [50, 30, 0]);
    assert.equal(stepFlight(f, s, carry / 2), true);
    assert.deepEqual(s.pos, [100, 8, 0]);
  }
  // Fast is the old seven seconds in all.
  assert.equal(heliTiming("fast")[0] + heliTiming("fast")[1], APPROACH_S + CARRY_S + SET_DOWN_S);
});

// OpenMetalCrush heli_flight.rs `pickup_and_release_move_forward_without_a_height_jump`.
test("pickup and release move forward without a jump in height", () => {
  assert.equal(terrainClearance(0), 0);
  assert.equal(terrainClearance(8), 4);
  assert.equal(terrainClearance(16), 8);
  assert.equal(terrainClearance(100), 8);
  const s = { pos: [0, 3, 0], euler: [0, 0, 0] };
  const flight = createFlight(s, { pos: [128, 0, 0], heading: 0 }, { height: () => 0 });
  fitRescuePath(flight.path, [[0.5, 30]]);
  stepFlight(flight, s, APPROACH_S);
  assert.deepEqual(s.pos, [0, 3, 0]);
  let previous = [...s.pos];
  for (let i = 0; i < 330; i++) {
    stepFlight(flight, s, 1 / 60);
    assert.ok(s.pos[0] > previous[0]);
    assert.ok(Math.abs(s.pos[1] - previous[1]) < 1);
    if (s.pos[0] >= 16) assert.ok(s.pos[1] >= CLEARANCE_FT);
    previous = [...s.pos];
  }
  assert.ok(Math.abs(s.pos[0] - 128) < 1e-8);
  assert.ok(Math.abs(s.pos[1] - 8) < 1e-8);
});

// OpenMetalCrush heli_flight.rs `steep_and_shallow_legs_take_time_in_proportion_to_their_lengths`.
test("steep and shallow legs take time in proportion to their lengths", () => {
  const path = createRescuePath([0, 0, 0], [13, -4, 0]);
  // A five-foot climb along the diagonal, then ten feet across.
  fitRescuePath(path, [[3 / 13, 4]]);
  assert.deepEqual(pathTravel(path, 1 / 3), [3, 4, 0]);
  assert.deepEqual(pathTravel(path, 2 / 3), [8, 4, 0]);
});
