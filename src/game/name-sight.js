/*
  Whether a truck's name tag (render/name-tags.js) is hidden: the ground or a fixed object stands between the camera
  and both the truck's body and its tag. The port's own rule (the game's names show through the world), so the tags
  no longer give away where every truck hidden from view is. Tested on the CPU against the drawn ground and the
  track's boxes that never move, so no picture is read back from the graphics card.

  Game feet and axes throughout. Pure, so it runs under Node.
*/
import { eulerToMatrix } from "../vendor/openphotex/sim/mtm2/math.js";

/** The grid the boxes are filed in, feet a cell: a sight line looks only at the boxes of the cells it crosses. */
export const SIGHT_CELL_FT = 256;
/** How far into a box the line must pass before it counts, feet: a tag at a wall's edge stays. */
export const BOX_INSET_FT = 0.5;
/** How far under the ground the line must pass, feet: the ground a truck stands on does not hide it. */
export const GROUND_SLACK_FT = 1.5;
/** Over a truck's place, feet: its body, which hides the tag only when it is out of sight too. */
export const BODY_UP_FT = 3;

const cellOf = (v) => Math.floor(v / SIGHT_CELL_FT);
const cellKey = (cx, cz) => `${cx},${cz}`;

/** One fixed box: its place, its turn (row major, world = m * local + pos), its extent inside the inset, a sphere round it. */
function sightBox(pos, m, min, max) {
  const reach = Math.hypot(...[0, 1, 2].map((k) => Math.max(Math.abs(min[k]), Math.abs(max[k]))));
  return { pos, m, min, max, reach };
}

/** The point `p` in the box's own frame (body = Mᵀ · (p - pos)). */
function local(box, p, out) {
  const d0 = p[0] - box.pos[0], d1 = p[1] - box.pos[1], d2 = p[2] - box.pos[2], m = box.m;
  out[0] = m[0] * d0 + m[3] * d1 + m[6] * d2;
  out[1] = m[1] * d0 + m[4] * d1 + m[7] * d2;
  out[2] = m[2] * d0 + m[5] * d1 + m[8] * d2;
  return out;
}

const holds = (box, l) => l[0] >= box.min[0] && l[0] <= box.max[0] && l[1] >= box.min[1] && l[1] <= box.max[1] && l[2] >= box.min[2] && l[2] <= box.max[2];

const la = [0, 0, 0], lb = [0, 0, 0];
/**
 * Whether the segment from `a` to `b` passes through `box`. A box holding either end does not count (a truck under a
 * roof, a camera inside a hall).
 */
export function boxCuts(box, a, b) {
  // The sphere round the box against the segment first.
  const ab0 = b[0] - a[0], ab1 = b[1] - a[1], ab2 = b[2] - a[2];
  const len2 = ab0 * ab0 + ab1 * ab1 + ab2 * ab2;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((box.pos[0] - a[0]) * ab0 + (box.pos[1] - a[1]) * ab1 + (box.pos[2] - a[2]) * ab2) / len2)) : 0;
  const q0 = a[0] + ab0 * t - box.pos[0], q1 = a[1] + ab1 * t - box.pos[1], q2 = a[2] + ab2 * t - box.pos[2];
  if (q0 * q0 + q1 * q1 + q2 * q2 > box.reach * box.reach) return false;
  local(box, a, la);
  local(box, b, lb);
  if (holds(box, la) || holds(box, lb)) return false;
  // The slabs.
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = lb[k] - la[k];
    if (Math.abs(d) < 1e-12) {
      if (la[k] < box.min[k] || la[k] > box.max[k]) return false;
      continue;
    }
    let u = (box.min[k] - la[k]) / d, v = (box.max[k] - la[k]) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}

/** Boxes already made (`{ pos, m, min, max }` as `sightBox` keeps them), filed by the 256 ft cells they reach into. */
export function fileSightBoxes(boxes) {
  const cells = new Map();
  boxes.forEach((box, i) => {
    for (let cx = cellOf(box.pos[0] - box.reach); cx <= cellOf(box.pos[0] + box.reach); cx++) {
      for (let cz = cellOf(box.pos[2] - box.reach); cz <= cellOf(box.pos[2] + box.reach); cz++) {
        const key = cellKey(cx, cz);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(i);
      }
    }
  });
  return { boxes, cells };
}

