/**
 * The joins of a course that MTM2's arc rule cannot drive, rebuilt (OpenMTM2's rule, not the game's; MTM2_PHYSICS.md
 * 14.22a). Applied under the OMTM2 computer drivers only: the MTM2, MTM1 and EVO behaviours keep the game's arcs, all but
 * those of no finite size (`bridgeBrokenJoins`).
 *
 * The game joins two straights with a fillet tangent to both lines at the longer leg's distance from where they cross
 * (OpenPhotex `buildArc`, `0x487c60`). On the stock courses the straights are long and that never matters. On a course
 * of short straights close together (a converted track's road traced as many pieces) two things go wrong:
 *
 * - **A backwards loop.** Two nearly parallel straights offset sideways (an S-bend) cross behind the first one's end or
 *   past the second one's start. The fillet then turns the other way round: a 10 degree bend becomes a 170 degree loop.
 *   Found by the arc's span differing from the straights' turn.
 * - **An end line the truck never meets.** A straight is left when the truck comes within its `decPoint` of the line
 *   across it at the foot of the next arc's centre (§14.23). When a fillet's tangent lies further back than the
 *   straight is long, that line falls behind where the truck comes onto the straight (the previous arc's exit, or the
 *   straight's start), and the truck drives away from it for ever.
 *
 * Repairs, keeping the number and order of segments (the segment index is a truck's place on the course, sent online
 * as `cnumber` and kept in replays):
 *
 * - A straight whose end line lies behind where it is entered: both joins at it are rebuilt as fillets of equal legs,
 *   each using at most half of each straight next to it, by the game's own `buildArc` (its bank, speed, `decPoint`).
 * - A join one arc cannot make (the loop, or a fillet that still fails): the arc's slot becomes a straight from the
 *   first straight's end to the next one's start. Its corners take the speed of the game's touching-straights rule
 *   (the 30 ft default of `buildArc`).
 *
 * A course with no such join comes back as the same array, so every stock course is left exactly as the game builds
 * it (none of the retail tracks' courses 1 and 2 has one: tests/course-repair.test.mjs).
 */
import { buildArc, isArc, wrapAngle } from "../vendor/openphotex/sim/mtm2/world/course.js";

/** An arc whose span differs from its straights' turn by more than this turns the wrong way round, radians. */
const SPAN_SLACK = (5 * Math.PI) / 180;
/** How many times the checks run over a course while repairs change it. */
const PASSES = 4;

const heading = (dx, dz) => Math.atan2(dx, dz);
function unit2(dx, dz) {
  const l = Math.hypot(dx, dz);
  return l === 0 ? [0, 0] : [dx / l, dz / l];
}
/** A straight's horizontal direction and length. */
function axis(s) {
  const dx = s.end[0] - s.start[0], dz = s.end[2] - s.start[2];
  const length = Math.hypot(dx, dz);
  return { u: unit2(dx, dz), length };
}
/** How far along straight `s` (from its start, feet) point `p` lies. */
function along(s, p) {
  const { u } = axis(s);
  return (p[0] - s.start[0]) * u[0] + (p[2] - s.start[2]) * u[1];
}
function arcExit(a) {
  return [a.centre[0] + Math.sin(a.exitAngle) * a.radius, a.centre[1], a.centre[2] + Math.cos(a.exitAngle) * a.radius];
}
/** Where the truck comes onto straight `k` from the segment before it, feet along the straight. */
function entryAlong(course, k) {
  const prev = course[(k - 1 + course.length) % course.length];
  return isArc(prev) ? along(course[k], arcExit(prev)) : 0;
}
/** Where straight `k`'s end line crosses it (the autopilot's `distanceToEndLine`), feet along the straight. */
function endLineAlong(course, k) {
  const next = course[(k + 1) % course.length];
  return along(course[k], isArc(next) ? next.centre : next.start);
}
/** The arc at slot `k` turns the other way from its straights. */
function loopsBack(course, k) {
  const a = course[k];
  if (!isArc(a)) return false;
  const s = course[k - 1], t = course[(k + 1) % course.length];
  const turn = wrapAngle(heading(t.end[0] - t.start[0], t.end[2] - t.start[2]) - heading(s.end[0] - s.start[0], s.end[2] - s.start[2]));
  const span = wrapAngle(a.exitAngle - a.entryAngle);
  return !(Math.abs(wrapAngle(span - turn)) <= SPAN_SLACK);
}
/** Straight `k`'s end line lies further behind where it is entered than its `decPoint`. */
function unreachable(course, k) {
  return endLineAlong(course, k) < entryAlong(course, k) - course[k].decPoint;
}

/**
 * The joins the autopilot cannot drive (slot indices of the arcs, each once): for tests and the docs' figures.
 * A course without arcs at the odd slots (not built by `buildCourse`) has none.
 */
export function courseFaults(course) {
  const out = new Set();
  const n = course.length;
  if (n < 2 || n % 2) return [];
  for (let k = 1; k < n; k += 2) if (loopsBack(course, k)) out.add(k);
  for (let k = 0; k < n; k += 2) {
    if (isArc(course[k]) || !unreachable(course, k)) continue;
    if (isArc(course[k + 1])) out.add(k + 1);
    const before = (k - 1 + n) % n;
    if (isArc(course[before])) out.add(before);
  }
  return [...out].sort((a, b) => a - b);
}

/** Where lines AB and CD cross in x and z (exact; the game's own crossing has a shortcut for lines with no x extent). */
function crossing(A, B, C, D) {
  const rx = B[0] - A[0], rz = B[2] - A[2], sx = D[0] - C[0], sz = D[2] - C[2];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((C[0] - A[0]) * sz - (C[2] - A[2]) * sx) / den;
  return [A[0] + rx * t, 0, A[2] + rz * t];
}

