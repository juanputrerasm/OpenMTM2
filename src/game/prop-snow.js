/*
  Snow on the track's objects (docs/VISUALS.md, "Snow on props"): where it lies, as Community Patch 4's beta 0.56 has it
  (docs/CP4_056_FEATURES.md, W4; its developer provided no source code, the rule was read from the build's shader text).

  A face holds snow by how far it is turned up, a prop by what stands over it, and each point of a model by the model's
  own roof. The face is judged by the shader (render/prop-snow.js); the other two are worked out here when the track is
  loaded, a value a placement and a value a vertex.
*/
import { NO_COVER_FT } from "./ground-maps.js";
import { WORLD_FT } from "./terrain-relief.js";

/** How the snow lies on props. */
export const PROP_SNOW = Object.freeze({
  /** The upward part of a face's normal: nothing holds at the first or below, all of it from the second up. */
  upFrom: 0.45, upFull: 0.87,
  /** The most of a face it covers on open ground, and along the course. */
  most: 0.9, mostRoad: 0.55,
  /** What lies this far under a roof, feet, has part of the snow (the first) or none (the second). */
  roofFrom: 1.5, roofFull: 4,
  /** A prop that was moved sheds its snow and has it back after this long, seconds. */
  refill: 240,
});
/** The snow thins from this far under a roof's edge, feet. */
const EDGE_FT = 7;
/** The most cells a side the raster of a model's own roof has, and the least a cell is, feet. */
const ROOF_CELLS = 48, ROOF_CELL_FT = 0.75;
/** A corner is judged this share of the way to its triangle's middle, so that one on a wall's line is judged on its own side. */
const CORNER_IN = 0.15;

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How much of the sky is open to what lies `under` feet below the lowest thing that could be its roof, 0 to 1. */
export const openUnder = (under) => 1 - smooth(PROP_SNOW.roofFrom, PROP_SNOW.roofFull, under);

/**
 * How much of the most a prop can hold lies on one whose highest point is `topY` at game (x, z), 0 to 1: `cover` is the
 * cover map (`{ side, top }`, game/ground-maps.js; its own top does not shelter it) read about the place, so a prop at a
 * roof's edge has some, and `share` how much of the open ground's snow the course leaves there (game/snow-cover.js
 * `courseShareAt`).
 */
export function propSnowKept(cover, x, z, topY, share = 1) {
  let open = 1;
  if (cover?.top && cover.side) {
    const { top, side } = cover, step = WORLD_FT / side, wrap = (v) => ((v % side) + side) % side;
    open = 0;
    for (const dx of [-EDGE_FT, EDGE_FT]) for (const dz of [-EDGE_FT, EDGE_FT]) {
      const at = top[wrap(Math.floor((z + dz) / step)) * side + wrap(Math.floor((x + dx) / step))];
      open += (at <= NO_COVER_FT ? 1 : openUnder(at - topY)) / 4;
    }
  }
  const { most, mostRoad } = PROP_SNOW;
  return open * (mostRoad + (most - mostRoad) * Math.min(1, Math.max(0, share))) / most;
}

/**
 * How open to the sky each vertex of a model is under the model's own roof, 0 to 1: `parts` are its parts, each
 * `{ positions, indices }` (x, y up, z; `indices` null where each three vertices are a triangle). A Float32Array a part.
 */
export function openToSky(parts) {
  const out = parts.map(({ positions }) => new Float32Array(positions.length / 3).fill(1));
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const { positions: p } of parts) for (let i = 0; i + 2 < p.length; i += 3) {
    x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]);
  }
  if (!(x1 > x0) || !(z1 > z0)) return out;
  const cells = (size) => Math.min(ROOF_CELLS, Math.max(1, Math.ceil(size / ROOF_CELL_FT)));
  const nx = cells(x1 - x0), nz = cells(z1 - z0), sx = (x1 - x0) / nx, sz = (z1 - z0) / nz;
  const top = new Float32Array(nx * nz).fill(-Infinity);
  const triangles = (visit) => parts.forEach(({ positions: p, indices }, part) => {
    const n = indices ? indices.length : p.length / 3;
    for (let t = 0; t + 2 < n; t += 3) visit(p, indices ? indices[t] : t, indices ? indices[t + 1] : t + 1, indices ? indices[t + 2] : t + 2, part);
  });
  // The highest face over the middle of each cell.
  triangles((p, a, b, c) => {
    const ax = p[a * 3], az = p[a * 3 + 2], bx = p[b * 3], bz = p[b * 3 + 2], cx = p[c * 3], cz = p[c * 3 + 2];
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-4) return;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / sx)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / sx));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / sz)), j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / sz));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) * sx, z = z0 + (j + 0.5) * sz;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      const y = u * p[a * 3 + 1] + v * p[b * 3 + 1] + (1 - u - v) * p[c * 3 + 1];
      if (y > top[j * nx + i]) top[j * nx + i] = y;
    }
  });
  // A sloping roof differs from its cell's middle by up to a cell's height, which is no roof over itself.
  const slack = Math.max(sx, sz);
  triangles((p, a, b, c, part) => {
    const mx = (p[a * 3] + p[b * 3] + p[c * 3]) / 3, my = (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3, mz = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3;
    for (const k of [a, b, c]) {
      const x = p[k * 3] + (mx - p[k * 3]) * CORNER_IN, y = p[k * 3 + 1] + (my - p[k * 3 + 1]) * CORNER_IN, z = p[k * 3 + 2] + (mz - p[k * 3 + 2]) * CORNER_IN;
      const over = top[Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / sz))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / sx)))];
      out[part][k] = Math.min(out[part][k], openUnder(over - y - slack));
    }
  });
  return out;
}
