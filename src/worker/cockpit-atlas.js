/*
  Community Patch 4 beta 0.56's default cockpits (cockpit_hipol.pod, cockpit_lopol.pod and the like), made ready to draw.
  The exporter bakes the whole cab into a few pictures (`_DEFAULT0` to `_DEFAULT5`, the wheel's `_DEFAULTW`, the
  shifter's `_DEFAULTS`), so what the earlier cockpit had as parts of its own is told here by where it is on the model:

  - The shine mask. A normal map's alpha takes the shine away (CP3_EXE_ANALYSIS.md 6: opaque is flat); these files have
    it the other way round, chrome 255 and rubber 0, so the padding would shine and the metal would not. The wheel's
    grip tells which way a file has it; where it is reversed the maps are turned over.
  - The six small needles are part of the cab's picture: a mesh of their own (`auxiliaryNeedle`), to be lit with the
    headlights. Where they are is from OpenMetalCrush PR #48 by och-dx.
  - The gear letters. The print on the shifter's plate is a few texels a letter, at another place in every export. Each
    lamp model stands on its letter and has a clear picture of it (`_DEFAULTL`): that is drawn, in the gear's own colour
    (`printedLamp`), instead of a plain disc.

  The files are never changed. Pure. Mirrored in OpenMetalCrush omc-assets `cockpit_atlas.rs`.
*/
import { artStem } from "./art-texture.js";

const CAB = "_DEFAULT_CP.BIN", WHEEL = "_DEFAULT_CPW.BIN", LAMP_MODEL = /^_DEFAULT_CPL[PRN123]\.BIN$/;
/** The pictures the cab, its wheel and its shifter are baked into. */
export const ATLAS_STEMS = Object.freeze(["_DEFAULT0", "_DEFAULT1", "_DEFAULT2", "_DEFAULT3", "_DEFAULT4", "_DEFAULT5", "_DEFAULTW", "_DEFAULTS"]);
/** The picture with the instruments' side of the cab. */
const DASH_STEM = "_DEFAULT1";

const stemOf = (mesh) => artStem(mesh.textureName ?? "");
/** Whether the models are a default cockpit baked into atlases. */
export const isAtlasCockpit = (models) => !!models[CAB]?.meshes?.some((mesh) => stemOf(mesh) === DASH_STEM);

const VALUES = 9;
const corner = (positions, t, k) => [positions[t * VALUES + k * 3], positions[t * VALUES + k * 3 + 1], positions[t * VALUES + k * 3 + 2]];

// ---- The shine mask --------------------------------------------------------------------------------------------

/** The wheel's rim, feet from its axis: the grip and nothing else but a few clips. */
const RIM_FT = 1.64;

/** Whether the grip's normal map has an alpha that says "shiny" to the engine: the file's mask is the other way round. */
export function shineReversed(wheel, textures) {
  let grip = 0, clear = 0;
  for (const mesh of wheel?.meshes ?? []) {
    const map = textures[`${stemOf(mesh)}_N`];
    if (stemOf(mesh) !== "_DEFAULTW" || !map) continue;
    for (let t = 0; t < mesh.positions.length / VALUES; t++) {
      if (![0, 1, 2].every((k) => Math.hypot(...corner(mesh.positions, t, k).slice(0, 2)) > RIM_FT)) continue;
      const at = (axis) => (mesh.uvs[t * 6 + axis] + mesh.uvs[t * 6 + 2 + axis] + mesh.uvs[t * 6 + 4 + axis]) / 3;
      const x = Math.min(map.width - 1, Math.max(0, Math.floor(at(0) * map.width))), y = Math.min(map.height - 1, Math.max(0, Math.floor(at(1) * map.height)));
      grip++;
      if (map.rgba[(y * map.width + x) * 4 + 3] < 64) clear++;
    }
  }
  return grip > 0 && clear * 2 > grip;
}

function turnedOver(map) {
  const rgba = new Uint8ClampedArray(map.rgba);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255 - rgba[i];
  return { ...map, rgba };
}

// ---- The small needles -----------------------------------------------------------------------------------------

/** Each small needle's axis in the cab, feet in the scene's frame (OpenMetalCrush PR #48). */
const NEEDLE_HUBS = [[3.274, 1.813, -4.825], [3.884, 1.852, -4.578], [4.07, 1.563, -4.085], [3.508, 0.812, -4.632], [3.946, 0.887, -4.283], [3.498, 0.273, -4.235]];
const isNeedle = (mesh, t) => NEEDLE_HUBS.some(([a, b, c]) => [0, 1, 2].every((k) => {
  const [x, y, z] = corner(mesh.positions, t, k);
  return Math.abs(x - a) <= 0.047 && y - b >= -0.08 && y - b <= 0.225 && Math.abs(z - c) <= 0.06;
}));

function splitNeedles(mesh) {
  if (stemOf(mesh) !== DASH_STEM) return [mesh];
  const needles = [], rest = [];
  for (let t = 0; t < mesh.positions.length / VALUES; t++) (isNeedle(mesh, t) ? needles : rest).push(t);
  if (!needles.length) return [mesh];
  const pick = (values, per, keep) => {
    const out = new Float32Array(keep.length * per);
    keep.forEach((t, i) => out.set(values.subarray(t * per, (t + 1) * per), i * per));
    return out;
  };
  const of = (keep, extra) => ({ ...mesh, positions: pick(mesh.positions, 9, keep), normals: pick(mesh.normals, 9, keep), uvs: pick(mesh.uvs, 6, keep), ...extra });
  return [of(rest), of(needles, { auxiliaryNeedle: true })];
}

// ---- The gear letters ------------------------------------------------------------------------------------------

/** The name the lamps' picture without its own colour goes by. */
export const LAMP_PICTURE = "GEARLAMP";
/** A lamp's picture as grey: its letter and ring are red on near black, so its red is how much of the print there is. */
function greyPicture(picture) {
  const rgba = new Uint8ClampedArray(picture.rgba);
  for (let i = 0; i < rgba.length; i += 4) rgba[i + 1] = rgba[i + 2] = rgba[i];
  return { ...picture, rgba };
}

// ---- All of it -------------------------------------------------------------------------------------------------

/**
 * The cockpit's `models` and `textures` (worker/cockpit3d.js), prepared; as they are for any other cockpit. A layout that
 * draws another cab, wheel or lamp keeps what that one has.
 */
export function prepareAtlasCockpit(layout, models, textures) {
  if (!isAtlasCockpit(models)) return { models, textures };
  const cab = models[CAB], outModels = { ...models }, outTextures = { ...textures };
  if (shineReversed(models[WHEEL], textures)) {
    for (const stem of ATLAS_STEMS) if (textures[`${stem}_N`]) outTextures[`${stem}_N`] = turnedOver(textures[`${stem}_N`]);
  }
  for (const lamp of layout.gearLamps) {
    const model = lamp?.model && models[lamp.model], from = model?.meshes?.[0]?.textureName;
    if (!LAMP_MODEL.test(lamp?.model ?? "") || !textures[from]) continue;
    outTextures[LAMP_PICTURE] ??= greyPicture(textures[from]);
    outModels[lamp.model] = { ...model, meshes: model.meshes.map((mesh) => (mesh.textureName === from ? { ...mesh, textureName: LAMP_PICTURE, printedLamp: true } : mesh)) };
  }
  outModels[CAB] = { ...cab, meshes: cab.meshes.flatMap(splitNeedles) };
  return { models: outModels, textures: outTextures };
}
