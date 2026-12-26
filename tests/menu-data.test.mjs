import test from "node:test";
import assert from "node:assert/strict";
import {
  garageSummary, raceLengthLabel, raceTypeName, trackGroup, trackGroups, trackInfoRows, trackPreviewBmp, trackTypeLine, trackTypeText, txvRows,
} from "../src/game/menu-data.js";

test("a track without a picture shows what its SIT says, the rows it does not say left out", () => {
  const rows = new Map(trackInfoRows({
    name: "Mud Run", game: "EVO2", locale: " ", author: "Somebody", raceType: "circuit", trackLength: 10560, checkpoints: 12,
    defaultLaps: 2, weatherMask: 0b11, level: "MUD.LVL", file: "MUD.SIT", pod: "MUD.POD",
  }, { type: "Circuit (EVO2)" }));
  assert.equal(rows.get("Type"), "Circuit (EVO2)");
  assert.equal(rows.get("Game"), "4x4 Evolution 2");
  assert.equal(rows.has("Location"), false);
  assert.equal(rows.get("Author"), "Somebody");
  assert.equal(rows.get("Length"), "10,560 ft (2.00 mi)");
  assert.equal(rows.get("Laps"), "2");
  assert.equal(rows.get("Weather"), "Clear, Cloudy");
  assert.equal(rows.get("File"), "MUD.SIT");
  assert.equal(rows.get("Pod"), "MUD.POD");
  assert.equal(rows.has("Version"), false);
});

test("classic menu labels and stock track preview artwork", () => {
  assert.equal(raceTypeName("summit"), "Summit Rumble");
  assert.equal(raceLengthLabel("summit"), "Minutes");
  assert.equal(raceLengthLabel("rally"), "Laps");
  assert.equal(garageSummary({ transferSetting: 1500, tireCut: 1, suspension: 0 }), "1500 m/s");
});

test("a type 0 track is Free Roam", () => {
  assert.equal(raceTypeName("freeroam"), "Free Roam");
});

test("a track's preview is the picture its SIT names, whatever the game, and nothing guessed from its file name", () => {
  assert.equal(trackPreviewBmp({ file: "CIRC1.SIT", game: "MTM1", logoBmp: "CIRC1T" }), "CIRC1T");
  assert.equal(trackPreviewBmp({ file: "TPARK.SIT", game: "MTM2", logoBmp: "FARM" }), "FARM");
  // An eight-letter add-on: the SIT says ZO0NKITS, which no rule on ZO0NKITC.SIT would give for every track.
  assert.equal(trackPreviewBmp({ file: "ZO0NKITC.SIT", game: "MTM2", logoBmp: "ZO0NKITS" }), "ZO0NKITS");
  assert.equal(trackPreviewBmp({ file: "MYTRACK.SIT", game: "MTM2", logoBmp: null }), null);
  assert.equal(trackPreviewBmp(null), null);
});

test("a tab per game with a track to list: MTM1 with MTM2, both Evolutions together", () => {
  const tracks = [{ game: "HB" }, { game: "EVO2" }, { game: "MTM1" }, { game: "EVO1" }];
  assert.deepEqual(tracks.map(trackGroup), ["HB", "EVO", "MTM2", "EVO"]);
  assert.deepEqual(trackGroups(tracks).map((group) => group.label), ["MTM2", "EVO", "HB"]);
  assert.deepEqual(trackGroups([]), []);
});

test("a track's type line: its type in a word, its game, and the situation's version for MTM's own", () => {
  assert.equal(trackTypeLine({ raceType: "circuit", game: "MTM2", path: "WORLD\\X.SI2", file: "X.SI2" }), "Circuit (MTM2, SI2)");
  assert.equal(trackTypeLine({ raceType: "rally", game: "MTM1", path: "WORLD\\X.SIT", file: "X.SIT" }), "Rally (MTM1, SIT)");
  assert.equal(trackTypeLine({ raceType: "circuit", typeLabel: "Short Oval (CPR)", game: "CPR", path: "WORLD\\X.SIT" }), "Short Oval (CPR)");
  assert.equal(trackTypeLine({ raceType: "freeroam", typeLabel: "Level (TV/F3)", game: "TV" }), "Level (TV/F3)");
  assert.equal(trackTypeText({ typeLabel: "Circuit, Lite (EVO1)", game: "EVO1" }), "Circuit, Lite");
});

test("a .TXV's keys in words, the ones not known by their own name", () => {
  assert.deepEqual(txvRows({ txv: [["formatVersion", "6"], ["worldCells", "512"], ["hdTextures", "0"], ["terrainHeightBase", "150"], ["newKey", "x"], ["logo", ""]] }), [
    ["Format version", "6"], ["World size", "512 x 512 (3.10 mi)"], ["HD textures", "No"], ["Lowest height", "150 ft"], ["newKey", "x"],
  ]);
  assert.deepEqual(txvRows({}), []);
});