/** The join at arc slot `k` as a fillet of equal legs, at most half of each straight; null when the lines do not meet ahead. */
function evenFillet(course, k, ground, options) {
  const s = course[k - 1], t = course[(k + 1) % course.length];
  const [A, B, C, D] = [s.start, s.end, t.start, t.end];
  const P = crossing(A, B, C, D);
  if (!P) return null;
  const si = axis(s), tj = axis(t);
  // The lines must cross past the first straight's end and before the next one's start.
  const legFrom = (P[0] - B[0]) * si.u[0] + (P[2] - B[2]) * si.u[1];
  const legTo = (C[0] - P[0]) * tj.u[0] + (C[2] - P[2]) * tj.u[1];
  if (legFrom < 0 || legTo < 0) return null;
  const d = Math.min(Math.max(legFrom, legTo), legFrom + si.length / 2, legTo + tj.length / 2);
  if (!(d > 0.5)) return null;
  const from = [P[0] - si.u[0] * d, B[1], P[2] - si.u[1] * d];
  const to = [P[0] + tj.u[0] * d, C[1], P[2] + tj.u[1] * d];
  // The game's sharp-turn flag (OpenPhotex `arcBetween`).
  const turn = wrapAngle(heading(tj.u[0], tj.u[1]) - heading(si.u[0], si.u[1]));
  const gapSide = wrapAngle(heading(C[0] - B[0], C[2] - B[2]) - heading(si.u[0], si.u[1]));
  const farSide = Math.abs(turn) > Math.PI / 2 ? (gapSide <= 0 ? turn >= 0 : turn <= 0) : false;
  return { ...buildArc(from, P, to, farSide, true, ground, options), lastEntry: course[k].lastEntry };
}

/** The join at arc slot `k` as a straight from the first straight's end to the next one's start. */
function connector(course, k, ground, options) {
  const s = course[k - 1], t = course[(k + 1) % course.length];
  const B = s.end, C = t.start;
  // Each corner's speed by the game's touching-straights rule (buildArc's 30 ft default).
  const cornerB = buildArc(s.start, B, C, false, false, ground, options);
  const cornerC = buildArc(B, C, t.end, false, false, ground, options);
  return {
    seg: {
      ctype: 1, cspeedType: 0, start: [B[0], B[1], B[2]], end: [C[0], C[1], C[2]],
      decPoint: s.decPoint, speed: cornerC.speed, speedLimit: 0, trackWidth: s.trackWidth,
      lastEntry: course[k].lastEntry, connector: true,
    },
    speedIn: cornerB.speed,
  };
}

/** Whether arc `a` has no finite size: the lines of its two straights never cross. */
const broken = (a) => ![...a.centre, a.entryAngle, a.exitAngle, a.radius, a.decPoint, a.speed, a.bank ?? 0].every(Number.isFinite);

/**
 * The course with each join whose arc has no finite size (two straights running the same way side by side, whose lines
 * never cross: 4x4 Evolution 2's EGYPT and YUKON) made a straight across the gap. Under every computer driver: a course
 * with such an arc is otherwise no course at all, and its trucks have nowhere to go.
 *
 * @returns `{ course, bridged }`: `course` is the same array when nothing needed it; `bridged` the arc slots changed
 */
export function bridgeBrokenJoins(course, ground, options = {}) {
  const n = course.length, bridged = [];
  if (n < 4 || n % 2) return { course, bridged };
  for (let k = 1; k < n; k += 2) if (isArc(course[k]) && broken(course[k])) bridged.push(k);
  if (!bridged.length) return { course, bridged };
  const out = [...course];
  for (const k of bridged) {
    const { seg, speedIn } = connector(out, k, ground, options);
    out[k] = seg;
    out[k - 1] = { ...out[k - 1], speed: speedIn };
  }
  return { course: out, bridged };
}

/**
 * The course with the joins the autopilot cannot drive rebuilt.
 *
 * @param course   OpenPhotex `buildCourse`'s result: straight, arc, straight, arc...
 * @param ground   `(x, z) => height`, the ground the course was built over
 * @param options  `buildCourse`'s options (`sonicTrack`, `gripK`)
 * @returns `{ course, repaired }`: `course` is the same array when nothing needed it; `repaired` the arc slots changed
 */
export function repairCourse(course, ground, options = {}) {
  const n = course.length;
  if (n < 4 || n % 2 || courseFaults(course).length === 0) return { course, repaired: [] };
  const out = course.map((seg) => ({ ...seg }));
  const repaired = new Set();
  /** Straight `k - 1` reaches the speed of what follows it, as `buildCourse` has it. */
  const setInSpeed = (k, speed) => { out[k - 1] = { ...out[k - 1], speed }; };
  for (let pass = 0; pass < PASSES; pass++) {
    const faults = courseFaults(out);
    if (!faults.length) break;
    for (const k of faults) {
      if (!isArc(out[k]) && out[k].connector) continue;
      const before = out[k];
      const arc = pass === 0 && !loopsBack(out, k) ? evenFillet(out, k, ground, options) : null;
      if (arc) {
        out[k] = arc;
        // Still turning the wrong way round, or no better: a straight instead.
        if (!loopsBack(out, k)) { setInSpeed(k, arc.speed); repaired.add(k); continue; }
        out[k] = before;
      }
      const { seg, speedIn } = connector(out, k, ground, options);
      out[k] = seg;
      setInSpeed(k, speedIn);
      repaired.add(k);
    }
  }
  return { course: out, repaired: [...repaired].sort((a, b) => a - b) };
}
