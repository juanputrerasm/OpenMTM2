/*
  A truck's models for drawing (MONSTER_EXE_ANALYSIS.md section 3, 0x4bfa10).

  TRUCK\<name>.TRK names the parts: the body MODELS\<truckModelBaseName>.BIN, the tires
  MODELS\<tireModelBaseName>16L.BIN and 16R.BIN (the full-detail left and right tires; 10 and 08
  are the lower levels of detail; an MTM1 TRK names one whole model, MODELS\<tireModelName>, for every
  corner), and the axle model. The four wheel anchors are the TRK's
  `static_bpos` values in body feet (FR, FL, RR, RL); a tire model is drawn with its origin there.

  A destructible truck, TRUCK\<name>.TR2 (docs/DESTRUCTIBLE_TRUCKS.md), is a TRK whose body is a frame, with up to 16
  parts of its own models that can come off (`destructible`); it may also fly flags (`flags`) and name engine sounds of its
  own (`engineSounds`).
*/
import { MTM_WHEEL_KEYS } from "../vendor/openphotex/truck/mtm-trk.js";
import { normalizePodPath, podPathTitle } from "../vendor/openphotex/pod/paths.js";
import { parseTruckManifest } from "../vendor/openphotex/truck/manifest.js";
import { MTM_NO_SOUND, mtmPartPivot, mtmPartZones } from "../vendor/openphotex/truck/tr2.js";
import { trkTwin, truckFileName } from "../shared/truck-files.js";
import { decodeModel } from "./models.js";
import { findSound, soundStem } from "./sound-file.js";
import { artStem, loadAoMap, loadArtTexture, loadNormalMap } from "./art-texture.js";
import { buildForeignTruckRender, parseForeignTruckId } from "./foreign-truck-build.js";
import { createPaletteResolver } from "./palette-resolver.js";

/*
  Monster Truck Madness 1's trucks share their file names with MTM2's (BIGFOOT.TRK, BIGFOOT.BIN), and a name goes to the
  first archive mounted, MTM2's. With "Keep MTM1 trucks apart" (Options, Advanced) an MTM1 truck that MTM2 shadows is
  listed again as `MTM1:<file>`, and built from MTM1's archives first: its own manifest, body, tires, art and palettes.
  No file is renamed; only the lookup order changes for that truck.
*/
/** `MTM1:<file>` for an MTM1 truck kept apart. */
export const mtm1TruckId = (file) => `MTM1:${podPathTitle(file).toUpperCase()}`;
/** The file of an `MTM1:<file>` id, or null. */
export function parseMtm1TruckId(id) {
  const match = /^MTM1:(.+)$/i.exec(String(id ?? ""));
  return match ? podPathTitle(match[1]).toUpperCase() : null;
}

/** The first mounted archive whose `TRUCK\<file>` is an MTM1 manifest, or null. */
export async function mtm1Home(vfs, file) {
  const path = normalizePodPath(`TRUCK\\${file}`);
  for (const mount of vfs.allMounts ?? vfs.mounts ?? []) {
    const entry = mount.archive.entries.find((e) => e.normalizedName === path);
    if (!entry) continue;
    try {
      const parsed = parseTruckManifest(await mount.readEntry(entry), file);
      if (parsed.kind === "mtm" && parsed.manifest.dialect === "MTM1") return mount;
    } catch { /* not a truck */ }
  }
  return null;
}

async function model(vfs, name) {
  if (!name) return null;
  const title = podPathTitle(name).toUpperCase();
  const file = title.endsWith(".BIN") ? title : `${title}.BIN`;
  const bytes = await vfs.read(`MODELS\\${file}`);
  return bytes ? decodeModel(bytes, file) : null;
}

/**
 * A destructible truck's parts, for drawing (render/truck-object.js) and for the simulation (game/truck-parts.js), in the
 * manifest's order: `{ model, base, box: { min, max }, pivot, hinge: { axis, angle } | null, zones, lights }`, body axes,
 * feet. A part's model is put at its offset here, so it is drawn in the body's own frame and dented by the body's zones.
 * A part without its model has none (`model` null): it is never drawn or lost, and keeps its number for the masks.
 */
