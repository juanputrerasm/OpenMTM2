// A truck built without some of the files it names says which (game/truck-missing.js, the builders' `missing`), and a
// 4x4 Evolution 2 vehicle's tires are found under 4x42.exe's three names (worker/foreign-truck-build.js `evoTruck`),
// resting at the game's ride height under MTM2's physics (shared/cpr-anchors.js `evoRestHubs`). The tests with real
// files read Evo 2's TRUCK.POD and MTM2's TRUCK2.POD and skip without them (OPENMTM2_STOCK=1); with
// OPENMTM2_FORDWRC=<fordWRC.pod> the add-on itself is built too.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parsePod, readPodEntry } from "../src/vendor/openphotex/index.js";
import { writePod1 } from "../src/vendor/openphotex/pod/write.js";
import { evoSpecFromMtm2 } from "../src/vendor/openphotex/sim/evo/spec.js";
import { createVfs } from "../src/worker/vfs.js";
import { buildTruckRender } from "../src/worker/truck-build.js";
import { createPaletteResolver } from "../src/worker/palette-resolver.js";
import { cprAnchorsForSag, evoRestHubs } from "../src/shared/cpr-anchors.js";
import { firstTruckNotice, truckMissingNotice, truckNotices } from "../src/game/truck-missing.js";
import { GAMES, skipLocal, skipWithoutStock, stockPath } from "./helpers/stock.mjs";

test("a truck missing files is named with them, four at most, and nothing is said of a whole one", () => {
  const truck = { file: "EVO2:HUMEVRE.TRK", name: "GMC Hummer EV Rally Edition", missing: [] };
  assert.equal(truckMissingNotice(truck), null);
  assert.equal(truckMissingNotice({ ...truck, missing: ["MODELS\\CLASS3TIRE16L.SMF"] }),
    "GMC Hummer EV Rally Edition (EVO2:HUMEVRE.TRK) is missing MODELS\\CLASS3TIRE16L.SMF");
  const six = truckMissingNotice({ ...truck, missing: [0, 1, 2, 3, 4, 5].map((i) => `ART\\T${i}.RAW`) });
  assert.ok(six.endsWith("ART\\T0.RAW, ART\\T1.RAW, ART\\T2.RAW, ART\\T3.RAW and 2 more"), six);
  // A truck whose name is its file is named once.
  assert.equal(truckMissingNotice({ file: "X.TRK", name: "X.TRK", missing: ["ART\\A.RAW"] }), "X.TRK is missing ART\\A.RAW");
  // The words go through the message table.
  const t = (tag, ...args) => `[${tag}|${args.join("|")}]`;
  assert.equal(truckMissingNotice({ ...truck, missing: ["ART\\A.RAW"] }, t), "[<<1>> is missing <<2>>|GMC Hummer EV Rally Edition (EVO2:HUMEVRE.TRK)|ART\\A.RAW]");
});

test("a truck's missing files are told once per truck while the page runs, a race's apart from a preview's", () => {
  const logged = [];
  const log = (line) => logged.push(line);
  const a = { file: "ONCE-A.TRK", name: "A", missing: ["ART\\A.RAW"] }, b = { file: "ONCE-B.TRK", name: "B", missing: [] };
  assert.deepEqual(truckNotices([a, b], undefined, "race", log), ["A (ONCE-A.TRK) is missing ART\\A.RAW"]);
  assert.deepEqual(truckNotices([a, b], undefined, "race", log), []);
  assert.deepEqual(truckNotices([a], undefined, "preview", log), ["A (ONCE-A.TRK) is missing ART\\A.RAW"]);
  assert.deepEqual(logged, ["truck: A (ONCE-A.TRK) is missing ART\\A.RAW", "truck: A (ONCE-A.TRK) is missing ART\\A.RAW"]);
  assert.equal(firstTruckNotice("race:once-c.trk"), true);
  assert.equal(firstTruckNotice("RACE:ONCE-C.TRK"), false);
});

test("an Evo vehicle rests half its shorter travel over full droop, and MTM2's 1 ft sag hangs its anchors under it", () => {
  const anchors = [[2.56, 0.1, 4.51], [-2.56, 0.1, 4.51], [2.56, 0.1, -4.35], [-2.56, 0.1, -4.35]];
  const spec = { ...evoSpecFromMtm2({ wheelAnchors: anchors }), maxCompr: [1, 1.5] };
  const rest = evoRestHubs(spec, anchors);
  assert.ok(rest.every((r, i) => r[0] === anchors[i][0] && r[2] === anchors[i][2] && Math.abs(r[1] - 0.6) < 1e-12), JSON.stringify(rest));
  assert.ok(cprAnchorsForSag(rest, 1).every((h) => Math.abs(h[1] + 0.4) < 1e-12));
  assert.equal(evoRestHubs(spec, anchors.slice(0, 3)), null);
  assert.equal(evoRestHubs({ ...spec, maxCompr: [0, 1] }, anchors), null);
});

const EVO2_TRUCK = join(GAMES, "evo2", "TRUCK.POD");
const mountBytes = (name, game, bytes) => ({ name, family: game, game, archive: parsePod(bytes), readEntry: async (entry) => readPodEntry(bytes, entry) });
const evoStock = () => mountBytes("TRUCK.POD", "EVO2", new Uint8Array(readFileSync(EVO2_TRUCK)));
/** An add-on of Evo 2 holding `files` (name to bytes), mounted ahead of the stock trucks. */
const withAddon = (files) => createVfs([
  mountBytes("ADDON.POD", "EVO2", writePod1("ADDON", Object.entries(files).map(([name, data]) => ({ name, data })))),
  evoStock(),
]);
const evoSkip = skipLocal(EVO2_TRUCK);

