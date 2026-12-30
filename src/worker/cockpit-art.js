/*
  The cockpit art from `COCKPIT.POD` (MONSTER_EXE_ANALYSIS.md 11).

  `loadCockpit` is the 640 x 480 set: the layout of `DATA\POWERBIG.480`, the four panels, the
  15 steering wheel frames, the six shifter frames, the shift light, the mirror frame, and the
  finder's ring, arrows and dots. Every image is `{ width, height, rgba }` with pure black cut
  out. The shifter and mirror frames have no palette of their own and use METALCR2's. In a weather
  other than Clear the panels, wheel, shifter and finder are darkened as the game darkens them
  (MONSTER_EXE_ANALYSIS.md 11, "The panels in the weather" and "Which palette the cockpit art is
  in"): each bitmap is first moved into the race's palette (its own .ACT's colours through the
  level's RGB555 lookup `FOG\<palette>.MAP`), then each index through the light table the race
  builds from the level's palette at the weather's level, and shown in the level's palette. A
  track with no MTM2 level palette takes the startup set instead: `ART\VGA.ACT`, `FOG\VGA.MAP` and
  `FOG\VGA.LTE`.

  `cockpitArt` is the dashboard panel the headset's cab takes its dial faces from, with the
  needles' angles from the layout (docs/VR.md, "The cab"): the layout `DATA\POWERBIG.<h>` and
  the front panel it names (`ART\PBIG<h>.RAW` with its `.ACT`), for the screen heights 480, 400
  and 200.
*/
import { darkOf, plainWeather } from "../game/weather.js";
import { gearColour } from "../game/cockpit3d.js";
import { decodeActPalette } from "../vendor/openphotex/texture/act.js";
import { decodeIndexedImage } from "../vendor/openphotex/texture/raw.js";
import { parseCockpitLayout } from "../vendor/openphotex/mtm/cockpit.js";
import { podPathTitle } from "../vendor/openphotex/pod/paths.js";
import { parseMtmLvl, parseMtmSit } from "../vendor/openphotex/mtm/sit.js";

const stemOf = (name) => name.replace(/\.raw$/i, "").toUpperCase();
const WHEEL_KEYS = ["C00", ...[5, 10, 15, 20, 25, 30, 35].flatMap((d) => [`L${String(d).padStart(2, "0")}`, `R${String(d).padStart(2, "0")}`])];
const SHIFTER_KEYS = ["P", "R", "N", "1", "2", "3"];
/** The shade level the game gives the cockpit art in each weather, 1 Cloudy to 8 Pitch Black (`0x4ec530`); Clear has none. */
export const COCKPIT_SHADE = Object.freeze([null, 13, 14, 12, 13, 14, 11, 8, 5]);
/** `FOG\VGA.LTE`: 32 rows of 256 colour indices. The game's table puts the file's first row at level 0 and row n - 1 at level n. */
const SHADE_ROWS = 32;

/** The 256 indices a shade level maps a colour to, from the table's bytes, or null. */
export function shadeRow(lte, level) {
  if (!lte || lte.length < SHADE_ROWS * 256 || !Number.isInteger(level)) return null;
  const row = Math.max(0, Math.min(SHADE_ROWS - 1, level - 1));
  return lte.subarray(row * 256, row * 256 + 256);
}

/** The game's own nearest-colour weights (`0x55d230`): red, green, blue, and the brightness term. */
const NEAREST_WEIGHTS = Object.freeze({ r: 0.3, g: 0.59, b: 0.11, light: 0.15 });
const INV_SQRT3 = 0.57735027;
/** An LVL's line 1 on an old-MTM level, which takes `ART\OLDMTM.ACT` and `FOG\OLDMTM.MAP`. */
const OLD_MTM_LEVEL = 4;

/**
 * The palette entry from `lo` to `hi` nearest the colour (r, g, b), the first of equals, as `0x55d230` weighs it.
 * `bright` holds each entry's `|rgb| / sqrt(3)` (`0xaed3c8`), or is null when the game's table is still zero.
 */
