/*
  Imported extensions' manifests (docs/EXTENSIONS.md, "Imported extensions"; the format itself is
  openmtm2.github.io proposals/extension-format.md). Pure: what an `EXT.JSON` says, whether it can be
  used here, and the settings its code is given.

  A problem is `[text, ...args]`, the message table's own shape, so the page can say it in the player's
  language: `t(...problem)`.
*/
import { msg } from "../strings.js";

/** The format and API versions read here, and this game's name in a manifest's `games`. */
export const EXTENSION_FORMAT = 1, EXTENSION_API = 1, THIS_GAME = "openmtm2";
export const GAME_NAMES = Object.freeze({ openmtm2: "OpenMTM2", openmetalcrush: "OpenMetalCrush" });
export const EXTENSION_PHYSICS = Object.freeze(["mtm1", "mtm2", "omtm2", "cp4", "evo1", "evo2", "cpr"]);
const AFFECTS = ["player", "computers", "all"], KINDS = ["mode", "mutator"];
/** The built-in modes' ids and Loose Wheels': an imported extension cannot take one. */
export const RESERVED_IDS = Object.freeze(["hockey", "soccer", "tag", "cops-robbers", "race-rumble", "combat", "deathmatch", "freestyle", "time-attack", "tiny", "loose-wheels"]);
/** The trucks a track's own grid holds, and the most `maxTrucks` may ask for. */
export const GRID_TRUCKS = 8, MOST_TRUCKS = 32;
/** The MTM physics numbers `rules` may change, each with its range (OpenPhotex `Mtm2Rules`). */
export const RULE_RANGES = Object.freeze({ airPitchControl: [0, 10], airRotationDamping: [0, 5], groundYawDamping: [0, 5] });

/** The most sounds an extension may have, and what one may be: a name, and a WAV file of its folder. */
export const MOST_SOUNDS = 8;
const SOUND = /^[a-z][a-z0-9-]{0,15}$/, SOUND_FILE = /^[A-Z0-9_-]{1,8}\.WAV$/i;

const ID = /^[a-z0-9-]{1,24}$/, KEY = /^[A-Za-z][A-Za-z0-9]*$/, VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
/** `test` on text alone: a number that reads like one of these is not one. */
const fits = (pattern, v) => typeof v === "string" && pattern.test(v);
const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

/** What is wrong with a manifest: `problem` is a message and its arguments. */
class ManifestError extends Error {
  constructor(...problem) { super(problem[0]); this.problem = problem; }
}
const wrong = (key) => new ManifestError(msg("Its EXT.JSON is not right: <<1>>."), key);

function text(value, key, most) {
  if (typeof value !== "string" || !value.trim() || [...value].length > most) throw wrong(key);
  return value.trim();
}

function readSetting(raw, i) {
  const at = `settings[${i}]`;
  if (!isObject(raw) || !fits(KEY, raw.key)) throw wrong(`${at}.key`);
  const setting = { key: raw.key, label: text(raw.label, `${at}.label`, 80), type: raw.type };
  if (raw.type === "boolean") {
    if (typeof raw.default !== "boolean") throw wrong(`${at}.default`);
    setting.default = raw.default;
    if (raw.enabledBy !== undefined) setting.enabledBy = raw.enabledBy;
  } else if (raw.type === "number") {
    if (![raw.min, raw.max].every(Number.isFinite) || raw.min > raw.max) throw wrong(`${at}.min`);
    if (raw.step !== undefined && !(Number.isFinite(raw.step) && raw.step > 0)) throw wrong(`${at}.step`);
    if (!Number.isFinite(raw.default)) throw wrong(`${at}.default`);
    Object.assign(setting, { min: raw.min, max: raw.max, default: clamp(raw.default, raw.min, raw.max) });
    if (raw.step !== undefined) setting.step = raw.step;
    if (raw.suffix !== undefined) setting.suffix = text(raw.suffix, `${at}.suffix`, 20);
  } else if (raw.type === "select") {
    if (!Array.isArray(raw.options) || !raw.options.length) throw wrong(`${at}.options`);
    setting.options = raw.options.map((option) => {
      if (!isObject(option) || typeof option.value !== "string") throw wrong(`${at}.options`);
      return { value: option.value, label: text(option.label, `${at}.options`, 80) };
    });
    if (!setting.options.some((option) => option.value === raw.default)) throw wrong(`${at}.default`);
    setting.default = raw.default;
  } else throw wrong(`${at}.type`);
  if (raw.perTruck !== undefined && typeof raw.perTruck !== "boolean") throw wrong(`${at}.perTruck`);
  if (raw.perTruck) setting.perTruck = true;
  return setting;
}

