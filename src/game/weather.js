/*
  Weather (MONSTER_EXE_ANALYSIS.md section 13). A track's weather mask allows weather n with
  bit n; the game draws a random one from the allowed set when asked to. What each weather
  does to the picture is in WEATHER_LOOK: the fog colours and distances are from the code
  (0x5753b0, 0x5745e0, 0x503210); the brightness, precipitation and light levels are the
  port's approximation of what the software renderer's fog tables did. Pure, so it runs under
  Node.
*/
import { msg } from "./strings.js";

export const WEATHER_NAMES = Object.freeze([
  msg("Clear"), msg("Cloudy"), msg("Foggy"), msg("Dense Fog"), msg("Rain"), msg("Snow"), msg("Dusk"), msg("Night"), msg("Pitch Black"),
]);
export const WEATHER_COUNT = WEATHER_NAMES.length;

/*
  Weather and time of day apart (Community Patch 4 beta 0.56, docs/CP4_056_FEATURES.md 4.1). The game has one number for
  both: 0 to 5 the weathers by day, 6 to 8 Dusk, Night and Pitch Black with a clear sky. The port keeps one number too, so
  that settings, saved races, replays and rooms stay as they are, and gives the pairs the game does not have the numbers
  9 to 23: a weather 1 to 5 at a time 1 to 3. `plainWeather` is a number's weather, `timeOf` its time, `darkOf` the time as the
  game's own number (6, 7, 8, or 0 by day).

  What each half decides, as in CP4: the weather the rain and the snow, what lies on the ground, the grip and the sounds;
  the time the light, the lamps and the backdrop. The fog is the weather's, as dark as the time.
*/
/** The times of day, by number. */
export const TIME_NAMES = Object.freeze([msg("Day"), msg("Dusk"), msg("Night"), msg("Pitch Black")]);
/** How many weathers there are apart from the time, and the first number of a pair. */
export const SKY_COUNT = 6, FIRST_PAIR = 9;
/** Every number: the game's nine and the fifteen pairs. */
export const WEATHER_CODES = FIRST_PAIR + (SKY_COUNT - 1) * 3;
/** The number of weather `sky` (0 to 5) at `time` (0 to 3). */
export const weatherCode = (sky, time) => (time === 0 ? sky : sky === 0 ? 5 + time : FIRST_PAIR + (sky - 1) * 3 + time - 1);

/*
  Sunrise (from OpenMetalCrush PR #66, by och-dx) is a time of day of the picture alone. The simulation, the sounds,
  replays, saved races and rooms keep the day's number, 0 to 5; the scene is drawn with that number's `sceneWeather`, 32 to
  37. It is not one of the weathers (`isWeather`), so that nothing stores or sends it. Its light, lamps and art are Dusk's
  (`timeOf`, `darkOf`), with the sun on the other side and its own colours (`MORNING`, game/lighting.js `morningSun`).
*/
/** The name of the time of day, and the scene's number of a clear one. */
export const SUNRISE_NAME = msg("Sunrise"), FIRST_SUNRISE = 32;
/** Whether a scene's number is one at Sunrise. */
export const isSunrise = (weather) => weather >= FIRST_SUNRISE && weather < FIRST_SUNRISE + SKY_COUNT;
/** The time of day (`settings.timeOfDay`, "day" or "sunrise") as a track allows it: Sunrise where it has both Day and Dusk. */
export function timeOfDayFor(timeOfDay, mask) {
  if (timeOfDay !== "sunrise") return "day";
  const { times } = allowedPairs(mask);
  return times.includes(0) && times.includes(1) ? "sunrise" : "day";
}
/** The time of day a race is drawn at: a day's for a network race, a demo, a tournament, a drag weekend and a mode with a weather of its own (`locked`). */
export const raceTimeOfDay = (timeOfDay, mask, { net = false, demo = false, tournament = false, drag = false, locked = false } = {}) =>
  (net || demo || tournament || drag || locked ? "day" : timeOfDayFor(timeOfDay, mask));
