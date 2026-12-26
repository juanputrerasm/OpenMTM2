/*
  The tracks and trucks an install offers.

  Like the game's CRace::init (MONSTER_EXE_ANALYSIS.md section 3), every `.SIT` (and `.SI2`, `.SI3`) and every
  `.TRK` in the mounted PODs is content: there is no registry. The game hides WAR.SIT
  "Torture Pit" (unlocked on Sidewinder Canyon) and GRAVEY.SIT "The Graveyard"
  (showHiddenTrack), and CHUCK.TRK (the CHUCK cheat) when an add-on POD supplies it: the
  retail PODs contain no CHUCK.TRK.

  Pure: it reads through a VFS (see vfs.js) and returns plain data.
*/
import { evoDriverHead } from "../game/evo-hood.js";
import { isEvoSit, parseEvoSit } from "../vendor/openphotex/evo/sit.js";
import { parseEvoLte } from "../vendor/openphotex/evo/lte.js";
import { isMtm2V6Situation, parseMtmSit } from "../vendor/openphotex/mtm/sit.js";
import { parseTruckManifest } from "../vendor/openphotex/truck/manifest.js";
import { podPathTitle } from "../vendor/openphotex/pod/paths.js";
import { parseTxvAsEngine, readTxvInfo } from "../vendor/openphotex/mtm/txv.js";
import { courseLengthFt } from "./cpr-road.js";
import { FOREIGN_TRUCK_GAMES, foreignTruckId } from "./foreign-truck-build.js";
import { mtm1TruckId } from "./truck-build.js";
import { isTr2File, trkTwin } from "../shared/truck-files.js";
import { drivableTvLevel } from "./tv-track-build.js";
import { keyTracks } from "../shared/track-files.js";

/**
 * CART Precision Racing's track types by the SIT's code (its own enum: 4 Road, 5 Speedway, 6 Short oval, 7 Street).
 * All of them run under the Circuit rules; the Races screen shows the name with the game, "Oval (CPR)".
 */
export const CPR_TRACK_TYPES = Object.freeze({ 4: "Road", 5: "Oval", 6: "Short Oval", 7: "Street" });

/** 4x4 Evolution's track types by the SIT's code: 2 Circuit, 3 Rally, 6 Mission (OpenPhotex `evoTrackTypeName`). */
export const EVO_TRACK_TYPES = Object.freeze({ 2: ["Circuit", "circuit"], 3: ["Rally", "rally"], 6: ["Mission", null] });

/**
 * The 4x4 Evolution 1 and 2 tracks among the mounted archives, each looked up as a track of its own game. A track
 * without checkpoints (the missions) can only be driven in free roam (`freeRoamOnly`); how the game plays a mission
 * is not known. Evo 1's Lite tracks (`.LTE`, docs/EVO2_EXE_ANALYSIS.md 5b) are listed too, with the world they
 * borrow from (`liteBase`).
 */
async function evoTracks(vfs, problems) {
  const tracks = [];
  for (const game of ["EVO1", "EVO2"]) {
    const view = vfs.scoped?.(game);
    if (!view) continue;
    const scripts = [...view.list(".SIT"), ...(game === "EVO1" ? view.list(".LTE") : [])];
    for (const { path, mount, entry } of scripts) {
      if (mount.family !== game) continue;
      // A Lite track is a file added in the POD manager (worker/addon-store.js `liteArchive`), not a .LTE inside a POD.
      if (/\.LTE$/i.test(path) && mount.archive.format !== "lte") continue;
      try {
        const lite = /\.LTE$/i.test(path) ? parseEvoLte(await mount.readEntry(entry), podPathTitle(path)) : null;
        const bytes = lite ? lite.sitBytes : await mount.readEntry(entry);
        if (!isEvoSit(bytes)) continue;
        const file = podPathTitle(path);
        const sit = parseEvoSit(bytes, file);
        const [type, mode] = EVO_TRACK_TYPES[sit.raceType] ?? [`Type ${sit.raceType}`, null];
        const checkpoints = sit.boxes.filter((b) => b.sourceClass === "CCheckpoint" || b.boxType === 6).length;
        const raceType = mode ?? "circuit";
        tracks.push({
          path, pod: mount.name, file, name: sit.trackName || file, locale: "", author: sit.author?.trim() || null, checkpoints,
          game, scope: game, typeLabel: lite ? `${type}, Lite (${game})` : `${type} (${game})`, freeRoamOnly: !mode || checkpoints === 0, liteBase: lite?.baseWorld ?? null,
          typeCode: sit.raceType, raceType, weatherMask: sit.weatherMask, trackLength: sit.trackLength || null,
          defaultLaps: defaultLaps(raceType, sit.trackLength || undefined), ambientSound: sit.ambientSound, level: sit.lvlName, hidden: false,
        });
      } catch (err) {
        problems.push(`${path}: ${err.message}`);
      }
    }
  }
  return tracks;
}

