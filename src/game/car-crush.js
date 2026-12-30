/*
  Realistic car crushing (Options, "Realistic car crushing"): what a top-crush car looks like as trucks drive over it.
  The shapes and figures here are the port's own. The game plays a two-frame model by how far the cab is crushed
  (render/track-scene.js `crushWeights`); the simulation keeps that crush, a height for the whole roof, and nothing
  here changes it.

  A car's body and cab are split into small triangles (`refineMeshes`), and a map over the car keeps how low the tires
  as drawn have pressed each place. From it and from the simulation's crush, `createCarCrush` moves the vertices: the
  cab is squashed down to what pressed it, the body dents by at most half its height, sides bulge and metal creases
  where height was lost. It only ever goes down, until the crush itself goes back (a replay played backwards).

  Works in the car's frame: the body model's own, as the scene has it (feet, x right, y up, z to the car's rear). Pure.
*/

/** The figures, feet unless said. */
export const CAR_CRUSH = Object.freeze({
  /** The longest edge a car is split to, the most triangles a car, and all the cars of a track together. */
  edge: 0.75, mostTriangles: 4000, allTriangles: 160000,
  /** The press map's spacing, and how steeply the metal rises away from where a tire pressed it (feet a foot). */
  cell: 0.5, slope: 0.7,
  /** The simulation's roof stops this far over the body (MTM2_PHYSICS.md 14.27.5), and the cab's lowest is this far. */
  roofGap: 0.25, cabFloor: 0.12,
  /** The share of the roof's fall that every place of it takes under a tire; the rest is where the tire is. */
  sag: 0.5,
  /**
   * How far a tire bites into the metal, below its own bottom, and how near over it counts as standing there: the
   * simulation's flat roof (`roofGap`) keeps a truck's tires that much over the body.
   */
  bite: 0.5,
  /** How far the sides go out and the metal creases, a foot of height lost. */
  bulge: 0.35, spread: 0.12, crease: 0.22,
  /** A tire moving more than this between two pictures is taken at places between. */
  step: 1,
});

/** The most of its height a cab can lose: the roof stops 0.25 ft over the body (MTM2_PHYSICS.md 14.27.5). */
export function crushMost(bodyHeight, cabHeight) {
  return cabHeight > 0 ? Math.max(0, 1 - (bodyHeight + CAR_CRUSH.roofGap) / cabHeight) : 0;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * A mesh's vertices once each with its triangles' `indices`: a decoded model's are loose triangles, without any. `flat`
 * is where each vertex is once the car is crushed, of a model that says so (`crushed`; game/model-crush.js).
 */
function indexed({ positions, normals, uvs, crushed = null, indices = null }) {
  if (indices) return { pos: Array.from(positions), nor: Array.from(normals), uv: Array.from(uvs), flat: crushed && Array.from(crushed), tris: Array.from(indices) };
  const pos = [], nor = [], uv = [], flat = crushed && [], tris = [], known = new Map();
  for (let v = 0; v < positions.length / 3; v++) {
    const at = [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]], n = [normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]], t = [uvs[v * 2], uvs[v * 2 + 1]];
    const c = crushed ? [crushed[v * 3], crushed[v * 3 + 1], crushed[v * 3 + 2]] : null, key = `${at}|${n}|${t}|${c}`;
    if (!known.has(key)) { known.set(key, pos.length / 3); pos.push(...at); nor.push(...n); uv.push(...t); flat?.push(...c); }
    tris.push(known.get(key));
  }
  return { pos, nor, uv, flat, tris };
}

/**
 * `meshes` (`{ positions, normals, uvs }`, with `indices` or loose triangles) with every edge longer than `edge` split at its middle, over and
 * over. An edge is split by its length alone, so two triangles that share one, in one mesh or two, still meet.
 */
