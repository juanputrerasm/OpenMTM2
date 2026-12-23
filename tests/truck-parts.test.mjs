// Destructible trucks (docs/DESTRUCTIBLE_TRUCKS.md): when parts hang and come off, the loose part thrown, repairs, and
// what the network and the replay carry of them. The manifests and models are made here; no game files are read.
import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../src/vendor/openphotex/sim/mtm2/index.js";
import { mtmHingePoint } from "../src/vendor/openphotex/truck/tr2.js";
import { parsePod, readPodEntry, writeBin, writePod1 } from "../src/vendor/openphotex/index.js";
import { parseMtmReplay, writeMtmReplay } from "../src/vendor/openphotex/mtm/replay.js";
import { MOST_LOOSE, createLooseCap } from "../src/game/loose-cap.js";
import { TRUCK_PARTS, createTruckParts, crushVertices, hingeMatrix } from "../src/game/truck-parts.js";
import { zoneWear } from "../src/game/extensions/loose-wheels-core.js";
import { LOOSE_WHEELS, callPit } from "../src/game/extensions/loose-wheels.js";
import { classicTrucks, createPlayback, createReplayRecorder, ringReplay } from "../src/game/replay.js";
import { createNetRace } from "../src/net/net-race.js";
import { checkRaceEvent } from "../src/net/vendor/mtmnet/room-messages.js";
import { isTr2File, listedTruck, trkTwin, truckFileName, truckStem } from "../src/shared/truck-files.js";
import { createVfs } from "../src/worker/vfs.js";
import { buildCatalog } from "../src/worker/catalog.js";
import { buildTruckRender } from "../src/worker/truck-build.js";
import { createSession } from "../src/worker/sim-worker.js";

const HOOD = { box: { min: [-3, 1, 3], max: [3, 2, 8] }, pivot: [0, 2, 3], hinge: { axis: [1, 0, 0], angle: -1 }, zones: [1, 2] };
const DOOR = { box: { min: [3, 0, -2], max: [3.2, 3, 2] }, pivot: [3, 0, 2], hinge: null, zones: [6] };
const truck = () => {
  const matrix = new Float64Array(9);
  S.eulerToMatrix(0, 0, 0, matrix);
  return { state: { pos: [100, 10, 200], bvel: [0, 0, 40], rates: [0, 0, 0], matrix } };
};
/** One truck with a hinged hood on zones 1 and 2 and a door without a hinge on zone 6, on a clock of our own. */
function setup(options = {}) {
  const clock = { t: 0 };
  const parts = createTruckParts({ trucks: [truck()], specs: [[HOOD, DOOR]], now: () => clock.t, random: () => 0.5, ...options });
  return { clock, parts, state: () => parts.view().trucks[0] };
}
/** The hull's depths with only `zones` touching. */
const touching = (...zones) => Array.from({ length: 12 }, (_, i) => (zones.includes(i + 1) ? 0 : -9999));
/** What takes a zone to `level` in one hit: a force found from the simulation's own rule. */
const forceFor = (level) => {
  for (let force = 1; force < 1e7; force *= 1.05) if (S.recordZoneHit(0, 1, force).level === level) return force;
  throw new Error(`no force gives level ${level}`);
};

test("crash damage alone: a part hangs at level 2 and comes off on the next hard hit, not on the same one", () => {
  const { clock, parts, state } = setup();
  parts.contact(0, touching(1), forceFor(1));
  assert.deepEqual(state(), { off: 0, hanging: 0 });
  clock.t = 1;
  // A long hard contact is one hit, however many steps it lasts.
  for (clock.t = 2; clock.t < 3; clock.t += 1 / 60) parts.contact(0, touching(1), forceFor(3));
  assert.deepEqual(state(), { off: 0, hanging: 1 });
  // Clear of the ground, then struck again.
  clock.t += 1;
  parts.contact(0, touching(1), forceFor(2));
  assert.deepEqual(state(), { off: 1, hanging: 0 });
  assert.equal(parts.loose.length, 1);
  // The door's zone was never touched.
  assert.equal(parts.missing(0), true);
});

test("crash damage alone: of the two hits one is at level 3 and the other at 2 at least, in either order", () => {
  for (const [first, then, off] of [[3, 2, 1], [2, 3, 1], [2, 2, 0], [3, 1, 0], [1, 3, 0]]) {
    const { clock, parts, state } = setup();
    parts.contact(0, touching(1), forceFor(first));
    clock.t = 2;
    parts.contact(0, touching(1), forceFor(then));
    assert.equal(state().off, off, `${first} then ${then}`);
  }
});

