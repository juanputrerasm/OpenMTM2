/*
  Pure labels and stock UI artwork names used by the classic menu screens.
*/
import { WEATHER_NAMES, allowedWeathers } from "./weather.js";
import { msg } from "./strings.js";

export const RACE_TYPE_NAMES = Object.freeze({
  circuit: msg("Circuit Race"),
  rally: msg("Rally Race"),
  summit: msg("Summit Rumble"),
  drag: msg("Drag Race"),
  freeroam: msg("Free Roam"),
  unsupported: msg("Unsupported"),
});

export function raceTypeName(type) {
  return RACE_TYPE_NAMES[type] ?? RACE_TYPE_NAMES.unsupported;
}

/** Each game a track can come from, in full, by the catalog's `game`. */
export const TRACK_GAME_NAMES = Object.freeze({
  MTM2: "Monster Truck Madness 2", MTM1: "Monster Truck Madness", CPR: "CART Precision Racing",
  EVO1: "4x4 Evolution", EVO2: "4x4 Evolution 2", TV: "Terminal Velocity / Fury3", HB: "Hellbender",
});

/** A vehicle's game as the catalogue names it: MTM2 for MTM's own trucks (OpenMetalCrush's `truck_kind`). */
export function truckKind(truck) {
  return !truck?.game || truck.game === "MTM" ? "MTM2" : truck.game;
}

/**
 * The vehicle's game with, for Monster Truck Madness 2's, the truck format it is written in: "MTM2 (Classic)",
 * "MTM2 (2.1)", "MTM2 (2.2)". A truck in MTM1's format says MTM1 (OpenMetalCrush's `truck_type_text`).
 */
export function truckTypeText(truck, t = (text) => text) {
  const kind = truckKind(truck);
  if (kind !== "MTM2") return kind;
  if (truck?.dialect === "MTM1") return "MTM1";
  return `MTM2 (${/^MTM(2\.\d+)$/.exec(truck?.dialect ?? "")?.[1] ?? t("Classic")})`;
}

/** A POD's path cut to its last two folders: "../games/evo2/truck.pod" (OpenMetalCrush's `short_pod_path`). */
export function shortPodPath(path) {
  const parts = String(path ?? "").split(/[\\/]+/).filter(Boolean);
  return parts.length > 3 ? `../${parts.slice(-3).join("/")}` : parts.join("/");
}

/** The Races screen's tabs: the games whose tracks are listed together, in the tabs' order. */
export const TRACK_GROUPS = Object.freeze([
  Object.freeze({ id: "MTM2", label: "MTM2", games: Object.freeze(["MTM2", "MTM1"]) }),
  Object.freeze({ id: "EVO", label: "EVO", games: Object.freeze(["EVO1", "EVO2"]) }),
  Object.freeze({ id: "CPR", label: "CPR", games: Object.freeze(["CPR"]) }),
  Object.freeze({ id: "TV", label: "TV/F3", games: Object.freeze(["TV"]) }),
  Object.freeze({ id: "HB", label: "HB", games: Object.freeze(["HB"]) }),
]);

/** The tab a track is listed under. */
export const trackGroup = (track) => TRACK_GROUPS.find((group) => group.games.includes(track?.game))?.id ?? TRACK_GROUPS[0].id;

/** The tabs with a track to list among `tracks`. */
export function trackGroups(tracks) {
  const held = new Set(tracks.map(trackGroup));
  return TRACK_GROUPS.filter((group) => held.has(group.id));
}

const SHORT_TYPES = Object.freeze({ circuit: msg("Circuit"), rally: msg("Rally"), summit: msg("Rumble"), drag: msg("Drag"), freeroam: msg("Free Roam") });

/** A track's type in a word, without its game: "Circuit", "Short Oval", "Mission". */
export function trackTypeText(track, t = (text) => text) {
  const own = track?.typeLabel?.replace(/\s*\([^()]*\)$/, "");
  return own ? t(own) : t(SHORT_TYPES[track?.raceType] ?? RACE_TYPE_NAMES.unsupported);
}

