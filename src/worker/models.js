/*
  .BIN models as meshes in scene coordinates (feet; see shared/scene-frame.js).

  OpenPhotex's parseBin returns the vertex words and faces as stored. A vertex is three words
  (x, y, z) in the game frame (x right, y up, z forward), each `(word >> 1) / 128` feet at
  magnify 65536, scaled by 65536 / magnify otherwise. The model's own origin is kept: the game
  places a model by it.

  Faces are fans; each becomes triangles grouped by what one three.js material can draw:
  texture, cutout or blended, flat colour, and the material record in force. The normals are
  smoothed across the whole model (shared/smooth-normals.js); the classic look shades flat anyway.
*/
import { BIN_TRANSPARENT_FACE_TYPES, BIN_UV_SCALE, MRGL, MRGLMAT, parseBin } from "../vendor/openphotex/model/bin.js";
import { smoothNormals } from "../shared/smooth-normals.js";

const FLAT_FACE_TYPE = 0x19;
/** The Gouraud facet (MRGL_ZGFACETTMAP), which Community Patch 3 draws shiny (CP3_EXE_ANALYSIS.md 6). */
const SHINY_FACE_TYPE = 0x29;

/**
 * A fan's triangles as vertex-list positions. The z mirror into the scene reverses handedness,
 * so each triangle is emitted in reverse to keep its facing.
 */
export function fanTriangles(count) {
  const out = [];
  for (let t = 1; t < count - 1; t++) out.push([0, t + 1, t]);
  return out;
}

/** Feet per vertex unit at a magnify value. */
export function binScale(magnify) {
  return 65536 / ((magnify || 65536) * 128);
}

/**
 * Decode a model. Returns `{ name, meshes, textureNames, bounds }` or null for anything that is
 * not a plain MRGL model (animated BINs list frame models instead; see `frameNames`). `unitScale` multiplies the
 * model's size, for a game whose vertex units are not MTM's; `lowBit` keeps the lowest bit of the vertices, which the
 * games drop and Community Patch 4's default cab uses (cockpit-cab.js).
 */
