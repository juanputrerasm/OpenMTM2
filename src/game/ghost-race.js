/*
  A recorded run raced against live as a see-through ghost: the first truck of a replay follows the race's session
  clock through OpenPhotex's `createPlayback`, drawn through the Time Attack ghost truck path. Pure, so it runs
  under Node.
*/
import { createPlayback } from "./replay.js";
import { nearestCopy } from "../shared/scene-frame.js";

/**
 * A live ghost from a parsed replay. `truck` and `truckName` are the model and display name to draw; `model` is the
 * recorded truck's index among the race's built truck models; `conditions` are the details the race shows for it.
 */
export function createLiveGhost(replay, { truck = "", truckName = "", conditions = null, model = 0, worldFt = 8192 } = {}) {
  const playback = createPlayback(replay, { worldFt });
  const vehicle = replay.vehicles?.[0];
  return {
    replay,
    playback,
    conditions,
    model,
    truck: truck || vehicle?.truck || "",
    truckName: truckName || vehicle?.truck || "",
    driver: vehicle?.driver ?? "",
  };
}

/**
 * The ghost's pose at the race's `sessionTime` seconds, aligned with the recording's first frame. Before the
 * recording starts it holds the first pose; after it ends it holds the last. `reference` is the watched truck's
 * position, so the ghost is drawn at the copy nearest it across the wrapped world.
 */
export function ghostFrame(ghost, sessionTime, { reference = null, worldFt = 8192 } = {}) {
  const pose = ghost.playback.at(sessionTime - ghost.playback.startTime).trucks?.[0];
  if (!pose) return null;
  if (reference) pose.pos = nearestCopy(pose.pos, reference, worldFt);
  return pose;
}

/** The recorded driver's name, prefixed with `Ghost` when it matches the human driver so map labels stay distinct. */
export function ghostDriver(ghost, humanDriver) {
  if (!ghost.driver) return "";
  return ghost.driver === humanDriver ? `Ghost ${ghost.driver}` : ghost.driver;
}

/** The ghost as the course map and name tags show it: no place number, its recorded truck and driver. */
export function ghostMapEntry(ghost, frame, humanDriver) {
  return { pos: frame.pos, heading: frame.euler[2], truck: ghost.truckName, driver: ghostDriver(ghost, humanDriver) };
}

/** The ghost as a name-tag entrant (`game/names.js` `nameLabel`). */
export function ghostEntrant(ghost, humanDriver) {
  return { file: ghost.truck, name: ghostDriver(ghost, humanDriver) };
}
