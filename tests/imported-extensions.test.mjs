/*
  Imported extensions (docs/EXTENSIONS.md, "Imported extensions"): the manifest, the archives, what a race runs, and the
  scripts in the simulation, with MTM Drivetrain (openmtm2.github.io proposals/examples) as the real one.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { chosenSettings, compareVersions, effectiveSettings, manifestWithDefaults, readManifest, readTranslations, whyNot, worksWith } from "../src/game/extensions/format.js";
import { extensionEnabled, fieldFor, fieldMutator, mutatorsFor, setExtensionEnabled, takesMoreTrucks } from "../src/game/extensions/mutators.js";
import { TRAIL_POINTS, courseTrail, segmentBehind, slotAt, trailSpot } from "../src/game/extensions/start-places.js";
import { moreStartPlaces, settingsByTruck } from "../src/app/extensions.js";
import { EXTENSIONS, availableExtensions } from "../src/game/extensions/loader.js";
import { exportExtension, extensionCode, extensionSound, inspectExtensionFiles, installedExtensions } from "../src/worker/extension-store.js";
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
  const ctx = { ground, human: true, difficulty: 1, sonicTrack: false, wheelHook: mutators?.hookFor(truck, 0, () => kind) ?? null };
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
    assert.equal(mutators.hookFor({}, 0, () => "player"), null);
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
  const hook = mutators.hookFor({ params: { tireRadiusFt: 2.75, transferRatio: 5, autoShift: true } }, 0, () => "player");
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

/** The mutator of a sample archive as a race runs it. */
async function sampleMutator(name, settings = {}) {
  const mounts = [await mount(new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url))), name)], records = await installedExtensions(mounts);
  assert.equal(records[0].problem, null);
  const [chosen] = mutatorsFor(records, { extensions: { [records[0].id]: settings } }, { version: "0.9.0", physics: "mtm2" });
  return { ...chosen, source: await extensionCode(mounts, records, records[0].id) };
}

test("maxTrucks: held to 8 to 32, a whole number; the first mutator with it makes the room, not where trucks race in lanes", () => {
  assert.deepEqual([undefined, 4, 20, 99].map((maxTrucks) => read({ maxTrucks }).manifest.maxTrucks), [8, 8, 20, 32]);
  assert.match(read({ maxTrucks: 9.5 }).problem.join("|"), /\|maxTrucks$/);
  assert.equal(fieldMutator([{ maxTrucks: 8 }]), null);
  assert.deepEqual([{ raceType: "circuit" }, { raceType: "drag" }, { raceType: "circuit", raceRules: "parallel" }].map(takesMoreTrucks), [true, false, false]);
});

test("the course behind the grid: back round the corner, open or closed, none where the grid is off it", () => {
  const at = (x, z) => [x, 0, z], lap = [[at(0, 0), at(0, 400)], [at(0, 400), at(400, 400)], [at(400, 400), at(400, 0)], [at(400, 0), at(0, 0)]].map(([startFt, endFt]) => ({ startFt, endFt }));
  const first = { pos: [10, 6, 40], heading: 0 }, trail = courseTrail(lap, true, first, 8192);
  assert.equal(trail.length, TRAIL_POINTS);
  assert.deepEqual(trail[0], { x: 0, z: 40, heading: 0 });
  assert.ok(Math.abs(trail[3].x - 8) < 1e-9 && Math.abs(trail[3].heading + Math.PI / 2) < 1e-9);
  assert.equal(courseTrail(lap, false, first, 8192).length, 3);
  assert.equal(courseTrail(lap, true, { ...first, heading: Math.PI }, 8192).length, 0);
  assert.equal(courseTrail(lap, true, { ...first, pos: [-900, 6, 40] }, 8192).length, 0);
  assert.equal(slotAt({ x: 5, z: 5, heading: 0 }, first, first, (x) => x / 10).pos[1], 5.5);
});

