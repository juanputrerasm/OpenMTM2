/*
  A truck built without some of the files it names (worker/truck-build.js and worker/foreign-truck-build.js list them
  as `missing`: the body, the tires, the art its models name). A 4x4 Evolution 2 add-on that uses the stock tires of
  Evo 2's TRUCK.POD, raced without Evo 2's archives mounted, has no wheels and rolls on MTM2's tires; a missing texture
  draws grey. The race tells it as it starts (the log, and the chat box or the caption bar) and the Drivers preview logs
  it, each once per truck while the page runs, so the player or the modder learns which file failed to resolve.
  Pure, so it runs under Node.
*/
import { createStrings, msg } from "./strings.js";

/** How many of the files the notice names before "and N more". */
export const MISSING_SHOWN = 4;

const english = createStrings();

/**
 * The notice for a truck built without some of its files, or null when it has them all:
 * "Bigfoot (BIGFOOT.TRK) is missing MODELS\BIGFOOT.BIN, ART\X.RAW and 2 more". `t` translates (context.t).
 */
export function truckMissingNotice(truck, t = english) {
  const missing = truck?.missing ?? [];
  if (!missing.length) return null;
  let files = missing.slice(0, MISSING_SHOWN).join(", ");
  if (missing.length > MISSING_SHOWN) files += ` ${t("and <<1>> more", missing.length - MISSING_SHOWN)}`;
  const file = truck.file ?? "";
  const name = !truck.name || truck.name === file ? file : `${truck.name} (${file})`;
  return t(msg("<<1>> is missing <<2>>"), name, files);
}

const told = new Set();

/**
 * Whether `key` (a truck's file, with a prefix of the caller's: a race and the Drivers preview tell it apart) is told
 * of for the first time while the page runs: the warning comes once per truck, however many races or previews build it.
 */
export function firstTruckNotice(key) {
  const k = String(key).toUpperCase();
  if (told.has(k)) return false;
  told.add(k);
  return true;
}

/**
 * The notices of a race's trucks (`build.truckModels`' values) not yet told, each logged: the race shows them as it
 * starts. `scope` keeps one caller's "once" apart from another's ("race", "preview").
 */
export function truckNotices(trucks, t = english, scope = "race", log = console.warn) {
  const notices = [];
  for (const truck of trucks) {
    const notice = truckMissingNotice(truck, t);
    if (notice && firstTruckNotice(`${scope}:${truck.file}`)) {
      log(`truck: ${notice}`);
      notices.push(notice);
    }
  }
  return notices;
}
