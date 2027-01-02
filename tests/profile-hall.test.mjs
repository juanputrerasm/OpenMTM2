import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_EVO_GARAGE, addDriver, cleanEvoGarage, cleanGarage, currentDriver, emptyProfiles, normalizeProfiles, recordRace, removeDriver, renameDriver, selectOrAddDriver } from "../src/game/profile.js";
import { addEntry, emptyHall, freeHallReplayId, ghostRaceLaps, normalizeHall, replayId, replayKeys, topFor, trackHasHallReplay } from "../src/game/hall-of-fame.js";

test("profiles: add, rename and remove drivers; names are unique and the last driver stays", () => {
  const p = emptyProfiles();
  assert.equal(currentDriver(p).name, "DriverX");
  assert.equal(addDriver(p, "  Ana   Maria  "), null);
  assert.equal(currentDriver(p).name, "Ana Maria");
  assert.match(addDriver(p, "ana maria"), /already/);
  assert.match(addDriver(p, "   "), /name/);
  assert.equal(renameDriver(p, 1, "Ana"), null);
  assert.match(renameDriver(p, 1, "driverx"), /already/);
  assert.equal(removeDriver(p, 1), null);
  assert.equal(p.current, 0);
  assert.match(removeDriver(p, 0), /At least one/);
});

test("profiles: the editable driver combo selects an existing name or creates a new driver", () => {
  const p = emptyProfiles();
  addDriver(p, "Ana");
  assert.equal(selectOrAddDriver(p, "driverx"), null);
  assert.equal(p.current, 0);
  assert.equal(selectOrAddDriver(p, "Sam"), null);
  assert.equal(currentDriver(p).name, "Sam");
  assert.equal(p.drivers.length, 3);
});

test("profiles: stored data is repaired, the garage kept in range, races counted", () => {
  assert.deepEqual(normalizeProfiles(null), emptyProfiles());
  const p = normalizeProfiles({ current: 9, drivers: [{ name: "Bo", garage: { suspension: 7, transferSetting: 1234, tireCut: 2 }, races: 3.9, wins: -1 }, { name: "" }] });
  assert.equal(p.drivers.length, 1);
  assert.equal(p.current, 0);
  // Out of range, the suspension takes a new driver's, Medium.
  assert.deepEqual(p.drivers[0].garage, { suspension: 1, transferSetting: 1200, tireCut: 2, evo: { ...DEFAULT_EVO_GARAGE }, cpr: null });
  assert.equal(p.drivers[0].races, 3);
  assert.equal(p.drivers[0].wins, 0);
  recordRace(p.drivers[0], 1);
  recordRace(p.drivers[0], 4);
  assert.deepEqual([p.drivers[0].races, p.drivers[0].wins], [5, 1]);
  assert.equal(cleanGarage({ transferSetting: 5000 }).transferSetting, 1500);
});

test("an Evo vehicle's Garage: the tread 0 to 3, the sliders 0 to 1, untouched springs and split left to the vehicle", () => {
  assert.deepEqual(DEFAULT_EVO_GARAGE, { tread: 1, springs: null, axleRatio: 0.5, brakeBalance: 0.5, torqueSplit: null, handling: 0.5 });
  assert.deepEqual(cleanEvoGarage({ tread: 3, springs: 1.4, axleRatio: -2, brakeBalance: 0.333, torqueSplit: "x", handling: 0.7 }),
    { tread: 3, springs: 1, axleRatio: 0, brakeBalance: 0.33, torqueSplit: null, handling: 0.7 });
  assert.equal(cleanEvoGarage({ tread: 4 }).tread, 1);
});

const entry = (over) => ({ name: "A", truck: "BIGFOOT.TRK", track: "TPARK.SIT", trackName: "Farm Road 29", mode: "circuit", difficulty: 1, laps: 3, points: 0, time: 100, fastestLap: 30, date: "2026-10-04", ...over });