export function nearestEntry(palette, r, g, b, lo, hi, bright = null) {
  const light = Math.fround(Math.sqrt(r * r + g * g + b * b) * INV_SQRT3);
  let best = lo, bestDistance = Math.fround(1e30);
  for (let i = lo; i <= hi; i++) {
    const dr = r - palette[i * 3], dg = g - palette[i * 3 + 1], db = b - palette[i * 3 + 2];
    const dl = Math.abs(light - (bright ? bright[i] : 0));
    const distance = db * db * NEAREST_WEIGHTS.b + dg * dg * NEAREST_WEIGHTS.g + dl * dl * NEAREST_WEIGHTS.light + dr * dr * NEAREST_WEIGHTS.r;
    if (distance < bestDistance) { bestDistance = Math.fround(distance); best = i; }
  }
  return best;
}

/**
 * The RGB555 lookup the game builds when a level has no `FOG\<palette>.MAP` (`0x55f310`): each cell's colour
 * (r5 * 8, g5 * 8, b5 * 8) matched to entries 10 to 229, and entry 0 kept 0. `{ lookup, bright }`, `bright` the
 * entries' brightness table it fills on the way.
 */
export function buildPaletteLookup(palette) {
  const bright = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const r = palette[i * 3], g = palette[i * 3 + 1], b = palette[i * 3 + 2];
    bright[i] = Math.sqrt(r * r + g * g + b * b) * INV_SQRT3;
  }
  const lookup = new Uint8Array(32768);
  for (let r5 = 0, at = 0; r5 < 32; r5++) {
    for (let g5 = 0; g5 < 32; g5++) for (let b5 = 0; b5 < 32; b5++) lookup[at++] = nearestEntry(palette, r5 * 8, g5 * 8, b5 * 8, 10, 229, bright);
  }
  lookup[0] = 0;
  return { lookup, bright };
}

/**
 * The race's light table row for a level from 1 to 16 (`0x55ec60`, built from the level's palette as a race loads):
 * entries 10 to 245 go to the entry from 10 to 245 nearest their colour at level / 16 of the way from entry 0's
 * (black in every stock palette), entries 0 to 9 and 246 to 255 stay.
 */
export function raceShadeRow(palette, level, bright = null) {
  const row = new Uint8Array(256);
  const base = [palette[0], palette[1], palette[2]];
  for (let i = 0; i < 256; i++) {
    if (i < 10 || i > 245) { row[i] = i; continue; }
    // The game adds a sixteenth of the way once per row, in single precision, and truncates.
    const at = [0, 1, 2].map((c) => {
      const step = Math.fround((palette[i * 3 + c] - base[c]) * 0.0625);
      let sum = 0;
      for (let n = 0; n < level; n++) sum = Math.fround(sum + step);
      return Math.trunc(sum);
    });
    row[i] = nearestEntry(palette, at[0], at[1], at[2], 10, 245, bright);
  }
  return row;
}

/**
 * A bitmap's indices moved into the race's palette (`0x4e4250`): each colour of its own palette (raw .ACT bytes)
 * through the RGB555 lookup; index 0, the cutout, stays 0.
 */
export function toRacePalette(raw, ownPalette, lookup) {
  const map = new Uint8Array(256);
  for (let i = 1; i < 256; i++) map[i] = lookup[((ownPalette[i * 3] >> 3) << 10) | ((ownPalette[i * 3 + 1] >> 3) << 5) | (ownPalette[i * 3 + 2] >> 3)];
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = map[raw[i]];
  return out;
}

/**
 * The race's colours for the cockpit art: `{ act, palette, lookup, bright }` from the track's level palette (`act`
 * the .ACT's bytes as the game reads them, `palette` as drawn), or null for a track without an MTM2 level palette.
 */