export function refineMeshes(meshes, edge) {
  const long = edge * edge;
  return meshes.map((mesh) => {
    const { pos, nor, uv, flat, tris: whole } = indexed(mesh);
    let tris = whole;
    const far = (a, b) => (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2 > long;
    for (let pass = 0; pass < 12; pass++) {
      const middles = new Map(), next = [];
      const middle = (a, b) => {
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        let m = middles.get(key);
        if (m === undefined) {
          m = pos.length / 3;
          // Kept as single floats, as the vertices are: a middle is the same number whichever triangle asks for it.
          for (let k = 0; k < 3; k++) { pos.push(Math.fround((pos[a * 3 + k] + pos[b * 3 + k]) / 2)); nor.push((nor[a * 3 + k] + nor[b * 3 + k]) / 2); }
          if (flat) for (let k = 0; k < 3; k++) flat.push(Math.fround((flat[a * 3 + k] + flat[b * 3 + k]) / 2));
          for (let k = 0; k < 2; k++) uv.push((uv[a * 2 + k] + uv[b * 2 + k]) / 2);
          middles.set(key, m);
        }
        return m;
      };
      for (let t = 0; t < tris.length; t += 3) {
        const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]];
        const ab = far(a, b), bc = far(b, c), ca = far(c, a), n = ab + bc + ca;
        if (n === 0) next.push(a, b, c);
        else if (n === 3) {
          const p = middle(a, b), q = middle(b, c), r = middle(c, a);
          next.push(a, p, r, p, b, q, r, q, c, p, q, r);
        } else if (n === 1) {
          // Turned so that the long edge is the first.
          const [x, y, z] = ab ? [a, b, c] : bc ? [b, c, a] : [c, a, b];
          const m = middle(x, y);
          next.push(x, m, z, m, y, z);
        } else {
          // Turned so that the short edge is the last.
          const [x, y, z] = !ca ? [a, b, c] : !ab ? [b, c, a] : [c, a, b];
          const p = middle(x, y), q = middle(y, z);
          next.push(p, y, q, x, p, q, x, q, z);
        }
      }
      tris = next;
      if (!middles.size) break;
    }
    return { positions: Float32Array.from(pos), normals: Float32Array.from(nor), uvs: Float32Array.from(uv), ...(flat ? { crushed: Float32Array.from(flat) } : {}), indices: Uint32Array.from(tris) };
  });
}

/** A car's parts (each a list of meshes) split as finely as `cars` cars on the track allow: at `edge`, or a longer one. */
export function refineCar(parts, cars = 1, T = CAR_CRUSH) {
  const most = Math.min(T.mostTriangles, T.allTriangles / Math.max(1, cars));
  for (let edge = T.edge; ; edge *= 1.4) {
    const out = parts.map((meshes) => refineMeshes(meshes, edge));
    const triangles = out.flat().reduce((n, m) => n + m.indices.length / 3, 0);
    if (triangles <= most || edge > 20) return out;
  }
}

/** A steady number from 0 to 1 at a whole place. */
function hash(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth noise from 0 to 1, about a foot across. */
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const s = (t) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - k);
  const mix = (a, b, t) => a + (b - a) * t;
  const row = (b, c) => mix(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
}

/** The bounds of a list of meshes, their places moved by `offset`. */
function boundsOf(meshes, offset) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of meshes) for (let i = 0; i < positions.length; i++) {
    const v = positions[i] + offset[i % 3];
    if (v < min[i % 3]) min[i % 3] = v;
    if (v > max[i % 3]) max[i % 3] = v;
  }
  return { min, max };
}

/**
 * A mesh whose vertices are about to move, `place` the place each is at (vertices at one place move together): call what
 * it returns after they have, and the mesh's `normals` are rewritten, each turned as the faces round it turned. Where
 * nothing moved it is the model's own.
 */
