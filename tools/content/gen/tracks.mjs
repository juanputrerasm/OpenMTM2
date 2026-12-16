/*
  The free pack's tracks (content/tracks/tracks.json): community tracks, used with their authors' leave and credited,
  each in its own POD as the author shipped it, with only what could not ship changed:

    - retail MTM2 files were left behind on import (tools/content/import-community.mjs); the props among them are the
      pack's own under the same names (gen/trackprops.mjs, FREEBASE.POD), and a retail backdrop is painted again from a
      CC0 panorama through the track's own backdrop model (trackprops.mjs paintBackdrop);
    - third-party photo textures are re-skinned with CC0 detail (lib/repaint.mjs reskin) and third-party sounds and
      music dropped;
    - the start grid names the pack's trucks, and the LVL names a pack song.

  Ambient tables (DATA\SOUNDnnn.TXT) and the sounds they name are the pack's (gen/audio.mjs).
*/
import { readFileSync } from "node:fs";
import { openPod, vfsOf } from "../lib/pods.mjs";
import { readImage } from "../lib/image.mjs";
import { encodePng } from "../lib/png.mjs";
import { decodeModel } from "../../../src/worker/models.js";
import { parseMtmSit } from "../../../src/vendor/openphotex/mtm/sit.js";
import { buildCourse } from "../../../src/vendor/openphotex/sim/mtm2/world/course.js";
import { writeTrn } from "../../../src/vendor/openphotex/mtm/trn.js";
import { normalizePodPath } from "../../../src/vendor/openphotex/pod/paths.js";
import { textureRgba, reskin, rgbToHsv } from "../lib/repaint.mjs";
import { paintBackdrop, photo, encodeTexture } from "./trackprops.mjs";
import { TRUCKS } from "./trucks.mjs";
import { CONTENT_DIR } from "../paths.mjs";

const ROOT = new URL("../../..", import.meta.url).pathname;
export const TRACKS = Object.freeze(JSON.parse(readFileSync(`${CONTENT_DIR}/tracks/tracks.json`, "utf8")).tracks);

const latin1 = (bytes) => new TextDecoder("latin1").decode(bytes);
const bytesOf = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0) & 0xff);

/** A SIT's start grid refilled with the pack's trucks, in turn. */
export function refillGrid(sitText) {
  const lines = sitText.split(/\r?\n/);
  let k = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].trim().toLowerCase() !== "truckfile") continue;
    lines[i + 1] = `${TRUCKS[k++ % TRUCKS.length].id.toLowerCase()}.trk`;
  }
  return lines.join("\r\n");
}

/** An LVL naming `song` (SOUND\<song>.MP3, gen/music.mjs) as its music: the file listed after the .nav (OpenPhotex `musicName`). */
export function renameMusic(lvlText, song) {
  const lines = lvlText.split(/\r?\n/);
  const nav = lines.findIndex((l) => /\.nav$/i.test(l.trim()));
  if (nav < 0) throw new Error("the LVL names no .nav");
  lines[nav + 1] = `${song.toLowerCase()}.mp3`;
  return lines.join("\r\n");
}

/** The CC0 photo nearest a texture's average colour, for re-skinning terrain. */
const AUTO = ["rock-grey", "rock-dark", "ground", "grass", "gravel"];
const means = new Map();
function autoPhoto(img) {
  const mean = (rgba) => {
    const s = [0, 0, 0];
    for (let i = 0; i < rgba.length; i += 4) for (let k = 0; k < 3; k++) s[k] += rgba[i + k];
    return s.map((v) => v / (rgba.length / 4));
  };
  const c = mean(img.rgba);
  let best = AUTO[0], d = Infinity;
  for (const id of AUTO) {
    if (!means.has(id)) means.set(id, mean(photo(id, 64, 64).rgba));
    const m = means.get(id);
    const [h1, s1] = rgbToHsv(...c), [h2, s2] = rgbToHsv(...m);
    const dh = Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2));
    const e = (c[0] - m[0]) ** 2 + (c[1] - m[1]) ** 2 + (c[2] - m[2]) ** 2 + (s1 > 0.15 && s2 > 0.15 ? dh * dh * 2 : 0);
    if (e < d) { d = e; best = id; }
  }
  return best;
}

/** A course map (UI picture) from the SIT's primary course: the line on a dark ground, as a PNG. */
function courseMap(sitBytes, size = 96) {
  const sit = parseMtmSit(sitBytes);
  const pts = sit.primaryCourse.segments.filter((s) => s.startFt).map((s) => s.startFt);
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[2]);
  const lo = [Math.min(...xs), Math.min(...zs)], span = Math.max(Math.max(...xs) - lo[0], Math.max(...zs) - lo[1], 1);
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) rgba.set([24, 26, 22, 255], i * 4);
  const at = ([x, , z]) => [6 + ((x - lo[0]) / span) * (size - 12), size - 6 - ((z - lo[1]) / span) * (size - 12)];
  for (let k = 0; k < pts.length; k++) {
    const [x0, y0] = at(pts[k]), [x1, y1] = at(pts[(k + 1) % pts.length]);
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2) + 1;
    for (let s = 0; s <= steps; s++) {
      const x = x0 + ((x1 - x0) * s) / steps, y = y0 + ((y1 - y0) * s) / steps;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = Math.round(x + dx), Y = Math.round(y + dy);
        if (X >= 0 && Y >= 0 && X < size && Y < size) rgba.set([226, 180, 60, 255], (Y * size + X) * 4);
      }
    }
  }
  return encodePng(rgba, size, size);
}

