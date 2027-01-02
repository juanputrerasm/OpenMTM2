import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { decodeDataTexture } from "../src/worker/art-texture.js";
import { prepareAtlasCockpit } from "../src/worker/cockpit-atlas.js";
import { parseCpt } from "../src/vendor/openphotex/mtm/cpt.js";
import { MRGL } from "../src/vendor/openphotex/model/bin.js";
import { writeBin } from "../src/vendor/openphotex/model/bin-write.js";
import {
  DEFAULT_SHIFT_RPM, LOOK_PITCH_MAX, LOOK_RECENTER_RATE, LOOK_YAW_MAX, checkLayout, gearIndex, gearLampLit, layoutVerticalFov, mergeLayout,
  mirrorCorners, mirrorFaces, sceneTurn, mirrorVerticalFov, projectionValue, resolveCockpit, shiftLightLit, shifterDegrees,
  speedoDegrees, stepCockpitLook, COCKPIT_CENTRE_ROW, tachDegrees, trkCockpitName, verticalFovFor, viewDirection, wheelDegrees,
} from "../src/game/cockpit3d.js";
import { litGaugeTexture } from "../src/game/cockpit3d.js";
import { CAB_VERTEX_STEP, prepareCab } from "../src/worker/cockpit-cab.js";
import { decodeModel } from "../src/worker/models.js";
import { buildCockpit3d, cockpitView, resolveTruckCockpit } from "../src/worker/cockpit3d.js";
import { createVfs } from "../src/worker/vfs.js";

// The shipped default layout (cockpit.pod DATA\_DEFAULT_CP.CPT, CP4_EXE_ANALYSIS.md 6), as numbers only.
const DEFAULT_TEXT = [
  "VERSION = 1", "CAB = _DEFAULT_CP.BIN", "EYE = 0, 4, 1",
  "SPEEDO = _DEFAULT_CPN1.BIN, -1.206169, 3.198295, 2.728, 0, 0, 1, 304.5, 2.65",
  "TACH = _DEFAULT_CPN2.BIN, 0.830596, 3.284966, 2.728, 0, 0, 1, 153, 0.0261",
  "WHEEL = _DEFAULT_CPW.BIN, 0, 2.937722, 1.85, 0, 0, 1, 7",
  "SHIFTER = _DEFAULT_CPS.BIN, 1.252, 2.595936, 2.542021, 1, 0, 0, -5.42, 5.38, 17.74, 30.26, 42.62, 53.42",
  ...["P", "R", "N", "1", "2", "3"].map((g) => `GEARLAMP_${g} = _DEFAULT_CPL${g}.BIN`),
  "SHIFTLIGHT = _DEFAULT_CPLS.BIN, 6500",
  "MIRROR = 1.023919, 4.46813, 2.75, 0, 0, -1, 1.152038, 0.351097, 65536",
].join("\r\n");
const base = checkLayout(parseCpt(DEFAULT_TEXT));
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
const bytes = (text) => new TextEncoder().encode(text);

test("a .TRK names its cockpit with its last two non-blank lines, COCKPIT then <name>.CPT, in its last 256 bytes", () => {
  assert.equal(trkCockpitName(bytes("MTM2\r\nTruck\r\nCOCKPIT\r\nMINE_CP.CPT\r\n\r\n")), "MINE_CP.CPT");
  assert.equal(trkCockpitName(bytes("MTM2\r\ncockpit\r\nmine.cpt")), "mine.cpt", "COCKPIT in any case");
  assert.equal(trkCockpitName(bytes("MTM2\r\nCOCKPIT\r\nMINE.CPT\r\nWave File\r\nx.wav")), null, "not the last two lines");
  assert.equal(trkCockpitName(bytes("COCKPIT\r\nA\\B.CPT")), null, "no path");
  assert.equal(trkCockpitName(bytes("COCKPIT\r\n.CPT")), null, "5 to 31 characters");
  assert.equal(trkCockpitName(bytes("COCKPIT\r\nMINE.CPT\r\n   \r\n")), "MINE.CPT", "blank lines after them are not lines");
  assert.equal(trkCockpitName(bytes(`COCKPIT\r\nMINE.CPT${" ".repeat(300)}`)), null, "trailing blanks still fill the 256 bytes");
  // Only the last 256 bytes: a COCKPIT line further up is not seen.
  assert.equal(trkCockpitName(bytes(`COCKPIT\r\n${"\r\n".repeat(130)}MINE.CPT`)), null);
  assert.equal(trkCockpitName(null), null);
});

