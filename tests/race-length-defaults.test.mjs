import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_SETTINGS, RACE_LENGTH_MAX, RACE_LENGTH_MIN, migrateSettings, raceLength } from "../src/app/settings.js";

test("each race type's own length is off by default, with OpenMetalCrush's numbers", () => {
  assert.equal(DEFAULT_SETTINGS.defaultCircuitLapsOn, false);
  assert.equal(DEFAULT_SETTINGS.defaultCircuitLaps, 3);
  assert.equal(DEFAULT_SETTINGS.defaultRallyLapsOn, false);
  assert.equal(DEFAULT_SETTINGS.defaultRallyLaps, 1);
  assert.equal(DEFAULT_SETTINGS.defaultSummitMinutesOn, false);
  assert.equal(DEFAULT_SETTINGS.defaultSummitMinutes, 5);
  assert.deepEqual([RACE_LENGTH_MIN, RACE_LENGTH_MAX], [1, 99]);
});

test("a race starts at the track's length while the type's switch is off", () => {
  assert.equal(raceLength(DEFAULT_SETTINGS, "circuit", 4), 4);
  assert.equal(raceLength({ ...DEFAULT_SETTINGS, defaultCircuitLaps: 9 }, "circuit", 4), 4);
  assert.equal(raceLength(DEFAULT_SETTINGS, "summit", 5), 5);
  assert.equal(raceLength(undefined, "rally", 1), 1);
});

test("while on, each race type takes its own number, kept within 1 to 99", () => {
  const s = { defaultCircuitLapsOn: true, defaultCircuitLaps: 7, defaultRallyLapsOn: true, defaultRallyLaps: 2, defaultSummitMinutesOn: true, defaultSummitMinutes: 12 };
  assert.equal(raceLength(s, "circuit", 4), 7);
  assert.equal(raceLength(s, "rally", 1), 2);
  assert.equal(raceLength(s, "summit", 5), 12);
  // A drag or free roam has no such setting.
  assert.equal(raceLength(s, "drag", 1), 1);
  assert.equal(raceLength(s, "freeroam", 1), 1);
  assert.equal(raceLength({ defaultCircuitLapsOn: true, defaultCircuitLaps: 250 }, "circuit", 4), 99);
  assert.equal(raceLength({ defaultCircuitLapsOn: true, defaultCircuitLaps: 0 }, "circuit", 4), 1);
  assert.equal(raceLength({ defaultCircuitLapsOn: true, defaultCircuitLaps: "x" }, "circuit", 4), 4);
});

test("the Races screen and the demo race start with it; an extension's own length still wins", () => {
  const races = readFileSync(new URL("../src/ui/screens/race-select.js", import.meta.url), "utf8");
  assert.match(races, /extensionLength\(settings, extensionById\(mode\)\) \?\? raceLength\(settings, item\.raceType, item\.defaultLaps, trackKey\(item\)\)/);
  const flow = readFileSync(new URL("../src/app/flow.js", import.meta.url), "utf8");
  assert.match(flow, /laps: raceLength\(context\.settings, pick\.track\.raceType, pick\.track\.defaultLaps\)/);
});

test("track edits survive reload without changing untouched tracks or demo defaults", () => {
  const settings = migrateSettings(JSON.parse(JSON.stringify({
    defaultCircuitLapsOn: true, defaultCircuitLaps: 6,
    trackLengths: { "a.sit": 2, "b.sit": 99, "bad.sit": 100 },
  })));
  assert.equal(raceLength(settings, "circuit", 3, "a.sit"), 2);
  assert.equal(raceLength(settings, "summit", 5, "b.sit"), 99);
  assert.equal(raceLength(settings, "circuit", 3, "c.sit"), 6);
  assert.equal(raceLength(settings, "circuit", 3, "bad.sit"), 6);
  assert.equal(raceLength(settings, "circuit", 3), 6);
  assert.equal(raceLength(migrateSettings({}), "rally", 1, "old.sit"), 1);
});
