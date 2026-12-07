/*
  Which parts of a model lie on another of its parts in the same plane, facing the same way: lane marks and kerb strips
  over a road, a leaf card on a leaf card (Community Patch 4 tracks converted from other games, Crazy Taxi's
  CTARCADE.POD). Drawn as they are, the two faces round to slightly different depths pixel by pixel and fight as the
  camera moves. The part found to lie over the other is drawn with a depth offset (render/track-scene.js
  `createModelLibrary`). Which one is over follows the converters' rule (CONVERTER_RULES.md, "Overlays"): the part the
  overlap covers more of, a decal being wholly covered and the road under it hardly; on a tie the later part, which the
  game draws last. Pure, so it runs under Node.
*/

/** How far, feet, a face's corners may be off another's plane and still lie in it. */
export const OVERLAY_PLANE_FT = 0.02;
/** How nearly two faces must face the same way (the cosine between their normals, under a degree). */
export const OVERLAY_FACING = 0.9999;
/** The least overlap that counts, square feet: faces that only meet at an edge share none. */
export const OVERLAY_MIN_AREA = 1e-3;
/** The most depth layers stacked on one another. */
export const OVERLAY_MAX_LAYER = 4;

/** A triangle's corners projected on the plane's two axes other than its normal's largest, as [x0, y0, x1, y1, x2, y2]. */
function project(p, o, axis) {
  const u = axis === 0 ? 1 : 0, v = axis === 2 ? 1 : 2;
  return [p[o + u], p[o + v], p[o + 3 + u], p[o + 3 + v], p[o + 6 + u], p[o + 6 + v]];
}

const cross2 = (ax, ay, bx, by, px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);

