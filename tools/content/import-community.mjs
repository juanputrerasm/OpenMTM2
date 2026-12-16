/*
  Takes the files the free pack uses out of a community POD into the pack's sources, `freepack/src/community/<id>.POD` (tools/content/paths.mjs) (docs/STANDALONE_ASSETS.md,
  "Free pack"), their bytes unchanged. Entries with the same bytes as retail MTM2 are left behind (the pack supplies
  its own files under those names), so what is committed is the author's work only.

    node tools/content/import-community.mjs trucks <TRUCK2.POD> <id> <TRK stem>...   a truck pack's trucks, whole
    node tools/content/import-community.mjs track <track.pod> <id>                   a track POD, whole
    node tools/content/import-community.mjs files <any.pod> <id> <pattern>...        the entries matching the patterns
                                                                                     (* and ?, full paths: MODELS\\X*.BIN)

  The retail reference is the local install (`~/games/mtm2`, or OPENMTM2_GAMES), matched by bytes
  (audit.mjs RETAIL_ARCHIVES).
*/
import { readdirSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { openPod, hashIndex, sha1, vfsOf } from "./lib/pods.mjs";
import { RETAIL_ARCHIVES, isTrivial } from "./audit.mjs";
import { parseBin } from "../../src/vendor/openphotex/model/bin.js";
import { parseTruckManifest } from "../../src/vendor/openphotex/truck/manifest.js";
import { writePod1 } from "../../src/vendor/openphotex/pod/write.js";
import { normalizePodPath } from "../../src/vendor/openphotex/pod/paths.js";
import { encodeIndexed } from "./lib/indexed.mjs";
import { CONTENT_DIR } from "./paths.mjs";

const ROOT = new URL("../..", import.meta.url).pathname;
const GAMES = join(process.env.OPENMTM2_GAMES ?? join(process.env.HOME ?? "", "games"), "mtm2");

export function retailIndex(dir = GAMES) {
  if (!existsSync(dir)) throw new Error(`no MTM2 install at ${dir} to tell retail files apart (set OPENMTM2_GAMES)`);
  const pods = readdirSync(dir).filter((f) => /\.pod$/i.test(f)).map((f) => openPod(join(dir, f)))
    .filter((p) => Object.hasOwn(RETAIL_ARCHIVES, sha1(p.bytes)));
  return hashIndex(pods);
}

/** Every file a truck's manifest reaches: the manifest, body and tire models at every detail, their textures, lights. */
export async function truckFiles(vfs, stem) {
  const names = new Set();
  const trk = `TRUCK\\${stem}.TRK`;
  const bytes = await vfs.read(trk);
  if (!bytes) throw new Error(`no ${trk}`);
  names.add(trk);
  const { manifest } = parseTruckManifest(bytes, stem);
  const bins = [];
  const body = manifest.truckModelBaseName.replace(/\.bin$/i, "").toUpperCase();
  bins.push(body, `${body}0`, `${body}1`, `${body}2`);
  const tire = (manifest.tireModelBaseName ?? "").toUpperCase();
  for (const lod of ["08", "10", "16"]) for (const side of ["L", "R", "FL", "FR", "RL", "RR"]) bins.push(`${tire}${lod}${side}`);
  if (manifest.axleModelName) bins.push(manifest.axleModelName.replace(/\.bin$/i, "").toUpperCase());
  bins.push("DRVSHAFT");
  const textures = new Set();
  for (const b of bins) {
    const path = `MODELS\\${b}.BIN`;
    const data = await vfs.read(path);
    if (!data) continue;
    names.add(path);
    for (const f of parseBin(data).faces) if (f.textureName) textures.add(f.textureName.toUpperCase().replace(/\.RAW$/, ""));
  }
  for (const t of [manifest.shockTextureName, manifest.barTextureName]) if (t) textures.add(t.toUpperCase().replace(/\.RAW$/, ""));
  for (const light of manifest.lights ?? []) for (const t of [light.coneTexture, light.sourceBitmap]) if (t) textures.add(String(t).toUpperCase().replace(/\.RAW$/, ""));
  for (const t of textures) for (const ext of ["RAW", "ACT"]) names.add(`ART\\${t}.${ext}`);
  return { names: [...names], manifest };
}

function keep(pod, names, retail) {
  const byName = new Map(pod.archive.entries.map((e) => [normalizePodPath(e.name), e]));
  const kept = [], retailOnes = [], missing = [], seen = new Set();
  for (const name of names) {
    // A POD may list a path twice; the game reads the first (src/worker/vfs.js), so only that one is taken.
    const key = normalizePodPath(name);
    if (seen.has(key)) continue;
    seen.add(key);
    const e = byName.get(normalizePodPath(name));
    if (!e) { missing.push(name); continue; }
    const data = pod.read(e);
    if (!isTrivial(data) && retail.has(sha1(data))) { retailOnes.push(name); continue; }
    kept.push({ name: e.name, data });
  }
  // A texture of the author's whose palette is byte for byte a retail one: drawn again on a palette of its own (black,
  // the colour key, kept as index 0 so cutouts stay cut), so neither file is retail and the art looks the same.
  const requantized = [];
  for (const act of [...retailOnes]) {
    const m = /^(.*)\.ACT$/i.exec(act);
    if (!m) continue;
    const rawAt = kept.findIndex((k) => normalizePodPath(k.name) === normalizePodPath(`${m[1]}.RAW`));
    if (rawAt < 0) continue;
    const raw = kept[rawAt].data, pal = pod.read(byName.get(normalizePodPath(act)));
    const n = Math.round(Math.sqrt(raw.length));
    if (n * n !== raw.length) continue;
    const rgba = new Uint8Array(raw.length * 4);
    let black = false;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i] * 3, r = pal[c], g = pal[c + 1], b = pal[c + 2];
      const key = r === 0 && g === 0 && b === 0;
      black ||= key;
      rgba.set([r, g, b, key ? 0 : 255], i * 4);
    }
    const enc = encodeIndexed(rgba, n, n, { keyed: black });
    kept[rawAt] = { name: kept[rawAt].name, data: enc.raw };
    kept.push({ name: byName.get(normalizePodPath(act)).name, data: enc.act });
    retailOnes.splice(retailOnes.indexOf(act), 1);
    requantized.push(act);
  }
  return { kept, retailOnes, missing, requantized };
}

