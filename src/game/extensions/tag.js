/*
  Tag (docs/EXTENSIONS.md): one truck is It and hands that on by touching another, on any
  track in any weather, for a set number of minutes. An addition, not in the game.

  It is picked at random and held where it stands for 5 s after the countdown; a truck made It is
  not held, and may not tag back the truck that tagged it for 10 s. Each truck starts with the same
  points; once the start hold is over, each whole second a free truck inside the proximity zone round It
  gains points (by default 1 alongside It up to 5 at the zone's edge, 400 ft: the farther the more), and
  nothing farther off, while It loses 1. The zone and its points are set in Options; a tag moves points from the
  truck tagged to the one that tagged it, more when the victim is higher in the standings. Places go by
  points, the most the best. The rules (`createTag`, `tagStep`) run in
  the simulation worker after the race tick, with the hull touches of the step before.

  Computer trucks do not drive the course. It chases a truck it may tag, nearer first but with a bias
  toward those higher in the standings, going around a
  solid object and up a slope, and taking a ramp that faces its quarry. The others shadow It, keeping
  inside the zone where its points are best (`tagShadowBand`), and break away (a run, or the far side of an object)
  when It comes within 45 ft.

  Options can switch to Monster Truck Madness 64's rules instead (`tag64Step`): no touches, It passes to the nearest
  truck within 25 ft for a 50 point bonus, free trucks score more the closer they stay. Pure, so it runs under Node.
*/
import { byVehicle, fromVehicles, localIndex, vehicleIndex } from "./net-wire.js";
import { WORLD_FT } from "../../shared/scene-frame.js";
import { msg } from "../strings.js";

export const DEFAULT_TAG_MINUTES = 5;

/** Public metadata consumed by the extension loader. */
export const TAG_EXTENSION = Object.freeze({
  id: "tag",
  name: msg("Tag"),
  description: msg("One truck is It and passes that role by touching another truck."),
  length: Object.freeze({ key: "minutes", label: msg("Minutes"), default: DEFAULT_TAG_MINUTES, min: 1, max: 99 }),
  settings: Object.freeze([
    Object.freeze({
      key: "rules", label: msg("Rules"), type: "select", default: "openmtm2",
      options: Object.freeze([
        Object.freeze({ value: "openmtm2", label: msg("OpenMTM2: touch to tag, points for keeping a distance") }),
        Object.freeze({ value: "mtm64", label: msg("Monster Truck Madness 64: pass It within 25 ft, points for staying close, 5-minute rounds") }),
      ]),
    }),
    Object.freeze({ key: "minutes", legacyKey: "tagMinutes", label: msg("Round length (OpenMTM2 rules)"), type: "number", min: 1, max: 99, default: DEFAULT_TAG_MINUTES, suffix: msg("minutes") }),
    Object.freeze({ key: "proximity", label: msg("Proximity points"), type: "boolean", default: true }),
    Object.freeze({ key: "zoneFt", label: msg("Proximity zone"), type: "number", min: 50, max: 2000, default: 400, suffix: msg("feet") }),
    Object.freeze({ key: "nearPoints", label: msg("Points a second beside It"), type: "number", min: 0, max: 20, default: 1 }),
    Object.freeze({ key: "farPoints", label: msg("Points a second at the zone's edge"), type: "number", min: 0, max: 20, default: 5 }),
    Object.freeze({ key: "itDrain", label: msg("Points It loses a second"), type: "number", min: 0, max: 20, default: 1 }),
  ]),
  acceptsTrack: () => true,
  trackLocked: false,
  minEntrants: 2,
  weather: null,
  detailLevel: null,
});
export const IT_START_HOLD_S = 5;
/** No tag-backs: the truck that made It is safe from it this long. */
export const TAG_BACK_S = 10;
/** The arrow's colour over the It truck. */
export const IT_COLOUR = "#ffa21f";
/**
 * The It arrow's outline in its own plane, feet, tip first. The tip is the lowest point and the
 * winding is counter-clockwise seen from the marker's +Z, which is the side turned toward the camera.
 */
export const IT_ARROW = Object.freeze([
  Object.freeze([0, -3.4]),
  Object.freeze([2.35, -0.35]),
  Object.freeze([0.85, -0.35]),
  Object.freeze([0.85, 3.05]),
  Object.freeze([-0.85, 3.05]),
  Object.freeze([-0.85, -0.35]),
  Object.freeze([-2.35, -0.35]),
]);
/** A chaser aims ahead of its quarry by the distance over this speed, at most `LEAD_MAX_S`. */
const LEAD_SPEED_FT = 80, LEAD_MAX_S = 1.5;
/** Each truck starts here; tags move points between trucks. */
export const TAG_START_POINTS = 100;
/** Points moved on a tag: at least this much, up to `TAG_TRANSFER_MAX` for the leader. */
export const TAG_TRANSFER_MIN = 8;
export const TAG_TRANSFER_MAX = 28;
/** It treats a leader as this many feet closer when picking a quarry (not always the leader). */
export const CHASE_RANK_FT = 55;
/** Points lost per whole second while a truck is It, after the opening hold (the default; Options sets it). */
export const TAG_IT_DRAIN_PS = 1;
/**
 * The proximity zone's defaults: a free truck this near It (feet, on the ground) scores each whole second,
 * `TAG_NEAR_PS` beside It rising to `TAG_FAR_PS` at the edge, so a truck is paid for keeping its distance.
 */
