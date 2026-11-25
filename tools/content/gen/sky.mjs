/*
  The weather skies, the trucks' reflection, the sun's lens flare and the moon.

  Skies (`CCLOUDS` Rain, `CLOUDY2` the older levels, `DUSKSKY`, `NITESKY`), 256 x 256: the game draws a sky through the
  level's palette with entries 230 to 245 replaced by entries 192 to 207 of the sky's own .ACT (worker/track-build.js
  `loadSky`), so a sky is sixteen colours: its RAW holds indices 230 to 245 and its ACT the colours at 192 to 207. Row 254
  is the horizon and row 2 the top of the dome (render/track-scene.js `SKY_ROWS`); the picture wraps around once, so it
  tiles left to right. The sixteen colours run from the open sky (0) to the brightest cloud (15).

  `CLOUDENV`, 256 x 256, is the body's reflection: in Rain, Dusk and Night the game takes index i to sky colour i >> 4
  (worker/env-map.js), so its indices are sixteen bands of brightness; its own ACT gives each band a clear day's colour.

  `DATA\SUN.TXT` (OpenPhotex `parseMtmSun`) with its flare textures, 64 x 64 (`FLARE1` to `FLARE4`), and `SUN02`
  (128 x 128) and `MOON` (64 x 64, keyed: the game cuts it out), drawn by render/sun-flare.js.
*/
import { Raster, sd, fbm, valueNoise, random, clamp01, hex, mix } from "../lib/raster.mjs";
import { encodeIndexed } from "../lib/indexed.mjs";
import { readImage } from "../lib/image.mjs";
import { medianCutPalette, sampleForPalette } from "../../../src/vendor/openphotex/texture/encode.js";

const SKY = 256;
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** The skies come from Fila's HD weather art (assets/weatherArt, community art used with leave, docs/STANDALONE_ASSETS.md). */
const FILA = new URL("../../../assets/weatherArt/", import.meta.url).pathname;
export const SKIES = Object.freeze(["CCLOUDS", "CLOUDY2", "DUSKSKY", "NITESKY"]);

/** Fila's picture at 256 x 256. */
const filaSky = (stem) => readImage(`${FILA}${stem}.PNG`, { width: SKY, height: SKY });
const lumOf = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

/**
 * `{ raw, act }` for one sky: Fila's picture in sixteen colours (a median cut), ordered from the darkest, the open sky,
 * to the brightest cloud as the game's skies are, dithered.
 */
export function skyArt(stem) {
  const img = filaSky(stem);
  const colours = medianCutPalette(sampleForPalette(new Map(), img.rgba, SKY * SKY), 16).sort((a, b) => lumOf(a) - lumOf(b));
  while (colours.length < 16) colours.push(colours[colours.length - 1]);
  const raw = new Uint8Array(SKY * SKY);
  for (let i = 0; i < SKY * SKY; i++) {
    const c = img.rgba.subarray(i * 4, i * 4 + 3);
    let best = 0, d = Infinity;
    for (let k = 0; k < 16; k++) {
      const e = (c[0] - colours[k][0]) ** 2 + (c[1] - colours[k][1]) ** 2 + (c[2] - colours[k][2]) ** 2;
      if (e < d) { d = e; best = k; }
    }
    raw[i] = 230 + best;
  }
  const act = new Uint8Array(768);
  colours.forEach((c, k) => act.set(c.slice(0, 3), (192 + k) * 3));
  return { raw, act };
}

/** The reflection: Fila's clear-day sky as sixteen bands of brightness, its own colours in the ACT. */
export function cloudEnv() {
  const img = filaSky("CLOUDY2");
  const l = Array.from({ length: SKY * SKY }, (_, i) => lumOf(img.rgba.subarray(i * 4, i * 4 + 3)));
  const lo = Math.min(...l), hi = Math.max(...l);
  const bands = Array.from({ length: 16 }, () => [0, 0, 0, 0]);
  const raw = new Uint8Array(SKY * SKY);
  for (let i = 0; i < SKY * SKY; i++) {
    const v = (l[i] - lo) / Math.max(1, hi - lo);
    const band = Math.min(15, Math.floor(v * 16));
    raw[i] = band * 16 + Math.min(15, Math.floor(BAYER4[((i / SKY) & 3) * 4 + ((i % SKY) & 3)] * 16));
    for (let d = 0; d < 3; d++) bands[band][d] += img.rgba[i * 4 + d];
    bands[band][3]++;
  }
  const act = new Uint8Array(768);
  for (let i = 0; i < 256; i++) {
    const b = bands[i >> 4];
    act.set(b[3] ? b.slice(0, 3).map((v) => Math.round(v / b[3])) : [255, 255, 255], i * 3);
  }
  return { raw, act };
}