async function destructibleParts(vfs, manifest) {
  const models = await Promise.all(manifest.parts.map((part) => model(vfs, part.modelBaseName)));
  const vec = (v) => [v.x, v.y, v.z];
  return manifest.parts.map((part, k) => {
    const decoded = models[k]?.meshes?.length && models[k].bounds ? models[k] : null;
    if (!decoded) return { model: null, base: part.modelBaseName, box: null, pivot: [0, 0, 0], hinge: null, zones: [], lights: [] };
    const { min, max } = decoded.bounds;
    const own = { min: { x: min[0], y: min[1], z: min[2] }, max: { x: max[0], y: max[1], z: max[2] } };
    const offset = vec(part.offset), box = { min: min.map((v, a) => v + offset[a]), max: max.map((v, a) => v + offset[a]) };
    // The scene's z is the game's mirrored.
    const meshes = decoded.meshes.map((mesh) => ({ ...mesh, positions: mesh.positions.map((v, i) => v + (i % 3 === 2 ? -offset[2] : offset[i % 3])) }));
    return {
      // Its own name: two parts may share one model, each at its own place.
      model: { ...decoded, name: `${decoded.name}#${k}`, meshes, bounds: box }, base: part.modelBaseName, box,
      pivot: vec(mtmPartPivot(part, own)), hinge: part.hinge ? { axis: vec(part.hinge.axis), angle: part.hinge.angle } : null,
      zones: mtmPartZones(part, own, manifest.scrapePoints ?? []), lights: part.lights.filter((n) => n < (manifest.lights ?? []).length),
    };
  });
}

/**
 * A `.TR2`'s flags with their pictures (render/truck-flags.js): `{ flags: [{ texture, pos, pole, length, height, part }],
 * flagTextures, missing }`, body axes, feet; `part` is null on the frame. One without its picture or its place is left
 * out and named in `missing`.
 */
async function truckFlags(vfs, manifest, paletteResolver) {
  const flagTextures = {}, missing = [], vec = (v) => [v.x, v.y, v.z];
  const names = [...new Set(manifest.flags.map((f) => artStem(f.textureName)))];
  (await Promise.all(names.map((name) => loadArtTexture(vfs, name, paletteResolver)))).forEach((image, i) => {
    if (image) flagTextures[names[i]] = image;
    else missing.push(`ART\\${names[i]}.RAW`);
  });
  const flags = manifest.flags.map((f) => ({
    texture: artStem(f.textureName), pos: f.pos && vec(f.pos), pole: vec(f.pole), length: f.length, height: f.height,
    part: f.part !== null && f.part < manifest.parts.length ? f.part : null,
  })).filter((f) => {
    if (!f.pos) missing.push(`flagPos (${f.texture})`);
    return f.pos && flagTextures[f.texture];
  });
  return { flags, flagTextures, missing };
}

/**
 * A `.TR2`'s own engine sounds by the stems they are played by (audio/truck-audio.js), null for one it leaves to the
 * game: `{ sounds: { idle, run, throttle, secondGear, thirdGear } | null, missing }`. One without a usable file is left to
 * the game too, and named in `missing`.
 */
async function truckEngineSounds(vfs, manifest) {
  const missing = [];
  const named = Object.entries(manifest.engineSounds).filter(([, name]) => name);
  const found = await Promise.all(named.map(async ([key, name]) => {
    if (name === MTM_NO_SOUND) return [key, name];
    const stem = soundStem(name);
    if (await findSound(vfs, stem)) return [key, stem];
    missing.push(`SOUND\\${stem}.WAV`);
    return [key, null];
  }));
  return { sounds: found.some(([, stem]) => stem) ? { ...manifest.engineSounds, ...Object.fromEntries(found) } : null, missing };
}

