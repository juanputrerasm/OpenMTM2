/*
  Everything the renderer needs to draw a track, built in the asset worker.

  Reads the level (level-load.js), builds the terrain atlas and mesh (terrain-mesh.js),
  decodes every model the SIT places (models.js) and every texture those models use, and
  turns each SIT box into a scene transform. Pure apart from the VFS reads; the result is
  plain data with typed arrays, listed by `transferablesOf` for postMessage.
*/
import { TREE_FACE_INDICES } from "../game/drag-tree-face.js";
import { msg } from "../game/strings.js";
import { crushMost } from "../game/car-crush.js";
import { rumbleGrid } from "../game/race-setup.js";
import { loadHdSky, loadWeatherArt } from "./weather-art.js";
import { ambientSky, chosenAmbience } from "../game/ambience.js";
import { plainWeather, weatherSkyStem } from "../game/weather.js";
import { BOX_FOG, BOX_LIGHT, BOX_MOVING } from "../vendor/openphotex/mtm/sit.js";
import { buildLakeSheets, buildShadowShells, buildVegetation, vegetationWalls } from "./cp4-world.js";
import { twinPropsHidden } from "./twin-props.js";
import { buildTrackFalls, fallHeights, trackAnimations } from "./cp4-falls.js";
import { loadWaterFrames } from "./effects-art.js";
import { fogVolumesOf, withFogGround } from "../game/fog-volumes.js";
import { decodeActPalette } from "../vendor/openphotex/texture/act.js";
import { decodeRawTexture, rawTextureSide } from "../vendor/openphotex/texture/raw.js";
import { isEvoSit } from "../vendor/openphotex/evo/sit.js";
import { parseEvoLte } from "../vendor/openphotex/evo/lte.js";
import { normalizePodPath, podPathTitle } from "../vendor/openphotex/pod/paths.js";
import * as mtm2Sim from "../vendor/openphotex/sim/mtm2/index.js";
import { buildEvoSky, buildEvoTrackRender } from "./evo-track-build.js";
import { toSceneMatrix } from "../shared/scene-frame.js";
import { loadLevel, loadTextureSource } from "./level-load.js";
import { cp4FineShade, cp4GroundLight } from "../game/cp4-fine-shade.js";
import { TILE_STACK_BUDGET, buildFineTerrainMesh, buildTerrainAtlas, buildTerrainMesh, buildTileStacks, decodeTerrainTextures, slotsInUse } from "./terrain-mesh.js";
import { buildReliefMesh } from "./relief-mesh.js";
import { buildReliefData, createRelief } from "../game/terrain-relief.js";
import { COVER_MIN_WIDTH_FT, COVER_SIDE, GROUND_MAP_SIDE, buildCoverMap, buildGroundMap, buildPuddleMap, buildShelterMap } from "../game/ground-maps.js";
import { createSnowCover } from "../game/snow-cover.js";
import { collisionSoupOfModel, decodeModel, keyframedCollisionSoup } from "./models.js";
import { parseSrf, srfTypeCode, srfTypeOf } from "../vendor/openphotex/mtm/srf.js";
import { resolveKeyframeModel } from "./keyframes.js";
import { buildGroundBoxMesh, groundBoxSlots, terrainCellsInBoxes } from "./ground-box-mesh.js";
import { buildTvSky, buildTvTrackRender } from "./tv-track-build.js";
import { buildTruckRender, buildTrucks, cachedTruckRender } from "./truck-build.js";
import { loadVehicleModels } from "./vehicle-models.js";
import { artStem, hdTextureLimit, loadAoMap, loadArtTexture, loadDetailImage, loadNormalMap, loadPlainImage, shrinkImage } from "./art-texture.js";
import { averageColor, defaultTerrainMask } from "../shared/terrain-mask.js";

/**
 * The lowest ground of a tile, feet: its four 32 ft corners, or on a Spline or Full Map track the lowest of its 25
 * points on the 8 ft grid (CP4_ENGINE_UPDATES.md 5, "wet").
 */
export function tileLowFt(level, x, z) {
  const cells = level.cells ?? 256;
  if (level.fineFt) {
    const side = 4 * cells;
    let low = Infinity;
    for (let dz = 0; dz <= 4; dz++) for (let dx = 0; dx <= 4; dx++) {
      low = Math.min(low, level.fineFt[((4 * z + dz) % side) * side + ((4 * x + dx) % side)]);
    }
    return low;
  }
  const at = (cx, cz) => {
    const i = (cz % cells) * cells + (cx % cells);
    return level.heightsFt ? level.heightsFt[i] : level.heights[i] * 2;
  };
  return Math.min(at(x, z), at(x + 1, z), at(x, z + 1), at(x + 1, z + 1));
}

/**
 * A level's usable Community Patch 4 lakes (docs/CP4_ENGINE_UPDATES.md 5): a body is left out when its height is outside
 * the track's window (`level.lakeHeightOk`), at or below the track's own water, or when any of its tiles is already wet
 * under that water (judged against its mean level). Bad records the .WTR reader already left out (`wtr.skipped`).
 */
export function lakesOf(level) {
  const wtr = level.lakes;
  if (!wtr?.tileMap) return null;
  const levelFt = new Float32Array(256);
  const tileMap = new Uint8Array(wtr.tileMap);
  const cells = Math.round(Math.sqrt(tileMap.length));
  const bodies = [];
  const heightOk = level.lakeHeightOk ?? ((h) => h >= 1 && h <= 4096);
  const water = level.waterLevelFt ?? null;
  // Bodies with a tile under the track's water.
  const drowned = new Set();
  if (water !== null && (level.heights || level.heightsFt)) {
    for (let i = 0; i < tileMap.length; i++) {
      const id = tileMap[i];
      if (id && !drowned.has(id) && tileLowFt(level, i % cells, Math.floor(i / cells)) < water) drowned.add(id);
    }
  }
  const kept = new Set();
  for (const lake of wtr.lakes) {
    const ok = heightOk(lake.height, wtr.major ?? 1) && (water === null || lake.heightFt > water) && !drowned.has(lake.id);
    if (ok) {
      levelFt[lake.id] = lake.heightFt;
      kept.add(lake.id);
      bodies.push({ id: lake.id, levelFt: lake.heightFt, reflective: lake.reflective, box: lake.box });
    } else console.info(`Lake ${lake.id} skipped`);
  }
  for (let i = 0; i < tileMap.length; i++) if (tileMap[i] && !kept.has(tileMap[i])) tileMap[i] = 0;
  return bodies.length ? { tileMap, levelFt, bodies, cells } : null;
}

/** A level's lakes with each body's water sheet (worker/cp4-world.js `buildLakeSheets`). */
function withSheets(lakes, heightAt = null, waterLevelFt = null) {
  return lakes ? { ...lakes, bodies: buildLakeSheets(lakes, { heightAt, waterLevelFt }) } : null;
}

/** A mask's red channel alone, as RGBA (the mask is greyscale; one channel is read). */
function greyMask(image) {
  const rgba = new Uint8ClampedArray(image.rgba.length);
  for (let i = 0; i < rgba.length; i += 4) { rgba[i] = rgba[i + 1] = rgba[i + 2] = image.rgba[i]; rgba[i + 3] = 255; }
  return { width: image.width, height: image.height, rgba };
}

/** Community Patch 4's strength sliders: 0 to 300 %, 100 by default, as a factor. */
const normalStrength = (percent) => Math.min(300, Math.max(0, Number.isFinite(Number(percent)) ? Number(percent) : 100)) / 100;

/**
 * The terrain's detail (TERRAIN_DETAIL_MASK.md; CP4_EXE_ANALYSIS.md 15.3), `{ mask, detail, defaultMask, strength }`, or
 * null for none. The track's own `_MASK` always wins; without one, Always On Normal-Terrain (`normals.terrainAlways`)
 * gives the default mask, and Normal-Terrain Strength (`normals.terrainStrength`, %) scales the detail only then.
 */
async function loadTerrainDetail(vfs, levelStem, { level, fullTerrain, legacy, normals = {} }) {
  const maskImage = await loadPlainImage(vfs, `${levelStem}_MASK`);
  const cells = level.cells ?? 256;
  // The default mask is one texel a ground tile: an MTM-style grid of cells with a .CLR.
  const defaultOn = !maskImage && normals.terrainAlways === true && level.clr?.length === cells * cells;
  if (!maskImage && !defaultOn) return null;
  // Each tile texture's average colour as decoded; where the HD art has none (or a black one), the legacy tile's.
  const colors = defaultOn ? fullTerrain.map((image, i) => {
    const own = averageColor(image);
    return own && own[0] + own[1] + own[2] > 0 ? own : averageColor(legacy[i]);
  }) : null;
  return {
    mask: maskImage ? greyMask(shrinkImage(maskImage, terrainMaskSide(cells))) : defaultTerrainMask(level.clr, colors, cells),
    detail: await loadDetailImage(vfs, `${levelStem}_DTL`),
    defaultMask: !maskImage,
    strength: maskImage ? 1 : normalStrength(normals.terrainStrength),
  };
}

/**
 * The largest side a painted terrain mask (`<level>_MASK`) keeps: 1024 on a 256-cell world, and twice that on a track
 * format version 6 world of 512 cells, whose mask spreads over four times the ground (the specification's 9.5).
 */
/** The engine's MAX_LIGHT_PROPS: the first 128 type 12 boxes in the SIT's order light, glow and draw a cone; the rest nothing. */
export const TRACK_LIGHTS_MAX = 128;

export const terrainMaskSide = (cells = 256) => (cells > 256 ? 2048 : 1024);

/**
 * Community Patch 4's water detail (CP4_EXE_ANALYSIS.md 15.2.1), `{ mask, detail, defaultMask, strength, worldFt }`, or
 * null for none. The mask is the switch: the track's `<level>_WMSK` (its red channel, over the whole world once, `worldFt`
 * feet: 8192, or a track format version 6 world's own), or with Always On
 * Normal-Water (`normals.waterAlways`) the default, uniform black (the base strength everywhere). `detail` is the track's
 * `<level>_WDTL`, or null for the generated map (shared/detail-normal.js). Normal-Water Strength (`normals.waterStrength`,
 * %) scales only the default mask's.
 */
async function loadWaterDetail(vfs, levelStem, normals = {}, worldFt = 8192) {
  const maskImage = await loadPlainImage(vfs, `${levelStem}_WMSK`);
  if (!maskImage && normals.waterAlways !== true) return null;
  return {
    mask: maskImage ? redMask(shrinkImage(maskImage, WATER_MASK_SIDE)) : { width: 4, height: 4, data: new Uint8Array(16) },
    detail: await loadDetailImage(vfs, `${levelStem}_WDTL`),
    defaultMask: !maskImage,
    strength: maskImage ? 1 : normalStrength(normals.waterStrength),
    worldFt,
  };
}

/** The largest side the water mask keeps (the engine sets none; a graphics card may not take a larger texture). */
const WATER_MASK_SIDE = 4096;

/** A mask's red channel alone, one byte a texel: `{ width, height, data }`. */
function redMask(image) {
  const data = new Uint8Array(image.width * image.height);
  for (let i = 0; i < data.length; i++) data[i] = image.rgba[i * 4];
  return { width: image.width, height: image.height, data };
}