test("a dent bends a part wider and deeper than the frame, welded, and never past its most", () => {
  // A panel of 0.5 ft squares, each corner twice, as two meshes would have it.
  const built = [];
  for (let x = -3; x <= 3; x += 0.5) for (let z = 3; z <= 8; z += 0.5) built.push(x, 2, z, x, 2, z);
  const center = [0, 2, 8], push = [0, -1, 0], frame = Float64Array.from(built), part = Float64Array.from(built);
  const few = S.dentVertices(frame, center, push, 2, 3, () => 0.5), many = crushVertices(part, built, center, push, 2, 0.25, 3, 1);
  const deepest = (list) => Math.max(...list.map((v, i) => (i % 3 === 1 ? built[i] - v : 0)));
  assert.ok(many > few * 2, `${many} against ${few}`);
  assert.ok(deepest([...part]) > deepest([...frame]));
  for (let n = 2; n < 60; n++) crushVertices(part, built, center, push, 2, 0.25, 3, n);
  for (let i = 0; i < part.length; i += 6) {
    assert.deepEqual([...part.slice(i, i + 3)], [...part.slice(i + 3, i + 6)]);
    assert.ok(Math.hypot(part[i] - built[i], part[i + 1] - built[i + 1], part[i + 2] - built[i + 2]) <= TRUCK_PARTS.crush.mostFt + 1e-9);
  }
  // However many light scrapes, they bend it less than a hard hit may, and take nothing back.
  const light = Float64Array.from(built);
  for (let n = 0; n < 60; n++) crushVertices(light, built, center, push, 2, 0.14, 1, n);
  assert.ok(deepest([...light]) <= TRUCK_PARTS.crush.mostFt / 3 + 1e-9);
  const before = deepest([...part]);
  crushVertices(part, built, center, push, 2, 0.14, 1, 99);
  assert.ok(deepest([...part]) > TRUCK_PARTS.crush.mostFt / 3 && Math.abs(deepest([...part]) - before) < 0.6);
});

test("a part without a hinge never hangs, and still comes off", () => {
  const { clock, parts, state } = setup();
  parts.contact(0, touching(6), forceFor(3));
  assert.deepEqual(state(), { off: 0, hanging: 0 });
  clock.t = 2;
  parts.contact(0, touching(6), forceFor(3));
  assert.deepEqual(state(), { off: 2, hanging: 0 });
});

test("with hit points: worn at its zones' corner, hanging on the first hard one, off on the next once empty, never by a landing", () => {
  const { parts, state } = setup();
  parts.useHitPoints();
  // The hull's contacts alone take nothing off in such a mode.
  parts.contact(0, touching(1), forceFor(3));
  assert.deepEqual(state(), { off: 0, hanging: 0 });
  const hit = (amount, options) => parts.wear(0, [amount, amount], options);
  hit(20);
  assert.deepEqual(state(), { off: 0, hanging: 0 });
  hit(1000); // 68: a hit takes 40% at most
  assert.deepEqual(state(), { off: 0, hanging: 1 });
  hit(1000); hit(1000); // empty
  assert.deepEqual(state(), { off: 0, hanging: 1 });
  hit(1000, { takes: false });
  assert.deepEqual(state(), { off: 0, hanging: 1 });
  hit(1);
  assert.deepEqual(state(), { off: 1, hanging: 0 });
});

test("a counted hit wears the zones near the blow most, and a roll all of them alike", () => {
  const points = [[-3, 2, 8], [3, 2, 8], [-3, 2, -8], [3, 2, -8]];
  const wear = zoneWear(points, { kind: "front", amount: 100, side: 1, end: 1 });
  assert.ok(wear[1] > wear[0] && wear[0] > 0);
  assert.deepEqual(wear.slice(2), [0, 0]);
  assert.deepEqual(zoneWear(points, { kind: "roll", amount: 50, side: 1, end: 1 }), [50, 50, 50, 50]);
});