test("the layout's checks: VERSION 1, EYE within 32 ft, FOV 30..150 truncated, the mirror's zoom 0 is 65536", () => {
  assert.equal(checkLayout(parseCpt("CAB = A.BIN")), null, "no VERSION line");
  assert.equal(checkLayout(parseCpt("VERSION = 2\nCAB = A.BIN")), null, "unsupported VERSION");
  assert.equal(base.cab, "_DEFAULT_CP.BIN");
  assert.deepEqual(base.eye, [0, 4, 1]);
  assert.equal(base.fov, null);
  assert.equal(base.mirror.zoom, 65536);
  assert.equal(base.shiftLight.rpm, 6500);
  const odd = checkLayout(parseCpt("VERSION=1\nEYE = 0, 40, 1\nFOV = 90.9\nCAB = NOEXT\nMIRROR = 0,4,2, 0,0,-1, 1, 0.5, 0\nSHIFTLIGHT = A.BIN"));
  assert.equal(odd.eye, null, "an EYE past 32 ft is the default's");
  assert.equal(odd.fov, 90);
  assert.equal(odd.cab, null, "a model name ends in .BIN");
  assert.equal(odd.mirror.zoom, 65536);
  assert.equal(odd.shiftLight.rpm, DEFAULT_SHIFT_RPM);
  assert.equal(checkLayout(parseCpt("VERSION=1\nFOV = 160")).fov, null);
  assert.equal(checkLayout(parseCpt("VERSION=1\nMIRROR = 0,4,2, 0,0,0, 1, 0.5")).mirror, null, "a mirror needs a normal");
  assert.equal(checkLayout(parseCpt("VERSION=1\nMIRROR = 0,4,2, 0,0,-1, 1, 0.5, 300000")).mirror, null, "zoom at most 0x40000");
  const quad = checkLayout(parseCpt("VERSION=1\nGEARLAMP_N = 1, 2.9, 2.4, 0.1, 0.05\nSHIFTLIGHT = 0.5, 3.5, 2.7, 0.1, 0.1, 7000"));
  assert.deepEqual(quad.gearLamps[2], { model: null, quad: { center: [1, 2.9, 2.4], w: 0.1, h: 0.05 } });
  assert.equal(quad.shiftLight.rpm, 7000);
  assert.equal(checkLayout(parseCpt("VERSION=1\nGEARLAMP_N = 1, 2.9, 2.4, 0, 0.05")).gearLamps[2], null, "0 < w");
});

test("which cockpit a truck gets: named found, named missing, powerbig or richford, else 2D; no default cab, 2D for all", () => {
  const all = () => true;
  assert.equal(resolveCockpit({ base: null, cluster: "powerbig" }).kind, "2d");
  assert.equal(resolveCockpit({ base, cluster: "powerbig", hasModel: (n) => n !== "_DEFAULT_CP.BIN" }).kind, "2d", "the default's CAB missing");
  assert.equal(resolveCockpit({ base: { ...base, cab: null }, named: "X.CPT", custom: base }).kind, "2d");
  assert.deepEqual(resolveCockpit({ base, cluster: "POWERBIG", hasModel: all }), { kind: "3d", layout: base, reason: "default cockpit" });
  assert.equal(resolveCockpit({ base, cluster: "richford", hasModel: all }).kind, "3d");
  assert.equal(resolveCockpit({ base, cluster: "dodgeram", hasModel: all }).kind, "2d", "another cluster keeps the 2D cockpit");
  const missing = resolveCockpit({ base, named: "MINE.CPT", custom: null, cluster: "dodgeram", hasModel: all });
  assert.equal(missing.kind, "3d");
  assert.equal(missing.layout, base, "named but missing: the default");
  const custom = checkLayout(parseCpt("VERSION=1\nCAB = MINE.BIN\nEYE = 0, 5, 0.5\nWHEEL = MINE_W.BIN, 0, 3, 2, 0, 0, 1, 5\nTACH = GONE.BIN, 0, 3, 2, 0, 0, 1, 100, 0.03"));
  const found = resolveCockpit({ base, named: "MINE.CPT", custom, hasModel: (n) => n !== "GONE.BIN" });
  assert.equal(found.kind, "3d");
  assert.equal(found.layout.cab, "MINE.BIN");
  assert.deepEqual(found.layout.eye, [0, 5, 0.5]);
  assert.equal(found.layout.wheel.model, "MINE_W.BIN");
  assert.deepEqual(found.layout.tach, base.tach, "a missing instrument model takes the default's whole instrument");
  assert.deepEqual(found.layout.speedo, base.speedo, "keys it does not have are the default's");
  assert.equal(mergeLayout(base, custom, (n) => n !== "MINE.BIN").cab, "_DEFAULT_CP.BIN", "a missing custom CAB is the default cab");
});