/** The number the scene is drawn with: at Sunrise a weather of the day has its own, and the dark ones stay as they are. */
export const sceneWeather = (timeOfDay, weather) => (timeOfDay === "sunrise" && weather >= 0 && weather < SKY_COUNT ? FIRST_SUNRISE + weather : weather);
/** The weather whose art a scene has (the sky, the cockpit's shade, the ground's baked light): Dusk's at Sunrise, which has none of its own. */
export const artWeather = (weather) => (isSunrise(weather) ? 6 : weather);

/** A number's weather apart from its time, 0 to 5. Dusk, Night and Pitch Black are clear. */
export const plainWeather = (weather) => (isSunrise(weather) ? weather - FIRST_SUNRISE : weather >= FIRST_PAIR ? Math.floor((weather - FIRST_PAIR) / 3) + 1 : weather > 5 ? 0 : weather);
/** A number's time of day, 0 to 3. */
export const timeOf = (weather) => (isSunrise(weather) ? 1 : weather >= FIRST_PAIR ? ((weather - FIRST_PAIR) % 3) + 1 : weather > 5 ? weather - 5 : 0);
/** A number's time as the game's own weather: 6 Dusk, 7 Night, 8 Pitch Black, or 0 by day. */
export const darkOf = (weather) => { const time = timeOf(weather); return time ? 5 + time : 0; };
/** Whether a number is one of the weathers. */
export const isWeather = (weather) => Number.isInteger(weather) && weather >= 0 && weather < WEATHER_CODES;

/**
 * Per weather:
 *  - `fogColor`: RGB 0..255 (code). `fogEndFt`: the fog's end distance in feet, or null for
 *    none. Foggy 320 ft, Dense Fog 128 ft and Snow 512 ft come from `viewRange * k * 8192 / 256`
 *    with k 10/16, 4/16 and 1; Rain, Dusk, Night and Pitch Black cut the view at 1024 ft
 *    (`0x503290`), which is softened here to a fade from `fogStartFt`.
 *  - `light`: the world's brightness, 1 is the daylight picture (it scales the ambient light);
 *    `sun`: the share of the sun's light that gets through.
 *  - `precipitation`: "rain", "snow" or null. `lightning`: rain only.
 *  - `noSky`: the sky is not drawn, only the fog colour (Foggy, Dense Fog, Snow, Pitch Black).
 *    `fogShade`: the fog drawn darker than the code's colour by this factor (Rain: the game's
 *    darkness tables dim it on screen).
 *  - `headlights`: the trucks' lamps are lit (Dusk, Night and Pitch Black).
 */