function readSettings(raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 100) throw wrong("settings");
  const settings = raw.map(readSetting);
  const byKey = new Map(settings.map((s) => [s.key, s]));
  if (byKey.size !== settings.length) throw wrong("settings.key");
  for (const setting of settings) {
    // Each chain of `enabledBy` ends at a switch of its own; one that comes back to where it began never does.
    const seen = new Set();
    for (let s = setting; s.enabledBy !== undefined; s = byKey.get(s.enabledBy)) {
      if (seen.has(s.key) || byKey.get(s.enabledBy)?.type !== "boolean") throw wrong(`${setting.key}.enabledBy`);
      seen.add(s.key);
    }
  }
  return settings;
}

function readSounds(raw) {
  if (raw === undefined) return {};
  if (!isObject(raw) || Object.keys(raw).length > MOST_SOUNDS) throw wrong("sounds");
  for (const [name, file] of Object.entries(raw)) if (!fits(SOUND, name) || !fits(SOUND_FILE, file)) throw wrong(`sounds.${name}`);
  return { ...raw };
}

function readGames(raw) {
  if (raw === undefined) return null;
  if (!isObject(raw)) throw wrong("games");
  return Object.fromEntries(Object.entries(raw).map(([game, range]) => {
    if (!isObject(range)) throw wrong(`games.${game}`);
    const bound = (key) => {
      if (range[key] === undefined || range[key] === null) return null;
      if (!fits(VERSION, range[key])) throw wrong(`games.${game}.${key}`);
      return range[key];
    };
    return [game, { min: bound("min"), max: bound("max") }];
  }));
}

function readRules(raw) {
  if (raw === undefined) return {};
  if (!isObject(raw)) throw wrong("rules");
  const rules = {};
  for (const [key, [low, high]] of Object.entries(RULE_RANGES)) {
    if (raw[key] === undefined) continue;
    if (!Number.isFinite(raw[key])) throw wrong(`rules.${key}`);
    rules[key] = clamp(raw[key], low, high);
  }
  return rules;
}

/**
 * An `EXT.JSON`'s text as `{ manifest, problem }`: the manifest whole and in its ranges, or what is wrong with it.
 * A manifest of a later format still gives its name, id and version when those can be read.
 */
export function readManifest(source) {
  let raw;
  try { raw = JSON.parse(source); } catch { return { manifest: null, problem: [msg("Its EXT.JSON cannot be read.")] }; }
  if (!isObject(raw)) return { manifest: null, problem: [msg("Its EXT.JSON cannot be read.")] };
  try {
    if (!fits(ID, raw.id)) throw wrong("id");
    const head = { id: raw.id, name: text(raw.name, "name", 40), version: fits(VERSION, raw.version) ? raw.version : "", author: "", description: "", kind: raw.kind, games: null, physics: null, affects: "all", conflicts: [], maxTrucks: GRID_TRUCKS, rules: {}, sounds: {}, settings: [] };
    if (RESERVED_IDS.includes(raw.id)) return { manifest: head, problem: [msg("Its id, <<1>>, belongs to a built-in extension."), raw.id] };
    if (![raw.format, raw.api].every((v) => Number.isInteger(v) && v >= 1)) throw wrong("format, api");
    if (raw.format > EXTENSION_FORMAT || raw.api > EXTENSION_API) return { manifest: head, problem: [msg("It is made for a newer version of the game.")] };
    if (!head.version) throw wrong("version");
    if (!KINDS.includes(raw.kind)) throw wrong("kind");
    if (raw.affects !== undefined && !AFFECTS.includes(raw.affects)) throw wrong("affects");
    if (raw.physics !== undefined && !(Array.isArray(raw.physics) && raw.physics.every((p) => typeof p === "string"))) throw wrong("physics");
    if (raw.conflicts !== undefined && !(Array.isArray(raw.conflicts) && raw.conflicts.every((id) => fits(ID, id)))) throw wrong("conflicts");
    if (raw.maxTrucks !== undefined && !Number.isInteger(raw.maxTrucks)) throw wrong("maxTrucks");
    return {
      manifest: {
        ...head, maxTrucks: clamp(raw.maxTrucks ?? GRID_TRUCKS, GRID_TRUCKS, MOST_TRUCKS), author: text(raw.author, "author", 60), description: text(raw.description, "description", 400), games: readGames(raw.games),
        physics: raw.physics?.filter((p) => EXTENSION_PHYSICS.includes(p)) ?? null, affects: raw.affects ?? "all", conflicts: raw.conflicts ?? [],
        rules: readRules(raw.rules), sounds: readSounds(raw.sounds), settings: readSettings(raw.settings),
      },
      problem: null,
    };
  } catch (error) {
    if (!(error instanceof ManifestError)) throw error;
    return { manifest: null, problem: error.problem };
  }
}

