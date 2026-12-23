/*
  A truck at another size (a mode's `truckScale`, game/extensions/tiny.js): OpenMTM2's own rule, not the game's.
  `scaleTruckParams` takes the simulation's figures of a truck, whichever physics made them, to `s` times its lengths. It
  keeps its weight, its grip and its speed in each gear:
  - every length (hubs, hull, tires, CG, suspension travel) goes by s, the inertia by s squared;
  - the springs carry the same weight over s times the sag, so they are 1/s as stiff, and the dampers 1/sqrt(s), which
    keeps their share of critical damping;
  - the tires turn 1/s as fast at a speed, so the overall gearing goes by s: the engine's speed and its push on the road
    are as before.
  Pure, so it runs under Node and in the simulation worker.
*/
const by = (s) => (v) => v * s;

/** `params` (OpenPhotex `createTruckParams`, `createEvoParams`, `createCprParams`) at `s` times the size; as they are at 1. */
export function scaleTruckParams(params, s = 1) {
  if (!(s > 0) || s === 1) return params;
  const point = (p) => p.map(by(s)), pair = (v, k) => v.map(by(k));
  const out = {
    ...params,
    hubs: params.hubs.map(point), drawHubs: params.drawHubs.map(point), scrapePoints: params.scrapePoints.map(point),
    frontAxleZ: params.frontAxleZ * s, rearAxleZ: params.rearAxleZ * s,
    cgOffset: point(params.cgOffset), inertia: pair(params.inertia, s * s),
    tireRadiusFt: params.tireRadiusFt * s, tireWidthFt: params.tireWidthFt * s, sagFt: params.sagFt * s,
    // The model's own where the truck has none (OpenPhotex dynamics.ts): 2 ft of travel, a 5 ft spring arm.
    bumpTravelFt: pair(params.bumpTravelFt ?? [2, 2], s), springArmFt: (params.springArmFt ?? 5) * s,
    spring: pair(params.spring, 1 / s), damper: pair(params.damper, 1 / Math.sqrt(s)),
    transferRatio: params.transferRatio * s,
  };
  if (params.evo) out.evo = { ...params.evo, spec: { ...params.evo.spec, finalDrive: params.evo.spec.finalDrive * s } };
  if (params.cpr) {
    // A CPR car's dampers are its setup's four-way ones, which the model reads in place of `damper`.
    const setup = { ...params.cpr.spec.setup };
    for (const key of ["dampingSlowBump", "dampingFastBump", "dampingSlowRebound", "dampingFastRebound"]) setup[key] = pair(setup[key], 1 / Math.sqrt(s));
    out.cpr = { ...params.cpr, spec: { ...params.cpr.spec, setup }, wheelRate: pair(params.cpr.wheelRate, 1 / s), gears: pair(params.cpr.gears, s) };
  }
  return out;
}

/**
 * The hull points (`state.points`) checkpoints judge a truck at `s` times its size by: the full-size truck's, standing
 * in the same place. Tracks' gates are laid for that hull, and some start 6 ft up (Sidewinder Canyon's), over a tiny
 * truck. The last four points, the tires' contacts, are left alone.
 */
export function fullHull(points, params, s = 1) {
  const out = points.slice();
  if (!(s > 0) || s === 1) return out;
  // How far the origin stands over the ground, at this size; the full-size truck's stands 1/s as high.
  const rise = (params.tireRadiusFt - Math.min(...params.hubs.map((h) => h[1]))) * (1 / s - 1);
  for (let i = 0; i < 36; i++) out[i] = points[i] / s + (i % 3 === 1 ? rise : 0);
  return out;
}

/** A tire's size (`{ radiusFt, widthFt }`, null for an MTM truck's 3 by 4 ft) at `s` times; as it is at 1. */
export function scaleTire(tire, s = 1) {
  return s === 1 ? tire ?? null : { radiusFt: (tire?.radiusFt ?? 3) * s, widthFt: (tire?.widthFt ?? 4) * s };
}

/** A destructible truck's parts (their boxes and pivots, body feet) at `s` times the size. */
export function scaleParts(parts, s = 1) {
  if (!parts || s === 1) return parts;
  return parts.map((p) => ({ ...p, box: p.box && { min: p.box.min.map(by(s)), max: p.box.max.map(by(s)) }, pivot: p.pivot.map(by(s)) }));
}