const LOOKS = [
  { fogColor: [140, 140, 140], fogEndFt: null, light: 1, sun: 1, precipitation: null, lightning: false, headlights: false },
  { fogColor: [140, 140, 140], fogEndFt: null, light: 0.85, sun: 0.55, precipitation: null, lightning: false, headlights: false },
  { fogColor: [140, 140, 140], fogStartFt: 0, fogEndFt: 320, light: 0.9, sun: 0.6, precipitation: null, lightning: false, headlights: false, noSky: true },
  { fogColor: [139, 139, 139], fogStartFt: 0, fogEndFt: 128, light: 0.85, sun: 0.5, precipitation: null, lightning: false, headlights: false, noSky: true },
  { fogColor: [72, 74, 72], fogShade: 0.6, fogStartFt: 300, fogEndFt: 1024, light: 0.5, sun: 0.3, precipitation: "rain", lightning: true, headlights: false },
  { fogColor: [192, 192, 192], fogStartFt: 0, fogEndFt: 512, light: 0.95, sun: 0.6, precipitation: "snow", lightning: false, headlights: false, noSky: true },
  { fogColor: [0, 0, 0], fogStartFt: 400, fogEndFt: 1024, light: 0.5, sun: 0.5, precipitation: null, lightning: false, headlights: true },
  { fogColor: [0, 0, 0], fogStartFt: 250, fogEndFt: 1024, light: 0.25, sun: 0.15, precipitation: null, lightning: false, headlights: true },
  { fogColor: [0, 0, 0], fogStartFt: 120, fogEndFt: 800, light: 0.015, sun: 0, precipitation: null, lightning: false, headlights: true, noSky: true },
];
/** A weather at a time of day: the weather's fog, rain and snow, in the time's light. */
function lookAt(weather) {
  const sky = LOOKS[plainWeather(weather)], dark = LOOKS[darkOf(weather)];
  // The nearer end of the two, and the start that goes with it.
  const near = sky.fogEndFt !== null && sky.fogEndFt <= dark.fogEndFt ? sky : dark;
  return {
    ...sky, fogStartFt: near.fogStartFt, fogEndFt: near.fogEndFt,
    fogColor: near === dark ? dark.fogColor : sky.fogColor.map((c) => Math.round(c * dark.light)),
    light: sky.light * dark.light, sun: sky.sun * dark.sun, headlights: true, noSky: !!(sky.noSky || dark.noSky),
  };
}
export const WEATHER_LOOK = Object.freeze(Array.from({ length: WEATHER_CODES }, (_, i) => Object.freeze(LOOKS[i] ?? lookAt(i))));
/** The weathers at Sunrise: Dusk's light, and a fog, rain or snow in the morning's warm grey. */
const MORNING = Object.freeze(Array.from({ length: SKY_COUNT }, (_, sky) => {
  const look = lookAt(FIRST_SUNRISE + sky), { fogColor, fogEndFt } = LOOKS[sky];
  return Object.freeze(fogEndFt === null ? look : { ...look, fogColor: fogColor.map((c, i) => Math.trunc(c * [0.76, 0.61, 0.57][i])) });
}));
/** What a weather or a scene at Sunrise does to the picture, or undefined for any other number. */
export const weatherLook = (weather) => (isSunrise(weather) ? MORNING[weather - FIRST_SUNRISE] : WEATHER_LOOK[weather]);

/** The weather's name, by the words `t` has for it: a pair is "Rain, Night". */
export const weatherName = (weather, t = (text) => text) => (isSunrise(weather) ? `${t(WEATHER_NAMES[plainWeather(weather)])}, ${t(SUNRISE_NAME)}` : weather >= FIRST_PAIR && isWeather(weather)
  ? `${t(WEATHER_NAMES[plainWeather(weather)])}, ${t(TIME_NAMES[timeOf(weather)])}` : t(WEATHER_NAMES[weather] ?? WEATHER_NAMES[0]));

/** The number a name stands for ("rain", "densefog", "rain night" or its number), or -1; a name may be cut short. */
export function weatherByName(text) {
  const words = String(text ?? "").toLowerCase().trim().split(/[\s,+]+/).filter(Boolean);
  if (words.length === 1 && /^\d+$/.test(words[0])) return isWeather(Number(words[0])) ? Number(words[0]) : -1;
  const plain = (names) => names.map((n) => n.toLowerCase().replace(/\s+/g, ""));
  const find = (names, word) => plain(names).findIndex((n) => n.startsWith(word));
  if (!words.length) return -1;
  const whole = find(WEATHER_NAMES, words.join(""));
  if (whole >= 0) return whole;
  for (let i = 1; i < words.length; i++) {
    const sky = find(WEATHER_NAMES.slice(0, SKY_COUNT), words.slice(0, i).join("")), time = find(TIME_NAMES, words.slice(i).join(""));
    if (sky >= 0 && time >= 0) return weatherCode(sky, time);
  }
  return -1;
}

/** The weathers a track's mask allows, in order; clear when the mask allows none. */
export function allowedWeathers(mask) {
  const m = Number.isInteger(mask) ? mask : 0xffff;
  const out = WEATHER_NAMES.map((_, i) => i).filter((i) => (m >> i) & 1);
  return out.length ? out : [0];
}

/** The weathers and the times of day a track allows apart, `{ skies, times }`: Day with any weather of the day's. */
export function allowedPairs(mask) {
  const list = allowedWeathers(mask), skies = list.filter((w) => w < SKY_COUNT), times = list.filter((w) => w >= SKY_COUNT).map(timeOf);
  // A track of the dark alone has its sky clear.
  return { skies: skies.length ? skies : [0], times: skies.length ? [0, ...times] : times };
}