test("the instruments: needles a0 + k x reading, the wheel steer x 57.2958 x ratio, the shifter's angle per gear", () => {
  close(speedoDegrees(base.speedo, 0), 304.5);
  // 20 mph straight up, as the shipped dial prints it: 304.5 + 53 = 357.5.
  close(speedoDegrees(base.speedo, 20 * 5280 / 3600), 357.5);
  // The speed's size: backing up reads as going forward.
  close(speedoDegrees(base.speedo, -20 * 5280 / 3600), 357.5);
  // fmod 360.
  close(speedoDegrees(base.speedo, 40 * 5280 / 3600), (304.5 + 106) % 360);
  close(tachDegrees(base.tach, 1000), 179.1);
  close(wheelDegrees(base.wheel, 0.1), 0.1 * 57.2958 * 7);
  close(wheelDegrees(base.wheel, -0.1), -0.1 * 57.2958 * 7);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((g) => shifterDegrees(base.shifter, g)), [-5.42, 5.38, 17.74, 30.26, 42.62, 53.42]);
  assert.equal(gearIndex(0), 0);
  assert.equal(gearIndex(9), 5, "a higher gear holds the third's place");
  assert.equal(gearLampLit(3, 4), true);
  assert.equal(gearLampLit(2, 4), false, "only the current gear's lamp");
  assert.equal(shiftLightLit(base.shiftLight, 6500), false, "above the rpm, not at it");
  assert.equal(shiftLightLit(base.shiftLight, 6501), true);
});

// Rodrigues' rotation, right-handed, as three.js turns about an axis.
const rotate = (v, { axis: k, radians: t }) => {
  const c = Math.cos(t), s = Math.sin(t), d = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
  const x = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
  return [0, 1, 2].map((i) => v[i] * c + x[i] * s + k[i] * d * (1 - c));
};

test("a part's angle in the scene: clockwise as the driver sees it about +z, a lever's top back about +x", () => {
  // The needle's tip along +y; 90 degrees about +z points it right (scene +x), as the dial art reads clockwise.
  const tip = rotate([0, 1, 0], sceneTurn([0, 0, 1], 90));
  close(tip[0], 1); close(tip[1], 0);
  // The shifter's top about +x: a positive angle moves it back, toward the driver (scene +z is the truck's back).
  const top = rotate([0, 1, 0], sceneTurn([1, 0, 0], 30));
  assert.ok(top[2] > 0);
  // A positive steer turns the wheel's top to the right.
  assert.ok(rotate([0, 1, 0], sceneTurn(base.wheel.axis, wheelDegrees(base.wheel, 0.05)))[0] > 0);
});

test("FOV 106.26 is the projection value 65536: degrees across a 4:3 frame, 90 degrees top to bottom; the mirror's zoom is across its width", () => {
  assert.equal(projectionValue(106.26), 65536);
  close(verticalFovFor(65536), 90);
  close(layoutVerticalFov(base), 90);
  close(layoutVerticalFov({ ...base, fov: 90 }), 2 * Math.atan(0.75) * 180 / Math.PI); // 90 across 4:3 is 73.74 high
  close(mirrorVerticalFov(65536, 2), 2 * Math.atan(0.5) * 180 / Math.PI);
});

test("the mirror: its corners about C, drawn when the eye is before it and the view within 60 degrees of it", () => {
  const corners = mirrorCorners(base.mirror);
  const [c, n] = [base.mirror.center, base.mirror.normal];
  // n = (0, 0, -1): u = (nz, 0, -nx) = (-1, 0, 0), v = n x u = (0, 1, 0).
  close(corners[0][0], c[0] + base.mirror.w / 2);
  close(corners[0][1], c[1] + base.mirror.h / 2);
  for (const k of corners) close(k[2], c[2]);
  assert.ok(n);
  assert.equal(mirrorFaces(base.mirror, [0, 4, 1], viewDirection(0, 0)), true);
  assert.equal(mirrorFaces(base.mirror, [0, 4, 1], viewDirection(Math.PI, 0)), false, "looking back");
  assert.equal(mirrorFaces(base.mirror, [0, 4, 1], viewDirection(-Math.PI / 2, 0)), false, "looking left, past 60 degrees");
  assert.equal(mirrorFaces(base.mirror, [0, 4, 3], viewDirection(0, 0)), false, "the eye behind the glass");
});