test("an Evo tire named without a detail level is found, and <base>16l.smf wins over <base>l.smf (4x42.exe 0x5ef9ac)", { skip: evoSkip }, async () => {
  const stock = createVfs([evoStock()]).scoped("EVO2");
  const read = async (name) => { const bytes = await stock.read(name); assert.ok(bytes, name); return bytes; };
  const trk = new TextEncoder().encode(new TextDecoder("latin1").decode(await read("TRUCK\\JGCRSUV.TRK")).replaceAll("chltdtire", "XLS12"));
  const left = await read("MODELS\\33X12_16L.SMF"), right = await read("MODELS\\33X12_16R.SMF");

  // XLS12L.SMF and XLS12R.SMF, as fordWRC.pod names them (lower case in the archive).
  let built = await buildTruckRender(withAddon({ "TRUCK\\JGCRSUV.TRK": trk, "MODELS\\XLS12l.smf": left, "MODELS\\XLS12r.smf": right }), "EVO2:JGCRSUV.TRK", null);
  assert.deepEqual(built.missing, []);
  assert.ok(built.parts.tireLeft?.meshes.length && built.parts.tireRight?.meshes.length, "both tires");
  // The tire the simulation rolls on is the model's: 33 inches tall.
  assert.ok(Math.abs(built.tire.radiusFt - 1.375) < 0.01, `${built.tire.radiusFt}`);

  built = await buildTruckRender(withAddon({ "TRUCK\\JGCRSUV.TRK": trk, "MODELS\\XLS1216L.SMF": left, "MODELS\\XLS12L.SMF": await read("MODELS\\31X10_16L.SMF") }), "EVO2:JGCRSUV.TRK", null);
  assert.ok(Math.abs(built.tire.radiusFt - 1.375) < 0.01, `${built.tire.radiusFt}`);
});

test("an Evo truck without its tires says so, and a stock one has every file it names", { skip: evoSkip }, async () => {
  const stock = await buildTruckRender(createVfs([evoStock()]), "EVO2:JGCRSUV.TRK", null);
  assert.deepEqual(stock.missing, []);
  assert.equal(truckMissingNotice(stock), null);
  assert.ok(stock.parts.tireLeft && stock.tire);

  const trk = new TextEncoder().encode(new TextDecoder("latin1").decode(await createVfs([evoStock()]).scoped("EVO2").read("TRUCK\\JGCRSUV.TRK")).replaceAll("chltdtire", "NoSuchTire"));
  const built = await buildTruckRender(withAddon({ "TRUCK\\JGCRSUV.TRK": trk }), "EVO2:JGCRSUV.TRK", null);
  assert.ok(!built.parts.tireLeft && !built.parts.tireRight);
  assert.equal(built.tire, null);
  assert.deepEqual(built.missing, ["MODELS\\NOSUCHTIRE16L.SMF"]);
  const notice = truckMissingNotice(built);
  assert.ok(notice.includes("EVO2:JGCRSUV.TRK") && notice.endsWith("is missing MODELS\\NOSUCHTIRE16L.SMF"), notice);
});

const FORDWRC = process.env.OPENMTM2_FORDWRC ?? "";
test("fordWRC.pod's Ford has its wheels and rests at 4x42.exe's ride height under MTM2's physics", { skip: !FORDWRC ? "OPENMTM2_FORDWRC is not set" : skipLocal(FORDWRC) }, async () => {
  const vfs = createVfs([mountBytes("FORDWRC.POD", "EVO2", new Uint8Array(readFileSync(FORDWRC)))]);
  const built = await buildTruckRender(vfs, "EVO2:FORD.TRK", null);
  assert.deepEqual(built.missing, []);
  assert.ok(built.parts.tireLeft && built.parts.tireRight);
  assert.ok(Math.abs(built.tire.radiusFt - 1.167) < 0.01, `${built.tire.radiusFt}`);
  // Half its 1 ft travel up from `static_bpos` (y 0.1).
  const rest = evoRestHubs(built.evoSpec, built.anchors);
  assert.ok(rest.every((h) => Math.abs(h[1] - 0.6) < 1e-9), JSON.stringify(rest));
});

test("an MTM truck whose body, tires and art are not there names them", { skip: skipWithoutStock("TRUCK2.POD") }, async () => {
  const bytes = new Uint8Array(readFileSync(stockPath("TRUCK2.POD")));
  const stock = mountBytes("TRUCK2.POD", "MTM", bytes);
  const plain = createVfs([stock]);
  const whole = await buildTruckRender(plain, "BIGFOOT.TRK", createPaletteResolver(plain, "MTM2", null));
  assert.ok(whole.parts.body);
  const text = new TextDecoder("latin1").decode(await createVfs([stock]).read("TRUCK\\BIGFOOT.TRK"));
  const base = /truckModelBaseName\s+(\S+)/i.exec(text)?.[1], tire = /tireModelBaseName\s+(\S+)/i.exec(text)?.[1];
  assert.ok(base && tire, "BIGFOOT.TRK names its body and tires");
  const edited = new TextEncoder().encode(text.replace(base, "NOBODY").replace(tire, "NOTIRE"));
  const vfs = createVfs([mountBytes("ADDON.POD", "MTM", writePod1("ADDON", [{ name: "TRUCK\\BIGFOOT.TRK", data: edited }])), stock]);
  const built = await buildTruckRender(vfs, "BIGFOOT.TRK", createPaletteResolver(vfs, "MTM2", null));
  assert.ok(built.missing.includes("MODELS\\NOBODY.BIN") && built.missing.includes("MODELS\\NOTIRE16L.BIN"), built.missing.join(", "));
});
