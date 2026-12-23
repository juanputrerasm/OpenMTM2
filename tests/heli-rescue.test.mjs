/*
  The player's rescue route and its preview (OpenMetalCrush PR #19, session.rs `heli_drop_tests` and the deck test in
  cp4_054_hotfix4.rs): the drop raised onto solid boxes, the route over the terrain, ground boxes and models as the upper
  convex hull, the `helipath` preview, and the console's modes.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { createGroundBoxCache, createRescueCorridor, createSession, raiseHeliDrop } from "../src/worker/sim-worker.js";
import { createFlight, fitRescuePath, pathVertices } from "../src/game/heli-flight.js";
import { HELI_PATH_NAMES, feetPerPixel, heliPathMode } from "../src/game/heli-preview.js";
import * as S from "../src/vendor/openphotex/sim/mtm2/index.js";

/** Flat ground at 100 ft, one truck at (500, 110, 500), no race. */
const rescueSession = (extra = {}) => createSession({
  heights: new Uint8Array(65536).fill(50).buffer, clr: new Uint16Array(65536).buffer, textureValues: new Int32Array(64).buffer,
  weather: 0, difficulty: 1, boxes: [], ramps: [], course: [], ...extra,
  trucks: [{ truck: {}, start: { pos: [500, 110, 500], heading: 0 }, autopilot: false }],
});
const straight = (start, end) => ({ ctype: 1, startFt: start, endFt: end });
const near = (a, b, eps = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < eps);

test("the preview follows the player without calling the helicopter, and holds still once it is called", () => {
  const s = rescueSession();
  assert.deepEqual(s.helicopterDrop(), [500, 100, 500]);
  s.trucks[0].state.pos[0] += 40;
  s.command("slew", true);
  assert.equal(s.helicopterDrop(), null);
  s.command("slew", false);
  const predicted = s.helicopterDrop();
  assert.deepEqual(predicted, [540, 100, 500]);
  s.step({ helicopter: true });
  // The preview counted no call: the first call brings the helicopter, not the pterodactyl.
  assert.equal(s.trucks[0].flight.teryl, false);
  assert.deepEqual(s.trucks[0].flight.path.drop, predicted);
  s.trucks[0].state.pos[0] += 40;
  assert.deepEqual(s.helicopterDrop(), predicted);
});

test("the rescue never sets the truck down closer than 200 ft back along the course behind where it picked it up", () => {
  const s = rescueSession({ course: [straight([0, 100, 0], [0, 100, 1000]), straight([1000, 100, 1000], [1000, 100, 0])] });
  s.trucks[0].state.pos = [0, 108, 600];
  const drop = s.helicopterDrop();
  assert.deepEqual(drop, [0, 100, 400]);
  const alongTheTrack = 600 - drop[2];
  assert.ok(alongTheTrack >= 200, `the drop is ${alongTheTrack} ft behind the pickup`);
});

test("the rescue passes over a thin model, as the preview shows it", () => {
  const s = rescueSession({
    // The nearest point of the course to (500, 500) is (700, 500); the drop is 200 ft back along it, at (700, 300).
    course: [straight([700, 100, 0], [700, 100, 1000]), straight([1100, 100, 1000], [1100, 100, 0])],
    walls: [
      { pos: [603, 150, 397], size: [0.2, 100, 40], psi: 0.2 },
      // A taller model outside the sweep cannot raise the path.
      { pos: [600, 500, 600], size: [0.2, 100, 40], psi: 0.2 },
    ],
  });
  const path = s.helicopterPath();
  assert.deepEqual(s.helicopterDrop(), [700, 100, 300]);
  assert.deepEqual(path[0], [500, 110, 500]);
  assert.deepEqual(path.at(-1), [700, 108, 300]);
  assert.ok(path[1][1] >= 208 && path[1][1] < 235, `${path[1][1]}`);
  s.step({ helicopter: true });
  let crossed = false;
  for (let i = 0; i < 2000 && s.trucks[0].flight; i++) {
    assert.deepEqual(s.helicopterPath(), path);
    s.step({});
    const [x, h] = s.trucks[0].state.pos;
    if (x >= 588 && x <= 618) {
      assert.ok(h >= 208, `${h} at ${x}`);
      crossed = true;
    }
  }
  assert.ok(crossed);
  assert.equal(s.trucks[0].flight, null);
  assert.ok(near(s.trucks[0].state.pos, [700, 108, 300], 1e-6), `${s.trucks[0].state.pos}`);
});