test("32 Trucks: the grid copied behind itself, no two on each other, with a road or without", async () => {
  const m = await sampleMutator("TRUCKS32.POD");
  assert.equal(fieldMutator([m]), m);
  const grid = Array.from({ length: 8 }, (_, i) => ({ file: "", pos: [4010 - (i % 2) * 20, 26, 4000 - Math.floor(i / 2) * 30], heading: 0 }));
  const course = [{ startFt: [4000, 20, 3800], endFt: [4000, 20, 5000] }, { startFt: [5000, 20, 3500], endFt: [4000, 20, 3800] }].reverse();
  for (const [road, g] of [[course, grid], [[], grid], [[], grid.slice(0, 1)]]) {
    const { grid: all, problem } = await moreStartPlaces(m, { grid: g, count: 32, course: road, closed: false, worldFt: 8192, heightAt: () => 20 });
    assert.deepEqual([problem, all.length], [null, 32]);
    assert.deepEqual(all.slice(0, g.length), g);
    all.forEach((a, i) => assert.ok(all.slice(0, i).every((b) => Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]) >= 17.9) && a.pos[1] === 26, `place ${i}`));
    assert.ok(all.slice(g.length).every((s) => s.pos[2] < 4000), "behind the first");
  }
  const bad = await moreStartPlaces({ name: "Y", source: "export default {}", settings: {} }, { grid, count: 9, course: [], closed: false, worldFt: 8192, heightAt: () => 20 });
  assert.deepEqual([bad.grid.length, bad.problem.slice(1)], [8, ["Y", "it has no startPlace"]]);
});

// SIMDRIVE.POD is not in the repository yet.
const NO_SIMDRIVE = !existsSync(new URL("./fixtures/SIMDRIVE.POD", import.meta.url)) && "no SIMDRIVE.POD in the fixtures";
test("Simulation Drivetrain: the truck set up, driven and reversed by the script; the Extension Action key its nitrous", { skip: NO_SIMDRIVE }, async () => {
  const init = {
    heights: new Uint8Array(65536).fill(20).buffer, weather: 0, difficulty: 1, rules: "mtm2",
    truck: { scrapePoints: [9.2, -9.2].flatMap((z) => [-3.67, 3.67].flatMap((x) => [0, 2.56, -1].map((y) => [x, y, z]))) }, start: { pos: [4000, 46, 4000], heading: 0 },
  };
  const race = async (settings, extra) => {
    const session = createSession(init, await startMutators([await sampleMutator("SIMDRIVE.POD", settings)], { seed: 1 }));
    for (let t = 0.1; t < 3; t += 0.1) assert.equal(session.advance(t, { accelerate: true, extra }).messages, null);
    return session.state.bvel[2];
  };
  const plain = await race({}, true), slow = await race({ nitrous: true }, false), fast = await race({ nitrous: true }, true);
  assert.ok(plain > 20 && plain < 80, String(plain));
  assert.equal(slow, plain);
  assert.ok(fast > plain + 2, `${fast} against ${plain}`);
});

test("a driveline that fails: that step coasts, then the game's own gearbox, back in its three gears", async () => {
  const init = { heights: new Uint8Array(65536).fill(20).buffer, weather: 0, difficulty: 1, rules: "mtm2", truck: { scrapePoints: [[0, 0, 0]] }, start: { pos: [4000, 46, 4000], heading: 0 } };
  const session = createSession(init, await startMutators([{ name: "X", affects: "all", rules: {}, settings: {}, source: "let n = 0; export default { setupTruck(t) { t.gears = 5 }, driveline(t) { t.gear = 5; if (++n > 60) throw new Error('worn out') } }" }]));
  const said = [];
  for (let t = 0.1; t < 5; t += 0.1) said.push(...(session.advance(t, { accelerate: true }).messages ?? []));
  assert.deepEqual(said.map((m) => m[2]), ["worn out (MAIN.JS, line 1)"]);
  assert.ok(session.state.controls.gear <= S.GEAR.THIRD && session.state.bvel[2] > 10);
});