// OpenMetalCrush PR #4 (och-dx): the stick gives an absolute head angle, reached at a bounded rate (cockpit3d.rs tests).
test("cockpit look: the stick sets the head's angle, reached at 540 degrees a second, held to 90 and 35", () => {
  let look = stepCockpitLook({ yaw: 0, pitch: 0 }, { x: 1, y: 0 }, 0.1);
  close(look.yaw, LOOK_RECENTER_RATE * 0.1);
  const target = { yaw: LOOK_YAW_MAX * 0.5, pitch: LOOK_PITCH_MAX };
  look = stepCockpitLook({ yaw: 0, pitch: 0 }, { x: 0.5, y: 1 }, 0.25);
  assert.deepEqual(look, target);
  assert.deepEqual(stepCockpitLook(look, { x: 0.5, y: 1 }, 0.25), target, "holding the stick does not add up rotation");
  look = stepCockpitLook({ yaw: 2.6, pitch: 0.6 }, { x: 1, y: 1 }, 0.25);
  close(look.yaw, LOOK_YAW_MAX);
  close(look.pitch, LOOK_PITCH_MAX);
  close(LOOK_YAW_MAX * 180 / Math.PI, 90, 0.01);
  close(LOOK_PITCH_MAX * 180 / Math.PI, 35, 0.01);
  assert.deepEqual(stepCockpitLook({ yaw: 1, pitch: -0.5 }, { x: 1, y: 1 }, 0), { yaw: 1, pitch: -0.5 });
  assert.deepEqual(stepCockpitLook(target, { x: 0.5, y: 0 }, 0.25), { yaw: target.yaw, pitch: 0 }, "one axis returns while the other is held");
});

test("cockpit look: letting go of the stick brings the view back to the centre at the same rate at any frame rate", () => {
  const original = { yaw: 1, pitch: -0.5 };
  const partial = stepCockpitLook(original, { x: 0, y: 0 }, 0.045);
  assert.ok(partial.yaw > 0 && partial.yaw < original.yaw);
  assert.ok(partial.pitch < 0 && partial.pitch > original.pitch);
  close(partial.pitch, -partial.yaw * 0.5);
  assert.deepEqual(stepCockpitLook(original, null, 0.045), partial);
  assert.deepEqual(stepCockpitLook(original, { x: 0, y: 0 }, 0.25), { yaw: 0, pitch: 0 });
  assert.deepEqual(stepCockpitLook(original, null, 0), original);
  assert.deepEqual(stepCockpitLook({ yaw: 0, pitch: 0 }, null, 0.016), { yaw: 0, pitch: 0 });
  for (const hz of [30, 60, 144]) {
    let look = { yaw: -LOOK_YAW_MAX, pitch: LOOK_PITCH_MAX };
    for (let i = 0; i < Math.trunc(hz * 0.5); i++) look = stepCockpitLook(look, { x: 0, y: 0 }, 1 / hz);
    assert.deepEqual(look, { yaw: 0, pitch: 0 }, `${hz} Hz`);
  }
});

// A one-triangle model, enough for the rules to find a model there.
const tinyBin = () => writeBin({ vertices: [0, 0, 0, 512, 0, 0, 0, 512, 0], groups: [{ opcode: MRGL.FACET, texture: "", faces: [{ vertexIndices: [0, 1, 2] }] }] }).bytes;
const vfsOf = (files) => ({ find: () => null, read: async (path) => files[path] ?? null });
const trk = (cluster, tail = "") => bytes(`MTM2\r\nTest\r\ntruckModelBaseName\r\ntest\r\nInstrument Cluster\r\n${cluster}\r\n${tail}`);

