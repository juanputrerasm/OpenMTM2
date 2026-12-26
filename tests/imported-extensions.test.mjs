/*
  Imported extensions (docs/EXTENSIONS.md, "Imported extensions"): the manifest, the archives, what a race runs, and the
  scripts in the simulation, with MTM Drivetrain (openmtm2.github.io proposals/examples) as the real one.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chosenSettings, compareVersions, effectiveSettings, manifestWithDefaults, readManifest, readTranslations, whyNot, worksWith } from "../src/game/extensions/format.js";
import { extensionEnabled, mutatorsFor, setExtensionEnabled } from "../src/game/extensions/mutators.js";
import { EXTENSIONS, availableExtensions } from "../src/game/extensions/loader.js";
import { exportExtension, extensionCode, inspectExtensionFiles, installedExtensions } from "../src/worker/extension-store.js";
import { startMutators } from "../src/worker/imported-mutators.js";
import { loadEngine } from "../src/worker/script-host.js";
import { indexPodFile, readPodEntryBytes } from "../src/worker/pod-index.js";
import { writePod1 } from "../src/vendor/openphotex/pod/write.js";
import { migrateSettings } from "../src/app/settings.js";
import { mtm2Sim as S } from "../src/vendor/openphotex/index.js";
import { createSession } from "../src/worker/sim-worker.js";

const POD = new Uint8Array(readFileSync(new URL("./fixtures/MTMDRIVE.POD", import.meta.url)));
loadEngine(readFileSync(new URL("../src/vendor/omc-script/script.wasm", import.meta.url)));

const BASE = { format: 1, api: 1, id: "old-thing", name: "Old Thing", version: "1.2.0", author: "Ann", description: "A thing.", kind: "mutator" };
const read = (changes) => readManifest(JSON.stringify({ ...BASE, ...changes }));
const pod = (files) => writePod1("test", Object.entries(files).map(([name, text]) => ({ name, data: new TextEncoder().encode(typeof text === "string" ? text : JSON.stringify(text)) })));
const file = (bytes, name) => new File([bytes], name);
async function mount(bytes, name, more = {}) {
  const f = file(bytes, name), archive = await indexPodFile(f);
  return { key: `m:${name}`, name, archive, removable: true, readEntry: (entry) => readPodEntryBytes(f, entry), ...more };
}

test("a manifest is read whole, in its ranges, or refused with the reason", () => {
  const { manifest, problem } = read({ rules: { airPitchControl: 50 }, later: true, settings: [{ key: "power", label: "Power", type: "number", min: 0, max: 2, step: 0.1, default: 9 }] });
  assert.equal(problem, null);
  assert.deepEqual([manifest.affects, manifest.rules, manifest.settings[0].default, manifest.games], ["all", { airPitchControl: 10 }, 2, null]);
  const why = (changes) => read(changes).problem?.join("|");
  assert.match(readManifest("{").problem[0], /cannot be read/);
  assert.match(why({ id: "Bad Id" }), /\|id$/);
  assert.match(why({ id: "hockey" }), /built-in/);
  assert.match(why({ api: 2 }), /newer version/);
  assert.match(why({ version: "1.0" }), /\|version$/);
  assert.match(why({ author: undefined }), /\|author$/);
  assert.match(why({ games: { openmtm2: { min: "one" } } }), /\|games.openmtm2.min$/);
  const flag = (key, enabledBy) => ({ key, label: key, type: "boolean", default: true, enabledBy });
  assert.match(why({ settings: [flag("a", "b"), flag("b", "a")] }), /enabledBy$/, "a circle never ends");
  assert.match(why({ settings: [flag("a", "gone")] }), /enabledBy$/);
  // The name of one made for a later format can still be shown.
  assert.equal(read({ format: 2 }).manifest.name, "Old Thing");
  assert.deepEqual(readTranslations('{"es":{"Power":"Potencia","Bad":4}}', "es"), { Power: "Potencia" });
  assert.deepEqual(readTranslations("nonsense", "es"), {});
});

test("the versions it works in: both ends included, no `games` leaves it to the player", () => {
  assert.ok(compareVersions("0.10.0", "0.9.9") > 0);
  const at = (games, version) => worksWith(read({ games }).manifest, version);
  assert.equal(at(undefined, "0.8.2"), null);
  assert.equal(at({ openmetalcrush: {} }, "0.8.2"), false);
  assert.deepEqual(["0.8.1", "0.8.2", "0.9.0", "0.9.1"].map((v) => at({ openmtm2: { min: "0.8.2", max: "0.9.0" } }, v)), [false, true, true, false]);
  const reason = (changes, more = {}) => whyNot({ ...read(changes), hiddenBy: null, hasCode: true, ...more }, "0.8.2")?.[0] ?? null;
  assert.equal(reason({}), null);
  assert.match(reason({ games: { openmtm2: { min: "0.9.0" } } }), /or later/);
  assert.match(reason({ games: { openmtm2: { max: "0.8.0" } } }), /up to version/);
  assert.match(reason({ games: { openmetalcrush: {} } }), /this game/);
  assert.match(reason({ kind: "mode" }), /racing modes/);
  assert.match(reason({}, { hasCode: false }), /no code/);
  assert.equal(reason({ rules: { groundYawDamping: 2 } }, { hasCode: false }), null, "numbers alone are enough");
});

test("settings: kept in range, and off under a switch that is off at any depth", async () => {
  const { manifest } = (await installedExtensions([await mount(POD, "MTMDRIVE.POD")]))[0];
  const all = effectiveSettings(manifest.settings, undefined);
  assert.ok(Object.values(all).every((v) => v === true));
  const off = effectiveSettings(manifest.settings, { enhancements: false });
  assert.deepEqual(Object.keys(off).filter((k) => off[k]), ["handbrake"]);
  assert.equal(chosenSettings(manifest.settings, { enhancements: false }).sustainedSpin, true, "the player's own choice is kept");
  const number = read({ settings: [{ key: "n", label: "N", type: "number", min: 1, max: 5, default: 3 }] }).manifest.settings;
  assert.deepEqual([9, -9, 2.7, "4", NaN].map((n) => chosenSettings(number, { n }).n), [5, 1, 2, 3, 3]);
});

test("the archives: found, the second copy hidden, exported as the same extension with new defaults", async () => {
  const mounts = [
    await mount(POD, "MTMDRIVE.POD"),
    await mount(pod({ "EXT\\COPY\\EXT.JSON": { ...BASE, id: "mtm-drivetrain" }, "EXT\\OLD\\EXT.JSON": BASE, "EXT\\OLD\\MAIN.JS": "export default {}", "WORLD\\A.SIT": "x" }), "MORE.POD"),
    await mount(pod({ "EXT\\BAD\\EXT.JSON": "{" }), "BAD.POD", { removable: false }),
  ];
  const records = await installedExtensions(mounts);
  assert.deepEqual(records.map((r) => [r.folder, r.id, r.hiddenBy, r.hasCode, r.otherFiles, r.pod.removable]), [
    ["mtmdrive", "mtm-drivetrain", null, true, 0, true], ["copy", "mtm-drivetrain", "MTMDRIVE.POD", false, 3, true],
    ["old", "old-thing", null, true, 2, true], ["bad", null, null, false, 0, false],
  ]);
  const code = await extensionCode(mounts, records, "mtm-drivetrain");
  assert.match(code, /beforeDrive/);
  const out = await exportExtension(mounts, records, "mtm-drivetrain", (source, m) => manifestWithDefaults(source, m.settings, { handbrake: false }));
  assert.equal(out.name, "MTMDRIVE.POD");
  const again = [await mount(out.bytes, out.name)], [copy] = await installedExtensions(again);
  assert.equal(copy.manifest.settings[0].default, false);
  assert.deepEqual({ ...copy.manifest, settings: null }, { ...records[0].manifest, settings: null });
  assert.equal(await extensionCode(again, [copy], "mtm-drivetrain"), code);
  // One folder of a larger archive comes out alone.
  const alone = await installedExtensions([await mount((await exportExtension(mounts, records, "old-thing")).bytes, "OLD.POD")]);
  assert.deepEqual(alone.map((r) => [r.id, r.otherFiles]), [["old-thing", 0]]);
  const seen = await inspectExtensionFiles([file(POD, "MTMDRIVE.POD"), file(new Uint8Array(8), "JUNK.POD")]);
  assert.equal(seen[0].extensions[0].id, "mtm-drivetrain");
  assert.ok(seen[1].error);
});

test("what a race runs: the ones on, for its physics, without two in conflict", () => {
  const record = (id, changes = {}) => ({ id, ...read({ id, name: id, ...changes }), hiddenBy: null, hasCode: true });
  const records = [record("a", { physics: ["mtm2"] }), record("b", { conflicts: ["c"] }), record("c"), record("d", { kind: "mode" })];
  const ids = (settings, physics = "mtm2") => mutatorsFor(records, settings, { version: "0.8.2", physics }).map((m) => m.id);
  const settings = {};
  assert.deepEqual(ids(settings), ["a", "b"]);
  assert.deepEqual(ids(settings, "evo2"), ["b"]);
  setExtensionEnabled(settings, "b", false);
  assert.deepEqual(ids(settings), ["a", "c"]);
  setExtensionEnabled(settings, "b", true);
  assert.ok(extensionEnabled(settings, "b") && extensionEnabled({}, "b"));
});

test("a built-in mode switched off leaves the Races screen's list; imported settings survive a restart", () => {
  const track = { file: "A.SIT", raceType: "circuit", hasCheckpoints: true, checkpoints: 4 };
  const all = availableExtensions([track]).map((e) => e.id);
  assert.ok(all.length > 0);
  assert.ok(!availableExtensions([track], { disabledExtensions: [all[0]] }).some((e) => e.id === all[0]));
  const kept = migrateSettings({ version: 17, extensions: { "mtm-drivetrain": { handbrake: false }, "Bad Id": { a: 1 }, other: 4 }, disabledExtensions: ["tag", "tag", 5] });
  assert.deepEqual(kept.extensions["mtm-drivetrain"], { handbrake: false });
  assert.deepEqual(Object.keys(kept.extensions).sort(), [...EXTENSIONS.map((e) => e.id), "mtm-drivetrain"].sort());
  assert.deepEqual(kept.disabledExtensions, ["tag"]);
});

/** A truck driven on flat ground with `mutators`' hook, or none: its state after `steps`. */
function drive(mutators, { steps = 240, handbrakeAt = Infinity, kind = "player" } = {}) {
  const ground = S.createTerrainGround(S.createTerrain(new Uint8Array(65536).fill(20)), null, 0, null, S.MTM2_RULES);
  const params = S.createTruckParams({ scrapePoints: [9.2, -9.2].flatMap((z) => [-3.67, 3.67].flatMap((x) => [0, 2.56, -1].map((y) => [x, y, z]))) }, { difficulty: 1 });
  const state = S.createTruckState([4000, ground.height(4000, 4000) + 6, 4000], 0, S.GEAR.FIRST, params);
  const truck = { params, handbrake: false };
  const ctx = { ground, human: true, difficulty: 1, sonicTrack: false, wheelHook: mutators?.hookFor(truck, () => kind) ?? null };
  for (let i = 0; i < steps; i++) {
    truck.handbrake = i >= handbrakeAt;
    state.controls.throttle = 1;
    S.stepTruck(state, params, ctx, 1 / 60);
    S.postStepTruck(state, params, ground, 1 / 60);
  }
  return state;
}
const start = (source, more = {}) => startMutators([{ id: "x", name: "X", affects: "all", rules: {}, settings: {}, source, ...more }], { seed: 1 });

