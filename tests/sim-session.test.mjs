/*
  The simulation worker's session (src/worker/sim-worker.js) on a stock track, in Node.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { MAX_CATCH_UP, catchUpOrigin, createSession, STEP } from "../src/worker/sim-worker.js";
import { buildTrackRender } from "../src/worker/track-build.js";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { RETAIL_TRACKS, retailTracks, skipWithoutStock, stockVfs } from "./helpers/stock.mjs";
import { createVfs } from "../src/worker/vfs.js";
import { parsePod, readPodEntry } from "../src/vendor/openphotex/index.js";
import { mtm2Sim } from "../src/vendor/openphotex/index.js";
const GEAR_FIRST = mtm2Sim.GEAR.FIRST;

test("drive the first grid truck on Farm Road 29", { skip: skipWithoutStock("POD.INI") }, async () => {
  const build = await buildTrackRender(stockVfs(), "WORLD\\TPARK.SIT");
  const truck = build.truckModels[build.sim.start.file];
  const session = createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
    truck: { anchors: truck.anchors, scrapePoints: truck.scrapePoints },
    start: { pos: build.sim.start.pos, heading: build.sim.start.heading },
  });
  assert.equal(truck.scrapePoints.length, 12);
  // Settle, then drive for five seconds of fixed steps through `advance`.
  let r = session.advance(3, {});
  assert.equal(r.steps, Math.floor(0.25 / STEP), "catch-up is capped at 0.25 s");
  for (let t = 3.25; t < 6; t += 0.25) r = session.advance(t, {});
  const startPos = r.current.pos;
  for (let t = 6; t < 11; t += 1 / 60) r = session.advance(t, { accelerate: true });
  const moved = Math.hypot(r.current.pos[0] - startPos[0], r.current.pos[2] - startPos[2]);
  assert.ok(moved > 100, `moved ${moved} ft`);
  assert.ok([...r.current.pos, ...r.current.matrix].every(Number.isFinite));
  assert.ok(r.alpha >= 0 && r.alpha <= 1);
});

test("a joystick drives the same truck, overriding the keyboard", { skip: skipWithoutStock("POD.INI") }, async () => {
  const build = await buildTrackRender(stockVfs(), "WORLD\\TPARK.SIT");
  const truck = build.truckModels[build.sim.start.file];
  const session = createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
    truck: { anchors: truck.anchors, scrapePoints: truck.scrapePoints },
    start: { pos: build.sim.start.pos, heading: build.sim.start.heading },
  });
  let r;
  for (let t = 0.25; t < 3; t += 0.25) r = session.advance(t, {});
  const startPos = r.current.pos;
  // Brake key held, but the stick is full throttle and a little right.
  for (let t = 3; t < 7; t += 1 / 60) r = session.advance(t, { brake: true, joystick: { x: 0.3, y: -1, deadZone: 0.1 } });
  const moved = Math.hypot(r.current.pos[0] - startPos[0], r.current.pos[2] - startPos[2]);
  assert.ok(moved > 60, `moved ${moved} ft`);
  assert.ok(session.state.controls.steer > 0);
});

test("the Helicopter key takes the truck at once, holds it, and sets it down level", { skip: skipWithoutStock("POD.INI") }, async () => {
  const build = await buildTrackRender(stockVfs(), "WORLD\\TPARK.SIT");
  const truck = build.truckModels[build.sim.start.file];
  const session = createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
    truck: { anchors: truck.anchors, scrapePoints: truck.scrapePoints },
    start: { pos: build.sim.start.pos, heading: build.sim.start.heading },
  });
  let r;
  for (let t = 0.25; t < 3; t += 0.25) r = session.advance(t, {});
  r = session.advance(3.25, { helicopter: true });
  assert.ok(r.current.heliTimer > 0, `timer ${r.current.heliTimer}`);
  assert.ok(r.current.heli, "the helicopter is drawn");
  let top = 0;
  const x0 = r.current.pos[0];
  for (let t = 3.5; t < 12; t += 0.25) {
    r = session.advance(t, {});
    top = Math.max(top, r.current.pos[1]);
    if (r.current.heliTimer > 0) assert.ok(Math.abs(r.current.speed) < 1e-6, "held still");
  }
  assert.equal(r.current.heliTimer, 0);
  assert.ok(Math.abs(r.current.pos[0] - x0) < 5);
});

/** A session on a stock track with its collision boxes, the truck dropped at `pos`. */
async function sessionAt(sitPath, pos, heading = 0, vfs = stockVfs()) {
  const build = await buildTrackRender(vfs, sitPath);
  const truck = build.truckModels[build.sim.start.file];
  return createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    ra0: build.sim.ra0.buffer, ra1: build.sim.ra1.buffer, boxes: build.sim.boxes,
    waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
    truck: { anchors: truck.anchors, scrapePoints: truck.scrapePoints },
    start: { pos, heading },
  });
}