test("hall of fame: races rank by fastest lap, ties keep the earlier, every result is kept", () => {
  const hall = emptyHall();
  assert.equal(addEntry(hall, entry({ name: "A", time: 100, fastestLap: 25 })), 1);
  assert.equal(addEntry(hall, entry({ name: "B", time: 90, fastestLap: 20 })), 1);
  assert.equal(addEntry(hall, entry({ name: "C", time: 100, fastestLap: 25 })), 3);
  assert.deepEqual(topFor(hall, "TPARK.SIT", "circuit").map((e) => e.name), ["B", "A", "C"]);
  // No top-ten cut-off: every race stays, even the slowest lap.
  for (let i = 0; i < 15; i++) addEntry(hall, entry({ name: `X${i}`, time: 50 + i, fastestLap: 40 + i }));
  assert.equal(topFor(hall, "TPARK.SIT", "circuit").length, 18);
  assert.equal(addEntry(hall, entry({ name: "Slow", time: 500, fastestLap: 999 })), 19);
  assert.equal(topFor(hall, "TPARK.SIT", "circuit").length, 19);
  assert.equal(addEntry(hall, entry({ track: "OTHER.SIT", time: 500 })), 1);
});

test("hall of fame: entries without a saved fast lap keep the race time or points order", () => {
  const hall = emptyHall();
  addEntry(hall, entry({ mode: "summit", points: 120, time: 300, fastestLap: 0 }));
  assert.equal(addEntry(hall, entry({ mode: "summit", name: "B", points: 200, time: 300, fastestLap: 0 })), 1);
  assert.equal(addEntry(hall, entry({ mode: "circuit", time: 10, fastestLap: 0 })), 1);
  assert.deepEqual(topFor(hall, "TPARK.SIT", "summit").map((e) => e.points), [200, 120]);
  // A Summit entry with a saved fast lap ranks by that lap.
  assert.equal(addEntry(hall, entry({ mode: "summit", name: "C", points: 50, time: 300, fastestLap: 18 })), 1);
  // Older circuit entries without a lap use total time.
  addEntry(hall, entry({ track: "OLD.SIT", name: "Old A", time: 100, fastestLap: 0 }));
  assert.equal(addEntry(hall, entry({ track: "OLD.SIT", name: "Old B", time: 90, fastestLap: 0 })), 1);
  assert.equal(normalizeHall({ entries: [{ nope: 1 }, entry({})] }).entries.length, 1);
});

test("hall of fame: replay keys are stable, unique, optional and safe", () => {
  const hall = emptyHall();
  const e = entry({ fastestLap: 30 });
  const key = replayId(e, hall);
  assert.match(key, /^[0-9a-f]{16}$/);
  // Stable across equivalent entries and fixed against the original algorithm.
  assert.equal(replayId(entry({}), emptyHall()), key);
  assert.equal(key, "4e06d894f3cdc77c");
  e.replay = key;
  addEntry(hall, e);
  assert.equal(replayId(entry({}), hall), `${key}-2`);
  assert.deepEqual(replayKeys(hall), [key]);
  assert.ok(trackHasHallReplay(hall, "TPARK.SIT", new Set([key])));
  assert.ok(!trackHasHallReplay(hall, "TPARK.SIT", new Set()));
  assert.ok(!trackHasHallReplay(hall, "OTHER.SIT", new Set([key])));
  assert.equal(freeHallReplayId("fresh", [], []), "fresh");
  assert.equal(freeHallReplayId("abc-2", ["abc-2", "abc-3"], []), "abc-4");
  assert.equal(freeHallReplayId("abc", ["abc.rpl"].map(() => "abc"), ["abc-2"]), "abc-3");
  const backwards = { name: "A", track: "T", points: 0, time: 1 };
  assert.equal(backwards.replay, undefined, "a replay link is optional in old entries");
  assert.equal(normalizeHall({ entries: [{ ...entry({}), replay: 7 }] }).entries[0].replay, undefined);
  assert.equal(ghostRaceLaps(entry({ laps: 4 })), 4);
  assert.equal(ghostRaceLaps(entry({ mode: "timeattack", laps: 1 })), 99);
});
