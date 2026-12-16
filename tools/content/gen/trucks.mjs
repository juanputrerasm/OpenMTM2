/*
  The free pack's eight trucks (FREETRK.POD): Cale's HD Truck Pack 2.1 bodies, tires and chassis
  (content/community/cale-hd-trucks.POD, taken in by tools/content/import-community.mjs, used with his permission and
  credit), repainted by content/trucks/repaints.json: every name, sponsor, maker's badge and mascot painted out, each
  truck's colours changed to its own scheme, and on some a painted graphic: flames, lightning or waves along the sides,
  camouflage or steel plate all over (`graphics`). No
  lettering: the trucks carry no names on the body (`decal` is still honoured if a truck asks for one).

  Every changed file is renamed (its first two letters become the truck's `code`, so the names keep their length and
  the models' texture references can be rewritten in place); unchanged files keep Cale's names. Parts that his pack
  shares with retail MTM2 (AXLE3.BIN, DRVSHAFT.BIN, the light sprites and cones, NEWAXLE, SHOCK2, BARDRV) are not in
  the source: gen/models.mjs makes the pack's own under those names.
*/
import { readFileSync } from "node:fs";
import { openPod, vfsOf } from "../lib/pods.mjs";
import { decodeModel } from "../../../src/worker/models.js";
import { parseBin } from "../../../src/vendor/openphotex/model/bin.js";
import { parseTruckManifest } from "../../../src/vendor/openphotex/truck/manifest.js";
import { encodeRawTexture } from "../../../src/vendor/openphotex/texture/encode.js";
import { textureRgba, surfaceMap, pointOf, maskOf, inpaint, recolor, applyDecal, applyGraphic, shrink } from "../lib/repaint.mjs";
import { loadFont } from "../lib/ttf.mjs";
import { CONTENT_DIR } from "../paths.mjs";

const ROOT = new URL("../../..", import.meta.url).pathname;
const SOURCE = `${CONTENT_DIR}/community/cale-hd-trucks.POD`;
const SPEC = JSON.parse(readFileSync(`${CONTENT_DIR}/trucks/repaints.json`, "utf8"));
const POD = "OTRUCKS2.POD";

/** `{ id, name }` of each truck, in grid order (gen/tracks.mjs fills start grids from it). */
export const TRUCKS = Object.freeze(SPEC.trucks.map((t) => Object.freeze({ id: t.id, name: t.name })));

const fonts = new Map();
const fontOf = (file) => {
  if (!fonts.has(file)) fonts.set(file, loadFont(`${CONTENT_DIR}/fonts/${file}`));
  return fonts.get(file);
};

/** `bytes` with every case-insensitive occurrence of `from` (ASCII) replaced by `to` of the same length. */
export function replaceName(bytes, from, to) {
  if (from.length !== to.length) throw new Error(`${from} -> ${to}: names must keep their length`);
  const out = new Uint8Array(bytes);
  const f = from.toUpperCase();
  for (let i = 0; i + f.length <= out.length; i++) {
    let hit = true;
    for (let k = 0; k < f.length && hit; k++) {
      const c = out[i + k];
      hit = (c >= 97 && c <= 122 ? c - 32 : c) === f.charCodeAt(k);
    }
    if (!hit) continue;
    for (let k = 0; k < f.length; k++) out[i + k] = to.charCodeAt(k);
    i += f.length - 1;
  }
  return out;
}

const textureNamesOf = (bin) => [...new Set(parseBin(bin).faces.map((f) => f.textureName?.toUpperCase().replace(/\.RAW$/, "")).filter(Boolean))];

/** The body's sides (faces turned sideways), in feet in the game frame: `{ z0, z1, y0, y1 }`. */
function sideBounds(model) {
  const b = { z0: Infinity, z1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const m of model.meshes) {
    const P = m.positions, N = m.normals;
    for (let t = 0; t < P.length / 9; t++) {
      if (Math.abs(N[t * 9]) < 0.4) continue;
      for (let k = 0; k < 3; k++) {
        const y = P[t * 9 + k * 3 + 1], z = -P[t * 9 + k * 3 + 2];
        b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
      }
    }
  }
  return b;
}