/** Settle for `seconds`; the ride height above `floor` and whether every wheel is down. */
function settle(session, floor, seconds = 4) {
  let r;
  for (let t = 0; t < seconds; t += 0.25) r = session.advance(t, {});
  return { ride: r.current.pos[1] - floor, down: r.current.tires.every((t) => t.onGround), pose: r.current };
}

test("ground boxes carry the wheels: parked on the TPARK bridge deck (MTM2_PHYSICS.md 14.14)", { skip: skipWithoutStock("POD.INI") }, async () => {
  // Flat open ground first, for the ride height.
  const flat = await sessionAt("WORLD\\TPARK.SIT", [0, 0, 0]);
  const g = flat.ground.height(flat.state.pos[0], flat.state.pos[2]);
  flat.state.pos[1] = g + 8;
  const onGround = settle(flat, g);
  // TPARK's bridge: cells 52-53 by 101-104, deck from 184 to 190 ft over 162-175 ft of terrain.
  const deck = await sessionAt("WORLD\\TPARK.SIT", [53 * 32, 196, 102.5 * 32 + 16]);
  const onDeck = settle(deck, 190);
  assert.ok(onDeck.down, "all wheels on the deck");
  assert.ok(Math.abs(onDeck.ride - onGround.ride) < 0.5, `ride ${onDeck.ride} on the deck vs ${onGround.ride}`);
});

const MTM1_GAME_POD = join(process.env.OPENMTM2_GAMES ?? join(process.env.HOME ?? "", "games"), "mtm1", "GAME.POD");

test("a ground box wall is a wall: driven into ISLAND's tunnel wall, the truck stays under the deck (14.14)", {
  skip: skipWithoutStock("POD.INI") || (existsSync(MTM1_GAME_POD) ? false : `no Monster Truck Madness 1 GAME.POD at ${MTM1_GAME_POD}`),
}, async () => {
  // MTM1's Yucatan Adventure, over the MTM2 install as the app mounts it.
  const bytes = new Uint8Array(readFileSync(MTM1_GAME_POD));
  const vfs = createVfs([{ name: "GAME.POD", family: "MTM", game: "MTM1", archive: parsePod(bytes), readEntry: async (entry) => readPodEntry(bytes, entry) }, ...stockVfs().allMounts]);
  // ISLAND's tunnel: deck boxes over rows 161-162 (160 to 180 ft over terrain at 120), its wall along row 160 (120 to 180).
  const session = await sessionAt("WORLD\\ISLAND.SIT", [78 * 32 + 16, 0, 161 * 32 + 20], Math.PI, vfs);
  const g = session.ground.height(session.state.pos[0], session.state.pos[2]);
  session.state.pos[1] = g + 6;
  let r, highest = -Infinity;
  for (let t = 0; t < 2; t += 0.25) r = session.advance(t, {});
  for (let t = 2; t < 8; t += 1 / 60) { r = session.advance(t, { accelerate: true }); highest = Math.max(highest, r.current.pos[1]); }
  assert.ok(highest < 160, `never lifted onto the deck: highest ${highest} ft`);
  assert.ok(r.current.pos[2] > 160 * 32, `held by the wall: z ${r.current.pos[2]}`);
});

test("an immovable level box carries the truck: JUNK's 38 x 39 ft platform (14.15)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const build = await buildTrackRender(stockVfs(), "WORLD\\JUNK.SIT");
  const { mtm2Sim: S } = await import("../src/vendor/openphotex/index.js");
  const boxes = build.sim.boxes.map((b) => S.createLevelBox(b, b.bounds));
  const platform = boxes.find((b) => b.mass === 0 && Math.round(b.half[0] * 2) === 38 && Math.round(b.half[2] * 2) === 39);
  assert.ok(platform, "the platform is a solid box");
  assert.ok(build.sim.boxes.every((b) => ![6, 7, 8].includes(b.type)), "no checkpoint, type 7 or billboard collides");
  const top = platform.pos[1] + platform.half[1];
  const session = await sessionAt("WORLD\\JUNK.SIT", [platform.pos[0], top + 6, platform.pos[2]]);
  const r = settle(session, top);
  assert.ok(r.down, "all wheels on the platform");
  assert.ok(r.ride > 2 && r.ride < 6, `ride ${r.ride} ft above the top`);
});

