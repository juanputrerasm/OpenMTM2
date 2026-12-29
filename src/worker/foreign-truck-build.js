/*
  Vehicles of the other Terminal Reality games, in the shape a truck is drawn in (worker/truck-build.js):
  CART Precision Racing's cars (`VEHICLE\<name>.CAR`) and 4x4 Evolution 1 and 2's trucks (`TRUCK\<name>.TRK`).
  OpenPhotex reads the manifests and the models; the assembly follows JSTruckViewer's.

  A vehicle of another game is named `<GAME>:<file>` ("CPR:DAVIS.CAR", "EVO2:CBLS24.TRK"): the two Evolution games
  share file names with each other, so the file alone does not say which is meant. Its files are looked up as its own
  game sees them (worker/vfs.js `scoped`).

  - A CPR car is its body (`MODELS\<name>.CMD`, the high-detail model, or a `.BIN`) and four wheel models, one per
    corner. Of the body's two wing packages the road-course one is drawn. The driver's helmet (`Helmet name`, a `.BIN`
    centred on its own origin) sits in the cockpit at `Helmet pos`, drawn as part of the body (`withHelmet`).
  - An Evolution truck is its body (`MODELS\<name>.SMF`) and its tires as 4x42.exe names them (`<tire base>16L` and
    `16R`, else the next detail down; without them `<tire base>L` and `R`, an `.SMF`, else a `.BIN`). As 4x42.exe does (game/evo-suspension.js), a body's AXLEF and AXLER groups are taken out of it,
    recentred and scaled to their axle's track, and drawn at the axles; a truck with an axle-bar texture (AMT.TRK) has
    the game's bars and shocks too, any other the suspension the game makes from its TRK's `frontSuspType` and the like.
    Its body holds every part it could be sold with (bush guard, winch, snorkel, roll bars, fog lights, skid plates...),
    a group each. As 4x42.exe does (0x5d43f0, 0x5ea8e0) only its own groups are drawn and those of the parts its TRK
    fits, which the parts list names (PARTS\\PARTS.TXT, 4x4 Evolution 2's PARTS.POD, read for both games' trucks): without
    that archive mounted a truck has none of them.

    An Evolution truck's materials and lamps are drawn as 4x42.exe draws them (EVO2_EXE_ANALYSIS.md 6.6,
    `evoTruckMaterials` and `evoLights`): its glass and lenses blended, its bump maps as normal maps, and its TRK's
    lights through the lamps MTM2's trucks use, with the lens groups' glow.

  No cockpit and no crash dents: those are read from MTM2's own files, which these vehicles do not have. A CPR car has
  no lamps.
  The physics is MTM2's (docs/CHANGELOG.md Stage 3.1): the manifest gives the wheel positions and the hull points, the
  wheel models their size (`tire`), and everything else is the monster truck's.
*/
import { CMD_NORMAL_SCALE, CMD_POSITION_SCALE, CMD_UV_SCALE, cmdFaceTriangles, cmdWingPackages, parseCprCmd } from "../vendor/openphotex/cpr/cmd.js";
import { EVO_WHEEL_KEYS } from "../vendor/openphotex/evo/trk.js";
import { MTM_WHEEL_KEYS } from "../vendor/openphotex/truck/mtm-trk.js";
import { evoFittedGroups, evoGroupDrawn, parseEvoParts } from "../vendor/openphotex/evo/parts.js";
import { parseTruckManifest } from "../vendor/openphotex/truck/manifest.js";
import { podPathTitle } from "../vendor/openphotex/pod/paths.js";
import * as evoSim from "../vendor/openphotex/sim/evo/index.js";
import { loadArtTexture } from "./art-texture.js";
import { decodeSmfModel, loadEvoModelTextures, loadEvoTexture } from "./evo-models.js";
import { decodeModel } from "./models.js";
import { AMT_SUSPENSION, EVO_BAR_AXLE_SPAN, evoOwnSuspension } from "../game/evo-suspension.js";
import { inductionOf } from "../game/evo-engine.js";
import { EVO_LAMP_NUDGE, evoLampGroup } from "../game/truck-lights.js";
import { createPaletteResolver } from "./palette-resolver.js";
import { CPR_DEFAULT_SETUP } from "../vendor/openphotex/cpr/garage.js";
import { CPR_CAR } from "../vendor/openphotex/sim/cpr/rules.js";
import { cprAnchorsForSag } from "../shared/cpr-anchors.js";