/** One truck's repainted files: `{ files: [{ name, data, source, from? }], renamed: Map }`. */
export async function repaintTruck(spec, vfs) {
  const trkBytes = await vfs.read(`TRUCK\\${spec.from}.TRK`);
  if (!trkBytes) throw new Error(`${spec.from}.TRK is not in ${SOURCE}`);
  const { manifest } = parseTruckManifest(trkBytes, spec.from);
  const base = manifest.truckModelBaseName.replace(/\.bin$/i, "").toUpperCase();
  const rename = (stem) => `${spec.code}${stem.slice(2)}`;
  const model = decodeModel(await vfs.read(`MODELS\\${base}.BIN`), base);
  const bodyTextures = textureNamesOf(await vfs.read(`MODELS\\${base}.BIN`));

  // What changes: the body's own textures (the lettering may cross any of them), every texture with something painted
  // out, and `recolorAlso`. All of them take the colour rules.
  const changed = new Set([...Object.keys(spec.erase ?? {}), ...(spec.recolorAlso ?? [])]);
  for (const t of bodyTextures) if (t.startsWith(base.slice(0, 4))) changed.add(t);

  // The decal's centre (when the truck has lettering): where the old name was, on the body.
  let decal = null;
  if (spec.decal) {
    let at = spec.decal.at;
    if (!at && spec.decal.anchor) {
      const [tex, x, y] = spec.decal.anchor;
      const raw = await vfs.read(`ART\\${tex}.RAW`);
      const n = Math.round(Math.sqrt(raw.length));
      const hit = pointOf(surfaceMap(model, `${tex}.RAW`, n, n, 1), x, y);
      if (!hit) throw new Error(`${spec.id}: the decal anchor ${tex} ${x},${y} is on no face`);
      at = [hit.pos[1] + (spec.decal.dy ?? 0), hit.pos[2] + (spec.decal.dz ?? 0)];
    }
    decal = { ...spec.decal, at };
  }
  const graphics = [spec.graphic, ...(spec.graphics ?? [])].filter(Boolean);
  const bounds = graphics.length ? sideBounds(model) : null;

  const files = [];
  const renamed = new Map();
  const credit = { source: "cale-hd-trucks", license: "permission" };
  for (const stem of changed) {
    const raw = await vfs.read(`ART\\${stem}.RAW`), act = await vfs.read(`ART\\${stem}.ACT`);
    if (!raw || !act) throw new Error(`${spec.id}: ${stem} is not in the source`);
    const img = textureRgba(raw, act);
    // A rectangle with a fifth value, a colour, is painted flat with it (a panel that was all logo); the others are
    // filled from around them.
    const erase = spec.erase?.[stem] ?? [];
    const smooth = erase.filter((r) => r.length === 4), flat = erase.filter((r) => r.length === 5);
    if (smooth.length) inpaint(img, maskOf(img.width, img.height, smooth));
    for (const [x0, y0, x1, y1, colour] of flat) {
      const c = [1, 3, 5].map((k) => parseInt(colour.slice(k, k + 2), 16));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) img.rgba.set(c, (y * img.width + x) * 4);
    }
    // `textureRecolor` gives a texture rules of its own in place of the truck's (Riptide's shocks, black as every truck's).
    const rules = spec.textureRecolor?.[stem] ?? spec.recolor;
    if (rules?.length) recolor(img, rules);
    if (bodyTextures.includes(stem) && (decal || graphics.length)) {
      const surface = surfaceMap(model, `${stem}.RAW`, img.width, img.height);
      for (const g of graphics) applyGraphic(img, surface, g, bounds);
      if (decal) applyDecal(img, surface, decal, fontOf(decal.font));
    }
    const to = rename(stem);
    renamed.set(stem, to);
    const enc = encodeRawTexture(img.rgba, img.width, img.height);
    const from = [`content/community/cale-hd-trucks.POD:ART\\${stem}.RAW`];
    files.push({ name: `ART\\${to}.RAW`, data: enc.raw, ...credit, from }, { name: `ART\\${to}.ACT`, data: enc.act, ...credit, from });
    // The far detail levels' small copy.
    const lod = await vfs.read(`ART\\${stem}L.RAW`);
    if (lod) {
      const small = shrink(img, Math.round(Math.sqrt(lod.length)));
      const e = encodeRawTexture(small.rgba, small.width, small.height);
      renamed.set(`${stem}L`, `${to}L`);
      files.push({ name: `ART\\${to}L.RAW`, data: e.raw, ...credit, from }, { name: `ART\\${to}L.ACT`, data: e.act, ...credit, from });
    }
  }

  // Textures recoloured under their own names (`retint`: the tires' rims, whose models are shared unchanged).
  for (const [stem, rules] of Object.entries(spec.retint ?? {})) {
    for (const s of [stem, `${stem}L`]) {
      const raw = await vfs.read(`ART\\${s}.RAW`), act = await vfs.read(`ART\\${s}.ACT`);
      if (!raw || !act) { if (s === stem) throw new Error(`${spec.id}: ${stem} is not in the source`); continue; }
      const enc = encodeRawTexture(recolor(textureRgba(raw, act), rules).rgba, Math.round(Math.sqrt(raw.length)), raw.length / Math.round(Math.sqrt(raw.length)));
      const from = [`content/community/cale-hd-trucks.POD:ART\\${s}.RAW`];
      files.push({ name: `ART\\${s}.RAW`, data: enc.raw, ...credit, from }, { name: `ART\\${s}.ACT`, data: enc.act, ...credit, from });
    }
  }

  // The body models at each detail level, their texture names rewritten; other models are shared unchanged.
  const newBase = rename(base);
  for (const suffix of ["", "0", "1", "2"]) {
    let bin = await vfs.read(`MODELS\\${base}${suffix}.BIN`);
    if (!bin) continue;
    for (const [a, b] of renamed) bin = replaceName(bin, `${a}.RAW`, `${b}.RAW`);
    files.push({ name: `MODELS\\${newBase}${suffix}.BIN`, data: bin, ...credit, from: [`content/community/cale-hd-trucks.POD:MODELS\\${base}${suffix}.BIN`] });
  }

  // The manifest: the new name, body and texture names; the announcer's name clips are the pack's (gen/audio.mjs).
  let text = new TextDecoder("latin1").decode(trkBytes).replace(/\r/g, "");
  const lines = text.split("\n");
  lines[lines.findIndex((l) => /truckName$/i.test(l.trim())) + 1] = spec.name;
  lines[lines.findIndex((l) => /^truckModelBaseName$/i.test(l.trim())) + 1] = `${newBase.toLowerCase()}.bin`;
  const waveAt = lines.findIndex((l) => /^Wave File$/i.test(l.trim()));
  if (waveAt >= 0) for (let k = 0; k < 3; k++) lines[waveAt + 1 + k] = `${spec.id}${"FUD"[k]}.WAV`;
  text = lines.join("\r\n");
  for (const [a, b] of renamed) text = text.replace(new RegExp(`\\b${a}\\.raw\\b`, "gi"), `${b.toLowerCase()}.raw`);
  files.push({ name: `TRUCK\\${spec.id}.TRK`, data: new TextEncoder().encode(text), ...credit, from: [`content/community/cale-hd-trucks.POD:TRUCK\\${spec.from}.TRK`] });
  return { files, renamed, manifest };
}

