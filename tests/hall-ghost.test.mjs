/*
  Hall of Fame ghost race request and selected entry settings.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { ghostModelTruck, hallGhostRaceParams, hallGhostSettings } from "../src/app/hall-race.js";
import { DEFAULT_SETTINGS } from "../src/app/settings.js";

const truck = { file: "BIGFOOT.TRK", name: "Bigfoot" };
const track = { file: "TPARK.SIT", raceType: "circuit", game: "MTM2" };
const replay = { level: "tpark.sit", weather: 3, vehicles: [{ truck: "GRAVE.TRK", driver: "Ann" }], records: [], conditions: { physics: "cp4", difficulty: 2 } };
const driver = { name: "Me", lastTruck: "BIGFOOT.TRK", garage: { suspension: 2, transferSetting: 1300, tireCut: 1 } };
const entry = { name: "Ann", truck: "GRAVE.TRK", track: "TPARK.SIT", trackName: "Farm Road 29", mode: "circuit", difficulty: 2, laps: 4, points: 0, time: 90, fastestLap: 20, date: "2026-12-18" };

test("a ghost race uses the live driver's truck, setup and difficulty with the recording's weather and rules", () => {
  const params = hallGhostRaceParams(entry, { track, replay, trucks: [truck], driver, settings: { ...DEFAULT_SETTINGS, difficulty: 0 } });
  assert.equal(params.track, track);
  assert.equal(params.mode, "circuit");
  assert.equal(params.laps, 4);
  assert.equal(params.difficulty, 0, "the live driver's own skill level");
  assert.deepEqual(params.opponents, []);
  assert.equal(params.weather, 3);
  assert.equal(params.gameMode, "");
  assert.equal(params.truck, "BIGFOOT.TRK");
  assert.deepEqual(params.setup, driver.garage);
  assert.equal(params.trucks.length, 1);
  assert.equal(params.ghost.replay, replay);
  assert.equal(params.ghost.truck, "GRAVE.TRK");
  assert.deepEqual(params.ghost.conditions, replay.conditions);
  assert.deepEqual(params.ghost.extra, []);
});

test("a Time Attack ghost race runs Time Attack for its session length", () => {
  const params = hallGhostRaceParams({ ...entry, mode: "timeattack", laps: 1 }, { track, replay, trucks: [truck], driver, settings: { ...DEFAULT_SETTINGS, difficulty: 2 } });
  assert.equal(params.gameMode, "time-attack");
  assert.equal(params.laps, 99);
  assert.equal(params.mode, "circuit");
});

test("the selected Hall entry shows laps, replay weather and physics, with the player's physics fallback", () => {
  assert.deepEqual(hallGhostSettings(entry, { weather: 5, physics: "cp4" }, { settings: DEFAULT_SETTINGS, track }), { laps: 4, weather: 5, physics: "cp4" });
  assert.equal(hallGhostSettings(entry, null, { settings: DEFAULT_SETTINGS, track }).weather, null);
  // Older replay without conditions: the player's physics setting resolves for the player's truck and track.
  const settings = { ...DEFAULT_SETTINGS, physics: "cp4" };
  assert.equal(hallGhostSettings(entry, { weather: 0, physics: null }, { settings, track, playerTruck: "BIGFOOT.TRK" }).physics, "cp4");
  assert.equal(hallGhostSettings({ ...entry, mode: "timeattack" }, null, {}).laps, 99);
});

test("the ghost model prefers the recorded truck when installed, else the fallback", () => {
  const trucks = [truck, { file: "GRAVE.TRK", name: "Grave Digger" }];
  assert.equal(ghostModelTruck(replay, trucks, "BIGFOOT.TRK"), "GRAVE.TRK");
  assert.equal(ghostModelTruck({ vehicles: [{ truck: "GONE.TRK" }] }, trucks, "BIGFOOT.TRK"), "BIGFOOT.TRK");
  assert.equal(ghostModelTruck({ vehicles: [{ truck: "GONE.TRK" }] }, trucks, "ALSOGONE.TRK", "BIGFOOT.TRK"), "BIGFOOT.TRK");
});