/** The games whose vehicles are listed beside MTM's trucks, and where each keeps its manifests. */
export const FOREIGN_TRUCK_GAMES = Object.freeze({
  CPR: Object.freeze({ folder: "VEHICLE", extension: ".CAR", kind: "cpr-car" }),
  EVO1: Object.freeze({ folder: "TRUCK", extension: ".TRK", kind: "evo" }),
  EVO2: Object.freeze({ folder: "TRUCK", extension: ".TRK", kind: "evo" }),
});

/** `<GAME>:<file>` for a vehicle of another game. */
export const foreignTruckId = (game, file) => `${game}:${podPathTitle(file).toUpperCase()}`;

/** `{ game, file }` of a `<GAME>:<file>` name, or null for an MTM truck's plain file name. */
export function parseForeignTruckId(id) {
  const match = /^(CPR|EVO1|EVO2):(.+)$/i.exec(String(id ?? ""));
  return match ? { game: match[1].toUpperCase(), file: podPathTitle(match[2]).toUpperCase() } : null;
}

const xyz = (v) => (v ? [v.x, v.y, v.z] : null);
const stemOf = (name) => podPathTitle(name ?? "").toUpperCase().replace(/\.[^.]*$/, "");

/**
 * A CPR `.CMD` body as a model (worker/models.js's shape). The file's numbers are fixed point and its axes x lateral,
 * y up, z forward; like every model here the scene mirrors z. The speedway wing package is left out.
 */
export function decodeCmdModel(text, name) {
  const cmd = parseCprCmd(text, name);
  const textureName = (cmd.textureName ?? "").toUpperCase();
  const speedway = new Set(cmdWingPackages(cmd.parts.map((part) => part.name))?.speedway ?? []);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const meshes = [];
  for (const part of cmd.parts) {
    if (speedway.has(part.name)) continue;
    const at = (i) => [
      (part.vertices[i * 3] + part.center.x) * CMD_POSITION_SCALE,
      (part.vertices[i * 3 + 1] + part.center.y) * CMD_POSITION_SCALE,
      (part.vertices[i * 3 + 2] + part.center.z + cmd.lowDetailCenterZ) * CMD_POSITION_SCALE,
    ];
    const positions = [], normals = [], uvs = [];
    for (const face of part.faces) {
      const points = face.corners.map((corner) => { const [x, y, z] = at(corner.vertexIndex); return { x, y, z }; });
      for (const triangle of cmdFaceTriangles(points)) {
        for (const k of triangle) {
          const corner = face.corners[k], p = points[k], n = corner.vertexIndex * 3;
          const nx = part.normals[n] * CMD_NORMAL_SCALE, ny = part.normals[n + 1] * CMD_NORMAL_SCALE, nz = part.normals[n + 2] * CMD_NORMAL_SCALE;
          const length = Math.hypot(nx, ny, nz) || 1;
          positions.push(p.x, p.y, -p.z);
          normals.push(nx / length, ny / length, -nz / length);
          uvs.push(corner.u / CMD_UV_SCALE, corner.v / CMD_UV_SCALE);
          [p.x, p.y, p.z].forEach((value, a) => { if (value < lo[a]) lo[a] = value; if (value > hi[a]) hi[a] = value; });
        }
      }
    }
    if (!positions.length) continue;
    meshes.push({
      groupName: part.name, textureName, textureFrames: null, color: textureName ? null : 0x9b9b9b, cutout: false, blended: false,
      emissive: false, material: null, normalStrength: 1, doubleSided: true,
      positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(uvs),
    });
  }
  return { name, meshes, textureNames: textureName ? [textureName] : [], frameNames: null, bounds: meshes.length ? { min: lo, max: hi } : null };
}

/**
 * A tire model's size in feet, `{ radiusFt, widthFt }`: half its height and its extent across, or null when it has no
 * geometry. The simulation rolls the vehicle on tires of this size in place of a monster truck's.
 */