test("the loose part starts at its pivot with the truck's motion and a push of 5 to 15 ft/s away", () => {
  const { clock, parts } = setup();
  for (clock.t = 0; clock.t < 3; clock.t++) parts.contact(0, touching(1), forceFor(3));
  const [loose] = parts.view().loose;
  assert.deepEqual([loose.truck, loose.part], [0, 0]);
  assert.deepEqual(loose.pos.map((v) => Math.round(v * 1e6) / 1e6), [100, 12, 203]);
  const kick = [...parts.loose[0].box.vel].map((v, a) => v - [0, 0, 40][a]);
  assert.ok(Math.abs(Math.hypot(...kick) - 10) < 1e-6);
  const inward = S.zoneDent(1).direction;
  assert.ok(kick.reduce((sum, v, a) => sum + v * inward[a], 0) < 0);
  // It was hanging when it went: its box is turned as it hung.
  assert.ok(Math.abs(loose.matrix[4] - Math.cos(1)) < 1e-6);
});

test("the hinge's matrix is OpenPhotex's turn", () => {
  const axis = { x: 0.3, y: -1, z: 0.4 }, angle = 0.8, p = [1, 2, 3];
  const m = hingeMatrix({ axis: [axis.x, axis.y, axis.z], angle });
  const want = mtmHingePoint({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: 0 }, { axis, angle });
  [want.x, want.y, want.z].forEach((v, r) => assert.ok(Math.abs(m[r * 3] * p[0] + m[r * 3 + 1] * p[1] + m[r * 3 + 2] * p[2] - v) < 1e-9));
});

test("a repair puts the parts back whole; the Crash Damage switch off does too and keeps them on", () => {
  const { clock, parts, state } = setup();
  const wreck = () => { for (let n = 0; n < 3; n++) { clock.t++; parts.contact(0, touching(1, 6), forceFor(3)); } };
  wreck();
  assert.deepEqual(state(), { off: 3, hanging: 0 });
  assert.equal(parts.restore(0), true);
  assert.equal(parts.restore(0), false);
  assert.deepEqual(state(), { off: 0, hanging: 0 });
  wreck();
  parts.setEnabled(false);
  wreck();
  assert.deepEqual(state(), { off: 0, hanging: 0 });
});

test("the pit crew comes for a truck with only a part off", () => {
  const whole = () => ({ wheels: [LOOSE_WHEELS.wheel, LOOSE_WHEELS.wheel, LOOSE_WHEELS.wheel, LOOSE_WHEELS.wheel], lost: [false, false, false, false], axles: [false, false], pitUntil: null });
  assert.equal(callPit(whole(), 0, LOOSE_WHEELS), false);
  assert.notEqual(callPit(whole(), 0, LOOSE_WHEELS, true), false);
});

test("a saved race's damage hangs parts, and another machine's truck shows what it says", () => {
  const { parts, state } = setup();
  parts.seed(0, S.recordZoneHit(0, 2, forceFor(3)).code);
  assert.deepEqual(state(), { off: 0, hanging: 1 });
  parts.adopt(0, { off: 1, hanging: 2 });
  assert.deepEqual(state(), { off: 1, hanging: 2 });
  assert.equal(parts.loose.length, 1);
  // Said again, nothing more is thrown; a repair there is one here.
  parts.adopt(0, { off: 1, hanging: 2 });
  assert.equal(parts.loose.length, 1);
  parts.adopt(0, {});
  assert.deepEqual(state(), { off: 0, hanging: 0 });
});

test("loose wheels and parts share one cap, the oldest of either going first", () => {
  const cap = createLooseCap(), wheels = [], parts = [];
  cap.add(wheels, "first");
  for (let i = 1; i < MOST_LOOSE; i++) cap.add(parts, i);
  assert.equal(wheels.length + parts.length, MOST_LOOSE);
  cap.add(parts, "last");
  assert.deepEqual(wheels, []);
  assert.equal(parts.length, MOST_LOOSE);
});

test("a truck is known by its file, and of a pair either name finds the listed one", () => {
  const trucks = [{ file: "CRUSH.TR2" }, { file: "BIGFOOT.TRK" }];
  assert.equal(listedTruck(trucks, "crush.trk").file, "CRUSH.TR2");
  assert.equal(listedTruck(trucks, "CRUSH.TR2").file, "CRUSH.TR2");
  assert.equal(listedTruck(trucks, "BIGFOOT.TR2").file, "BIGFOOT.TRK");
  assert.equal(listedTruck(trucks, "GONE.TRK"), null);
  assert.equal(listedTruck(trucks, undefined), null);
  assert.deepEqual([isTr2File("A.tr2"), truckStem("A.TR2"), trkTwin("A.TR2"), trkTwin("A.TRK"), truckFileName("A"), truckFileName("A.TR2")], [true, "A", "A.TRK", "A.TRK", "A.TRK", "A.TR2"]);
});