export async function raceColours(vfs, sitPath) {
  try {
    const sitBytes = sitPath ? await vfs.read(sitPath) : null;
    if (!sitBytes) return null;
    const title = podPathTitle(sitPath);
    const stem = title.split(".")[0].toUpperCase();
    const sit = parseMtmSit(sitBytes, title);
    const lvlTitle = sit.lvlName ? podPathTitle(sit.lvlName) : `${stem}.LVL`;
    const lvlBytes = (await vfs.read(`LEVELS\\${lvlTitle}`)) ?? (await vfs.read(`LEVELS\\${stem}.LVL`));
    const lvl = lvlBytes ? parseMtmLvl(lvlBytes) : null;
    if (!lvl) return null;
    const actStem = lvl.levelType === OLD_MTM_LEVEL ? "OLDMTM" : lvl.actName ? podPathTitle(lvl.actName).split(".")[0].toUpperCase() : null;
    return actStem ? await paletteSet(vfs, actStem) : null;
  } catch {
    return null;
  }
}

/** `ART\<stem>.ACT` with its lookup `FOG\<stem>.MAP` (built as the game builds it when the file is missing), or null. */
async function paletteSet(vfs, stem) {
  const actBytes = await vfs.read(`ART\\${stem}.ACT`);
  const palette = decodeActPalette(actBytes);
  if (!palette) return null;
  const act = actBytes.subarray(0, 768);
  const map = await vfs.read(`FOG\\${stem}.MAP`);
  if (map && map.length >= 32768) return { act, palette, lookup: map.subarray(0, 32768), bright: null };
  return { act, palette, ...buildPaletteLookup(act) };
}

/** Indexed pixels moved through a shade row (index 0, the cutout, stays). */
export function shadeIndices(raw, row) {
  if (!row) return raw;
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw[i] ? row[raw[i]] : 0;
  return out;
}

/** How red a pixel of a shifter frame is, 0 for one that is dark or cut out. */
const redSignal = (px, at) => (px[at + 3] < 128 || px[at] < 65 ? 0 : Math.max(0, px[at] - Math.max(px[at + 1], px[at + 2])));

/**
 * The 2D shifter's frames with the chosen gear in its colour (OpenMetalCrush hud_art.rs `recolor_shifter`): the art
 * lights every gear red. The lit letter is what is red in one frame alone, found by comparing the six of `source` (as
 * the files have them); `frames` are the same as drawn, darkened by the weather. Without all six, or with frames of
 * different sizes, they come back as they are: where the letters are is never guessed.
 */
export function recolourShifter(frames, source) {
  const first = source[SHIFTER_KEYS[0]];
  const alike = (image) => image && image.width === first.width && image.height === first.height && image.rgba.length === first.rgba.length;
  if (!first || !SHIFTER_KEYS.every((key) => alike(source[key]) && alike(frames[key]))) return frames;
  const pixels = first.rgba.length / 4, owner = new Int8Array(pixels).fill(-1), strength = new Uint8Array(pixels), peaks = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < pixels; i++) {
    const signals = SHIFTER_KEYS.map((key) => redSignal(source[key].rgba, i * 4));
    const best = Math.max(...signals), g = signals.lastIndexOf(best);
    const alone = best - Math.max(...signals.filter((_, j) => j !== g));
    if (best < 45 || alone < 32) continue;
    owner[i] = g;
    strength[i] = alone;
    peaks[g] = Math.max(peaks[g], alone);
  }
  return Object.fromEntries(SHIFTER_KEYS.map((key, g) => {
    const rgba = frames[key].rgba.slice(), colour = gearColour(g + 1);
    for (let i = 0; i < pixels; i++) {
      if (owner[i] !== g) continue;
      const at = i * 4;
      if (strength[i] * 100 >= peaks[g] * 60) { rgba.set(colour, at); continue; }
      // The letter's weak fringe goes back to the background, where the other frames agree on what that is.
      const others = SHIFTER_KEYS.filter((_, j) => j !== g).map((k) => frames[k].rgba.subarray(at, at + 4));
      const base = others.find((a) => others.filter((b) => a.every((v, c) => v === b[c])).length >= 3);
      rgba.set(base ?? colour.map((v) => Math.floor((v * source[key].rgba[at] + 127) / 255)), at);
    }
    return [key, { ...frames[key], rgba }];
  }));
}