export function tireSize(model) {
  const b = model?.bounds;
  if (!b) return null;
  const radiusFt = Math.max(b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2, widthFt = b.max[0] - b.min[0];
  return radiusFt > 0 && widthFt > 0 ? { radiusFt, widthFt } : null;
}

/**
 * The body's group named `pattern` (AXLEF, AXLER) taken out of it as a model of its own: recentred on its box and scaled
 * alike on every axis to `span` feet across (0x5d3ad0). Null when the body has no such group.
 */
function takeAxle(body, pattern, span, name) {
  const meshes = body.meshes.filter((m) => pattern.test(m.groupName));
  if (!meshes.length || !(span > 0)) return null;
  body.meshes = body.meshes.filter((m) => !meshes.includes(m));
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of meshes) {
    for (let i = 0; i < positions.length; i++) { const a = i % 3; if (positions[i] < lo[a]) lo[a] = positions[i]; if (positions[i] > hi[a]) hi[a] = positions[i]; }
  }
  const centre = lo.map((v, a) => (v + hi[a]) / 2), scale = span / ((hi[0] - lo[0]) || 1);
  const moved = meshes.map((m) => ({ ...m, positions: m.positions.map((v, i) => (v - centre[i % 3]) * scale) }));
  const half = hi.map((v, a) => ((v - lo[a]) / 2) * scale);
  return { name, meshes: moved, textureNames: [...new Set(moved.map((m) => m.textureName).filter(Boolean))], frameNames: null, bounds: { min: half.map((v) => -v), max: half } };
}

/** The parts list (PARTS\\PARTS.TXT) of the view's archives, read once per view; empty without one. */
const partsLists = new WeakMap();
function evoParts(view) {
  if (!partsLists.has(view)) {
    partsLists.set(view, Promise.resolve().then(() => view.read("PARTS\\PARTS.TXT")).then((bytes) => (bytes ? parseEvoParts(bytes) : [])).catch(() => []));
  }
  return partsLists.get(view);
}