test("the hull clears obstacles near either end without a vertical leg", () => {
  const flight = createFlight({ pos: [500, 110, 500], euler: [0, 0, 0] }, { pos: [700, 100, 500], heading: 0 }, { height: () => 100 });
  const corridor = createRescueCorridor(flight.path.start, flight.path.drop, 11, 8192);
  const points = [];
  for (const x of [520, 680]) corridor.include(S.createBox([x, 150, 500], [2, 100, 40], 0, [0, 0, 0]), points);
  fitRescuePath(flight.path, points);
  const vertices = pathVertices(flight.path);
  assert.equal(vertices.length, 4);
  assert.ok(vertices.slice(1).every((v, i) => v[0] > vertices[i][0]));
  assert.deepEqual(vertices[1], [508, 211, 500]);
  assert.deepEqual(vertices[2], [692, 211, 500]);
});

test("the upper hull keeps only the corners that support it, in route order", () => {
  const { path } = createFlight({ pos: [500, 110, 500], euler: [0, 0, 0] }, { pos: [700, 100, 500], heading: 0 }, { height: () => 100 });
  fitRescuePath(path, [[0.75, 150], [0.25, 125], [0.5, 130], [0.25, 170], [0.5, 160]]);
  assert.deepEqual(pathVertices(path), [[500, 110, 500], [550, 170, 500], [650, 150, 500], [700, 108, 500]]);
});

test("the drop is raised onto a ground box and onto a turned model across the world's seam, not beside it", () => {
  const lo = new Uint8Array(256 * 256), hi = new Uint8Array(256 * 256);
  lo[0] = 10;
  hi[0] = 20;
  const drop = [2, 0, 16];
  for (const b of createGroundBoxCache(lo, hi, 2, 256, 0).around(2, 16, [])) raiseHeliDrop(drop, b, 8192);
  assert.equal(drop[1], 40);
  const deck = S.createBox([8190, 50, 16], [4, 8, 30], 0, [0, 0, Math.PI / 2]);
  raiseHeliDrop(drop, deck, 8192);
  assert.equal(drop[1], 54);
  const beside = [2, 40, 20];
  raiseHeliDrop(beside, deck, 8192);
  assert.equal(beside[1], 40);
});

test("the worker answers the console's helipath with the drop or the route, and nothing when off", () => {
  const s = rescueSession();
  const preview = () => s.advance(s.now() + 1 / 60, {}).heliPreview;
  assert.equal(preview(), null);
  assert.equal(s.command("heliPath", 1), 1);
  assert.deepEqual(preview().drop, s.helicopterDrop());
  assert.equal(s.command("heliPath", 2), 2);
  assert.deepEqual(preview().path, s.helicopterPath());
  assert.equal(s.command("heliPath", 0), 0);
  assert.equal(preview(), null);
});

test("the Helicopter response reaches the session: Classic takes 15 s from the call to the release", () => {
  for (const [heliResponse, seconds] of [[undefined, 7], ["fast", 7], ["classic", 15]]) {
    const s = rescueSession(heliResponse ? { heliResponse } : {});
    s.step({ helicopter: true });
    assert.equal(s.trucks[0].flight.response, heliResponse ?? "fast");
    let steps = 1;
    while (s.trucks[0].flight && steps < 2000) { s.step({}); steps++; }
    assert.ok(Math.abs(steps / 60 - seconds) < 0.05, `${heliResponse}: ${steps / 60} s`);
  }
});

// OpenMetalCrush race_console.rs `helipath_cycles_and_accepts_explicit_states_only_during_a_race`.
test("helipath goes round off, direct and path, and takes a mode by number or name", () => {
  let mode = 0;
  for (const [args, expected] of [
    [[], 1], [[], 2], [[], 0], [["on"], 1], [["1"], 1], [["2"], 2], [["off"], 0], [["direct"], 1], [["PATH"], 2], [["0"], 0],
  ]) {
    mode = heliPathMode(args, mode);
    assert.equal(mode, expected, args.join(" "));
  }
  assert.equal(heliPathMode(["invalid"], mode), null);
  assert.equal(heliPathMode(["1", "2"], mode), null);
  assert.deepEqual(HELI_PATH_NAMES, ["Off", "Direct", "Path"]);
});