test("MTM Drivetrain in a truck's step: the handbrake locks the rear wheels of its driver's truck alone", async () => {
  const mounts = [await mount(POD, "MTMDRIVE.POD")], records = await installedExtensions(mounts);
  const [chosen] = mutatorsFor(records, {}, { version: "0.8.2", physics: "omtm2" });
  const source = await extensionCode(mounts, records, chosen.id);
  const run = async (options, settings = chosen.settings) => {
    const mutators = await startMutators([{ ...chosen, settings, source }], { seed: 1 });
    const state = drive(mutators, options);
    assert.deepEqual(mutators.takeMessages(), []);
    return state;
  };
  const stock = drive(null);
  assert.ok(stock.bvel[2] > 20, "the truck drives");
  const held = await run({ handbrakeAt: 200 });
  assert.deepEqual([held.tires[2].spin, held.tires[3].spin], [0, 0]);
  assert.ok(held.tires[0].spin !== 0 && held.bvel[2] < stock.bvel[2]);
  assert.notDeepEqual((await run({})).pos, stock.pos, "the launch options change a launch");
  // With every switch off, for a computer truck, or for one another machine drives, the step is the game's, to the bit.
  const none = Object.fromEntries(Object.keys(chosen.settings).map((k) => [k, false]));
  assert.deepEqual((await run({ handbrakeAt: 200 }, none)).pos, stock.pos);
  assert.deepEqual((await run({ handbrakeAt: 200, kind: "computers" })).pos, stock.pos);
  assert.deepEqual((await run({ kind: null })).pos, stock.pos);
});

