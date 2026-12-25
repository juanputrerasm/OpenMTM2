/*
  Save race and Load race: Monster Truck Madness 2's saved game (`*.mtm`, MONSTER_EXE_ANALYSIS.md 16, "Saved games";
  the format is OpenPhotex's, mtm/saved-game.js). A race in progress: who races in which truck and Garage setup, the
  weather, and the whole situation as a SIT, the level's own with its trucks as they are now and the race clock.

  `savedGameBytes` makes the file from the simulation's `savedRace` (worker/sim-worker.js), the level's SIT text and
  the race's entrants; `readSavedGame` turns a file back into a race to start and the state to put back into it. The
  port keeps the checkpoint times of the lap being run only, and leaves the level's objects where its own SIT has them.
  Pure, so it runs under Node.
*/
import { parseMtm2SavedGame, writeMtm2SavedGame } from "../vendor/openphotex/mtm/saved-game.js";
import { replaceSitVehicles } from "../vendor/openphotex/mtm/write.js";
import { parseMtmSit } from "../vendor/openphotex/mtm/sit.js";
import { msg } from "./strings.js";
import { listedTruck, trkTwin } from "../shared/truck-files.js";

/** A computer truck's Garage setup, which the race does not change (profile.js DEFAULT_GARAGE's figures). */
const CPU_SETUP = Object.freeze({ tireCut: 1, suspension: 1, transfer: 1500 });
const bare = (file) => String(file ?? "").replace(/^.*[\\/]/, "").toUpperCase();
/** A truck's file as the game's saves name it: a destructible truck's `.TRK` twin (docs/DESTRUCTIBLE_TRUCKS.md). */
const savedTruck = (file) => bare(trkTwin(bare(file)));

/**
 * The race's index as the game numbers it: its place among the Monster Truck Madness 2 tracks in the catalog's order,
 * the order the archives were found in, Torture Pit left out unless unlocked (MONSTER_EXE_ANALYSIS.md 3). 0 when the
 * track is not one of them (another game's, or a track format version 6 track).
 */
export function raceIndexOf(track, tracks) {
  // A track format version 6 track (`.SI3`) is in no list the game makes (docs/EXTENSIONS.md): it is not counted.
  const own = tracks.filter((t) => (t.game ?? "MTM2") === "MTM2" && bare(t.file) !== "WAR.SIT" && t.formatVersion !== 6);
  return Math.max(0, own.findIndex((t) => t.path === track.path || bare(t.file) === bare(track.file)));
}

/**
 * The saved game's bytes. `saved`: the simulation's `savedRace`; `entrants`: `{ file, player }` in race order;
 * `setup`: the player's Garage setup (`tireCut`, `suspension`, `transferSetting`); `damage[i]`: truck i's crash code;
 * `sitText`: the level's own SIT.
 */
export function savedGameBytes({ track, tracks, laps, weather, entrants, setup = null, saved, damage = [], sitText }) {
  const own = parseMtmSit(sitText, track.file);
  const grid = own.trucks.filter((t) => !t.playerSlot);
  const vehicles = saved.trucks.map((v, i) => ({
    truckFile: savedTruck(entrants[i]?.file) || "POWERBIG.TRK",
    position: v.pos.map(Number), orient: v.euler.map(Number),
    courseToFollow: grid[i]?.courseToFollow ?? grid[0]?.courseToFollow ?? 2,
    state: {
      bvel: v.bvel, rates: v.rates, gear: v.gear, autopilot: v.autopilot, cnumber: v.cnumber,
      damageCode: (damage[i] ?? 0) >>> 0,
      segments: v.progress, laps: v.laps, staged: v.passCount, finished: v.finished, nextCheckpoint: v.checkpoint,
      totalRaceTime: v.raceTime, fastestLap: v.fastestLap, lapTimes: v.lapTimes,
      checkpointTimes: Array.from({ length: 20 }, (_, lap) => (lap === v.laps ? v.splits : [])),
    },
  }));
  const sit = replaceSitVehicles(sitText, vehicles, { raceTimes: [saved.clock, saved.startTime, 0] });
  const mine = setup ?? {};
  return writeMtm2SavedGame({
    playerTruck: savedTruck(entrants.find((e) => e.player)?.file ?? entrants[0]?.file),
    raceIndex: raceIndexOf(track, tracks), laps, weather, sit,
    // Community Patch 4 2.0.52.4's blocks (CP4_ENGINE_UPDATES.md 11): the `.SI3`'s name, and a `.CPX` race's state.
    ...(/\.SI3$/i.test(track.file ?? "") ? { si3: String(track.file).toUpperCase() } : {}),
    ...(saved.cpx ? { cpxState: saved.cpx } : {}),
    trucks: entrants.map((e) => (e.player
      ? { file: savedTruck(e.file), tireCut: mine.tireCut ?? CPU_SETUP.tireCut, suspension: mine.suspension ?? CPU_SETUP.suspension, transfer: mine.transferSetting ?? CPU_SETUP.transfer }
      : { file: savedTruck(e.file), ...CPU_SETUP })),
  });
}