export const TAG_ZONE_FT = 400;
export const TAG_NEAR_PS = 1, TAG_FAR_PS = 5;
/** The scoring Options gives Tag (`tagScoring`): the zone on or off, its size, its points and It's drain. */
export const TAG_SCORING = Object.freeze({ rules: "openmtm2", proximity: true, zoneFt: TAG_ZONE_FT, nearPoints: TAG_NEAR_PS, farPoints: TAG_FAR_PS, itDrain: TAG_IT_DRAIN_PS });
/** The two rule sets Options offers: OpenMTM2's own and Monster Truck Madness 64's. */
export const TAG_OPENMTM2 = "openmtm2", TAG_MTM64 = "mtm64";
/**
 * Monster Truck Madness 64's Tag (docs/EXTENSIONS.md, from mtm64conversion/docs/MINIGAME_RULES.md): the nearest truck
 * within `TAG64_CATCH_FT` of It becomes It and the old It gains `TAG64_BONUS`; no pass for `TAG64_COOLDOWN_S` after one;
 * a free truck gains `TAG64_FAR_PS` a second at `TAG64_NEAR_FT` or more, `TAG64_NEAR_MAX_PS x (1 - d^2 / TAG64_NEAR_FT^2)`
 * closer; a free truck within `TAG64_EDGE_FT` of the level's edge becomes It. The round is `TAG64_ROUND_S`.
 */
export const TAG64_CATCH_FT = 25, TAG64_BONUS = 50, TAG64_COOLDOWN_S = 3;
export const TAG64_NEAR_FT = 100, TAG64_NEAR_MAX_PS = 10, TAG64_FAR_PS = 1;
export const TAG64_EDGE_FT = 32, TAG64_ROUND_S = 300;
/** A computer shadow keeps this band from It under MTM64's rules, and breaks away nearer than `TAG64_BREAK_FT`. */
export const TAG64_SHADOW_FT = Object.freeze([35, 70]);
export const TAG64_BREAK_FT = 32;
/** A shadowing computer truck keeps this far from It with the default zone, and breaks away when It comes nearer than `BREAK_FT`. */
export const SHADOW_MIN_FT = 240, SHADOW_MAX_FT = 368, BREAK_FT = 45;
/** With the proximity points off, the shadow keeps clear of It in this band, feet. */
export const SHADOW_OFF_FT = Object.freeze([150, 300]);
/** A shy truck (`ctx.shy`, Cops & Robbers' robber) runs once the chaser is this near, and hides otherwise. */
export const SHY_PRESS_FT = 220;
/** Without a course to drive, a truck runs this far ahead of itself, away from It, and keeps within `HOME_FT` of home. */
const FLEE_FT = 150;
export const HOME_FT = 500;
const WANDER_RATE = 0.8, WANDER_MAX = 0.8;

/** How far a truck roams from the start when the course covers no ground, and how far past a real course. */
export const ROAM_FT = 1400;
export const ROAM_MARGIN_FT = 700;
/** A new aim lasts about this long, and is dropped once the truck arrives. */
export const AIM_MIN_S = 4, AIM_MAX_S = 8;
export const ARRIVE_FT = 48;
/** When It comes within `BREAK_FT`, this share of the computer trucks look for cover. The rest run. */
export const PRESSED_COVER_SHARE = 0.55;
/** Cruise, a run for cover, a flat-out run, the chase, and a ramp taken on the way. */
export const TAG_SPEED = Object.freeze({ wander: 64, shadow: 80, cover: 82, flee: 92, chase: 90, ramp: 90 });
/** A box counts as cover once it reaches this far and stands this tall, feet. Checkpoints and props that never collide do not. */
export const COVER_REACH_FT = 8, COVER_TALL_FT = 8;
/** How far past a cover a truck aims when it hides, and how far wide of one it aims when it goes round. */
export const HIDE_STANDOFF_FT = 36, FLANK_FT = 40;
/** A ramp is worth taking when it is at least this big and the quarry is still this far off. */
export const RAMP_MIN_HEIGHT = 6, RAMP_MIN_LENGTH = 16, RAMP_CHASE_FT = 140, RAMP_REACH_FT = 300;
/** Half a truck's width, the room kept round a movable object, feet. */
export const TRUCK_HALF_WIDTH_FT = 5;
/** The steepest rise a truck is sent up, feet per foot (about 31 degrees), judged every `PROBE_STEP_FT` along the way. */
export const CLIMB_GRADE = 0.6, PROBE_STEP_FT = 14;
/** How far ahead the way is looked over, and the turns either side tried when it is too steep or wet, radians. */
export const PROBE_FT = 140;
export const DETOUR_TURNS = Object.freeze([0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]);
const MAP_MARGIN = 96;

/**
 * Tag's scoring from its Options (`settingsForExtension`), each value held to its range: missing ones take the defaults.
 */
export function tagScoring(settings = {}) {
  const num = (key, min, max) => {
    const v = Number(settings?.[key]);
    return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : TAG_SCORING[key];
  };
  return {
    rules: settings?.rules === TAG_MTM64 ? TAG_MTM64 : TAG_OPENMTM2,
    proximity: settings?.proximity === undefined ? TAG_SCORING.proximity : !!settings.proximity,
    zoneFt: num("zoneFt", 50, 2000), nearPoints: num("nearPoints", 0, 20), farPoints: num("farPoints", 0, 20), itDrain: num("itDrain", 0, 20),
  };
}