test("the landing ring keeps its size on the screen", () => {
  // A 90 degree view 600 pixels tall: at 10 ft a pixel is 1/30 ft, twice that at 20 ft.
  assert.ok(Math.abs(feetPerPixel(10, 1, 600) - 1 / 30) < 1e-12);
  assert.ok(Math.abs(feetPerPixel(20, 1, 600) - 2 / 30) < 1e-12);
});

// OpenMetalCrush cp4_054_hotfix4.rs `the_helicopter_sets_the_truck_down_on_a_surface_models_deck` (4db7cbd): under
// the MTM2 physics the deck has no triangles, and its solid box sets the drop height.
test("the Helicopter key sets the truck down on a deck under the MTM2 physics, by the deck's solid box", () => {
  const half = [200, 2, 200];
  const s = createSession({
    heights: new Uint8Array(65536).fill(50).buffer, clr: new Uint16Array(65536).buffer, textureValues: new Int32Array(64).buffer,
    boxes: [{
      positionFt: [1000, 120, 1000], theta: 0, phi: 0, psi: 0, sizeFt: null, mass: 0, type: 0, priority: 0,
      bounds: { min: half.map((v) => -v), max: half }, sitIndex: 0, modelName: "DECK", bvel: null, hitSound: null,
    }],
    waterLevelFt: 0, weather: 0, difficulty: 1, rules: "mtm2", ramps: [],
    course: [
      straight([900, 122, 850], [1100, 122, 850]), straight([1150, 122, 900], [1150, 122, 1100]),
      straight([1100, 122, 1150], [900, 122, 1150]), straight([850, 122, 1100], [850, 122, 900]),
    ],
    trucks: [{ truck: {}, start: { pos: [1300, 110, 1000], heading: 0 }, autopilot: false }], race: null,
  });
  for (let i = 0; i < 60; i++) s.step({});
  assert.ok(s.trucks[0].state.pos[1] < 112, "the truck starts on the terrain beside the deck");
  s.step({ helicopter: true });
  for (let i = 0; i < 900; i++) s.step({});
  const y = s.trucks[0].state.pos[1];
  assert.ok(y >= 122 && y < 132, `${y}`);
});

test("a computer truck's helicopter sets it down on top of a ground box, not on the terrain under it", () => {
  const ra0 = new Uint8Array(65536), ra1 = new Uint8Array(65536);
  const cell = 15 * 256 + 15; // the 32 ft cell over the target, x and z 480..512
  ra0[cell] = 55;
  ra1[cell] = 60; // top 120 ft over 100 ft terrain
  const s = createSession({
    heights: new Uint8Array(65536).fill(50).buffer, clr: new Uint16Array(65536).buffer, textureValues: new Int32Array(64).buffer,
    ra0: ra0.buffer, ra1: ra1.buffer, weather: 0, difficulty: 1, boxes: [], ramps: [],
    course: [
      straight([500, 100, 500], [500, 100, 800]), straight([500, 100, 800], [800, 100, 800]),
      straight([800, 100, 800], [800, 100, 500]), straight([800, 100, 500], [500, 100, 500]),
    ],
    trucks: [
      { truck: {}, start: { pos: [300, 110, 300], heading: 0 }, autopilot: false },
      { truck: {}, start: { pos: [500, 108, 700], heading: 0 }, autopilot: false },
    ],
  });
  const t = s.trucks[1];
  t.recovery.segment = s.course[0];
  for (let i = 0; i < 10; i++) s.step({});
  assert.equal(t.heliGround.height(500, 500), 120);
  t.state.heliTimer = -6;
  let flying = false, landed = null;
  for (let i = 0; i < 1200; i++) {
    s.step({});
    if (t.state.heliTimer > 0) flying = true;
    else if (flying) { landed = [...t.state.pos]; break; }
  }
  assert.ok(landed, "the helicopter landed");
  assert.ok(Math.abs(landed[0] - 500) < 1 && Math.abs(landed[2] - 500) < 1, `${landed}`);
  assert.ok(landed[1] >= 120, `dropped at ${landed[1]}, below the 120 ft ground box top`);
  for (let i = 0; i < 300; i++) s.step({});
  assert.ok(t.state.pos[1] > 120, `rests at ${t.state.pos[1]}, above the box top`);
});