test("a truck's own settings: only the ones the manifest gives each truck, under the general ones for the rest", () => {
  const manifest = { settings: [
    { key: "tune", label: "Tune", type: "select", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], default: "a", perTruck: true },
    { key: "smoke", label: "Smoke", type: "boolean", default: false },
  ] };
  assert.match(read({ settings: [{ ...manifest.settings[1], perTruck: 1 }] }).problem.join("|"), /perTruck$/);
  const records = [{ id: "old-thing", ...read(manifest), hiddenBy: null, hasCode: true }];
  const [m] = mutatorsFor(records, { extensions: { "old-thing": { smoke: true } }, extensionTrucks: { "old-thing": { "BIGFOOT.TRK": { tune: "b", smoke: false } } } }, { version: "0.9.0", physics: "mtm2" });
  assert.deepEqual(m.settings, { tune: "a", smoke: true });
  assert.deepEqual(settingsByTruck(m, ["Other.trk", "bigfoot.trk"]), [null, { tune: "b", smoke: true }]);
  assert.deepEqual(migrateSettings({ version: 17, extensionTrucks: { x: { "A.TRK": { a: 1 } } } }).extensionTrucks, { x: { "A.TRK": { a: 1 } } });
  assert.deepEqual(migrateSettings({ version: 17, extensionTrucks: 4 }).extensionTrucks, {});
});

test("an extension's sounds: named in its manifest, read from its own folder", async () => {
  const why = (sounds) => read({ sounds }).problem?.join("|");
  assert.match(why({ Low: "LOW.WAV" }), /sounds.Low$/);
  assert.match(why({ low: "..\\LOW.WAV" }), /sounds.low$/);
  assert.match(why(Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`s${i}`, "A.WAV"]))), /sounds$/);
  const mounts = [await mount(pod({ "EXT\\OLD\\EXT.JSON": { ...BASE, sounds: { low: "LOW.WAV", gone: "GONE.WAV" } }, "EXT\\OLD\\LOW.WAV": "RIFF" }), "OLD.POD")];
  const records = await installedExtensions(mounts);
  assert.equal(new TextDecoder().decode(await extensionSound(mounts, records, "old-thing", "low")), "RIFF");
  for (const name of ["gone", "toString"]) assert.equal(await extensionSound(mounts, records, "old-thing", name), null);
});

const HULL = [[-3.67, 0, 9.2], [3.67, 0, 9.2], [-3.67, 2.56, 9.2], [3.67, 2.56, 9.2], [-2.61, 5.23, 1.89], [2.61, 5.23, 1.89], [-2.14, 5.23, -0.8], [2.1, 5.23, -0.8],
  [-3.67, 2.82, -9.2], [3.67, 2.82, -9.2], [-3.67, 0, -9.2], [3.67, 0, -9.2]];
const flat = (trucks, more = {}) => ({ heights: new Uint8Array(65536).fill(20).buffer, weather: 0, difficulty: 1, rules: "mtm2", trucks, ...more });

test("effects: what the script sounds and shows, once a reply that moved on; one that fails is silent", async () => {
  const source = `export default {
    beforeDrive(wheel, truck) { truck.data.on = truck.settings.on; },
    effects(truck, game) {
      truck.engineVolume = 0.25;
      truck.sound("low", truck.throttle, 1 + game.dt);
      if (!truck.data.told) { truck.data.told = true; truck.play("bang", 9); }
      if (truck.data.on && truck.wheels[2].onGround) truck.puff({ z: truck.hull.back, vz: truck.forwardSpeed, size: 2 });
      if (truck.speed > 20) throw new Error("too fast");
    } }`;
  const mutators = await start(source, { id: "x", sounds: ["bang", "low"], settings: { on: false }, trucks: [{ on: true }] });
  const session = createSession(flat([{ truck: { scrapePoints: HULL }, start: { pos: [4000, 46, 4000], heading: 0 } }]), mutators);
  const [first] = session.advance(0.1, { accelerate: true }).effects;
  assert.equal(first.engine, 0.25);
  assert.deepEqual([first.loops[0][0], first.shots], ["EXT:x:low", [["EXT:x:bang", 2, 1]]]);
  assert.equal(session.advance(0.1, {}).effects, null, "no step, nothing new");
  const [then] = session.advance(0.8, { accelerate: true }).effects;
  assert.deepEqual([then.shots, then.loops[0][1]], [[], session.state.controls.throttle]);
  assert.equal(then.puffs.length, 15);
  assert.deepEqual([then.puffs[2], then.puffs[9]], [-9.2, 2]);
  let last;
  for (let t = 1; t < 8; t += 0.1) last = session.advance(t, { accelerate: true });
  assert.deepEqual(last.effects, [null]);
});

