/*
  The fixed names the game reads whatever track or truck is chosen: docs/STANDALONE_ASSETS.md's lists, as data for
  the free pack's closure check (tools/content/audit.mjs). When the code starts reading a new fixed name, add it to the
  document and here.

  The loaders that can be run under Node (cockpit, loading screens, effects, shared models, tracks, trucks) are run by
  the audit itself; this list is for what is read elsewhere (fonts, the sun, the sounds the page plays) and for the
  names those loaders only probe.

  `optional` names are not required of the free pack: the classic skin's art (the free pack runs the modern skin),
  fallback resolutions, the MTM1 modes, and names retail MTM2 never had either.
*/
import { readFileSync } from "node:fs";
import { CONTENT_DIR } from "./paths.mjs";

/** The pack's trucks (content/trucks/repaints.json), whose announcer clips the pack does not ship. */
const PACK_TRUCKS = JSON.parse(readFileSync(`${CONTENT_DIR}/trucks/repaints.json`, "utf8")).trucks.map((t) => t.id);

/** `ART\<stem>.RAW` with `ART\<stem>.ACT`. */
const artPair = (stems) => stems.flatMap((s) => [`ART\\${s}.RAW`, `ART\\${s}.ACT`]);
const range = (prefix, from, to, width = 2) => Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${String(from + i).padStart(width, "0")}`);

/** Files the free pack must hold. */
export const REQUIRED_FILES = Object.freeze([
  "MODELS\\NEEDLE.BIN",
  // Loading screens, the 480-line pair only (src/worker/screen-art.js).
  ...artPair(["DATA480", "KOTH480"]),
  // Cockpit (src/worker/cockpit-art.js): the finder's names and the shade table are fixed. The flat dashboard's layout
  // (DATA\POWERBIG.480) is optional, as the pack's cockpit is fila's 3D one; when present it names its own panels,
  // wheel, shifter, light and mirror, which the audit follows by loading it.
  "FOG\\VGA.LTE",
  ...artPair(["FI480", "FI480GA", "FI480RA", "FI480GD", "FI480RD"]),
  // Weather, water and tire sheets (src/worker/effects-art.js).
  ...artPair(["SNOFLAKS", "NDROP1", "NDROP2", "NDROP3", "SNOW0", "SNOW1", "SNOW2", "SNOW3", "WAKEBLOB", "SPLATRIP",
    "SPLAT1", "SPLAT2", ...range("PUFF2_", 1, 12), ...range("PUFF3_", 1, 12), "TREAD",
    ...range("RIPPL", 1, 8, 1).map((s) => `${s}00`)]),
  // Sky, reflection, sun and moon (SUN.TXT's flare textures are followed by the audit).
  ...artPair(["CCLOUDS", "CLOUDY2", "DUSKSKY", "NITESKY", "CLOUDENV", "SUN02", "MOON"]),
  "DATA\\SUN.TXT",
  // Shared models.
  "MODELS\\GARAGE.BIN", "MODELS\\WINNER.BIN", "MODELS\\GOODY.BIN", "MODELS\\HELI.BIN", "MODELS\\DRVSHAFT.BIN",
  "ART\\SHOCK.RAW", "ART\\AXLEBAR.RAW",
]);

/** Sounds, by stem: `SOUND\<stem>.OGG`, `.MP3` or `.WAV` (src/worker/sound-file.js). */
export const REQUIRED_SOUNDS = Object.freeze([
  // Menus and results.
  "MOUSEON", "CONOPTUP", "STARTOFF", "GOOFF", "TRACK", "SLIDERUP", "SLIDERDN", "CROWD",
  // Music: the menus' and the tracks' song slots (gen/music.mjs).
  "SPLASH", "OMSONG1", "OMSONG2", "OMSONG3", "OMSONG4",
  // The stand-ins for MTM2's own songs (src/worker/sound-file.js SONG_STAND_INS).
  "OMBREAK", "OMFARM", "OMSURF", "OMVOODOO", "OMSCRAP", "OMAZTEC", "OMGRAVEX",
  // Engines, drivetrain, contact.
  "STARTIDL", "M1-2-M2", "ACCEL3B", "2NDGEAR", "3RDGEAR", "SUSPEN1", "SUSPEN3", "SUSPEN5", "SUSPEN6",
  "SPLASH1", "WTR-ABV1", "BRIDGE1",
  // Skids and spins.
  "SKID-C2", "SKID-D1", "SKID-D2", "SKID-G1", "SKID-G2", "SKID-G3", "SNWSKID5", "SNWSKID6", "SNWSKID7",
  "SPINICE", "SPINROC1", "SPINROC2", "SPINROC3",
  // Horns, recovery, moving vehicles.
  "HORN1", "HORN-A", "HORN-F", "YEEHAW", "HUEY", "BLIMP2", "TR-HORN", "TR-HORN2",
  // Weather and events.
  "RAIN4", "THUNDR3B", "THUNDR5", "THUNDR6B", "THUNDR9B", "BUZZER3", "BUZZ3", "SHUTTER",
  // Default object hits.
  "HITPOST1", "BARRICAD", "PYLON", "CRASH1", "STRIKE1",
]);

/*
  Not listed: ART\METALCR2.ACT. The shared palette MTM2's art is drawn in stays the one OpenPhotex bundles
  (texture/bundled-palettes.js), so community trucks and tracks keep their colours; the free pack's own art carries
  its own palettes and needs it nowhere.
*/

/** Names the code reads that the free pack need not answer. */
export const OPTIONAL = Object.freeze({
  files: Object.freeze([
    // Lower resolutions, tried only when the 480-line art is missing.
    ...artPair(["DATA400", "DATA200", "KOTH400", "KOTH200"]), "DATA\\POWERBIG.400", "DATA\\POWERBIG.200",
    // The flat dashboard: without it the finder draws alone (the pack's cockpit is fila's 3D one).
    "DATA\\POWERBIG.480",
    // The pterodactyl recovery: the helicopter stands in when it is absent.
    "MODELS\\TERYL.BIN",
    // The shared palette, bundled by OpenPhotex.
    "ART\\METALCR2.ACT",
    // The race fonts: without the sheets the game draws its text in OpenMTM2's own font, Russo One
    // (src/render/bitmap-text.js), sharp at any size, so the free pack ships none.
    "ART\\FNT1_480.RAW", "ART\\FNT2_480.RAW", "ART\\FNTO_480.RAW",
  ]),
  sounds: Object.freeze([
    // Retail never had it (STANDALONE_ASSETS.md).
    "CORNROC1",
    // The pterodactyl's calls, with the pterodactyl.
    "TERADCY1", "TERADCY2",
  ]),
  /**
   * Path patterns: the classic skin's screens (the free pack runs the modern skin), Community Patch 3's optional
   * normal, occlusion and mask maps, and the MTM1 options.
   */
  patterns: Object.freeze([/^UI\\/, /_(N|AO|MASK|WMSK)\.(PNG|TGA)$/, /^MASKART\\/,
    // Community Patch 4's surface files and a track's version record, looked for beside every model and track (a
    // version 6 track without its .TXV is reported by the track build itself).
    /\.SRF$/, /^DATA\\[^\\]+\.TXV$/,
    // Community Patch 4's vegetation, waterfalls and lakes, looked for beside every track.
    /^WORLD\\[^\\]+\.(VEG|WFL|WTR)$/,
    // Community Patch 3's tire per corner, looked for before the left and right pair.
    /^MODELS\\[^\\]+16(FL|FR|RL|RR)\.BIN$/, /^MODELS\\REX\.BIN$/, /^ART\\(ALIENSKY|EARTHSKY)\./, /\.KLP$/,
    /^SOUND\\(CORN(CEM|DIR|ICE)|SPIN(CEM|DIR|ICE)|SKID(CEM|DIR))\d\./,
    // The announcer's name clips for the pack's trucks (TRK "Wave File"): the pack ships no announcer, so none.
    new RegExp(`^SOUND\\\\(${PACK_TRUCKS.join("|")})[FUD]\\.`)]),
});

/** Whether `name` (any case, either slash) is one the free pack need not hold. */
export function isOptional(name) {
  const path = String(name).replace(/\//g, "\\").toUpperCase();
  return OPTIONAL.files.includes(path) || OPTIONAL.patterns.some((re) => re.test(path))
    || OPTIONAL.sounds.some((s) => path.startsWith(`SOUND\\${s}.`));
}