/** A `LANG.JSON`'s table for `language`, by the English text; empty when there is none or it cannot be read. */
export function readTranslations(source, language) {
  try {
    const table = JSON.parse(source)?.[language];
    return isObject(table) ? Object.fromEntries(Object.entries(table).filter(([, v]) => typeof v === "string" && v)) : {};
  } catch { return {}; }
}

/** Versions compared number by number: below 0 when `a` is the earlier. */
export function compareVersions(a, b) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** Whether `version` of `game` is one the manifest names: true, false, or null when its author gave no versions. */
export function worksWith(manifest, version, game = THIS_GAME) {
  if (!manifest.games) return null;
  const range = manifest.games[game];
  if (!range) return false;
  return !(range.min && compareVersions(version, range.min) < 0) && !(range.max && compareVersions(version, range.max) > 0);
}

/** Why an installed extension (worker/extension-store.js's record) cannot be switched on, as a message, or null when it can. */
export function whyNot(record, version) {
  if (record.problem) return record.problem;
  if (record.hiddenBy) return [msg("Another copy, in <<1>>, is used instead."), record.hiddenBy];
  const { manifest } = record;
  if (worksWith(manifest, version) === false) {
    const range = manifest.games[THIS_GAME];
    if (!range) return [msg("Its author did not make it for this game.")];
    return range.min && compareVersions(version, range.min) < 0 ? [msg("It needs version <<1>> of the game or later."), range.min] : [msg("It works up to version <<1>> of the game."), range.max];
  }
  if (manifest.kind === "mode") return [msg("This version of the game cannot play racing modes from PODs yet.")];
  if (!record.hasCode && !Object.keys(manifest.rules).length) return [msg("It has no code.")];
  return null;
}

/** The player's own choices for `settings`, each brought back into its range, the default where there is none. */
export function chosenSettings(settings, stored) {
  return Object.fromEntries(settings.map((s) => {
    const value = stored?.[s.key];
    if (s.type === "boolean") return [s.key, typeof value === "boolean" ? value : s.default];
    if (s.type === "select") return [s.key, s.options.some((o) => o.value === value) ? value : s.default];
    if (!Number.isFinite(value)) return [s.key, s.default];
    const stepped = s.step ? Number((Math.round(value / s.step) * s.step).toFixed(4)) : Math.trunc(value);
    return [s.key, clamp(stepped, s.min, s.max)];
  }));
}

/** The general choices `stored` with a truck's own `own` over them: only what the manifest lets a truck have of its own. */
export const withTruck = (settings, stored, own) => ({ ...stored, ...Object.fromEntries(settings.filter((s) => s.perTruck && own?.[s.key] !== undefined).map((s) => [s.key, own[s.key]])) });

/** Whether every switch above `setting` (`enabledBy`, through the whole chain) is on. */
export function settingAvailable(settings, chosen, setting) {
  for (let s = setting; s?.enabledBy !== undefined; ) {
    if (!chosen[s.enabledBy]) return false;
    s = settings.find((other) => other.key === s.enabledBy);
  }
  return true;
}

/** The settings as the code is given them: a switch under one that is off is off. */
export function effectiveSettings(settings, stored) {
  const chosen = chosenSettings(settings, stored);
  return Object.fromEntries(settings.map((s) => [s.key, s.type === "boolean" ? chosen[s.key] && settingAvailable(settings, chosen, s) : chosen[s.key]]));
}

/**
 * The manifest's own text with `stored` as its settings' defaults, for an export. Everything else in it stays, so
 * the copy is the same extension (the fingerprint leaves defaults out).
 */
export function manifestWithDefaults(source, settings, stored) {
  const raw = JSON.parse(source), chosen = chosenSettings(settings, stored);
  for (const s of raw.settings ?? []) if (s.key in chosen) s.default = chosen[s.key];
  return `${JSON.stringify(raw, null, 2)}\n`;
}