/** A box for `fileSightBoxes` from its place, Euler angles (theta, phi, psi) and extent; null when the inset leaves nothing. */
export function makeSightBox(pos, theta, phi, psi, min, max) {
  const lo = min.map((v) => v + BOX_INSET_FT), hi = max.map((v) => v - BOX_INSET_FT);
  if ([0, 1, 2].some((k) => hi[k] <= lo[k])) return null;
  return sightBox([...pos], eulerToMatrix(theta, phi, psi, new Array(9)), lo, hi);
}

/**
 * The track's boxes that never move (no mass, no path: buildings, walls, rocks) from `build.sim.boxes`
 * (worker/track-build.js), filed for `lineBlocked`. Crushable cars and loose objects move, so their boxes as the SIT
 * places them say nothing about where they are now. A box is its model's bounds, so an arch or an open shed hides what
 * is under it from outside; without bounds its size (length along z, width along x, height), about its place.
 */
export function sightBoxes(simBoxes) {
  const out = [];
  for (const b of simBoxes ?? []) {
    if (!b?.positionFt || b.mass > 0 || b.bvel) continue;
    let min, max;
    if (b.bounds) ({ min, max } = b.bounds);
    else if (b.sizeFt) {
      const [length = 0, width = 0, height = 0] = b.sizeFt;
      max = [width / 2, height / 2, length / 2];
      min = max.map((v) => -v);
    } else continue;
    const box = makeSightBox(b.positionFt, b.theta ?? 0, b.phi ?? 0, b.psi ?? 0, min, max);
    if (box) out.push(box);
  }
  return fileSightBoxes(out);
}

/** Whether a box of `filed` (`fileSightBoxes`) cuts the segment from `a` to `b`, looking at the cells along it. */
function boxesCut(filed, a, b) {
  if (!filed?.boxes.length) return false;
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  // Half a cell a step, each step's cell and its neighbours: no cell the line crosses is missed.
  const n = Math.max(1, Math.ceil(len / (SIGHT_CELL_FT / 2)));
  const cells = new Set(), seen = new Set();
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const x = cellOf(a[0] + (b[0] - a[0]) * s), z = cellOf(a[2] + (b[2] - a[2]) * s);
    for (const [cx, cz] of [[x, z], [x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) cells.add(cellKey(cx, cz));
  }
  for (const key of cells) {
    for (const k of filed.cells.get(key) ?? []) {
      if (seen.has(k)) continue;
      seen.add(k);
      if (boxCuts(filed.boxes[k], a, b)) return true;
    }
  }
  return false;
}

/**
 * Whether the line from `from` to `to` (game feet) is cut by the ground (`height(x, z)`, a world `worldFt` a side that
 * repeats) or by a box of `filed`.
 */
export function lineBlocked(from, to, height, worldFt, filed) {
  const d0 = to[0] - from[0], d1 = to[1] - from[1], d2 = to[2] - from[2];
  const len = Math.hypot(d0, d1, d2);
  if (len < 1) return false;
  const wrap = (v) => ((v % worldFt) + worldFt) % worldFt;
  // Every 4 ft up close, no more than 256 samples far away; the last few feet (the truck's own ground) skipped.
  const n = Math.min(256, Math.max(2, Math.ceil(len / 4)));
  const end = 1 - Math.min(6 / len, 0.5);
  for (let i = 1; i < n; i++) {
    const s = i / n;
    if (s > end) break;
    const x = from[0] + d0 * s, y = from[1] + d1 * s, z = from[2] + d2 * s;
    if (y < height(wrap(x), wrap(z)) - GROUND_SLACK_FT) return true;
  }
  // The boxes stand at their place in the world; the line is moved to the copy of the world they are in.
  const sx = from[0] - wrap(from[0]), sz = from[2] - wrap(from[2]);
  return boxesCut(filed, [from[0] - sx, from[1], from[2] - sz], [to[0] - sx, to[1], to[2] - sz]);
}

/**
 * Whether a truck at `pos` is out of sight from `eye` (game feet): neither its body (`bodyUpFt` over its place) nor its
 * tag (`tagUpFt`) can be seen.
 */
export function truckHidden(eye, pos, { bodyUpFt = BODY_UP_FT, tagUpFt, height, worldFt, boxes }) {
  const at = (up) => [pos[0], pos[1] + up, pos[2]];
  return lineBlocked(eye, at(bodyUpFt), height, worldFt, boxes) && lineBlocked(eye, at(tagUpFt), height, worldFt, boxes);
}
