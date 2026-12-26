/*
  Which imported mutators a race runs (docs/EXTENSIONS.md, "Imported extensions"). Pure.
*/
import { effectiveSettings, whyNot } from "./format.js";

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
 * with the settings as its code is given them. One that cannot run beside an earlier one is left out.
 */
export function mutatorsFor(records, settings, { version, physics }) {
  const taken = [];
  for (const { manifest } of activeExtensions(records, settings, version)) {
    if (manifest.physics && !manifest.physics.includes(physics)) continue;
    if (taken.some((other) => inConflict(other, manifest))) continue;
    taken.push(manifest);
  }
  return taken.map((m) => ({ id: m.id, name: m.name, affects: m.affects, rules: m.rules, settings: effectiveSettings(m.settings, settings.extensions?.[m.id]) }));
}
