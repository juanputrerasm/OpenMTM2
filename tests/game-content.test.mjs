// What the mounted archives can do (src/install/game-content.js), told by the files they hold.
import test from "node:test";
import assert from "node:assert/strict";
import { gameFeatures, missingRoles, missingRolesMessage, neededArchives, NO_FEATURES, resolveSkin } from "../src/install/game-content.js";
import { isTrialPodSet, podRole } from "../src/install/pod-names.js";

const STARTUP = ["DATA\\SUN.TXT", "MODELS\\GARAGE.BIN"], SOUND = ["SOUND\\ACCEL3B.WAV"], TRUCKS = ["TRUCK\\BIGFOOT.TRK", "MODELS\\AXLE3.BIN"];
const CLASSIC = ["START", "DRIVER", "RACES", "GARAGE", "RESULTS", "HALLFAME"].map((name) => `UI\\${name}.BMP`);
const COCKPIT = ["DATA\\_DEFAULT_CP.CPT", "MODELS\\_DEFAULT_CP.BIN"];

test("the start-up files, the sounds and the trucks are all the game needs, in any archive, any case and any sound format", () => {
  assert.deepEqual(missingRoles([...STARTUP, ...SOUND, ...TRUCKS]), []);
  assert.deepEqual(missingRoles(["data/sun.txt", "models/garage.bin", "sound/accel3b.ogg", "truck/x.trk", "models/axle3.bin"]), []);
  assert.deepEqual(missingRoles([]), ["Startup", "Sound", "Trucks"]);
  assert.deepEqual(missingRoles([...STARTUP, "SOUND\\ACCEL3B.TXT", "TRUCK\\.TRK", "MODELS\\AXLE3.BIN"]), ["Sound", "Trucks"]);
  assert.match(missingRolesMessage(["Sound"]), /Sound \(SOUND\/ACCEL3B\.\*\)/);
});

test("the classic menus need every one of their screens, the 3D cockpit its layout and its cab", () => {
  assert.deepEqual(gameFeatures([...CLASSIC, ...COCKPIT]), { classicUi: true, cockpit3d: true });
  // A Community Patch's UI.POD has other names, and MTM1's only two of the screens.
  assert.equal(gameFeatures(["UI\\START480.BMP", "UI\\RACES480.BMP"]).classicUi, false);
  assert.equal(gameFeatures(["UI\\GARAGE.BMP", "UI\\RACES.BMP"]).classicUi, false);
  assert.equal(gameFeatures(COCKPIT.slice(0, 1)).cockpit3d, false);
  assert.deepEqual(gameFeatures([]), { ...NO_FEATURES });
});

test("the menus are classic only where their art is mounted, and then unless Modern is chosen", () => {
  assert.equal(resolveSkin("auto", { classicUi: true }), "classic");
  assert.equal(resolveSkin("modern", { classicUi: true }), "modern");
  assert.equal(resolveSkin("classic", { classicUi: false }), "modern");
  assert.equal(resolveSkin("classic", undefined), "modern");
});

test("an archive stays while it alone holds something the game needs", () => {
  assert.deepEqual(neededArchives([STARTUP, SOUND, TRUCKS, CLASSIC, COCKPIT]), [true, true, true, false, false]);
  // Two sets of sounds: neither is needed for itself.
  assert.deepEqual(neededArchives([STARTUP, SOUND, SOUND, TRUCKS]), [true, false, false, true]);
  assert.deepEqual(neededArchives([]), []);
});

test("the trial's archive names stand for the full game's", () => {
  assert.equal(podRole("system\\uix.pod"), "UI.POD");
  assert.equal(podRole("mine.pod"), "MINE.POD");
  assert.equal(isTrialPodSet(["STARTUP.POD", "UIX.POD"]), true);
  assert.equal(isTrialPodSet(["STARTUP.POD", "UI.POD"]), false);
});