/**
 * The largest side an HD terrain tile keeps in the atlas. The atlas is the ground's texture where there is no stack (the
 * classic picture, a graphics card without texture arrays) and how a point finds its slot; the detail is in the stacks.
 */
const TERRAIN_HD_SIDE = 256;
/**
 * The ground's tiles at their own size (render/ground-detail.js): one stack for each tile width, at most HD_STACK_SIDE
 * a layer, the widest halved while all of them would take more than STACK_BUDGET bytes before mipmaps.
 */
const HD_STACK_SIDE = 1024;
const STACK_BUDGET = TILE_STACK_BUDGET;
import { createPaletteResolver } from "./palette-resolver.js";
import { buildCprRoadLayer, cprLapCheckpointBoxes } from "./cpr-road.js";

/**
 * MTM1's choices for drawing a track (Options, Advanced): `sky` MTM1's flat sky in place of MTM2's dome (an MTM1 track's
 * own, any other track EARTHSKY: `loadSky`).
 */
const MTM1_DEFAULTS = Object.freeze({ sky: false });
/** The sky art's palette slots (240 to 255) and where a level's sky .ACT keeps their sixteen colours (192 to 207). */
const SKY_FIRST_SLOT = 240, SKY_GRADIENT_AT = 192, SKY_GRADIENT_COLOURS = 16;

/**
 * MTM1's own sky, as JSTrackViewer reads it: the level's sky art (ALIENSKY, NEWSKY) is drawn only in palette slots 240
 * to 255, which every palette leaves black; the level's sky .ACT (EARTHSKY, SUNSET) carries their sixteen colours at
 * 192 to 207, and the last of them is the horizon's. The game draws it as a flat ceiling over the camera that fades
 * into that colour (render/track-scene.js `createFlatSky`). Null when the level's sky is not of this kind.
 */
async function loadFlatSky(vfs, level) {
  if (!level.sky?.name || !level.sky.actName || !level.palette) return null;
  const raw = await vfs.read(`ART\\${level.sky.name}`), act = await vfs.read(`ART\\${level.sky.actName}`);
  if (!raw || !act || !rawTextureSide(raw.length) || act.length < (SKY_GRADIENT_AT + SKY_GRADIENT_COLOURS) * 3) return null;
  if (!raw.every((index) => index >= SKY_FIRST_SLOT)) return null;
  const gradient = act.subarray(SKY_GRADIENT_AT * 3, (SKY_GRADIENT_AT + SKY_GRADIENT_COLOURS) * 3);
  const palette = level.palette.slice();
  palette.set(gradient, SKY_FIRST_SLOT * 3);
  const image = decodeRawTexture(raw, palette);
  return {
    name: level.sky.name.replace(/\.RAW$/, ""), width: image.width, height: image.height, rgba: image.rgba,
    flat: { horizon: Array.from(gradient.subarray((SKY_GRADIENT_COLOURS - 1) * 3, SKY_GRADIENT_COLOURS * 3)) },
  };
}

/** MTM1's EARTHSKY: ALIENSKY.RAW in EARTHSKY.ACT's colours, the sky of most of MTM1's tracks (GAME.POD). */
const EARTH_SKY = Object.freeze({ name: "ALIENSKY.RAW", actName: "EARTHSKY.ACT" });

/**
 * EARTHSKY for a track of any game, from whichever mounted archive has it, or null without its files. The sky art uses
 * only the slots its .ACT fills, so no level's palette is needed.
 */
async function loadEarthSky(vfs) {
  return loadFlatSky(vfs.scoped?.("MTM") ?? vfs, { sky: EARTH_SKY, palette: new Uint8Array(256 * 3) });
}

/** A track of another kind (Terminal Velocity's, 4x4 Evolution's) under MTM1's sky, when Options asks for it. */
/**
 * The level palette indices the start lights' textures are filled with (off, red, green): MONSTER.EXE 2.00.42
 * `FUN_00548de0` (MONSTER_EXE_ANALYSIS.md 6.1), and MTM1's `0x41d830` (MTM1_MONSTER_EXE_ANALYSIS.md 5.6).
 */
export const START_LIGHT_INDICES = [0, 1, 2], MTM1_START_LIGHT_INDICES = [0, 0x9c, 0xd6];

async function withMtm1Sky(vfs, render, weather, mtm1) {
  if (!render || mtm1?.sky !== true || weatherSkyStem(weather, null)) return render;
  const sky = await loadEarthSky(vfs);
  if (sky) render.sky = sky;
  return render;
}

/**
 * An MTM1 stadium: its SIT block is `stadiumFlag,stadiumModelName` alone, where MTM2's adds the place and the size
 * (`x,z,sx,sz`). What MTM1 does with it is in its executable, which is not read; these are measured on the four stock
 * stadium drags (DRAG2 to DRAG5), and agree on all four:
 *  - `centreFt`: cell (64, 64). The ring of ground boxes that walls the strip in is centred there exactly (cells 60 to
 *    67 by 58 to 69 on DRAG2 and DRAG3, 60 to 67 by 59 to 68 on DRAG4 and DRAG5).
 *  - `scale`: 10. Each model has a floor opening of 9.6 by 16.0 or 9.6 by 12.8 (half sizes, in its own units), and the
 *    walls' inner faces stand 96 by 160 or 96 by 128 ft from the centre.
 *  - `reachCells`: the walls are the ground boxes within this many cells of the centre (the levels keep a few stray
 *    boxes in a corner of the map). As in an MTM2 stadium, nothing of the ground is drawn outside them, and the
 *    walls are not drawn either.
 */
const MTM1_STADIUM = Object.freeze({ scale: 10, centreFt: Object.freeze([2048, 2048]), reachCells: 16 });

/**
 * The cells an MTM1 stadium's walls enclose (`{ col0, col1, row0, row1 }`, the ends exclusive), or null without walls.
 * The walls themselves are left out: they are what stops the trucks, but what is seen there is the stadium model's
 * own fence, whose floor opening is exactly the area inside them. So the ground boxes are not drawn, only collided with.
 */
function mtm1StadiumCells(ra0, ra1) {
  if (!ra0 || !ra1) return null;
  const [cx, cz] = MTM1_STADIUM.centreFt.map((v) => v / 32);
  let col0 = Infinity, col1 = -Infinity, row0 = Infinity, row1 = -Infinity;
  for (let row = Math.max(0, cz - MTM1_STADIUM.reachCells); row < Math.min(256, cz + MTM1_STADIUM.reachCells); row++) {
    for (let col = Math.max(0, cx - MTM1_STADIUM.reachCells); col < Math.min(256, cx + MTM1_STADIUM.reachCells); col++) {
      if (ra0[row * 256 + col] === ra1[row * 256 + col]) continue;
      col0 = Math.min(col0, col); col1 = Math.max(col1, col + 1); row0 = Math.min(row0, row); row1 = Math.max(row1, row + 1);
    }
  }
  // One cell in from the ring on every side.
  return col1 - col0 > 2 && row1 - row0 > 2 ? { col0: col0 + 1, col1: col1 - 1, row0: row0 + 1, row1: row1 - 1 } : null;
}

/**
 * MTM1 draws the ground only within about 11 cells of the view's cell (`0x4a9990`, `0x4a9750` / `0x4a9320`: dx^2 + dz^2
 * under 0x7a), and a ground box at its own cell, never wrapped beside the view (`0x4a5dd0`; MTM1_MONSTER_EXE_ANALYSIS.md
 * 6.8). A box on the map's outer two cells (ISLAND's 400 ft fence) is never seen in the game, not even the stretch a north
 * beach comes within reach of (seen in play; why that stretch is not drawn either is not traced). This filter (for
 * `buildGroundBoxMesh`) leaves every such box undrawn. They stay solid in the simulation.
 */
export function mtm1EdgeBoxDrawn() {
  return (box) => !(box.x <= 1 || box.y <= 1 || box.x >= 254 || box.y >= 254);
}

/** How many trucks a race takes: a track of another game may list more slots (CART Precision Racing has 37). */
const MAX_GRID = 8;
/** How high over the ground MTM2's own grids hold a truck (Farm Road 29's slots), in feet. */
const GRID_RIDE_FT = 6;
/** A course straight's width when the SIT writes none, in feet. */
const DEFAULT_TRACK_WIDTH_FT = 32;

const RAMP_TYPE = 99;
const CPR_TREE_TYPE = 3;
const VEHICLE_BOX = 5;
const CHECKPOINT_TYPE = 6;
const OLD_MTM_LEVEL = 4;

/**
 * The game's box table as SIT box indexes, in order: every box but the type 99 ramps and the top-crush cars, which the
 * game keeps in tables of their own (MONSTER_EXE_ANALYSIS.md section 4). A replay's object numbers count this table.
 */
export const replayBoxOrder = (boxes) => boxes.flatMap((b, i) => (b.type === RAMP_TYPE || b.crushRole ? [] : [i]));

/** Whether a checkpoint's model is a CKBOX-style marker (fourth letter O): only the gate it stands for, neither seen nor met. */
const isCheckpointMarker = (modelName) => podPathTitle(modelName)[3] === "O";

/**
 * Whether the game draws a box (MONSTER.EXE 0x54ec00, MONSTER_EXE_ANALYSIS.md section 4): it
 * needs a model and a priority within the detail level; a checkpoint only on an old MTM level,
 * and not a CKBOX-style marker.
 */
export function boxIsDrawn(box, { levelType, raceType, detailLevel }) {
  if (!box.modelName || (box.priority ?? 0) > detailLevel) return false;
  if (box.type !== CHECKPOINT_TYPE) return true;
  return levelType === OLD_MTM_LEVEL && raceType !== "drag" && !isCheckpointMarker(box.modelName);
}

/**
 * The solid parts of a model, game frame: each connected piece of its faces that are not cut-outs, as `{ min, max }`
 * (faces meet where they share a corner). An MTM1 checkpoint banner's are its two poles; the banner is a cut-out.
 */