async function evoTruck(view, file, game) {
  const bytes = await view.read(`TRUCK\\${file}`);
  if (!bytes) return null;
  const parsed = parseTruckManifest(bytes, file);
  if (parsed.kind !== "evo") return null;
  const manifest = parsed.manifest;
  const smf = async (stem, keep = null) => {
    const data = stem ? await view.read(`MODELS\\${stem}.SMF`) : null;
    return data ? decodeSmfModel(data, `${stem}.SMF`, keep) : null;
  };
  // Its stock parts fitted (a Class 2 or 3 version: docs/EVO2_PHYSICS.md 2.1): figures, lift and tires.
  const stockParts = manifest.stockParts ?? [], partsList = stockParts.length ? await evoParts(view) : [];
  const partGroups = evoFittedGroups(stockParts, partsList);
  const fitted = stockParts.length
    ? evoSim.applyEvoParts(evoSim.evoSpecFromTrk(manifest), stockParts, partsList)
    : { spec: evoSim.evoSpecFromTrk(manifest), liftFt: 0, tireModelBase: null };
  const tireBase = fitted.tireModelBase ?? stemOf(manifest.tireModelBaseName);
  // 4x42.exe's tire names (0x5ef9ac): `<base>16l.smf` and its 12 and 08 levels; without them one model per side for
  // every level, `<base>l.smf` (an add-on's own tire: fordWRC.pod's XLS12L.SMF); without that `<base>l.bin`.
  const tire = async (side) => {
    if (!tireBase) return null;
    for (const stem of [`${tireBase}16${side}`, `${tireBase}12${side}`, `${tireBase}08${side}`, `${tireBase}${side}`]) {
      const model = await smf(stem);
      if (model?.meshes.length) return model;
    }
    const data = await view.read(`MODELS\\${tireBase}${side}.BIN`);
    const model = data ? decodeModel(data, `${tireBase}${side}.BIN`) : null;
    return model?.meshes.length ? model : null;
  };
  const parts = { body: await smf(stemOf(manifest.truckModelBaseName), (group) => evoGroupDrawn(group, partGroups)), tireLeft: await tire("L"), tireRight: await tire("R") };
  if (!parts.body?.meshes.length) return null;
  // A lift kit lowers the wheels' anchors: the body stands higher on them.
  const anchors = EVO_WHEEL_KEYS.map((key) => xyz(manifest.wheelAnchors[key])).map((a) => (a && fitted.liftFt ? [a[0], a[1] - fitted.liftFt, a[2]] : a));
  const tireFt = tireSize(parts.tireLeft ?? parts.tireRight);
  // An axle-bar texture (0x5ed4b0): AMT.TRK's own, or one the manifest names (stock manifests name none).
  const barName = stemOf(manifest.barTextureName) && stemOf(manifest.barTextureName) !== "NULL" ? manifest.barTextureName : null;
  const amt = file === "AMT.TRK";
  const bars = amt ? AMT_SUSPENSION : barName ? {
    shockTexture: stemOf(manifest.shockTextureName) !== "NULL" ? manifest.shockTextureName : null, barTexture: barName,
    axlebar: manifest.axlebarOffset ?? { x: 0, y: 0, z: 0 }, driveshaft: manifest.driveshaftPos ?? { x: 0, y: 0, z: 0 },
  } : null;
  const body = parts.body;
  if (anchors.every(Boolean)) {
    const span = (r, l) => (r[0] - l[0]) * (bars ? EVO_BAR_AXLE_SPAN : 1);
    parts.axleFront = takeAxle(body, /^AXLEFL?$/i, span(anchors[0], anchors[1]), `${body.name}#AXLEF`);
    parts.axleRear = takeAxle(body, /^AXLERL?$/i, span(anchors[2], anchors[3]), `${body.name}#AXLER`);
  }
  const missingArt = new Set();
  const textures = await loadEvoModelTextures(view, parts, missingArt);
  await evoTruckMaterials(view, parts, textures);
  // What it names and no archive has (`missing`): an add-on that uses the stock tires of a game whose archives are not
  // mounted has none, and rolls on MTM2's tires (sim-worker.js `S.TRUCK.tireRadiusFt`).
  const missing = [...missingArt];
  if (tireBase && !parts.tireLeft && !parts.tireRight) missing.push(`MODELS\\${tireBase}16L.SMF`);
  missing.sort();
  const { lights, lightTextures } = await evoLights(view, manifest);
  let evoSuspension = null;
  if (bars && tireFt && anchors[0]) {
    for (const name of [bars.shockTexture, bars.barTexture]) {
      const title = name && podPathTitle(name).toUpperCase();
      if (title && !(title in textures)) { const image = await loadEvoTexture(view, title); if (image) textures[title] = image; }
    }
    // The low-detail body's height (0x5ff4d0); the body as drawn, without its axles, stands in for it.
    let top = -Infinity, bottom = Infinity;
    for (const { positions } of body.meshes) for (let i = 1; i < positions.length; i += 3) { top = Math.max(top, positions[i]); bottom = Math.min(bottom, positions[i]); }
    evoSuspension = {
      shockTexture: bars.shockTexture && podPathTitle(bars.shockTexture).toUpperCase(), barTexture: podPathTitle(bars.barTexture).toUpperCase(),
      axlebar: bars.axlebar, inner: anchors[0][0] - tireFt.widthFt / 2 - 0.5, tall: top - bottom > 7.5,
    };
  } else if (!bars && tireFt && anchors.every(Boolean)) {
    // The game's own suspension in the TRK's shock texture (0x5fdad0): nothing without that texture.
    const title = stemOf(manifest.shockTextureName) && stemOf(manifest.shockTextureName) !== "NULL" ? podPathTitle(manifest.shockTextureName).toUpperCase() : null;
    if (title && !(title in textures)) { const image = await loadEvoTexture(view, title); if (image) textures[title] = image; }
    const b = body.bounds;
    const own = title && textures[title] ? evoOwnSuspension(manifest.specs, anchors, tireFt.widthFt, b && { width: b.max[0] - b.min[0], length: b.max[2] - b.min[2] }) : null;
    if (own) evoSuspension = { shockTexture: title, own };
  }
  return {
    name: manifest.truckName, parts, textures, anchors,
    scrapePoints: (manifest.scrapePoints ?? []).map(xyz),
    tire: tireFt, game, evoSuspension, lights, lightTextures, missing,
    // The vehicle's own figures for the 4x4 Evolution physics (OpenPhotex evoSim; docs/EVO2_PHYSICS.md 2).
    evoSpec: fitted.spec,
    // What the engine counters go by (game/evo-engine.js).
    evoEngine: { redline: fitted.spec.redline, torqueTable: fitted.spec.torqueTable, induction: inductionOf(Number(manifest.specs?.["eng.aspiration"]), stockParts) },
  };
}

