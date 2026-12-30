/*
  What a network game uses and this install lacks, and which mtm2.com item brings it: Community Patch 4 beta 0.56's
  lobby panel "You don't have:" (docs/CP4_056_FEATURES.md 8.3). Pure: app/lobby-missing.js does the asking.
*/
import { installVerdict } from "./pod-catalog.js";
import { isTr2File, trkTwin, truckStem } from "../shared/truck-files.js";

const upper = (v) => String(v ?? "").trim().toUpperCase();
const isCrc = (v) => Number.isInteger(v) && v >= 0;

/**
 * The host's checksum of the archive that holds its track, or null when it has not said: a room keeps its owner's, a
 * classic host sends its own (0x25).
 * @param {object} st a session's `state()`
 */
export function hostTrackCrc(st) {
  const crc = st.kind === "rooms" ? st.game.crc : st.players.find((p) => p.isHost && !p.local)?.trackCrc;
  return isCrc(crc) ? crc : null;
}

/**
 * The files this game uses that are not installed here: the track first, then the other people's trucks, each once.
 * A computer truck is not among them: its driver's machine picks it for the race.
 * @returns {{ key: string, kind: "track" | "truck", file: string, name: string, crc: number | null, who: string[] }[]}
 */
export function missingContent(st, { hasTrack, hasTruck }) {
  const out = [];
  const track = st.game.track;
  if (track?.sit && !hasTrack(track.sit)) {
    const file = upper(track.sit), crc = hostTrackCrc(st);
    out.push({ key: `track:${file}`, kind: "track", file, name: track.name || track.sit, crc, who: [] });
  }
  const trucks = new Map();
  for (const p of st.players) {
    if (p.local || p.computer || !p.truck || hasTruck(p.truck)) continue;
    const file = upper(p.truck);
    if (trucks.has(file)) trucks.get(file).who.push(p.name);
    else trucks.set(file, { key: `truck:${file}`, kind: "truck", file, name: truckStem(file), crc: null, who: [p.name] });
  }
  return [...out, ...trucks.values()];
}

/** Whether a catalog says which files its items hold; one kept from before mtm2.com listed them does not. */
export const listsFiles = (catalog) => !!catalog?.items.some((item) => item.files.length);

/** The best item of one catalog that holds `file`: one the game can install, then the host's very archive, then the newest. */
function bestItem(items, file, crc) {
  let best = null;
  for (const item of items) {
    if (!item.files.includes(file)) continue;
    const found = { item, installable: installVerdict(item).ok, same: crc !== null && item.podcrc.includes(crc) };
    const order = best && (Number(found.installable) - Number(best.installable) || Number(found.same) - Number(best.same)
      || (item.date < best.item.date ? -1 : item.date > best.item.date ? 1 : 0) || item.id - best.item.id);
    if (!best || order > 0) best = found;
  }
  return best;
}

/** `bestItem` over both kinds, the file's own first: the other one's (a track's POD may hold a truck) only when it alone can be installed. */
function bestOfKinds(catalogs, kind, file, crc) {
  const own = bestItem(catalogs[kind]?.items ?? [], file, crc);
  if (own?.installable) return own;
  const other = bestItem(catalogs[kind === "track" ? "truck" : "track"]?.items ?? [], file, crc);
  return other && (!own || other.installable) ? other : own;
}

/**
 * The mtm2.com item that brings a missing file, as CP4 picks it: `{ item, installable, same }`, or null when none lists
 * it. A `.TR2` truck not found as such is looked for as its `.TRK`, which races as the same truck.
 * @param {{ kind: string, file: string, crc: number | null }} missing
 * @param {{ track?: object, truck?: object }} catalogs
 */
export function findItem(missing, catalogs) {
  const found = bestOfKinds(catalogs, missing.kind, missing.file, missing.crc);
  if (found?.installable || !isTr2File(missing.file)) return found;
  const twin = bestOfKinds(catalogs, missing.kind, trkTwin(missing.file), null);
  return twin && (!found || twin.installable) ? twin : found;
}

/** Whether the item may be another version than the host's: its archives' checksums are all known, and none is the host's. */
export const mayDiffer = (missing, item) =>
  missing.kind === "track" && missing.crc !== null && item.podcrc.length >= item.pods.length && item.podcrc.length > 0
  && item.podcrc.every(isCrc) && !item.podcrc.includes(missing.crc);

/** The first of the item's PODs that an archive already mounted has the name of: installing it would replace that one. */
export function nameTaken(item, mountedNames) {
  const have = new Set(mountedNames.map(upper));
  return item.pods.find((pod) => have.has(upper(pod))) ?? null;
}
