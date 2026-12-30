/*
  Start places past the track's own (docs/EXTENSIONS.md, "Imported extensions": `maxTrucks` and `startPlace`). Pure: what
  the author's function is told of the course behind the grid, and the ground under the place it gives.
*/
import { segmentLength, spotOnSegment } from "../heli-flight.js";

/** The course behind the grid as the script is given it: a point every `TRAIL_STEP_FT`, at most `TRAIL_POINTS`. */
export const TRAIL_STEP_FT = 16, TRAIL_POINTS = 64;
/** A course farther than this from the first place, or that runs another way there, is not the road the grid stands on. */
const TRAIL_REACH_FT = 200, TRAIL_TURN = Math.PI / 3;
/** How high over the ground a truck is set down when the first place gives no height to copy, feet (MTM2's grids). */
const RIDE_FT = 6;

const turnOf = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The course behind the grid place `first` (`{ pos, heading }`), nearest point first, each `{ x, z, heading }` with the
 * heading trucks race in. `course` is the race's straights (`{ startFt, endFt }`), joined end to start; `closed` a lap,
 * whose last straight leads to the first. Empty where the grid does not stand on the course.
 */
export function courseTrail(course, closed, first, worldFt) {
  const nearest = (d) => d - worldFt * Math.round(d / worldFt);
  const points = (course ?? []).flatMap((s) => [s.startFt, s.endFt]).filter(Boolean).map((p) => [p[0], p[2]]);
  if (closed && points.length) points.push(points[0]);
  const edges = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [x, z] = points[i], dx = nearest(points[i + 1][0] - x), dz = nearest(points[i + 1][1] - z), length = Math.hypot(dx, dz);
    if (length > 0.01) edges.push({ x, z, dx: dx / length, dz: dz / length, length });
  }
  let at = -1, along = 0, best = TRAIL_REACH_FT;
  edges.forEach((e, i) => {
    const px = nearest(first.pos[0] - e.x), pz = nearest(first.pos[2] - e.z);
    const u = Math.max(0, Math.min(e.length, px * e.dx + pz * e.dz)), away = Math.hypot(px - e.dx * u, pz - e.dz * u);
    if (away < best && Math.abs(turnOf(Math.atan2(e.dx, e.dz) - first.heading)) < TRAIL_TURN) { at = i; along = u; best = away; }
  });
  const trail = [];
  while (at >= 0 && trail.length < TRAIL_POINTS) {
    const e = edges[at];
    trail.push({ x: e.x + e.dx * along, z: e.z + e.dz * along, heading: Math.atan2(e.dx, e.dz) });
    along -= TRAIL_STEP_FT;
    for (let turns = 0; along < 0; turns++) {
      at = at > 0 ? at - 1 : closed ? edges.length - 1 : -1;
      if (at < 0 || turns > edges.length) return trail;
      along += edges[at].length;
    }
  }
  return trail;
}

/**
 * Where on the trail `trail` (`courseTrail`'s, from the grid place `first`) a place stands: the nearest of its points that
 * runs its way, `{ x, z, heading, behindFt, first }`, `behindFt` how far back along the course that is. Null without one.
 */
export function trailSpot(trail, place, first, worldFt) {
  let best = null, away = Infinity;
  trail.forEach((p, i) => {
    const d = Math.hypot(...[p.x - place.x, p.z - place.z].map((v) => v - worldFt * Math.round(v / worldFt)));
    if (d < away && Math.abs(turnOf(p.heading - place.heading)) < TRAIL_TURN) { away = d; best = { ...p, behindFt: i * TRAIL_STEP_FT, first }; }
  });
  return best;
}

/**
 * The segment of the race's built course (straights and arcs) that trail point `at` lies on, looked for from segment
 * `from`, the grid's own, back along the course only as far as the point is behind it: `{ segment, back }`, `back` how many
 * segments before `from`. Another part of the course may pass nearer, and is not the one these trucks are on.
 */
export function segmentBehind(course, from, at) {
  let best = { segment: from, back: 0 }, away = Infinity, reached = 0;
  for (let back = 0; back < course.length && reached <= at.behindFt + TRAIL_REACH_FT; back++) {
    const segment = (from - back + course.length) % course.length, seg = course[segment];
    const spot = spotOnSegment(seg, [at.x, 0, at.z]);
    if (spot && spot.distance < away - 0.01 && Math.abs(turnOf(spot.heading - at.heading)) < Math.PI / 2) { best = { segment, back }; away = spot.distance; }
    if (back) reached += segmentLength(seg);
  }
  return best;
}

/**
 * A grid slot at `place` (`{ x, z, heading }`), as high over the ground as `first` is. `near` is the slot before it, whose
 * height picks the surface it stands on; `heightAt(x, z, refY)` is the ground (game/spawn-ground.js).
 */
export function slotAt(place, first, near, heightAt) {
  const base = heightAt(first.pos[0], first.pos[2], first.pos[1]), g = heightAt(place.x, place.z, near.pos[1]);
  const ride = Number.isFinite(base) ? Math.max(2, Math.min(20, first.pos[1] - base)) : RIDE_FT;
  return { file: "", pos: [place.x, Number.isFinite(g) ? g + ride : near.pos[1], place.z], heading: turnOf(place.heading), filled: true };
}