/*
  4x42.exe's truck materials (EVO2_EXE_ANALYSIS.md 6.6):
  - a group whose material is transparent is blended by its texture's alpha (`0x5ae3a0`), not cut out: the glass
    is about half see-through and the lenses more;
  - a group's bump texture (`<model>_BUMP.TIF`) is its normal map, under the name the renderer looks one up by
    (`<texture stem>_N`). Its green points down the picture, which is the way V runs here, so it is not flipped
    as Community Patch 3's are (`normalScaleY`);
  - a lamp group (LIGHTHL and the rest) is moved off the body as `0x5d6f50` moves it, and named for its glow;
  - every face is drawn from its front only: the game culls a truck's back faces, as JSTruckViewer does. A body's
    inner lining shares the planes of its outer skin, facing in: CHEVTROPHY.SMF's UNDBODY lines the rear of the
    Chevy TrailBlazer Race SUV (CTTT2.TRK) in the plane of BODY's panels, on black art. Drawn from both sides
    (`loadEvoModelTextures` makes every group of an art with an opacity plane two-sided, for a track's cards) the
    lining's back showed through the skin, and the rear of the truck stood solid black.
*/
export async function evoTruckMaterials(view, parts, textures) {
  for (const model of Object.values(parts)) {
    for (const mesh of model?.meshes ?? []) {
      mesh.doubleSided = false;
      if (mesh.transparent && textures[mesh.textureName]?.hasAlpha) { mesh.blended = true; mesh.cutout = false; }
      if (mesh.bumpTextureName && mesh.textureName) {
        const key = `${stemOf(mesh.textureName)}_N`;
        if (!(key in textures)) {
          const image = await loadEvoTexture(view, mesh.bumpTextureName);
          if (image) textures[key] = image;
        }
        if (textures[key]) mesh.normalScaleY = 1;
      }
    }
  }
  for (const mesh of parts.body?.meshes ?? []) {
    const lamp = evoLampGroup(mesh.groupName);
    if (!lamp) continue;
    mesh.lamp = lamp;
    // In the scene's frame, whose z is the game's mirrored (worker/evo-models.js).
    const [dx, dy, dz] = EVO_LAMP_NUDGE[lamp];
    for (let i = 0; i < mesh.positions.length; i += 3) {
      mesh.positions[i] += dx; mesh.positions[i + 1] += dy; mesh.positions[i + 2] -= dz;
    }
  }
}

/** The TRK's lights in the shape MTM2's lamps take (worker/truck-build.js), with their cones' textures. */
async function evoLights(view, manifest) {
  const named = (name) => {
    const title = name ? podPathTitle(name).toUpperCase() : "";
    return title && !/^NULL(\.|$)/.test(title) ? title : "";
  };
  const lights = (manifest.lights ?? []).map((l) => ({
    type: l.type ?? 0, pos: [l.pos?.x ?? 0, l.pos?.y ?? 0, l.pos?.z ?? 0], radius: l.bitmapRadius ?? 0,
    heading: l.heading ?? 0, pitch: l.pitch ?? 0, spin: l.spinSpeed ?? 0,
    coneLength: l.coneLength ?? 0, coneBase: l.coneBaseRadius ?? 0, coneRim: l.coneRimRadius ?? 0,
    coneTexture: named(l.coneTexture), source: named(l.sourceBitmap), msOn: l.msOn ?? 0, msOff: l.msOff ?? 0,
  }));
  const lightTextures = {};
  for (const name of new Set(lights.flatMap((l) => [l.source, l.coneLength > 0 ? l.coneTexture : ""]).filter(Boolean))) {
    const image = await loadEvoTexture(view, name);
    if (image) lightTextures[name] = image;
  }
  return { lights, lightTextures };
}

