/*
  The imported mutators of the race about to start (docs/EXTENSIONS.md, "Imported extensions"): which ones, from the
  installed PODs and the player's choices, and their code, for the simulation worker's `init`.
*/
import { mutatorsFor } from "../game/extensions/mutators.js";
import { VERSION } from "./version.js";

/** `[{ id, name, affects, rules, settings, source }]`; none when the PODs cannot be read, so the race still starts. */
export async function raceMutators(context, physics) {
  try {
    const chosen = mutatorsFor(await context.assets.call("extensions"), context.settings, { version: VERSION, physics });
    return await Promise.all(chosen.map(async (m) => ({ ...m, source: await context.assets.call("extensionCode", { id: m.id }) })));
  } catch (error) {
    console.warn("The imported extensions could not be read:", error);
    return [];
  }
}