export function solidParts(model) {
  const parts = [];
  for (const mesh of model?.meshes ?? []) {
    if (mesh.cutout) continue;
    const p = mesh.positions, corners = p.length / 3, triangles = Math.floor(corners / 3);
    const parent = Array.from({ length: triangles }, (_, i) => i);
    const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    const owner = new Map();
    for (let v = 0; v < triangles * 3; v++) {
      const key = `${Math.round(p[v * 3] * 64)},${Math.round(p[v * 3 + 1] * 64)},${Math.round(p[v * 3 + 2] * 64)}`;
      const t = Math.floor(v / 3);
      if (owner.has(key)) parent[find(t)] = find(owner.get(key));
      else owner.set(key, t);
    }
    const pieces = new Map();
    for (let v = 0; v < triangles * 3; v++) {
      const root = find(Math.floor(v / 3));
      let piece = pieces.get(root);
      if (!piece) pieces.set(root, piece = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
      // The scene's z is the game's mirrored (worker/models.js).
      const g = [p[v * 3], p[v * 3 + 1], -p[v * 3 + 2]];
      for (let k = 0; k < 3; k++) { piece.min[k] = Math.min(piece.min[k], g[k]); piece.max[k] = Math.max(piece.max[k], g[k]); }
    }
    parts.push(...pieces.values());
  }
  return parts;
}

/** An object wider than this holds no more ground to the game's than this, feet: something that size is scenery, not something standing on the ground. */
const KEEPOUT_MAX_FT = 400;
/** A model whose lowest point is this far above the ground at its place stands on nothing, feet. */
const KEEPOUT_CLEAR_FT = 15;

/**
 * What stands on the ground, for the drawn ground to stay the game's under it (game/terrain-relief.js):
 * every drawn object by its model's reach, and every ramp by its box.
 */
/** The port's margin past a CPR road's edges inside which the drawn ground stays the game's, feet. */
const CPR_ROAD_KEEPOUT_FT = 10;

/** A CPR road's footprint as keepouts (game/terrain-relief.js): one circle a centreline point, as wide as the road there. */
export function cprRoadKeepouts(line) {
  return (line ?? []).filter((p) => p?.pos).map((p) => ({ x: p.pos[0], z: p.pos[2], radius: Math.max(p.left ?? 0, p.right ?? 0) + CPR_ROAD_KEEPOUT_FT }));
}

export function groundKeepouts({ objects, boxes, ramps, models, groundAt }) {
  const out = [];
  for (const object of objects) {
    const box = boxes[object.sitIndex], bounds = models[object.model]?.bounds;
    if (!box?.positionFt || !bounds) continue;
    const [x, y, z] = box.positionFt;
    if (y + bounds.min[1] > groundAt(x, z) + KEEPOUT_CLEAR_FT) continue;
    const reachX = Math.max(Math.abs(bounds.min[0]), Math.abs(bounds.max[0])), reachZ = Math.max(Math.abs(bounds.min[2]), Math.abs(bounds.max[2]));
    // Camera-facing scenery is a flat picture: it reaches as far as it is wide, whichever way it turns.
    out.push({ x, z, radius: Math.min(KEEPOUT_MAX_FT, object.billboard ? reachX : Math.hypot(reachX, reachZ)) });
  }
  for (const ramp of ramps) {
    // A SIT box's size is its length, width and height.
    const [length = 0, width = 0] = ramp.sizeFt ?? [];
    out.push({ x: ramp.positionFt[0], z: ramp.positionFt[2], radius: Math.min(KEEPOUT_MAX_FT, Math.hypot(length, width) / 2) });
  }
  return out;
}

/**
 * The blimp (game/blimp.js) and the recovery helicopter (game/heli-flight.js), which are MTM2's on every track:
 * GOODY.BIN, HELI.BIN and the pterodactyl's four wing frames (TERYL.BIN lists TERYL1 to TERYL4), each with its textures.
 */
export async function loadRaceVehicles(mtm, truckPalettes) {
  const loadVehicle = (names) => loadVehicleModels(mtm, truckPalettes, names);
  const goody = await loadVehicle(["GOODY.BIN"]);
  const blimp = goody.models.length ? { model: goody.models[0], textures: goody.textures } : null;
  // The pterodactyl is an animated BIN: TERYL.BIN lists four wing frames that become morph targets of the first.
  const heliBytes = await mtm.read("MODELS\\TERYL.BIN");
  const terylList = heliBytes ? decodeModel(heliBytes, "TERYL.BIN") : null;
  const terylNames = (terylList?.frameNames ?? []).map((n) => n.toUpperCase());
  const helicopter = await loadVehicle(["HELI.BIN", ...terylNames]);
  const frameOf = async (name) => helicopter.models.find((m) => m.name === name.toUpperCase()) ?? null;
  const teryl = terylList ? await resolveKeyframeModel(terylList, frameOf) : null;
  const heliModel = helicopter.models.find((m) => m.name === "HELI.BIN") ?? null;
  const heli = heliModel || teryl?.meshes?.length ? { heli: heliModel, teryl: teryl?.meshes?.length ? teryl : null, textures: helicopter.textures } : null;
  return { blimp, heli };
}

/**
 * The dinosaur of MTM1's TREX code (game/cheats.js): REX.BIN, an animated BIN of four frames in MTM1's GAME.POD, as a
 * keyframed model with its textures, or null when no mounted archive has it.
 */
export async function loadRex(mtm, truckPalettes) {
  const bytes = await mtm.read("MODELS\\REX.BIN");
  const list = bytes ? decodeModel(bytes, "REX.BIN") : null;
  if (!list?.frameNames?.length) return null;
  const frames = await loadVehicleModels(mtm, truckPalettes, list.frameNames.map((n) => n.toUpperCase()));
  const model = await resolveKeyframeModel(list, async (name) => frames.models.find((m) => m.name === name.toUpperCase()) ?? null);
  return model?.meshes?.length ? { model, textures: frames.textures } : null;
}

/**
 * @param {ReturnType<import("./vfs.js").createVfs>} vfs
 * @param {string} sitPath
 * @param {{ detailLevel?: number, raceType?: string, truckFiles?: string[], weather?: number,
 *   visuals?: { smoothing?: boolean, groundMap?: boolean, puddles?: boolean, snow?: boolean } }} [options]
 *   `truckFiles`: more trucks to build models for. `visuals` (docs/VISUALS.md): `smoothing`
 *   builds the terrain as the drawn ground, `groundMap` the map of its height for the water
 *   and the weather, `puddles` the map of where rain stands, `snow` the depth of settled snow
 *   on every vertex of the terrain.
 *   A 4x4 Evolution track is always on its own smoothed grid (worker/evo-track-build.js), and a Community Patch 4
 *   track on the 8 ft grid its .TXV asks for (worker/level-load.js); Smooth terrain is built on neither.
 *   `progress(text)`: called with MTM2's loading-screen message (MONSTER_EXE_ANALYSIS.md, "The loading bar") as each part begins.
 */
/** The VFS with the archive that holds `sitPath` looked through first, for a track of another game than MTM. */
export function trackHome(vfs, sitPath) {
  const home = vfs.find?.(sitPath)?.mount;
  return home && (home.family ?? "MTM") !== "MTM" ? vfs.preferMount?.(home.name) ?? vfs : vfs;
}

export async function buildTrackRender(vfs, sitPath, { detailLevel = 2, raceType = "circuit", truckFiles = [], weather = 0, lightWeather = weather, mtm1 = MTM1_DEFAULTS, tileOverlap, visuals = {}, smoothTiles = false, hdWeather = false, originalBackdrops = false, evoForest = true, sunShadows = false, waterfalls = true, waterfallDroplets = true, cp4Normals = {}, txvAmbience = {}, progress = () => {} } = {}) {
  // A Terminal Velocity, Fury3 or Hellbender level has no SIT: it is named by its LVL (worker/tv-track-build.js).
  if (/\.LVL$/i.test(sitPath)) return withMtm1Sky(vfs, await buildTvTrackRender(vfs, sitPath, { truckFiles, tileOverlap }), lightWeather, mtm1);
  // Another game's track reads its own archive first: every CART Precision Racing track POD has art of the same names
  // (LAGSAND3, AA4DARK3, the road and wall tiles), each its own, and the first CPR archive mounted must not lend its
  // own to Laguna's road and walls. MTM tracks keep the game's mount order.
  vfs = trackHome(vfs, sitPath);
  // A 4x4 Evolution track is another kind of level altogether (worker/evo-track-build.js).
  progress("Loading world database");
  const { sitBytes, lite } = await readTrackScript(vfs, sitPath);
  if (sitBytes && isEvoSit(sitBytes)) return withMtm1Sky(vfs, await buildEvoTrackRender(vfs, sitPath, sitBytes, { detailLevel, raceType, truckFiles, weather, lightWeather, hdWeather, tileOverlap, forest: evoForest, sunShadows, lite }), lightWeather, mtm1);
  // `waterfalls`: Community Patch 4 beta 0.53's .WFL is read (Options, Advanced, CP4: "Waterfalls"; the engine's `[Graphics] waterfalls`).
  const level = await loadLevel(vfs, sitPath, sitBytes, { waterfalls });
  // `txvAmbience`: which of the track's own sky colours, sky picture and haze are used (Options, Advanced, OMTM2).
  level.ambience = chosenAmbience(level.ambience, txvAmbience);
  const { sit } = level;
  // A CART Precision Racing track (docs/CHANGELOG.md F3): its own art and palettes, a finer heightfield and a road layer.
  // The trucks, the blimp and the helicopter are MTM2's whatever the track, looked up as an MTM2 track would.
  const cpr = sit.origin === "CPR";
  // An MTM2 SIT's courses as the game numbers them: 0 the primary one, then its extended ones (MONSTER_EXE_ANALYSIS.md 9).
  const mtm2Courses = sit.origin === "MTM2"
    ? [sit.primaryCourse, ...(sit.extendedCourses ?? [])].map((c) => (c?.segments?.length ? courseOf(c) : null))
    : [];
  const palettes = createPaletteResolver(vfs, cpr ? "CPR" : "MTM2", level.palette);
  const mtm = cpr ? vfs.scoped?.("MTM") ?? vfs : vfs;
  const truckPalettes = cpr ? createPaletteResolver(mtm, "MTM2", level.palette) : palettes;

  progress("Initializing phototexture system");
  const sources = await Promise.all(level.textureNames.map((n) => loadTextureSource(vfs, n, palettes, "terrain")));
  const legacy = decodeTerrainTextures(sources);
  // CP3's HD ground art (ART\<stem>.PNG or .TGA) replaces a tile: at its own size in the stacks, scaled to
  // TERRAIN_HD_SIDE in the atlas so the atlas stays in reach.
  const fullTerrain = await Promise.all(level.textureNames.map(async (n, i) => {
    const hd = await loadArtTexture(vfs, n, null, { hdOnly: true, kind: "terrain" });
    // The overlap crops two pixels of the legacy tile, so an HD tile remembers how wide that was.
    return hd ? { ...hd, legacyWidth: legacy[i]?.width ?? 0 } : legacy[i];
  }));
  const decodedTerrain = fullTerrain.map((image) => (image && image.width > TERRAIN_HD_SIDE ? { ...shrinkImage(image, TERRAIN_HD_SIDE), legacyWidth: image.legacyWidth } : image));
  // `smoothTiles` (the enhanced look's smooth textures): a small tile scaled up to the widest is blended, not blocky.
  const atlas = buildTerrainAtlas(decodedTerrain, 0, { smooth: smoothTiles });
  // A slot no cell and no ground box names is left out of the stacks (it would draw as the narrowest stack's checker).
  const inUse = slotsInUse(level.clr, cpr ? [] : groundBoxSlots(level.groundBoxes, level.cells));
  // A smaller Texture size shrinks the stacks' budget with the area: 128 MB at 512, 32 MB at 256.
  const terrainStacks = buildTileStacks(fullTerrain.map((image, slot) => (inUse.has(slot) ? image : null)), { minSide: atlas.tileSide, maxSide: Math.min(HD_STACK_SIDE, hdTextureLimit()), budgetBytes: STACK_BUDGET * (hdTextureLimit() / HD_STACK_SIDE) ** 2, smooth: smoothTiles });
  // HD ground tiles may carry a normal map (`<stem>_N`, AUTHORING_HD_ART.md): a second atlas laid out as the first, flat
  // where a tile has none. Legacy 64 px tiles cannot carry one.
  const tileNormals = await Promise.all(level.textureNames.map(async (n, i) => {
    if (decodedTerrain[i]?.source === "RAW" || !decodedTerrain[i]?.source) return null;
    const normal = await loadNormalMap(vfs, n);
    return normal ? shrinkImage(normal, TERRAIN_HD_SIDE) : null;
  }));
  const FLAT_NORMAL = { width: 1, height: 1, rgba: new Uint8ClampedArray([128, 128, 255, 255]) };
  const normalAtlas = tileNormals.some(Boolean) ? buildTerrainAtlas(tileNormals.map((t) => t ?? FLAT_NORMAL), atlas.tileSide, { smooth: true }) : null;
  // The painted detail mask and the track's own detail normal (TERRAIN_DETAIL_MASK.md): `<level>_MASK`, `<level>_DTL`.
  // A track has detail only when it has a mask, or (Community Patch 4's Always On Normal-Terrain, CP4_EXE_ANALYSIS.md
  // 15.3) the default one from its tiles' brightness. The `_DTL` is loaded as the hotfix loads it: up to 2048, any shape.
  const levelStem = artStem(sit.lvlName ?? sitPath);
  const terrainDetail = await loadTerrainDetail(vfs, levelStem, { level, fullTerrain, legacy, normals: cp4Normals });
  // Community Patch 4's Normal-Water (CP4_EXE_ANALYSIS.md 15.2.1): `<level>_WMSK` over the whole world and `<level>_WDTL`.
  const waterDetail = await loadWaterDetail(vfs, levelStem, cp4Normals, level.worldFt ?? 8192);
  // In a stadium the game draws only the cells inside its footprint (MONSTER.EXE 0x4f9ff0):
  // [x - sx/2, x + sx/2) by [z - sz/2, z + sz/2).
  // MTM1's stadium block names the model only (`stadiumFlag,stadiumModelName`): no place and no size (MTM1_STADIUM).
  const arena = sit.arena?.modelName ? sit.arena : null;
  const mtm1Stadium = !!arena && !(arena.sx > 0 && arena.sy > 0);
  const cells = !arena ? null : mtm1Stadium ? mtm1StadiumCells(level.groundBoxes.ra0, level.groundBoxes.ra1) : {
    col0: arena.x - Math.trunc(arena.sx / 2), col1: arena.x + Math.trunc(arena.sx / 2),
    row0: arena.y - Math.trunc(arena.sy / 2), row1: arena.y + Math.trunc(arena.sy / 2),
  };
  // CPR's lighting file is not MTM2's and its levels have no ground boxes.
  // MTM2 overlaps its ground tiles by two pixels; MTM1 does not. `tileOverlap` (Options, Game, "Terrain overlap", or the
  // console's `overlap`) says which for this race, whatever the track; unsaid, a track draws as its own game did.
  const tileInset = (tileOverlap ?? sit.origin !== "MTM1") ? 2 : 0;
  const groundBoxes = cpr ? null : buildGroundBoxMesh(level.groundBoxes, atlas, level.lte, level.heights, cells,
    { drawn: sit.origin === "MTM1" && !cells ? mtm1EdgeBoxDrawn() : null, tileInset, heightsFt: level.heights ? null : level.heightsFt,
      stepFt: level.groundBoxes.stepFt ?? 2, baseFt: level.groundBoxes.baseFt ?? 0, grid: level.cells });
  // The terrain cells the drawn boxes hold, which the game leaves out (MONSTER.EXE 0x4fc370, `terrainCellsInBoxes`).
  // Drawing only: the simulation's ground is as before.
  const boxHeld = !groundBoxes ? null : terrainCellsInBoxes(level.groundBoxes, level.heights, {
    heightsFt: level.heights ? null : level.heightsFt, stepFt: level.groundBoxes.stepFt ?? 2, baseFt: level.groundBoxes.baseFt ?? 0,
    grid: level.cells ?? 256,
  });
  // An MTM1 track's edge boxes are never drawn (`mtm1EdgeBoxDrawn`), so the terrain under them stays.
  if (boxHeld && sit.origin === "MTM1" && !cells) {
    const n = level.cells ?? 256;
    for (let i = 0; i < boxHeld.length; i++) {
      const x = i % n, y = Math.floor(i / n);
      if (x <= 1 || y <= 1 || x >= 254 || y >= 254) boxHeld[i] = 0;
    }
  }
  const road = cpr ? await buildCprRoadLayer(vfs, level) : null;
  // The ground of a CPR track as the simulation has it: the terrain, and the road layer over it.
  const cprTerrain = cpr ? mtm2Sim.createTerrainGround(mtm2Sim.createTerrainFt(level.heightsFt), null, 0, null) : null;
  const cprGround = cpr && road ? mtm2Sim.createRoadGround(cprTerrain, road.sim.road) : cprTerrain;
  /**
   * Whether a CPR object stands on or over the road layer: its centre, a corner or the middle of a side of its
   * footprint is over it. Such an object is not solid here (the port's rule): the game's box around a model would turn
   * the walkways and gantries that span the track into walls across it.
   */
  const overRoad = (box, bounds) => {
    if (!road) return false;
    const hx = bounds ? (bounds.max[0] - bounds.min[0]) / 2 : (box.sizeFt?.[1] ?? 0) / 2;
    const hz = bounds ? (bounds.max[2] - bounds.min[2]) / 2 : (box.sizeFt?.[0] ?? 0) / 2;
    const sin = Math.sin(box.psi ?? 0), cos = Math.cos(box.psi ?? 0);
    for (const a of [-1, 0, 1]) for (const c of [-1, 0, 1]) {
      const x = box.positionFt[0] + a * hx * cos + c * hz * sin, z = box.positionFt[2] - a * hx * sin + c * hz * cos;
      if (cprGround.roadHeight(x, z) !== null) return true;
    }
    return false;
  };

  // Files the track names that no mounted archive has: reported to the player, who may race without them.
  const missing = new Set();
  level.textureNames.forEach((n, i) => { if (n && !decodedTerrain[i]) missing.add(`ART\\${n}`); });
  for (const name of road?.missing ?? []) missing.add(name);
  progress("Loading scenery");
  // Models, once each.
  const models = {};
  const decoded = new Map();
  const decodeNamed = async (name) => {
    const title = podPathTitle(name);
    if (!decoded.has(title)) decoded.set(title, vfs.read(`MODELS\\${title}`).then((bytes) => {
      if (!bytes) missing.add(`MODELS\\${title}`);
      return bytes ? decodeModel(bytes, title) : null;
    }));
    return decoded.get(title);
  };
  const loadModel = async (name) => {
    const title = podPathTitle(name);
    if (title in models) return models[title];
    const model = await decodeNamed(title);
    models[title] = await resolveKeyframeModel(model, decodeNamed);
    return models[title];
  };
  /** The most of its height a top-crush car's cab can lose, by its two models' heights as the simulation has them. */
  const cabCrushMost = async (group, cabName) => {
    const car = sit.topCrush?.[group], tall = (b) => b.max[1] - b.min[1];
    const body = car?.modelName ? (await loadModel(car.modelName))?.bounds : null, cab = models[cabName]?.bounds;
    return crushMost(body ? tall(body) : car?.sizeFt?.[2] ?? 0, cab ? tall(cab) : car?.size2Ft?.[2] ?? 0);
  };
  // The vehicles that crush by their model's own record (type 5 with an MCRU record; docs/CP4_056_FEATURES.md 5.1), by SIT
  // index: each one's number among the simulation's crush cars, after the SIT's own top-crush cars.
  const recordCars = new Map();
  // MTM1 draws its ramps' models, where MTM2 leaves them unseen; its checkpoint banners it draws as an old MTM level's.
  const mtm1Track = sit.origin === "MTM1";
  const objects = [];
  // A Community Patch 4 fog volume (type 14) is drawn as fog (`fogVolumes` below), never as its model, and meets nothing.
  const drawnBox = (box) => !!box.modelName && box.type !== BOX_FOG && (box.type !== RAMP_TYPE || mtm1Track) && boxIsDrawn(box, { levelType: level.lvl.levelType, raceType, detailLevel });
  // Every model the boxes draw is read and decoded at once; the loop below takes them in the SIT's order.
  await Promise.all([...new Set(sit.boxes.filter(drawnBox).map((box) => podPathTitle(box.modelName)))].map(decodeNamed));
  for (const [sitIndex, box] of sit.boxes.entries()) {
    const name = box.modelName ? podPathTitle(box.modelName) : "";
    if (!name || !drawnBox(box)) continue;
    if (!(name in models)) await loadModel(name);
    if (!models[name] || !box.positionFt) continue;
    if (box.type === VEHICLE_BOX && !cpr && models[name].crush && mtm2Sim.levelBoxCollides(box, detailLevel)) recordCars.set(sitIndex, (sit.topCrush?.length ?? 0) + recordCars.size);
    const m = mtm2Sim.eulerToMatrix(box.theta, box.phi, box.psi, new Array(9));
    // CPR's trees (type 3) are flat cards that face the camera, as JSTrackViewer draws them.
    const billboard = box.type === 8 || box.type === 9 || (cpr && box.type === CPR_TREE_TYPE);
    // A camera-facing model turns to the camera about its upright, which takes the place of its heading (psi); its
    // pitch and roll (theta, phi) stay. Zo0NeTTe EURO's ZOONTREE02 is a card drawn on its side, stood up by a quarter
    // roll. The tilt is in the scene's frame, without the move.
    const tilt = billboard && (Math.abs(box.theta) > 1e-4 || Math.abs(box.phi) > 1e-4)
      ? toSceneMatrix(mtm2Sim.eulerToMatrix(box.theta, box.phi, 0, new Array(9)), [0, 0, 0]) : null;
    objects.push({
      model: name, type: box.type, sitIndex, matrix: toSceneMatrix(m, box.positionFt), billboard, ...(tilt ? { tilt } : {}),
      // A top-crush car's cab: its frames are intact and flattened, shown by how far it is crushed, not played in time;
      // `crushMost` is the most of its height it can lose. The body is known by its car too, for the port's own dents.
      ...(box.crushRole === "cab" ? { crushCar: box.crushGroup, crushMost: await cabCrushMost(box.crushGroup, name) } : {}),
      ...(box.crushRole === "body" ? { crushBody: box.crushGroup } : {}),
      ...(recordCars.has(sitIndex) ? { crushRecord: recordCars.get(sitIndex) } : {}),
      // A box nothing meets (type 6 or 7, MTM2_PHYSICS.md 14.15) never moves: drawn by chunks around the camera, as 4x4
      // Evolution's trees are (render/track-scene.js `createForest`), once each and culled. Over every copy of the world
      // (`placeObjects`) they were drawn nine times and never culled: an Evo 2 conversion's 3,759 trees and props (TD's
      // River Run) were 9.8 million triangles a frame.
      ...(!billboard && !box.crushRole && !mtm2Sim.levelBoxCollides(box, detailLevel) ? { forest: true } : {}),
    });
  }

  // Community Patch 4 2.0.52.4's twin props (worker/twin-props.js, CP4_ENGINE_UPDATES.md 12): at Normal and Complex
  // detail (Medium and High) the higher-priority copy of a doubled building shell is not drawn; it still collides.
  if (detailLevel >= 1 && !cpr && !mtm1Track) {
    const candidates = objects.flatMap((o, i) => {
      const box = sit.boxes[o.sitIndex];
      if (o.billboard || o.crushCar !== undefined || o.crushRecord !== undefined || !box || box.bvel || box.mass > 0 || !models[o.model]?.meshes?.length) return [];
      return [{ i, meshes: models[o.model].meshes, matrix: mtm2Sim.eulerToMatrix(box.theta, box.phi, box.psi, new Array(9)), pos: box.positionFt, priority: box.priority ?? 0 }];
    });
    const hidden = twinPropsHidden(candidates);
    if (hidden.size) {
      const drop = new Set([...hidden].map((k) => candidates[k].i));
      console.info(`Twin props: ${drop.size} not drawn`);
      for (let i = objects.length - 1; i >= 0; i--) if (drop.has(i)) objects.splice(i, 1);
    }
  }

  // Community Patch 4 beta 0.53's shadow shells (docs/CP4_EXE_ANALYSIS.md 13): the roofed buildings whose model the sun's
  // shadows leave out while the camera is inside one. Measured here, once a level, before the stadium joins the objects.
  const shadowShells = buildShadowShells(objects, sit.boxes, models, (box) => mtm2Sim.eulerToMatrix(box.theta, box.phi, box.psi, new Array(9)));

  // Community Patch 4's vegetation (WORLD\<stem>.VEG, docs/CP4_EXE_ANALYSIS.md 3): each species' model and far card, read
  // as the boxes' are, its instances by species (worker/cp4-world.js), and the trees the trucks run into. A tree above
  // the scenery detail is neither drawn nor met.
  let vegetation = null, vegWalls = null;
  if (level.vegetation) {
    const names = new Set(level.vegetation.species.flatMap((spec) => [spec.model, spec.farModel]).filter(Boolean).map(podPathTitle));
    await Promise.all([...names].map(loadModel));
    const modelOf = (name) => models[podPathTitle(name)] ?? null;
    vegetation = buildVegetation(level.vegetation, { detail: detailLevel, hasModel: (name) => !!modelOf(name), titleOf: podPathTitle });
    vegWalls = vegetationWalls(level.vegetation, modelOf, { detail: detailLevel });
  }

  // Backdrops are ordinary BIN assets with a special camera-centred draw policy.
  const backdrops = (sit.backdropModelNames ?? []).map(podPathTitle).filter(Boolean);
  // "Original backdrops" (Options, Advanced): the game's own backdrop, passed over an HD one (a model naming PNG art,
  // Community Patch 3) wherever an archive later in the order still has the original, and drawn in its RAW art.
  const legacyArt = new Set();
  for (const name of backdrops) {
    const original = originalBackdrops ? await originalBackdrop(vfs, name) : null;
    if (original) {
      models[name] = original;
      for (const mesh of original.meshes ?? []) if (mesh.textureName) legacyArt.add(mesh.textureName);
    } else await loadModel(name);
  }

  // Collision boxes (MTM2_PHYSICS.md 14.15): every solid box, sized by its model's vertex
  // bounds when it has one. Drawn or not does not matter; the same priority rule applies.
  const boundsOf = {};
  const collisionBoxes = [];
  for (const [sitIndex, box] of sit.boxes.entries()) {
    // A top-crush car's two parts are not boxes: the car has its own test (`topCrush` below).
    if (box.type === RAMP_TYPE || box.type === BOX_FOG || box.crushRole || !box.positionFt || !mtm2Sim.levelBoxCollides(box, detailLevel)) continue;
    const name = box.modelName ? podPathTitle(box.modelName) : "";
    if (name && !(name in boundsOf)) {
      const model = name in models ? models[name] : await loadModel(name);
      boundsOf[name] = model?.bounds ?? null;
    }
    // A CPR tree turns to the camera, so nothing fixed could match it: it is passed through (JSTrackViewer's rule).
    if (cpr && (box.type === CPR_TREE_TYPE || overRoad(box, name ? boundsOf[name] : null))) continue;
    collisionBoxes.push({
      positionFt: box.positionFt, theta: box.theta, phi: box.phi, psi: box.psi, sizeFt: box.sizeFt,
      mass: box.mass, type: box.type, priority: box.priority ?? 0, bounds: name ? boundsOf[name] : null, sitIndex,
      // Type 10 trains and Community Patch 3's type 13 movers travel along their bvel.
      bvel: (box.type === 10 || box.type === BOX_MOVING) && box.bvel ? [...box.bvel] : null,
      hitSound: box.hitSound ?? null, modelName: name,
      // Under the CommPatch4 and OpenMTM2 physics it is no box but a crush car, `car` its number (worker/sim-worker.js).
      ...(recordCars.has(sitIndex) ? { crush: { car: recordCars.get(sitIndex), sinkFt: models[name].crush.sinkFt } } : {}),
      ...(box.mass > 0 && models[name]?.physics ? { physics: models[name].physics } : {}),
    });
  }

  // Community Patch 4's triangle collision (OpenPhotex sim/cp4; docs/CP4_EXE_ANALYSIS.md 5, 11.2): each collidable model's
  // triangles in the game frame, and the surface type of each from its MODELS\<model>.SRF (-2 where none matches). The
  // session builds shapes from them only under the CommPatch4 physics; CP4's author published no source code.
  const collisionSoups = {};
  for (const name of new Set(collisionBoxes.map((b) => b.modelName).filter(Boolean))) {
    const soup = collisionSoupOfModel(models[name]);
    if (!soup) continue;
    // A .SRF counts only in the archive of the model's .BIN (CP4_ENGINE_UPDATES.md 5).
    const srfPath = `MODELS\\${name.replace(/\.[^.\\]*$/, "")}.SRF`;
    const srfHit = vfs.find?.(srfPath), binHit = vfs.find?.(`MODELS\\${name}`);
    const srfBytes = srfHit && binHit && srfHit.mount !== binHit.mount ? null : await vfs.read(srfPath);
    let surfaceTypes = null;
    if (srfBytes && srfBytes.length >= 1 && srfBytes.length <= 65535) {
      const srf = parseSrf(srfBytes);
      const codes = soup.textures.map((tex) => { const type = srfTypeOf(srf, tex); return type === null ? -2 : srfTypeCode(type); });
      surfaceTypes = Int16Array.from(soup.textureIndex, (ti) => (ti < 0 ? (srf.fallback ? srfTypeCode(srf.fallback) : -2) : codes[ti]));
    }
    collisionSoups[name] = { positions: soup.positions, surfaceTypes };
  }
  // Community Patch 4 beta 0.54 hotfix 2 (docs/CP4_EXE_ANALYSIS.md 20): an animated collision model collides by its
  // triangles where its frames put them, unless it is also a top-crush car's body or cab. Its key frames' soups; the
  // session poses them on the race clock (worker/sim-worker.js).
  const crushModels = new Set((sit.topCrush ?? []).flatMap((car) => [car.modelName, car.cabModelName]).filter(Boolean).map(podPathTitle));
  const keyframedSoups = {};
  for (const name of new Set(collisionBoxes.map((b) => b.modelName).filter(Boolean))) {
    if (crushModels.has(name)) continue;
    const kf = keyframedCollisionSoup(models[name]);
    if (kf) keyframedSoups[name] = kf;
  }

  // An MTM1 checkpoint's banner stands on two solid poles (as MTM1 plays; MTM2 makes a checkpoint no collision box at
  // all): each solid part of its model is an immovable box, the banner between them a cut-out the trucks pass under.
  // A CKBOX-style marker (CIRC1's CKBOX.BIN) is not drawn, and is passed through too.
  for (const [sitIndex, box] of mtm1Track ? sit.boxes.entries() : []) {
    if (box.type !== CHECKPOINT_TYPE || !box.modelName || !box.positionFt || isCheckpointMarker(box.modelName)) continue;
    if (!mtm2Sim.levelBoxCollides({ type: 0, priority: box.priority ?? 0 }, detailLevel)) continue;
    const name = podPathTitle(box.modelName);
    const model = name in models ? models[name] : await loadModel(name);
    const m = mtm2Sim.eulerToMatrix(box.theta, box.phi, box.psi, new Array(9));
    for (const part of solidParts(model)) {
      const c = [0, 1, 2].map((k) => (part.min[k] + part.max[k]) / 2), half = [0, 1, 2].map((k) => (part.max[k] - part.min[k]) / 2);
      const at = [0, 1, 2].map((r) => box.positionFt[r] + m[r * 3] * c[0] + m[r * 3 + 1] * c[1] + m[r * 3 + 2] * c[2]);
      collisionBoxes.push({
        positionFt: at, theta: box.theta, phi: box.phi, psi: box.psi, sizeFt: null, mass: 0, type: 0, priority: box.priority ?? 0,
        bounds: { min: half.map((v) => -v), max: half }, sitIndex, bvel: null, hitSound: null, modelName: name,
        // Not an MTM2 box: the checkpoint footprint rule (worker/sim-worker.js) leaves it as it is.
        checkpointPole: true,
      });
    }
  }

  const topCrush = [];
  for (const car of sit.topCrush ?? []) {
    const boundsFor = async (modelName) => {
      const name = modelName ? podPathTitle(modelName) : "";
      if (!name) return null;
      return (name in models ? models[name] : await loadModel(name))?.bounds ?? null;
    };
    topCrush.push({ ...car, bodyBounds: await boundsFor(car.modelName), cabBounds: await boundsFor(car.cabModelName) });
  }

  // Objects that make a sound of their own (SIT "@sound effect entries", second name): a train's
  // rumble, a crossing's bell, a stand's crowd. Moving ones carry on from the poses the sim sends.
  const soundObjects = [];
  for (const [sitIndex, box] of sit.boxes.entries()) {
    if (!box.loopSound || !box.positionFt) continue;
    soundObjects.push({ sitIndex, positionFt: box.positionFt, sound: box.loopSound, moving: box.type === 10 || box.type === BOX_MOVING, train: box.type === 10, model: box.modelName ? podPathTitle(box.modelName) : "" });
  }

  // Community Patch 3 lights (box type 12, ENGINE_LIMITS.md): the lamp head at box-local (0, hgt, 0) turned by the box's
  // matrix, and the lit pool `aimOff` along the box's horizontal facing, unnormalised (m3, m9 of its matrix), as the engine
  // places them. Only the first TRACK_LIGHTS_MAX in the SIT's order are kept (the engine's MAX_LIGHT_PROPS, Traxx 1.8's
  // engine rules; CP4_EXE_ANALYSIS.md 17.3). `axes` is the box's frame for the glow and cone: its x, y and z (the facing).
  const trackLights = [];
  for (const [sitIndex, box] of sit.boxes.entries()) {
    if (trackLights.length >= TRACK_LIGHTS_MAX) break;
    if (box.type !== BOX_LIGHT || !box.light || !box.positionFt) continue;
    const m = mtm2Sim.eulerToMatrix(box.theta, box.phi, box.psi, new Array(9));
    const [x, y, z] = box.positionFt;
    const l = box.light;
    trackLights.push({
      sitIndex, head: [x + l.hgt * m[1], y + l.hgt * m[4], z + l.hgt * m[7]], pool: [x + l.aimOff * m[2], z + l.aimOff * m[8]],
      facing: [m[2], m[5], m[8]], axes: [[m[0], m[3], m[6]], [m[1], m[4], m[7]], [m[2], m[5], m[8]]],
      rad: l.rad, color: l.color, glow: l.glow, glowRad: l.glowRad, coneLen: l.coneLen, coneRim: l.coneRim, coneBase: l.coneBase, bright: l.bright,
      allWx: l.allWx ?? 0,
    });
  }

  // Checkpoint models, for their extents (they are not collision boxes).
  for (const box of sit.boxes) {
    if (box.type !== 6 || !box.modelName) continue;
    const name = podPathTitle(box.modelName);
    if (name in boundsOf) continue;
    const model = name in models ? models[name] : await loadModel(name);
    boundsOf[name] = model?.bounds ?? null;
  }

  // Ramps (MTM2_PHYSICS.md 14.19): wedges whose tops the height query knows.
  const ramps = [];
  // Every ramp of the SIT's ramp section (more than CP4 holds only warns: game/cp4-limits.js).
  const rampBoxes = sit.boxes.filter((box) => box.type === RAMP_TYPE);
  for (const box of rampBoxes) {
    if (!box.positionFt) continue;
    const name = box.modelName ? podPathTitle(box.modelName) : "";
    if (name && !(name in boundsOf)) {
      const model = name in models ? models[name] : await loadModel(name);
      boundsOf[name] = model?.bounds ?? null;
    }
    ramps.push({ positionFt: box.positionFt, theta: box.theta, phi: box.phi, psi: box.psi, sizeFt: box.sizeFt, mass: box.mass, modernRamp: box.modernRamp, bounds: name ? boundsOf[name] : null });
  }

  progress("Loading terrain database");
  // The ground itself, once what stands on it is known: the game's own two triangles a cell, or with
  // "Smooth terrain" the drawn ground (game/terrain-relief.js), which keeps to the game's under all of that.
  // For a race in Snow the mesh also carries the snow that will lie on it (game/snow-cover.js), whatever ground is drawn.
  // A CART Precision Racing level (finer than the byte heightfield, its heights in feet) takes Smooth terrain only, and its
  // road keeps the ground under it the game's (the road layer is drawn over the terrain at the game's heights).
  if (cpr) visuals = { smoothing: !!visuals.smoothing };
  // A Community Patch 4 Spline or Full Map track is already on an 8 ft grid that the game drives on (docs/CP4_EXE_ANALYSIS.md):
  // it is drawn as that grid, with no Smooth terrain or snow cover over it, and its drawn ground is the game's.
  // A track format version 6 world of other than 256 cells (docs/EXTENSIONS.md "Track format version 6") is drawn as the
  // game's own ground too: the drawn ground, the snow cover and the maps over the world (game/terrain-relief.js,
  // game/snow-cover.js, game/ground-maps.js) are OpenMTM2's additions made for a 256-cell world, and are left out on it.
  const otherWorld = (level.cells ?? 256) !== 256;
  const fineTerrain = level.fineFt || otherWorld ? mtm2Sim.createTerrainFt(level.heightsFt, level.waterLevelFt, level.fineFt, level.cells ?? 256) : null;
  if (fineTerrain) visuals = { ...visuals, smoothing: false, snow: false };
  if (otherWorld) visuals = { ...visuals, cover: false, groundMap: false, puddles: false };
  let mesh, reliefData = null, snowData = null;
  let drawnGround = fineTerrain
    ? { heightAt: (x, z) => mtm2Sim.terrainHeightAt(fineTerrain, x, z), simAt: (x, z) => mtm2Sim.terrainHeightAt(fineTerrain, x, z), offsetAt: () => 0 }
    : createRelief({ heights: level.heights ?? level.heightsFt });
  // What stands over the ground and keeps the rain and the snow off it (game/ground-maps.js): a coarse
  // map, one sample per 32 ft terrain cell, from the ground boxes' own cell tops and the bounding boxes
  // of large static models. No triangle scan; only large models, at least a terrain cell wide.
  let cover = null, sampledGround = null;
  if (visuals.cover) {
    const boxes = [];
    for (const object of objects) {
      const bounds = models[object.model]?.bounds;
      if (object.billboard || object.type === 10 || object.type === BOX_MOVING || !bounds) continue;
      if (Math.min(bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2]) < COVER_MIN_WIDTH_FT) continue;
      boxes.push({ min: bounds.min, max: bounds.max, matrix: object.matrix });
    }
    const top = buildCoverMap({
      ra0: level.groundBoxes.ra0, ra1: level.groundBoxes.ra1, stepFt: level.groundBoxes.stepFt ?? 2, baseFt: level.groundBoxes.baseFt ?? 0,
      groundAt: drawnGround.heightAt, boxes, side: COVER_SIDE,
    });
    const shelter = buildShelterMap(top, drawnGround.heightAt, COVER_SIDE);
    if (shelter) cover = { side: COVER_SIDE, top, shelter };
  }
  progress("Loading courses");
  // Every course a truck may be put on: the primary one, and Professional's (MONSTER_EXE_ANALYSIS.md 9).
  const courses = [sit.primaryCourse, ...(sit.extendedCourses ?? [])].map((course) => course?.segments ?? []).filter((segments) => segments.length);
  if (visuals.smoothing || visuals.snow) {
    const data = buildReliefData({
      clr: level.clr, textureValues: level.textureValues, ra0: level.groundBoxes.ra0, ra1: level.groundBoxes.ra1, footprint: cells,
      objects: [...groundKeepouts({ objects, boxes: sit.boxes, ramps, models, groundAt: drawnGround.simAt }), ...cprRoadKeepouts(road?.sim.line)],
      courses,
    });
    if (visuals.smoothing) {
      reliefData = data;
      drawnGround = createRelief({ heights: level.heights ?? level.heightsFt, ...data });
    }
    if (visuals.snow) snowData = { calm: data.calm, held: data.smooth, shelter: cover?.shelter ?? null };
    const snow = snowData ? createSnowCover({ relief: drawnGround, ...snowData }) : null;
    const relief = buildReliefMesh({ heights: level.heights ?? level.heightsFt, clr: level.clr, lte: cpr ? null : level.lte, atlas, footprint: cells, hidden: boxHeld, relief: drawnGround, snow, sunVector: level.lvl.sunVector, courses, tileInset });
    mesh = { relief: { fine: relief.fine, coarse: relief.coarse }, hasLte: relief.hasLte };
    // The ground map's samples lie on the mesh's own: it reads the heights the mesh was cut from.
    sampledGround = relief.heightAtSample;
  } else if (level.fineFt) {
    // Community Patch 4 lights each 8 ft point of its own (game/cp4-fine-shade.js); a track format version 6 world, which
    // the engine does not load, keeps the .LTE between the corners.
    const fineShade = level.v6 ? null : cp4FineShade({ fineFt: level.fineFt, lte: level.lte, light: cp4GroundLight(lightWeather, level.lvl.sunVector, level.lvl.shadowIntensity) });
    mesh = buildFineTerrainMesh({ fineFt: level.fineFt, sub: 4, clr: level.clr, lte: level.lte, fineShade, atlas, hidden: boxHeld, tileInset, grid: level.cells ?? 256 });
  } else {
    mesh = buildTerrainMesh({ heights: level.heights, heightsFt: level.heightsFt, clr: level.clr, lte: cpr ? null : level.lte, atlas, footprint: cells, hidden: boxHeld, tileInset, grid: level.cells ?? 256 });
  }
  const groundMap = visuals.groundMap || visuals.puddles ? buildGroundMap(sampledGround ?? drawnGround.heightAt, GROUND_MAP_SIDE) : null;
  // The driven line holds the deepest puddles: the trucks have churned it into potholes.
  const puddles = visuals.puddles ? buildPuddleMap(groundMap, { side: GROUND_MAP_SIDE, waterLevelFt: level.waterLevelFt, wraps: !cells, courses }) : null;

  // The stadium (SIT "*** Stadium ***", MONSTER.EXE 0x564ca0): at cell (x, z), unrotated, at
  // the ground height of its footprint's low corner.
  if (sit.arena?.modelName) {
    const name = podPathTitle(sit.arena.modelName);
    models[name] = await loadModel(name);
    if (models[name]) {
      const terrain = level.heights ? mtm2Sim.createTerrain(level.heights, level.waterLevelFt) : mtm2Sim.createTerrainFt(level.heightsFt, level.waterLevelFt, level.fineFt, level.cells ?? 256);
      const xFt = sit.arena.x * 32, zFt = sit.arena.y * 32;
      if (!mtm1Stadium) {
        const y = mtm2Sim.groundHeightAt(terrain, xFt - sit.arena.sx * 16, zFt - sit.arena.sy * 16);
        objects.push({ model: name, type: "stadium", matrix: toSceneMatrix([1, 0, 0, 0, 1, 0, 0, 0, 1], [xFt, y, zFt]) });
      } else {
        // An MTM1 stadium (the block has the flag and the model, no place and no size; MTM1_STADIUM above).
        const [cx, cz] = MTM1_STADIUM.centreFt;
        const matrix = toSceneMatrix([1, 0, 0, 0, 1, 0, 0, 0, 1], [cx, mtm2Sim.groundHeightAt(terrain, cx, cz), cz]);
        for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) matrix[i] *= MTM1_STADIUM.scale;
        objects.push({ model: name, type: "stadium", matrix });
      }
    }
  }

  // Model textures: cutout where any face using the texture is a cutout face.
  const textureUse = new Map();
  for (const model of Object.values(models)) {
    for (const mesh of model?.meshes ?? []) {
      for (const name of mesh.textureFrames ?? [mesh.textureName]) {
        if (name) textureUse.set(name, (textureUse.get(name) ?? false) || mesh.cutout);
      }
    }
  }
  const modelTextures = {};
  // By stem, HD art first (worker/art-texture.js); a normal map rides along as `<stem>_N`. All are read at once and
  // kept in order: an undecodable texture draws as the mesh colour, and what comes after it in its row is left out.
  const loaded = await Promise.all([...textureUse].map(([name, cutout]) => Promise.all([
    settled(loadArtTexture(vfs, name, palettes, { cutout, legacyOnly: legacyArt.has(name) })), settled(loadNormalMap(vfs, name)), settled(loadAoMap(vfs, name)),
  ])));
  [...textureUse.keys()].forEach((name, i) => {
    const [image, normal, ao] = loaded[i];
    if (!image) return;
    if (image.value) modelTextures[name] = image.value;
    else missing.add(`ART\\${name}`);
    if (!normal) return;
    if (normal.value) modelTextures[`${artStem(name)}_N`] = normal.value;
    if (ao?.value) modelTextures[`${artStem(name)}_AO`] = ao.value;
  });

  progress("Loading vehicles");
  const { blimp, heli } = await loadRaceVehicles(mtm, truckPalettes);

  // A CPR track takes MTM2's sky and weathers.
  const sky = await loadSky(mtm, level, lightWeather, mtm1, { hdWeather });

  // The SIT's start grid, as a preview of where the trucks stand.
  const truckModels = {};
  const trucks = [];
  // A CPR grid names cars, which are not drawn: the race puts MTM2 trucks on it.
  for (const truck of cpr ? [] : sit.trucks.filter((t) => !t.playerSlot && t.positionFt)) {
    const file = podPathTitle(truck.name).toUpperCase();
    if (!(file in truckModels)) truckModels[file] = await buildTruckRender(vfs, file, palettes);
    if (!truckModels[file]) continue;
    const m = mtm2Sim.eulerToMatrix(truck.theta, truck.phi, truck.psi, new Array(9));
    trucks.push({ file, matrix: toSceneMatrix(m, truck.positionFt) });
  }
  // The trucks a race puts on the grid instead (the player's pick and the CPU trucks).
  await buildTrucks(truckModels, truckFiles, (file) => cachedTruckRender(mtm, file, truckPalettes));

  let gridSlots = sit.trucks.filter((t) => !t.playerSlot && t.positionFt).slice(0, cpr ? MAX_GRID : undefined);
  if (cpr) {
    // A CPR slot is a car's, a few inches over the road; an MTM2 slot holds a truck's body GRID_RIDE_FT over the ground.
    gridSlots = gridSlots.map((t) => ({ ...t, positionFt: [t.positionFt[0], cprGround.height(t.positionFt[0], t.positionFt[2]) + GRID_RIDE_FT, t.positionFt[2]] }));
  }
  const course = sit.primaryCourse?.segments ?? [];
  const grid = gridSlots.map((t) => ({ file: podPathTitle(t.name).toUpperCase(), pos: t.positionFt, heading: t.psi }));
  const checkpoints = mtm2Sim.buildCheckpoints(cpr ? cprLapCheckpointBoxes(sit.boxes, sit.primaryCourse?.segments ?? []) : sit.boxes, (name) => {
    const b = boundsOf[podPathTitle(name)];
    return b ? [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]] : null;
  });
  const replayBoxes = replayBoxOrder(sit.boxes);
  // Community Patch 4's lakes as the engine keeps them; beta 0.53's waterfalls (worker/cp4-falls.js) are built on the
  // terrain and these lakes, their mist after the SIT's fog volumes and their sounds after the SIT's looping ones.
  const keptLakes = lakesOf(level);
  const sitFog = cpr ? [] : fogVolumesOf(sit.boxes);
  const trackFalls = level.falls ? await buildTrackFalls(level, {
    heights: fallHeights(level), tileMap: level.lakes?.tileMap ?? null, waterLevelFt: level.waterLevelFt,
    lakes: (keptLakes?.bodies ?? []).map((b) => ({ id: b.id, height: Math.round(b.levelFt * 2) })),
    sitVolumes: sitFog, used: soundObjects.length, weather, player: gridSlots[0]?.positionFt ?? null,
    animations: level.falls.status === 0 && level.falls.falls.some((f) => f.textureName) ? await trackAnimations(vfs, level) : [],
    loadImage: (name) => loadArtTexture(vfs, name, palettes).catch(() => null), loadRipple: () => loadWaterFrames(vfs),
    droplets: waterfallDroplets,
  }) : { falls: null, fogVolumes: sitFog, sounds: [], notices: [] };
  soundObjects.push(...trackFalls.sounds);
  return {
    problems: [...missing].sort(),
    /** Messages to show as the race begins, `{ text, args }` (an arg `{ tag }` is translated too): the waterfalls' (CP4_EXE_ANALYSIS.md 12.1.3). */
    // A version 6 track's .TXV warnings (a formatVersion above 6 may need a newer build: the specification's 5.2).
    notices: [...(level.v6?.warnings ?? []).map((w) => ({ text: msg("Track format: <<1>>"), args: [w] })), ...(level.notices ?? []), ...trackFalls.notices],
    title: level.title,
    /** The level's music file in MUSIC.POD (the LVL names it), e.g. "farm.wav"; null when it names none. */
    musicName: level.lvl.musicName ?? null,
    /** The track's own sky, haze and light (game/ambience.js), or null: the weather scene applies its haze and light in Clear weather. */
    ambience: level.ambience ?? null,
    trackName: sit.trackName,
    // The atlas with its layout (worker/terrain-mesh.js `buildTerrainAtlas`): a tile of `tileSide` texels a slot, `padding` around each.
    terrain: {
      ...mesh, atlas: { rgba: atlas.rgba, width: atlas.width, height: atlas.height, tileSide: atlas.tileSide, padding: atlas.padding, slots: atlas.rects.length, stacks: terrainStacks },
      normalAtlas: normalAtlas ? { rgba: normalAtlas.rgba, width: normalAtlas.width, height: normalAtlas.height } : null,
      detail: terrainDetail,
    },
    /** What the drawn ground is made from besides the heights (game/terrain-relief.js), or null when it is the game's own. */
    relief: reliefData,
    /** What the settled snow's depth is made from besides the drawn ground (game/snow-cover.js), or null when the race is not in Snow. */
    snowCover: snowData,
    /** Community Patch 4's water detail (`loadWaterDetail`), or null where the track has none. */
    waterDetail,
    /** The drawn ground's height, `side` x `side` samples over the world (game/ground-maps.js), or null. */
    groundMap: groundMap ? { side: GROUND_MAP_SIDE, heights: groundMap } : null,
    /** What stands over the ground, the same samples: `top` its height and `shelter` where the ground is under cover (game/ground-maps.js), or null where nothing does. */
    cover,
    /** Where rain stands, the same samples (game/ground-maps.js), or null. */
    puddles: puddles ? { side: GROUND_MAP_SIDE, depth: puddles } : null,
    groundBoxes,
    /** CPR's road layer for drawing (worker/cpr-road.js), or null. */
    road: road?.render ?? null,
    game: sit.origin,
    /** Whether the ground tiles are drawn with the two-pixel overlap. */
    tileOverlap: tileInset > 0,
    // A copy: a VFS read may be a view into a whole archive, which must not be transferred.
    heights: level.heights ? level.heights.slice() : null,
    /** Corner heights in feet, on a level whose heightfield is finer than MTM2's (then `heights` is null). */
    heightsFt: level.heightsFt,
    /** Community Patch 4's 8 ft grid in feet (a Spline or Full Map track), which the simulation drives on, or null. */
    fineFt: level.fineFt,
    terrainMode: level.terrainMode,
    /**
     * The world (docs/EXTENSIONS.md "Track format version 6"): `worldCells` a side and `worldFt` (32 x worldCells), 256
     * and 8192 but on a version 6 track. Everything that wraps or reads a grid takes them from here.
     */
    worldCells: level.cells ?? 256, worldFt: level.worldFt ?? 8192,
    /** A version 6 track's .TXV keys (step, base), or null. */
    formatV6: level.v6 ? { step: level.v6.terrainHeightStep, base: level.v6.terrainHeightBase, heightMap: level.v6.terrainHeightMap } : null,
    /**
     * Community Patch 4's lakes: `tileMap` (65536 tile ids, x + z * 256), `levelFt[id]` each lake's surface in feet,
     * and `bodies` for drawing ({ id, levelFt, reflective, box }). Null for none.
     */
    lakes: withSheets(keptLakes, drawnGround.heightAt, level.waterLevelFt ?? null),
    /**
     * Community Patch 4's fog volumes (game/fog-volumes.js `fogVolumeOf`): the SIT's type 14 boxes, then beta 0.53's
     * waterfall mist (`withFallMists`), at most 64 in all, each with the drawn ground under it (`withFogGround`).
     */
    fogVolumes: withFogGround(trackFalls.fogVolumes, drawnGround.heightAt),
    /** Community Patch 4 beta 0.53's waterfalls for render/waterfalls.js (worker/cp4-falls.js `buildTrackFalls`), or null. */
    falls: trackFalls.falls,
    /** Community Patch 4's vegetation by species (worker/cp4-world.js `buildVegetation`), or null. */
    vegetation,
    waterLevelFt: level.waterLevelFt,
    /** A stadium level: no sky, no wrap, only the stadium's cells drawn. */
    stadium: cells,
    /** The LVL's sun direction (16.16, game frame), or null. */
    sunVector: level.lvl.sunVector,
    models,
    soundObjects, trackLights,
    modelTextures,
    objects,
    /** Community Patch 4 beta 0.53's shadow shells (worker/cp4-world.js `buildShadowShells`), game feet. */
    shadowShells,
    blimp, heli, rex: await loadRex(mtm, truckPalettes),
    /**
     * The game's box table in order, as SIT box indexes: the replay's object numbers count these. The game keeps type 99
     * ramps and top-crush cars in tables of their own (MONSTER_EXE_ANALYSIS.md section 4), so on Mud Pie, the drag strips
     * and DEMO, whose SITs start with ramps, object n is not SIT box n.
     */
    replayBoxes,
    /** Where each of those boxes started (x, y, z feet, theta, phi, psi): the replay file's `Original object locations`. */
    originals: replayBoxes.map((i) => sit.boxes[i]).map((b) => (b.positionFt ? [b.positionFt[0], b.positionFt[1], b.positionFt[2], b.theta ?? 0, b.phi ?? 0, b.psi ?? 0] : [0, 0, 0, 0, 0, 0])),
    backdrops,
    truckModels,
    trucks,
    sky,
    /**
     * The start lights' fill colours (MONSTER_EXE_ANALYSIS.md 6.1): level palette indices 0
     * (off), 1 (the red lamps' colour) and 2 (the green lamps'), as RGB; on an MTM1 track MTM1's own,
     * 0x9c and 0xd6 (MTM1_MONSTER_EXE_ANALYSIS.md 5.6), whose palettes hold black at 2.
     */
    startLightColours: level.palette ? (mtm1Track ? MTM1_START_LIGHT_INDICES : START_LIGHT_INDICES).map((i) => Array.from(level.palette.subarray(i * 3, i * 3 + 3))) : null,
    /** The drag tree's lamp colours (game/drag-tree-face.js `TREE_FACE_INDICES`): level palette index to RGB. */
    dragTreeColours: level.palette ? Object.fromEntries(TREE_FACE_INDICES.map((i) => [i, Array.from(level.palette.subarray(i * 3, i * 3 + 3))])) : null,
    /** For the simulation worker (copies; the render arrays are transferred separately). */
    sim: {
      clr: level.clr.slice(),
      textureValues: level.textureValues.slice(),
      ra0: level.groundBoxes.ra0 ? level.groundBoxes.ra0.slice() : null,
      ra1: level.groundBoxes.ra1 ? level.groundBoxes.ra1.slice() : null,
      // The ground boxes' faces: a tire on or in a box takes its top's texture (OpenPhotex `groundBoxWordAt`).
      cl0: level.groundBoxes.ra0 && level.groundBoxes.cl0 ? level.groundBoxes.cl0.slice() : null,
      /**
       * A track format version 6 track's ground boxes (the specification's 8.3): `groundBoxDepth` 16 for u16 layers,
       * `groundBoxStepFt` the feet a step (2, or 1 / terrainHeightStep) and `groundBoxBaseFt` the base. Absent: MTM's.
       */
      ...(level.v6 ? { groundBoxDepth: level.groundBoxes.depth, groundBoxStepFt: level.groundBoxes.stepFt, groundBoxBaseFt: level.groundBoxes.baseFt } : {}),
      worldCells: level.cells ?? 256,
      boxes: collisionBoxes,
      /** Each collidable model's triangles and .SRF surface types, for the CommPatch4 physics (`collisionSoups` above). */
      collisionSoups,
      /** Each animated collision model's key frames as soups and its frame time (16.16 s), for the CommPatch4 physics. */
      keyframedSoups,
      /**
       * A track made for Community Patch 4: it has a DATA\<stem>.TXV record (worker/level-load.js). Its placed models
       * collide by their triangles under the OpenMTM2 physics too (ui/screens/race.js), not only under CommPatch4.
       */
      cp4Track: !!level.txv,
      /** The top-crush cars (MTM2_PHYSICS.md 14.27), each with its two models' bounds. */
      topCrush,
      ramps,
      /** The primary course's straights (MTM2_PHYSICS.md 12); the session builds the arcs. */
      course: courseOf(sit.primaryCourse),
      /**
       * Course 2, the SIT's first extended course, or null: on Professional the game puts every truck on it when it has
       * segments (0x552c.., and again when a truck strays, 0x486630), else on course 1 (MONSTER_EXE_ANALYSIS.md 9).
       */
      proCourse: sit.extendedCourses?.[0]?.segments?.length ? courseOf(sit.extendedCourses[0]) : null,
      /**
       * The courses MTM2's trucks race (MONSTER_EXE_ANALYSIS.md 9): the game keeps the SIT's courses as course 0 (the
       * primary one, the map's outline), 1 and 2 (its first two extended courses), and puts every truck on course 1, or
       * on course 2 on Professional when it has segments. Null where the SIT has no such course: a level without
       * extended courses races its primary one (the port's; the game's course 1 would be empty). Drag strips keep their
       * lanes (`course`, `proCourse`), CPR its own courses.
       */
      raceCourse: mtm2Courses[1] ?? null,
      proRaceCourse: mtm2Courses[2] ?? null,
      /** Every course of an MTM2 SIT (null where one is empty), for a truck cut off from its own (game/course-route.js). */
      routeCourses: mtm2Courses,
      sonicTrack: !!sit.sonicTrack,
      /** CPR's grid stands part way round the course, not at its first straight: each truck starts on the straight it is on. */
      startOnNearestSegment: cpr,
      /** The start grid in file order (game feet), each with its truck file. */
      /** CPR: the road's triangles with their surface values, and its walls as boxes (worker/cpr-road.js). */
      road: road?.sim.road ?? null,
      // Community Patch 4's trees as static walls (worker/cp4-world.js `vegetationWalls`) on an MTM2 track.
      walls: road?.sim.walls ?? (vegWalls?.length ? vegWalls : null),
      cprLine: road?.sim.line ?? null,
      // A Summit Rumble whose slots all stand far from its zone starts inside the zone (game/race-setup.js `rumbleGrid`).
      grid: sit.trackTypeCode === 4 && !cpr ? rumbleGrid(grid, checkpoints[0]?.gate) : grid,
      /** The checkpoints, gate and detector (MONSTER_EXE_ANALYSIS.md 6.2), sized by their models. */
      checkpoints,
      /** Community Patch 4 2.0.52.4's checked race rules (worker/level-load.js, game/cpx-rules.js), or null. */
      raceRules: level.raceRules ?? null,
      start: trucks.length ? {
        file: trucks[0].file,
        pos: sit.trucks.find((t) => !t.playerSlot && t.positionFt)?.positionFt ?? null,
        heading: sit.trucks.find((t) => !t.playerSlot && t.positionFt)?.psi ?? 0,
      } : gridSlots.length ? { file: null, pos: gridSlots[0].positionFt, heading: gridSlots[0].psi ?? 0 } : null,
    },
    /** A sensible first view: the start of the first course straight, in game feet. */
    viewpoint: course.length ? { start: course[0].startFt, end: course[0].endFt } : null,
  };
}

