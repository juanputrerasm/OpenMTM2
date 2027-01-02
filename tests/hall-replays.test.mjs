/*
  Hall of Fame replay storage in OPFS: reachable ids, metadata from the file ends, no overwrites, pruning and the
  healthy/unhealthy state of hall.json.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { installFakeOpfs } from "./helpers/fake-opfs.mjs";
import { hallReplayInfo, hallReplayInfos, listHallReplays, pruneHallReplays, readHallReplay, readUserData, readUserDataState, writeHallReplay, writeUserData } from "../src/worker/user-data.js";
import { appendConditions, conditionsFromSettings, parseConditions } from "../src/game/race-conditions.js";
import { replayBytes, parseReplayFile } from "../src/game/replay.js";
import { writeMtmReplay } from "../src/vendor/openphotex/mtm/replay.js";
import { DEFAULT_SETTINGS } from "../src/app/settings.js";

const replay = (driver = "You", conditions = null) => {
  const r = { level: "tpark.sit", weather: 3, detailLevel: 2, vehicles: [{ truck: "BIGFOOT.TRK", driver }], objects: [], records: [] };
  const text = conditions ? appendConditions(writeMtmReplay(r), conditions) : writeMtmReplay(r);
  return { r, bytes: replayBytes({ ...r, conditions }) };
};

test("hall.json reports a missing file as healthy and damaged JSON as unhealthy", async () => {
  const root = installFakeOpfs();
  assert.deepEqual(await readUserDataState("hall"), { value: null, healthy: true });
  await writeUserData("hall", { version: 1, entries: [] });
  assert.equal((await readUserDataState("hall")).healthy, true);
  assert.equal((await readUserData("hall")).version, 1);
  const dir = await root.getDirectoryHandle("userdata");
  const handle = await dir.getFileHandle("hall.json");
  const writable = await handle.createWritable();
  await writable.write(new TextEncoder().encode("{ not json"));
  await writable.close();
  const damaged = await readUserDataState("hall");
  assert.equal(damaged.healthy, false);
  assert.equal(damaged.value, null);
  await assert.rejects(readUserDataState("../bad"), /Bad data key/);
});

test("hall replays are listed, read back with conditions, never overwritten and pruned by key", async () => {
  const root = installFakeOpfs();
  const conditions = conditionsFromSettings({ ...DEFAULT_SETTINGS, physics: "cp4", heliResponse: "classic" }, "cp4", 2, 1);
  const { bytes } = replay("José", conditions);
  await writeHallReplay("abc-1", bytes);
  assert.deepEqual(await listHallReplays(), ["abc-1"]);
  assert.deepEqual(await readHallReplay("abc-1"), bytes);
  assert.equal((await hallReplayInfo("abc-1")).weather, 3);
  assert.equal((await hallReplayInfo("abc-1")).physics, "cp4");
  assert.equal((await hallReplayInfo("abc-1")).difficulty, 2);
  assert.deepEqual(Object.keys(await hallReplayInfos()), ["abc-1"]);
  // A damaged replay file stays on disk (for pruning or repair) but is not listed as playable metadata.
  await writeHallReplay("abc-bad", new TextEncoder().encode("not a replay"));
  assert.deepEqual(Object.keys(await hallReplayInfos()), ["abc-1"]);
  assert.equal((await hallReplayInfo("abc-bad")), null);
  const parsed = parseReplayFile(await readHallReplay("abc-1"));
  assert.equal(parsed.level, "tpark.sit");
  assert.equal(parsed.vehicles[0].driver, "José");
  assert.deepEqual(parsed.conditions, conditions);
  assert.deepEqual(parseConditions(writeMtmReplay(parsed) + "\r\nOpenMTM2 conditions\r\n1\r\n" + JSON.stringify(conditions) + "\r\n"), conditions);
  await assert.rejects(writeHallReplay("abc-1", bytes), /already exists/);
  await assert.rejects(writeHallReplay("../bad", bytes), /Bad replay key/);
  assert.equal(await readHallReplay("missing"), null);
  assert.equal(await hallReplayInfo("missing"), null);
  // Another .rpl and a non-rpl file; pruning keeps only referenced ids and leaves other files alone.
  await writeHallReplay("abc-2", bytes);
  const dir = await root.getDirectoryHandle("userdata");
  const replays = await dir.getDirectoryHandle("hall-replays");
  const note = await replays.getFileHandle("keep.txt", { create: true });
  const nw = await note.createWritable(); await nw.write(new Uint8Array([1])); await nw.close();
  assert.deepEqual(await pruneHallReplays(["abc-1"]), ["abc-2", "abc-bad"]);
  assert.deepEqual(await listHallReplays(), ["abc-1"]);
  assert.equal(await replays.getFileHandle("keep.txt", { create: false }).then(() => true), true);
});

test("storing a Hall result writes only the human truck and its conditions, and reloads with track", async () => {
  installFakeOpfs();
  const { prepareHallReplayId, writeHallReplayEntry, loadHallReplay } = await import("../src/app/hall-replays.js");
  const { createReplayRecorder } = await import("../src/game/replay.js");
  const { emptyHall } = await import("../src/game/hall-of-fame.js");
  const snap = (x) => ({ pos: [x, 10, 100], euler: [0, 0, 0], bvel: [0, 0, 20], rates: [0, 0, 0], steer: 0, rearSteer: 0, tires: [{ angle: 0 }, { angle: 0 }, { angle: 0 }, { angle: 0 }], throttle: 1, brakeFront: 0, brakeRear: 0, gear: 2, course: 2 });
  const rec = createReplayRecorder({ level: "tpark.sit", vehicles: [{ truck: "BIGFOOT.TRK", driver: "You" }, { truck: "GRAVE.TRK", driver: "Ann" }], originals: [] });
  rec.update(0.25, [snap(1), snap(10)], [], () => 0);
  rec.update(0.5, [snap(2), snap(20)], [], () => 0);
  const replay = rec.build();
  const conditions = conditionsFromSettings({ ...DEFAULT_SETTINGS, physics: "cp4", heliResponse: "classic" }, "cp4", 2, 1);
  replay.conditions = conditions;
  replay.playerSlot = 1;
  const context = {
    assets: {
      call: async (name, payload) => {
        if (name === "hallReplays") return (await listHallReplays());
        if (name === "writeHallReplay") { await writeHallReplay(payload.id, payload.bytes); return true; }
        if (name === "readHallReplay") return readHallReplay(payload.id);
        return null;
      },
    },
  };
  const hall = emptyHall();
  const entry = { name: "Ann", truck: "GRAVE.TRK", track: "TPARK.SIT", trackName: "Farm Road 29", mode: "circuit", difficulty: 2, laps: 3, points: 900, time: 60, fastestLap: 20, date: "2026-12-18" };
  const id = await prepareHallReplayId(context, hall, entry);
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.equal(await writeHallReplayEntry(context, entry, replay, replay.playerSlot), true);
  hall.entries.push(entry);
  const stored = await loadHallReplay(context, entry);
  assert.equal(stored.track, "TPARK.SIT");
  assert.deepEqual(stored.vehicles.map((v) => v.driver), ["Ann"]);
  assert.deepEqual(stored.conditions, conditions);
  assert.ok(stored.records.every((r) => r.type !== 0 || r.number === 0));
  assert.equal(stored.samples, undefined);
  // Reusing an existing id allocates a suffix instead of overwriting the file.
  const other = { ...entry, date: "2026-12-19" };
  const id2 = await prepareHallReplayId(context, hall, other);
  assert.notEqual(id2, id);
});
