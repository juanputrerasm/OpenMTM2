#!/usr/bin/env node
/*
  Build the free pack (docs/STANDALONE_ASSETS.md, "Free pack"):

      node tools/content/build.mjs [--out <dir>] (default: the site's freepack/, tools/content/paths.mjs) [--only <generator>,...]

  Every generator in tools/content/gen returns entries `{ name, data, source, license?, from?, pod? }`: the path in the
  archive, its bytes, where it came from (a `sources` id of the ledger, freepack/src/PROVENANCE.json, or `script:<generator>`), its
  license (Apache-2.0 for the project's own scripts, by default), the inputs it was made from, and the archive it goes
  in (by default the generator's archive, POD_OF). The build writes each archive, `pack.json` (name, size and SHA-1 of each), `POD.INI`
  (the archives in mount order, as an MTM2 folder lists them, for OpenMetalCrush), `openmtm2-freepack.zip` (POD.INI and
  every archive, the site's one-file download) and the ledger's `files` table; the ledger's `sources` are written by hand and kept.

  The pack's version is a digest of its archives, so it changes exactly when their bytes do.
*/
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { writePod1 } from "../../src/vendor/openphotex/pod/write.js";
import { normalizePodPath } from "../../src/vendor/openphotex/pod/paths.js";
import { CONTENT_DIR, FREE_PACK_DIR } from "./paths.mjs";
import { writeZip } from "./lib/zip.mjs";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);
const LEDGER = join(CONTENT_DIR, "PROVENANCE.json");
/** The whole pack in one download: POD.INI and every archive, for an MTM2 folder or any game that mounts PODs. */
export const FREE_PACK_ZIP = "openmtm2-freepack.zip";
const GENERATORS = Object.freeze(["screens", "cockpit", "cockpit3d", "effects", "sky", "models", "garage", "audio", "music", "trackprops", "truckparts", "trucks", "tracks"]);
/**
 * The archive each generator fills, after the retail archive holding the same kind of file: OSTARTUP (STARTUP and UI:
 * loading screens, effects, sky, shared models, the props the tracks share), OCOCKPIT (the finder and Fila's 3D
 * cockpit), OSOUND, OMUSIC, OTRUCKS2 (the trucks and their parts). Each track is an archive of its own (gen/tracks.mjs).
 */
export const POD_OF = Object.freeze({
  screens: "OSTARTUP.POD", effects: "OSTARTUP.POD", sky: "OSTARTUP.POD", models: "OSTARTUP.POD", garage: "OSTARTUP.POD", trackprops: "OSTARTUP.POD",
  cockpit: "OCOCKPIT.POD", cockpit3d: "OCOCKPIT.POD", audio: "OSOUND.POD", music: "OMUSIC.POD",
  truckparts: "OTRUCKS2.POD", trucks: "OTRUCKS2.POD",
  // The tracks name their own archives; the Free Pack Cup tournament they make goes with the base.
  tracks: "OSTARTUP.POD",
});
const sha1 = (bytes) => createHash("sha1").update(bytes).digest("hex");

/** Entries from every generator present in gen/ (a phase not written yet is skipped). */
export async function collectEntries(only = null) {
  const have = new Set(readdirSync(join(ROOT, "tools", "content", "gen")).map((f) => f.replace(/\.mjs$/, "")));
  const out = [];
  for (const name of GENERATORS) {
    if (only && !only.includes(name)) continue;
    if (!have.has(name)) continue;
    const mod = await import(`./gen/${name}.mjs`);
    const make = mod.entries ?? mod[`${name.replace(/s$/, "")}Entries`] ?? mod[`${name}Entries`];
    if (typeof make !== "function") throw new Error(`gen/${name}.mjs exports no entries()`);
    for (const e of await make()) out.push({ license: "Apache-2.0", pod: POD_OF[name], ...e, generator: name });
  }
  return out;
}

/** The archives: `{ name, bytes }[]`, entries grouped by `pod` in generator order. Duplicate paths in one POD fail. */
export function buildPods(entries) {
  const byPod = new Map();
  for (const e of entries) {
    if (!byPod.has(e.pod)) byPod.set(e.pod, new Map());
    const pod = byPod.get(e.pod), key = normalizePodPath(e.name);
    if (pod.has(key)) throw new Error(`${e.pod}: ${e.name} is made twice (gen/${pod.get(key).generator} and gen/${e.generator})`);
    pod.set(key, e);
  }
  return [...byPod].map(([name, files]) => ({
    name,
    bytes: writePod1("OpenMTM2 free pack", [...files.values()].map((e) => ({ name: e.name, data: e.data }))),
  }));
}

function main() {
  const args = process.argv.slice(2);
  const outAt = args.indexOf("--out"), onlyAt = args.indexOf("--only");
  const out = resolve(outAt >= 0 ? args[outAt + 1] : FREE_PACK_DIR);
  const only = onlyAt >= 0 ? args[onlyAt + 1].split(",") : null;
  return collectEntries(only).then((entries) => {
    const pods = buildPods(entries);
    // Only the last build's archives and lists go: the folder also holds the sources (src/) and the site's page.
    mkdirSync(out, { recursive: true });
    for (const name of readdirSync(out)) {
      if (/\.pod$/i.test(name) || name === "pack.json" || name === "POD.INI" || name === FREE_PACK_ZIP) rmSync(join(out, name), { force: true });
    }
    for (const pod of pods) writeFileSync(join(out, pod.name), pod.bytes);
    const files = pods.map((p) => ({ name: p.name, size: p.bytes.length, sha1: sha1(p.bytes) }));
    const version = sha1(files.map((f) => f.sha1).join("")).slice(0, 12);
    writeFileSync(join(out, "pack.json"), `${JSON.stringify({ format: 1, version, files }, null, 2)}\n`);
    const podIni = [String(files.length), ...files.map((f) => f.name), ""].join("\r\n");
    writeFileSync(join(out, "POD.INI"), podIni);
    const zip = writeZip([{ name: "POD.INI", data: Buffer.from(podIni) }, ...pods.map((p) => ({ name: p.name, data: p.bytes }))]);
    writeFileSync(join(out, FREE_PACK_ZIP), zip);
    // The ledger's files table, made afresh; its sources and licenses are kept. Only a whole build writes it: a few
    // generators (--only) would leave it with their files alone.
    if (!only) {
      const ledger = JSON.parse(readFileSync(LEDGER, "utf8"));
      ledger.files = Object.fromEntries(entries.map((e) => [`${e.pod}:${normalizePodPath(e.name).replace(/\//g, "\\")}`,
        { source: e.source, license: e.license, ...(e.from ? { from: e.from } : {}) }]).sort(([a], [b]) => a.localeCompare(b)));
      writeFileSync(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);
    }
    const mb = (n) => (n / 1048576).toFixed(1);
    for (const f of files) console.log(`${f.name}  ${mb(f.size)} MB  ${entries.filter((e) => e.pod === f.name).length} files`);
    console.log(`pack ${version}: ${mb(files.reduce((s, f) => s + f.size, 0))} MB in ${out}; ${FREE_PACK_ZIP} ${mb(zip.length)} MB`);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
