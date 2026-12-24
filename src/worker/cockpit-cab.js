/*
  Community Patch 4's default cab (`MODELS\_DEFAULT_CP.BIN`), made ready to draw without flicker (OpenMetalCrush
  track_scene.rs `default_cab_details`, `separate_default_cab_surfaces`). The model has faces that lie exactly on each
  other, which fight as the camera moves; the parts known to are set apart by half a step of the model's own units, and
  the small dials of its atlas picture become a mesh of their own, so that they can be lit with the headlights. Only this
  cab, as the patch ships it: any other cockpit is drawn as its file has it. The file itself is never changed. Pure.

  A mesh has nine positions a triangle, in feet in the scene's frame (z mirrored); see models.js.
*/
import { artStem } from "./art-texture.js";

export const DEFAULT_CAB = "_DEFAULT_CP.BIN";
export const isDefaultCab = (name) => String(name ?? "").toUpperCase() === DEFAULT_CAB;

/** Feet per unit of the cab's vertices, both low bits kept (magnify 65535). */
export const CAB_VERTEX_STEP = 65536 / (65535 * 256);
const VALUES = 9;

/** The atlas picture's fourths a triangle must be in, and the box (feet, scene frame) of the instruments. */
const insideTile = (uvs, at, u, v) => {
  for (let i = at; i < at + 6; i += 2) if (!(uvs[i] >= u / 4 && uvs[i] <= (u + 1) / 4 && uvs[i + 1] >= v / 4 && uvs[i + 1] <= (v + 1) / 4)) return false;
  return true;
};
const insideBox = (positions, at, min, max) => {
  for (let i = 0; i < VALUES; i++) if (!(positions[at + i] >= Math.fround(min[i % 3]) && positions[at + i] <= Math.fround(max[i % 3]))) return false;
  return true;
};
/** Oil, water, volts, fuel, boost, transmission temperature and line pressure: the atlas' first seven tiles, in the dash alone. */
const isGauge = (mesh, t) => insideBox(mesh.positions, t * VALUES, [1.25, 2.0, -2.8], [2.25, 3.35, -2.3])
  && [0, 1, 2, 3, 4, 5, 6].some((i) => insideTile(mesh.uvs, t * 6, i % 4, i >> 2));
/** The older export's switch decal, in the plane of the metal under it; the later one has it a step nearer already. */
const isFlatSwitch = (mesh, t) => insideTile(mesh.uvs, t * 6, 3, 1) && insideBox(mesh.positions, t * VALUES, [-2.22, 2.54, -2.951], [-1.77, 2.91, -2.947]);

/** The triangles `keep` of a mesh as a mesh. */
function meshOf(mesh, keep, extra = {}) {
  const pick = (values, per) => {
    const out = new Float32Array(keep.length * per);
    keep.forEach((t, i) => out.set(values.subarray(t * per, (t + 1) * per), i * per));
    return out;
  };
  return { ...mesh, positions: pick(mesh.positions, 9), normals: pick(mesh.normals, 9), uvs: pick(mesh.uvs, 6), ...extra };
}

/** Lifts the old switch decal half a legacy step (1/256 ft) to the driver, and gives the small dials their own mesh (`auxiliaryGauge`). */
function splitAtlas(meshes, textures, side) {
  return meshes.flatMap((mesh) => {
    const image = mesh.textureName && textures?.[mesh.textureName];
    if (artStem(mesh.textureName ?? "") !== "CPD_ATLAS" || image?.width !== side || image?.height !== side) return [mesh];
    const gauges = [], rest = [], out = { ...mesh, positions: new Float32Array(mesh.positions) };
    for (let t = 0; t < mesh.positions.length / VALUES; t++) {
      if (isFlatSwitch(mesh, t)) for (let v = 2; v < VALUES; v += 3) out.positions[t * VALUES + v] += 1 / 256;
      (isGauge(mesh, t) ? gauges : rest).push(t);
    }
    if (!gauges.length) return [out];
    return [...(rest.length ? [meshOf(out, rest)] : []), meshOf(out, gauges, { auxiliaryGauge: true })];
  });
}