/**
 * The distances a shadowing computer truck keeps from It, feet: where the zone pays best. Paid more far off, it stays
 * 60 to 92 percent of the way out; paid more close in, 40 to 87 percent (the old 60 to 130 ft of a 150 ft zone).
 */
export function tagShadowBand(scoring = TAG_SCORING) {
  if (scoring.rules === TAG_MTM64) return [...TAG64_SHADOW_FT];
  if (!scoring.proximity) return [...SHADOW_OFF_FT];
  const z = scoring.zoneFt;
  return scoring.farPoints >= scoring.nearPoints ? [Math.round(z * 0.6), Math.round(z * 0.92)] : [Math.round(z * 0.4), Math.round(z * 0.87)];
}

/** A game of Tag among `count` trucks, It picked by `random`, scored by `scoring` (`tagScoring`). */
export function createTag(count, random = Math.random, scoring = TAG_SCORING) {
  const mtm64 = scoring?.rules === TAG_MTM64;
  return {
    scoring: { ...TAG_SCORING, ...scoring },
    it: Math.min(count - 1, Math.floor(random() * count)),
    itTime: new Array(count).fill(0),
    points: new Array(count).fill(mtm64 ? 0 : TAG_START_POINTS),
    /** Whole-second accumulator for per-second scoring once the opening hold has ended. */
    second: 0,
    /** It is held until this time (seconds since the countdown ended); MTM64's rules hold nobody. */
    holdUntil: mtm64 ? 0 : IT_START_HOLD_S,
    /** The truck It may not tag back, and until when. */
    safe: -1, safeUntil: 0,
    /** MTM64's rules: It cannot be passed on until this time. */
    passUntil: 0,
    /** The last tag (`{ kind: "tag", from, to, points }`) and how many there have been. */
    event: null, events: 0,
  };
}

/** Points drained from It over `seconds` whole seconds. */
export function tagItDrain(seconds, scoring = TAG_SCORING) {
  return scoring.itDrain * seconds;
}

/**
 * Points per whole second for a free truck `distance` feet from It: inside the zone, `nearPoints` beside It to
 * `farPoints` at the edge, in a straight line rounded to the nearest point; nothing outside it, or with the zone off.
 */
export function tagZoneRate(distance, scoring = TAG_SCORING) {
  if (!scoring.proximity || !(distance < scoring.zoneFt)) return 0;
  const k = Math.max(0, distance) / scoring.zoneFt;
  return Math.round(scoring.nearPoints + (scoring.farPoints - scoring.nearPoints) * k);
}

/** Truck `i`'s distance from It on the ground, feet, from `positions` (`[x, y, z]` each); Infinity without them. */
export function itDistance(tag, positions, i) {
  const p = positions?.[i], q = positions?.[tag.it];
  return p && q ? Math.hypot(p[0] - q[0], p[2] - q[2]) : Infinity;
}

/**
 * One step once the countdown has ended: `clock` the seconds since, `touches` the pairs of trucks
 * whose hulls met in the step before, `positions` each truck's position. It's time grows; once the
 * opening hold is over, each whole second a free truck near It gains `tagZoneRate` points and It loses
 * points, and a touch with It moves points from the other truck and makes it It. Returns the tag, or null.
 */
export function tagStep(tag, clock, dt, touches = [], positions = null, edgeFt = DEFAULT_LEVEL_EDGE_FT) {
  if (tag.scoring?.rules === TAG_MTM64) return tag64Step(tag, clock, dt, positions, edgeFt);
  tag.itTime[tag.it] += dt;
  if (clock < tag.holdUntil) return null;
  tag.second += dt;
  const ticks = Math.floor(tag.second + 1e-9);
  if (ticks > 0) {
    tag.second = Math.max(0, tag.second - ticks);
    const scoring = tag.scoring ?? TAG_SCORING;
    const drain = tagItDrain(ticks, scoring);
    for (let i = 0; i < tag.points.length; i++) {
      tag.points[i] = i === tag.it ? Math.max(0, tag.points[i] - drain) : tag.points[i] + tagZoneRate(itDistance(tag, positions, i), scoring) * ticks;
    }
  }
  for (const [a, b] of touches) {
    const other = a === tag.it ? b : b === tag.it ? a : -1;
    if (other < 0 || other === tag.it || tagSafe(tag, other, clock)) continue;
    const n = tag.points.length;
    const victimPlace = tagRanks(tag)[other];
    const moved = Math.min(tag.points[other], tagTransfer(n, victimPlace));
    tag.points[other] -= moved;
    tag.points[tag.it] += moved;
    tag.event = { kind: "tag", from: tag.it, to: other, points: Math.round(moved) };
    tag.events++;
    tag.safe = tag.it;
    tag.safeUntil = clock + TAG_BACK_S;
    tag.it = other;
    return tag.event;
  }
  return null;
}

/** An MTM2 level's size, feet: 256 terrain cells of 32 ft. */
export const DEFAULT_LEVEL_EDGE_FT = 256 * 32;

/**
 * MTM64's points a second for a free truck `distance` feet from It: `TAG64_FAR_PS` at `TAG64_NEAR_FT` or more, else
 * `TAG64_NEAR_MAX_PS x (1 - d^2 / TAG64_NEAR_FT^2)` (the game's formula, under 1 between about 95 and 100 ft).
 */
