/*
  The recovery helicopter, as this port runs it for the player (the original only lifted a truck
  that lay stuck on its hull; here the Helicopter key works at any time and is immediate). The truck
  is frozen; the helicopter spirals in, hooks it, carries it in the air to the point 200 ft back along
  the course from the point nearest it, turning it to face along the course and levelling it, and sets
  it down. In a race only the part of the course round the truck's own segment is searched
  (`courseWindow`), so at a crossroads it is not set down on another part of the lap. On the way it flies
  straight segments over the terrain, ground boxes and solid models between pickup and release
  (`fitRescuePath`, as OpenMetalCrush flies it), and lets go 8 ft over the surface.

  The CPU trucks keep the game's own flight (MONSTER_EXE_ANALYSIS.md 8.2, 0x46ed90): `timerVisual`
  places the helicopter for that flight from the truck's `heliTimer`.
*/
const TWO_PI = Math.PI * 2;

/** An angle brought into -pi to pi. */
export const wrapPi = (a) => a - Math.round(a / TWO_PI) * TWO_PI;
const smooth = (u) => u * u * (3 - 2 * u);
const lerp = (a, b, u) => a + (b - a) * u;

/** The truck hangs this far under the helicopter (the game draws the helicopter 12 ft above the truck's origin, 0x54f570). */
export const HANG_FT = 12;
export const APPROACH_S = 1.5;
export const CARRY_S = 4;
export const SET_DOWN_S = 1.5;
export const DEPART_S = 3;
export const APPROACH_FT = 60;
/** Normal cruise height above the ground. */
export const CRUISE_FT = 30;
/** Minimum ground clearance after pickup, also the release height. */
export const CLEARANCE_FT = 8;
const DEPART_RATE_FT = 40;

/** Ease into ground clearance over the first half tile. Solid obstacles keep their full margin. */
export const terrainClearance = (distanceFt) => CLEARANCE_FT * Math.min(distanceFt / 16, 1);

/**
 * The player's rescue timing (Options, Advanced, MTM2: Helicopter response), `[approach, carry]` in seconds: Fast is
 * 1.5 s to reach the truck and 5.5 s to carry it, Classic 5 s and 10 s. Only the clock changes, never the route.
 */
export const HELI_RESPONSES = Object.freeze(["fast", "classic"]);
export const heliTiming = (response) => (response === "classic" ? [5, 10] : [APPROACH_S, CARRY_S + SET_DOWN_S]);
/**
 * The part of the course the helicopter may set a truck down on (an addition): from this many segments before the
 * one it is on to this many after (straights and arcs alternate, so 2 is one straight back and 6 three ahead).
 */
export const WINDOW_BACK = 2, WINDOW_AHEAD = 6;
/** How far back along the course the helicopter sets a truck down from the point nearest it (an addition), ft. */
export const RESCUE_BEHIND_FT = 200;

/**
 * The point of course segment `seg` nearest (in x and z) to `pos`: `{ x, z, u, heading, distance }`, the heading the
 * course runs there and the share `u` (0 to 1) of the segment driven by then; null for a segment of no size.
 */
export function spotOnSegment(seg, pos) {
  if (seg.ctype === 2) {
    const span = wrapPi(seg.exitAngle - seg.entryAngle);
    if (!(Math.abs(span) >= 1e-6)) return null;
    const rel = wrapPi(Math.atan2(pos[0] - seg.centre[0], pos[2] - seg.centre[2]) - seg.entryAngle);
    const u = Math.min(1, Math.max(0, rel / span));
    const angle = seg.entryAngle + span * u;
    const x = seg.centre[0] + Math.sin(angle) * seg.radius, z = seg.centre[2] + Math.cos(angle) * seg.radius;
    return { x, z, u, heading: angle + (span >= 0 ? Math.PI / 2 : -Math.PI / 2), distance: Math.hypot(x - pos[0], z - pos[2]) };
  }
  const dx = seg.end[0] - seg.start[0], dz = seg.end[2] - seg.start[2];
  const length2 = dx * dx + dz * dz;
  if (!(length2 >= 1e-9)) return null;
  const u = Math.min(1, Math.max(0, ((pos[0] - seg.start[0]) * dx + (pos[2] - seg.start[2]) * dz) / length2));
  const x = seg.start[0] + dx * u, z = seg.start[2] + dz * u;
  return { x, z, u, heading: Math.atan2(dx, dz), distance: Math.hypot(x - pos[0], z - pos[2]) };
}