test("driving into a pushable box moves it, and the session reports it for drawing (14.17)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const build = await buildTrackRender(stockVfs(), "WORLD\\TPARK.SIT");
  const { mtm2Sim: S } = await import("../src/vendor/openphotex/index.js");
  // A light box standing on open ground (hay bales and fence parts on Farm Road 29).
  const terrain = S.createTerrain(build.heights);
  const pick = build.sim.boxes.find((b) => {
    if (!(b.mass > 1 && b.mass < 100) || !b.bounds) return false;
    const box = S.createLevelBox(b, b.bounds);
    const g = S.terrainHeightAt(terrain, box.pos[0], box.pos[2]);
    return Math.abs(box.pos[1] - box.half[1] - g) < 1 && box.half[0] < 6 && box.half[2] < 6;
  });
  assert.ok(pick, "a light box on the ground");
  const [bx, , bz] = pick.positionFt;
  const truck = build.truckModels[build.sim.start.file];
  const start = [bx, S.terrainHeightAt(terrain, bx, bz - 40) + 6, bz - 40];
  const session = createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    ra0: build.sim.ra0.buffer, ra1: build.sim.ra1.buffer, boxes: build.sim.boxes,
    waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
    truck: { anchors: truck.anchors, scrapePoints: truck.scrapePoints },
    start: { pos: start, heading: 0 },
  });
  let r;
  for (let t = 0; t < 2; t += 0.25) r = session.advance(t, {});
  const seen = new Map();
  for (let t = 2; t < 8; t += 1 / 30) {
    r = session.advance(t, { accelerate: true });
    for (const b of r.boxes) seen.set(b.sitIndex, b);
  }
  const moved = seen.get(pick.sitIndex);
  assert.ok(moved, "the box was reported");
  assert.ok(Math.hypot(moved.pos[0] - bx, moved.pos[2] - bz) > 2, `box at ${moved.pos}`);
  assert.ok([...r.current.pos, ...moved.pos].every(Number.isFinite));
});

test("TPARK's moving objects (its train) run along their bvel and are reported for drawing (14.18)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const build = await buildTrackRender(stockVfs(), "WORLD\\TPARK.SIT");
  const moving = build.sim.boxes.filter((b) => b.type === 10);
  assert.ok(moving.length > 0 && moving.every((b) => b.bvel), "every moving object carries a bvel");
  const truck = build.truckModels[build.sim.start.file];
  const session = createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    ra0: build.sim.ra0.buffer, ra1: build.sim.ra1.buffer, boxes: build.sim.boxes,
    waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
    truck: { anchors: truck.anchors, scrapePoints: truck.scrapePoints },
    start: { pos: [100, 0, 100], heading: 0 },
  });
  const r = session.advance(0.25, {});
  const first = moving[0];
  const pose = r.boxes.find((b) => b.sitIndex === first.sitIndex);
  assert.ok(pose, "the first moving object was reported");
  const dx = pose.pos[0] - first.positionFt[0], dz = pose.pos[2] - first.positionFt[2];
  const expected = Math.hypot(first.bvel[0], first.bvel[2]) * r.steps / 60;
  assert.ok(Math.abs(Math.hypot(dx, dz) - expected) < 1e-6, `moved ${Math.hypot(dx, dz)} of ${expected}`);
});

test("a SNAKE ramp's top carries the truck (14.19)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const build = await buildTrackRender(stockVfs(), "WORLD\\SNAKE.SIT");
  const { mtm2Sim: S } = await import("../src/vendor/openphotex/index.js");
  assert.equal(build.sim.ramps.length, 8);
  const ramp = S.createRamp(build.sim.ramps[0], build.sim.ramps[0].bounds);
  const top = S.rampHeightAt(ramp, ramp.pos[0], ramp.pos[2]);
  const terrain = S.createTerrain(build.heights);
  const below = S.terrainHeightAt(terrain, ramp.pos[0], ramp.pos[2]);
  assert.ok(top - below > 3, `ramp top ${top} over terrain ${below}`);
  const truck = build.truckModels[build.sim.start.file];
  const session = createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    ra0: build.sim.ra0.buffer, ra1: build.sim.ra1.buffer, boxes: build.sim.boxes, ramps: build.sim.ramps,
    waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
    truck: { anchors: truck.anchors, scrapePoints: truck.scrapePoints },
    start: { pos: [ramp.pos[0], top + 6, ramp.pos[2]], heading: build.sim.ramps[0].psi },
  });
  let r;
  for (let t = 0; t < 1; t += 0.25) r = session.advance(t, {});
  const y = r.current.pos[1];
  assert.ok(y - top > 3 && y - top < 7, `truck ${y - top} ft above the ramp top`);
});

test("a CPU truck on autopilot laps every stock Circuit track (14.22, 14.23)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const { buildCatalog } = await import("../src/worker/catalog.js");
  const vfs = stockVfs();
  const { tracks } = await buildCatalog(vfs);
  const circuits = retailTracks(tracks).filter((t) => t.raceType === "circuit");
  assert.equal(circuits.length, Object.values(RETAIL_TRACKS).filter((type) => type === "circuit").length);
  for (const t of circuits) {
    const build = await buildTrackRender(vfs, t.path);
    const truck = build.truckModels[build.sim.start.file];
    const session = createSession({
      heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
      ra0: build.sim.ra0.buffer, ra1: build.sim.ra1.buffer, boxes: build.sim.boxes, ramps: build.sim.ramps,
      course: build.sim.course, sonicTrack: build.sim.sonicTrack, autopilot: true,
      waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
      truck: { anchors: truck.anchors, scrapePoints: truck.scrapePoints },
      start: { pos: build.sim.start.pos, heading: build.sim.start.heading },
    });
    const segments = session.course.length;
    let i = 0;
    while (session.state.ap.segmentsPassed < segments && i < 240 / STEP) { session.step({}); i++; }
    assert.ok(session.state.ap.segmentsPassed >= segments, `${t.name}: ${session.state.ap.segmentsPassed} of ${segments} segments in 240 s`);
    assert.ok([...session.state.pos].every(Number.isFinite), t.name);
  }
});