/** How many bytes of built trucks are kept for the next build (a preview, a race, a restart). */
const TRUCK_CACHE_BYTES = 128 * 1024 * 1024;
/** Per VFS view: file -> { promise, bytes }, least recently used first. A new set of mounts is a new view. */
const TRUCK_CACHE = new WeakMap();

function bufferBytes(value, seen = new Set()) {
  if (!value || typeof value !== "object") return 0;
  if (ArrayBuffer.isView(value)) {
    if (seen.has(value.buffer)) return 0;
    seen.add(value.buffer);
    return value.buffer.byteLength;
  }
  let sum = 0;
  for (const v of Array.isArray(value) ? value : Object.values(value)) sum += bufferBytes(v, seen);
  return sum;
}

/**
 * `buildTruckRender`, kept: a truck built once for a view of the archives is built from memory the next time, as a
 * copy, since a reply hands its buffers to the page. Its textures do not depend on the track: a model's palette is
 * found before the track's is ever asked for (OpenPhotex `paletteCandidates`, MTM2 and CPR origins).
 */
export async function cachedTruckRender(vfs, trkName, paletteResolver) {
  const key = String(trkName).toUpperCase();
  if (!TRUCK_CACHE.has(vfs)) TRUCK_CACHE.set(vfs, new Map());
  const cache = TRUCK_CACHE.get(vfs);
  let hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
  } else {
    hit = { promise: buildTruckRender(vfs, trkName, paletteResolver), bytes: 0 };
    cache.set(key, hit);
    hit.promise.then((truck) => {
      hit.bytes = bufferBytes(truck);
      let total = 0;
      for (const item of cache.values()) total += item.bytes;
      // The least recently used go first, never the one just built.
      for (const [k, item] of cache) {
        if (total <= TRUCK_CACHE_BYTES || item === hit) break;
        cache.delete(k);
        total -= item.bytes;
      }
    }, () => { if (cache.get(key) === hit) cache.delete(key); });
  }
  const truck = await hit.promise;
  return truck ? structuredClone(truck) : truck;
}

/**
 * The race's trucks, `files`, into `models` by file title, those it holds already left as they are: built at once, and
 * written in the order named.
 */
export async function buildTrucks(models, files, build) {
  const fresh = [...new Set(files.map((f) => podPathTitle(f).toUpperCase()))].filter((file) => !(file in models));
  const built = await Promise.all(fresh.map(build));
  fresh.forEach((file, i) => { models[file] = built[i]; });
}

/** The manifest of truck file `title`; a `.TR2` that is not there or does not load is its `.TRK` twin's, where it has one. */
async function readManifest(vfs, title) {
  const file = truckFileName(title), twin = trkTwin(file);
  const bytes = await vfs.read(`TRUCK\\${file}`);
  const twinManifest = async () => {
    const other = twin === file ? null : await vfs.read(`TRUCK\\${twin}`);
    return other ? parseTruckManifest(other, twin).manifest : null;
  };
  if (!bytes) return twinManifest();
  try {
    return parseTruckManifest(bytes, file).manifest;
  } catch (err) {
    const other = await twinManifest();
    if (!other) throw err;
    console.warn(`${file}: ${err.message} Its ${twin} is used.`);
    return other;
  }
}

/**
 * @param {ReturnType<import("./vfs.js").createVfs>} vfs
 * @param {string} trkName e.g. "bigfoot.trk"
 * @param {ReturnType<import("./palette-resolver.js").createPaletteResolver>} paletteResolver
 */