/** Whether a track allows a number: a pair where it allows both its halves. */
export function weatherAllowed(weather, mask) {
  if (!isWeather(weather)) return false;
  if (weather < FIRST_PAIR) return allowedWeathers(mask).includes(weather);
  const { skies, times } = allowedPairs(mask);
  return skies.includes(plainWeather(weather)) && times.includes(timeOf(weather));
}

/** A random allowed weather (`useRandomWeather`), `random()` in [0, 1). */
export function pickWeather(mask, random = Math.random) {
  const list = allowedWeathers(mask);
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

/** The weather to use: the chosen one if the track allows it, else the first it allows. "random" draws. */
export function resolveWeather(choice, mask, random = Math.random) {
  if (choice === "random") return pickWeather(mask, random);
  const list = allowedWeathers(mask);
  if (weatherAllowed(choice, mask)) return choice;
  // Of a pair the track does not allow, the half it does.
  return choice >= FIRST_PAIR ? [plainWeather(choice), darkOf(choice)].find((w) => list.includes(w)) ?? list[0] : list[0];
}

/** The next allowed weather after `current` (GOLD mode's Ctrl+W), wrapping. */
export function nextWeather(current, mask) {
  const list = allowedWeathers(mask);
  return list[(Math.max(0, list.indexOf(current >= FIRST_PAIR ? plainWeather(current) : current)) + 1) % list.length];
}

/**
 * The sky art for a weather and the level's own sky stem (A section 13, 0x42b430). An overcast sky at a time of day keeps
 * its own art, drawn as dark as the time (game/lighting.js `skyShade`).
 */
export function weatherSkyStem(weather, levelStem) {
  return { 4: "CCLOUDS", 6: "DUSKSKY", 7: "NITESKY", 8: "NITESKY" }[weather >= FIRST_PAIR ? plainWeather(weather) : weather] ?? levelStem;
}

/** The water level's bob: the level moves by up to a quarter foot, sinusoidally, every 8 s (0x4f9... water update); frozen in Snow. */
export const WATER_BOB_FT = 0.25, WATER_BOB_SECONDS = 8;
export const waterOffsetFt = (time, weather) => (plainWeather(weather) === 5 ? 0 : WATER_BOB_FT * Math.sin((2 * Math.PI * time) / WATER_BOB_SECONDS));

/** The fog under water (0x4fb5a0): linear from the camera to 320 ft, in the weather's fog colour. Not in Snow, where the water is ice. */
export const UNDERWATER_FOG_FT = 320;
export const isUnderwater = (cameraYFt, waterLevelFt, weather) => plainWeather(weather) !== 5 && waterLevelFt !== null && waterLevelFt !== undefined && cameraYFt < waterLevelFt;

/**
 * The water surface (0x5043e0): eight `RIPPL` frames played 1 2 3 4 5 6 7 8 7 6 5 4 3 2 (14 steps),
 * one step every 16384 / 65536 = a quarter second, held still in Snow. It is drawn translucent by
 * weather: 0xc000 / 65536 in the clear, 0x8000 in Rain, 0x4000 at Dusk and Night, 0x1000 in
 * Pitch Black and 0xf000 in Snow.
 */
export const WATER_FRAME_SEQUENCE = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1]);
export const WATER_FRAME_SECONDS = 16384 / 65536;
export const waterOpacity = (weather) => ({ 4: 0x8000, 5: 0xf000, 6: 0x4000, 7: 0x4000, 8: 0x1000 }[plainWeather(weather) >= 4 ? plainWeather(weather) : darkOf(weather)] ?? 0xc000) / 65536;
/** The frame step after `seconds` of play (frozen in Snow by the caller not advancing the clock). */
export const waterFrameStep = (seconds) => Math.floor(seconds / WATER_FRAME_SECONDS) % WATER_FRAME_SEQUENCE.length;