async function cprCar(view, file) {
  const bytes = await view.read(`VEHICLE\\${file}`);
  if (!bytes) return null;
  const parsed = parseTruckManifest(bytes, file);
  if (parsed.kind !== "cpr-car") return null;
  const manifest = parsed.manifest;
  const palettes = createPaletteResolver(view, "CPR", null);
  const model = async (name) => {
    const title = podPathTitle(name ?? "").toUpperCase();
    if (!title) return null;
    const data = await view.read(`MODELS\\${title}`);
    if (!data) return null;
    return title.endsWith(".CMD") ? decodeCmdModel(new TextDecoder("windows-1252").decode(data), title) : decodeModel(data, title);
  };
  const wheel = (key) => model(manifest.wheelModelNames?.[key]);
  const parts = {
    body: await model(manifest.truckModelName),
    tireFR: await wheel("faxle.rtire.static_bpos"), tireFL: await wheel("faxle.ltire.static_bpos"),
    tireRR: await wheel("raxle.rtire.static_bpos"), tireRL: await wheel("raxle.ltire.static_bpos"),
  };
  if (!parts.body?.meshes.length) return null;
  // What it names and no archive has (`missing`): its wheels, and below the art its models name.
  const missing = MTM_WHEEL_KEYS.map((key) => podPathTitle(manifest.wheelModelNames?.[key] ?? "").toUpperCase())
    .filter((title) => title && !view.find(`MODELS\\${title}`)).map((title) => `MODELS\\${title}`);
  const helmet = manifest.helmetPosition ? await model(manifest.helmetModelName).catch(() => null) : null;
  parts.body = withHelmet(parts.body, helmet, xyz(manifest.helmetPosition));
  parts.tireLeft = parts.tireFL ?? parts.tireRL;
  parts.tireRight = parts.tireFR ?? parts.tireRR;
  const textures = {};
  for (const part of Object.values(parts)) {
    for (const mesh of part?.meshes ?? []) {
      const name = mesh.textureName;
      if (name && !(name in textures)) textures[name] = await loadArtTexture(view, name, palettes, { cutout: mesh.cutout });
    }
  }
  for (const [name, image] of Object.entries(textures)) if (!image) missing.push(`ART\\${name}`);
  const placed = cprWheelPlaces(parts, MTM_WHEEL_KEYS.map((key) => xyz(manifest.wheelAnchors[key])));
  return {
    name: manifest.truckName, parts, textures,
    anchors: placed.anchors, restHubs: placed.restHubs, tireLift: placed.tireLift,
    scrapePoints: (manifest.scrapePoints ?? []).map(xyz),
    tire: placed.tire, game: "CPR", missing: [...new Set(missing)].sort(),
  };
}

/**
 * The body with the driver's helmet in it: the helmet model's meshes moved to `at` (the `.CAR`'s `Helmet pos`, feet,
 * z forward; the meshes mirror z, the bounds do not) as a group "HELMET". The body as it was when there is no helmet to add.
 */
export function withHelmet(body, helmet, at) {
  if (!body || !helmet?.meshes?.length || !at) return body;
  const offset = [at[0], at[1], -at[2]];
  const meshes = helmet.meshes.map((mesh) => ({
    ...mesh, groupName: "HELMET",
    positions: Float32Array.from(mesh.positions, (value, i) => value + offset[i % 3]),
  }));
  // The bounds are in the game's frame, z not mirrored.
  const bounds = body.bounds && helmet.bounds ? {
    min: body.bounds.min.map((v, a) => Math.min(v, helmet.bounds.min[a] + at[a])),
    max: body.bounds.max.map((v, a) => Math.max(v, helmet.bounds.max[a] + at[a])),
  } : body.bounds;
  const textureNames = [...new Set([...(body.textureNames ?? []), ...(helmet.textureNames ?? [])])];
  return { ...body, meshes: [...body.meshes, ...meshes], textureNames, bounds };
}

/** The body's suspension groups by simulation corner (FR, FL, RR, RL). */
const CPR_SUSPENSION_GROUPS = Object.freeze(["RFSUSP", "LFSUSP", "RRSUSP", "LRSUSP"]);
const CPR_TIRE_KEYS = Object.freeze(["tireFR", "tireFL", "tireRR", "tireRL"]);