export function decodeModel(bytes, name, unitScale = 1, { lowBit = false } = {}) {
  const bin = parseBin(bytes);
  if (bin.kind === "animated") return { name, meshes: [], textureNames: [], frameNames: bin.frameNames, frameSeconds: bin.frameSeconds ?? null, bounds: null };
  if (bin.kind !== "mrgl" || !bin.vertexListValid) return null;
  const magnify = bin.magnifyRecords.length ? bin.magnifyRecords[bin.magnifyRecords.length - 1] : bin.magnify;
  // `unitScale`: another game's models count their units finer (worker/tv-track-build.js).
  const scale = binScale(magnify) * unitScale;
  const feet = lowBit ? (v) => v * (scale * 0.5) : (v) => (v >> 1) * scale;
  const w = bin.vertices;
  const count = w.length / 3;
  // Scene-frame vertices: (x, y, -z).
  const vx = new Float32Array(count), vy = new Float32Array(count), vz = new Float32Array(count);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    const x = feet(w[i * 3]), y = feet(w[i * 3 + 1]), z = feet(w[i * 3 + 2]);
    vx[i] = x; vy[i] = y; vz[i] = -z;
    const g = [x, y, z];
    for (let k = 0; k < 3; k++) { if (g[k] < lo[k]) lo[k] = g[k]; if (g[k] > hi[k]) hi[k] = g[k]; }
  }

  // Where each vertex is once the vehicle is driven flat (Community Patch 4 beta 0.56's MCRU, OpenPhotex docs/BIN.md).
  const crushed = bin.crush && bin.crush.vertices.length === w.length ? Float32Array.from(bin.crush.vertices, (v, i) => (i % 3 === 2 ? -feet(v) : feet(v))) : null;

  const groups = new Map();
  const textureNames = new Set();
  for (const face of bin.faces) {
    const idx = face.vertexIndices;
    if (!idx || idx.length < 3) continue;
    const textureName = (face.textureName ?? "").toUpperCase();
    const flags = face.material === null || face.material === undefined ? null : bin.materials[face.material]?.flags ?? 0;
    const blended = flags !== null && !!(flags & MRGLMAT.BLEND);
    const cutout = flags !== null ? !!(flags & (MRGLMAT.ALPHATEST | MRGLMAT.TEXSOLID)) : BIN_TRANSPARENT_FACE_TYPES.has(face.opcode);
    const flat = face.opcode === FLAT_FACE_TYPE || !textureName;
    // MRGL_TEXTURECYCLE: the faces' texture runs through these frames (render/track-scene.js animates it).
    const frames = !flat && face.textureFrames?.length > 1 ? face.textureFrames.map((n) => n.toUpperCase()) : null;
    // How long each frame lasts, the record's own (0 where it gives none).
    const frameSeconds = frames ? face.textureFrameSeconds ?? 0 : 0;
    const shiny = !flat && face.opcode === SHINY_FACE_TYPE;
    // MRGL_ZXFACETTMAP: drawn at the opacity in force; the engine culls by the stored normal, so one with none is seen from
    // both sides (the helicopter's rotors; MONSTER_EXE_ANALYSIS.md 8.2b).
    const seeThrough = !flat && face.opcode === MRGL.ZXFACETTMAP, sheet = seeThrough && !face.storedNormal.some((n) => n), opacity = seeThrough ? face.opacity ?? 1 : 1;
    const key = `${flat ? `#${face.solidColor ?? 0}` : frames ? frames.join(",") : textureName}|${blended ? "b" : cutout ? "c" : "o"}|${face.material ?? "-"}|${face.material2 ?? "-"}|${shiny ? "s" : ""}|${frameSeconds}|${sheet ? 2 : 1}|${opacity}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        textureName: flat ? "" : textureName, textureFrames: frames, color: flat ? (face.solidColor ?? 0) >>> 0 : null,
        cutout, blended, shiny, frameSeconds, sheet, opacity, material: face.material === null || face.material === undefined ? null : bin.materials[face.material],
        material2: face.material2 === null || face.material2 === undefined ? null : bin.materials2?.[face.material2] ?? null,
        positions: [], normals: [], uvs: [], crushed: [],
      };
      groups.set(key, g);
      if (!flat) for (const n of frames ?? [textureName]) textureNames.add(n);
    }
    for (const k of fanTriangles(idx.length)) {
      const tri = k.map((j) => idx[j]);
      if (tri.some((n) => n >= count)) continue;
      const [a, b, c] = tri;
      const e1 = [vx[b] - vx[a], vy[b] - vy[a], vz[b] - vz[a]];
      const e2 = [vx[c] - vx[a], vy[c] - vy[a], vz[c] - vz[a]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      for (let j = 0; j < 3; j++) {
        const n = tri[j];
        g.positions.push(vx[n], vy[n], vz[n]);
        g.normals.push(nx, ny, nz);
        if (crushed) g.crushed.push(crushed[n * 3], crushed[n * 3 + 1], crushed[n * 3 + 2]);
        g.uvs.push((face.u?.[k[j]] ?? 0) / BIN_UV_SCALE, (face.v?.[k[j]] ?? 0) / BIN_UV_SCALE);
      }
    }
  }
  smoothNormals([...groups.values()]);
  const meshes = [...groups.values()].filter((g) => g.positions.length).map((g) => ({
    textureName: g.textureName, textureFrames: g.textureFrames, color: g.color, cutout: g.cutout, blended: g.blended, shiny: g.shiny,
    // A texture cycle's seconds a frame; a sheet seen from both sides, and how much of it is seen.
    ...(g.frameSeconds ? { textureFrameSeconds: g.frameSeconds } : {}), ...(g.sheet ? { doubleSided: true } : {}), ...(g.opacity < 1 ? { opacity: g.opacity } : {}),
    emissive: !!(g.material && g.material.flags & MRGLMAT.EMISSIVE),
    // Community Patch 3 materials (MRGL_MATERIAL / MATERIAL2): the record itself, for the renderer to map (track-scene.js).
    material: g.material ? { ...g.material, tint: g.material.tint ? [...g.material.tint] : null } : null,
    normalStrength: g.material2 && g.material2.flags2 & 1 ? g.material2.normalStrength : 1,
    positions: new Float32Array(g.positions), normals: new Float32Array(g.normals), uvs: new Float32Array(g.uvs),
    ...(crushed ? { crushed: new Float32Array(g.crushed) } : {}),
  }));
  return {
    name, meshes, textureNames: [...textureNames], frameNames: null,
    // Game-frame extents in feet (the game sizes boxes from these, MONSTER.EXE 0x5495e0).
    bounds: count ? { min: lo, max: hi } : null,
    // Where a pushed prop of this model has its weight, and how hard it is to turn (Community Patch 4 beta 0.56's MPHY).
    ...(bin.physics ? { physics: bin.physics } : {}),
    // The height its hard part has when crushed, feet over its origin; its meshes have the crushed places (`crushed`).
    ...(crushed ? { crush: { sinkFt: bin.crush.sink * scale * 0.5 } } : {}),
  };
}