test("headless races finish on every stock Circuit track: 8 CPU trucks, 2 laps (14.24)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const { buildCatalog } = await import("../src/worker/catalog.js");
  const vfs = stockVfs();
  const { tracks } = await buildCatalog(vfs);
  for (const t of retailTracks(tracks).filter((x) => x.raceType === "circuit")) {
    const build = await buildTrackRender(vfs, t.path);
    const trucks = build.sim.grid.map((g) => ({ truck: build.truckModels[g.file], start: { pos: g.pos, heading: g.heading }, autopilot: true }));
    assert.equal(trucks.length, 8, t.name);
    const session = createSession({
      heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
      ra0: build.sim.ra0.buffer, ra1: build.sim.ra1.buffer, boxes: build.sim.boxes, ramps: build.sim.ramps,
      course: build.sim.course, sonicTrack: build.sim.sonicTrack, waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
      trucks, race: { checkpoints: build.sim.checkpoints, laps: 2 },
    });
    const race = session.race;
    let i = 0;
    while (!race.trucks.every((x) => x.finished) && i < 600 / STEP) { session.step({}); i++; }
    assert.ok(race.over, `${t.name}: nobody finished`);
    // A CPU truck pinned or flipped now and then is known and not chased (docs/CHANGELOG.md).
    const stuck = race.trucks.filter((x) => !x.finished).length;
    assert.ok(stuck <= 1, `${t.name}: ${stuck} trucks still racing after 600 s`);
    assert.deepEqual(race.trucks.map((x) => x.place).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8], t.name);
    const winner = race.trucks.find((x) => x.place === 1);
    assert.equal(winner.laps, 2, t.name);
    assert.ok(race.trucks.every((x) => [...x.s.pos].every(Number.isFinite)), t.name);
  }
});

test("Farm Road 29: the player's truck goes on autopilot once it finishes, and the rest are fast-simulated to the finish", { skip: skipWithoutStock("POD.INI") }, async () => {
  const { buildCatalog } = await import("../src/worker/catalog.js");
  const vfs = stockVfs();
  const { tracks } = await buildCatalog(vfs);
  const t = tracks.find((x) => x.file === "TPARK.SIT");
  assert.equal(t.defaultLaps, 3);
  const build = await buildTrackRender(vfs, t.path);
  // The player's truck drives itself here, as the autopilot would; the others are CPU trucks.
  const trucks = build.sim.grid.map((g, i) => ({ truck: build.truckModels[g.file], start: { pos: g.pos, heading: g.heading }, autopilot: i > 0 }));
  const session = createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    ra0: build.sim.ra0.buffer, ra1: build.sim.ra1.buffer, boxes: build.sim.boxes, ramps: build.sim.ramps,
    course: build.sim.course, sonicTrack: build.sim.sonicTrack, waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
    trucks, race: { checkpoints: build.sim.checkpoints, laps: 1 },
  });
  const view = session.raceView();
  assert.equal(view.started, false);
  assert.ok(Math.abs(view.countdown - 3) < 1e-9);
  assert.equal(session.trucks[0].autopilot, false);
  // Mark the player's truck finished: the next step hands it to the autopilot.
  session.race.trucks[0].finished = true;
  session.step({});
  assert.equal(session.trucks[0].autopilot, true);
  const done = session.finishRace();
  assert.ok(done.over, "nobody finished");
  assert.ok(done.trucks.every((x) => x.finished), `${done.trucks.filter((x) => !x.finished).length} still racing after the fast simulation`);
  assert.deepEqual(done.trucks.map((x) => x.place).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("the countdown: every truck sits in Park, so the player's held throttle moves nobody; at the start all go into gear (6.1)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const vfs = stockVfs();
  const build = await buildTrackRender(vfs, "WORLD\\TPARK.SIT");
  const trucks = build.sim.grid.map((g, i) => ({ truck: build.truckModels[g.file], start: { pos: g.pos, heading: g.heading }, autopilot: i > 0 }));
  const session = createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    ra0: build.sim.ra0.buffer, ra1: build.sim.ra1.buffer, boxes: build.sim.boxes, ramps: build.sim.ramps,
    course: build.sim.course, sonicTrack: build.sim.sonicTrack, waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
    trucks, race: { checkpoints: build.sim.checkpoints, laps: 1 },
  });
  const start = session.trucks.map((t) => [...t.state.pos]);
  const moved = () => Math.max(...session.trucks.map((t, k) => Math.hypot(t.state.pos[0] - start[k][0], t.state.pos[2] - start[k][2])));
  while (!session.raceView().started) session.step({ accelerate: true });
  assert.ok(moved() < 0.5, `moved ${moved()} ft before the start`);
  // In first, or already shifted up from it: the player's revved engine is past the upshift rpm.
  assert.ok(session.trucks.every((t) => t.state.controls.gear >= GEAR_FIRST), session.trucks.map((t) => t.state.controls.gear).join());
  for (let i = 0; i < 120; i++) session.step({ accelerate: true });
  assert.ok(Math.hypot(session.trucks[0].state.pos[0] - start[0][0], session.trucks[0].state.pos[2] - start[0][2]) > 5, "the player goes after the start");
});