test("the worker resolves a truck's cockpit from the files: the default's models, a named one, and 2D without them", async () => {
  const models = Object.fromEntries(["_DEFAULT_CP", "_DEFAULT_CPN1", "_DEFAULT_CPN2", "_DEFAULT_CPW", "_DEFAULT_CPS", "MINE"].map((n) => [`MODELS\\${n}.BIN`, tinyBin()]));
  const files = {
    "DATA\\_DEFAULT_CP.CPT": bytes(DEFAULT_TEXT), "DATA\\MINE.CPT": bytes("VERSION = 1\r\nCAB = MINE.BIN\r\n"), ...models,
    "TRUCK\\BIG.TRK": trk("powerbig"), "TRUCK\\RAM.TRK": trk("dodgeram"), "TRUCK\\OWN.TRK": trk("dodgeram", "COCKPIT\r\nMINE.CPT\r\n"),
  };
  const vfs = vfsOf(files);
  assert.equal((await resolveTruckCockpit(vfs, "BIG.TRK")).kind, "3d");
  assert.equal((await resolveTruckCockpit(vfs, "RAM.TRK")).kind, "2d");
  const own = await buildCockpit3d(vfs, "own.trk", null);
  assert.equal(own.layout.cab, "MINE.BIN");
  assert.equal(own.layout.speedo.model, "_DEFAULT_CPN1.BIN");
  assert.ok(own.models["MINE.BIN"] && !own.models["_DEFAULT_CP.BIN"], "only the models the layout draws");
  assert.equal(own.layout.gearLamps[0].model, "_DEFAULT_CPLP.BIN", "a lamp the install lacks stays named, and is not drawn");
  assert.equal(await buildCockpit3d(vfs, "CPR:CAR.CAR", null), null, "another game's vehicle keeps the 2D cockpit");
  assert.equal(await buildCockpit3d(vfsOf({ ...files, "MODELS\\_DEFAULT_CP.BIN": undefined }), "BIG.TRK", null), null, "no default cab: 2D");
});

test("another archive's 3D cockpit takes the place of the free pack's, which is mounted first; the truck is still the pack's", async () => {
  const pod = (name, files, extra = {}) => ({
    name, family: "MTM", ...extra, readEntry: async (entry) => files[entry.normalizedName],
    archive: { entries: Object.keys(files).map((normalizedName) => ({ normalizedName })) },
  });
  const cockpit = (rpm, more = {}) => ({
    "DATA/_DEFAULT_CP.CPT": bytes(DEFAULT_TEXT.replace("6500", String(rpm))), "MODELS/_DEFAULT_CP.BIN": tinyBin(), ...more,
  });
  const pack = [
    pod("OCOCKPIT.POD", cockpit(1000), { free: true }), pod("OTRUCKS2.POD", { "TRUCK/BIG.TRK": trk("powerbig") }, { free: true }),
  ];
  const rpmOf = async (...mounts) => (await resolveTruckCockpit(createVfs(mounts), "BIG.TRK")).layout.shiftLight.rpm;
  assert.equal(await rpmOf(...pack), 1000, "the pack's, with no other");
  assert.equal(await rpmOf(...pack, pod("TRACK.POD", { "ART/X.RAW": bytes("x") }), pod("HIPOL.POD", cockpit(2000))), 2000, "an added one");
  assert.equal(await rpmOf(...pack, pod("HIPOL.POD", cockpit(2000)), pod("COCKPIT.POD", cockpit(3000))), 2000, "the first of two others");
  // Another archive's truck of the same name does not come with its cockpit: everything else is still the pack's first.
  const both = createVfs([...pack, pod("HIPOL.POD", cockpit(2000, { "TRUCK/BIG.TRK": trk("dodgeram") }))]);
  assert.equal((await resolveTruckCockpit(both, "BIG.TRK")).kind, "3d");
  assert.equal(both.find("TRUCK/BIG.TRK").mount.name, "OTRUCKS2.POD");
  assert.equal(cockpitView(both).find("MODELS/_DEFAULT_CP.BIN").mount.name, "HIPOL.POD");
  // Another game's archive never answers for MTM2's, the pack last or not.
  const foreign = createVfs([...pack, pod("EVO.POD", cockpit(4000), { family: "EVO2" })]);
  assert.equal(cockpitView(foreign).find("DATA/_DEFAULT_CP.CPT").mount.name, "OCOCKPIT.POD");
});

test("the 3D cockpit's view centre sits at 208 / 480 of the screen's height, as CP4 sets it (FUN_1401fd850)", () => {
  assert.equal(COCKPIT_CENTRE_ROW, 208 / 480);
});

