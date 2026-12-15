/*
  The course maps' course and checkpoint bars (render/minimap.js, render/open-map.js). Pure, so it runs under Node.

  - `mapCourse`: the course both maps draw, the SIT's course 0 whichever course the trucks race.
  - `gateCrossing`, `gateBarSpan`: a gate wider than the OpenMTM2 map's longest bar is shortened round where the drawn
    course crosses it, not round its centre, which on a very wide gate (Cape Hatteras) lies far off the line.
*/
import { mapWrap } from "../shared/scene-frame.js";

/**
 * The course the maps draw: the SIT's course 0 (`course0`, build.sim.course), whichever course the trucks race (the
 * Professional one on a track that has it). A race with no course to show (`raced` empty, as Hockey and Soccer clear
 * it) keeps none, and a track without a course 0 shows the raced one.
 */
export function mapCourse(course0, raced) {
  const race = raced ?? [];
  if (!race.length || !course0?.length) return race;
  return course0;
}

/**
 * Where along a checkpoint gate the course passes: the offset in feet from the gate's centre `pos` along its width
 * (the way `(cos psi, -sin psi)`, as the maps draw the bar), within `-half..half`, of the gate's point nearest the
 * course line `points` (`[x, z]`, closed unless `open`). 0 with no course or no width.
 */
export function gateCrossing(pos, psi, half, points, open, worldFt) {
  if (!points || points.length < 2 || !(half > 0)) return 0;
  const ax = Math.cos(psi), az = -Math.sin(psi);
  const edges = open ? points.length - 1 : points.length;
  // A point's squared distance to the course, each edge at the copy nearest the gate.
  const dist = (x, z) => {
    let best = Infinity;
    for (let i = 0; i < edges; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const sx = mapWrap(a[0] - x, worldFt), sz = mapWrap(a[1] - z, worldFt);
      const ex = sx + mapWrap(b[0] - a[0], worldFt), ez = sz + mapWrap(b[1] - a[1], worldFt);
      const dx = ex - sx, dz = ez - sz, l = dx * dx + dz * dz;
      const t = l > 0 ? Math.max(0, Math.min(1, -(sx * dx + sz * dz) / l)) : 0;
      const px = sx + dx * t, pz = sz + dz * t;
      best = Math.min(best, px * px + pz * pz);
    }
    return best;
  };
  const along = (t) => dist(pos[0] + ax * t, pos[2] + az * t);
  // The gate sampled every 2 ft or so (at most 257 points), then the best sample refined between its neighbours.
  const n = Math.max(8, Math.min(256, Math.ceil(half)));
  let best = Infinity, bestT = 0;
  for (let k = 0; k <= n; k++) {
    const t = -half + (2 * half * k) / n, d = along(t);
    if (d < best) { best = d; bestT = t; }
  }
  const step = (2 * half) / n;
  let lo = Math.max(-half, bestT - step), hi = Math.min(half, bestT + step);
  for (let i = 0; i < 24; i++) {
    const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
    if (along(m1) <= along(m2)) hi = m2; else lo = m1;
  }
  return (lo + hi) / 2;
}

/**
 * The span of a gate's bar on a map that draws at most `limit` feet either side: `[from, to]` offsets from the gate's
 * centre, `limit` either side of `crossing` and kept inside the gate (the whole gate when it is shorter).
 */
export function gateBarSpan(half, crossing, limit) {
  if (limit >= half) return [-half, half];
  const mid = Math.max(-half + limit, Math.min(half - limit, crossing));
  return [mid - limit, mid + limit];
}