/** A flare texture: `kind` the shape. Black is nothing (the flare is added). */
function flare(kind, size = 64) {
  const r = new Raster(size, size, [0, 0, 0, 1]), c = size / 2;
  if (kind === "glow") r.map((x, y) => { const v = clamp01(1 - Math.hypot(x - c, y - c) / c) ** 2.2; return [v, v * 0.92, v * 0.75, 1]; });
  if (kind === "ring") r.map((x, y) => { const d = Math.hypot(x - c, y - c) / c; const v = clamp01(1 - Math.abs(d - 0.8) / 0.12) ** 2 * 0.8; return [v * 0.7, v, v * 0.8, 1]; });
  if (kind === "hex") {
    const pts = Array.from({ length: 6 }, (_, k) => [c + Math.cos((k / 6) * Math.PI * 2) * c * 0.85, c + Math.sin((k / 6) * Math.PI * 2) * c * 0.85]);
    r.shape(sd.polygon(pts), [0.35, 0.45, 0.7, 1], { mode: "add", soft: 3 });
  }
  if (kind === "spectrum") r.map((x, y) => {
    const d = Math.hypot(x - c, y - c) / c;
    const v = clamp01(1 - Math.abs(d - 0.7) / 0.25);
    const hue = clamp01((d - 0.45) / 0.5);
    return [v * clamp01(1.5 - hue * 2) * 0.6, v * (1 - Math.abs(hue - 0.5) * 2) * 0.6, v * clamp01(hue * 2 - 0.5) * 0.6, 1];
  });
  if (kind === "sun") r.map((x, y) => {
    const d = Math.hypot(x - c, y - c) / c;
    const core = clamp01((0.32 - d) / 0.05), glow = clamp01(1 - d) ** 3;
    const v = Math.min(1, core + glow * 0.8);
    return [v, v * 0.95, v * 0.8, 1];
  });
  return r;
}

/** The moon: a disc with soft maria, keyed outside. */
function moon() {
  const r = new Raster(64, 64, [0, 0, 0, 0]);
  const n = fbm(301, 4, 4);
  r.shape(sd.circle(32, 32, 27), (x, y) => {
    const m = clamp01((n((x / 64) * 4, (y / 64) * 4) - 0.45) * 2.5);
    const limb = clamp01(1 - Math.hypot(x - 28, y - 28) / 40);
    return mix(hex("#f2efe4"), hex("#9c9a92"), m * 0.7).map((v, i) => (i < 3 ? v * (0.7 + 0.3 * limb) : 1));
  });
  return r;
}

/** `DATA\SUN.TXT`: a sun up and behind, the flare's layers along the axis, and the visibility rays. */
export function sunText() {
  const layers = [
    ["flare1.raw", 0.25, 46], ["flare2.raw", 0, 14], ["flare2.raw", -0.3, 24], ["flare3.raw", -0.45, 70],
    ["flare4.raw", -0.5, 150], ["flare3.raw", -0.66, 44], ["flare2.raw", -0.8, 30], ["flare4.raw", -1.1, 260],
  ];
  const rays = [[0, 0, 0], ...Array.from({ length: 6 }, (_, k) => {
    const a = (k / 6) * Math.PI * 2;
    return [Math.round(Math.cos(a) * 1792), Math.round(Math.sin(a) * 1792), 0];
  })];
  return [
    "// OpenMTM2 free pack: the sun and its lens flare (generated by tools/content/gen/sky.mjs)",
    "// Type: 0 point, 1 offset", "1",
    "// Initial position (1/256 ft)", "-40960,73728,-196608",
    "// Master radius", "900",
    "// Layer count, then texture, axis position, radius, tex x1, y1, x2, y2", String(layers.length),
    ...layers.map(([t, a, r]) => `${t},${a},${r},8,8,248,248`),
    "// Ray count, then x, y, z (1/256 ft)", String(rays.length),
    ...rays.map((r) => r.join(",")),
    "",
  ].join("\r\n");
}

export function entries() {
  const out = [];
  const pair = (stem, { raw, act }) => out.push(
    { name: `ART\\${stem}.RAW`, data: raw, source: SKIES.includes(stem) || stem === "CLOUDENV" ? "fila-weather" : "script:sky", license: SKIES.includes(stem) || stem === "CLOUDENV" ? "permission" : "Apache-2.0" },
    { name: `ART\\${stem}.ACT`, data: act, source: SKIES.includes(stem) || stem === "CLOUDENV" ? "fila-weather" : "script:sky", license: SKIES.includes(stem) || stem === "CLOUDENV" ? "permission" : "Apache-2.0" });
  for (const stem of SKIES) pair(stem, { ...skyArt(stem) });
  pair("CLOUDENV", cloudEnv());
  const flares = { FLARE1: "glow", FLARE2: "ring", FLARE3: "hex", FLARE4: "spectrum" };
  for (const [stem, kind] of Object.entries(flares)) pair(stem, encodeIndexed(flare(kind).rgba8(), 64, 64, { keyed: false }));
  pair("SUN02", encodeIndexed(flare("sun", 128).rgba8(), 128, 128, { keyed: false }));
  pair("MOON", encodeIndexed(moon().rgba8(), 64, 64, { keyed: true }));
  out.push({ name: "DATA\\SUN.TXT", data: new TextEncoder().encode(sunText()), source: "script:sky" });
  return out;
}