export function tag64Rate(distance) {
  if (!(distance < TAG64_NEAR_FT)) return TAG64_FAR_PS;
  const d = Math.max(0, distance);
  return TAG64_NEAR_MAX_PS * (1 - (d * d) / (TAG64_NEAR_FT * TAG64_NEAR_FT));
}

/** Whether a point is out of an MTM64 Tag arena: within `TAG64_EDGE_FT` of the level's edge (`edgeFt` its size). */
export const tag64Outside = (pos, edgeFt = DEFAULT_LEVEL_EDGE_FT) => !!pos
  && (pos[0] < TAG64_EDGE_FT || pos[2] < TAG64_EDGE_FT || pos[0] > edgeFt - TAG64_EDGE_FT || pos[2] > edgeFt - TAG64_EDGE_FT);

/**
 * One step of MTM64's Tag: free trucks gain `tag64Rate` points continuously; once the pass cooldown is over, the nearest
 * truck within `TAG64_CATCH_FT` of It becomes It and the old It gains `TAG64_BONUS` (`{ kind: "tag", from, to, points }`),
 * else a free truck out of the arena becomes It (`{ kind: "out", from, to, points: 0 }`). Hull touches play no part.
 */
export function tag64Step(tag, clock, dt, positions, edgeFt = DEFAULT_LEVEL_EDGE_FT) {
  tag.itTime[tag.it] += dt;
  const n = tag.points.length;
  for (let i = 0; i < n; i++) if (i !== tag.it) tag.points[i] += tag64Rate(itDistance(tag, positions, i)) * dt;
  if (clock < (tag.passUntil ?? 0) || !positions) return null;
  let to = -1, best = Infinity;
  for (let i = 0; i < n; i++) {
    if (i === tag.it) continue;
    const d = itDistance(tag, positions, i);
    if (d < TAG64_CATCH_FT && d < best) { best = d; to = i; }
  }
  let event = null;
  if (to >= 0) {
    tag.points[tag.it] += TAG64_BONUS;
    event = { kind: "tag", from: tag.it, to, points: TAG64_BONUS };
  } else {
    to = positions.findIndex((p, i) => i !== tag.it && tag64Outside(p, edgeFt));
    if (to < 0) return null;
    event = { kind: "out", from: tag.it, to, points: 0 };
  }
  tag.event = event;
  tag.events++;
  tag.it = to;
  tag.passUntil = clock + TAG64_COOLDOWN_S;
  return event;
}

/** Whether truck `i` is held at `clock`: It, while its hold lasts. */
export const tagHeld = (tag, i, clock) => i === tag.it && clock < tag.holdUntil;

/** Whether It may not tag truck `i` at `clock`: the one that made it It, for `TAG_BACK_S`. */
export const tagSafe = (tag, i, clock) => i === tag.safe && clock < tag.safeUntil;

/** Points moved when It tags the truck in `place` (1 is the leader) among `count` trucks. */
export function tagTransfer(count, place) {
  if (count <= 1) return TAG_TRANSFER_MAX;
  const t = (count - place) / (count - 1);
  return Math.round(TAG_TRANSFER_MIN + (TAG_TRANSFER_MAX - TAG_TRANSFER_MIN) * t);
}

/**
 * Each truck's shared place by points (1 plus the count of trucks with strictly more points), so tied
 * trucks have the same value and chase bias regardless of entry order.
 */
export function tagRanks(tag) {
  return tag.points.map((p) => 1 + tag.points.filter((o) => o > p).length);
}

/** Each truck's place: the most points first, ties by entry order. */
export function tagPlaces(tag) {
  const order = tag.points.map((_, i) => i).sort((i, j) => (tag.points[j] - tag.points[i]) || (i - j));
  const places = new Array(order.length);
  order.forEach((i, k) => { places[i] = k + 1; });
  return places;
}

/**
 * Where It at `pos` drives: at one of `quarry` (`{ pos, vel, place? }` each, world ft and ft/s; null
 * for a truck not to chase), nearer first but with `place` (1 is the leader) counting like `CHASE_RANK_FT / place`
 * feet off the distance, ahead of it by the real distance over 80 ft/s, at most 1.5 s. Null with none.
 */
export function chasePoint(pos, quarry) {
  let best = null, bestCost = Infinity, bestD = 0;
  for (const q of quarry) {
    if (!q) continue;
    const d = Math.hypot(q.pos[0] - pos[0], q.pos[2] - pos[2]);
    const bias = q.place > 0 ? CHASE_RANK_FT / q.place : 0;
    const cost = d - bias;
    if (cost < bestCost) { bestCost = cost; bestD = d; best = q; }
  }
  if (!best) return null;
  const lead = Math.min(LEAD_MAX_S, bestD / LEAD_SPEED_FT);
  return [best.pos[0] + best.vel[0] * lead, best.pos[1], best.pos[2] + best.vel[2] * lead];
}

/** A slow wander for a fleeing truck's way, radians, stepped by `random`. */
export function wander(angle, dt, random = Math.random) {
  return Math.max(-WANDER_MAX, Math.min(WANDER_MAX, angle + (random() - 0.5) * WANDER_RATE * dt * 2));
}

/**
 * Where a truck at `pos` runs from It at `itPos`, its way turned by `angle`, kept within `HOME_FT` of `home`
 * (`[x, z]`; the start grid's middle), so it runs round the track rather than off across the world.
 */