export async function buildTruckRender(vfs, trkName, paletteResolver) {
  // A CPR car or a 4x4 Evolution truck (`<GAME>:<file>`) is built from its own game's files.
  if (parseForeignTruckId(trkName)) return buildForeignTruckRender(vfs, trkName);
  const mtm1 = parseMtm1TruckId(trkName);
  if (mtm1) {
    // The archive that holds the MTM1 manifest first, then MTM1's other archives, then the rest.
    const home = await mtm1Home(vfs, mtm1);
    let view = vfs.preferGame?.("MTM1") ?? vfs;
    if (home) view = view.preferMount?.(home.name) ?? view;
    const built = await buildTruckRender(view, mtm1, createPaletteResolver(view, "MTM1", null));
    return built ? { ...built, file: mtm1TruckId(mtm1), name: `${built.name} (MTM1)` } : null;
  }
  const title = podPathTitle(trkName).toUpperCase();
  const manifest = await readManifest(vfs, title);
  if (!manifest) return null;
  const tireBase = manifest.tireModelBaseName ?? "";
  // The parts' models, read and decoded at once.
  const partNames = {
    body: manifest.truckModelBaseName,
    tireLeft: `${tireBase}16L`,
    tireRight: `${tireBase}16R`,
    // Community Patch 3 trucks may carry a tire per corner (16FR, 16FL, 16RR, 16RL), used where present (JSTruckViewer).
    tireFR: `${tireBase}16FR`, tireFL: `${tireBase}16FL`,
    tireRR: `${tireBase}16RR`, tireRL: `${tireBase}16RL`,
    axle: manifest.axleModelName,
    driveshaft: "DRVSHAFT",
  };
  const partModels = await Promise.all(Object.values(partNames).map((name) => model(vfs, name)));
  const parts = Object.fromEntries(Object.keys(partNames).map((key, i) => [key, partModels[i]]));
  // Monster Truck Madness 1's TRK names the whole tire model (`tireModelName wheel13.bin`), one for every corner, where
  // MTM2's names a base that takes the level of detail and the side. Its wheels are centred and even, so one serves both.
  if (!parts.tireLeft && !parts.tireRight && !parts.tireFR && tireBase) {
    parts.tireLeft = parts.tireRight = await model(vfs, tireBase);
  }
  // The suspension parts drawn between the axles and the body (game/suspension.js).
  const suspension = manifest.axlebarOffset && manifest.driveshaftPos ? {
    axlebar: manifest.axlebarOffset, driveshaft: manifest.driveshaftPos,
    shockTexture: (manifest.shockTextureName ?? "shock.raw").toUpperCase(), barTexture: (manifest.barTextureName ?? "axlebar.raw").toUpperCase(),
  } : null;
  const anchors = MTM_WHEEL_KEYS.map((key) => {
    const a = manifest.wheelAnchors[key];
    return a ? [a.x, a.y, a.z] : null;
  });

  const destructible = manifest.parts?.length ? await destructibleParts(vfs, manifest) : null;
  const flying = manifest.flags?.length ? await truckFlags(vfs, manifest, paletteResolver) : null;
  const engine = manifest.engineSounds ? await truckEngineSounds(vfs, manifest) : null;

  // Each texture the parts name, the first mesh to name it saying whether it is a cutout, and a mesh's own texture with
  // its normal and occlusion maps; all read at once, then kept in the order they were named.
  const wanted = new Map();
  for (const part of [...Object.values(parts), ...(destructible ?? []).map((p) => p.model)]) {
    for (const mesh of part?.meshes ?? []) {
      for (const frame of (mesh.textureFrames ?? []).slice(1)) {
        if (!wanted.has(frame)) wanted.set(frame, { cutout: mesh.cutout, maps: false });
      }
      const name = mesh.textureName;
      if (name && !wanted.has(name)) wanted.set(name, { cutout: mesh.cutout, maps: true });
    }
  }
  const loads = await Promise.all([...wanted].map(([name, { cutout, maps }]) => Promise.all([
    loadArtTexture(vfs, name, paletteResolver, { cutout }), maps ? loadNormalMap(vfs, name) : null, maps ? loadAoMap(vfs, name) : null,
  ])));
  const textures = {};
  [...wanted.keys()].forEach((name, i) => {
    const [image, normal, ao] = loads[i];
    textures[name] = image;
    if (normal) textures[`${artStem(name)}_N`] = normal;
    if (ao) textures[`${artStem(name)}_AO`] = ao;
  });
  const suspensionArt = suspension ? [suspension.shockTexture, suspension.barTexture] : [];
  const suspensionImages = await Promise.all(suspensionArt.map((name) => loadArtTexture(vfs, name, paletteResolver)));
  suspensionArt.forEach((name, i) => { textures[name] = suspensionImages[i]; });
  // The lamps (game/truck-lights.js): each with its lens bitmap and, when it throws a beam, the cone's texture.
  let lights = (manifest.lights ?? []).map((l) => ({
    type: l.type ?? 0, pos: [l.pos?.x ?? 0, l.pos?.y ?? 0, l.pos?.z ?? 0], radius: l.bitmapRadius ?? 0,
    heading: l.heading ?? 0, pitch: l.pitch ?? 0, spin: l.spinSpeed ?? 0,
    coneLength: l.coneLength ?? 0, coneBase: l.coneBaseRadius ?? 0, coneRim: l.coneRimRadius ?? 0,
    coneTexture: (l.coneTexture ?? "").toUpperCase(), source: (l.sourceBitmap ?? "").toUpperCase(),
    msOn: l.msOn ?? 0, msOff: l.msOff ?? 0,
  }));
  freepackRoofLamps(title, manifest.truckName, lights);
  // An MTM1 manifest has no lamp records: such a truck is given lamps (`mtm1Lamps`), lit with MTM2's lamp art.
  const synthesized = manifest.dialect === "MTM1" && !lights.length && parts.body ? mtm1Lamps(parts.body, manifest.truckName) : [];
  if (synthesized.length) lights = synthesized;
  const lampView = synthesized.length ? (vfs.scoped?.(vfs.family) ?? vfs).preferGame?.("MTM2") ?? vfs : null;
  const lampPalettes = lampView ? createPaletteResolver(lampView, "MTM2", null) : null;
  const lightNames = [...new Set(lights.flatMap((l) => [l.source, l.coneLength > 0 ? l.coneTexture : ""]).filter(Boolean))];
  const lightImages = await Promise.all(lightNames.map((name) => (lampView
    ? loadArtTexture(lampView, name, lampPalettes).then((image) => image ?? generatedMtm1LampArt(name))
    : loadArtTexture(vfs, name, paletteResolver))));
  const lightTextures = Object.fromEntries(lightNames.map((name, i) => [name, lightImages[i]]));
  const scrapePoints = (manifest.scrapePoints ?? []).map((v) => [v.x, v.y, v.z]);
  return { file: title, name: manifest.truckName, parts, anchors, scrapePoints, textures, suspension, lights, lightTextures, ...(destructible ? { destructible } : {}),
    ...(flying?.flags.length ? { flags: flying.flags, flagTextures: flying.flagTextures } : {}), ...(engine?.sounds ? { engineSounds: engine.sounds } : {}),
    missing: [...new Set([...truckMissing(manifest, parts, wanted.keys(), textures, destructible), ...(flying?.missing ?? []), ...(engine?.missing ?? [])])].sort() };
}

