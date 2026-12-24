/*
  A flag near the camera as real cloth (docs/DESTRUCTIBLE_TRUCKS.md): a sheet of points, each held at its distance from
  its neighbours, pulled down by gravity and pushed by the air it goes through, hard across the cloth and lightly along
  it. Eddies ride down the sheet from the pole and grow with the speed. The cloth passes through itself and the truck.

  It moves in the world, feet and seconds, in steps of its own, so it waves alike at any frame rate, and in any axes whose
  y is up. JSTruckViewer's src/flag-sheet.js is this file. Pure, so it runs under Node.
*/
export const SHEET = Object.freeze({
  columns: 13, rows: 7, stepS: 1 / 120,
  /** How often a step goes over the links, and how much of what one is off by each kind puts right. */
  passes: 3, slant: 0.35, bend: 0.1,
  /** Of that, what a link pressed together puts right: cloth gives way. */
  push: 0.3,
  /** The most a link along the rows stretches, and nearly the most down the columns. */
  give: 1.06,
  gravity: 32.2,
  /** The air's hold on the cloth: `across` it and `along` it for each ft/s, and `still` when it hardly moves, 1/s. */
  across: 0.4, along: 0.026, still: 2,
  /** The eddies' speed for each ft/s of the flag's, and the most of that which counts, ft/s. */
  gust: 0.18, mostFtS: 150,
  /** Slower than `restFtS` the pole stands: the cloth eases to a stop between these seconds of it, and is then not worked out. */
  restFtS: 1, easeS: 4, restS: 6,
});

const { columns: C, rows: R, stepS: H } = SHEET, N = C * R;