/** The games whose levels are listed as places to drive or fly about in, and how each is titled. */
export const TV_LEVEL_GAMES = Object.freeze({ TV: "TV/F3", HB: "HB" });

/**
 * The Terminal Velocity, Fury3 and Hellbender levels among the mounted archives (worker/tv-track-build.js): the
 * surface levels, each named by its `LEVELS\<level>.LVL`. They have no race: free roam and fly-by only, and no
 * tournament takes them (`freeRoamOnly`, `noTournament`). A Terminal Velocity level and a Fury3 one cannot be told
 * apart by their files, so both are "TV/F3".
 */
async function tvLevels(vfs, problems) {
  const tracks = [];
  for (const [game, label] of Object.entries(TV_LEVEL_GAMES)) {
    const view = vfs.scoped?.(game);
    if (!view) continue;
    const seen = new Set();
    for (const { path, mount, entry } of view.list(".LVL")) {
      const file = podPathTitle(path).toUpperCase();
      if (mount.family !== game || seen.has(file) || !/^LEVELS[\\/]/i.test(path)) continue;
      seen.add(file);
      try {
        const lvl = drivableTvLevel(await mount.readEntry(entry));
        if (!lvl || (lvl.origin === "HB") !== (game === "HB")) continue;
        tracks.push({
          path, pod: mount.name, file, name: lvl.displayName || file.replace(/\.LVL$/, ""), locale: "",
          game, scope: game, typeLabel: `Level (${label})`, freeRoamOnly: true, noTournament: true,
          typeCode: 0, raceType: "freeroam", weatherMask: null, trackLength: null, defaultLaps: 1, ambientSound: null, level: file, hidden: false,
        });
      } catch (err) {
        problems.push(`${path}: ${err.message}`);
      }
    }
  }
  return tracks;
}

/** The CPR tracks among the mounted archives, looked up as a CPR track sees them (worker/vfs.js). */
async function cprTracks(vfs, problems) {
  const cpr = vfs.scoped?.("CPR");
  if (!cpr) return [];
  const tracks = [];
  for (const { path, mount, entry } of cpr.list(".SIT")) {
    if (mount.family !== "CPR") continue;
    try {
      const file = podPathTitle(path);
      const sit = parseMtmSit(await mount.readEntry(entry), file);
      if (sit.origin !== "CPR") continue;
      if (sit.lvlName && !cpr.find(`LEVELS\\${podPathTitle(sit.lvlName)}`)) { problems.push(`${path}: its level ${sit.lvlName} is missing`); continue; }
      const type = CPR_TRACK_TYPES[sit.trackTypeCode] ?? "Track";
      // The lap as the first racing line runs it (the SIT has no length; the road layer's is read with the track).
      const trackLength = courseLengthFt(sit.primaryCourse?.segments) || null;
      tracks.push({
        path, pod: mount.name, file, name: sit.trackName || file, locale: sit.localeName,
        game: "CPR", scope: "CPR", typeLabel: `${type} (CPR)`,
        // The SIT's own picture and icon, where it names them.
        logoBmp: bmpStem(sit.logoBmp), mapBmp: bmpStem(sit.mapBmp),
        // No weather mask in a CPR SIT: every MTM2 weather is offered.
        typeCode: sit.trackTypeCode, raceType: "circuit", weatherMask: null, trackLength,
        defaultLaps: defaultLaps("circuit", trackLength ?? undefined), ambientSound: null, level: sit.lvlName, hidden: false,
      });
    } catch (err) {
      problems.push(`${path}: ${err.message}`);
    }
  }
  return tracks;
}

