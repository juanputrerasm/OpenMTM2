#!/usr/bin/env node
/*
  The free pack's audit (docs/STANDALONE_ASSETS.md, "Free pack"). Three checks over a set of PODs:

      node tools/content/audit.mjs [options] <pod> [<pod> ...]

  hash     Every entry is hashed and compared with every POD in the --against folders (default ~/games/mtm2, the
           folder the opt-in tests read). An entry with the same bytes as a file there is reported with where it
           came from. For the free pack any match fails; for a community POD under review the report is the list of
           entries to replace. Needs a local install, so it is skipped when no --against folder exists.
  closure  Only the given PODs are mounted, and the game's own loaders are run through them: the catalogue, every
           MTM2 track and truck, the cockpit, the loading screens, the effects, the shared models, and the fixed
           files and sounds of tools/content/fixed-names.mjs. Every name asked for and not found is a miss, except
           the optional ones. The free pack's acceptance is zero misses.
  ledger   Every entry has a row in the provenance ledger (--ledger, default content/PROVENANCE.json).

  Options:
      --check hash,closure,ledger   the checks to run (default: all three)
      --against <dir>               a folder of PODs to compare with (repeatable)
      --retail-only                 compare only with retail MTM2's 19 archives in those folders (known by their
                                    SHA-1, whatever they are called)
      --ledger <file>               the provenance ledger
      --json                        the report as JSON
      --verbose                     list every matching entry, not only the counts

  Exit status: 0 when every check run passed, 1 when one failed, 2 on bad arguments.
*/
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { openPod, podsInDir, hashIndex, sha1, vfsOf } from "./lib/pods.mjs";
import { recordingVfs } from "./lib/recording-vfs.mjs";
import { REQUIRED_FILES, REQUIRED_SOUNDS, isOptional } from "./fixed-names.mjs";
import { buildCatalog } from "../../src/worker/catalog.js";
import { buildTrackRender } from "../../src/worker/track-build.js";
import { buildTruckPreview } from "../../src/worker/preview-build.js";
import { loadCockpit } from "../../src/worker/cockpit-art.js";
import { loadingScreen } from "../../src/worker/screen-art.js";
import { loadEffectsArt } from "../../src/worker/effects-art.js";
import { truckEnvMap } from "../../src/worker/env-map.js";
import { loadRaceVehicles } from "../../src/worker/track-build.js";
import { createPaletteResolver } from "../../src/worker/palette-resolver.js";
import { findSound, soundStem } from "../../src/worker/sound-file.js";
import { parseMtmAmbientSounds } from "../../src/vendor/openphotex/mtm/sound.js";
import { parseMtmSun } from "../../src/vendor/openphotex/mtm/sun.js";
import { normalizePodPath } from "../../src/vendor/openphotex/pod/paths.js";
import { CONTENT_DIR } from "./paths.mjs";

/**
 * Retail MTM2's 19 archives, by the SHA-1 of the whole file. A POD is retail by its bytes, not its name: Community
 * Patches rebuild STARTUP, SOUND, TRUCK2 and UI under the same names. Hashes of the files, not their contents.
 */
export const RETAIL_ARCHIVES = Object.freeze({
  "03c39218906a9c9dec507cb0146962e7827e803b": "ALASKA.POD", "7f08e0b54959b9e54db86238752e2e3ade0318e3": "AZTEC.POD",
  "8e8d7e646b046c1e9a21b8b863bdb2d525a270f5": "BAJA.POD", "08a2e41a40b0350e4559cc74c22bb6d2256c070f": "COCKPIT.POD",
  "b3eafbcc34958af381598f49acefb52d0c48cc1a": "CRAZY98.POD", "3eced3069bf0adc540617599ddf872ec81b6bb03": "JUNK.POD",
  "b9d8b5ae485ed4981fe8951b90cdb29bddbb2082": "MAIN.POD", "25dfbfb8ff966d1bedc8c48b8945446eb82f21b1": "MUSIC.POD",
  "ee4a9e56df36875d1fd21ff240acc7d79ebbb87a": "OUTBACK.POD", "4dc80ee3dda838dad27bbfb1b885dbeaaa1649ea": "ROCKQRY.POD",
  "630a118026d0e7a9b7c9d3fcb252b3a22ac30aab": "SNAKE.POD", "da37db1eb87905998b5878851e3335639402c35c": "SOUND.POD",
  "a8feba9635554293f2a8aaaec0eaa09c0a826850": "STARTUP.POD", "d9e0502e60b71870b6f47657a6b10162be5714a0": "SUMMIT1.POD",
  "b69a49c7cc549dcca8b4f393154e486e59f43542": "SUMMIT2.POD", "fcc6645b699e1002e5207bd46bf60490d5b11d67": "SUMMIT3.POD",
  "2772c453548ee724f273fbad3d2791ac06232e39": "TPARK.POD", "aa1b6f7be86069b551778368de01ce07852e9c1f": "TRUCK2.POD",
  "f9d51e09fbd72e0f7e7744ac7a5500bf735deb31": "UI.POD",
});