// OpenMetalCrush PR #6 (och-dx), track_scene.rs `cockpit_needles_self_light_regardless_of_material_colour`.
test("headlights on: the speedometer's and tachometer's faces are lit, and the needles lit in their own colour", async () => {
  const { LIT_GAUGE_COLOUR, litGaugeTexture, litNeedleColour } = await import("../src/game/cockpit3d.js");
  assert.ok(litGaugeTexture("CPD_SPEEDO.RAW"));
  assert.ok(litGaugeTexture("art\\cpd_tach.raw"));
  assert.ok(!litGaugeTexture("CPD_SHIFT.RAW"), "the selector plate keeps the cab's light");
  assert.ok(!litGaugeTexture(null));
  assert.deepEqual([...LIT_GAUGE_COLOUR], [190, 190, 190]);
  assert.deepEqual(litNeedleColour([255, 255, 255], true), [255, 255, 255]);
  assert.deepEqual(litNeedleColour([120, 20, 15], false), [220, 20, 15]);
  assert.deepEqual(litNeedleColour([30, 4, 4], false), [220, 4, 4]);
  assert.deepEqual(litNeedleColour([200, 200, 200], false), [200, 200, 200]);
  assert.deepEqual(litNeedleColour([12, 12, 12], false), [12, 12, 12], "a dark hub stays dark");
  assert.deepEqual(litNeedleColour([160, 10, 10], true), [160, 10, 10], "a textured face keeps its tint");
});

// Community Patch 4 beta 0.55 hotfix 3's key (docs/CP4_EXE_ANALYSIS.md 6, BACKLIT).
test("BACKLIT: the textures lit with the headlights, up to eight good names, an empty line none, no line the gauges", () => {
  const backlit = (...lines) => checkLayout(parseCpt(["VERSION = 1", ...lines].join("\n"))).backlit;
  assert.equal(base.backlit, null);
  assert.deepEqual(backlit("BACKLIT = CPD_SPEEDO.RAW, cpd_tach.raw"), ["CPD_SPEEDO.RAW", "CPD_TACH.RAW"]);
  assert.deepEqual(backlit("BACKLIT = A.PNG, OK.RAW, ART\\B.RAW, A B.RAW, .RAW"), ["OK.RAW"]);
  assert.equal(backlit("BACKLIT = A.PNG"), null, "no good name: as if it were not there");
  assert.deepEqual(backlit("BACKLIT ="), []);
  assert.equal(backlit(`BACKLIT = ${Array.from({ length: 10 }, (_, i) => `T${i}.RAW`).join()}`).length, 8);
  assert.deepEqual(backlit("BACKLIT = A.RAW", "BACKLIT = B.RAW"), ["B.RAW"]);
  assert.deepEqual(backlit("BACKLIT = A.RAW", "BACKLIT = B.PNG"), ["A.RAW"], "the last good line");
  assert.equal(litGaugeTexture("ART\\cpd_speedo.png"), true);
  assert.equal(litGaugeTexture("CPD_ATLAS.RAW"), false);
  assert.equal(litGaugeTexture("CPD_ATLAS.PNG", ["CPD_ATLAS.RAW"]), true, "matched to the first dot");
  assert.equal(litGaugeTexture("CPD_SPEEDO.RAW", ["CPD_ATLAS.RAW"]), false);
  assert.equal(litGaugeTexture("CPD_SPEEDO.RAW", []), false);
  // A custom layout's list replaces the default's; without one the default's stays.
  const over = (line) => mergeLayout({ ...base, backlit: ["CPD_TACH.RAW"] }, checkLayout(parseCpt(`VERSION = 1\n${line}`))).backlit;
  assert.deepEqual(over("BACKLIT = MINE.RAW"), ["MINE.RAW"]);
  assert.deepEqual(over("BACKLIT ="), []);
  assert.deepEqual(over("FOV = 90"), ["CPD_TACH.RAW"]);
});

