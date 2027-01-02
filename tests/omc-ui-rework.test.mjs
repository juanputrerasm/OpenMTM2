import { test } from "node:test";
import assert from "node:assert/strict";
import { comboRows } from "../src/ui/combo.js";
import { EVO_DEFAULT_HEAD, evoDriverHead, evoHoodEye } from "../src/game/evo-hood.js";
import { HOOD_MODE, cameraMode, fovFor, startView, systemViews, withHood } from "../src/game/cameras.js";
import { readEvoTrackPicture } from "../src/worker/track-picture.js";

test("combo: the filter keeps the entries holding every typed word, any case; without it every entry", () => {
  const trucks = ["Bigfoot", "Chevrolet Suburban K2500 4WD (EVO2)", "Chevrolet Blazer (EVO1)", "Grave Digger"];
  assert.deepEqual(comboRows(trucks, "chev evo2", true), [1]);
  assert.deepEqual(comboRows(trucks, "  ", true), [0, 1, 2, 3]);
  assert.deepEqual(comboRows(trucks, "chev", false), [0, 1, 2, 3]);
});

test("hood: the .TRK's head, or 3 ft over the origin; the eye 0.667 over and 2.9 ahead of it", () => {
  assert.deepEqual(evoDriverHead({ "driverHead.initBPos": [-1.25, 3.3, -0.05] }), [-1.25, 3.3, -0.05]);
  assert.deepEqual(evoDriverHead({ "driverHead.initBPos": "-1.25, 3.3, -0.05" }), [-1.25, 3.3, -0.05]);
  assert.deepEqual(evoDriverHead({}), [...EVO_DEFAULT_HEAD]);
  const eye = evoHoodEye([-1.25, 3.3, -0.05]);
  assert.equal(eye[0], 0);
  assert.ok(Math.abs(eye[1] - 3.967) < 1e-9 && Math.abs(eye[2] - 2.85) < 1e-9);
});

test("hood: after the cockpit for a truck with an eye for it, with the game's lens", () => {
  assert.deepEqual(withHood([0, 19, 14], true), [0, 20, 19, 14]);
  assert.deepEqual(withHood([0, 19, 14], false), [0, 19, 14]);
  assert.deepEqual(withHood([15, 16], true), [20, 15, 16]);
  // EVO's list names the Hood first, as 4x42.exe numbers it (mode 0); a vehicle without one goes without it.
  assert.deepEqual(systemViews("evo"), [20, 0, 15, 16, 17, 18]);
  assert.deepEqual(withHood(systemViews("evo"), true), [20, 0, 15, 16, 17, 18]);
  assert.deepEqual(withHood(systemViews("evo"), false), [0, 15, 16, 17, 18]);
  assert.equal(startView("evo", false, NaN), 16);
  assert.equal(cameraMode(20), HOOD_MODE);
  assert.equal(fovFor(20, 120), fovFor(0, 120));
});

test("evo track picture: ART\\<stem>.TIF of the track's own game only", async () => {
  const mount = (family, files) => ({ name: family, family, readEntry: async (e) => e.bytes, files });
  const evo2 = mount("EVO2", { "ART\\ASPEN.TIF": { bytes: new Uint8Array([1]) } });
  const vfs = { scoped: () => ({ find: (path) => (evo2.files[path] ? { mount: evo2, entry: evo2.files[path] } : null) }) };
  const opts = { encode: async () => new Uint8Array([9]), decode: () => ({ width: 1, height: 1, rgba: new Uint8Array(4) }) };
  assert.deepEqual(await readEvoTrackPicture(vfs, "EVO2", "aspen", opts), { bytes: new Uint8Array([9]), type: "image/png" });
  // EVO1 asked: the hit is EVO2's archive, passed over.
  assert.equal(await readEvoTrackPicture(vfs, "EVO1", "aspen", opts), null);
  assert.equal(await readEvoTrackPicture(vfs, "MTM2", "aspen", opts), null);
  assert.equal(await readEvoTrackPicture(vfs, "EVO2", "../x", opts), null);
});