test("the countdown: no truck is reset or lifted from its grid slot on any difficulty (14.9)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const vfs = stockVfs();
  const { buildCatalog } = await import("../src/worker/catalog.js");
  const { tracks } = await buildCatalog(vfs);
  const build = await buildTrackRender(vfs, tracks.find((x) => x.file === "TPARK.SIT").path);
  for (const difficulty of [0, 1, 2]) {
    const trucks = build.sim.grid.map((g, i) => ({ truck: build.truckModels[g.file], start: { pos: g.pos, heading: g.heading }, autopilot: i > 0 }));
    const session = createSession({
      heights: build.heights.slice().buffer, clr: build.sim.clr.slice().buffer, textureValues: build.sim.textureValues.slice().buffer,
      ra0: build.sim.ra0?.slice().buffer ?? null, ra1: build.sim.ra1?.slice().buffer ?? null, boxes: build.sim.boxes, ramps: build.sim.ramps,
      course: build.sim.course, sonicTrack: build.sim.sonicTrack, waterLevelFt: build.waterLevelFt, weather: 0, difficulty,
      trucks, race: { checkpoints: build.sim.checkpoints, laps: 1 },
    });
    for (let i = 0; i < 2.9 / STEP; i++) session.step({});
    session.race.trucks.forEach((rt, i) => {
      const g = build.sim.grid[i].pos;
      assert.ok(Math.hypot(rt.s.pos[0] - g[0], rt.s.pos[2] - g[2]) < 1 && rt.s.heliTimer === 0, `difficulty ${difficulty}, truck ${i}`);
    });
  }
});

function raceSession(build, { laps, mode, difficulty = 1, playerAutopilot = true }) {
  const trucks = build.sim.grid.map((g, i) => ({ truck: build.truckModels[g.file], start: { pos: g.pos, heading: g.heading }, autopilot: playerAutopilot || i > 0 }));
  return createSession({
    heights: build.heights.slice().buffer, clr: build.sim.clr.slice().buffer, textureValues: build.sim.textureValues.slice().buffer,
    ra0: build.sim.ra0?.slice().buffer ?? null, ra1: build.sim.ra1?.slice().buffer ?? null, boxes: build.sim.boxes, ramps: build.sim.ramps,
    course: build.sim.course, sonicTrack: build.sim.sonicTrack, waterLevelFt: build.waterLevelFt, weather: 0, difficulty,
    trucks, race: { checkpoints: build.sim.checkpoints, laps, mode },
  });
}

test("Summit Rumble: a 1 minute round ends after its minute, scores and places by score (6.3)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const { buildCatalog } = await import("../src/worker/catalog.js");
  const vfs = stockVfs();
  const { tracks } = await buildCatalog(vfs);
  for (const t of tracks.filter((x) => x.raceType === "summit")) {
    assert.equal(t.defaultLaps, 5, t.name);
    const build = await buildTrackRender(vfs, t.path);
    assert.equal(build.sim.checkpoints.length >= 2, true, `${t.name}: zone and summit`);
    const session = raceSession(build, { laps: 1, mode: "summit" });
    let i = 0;
    while (!session.race.over && i < 80 / STEP) { session.step({}); i++; }
    assert.ok(session.race.over, `${t.name}: the round never ended`);
    // 3 s countdown, then 60 s.
    assert.ok(Math.abs(session.race.clock - 63) < 0.1, `${t.name}: ended at ${session.race.clock}`);
    const view = session.raceView();
    assert.ok(view.summit && view.summit.left === 0, t.name);
    assert.ok(view.trucks.every((x) => Number.isFinite(x.score)), t.name);
    assert.deepEqual(view.trucks.map((x) => x.place).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8], t.name);
    const best = view.trucks.find((x) => x.place === 1);
    assert.ok(view.trucks.every((x) => x.score <= best.score), t.name);
    console.log(t.name, view.trucks.map((x) => x.score).join(" "));
  }
});

test("Rally: CPU trucks run the stock Rally tracks' one lap (14.24)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const { buildCatalog } = await import("../src/worker/catalog.js");
  const vfs = stockVfs();
  const { tracks } = await buildCatalog(vfs);
  for (const t of tracks.filter((x) => x.raceType === "rally")) {
    assert.equal(t.defaultLaps, 1, t.name);
    const build = await buildTrackRender(vfs, t.path);
    const session = raceSession(build, { laps: 1, mode: "circuit" });
    const race = session.race;
    let i = 0;
    while (!race.over && i < 900 / STEP) { session.step({}); i++; }
    const done = race.trucks.filter((x) => x.laps >= 1).length;
    console.log(`${t.name}: ${done} of 8 finished, over ${race.over}, ${race.clock.toFixed(0)} s`);
    assert.ok(race.over, `${t.name}: nobody finished in 900 s`);
    assert.ok(race.trucks.every((x) => [...x.s.pos].every(Number.isFinite)), t.name);
  }
});

