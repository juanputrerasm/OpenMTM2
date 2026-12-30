/*
  The imported mutators of the race about to start (docs/EXTENSIONS.md, "Imported extensions"): which ones, from the
  installed PODs and the player's choices, and their code, for the simulation worker's `init`; and the start places one
  adds to the track's own.
*/
import { GRID_TRUCKS } from "../game/extensions/format.js";
import { courseTrail, slotAt, trailSpot } from "../game/extensions/start-places.js";
import { msg } from "../game/strings.js";
import { SLOT, START_PLACE, startScript } from "../worker/script-host.js";
import { fieldMutator, mutatorsFor, takesMoreTrucks } from "../game/extensions/mutators.js";
import { languageOf } from "./settings.js";
import { VERSION } from "./version.js";

/** The settings of an extension's own trucks in the order they race in, `files` their .TRK files: null for one on the general ones. */
export const settingsByTruck = (mutator, files) => files.map((file) => mutator.truckSettings?.[String(file).toUpperCase()] ?? null);

/** `[{ id, name, affects, rules, settings, truckSettings, sounds, words, source }]`; none when the PODs cannot be read, so the race still starts. */
export async function raceMutators(context, physics) {
  try {
    const chosen = mutatorsFor(await context.assets.call("extensions"), context.settings, { version: VERSION, physics, language: languageOf(context.settings) });
    return await Promise.all(chosen.map(async (m) => ({ ...m, source: await context.assets.call("extensionCode", { id: m.id }) })));
  } catch (error) {
    console.warn("The imported extensions could not be read:", error);
    return [];
  }
}

/** The most trucks a single race on `track` takes: the grid's eight, or what an extension makes room for. */
export async function fieldSize(context, track, physics) {
  if (!takesMoreTrucks(track)) return GRID_TRUCKS;
  try {
    return fieldMutator(mutatorsFor(await context.assets.call("extensions"), context.settings, { version: VERSION, physics }))?.maxTrucks ?? GRID_TRUCKS;
  } catch (error) {
    console.warn("The imported extensions could not be read:", error);
    return GRID_TRUCKS;
  }
}

/**
 * `grid` with as many places as `count`, those past its own where the mutator's `startPlace` puts them. `course`,
 * `closed` and `worldFt` are `courseTrail`'s, `heightAt` `slotAt`'s. When the script cannot, `problem` is what to tell
 * the player and the grid is as long as it got.
 */
export async function moreStartPlaces(mutator, { grid, count, course, closed, worldFt, heightAt }) {
  const slots = [...grid], own = grid.slice(0, SLOT.GRID_MOST), first = grid[0];
  if (!first || grid.length >= count) return { grid: slots, problem: null };
  try {
    const script = await startScript(mutator.source ?? "", { settings: mutator.settings });
    if (!script.has(START_PLACE)) throw new Error("it has no startPlace");
    const from = { pos: first.pos, heading: first.heading ?? 0 }, trail = courseTrail(course, closed, from, worldFt);
    while (slots.length < count) {
      const b = script.block(), last = slots[slots.length - 1];
      b[SLOT.PLACE] = slots.length; b[SLOT.PLACE_X] = last.pos[0]; b[SLOT.PLACE_Z] = last.pos[2]; b[SLOT.PLACE_HEADING] = last.heading ?? 0;
      b[SLOT.GRID_COUNT] = own.length; b[SLOT.TRAIL_COUNT] = trail.length;
      own.forEach((s, i) => b.set([s.pos[0], s.pos[2], s.heading ?? 0], SLOT.GRID + i * 3));
      trail.forEach((p, i) => b.set([p.x, p.z, p.heading], SLOT.TRAIL + i * 3));
      const problem = script.call(START_PLACE);
      if (problem !== null) throw new Error(problem);
      const got = script.block();
      const place = { x: got[SLOT.PLACE_X], z: got[SLOT.PLACE_Z], heading: got[SLOT.PLACE_HEADING] };
      slots.push({ ...slotAt(place, first, slots[Math.max(0, slots.length - own.length)], heightAt), trail: trailSpot(trail, place, from, worldFt) });
    }
    return { grid: slots, problem: null };
  } catch (error) {
    return { grid: slots, problem: [msg("<<1>> could not place more trucks: <<2>>"), mutator.name, error.message] };
  }
}
