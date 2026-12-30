import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SKY_COUNT, WEATHER_CODES, allowedPairs, darkOf, plainWeather, timeOf, weatherByName, weatherCode, weatherName, WEATHER_LOOK, WEATHER_NAMES, allowedWeathers, nextWeather, pickWeather, resolveWeather, weatherSkyStem } from "../src/game/weather.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("weather: a track's mask allows weather n with bit n", () => {
  assert.deepEqual(allowedWeathers(65535), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].slice(0, 16).filter((i) => i < WEATHER_NAMES.length));
  assert.deepEqual(allowedWeathers(144), [4, 7], "The Graveyard: rain and night");
  assert.deepEqual(allowedWeathers(1), [0], "Torture Pit: clear only");
  assert.deepEqual(allowedWeathers(0), [0]);
  assert.deepEqual(allowedWeathers(null).length, WEATHER_NAMES.length);
});

test("weather: a choice the track forbids falls back, random stays inside the mask, GOLD cycles through it", () => {
  assert.equal(resolveWeather(5, 144), 4);
  assert.equal(resolveWeather(7, 144), 7);
  assert.equal(pickWeather(144, () => 0.99), 7);
  assert.equal(pickWeather(144, () => 0), 4);
  assert.equal(resolveWeather("random", 1, () => 0.5), 0);
  assert.equal(nextWeather(4, 144), 7);
  assert.equal(nextWeather(7, 144), 4);
  assert.equal(nextWeather(0, 65535), 1);
  assert.equal(nextWeather(8, 65535), 0);
});

test("weather: fog from the code, and a look for every weather", () => {
  assert.equal(WEATHER_LOOK.length, WEATHER_CODES);
  // viewRange 16, k 10/16, 4/16 and 1, 8192 / 256 per unit: 320, 128 and 512 ft.
  assert.deepEqual([2, 3, 5].map((w) => WEATHER_LOOK[w].fogEndFt), [320, 128, 512]);
  assert.deepEqual(WEATHER_LOOK[4].fogColor, [72, 74, 72]);
  assert.deepEqual([6, 7, 8].map((w) => WEATHER_LOOK[w].fogColor.join()), ["0,0,0", "0,0,0", "0,0,0"]);
  assert.deepEqual([6, 7, 8].map((w) => WEATHER_LOOK[w].headlights), [true, true, true]);
  assert.equal(weatherSkyStem(4, "SKY1"), "CCLOUDS");
  assert.equal(weatherSkyStem(0, "SKY1"), "SKY1");
});

test("weather: the game's sprites stop at the ground, the cover and the water, like the fields", () => {
  const weather = read("../src/render/weather-scene.js");
  assert.match(weather, /const floorAt = env\.groundTexture\?\.floorAt \?\? null;/);
  assert.match(weather, /if \(floorAt && py < floorAt\(px, -pz, floorFt\)\) continue;/);
  assert.match(weather, /fall\(rain, RAIN_COUNT, dt, 70, 12, true, floorFt\)/);
  assert.match(weather, /fall\(snow, SNOW_COUNT, dt, 9, 2, false, floorFt\)/);
  assert.match(read("../src/render/ground-textures.js"), /floorAt: \(x, z, floorFt = null\) => fallFloorAt\(heights, tops, x, z, floorFt, side, coverSide\)/);
  for (const screen of ["race", "replay", "fly-by"]) assert.match(read(`../src/ui/screens/${screen}.js`), /groundTexture: scenery\.groundTexture/, screen);
});

test("a weather and a time of day apart: one number each way", () => {
  const seen = new Set();
  for (let sky = 0; sky < SKY_COUNT; sky++) for (let time = 0; time < 4; time++) {
    const code = weatherCode(sky, time);
    seen.add(code);
    assert.deepEqual([plainWeather(code), timeOf(code), darkOf(code)], [sky, time, time ? 5 + time : 0]);
  }
  assert.deepEqual([...seen].sort((a, b) => a - b), Array.from({ length: WEATHER_CODES }, (_, i) => i));
  assert.equal(weatherCode(0, 2), 7, "Night under a clear sky is the game's own Night");
});

test("a weather at a time of day: rain in the dark, by name, and only where the track has both", () => {
  const code = weatherCode(4, 2);
  assert.equal(WEATHER_LOOK[code].precipitation, "rain");
  assert.ok(WEATHER_LOOK[code].headlights && WEATHER_LOOK[code].light < WEATHER_LOOK[7].light);
  assert.equal(weatherName(code), "Rain, Night");
  assert.equal(weatherByName("rain night"), code);
  assert.equal(weatherByName("dense fog pitch black"), weatherCode(3, 3));
  assert.equal(weatherByName("pitch black"), 8);
  assert.equal(weatherByName("hail"), -1);
  const both = (1 << 0) | (1 << 4) | (1 << 7);
  assert.deepEqual(allowedPairs(both), { skies: [0, 4], times: [0, 2] });
  assert.equal(resolveWeather(code, both), code);
  assert.equal(resolveWeather(code, (1 << 0) | (1 << 4)), 4);
  assert.equal(resolveWeather(code, (1 << 0) | (1 << 7)), 7);
});
