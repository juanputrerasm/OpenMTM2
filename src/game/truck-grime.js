/*
  Wet and dirty trucks ("Wet and dirty trucks" in Options, Display, Effects; not in the games, OpenMetalCrush's omc-rules
  `truck_grime` brought over as it is): what a truck picks up off the ground it runs on and what the weather does to it,
  drawn by render/truck-grime.js over its paint and its tires.

  Each tire on the ground adds the muck of the ground under it (its `.TTY` type, a tire's `surface` over 100) as fast as
  the truck runs: mud and wet dirt thickly, dry dirt, sand, grass and gravel as a dust film, snow packed white. The
  wheels take it first and fullest; the body takes less, low down, below the top of the tires and splashed above it.
  Rain wets the whole truck and slowly rinses off what the tires no longer add; deep water washes the wheels clean at
  once and the body more slowly; out of the rain a truck dries fully in 15 seconds. A race starts with a clean truck, wet
  when it starts in the rain.

  A grime is `{ wheels, body, tone, wet }`: how much of the wheels and of the body is covered (0 clean to 1 caked), the
  colour of what covers them (sRGB, 0 to 1), and how wet the truck is (0 dry to 1 streaming). They are kept in single
  precision, as OpenMetalCrush keeps them.
*/
import { plainWeather } from "./weather.js";
import { surfaceFamily } from "./sound-model.js";

const RAIN = 4;
const SNOW = 5;
const TYPE_CEMENT = 1;
const TYPE_MUD = 4;
const TYPE_SAND = 5;
const TYPE_GRASS = 6;
const TYPE_ICE = 8;
const TYPE_SNOW = 9;

/** The speed at which a tire throws its ground's muck at the full rate, ft/s (about 30 mph); twice as much at most. */
export const FULL_RATE_FT_S = 44;
/** How long rain takes to wet a dry truck through, and a fully wet truck takes to dry outside rain and water, seconds. */
export const WET_IN_S = 6;
export const DRY_OUT_S = 15;
/** How long rain takes to rinse off most of the cover a truck no longer adds to, seconds (`e` times less). */
export const RAIN_RINSE_S = 45;
/** How long deep water takes to wash most of the muck off the wheels and off the body, seconds. */
export const WASH_WHEELS_S = 1.5;
export const WASH_BODY_S = 6;
/** How wet a truck stays in Snow (melting snow on it). */
export const SNOW_WET = 0.25;

const f32 = Math.fround;
const tone3 = (r, g, b) => Object.freeze([f32(r), f32(g), f32(b)]);

/** Mud's colour, the default. */
export const MUD_TONE = tone3(0.24, 0.19, 0.14);
const WET_DIRT_TONE = tone3(0.27, 0.22, 0.16);
// Dry films greyed and darker than the ground's colour (a tire turned yellow-orange in TPARK).
const DUST_TONE = tone3(0.44, 0.4, 0.35);
const SAND_TONE = tone3(0.55, 0.5, 0.42);
const GRASS_TONE = tone3(0.3, 0.29, 0.21);
const GRAVEL_TONE = tone3(0.42, 0.41, 0.39);
export const SNOW_TONE = tone3(0.82, 0.84, 0.87);
const ROAD_GRIME_TONE = tone3(0.26, 0.25, 0.24);

/**
 * What ground of `.TTY` type `kind` gives in `weather`, or null (the tires take nothing off it): how fast the wheels and
 * the body take it at full rate (share a second), how much of each it covers at most (`most`: a dust film never hides a
 * whole truck, mud nearly does), and its colour. `{ wheels, body, most: [wheels, body], tone }`.
 */