test("the Garage setup reaches the player's truck: suspension, transfer gear and tire cut (8.5)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const vfs = stockVfs();
  const { buildCatalog } = await import("../src/worker/catalog.js");
  const { tracks } = await buildCatalog(vfs);
  const build = await buildTrackRender(vfs, tracks.find((x) => x.file === "TPARK.SIT").path);
  const g = build.sim.grid[0];
  const params = (setup) => createSession({
    heights: build.heights.slice().buffer, clr: build.sim.clr.slice().buffer, textureValues: build.sim.textureValues.slice().buffer,
    ra0: build.sim.ra0?.slice().buffer ?? null, ra1: build.sim.ra1?.slice().buffer ?? null, boxes: [], ramps: [], course: [],
    waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
    trucks: [{ truck: build.truckModels[g.file], start: { pos: g.pos, heading: g.heading }, setup }],
  }).params;
  const soft = params({ suspension: 0 }), hard = params({ suspension: 2, transferSetting: 1000, tireCut: 2 });
  assert.ok(hard.spring[0] > soft.spring[0] * 1.9, "hard springs are about twice soft");
  assert.equal(hard.transferRatio, 1.4);
  assert.equal(hard.tireCut, 2);
  assert.equal(params({}).transferRatio, 1.185);
});

test("GOLD mode: a reversed course sends the CPU trucks the other way, Ctrl+T cycles the player's autopilot, slew freezes the race (exe analysis 15)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const { buildCatalog } = await import("../src/worker/catalog.js");
  const vfs = stockVfs();
  const { tracks } = await buildCatalog(vfs);
  const build = await buildTrackRender(vfs, tracks.find((x) => x.file === "TPARK.SIT").path);
  const run = (reverse) => {
    const session = raceSession(build, { laps: 3, mode: "circuit", playerAutopilot: false });
    if (reverse) assert.equal(session.command("reverse"), true);
    const start = [...session.race.trucks[3].s.pos];
    for (let i = 0; i < 12 / STEP; i++) session.step({});
    const p = session.race.trucks[3].s.pos;
    return [p[0] - start[0], p[2] - start[2]];
  };
  const forward = run(false), back = run(true);
  assert.ok(forward[0] * back[0] + forward[1] * back[1] < 0, `forward ${forward}, reversed ${back}`);

  const session = raceSession(build, { laps: 3, mode: "circuit", playerAutopilot: false });
  assert.equal(session.command("autopilot"), 1);
  assert.equal(session.command("autopilot"), 2);
  assert.equal(session.race.trucks[0].player, false, "full autopilot: not the human");
  assert.equal(session.command("autopilot"), 0);
  assert.equal(session.race.trucks[0].player, true);
  assert.equal(session.command("slew"), true);
  const clock = session.race.clock;
  const before = [...session.state.pos];
  session.step({ slew: { forward: 1, right: 0, up: 1, yaw: 0, roll: 0, pitch: 0, fast: false } });
  assert.equal(session.race.clock, clock, "the race stands still in slew mode");
  assert.ok(session.state.pos[1] > before[1], "the truck rises");
  // Slew mode moves the truck the camera is on (the Camera key's choice), not the player's (exe analysis 15).
  const mine = [...session.state.pos], theirs = [...session.race.trucks[3].s.pos];
  session.step({ slew: { forward: 0, right: 0, up: 1, yaw: 0, roll: 0, pitch: 0, fast: false, truck: 3 } });
  assert.deepEqual([...session.state.pos], mine, "the player's truck stays");
  assert.ok(session.race.trucks[3].s.pos[1] > theirs[1], "the watched truck rises");
  assert.throws(() => session.command("nope"), /Unknown/);
});

test("weather: rain and snow lower the grip as they come, in the session at once (A 2.3)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const { buildCatalog } = await import("../src/worker/catalog.js");
  const vfs = stockVfs();
  const { tracks } = await buildCatalog(vfs);
  const build = await buildTrackRender(vfs, tracks.find((x) => x.file === "TPARK.SIT").path);
  const session = raceSession(build, { laps: 1, mode: "circuit", playerAutopilot: false });
  const mu = () => session.race.trucks[0].s.tires[0].mu;
  for (let i = 0; i < 30; i++) session.step({});
  const dry = mu();
  assert.ok(dry > 0);
  assert.equal(session.command("weather", 4), 4);
  for (let i = 0; i < 30; i++) session.step({});
  assert.ok(Math.abs(mu() / dry - 0.8) < 0.02, `rain ${mu() / dry}`);
  session.command("weather", 5);
  for (let i = 0; i < 30; i++) session.step({});
  assert.ok(Math.abs(mu() / dry - 0.6) < 0.02, `snow ${mu() / dry}`);
});