const OLD_MTM_SKY = "CLOUDY2";

/** Whether a model's art is HD (a face naming a PNG or TGA): Community Patch 3's backdrops are. */
const hdArt = (model) => (model?.meshes ?? []).some((mesh) => /\.(PNG|TGA)$/i.test(mesh.textureName ?? ""));

/** The first `MODELS\<name>` in the lookup order whose art is not HD, decoded, or null when every one is. */
export async function originalBackdrop(vfs, name) {
  const path = normalizePodPath(`MODELS\\${podPathTitle(name)}`);
  for (const mount of vfs.mounts ?? []) {
    const entry = mount.archive.entries.find((e) => e.normalizedName === path);
    if (!entry) continue;
    try {
      const model = decodeModel(await mount.readEntry(entry), podPathTitle(name));
      if (model && !hdArt(model)) return model;
    } catch { /* not a model: the next */ }
  }
  return null;
}

/**
 * A track's script: its SIT bytes, or for a 4x4 Evolution 1 Lite track (`.LTE`, docs/EVO2_EXE_ANALYSIS.md 5b) the SIT it
 * holds and the track itself (`lite`: its base world and terrain grids).
 */
async function readTrackScript(vfs, sitPath) {
  const bytes = await vfs.read(sitPath);
  if (!bytes || !/\.LTE$/i.test(sitPath)) return { sitBytes: bytes, lite: null };
  const lite = parseEvoLte(bytes, sitPath);
  return { sitBytes: lite.sitBytes, lite };
}