/**
 * The course segment indexes of a window round segment `around`: `back` before it and `ahead` after it, in the
 * order they are driven (the course wraps). All of them when `around` is not a segment of the course.
 */
export function courseWindow(count, around, back = WINDOW_BACK, ahead = WINDOW_AHEAD) {
  if (!Number.isInteger(around) || around < 0 || around >= count || back + ahead + 1 >= count) return [...Array(count).keys()];
  const out = [];
  for (let k = -back; k <= ahead; k++) out.push((around + k + count) % count);
  return out;
}

/**
 * The height the course runs at, `u` (0 to 1) of the way along segment `i`: along a straight between its ends, round
 * an arc between the straights it joins. On a track built of meshes this tells a bridge's deck from the ground under it.
 */
export function courseHeight(course, i, u) {
  const seg = course[i];
  const lerpY = (a, b) => (Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * u : Number.isFinite(a) ? a : b);
  if (seg.ctype !== 2) return lerpY(seg.start?.[1], seg.end?.[1]);
  const before = course[(i + course.length - 1) % course.length], after = course[(i + 1) % course.length];
  const y = lerpY(before?.ctype !== 2 ? before?.end?.[1] : undefined, after?.ctype !== 2 ? after?.start?.[1] : undefined);
  return Number.isFinite(y) ? y : seg.centre?.[1];
}

/**
 * The nearest point of the course (in x and z) to `pos`, with the heading the course runs there:
 * `{ pos: [x, y, z], heading, distance, segment }`, or null for no course. `course` is the oriented course
 * (alternating straights and arcs), `height(x, z, courseY)` the ground, asked with the height the course runs at
 * there (`courseHeight`; a ground of meshes answers with the surface the course is on). `around`, the segment the
 * truck is on in the race, keeps the search to the part of the course it has reached (`courseWindow`): at a
 * crossroads the nearest point may be on a part of the lap still to come or long past.
 */
export function nearestCourseSpot(course, pos, height, { around = null, back = WINDOW_BACK, ahead = WINDOW_AHEAD } = {}) {
  if (!course?.length) return null;
  let best = null;
  for (const i of courseWindow(course.length, around, back, ahead)) {
    const spot = spotOnSegment(course[i], pos);
    if (spot && (!best || spot.distance < best.distance)) best = { ...spot, segment: i };
  }
  if (!best) return null;
  const y = height(best.x, best.z, courseHeight(course, best.segment, best.u));
  return { pos: [best.x, y, best.z], heading: best.heading, distance: best.distance, segment: best.segment };
}

/** A segment's length along the course, ft (in x and z). */
export function segmentLength(seg) {
  if (seg.ctype === 2) return Math.abs(wrapPi(seg.exitAngle - seg.entryAngle)) * seg.radius;
  return Math.hypot(seg.end[0] - seg.start[0], seg.end[2] - seg.start[2]);
}

/** The point `u` (0 to 1) of the way along a segment, [x, z]. */
function segmentPoint(seg, u) {
  if (seg.ctype === 2) {
    const angle = seg.entryAngle + wrapPi(seg.exitAngle - seg.entryAngle) * u;
    return [seg.centre[0] + Math.sin(angle) * seg.radius, seg.centre[2] + Math.cos(angle) * seg.radius];
  }
  return [lerp(seg.start[0], seg.end[0], u), lerp(seg.start[2], seg.end[2], u)];
}