// ---- In the worker's session ----

/** A flat world, one truck dropped on its hood from high up again and again; the reply after each drop. */
function drops(extra, count = 8) {
  const points = [[-3, 2, 8], [3, 2, 8], [-3, 4, 4], [3, 4, 4], [-3, 4, 0], [3, 4, 0], [-3, 4, -4], [3, 4, -4], [-3, 2, -8], [3, 2, -8], [-3, 0, -8], [3, 0, -8]];
  const all = { ...HOOD, zones: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] };
  const session = createSession({
    heights: new Uint8Array(65536).fill(50).buffer, clr: new Uint8Array(131072).buffer, textureValues: new Uint8Array(256).buffer,
    boxes: [], waterLevelFt: 0, weather: 0, difficulty: 1, rules: "omtm2", race: null, ...extra,
    trucks: [{ truck: { scrapePoints: points }, parts: [all], start: { pos: [500, 110, 500], heading: 0 }, autopilot: false }],
  });
  const replies = [];
  let time = 0;
  for (let n = 0; n < count; n++) {
    session.state.pos[1] = 260;
    session.state.bvel.fill(0);
    session.state.rates.fill(0);
    session.state.euler.set([0.4, Math.PI - 0.3, 0]);
    S.eulerToMatrix(...session.state.euler, session.state.matrix);
    let r;
    for (let k = 0; k < 20; k++) r = session.advance(time += 0.25, {});
    replies.push(r);
  }
  return { session, replies };
}

test("in a session: hard falls on the roof hang the part and take it off, and the loose one falls to the ground", () => {
  const { session, replies } = drops({ crashDamage: true });
  const last = replies.at(-1).parts;
  assert.equal(last.trucks[0].off, 1);
  assert.equal(last.loose.length, 1);
  assert.ok(last.loose[0].pos.every(Number.isFinite));
  assert.ok(last.loose[0].pos[1] < 110 && last.loose[0].pos[1] > 95, `at ${last.loose[0].pos[1]} ft`);
  // The loose part is the page's to draw from here, not one of the level's boxes.
  assert.ok(replies.every((r) => r.boxes.length === 0));
  session.command("crashParts", false);
  assert.deepEqual(session.advance(1e3, {}).parts.trucks[0], { off: 0, hanging: 0 });
});

test("in a session: with Crash damage off, or a truck without parts, nothing comes off", () => {
  assert.deepEqual(drops({ crashDamage: false }, 3).replies.at(-1).parts, { trucks: [{ off: 0, hanging: 0 }], loose: [] });
});

test("in a session: Wheels damage wears the parts by its own hits, not by the hull's contacts", () => {
  // The falls that took the part off with crash damage alone.
  const { replies } = drops({ crashDamage: true, looseWheels: { mode: "loose-wheels", repairS: 0 } }, 3);
  assert.ok(replies.at(-1).wheels.trucks[0].wheels.some((w) => w < 1));
  assert.deepEqual(replies.at(-1).parts.trucks[0], { off: 0, hanging: 1 });
});

// ---- The files ----

const text = (s) => new TextEncoder().encode(s.replaceAll("\n", "\r\n"));
const CLASSIC = `truckModelBaseName
SHELL
tireModelBaseName
TIRE
axleModelName
AXLE.BIN
`;
const TR2 = `MTM2.2 truckName
Crusher Parts
truckModelBaseName
FRAME
truckPartModelBaseName
HOOD
partOffset
1,2,3
partHinge
1,0,0,-1
partZones
1,2
truckPartModelBaseName
GONE
truckPartModelBaseName
HOOD
partOffset
0,0,-5
tireModelBaseName
TIRE
axleModelName
AXLE.BIN
`;
/** A flat square model a foot each way of its origin. */
const square = () => writeBin({
  vertices: [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1].map((v) => v * 256),
  groups: [{ opcode: 0x0e, texture: "PAINT.RAW", faces: [{ vertexIndices: [0, 1, 2, 3], u: [0, 0, 0, 0], v: [0, 0, 0, 0] }] }],
}).bytes;

function vfsOf(files) {
  const bytes = writePod1("test", files);
  return createVfs([{ name: "TEST.POD", archive: parsePod(bytes), readEntry: async (entry) => readPodEntry(bytes, entry) }]);
}
const palettes = { resolve: async () => null };

