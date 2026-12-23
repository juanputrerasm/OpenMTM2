/*
  How a truck's flag moves (the `.TR2` specification, 5.5; docs/DESTRUCTIBLE_TRUCKS.md). A line of points trails from the
  flag's top corner on the pole, each kept at its distance from the one before it, pushed by gravity and by the air it goes
  through; the cloth is a sheet along that line, with a ripple that grows toward the free end and quickens with the speed.

  A sight only: worked out where the truck is drawn, never in the simulation, and neither sent nor recorded. The line
  moves in the world (game axes, feet) in steps of its own, so a flag waves alike at any frame rate; the cloth is given in
  the truck's own axes. JSTruckViewer moves its flags the same way (src/flag-motion.js). Pure, so it runs under Node.
*/
import { hingeMatrix } from "./truck-parts.js";

export const FLAG = Object.freeze({
  points: 8, columns: 13, rows: 7, stepS: 1 / 60,
  /** The most of a frame's time that is worked out, seconds: a page that was hidden is not caught up with. */
  mostS: 0.1,
  /** Faster than this the pole did not drive there but was put there (the world's seam, a jump in a replay), ft/s. */
  mostFtS: 500,
  gravity: 32.2,
  /** What a step takes of a point's speed: `still` always, and `air` more for each ft/s. */
  drag: Object.freeze({ air: 0.012, still: 0.06, most: 0.9 }),
});
/** The numbers of one flag's vertices, three a vertex. */
export const FLAG_FLOATS = FLAG.columns * FLAG.rows * 3;

const { points: POINTS, columns: COLUMNS, rows: ROWS, stepS: STEP } = FLAG;

/**
 * A flag `length` by `height` feet on a truck drawn at `scale` of its size; `phase` is where in its ripple it starts, so
 * that two flags do not wave as one.
 */