/** A sheet `length` by `height` feet in the world; `phase` is where in its waving it starts. */
export function createFlagSheet({ length, height, phase = 0 }) {
  const dx = length / (C - 1), dy = height / (R - 1);
  // Where each point is and was a step ago, row by row from the top and each from the pole outward.
  const at = new Float64Array(N * 3), was = new Float64Array(N * 3), normal = new Float64Array(N * 3);
  const ends = [], sizes = [];
  const link = (a, b, size, hold) => {
    // The pole's own points are not moved by the cloth.
    const fixedA = a % C === 0, fixedB = b % C === 0;
    if (fixedA && fixedB) return;
    ends.push(a * 3, b * 3);
    sizes.push(size, hold * (fixedA ? 0 : fixedB ? 1 : 0.5), hold * (fixedB ? 0 : fixedA ? 1 : 0.5));
  };
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const i = r * C + c, slant = Math.hypot(dx, dy);
      if (c + 1 < C) link(i, i + 1, dx, 1);
      if (r + 1 < R) link(i, i + C, dy, 1);
      if (c + 1 < C && r + 1 < R) { link(i, i + C + 1, slant, SHEET.slant); link(i + 1, i + C, slant, SHEET.slant); }
      if (c + 2 < C) link(i, i + 2, 2 * dx, SHEET.bend);
      if (r + 2 < R) link(i, i + 2 * C, 2 * dy, SHEET.bend);
    }
  }
  const pairs = Uint16Array.from(ends), rests = Float64Array.from(sizes);
  /** The pole's top corner's speed, smoothed. */
  const speed = [0, 0, 0];
  let stood = 0;

  function turnNormals() {
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const i = (r * C + c) * 3, a = c ? i - 3 : i, b = c < C - 1 ? i + 3 : i, d = r ? i - C * 3 : i, e = r < R - 1 ? i + C * 3 : i;
        const ux = at[b] - at[a], uy = at[b + 1] - at[a + 1], uz = at[b + 2] - at[a + 2];
        const vx = at[e] - at[d], vy = at[e + 1] - at[d + 1], vz = at[e + 2] - at[d + 2];
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
        normal[i] = x * k; normal[i + 1] = y * k; normal[i + 2] = z * k;
      }
    }
  }

  /** The point at `i` no farther than `most` from the one `back` before it. */
  function hold(i, back, most) {
    const o = i - back, X = at[i] - at[o], Y = at[i + 1] - at[o + 1], Z = at[i + 2] - at[o + 2], far = Math.sqrt(X * X + Y * Y + Z * Z);
    if (far <= most) return;
    const k = most / far;
    at[i] = at[o] + X * k; at[i + 1] = at[o + 1] + Y * k; at[i + 2] = at[o + 2] + Z * k;
  }

  /** The sheet is all of a sudden `x`, `y`, `z` farther on. */
  function carry(x, y, z) {
    for (const p of [at, was]) for (let i = 0; i < p.length; i += 3) { p[i] += x; p[i + 1] += y; p[i + 2] += z; }
  }

  return {
    at, was, speed, carry,
    /** One step: the pole's top corner comes to `x`, `y`, `z`, the pole pointing along `px`, `py`, `pz` (of length 1). */
    step(x, y, z, px, py, pz) {
      speed[0] += ((x - at[0]) / H - speed[0]) * 0.08;
      speed[1] += ((y - at[1]) / H - speed[1]) * 0.08;
      speed[2] += ((z - at[2]) / H - speed[2]) * 0.08;
      const fast = Math.min(SHEET.mostFtS, Math.hypot(speed[0], speed[1], speed[2])), level = Math.hypot(speed[0], speed[2]);
      stood = fast < SHEET.restFtS ? stood + H : 0;
      if (stood > SHEET.restS) return carry(x - at[0], y - at[1], z - at[2]);
      const sideX = level > 1e-6 ? speed[2] / level : 0, sideZ = level > 1e-6 ? -speed[0] / level : 0;
      phase += H * (1.2 + fast * 0.16);
      const calm = SHEET.still / (1 + fast / 10);
      turnNormals();
      for (let r = 0; r < R; r++) {
        const pin = r * C * 3, down = r / (R - 1);
        for (let c = 1; c < C; c++) {
          const i = pin + c * 3, share = c / (C - 1);
          const eddy = fast * SHEET.gust * (0.4 + share) * (Math.sin(5.2 * share - phase + 1.4 * down)
            + 0.6 * Math.sin(9.7 * share - 1.63 * phase - 1.9 * down + 1) + 0.35 * Math.sin(0.31 * phase + 2 * down));
          let vx = (at[i] - was[i]) / H, vy = (at[i + 1] - was[i + 1]) / H, vz = (at[i + 2] - was[i + 2]) / H;
          const ax = vx - eddy * sideX, ay = vy - eddy * 0.25 * Math.sin(phase * 0.7 + 4 * share), az = vz - eddy * sideZ;
          const nx = normal[i], ny = normal[i + 1], nz = normal[i + 2], face = ax * nx + ay * ny + az * nz, air = Math.sqrt(ax * ax + ay * ay + az * az);
          const hard = SHEET.across * air * H, light = (SHEET.along * air + calm) * H, a = face * hard / (1 + hard), b = light / (1 + light);
          vx -= nx * a + (ax - face * nx) * b;
          vy -= ny * a + (ay - face * ny) * b + SHEET.gravity * H;
          vz -= nz * a + (az - face * nz) * b;
          was[i] = at[i]; was[i + 1] = at[i + 1]; was[i + 2] = at[i + 2];
          at[i] += vx * H; at[i + 1] += vy * H; at[i + 2] += vz * H;
        }
        was[pin] = at[pin]; was[pin + 1] = at[pin + 1]; was[pin + 2] = at[pin + 2];
        at[pin] = x - px * r * dy; at[pin + 1] = y - py * r * dy; at[pin + 2] = z - pz * r * dy;
      }
      for (let pass = 0; pass < SHEET.passes; pass++) {
        for (let l = 0, k = 0; l < pairs.length; l += 2, k += 3) {
          const a = pairs[l], b = pairs[l + 1], X = at[b] - at[a], Y = at[b + 1] - at[a + 1], Z = at[b + 2] - at[a + 2];
          const far = Math.sqrt(X * X + Y * Y + Z * Z) || 1e-9, off = far - rests[k], part = (off < 0 ? off * SHEET.push : off) / far;
          const wa = part * rests[k + 1], wb = part * rests[k + 2];
          at[a] += X * wa; at[a + 1] += Y * wa; at[a + 2] += Z * wa;
          at[b] -= X * wb; at[b + 1] -= Y * wb; at[b + 2] -= Z * wb;
        }
      }
      // What the passes left of its stretch goes: down the columns first, then along the rows from the pole.
      for (let i = C * 3; i < at.length; i += 3) if (i % (C * 3)) hold(i, C * 3, dy * SHEET.give);
      for (let i = 3; i < at.length; i += 3) if (i % (C * 3)) hold(i, 3, dx * SHEET.give);
      if (stood > SHEET.easeS) {
        const share = (SHEET.restS - stood) / (SHEET.restS - SHEET.easeS);
        for (let i = 0; i < at.length; i++) if (i % (C * 3) > 2) at[i] = was[i] + (at[i] - was[i]) * share;
      }
    },
  };
}
