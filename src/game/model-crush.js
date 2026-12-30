/*
  How a vehicle that crushes by its model's own record looks as trucks drive over it (Community Patch 4 beta 0.56's MCRU
  record, docs/CP4_056_FEATURES.md 5.1; the rules read from its executable, its author published no source code).

  The record says where each vertex is once the vehicle is flat, so nothing here is made up: every vertex goes from its
  own place toward its crushed one by an amount from 0 to 1. A map of cells about a foot wide over the vehicle keeps how
  far each has been pressed, by the tires as drawn and by the truck's hull points, and only ever goes down.

  Works in the car's frame, as game/car-crush.js, whose cars this stands in for (`createCarCrush`). Pure.
*/
import { normalTurner } from "./car-crush.js";

/** The figures, feet unless said. */
export const MODEL_CRUSH = Object.freeze({
  /** The longest edge a car is split to, the most triangles a car, and all the cars of a track together (the port's). */
  edge: 1.5, mostTriangles: 4000, allTriangles: 160000,
  /** The most cells a side; each is about a foot. */
  mostCells: 32,
  /** A cell with less than this between its two heights cannot be pressed; a press this shallow is none. */
  least: 0.05,
  /** The least an amount grows by. */
  step: 0.005,
  /** A tire presses this far to each side of its lowest line, of its radius. */
  reach: 0.7,
  /** How much of a cell's size is left out at each edge, and the least half of it that counts. */
  cellEdge: 0.05, cellHalf: 0.01,
  /** Half the width of a hull point's press. */
  point: 0.25,
  /** A tire or point that went this far since the last picture was put there, and pressed nothing on the way. */
  jump: 20, mostSteps: 1000,
  /** A cell takes at least this share of its deepest neighbour's amount. */
  spread: 0.5,
  /** A triangle standing this far over a pressed cell is pushed down, to this far under what pressed it. */
  over: 0.01, under: 0.05,
});

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A polygon (`[x, y, z, ...]` corners) cut to the side of `at` along `axis` that `sign` says. */
function cut(polygon, axis, at, sign) {
  const out = [];
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i], q = polygon[(i + 1) % polygon.length], a = (p[axis] - at) * sign, b = (q[axis] - at) * sign;
    if (a >= 0) out.push(p);
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) { const t = a / (a - b); out.push(p.map((v, k) => v + (q[k] - v) * t)); }
  }
  return out;
}

/**
 * One car. `meshes` are its refined meshes, each with `positions`, `normals`, `indices` and `crushed`; their `positions`
 * and `normals` are rewritten in place. The same members as `createCarCrush`, and `pressPoint(at, from)`, a hull point.
 */
