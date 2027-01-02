/*
  Saving, loading and naming the Hall of Fame's replay files (`userdata/hall-replays/<key>.rpl`).
*/
import { freeHallReplayId, replayId } from "../game/hall-of-fame.js";
import { humanTruckReplay, parseReplayFile, replayBytes } from "../game/replay.js";
import { listHallReplays } from "./profile-store.js";

/** Allocate a free replay key for `entry` before it is added to `hall`; checks files on disk and referenced keys. */
export async function prepareHallReplayId(context, hall, entry) {
  const existing = await listHallReplays(context);
  const referenced = (hall?.entries ?? []).map((e) => e.replay).filter((id) => typeof id === "string" && id);
  entry.replay = freeHallReplayId(replayId(entry, hall), existing, referenced);
  return entry.replay;
}

/**
 * Save the human-driven truck's replay for `entry`, with its conditions block. A failed write clears the entry's
 * replay link; a written file is kept even if its metadata cannot be read back. Returns whether it was written.
 */
export async function writeHallReplayEntry(context, entry, replay, slot = 0) {
  if (!entry?.replay || !replay) {
    if (entry) delete entry.replay;
    return false;
  }
  const single = humanTruckReplay(replay, slot);
  if (!single || !single.records?.length) {
    delete entry.replay;
    return false;
  }
  try {
    await context.assets.call("writeHallReplay", { id: entry.replay, bytes: replayBytes(single, replay.conditions ?? null) });
    return true;
  } catch {
    delete entry.replay;
    return false;
  }
}

/** Read and parse a Hall entry's saved replay, attached to its track; null when missing or damaged. */
export async function loadHallReplay(context, entry) {
  if (!entry?.replay) return null;
  const bytes = await context.assets.call("readHallReplay", { id: entry.replay }).catch(() => null);
  if (!bytes) return null;
  const replay = parseReplayFile(bytes);
  if (!replay) return null;
  replay.track = entry.track;
  return replay;
}