// OMC track_scene.rs `default_atlas_only_lights_instruments_and_offsets_the_switch`.
const cabMesh = (textureName, triangles) => ({
  textureName, normals: new Float32Array(triangles.length * 9),
  positions: new Float32Array(triangles.flatMap(([[x, y, z]]) => [x, y, z, x + 0.02, y, z, x, y + 0.02, z])),
  uvs: new Float32Array(triangles.flatMap(([, [u, v]]) => [u, v, u + 0.02, v, u, v + 0.02])),
});
test("the default cab: its small dials are a mesh of their own to light, and the old switch decal is lifted", () => {
  const dials = Array.from({ length: 7 }, (_, i) => [[1.5, 2.5, -2.5], [(i % 4) * 0.25 + 0.01, (i >> 2) * 0.25 + 0.01]]);
  const atlas = cabMesh("CPD_ATLAS.RAW", [...dials,
    [[-1.8, 2.2, 0.1], [0.01, 0.01]], // the same tile elsewhere in the cab
    [[-2, 2.6, -2.949], [0.76, 0.26]], // the switch decal
  ]);
  const plate = cabMesh("CPD_PLATE.RAW", [[[-2, 2.6, -2.949], [0, 0]]]);
  const model = { name: "_DEFAULT_CP.BIN", meshes: [atlas, plate] };
  const textures = { "CPD_ATLAS.RAW": { width: 1024, height: 1024 } };
  const { meshes } = prepareCab(model, textures).model;
  assert.deepEqual(meshes.map((m) => [m.textureName, !!m.auxiliaryGauge, m.positions.length / 9]), [["CPD_ATLAS.RAW", false, 2], ["CPD_ATLAS.RAW", true, 7], ["CPD_PLATE.RAW", false, 1]]);
  assert.ok(Math.abs(meshes[0].positions[11] - (-2.949 + 1 / 256)) < 1e-5);
  assert.ok(Math.abs(meshes[2].positions[2] + 2.949) < 1e-5, "the metal under it stays");
  assert.ok(Math.abs(atlas.positions[74] + 2.949) < 1e-5, "the model given is not changed");
  // Another cockpit, or another picture in the atlas' place, is left as it is; a smaller Texture size is the same picture.
  assert.equal(prepareCab({ ...model, name: "MINE.BIN" }, textures).model.meshes.length, 2);
  assert.equal(prepareCab(model, { "CPD_ATLAS.RAW": { width: 512, height: 512 } }).model.meshes.length, 2);
  assert.equal(prepareCab(model, { "CPD_ATLAS.RAW": { width: 512, height: 512 } }, 512).model.meshes.length, 3);
});

test("the default cab: a face lying on another in the same plane moves half a step", () => {
  const at = (x, y, z) => [x * CAB_VERTEX_STEP, y * CAB_VERTEX_STEP, -z * CAB_VERTEX_STEP];
  const face = (...corners) => ({ textureName: "CPD_GREY.RAW", normals: new Float32Array(9), uvs: new Float32Array(6), positions: new Float32Array(corners.flat()) });
  const on = face(at(-457, 725, 753), at(-457, 744, 753), at(-457, 725, 763)), off = face(at(-450, 725, 753), at(-457, 744, 753), at(-457, 725, 763));
  const { model } = prepareCab({ name: "_DEFAULT_CP.BIN", meshes: [on, off] }, {});
  for (const v of [0, 3, 6]) assert.ok(Math.abs(model.meshes[0].positions[v] / CAB_VERTEX_STEP + 456.5) < 1e-3);
  assert.equal(model.meshes[1], off);
});

test("the low bit of the vertices is kept only where it is asked for", () => {
  const bin = (z) => writeBin({ vertices: [0, 0, z, 512, 0, z, 0, 512, z], groups: [{ opcode: MRGL.FACET, texture: "", faces: [{ vertexIndices: [0, 1, 2] }] }] }).bytes;
  const made = [754, 755].map(bin);
  const z = (options) => made.map((b) => decodeModel(b, "A.BIN", 1, options).meshes[0].positions[2]);
  const [a, b] = z(), [c, d] = z({ lowBit: true });
  assert.equal(a, b);
  assert.ok(Math.abs((c - d) - CAB_VERTEX_STEP) < 1e-6);
});

test("the default cab's printed gear plate is marked, no other cab's nor another picture", () => {
  const plate = (name, side) => prepareCab({ name, meshes: [cabMesh("CPD_SHIFT.RAW", [[[0, 0, 0], [0, 0]]])] }, { "CPD_SHIFT.RAW": { width: side, height: side } }).model.meshes[0].gearSelector ?? false;
  assert.deepEqual([plate("_DEFAULT_CP.BIN", 512), plate("_DEFAULT_CP.BIN", 256), plate("MINE.BIN", 512)], [true, false, false]);
});