async function main() {
  const [kind, src, id, ...stems] = process.argv.slice(2);
  if (!kind || !src || !id) {
    console.error("usage: node tools/content/import-community.mjs trucks <pod> <id> <TRK stem>... | track <pod> <id> | files <pod> <id> <pattern>...");
    process.exit(1);
  }
  const retail = retailIndex();
  const pod = openPod(src);
  let names;
  if (kind === "trucks") {
    const vfs = vfsOf([pod]);
    const all = new Set();
    for (const s of stems) for (const n of (await truckFiles(vfs, s.toUpperCase())).names) all.add(n);
    names = [...all];
  } else if (kind === "files") {
    const res = stems.map((p) => new RegExp(`^${normalizePodPath(p).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i"));
    names = pod.archive.entries.map((e) => e.name).filter((n) => res.some((re) => re.test(normalizePodPath(n))));
  } else {
    names = pod.archive.entries.map((e) => e.name);
  }
  const { kept, retailOnes, missing, requantized } = keep(pod, names, retail);
  mkdirSync(join(CONTENT_DIR, "community"), { recursive: true });
  const out = join(CONTENT_DIR, "community", `${id}.POD`);
  writeFileSync(out, writePod1(`OpenMTM2 free pack source: ${id}`, kept.sort((a, b) => a.name.localeCompare(b.name))));
  console.log(`${out}: ${kept.length} files kept, ${retailOnes.length} retail left out, ${missing.length} not in the POD`);
  if (retailOnes.length) console.log(`retail (the pack supplies these): ${retailOnes.map((n) => n.replace(/^.*\\/, "")).sort().join(" ")}`);
  if (requantized.length) console.log(`retail palettes replaced (their textures drawn again): ${requantized.map((n) => n.replace(/^.*\\/, "")).sort().join(" ")}`);
  if (missing.length) console.log(`not in the POD: ${missing.map((n) => n.replace(/^.*\\/, "")).sort().join(" ")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
