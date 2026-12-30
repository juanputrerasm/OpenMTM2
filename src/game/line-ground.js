/*
  The ground under the racing line as Community Patch 4 beta 0.56 hotfix 2 finds it (docs/CP4_056_FEATURES.md 9.1): the
  terrain, a ground box's top or a ramp, whichever a truck driving the line at 90 ft/s would stand on. It keeps to a
  bridge's deck, stays under one it drives below, and leaves an edge as a truck would, so a line over a short gap is
  told from one that comes down. Pure.
*/
import { createRamp, rampHeightAt } from "../vendor/openphotex/sim/mtm2/index.js";

/** 0.56: the line's speed, ft/s, its gravity, ft/s2, its fastest climb, ft/s, and the reach of a step up and of a deck, ft. */
export const LINE_GROUND = Object.freeze({ speed: 90, gravity: 32, climb: 36, stepUpFt: 12, deckFt: 24, slackFt: 0.01, surfaceFt: 1 });

/** What the line stands on: the terrain, a ground box or a ramp, or nothing (it is in the air). */
export const FOOTING = Object.freeze({ terrain: 0, box: 1, air: 2 });

/**
 * `ground(x, z)` is the terrain; `grids` the ground boxes (game/ground-boxes.js `groundBoxGrids`); `ramps` the build's
 * (`sim.ramps`). Null on a level with neither boxes nor ramps, whose line is on the terrain. `step(x, z, dist)` is the
 * height at the next sample, `dist` feet from the one before; `footing()` what it was found on; `lift(y)` puts the line
 * on a surface model found over it.
 */
export function createLineGround(ground, grids, ramps = [], T = LINE_GROUND) {
  const { ra0, ra1, stepFt = 2, baseFt = 0, cells = 256 } = grids ?? {};
  const boxes = !!ra0 && !!ra1 && ra0.some((lower, i) => lower !== ra1[i]);
  const wedges = (ramps ?? []).map((r) => createRamp(r, r.bounds)).filter((r) => r && r.length >= 1);
  if (!boxes && !wedges.length) return null;
  const mask = cells - 1;
  const tops = (x, z) => {
    const out = [];
    if (boxes) {
      const i = ((Math.trunc(z * 256) >> 13) & mask) * cells + ((Math.trunc(x * 256) >> 13) & mask);
      if (ra0[i] !== ra1[i]) out.push(baseFt + ra1[i] * stepFt);
    }
    for (const r of wedges) {
      const h = rampHeightAt(r, x, z);
      if (h !== null) out.push(h);
    }
    return out;
  };
  let y = 0, v = 0, has = false, air = false, onBox = false, footing = FOOTING.terrain;
  return {
    step(x, z, dist) {
      const terrain = ground(x, z), dt = dist / T.speed;
      if (!has) { y = terrain; v = 0; air = false; onBox = false; }
      const flown = y + v * dt - (T.gravity / 2) * dt * dt;
      const reach = (air ? flown : y) + T.stepUpFt;
      let h = terrain, box = false;
      for (const top of tops(x, z)) if (top > h && top <= reach) { h = top; box = true; }
      if (!has || flown - T.slackFt <= h) {
        let climb = dt > 0 ? (h - y) / dt : v;
        // Landing, starting, and stepping up on or off a box give the line no climb of their own.
        if (air || !has || (box !== onBox && climb > 0)) climb = 0;
        v = Math.min(climb, T.climb);
        y = h; air = false; onBox = box;
        footing = FOOTING.terrain;
      } else {
        v -= T.gravity * dt;
        y = flown; air = true;
        footing = FOOTING.air;
      }
      has = true;
      if (box && y - h <= T.deckFt) footing = FOOTING.box;
      return h;
    },
    footing: () => footing,
    lift(to) { y = to; v = 0; air = false; },
  };
}
