import { test } from "node:test";
import assert from "node:assert/strict";
import { CREDITS_BOX, CREDITS_DELAY_MS, CREDITS_SPEED, aboutText, creditsDone, creditsOffset } from "../src/game/about.js";
import { AUTHOR, CONTENT_CREDITS, openmtm2Credits } from "../src/app/credits.js";
import { createStrings } from "../src/game/strings.js";

const t = createStrings();
test("about: the credits box and roll speed are the game's (MONSTER_EXE_ANALYSIS.md 1, About screen)", () => {
  assert.deepEqual({ ...CREDITS_BOX }, { x: 384, y: 127, height: 254 });
  assert.equal(CREDITS_SPEED, 24);
  assert.equal(CREDITS_DELAY_MS, 500);
});

test("about: the roll waits 500 ms, then moves 24 px a second", () => {
  assert.equal(creditsOffset(0), 0);
  assert.equal(creditsOffset(500), 0);
  assert.equal(creditsOffset(1500), 24);
  assert.equal(creditsOffset(10500), 240);
});

test("about: the screen leaves once the roll's last box height is in the box", () => {
  assert.equal(creditsDone(0, 1000), false);
  assert.equal(creditsDone(745, 1000), false);
  assert.equal(creditsDone(746, 1000), true);
});

test("about: OpenMTM2 alone, its version and its own lines; no other game's build or legal text", () => {
  const about = aboutText(t, { openmtm2Version: "0.8.0" });
  assert.deepEqual(about.title, ["OpenMTM2 project", "OpenMTM2 Web v0.8.0"]);
  // The version and its build are said once: the text does not repeat them.
  assert.deepEqual(aboutText(t, { openmtm2Version: "0.8.0", build: "b1" }).title, ["OpenMTM2 project", "OpenMTM2 Web v0.8.0 build b1"]);
  assert.ok(!about.text.some((line) => line.includes("0.8.0")));
  assert.ok(!about.text.some((line) => /Monster Truck Madness|Microsoft|Terminal Reality|Installed version/.test(line)));
});

test("about: the roll is OpenMTM2's credits, then everyone whose work its content is made from", () => {
  const lines = openmtm2Credits(t).map((line) => line.text);
  assert.deepEqual(lines.slice(0, 10), [
    "OpenMTM2", "Open source MTM2 engine", "",
    "OpenMetalCrush is the native Win/Mac/Linux rust version of OMTM2", "",
    "Lead dev: JP Utreras (Kmaster)", "Enhanced Graphics, XR, PBR: Loren Burkholder", "& the rest of the OMTM2/OMC contributors", "",
    "Built on OpenPhotex technology.",
  ]);
  assert.deepEqual(lines.slice(-2), ["Testing", "Thanks to OG_RuDeE, KimikoFan2, Ford-chan and LegendOfWii for testing"]);
  assert.ok(lines.includes("Nrrivas (La Julia)"));
  assert.equal(AUTHOR, "Juan Pablo Utreras");
  for (const [heading, names] of CONTENT_CREDITS) {
    assert.ok(lines.includes(heading), heading);
    for (const name of names) assert.ok(lines.includes(name), name);
  }
  assert.ok(lines.some((line) => line.includes("Kevin MacLeod")) && lines.some((line) => line.includes("Benboncan")) && lines.some((line) => line.includes("William Andrus")));
});