/*
  Lamps for an MTM1 truck (OpenMetalCrush PR #25, "Custom Patch"). MTM1's manifests predate the TRK's lamp records, so
  its trucks had none: each is given two headlights and two tail lamps on its own body, a truck with lamps of its own
  left as it is. The places are the PR author's estimates, fitted by hand to the stock MTM1 bodies (and to the MTM1
  pack's renamed copies of them), not anything the game says; another MTM1 body takes places from its size. Each pair is
  put on the body's outermost face at its height, so no lamp hangs in the air.
*/
/**
 * Where a line along the body's length at (`x`, `y`) leaves the body (`body` a decoded model, worker/models.js), game z
 * (the models hold the scene's, mirrored): the outermost face's at the front or the back, a fifth of a foot past it.
 * Null where the line meets no face.
 */
export function lampSurfaceZ(body, x, y, front) {
  let outer = null;
  for (const mesh of body.meshes ?? []) {
    const p = mesh.positions;
    for (let t = 0; t + 9 <= p.length; t += 9) {
      const a0 = p[t], a1 = p[t + 1];
      const b0 = p[t + 3] - a0, b1 = p[t + 4] - a1, c0 = p[t + 6] - a0, c1 = p[t + 7] - a1;
      const det = b0 * c1 - b1 * c0;
      if (!Number.isFinite(det) || Math.abs(det) < 1e-8) continue;
      const dx = x - a0, dy = y - a1;
      const u = (dx * c1 - dy * c0) / det, v = (b0 * dy - b1 * dx) / det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const z = -((1 - u - v) * p[t + 2] + u * p[t + 5] + v * p[t + 8]);
      if (Number.isFinite(z) && (outer === null || (front ? z > outer : z < outer))) outer = z;
    }
  }
  return outer === null ? null : outer + (front ? 0.2 : -0.2);
}

