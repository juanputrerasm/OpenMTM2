/*
  Community Patch 4 beta 0.54 hotfix 4 on the surface models (docs/CP4_EXE_ANALYSIS.md 21; its author published no
  source code): the static models with a .SRF that the session registers as surface boxes (worker/sim-worker.js
  `surfaceBoxes`). The chase cameras keep their line of sight out of them (21.3) and follow a truck round a loop built
  of them (21.4), and the racing line lies on them (21.5). Pure, so it runs under Node.

  `mesh` is a game/mesh-ground.js mesh of those boxes (`surfaceModelsFromBuild`): its `segmentHit(from, to)` is CP4's
  segment query, the nearest face either side as a share of the way.
*/
import { createMeshGround } from "./mesh-ground.js";
import { LINE_GROUND } from "./line-ground.js";
import { buildCollShape } from "../vendor/openphotex/sim/cp4/coll-shape.js";
import { createLevelBox } from "../vendor/openphotex/sim/mtm2/collide/box.js";
import { loopPlatesHit } from "../vendor/openphotex/sim/cp4/box-loops.js";

/**
 * The surface models of a race as a mesh: the track build's boxes at `indices` (the session's `surfaceBoxes` reply,
 * indices in `build.sim.boxes`), each with its model's triangles. Null when there are none.
 */
export function surfaceModelsFromBuild(build, indices, { terrainHeight, wrapDelta, worldFt = 0 }) {
  const soups = build?.sim?.collisionSoups;
  if (!soups || !indices?.length) return null;
  const shapes = new Map();
  const boxes = [];
  for (const i of indices) {
    const b = build.sim.boxes?.[i];
    const soup = b?.modelName ? soups[b.modelName] : null;
    if (!soup) continue;
    const box = createLevelBox(b, b.bounds);
    if (!box) continue;
    if (!shapes.has(b.modelName)) shapes.set(b.modelName, buildCollShape(soup.positions));
    box.shape = shapes.get(b.modelName);
    boxes.push(box);
  }
  return createMeshGround(boxes, { terrainHeight, wrapDelta, worldFt });
}

/**
 * The flat boxes of a race that make loops (CP4 beta 0.56, docs/CP4_056_FEATURES.md 5.3): the track build's boxes at
 * `indices` (the session's `loopBoxes` reply). The chase cameras meet them as they do the surface models; the racing line
 * does not, which has the ground boxes of its own (game/line-ground.js).
 */
export function loopPlatesFromBuild(build, indices) {
  return (indices ?? []).map((i) => build?.sim?.boxes?.[i]).filter(Boolean).map((b) => createLevelBox(b, b.bounds)).filter(Boolean);
}

/** What stops a chase camera's line of sight, `(from, to) => share` of the way or null: the surface models and the loops' boxes, or null without either. */
export function cameraSight(surfaceSight, loopPlates, worldFt = undefined) {
  if (!loopPlates?.length) return surfaceSight ?? null;
  return (from, to) => {
    const a = surfaceSight?.(from, to) ?? null, b = loopPlatesHit(loopPlates, from, to, worldFt);
    return a === null ? b : b === null ? a : Math.min(a, b);
  };
}

/** 21.3: the line of sight starts this far over the watched truck, and a camera stops this far short of a face, feet. */
export const SURFACE_SIGHT = Object.freeze({ liftFt: 1, marginFt: 1.5 });

/**
 * 21.3: `camera` (game feet) moved toward the target, `pos` lifted 1 ft, to 1.5 ft short of the first surface face
 * between them; `camera` itself when nothing is in the way. `blocked(from, to)` is a mesh's `segmentHit`.
 */