test("the catalogue lists a .TR2, and only it of a pair; one that does not read leaves its .TRK", async () => {
  const trk = (name) => text(`MTM2 truckName\n${name}\n${CLASSIC}`);
  const { trucks, problems } = await buildCatalog(vfsOf([
    { name: "TRUCK\\PAIR.TRK", data: trk("Pair") }, { name: "TRUCK\\PAIR.TR2", data: text(TR2) },
    { name: "TRUCK\\LONE.TR2", data: text(TR2) },
    { name: "TRUCK\\BAD.TR2", data: trk("Not one") }, { name: "TRUCK\\BAD.TRK", data: trk("Bad") },
    { name: "TRUCK\\PLAIN.TRK", data: trk("Plain") },
  ]));
  assert.deepEqual(trucks.map((t) => t.file).sort(), ["BAD.TRK", "LONE.TR2", "PAIR.TR2", "PLAIN.TRK"]);
  assert.deepEqual(trucks.filter((t) => t.twin).map((t) => t.file), ["PAIR.TR2"]);
  assert.equal(problems.length, 1);
});

test("a .TR2 is built with its parts at their offsets, a missing one said and keeping its number", async () => {
  const vfs = vfsOf([{ name: "TRUCK\\T.TR2", data: text(TR2) }, { name: "MODELS\\FRAME.BIN", data: square() }, { name: "MODELS\\HOOD.BIN", data: square() }]);
  const truck = await buildTruckRender(vfs, "T.TR2", palettes);
  const [hood, gone, second] = truck.destructible;
  const half = (hood.box.max[0] - hood.box.min[0]) / 2;
  assert.deepEqual([hood.box.min, hood.box.max], [[1 - half, 2, 3 - half], [1 + half, 2, 3 + half]]);
  assert.deepEqual(hood.pivot, [1, 2, 3]);
  assert.deepEqual([hood.hinge, hood.zones], [{ axis: [1, 0, 0], angle: -1 }, [1, 2]]);
  // The scene's z is mirrored.
  assert.equal(Math.min(...hood.model.meshes[0].positions.filter((_, i) => i % 3 === 2)), -(3 + half));
  assert.equal(gone.model, null);
  assert.ok(truck.missing.includes("MODELS\\GONE.BIN"));
  assert.equal(second.pivot[2], -5);
  assert.notEqual(second.model.name, hood.model.name);
});

test("a .TR2's flags and engine sounds are built, and what they name and nothing has is said", async () => {
  const more = `truckFlagTextureName
us.raw
flagPos
1,6,-10
flagSize
4.75,2.5
flagPart
2
truckFlagTextureName
US
flagPos
-1,6,-10
flagPart
9
truckFlagTextureName
LOST.RAW
flagPos
0,6,-10
truckFlagTextureName
US.RAW
tireModelBaseName
`;
  const sounds = "engineIdleSound\nv8idle.wav\nengineRunSound\nv8run\nengineThirdGearSound\nnone\nInstrument Cluster\n";
  const wav = new Uint8Array(44);
  wav.set(new TextEncoder().encode("RIFF"));
  wav.set(new TextEncoder().encode("WAVEfmt "), 8);
  const files = [
    { name: "TRUCK\\T.TR2", data: text(TR2.replace("tireModelBaseName\n", more) + sounds) }, { name: "MODELS\\FRAME.BIN", data: square() },
    { name: "MODELS\\HOOD.BIN", data: square() }, { name: "ART\\US.RAW", data: new Uint8Array(64 * 64) }, { name: "SOUND\\V8IDLE.WAV", data: wav },
  ];
  const palette = { resolve: async () => ({ palette: new Uint8Array(768) }) };
  const truck = await buildTruckRender(vfsOf(files), "T.TR2", palette);
  const flag = { texture: "US", pole: [0, 1, 0] };
  // A flagPart that names no part leaves the flag on the frame.
  assert.deepEqual(truck.flags, [
    { ...flag, pos: [1, 6, -10], length: 4.75, height: 2.5, part: 2 }, { ...flag, pos: [-1, 6, -10], length: 3, height: 2, part: null },
  ]);
  assert.deepEqual(Object.keys(truck.flagTextures), ["US"]);
  assert.deepEqual(truck.engineSounds, { idle: "V8IDLE", run: null, throttle: null, secondGear: null, thirdGear: "none" });
  for (const name of ["ART\\LOST.RAW", "flagPos (US)", "SOUND\\V8RUN.WAV"]) assert.ok(truck.missing.includes(name), `${name} in ${truck.missing}`);
  // A .TRK has neither.
  const old = await buildTruckRender(vfsOf([{ name: "TRUCK\\T.TRK", data: text(`MTM2 truckName\nOld\n${CLASSIC}${more}LONG\n${sounds}`) }]), "T.TRK", palette);
  assert.deepEqual([old.flags, old.engineSounds], [undefined, undefined]);
});