/** The stock MTM1 bodies' lamp places, estimated by hand: headlight x and y, tail lamp x and y, body feet (`mtm1Lamps`). */
const MTM1_LAMP_PLACES = Object.freeze({
  BEARFOOT: [2.35, 1.1, 3, 1.65], RAMPAGE: [2.35, 1.1, 3, 1.65],
  BIGFOOT: [2.3, 1.5, 2.93, 1.65], OVERKILL: [2.3, 1.5, 2.93, 1.65],
  BOOGEY: [2.64, 1.1, 2.9, 1.35],
  CRUSHER: [2.4, 1, 2.82, 1.48],
  GRAVE: [2.48, 1.1, 2.7, 1.25], DIGGER: [2.48, 1.1, 2.7, 1.25],
  MONSTER: [2.45, 1, 2.85, 1.48],
  POWERBIG: [2.5, 1.45, 2.88, 1.6], WILDFOOT: [2.5, 1.45, 2.88, 1.6],
  SAMSON: [2.35, 1, 2.82, 1.48],
  SNAKEBIT: [0.64, 1.18, 2.78, 1.5], SNAKEBITE: [0.64, 1.18, 2.78, 1.5],
});

/**
 * OpenMTM2's free pack gives Iron Verdict's four roof lamps as headlights (type 0), so the Headlights key could not put
 * them out by themselves: they are taken as roof lamps (type 3), where they are, by being over the bonnet, behind the
 * headlights and pointing forward. Another truck's lamps, and one of its own moved elsewhere, stay as the TRK has them.
 */
export function freepackRoofLamps(file, truckName, lights) {
  if (!/^OMIRONVD(\.TRK)?$/.test(file) || String(truckName ?? "").toUpperCase() !== "IRON VERDICT") return;
  for (const l of lights) if (l.type === 0 && l.pos[1] >= 4.5 && Math.abs(l.pos[2]) <= 2 && Math.abs(l.heading) < 0.5 && l.coneLength > 0) l.type = 3;
}

/**
 * MTM1's Monster Patrol has seven small domes on its roof, white, red and blue, in its body's mesh: the lamps in them
 * (type 4, lit by the Headlights key), each where its dome is, turning and throwing a short beam as MTM2's do. The
 * triangles of one colour come in one mesh, and are told apart into domes by where they lie across the roof.
 */