/**
 * A header's bitmap name as the UI archive is asked for it: no folder, no extension, upper case; null when it is no plain
 * name. A name given as the HD file (`.PNG`, `.TGA`) has the same stem: the picture is looked for by it (worker/track-picture.js).
 */
export function bmpStem(name) {
  const stem = String(name ?? "").replace(/^.*[\\/]/, "").replace(/\.(bmp|png|tga)$/i, "").toUpperCase();
  return /^[A-Z0-9_-]+$/.test(stem) ? stem : null;
}

/**
 * The vehicles of the other games among the mounted archives (worker/foreign-truck-build.js): CPR's cars and the 4x4
 * Evolution trucks, after MTM's own, each named `<GAME>:<file>` and titled with its game, "Davis/Salles (CPR)".
 */
async function foreignTrucks(vfs, problems) {
  const trucks = [];
  for (const [game, { folder, extension, kind }] of Object.entries(FOREIGN_TRUCK_GAMES)) {
    const view = vfs.scoped?.(game);
    if (!view) continue;
    const seen = new Set();
    for (const { path, mount, entry } of view.list(extension)) {
      if (mount.family !== game || !path.toUpperCase().replace(/\//g, "\\").startsWith(`${folder}\\`)) continue;
      const file = podPathTitle(path).toUpperCase();
      if (seen.has(file)) continue;
      seen.add(file);
      try {
        const parsed = parseTruckManifest(await mount.readEntry(entry), file);
        if (parsed.kind !== kind) continue;
        const specs = parsed.manifest.specs ?? {};
        trucks.push({
          path, pod: mount.name, file: foreignTruckId(game, file), name: `${parsed.manifest.truckName || file} (${game})`,
          game, scope: game, dialect: game, waves: [], hidden: false,
          // The driver's head, for the Hood view (game/evo-hood.js).
          ...(game === "EVO1" || game === "EVO2" ? { driverHead: evoDriverHead(specs) } : {}),
          variant: {
            base: parsed.manifest.truckName || file, file,
            quickClass: Number(specs.truckQuickClass) || 0, parts: parsed.manifest.stockParts?.length ?? 0,
            displacement: Number(specs["eng.displacement"]) || 0,
          },
        });
      } catch (err) {
        problems.push(`${path}: ${err.message}`);
      }
    }
  }
  const labels = trucks.map((truck) => variantLabels(trucks.filter((t) => t.game === truck.game && t.variant.base === truck.variant.base).map((t) => t.variant)).get(truck.variant.file));
  trucks.forEach((truck, i) => { truck.name = `${labels[i]} (${truck.game})`; delete truck.variant; });
  return trucks;
}

/**
 * Names for vehicles that share one (4x4 Evolution 2's TRUCK.POD lists most trucks three times): each `{ base, file,
 * quickClass, parts, displacement }` by file. A version with stock parts fitted (`stockPartList`) is its class, "Class 2"
 * or "Class 3" (`truckQuickClass`), the bare one keeps the name; versions still alike are told apart by the engine
 * ("2.4L"), then by file.
 */
export function variantLabels(variants) {
  const out = new Map();
  if (variants.length < 2) { for (const v of variants) out.set(v.file, v.base); return out; }
  const named = variants.map((v) => ({ v, label: v.parts > 0 && v.quickClass > 1 ? `${v.base} Class ${v.quickClass}` : v.base }));
  // Each step names the versions of a group still alike, when it tells them apart.
  for (const step of [(v) => (v.displacement ? `${v.displacement.toFixed(1)}L` : null), (v) => v.file]) {
    const groups = new Map();
    for (const n of named) groups.set(n.label, [...(groups.get(n.label) ?? []), n]);
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const extras = group.map((n) => step(n.v));
      if (extras.some((e) => !e) || new Set(extras).size < 2) continue;
      group.forEach((n, i) => { n.label = `${n.label} ${extras[i]}`; });
    }
  }
  for (const n of named) out.set(n.v.file, n.label);
  return out;
}

/**
 * MTM1 trucks that an MTM2 truck of the same file name shadows (worker/truck-build.js `mtm1TruckId`), each listed as
 * `MTM1:<file>`, "Bigfoot (MTM1)", marked `apart`: the catalogue offers them only with "Keep MTM1 trucks apart" on.
 */
async function mtm1ApartTrucks(vfs, problems) {
  const trucks = [];
  const seen = new Set();
  // By each manifest's own dialect, not the archive's game: an MTM1 TRUCK.POD may be mounted with the MTM2 install's
  // own archives (listed in its POD.INI), which are all taken for MTM2's.
  for (const mount of vfs.allMounts ?? vfs.mounts) {
    if (!["MTM", ""].includes(mount.family ?? "MTM")) continue;
    for (const entry of mount.archive.entries) {
      const path = entry.normalizedName;
      if (!/^TRUCK[\\/][^\\/]+\.TRK$/.test(path)) continue;
      const file = podPathTitle(path).toUpperCase();
      if (seen.has(file) || vfs.find(path)?.mount === mount) continue;
      seen.add(file);
      try {
        const parsed = parseTruckManifest(await mount.readEntry(entry), file);
        if (parsed.kind !== "mtm" || parsed.manifest.dialect !== "MTM1") continue;
        trucks.push({
          path, pod: mount.name, file: mtm1TruckId(file), name: `${parsed.manifest.truckName || file} (MTM1)`,
          dialect: "MTM1", game: "MTM1", apart: true, waves: parsed.manifest.waveFiles ?? [], hidden: HIDDEN_TRUCKS.includes(file),
        });
      } catch (err) {
        problems.push(`${path}: ${err.message}`);
      }
    }
  }
  return trucks;
}

/** A .TXV's keys and values in the file's order, each key once: of a key written twice the last line counts, as the engine reads it. */
export function txvPairs(lines) {
  const pairs = new Map();
  for (const line of lines) {
    if (!("key" in line)) continue;
    pairs.set(line.key.toLowerCase(), [line.key, String(line.value ?? "")]);
  }
  return [...pairs.values()];
}

export const HIDDEN_TRACKS = Object.freeze(["WAR.SIT", "GRAVEY.SIT"]);
export const HIDDEN_TRUCKS = Object.freeze(["CHUCK.TRK"]);

/**
 * Race types by the SIT's track type code (MONSTER_EXE_ANALYSIS.md section 6). Type 0 is the engine's free roam: no
 * course is followed and no checkpoint is tested (MTM1_MONSTER_EXE_ANALYSIS.md 2.6; MTM1's HILLCLIM.SIT is one).
 */
export const RACE_TYPES = Object.freeze({ 0: "freeroam", 1: "drag", 2: "circuit", 3: "rally", 4: "summit" });

/**
 * A track's default lap count (MONSTER_EXE_ANALYSIS.md 3, "Default lap count"): for a Circuit
 * `trunc(15000 / length + 1)` with a 6000 ft length when the SIT has none; 5 for a Summit Rumble
 * (minutes); 1 otherwise.
 */
export function defaultLaps(raceType, trackLength) {
  if (raceType === "circuit") return Math.trunc(15000 / (trackLength ?? 6000) + 1);
  return raceType === "summit" ? 5 : 1;
}

/**
 * @param {ReturnType<import("./vfs.js").createVfs>} vfs
 * @returns {Promise<{ tracks: object[], trucks: object[], problems: string[] }>}
 */
/**
 * `read(item)` for every item, started now, at most `width` at a time: each archive read waits on the disk, not on the
 * one before it. The promises come back in the items' order; one that fails is reported where it is awaited.
 */
export function readAhead(items, read, width = 32) {
  let active = 0;
  const waiting = [];
  const run = async (item) => {
    if (active < width) active++;
    else await new Promise((resolve) => waiting.push(resolve));
    try {
      return await read(item);
    } finally {
      // The slot goes straight to the next read in line, or is given back.
      const next = waiting.shift();
      if (next) next(); else active--;
    }
  };
  return items.map((item) => {
    const promise = run(item);
    promise.catch(() => {});
    return promise;
  });
}

export async function buildCatalog(vfs) {
  const problems = [];
  const tracks = [];
  // Community Patch 4 2.0.52.4 (docs/CP4_ENGINE_UPDATES.md 1): one pass over the archives in POD.INI's order, each
  // archive's `.SIT`, `.SI2` and `.SI3` as they come, and no merging by stem: `FOO.SIT`, `FOO.SI2` and `FOO.SI3` are
  // three tracks, each known by its file name with the extension. Every track is listed (CP4's executable lists 2,048).
  const order = (hit) => (vfs.allMounts ?? vfs.mounts).indexOf(hit.mount);
  const picked = vfs.list([".SIT", ".SI2", ".SI3"])
    .map((hit, index) => ({ hit, index })).sort((a, b) => order(a.hit) - order(b.hit) || a.index - b.index).map(({ hit }) => hit);
  // Other games' tracks are listed apart (CPR below; 4x4 Evolution with docs/CHANGELOG.md F4).
  const mtmSits = picked.filter((hit) => (hit.mount.family ?? "MTM") === "MTM");
  const sitReads = readAhead(mtmSits, (hit) => hit.mount.readEntry(hit.entry));
  for (const [i, { path, mount }] of mtmSits.entries()) {
    try {
      const sit = parseMtmSit(await sitReads[i], podPathTitle(path));
      // MTM2 tracks, and the MTM1 ones a Community Patch 3 install carries (its GAME.POD): the game loads both (level type 4).
      if (sit.origin !== "MTM2" && sit.origin !== "MTM1") continue;
      // A situation without its level cannot be driven (MTM1's HILLCLIM.SIT ships with no HILLCLIM.LVL).
      if (sit.lvlName && !vfs.find(`LEVELS\\${podPathTitle(sit.lvlName)}`)) { problems.push(`${path}: its level ${sit.lvlName} is missing`); continue; }
      const file = podPathTitle(path);
      // The UI bitmaps a .TXV declares (uiSmall, uiLarge, logo), used as given; the menu reads it by the situation's stem.
      const txvPath = `DATA\\${file.replace(/\.[^.]*$/, "")}.TXV`;
      const txvLines = vfs.find?.(txvPath) ? parseTxvAsEngine(await vfs.read(txvPath)) : null;
      const txv = txvLines ? readTxvInfo(txvLines) : null;
      tracks.push({
        path,
        pod: mount.name,
        file,
        name: sit.trackName || file,
        locale: sit.localeName,
        /** "MTM2" or "MTM1" (OpenPhotex `detectSitOrigin`, JSTrackViewer's rule: what the SIT's own lines say). */
        game: sit.origin,
        typeCode: sit.trackTypeCode,
        raceType: RACE_TYPES[sit.trackTypeCode] ?? "unsupported",
        /** A type 0 track has no race on it: it is driven in free roam and nothing else. */
        freeRoamOnly: sit.trackTypeCode === 0,
        /**
         * The SIT header's own picture, overhead map and description (MTM1's setup screens and zoom map,
         * MTM1_MONSTER_EXE_ANALYSIS.md 2.10): `UI\<logo>.BMP`, `UI\<map>.BMP` and `WORLD\<description>`, or null.
         */
        logoBmp: bmpStem(txv?.logo ?? sit.logoBmp), mapBmp: bmpStem(sit.mapBmp), descriptionTxt: sit.descriptionTxt ?? null,
        /** The .TXV's declared UI art (CP4_ENGINE_UPDATES.md 2), stems, or null to derive them as legacy tracks do. */
        uiSmall: bmpStem(txv?.uiSmall), uiLarge: bmpStem(txv?.uiLarge),
        /** The .TXV's raceRules (drag, parallel or race): the track's rules are in WORLD\<level>.CPX. */
        raceRules: txv?.raceRules ?? null,
        /** Every key the .TXV holds, `[key, value]` in its order, for the track's details (ui/track-details.js). */
        txv: txvPairs(txvLines ?? []),
        /** A drag strip's par time, seconds (the fly-by line as a number), or null. */
        dragParTime: sit.dragParTime ?? null,
        /** The engine's hidden hard-track switch (the fly-by line reads `Sonic`), and the main course's checkpoints. */
        sonic: !!sit.sonicTrack, checkpoints: sit.boxes.filter((box) => box.type === 6).length,
        weatherMask: sit.weatherMask,
        trackLength: sit.trackLength,
        defaultLaps: defaultLaps(RACE_TYPES[sit.trackTypeCode], sit.trackLength),
        ambientSound: sit.ambientSound,
        level: sit.lvlName,
        hidden: HIDDEN_TRACKS.includes(file),
        /** A track format version 6 track (`WORLD\<stem>.SI3`): its .TXV is checked when it is loaded. */
        ...(isMtm2V6Situation(path) ? { formatVersion: 6 } : {}),
      });
    } catch (err) {
      problems.push(`${path}: ${err.message}`);
    }
  }
  // The other games' lists are made at once, and kept in this order.
  const [cpr, evo, tv] = await Promise.all([cprTracks(vfs, problems), evoTracks(vfs, problems), tvLevels(vfs, problems)]);
  tracks.push(...cpr, ...evo, ...tv);
  keyTracks(tracks);
  const trucks = [];
  // A CPR `.TRK` is a track's road layer and an Evo one another manifest: neither is an MTM truck. An archive whose
  // game is not known ("") may be an add-on truck's: its manifest says below whether it is one.
  // Of a `.TR2` (a destructible truck, docs/DESTRUCTIBLE_TRUCKS.md) and a `.TRK` of one name, only the `.TR2` is listed.
  const manifests = vfs.list([".TRK", ".TR2"]).filter(({ mount }) => ["MTM", ""].includes(mount.family ?? "MTM"));
  const manifestReads = readAhead(manifests, ({ path }) => vfs.read(path));
  for (const [i, { path, mount }] of manifests.entries()) {
    try {
      const parsed = parseTruckManifest(await manifestReads[i], podPathTitle(path));
      if (parsed.kind !== "mtm") continue;
      const file = podPathTitle(path);
      trucks.push({
        path,
        pod: mount.name,
        file,
        name: parsed.manifest.truckName || file,
        dialect: parsed.manifest.dialect,
        /** The truck's three name clips (the .TRK "Wave File" names), for the announcer. */
        waves: parsed.manifest.waveFiles ?? [],
        hidden: HIDDEN_TRUCKS.includes(trkTwin(file)),
      });
    } catch (err) {
      problems.push(`${path}: ${err.message}`);
    }
  }
  // Those that read, so a `.TR2` that does not leaves its `.TRK` listed. `twin`: a `.TRK` is beside it, for a game that
  // knows no parts.
  const byPath = new Map(trucks.map((truck) => [truck.path, truck]));
  for (const truck of [...trucks]) {
    const twin = isTr2File(truck.path) && byPath.get(trkTwin(truck.path));
    if (!twin) continue;
    truck.twin = true;
    trucks.splice(trucks.indexOf(twin), 1);
  }
  const [apart, foreign] = await Promise.all([mtm1ApartTrucks(vfs, problems), foreignTrucks(vfs, problems)]);
  trucks.push(...apart, ...foreign);
  return { tracks, trucks, problems };
}