test("a .TR2 that is not there is built from its .TRK", async () => {
  const vfs = vfsOf([{ name: "TRUCK\\T.TRK", data: text(`MTM2 truckName\nOld\n${CLASSIC}`) }, { name: "MODELS\\SHELL.BIN", data: square() }]);
  const truck = await buildTruckRender(vfs, "T.TR2", palettes);
  assert.deepEqual([truck.file, truck.name, truck.destructible], ["T.TR2", "Old", undefined]);
});

// ---- Over the network and in a replay ----

test("a truck's parts travel with its damage code, and a sender without them leaves them be", () => {
  const entrants = [{ vehicle: 1, owned: true }, { vehicle: 2, owned: false }];
  const a = createNetRace({ entrants, rateHz: 20 });
  const reply = (off, hanging) => ({ parts: { trucks: [{ off, hanging }, { off: 0, hanging: 0 }], loose: [] } });
  assert.deepEqual(a.collect(reply(0, 0), 0), []);
  const [event] = a.collect(reply(1, 4), 1);
  assert.deepEqual(event, { kind: "damage", vehicle: 1, code: 0, parts: 1, hanging: 4 });
  assert.deepEqual(a.collect(reply(1, 4), 2), []);
  assert.equal(a.collect(reply(0, 0), 3).length, 1);

  const b = createNetRace({ entrants: [{ vehicle: 2, owned: true }, { vehicle: 1, owned: false }], rateHz: 20 });
  assert.equal(b.receive(event), true);
  assert.deepEqual(b.commands(), [{ name: "partsOwn", value: { truck: 1, off: 1, hanging: 4 } }]);
  b.receive({ kind: "damage", vehicle: 1, code: 7 });
  assert.deepEqual(b.commands(), []);
  assert.deepEqual(b.effects().map((e) => e.code), [0, 7]);
  // The room protocol lets them through, and only as 16-bit masks.
  assert.deepEqual(checkRaceEvent(event).value, event);
  assert.equal(checkRaceEvent({ ...event, parts: 0x10000 }).ok, false);
});

test("a replay keeps the parts, in the file and out of it, and gives them back at their time", () => {
  const recorder = createReplayRecorder({ level: "x.sit", vehicles: [{ truck: "A.TR2", driver: "Ann" }] });
  const pose = { pos: [0, 0, 0], euler: [0, 0, 0] };
  for (let t = 0; t <= 8; t += 1 / 16) recorder.update(t, [pose], [], () => 0, null, null, [t < 3 ? { off: 0, hanging: 0 } : t < 5 ? { off: 0, hanging: 1 } : { off: 1, hanging: 0 }]);
  const replay = parseMtmReplay(writeMtmReplay(recorder.build()));
  assert.equal(replay.parts.length, 2);
  const first = 0.25, film = createPlayback(replay);
  assert.deepEqual([1, 4, 6].map((t) => film.at(t - first).parts[0]), [{ off: 0, hanging: 0 }, { off: 0, hanging: 1 }, { off: 1, hanging: 0 }]);
  // The pause menu's last seconds start with the parts as they were.
  assert.deepEqual(createPlayback(recorder.build({ lastSeconds: 2 })).at(0).parts[0], { off: 1, hanging: 0 });
  assert.deepEqual(ringReplay(replay).parts, replay.parts);
});

test("a replay for the game names the .TRK beside each .TR2, and is refused without one", () => {
  const replay = { vehicles: [{ truck: "A.TR2" }, { truck: "B.TRK" }] };
  assert.deepEqual(classicTrucks(replay, [{ file: "A.TR2", twin: true }]).vehicles.map((v) => v.truck), ["A.TRK", "B.TRK"]);
  assert.equal(classicTrucks(replay, [{ file: "A.TR2" }]), null);
});
