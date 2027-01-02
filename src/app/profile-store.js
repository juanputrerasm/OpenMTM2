/*
  The player's profiles and Hall of Fame, loaded once through the asset worker and saved
  whenever they change. Storage trouble never stops the game: loading falls back to the
  defaults and a failed save is ignored. A damaged Hall of Fame is remembered so a later save
  never prunes saved replays it could not read.
*/
import { currentDriver, normalizeProfiles } from "../game/profile.js";
import { normalizeHall, replayKeys } from "../game/hall-of-fame.js";

/** The profiles, loaded on first use and kept on the context. */
export async function getProfiles(context) {
  if (!context.profiles) {
    context.profiles = normalizeProfiles(await context.assets.call("userData", { key: "profiles" }).catch(() => null));
  }
  return context.profiles;
}

export async function saveProfiles(context) {
  await context.assets.call("saveUserData", { key: "profiles", value: context.profiles }).catch(() => {});
}

export async function getHall(context) {
  if (!context.hall) {
    let state = null;
    try {
      state = await context.assets.call("userDataState", { key: "hall" });
    } catch {
      state = null;
    }
    if (state && typeof state === "object" && "healthy" in state) {
      context.hall = normalizeHall(state.value);
      context.hallHealthy = !!state.healthy;
    } else {
      context.hall = normalizeHall(await context.assets.call("userData", { key: "hall" }).catch(() => null));
      context.hallHealthy = true;
    }
  }
  return context.hall;
}

/** Save the Hall of Fame; returns whether it was written. Prunes unreferenced replays only after a healthy save. */
export async function saveHall(context) {
  try {
    await context.assets.call("saveUserData", { key: "hall", value: context.hall });
  } catch {
    return false;
  }
  if (context.hallHealthy !== false) {
    try {
      await context.assets.call("pruneHallReplays", { keep: replayKeys(context.hall) });
    } catch {
      // Pruning is optional storage maintenance; a failure leaves the files as recoverable orphans.
    }
  }
  return true;
}

/** The Hall of Fame replay ids currently stored in the player's data. */
export async function listHallReplays(context) {
  try {
    const ids = await context.assets.call("hallReplays");
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

/** Metadata for every readable Hall of Fame replay, by id; damaged files are left out. */
export async function getHallReplayInfos(context) {
  try {
    const infos = await context.assets.call("hallReplayInfos");
    return infos && typeof infos === "object" && !Array.isArray(infos) ? infos : {};
  } catch {
    return {};
  }
}

export { currentDriver };