export function createModelCrush(meshes, T = MODEL_CRUSH) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of meshes) positions.forEach((v, i) => { if (v < min[i % 3]) min[i % 3] = v; if (v > max[i % 3]) max[i % 3] = v; });
  const cells = (size) => Math.max(1, Math.min(T.mostCells, Math.round(size)));
  const nx = cells(max[0] - min[0]), nz = cells(max[2] - min[2]), dx = (max[0] - min[0]) / nx || 1, dz = (max[2] - min[2]) / nz || 1;
  const column = (x) => Math.max(0, Math.min(nx - 1, Math.floor((x - min[0]) / dx))), row = (z) => Math.max(0, Math.min(nz - 1, Math.floor((z - min[2]) / dz)));

  // ---- The vertices, one of each place: moved together, so that nothing comes apart ----
  const known = new Map(), own = [], flat = [];
  const parts = meshes.map((mesh) => {
    const { positions: p, crushed: c } = mesh, place = new Uint32Array(p.length / 3);
    for (let v = 0; v < place.length; v++) {
      const key = [0, 1, 2].map((k) => Math.round(p[v * 3 + k] * 512)).join();
      let at = known.get(key);
      if (at === undefined) {
        at = own.length;
        known.set(key, at);
        own.push([p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]);
        flat.push([c[v * 3], c[v * 3 + 1], c[v * 3 + 2]]);
      }
      place[v] = at;
    }
    return { mesh, place, turn: normalTurner(mesh, place) };
  });

  // ---- The cells: the highest surface in each, intact and crushed, and the triangles' pieces over it ----
  const top = new Float64Array(nx * nz).fill(-Infinity), low = new Float64Array(nx * nz).fill(-Infinity);
  /** `visit(cell, polygon)` for each cell a triangle's corners reach over; a corner's first three numbers are its place. */
  const overCells = (corners, visit) => {
    const xs = corners.map((c) => c[0]), zs = corners.map((c) => c[2]);
    for (let k = row(Math.min(...zs)); k <= row(Math.max(...zs)); k++) for (let i = column(Math.min(...xs)); i <= column(Math.max(...xs)); i++) {
      let piece = corners;
      // The outermost cells take what stands past them.
      if (i > 0) piece = cut(piece, 0, min[0] + i * dx, 1);
      if (i < nx - 1) piece = cut(piece, 0, min[0] + (i + 1) * dx, -1);
      if (k > 0) piece = cut(piece, 2, min[2] + k * dz, 1);
      if (k < nz - 1) piece = cut(piece, 2, min[2] + (k + 1) * dz, -1);
      if (piece.length > 2) visit(k * nx + i, piece);
    }
  };
  const pieces = Array.from({ length: nx * nz }, () => []);
  for (const { mesh, place } of parts) for (let t = 0; t < mesh.indices.length; t += 3) {
    const v = [place[mesh.indices[t]], place[mesh.indices[t + 1]], place[mesh.indices[t + 2]]];
    overCells(v.map((p) => flat[p]), (n, piece) => { for (const c of piece) if (c[1] > low[n]) low[n] = c[1]; });
    overCells(v.map((p, k) => [...own[p], k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0]), (n, piece) => {
      for (const c of piece) if (c[1] > top[n]) top[n] = c[1];
      pieces[n].push({ v, corners: piece.map((c) => [c[3], c[4], c[5]]) });
    });
  }
  const depth = top.map((y, n) => (low[n] > -Infinity && y - low[n] >= T.least ? y - low[n] : 0));

  // How much each vertex takes of the four cells round it: those that can be pressed share it.
  const shares = own.map(([x, , z]) => {
    const u = (x - min[0]) / dx - 0.5, w = (z - min[2]) / dz - 0.5, i = Math.floor(u), k = Math.floor(w), out = [];
    let sum = 0;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const n = Math.max(0, Math.min(nz - 1, k + b)) * nx + Math.max(0, Math.min(nx - 1, i + a));
      const share = (a ? u - i : 1 - u + i) * (b ? w - k : 1 - w + k);
      if (depth[n] > 0 && share > 0) { out.push([n, share]); sum += share; }
    }
    return out.map(([n, share]) => [n, share / sum]);
  });

  const pressed = new Float64Array(nx * nz), amounts = new Float64Array(own.length);
  let changed = new Set(), before = new Map(), touched = false, back = false, shareNow = 0, lost = 0;
  const whole = depth.reduce((sum, d) => sum + d, 0) || 1;

  /** Cell `n` pressed to `amount`; true when it went down. */
  const pressCell = (n, amount) => {
    const was = pressed[n];
    if (!(amount > was + T.step || (amount >= 1 && was < 1))) return;
    if (!before.has(n)) before.set(n, was);
    pressed[n] = amount;
    changed.add(n);
  };
  /**
   * A cylinder lying along (`ax`, `az`), rising `lean` a foot of it, over the cells: `half` its half width, `radius` 0
   * for a point.
   */
  const pressAt = (at, ax, az, lean, half, radius) => {
    const hx = Math.max(T.cellHalf, dx / 2 - T.cellEdge), hz = Math.max(T.cellHalf, dz / 2 - T.cellEdge);
    const cellAlong = Math.abs(ax) * hx + Math.abs(az) * hz, cellAcross = Math.abs(az) * hx + Math.abs(ax) * hz;
    const reach = half + radius + dx + dz;
    if (at[0] < min[0] - reach || at[0] > max[0] + reach || at[2] < min[2] - reach || at[2] > max[2] + reach) return;
    for (let k = row(at[2] - reach); k <= row(at[2] + reach); k++) for (let i = column(at[0] - reach); i <= column(at[0] + reach); i++) {
      const n = k * nx + i;
      if (!(depth[n] > 0)) continue;
      const x = min[0] + (i + 0.5) * dx - at[0], z = min[2] + (k + 0.5) * dz - at[2], along = x * ax + z * az, across = Math.abs(x * az - z * ax);
      if (Math.abs(along) > half + cellAlong || across > T.reach * radius + cellAcross) continue;
      // Its lowest place over the cell.
      const off = Math.max(0, across - cellAcross), end = lean > 0 ? Math.max(-half, along - cellAlong) : Math.min(half, along + cellAlong);
      const y = at[1] - Math.sqrt(Math.max(0, radius * radius - off * off)) + lean * end;
      touched ||= y < top[n];
      if (top[n] - y >= T.least) pressCell(n, clamp01((top[n] - y) / depth[n]));
    }
  };
  /** `press` at each place from `from` to `to`, no farther apart than half a cell. */
  const along = (from, to, press) => {
    const gone = from ? Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) : 0;
    const steps = gone < T.jump ? Math.max(1, Math.min(T.mostSteps, Math.ceil(gone / (Math.min(dx, dz) / 2)))) : 1;
    for (let s = 1; s <= steps; s++) press(s === steps ? to : [0, 1, 2].map((k) => from[k] + ((to[k] - from[k]) * s) / steps));
  };

  /** The amounts of the vertices from the cells', and what stands over a pressed cell pushed down. */
  const settle = () => {
    const smooth = pressed.slice();
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      let most = 0;
      for (let b = Math.max(0, k - 1); b <= Math.min(nz - 1, k + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) most = Math.max(most, pressed[b * nx + a]);
      const n = k * nx + i;
      smooth[n] = Math.max(smooth[n], T.spread * most);
    }
    shares.forEach((of, p) => { let a = 0; for (const [n, share] of of) a += smooth[n] * share; amounts[p] = Math.max(amounts[p], Math.min(1, a)); });
    for (const n of changed) {
      const roof = top[n] - pressed[n] * depth[n];
      for (const { v, corners } of pieces[n]) {
        for (let round = 0; round < 3; round++) {
          const y = v.map((p) => own[p][1] + (flat[p][1] - own[p][1]) * amounts[p]);
          let high = -Infinity, w = null;
          for (const c of corners) { const h = c[0] * y[0] + c[1] * y[1] + c[2] * y[2]; if (h > high) { high = h; w = c; } }
          if (!(high > roof + T.over)) break;
          // The corners nearest the highest place go farthest.
          const most = Math.max(...w), pull = w.map((c) => (c * c) / (most * most));
          let gain = 0;
          v.forEach((p, k) => { if (amounts[p] < 1) gain += w[k] * pull[k] * (own[p][1] - flat[p][1]); });
          if (!(gain > 1e-6)) break;
          const push = (high - roof + T.under) / gain;
          v.forEach((p, k) => { amounts[p] = Math.min(1, amounts[p] + push * pull[k]); });
        }
      }
    }
  };
  const write = () => {
    for (const { mesh: { positions }, place, turn } of parts) {
      for (let v = 0; v < place.length; v++) {
        const a = own[place[v]], b = flat[place[v]], t = amounts[place[v]];
        for (let k = 0; k < 3; k++) positions[v * 3 + k] = t > 0 ? a[k] + (b[k] - a[k]) * t : a[k];
      }
      turn();
    }
  };

  return {
    min, max,
    /** How much of what it can lose is gone, 0 to 1. */
    get cabLost() { return lost; },
    press({ hub, axle, radius, width, from = null }) {
      const length = Math.hypot(axle[0], axle[2]);
      // A wheel lying on its side.
      if (length < 0.3) return;
      along(from, hub, (at) => pressAt(at, axle[0] / length, axle[2] / length, axle[1] / length, (width / 2) * length, radius));
    },
    pressPoint(at, from = null) { along(from, at, (p) => pressAt(p, 1, 0, 0, T.point, 0)); },
    reset() { back = back || shareNow > 0 || lost > 0; },
    update(share) {
      const now = clamp01(share);
      if (back || now < shareNow - 1e-6) {
        // Back in time, or a new race: whole again, but for what the simulation says, evenly.
        pressed.fill(0);
        amounts.fill(0);
        changed = new Set(pressed.keys());
        before.clear();
        back = false;
        pressed.fill(now);
      } else if (now > shareNow + 1e-6 && !touched) {
        // Crushed with nothing seen on it (a film skipped forward): evenly too.
        for (let n = 0; n < pressed.length; n++) pressCell(n, now);
      }
      shareNow = now;
      touched = false;
      if (!changed.size) return null;
      settle();
      write();
      let volume = 0, cabVolume = 0, gone = 0;
      const pos = [0, 0, 0], middle = (min[1] + max[1]) / 2;
      for (const [n, was] of before) {
        const v = (pressed[n] - was) * depth[n] * dx * dz;
        volume += v;
        if (top[n] > middle) cabVolume += v;
        pos[0] += (min[0] + ((n % nx) + 0.5) * dx) * v; pos[1] += (top[n] - pressed[n] * depth[n]) * v; pos[2] += (min[2] + (Math.floor(n / nx) + 0.5) * dz) * v;
      }
      for (let n = 0; n < pressed.length; n++) gone += pressed[n] * depth[n];
      lost = gone / whole;
      changed.clear();
      before.clear();
      return { volume, cabVolume, pos: volume > 0 ? pos.map((v) => v / volume) : pos };
    },
  };
}
