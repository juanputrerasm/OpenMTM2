// Wet and dirty trucks (game/truck-grime.js), OpenMetalCrush's omc-rules `truck_grime` and its tests brought over.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MUD_TONE, SNOW_TONE, SNOW_WET, muck, start, step, tireKinds } from "../src/game/truck-grime.js";

const RAIN = 4, SNOW = 5;
const CEMENT = 1, MUD = 4, SAND = 5, ICE = 8, SNOW_GROUND = 9;

/** `secs` seconds at 60 frames a second. */
function run(g, input, secs) {
  for (let i = 0; i < Math.trunc(secs * 60); i++) g = step(g, input, 1 / 60);
  return g;
}

const on = (kind, weather, speed) => ({ weather, inWater: false, speedFtS: speed, tires: [[true, kind], [true, kind], [true, kind], [true, kind]] });

test("mud cakes the wheels before the body", () => {
  const g = run(start(0), on(MUD, 0, 44), 4);
  assert.ok(g.wheels > 0.4, JSON.stringify(g));
  assert.ok(g.body > 0.12 && g.body < g.wheels, JSON.stringify(g));
  assert.deepEqual(g.tone, [...MUD_TONE]);
});

test("a standing truck and a road in the dry take nothing", () => {
  assert.deepEqual(run(start(0), on(MUD, 0, 0), 5), start(0));
  assert.deepEqual(run(start(0), on(CEMENT, 0, 60), 5), start(0));
  assert.equal(muck(CEMENT, 0), null);
  assert.equal(muck(ICE, SNOW), null);
});

test("dry dirt lays a pale film that the rain rinses off", () => {
  const g = run(start(0), on(2, 0, 44), 20);
  assert.ok(g.wheels > 0.18 && g.body > 0.06, JSON.stringify(g));
  const long = run(g, on(2, 0, 88), 300);
  assert.ok(long.wheels <= 0.55 && long.body <= 0.31, `a dust film never hides the truck: ${JSON.stringify(long)}`);
  assert.ok(g.tone[0] > 0.4, JSON.stringify(g));
  const rinsed = run(g, on(CEMENT, RAIN, 44), 120);
  assert.ok(rinsed.wheels < g.wheels * 0.5 && rinsed.wheels < 0.12, JSON.stringify(rinsed));
  assert.ok(rinsed.wet > 0.99);
});

test("dirt in the rain is mud and snow packs white", () => {
  assert.ok(muck(2, RAIN).wheels > muck(2, 0).wheels * 3);
  assert.deepEqual(muck(2, SNOW).tone, SNOW_TONE);
  assert.deepEqual(muck(SNOW_GROUND, 0).tone, SNOW_TONE);
});

test("deep water washes the wheels at once and wets the truck", () => {
  const muddy = run(start(0), on(MUD, 0, 44), 5);
  const washed = run(muddy, { ...on(MUD, 0, 20), inWater: true }, 3);
  assert.ok(washed.wheels < muddy.wheels * 0.2, JSON.stringify(washed));
  assert.ok(washed.body > washed.wheels && washed.body < muddy.body);
  assert.equal(washed.wet, 1);
});

test("a wet truck dries out of the rain and stays damp in the snow", () => {
  assert.equal(start(RAIN).wet, 1);
  // Evenly, in fifteen seconds (OpenMetalCrush truck_grime.rs).
  const half = run(start(RAIN), on(CEMENT, 0, 30), 7.5), dry = run(start(RAIN), on(CEMENT, 0, 30), 15.1);
  assert.ok(Math.abs(half.wet - 0.5) < 0.01, JSON.stringify(half));
  assert.equal(dry.wet, 0);
  const snow = run(start(0), on(CEMENT, SNOW, 30), 30);
  assert.ok(Math.abs(snow.wet - SNOW_WET) < 0.01, JSON.stringify(snow));
});

test("the cover takes the colour of what is added", () => {
  const dusty = run(start(0), on(SAND, 0, 44), 10);
  const muddy = run(dusty, on(MUD, 0, 44), 10);
  assert.ok(muddy.tone[0] < dusty.tone[0] - 0.2, `${JSON.stringify(dusty)} ${JSON.stringify(muddy)}`);
  assert.deepEqual(tireKinds([[true, 412], [false, 200], [true, -1], [true, 905]]), [[true, 4], [false, 2], [false, -1], [true, 9]]);
});

test("the race steps each truck's grime from its tires and draws it, clean in replays and with the setting off", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const race = read("../src/ui/screens/race.js");
  // From the next race: the setting read once, as the trucks are made.
  assert.match(race, /const grimeOn = context\.settings\.truckGrime !== false;/);
  assert.match(race, /createTruckObject\(model, model\.anchors, look, \{ richLamps, grime: grimeOn, scale: truckScale, lighting: context\.settings\.lighting \}\)/);
  assert.match(race, /tireKinds\(sound\.tires\.map\(\(t\) => \[t\.onGround, t\.surface\]\)\)/);
  // Replays draw clean trucks.
  assert.doesNotMatch(read("../src/ui/screens/replay.js"), /grime/);
  // One shader for every truck part whatever its grime: the parts differ by their uniforms only, so the headlights'
  // warm-up builds no more shaders than before.
  assert.match(read("../src/render/truck-grime.js"), /addShaderHook\(material, "truck-grime", /);
});