/** An atlas cockpit in small: a dash with one needle and one other face, a wheel with its rim, and one gear's lamp. */
const picture = (texel) => ({ width: 32, height: 32, rgba: Uint8ClampedArray.from({ length: 32 * 32 * 4 }, (_, i) => texel[i % 4]) });
function atlasCockpit(gripAlpha) {
  const rim = { textureName: "_DEFAULTW.RAW", normals: new Float32Array(9), uvs: new Float32Array(6).fill(0.5), positions: new Float32Array([2, 0, 0, 0, 2, 0, -2, 0, 0]) };
  return {
    layout: { gearLamps: [{ model: "_DEFAULT_CPLP.BIN" }, { model: "MINE.BIN" }, null, null, null, null] },
    models: {
      "_DEFAULT_CP.BIN": { name: "_DEFAULT_CP.BIN", meshes: [cabMesh("_DEFAULT1.RAW", [[[3.27, 1.9, -4.82], [0, 0]], [[0, 1, -4], [0, 0]]]), cabMesh("_DEFAULTD.RAW", [[[3.27, 1.9, -4.82], [0, 0]]])] },
      "_DEFAULT_CPW.BIN": { meshes: [rim] },
      "_DEFAULT_CPLP.BIN": { meshes: [cabMesh("_DEFAULTL.RAW", [[[2.5, 0.85, -4.5], [0, 0.8]]])] },
      "MINE.BIN": { meshes: [cabMesh("_DEFAULTL.RAW", [[[2.5, 0.85, -4.5], [0, 0.8]]])] },
    },
    textures: { "_DEFAULTL.RAW": picture([200, 70, 30, 255]), "_DEFAULTW_N": picture([1, 2, 3, gripAlpha]), "_DEFAULT1_N": picture([1, 2, 3, 200]), "OTHER_N": picture([1, 2, 3, 200]) },
  };
}

test("a cockpit baked into atlases: its small needles are a mesh of their own and a lamp shows its letter without its colour", () => {
  const { layout, models, textures } = atlasCockpit(0);
  const out = prepareAtlasCockpit(layout, models, textures);
  assert.deepEqual(out.models["_DEFAULT_CP.BIN"].meshes.map((m) => [m.textureName, !!m.auxiliaryNeedle, m.positions.length / 9]), [["_DEFAULT1.RAW", false, 1], ["_DEFAULT1.RAW", true, 1], ["_DEFAULTD.RAW", false, 1]]);
  const [lamp] = out.models["_DEFAULT_CPLP.BIN"].meshes;
  assert.ok(lamp.printedLamp);
  assert.deepEqual([...out.textures[lamp.textureName].rgba.slice(0, 4)], [200, 200, 200, 255]);
  assert.equal(out.models["MINE.BIN"], models["MINE.BIN"], "another lamp is drawn as before");
  assert.deepEqual([...textures["_DEFAULTL.RAW"].rgba.slice(0, 4)], [200, 70, 30, 255], "the picture the shift light uses stays");
});

test("a cockpit baked into atlases: a shine mask the wrong way round is turned over, told by the wheel's grip", () => {
  const alpha = (grip, name) => { const { layout, models, textures } = atlasCockpit(grip); return prepareAtlasCockpit(layout, models, textures).textures[name].rgba[3]; };
  assert.deepEqual([alpha(0, "_DEFAULTW_N"), alpha(0, "_DEFAULT1_N"), alpha(0, "OTHER_N")], [255, 55, 200]);
  assert.deepEqual([alpha(255, "_DEFAULTW_N"), alpha(255, "_DEFAULT1_N")], [255, 200], "a file with the engine's sense stays");
});

test("a cockpit that is not baked into atlases is left as it is", () => {
  const { layout, models, textures } = atlasCockpit(0);
  models["_DEFAULT_CP.BIN"].meshes.shift();
  const out = prepareAtlasCockpit(layout, models, textures);
  assert.ok(out.models === models && out.textures === textures);
});

test("a normal map is read as it is stored: its colour stays where its alpha is 0", async () => {
  const chunk = (type, data) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length, 0); b.write(type, 4, "latin1"); data.copy(b, 8); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(1, 0); head.writeUInt32BE(1, 4); head[8] = 8; head[9] = 6;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.from([0, 120, 130, 250, 0]))), chunk("IEND", Buffer.alloc(0))]);
  const { rgba } = await decodeDataTexture(new Uint8Array(png), "A_N.PNG", "PNG");
  assert.deepEqual([...rgba], [120, 130, 250, 0]);
});