test("hud: what the script draws for the player, in the player's language, once a reply that moved on", async () => {
  const source = `export default { hud(screen, truck) {
    const panel = screen.panel({ side: "right", level: "bottom", x: 10, y: 10, width: 100, height: 20 });
    panel.text("SPEED", 0, 10); panel.text(truck.file, 100, 10, { align: "right" }); panel.circle(5, 5, 3);
    if (truck.speed > 20) throw new Error("too fast");
  } }`;
  const mutators = await start(source, { words: { SPEED: "VELOCIDAD" }, files: ["BIGFOOT.TRK"] });
  const session = createSession(flat([{ truck: { scrapePoints: HULL }, start: { pos: [4000, 46, 4000], heading: 0 } }]), mutators);
  const { hud } = session.advance(0.1, {}), look = { from: [2, 2], color: [1, 1, 1], opacity: 1 };
  assert.deepEqual(hud, [
    { ...look, shape: { text: "VELOCIDAD", at: [-110, -20], size: 12, align: 0 } }, { ...look, shape: { text: "BIGFOOT.TRK", at: [-10, -20], size: 12, align: 2 } },
    { ...look, shape: { circle: [-105, -25], radius: 3, width: 0 } },
  ]);
  assert.equal(session.advance(0.1, {}).hud, null, "no step, nothing new");
  let last;
  for (let t = 1; t < 8; t += 0.1) last = session.advance(t, { accelerate: true });
  assert.deepEqual(last.hud, [], "one that failed leaves nothing on the screen");
});

test("a 4x4 Evolution truck: its figures told, its springs by axle, its own gears back when the driveline fails", async () => {
  const evo = {
    game: 2, dryWeightLb: 4200, fuelWeightLb: 0, axleWeightLb: [500, 500], inertia: [2300, 2600, 3500], refArea: [120, 140, 70], cy: 5, cl: 0.1, cd: 0.45, clp: -0.2, cmq: -0.2, cnr: -0.4,
    cgModifier: [0, 0, 0], cgOffset: null, maxBrakePct: 1, brakeBalance: 0.5, driveType: 1, torquePct: [0.4, 0.6], axleBias: [1, 1], slipDiffType: [0, 0], springRate: [2600, 2400], damping: [170, 165],
    maxCompr: [0.9, 0.9], maxAngle: [0.4, 0.4], springArmFt: 2.5, tireCF: [1.6, 1.6, 1.6, 1.6], gearRatios: [0, -2.4, 0, 2.6, 1.5, 1, 0.72], gearInertia: [], maxGear: 7, finalDrive: 3.9, axleRatio: 1,
    xfrLowRatio: 2, redline: 5600, upshiftRpm: 2800, dnshiftRpm: 1200, torqueTable: [0, 120, 190, 235, 262, 280, 288, 284, 270, 248, 220, 185], rearSteer: false,
    wheelAnchors: [4.4, -4.7].flatMap((z) => [2.4, -2.4].map((x) => [x, -1.1, z])), scrapePoints: HULL,
  };
  const source = `let n = 0; export default {
    setupTruck(t) { t.springScale = [2, 1]; t.damperScale = 0.5; t.gears = 9; },
    driveline(t) { if (++n > 60) throw new Error([t.evo.gears.join(), t.evo.springs.join(), t.evo.power, t.transfer].join(" ")); t.transfer = "4low"; },
  }`;
  const race = async (mutators) => createSession({ ...flat([{ truck: { scrapePoints: HULL, anchors: evo.wheelAnchors, evo }, start: { pos: [4000, 46, 4000], heading: 0 } }]), rules: "evo2" }, mutators);
  const plain = (await race(null)).trucks[0], session = await race(await start(source)), [truck] = session.trucks;
  assert.deepEqual(truck.params.spring, [plain.params.spring[0] * 2, plain.params.spring[1]]);
  assert.deepEqual(truck.params.damper, plain.params.damper.map((v) => v / 2));
  assert.ok(truck.params.cgOffset[1] < plain.params.cgOffset[1], "harder springs hold the wheels lower");
  assert.equal(truck.state.forwardGears, 4);
  const said = [];
  for (let t = 0.1; t < 60; t += 0.1) said.push(...(session.advance(t, { accelerate: true }).messages ?? []));
  assert.match(said[0][2], /^2.6,1.5,1,0.72 2600,2400 +4low/);
  assert.ok(session.state.controls.gear > S.GEAR.THIRD && session.state.bvel[2] > 10, String(session.state.controls.gear));
});