export function fleePoint(pos, itPos, angle = 0, home = null) {
  let dx = pos[0] - itPos[0], dz = pos[2] - itPos[2];
  const d = Math.hypot(dx, dz) || 1;
  dx /= d; dz /= d;
  const c = Math.cos(angle), s = Math.sin(angle);
  let x = pos[0] + (dx * c - dz * s) * FLEE_FT, z = pos[2] + (dx * s + dz * c) * FLEE_FT;
  if (home) {
    const hx = x - home[0], hz = z - home[1], far = Math.hypot(hx, hz);
    if (far > HOME_FT) { x = home[0] + (hx * HOME_FT) / far; z = home[1] + (hz * HOME_FT) / far; }
  }
  return [x, pos[1], z];
}

/** A driver's memory: the point it is making for, until when, and which kind of aim it is. */
export function createTagDriver() {
  return { point: null, until: 0, kind: "wander", wasPressed: false, angle: 0 };
}

/**
 * A cover from a level box (`{ pos, half, type }`) or a wall already measured (`{ pos, reach, tall }`).
 * Null when it is too small to hide a truck, or a kind that never stops one (checkpoint, goal, billboard).
 */
export function coverOf(box) {
  if (!box?.pos) return null;
  if (box.type === 6 || box.type === 7 || box.type === 8) return null;
  const reach = box.reach ?? (box.half ? Math.hypot(box.half[0], box.half[2]) : 0);
  const tall = box.tall ?? (box.half ? box.half[1] * 2 : 0);
  if (reach < COVER_REACH_FT || tall < COVER_TALL_FT) return null;
  return { pos: box.pos, reach, tall };
}

/**
 * A movable object (a box with mass: a barrel, a car) as something to drive round: `{ pos, reach, tall }`, its reach
 * grown by half a truck's width. Null for a fixed box or a kind no truck meets (checkpoint, goal, billboard).
 */
export function movableOf(box) {
  if (!box?.pos || !box.half || !(box.mass > 0)) return null;
  if (box.type === 6 || box.type === 7 || box.type === 8) return null;
  const reach = Math.hypot(box.half[0], box.half[2]);
  if (reach < 1) return null;
  return { pos: box.pos, reach: reach + TRUCK_HALF_WIDTH_FT, tall: box.half[1] * 2 };
}

/**
 * The rectangle trucks roam, in game feet. A course that actually covers ground (its points plus the
 * start grid span more than 160 ft) is grown by `ROAM_MARGIN_FT`, so a wander leaves the racing line
 * for the terrain around it. Otherwise the square is `ROAM_FT` around `home` (`[x, z]`). Either way
 * it stays on the map.
 */
export function roamRect(points, home, worldFt = WORLD_FT) {
  // `worldFt`: the world's side (8192 ft, or a track format version 6 world's).
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, n = 0;
  const take = (x, z) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    n++;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  };
  take(home[0], home[1]);
  for (const p of points ?? []) take(p[0], p[1]);
  const wide = n > 1 && (maxX - minX > 160 || maxZ - minZ > 160);
  const margin = wide ? ROAM_MARGIN_FT : ROAM_FT;
  if (!wide) { minX = maxX = home[0]; minZ = maxZ = home[1]; }
  return clampRect({ minX: minX - margin, maxX: maxX + margin, minZ: minZ - margin, maxZ: maxZ + margin }, worldFt);
}

function clampRect(rect, worldFt = WORLD_FT) {
  const limit = worldFt - MAP_MARGIN;
  const fit = (a, b) => {
    let min = Math.max(MAP_MARGIN, Math.min(a, b));
    let max = Math.min(limit, Math.max(a, b));
    if (max - min < 200) {
      const mid = (min + max) / 2;
      min = Math.max(MAP_MARGIN, mid - 100);
      max = Math.min(limit, min + 200);
      min = max - 200;
    }
    return [min, max];
  };
  const [minX, maxX] = fit(rect.minX, rect.maxX);
  const [minZ, maxZ] = fit(rect.minZ, rect.maxZ);
  return { minX, maxX, minZ, maxZ };
}

/** A point kept inside `rect`. */
export function clampToRect(point, rect) {
  return [
    Math.max(rect.minX, Math.min(rect.maxX, point[0])),
    point[1],
    Math.max(rect.minZ, Math.min(rect.maxZ, point[2])),
  ];
}

/** A random point inside `rect`, from `random`. */
export function wanderPoint(rect, random) {
  return [
    rect.minX + random() * (rect.maxX - rect.minX),
    0,
    rect.minZ + random() * (rect.maxZ - rect.minZ),
  ];
}

/** Where `x, z` falls on the segment from A to B: `t` along it, and the distance off it. */
function along(ax, az, bx, bz, x, z) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1) return { t: 0, dist: Math.hypot(x - ax, z - az) };
  const t = ((x - ax) * dx + (z - az) * dz) / len2;
  const u = Math.max(0, Math.min(1, t));
  return { t, dist: Math.hypot(x - (ax + dx * u), z - (az + dz * u)) };
}

/**
 * The tallest cover standing on the way from `from` to `to` (`{ pos, reach, tall }` each), or null.
 * It has to lie on the span, not at either truck's feet.
 */
export function coverBetween(covers, from, to) {
  let best = null, bestTall = -1;
  for (const c of covers) {
    const { t, dist } = along(from[0], from[2], to[0], to[2], c.pos[0], c.pos[2]);
    if (t < 0.08 || t > 0.96 || dist > c.reach) continue;
    if (c.tall > bestTall) { best = c; bestTall = c.tall; }
  }
  return best;
}