export function normalTurner(mesh, place) {
  const { positions, normals } = mesh, first = normals.slice();
  // The vertices whose normals are one: at one place, facing one way.
  const facing = new Uint32Array(place.length), facings = new Map();
  for (let v = 0; v < place.length; v++) {
    const face = `${place[v]}|${[0, 1, 2].map((k) => Math.round(first[v * 3 + k] * 32)).join()}`;
    if (!facings.has(face)) facings.set(face, facings.size);
    facing[v] = facings.get(face);
  }
  const sum = (from) => {
    const out = new Float64Array(facings.size * 3), idx = mesh.indices;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = from[b] - from[a], uy = from[b + 1] - from[a + 1], uz = from[b + 2] - from[a + 2], vx = from[c] - from[a], vy = from[c + 1] - from[a + 1], vz = from[c + 2] - from[a + 2];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (let k = 0; k < 3; k++) { const f = facing[idx[t + k]] * 3; out[f] += n[0]; out[f + 1] += n[1]; out[f + 2] += n[2]; }
    }
    for (let f = 0; f < out.length; f += 3) { const l = Math.hypot(out[f], out[f + 1], out[f + 2]) || 1; out[f] /= l; out[f + 1] /= l; out[f + 2] /= l; }
    return out;
  };
  const flat = sum(positions);
  return () => {
    const now = sum(positions);
    for (let v = 0; v < place.length; v++) {
      const f = facing[v] * 3, n = [0, 1, 2].map((k) => first[v * 3 + k] + now[f + k] - flat[f + k]), l = Math.hypot(n[0], n[1], n[2]);
      for (let k = 0; k < 3; k++) normals[v * 3 + k] = l > 1e-6 ? n[k] / l : first[v * 3 + k];
    }
  };
}

/**
 * One car. `body` and `cab` are its two parts' refined meshes (either may be null), `cabOffset` the cab's model's place
 * in the body's frame. The meshes' `positions` and `normals` are rewritten in place as it is crushed.
 *
 * - `press(tire)`: a tire as drawn, `{ hub, axle, radius, width }` (car frame; `axle` a unit vector along its axle), and
 *   `from`, its hub at the last picture, if it has one.
 * - `update(share)`: the crush the simulation says, 0 to 1. Rewrites the meshes where anything changed and returns what
 *   was lost since the last call, `{ volume, cabVolume, pos }` (cubic feet, and where in the car's frame), or null when
 *   nothing changed. `cabLost` (0 to 1) is then the cab's height gone, over all of it.
 */