/**
 * The track of `tracks` a saved game was saved on, or null. The SIT it holds says which, for every game's tracks: by the
 * track's name and level, else the name, else the level where one track alone has it. Of several alike, Monster Truck
 * Madness 2's go first, then the one of the SIT's race type and track length, then the one at the game's own index.
 * That index counts Monster Truck Madness 2's tracks only (0 for any other), so by itself it settles nothing but a SIT
 * that names neither: another track is never started in place of one that is not installed.
 */
function savedTrack(game, sit, tracks) {
  const own = (t) => (t.game ?? "MTM2") === "MTM2";
  // A `.SI3` track is named by CP4's `@si3` line.
  const si3 = game.si3 && tracks.find((t) => own(t) && bare(t.file) === bare(game.si3));
  if (si3) return si3;
  const indexed = tracks.filter((t) => own(t) && bare(t.file) !== "WAR.SIT" && t.formatVersion !== 6)[game.raceIndex] ?? null;
  const name = String(sit.trackName ?? "").trim().toUpperCase(), level = bare(sit.lvlName);
  if (!name && !level) return indexed;
  const byName = name ? tracks.filter((t) => String(t.name ?? "").trim().toUpperCase() === name) : [];
  const byLevel = level ? tracks.filter((t) => bare(t.level) === level) : [];
  let alike = byName.filter((t) => byLevel.includes(t));
  if (!alike.length) alike = byName.length ? byName : byLevel.length === 1 ? byLevel : [];
  const narrow = (test) => { const some = alike.filter(test); if (some.length) alike = some; };
  narrow(own);
  narrow((t) => t.typeCode === sit.trackTypeCode && (t.trackLength ?? null) === (sit.trackLength ?? null));
  return alike.includes(indexed) ? indexed : alike[0] ?? null;
}

/**
 * A saved game read for the port: `{ track, truck, opponents, laps, weather, setup, saved, damage }`, where `saved` is
 * the simulation's `restoreRace` value and `damage[i]` each truck's crash code, in the race's order (the player first,
 * then each opponent once, as the race's entrants are made). Throws with a message the player can read when the file
 * is not a saved game, or names a track or truck the install does not have.
 */
export function readSavedGame(bytes, { tracks, trucks }) {
  const game = parseMtm2SavedGame(bytes);
  const sit = parseMtmSit(game.sit);
  const named = savedTrack(game, sit, tracks);
  if (!named) throw new Error(msg("The saved race's track is not installed."));
  const fileOf = (name) => listedTruck(trucks, bare(name))?.file;
  const player = fileOf(game.playerTruck);
  if (!player) throw new Error(msg("The saved race's truck is not installed."));
  const vehicles = sit.trucks.filter((t) => !t.playerSlot);
  // The race's entrants: the player, then each other truck once (game/race-setup.js `raceDrivers`).
  const order = [], used = new Set();
  const take = (file) => {
    const i = game.trucks.findIndex((t, k) => !used.has(k) && bare(t.file) === bare(file));
    if (i < 0) return;
    used.add(i);
    order.push(i);
  };
  take(game.playerTruck);
  const opponents = [];
  for (const t of game.trucks) {
    const file = fileOf(t.file);
    if (!file || file === player || opponents.includes(file) || opponents.length >= 7) continue;
    opponents.push(file);
    take(t.file);
  }
  const mine = game.trucks[order[0]] ?? null;
  const saved = {
    clock: sit.raceTimes?.[0], startTime: sit.raceTimes?.[1],
    ...(game.cpxState ? { cpx: order.map((k) => game.cpxState[k] ?? { penaltyMs: 0, course: 0 }) } : {}),
    trucks: order.map((k) => {
      const v = vehicles[k], s = v?.state;
      if (!v || !s) return null;
      return {
        pos: v.positionFt ?? v.position, bvel: s.bvel, euler: [v.theta, v.phi, v.psi], rates: s.rates, gear: s.gear,
        autopilot: s.autopilot, cnumber: s.cnumber, progress: s.segments, laps: s.laps, passCount: s.staged,
        finished: s.finished, checkpoint: s.nextCheckpoint, raceTime: s.totalRaceTime, fastestLap: s.fastestLap,
        lapTimes: s.lapTimes.slice(0, Math.max(1, s.laps)), splits: s.checkpointTimes[s.laps] ?? [],
      };
    }),
  };
  return {
    track: named, truck: player, opponents, laps: game.laps, weather: game.weather,
    setup: mine ? { tireCut: mine.tireCut, suspension: mine.suspension, transferSetting: mine.transfer } : null,
    saved, damage: order.map((k) => vehicles[k]?.state?.damageCode ?? 0),
  };
}