/**
 * `{ layout, panels, wheel, shifter, shiftLight, mirror, finder }`.
 * Without a 2D cockpit (`DATA\POWERBIG.480`; the free pack ships only Fila's 3D one, user 2026-12-15) the finder's
 * art (`ART\FI480*`, fixed names) still comes, or plain shapes in its place (`finderStandIn`), with `layout` null and no panels. `weather` (0 Clear to 8 Pitch Black)
 * darkens the art the game darkens; `race` is the track's colours (`raceColours`).
 */
export async function loadCockpit(vfs, { weather = 0, race = null } = {}) {
  const layoutBytes = await vfs.read("DATA\\POWERBIG.480");
  const layout = (layoutBytes && parseCockpitLayout(layoutBytes)) || null;
  // The shifter and mirror frame have no .ACT of their own; they are drawn in the game's METALCR2 palette (STARTUP.POD).
  const metalBytes = await vfs.read("ART\\METALCR2.ACT");
  const fallback = metalBytes ? decodeActPalette(metalBytes) : null;
  // In a weather: the art in the race's palette and its light table's row (without a level palette, the startup set).
  // At a time of day of its own the darker of the two rows, the lower.
  const levels = [COCKPIT_SHADE[plainWeather(weather)], COCKPIT_SHADE[darkOf(weather)]].filter(Boolean), level = levels.length ? Math.min(...levels) : null;
  let colours = null, shade = null;
  if (level) {
    colours = race ?? await paletteSet(vfs, "VGA");
    shade = !colours ? null : race ? raceShadeRow(race.act, level, race.bright) : shadeRow(await vfs.read("FOG\\VGA.LTE"), level);
    if (!shade) colours = null;
  }
  const sprite = async (stem, width, height, shaded = false) => {
    const raw = await vfs.read(`ART\\${stem}.RAW`);
    const own = await vfs.read(`ART\\${stem}.ACT`);
    const palette = own ? decodeActPalette(own) : fallback;
    if (!raw || !palette || raw.length < width * height) return null;
    if (shaded && colours) {
      // The game's loader reads the .ACT's bytes as they are; with none, the fallback stands in for its current palette.
      const pixels = shadeIndices(toRacePalette(raw.subarray(0, width * height), own ? own.subarray(0, 768) : palette, colours.lookup), shade);
      // The cutout is index 0 (an own colour that is black, kept 0 through the lookup and the light table), not whatever
      // the light table darkens to black: cutting by colour here made the art's dark parts see-through in every weather
      // but Clear (user, 2026-12-20).
      const rgba = decodeIndexedImage(pixels, colours.palette, width, height, { cutout: false }).rgba;
      for (let i = 0; i < pixels.length; i++) {
        if (pixels[i] === 0) rgba.fill(0, i * 4, i * 4 + 4);
        else rgba[i * 4 + 3] = 255;
      }
      return { width, height, rgba };
    }
    return { width, height, rgba: decodeIndexedImage(raw, palette, width, height, { cutout: true }).rgba };
  };
  const finder = async (out) => {
    const jobs = [["ring", "FI480", 60, 60], ["arrowGreen", "FI480GA", 12, 6], ["arrowRed", "FI480RA", 12, 6], ["dotGreen", "FI480GD", 6, 6], ["dotRed", "FI480RD", 6, 6]];
    await Promise.all(jobs.map(async ([key, stem, w, h]) => { out[key] = (await sprite(stem, w, h, true)) ?? finderStandIn(key, level); }));
    return out;
  };
  if (!layout) {
    return { layout: null, panels: {}, wheel: {}, shifter: {}, finder: await finder({}), shiftLight: null, mirror: null };
  }
  const [, , wheelW, wheelH] = layout.steeringWheel, [, , shiftW, shiftH] = layout.shifterRect;
  const [, , lightW, lightH] = layout.shiftLightRect, [, , mirW, mirH] = layout.mirrors[0]?.bitmapRect ?? [0, 0, 0, 0];
  const out = { layout: { ...layout, sections: undefined }, panels: {}, wheel: {}, shifter: {}, finder: {}, shiftLight: null, mirror: null };
  const jobs = [];
  const put = (target, key, promise) => jobs.push(promise.then((image) => { target[key] = image; }));
  ["front", "left", "right", "back"].forEach((name, n) => layout.backgrounds[n] && put(out.panels, name, sprite(stemOf(layout.backgrounds[n]), 640, 480, true)));
  for (const key of WHEEL_KEYS) put(out.wheel, key, sprite(`${layout.steeringWheelBase.toUpperCase()}${key}`, wheelW, wheelH, true));
  const plainShifter = {};
  for (const key of SHIFTER_KEYS) {
    const stem = `${layout.shifter.toUpperCase()}${key}`;
    put(out.shifter, key, sprite(stem, shiftW, shiftH, true));
    put(plainShifter, key, sprite(stem, shiftW, shiftH));
  }
  put(out, "shiftLight", sprite(stemOf(layout.shiftLight), lightW, lightH));
  if (mirW) put(out, "mirror", sprite(stemOf(layout.mirrors[0].bitmap), mirW, mirH));
  jobs.push(finder(out.finder));
  await Promise.all(jobs);
  out.shifter = recolourShifter(out.shifter, plainShifter);
  return out;
}