/** A point just past `cover`, on the side away from It. */
export function hideBehind(cover, itPos) {
  let dx = cover.pos[0] - itPos[0], dz = cover.pos[2] - itPos[2];
  const d = Math.hypot(dx, dz) || 1;
  dx /= d; dz /= d;
  const dist = cover.reach + HIDE_STANDOFF_FT;
  return [cover.pos[0] + dx * dist, itPos[1] ?? 0, cover.pos[2] + dz * dist];
}

/** The side of `cover` nearer `from`, wide of it, on the way to `to`. */
export function flankPoint(from, to, cover) {
  const dx = to[0] - from[0], dz = to[2] - from[2];
  const len = Math.hypot(dx, dz) || 1;
  const px = -dz / len, pz = dx / len;
  const off = cover.reach + FLANK_FT;
  const y = to[1] ?? 0;
  const a = [cover.pos[0] + px * off, y, cover.pos[2] + pz * off];
  const b = [cover.pos[0] - px * off, y, cover.pos[2] - pz * off];
  const da = Math.hypot(a[0] - from[0], a[2] - from[2]);
  const db = Math.hypot(b[0] - from[0], b[2] - from[2]);
  return da <= db ? a : b;
}

/**
 * How good a hiding spot `point` is from It at `itPos`. High ground, a ridge between them, and a
 * cover on the line all add; water, a cliff down from `from`, and a point on top of It take away.
 * `heightAt(x, z)` is the ground, feet.
 */
export function hideScore(point, itPos, heightAt, covers, { from = null, water = null } = {}) {
  const h = heightAt(point[0], point[2]);
  const ih = heightAt(itPos[0], itPos[2]);
  let score = 0;
  const rise = h - ih;
  if (rise > 6) score += Math.min(36, rise);
  const mid = heightAt((point[0] + itPos[0]) / 2, (point[2] + itPos[2]) / 2);
  const ridge = mid - Math.max(h, ih);
  if (ridge > 5) score += Math.min(28, ridge * 1.5);
  const cover = coverBetween(covers, itPos, point);
  if (cover) score += 22 + Math.min(18, cover.tall);
  const away = Math.hypot(point[0] - itPos[0], point[2] - itPos[2]);
  if (away < 90) score -= 40;
  else score += Math.min(16, away / 80);
  if (water !== null && water !== undefined && h < water + 1.5) score -= 70;
  if (from) {
    const drop = heightAt(from[0], from[2]) - h;
    if (drop > 28) score -= drop * 0.5;
  }
  return score;
}

/**
 * The ground from `from` along `heading` for `length` feet: "steep" when it rises faster than `CLIMB_GRADE` anywhere,
 * else "wet" when any of it lies under `water` (null for none), else "clear".
 */
export function probeLine(from, heading, length, heightAt, water = null) {
  const sx = Math.sin(heading), sz = Math.cos(heading);
  let last = heightAt(from[0], from[2]);
  let wet = false;
  for (let d = PROBE_STEP_FT; d <= length + 1e-6; d += PROBE_STEP_FT) {
    const h = heightAt(from[0] + sx * d, from[2] + sz * d);
    if ((h - last) / PROBE_STEP_FT > CLIMB_GRADE) return "steep";
    if (water !== null && water !== undefined && h < water + 1.5) wet = true;
    last = h;
  }
  return wet ? "wet" : "clear";
}

/**
 * The immediate point to steer at: around a cover or a movable object on the line, round a slope too steep to climb
 * or water (the nearest turn either side whose way is clear, `DETOUR_TURNS`), a step up a long slope, else `point`
 * itself. Water is crossed when there is no dry way, or when `point` is in it; a slope too steep everywhere is driven
 * at all the same.
 */
export function routePoint(pos, point, covers, heightAt, { water = null } = {}) {
  if (!point) return null;
  const blocked = coverBetween(covers ?? [], pos, point);
  if (blocked) return flankPoint(pos, point, blocked);
  if (!heightAt) return point;
  const dist = Math.hypot(point[0] - pos[0], point[2] - pos[2]);
  if (dist < 40) return point;
  const heading = Math.atan2(point[0] - pos[0], point[2] - pos[2]);
  const straight = probeLine(pos, heading, Math.min(PROBE_FT, dist), heightAt, water);
  const intoWater = water !== null && water !== undefined && heightAt(point[0], point[2]) < water + 1.5;
  if (straight === "steep" || (straight === "wet" && !intoWater)) {
    let wet = null;
    for (const turn of DETOUR_TURNS) {
      const h = heading + turn;
      const probe = probeLine(pos, h, PROBE_FT * 0.8, heightAt, water);
      if (probe === "clear") return ahead(pos, h, PROBE_FT * 0.8, point[1]);
      if (probe === "wet" && wet === null) wet = h;
    }
    // No dry way round: the water rather than a wall.
    if (straight === "steep" && wet !== null) return ahead(pos, wet, PROBE_FT * 0.8, point[1]);
    return point;
  }
  if (dist < 80) return point;
  const fromH = heightAt(pos[0], pos[2]);
  const toH = heightAt(point[0], point[2]);
  if (!(toH > fromH + 14)) return point;
  const step = [pos[0] + (point[0] - pos[0]) * 0.4, point[1], pos[2] + (point[2] - pos[2]) * 0.4];
  const stepH = heightAt(step[0], step[2]);
  if (stepH > fromH + 3 && stepH < toH + 8) return step;
  return point;
}