export function muck(kind, weather) {
  const m = (wheels, body, most, tone) => ({ wheels, body, most, tone });
  if (kind === TYPE_SNOW || (plainWeather(weather) === SNOW && kind !== TYPE_CEMENT && kind !== TYPE_ICE)) return m(0.13, 0.0325, [0.84, 0.42], SNOW_TONE);
  if (kind === TYPE_MUD) return plainWeather(weather) === RAIN ? m(0.286, 0.091, [1, 0.78], MUD_TONE) : m(0.208, 0.065, [1, 0.66], MUD_TONE);
  const family = surfaceFamily(kind);
  const soft = family === "dirt" || family === "gravel";
  if (plainWeather(weather) === RAIN) {
    // Soft ground turns to mud in the rain; a road throws up a thin grey film.
    return soft
      ? m(0.156, 0.039, [0.96, 0.54], family === "gravel" ? GRAVEL_TONE : WET_DIRT_TONE)
      : m(0.013, 0.0052, [0.144, 0.072], ROAD_GRIME_TONE);
  }
  if (!soft || plainWeather(weather) === SNOW) return null;
  if (kind === TYPE_SAND) return m(0.026, 0.0078, [0.6, 0.36], SAND_TONE);
  if (kind === TYPE_GRASS) return m(0.013, 0.0033, [0.36, 0.144], GRASS_TONE);
  if (family === "gravel") return m(0.0182, 0.0052, [0.48, 0.24], GRAVEL_TONE);
  return m(0.026, 0.0078, [0.54, 0.3], DUST_TONE);
}

function startWet(weather) {
  return plainWeather(weather) === RAIN ? 1 : plainWeather(weather) === SNOW ? SNOW_WET : 0;
}

/** A clean truck at the start of a race in `weather`: wet in the rain, damp in the snow. */
export function start(weather) {
  return { wheels: 0, body: 0, tone: [...MUD_TONE], wet: f32(startWet(weather)) };
}

/** Mixes `add` of `tone` into a cover of `had` of `from`: the colour by how much of the cover is new. */
function blend(from, had, tone, add) {
  const total = had + add;
  if (total <= 1e-9) return from;
  const k = f32(add / total);
  return from.map((v, i) => f32(v + f32(f32(tone[i] - v) * k)));
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * The grime `g` after `dt` seconds. `input` is what the truck tells it this frame: `{ weather, inWater, speedFtS, tires }`,
 * `inWater` the truck standing in deep water (the simulation's sound state `inWater`), `speedFtS` its speed and `tires`
 * each tire's `[on the ground, .TTY type]` (`tireKinds`).
 */
export function step(g, input, dt) {
  if (!(dt > 0)) return g;
  let wheels = g.wheels, body = g.body, wet = g.wet, tone = g.tone;
  const pace = Math.min(Math.abs(input.speedFtS) / FULL_RATE_FT_S, 2);
  for (const [onGround, kind] of input.tires) {
    const mk = onGround && pace > 0 && !input.inWater ? muck(kind, input.weather) : null;
    if (!mk) continue;
    // A quarter of the truck's take per tire, less as the cover nears the most this ground gives.
    const addW = mk.wheels * pace * 0.25 * dt * Math.max(1 - wheels / mk.most[0], 0);
    const addB = mk.body * pace * 0.25 * dt * Math.max(1 - body / mk.most[1], 0);
    tone = blend(tone, wheels + body, mk.tone, addW + addB);
    wheels += addW;
    body += addB;
  }
  if (input.inWater) {
    wheels *= Math.exp(-dt / WASH_WHEELS_S);
    body *= Math.exp(-dt / WASH_BODY_S);
    wet = 1;
  }
  if (plainWeather(input.weather) === RAIN) {
    wet += (1 - wet) * (1 - Math.exp(-dt / WET_IN_S * 3));
    // The rain rinses the cover off, slowly: what the tires throw up keeps it on.
    const k = Math.exp(-dt / RAIN_RINSE_S);
    wheels *= k;
    body *= k;
  } else if (!input.inWater) {
    const floor = plainWeather(input.weather) === SNOW ? SNOW_WET : 0;
    if (wet > floor) {
      // A straight fade: a fully wet truck is at its weather's floor after `DRY_OUT_S`. (The last hair of it goes at
      // once, which takes up the rounding of a wetness kept in single precision.)
      wet = Math.max(wet - dt / DRY_OUT_S, floor);
      if (wet - floor <= 1e-4) wet = floor;
    } else if (plainWeather(input.weather) === SNOW) wet += (floor - wet) * (1 - Math.exp(-dt / WET_IN_S));
  }
  return { wheels: f32(clamp01(wheels)), body: f32(clamp01(body)), tone: tone === g.tone ? [...tone] : tone, wet: f32(clamp01(wet)) };
}

/** Each tire's `[on the ground, .TTY type]` from the simulation's tire surfaces (a type times 100 plus its variant). */
export function tireKinds(tires) {
  return tires.map(([on, value]) => [!!on && value >= 0, Math.floor(value / 100)]);
}