/**
 * Where a CPR car's wheels go, and the one tire the simulation rolls on (the port's rule). The `.CAR`'s
 * `static_bpos` (x +-2.87 / +-2.64, y -0.333, z +-5 on every stock car) does not fit the body as it is drawn: its floor
 * is at y 0 and its suspension arms (the groups LFSUSP, RFSUSP, LRSUSP, RRSUSP) end some 1.3 ft higher and inboard of
 * it, so a car set on those anchors stood a foot off the ground with its wheels apart from the arms. Instead each wheel
 * stands at its arm: out by the arm's end plus half the wheel's width, along at the arm's middle. Its height puts the
 * floor at the stock setup's static ride height (1.5 in front, 2.5 in rear, `staticRideHeight`) once the springs have
 * taken the car's weight. The simulation has one tire size for all four: the rear's (the driven wheels); a wheel of
 * another size is drawn higher or lower by the difference (`tireLift`), so that every wheel meets the ground where the
 * simulation's tire does. Without the arms the manifest's anchors stand. Returns `{ anchors, restHubs, tire, tireLift }`.
 */
export function cprWheelPlaces(parts, manifestAnchors) {
  const sizes = CPR_TIRE_KEYS.map((key) => tireSize(parts[key]));
  const tire = sizes[2] ?? sizes[3] ?? sizes[0] ?? sizes[1] ?? tireSize(parts.tireLeft ?? parts.tireRight);
  const arms = CPR_SUSPENSION_GROUPS.map((name) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const mesh of parts.body?.meshes ?? []) {
      if (mesh.groupName !== name) continue;
      for (let i = 0; i < mesh.positions.length; i++) { const a = i % 3; lo[a] = Math.min(lo[a], mesh.positions[i]); hi[a] = Math.max(hi[a], mesh.positions[i]); }
    }
    return lo[0] <= hi[0] ? { lo, hi } : null;
  });
  if (!tire || arms.some((arm) => !arm)) return { anchors: manifestAnchors, restHubs: null, tire, tireLift: null };
  // The springs' static compression: the car with its fuel, 45% on the front (as sim/cpr's `createCprParams`).
  const setup = CPR_DEFAULT_SETUP;
  const weight = CPR_CAR.dryWeightLb + setup.fuelAmount * CPR_CAR.fuelLbPerGallon;
  const sag = (axle) => {
    const k = axle === 0 ? 0 : 2;
    return ((weight * (axle === 0 ? 0.45 : 0.55)) / 2) / (setup.springRate[k] * setup.installationRatio[k]);
  };
  // Where each hub rests, the car's weight on its springs: the floor at the ride height.
  const restHubs = arms.map((arm, i) => {
    const axle = i < 2 ? 0 : 1, right = i % 2 === 0;
    const half = (sizes[i] ?? tire).widthFt / 2;
    const x = right ? arm.hi[0] + half : arm.lo[0] - half;
    // The model mirrors z: the game's z is its negative.
    const z = -(arm.lo[2] + arm.hi[2]) / 2;
    return [x, tire.radiusFt - setup.staticRideHeight[axle], z];
  });
  // The anchors are where the hubs hang with the springs unloaded: the CPR model's sag above them.
  const anchors = cprAnchorsForSag(restHubs, [sag(0), sag(1)]);
  // How far each wheel is drawn over the simulation's hub: a wheel of another size than the simulation's keeps its
  // bottom where the simulation's tire meets the ground (render/truck-object.js `tireLift`).
  const tireLift = sizes.map((own) => (own ? own.radiusFt - tire.radiusFt : 0));
  return { anchors, restHubs, tire, tireLift };
}


/**
 * A vehicle of another game for drawing, or null when its files are not mounted: `{ file, name, game, parts, anchors,
 * scrapePoints, textures, tire, suspension: null, evoSuspension, lights, lightTextures, missing }` (a CPR car's lights empty), `file` its `<GAME>:<file>` name,
 * `missing` the files it names that no mounted archive has (`MODELS\X.SMF`, `ART\Y.RAW`), sorted.
 */
export async function buildForeignTruckRender(vfs, id) {
  const named = parseForeignTruckId(id);
  const view = named && vfs.scoped?.(named.game);
  if (!view) return null;
  const built = named.game === "CPR" ? await cprCar(view, named.file) : await evoTruck(view, named.file, named.game);
  if (!built || built.anchors.some((a) => !a)) return null;
  return { ...built, file: foreignTruckId(named.game, named.file), suspension: null, lights: built.lights ?? [], lightTextures: built.lightTextures ?? {} };
}
