import test from "node:test";
import assert from "node:assert/strict";
import { OMTM2_FONT, systemFontFor } from "../src/render/bitmap-text.js";

test("OpenMTM2 font in-game keeps the bitmap font's line height, so every layout keeps its size", () => {
  const font = systemFontFor(15);
  assert.equal(font.vector, true);
  assert.equal(font.lineHeight, 15);
  assert.ok(font.size > 0 && font.size <= 15);
  assert.match(OMTM2_FONT, /^"Russo One", "Trebuchet MS", "Segoe UI", system-ui, sans-serif$/);
});

test("OpenMTM2's font is the in-game default, and saves from before version 17 take it", async () => {
  const { DEFAULT_SETTINGS, migrateSettings } = await import("../src/app/settings.js");
  assert.equal(DEFAULT_SETTINGS.systemFont, true);
  assert.equal(migrateSettings({ version: 16, systemFont: false }).systemFont, true);
  assert.equal(migrateSettings({ version: 17, systemFont: false }).systemFont, false);
});