/** A vertex in the model's own whole units, z as the file has it. */
const rawVertex = (positions, at) => [Math.round(positions[at] / CAB_VERTEX_STEP), Math.round(positions[at + 1] / CAB_VERTEX_STEP), Math.round(-positions[at + 2] / CAB_VERTEX_STEP)];
function rawBounds(positions, triangles) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const t of triangles) {
    for (let v = 0; v < VALUES; v += 3) {
      const raw = rawVertex(positions, t * VALUES + v);
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], raw[k]); hi[k] = Math.max(hi[k], raw[k]); }
    }
  }
  return { lo, hi };
}
/** The mesh's triangles by the piece they belong to, two joined where they share a vertex: a whole wire or bezel moves as one. */
function connectedPieces(positions) {
  const count = positions.length / VALUES;
  const parent = Array.from({ length: count }, (_, i) => i), at = new Map();
  const root = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let t = 0; t < count; t++) {
    for (let v = 0; v < VALUES; v += 3) {
      const key = rawVertex(positions, t * VALUES + v).join();
      if (at.has(key)) parent[root(t)] = root(at.get(key)); else at.set(key, t);
    }
  }
  const pieces = new Map();
  for (let t = 0; t < count; t++) { const r = root(t); if (!pieces.has(r)) pieces.set(r, []); pieces.get(r).push(t); }
  return [...pieces.values()];
}

/** The seven small dials' bezels in the later export, in the model's units: the lowest and highest corner of each. */
const BEZELS = [
  [[329, 725, 665], [427, 817, 760]], [[408, 744, 631], [505, 833, 727]], [[483, 763, 601], [576, 845, 696]],
  [[357, 599, 649], [456, 696, 748]], [[432, 620, 614], [531, 715, 713]], [[507, 649, 591], [593, 727, 683]],
  [[372, 503, 636], [474, 606, 738]],
];
/** The later export's wire mesh and dials, by their triangles: another export's pieces are left where they are. */
const MESH_TRIANGLES = 6810, DIAL_TRIANGLES = 182, BEZEL_TRIANGLES = 768, MESH_END_TRIANGLES = 218;
/** Flat faces on others in the same plane: [texture, lowest corner, highest corner, shift along x, in the later export only]. */
const SAME_PLANE = [
  // The switch bracket over the housing's side, in both exports.
  ["CPD_GREY", [-457, 725, 753], [-457, 744, 763], 0.5, false],
  // The side window's inner plate and its grey frame, and its outer plate and the roof panel.
  ["CPD_PLATE", [-696, 769, 452], [-696, 1224, 724], 0.5, true],
  ["CPD_PLATE", [-696, 597, 883], [-696, 632, 1024], -0.5, true],
];
/** Half a step toward the middle of the cab from a face or wire between `lo` and `hi`. */
const inward = (lo, hi) => (lo + hi < 0 ? 0.5 : -0.5);

