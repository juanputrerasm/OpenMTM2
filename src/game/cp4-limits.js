/*
  What Community Patch 4's executable can hold on a track's lists (docs/CP4_EXE_ANALYSIS.md 17.1, CP4_ENGINE_UPDATES.md
  6). These are limits of that program, not rules of the game: OpenMTM2 keeps every object, checkpoint, tree and
  course a track has, and only warns that the track holds more than CP4 does, so it may not play the same there.
  Pure: the tests use it.
*/

import { msg } from "./strings.js";

export const CP4_LIMITS = Object.freeze({
  /** Trucks the SIT's vehicle list places (besides the player's slot). */
  trucks: 10,
  /** Entries of the SIT's ramp section. */
  ramps: 100,
  /** Backdrop models the SIT lists. */
  backdrops: 5,
  /** AI courses: the primary and four extended ones. */
  courses: 5,
  /** Segments a course keeps. */
  segments: 249,
  /** Placed objects of a `.SIT`/`.SI2`, and of a `.SI3`. */
  objects: 4608,
  objectsSi3: 16384,
  /** Checkpoint slots on every track type. */
  checkpoints: 100,
  /** Top-crush cars. */
  topCrush: 100,
  /** Movers: trains (type 10) and moving boxes (type 13). */
  movers: 100,
  /** Surface (.SRF) boxes a track: 64 until beta 0.54 hotfix 4 (CP4_EXE_ANALYSIS.md 21.1). */
  surfaceBoxes: 8192,
  /** Vegetation: species, trees, ground-cover clumps, clumps a tile. */
  vegSpecies: 64,
  vegTrees: 32768,
  vegClumps: 2097152,
  vegClumpsPerTile: 1024,
});

/** One warning: the track has `count` of `what`, CP4 holds `limit`. A notice as the race screen shows it. */
export function overLimit(count, what, limit) {
  return {
    text: msg("This track has <<1>> <<2>>, more than Community Patch 4 holds (<<3>>). It plays here as made."),
    args: [count, { tag: what }, limit],
  };
}

/**
 * The warnings for a SIT whose lists pass what CP4 holds (`si3`: a version 6 track's larger object count). Nothing is
 * dropped. Returns notices ({ text, args }).
 */
export function cp4LimitWarnings(sit, { si3 = false } = {}) {
  const out = [];
  if (!sit) return out;
  const L = CP4_LIMITS;
  const boxes = sit.boxes ?? [];
  const objects = si3 ? L.objectsSi3 : L.objects;
  if (boxes.length > objects) out.push(overLimit(boxes.length, msg("objects"), objects));
  const checkpoints = boxes.filter((b) => b.type === 6).length;
  if (checkpoints > L.checkpoints) out.push(overLimit(checkpoints, msg("checkpoints"), L.checkpoints));
  if ((sit.topCrush?.length ?? 0) > L.topCrush) out.push(overLimit(sit.topCrush.length, msg("top-crush cars"), L.topCrush));
  const movers = boxes.filter((b) => (b.type === 10 || b.type === 13) && b.bvel).length;
  if (movers > L.movers) out.push(overLimit(movers, msg("moving objects"), L.movers));
  const ramps = boxes.filter((b) => b.type === 99).length;
  if (ramps > L.ramps) out.push(overLimit(ramps, msg("ramps"), L.ramps));
  const placed = (sit.trucks ?? []).filter((t) => !t.playerSlot).length;
  if (placed > L.trucks) out.push(overLimit(placed, msg("placed trucks"), L.trucks));
  if ((sit.backdropModelNames?.length ?? 0) > L.backdrops) out.push(overLimit(sit.backdropModelNames.length, msg("backdrop models"), L.backdrops));
  const courses = [sit.primaryCourse, ...(sit.extendedCourses ?? [])].filter(Boolean);
  if (courses.length > L.courses) out.push(overLimit(courses.length, msg("AI courses"), L.courses));
  const longest = Math.max(0, ...courses.map((c) => c.segments?.length ?? 0));
  if (longest > L.segments) out.push(overLimit(longest, msg("segments on an AI course"), L.segments));
  return out;
}

/**
 * A `.VEG` (OpenPhotex `parseMtm2Veg`) checked against what CP4 holds: every species, tree and clump is kept, and
 * `warn(notice)` is called for each count past CP4's. A ground-cover tile entry that is out of (tz, tx) order, repeated,
 * overlapping the one before or past the file's clumps is broken data and is still dropped. Returns a new object.
 */
export function withVegChecks(veg, warn = () => {}) {
  if (!veg) return veg;
  const L = CP4_LIMITS;
  const out = { ...veg };
  if (veg.species.length > L.vegSpecies) warn(overLimit(veg.species.length, msg("vegetation species"), L.vegSpecies));
  if (veg.trees.count > L.vegTrees) warn(overLimit(veg.trees.count, msg("trees"), L.vegTrees));
  const c = veg.clumps;
  if (c.count > L.vegClumps) warn(overLimit(c.count, msg("ground-cover clumps"), L.vegClumps));
  if (c.tiles?.length) {
    const tiles = [];
    let last = -1, end = 0, dropped = 0, crowded = 0;
    for (const tile of c.tiles) {
      const key = tile.tz * 65536 + tile.tx;
      const ok = key > last && tile.first >= end && tile.first + tile.count <= c.count;
      if (!ok) { dropped++; continue; }
      if (tile.count > L.vegClumpsPerTile) crowded = Math.max(crowded, tile.count);
      tiles.push(tile);
      last = key; end = tile.first + tile.count;
    }
    if (crowded) warn(overLimit(crowded, msg("ground-cover clumps on one tile"), L.vegClumpsPerTile));
    if (dropped) {
      console.info(`${dropped} ground-cover tiles were dropped (out of order, overlapping, or past the file's clumps).`);
      out.clumps = { ...c, tiles };
    }
  }
  return out;
}