export function clearSight(blocked, pos, camera, T = SURFACE_SIGHT) {
  if (!blocked) return camera;
  const from = [pos[0], pos[1] + T.liftFt, pos[2]];
  const f = blocked(from, camera);
  if (f === null) return camera;
  const d = [camera[0] - from[0], camera[1] - from[1], camera[2] - from[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  if (!(len > 0.01)) return camera;
  const keep = Math.max(0, f * len - T.marginFt) / len;
  return [from[0] + d[0] * keep, from[1] + d[1] * keep, from[2] + d[2] * keep];
}

/** 21.4's thresholds on the world y of the truck's up axis, the probe's length, the ramps and the ease. */
export const LOOP_VIEW = Object.freeze({
  leave: 0.5, stay: 0.95, flip: 0.1, probeFt: 10, ramp1: 0.4, ramp2: 0.3, easePerS: 4, easeMaxS: 0.25, least: 0.001,
});

/**
 * 21.4: the chase camera on a loop, one per camera. `update` takes the truck's position and matrix (row-major, body to
 * world, OpenPhotex `eulerToMatrix`), the view's distance (ft), pitch after the ground's tilt and heading offset
 * (radians), the frame time and `blocked` (the surface models' `segmentHit`); it returns `{ share, position }`, the
 * camera in the truck's own frame and how much of it to take (0 to 1; 0 leaves the camera as placed).
 */
export function createLoopView(T = LOOP_VIEW) {
  let state = 0, share = 0;
  return {
    reset() { state = 0; share = 0; },
    update({ pos, matrix: m, dist, pitch, offset, dt, blocked }) {
      const u = m[4];
      if (!blocked) state = 0;
      else if (u >= T.leave && (state === 0 || u >= T.stay)) state = 0;
      else if (blocked(pos, [pos[0] - m[1] * T.probeFt, pos[1] - m[4] * T.probeFt, pos[2] - m[7] * T.probeFt]) === null) state = 0;
      else if (u < T.flip) state = 2;
      else if (u < T.leave && state === 0) state = 1;
      let want = 0;
      if (state === 1) {
        want = Math.min(1, Math.max(0, (T.leave - u) / T.ramp1));
        if (u >= T.leave) state = 0;
      } else if (state === 2) {
        want = Math.min(1, (T.stay - u) / T.ramp2);
        if (!(want > 0)) { state = 0; want = 0; }
      }
      const k = Math.min(1, T.easePerS * Math.min(dt, T.easeMaxS));
      share += k * (want - share);
      if (!(share >= T.least)) { share = 0; return { share: 0, position: null }; }
      const up = Math.sin(pitch) * dist, back = Math.cos(pitch) * dist, c = Math.cos(offset), s = Math.sin(offset);
      // Up (m1, m4, m7), forward (m2, m5, m8) and right (m0, m3, m6): the truck's axes in the world.
      const position = [0, 1, 2].map((k3) => pos[k3] + up * m[k3 * 3 + 1] - back * (c * m[k3 * 3 + 2] + s * m[k3 * 3]));
      return { share, position };
    },
  };
}

/** 21.5: the windows the racing line looks for a surface in, under its own height and under the last, and the holds, ft. */
export const RACE_LINE_SURFACE = Object.freeze({ lineUpFt: 6, lineDownFt: 24, lastUpFt: 12, lastDownFt: 30, jumpFt: 40, dropFt: 30 });

/**
 * 21.5: a sampler of the racing line's heights, `(x, z, c) => height`, `c` the line's own height there, with the
 * running state the game keeps along the line. `ground(x, z)` is the ground; `blocked` the surface models'
 * `segmentHit`, or null (then every sample is the ground and the state is not touched). `boxes` is the ground with its
 * boxes and ramps (game/line-ground.js, CP4 beta 0.56), or null; the samples then take `dist`, the feet from the one
 * before, and without surface models `footing()` tells what each stands on (null with them: no gap is bridged).
 */
export function createLineHeights(ground, blocked, boxes = null, T = RACE_LINE_SURFACE) {
  let prev = 0, has = false;
  const surface = (x, z, top, bottom) => {
    const f = blocked([x, top, z], [x, bottom, z]);
    return f === null ? null : top + (bottom - top) * f;
  };
  const height = (x, z, c, dist = 0) => {
    const g = boxes ? boxes.step(x, z, dist) : ground(x, z);
    if (!blocked) return g;
    const a = surface(x, z, c + T.lineUpFt, c - T.lineDownFt);
    const b = has ? surface(x, z, prev + T.lastUpFt, prev - T.lastDownFt) : null;
    let r;
    if (has && b !== null) r = a !== null && Math.abs(b - prev) > Math.abs(a - prev) ? a : b;
    else if (a !== null) r = has && Math.abs(a - prev) > T.jumpFt && Math.abs(a - prev) > Math.abs(g - prev) ? g : a;
    else r = has && prev - g > T.dropFt ? prev : g;
    prev = r; has = true;
    if (boxes && r > g + LINE_GROUND.surfaceFt) boxes.lift(r);
    return r;
  };
  height.footing = () => (boxes && !blocked ? boxes.footing() : null);
  return height;
}