const PATROL_DOMES = Object.freeze([
  ["MONWHT.RAW", "HEADLITE.RAW", "LITEFUZZ.RAW", 6.25], ["MONRED.RAW", "BRAKLITE.RAW", "REDFUZZ.RAW", -6.25],
  ["MONBLUE.RAW", "MTM1-BEACON-BLUE.RAW", "BLUEFUZZ.RAW", 6.25],
]);
export function mtm1PatrolBeacons(body) {
  const lamps = [];
  for (const [texture, source, coneTexture, spin] of PATROL_DOMES) {
    const triangles = [];
    for (const mesh of body.meshes ?? []) {
      if (String(mesh.textureName ?? "").toUpperCase() !== texture) continue;
      const p = mesh.positions;
      for (let i = 0; i + 8 < p.length; i += 9) {
        const corner = (k) => [p[i + k], p[i + 3 + k], p[i + 6 + k]];
        const sides = [corner(0), corner(1), corner(2)];
        if (sides.flat().every(Number.isFinite)) triangles.push({ min: sides.map((v) => Math.min(...v)), max: sides.map((v) => Math.max(...v)) });
      }
    }
    triangles.sort((a, b) => a.min[0] - b.min[0]);
    const domes = [];
    for (const tri of triangles) {
      const dome = domes[domes.length - 1];
      if (!dome || tri.min[0] > dome.max[0] + 0.04) { domes.push(tri); continue; }
      for (let k = 0; k < 3; k++) { dome.min[k] = Math.min(dome.min[k], tri.min[k]); dome.max[k] = Math.max(dome.max[k], tri.max[k]); }
    }
    for (const { min, max } of domes) {
      const across = max[0] - min[0], deep = max[2] - min[2];
      // A lamp's dome, not a panel of the body painted the same.
      if (!(across >= 0.12 && across <= 1.4 && deep >= 0.12 && deep <= 1.4)) continue;
      lamps.push({
        // (The mesh holds the scene's z, a lamp the game's.)
        type: 4, pos: [(min[0] + max[0]) * 0.5, (min[1] + max[1]) * 0.5 + 0.08, -(min[2] + max[2]) * 0.5],
        radius: Math.min(0.8, Math.max(0.45, Math.max(across, deep) * 1.2)), heading: 0, pitch: 0, spin,
        coneLength: 7, coneBase: 0.5, coneRim: 1.4, coneTexture, source, msOn: 0, msOff: 0,
      });
    }
  }
  return lamps;
}

/**
 * An MTM1 truck's lamps, as worker/truck-build.js reads a TRK's (`body` its decoded body model, `truckName` the TRK's
 * name): a pair of headlights throwing a beam and a pair of tail lamps, each pair either side of the body's middle on its
 * outermost face (`lampSurfaceZ`). Grave Digger's headlights are red. A pair whose place meets no face near the body's
 * end is tried at three places from the body's size, and left out if none does. Inside the tail lamps goes a smaller white
 * pair, the reversing lamps, where the body's rear has a face for them. Monster Patrol has its roof's lamps too
 * (`mtm1PatrolBeacons`).
 */
export function mtm1Lamps(body, truckName) {
  const bounds = body?.bounds;
  if (!bounds) return [];
  const span = [0, 1, 2].map((i) => bounds.max[i] - bounds.min[i]);
  if (span.some((d) => !Number.isFinite(d) || d <= 0)) return [];
  let stem = String(body.name ?? "").toUpperCase();
  while (stem.endsWith(".BIN")) stem = stem.slice(0, -4);
  if (stem.startsWith("MTM1")) stem = stem.slice(4);
  const place = MTM1_LAMP_PLACES[stem] ?? null;
  const redHead = stem === "GRAVE" || stem === "DIGGER" || String(truckName ?? "").toUpperCase().includes("GRAVE DIGGER");
  const centreX = (bounds.min[0] + bounds.max[0]) * 0.5;
  const midY = bounds.min[1] + span[1] * 0.55;
  const lights = [];
  for (const front of [true, false]) {
    const guess = place ? (front ? [place[0], place[1]] : [place[2], place[3]]) : [span[0] * (front ? 0.37 : 0.44), midY];
    // A body of another shape: nearby places before none.
    const candidates = [guess, [span[0] * 0.37, midY], [span[0] * 0.3, midY], [span[0] * 0.3, bounds.min[1] + span[1] * 0.47]];
    const end = front ? bounds.max[2] : bounds.min[2];
    let pair = null;
    for (const [dx, y] of candidates) {
      const left = centreX - dx, right = centreX + dx;
      const zl = lampSurfaceZ(body, left, y, front);
      if (zl === null) continue;
      const zr = lampSurfaceZ(body, right, y, front);
      if (zr === null) continue;
      if (Math.abs(zl - end) <= span[2] * 0.25 && Math.abs(zr - end) <= span[2] * 0.25) { pair = [[left, y, zl], [right, y, zr]]; break; }
    }
    if (!pair) continue;
    for (const pos of pair) {
      lights.push({
        type: front ? 0 : 1, pos, radius: front ? 1.15 : 0.87, heading: front ? 0 : Math.PI, pitch: 0, spin: 0,
        coneLength: front ? 75 : 0, coneBase: front ? 0.7 : 0, coneRim: front ? 11 : 0,
        coneTexture: !front ? "" : redHead ? "REDFUZZ.RAW" : "LITEFUZZ.RAW", source: front && !redHead ? "HEADLITE.RAW" : "BRAKLITE.RAW",
        msOn: 0, msOff: 0,
      });
    }
    if (front) continue;
    const out = (pair[1][0] - pair[0][0]) * 0.5, tailY = pair[0][1];
    const reversing = () => {
      for (const share of [0.45, 0.3, 0.6]) {
        for (const y of [tailY, tailY - span[1] * 0.1, tailY + span[1] * 0.1]) {
          const sides = [centreX - out * share, centreX + out * share].map((x) => [x, y, lampSurfaceZ(body, x, y, false)]);
          if (sides.every(([, , z]) => z !== null && Math.abs(z - end) <= span[2] * 0.25)) return sides;
        }
      }
      return [];
    };
    for (const pos of reversing()) {
      lights.push({
        type: 5, pos, radius: 0.55, heading: Math.PI, pitch: 0, spin: 0,
        coneLength: 0, coneBase: 0, coneRim: 0, coneTexture: "", source: "HEADLITE.RAW", msOn: 0, msOff: 0,
      });
    }
  }
  if (stem === "MONSTER" || String(truckName ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "").includes("MONSTERPATROL")) lights.push(...mtm1PatrolBeacons(body));
  return lights;
}