const ahead = (pos, heading, d, y = 0) => [pos[0] + Math.sin(heading) * d, y, pos[2] + Math.cos(heading) * d];

/** The ramp's nose (the high end, body +z) and tail. */
function rampEnds(r) {
  const fx = r.matrix[2], fz = r.matrix[8];
  const half = r.length * 0.5;
  return {
    nose: [r.pos[0] + fx * half, r.pos[1], r.pos[2] + fz * half],
    tail: [r.pos[0] - fx * half, r.pos[1], r.pos[2] - fz * half],
    fx, fz,
  };
}

function rampUseful(r) {
  return !!r?.matrix && (r.height ?? 0) >= RAMP_MIN_HEIGHT && (r.length ?? 0) >= RAMP_MIN_LENGTH;
}

/**
 * The tail of a ramp It should run up: it faces the quarry, it lies on the way, and the quarry is
 * still far enough that the launch is worth leaving the straight chase. Null otherwise.
 */
export function rampLaunch(pos, quarry, ramps) {
  if (!ramps?.length) return null;
  const chase = Math.hypot(quarry[0] - pos[0], quarry[2] - pos[2]);
  if (chase < RAMP_CHASE_FT) return null;
  let best = null, bestD = RAMP_REACH_FT;
  for (const r of ramps) {
    if (!rampUseful(r)) continue;
    const { nose, tail, fx, fz } = rampEnds(r);
    const qx = quarry[0] - nose[0], qz = quarry[2] - nose[2];
    const ql = Math.hypot(qx, qz) || 1;
    if ((fx * qx + fz * qz) / ql < 0.5) continue;
    const tx = tail[0] - pos[0], tz = tail[2] - pos[2];
    if (tx * (quarry[0] - pos[0]) + tz * (quarry[2] - pos[2]) <= 0) continue;
    const d = Math.hypot(tx, tz);
    if (d < bestD && d < chase) { bestD = d; best = tail; }
  }
  return best;
}

/** The tail of a ramp whose nose points away from It, when the truck is near enough to take it. */
export function rampAway(pos, itPos, ramps) {
  if (!ramps?.length) return null;
  let best = null, bestD = 340;
  for (const r of ramps) {
    if (!rampUseful(r)) continue;
    const { nose, tail, fx, fz } = rampEnds(r);
    const ax = nose[0] - itPos[0], az = nose[2] - itPos[2];
    const al = Math.hypot(ax, az) || 1;
    if ((fx * ax + fz * az) / al < 0.4) continue;
    const d = Math.hypot(pos[0] - tail[0], pos[2] - tail[2]);
    if (d < bestD) { bestD = d; best = tail; }
  }
  return best;
}

function bestHide(ctx) {
  const { rect, itPos, pos, heightAt, covers, ramps, water, random } = ctx;
  let best = null, bestS = -Infinity;
  const consider = (p, bonus = 0) => {
    const q = clampToRect(p, rect);
    const s = hideScore(q, itPos, heightAt, covers, { from: pos, water }) + bonus;
    if (s > bestS) { bestS = s; best = q; }
  };
  for (const c of covers) {
    if (Math.hypot(c.pos[0] - pos[0], c.pos[2] - pos[2]) > 520) continue;
    consider(hideBehind(c, itPos), Math.min(10, c.tall * 0.25));
  }
  const jump = rampAway(pos, itPos, ramps);
  if (jump) consider(jump, 24);
  for (let i = 0; i < 8; i++) consider(wanderPoint(rect, random));
  return best ?? wanderPoint(rect, random);
}

/** A point `distance` feet from It, on the side the truck is on, turned by `angle`. */
export function shadowPoint(pos, itPos, angle = 0, distance = (SHADOW_MIN_FT + SHADOW_MAX_FT) / 2) {
  const base = Math.atan2(pos[0] - itPos[0], pos[2] - itPos[2]) + angle;
  return [itPos[0] + Math.sin(base) * distance, itPos[1], itPos[2] + Math.cos(base) * distance];
}

function pickFree(driver, ctx, pressed) {
  if (!pressed && ctx.shy) {
    // A truck that wants no company (Cops & Robbers' robber) hides while the chaser is away.
    driver.point = bestHide(ctx);
    driver.kind = "cover";
  } else if (!pressed) {
    // The points are near It: keep a distance from it, on the truck's own side, moving round it now and then.
    const [near, far] = ctx.shadow ?? [SHADOW_MIN_FT, SHADOW_MAX_FT];
    driver.angle = (ctx.random() - 0.5) * 1.6;
    driver.shadow = near + ctx.random() * (far - near);
    driver.point = clampToRect(shadowPoint(ctx.pos, ctx.itPos, driver.angle, driver.shadow), ctx.rect);
    driver.kind = "shadow";
  } else if (ctx.random() < PRESSED_COVER_SHARE) {
    driver.point = bestHide(ctx);
    driver.kind = "cover";
  } else {
    driver.angle = wander(driver.angle, 1, ctx.random);
    driver.point = clampToRect(fleePoint(ctx.pos, ctx.itPos, driver.angle), ctx.rect);
    driver.kind = "flee";
  }
  driver.until = ctx.clock + AIM_MIN_S + ctx.random() * (AIM_MAX_S - AIM_MIN_S);
}