/** Sets the cab's coincident parts apart (a new positions array for each mesh changed); returns what it recognised. */
function separateSurfaces(meshes) {
  const stems = meshes.map((mesh) => artStem(mesh.textureName ?? ""));
  const triangles = (mesh) => mesh.positions.length / VALUES;
  const later = meshes.reduce((n, mesh, i) => n + (stems[i] === "CPD_MESH" ? triangles(mesh) : 0), 0) === MESH_TRIANGLES;
  const edits = [], bezels = [], found = new Set();
  let dials = 0;
  meshes.forEach((mesh, m) => {
    const p = mesh.positions, stem = stems[m];
    if (mesh.auxiliaryGauge) dials += triangles(mesh);
    const planes = SAME_PLANE.filter(([name, , , , onlyLater]) => name === stem && (later || !onlyLater));
    if (planes.length) {
      for (let t = 0; t < triangles(mesh); t++) {
        const { lo, hi } = rawBounds(p, [t]);
        const plane = planes.find(([, a, b]) => lo.every((v, k) => v >= a[k] && hi[k] <= b[k]));
        if (plane) edits.push([m, [t], 0, plane[3]]);
      }
    }
    if (!later || (stem !== "CPD_MESH" && stem !== "CPD_TUBE")) return;
    for (const piece of connectedPieces(p)) {
      const { lo, hi } = rawBounds(p, piece), span = hi.map((v, k) => v - lo[k]);
      if (stem === "CPD_TUBE") {
        const which = piece.length === BEZEL_TRIANGLES ? BEZELS.findIndex(([a, b]) => String(a) === String(lo) && String(b) === String(hi)) : -1;
        if (which >= 0) { found.add(which); bezels.push([m, piece]); }
      } else if (span[1] <= 20 && Math.max(span[0], span[2]) > 60) {
        // The level wires cross the upright ones in one plane: each whole wire half a step inward.
        const axis = span[0] < span[2] ? 0 : 2;
        edits.push([m, piece, axis, inward(lo[axis], hi[axis])]);
      } else if (piece.length === MESH_END_TRIANGLES) {
        // The two ends join several wires at the corners: only their level flat faces.
        for (const t of piece) {
          const { lo: l, hi: h } = rawBounds(p, [t]), d = h.map((v, k) => v - l[k]);
          const axis = d[1] < Math.max(d[0], d[2]) ? [0, 2].find((a) => d[a] === 0) : undefined;
          if (axis !== undefined) edits.push([m, [t], axis, inward(l[axis], h[axis])]);
        }
      }
    }
  });
  // The dash behind the small dials comes through their faces: the seven move to the driver together, dial and bezel.
  const cluster = later && found.size === BEZELS.length && dials === DIAL_TRIANGLES;
  if (cluster) {
    for (const [m, piece] of bezels) edits.push([m, piece, 2, -10.5]);
    meshes.forEach((mesh, m) => { if (mesh.auxiliaryGauge) edits.push([m, Array.from({ length: triangles(mesh) }, (_, t) => t), 2, -10.5]); });
  }
  const moved = new Map();
  for (const [m, piece, axis, steps] of edits) {
    if (!moved.has(m)) moved.set(m, new Float32Array(meshes[m].positions));
    const positions = moved.get(m), by = steps * CAB_VERTEX_STEP * (axis === 2 ? -1 : 1);
    for (const t of piece) for (let v = axis; v < VALUES; v += 3) positions[t * VALUES + v] += by;
  }
  return { meshes: meshes.map((mesh, m) => (moved.has(m) ? { ...mesh, positions: moved.get(m) } : mesh)), later, bezels: found.size, dials, cluster, edits: edits.length };
}

/** The printed gear plate's picture as the patch ships it, a side. */
const PLATE_SIDE = 512;
/** Marks the plate with the gears printed on it (`gearSelector`), whose chosen gear is coloured as it is drawn. */
const markSelector = (meshes, textures, side) => meshes.map((mesh) => {
  const image = mesh.textureName && textures?.[mesh.textureName];
  return artStem(mesh.textureName ?? "") === "CPD_SHIFT" && image?.width === side && image?.height === side ? { ...mesh, gearSelector: true } : mesh;
});

/** The atlas picture's side as the patch ships it: another picture in its place has another layout. */
const ATLAS_SIDE = 1024;
/**
 * The default cab with its parts set apart, and what was recognised (`found`, for the tests). Any other model comes back
 * as it is. `textureLimit` is the Texture size option's, which shrinks the pictures as they load.
 */
export function prepareCab(model, textures, textureLimit = ATLAS_SIDE) {
  if (!model?.meshes?.length || !isDefaultCab(model.name)) return { model, found: null };
  const { meshes, ...found } = separateSurfaces(splitAtlas(model.meshes, textures, Math.min(ATLAS_SIDE, textureLimit)));
  return { model: { ...model, meshes: markSelector(meshes, textures, Math.min(PLATE_SIDE, textureLimit)) }, found };
}
