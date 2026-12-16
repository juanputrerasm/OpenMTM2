/*
  The free pack's audit (tools/content/audit.mjs, docs/STANDALONE_ASSETS.md "Free pack"): its three checks on small
  made-up archives, then the built pack itself (openmtm2.github.io's freepack/pack.json, tools/content/paths.mjs) when
  that repository is checked out beside this one.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { writePod1 } from "../src/vendor/openphotex/pod/write.js";
import { createVfs } from "../src/worker/vfs.js";
import { podFromBytes, openPod } from "../tools/content/lib/pods.mjs";
import { recordingVfs } from "../tools/content/lib/recording-vfs.mjs";
import { isOptional, REQUIRED_FILES, REQUIRED_SOUNDS } from "../tools/content/fixed-names.mjs";
import { closureCheck, hashCheck, ledgerCheck, DEFAULT_LEDGER } from "../tools/content/audit.mjs";
import { STOCK_OPT_IN, STOCK_DIR } from "./helpers/stock.mjs";
import { podsInDir } from "../tools/content/lib/pods.mjs";
import { FREE_PACK_DIR } from "../tools/content/paths.mjs";

const bytes = (text) => new TextEncoder().encode(text);
const pod = (name, files) => podFromBytes(name, writePod1(name, Object.entries(files).map(([n, t]) => ({ name: n, data: bytes(t) }))));

test("the hash check names an entry with the same bytes as a retail archive's, and where it came from", () => {
  const retail = { ...pod("ALASKA.POD", { "ART\\TREE.RAW": "tree pixels", "ART\\ROCK.RAW": "rock pixels" }), retail: true };
  // A community archive under a name of its own; one under a retail name but other bytes would be the same.
  const other = pod("FIXMORE4.POD", { "ART\\POST.RAW": "post pixels" });
  const audited = pod("MINE.POD", { "ART\\TREE2.RAW": "tree pixels", "ART\\POST.RAW": "post pixels", "ART\\OWN.RAW": "my own" });
  const { report: [r], ok } = hashCheck([audited], [retail, other]);
  assert.equal(ok, false);
  assert.equal(r.matching, 2);
  assert.equal(r.retail, 1, "only ALASKA.POD is retail");
  assert.deepEqual(r.bySource, { "ALASKA.POD": 1, "FIXMORE4.POD": 1 });
  assert.deepEqual(r.matches.find((m) => m.entry.endsWith("TREE2.RAW")).from, ["ALASKA.POD:ART\\TREE.RAW"]);
  assert.equal(hashCheck([audited], [retail, other], { retailOnly: true }).report[0].matching, 1);
});

test("the hash check never compares an archive with itself", () => {
  const a = pod("A.POD", { "X": "same" });
  assert.equal(hashCheck([a], [a]).ok, true);
});

test("the ledger check wants a row with a source and a license for every entry", () => {
  const p = pod("FREEBASE.POD", { "ART\\A.RAW": "a", "ART\\B.RAW": "b", "ART\\C.RAW": "c" });
  const ledger = { files: { "ART/A.RAW": { source: "script:fonts", license: "Apache-2.0" }, "FREEBASE.POD:ART/B.RAW": { source: "x" } } };
  const r = ledgerCheck([p], ledger);
  assert.deepEqual(r.missing, ["FREEBASE.POD:ART/C.RAW"]);
  assert.deepEqual(r.incomplete, ["FREEBASE.POD:ART/B.RAW"]);
  assert.equal(r.ok, false);
});

test("a probe for another spelling of a file that was found is not a miss; a missing palette is", async () => {
  const p = pod("P.POD", { "ART\\FOO.RAW": "x" });
  const rec = recordingVfs(createVfs([{ name: p.name, archive: p.archive, readEntry: async (e) => p.read(e) }]));
  rec.vfs.find("ART\\FOO.PNG");
  rec.vfs.find("ART\\FOO.TGA");
  await rec.vfs.read("ART\\FOO.RAW");
  await rec.vfs.read("ART\\FOO.ACT");
  rec.vfs.scoped("EVO2").find("ART\\BAR.RAW");
  assert.deepEqual(rec.realMisses(), ["ART/BAR.RAW", "ART/FOO.ACT"]);
});

test("the optional names: classic screens, fallback resolutions, CP3 maps, MTM1 sounds, announcer clips; never a required one", () => {
  for (const path of ["UI\\START.BMP", "ART/DATA400.RAW", "ART\\TREE_N.PNG", "SOUND\\SPINCEM2.WAV", "SOUND\\CORNROC1.WAV", "MODELS\\X.SRF",
    "SOUND\\OMTHRASHF.WAV"]) {
    assert.ok(isOptional(path), path);
  }
  for (const path of REQUIRED_FILES) assert.ok(!isOptional(path), path);
  for (const stem of REQUIRED_SOUNDS) assert.ok(!isOptional(`SOUND\\${stem}.WAV`), stem);
});

test("the closure check fails an archive with no track or truck and names the fixed files it lacks", async () => {
  const r = await closureCheck([pod("EMPTY.POD", { "ART\\NOTHING.RAW": "x" })]);
  assert.equal(r.ok, false);
  assert.ok(!r.misses.includes("ART/FNT1_480.RAW"), "the race fonts are optional: OpenMTM2 draws its own");
  assert.ok(!r.misses.includes("DATA/POWERBIG.480"), "the flat dashboard is optional: the pack's cockpit is the 3D one");
  assert.ok(r.misses.includes("FOG/VGA.LTE"));
  assert.ok(r.silentSounds.includes("STARTIDL"));
});

// The built pack, once there is one.
const PACK = `${FREE_PACK_DIR}/pack.json`;
const packPods = () => JSON.parse(readFileSync(PACK, "utf8")).files.map((f) => openPod(`${FREE_PACK_DIR}/${f.name}`));
const NO_PACK = existsSync(PACK) ? false : `no free pack at ${PACK} (openmtm2.github.io beside this repository, or OPENMTM2_FREEPACK)`;

test("the free pack answers every name the game asks of it", { skip: NO_PACK }, async () => {
  const r = await closureCheck(packPods());
  assert.deepEqual({ misses: r.misses, silentSounds: r.silentSounds, failures: r.failures }, { misses: [], silentSounds: [], failures: [] });
  assert.ok(r.tracks.length > 0 && r.trucks.length > 0);
});

test("every file of the free pack has a source and a license in the ledger", { skip: NO_PACK }, () => {
  const r = ledgerCheck(packPods(), JSON.parse(readFileSync(DEFAULT_LEDGER, "utf8")));
  assert.deepEqual({ missing: r.missing, incomplete: r.incomplete }, { missing: [], incomplete: [] });
});

// The pack is built from community content, so it may share files with community PODs in the install; never with retail.
test("no file of the free pack has the same bytes as a retail MTM2 archive of the local install",
  { skip: NO_PACK || (!STOCK_OPT_IN ? "local game files are opt-in: set OPENMTM2_STOCK=1" : existsSync(STOCK_DIR) ? false : `${STOCK_DIR} is not present`) }, () => {
    const r = hashCheck(packPods(), podsInDir(STOCK_DIR), { retailOnly: true });
    assert.ok(r.reference.length >= 19, "the install's 19 retail archives are compared");
    assert.deepEqual(r.report.flatMap((x) => x.matches), []);
  });

test("a classic MTM2 song no archive has plays OpenMTM2's stand-in", async () => {
  const { songStandIn, CLASSIC_SONGS } = await import("../src/worker/sound-file.js");
  assert.deepEqual([...CLASSIC_SONGS], ["FARM", "BREAK", "ROCKX", "SURF", "VOODOO", "GRAVEX", "SCRAP", "AZTEC"]);
  assert.equal(songStandIn("farm"), "OMFARM");
  assert.equal(songStandIn("GRAVEX"), "OMGRAVEX");
  assert.equal(songStandIn("rockx"), "OMSONG1", "ROCKX shares the first race song");
  assert.equal(songStandIn("CHUCK"), null);
});
