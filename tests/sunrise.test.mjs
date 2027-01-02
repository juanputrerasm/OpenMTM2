// Sunrise (game/weather.js), from OpenMetalCrush PR #66: a time of day of the picture alone.
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, migrateSettings } from "../src/app/settings.js";
import { fogVolume, precipitationOf } from "../src/game/atmosphere.js";
import { lightRig, morningSun, skyShade, sunDirection } from "../src/game/lighting.js";
import { beamAir, weatherLamps } from "../src/game/truck-lights.js";
import { createLobby } from "../src/game/vr/lobby.js";
import {
  SKY_COUNT, WEATHER_CODES, artWeather, darkOf, isSunrise, isWeather, nextWeather, plainWeather, raceTimeOfDay, sceneWeather, timeOf, timeOfDayFor,
  weatherLook, weatherName,
} from "../src/game/weather.js";

const skies = Array.from({ length: SKY_COUNT }, (_, sky) => sky);
const DAY_AND_DUSK = 1 | (1 << 6);

test("Sunrise needs a track with both Day and Dusk, and a race of the player's own", () => {
  assert.equal(timeOfDayFor("sunrise", DAY_AND_DUSK), "sunrise");
  assert.equal(timeOfDayFor("sunrise", null), "sunrise");
  for (const mask of [1, 1 << 6, 1 | (1 << 7), 144]) assert.equal(timeOfDayFor("sunrise", mask), "day", `mask ${mask}`);
  for (const other of ["day", undefined, null, 1]) assert.equal(timeOfDayFor(other, null), "day");
  assert.equal(raceTimeOfDay("sunrise", null), "sunrise");
  for (const kind of ["net", "demo", "tournament", "drag", "locked"]) assert.equal(raceTimeOfDay("sunrise", null, { [kind]: true }), "day", kind);
});

test("the scene's numbers are none of the weathers, and give back the weather they came from", () => {
  for (const sky of skies) {
    const scene = sceneWeather("sunrise", sky);
    assert.ok(isSunrise(scene) && !isWeather(scene));
    assert.deepEqual([plainWeather(scene), timeOf(scene), darkOf(scene), artWeather(scene)], [sky, 1, 6, 6]);
    assert.equal(sceneWeather("day", sky), sky);
  }
  for (let w = 0; w < WEATHER_CODES; w++) {
    assert.ok(!isSunrise(w));
    assert.equal(artWeather(w), w);
    if (w >= SKY_COUNT) assert.equal(sceneWeather("sunrise", w), w, "the dark stays dark");
  }
  assert.equal(weatherName(32), "Clear, Sunrise");
  assert.equal(weatherName(36, (s) => s.toUpperCase()), "RAIN, SUNRISE");
  assert.equal(nextWeather(0, null), 1);
  assert.equal(weatherLook(31), undefined);
  assert.equal(weatherLook(38), undefined);
});

test("a weather at Sunrise keeps its rain, its snow and its fog, in the morning's light, with the lamps lit", () => {
  for (const sky of skies) {
    const scene = sceneWeather("sunrise", sky), look = weatherLook(scene);
    assert.equal(precipitationOf(scene), precipitationOf(sky));
    assert.equal(!!fogVolume(scene), sky >= 2);
    assert.ok(look.headlights && weatherLamps(scene, look.headlights));
    assert.equal(look.light, weatherLook(sky).light * weatherLook(6).light);
    assert.ok(beamAir(scene) >= beamAir(sky));
    assert.equal(skyShade(scene), 1, "Dusk's art as it is painted");
  }
  assert.deepEqual(weatherLook(32).fogColor, weatherLook(6).fogColor);
  assert.deepEqual(weatherLook(34).fogColor, [106, 85, 79]);
});

test("its sun stands 7 degrees up, across from Dusk's, and paler", () => {
  for (const level of [[1, 1, -1], [0, 1, 0]]) {
    const dawn = morningSun(level), dusk = sunDirection(6, level);
    assert.ok(Math.abs((Math.asin(dawn[1]) * 180) / Math.PI - 7) < 1e-9);
    assert.ok(dawn[0] * dusk[0] + dawn[2] * dusk[2] < 0);
    assert.deepEqual(sunDirection(32, dawn).map((v) => v.toFixed(9)), dawn.map((v) => v.toFixed(9)), "turned once only");
  }
  assert.deepEqual(lightRig(32, { toSun: morningSun([1, 1, 0]) }).sun.color, [1, 0.69, 0.47]);
  assert.ok(lightRig(33, { toSun: morningSun([1, 1, 0]) }).sun.strength < lightRig(32, { toSun: morningSun([1, 1, 0]) }).sun.strength);
});

test("the choice is kept apart from the weather, off by default", () => {
  assert.equal(DEFAULT_SETTINGS.timeOfDay, "day");
  const kept = migrateSettings(JSON.parse(JSON.stringify({ ...DEFAULT_SETTINGS, timeOfDay: "sunrise", weather: 4 })));
  assert.deepEqual([kept.timeOfDay, kept.weather], ["sunrise", 4]);
});

test("the headset's lobby shows it and starts it, until another weather is chosen there", () => {
  let started = null;
  const menu = createLobby({
    tracks: [{ name: "T", file: "T.SIT", path: "WORLD\\T.SIT", raceType: "circuit", defaultLaps: 3, weatherMask: null }], trucks: [{ name: "A", file: "A.TRK" }, { name: "B", file: "B.TRK" }],
    choices: { weather: 0, timeOfDay: "sunrise" }, onStart: (chosen) => { started = chosen; },
  });
  const item = (label) => menu.items.find((i) => i.label === label);
  assert.equal(item("Weather").value(), "Clear, Sunrise");
  item("Start race").action();
  assert.deepEqual([started.weather, started.timeOfDay], [0, "sunrise"]);
  item("Weather").change(1);
  assert.equal(item("Weather").value(), "Cloudy");
  item("Start race").action();
  assert.equal(started.timeOfDay, "day");
});