test("hull contacts are reported as crash damage: zones 1 to 12 with their steps and the impact force", { skip: skipWithoutStock("POD.INI") }, async () => {
  const build = await buildTrackRender(stockVfs(), "WORLD\\TPARK.SIT");
  const truck = build.truckModels[build.sim.start.file];
  const session = createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    ra0: build.sim.ra0?.buffer ?? null, ra1: build.sim.ra1?.buffer ?? null, boxes: build.sim.boxes, ramps: build.sim.ramps,
    waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1,
    truck: { anchors: truck.anchors, scrapePoints: truck.scrapePoints },
    start: { pos: build.sim.start.pos, heading: build.sim.start.heading },
  });
  let steps = 0, strongest = 0;
  const zones = new Set();
  for (let t = 0.25; t < 240; t += 1 / 60) {
    const r = session.advance(t, { accelerate: true, left: Math.sin(t * 1.3) > 0.1, right: Math.sin(t * 1.3) < -0.1 });
    for (const d of r.poses[0].damage) { zones.add(d.zone); steps += d.steps; strongest = Math.max(strongest, d.force); }
  }
  assert.ok(steps > 0, "a rough drive scrapes the hull");
  assert.ok([...zones].every((z) => z >= 1 && z <= 12));
  assert.ok(strongest > 0);
});

test("ISLAND on Professional: every CPU truck gets past the corner built on its straight's line (0x486630, 14.24)", {
  skip: skipWithoutStock("POD.INI") || (existsSync(MTM1_GAME_POD) ? false : `no Monster Truck Madness 1 GAME.POD at ${MTM1_GAME_POD}`),
}, async () => {
  const bytes = new Uint8Array(readFileSync(MTM1_GAME_POD));
  const vfs = createVfs([{ name: "GAME.POD", family: "MTM", game: "MTM1", archive: parsePod(bytes), readEntry: async (entry) => readPodEntry(bytes, entry) }, ...stockVfs().allMounts]);
  const build = await buildTrackRender(vfs, "WORLD\\ISLAND.SIT");
  assert.ok(build.sim.proCourse, "ISLAND has a Professional course");
  const trucks = build.sim.grid.map((g) => ({ truck: build.truckModels[g.file], start: { pos: g.pos, heading: g.heading }, autopilot: true }));
  const session = createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    ra0: build.sim.ra0.buffer, ra1: build.sim.ra1.buffer, boxes: build.sim.boxes, ramps: build.sim.ramps,
    course: build.sim.proCourse, sonicTrack: build.sim.sonicTrack, waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 2,
    trucks, race: { checkpoints: build.sim.checkpoints, laps: 1 },
  });
  // The corner after the Professional course's second straight (index 5) can never be left by its end line.
  for (let i = 0; i < 90 / STEP; i++) session.step({});
  const behind = session.race.trucks.filter((t) => t.s.ap.segmentsPassed <= 6).length;
  assert.ok(behind <= 1, `${behind} trucks still at the start's corners after 90 s`);
  for (const t of session.race.trucks) assert.ok(!(t.s.pos[0] < 200 && t.s.pos[2] > 3900 && t.s.pos[2] < 4400), `a truck ran off to the border at ${t.s.pos.map(Math.round)}`);
});

test("a stall drops the wall time past the catch-up cap instead of fast-forwarding", () => {
  // In step: the origin stays put.
  assert.equal(catchUpOrigin(1000, 3000, 2), 1000);
  // A 2 s hitch with the simulation at 2 s: the next tick is at most MAX_CATCH_UP ahead of it.
  const origin = catchUpOrigin(1000, 5000, 2);
  assert.ok(Math.abs((5000 - origin) / 1000 - 2 - MAX_CATCH_UP) < 1e-9);
});

test("the kept ground boxes are the boxes OpenPhotex makes, one object a cell", async () => {
  const { createGroundBoxCache } = await import("../src/worker/sim-worker.js");
  const S = await import("../src/vendor/openphotex/sim/mtm2/index.js");
  // Heights that differ in a band of cells, the map's edge among them.
  const ra0 = new Uint8Array(65536), ra1 = new Uint8Array(65536);
  for (let i = 0; i < 65536; i++) if ((i % 256) < 3 || (i % 256) > 250 || (i >> 8) % 7 === 0) { ra0[i] = i % 5; ra1[i] = ra0[i] + 1 + (i % 3); }
  for (const stepFt of [2, 1.5]) {
    const cache = createGroundBoxCache(ra0, ra1, stepFt);
    for (const [x, z] of [[10, 10], [8190, 4000], [-5, 8200], [4096.5, 31.9], [16384 + 40, -8192 + 70], [10, 10]]) {
      const fresh = S.groundBoxesAround(ra0, ra1, x, z, [], stepFt);
      const kept = cache.around(x, z, []);
      assert.equal(kept.length, fresh.length);
      kept.forEach((box, k) => {
        for (const field of ["pos", "half", "matrix", "points", "normals", "depths", "radius", "mass", "dynamic"]) {
          assert.deepEqual(box[field], fresh[k][field], `${field} at ${x}, ${z}`);
        }
      });
      assert.deepEqual(cache.around(x, z, []), kept, "the same objects the next step");
      kept.forEach((box, k) => assert.equal(cache.around(x, z, [])[k], box));
    }
  }
});