export async function entries() {
  const pod = openPod(SOURCE);
  const vfs = vfsOf([pod]);
  const out = new Map();
  const changedSources = new Set();
  for (const spec of SPEC.trucks) {
    const { files, renamed } = await repaintTruck(spec, vfs);
    for (const s of renamed.keys()) changedSources.add(`${spec.from}:${s}`);
    for (const f of files) out.set(f.name.toUpperCase(), { ...f, pod: POD });
  }
  // Everything else the trucks use, as Cale made it: tires, wheels, shocks, headers, chassis parts.
  for (const e of pod.archive.entries) {
    const name = e.name.toUpperCase();
    if (/^TRUCK\\/.test(name)) continue;
    if (out.has(name)) continue;
    out.set(name, { name: e.name, data: pod.read(e), source: "cale-hd-trucks", license: "permission", pod: POD });
  }
  // A source model or texture no repainted truck still uses is dropped (its trademarks would ship otherwise).
  const used = new Set();
  for (const f of out.values()) {
    if (/\.BIN$/i.test(f.name)) for (const t of textureNamesOf(f.data)) used.add(t);
    if (/\.TRK$/i.test(f.name)) {
      const { manifest } = parseTruckManifest(f.data, f.name);
      const tire = (manifest.tireModelBaseName ?? "").toUpperCase();
      for (const t of [manifest.shockTextureName, manifest.barTextureName, ...(manifest.lights ?? []).flatMap((l) => [l.coneTexture, l.sourceBitmap])]) {
        if (t) used.add(t.toUpperCase().replace(/\.RAW$/, ""));
      }
      used.add(`BIN:${manifest.truckModelBaseName.replace(/\.bin$/i, "").toUpperCase()}`);
      used.add(`TIRE:${tire}`);
    }
  }
  const keep = (f) => {
    const m = /^ART\\(.+)\.(RAW|ACT)$/i.exec(f.name);
    if (m) return used.has(m[1].toUpperCase());
    const b = /^MODELS\\(.+)\.BIN$/i.exec(f.name);
    if (b) {
      const stem = b[1].toUpperCase();
      return [...used].some((u) => (u.startsWith("BIN:") && stem.startsWith(u.slice(4)) && /^\d?$/.test(stem.slice(u.length - 4)))
        || (u.startsWith("TIRE:") && stem.startsWith(u.slice(5))));
    }
    return true;
  };
  return [...out.values()].filter(keep).sort((a, b) => a.name.localeCompare(b.name));
}