/** Check a course builds as the game builds it. */
export function checkCourse(sitBytes) {
  const sit = parseMtmSit(sitBytes);
  const built = buildCourse(sit.primaryCourse.segments.filter((x) => x.startFt), () => 0);
  return built.every((seg) => Object.values(seg).every((v) => (typeof v !== "number" || Number.isFinite(v)) && (!Array.isArray(v) || v.every((x) => typeof x !== "number" || Number.isFinite(x)))));
}

/** One track's files: `[{ name, data, source, license, from? }]`. */
export async function buildTrack(spec) {
  const pod = openPod(`${CONTENT_DIR}/community/${spec.source}.POD`);
  const vfs = vfsOf([pod]);
  const source = `community:${spec.source}`, license = "permission";
  const drop = new Set((spec.drop ?? []).map(normalizePodPath));
  const out = new Map();
  for (const e of pod.archive.entries) {
    const key = normalizePodPath(e.name);
    if (drop.has(key)) continue;
    out.set(key, { name: e.name, data: pod.read(e), source, license });
  }
  const from = (name) => [`content/community/${spec.source}.POD:${name}`];

  // Third-party photo textures re-skinned.
  for (const rule of spec.reskin ?? []) {
    const re = new RegExp(rule.match, "i");
    for (const [key, f] of [...out]) {
      const m = /^ART\/(.+)\.RAW$/i.exec(key);
      if (!m || !re.test(m[1])) continue;
      const act = out.get(`ART/${m[1]}.ACT`);
      if (!act) continue;
      const n = Math.round(Math.sqrt(f.data.length));
      if (n * n !== f.data.length) continue;
      const img = textureRgba(f.data, act.data);
      const id = rule.photo === "auto" ? autoPhoto(img) : rule.photo;
      reskin(img, photo(id, n, n), { radius: rule.radius ?? 3, keyed: !!rule.keyed });
      if (rule.keyed) for (let i = 0; i < img.rgba.length; i += 4) if (!img.rgba[i] && !img.rgba[i + 1] && !img.rgba[i + 2]) img.rgba[i + 3] = 0;
      const [raw, pal] = encodeTexture(m[1], img, !!rule.keyed);
      const note = { source: `${source}+ambientcg`, license: "permission+CC0-1.0", from: [...from(f.name), `content/photos/${id}.jpg`] };
      out.set(key, { ...raw, name: f.name, ...note });
      out.set(`ART/${m[1]}.ACT`, { ...pal, name: act.name, ...note });
    }
  }

  // The backdrop painted again from a CC0 panorama.
  if (spec.backdrop) {
    const { texture, model, pano, ...look } = spec.backdrop;
    const bin = await vfs.read(`MODELS\\${model}.BIN`);
    if (!bin) throw new Error(`${spec.id}: no backdrop model ${model}`);
    const img = paintBackdrop(decodeModel(bin, model), `${texture}.RAW`, 256, readImage(`${CONTENT_DIR}/photos/${pano}.jpg`), look);
    const [raw, pal] = encodeTexture(texture, img, true);
    const note = { source: "script:tracks+polyhaven", license: "CC0-1.0", from: [`content/photos/${pano}.jpg`] };
    out.set(`ART/${texture.toUpperCase()}.RAW`, { ...raw, ...note });
    out.set(`ART/${texture.toUpperCase()}.ACT`, { ...pal, ...note });
  }

  // The start grid and the music.
  const sitKey = [...out.keys()].find((k) => /^WORLD\/.*\.SIT$/i.test(k));
  const lvlKey = [...out.keys()].find((k) => /\.LVL$/i.test(k));
  const sit = out.get(sitKey), lvl = out.get(lvlKey);
  sit.data = bytesOf(refillGrid(latin1(sit.data)));
  lvl.data = bytesOf(renameMusic(latin1(lvl.data), spec.music));
  // The author's course as shipped; a value the builder cannot use is reported, not fixed (the track plays in MTM2).
  if (!checkCourse(sit.data)) console.warn(`${spec.id}: the course has values the course builder cannot use (as shipped)`);

  // A course map where the author's was a retail picture.
  if (spec.map) out.set(`UI/${spec.map}.PNG`, { name: `UI\\${spec.map}.PNG`, data: courseMap(sit.data), source: "script:tracks", license: "Apache-2.0" });
  return [...out.values()];
}

export async function entries() {
  const out = [];
  for (const spec of TRACKS) {
    for (const f of await buildTrack(spec)) out.push({ ...f, pod: `${spec.id}.POD` });
  }
  // The pack's tournament over three circuits and a rally.
  const cup = writeTrn({ name: "Free Pack Cup", descriptionFile: "omcup.txt", hasDrag: false, events: [
    { file: "ZO0NETTE.SIT", laps: 3 }, { file: "LAJULIA.SIT", laps: 3 }, { file: "LAKEBEDE.SIT", laps: 0 }, { file: "WNTCLIFS.SIT", laps: 3 },
  ] });
  out.push(
    { name: "TOURNEY\\OMCUP.TRN", data: new TextEncoder().encode(cup), source: "script:tracks" },
    { name: "TOURNEY\\OMCUP.TXT", data: new TextEncoder().encode("Four events on community tracks: Zo0NeTTe EURO, La Julia, Lakebed Extreme and Cliffside.\r\n"), source: "script:tracks" },
  );
  return out;
}