export { MRGL };

/**
 * A decoded model's triangles for Community Patch 4's triangle collision (OpenPhotex sim/cp4, docs/CP4_EXE_ANALYSIS.md
 * 11.2): every face fanned, back in the game frame (the scene's z mirror undone), with each triangle's texture name (for
 * its .SRF surface type). Winding does not matter: the queries are double-sided. Null without geometry.
 */
export function collisionSoupOfModel(model) {
  const meshes = model?.meshes ?? [];
  let count = 0;
  for (const m of meshes) count += m.positions.length / 9;
  if (!count) return null;
  const positions = new Float32Array(count * 9);
  const textureIndex = new Int16Array(count);
  const textures = [];
  let t = 0;
  for (const m of meshes) {
    let ti = -1;
    if (m.textureName) {
      ti = textures.indexOf(m.textureName);
      if (ti < 0) { ti = textures.length; textures.push(m.textureName); }
    }
    const p = m.positions;
    for (let k = 0; k < p.length; k += 9, t++) {
      for (let c = 0; c < 3; c++) {
        positions[t * 9 + c * 3] = p[k + c * 3];
        positions[t * 9 + c * 3 + 1] = p[k + c * 3 + 1];
        positions[t * 9 + c * 3 + 2] = -p[k + c * 3 + 2];
      }
      textureIndex[t] = ti;
    }
  }
  return { positions, textureIndex, textures };
}

/** The frames Community Patch 4 takes from an ANIMATED_BIN record (type 0x20): the first 16 (CP4_EXE_ANALYSIS.md 20.2). */
export const KEYFRAMED_COLLISION_FRAMES = 16;

/**
 * An animated model's key frames as collision soups, for Community Patch 4 beta 0.54 hotfix 2's keyframed shapes
 * (OpenPhotex sim/cp4/kf-shape.ts, docs/CP4_EXE_ANALYSIS.md 20): each frame's triangles in the order and frame of
 * `collisionSoupOfModel`, the first 16 frames, and the time one frame lasts as CP4's 16.16 clock counts it. Null for a
 * model that is not animated, has a frame missing or unlike the first (`resolveKeyframeModel` drops those), or no frame
 * time; CP4 then keeps its static shape.
 */
export function keyframedCollisionSoup(model) {
  const frames = model?.keyframes;
  const seconds = model?.frameSeconds;
  if (!frames?.length || !(seconds > 0) || frames.length !== (model.frameNames?.length ?? 0)) return null;
  const frameTicks = Math.round(seconds * 65536);
  const used = frames.slice(0, KEYFRAMED_COLLISION_FRAMES);
  if (!(frameTicks > 0) || used.length * frameTicks >= 0x80000000) return null;
  const soups = [];
  for (const frame of used) {
    const soup = collisionSoupOfModel({ meshes: model.meshes.map((m, i) => ({ ...m, positions: frame.meshes[i].positions })) });
    if (!soup || (soups.length && soup.positions.length !== soups[0].length)) return null;
    soups.push(soup.positions);
  }
  return { frames: soups, frameTicks };
}