export function createFlagCloth({ length, height, scale = 1, phase = Math.random() * 10 }) {
  const segment = (length * scale) / (POINTS - 1);
  // The line in the world: where each point is and was a step ago, and its shape from the pole at the last two steps.
  const at = new Float64Array(POINTS * 3), was = new Float64Array(POINTS * 3);
  const shape = new Float64Array(POINTS * 3), shapeWas = new Float64Array(POINTS * 3);
  const root = [0, 0, 0], line = new Float64Array(POINTS * 3);
  let started = false, owed = 0, air = 0, sinceDrawn = 0;
  /** The way the cloth faces, in the truck's axes: a flag that hangs along its pole has none of its own, and keeps it. */
  let side = null;

  const keepShape = () => { for (let i = 0; i < at.length; i++) shape[i] = at[i] - at[i % 3]; };
  const carry = (x, y, z) => {
    for (let i = 0; i < at.length; i += 3) {
      at[i] += x; at[i + 1] += y; at[i + 2] += z;
      was[i] += x; was[i + 1] += y; was[i + 2] += z;
    }
    root[0] += x; root[1] += y; root[2] += z;
  };

  function step(x, y, z) {
    shapeWas.set(shape);
    const moved = Math.hypot(x - at[0], y - at[1], z - at[2]) / STEP;
    air += (Math.min(moved, 150) - air) * 0.1;
    at[0] = x; at[1] = y; at[2] = z;
    for (let i = 3; i < at.length; i += 3) {
      let vx = (at[i] - was[i]) / STEP, vy = (at[i + 1] - was[i + 1]) / STEP, vz = (at[i + 2] - was[i + 2]) / STEP;
      // The air stands still in the world: it slows whatever goes through it, the more the faster.
      const keep = 1 - Math.min(FLAG.drag.most, FLAG.drag.air * Math.hypot(vx, vy, vz) + FLAG.drag.still);
      vx *= keep; vy = vy * keep - FLAG.gravity * STEP; vz *= keep;
      was[i] = at[i]; was[i + 1] = at[i + 1]; was[i + 2] = at[i + 2];
      const dx = at[i] + vx * STEP - at[i - 3], dy = at[i + 1] + vy * STEP - at[i - 2], dz = at[i + 2] + vz * STEP - at[i - 1];
      const far = Math.hypot(dx, dy, dz), k = far > 1e-6 ? segment / far : 0;
      at[i] = at[i - 3] + dx * k;
      at[i + 1] = at[i - 2] + (k ? dy * k : -segment);
      at[i + 2] = at[i - 1] + dz * k;
    }
    phase += STEP * (4 + air * 0.25);
    keepShape();
  }

  return {
    /** Let the line go: it hangs straight down when next asked to follow (a flag out of sight is not moved). */
    rest() { started = false; },
    /** The pole's top corner is at `x`, `y`, `z` in the world `dt` seconds after the last call; with no time it is only carried there. */
    follow(x, y, z, dt) {
      if (!started) {
        started = true;
        owed = air = 0;
        side = null;
        root[0] = x; root[1] = y; root[2] = z;
        for (let i = 0; i < POINTS; i++) at.set([x, y - i * segment, z], i * 3);
        was.set(at);
        keepShape();
        shapeWas.set(shape);
        return;
      }
      const dx = x - root[0], dy = y - root[1], dz = z - root[2];
      if (!(dt > 0) || Math.hypot(dx, dy, dz) > FLAG.mostFtS * dt) return carry(dx, dy, dz);
      const time = Math.min(dt, FLAG.mostS), late = 1 - time / dt;
      if (late > 0) carry(dx * late, dy * late, dz * late);
      const [fx, fy, fz] = root, share = time / dt;
      // A step falls where the pole was at that moment of the frame.
      let next = STEP - owed;
      for (; next <= time + 1e-9; next += STEP) {
        const k = (next / time) * share;
        step(fx + dx * k, fy + dy * k, fz + dz * k);
      }
      owed = Math.max(0, time - (next - STEP));
      sinceDrawn += time;
      root[0] = x; root[1] = y; root[2] = z;
    },
    /**
     * The cloth now, on a truck turned by `matrix` (row-major, body to world): its vertices and their normals, row by row
     * from the top and each from the pole outward, into `positions` and `normals` from `offset` on. `corner` and `pole`
     * (of length 1) are in body axes, feet; what is written is in the scene's, whose z is mirrored.
     */
    drape(matrix, corner, pole, positions, normals, offset = 0) {
      const m = matrix, between = Math.min(1, owed / STEP);
      for (let i = 0; i < line.length; i += 3) {
        const x = (shapeWas[i] + (shape[i] - shapeWas[i]) * between) / scale;
        const y = (shapeWas[i + 1] + (shape[i + 1] - shapeWas[i + 1]) * between) / scale;
        const z = (shapeWas[i + 2] + (shape[i + 2] - shapeWas[i + 2]) * between) / scale;
        line[i] = m[0] * x + m[3] * y + m[6] * z;
        line[i + 1] = m[1] * x + m[4] * y + m[7] * z;
        line[i + 2] = m[2] * x + m[5] * y + m[8] * z;
      }
      // The way the line runs as a whole, and the way the cloth faces: across both it and the pole.
      const end = line.length - 3, trail = unit([line[end], line[end + 1], line[end + 2]], [0, -1, 0]);
      let facing = cross(trail, [-pole[0], -pole[1], -pole[2]]);
      if (side && dot(facing, side) < 0) facing = facing.map((v) => -v);
      const turn = side ? 1 - 0.7 ** (sinceDrawn / STEP) : 1, from = side ?? [0, 0, 0];
      sinceDrawn = 0;
      side = unit([0, 1, 2].map((a) => from[a] + facing[a] * turn), side ?? [1, 0, 0]);
      const along = dot(side, trail), out = unit([0, 1, 2].map((a) => side[a] - trail[a] * along), [1, 0, 0]);
      const back = cross(trail, out);
      const ripple = (Math.min(0.25, 0.02 + air * 0.004) * length) / 3, now = phase + owed * (4 + air * 0.25);

      let o = offset;
      for (let r = 0; r < ROWS; r++) {
        const down = r / (ROWS - 1), dx = -pole[0] * height * down, dy = -pole[1] * height * down, dz = -pole[2] * height * down;
        const folds = down * 2.5 * Math.PI, sin = Math.sin(folds), cos = 1 - Math.cos(folds), a = (down * height) ** 2;
        for (let c = 0; c < COLUMNS; c++) {
          const share = c / (COLUMNS - 1), place = share * (POINTS - 1), i = Math.min(POINTS - 2, Math.floor(place)) * 3, f = place - i / 3;
          const tx = line[i] + (line[i + 3] - line[i]) * f, ty = line[i + 1] + (line[i + 4] - line[i + 1]) * f, tz = line[i + 2] + (line[i + 5] - line[i + 2]) * f;
          // No point of real cloth is farther from the corner than on the flat flag. As the line comes round to run along
          // the pole the lower rows close up toward it until that holds, and the cloth they give up goes into folds.
          let keep = 1;
          if (a > 0) {
            const b = tx * dx + ty * dy + tz * dz, reach = (share * length) ** 2 + a;
            keep = Math.max(0, Math.min(1, (-b + Math.sqrt(Math.max(0, b * b - a * (tx * tx + ty * ty + tz * tz - reach)))) / a));
          }
          const fold = (1 - keep) * height * 0.16;
          const across = ripple * share * Math.sin(share * 7.2 - now + down) + fold * sin, behind = fold * cos;
          positions[o++] = corner[0] + tx + dx * keep + out[0] * across + back[0] * behind;
          positions[o++] = corner[1] + ty + dy * keep + out[1] * across + back[1] * behind;
          positions[o++] = -(corner[2] + tz + dz * keep + out[2] * across + back[2] * behind);
        }
      }
      clothNormals(positions, normals, offset);
    },
  };
}

