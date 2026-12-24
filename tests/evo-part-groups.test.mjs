// A 4x4 Evolution truck's body is drawn with its own groups and those of the parts its .TRK fits, as PARTS\PARTS.TXT
// names them (4x42.exe 0x5d43f0 and 0x5ea8e0; docs/EVO2_EXE_ANALYSIS.md 6.8). Reads both games' TRUCK.POD and Evo 2's
// PARTS.POD, and skips without them.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parsePod, readPodEntry } from "../src/vendor/openphotex/index.js";
import { createVfs } from "../src/worker/vfs.js";
import { buildTruckRender } from "../src/worker/truck-build.js";
import { GAMES, skipLocal } from "./helpers/stock.mjs";

const TRUCKS = { EVO1: join(GAMES, "evo1", "TRUCK.POD"), EVO2: join(GAMES, "evo2", "TRUCK.POD") };
const PARTS = join(GAMES, "evo2", "PARTS.POD");
const mount = (path, game) => {
  const bytes = new Uint8Array(readFileSync(path));
  return { name: path.split("/").pop(), family: game, game, archive: parsePod(bytes), readEntry: async (entry) => readPodEntry(bytes, entry) };
};
const groupsOf = async (vfs, file) => (await buildTruckRender(vfs, file, null)).parts.body.meshes.map((m) => m.groupName.toUpperCase());

for (const game of ["EVO1", "EVO2"]) {
  test(`${game}: a body's part groups follow its fitted parts and need PARTS.POD`, { skip: skipLocal(TRUCKS[game]) || skipLocal(PARTS) }, async () => {
    const stock = mount(TRUCKS[game], game), full = createVfs([stock, mount(PARTS, "EVO2")]);
    // CBLS242 is sold with a bush guard, skid plates and fog lights; CBLS24 is the same truck with nothing fitted.
    const fitted = await groupsOf(full, `${game}:CBLS242.TRK`);
    for (const g of ["BODY", "BUSHBAR", "SKID", "FOGB2", "FOGB3"]) assert.ok(fitted.includes(g), `${g} in ${fitted}`);
    const plain = await groupsOf(full, `${game}:CBLS24.TRK`);
    assert.ok(plain.includes("BODY") && plain.includes("COCKPIT"));
    const PART = /^(BUSHBAR|SKID|FOGB\d|FOGR\d|WINCH|SNORKEL|ROLLBR\d)$/;
    assert.deepEqual(plain.filter((g) => PART.test(g)), []);
    // Neither has the parts nobody fitted.
    assert.ok(!fitted.includes("WINCH") && !fitted.includes("SNORKEL"));
    // Without the parts list the fitted truck is drawn bare, and still whole.
    const bare = await groupsOf(createVfs([stock]), `${game}:CBLS242.TRK`);
    assert.ok(bare.includes("BODY"));
    assert.deepEqual(bare.filter((g) => PART.test(g)), []);
  });
}