/** Just a track's sky for a weather, when the weather changes in a race (GOLD mode). */
export async function buildSky(vfs, sitPath, weather, mtm1 = MTM1_DEFAULTS, { hdWeather = false, txvAmbience = {} } = {}) {
  if (/\.LVL$/i.test(sitPath)) return (await withMtm1Sky(vfs, { sky: await buildTvSky(vfs, sitPath) }, weather, mtm1)).sky;
  const { sitBytes } = await readTrackScript(vfs, sitPath);
  if (sitBytes && isEvoSit(sitBytes)) return (await withMtm1Sky(vfs, { sky: await buildEvoSky(vfs, sitPath, sitBytes, weather, { hdWeather }) }, weather, mtm1)).sky;
  const level = await loadLevel(vfs, sitPath);
  level.ambience = chosenAmbience(level.ambience, txvAmbience);
  return loadSky(level.sit.origin === "CPR" ? vfs.scoped?.("MTM") ?? vfs : vfs, level, weather, mtm1, { hdWeather });
}

/**
 * The sky texture as the game draws it: the level's sky (or the weather's), its 16 colours
 * taken from entries 192-207 of the sky's .ACT and placed at entries 230-245 of the level
 * palette, which is where the sky art's indices point. Cloudy weather greys them (the game's
 * weights are not traced; a plain average here).
 */