/**
 * Where a flag (worker/truck-build.js `flags`) is with its part (`destructible`'s, undefined on the frame): `{ corner, pole }`
 * in body axes, moved by `shift` as the part is bent and turned as it hangs; null when it is gone with the part. `off` and
 * `hanging` are the parts' masks (game/truck-parts.js).
 */
export function flagPlace(flag, part, { off, hanging }, shift = [0, 0, 0]) {
  const bit = part ? 1 << flag.part : 0;
  if (off & bit) return null;
  const corner = flag.pos.map((v, a) => v + shift[a]);
  if (!(hanging & bit) || !part.hinge) return { corner, pole: flag.pole };
  const m = hingeMatrix(part.hinge), turn = (v) => [0, 1, 2].map((r) => dot(m.slice(r * 3, r * 3 + 3), v));
  return { corner: turn(corner.map((v, a) => v - part.pivot[a])).map((v, a) => v + part.pivot[a]), pole: turn(flag.pole) };
}

/** The normals of one flag's vertices, out of the side its triangles (`flagTriangles`) face. */
function clothNormals(p, normals, offset) {
  const row = COLUMNS * 3;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLUMNS; c++) {
      const o = offset + r * row + c * 3;
      const a = c ? o - 3 : o, b = c < COLUMNS - 1 ? o + 3 : o, d = r ? o - row : o, e = r < ROWS - 1 ? o + row : o;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[e] - p[d], vy = p[e + 1] - p[d + 1], vz = p[e + 2] - p[d + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, size = Math.hypot(x, y, z);
      normals[o] = size > 1e-9 ? x / size : 0;
      normals[o + 1] = size > 1e-9 ? y / size : 1;
      normals[o + 2] = size > 1e-9 ? z / size : 0;
    }
  }
}

/** One flag's texture coordinates, in its vertices' order: the whole picture once, its left edge at the pole, its first row at the top. */
export function flagUvs() {
  const uvs = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS; c++) uvs.push(c / (COLUMNS - 1), r / (ROWS - 1));
  return uvs;
}

/** One flag's triangles, its vertices counted from `first`. */
export function flagTriangles(first = 0) {
  const out = [];
  for (let r = 1; r < ROWS; r++) {
    for (let c = 1; c < COLUMNS; c++) {
      const i = first + r * COLUMNS + c, above = i - COLUMNS;
      out.push(above - 1, above, i - 1, above, i, i - 1);
    }
  }
  return out;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v, fallback) => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : fallback; };