test("a script that fails is off for the race, its call undone, the player told, and the next one runs on", async () => {
  const stock = drive(null);
  for (const [body, reason] of [["throw new Error('no gear')", /no gear \(MAIN.JS, line 1\)/], ["wheel.brake = NaN", /number/], ["for (;;);", /finish/], ["const a = []; for (;;) a.push(new Array(1000).fill(1))", /./]]) {
    const mutators = await start(`export default { beforeDrive(wheel) { wheel.torqueScale = 3; ${body} } }`);
    assert.deepEqual(drive(mutators).pos, stock.pos, body);
    const messages = mutators.takeMessages();
    assert.equal(messages.length, 1, body);
    assert.equal(messages[0][1], "X");
    assert.match(messages[0][2], reason);
    assert.equal(mutators.hookFor({}, () => "player"), null);
  }
  const twice = (source, name) => ({ id: name, name, affects: "all", rules: {}, settings: {}, source });
  const both = await startMutators([twice("export default { afterDrive() { throw 1 } }", "A"), twice("export default { beforeDrive(w) { w.torqueScale *= 2 } }", "B")], { seed: 1 });
  assert.ok(drive(both).bvel[2] > stock.bvel[2]);
  assert.deepEqual(both.takeMessages().map((m) => m[1]), ["A"]);
  // One that cannot start says so, and its numbers are not used; numbers alone need no code.
  const broken = await start("export default {", { rules: { airPitchControl: 3 } });
  assert.match(broken.takeMessages()[0][0], /could not start/);
  assert.deepEqual([broken.rules, (await start(null, { rules: { groundYawDamping: 2 } })).rules], [{}, { groundYawDamping: 2 }]);
});