/** The situation file an MTM track comes from, which is its format's version: "SIT", "SI2" or "SI3"; null for another game's. */
export function trackVersion(track) {
  if (!["MTM1", "MTM2"].includes(track?.game)) return null;
  return /\.(SIT|SI[23])$/i.exec(track.path ?? track.file ?? "")?.[1].toUpperCase() ?? null;
}

/** The picture's Type line: the track's type, then its game and version, "Circuit (MTM2, SI2)". */
export function trackTypeLine(track, t) {
  const type = trackTypeText(track, t), from = [track?.game === "TV" ? "TV/F3" : track?.game, trackVersion(track)].filter(Boolean).join(", ");
  return type && from ? `${type} (${from})` : type || from;
}

/** What a .TXV's keys are called, by the key in lower case. A key not here is shown by its own name. */
export const TXV_LABELS = Object.freeze({
  formatversion: msg("Format version"), tool: msg("Made with"), toolversion: msg("Tool version"), built: msg("Built"),
  worldcells: msg("World size"), terraingrid: msg("Terrain grid"), terrainheights: msg("Terrain heights"),
  terrainheightmap: msg("Height map"), terrainheightstep: msg("Height steps per foot"), terrainheightbase: msg("Lowest height"),
  fogvolumes: msg("Fog volumes"), vegetation: msg("Vegetation"), vegtrees: msg("Trees"), vegclumps: msg("Grass clumps"),
  waterfalls: msg("Waterfalls"), hdtextures: msg("HD textures"), legacyfallback: msg("Plays on older versions"),
  racerules: msg("Race rules"), uismall: msg("Small picture"), uilarge: msg("Large picture"), logo: msg("Logo"),
});

const TXV_SWITCHES = new Set(["legacyfallback", "hdtextures", "vegetation"]);

/** A track's .TXV as [label, value] rows, in the file's order; none without one. The labels are tags, as `trackInfoRows`'. */
export function txvRows(track, { t = (text) => text } = {}) {
  return (track?.txv ?? []).map(([key, value]) => {
    const lower = key.toLowerCase();
    let text = value.trim();
    if (TXV_SWITCHES.has(lower) && /^[+-]?\d+$/.test(text)) text = Number(text) ? t("Yes") : t("No");
    else if (lower === "worldcells" && /^\d+$/.test(text)) text = `${text} x ${text} (${(Number(text) * 32 / 5280).toFixed(2)} mi)`;
    else if (lower === "terrainheightbase" && /^[+-]?\d+$/.test(text)) text = `${text} ft`;
    return [TXV_LABELS[lower] ?? key, text];
  }).filter(([, text]) => text !== "");
}

/**
 * What a track's SIT (or level) says of it, for the track's details (ui/track-details.js), as
 * [label, value] rows, the ones it does not say left out. `type` is the type as the track list shows it. The labels
 * are tags for the caller to translate; `t` translates the values that are words (Yes, the weathers).
 */
export function trackInfoRows(track, { type = raceTypeName(track?.raceType), units = "mph", t = (text) => text } = {}) {
  if (!track) return [];
  const rows = [[msg("Type"), type], [msg("Game"), TRACK_GAME_NAMES[track.game] ?? track.game], [msg("Version"), trackVersion(track)], [msg("Location"), (track.locale ?? "").trim()], [msg("Author"), track.author]];
  if (track.trackLength > 0) {
    const miles = track.trackLength / 5280;
    rows.push([msg("Length"), `${Math.round(track.trackLength).toLocaleString("en-US")} ft (${units === "kph" ? `${(miles * 1.609344).toFixed(2)} km` : `${miles.toFixed(2)} mi`})`]);
  }
  if (track.checkpoints > 0) rows.push([msg("Checkpoints"), String(track.checkpoints)]);
  if (track.raceType === "circuit" && !track.freeRoamOnly && track.defaultLaps > 0) rows.push([msg("Laps"), String(track.defaultLaps)]);
  if (track.dragParTime > 0) rows.push([msg("Par time"), `${track.dragParTime.toFixed(2)} s`]);
  if (track.sonic) rows.push([msg("Sonic"), t("Yes")]);
  if (Number.isInteger(track.weatherMask)) rows.push([msg("Weather"), allowedWeathers(track.weatherMask).map((w) => t(WEATHER_NAMES[w])).join(", ")]);
  rows.push([msg("Level"), track.level], [msg("Ambient sound"), track.ambientSound], [msg("File"), track.file], [msg("Pod"), track.pod]);
  return rows.filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== "");
}