export async function loadSky(vfs, level, weather = 0, mtm1 = MTM1_DEFAULTS, { hdWeather = false, weatherArt = loadWeatherArt } = {}) {
  // The track's own sky (game/ambience.js: its .TXV's gradient and picture), in Clear weather; the other weathers keep theirs.
  const own = level.ambience;
  if (weather === 0 && own?.sky) {
    // Any size (`loadPlainImage`): a panorama is not square, which HD art must be.
    const image = own.skyImage ? await loadPlainImage(vfs, own.skyImage.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "")) : null;
    // A picture without sky colours (or with "Track sky colors" off) lies over the level's own sky.
    if (own.skyTop || own.skyBottom) return ambientSky(own, image);
    const under = await loadSky(vfs, { ...level, ambience: null }, weather, { ...mtm1, sky: false }, { hdWeather, weatherArt });
    return image ? ambientSky(own, image, under) : under;
  }
  // "MTM1 sky", in the weathers that bring no sky of their own (Rain, Dusk and Night do): an MTM1 track's own, and
  // EARTHSKY on any other track (or an MTM1 track whose sky is not of that kind), where an archive has its files.
  if (mtm1?.sky === true && !weatherSkyStem(weather, null)) {
    const flat = (level.sit.origin === "MTM1" ? await loadFlatSky(vfs, level) : null) ?? await loadEarthSky(vfs);
    if (flat) return flat;
  }
  let stem = level.sky ? level.sky.name.replace(/\.RAW$/, "") : null;
  // CPR's levels are type 4 too: they take the same MTM2 sky.
  if (level.lvl.levelType === OLD_MTM_LEVEL || level.sit.origin === "CPR") stem = OLD_MTM_SKY;
  stem = weatherSkyStem(weather, stem);
  if (!stem || !level.palette) return null;
  // Community Patch 3 HD sky art (AUTHORING_HD_ART.md §4): with "CP3 HD weather" the WeatherArt folder's, or the port's
  // own copy (worker/weather-art.js); then an archive's ART\<stem>.PNG or .TGA. Cloudy greys it, as the engine does.
  const hd = await loadHdSky(vfs, stem, weather, { on: hdWeather, weatherArt });
  if (hd) return hd;
  let raw = await vfs.read(`ART\\${stem}.RAW`);
  let act = await vfs.read(`ART\\${stem}.ACT`);
  if (!raw || !act) {
    raw = await vfs.read(`ART\\${OLD_MTM_SKY}.RAW`);
    act = await vfs.read(`ART\\${OLD_MTM_SKY}.ACT`);
  }
  if (!raw || !act || !rawTextureSide(raw.length)) return null;
  const palette = level.palette.slice();
  const colours = decodeActPalette(act);
  if (!colours) return null;
  palette.set(colours.subarray(192 * 3, 208 * 3), 230 * 3);
  if (plainWeather(weather) === 1) {
    for (let i = 230 * 3; i < 246 * 3; i += 3) {
      const grey = Math.trunc((palette[i] + palette[i + 1] + palette[i + 2]) / 3);
      palette[i] = palette[i + 1] = palette[i + 2] = grey;
    }
  }
  const image = decodeRawTexture(raw, palette);
  return { name: stem, width: image.width, height: image.height, rgba: image.rgba };
}

/** A SIT course's straights as the session takes them (MTM2_PHYSICS.md 12; the session builds the arcs). */
function courseOf(course) {
  return (course?.segments ?? []).map((g) => ({
    startFt: g.startFt, endFt: g.endFt, ctype: g.ctype, cspeedType: g.cspeedType, cdecPoint: g.cdecPoint,
    cspeed: g.cspeed, speedLimit: g.speedLimit, trackWidthFt: g.trackWidthFt || DEFAULT_TRACK_WIDTH_FT,
  }));
}

/** `{ value }` when `promise` resolves, null when it rejects: one load's failure leaves the others standing. */
export const settled = (promise) => promise.then((value) => ({ value }), () => null);

/** Every ArrayBuffer in a build result, for postMessage's transfer list. */
export function transferablesOf(result) {
  const out = new Set();
  const visit = (value) => {
    if (!value || typeof value !== "object") return;
    if (ArrayBuffer.isView(value)) { out.add(value.buffer); return; }
    for (const v of Array.isArray(value) ? value : Object.values(value)) visit(v);
  };
  visit(result);
  return [...out];
}