export function createCarCrush({ body = null, cab = null, cabOffset = [0, 0, 0] }, T = CAR_CRUSH) {
  const bodyBounds = body ? boundsOf(body, [0, 0, 0]) : null, cabBounds = cab ? boundsOf(cab, cabOffset) : null;
  const all = [bodyBounds, cabBounds].filter(Boolean);
  const min = [0, 1, 2].map((k) => Math.min(...all.map((b) => b.min[k]))), max = [0, 1, 2].map((k) => Math.max(...all.map((b) => b.max[k])));
  const bodyTop = bodyBounds ? bodyBounds.max[1] : cabBounds.min[1];
  const bodyMid = bodyBounds ? (bodyBounds.min[1] + bodyBounds.max[1]) / 2 : bodyTop;
  const cabTop = cabBounds ? cabBounds.max[1] : bodyTop, cabFloor = bodyTop + T.cabFloor;
  // How much of a cab's height above the body is left at the full crush.
  const flat = cabTop > bodyTop ? Math.min(1, T.roofGap / (cabTop - bodyTop)) : 1;

  // ---- The press map ----
  const nx = Math.max(2, Math.ceil((max[0] - min[0]) / T.cell) + 1), nz = Math.max(2, Math.ceil((max[2] - min[2]) / T.cell) + 1);
  const dx = (max[0] - min[0]) / (nx - 1), dz = (max[2] - min[2]) / (nz - 1);
  const pressed = new Float64Array(nx * nz).fill(Infinity);
  /** A part's top at each node (its own shape), -Infinity off it; `filled` takes the nearest one there. */
  const topsOf = (meshes, offset) => {
    const top = new Float64Array(nx * nz).fill(-Infinity);
    for (const { positions: p, indices } of meshes) for (let t = 0; t < indices.length; t += 3) {
      const v = [0, 1, 2].map((k) => { const i = indices[t + k] * 3; return [p[i] + offset[0], p[i + 1] + offset[1], p[i + 2] + offset[2]]; });
      const [a, b, c] = v, area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
      if (Math.abs(area) < 1e-9) continue;
      const lo = [0, 2].map((k) => Math.min(a[k], b[k], c[k])), hi = [0, 2].map((k) => Math.max(a[k], b[k], c[k]));
      const i0 = Math.max(0, Math.ceil((lo[0] - min[0]) / dx - 1e-6)), i1 = Math.min(nx - 1, Math.floor((hi[0] - min[0]) / dx + 1e-6));
      const k0 = Math.max(0, Math.ceil((lo[1] - min[2]) / dz - 1e-6)), k1 = Math.min(nz - 1, Math.floor((hi[1] - min[2]) / dz + 1e-6));
      for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
        const x = min[0] + i * dx, z = min[2] + k * dz;
        const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area, w = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area;
        if (u < -1e-4 || w < -1e-4 || u + w > 1 + 1e-4) continue;
        const y = a[1] + u * (b[1] - a[1]) + w * (c[1] - a[1]), n = k * nx + i;
        if (y > top[n]) top[n] = y;
      }
    }
    const filled = top.slice();
    for (let again = filled.some((y) => y > -Infinity); again;) {
      again = false;
      const was = filled.slice();
      for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
        if (was[k * nx + i] > -Infinity) continue;
        let near = -Infinity;
        if (i > 0) near = Math.max(near, was[k * nx + i - 1]);
        if (i < nx - 1) near = Math.max(near, was[k * nx + i + 1]);
        if (k > 0) near = Math.max(near, was[(k - 1) * nx + i]);
        if (k < nz - 1) near = Math.max(near, was[(k + 1) * nx + i]);
        if (near > -Infinity) { filled[k * nx + i] = near; again = true; }
      }
    }
    return { top, filled };
  };
  const bodyTops = body ? topsOf(body, [0, 0, 0]) : null, cabTops = cab ? topsOf(cab, cabOffset) : null;
  // How far each part is pressed at each node: 0 as it is, 1 down to its floor.
  const bodyPress = new Float64Array(nx * nz), cabPress = new Float64Array(nx * nz);
  /** The drawn top at each node, for the volume lost. */
  const height = new Float64Array(nx * nz);
  const at = (field, x, z) => {
    const u = Math.min(nx - 1.000001, Math.max(0, (x - min[0]) / dx)), w = Math.min(nz - 1.000001, Math.max(0, (z - min[2]) / dz));
    const i = Math.floor(u), k = Math.floor(w), fu = u - i, fw = w - k, n = k * nx + i;
    return (field[n] * (1 - fu) + field[n + 1] * fu) * (1 - fw) + (field[n + nx] * (1 - fu) + field[n + nx + 1] * fu) * fw;
  };

  // ---- The vertices, one of each place in a part: moved together, so that nothing comes apart ----
  const parts = [[body, [0, 0, 0], false], [cab, cabOffset, true]].filter(([meshes]) => meshes).map(([meshes, offset, isCab]) => {
    const places = [], known = new Map();
    const perMesh = meshes.map((mesh) => {
      const { positions, normals: firstNormals } = mesh, first = positions.slice(), place = new Uint32Array(first.length / 3);
      for (let v = 0; v < place.length; v++) {
        const x = first[v * 3], y = first[v * 3 + 1], z = first[v * 3 + 2];
        const key = `${Math.round(x * 512)},${Math.round(y * 512)},${Math.round(z * 512)}`;
        let p = known.get(key);
        if (p === undefined) { p = places.length; known.set(key, p); places.push({ x: x + offset[0], y: y + offset[1], z: z + offset[2], ox: 0, oz: 0 }); }
        place[v] = p;
        places[p].ox += firstNormals[v * 3];
        places[p].oz += firstNormals[v * 3 + 2];
      }
      return { mesh, first, place, turn: normalTurner(mesh, place) };
    });
    for (const p of places) { const l = Math.hypot(p.ox, p.oz); if (l > 1e-3) { p.ox /= l; p.oz /= l; } else p.ox = p.oz = 0; }
    return { isCab, offset, places, moved: new Float64Array(places.length * 3), perMesh };
  });

  /** `tireOnIt`: a tire stands on the cab, not only on the body. */
  let shareNow = 0, sag = 0, back = false, touched = false, dirty = false, tireOnIt = false, cabLost = 0;
  const cabLeft = () => 1 - sag * (1 - flat);
  /** The cab's height at `y` after the roof's fall, and before the tires. */
  const fallen = (y) => (y > bodyTop ? bodyTop + (y - bodyTop) * cabLeft() : y);
  const nodeHeights = (out) => {
    for (let n = 0; n < out.length; n++) {
      const under = bodyTops ? bodyPress[n] * Math.max(0, bodyTops.filled[n] - bodyMid) : 0;
      let y = bodyTops && bodyTops.top[n] > -Infinity ? bodyTops.top[n] - under : -Infinity;
      if (cabTops && cabTops.top[n] > bodyTop) { const top = fallen(cabTops.top[n]); y = Math.max(y, top - Math.max(0, top - cabFloor) * cabPress[n] - under); }
      out[n] = y;
    }
    return out;
  };
  nodeHeights(height);

  /** Writes the vertices from the press map and the roof's fall. */
  const write = () => {
    let lostNow = 0, lostOf = 0;
    for (const part of parts) {
      const { places, moved } = part;
      for (let p = 0; p < places.length; p++) {
        const o = places[p], under = bodyTops ? at(bodyPress, o.x, o.z) * Math.max(0, at(bodyTops.filled, o.x, o.z) - bodyMid) : 0;
        let { x, y, z } = o, h = 0;
        if (part.isCab) {
          if (o.y > bodyTop + 1e-6) {
            const top = fallen(at(cabTops.filled, o.x, o.z));
            y = fallen(o.y);
            if (y > cabFloor) y -= (y - cabFloor) * at(cabPress, o.x, o.z) * 0.95;
            y -= under;
            h = clamp01((o.y - bodyTop) / Math.max(0.1, (top - bodyTop) / cabLeft()));
          }
        } else if (o.y > bodyMid + 1e-6) {
          const top = Math.max(bodyMid + 0.1, at(bodyTops.filled, o.x, o.z));
          h = clamp01((o.y - bodyMid) / (top - bodyMid));
          y -= under * h;
        }
        const lost = o.y - y;
        if (part.isCab && o.y > bodyTop + 1e-6) { lostNow += lost; lostOf += o.y - bodyTop; }
        if (lost > 1e-4) {
          // Out at the sides, most half way up, and a little at the top; and creased, more the more it lost.
          const out = lost * (T.bulge * 4 * h * (1 - h) + T.spread * h) * (0.6 + 0.8 * noise(o.x * 0.8, 3, o.z * 0.8));
          x += o.ox * out; z += o.oz * out;
          const fold = T.crease * Math.min(1, lost);
          const n1 = noise(o.x * 1.3, o.y * 1.3 + 17, o.z * 1.3), n2 = noise(o.x * 1.3 + 31, o.y * 1.3, o.z * 1.3), n3 = noise(o.x * 1.3, o.y * 1.3, o.z * 1.3 + 47);
          x += (n1 - 0.5) * fold; z += (n3 - 0.5) * fold;
          // A crease is a sharp line: the noise's middle, folded down.
          y -= fold * (1 - Math.abs(2 * n2 - 1)) * h;
          y = Math.max(y, part.isCab ? bodyTop - under + 0.04 : bodyMid);
        }
        moved[p * 3] = x - o.x; moved[p * 3 + 1] = y - o.y; moved[p * 3 + 2] = z - o.z;
      }
      for (const { mesh: { positions }, first, place, turn } of part.perMesh) {
        for (let v = 0; v < place.length; v++) for (let k = 0; k < 3; k++) positions[v * 3 + k] = first[v * 3 + k] + moved[place[v] * 3 + k];
        turn();
      }
    }
    cabLost = lostOf > 0 ? clamp01(lostNow / lostOf) : 0;
  };

  return {
    min, max,
    get cabLost() { return cabLost; },
    press({ hub, axle, radius, width, from = null }) {
      const reach = radius + width / 2;
      if (hub[0] < min[0] - reach || hub[0] > max[0] + reach || hub[2] < min[2] - reach || hub[2] > max[2] + reach) return;
      const gone = from ? Math.hypot(hub[0] - from[0], hub[1] - from[1], hub[2] - from[2]) : 0;
      // A jump (put back on the track) is not a drive over what is between.
      const steps = gone > T.step && gone < 20 ? Math.ceil(gone / T.step) : 1;
      const flatLength = Math.hypot(axle[0], axle[2]);
      if (flatLength < 0.3) return;
      const ax = axle[0] / flatLength, az = axle[2] / flatLength, lean = axle[1] / flatLength, half = (width / 2) * flatLength;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps, h = steps === 1 ? hub : [0, 1, 2].map((k) => from[k] + (hub[k] - from[k]) * t);
        // A tire beside the car, or standing on the ground against it, presses nothing down.
        if (h[1] - radius > cabTop || h[1] - radius < bodyMid) continue;
        for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
          const x = min[0] + i * dx - h[0], z = min[2] + k * dz - h[2], along = x * ax + z * az, across = x * az - z * ax;
          if (Math.abs(along) > half || Math.abs(across) >= radius) continue;
          const y = h[1] - Math.sqrt(radius * radius - across * across) + along * lean, n = k * nx + i;
          if (y > height[n] + T.bite) continue;
          if (cabTops && cabTops.top[n] > bodyTop) tireOnIt = true;
          if (y - T.bite < pressed[n] - 0.01) { pressed[n] = y - T.bite; dirty = touched = true; }
        }
      }
    },
    /** Whole again at the next `update`, but for the crush it gives. */
    reset() { back = touched || shareNow > 0; },
    update(share) {
      const now = clamp01(share);
      if (back || now < shareNow - 1e-6) {
        // Back in time, or a new race: whole again, but for what the simulation says.
        back = touched = false;
        pressed.fill(Infinity);
        sag = now;
        dirty = true;
      } else if (now > shareNow) {
        // Under a tire the roof falls by part of it and the tire does the rest; under a belly, or with nothing drawn on it, by all.
        sag += (now - shareNow) * (tireOnIt ? T.sag : 1);
        dirty = true;
      }
      shareNow = now;
      tireOnIt = false;
      if (!dirty) return null;
      dirty = false;
      // The metal round a pressed place is drawn down with it.
      const diagonal = Math.hypot(dx, dz) * T.slope, sideways = dx * T.slope, along = dz * T.slope;
      const low = pressed.slice();
      const take = (n, m, rise) => { if (low[m] + rise < low[n]) low[n] = low[m] + rise; };
      for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
        const n = k * nx + i;
        if (i > 0) take(n, n - 1, sideways);
        if (k > 0) { take(n, n - nx, along); if (i > 0) take(n, n - nx - 1, diagonal); if (i < nx - 1) take(n, n - nx + 1, diagonal); }
      }
      for (let k = nz - 1; k >= 0; k--) for (let i = nx - 1; i >= 0; i--) {
        const n = k * nx + i;
        if (i < nx - 1) take(n, n + 1, sideways);
        if (k < nz - 1) { take(n, n + nx, along); if (i > 0) take(n, n + nx - 1, diagonal); if (i < nx - 1) take(n, n + nx + 1, diagonal); }
      }
      for (let n = 0; n < low.length; n++) {
        if (bodyTops) { const top = bodyTops.filled[n]; bodyPress[n] = top > bodyMid ? clamp01((top - low[n]) / (top - bodyMid)) : 0; }
        if (cabTops) { const top = fallen(cabTops.filled[n]); cabPress[n] = top > cabFloor ? clamp01((top - low[n]) / (top - cabFloor)) : 0; }
      }
      write();
      const was = height.slice();
      nodeHeights(height);
      let volume = 0, cabVolume = 0;
      const pos = [0, 0, 0];
      for (let n = 0; n < was.length; n++) {
        const lost = was[n] - height[n];
        if (!(lost > 0)) continue;
        const v = lost * dx * dz;
        volume += v;
        if (cabTops && cabTops.top[n] > bodyTop) cabVolume += v;
        pos[0] += (min[0] + (n % nx) * dx) * v; pos[1] += height[n] * v; pos[2] += (min[2] + Math.floor(n / nx) * dz) * v;
      }
      return { volume, cabVolume, pos: volume > 0 ? pos.map((v) => v / volume) : pos };
    },
  };
}