/** The Races screen's core modes. Optional modes are supplied by the extension loader. */
export const GAME_MODES = Object.freeze([
  Object.freeze({ id: "default", name: msg("Default") }),
  Object.freeze({ id: "freeroam", name: msg("Free Roam") }),
  Object.freeze({ id: "flyby", name: msg("Fly-by") }),
]);

/** What the core length box counts: a Rumble's minutes or a race's laps. */
export function raceLengthLabel(type) {
  return type === "summit" ? msg("Minutes") : msg("Laps");
}

/**
 * A track's preview picture: the stem of the `UI\\<name>.BMP` its SIT names after "Track Logo .BMP file" (the catalog's
 * `logoBmp`), or null when it names none. The Races screen shows the PNG or TGA of that stem before the BMP
 * (worker/track-picture.js). Nothing is guessed from the track's file name: the SIT is what says it. (The SIT's
 * "Track Map .BMP file" is the small icon in MTM2, and in MTM1 the zoom map.)
 */
export function trackPreviewBmp(track) {
  return track?.logoBmp || null;
}

/** The 4x4 Evolution tire cuts (EVO2_PHYSICS.md 11; the game's Tire Type). */
export const EVO_TREADS = Object.freeze([msg("Shallow"), msg("Medium"), msg("Deep"), msg("Studded")]);

/**
 * The 4x4 Evolution Garage's sliders (EVO2_PHYSICS.md 2.2), in the game's order, each 0..1: the words at its two ends,
 * and `show(value, t)` its reading as the game's garage shows it. `stock` sliders read the vehicle's own figure at null.
 */
export const EVO_GARAGE_SLIDERS = Object.freeze([
  Object.freeze({ key: "springs", label: msg("Suspension"), ends: [msg("Stiff"), msg("Soft")], stock: true,
    help: msg("How stiff the springs and dampers are. Soft rides over bumps and keeps the tires down; stiff answers the steering sooner."),
    show: (v, t) => (v === null ? t("Stock") : String(Math.round(v * 100))) }),
  Object.freeze({ key: "axleRatio", label: msg("Axle Ratio"), ends: [msg("Acceleration"), msg("Top speed")], stock: false,
    help: msg("The final drive. Left for acceleration on tight, twisty tracks; right for top speed on fast ones."),
    show: (v) => `x${((1 - v) * 1.5 + 0.25).toFixed(2)}` }),
  Object.freeze({ key: "brakeBalance", label: msg("Brake Balance"), ends: [msg("Front"), msg("Rear")], stock: false,
    help: msg("More front braking is stable but hard to turn while braking; more rear braking turns easily but is unstable."),
    show: (v) => `F${Math.round((1 - v) * 100)}/${Math.round(v * 100)}R` }),
  Object.freeze({ key: "torqueSplit", label: msg("Torque Split"), ends: [msg("Front"), msg("Rear")], stock: true,
    help: msg("How the engine's torque is shared between the axles in four-wheel drive. Front helps steering; rear accelerates harder but spins sooner."),
    show: (v, t) => (v === null ? t("Stock") : `F${Math.round((1 - v) * 100)}/${Math.round(v * 100)}R`) }),
  Object.freeze({ key: "handling", label: msg("Handling Balance"), ends: [msg("Understeer"), msg("Oversteer")], stock: false,
    help: msg("Toward understeer the vehicle is easy to control but hard to turn; toward oversteer it turns quickly but can get sideways."),
    show: (v) => String(Math.round(v * 100)) }),
]);

export function garageSummary(setup) {
  const tire = ["s", "m", "d"][setup?.tireCut] ?? "s";
  const suspension = ["s", "m", "h"][setup?.suspension] ?? "s";
  return `${setup?.transferSetting ?? 1500} ${tire}/${suspension}`;
}
