/*
  Time Attack's ghost is kept with the player's data under a key the store takes (worker/user-data.js: [a-z0-9-] only).
*/
import test from "node:test";
import assert from "node:assert/strict";
import { ghostKey } from "../src/game/extensions/time-attack.js";
import { readUserData } from "../src/worker/user-data.js";

test("a track's ghost key is ghost- and its file, lower case, every other character a dash; stable", () => {
  assert.equal(ghostKey("TPARK.SIT"), "ghost-tpark-sit");
  assert.equal(ghostKey("LEVELS\\CANYON.LVL"), "ghost-levels-canyon-lvl");
  assert.equal(ghostKey("TPARK.SIT"), ghostKey("tpark.sit"), "the same key whatever the file's case");
  assert.match(ghostKey("My Track (v2).SI3"), /^[a-z0-9-]+$/);
});

test("the player's data store takes the ghost's key (the old ghost:FILE key was refused)", async () => {
  // Under Node there is no OPFS: a key the store takes reads back as nothing, a refused one throws.
  assert.equal(await readUserData(ghostKey("TPARK.SIT")), null);
  await assert.rejects(readUserData("ghost:TPARK.SIT"), /Bad data key/);
});
