/*
  Which imported mutators a race runs (docs/EXTENSIONS.md, "Imported extensions"). Pure.
*/
import { GRID_TRUCKS, effectiveSettings, readTranslations, whyNot, withTruck } from "./format.js";

/** Whether an extension, built in or imported, is switched on: every one is until the player switches it off. */
export const extensionEnabled = (settings, id) => !settings?.disabledExtensions?.includes(id);

/** Switch an extension on or off in `settings`. */
export function setExtensionEnabled(settings, id, on) {
  const rest = (settings.disabledExtensions ?? []).filter((other) => other !== id);
  settings.disabledExtensions = on ? rest : [...rest, id];
}

/** Whether two extensions' manifests say they cannot run side by side: one naming the other is enough. */
export const inConflict = (a, b) => a.id !== b.id && (a.conflicts.includes(b.id) || b.conflicts.includes(a.id));

/** The installed extensions (worker/extension-store.js's records) that are on and can be used by this version. */
export const activeExtensions = (records, settings, version) => records.filter((r) => r.manifest && extensionEnabled(settings, r.id) && !whyNot(r, version));

/**
 * The mutators a race under `physics` runs, in the order they were mounted, each `{ id, name, affects, rules, settings }`
 * with the settings as its code is given them, `truckSettings` those of the trucks that have some of their own, by .TRK
 * file, `sounds` the names of its sounds and `words` its LANG.JSON's in `language`. One that cannot run beside an earlier one is left out.
 */
export function mutatorsFor(records, settings, { version, physics, language = null }) {
  const taken = [];
  for (const { manifest, words } of activeExtensions(records, settings, version)) {
    if (manifest.physics && !manifest.physics.includes(physics)) continue;
    if (taken.some((other) => inConflict(other.manifest, manifest))) continue;
    taken.push({ manifest, words });
  }
  return taken.map(({ manifest: m, words }) => ({
    id: m.id, name: m.name, affects: m.affects, maxTrucks: m.maxTrucks, rules: m.rules, sounds: Object.keys(m.sounds), words: words ? readTranslations(words, language) : {},
    settings: effectiveSettings(m.settings, settings.extensions?.[m.id]),
    truckSettings: Object.fromEntries(Object.entries(settings.extensionTrucks?.[m.id] ?? {}).map(([file, own]) => [file, effectiveSettings(m.settings, withTruck(m.settings, settings.extensions?.[m.id], own))])),
  }));
}

/** The mutator of `mutators` that makes room for more trucks than a track's own grid holds (`maxTrucks`), the first; or null. */
export const fieldMutator = (mutators) => mutators.find((m) => m.maxTrucks > GRID_TRUCKS) ?? null;

/**
 * The opponents of `picked` a race of `most` trucks has room for, the player's own beside them unless the computer's trucks
 * race alone (`spectator`). A field of the grid's own size takes each truck once.
 */
export const fieldFor = (picked, most, spectator) =>
  picked.filter((file, i, all) => most > GRID_TRUCKS || all.indexOf(file) === i).slice(0, spectator ? most : most - 1);

/** Whether a race on `track` can have more trucks than its own grid: not a drag strip or a Parallel race, which are run in lanes. */
export const takesMoreTrucks = (track) => track.raceType !== "drag" && track.raceRules !== "parallel";
