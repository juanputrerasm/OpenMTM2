import { test } from "node:test";
import assert from "node:assert/strict";
import { MINI_OTHER, MINI_SOUND, MINI_STARTUP, MINI_TRUCKS } from "./helpers/mini-pods.mjs";
import { parsePodIni, installPathKey } from "../src/install/pod-ini.js";
import { RETAIL_PODS, readStock, skipWithoutStock } from "./helpers/stock.mjs";

test("parsePodIni reads the count and names, in order, any whitespace", () => {
  const ini = parsePodIni("3\r\nstartup.pod\r\nmusic.pod\r\nsystem\\ui.pod\r\n");
  assert.equal(ini.declared, 3);
  assert.deepEqual(ini.paths, ["startup.pod", "music.pod", "system/ui.pod"]);
  assert.deepEqual(ini.keys, ["STARTUP.POD", "MUSIC.POD", "SYSTEM/UI.POD"]);
  assert.deepEqual(ini.warnings, []);
});

test("parsePodIni reports short lists, extra names and duplicates", () => {
  assert.match(parsePodIni("4 a.pod b.pod").warnings[0], /declares 4 archives but lists 2/);
  assert.match(parsePodIni("1 a.pod b.pod").warnings[0], /1 entries beyond its count/);
  const dup = parsePodIni("2 a.pod A.POD");
  assert.deepEqual(dup.keys, ["A.POD"]);
  assert.match(dup.warnings[0], /twice/);
  assert.match(parsePodIni("startup.pod").warnings[0], /count/);
  assert.deepEqual(parsePodIni("1\r\na.pod\r\n\x1a").warnings, []);
});

test("installPathKey compares paths without case or slash style", () => {
  assert.equal(installPathKey("\\System\\Startup.pod"), "SYSTEM/STARTUP.POD");
});

test("the stock POD.INI lists the 19 retail archives in retail order; mods may come with them", { skip: skipWithoutStock("POD.INI") }, () => {
  const ini = parsePodIni(new TextDecoder().decode(readStock("POD.INI")));
  // A player's POD.INI may mount HD textures or truck packs too, usually first so they win.
  assert.deepEqual(ini.keys.map((key) => key.toUpperCase()).filter((key) => RETAIL_PODS.includes(key)), RETAIL_PODS);
  assert.deepEqual(ini.warnings, []);
});

test("findArchive falls back to the file name in the folder, then in SYSTEM", async () => {
  const { findArchive } = await import("../src/install/inspect-source.js");
  const files = { "STARTUP.POD": 1, "SYSTEM/TRUCK.POD": 2 };
  const source = { getFile: async (p) => (files[installPathKey(p)] ? { name: p } : null) };
  assert.equal((await findArchive(source, "C:\\Games\\MTM2\\startup.pod")).path, "startup.pod");
  assert.equal((await findArchive(source, "truck.pod")).path, "SYSTEM/truck.pod");
  assert.equal(await findArchive(source, "x.pod"), null);
});

test("inspectSource needs only POD.INI and archives holding what the game needs, whatever their names, and no executable", async () => {
  const { inspectSource } = await import("../src/install/inspect-source.js");
  const files = {
    "POD.INI": new Blob(["3\r\nmine.pod\r\nnoises.pod\r\ncars.pod\r\n"]),
    "MINE.POD": new Blob([MINI_STARTUP]), "NOISES.POD": new Blob([MINI_SOUND]), "CARS.POD": new Blob([MINI_TRUCKS]),
    // Not in the list: it stays out.
    "GAME.POD": new Blob([MINI_OTHER]),
  };
  const asked = [];
  const source = { getFile: async (p) => { asked.push(installPathKey(p)); return files[installPathKey(p)] ?? null; } };
  const result = await inspectSource(source);
  assert.equal(result.ok, true, result.message);
  assert.deepEqual(result.files.map((f) => f.name), ["MINE.POD", "NOISES.POD", "CARS.POD"]);
  assert.equal(result.podIni, "3\r\nmine.pod\r\nnoises.pod\r\ncars.pod\r\n");
  assert.ok(!asked.some((path) => /\.EXE$/i.test(path)));
  delete files["NOISES.POD"];
  const lacking = await inspectSource(source);
  assert.equal(lacking.ok, false);
  delete files["POD.INI"];
  assert.match((await inspectSource(source)).message, /no POD\.INI/);
});
