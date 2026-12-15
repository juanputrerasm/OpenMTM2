/*
  4x4 Evolution 2's Hood view (OpenMetalCrush's, user 2026-12-14; EVO2_EXE_ANALYSIS.md 10.1): view mode 0 of 4x42.exe
  (`0x5f3920`), rigid in the body frame at (0, head.y + 0.667, head.z + 2.9) ft, zoom 1.0, `head` the .TRK's
  `driverHead.initBPos`. Evolution 1's exe has no Hood; the port offers it for both games' vehicles. Pure, so the
  catalogue (worker) and the race (page) both use it.
*/

/** The head when the .TRK gives none (Evolution 1's older ones): 3 ft over the origin, as the Inertia view takes it. */
export const EVO_DEFAULT_HEAD = Object.freeze([0, 3, 0]);

/** An Evolution vehicle's driver's head from its .TRK specs (`driverHead.initBPos`), else `EVO_DEFAULT_HEAD`. */
export function evoDriverHead(specs) {
  let v = specs?.["driverHead.initBPos"];
  if (typeof v === "string") v = v.split(/[\s,]+/).filter(Boolean).map(Number);
  return Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(Number(n))) ? v.map(Number) : [...EVO_DEFAULT_HEAD];
}

/** The Hood eye in the vehicle's own frame (x right, y up, z forward), feet. */
export const evoHoodEye = (head) => [0, head[1] + 0.667, head[2] + 2.9];
