// Tracks of two games with one file name (shared/track-files.js): each has a key of its own, and settings kept before stand.
import test from "node:test";
import assert from "node:assert/strict";
import { keyTracks, trackByKey, trackByTitle, trackKey } from "../src/shared/track-files.js";
import { hallOpening } from "../src/ui/screens/hall.js";
import { tournamentFromTrn } from "../src/game/events/tournament.js";

const t = (file, game, name) => ({ file, game, name, raceType: "rally", defaultLaps: 1 });
const list = () => keyTracks([t("CASTLE.SIT", "MTM1", "Highlands Rally"), t("ASPEN.SIT", "EVO1", "Aspen"), t("Castle.sit", "EVO2", "Castle Rock"), t("ASPEN.SIT", "EVO2", "Silverton Pass")]);

test("a later track of a taken file name has its game in its key, the first keeps the plain name", () => {
  const tracks = list();
  assert.deepEqual(tracks.map(trackKey), ["CASTLE.SIT", "ASPEN.SIT", "EVO2:Castle.sit", "EVO2:ASPEN.SIT"]);
  for (const track of tracks) assert.equal(trackByKey(tracks, trackKey(track)), track);
  assert.equal(trackByKey(tracks, "CASTLE.SIT").game, "MTM1");
  assert.equal(trackByKey(tracks, undefined), undefined);
});

test("a kept key outlives the track it shared its name with, and never means another game's", () => {
  const alone = keyTracks([t("CASTLE.SIT", "EVO2", "Castle Rock")]);
  assert.equal(trackKey(alone[0]), "CASTLE.SIT");
  assert.equal(trackByKey(alone, "EVO2:CASTLE.SIT"), alone[0]);
  assert.equal(trackByKey(alone, "EVO1:CASTLE.SIT"), undefined);
});

test("a network game's file and title pick the track of that title, else the first", () => {
  const tracks = list();
  assert.equal(trackByTitle(tracks, "castle.sit", "Castle Rock").game, "EVO2");
  assert.equal(trackByTitle(tracks, "CASTLE.SIT", "").game, "MTM1");
  assert.equal(trackByTitle(tracks, "NONE.SIT", "Castle Rock"), undefined);
});

test("the Hall of Fame and tournaments go to the keyed track", () => {
  const tracks = list();
  assert.equal(hallOpening(tracks, "EVO2:CASTLE.SIT", null).track.name, "Castle Rock");
  assert.equal(hallOpening(tracks, null, "CASTLE.SIT").track.name, "Highlands Rally");
  const trn = { name: "x", events: [{ file: "EVO2:ASPEN.SIT", laps: 0 }, { file: "ASPEN.SIT", laps: 0 }] };
  assert.deepEqual(tournamentFromTrn(trn, tracks).events.map((e) => e.name), ["Silverton Pass", "Aspen"]);
});