/**
 * A glow for an MTM1 truck's lamp when no mounted archive has MTM2's art for it (`name`): 32 x 32, white, red or blue, a round
 * glow for a lens and an even half for a cone (the beam fades it along its length itself). Black is no light.
 */
export function generatedMtm1LampArt(name) {
  const size = 32;
  const red = name === "BRAKLITE.RAW" || name === "REDFUZZ.RAW";
  const blue = name === "MTM1-BEACON-BLUE.RAW" || name === "BLUEFUZZ.RAW";
  const beam = name.endsWith("FUZZ.RAW");
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = ((x + 0.5) * 2) / size - 1, dy = ((y + 0.5) * 2) / size - 1;
      const fade = beam ? 0.5 : Math.max(0, 1 - Math.hypot(dx, dy)) ** 2;
      const value = Math.min(255, Math.floor(255 * fade));
      rgba.set([blue ? 0 : value, red || blue ? 0 : value, red ? 0 : value, 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, rgba, source: "GENERATED" };
}

/**
 * What a truck names and no mounted archive has (game/truck-missing.js words it): its body, its tires (none of the forms
 * looked for; the full-detail left one is named), a destructible truck's parts, the art its models name. Sorted, each once.
 */
function truckMissing(manifest, parts, artNames, textures, destructible) {
  const modelFile = (name) => {
    const title = podPathTitle(name).toUpperCase();
    return `MODELS\\${title.endsWith(".BIN") ? title : `${title}.BIN`}`;
  };
  const missing = [];
  if (manifest.truckModelBaseName && !parts.body) missing.push(modelFile(manifest.truckModelBaseName));
  const tireBase = manifest.tireModelBaseName ?? "";
  if (tireBase && !Object.keys(parts).some((key) => key.startsWith("tire") && parts[key])) {
    // An MTM1 TRK names the whole model (`wheel13.bin`), MTM2's a base.
    missing.push(modelFile(/\.BIN$/i.test(tireBase) ? tireBase : `${tireBase}16L`));
  }
  for (const part of destructible ?? []) if (!part.model) missing.push(modelFile(part.base));
  for (const name of artNames) if (!textures[name]) missing.push(`ART\\${name}`);
  return [...new Set(missing)].sort();
}
