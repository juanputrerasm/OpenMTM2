/*
  The race conditions a replay was recorded under, stored in a trailing `OpenMTM2 conditions` block of the `.rpl`
  file after the counted records and the other OpenMTM2 blocks.

  Classic Monster Truck Madness 2 and Community Patch 3 read exactly `demoRecordCount` records and stop, so the
  trailing block is ignored by them; the game's own replay reader skips headings it does not know. The block is
  versioned JSON so fields can be added without breaking older readers. It holds the shared race rules that affect
  the simulation and its finish times, so reloading a replay can restore the same physics, CP4/race rules, start
  position, helicopter timing and wheel repair time. The shared keys live in `host-rules.js`, so a new shared rule
  is picked up automatically. Weather and detail level are already in the replay header. `difficulty` is saved for
  the record and shared event rules; a live ghost race keeps the driver's own skill level instead. Only shared race
  rules are saved here.
*/
import { isSharedRaceRule } from "./host-rules.js";

/** The heading line of the conditions block in a replay file. */
export const CONDITIONS_HEADING = "OpenMTM2 conditions";
/** The block's version. */
export const CONDITIONS_VERSION = 1;

const primitive = (v) => typeof v === "boolean" || typeof v === "string" || (typeof v === "number" && Number.isFinite(v));
const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * The race's shared physics-relevant conditions, as a flat map of the settings' keys and their JSON values.
 * `physics` is the resolved model, never Auto or Track; `difficulty` is the actual race difficulty; `startPlace`
 * is the Start position option and `startSlot` the recorded 0-based grid slot that fixes a Random start.
 */
export function conditionsFromSettings(settings, physics, difficulty, startSlot = null) {
  const rules = {};
  for (const [key, value] of Object.entries(settings ?? {})) {
    if (key !== "physics" && isSharedRaceRule(key) && primitive(value)) rules[key] = value;
  }
  rules.physics = physics;
  rules.difficulty = Number.isFinite(Number(difficulty)) ? Number(difficulty) : 1;
  rules.startPlace = Number.isFinite(Number(settings?.startPlace)) ? Number(settings.startPlace) : 0;
  if (Number.isInteger(startSlot) && startSlot >= 0) rules.startSlot = startSlot;
  return rules;
}

/** The resolved physics model stored for the race, or null. */
export const conditionPhysics = (conditions) => (typeof conditions?.physics === "string" ? conditions.physics : null);

/** The recorded rescue response, or null. */
export const conditionHeliResponse = (conditions) => (typeof conditions?.heliResponse === "string" ? conditions.heliResponse : null);

/** The recorded 0-based grid slot, when the conditions came from a race that saved one. */
export function conditionStartSlot(conditions) {
  const slot = Number(conditions?.startSlot);
  return Number.isInteger(slot) && slot >= 0 ? slot : null;
}

/** The recorded race difficulty, when the conditions have one. */
export function conditionDifficulty(conditions) {
  const d = Number(conditions?.difficulty);
  return Number.isFinite(d) ? d : null;
}

/** The start position to use when racing again: the recorded grid slot (1-based) when there was one, else startPlace. */
export function effectiveStartPlace(conditions) {
  const slot = conditionStartSlot(conditions);
  if (slot !== null) return slot + 1;
  const place = Number(conditions?.startPlace);
  return Number.isFinite(place) && place >= 0 ? place : 0;
}

/** Put these conditions into a copy of `settings`: shared rules, start position and difficulty. */
export function applyToSettings(conditions, settings) {
  if (!plain(conditions)) return settings;
  const out = { ...settings };
  for (const [key, value] of Object.entries(conditions)) {
    if (key === "startSlot" || key === "startPlace" || key === "physics" || !isSharedRaceRule(key)) continue;
    if (!primitive(value) || !(key in out)) continue;
    const mine = out[key];
    if (mine !== null && mine !== undefined && typeof mine !== typeof value) continue;
    out[key] = value;
  }
  if (typeof conditions.physics === "string" && "physics" in out) out.physics = conditions.physics;
  if ("startPlace" in conditions || conditionStartSlot(conditions) !== null) out.startPlace = effectiveStartPlace(conditions);
  return out;
}

/** Put these conditions into a copy of `settings` for a live race against a recorded ghost: keep the live driver's own difficulty. */
export function applyToGhostSettings(conditions, settings) {
  const difficulty = settings?.difficulty;
  const out = applyToSettings(conditions, settings);
  if (difficulty !== undefined) out.difficulty = difficulty;
  return out;
}

/** The conditions block's text, CRLF as the rest of a replay file. */
export function conditionsBlock(conditions) {
  return `${CONDITIONS_HEADING}\r\n${CONDITIONS_VERSION}\r\n${JSON.stringify(conditions ?? {})}\r\n`;
}

/** Append a conditions block to a replay's text. */
export function appendConditions(text, conditions) {
  const base = text.endsWith("\r\n") ? text : `${text}\r\n`;
  return base + conditionsBlock(conditions);
}

/**
 * Read the conditions block from a replay's text, searching from the end for a valid trailing block; null for a
 * replay without one or a damaged/newer block.
 */
export function parseConditions(text) {
  const lines = String(text ?? "").split(/\r?\n|\r/).map((line) => line.replace(/\r$/, ""));
  for (let at = lines.length - 1; at >= 0; at--) {
    if (lines[at] !== CONDITIONS_HEADING) continue;
    const version = Number(lines[at + 1]);
    if (!Number.isInteger(version) || version !== CONDITIONS_VERSION) continue;
    const json = lines[at + 2];
    if (json === undefined) continue;
    try {
      const value = JSON.parse(json);
      if (plain(value)) return value;
    } catch {
      // A damaged block: keep looking for an earlier one.
    }
  }
  return null;
}
