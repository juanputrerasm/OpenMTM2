/*
  What the mounted archives can do, told by the files they hold and by nothing else: not by an archive's name, nor by
  which MONSTER.EXE lies beside them. OpenMTM2 is a game of its own and works with whatever is mounted: Monster Truck
  Madness 2, its trial, a Community Patch, the free pack alone, or a mix of them.

  - What it cannot run without (`REQUIRED_ROLES`): the start-up files, the sounds and the trucks.
  - What it offers only when its files are there (`FEATURE_FILES`): the classic menus and the 3D cockpit.

  The same rules are in OpenMetalCrush's crates/omc-rules/src/mounts.rs.

  Pure. A name is an archive's entry as OpenPhotex normalises it; `/` and `\`, and any case, are the same.
*/
import { createStrings, msg } from "../game/strings.js";

/**
 * Each role by the files that stand for it, every one needed, in whichever archive holds it. `*` stands for any file
 * name in the folder, `.*` for any sound format. They are files the full game, its trial and the free pack all hold.
 */
export const REQUIRED_ROLES = Object.freeze([
  Object.freeze({ role: "Startup", files: Object.freeze(["DATA/SUN.TXT", "MODELS/GARAGE.BIN"]) }),
  Object.freeze({ role: "Sound", files: Object.freeze(["SOUND/ACCEL3B.*"]) }),
  Object.freeze({ role: "Trucks", files: Object.freeze(["TRUCK/*.TRK", "MODELS/AXLE3.BIN"]) }),
]);

/**
 * The features by their files, every one needed.
 * - `classicUi`: the 1998 menus' screens. The trial, the full game and its official patches have them; the Community
 *   Patches' UI.POD does not (theirs are START480.BMP and so on), nor does the free pack.
 * - `cockpit3d`: Community Patch 4's default cockpit, its layout and its cab. The free pack has one too.
 */
export const FEATURE_FILES = Object.freeze({
  classicUi: Object.freeze(["UI/START.BMP", "UI/DRIVER.BMP", "UI/RACES.BMP", "UI/GARAGE.BMP", "UI/RESULTS.BMP", "UI/HALLFAME.BMP"]),
  cockpit3d: Object.freeze(["DATA/_DEFAULT_CP.CPT", "MODELS/_DEFAULT_CP.BIN"]),
});

/** With nothing mounted there is nothing extra to offer. */
export const NO_FEATURES = Object.freeze({ classicUi: false, cockpit3d: false });

const SOUND_FORMATS = ["WAV", "OGG", "MP3"];

const normal = (name) => String(name).replace(/\\/g, "/").replace(/^\/+/, "").toUpperCase();

function matches(pattern, name) {
  const cut = pattern.lastIndexOf("/"), at = name.lastIndexOf("/");
  if (pattern.slice(0, cut) !== name.slice(0, Math.max(0, at))) return false;
  const file = pattern.slice(cut + 1), own = name.slice(at + 1);
  if (file.endsWith(".*")) return SOUND_FORMATS.some((format) => own === `${file.slice(0, -1)}${format}`);
  if (file.startsWith("*")) return own.length > file.length - 1 && own.endsWith(file.slice(1));
  return own === file;
}

/** Whether every one of `files` is among `names`. */
const holdsAll = (files, names) => files.every((pattern) => (pattern.includes("*") ? [...names].some((name) => matches(pattern, name)) : names.has(pattern)));

const nameSet = (names) => new Set([...names].map(normal));

/** The required roles `names` (every mounted archive's entries) do not meet. */
export function missingRoles(names) {
  const set = nameSet(names);
  return REQUIRED_ROLES.filter(({ files }) => !holdsAll(files, set)).map(({ role }) => role);
}

/** What `names` lets the game offer: `{ classicUi, cockpit3d }`. */
export function gameFeatures(names) {
  const set = nameSet(names);
  return Object.fromEntries(Object.entries(FEATURE_FILES).map(([key, files]) => [key, holdsAll(files, set)]));
}

/** Which of `archives` (each one's entry names) must stay: a role the whole set meets would go unmet without it. */
export function neededArchives(archives) {
  const sets = archives.map(nameSet);
  const met = REQUIRED_ROLES.filter(({ files }) => sets.length && holdsAll(files, new Set(sets.flatMap((set) => [...set]))));
  const has = met.map(({ files }) => files.map((pattern) => sets.map((set) => holdsAll([pattern], set))));
  return sets.map((_, i) => has.some((files) => files.some((held) => held[i] && !held.some((yes, j) => yes && j !== i))));
}

/** The menus in force: the classic ones only where their art is mounted, and then unless the player chose Modern. */
export const resolveSkin = (choice, features) => (features?.classicUi && choice !== "modern" ? "classic" : "modern");

/** What the player is told when some roles are missing: the tag and its figure, `[tag, ...args]`. */
export function missingRolesParts(missing) {
  const lacking = missing.map((role) => `${role} (${REQUIRED_ROLES.find((r) => r.role === role)?.files.join(", ") ?? ""})`);
  return [msg("The mounted archives lack files the game needs to run: <<1>>. Pick a folder whose POD.INI lists archives holding them."), lacking.join("; ")];
}

/** The same in the words of `t` (game/strings.js). */
export const missingRolesMessage = (missing, t = createStrings()) => t(...missingRolesParts(missing));