/**
 * The finder's part `key` for an install without its art (`ART\\FI480*`, in the game's own COCKPIT.POD alone; Community
 * Patch 4 beta 0.56's cockpit.pod, put in its place, has none): the ring, an arrow up or a dot, plain shapes of the same
 * size, as dark as the weather's shade `level` makes the art (OpenMetalCrush hud_art.rs `finder_stand_in`).
 */
export function finderStandIn(key, level = null) {
  const [width, height] = key === "ring" ? [60, 60] : key.startsWith("arrow") ? [12, 6] : [6, 6];
  const colour = (key === "ring" ? [0, 0, 128] : key.endsWith("Green") ? [0, 128, 0] : [255, 0, 0]).map((v) => Math.floor((v * (level ?? 16)) / 16));
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = Math.abs(x + 0.5 - width / 2), d = Math.hypot(dx, y + 0.5 - height / 2);
      if (key === "ring" ? d >= 22 && d <= 30 : key.startsWith("arrow") ? dx < y + 1 : d < 3) rgba.set([...colour, 255], (y * width + x) * 4);
    }
  }
  return { width, height, rgba };
}

const WIDTHS = Object.freeze({ 480: 640, 400: 640, 200: 320 });

/**
 * `{ height, speedometer, tachometer, panel: { width, height, rgba } }`, or null when the install
 * has no cockpit. A gauge is `{ center, radius, zeroAngle, degreesPerUnit }`: pixels on the panel,
 * degrees clockwise from twelve o'clock, per mph or per rpm.
 */
export async function cockpitArt(vfs, { height = 480 } = {}) {
  for (const h of [height, 480, 400, 200]) {
    const width = WIDTHS[h];
    const text = width ? await vfs.read(`DATA\\POWERBIG.${h}`) : null;
    const layout = text ? parseCockpitLayout(text) : null;
    const background = layout?.backgrounds[0];
    if (!background) continue;
    const stem = podPathTitle(background).replace(/\.raw$/i, "").toUpperCase();
    const raw = await vfs.read(`ART\\${stem}.RAW`);
    const palette = decodeActPalette(await vfs.read(`ART\\${stem}.ACT`));
    if (!raw || !palette || raw.length < width * h) continue;
    const image = decodeIndexedImage(raw, palette, width, h);
    const gauge = (g) => ({ center: g.center, radius: g.radius, zeroAngle: g.zeroAngle, degreesPerUnit: g.degreesPerUnit });
    return {
      height: h, speedometer: gauge(layout.speedometer), tachometer: gauge(layout.tachometer),
      panel: { width: image.width, height: image.height, rgba: image.rgba },
    };
  }
  return null;
}