/** Bytes too plain to be anyone's work: under 8 bytes, or one value repeated. */
export const isTrivial = (bytes) => bytes.length < 8 || bytes.every((b) => b === bytes[0]);

/** Whether a reference POD is retail MTM2's: by its bytes, or flagged so by the caller (`pod.retail`). */
const isRetail = (pod) => pod.retail ?? Object.hasOwn(RETAIL_ARCHIVES, sha1(pod.bytes));

export const DEFAULT_LEDGER = `${CONTENT_DIR}/PROVENANCE.json`;
const DEFAULT_AGAINST = join(process.env.OPENMTM2_GAMES ?? join(process.env.HOME ?? "", "games"), "mtm2");

/** Entries of `pods` whose bytes are in one of `reference` (other files than the audited ones). */
export function hashCheck(pods, reference, { retailOnly = false } = {}) {
  const audited = new Set(pods.map((p) => resolve(p.path)));
  // Each reference POD labelled by its retail name when it is retail ("SOUND.POD.OLD.POD" is the retail SOUND.POD).
  const ref = reference.filter((p) => !audited.has(resolve(p.path))).map((p) => {
    const retail = isRetail(p);
    // A community archive under a retail name (a Community Patch's TRUCK2.POD) is labelled apart, so its matches are
    // never counted as retail ones.
    const retailName = Object.values(RETAIL_ARCHIVES).includes(p.name);
    return { ...p, retail, label: retail ? RETAIL_ARCHIVES[sha1(p.bytes)] ?? p.name : retailName ? `${p.name} (not retail)` : p.name };
  }).filter((p) => !retailOnly || p.retail);
  const retailLabels = new Set(ref.filter((p) => p.retail).map((p) => p.label));
  const index = hashIndex(ref.map((p) => ({ ...p, name: p.label })));
  const report = pods.map((pod) => {
    const matches = [];
    for (const entry of pod.archive.entries) {
      const bytes = pod.read(entry);
      // Trivial data matches by necessity, not by copying: a file of one repeated byte (the 78-byte ZERO.RAW, the empty
      // ground-box grids) or a few bytes (an empty list's "0").
      if (isTrivial(bytes)) continue;
      const hits = index.get(sha1(bytes));
      if (hits) matches.push({ entry: entry.name, from: hits.map((h) => `${h.pod}:${h.entry}`) });
    }
    const bySource = {};
    for (const m of matches) {
      const sources = m.from.map((f) => f.split(":")[0]);
      // Credited to a retail archive when any holds it, else to the first.
      const source = sources.find((x) => retailLabels.has(x)) ?? sources[0];
      bySource[source] = (bySource[source] ?? 0) + 1;
    }
    const retail = matches.filter((m) => m.from.some((f) => retailLabels.has(f.split(":")[0]))).length;
    return { pod: pod.name, entries: pod.archive.entries.length, matching: matches.length, retail, bySource, matches };
  });
  // Community content is the pack's source, so only a retail match fails it.
  return { reference: ref.map((p) => p.label), report, ok: report.every((r) => r.retail === 0) };
}

/** Every sound name in a parsed `SOUNDnnn.TXT`. */
const ambienceSounds = (table) => [...(table?.oneShots ?? []), ...(table?.loops ?? [])].map((s) => s.wav).filter(Boolean);