/** How fast a computer truck drives for its aim, ft/s: a shadow slows as it reaches its place beside It. */
export function tagSpeed(driver, pos, point) {
  const top = TAG_SPEED[driver.kind] ?? TAG_SPEED.wander;
  if (driver.kind !== "shadow" || !point) return top;
  return Math.min(top, Math.hypot(point[0] - pos[0], point[2] - pos[2]) * 0.8);
}

/**
 * The point this computer truck steers toward, and the kind of aim on `driver` (`createTagDriver`).
 * `role` is `"it"` or `"free"`. `ctx` is `{ clock, pos, itPos, quarry, rect, covers, ramps, heightAt, water, random, shy?, shadow?, breakFt? }`;
 * a `shy` free truck runs and hides from It instead of shadowing it; `breakFt` is how near It may come before a shadow
 * breaks away (`BREAK_FT` without it); `shadow` is the band a shadow keeps from It
 * (`tagShadowBand`, the default zone's without it).
 * `quarry` is the list `chasePoint` takes. The point it returns may be a step around a cover or up a slope;
 * `driver.point` stays the place it means to reach.
 */
export function tagDrivePoint(driver, role, ctx) {
  const covers = ctx.covers ?? [];
  const heightAt = ctx.heightAt;
  if (role === "it") {
    const lead = chasePoint(ctx.pos, ctx.quarry ?? []);
    if (lead) {
      const launch = rampLaunch(ctx.pos, lead, ctx.ramps ?? []);
      const aim = launch ?? lead;
      driver.point = aim;
      driver.kind = launch ? "ramp" : "chase";
      driver.until = ctx.clock + AIM_MAX_S;
      return routePoint(ctx.pos, aim, ctx.avoid ?? covers, heightAt, { water: ctx.water });
    }
  }
  const itNear = Math.hypot(ctx.pos[0] - ctx.itPos[0], ctx.pos[2] - ctx.itPos[2]);
  const pressed = itNear < (ctx.shy ? SHY_PRESS_FT : ctx.breakFt ?? BREAK_FT);
  const arrived = driver.point && Math.hypot(driver.point[0] - ctx.pos[0], driver.point[2] - ctx.pos[2]) < ARRIVE_FT;
  const pressEdge = pressed && !driver.wasPressed;
  const stale = driver.kind === "chase" || driver.kind === "ramp";
  driver.wasPressed = pressed;
  // A run is over once It is left behind past the shadow's distance; a shadow breaks away when It comes close.
  const clear = !ctx.shy && (driver.kind === "flee" || driver.kind === "cover") && itNear > (ctx.shadow?.[1] ?? SHADOW_MAX_FT);
  // A shadow's place moves with It, so reaching it does not end it; its time does.
  const done = arrived && driver.kind !== "shadow";
  if (!driver.point || stale || ctx.clock >= driver.until || done || clear || (pressEdge && driver.kind === "shadow")) {
    pickFree(driver, ctx, pressed);
  }
  // A shadow follows It as it moves.
  if (driver.kind === "shadow") driver.point = clampToRect(shadowPoint(ctx.pos, ctx.itPos, driver.angle, driver.shadow), ctx.rect);
  return routePoint(ctx.pos, driver.point, ctx.avoid ?? covers, heightAt, { water: ctx.water });
}

// ---- Over the network (docs/EXTENSIONS.md) ----

/** Tag's state as the room owner's machine sends it: truck indexes as vehicle numbers. */
export function tagToWire(s, vehicleOf) {
  const v = (i) => vehicleIndex(i, vehicleOf);
  return {
    it: v(s.it), itTime: byVehicle(s.itTime, vehicleOf), points: byVehicle(s.points, vehicleOf), holdUntil: s.holdUntil,
    safe: v(s.safe), safeUntil: s.safeUntil, passUntil: s.passUntil ?? 0, events: s.events, over: !!s.over,
    event: s.event ? { ...s.event, from: v(s.event.from), to: v(s.event.to) } : null,
    ...(s.scoring ? { scoring: s.scoring } : {}),
  };
}

/** The owner's Tag state in this machine's truck order (`count` trucks). */
export function tagFromWire(d, localOf, count) {
  const i = (vehicle) => localIndex(vehicle, localOf);
  return {
    it: Math.max(0, i(d.it)), itTime: fromVehicles(d.itTime, localOf, count, 0), points: fromVehicles(d.points, localOf, count, TAG_START_POINTS),
    holdUntil: Number(d.holdUntil) || 0, safe: i(d.safe), safeUntil: Number(d.safeUntil) || 0, passUntil: Number(d.passUntil) || 0,
    events: d.events | 0, over: !!d.over,
    event: d.event ? { ...d.event, from: i(d.event.from), to: i(d.event.to) } : null,
    ...(d.scoring ? { scoring: tagScoring(d.scoring) } : {}),
  };
}

/** Take the owner's state into a game of this machine (its `second` accumulator stays its own; the owner's scoring rules). */
export function tagAdopt(tag, state) {
  Object.assign(tag, { it: state.it, itTime: state.itTime, points: state.points, holdUntil: state.holdUntil, safe: state.safe, safeUntil: state.safeUntil, passUntil: state.passUntil ?? 0, event: state.event, events: state.events });
  if (state.scoring) tag.scoring = state.scoring;
}
