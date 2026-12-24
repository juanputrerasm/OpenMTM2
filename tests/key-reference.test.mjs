import test from "node:test";
import assert from "node:assert/strict";
import { KEY_REFERENCE_PAGES, keyReference } from "../src/game/input/key-reference.js";
import { FLY_SCHEMES } from "../src/game/fly-camera.js";

const pages = KEY_REFERENCE_PAGES.map((page) => page.id);
const keysOf = (id, settings, label) => keyReference(id, settings).find((r) => r.label === label)?.keys;

test("the key lists: four pages, each row a name and its keys", () => {
  assert.deepEqual(pages, ["system", "replay", "fly", "gold"]);
  for (const id of pages) {
    for (const r of keyReference(id, {})) {
      assert.ok(r.head || r.note || r.flyControls || (r.label && r.keys), `${id}: ${JSON.stringify(r)}`);
      assert.ok(!/\u2014/.test(JSON.stringify(r)));
    }
  }
});

test("the key lists follow the player's keys, with Shift on every one of them", () => {
  assert.equal(keysOf("system", {}, "Camera Previous"), "Shift + V");
  const settings = { bindings: { camera: ["KeyJ", "F2"], chat: [] } };
  assert.equal(keysOf("system", settings, "Camera Next"), "J / F2");
  assert.equal(keysOf("replay", settings, "Camera Previous"), "Shift + J / Shift + F2");
  assert.equal(keysOf("system", settings, "Open chat"), "Unassigned");
  assert.equal(keysOf("gold", {}, "Camera FOV Zoom In"), "Shift + + / Shift + Numpad Add");
});

test("the number keys are listed with the views they pick now", () => {
  const slots = (settings) => keyReference("system", settings).filter((r) => /^(\d) \/ Numpad \1$/.test(r.keys ?? ""));
  assert.equal(slots({ cameraSystem: "mtm2" }).length, 10);
  assert.equal(slots({ cameraSystem: "mtm2" }).at(-1).keys, "0 / Numpad 0");
  assert.equal(slots({ shortViewCycle: true, shortViews: [0, 2] }).length, 2);
});

test("the Free Camera page lists the picked scheme's keys", () => {
  for (const flyControls of FLY_SCHEMES) assert.ok(keysOf("fly", { flyControls }, "change the controls") === "C", flyControls);
  assert.equal(keysOf("fly", { flyControls: "hb" }, "turbo thrust"), "F");
  assert.equal(keysOf("fly", { flyControls: "traxx" }, "turbo thrust"), undefined);
});