/** The game's loaders through only `pods`: what they asked for and did not find. */
export async function closureCheck(pods) {
  const rec = recordingVfs(vfsOf(pods));
  const vfs = rec.vfs;
  const failures = [];
  const soundNames = new Set(REQUIRED_SOUNDS);
  const attempt = async (label, run) => {
    try { await run(); } catch (err) { failures.push(`${label}: ${err.message}`); }
  };

  const catalog = await buildCatalog(vfs);
  failures.push(...catalog.problems);
  const tracks = catalog.tracks.filter((t) => t.game === "MTM2");
  const trucks = catalog.trucks;

  for (const track of tracks) {
    await attempt(track.path, async () => {
      const raceType = track.raceType === "unsupported" ? "circuit" : track.raceType === "freeroam" ? "circuit" : track.raceType;
      const build = await buildTrackRender(vfs, track.path, { raceType, truckFiles: [] });
      for (const p of build.problems ?? []) failures.push(`${track.path}: ${p}`);
      if (build.musicName) soundNames.add(soundStem(build.musicName));
      for (const s of build.soundObjects ?? []) if (s.sound) soundNames.add(soundStem(s.sound));
      for (const b of build.sim?.boxes ?? []) if (b.hitSound) soundNames.add(soundStem(b.hitSound));
    });
    if (track.ambientSound != null) {
      const bytes = await vfs.read(`DATA\\SOUND${String(Number(track.ambientSound)).padStart(3, "0")}.TXT`);
      for (const name of ambienceSounds(bytes && parseMtmAmbientSounds(bytes))) soundNames.add(soundStem(name));
    }
    for (const stem of [track.logoBmp, track.mapBmp]) {
      if (stem) vfs.find(`UI\\${stem}.BMP`) ?? vfs.find(`UI\\${stem}.PNG`);
    }
  }
  for (const truck of trucks) {
    await attempt(truck.path, async () => {
      const preview = await buildTruckPreview(vfs, truck.file, { winner: true });
      if (!preview.truck) failures.push(`${truck.path}: the truck did not build`);
    });
    for (const clip of truck.waves ?? []) if (clip) soundNames.add(soundStem(clip));
  }
  await attempt("cockpit", async () => { if (!(await loadCockpit(vfs))) failures.push("cockpit: did not load"); });
  for (const raceType of ["circuit", "summit"]) {
    await attempt(`loading screen ${raceType}`, async () => {
      if (!(await loadingScreen(vfs, { raceType }))) failures.push(`loading screen ${raceType}: did not load`);
    });
  }
  await attempt("effects", () => loadEffectsArt(vfs));
  await attempt("reflection", () => truckEnvMap(vfs, 0));
  await attempt("race vehicles", () => loadRaceVehicles(vfs, createPaletteResolver(vfs, "MTM2", null)));
  for (const path of REQUIRED_FILES) vfs.find(path);
  // The lens flare's textures, as SUN.TXT names them (worker/asset-worker.js `flare`).
  const sunText = await vfs.read("DATA\\SUN.TXT");
  if (sunText) for (const layer of parseMtmSun(sunText).layers) {
    const stem = layer.texture.replace(/\.raw$/i, "").toUpperCase();
    vfs.find(`ART\\${stem}.RAW`);
    vfs.find(`ART\\${stem}.ACT`);
  }
  const silent = [];
  for (const stem of soundNames) if (!(await findSound(vfs, stem))) silent.push(stem);

  // Sounds are checked by stem below, all their spellings at once.
  const misses = rec.realMisses().filter((p) => !p.startsWith("SOUND/") && !isOptional(p));
  const sounds = silent.filter((s) => !isOptional(`SOUND\\${s}.WAV`)).sort();
  return {
    tracks: tracks.map((t) => t.path), trucks: trucks.map((t) => t.path),
    misses, silentSounds: sounds, failures,
    ok: misses.length === 0 && sounds.length === 0 && failures.length === 0 && tracks.length > 0 && trucks.length > 0,
  };
}

/**
 * Entries with no row in the ledger, and rows without a source or a license. The ledger is
 * `{ files: { "<path>" | "<POD>:<path>": { source, license, ... } } }`, paths in either slash and any case.
 */