/** The area two triangles of one plane share, both given in the same 2D projection (`project`). */
export function sharedArea(a, b) {
  // Clip b by each edge of a (Sutherland-Hodgman); a's winding decides which side is inside.
  const turn = Math.sign(cross2(a[0], a[1], a[2], a[3], a[4], a[5])) || 1;
  let poly = [[b[0], b[1]], [b[2], b[3]], [b[4], b[5]]];
  for (let e = 0; e < 3 && poly.length; e++) {
    const ax = a[e * 2], ay = a[e * 2 + 1], bx = a[((e + 1) % 3) * 2], by = a[((e + 1) % 3) * 2 + 1];
    const side = (q) => turn * cross2(ax, ay, bx, by, q[0], q[1]);
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) {
        const t = sp / (sp - sq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    poly = out;
  }
  let twice = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    twice += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(twice) / 2;
}

/**
 * The depth layer of each part of a model: 0 for a part drawn as it is, 1 for one that lies on another part (same plane,
 * same facing, sharing some area), 2 for one on a part of layer 1, and so on up to OVERLAY_MAX_LAYER. `parts` are the
 * parts' positions, non-indexed triangles (x, y, z a corner), in the model's own frame and feet.
 */
export function overlayLayers(parts) {
  const layers = new Array(parts.length).fill(0);
  if (parts.length < 2) return layers;
  // Every triangle: its part, plane and bounds.
  const tris = [];
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const partArea = new Float64Array(parts.length);
  parts.forEach((p, part) => {
    for (let o = 0; o + 8 < (p?.length ?? 0); o += 9) {
      const ux = p[o + 3] - p[o], uy = p[o + 4] - p[o + 1], uz = p[o + 5] - p[o + 2];
      const vx = p[o + 6] - p[o], vy = p[o + 7] - p[o + 1], vz = p[o + 8] - p[o + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
      if (!(len > 1e-9)) continue;
      partArea[part] += len / 2;
      const n = [nx / len, ny / len, nz / len];
      const lo = [0, 1, 2].map((k) => Math.min(p[o + k], p[o + 3 + k], p[o + 6 + k]));
      const hi = [0, 1, 2].map((k) => Math.max(p[o + k], p[o + 3 + k], p[o + 6 + k]));
      for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], lo[k]); max[k] = Math.max(max[k], hi[k]); }
      const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
      tris.push({ part, p, o, n, d: n[0] * p[o] + n[1] * p[o + 1] + n[2] * p[o + 2], lo, hi, axis: ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2 });
    }
  });
  if (!tris.length) return layers;
  // The triangles in a grid of cells over the model, so that only those near one another are compared.
  // A cell is the size of the model's middling triangle, and no smaller than a 64th of the model: a small model of many
  // faces (Community Patch 4's 3D cab, 23,309 triangles in 6 ft) is spread over many cells, not put in one, where every
  // pair of its triangles would be compared (some 271 million).
  const extents = tris.map((t) => Math.max(t.hi[0] - t.lo[0], t.hi[1] - t.lo[1], t.hi[2] - t.lo[2])).sort((a, b) => a - b);
  const diagonal = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const cell = Math.max(diagonal / 64, extents[extents.length >> 1], 4 * OVERLAY_PLANE_FT);
  const grid = new Map();
  const at = (v, k) => Math.floor((v - min[k]) / cell);
  tris.forEach((t, i) => {
    const a = (t.cellLo = t.lo.map((v, k) => at(v - OVERLAY_PLANE_FT, k))), b = (t.cellHi = t.hi.map((v, k) => at(v + OVERLAY_PLANE_FT, k)));
    for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) {
      const key = (x * 4096 + y) * 4096 + z;
      let entry = grid.get(key);
      if (!entry) grid.set(key, (entry = { at: [x, y, z], list: [] }));
      entry.list.push(i);
    }
  });
  // The area each pair of parts shares, keyed by the pair.
  const shared = new Map();
  for (const { at: here, list } of grid.values()) {
    for (let x = 0; x < list.length; x++) {
      for (let y = x + 1; y < list.length; y++) {
        const i = Math.min(list[x], list[y]), j = Math.max(list[x], list[y]), A = tris[i], B = tris[j];
        if (A.part === B.part) continue;
        // Two triangles that share several cells are compared once, in the first of them (the lowest corner of the cells
        // both reach): no record of the pairs seen, which a dense model's would outgrow.
        if (here.some((c, k) => c !== Math.max(A.cellLo[k], B.cellLo[k]))) continue;
        if (A.n[0] * B.n[0] + A.n[1] * B.n[1] + A.n[2] * B.n[2] < OVERLAY_FACING) continue;
        if (A.lo.some((v, k) => v > B.hi[k] + OVERLAY_PLANE_FT || A.hi[k] < B.lo[k] - OVERLAY_PLANE_FT)) continue;
        let off = false;
        for (let c = 0; c < 3 && !off; c++) {
          const q = B.o + c * 3;
          off = Math.abs(A.n[0] * B.p[q] + A.n[1] * B.p[q + 1] + A.n[2] * B.p[q + 2] - A.d) > OVERLAY_PLANE_FT;
        }
        if (off) continue;
        const area = sharedArea(project(A.p, A.o, A.axis), project(B.p, B.o, A.axis));
        if (!(area > OVERLAY_MIN_AREA)) continue;
        const pair = A.part < B.part ? `${A.part},${B.part}` : `${B.part},${A.part}`;
        shared.set(pair, (shared.get(pair) ?? 0) + area);
      }
    }
  }
  // Which of each pair lies over the other: the one the overlap covers more of, else the later one.
  const over = [];
  for (const [pair, area] of shared) {
    const [a, b] = pair.split(",").map(Number);
    const fa = area / partArea[a], fb = area / partArea[b];
    over.push(Math.abs(fa - fb) > 1e-9 && fa > fb ? [b, a] : [a, b]);
  }
  // A part one layer over the highest it lies on; a ring of parts each over the next stops at the cap.
  for (let pass = 0; pass < parts.length; pass++) {
    let changed = false;
    for (const [under, top] of over) {
      const layer = Math.min(OVERLAY_MAX_LAYER, layers[under] + 1);
      if (layer > layers[top]) { layers[top] = layer; changed = true; }
    }
    if (!changed) break;
  }
  return layers;
}