test("mutators run in order, each on what the one before it left", async () => {
  const one = (name, source) => ({ id: name, name, affects: "all", rules: {}, settings: {}, source });
  const mutators = await startMutators([one("a", "export default { beforeDrive(w) { w.torqueScale = 4 } }"), one("b", "export default { beforeDrive(w) { w.torqueScale += 1 }, afterDrive(w) { w.gripScale = w.torqueScale } }")], { seed: 1 });
  const wheel = { wheel: 0, onGround: true, dt: 1 / 60, speed: 0, forwardSpeed: 0, roadSpeed: 0, gearRatio: 1, throttle: 1, rpm: 900, previousSpin: 0, brake: 0, torqueRpm: 900, torqueScale: 1 };
  const force = { drive: 0, drag: 0, limit: 0, force: 0, spin: 0, gripScale: 1 };
  const hook = mutators.hookFor({ params: { tireRadiusFt: 2.75, transferRatio: 5, autoShift: true } }, () => "player");
  hook.beforeDrive(wheel);
  hook.afterDrive(wheel, force);
  assert.deepEqual([wheel.torqueScale, force.gripScale], [5, 5]);
});

test("in a session: the handbrake key reaches the script under each MTM model, its numbers the rules, its trouble the page", async () => {
  const init = (rules) => ({
    heights: new Uint8Array(65536).fill(20).buffer, weather: 0, difficulty: 1, rules,
    truck: { scrapePoints: [9.2, -9.2].flatMap((z) => [-3.67, 3.67].flatMap((x) => [0, 2.56, -1].map((y) => [x, y, z]))) }, start: { pos: [4000, 46, 4000], heading: 0 },
  });
  const run = (session, input) => { let r; for (let t = 0.25; t < 6; t += 0.1) r = session.advance(t, { accelerate: true, ...input(t) }); return r; };
  const mounts = [await mount(POD, "MTMDRIVE.POD")], records = await installedExtensions(mounts);
  const source = await extensionCode(mounts, records, "mtm-drivetrain");
  for (const rules of ["mtm1", "mtm2", "omtm2", "cp4"]) {
    const [chosen] = mutatorsFor(records, {}, { version: "0.8.2", physics: rules });
    const session = createSession(init(rules), await startMutators([{ ...chosen, source }], { seed: 1 }));
    run(session, (t) => ({ handbrake: t > 4 }));
    assert.deepEqual([session.state.tires[2].spin, session.state.tires[3].spin], [0, 0], rules);
    const free = createSession(init(rules));
    run(free, (t) => ({ handbrake: t > 4 }));
    assert.ok(free.state.tires[2].spin > 0, `${rules}: an MTM truck has no handbrake of its own`);
  }
  const failing = createSession(init("mtm2"), await start("export default { beforeDrive() { throw new Error('oh') } }"));
  assert.deepEqual(failing.advance(0.25, {}).messages.map((m) => m[2]), ["oh (MAIN.JS, line 1)"]);
  assert.equal(failing.advance(0.5, {}).messages, null, "said once");
});

test("a mode's length is the Races screen's alone, not a row of the Extension Manager", async () => {
  const { EXTENSIONS, extensionById, optionsOf } = await import("../src/game/extensions/loader.js");
  for (const e of EXTENSIONS) assert.ok(!e.length || (e.settings.some((s) => s.key === e.length.key) && !optionsOf(e).some((s) => s.key === e.length.key)), e.id);
  assert.deepEqual(optionsOf(extensionById("race-rumble")).map((s) => s.key), ["variant", "minutes", "blocker"]);
  assert.equal(optionsOf(extensionById("tiny")).length, 0);
});
