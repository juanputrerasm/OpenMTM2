// Which game an added archive belongs to (worker/addon-store.js `detectArchiveGame`), told from what it holds: an
// archive of vehicles alone must be known too, or its trucks are never listed. Skips without the games under ~/games.

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parsePod, readPodEntry } from "../src/vendor/openphotex/index.js";
import { detectArchiveGame } from "../src/worker/addon-store.js";
import { createVfs, gameFamily } from "../src/worker/vfs.js";
import { buildCatalog } from "../src/worker/catalog.js";
import { skipLocal } from "./helpers/stock.mjs";

const GAMES = process.env.OPENMTM2_GAMES ?? join(process.env.HOME ?? "", "games");
const CASES = [
  ["cpr/RACECAR.POD", "CPR"], ["evo1/TRUCK.POD", "EVO1"], ["evo2/TRUCK.POD", "EVO2"],
  ["tv/CDROM.POD", "TV"], ["hb/GAME.POD", "HB"], ["mtm2/TRUCK2.POD", "MTM2"], ["evo2/PEAK.pod", "EVO2"],
];

for (const [path, game] of CASES) {
  test(`${path} is ${game}`, { skip: skipLocal(join(GAMES, path), `${path} is not under ${GAMES}`) }, async () => {
    const bytes = new Uint8Array(readFileSync(join(GAMES, path)));
    const archive = parsePod(bytes);
    assert.equal(await detectArchiveGame(archive, async (entry) => readPodEntry(bytes, entry)), game);
  });
}

test("an archive of a 3D cockpit alone is MTM2's, so the mount order counts for it", async () => {
  const entries = ["DATA/_DEFAULT_CP.CPT", "MODELS/_DEFAULT_CP.BIN", "ART/_DEFAULT1.PNG"].map((normalizedName) => ({ normalizedName }));
  assert.equal(await detectArchiveGame({ entries }, async () => new Uint8Array(0)), "MTM2");
});

test("an archive with nothing that tells is not guessed at", async () => {
  assert.equal(await detectArchiveGame({ entries: [{ normalizedName: "ART\\\\X.RAW" }] }, async () => new Uint8Array(0)), null);
});

test("an archive of MTM trucks whose game was never told still lists its trucks", { skip: skipLocal(join(GAMES, "mtm2/TRUCK2.POD"), "no MTM2 install") }, async () => {
  const bytes = new Uint8Array(readFileSync(join(GAMES, "mtm2/TRUCK2.POD")));
  const mount = { name: "ADDON.POD", family: gameFamily(null), archive: parsePod(bytes), readEntry: async (entry) => readPodEntry(bytes, entry) };
  const { trucks } = await buildCatalog(createVfs([mount]));
  assert.ok(trucks.length > 0, "trucks from an archive of unknown game");
});

// The tester's report: an Evolution track or an MTM1 truck archive listed in the install's POD.INI mounted as MTM2 and
// its tracks or trucks were lost. It mounts as its own game (worker/install-store.js `listedGame`); MTM2's own archives,
// and its patch archives carrying stray levels (FIXMORE4.POD), stay MTM2.
const LISTED = [["evo2/SHTBAJA.POD", "EVO2"], ["mtm1/TRUCK.POD", "MTM1"], ["mtm2/TRUCK2.POD", "MTM2"], ["mtm2/FIXMORE4.POD", "MTM2"], ["mtm2/UI.POD", "MTM2"]];
for (const [path, game] of LISTED) {
  test(`${path} listed in the install's POD.INI mounts as ${game}`, { skip: skipLocal(join(GAMES, path), `${path} is not under ${GAMES}`) }, async () => {
    const { listedGame } = await import("../src/worker/install-store.js");
    const { indexPodFile } = await import("../src/worker/pod-index.js");
    const file = new Blob([readFileSync(join(GAMES, path))]);
    assert.equal(await listedGame(file, await indexPodFile(file)), game);
  });
}