/** The heading the course runs at `u` (0 to 1) along a segment. */
function segmentHeading(seg, u) {
  if (seg.ctype === 2) {
    const span = wrapPi(seg.exitAngle - seg.entryAngle);
    const angle = seg.entryAngle + span * u;
    return angle + (span >= 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  return Math.atan2(seg.end[0] - seg.start[0], seg.end[2] - seg.start[2]);
}

/**
 * The point `behind` ft back along the course from its point nearest `pos`, with the heading the course runs there:
 * `{ pos: [x, y, z], heading, distance, segment }`, or null for no course. The nearest point is found in the same
 * window as `nearestCourseSpot`; walking back crosses the segments before it, wrapping at most once round the course.
 */
export function courseSpotBehind(course, pos, behind, height, { around = null, back = WINDOW_BACK, ahead = WINDOW_AHEAD } = {}) {
  if (!course?.length) return null;
  let best = null;
  for (const i of courseWindow(course.length, around, back, ahead)) {
    const spot = spotOnSegment(course[i], pos);
    if (spot && (!best || spot.distance < best.distance)) best = { ...spot, segment: i };
  }
  if (!best) return null;
  let i = best.segment, u = best.u, left = Math.max(0, behind);
  for (let k = 0; k <= course.length; k++) {
    const length = segmentLength(course[i]);
    const span = u * length;
    if (length > 0 && span >= left) {
      const at = u - left / length;
      const [x, z] = segmentPoint(course[i], at);
      return {
        pos: [x, height(x, z, courseHeight(course, i, at)), z],
        heading: segmentHeading(course[i], at),
        distance: best.distance,
        segment: i,
      };
    }
    left -= span;
    i = (i + course.length - 1) % course.length;
    u = 1;
  }
  return null;
}

/**
 * The point `ahead` ft on along the course from its point nearest `pos` (in x and z), `[x, y, z]` with `y` the
 * truck's own, or null for no course. `course` is the oriented course; `around` keeps the search to the part of the
 * course round the truck's segment (`courseWindow`). Community Patch 4 beta 0.55 faces a righted computer truck at
 * this point with `ahead` 100 ft (docs/CP4_EXE_ANALYSIS.md 24.3).
 */
export function courseLookAhead(course, pos, ahead, around = null) {
  if (!course?.length) return null;
  let best = null;
  for (const i of courseWindow(course.length, around)) {
    const spot = spotOnSegment(course[i], pos);
    if (spot && (!best || spot.distance < best.distance)) best = { ...spot, segment: i };
  }
  if (!best) return null;
  let i = best.segment, u = best.u, left = ahead;
  // At most once round the course.
  for (let k = 0; k <= course.length; k++) {
    const length = segmentLength(course[i]);
    const rest = (1 - u) * length;
    if (rest >= left && length > 0) {
      const [x, z] = segmentPoint(course[i], u + left / length);
      return [x, pos[1], z];
    }
    left -= rest;
    i = (i + 1) % course.length;
    u = 0;
  }
  const [x, z] = segmentPoint(course[i], 0);
  return [x, pos[1], z];
}

/**
 * Start a flight for a truck at `s` (`pos`, `euler`: pitch, roll, heading) to `spot`
 * (`{ pos, heading }`). `teryl` asks for the pterodactyl instead of the helicopter. `height(x, z, y)` is the ground
 * under a truck at height `y`. `response` is the timing (`heliTiming`). The route is a straight line to 8 ft over the
 * spot until `fitRescuePath` gives it its bends.
 */
export function createFlight(s, spot, { teryl = false, height, response = "fast" }) {
  return {
    t: 0, teryl, response,
    path: createRescuePath(s.pos, spot.pos),
    from: { pitch: s.euler[0], roll: s.euler[1], heading: s.euler[2] },
    to: { heading: spot.heading },
    // Asked with the height the truck would fly at: a ground of meshes answers with what lies under it there.
    groundAt: (x, z, y) => height(x, z, y),
    angle: Math.atan2(s.pos[0] - spot.pos[0], s.pos[2] - spot.pos[2]),
  };
}

/*
  The rescue route (OpenMetalCrush heli_flight.rs `RescuePath`). Based on CH's observations of helicopter routes in
  MTM2: obstacle tops are joined with sloping segments, and pickup and release are eased to avoid sudden height
  changes. `bends` are [horizontal fraction, height in feet], in travel order.
*/

/** A straight route from `start` to 8 ft over `drop`. */
export function createRescuePath(start, drop) {
  return { start: [start[0], start[1], start[2]], drop: [drop[0], drop[1], drop[2]], bends: [] };
}

/** The helicopter lets go above the surface. Gravity handles the last eight feet. */
export const releasePoint = (path) => [path.drop[0], path.drop[1] + CLEARANCE_FT, path.drop[2]];

/** The route's bends: the upper convex hull over `points` ([fraction, height]) between pickup and release. */
export function fitRescuePath(path, points) {
  // At a shared distance only the highest obstacle can support the hull.
  const kept = points.filter(([u, y]) => u > 0 && u < 1 && Number.isFinite(y))
    .sort((a, b) => a[0] - b[0] || b[1] - a[1])
    .filter((p, i, list) => i === 0 || list[i - 1][0] !== p[0]);
  const hull = [[0, path.start[1]]];
  for (const p of [...kept, [1, releasePoint(path)[1]]]) {
    // Slopes must strictly decrease. Discard any bend on or below the new chord.
    while (hull.length >= 2) {
      const a = hull[hull.length - 2], b = hull[hull.length - 1];
      if ((b[1] - a[1]) * (p[0] - a[0]) > (p[1] - a[1]) * (b[0] - a[0])) break;
      hull.pop();
    }
    hull.push(p);
  }
  path.bends = hull.slice(1, -1);
  return path;
}

/** The route's corners in the world, pickup first and the release point last. */
export function pathVertices(path) {
  const at = ([u, height]) => [lerp(path.start[0], path.drop[0], u), height, lerp(path.start[2], path.drop[2], u)];
  return [[...path.start], ...path.bends.map(at), releasePoint(path)];
}

/** The point `fraction` of the way along the route. Time goes by distance along the hull so steep legs don't rush past. */
export function pathTravel(path, fraction) {
  const v = pathVertices(path);
  const lengths = v.slice(1).map((b, k) => {
    const a = v[k];
    return Math.hypot(Math.hypot(b[0] - a[0], b[2] - a[2]), b[1] - a[1]);
  });
  let remaining = fraction * lengths.reduce((sum, length) => sum + length, 0);
  for (let k = 0; k < lengths.length; k++) {
    const length = lengths[k];
    if (length > 0 && remaining < length) return [0, 1, 2].map((i) => lerp(v[k][i], v[k + 1][i], remaining / length));
    remaining -= length;
  }
  return releasePoint(path);
}

/** Move the frozen truck for one step of the flight; returns true when it is let go. */
export function stepFlight(flight, s, dt) {
  flight.t += dt;
  const { from, to, path } = flight;
  const [approach, carry] = heliTiming(flight.response);
  if (flight.t < approach) return false;
  const u = smooth(Math.min(1, (flight.t - approach) / carry));
  const [x, y, z] = pathTravel(path, u);
  const distance = Math.hypot(x - path.start[0], z - path.start[2]);
  const floor = flight.groundAt(x, z, y) + terrainClearance(distance);
  s.pos[0] = x;
  s.pos[1] = Math.max(y, floor);
  s.pos[2] = z;
  s.euler[0] = from.pitch * (1 - u);
  s.euler[1] = from.roll * (1 - u);
  s.euler[2] = from.heading + wrapPi(to.heading - from.heading) * u;
  return flight.t >= approach + carry;
}

/** Where the helicopter is, `{ pos, heading, teryl }`, for a flight at its present time (`s` is the truck). */
export function flightVisual(flight, s) {
  const out = (pos, heading) => ({ pos, heading, teryl: flight.teryl });
  const [approach] = heliTiming(flight.response);
  if (flight.t < approach) {
    const u = smooth(flight.t / approach);
    const r = APPROACH_FT * (1 - u), a = flight.angle + 0.5 * Math.PI * u;
    const x = s.pos[0] + Math.sin(a) * r, z = s.pos[2] + Math.cos(a) * r;
    return out([x, s.pos[1] + HANG_FT + r, z], Math.atan2(s.pos[0] - x, s.pos[2] - z));
  }
  return out([s.pos[0], s.pos[1] + HANG_FT, s.pos[2]], s.euler[2]);
}

/** Keep the airframe 4 ft clear of the waves: `level` is the water's height under it, or null for none. */
export function clearWater(visual, level) {
  if (visual && Number.isFinite(level)) visual.pos[1] = Math.max(visual.pos[1], level + 4);
  return visual;
}

/** After the truck is let go the helicopter climbs away for a few seconds: `{ pos, heading, teryl }` or null. */
export function departVisual(exit) {
  if (!exit || exit.t >= DEPART_S) return null;
  return { pos: [exit.pos[0], exit.pos[1] + HANG_FT + DEPART_RATE_FT * exit.t, exit.pos[2]], heading: exit.heading, teryl: exit.teryl };
}

/**
 * The game's own flight, placed from the truck's `heliTimer` (15 s down to 0; 0x46ed90): from 11.5
 * to 10 s the helicopter spirals in at 40 ft per second of timer (radius and height); then it hangs
 * 12 ft over the truck, facing its heading, carrying it. Before 11.5 s it waits at the spiral's edge.
 */
export function timerVisual(timer, pos, heading) {
  if (!(timer > 0)) return null;
  if (timer >= 10) {
    const r = (Math.min(timer, 15) - 10) * 40;
    const a = heading + Math.PI - timer * (Math.PI / 2);
    const x = pos[0] + Math.sin(a) * r, z = pos[2] + Math.cos(a) * r;
    return { pos: [x, pos[1] + HANG_FT + r, z], heading: Math.atan2(pos[0] - x, pos[2] - z), teryl: false };
  }
  return { pos: [pos[0], pos[1] + HANG_FT, pos[2]], heading, teryl: false };
}