test("Leave and watch: the player's truck races on under the full autopilot, and Ctrl+T cannot take it back", { skip: skipWithoutStock("POD.INI") }, async () => {
  const { buildCatalog } = await import("../src/worker/catalog.js");
  const vfs = stockVfs();
  const { tracks } = await buildCatalog(vfs);
  const build = await buildTrackRender(vfs, tracks.find((x) => x.file === "TPARK.SIT").path);
  const session = raceSession(build, { laps: 3, mode: "circuit", playerAutopilot: false });
  session.step({ modeAction: "leave" });
  assert.equal(session.race.trucks[0].player, false, "the autopilot drives");
  assert.equal(session.command("autopilot"), 2, "and keeps driving");
  assert.equal(session.race.trucks[0].player, false);
});

test("a saved race comes back as it was: each truck where it was, as fast, with its laps and times (MONSTER_EXE_ANALYSIS.md 16)", { skip: skipWithoutStock("POD.INI") }, async () => {
  const { buildCatalog } = await import("../src/worker/catalog.js");
  const vfs = stockVfs();
  const { tracks } = await buildCatalog(vfs);
  const build = await buildTrackRender(vfs, tracks.find((x) => x.file === "TPARK.SIT").path);
  const first = raceSession(build, { laps: 3, mode: "circuit", playerAutopilot: true });
  for (let i = 0; i < 8 / STEP; i++) first.step({});
  first.race.trucks[1].laps = 1;
  first.race.trucks[1].lapTimes = [61.5];
  const saved = first.command("savedRace");
  assert.ok(saved.clock > 3, "after GO");
  const second = raceSession(build, { laps: 3, mode: "circuit", playerAutopilot: true });
  assert.equal(second.command("restoreRace", saved), true);
  assert.equal(second.race.clock, saved.clock);
  assert.deepEqual([...second.race.trucks[2].s.pos], saved.trucks[2].pos);
  assert.deepEqual([...second.race.trucks[2].s.bvel], saved.trucks[2].bvel);
  assert.equal(second.race.trucks[1].laps, 1);
  assert.equal(second.race.trucks[1].raceTime, 61.5);
  assert.equal(second.race.trucks[2].s.controls.gear, saved.trucks[2].gear);
  // And it races on from there.
  second.step({});
  assert.ok(second.race.clock > saved.clock);
});

test("a shift press is kept through a tick with no step and taken by one step only", { skip: skipWithoutStock("POD.INI") }, async () => {
  const build = await buildTrackRender(stockVfs(), "WORLD\\TPARK.SIT");
  const truck = build.truckModels[build.sim.start.file];
  const session = createSession({
    heights: build.heights.buffer, clr: build.sim.clr.buffer, textureValues: build.sim.textureValues.buffer,
    waterLevelFt: build.waterLevelFt, weather: 0, difficulty: 1, autoShift: false,
    truck: { anchors: truck.anchors, scrapePoints: truck.scrapePoints },
    start: { pos: build.sim.start.pos, heading: build.sim.start.heading },
  });
  let r;
  for (let t = 0.25; t < 2; t += 0.25) r = session.advance(t, {});
  const gear = session.state.controls.gear;
  // A tick shorter than a step runs none: the press waits.
  r = session.advance(r.time + STEP / 2, { shiftUp: true });
  assert.equal(r.steps, 0);
  assert.equal(session.state.controls.gear, gear);
  // The next tick runs three steps: one shift.
  r = session.advance(r.time + 3 * STEP, {});
  assert.ok(r.steps >= 2);
  assert.equal(session.state.controls.gear, gear + 1);
});

test("a throttled multiplayer tab advances the clock and coasts between one-second ticks", () => {
  const session = createSession({
    heights: new Uint8Array(65536).fill(50).buffer, weather: 0, difficulty: 1, boxes: [], ramps: [], course: [],
    trucks: [{ truck: {}, start: { pos: [100, 106, 100], heading: 0 }, autopilot: false }],
  });
  for (let i = 1; i <= 120; i++) session.advance(i / 30, { accelerate: true });
  const before = session.state.pos[2];
  const origin = catchUpOrigin(0, 5000, session.now(), true);
  assert.equal(origin, 0);
  session.advance((5000 - origin) / 1000, {}, 5, true);
  assert.ok(5 - session.now() <= STEP);
  assert.ok(session.state.pos[2] > before);
  assert.ok(catchUpOrigin(0, 60000, session.now(), true) > 0, "a suspended page still has a catch-up limit");
});
