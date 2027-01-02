/*
  Building a live ghost race or the selected entry's settings line from a Hall of Fame board.
*/
import { driverTruck } from "../game/profile.js";
import { ghostRaceLaps, isTimeAttackEntry } from "../game/hall-of-fame.js";
import { listedTruck } from "../shared/truck-files.js";
import { resolvePhysics } from "./settings.js";
import { TIME_ATTACK_EXTENSION, TIME_ATTACK_LAPS } from "../game/extensions/time-attack.js";

/**
 * The race route parameters for racing `entry`'s saved replay as a live ghost: the entry's track, mode, laps and
 * recorded weather, the live driver's own truck, Garage setup and difficulty, and the recording as the ghost.
 */
export function hallGhostRaceParams(entry, { track, replay, trucks, driver, settings, ghostTruck = "" }) {
  const timeAttack = isTimeAttackEntry(entry);
  const visible = (trucks ?? []).filter((t) => !t.hidden);
  const player = driverTruck(visible, driver)?.file ?? entry.truck;
  const mode = entry.mode && !timeAttack && entry.mode !== "tournament" ? entry.mode : track.raceType;
  return {
    track,
    mode,
    laps: ghostRaceLaps(entry, TIME_ATTACK_LAPS),
    difficulty: Number.isFinite(Number(settings?.difficulty)) ? Number(settings.difficulty) : 1,
    opponents: [],
    weather: Number.isFinite(Number(replay?.weather)) ? Number(replay.weather) : 0,
    gameMode: timeAttack ? TIME_ATTACK_EXTENSION.id : "",
    freeRoam: false,
    truck: player,
    trucks: visible,
    setup: driver?.garage ? { ...driver.garage } : undefined,
    ghost: {
      replay,
      conditions: replay?.conditions ?? null,
      truck: ghostTruck || replay?.vehicles?.[0]?.truck || entry.truck,
      extra: [],
    },
  };
}

/** The settings a Hall entry's ghost race shows: laps, replay weather and physics (falling back to the player's). */
export function hallGhostSettings(entry, info, { settings, track, playerTruck } = {}) {
  const laps = ghostRaceLaps(entry, TIME_ATTACK_LAPS);
  if (!info) return { laps, weather: null, physics: null };
  const physics = info.physics ?? resolvePhysics(settings?.physics, playerTruck, track?.game ?? null);
  return { laps, weather: info.weather, physics };
}

/** The catalogue truck file to draw `replay`'s ghost with, falling back to the given truck files in order. */
export function ghostModelTruck(replay, trucks, ...fallbacks) {
  for (const file of [replay?.vehicles?.[0]?.truck, ...fallbacks]) {
    const found = listedTruck(trucks ?? [], file ?? "");
    if (found) return found.file;
  }
  return fallbacks.find(Boolean) ?? replay?.vehicles?.[0]?.truck ?? "";
}