export function ledgerCheck(pods, ledger) {
  const keyOf = (key) => {
    const at = key.indexOf(":");
    return at > 0 && /\.(POD|EPD)$/i.test(key.slice(0, at))
      ? `${key.slice(0, at).toUpperCase()}:${normalizePodPath(key.slice(at + 1))}`
      : normalizePodPath(key);
  };
  const rows = new Map(Object.entries(ledger?.files ?? {}).map(([k, v]) => [keyOf(k), v]));
  const missing = [];
  const incomplete = [];
  for (const pod of pods) {
    for (const entry of pod.archive.entries) {
      const path = normalizePodPath(entry.name);
      const row = rows.get(`${pod.name}:${path}`) ?? rows.get(path);
      if (!row) missing.push(`${pod.name}:${path}`);
      else if (!row.source || !row.license) incomplete.push(`${pod.name}:${path}`);
    }
  }
  return { missing, incomplete, ok: missing.length === 0 && incomplete.length === 0 };
}

function parseArgs(argv) {
  const opts = { checks: ["hash", "closure", "ledger"], against: [], retailOnly: false, ledger: DEFAULT_LEDGER, json: false, verbose: false, pods: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--check") opts.checks = String(argv[++i] ?? "").split(",").filter(Boolean);
    else if (a === "--against") opts.against.push(argv[++i]);
    else if (a === "--retail-only") opts.retailOnly = true;
    else if (a === "--ledger") opts.ledger = argv[++i];
    else if (a === "--json") opts.json = true;
    else if (a === "--verbose") opts.verbose = true;
    else if (a === "--help" || a === "-h") return null;
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else opts.pods.push(a);
  }
  if (!opts.against.length) opts.against.push(DEFAULT_AGAINST);
  if (opts.checks.some((c) => !["hash", "closure", "ledger"].includes(c))) throw new Error(`unknown check in ${opts.checks}`);
  return opts;
}

async function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (err) { console.error(err.message); process.exit(2); }
  if (!opts || !opts.pods.length) {
    console.error("usage: node tools/content/audit.mjs [--check hash,closure,ledger] [--against <dir>] [--retail-only] [--ledger <file>] [--json] [--verbose] <pod>...");
    process.exit(2);
  }
  const pods = opts.pods.map(openPod);
  const out = {};
  if (opts.checks.includes("hash")) {
    const dirs = opts.against.filter((d) => existsSync(d));
    if (!dirs.length) out.hash = { skipped: `none of ${opts.against.join(", ")} exists` };
    else out.hash = hashCheck(pods, dirs.flatMap((d) => podsInDir(d, { warn: (w) => console.error(`warning: ${w}`) })), { retailOnly: opts.retailOnly });
  }
  if (opts.checks.includes("closure")) out.closure = await closureCheck(pods);
  if (opts.checks.includes("ledger")) {
    const ledger = existsSync(opts.ledger) ? JSON.parse(readFileSync(opts.ledger, "utf8")) : null;
    out.ledger = ledgerCheck(pods, ledger);
  }
  const ok = Object.values(out).every((r) => r.skipped || r.ok);
  if (opts.json) console.log(JSON.stringify({ ok, ...out }, null, 2));
  else printReport(out, opts);
  process.exit(ok ? 0 : 1);
}

function printReport(out, { verbose }) {
  if (out.hash?.skipped) console.log(`hash: skipped (${out.hash.skipped})`);
  else if (out.hash) {
    console.log(`hash: compared with ${out.hash.reference.length} PODs`);
    for (const r of out.hash.report) {
      const sources = Object.entries(r.bySource).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ");
      console.log(`  ${r.pod}: ${r.entries} entries, ${r.matching} identical to another POD (${r.retail} retail)${sources ? `: ${sources}` : ""}`);
      if (verbose) for (const m of r.matches) console.log(`    ${m.entry}  =  ${m.from.join(", ")}`);
    }
  }
  if (out.closure) {
    const c = out.closure;
    console.log(`closure: ${c.tracks.length} tracks, ${c.trucks.length} trucks, ${c.misses.length} missing files, ${c.silentSounds.length} missing sounds, ${c.failures.length} failures`);
    const list = (label, items) => { if (items.length) console.log(`  ${label}:\n${items.slice(0, verbose ? Infinity : 40).map((s) => `    ${s}`).join("\n")}${!verbose && items.length > 40 ? `\n    ... ${items.length - 40} more (--verbose)` : ""}`); };
    list("missing", c.misses);
    list("sounds", c.silentSounds);
    list("failures", c.failures);
  }
  if (out.ledger) {
    console.log(`ledger: ${out.ledger.missing.length} entries without a row, ${out.ledger.incomplete.length} rows without source or license`);
    if (verbose) for (const m of [...out.ledger.missing, ...out.ledger.incomplete]) console.log(`    ${m}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