test("contact: the script deals with a crash, by the trucks' weights", async () => {
  const run = async (source) => {
    const at = (z, heading) => ({ truck: { scrapePoints: HULL }, start: { pos: [4000, 46, z], heading } });
    const session = createSession(flat([at(4000, 0), at(4040, 0)]), source && await start(source));
    session.advance(0.25, {});
    session.advance(0.5, {});
    session.trucks[0].state.bvel[2] = 60;
    for (let t = 0.6; t < 1.2; t += 0.1) assert.equal(session.advance(t, {}).messages, null);
    return session.trucks.map((t) => t.state.bvel[2]);
  };
  const even = await run("export default { contact() {} }"), heavy = await run("export default { contact(hit) { hit.trucks[1].weight = 60000; } }");
  const through = await run("export default { contact(hit) { hit.strength = hit.push = 0; } }");
  assert.ok(even[1] > 10 && even[1] >= even[0] - 1, String(even));
  assert.ok(heavy[1] < even[1] && heavy[0] < even[0], String(heavy));
  assert.ok(through[0] > 40 && Math.abs(through[1]) < 1, String(through));
});

test("more trucks round a corner behind the grid start on the segment they stand on, behind in the order; switched off, eight again", () => {
  const straight = (a, b) => ({ ctype: 1, start: [a[0], 20, a[1]], end: [b[0], 20, b[1]] });
  // The road comes up from the south, turns east to the grid's own straight, and comes back near the first corner later on.
  const course = [straight([0, 0], [0, 400]), straight([0, 400], [400, 400]), straight([400, 400], [400, -60]), straight([400, -60], [330, -70]), straight([330, -70], [0, 0])];
  const lap = course.map((s) => ({ startFt: s.start, endFt: s.end })), first = { pos: [5, 26, 40], heading: 0 };
  const trail = courseTrail(lap, true, first, 8192);
  const at = (x, z, heading) => segmentBehind(course, 0, trailSpot(trail, { x, z, heading }, first, 8192));
  assert.deepEqual(at(0, 10, 0), { segment: 0, back: 0 });
  assert.deepEqual(at(200, -30, Math.atan2(-330, 70)), { segment: 4, back: 1 });
  assert.deepEqual(at(400, 100, Math.PI), { segment: 2, back: 3 });
  assert.equal(trailSpot([], { x: 0, z: 0, heading: 0 }, first, 8192), null);
  // In a race: the truck there drives its own stretch first, and stands behind the one at the front.
  const truck = (pos, heading, trail = null) => ({ truck: { scrapePoints: HULL }, start: { pos, heading, trail }, autopilot: true });
  const place = { x: 400, z: 100, heading: Math.PI };
  const session = createSession(flat([truck([5, 46, 40], 0), truck([400, 46, 100], Math.PI, trailSpot(trail, place, first, 8192))], { course: lap, race: { checkpoints: [], laps: 1 } }));
  const [front, rear] = session.trucks.map((t) => t.state.ap);
  assert.equal(front.segment, 0);
  assert.equal(S.isArc(session.course[rear.segment]), false);
  assert.ok(Math.abs(session.course[rear.segment].start[0] - 400) < 60 && rear.segmentsPassed === rear.segment - session.course.length, `${rear.segment} of ${session.course.length}, ${rear.segmentsPassed}`);
  const many = Array.from({ length: 31 }, (_, i) => `T${i % 10}.TRK`);
  assert.deepEqual([fieldFor(many, 32, false).length, fieldFor(many, 8, false), fieldFor(many, 8, true).length], [31, ["T0.TRK", "T1.TRK", "T2.TRK", "T3.TRK", "T4.TRK", "T5.TRK", "T6.TRK"], 8]);
});
