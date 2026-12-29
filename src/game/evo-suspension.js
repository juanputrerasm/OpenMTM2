/*
  4x4 Evolution 2's visible suspension (docs/EVO2_EXE_ANALYSIS.md 6.4): what 4x42.exe draws between a monster truck's
  axles and its body. Pure, so it runs under Node. Positions are in body axes (x right, y up, z forward), feet.

  - The axle models (0x5d3ad0): the body model's AXLEF and AXLER groups are each recentred on their own box and scaled
    alike on every axis so that they span the axle's track (the right tire's x less the left's), 0.93 of it when the
    truck has an axle-bar texture; each is drawn at its axle's centre, rolled with it (0x5f6ec0, 0x5f7820).
  - Bars and shocks (0x5ff4d0, drawn by 0x600eb0 and 0x5ffc00), only for a truck with an axle-bar texture, which among
    the stock trucks is AMT.TRK alone (0x5ed4b0 gives it shock2.tif, axlebar2.tif, an axlebarOffset of (1.3, 0.1, 0.55)
    and a driveshaftPos of (0, 0.6, 0.55)):
      - `inner` is the right front tire's x less half its width, less half a foot;
      - per axle, two bars from the axle at (+-inner, -0.1) in its rolled frame, 0.31 ft toward the middle of the truck,
        to the body at (+-(axlebar x pulled 0.1 toward the middle), axlebar y + 0.05, axlebar z);
      - per tire, two shocks 0.2 ft either side of the axle, from the axle at (+-(inner + 0.22), 0.2) in its rolled frame
        straight up to the body at x +-(inner - 0.03), y 1.2 (front) or 1.7 (rear), plus 1.16 (front) or 0.66 (rear)
        when the low-detail body stands taller than 7.5 ft;
      - each is a flat strip, not one that turns to the eye: a bar of half-width 0.15 across in the x-y plane, a shock
        of half-width 0.13 in the x-z plane.
  The driveshaft model (0x601510) is not drawn: the stock install ships none for it.
  - Every other truck (0x5fdad0, drawn by 0x6006d0 and 0x601220; `evoOwnParts` below): the game's own shafts, control
    arms, shocks, leaf springs, driveshaft and housings, made from the TRK's `frontSuspType`, `rearSuspType` (0
    independent, 1 a solid axle), `frontSuspSpringType` and `rearSuspSpringType` (2 leaf springs) and drawn with its
    shock texture (susp.raw in every stock TRK). No model or part file holds them.
*/

export const EVO_BAR_HALF_FT = 0.15, EVO_SHOCK_HALF_FT = 0.13;
/** The axle model's span against the track, with an axle-bar texture (0x65b1b0). */
export const EVO_BAR_AXLE_SPAN = 0.93;
/** AMT.TRK's own figures (0x5ed4b0). */
export const AMT_SUSPENSION = Object.freeze({
  shockTexture: "SHOCK2.TIF", barTexture: "AXLEBAR2.TIF",
  axlebar: Object.freeze({ x: 1.3, y: 0.1, z: 0.55 }), driveshaft: Object.freeze({ x: 0, y: 0.6, z: 0.55 }),
});

const rolled = (axle, x, y) => {
  const c = Math.cos(axle.articulation), s = Math.sin(axle.articulation);
  return [x * c - y * s, axle.travel + x * s + y * c];
};

/**
 * The parts at one moment. `axles` are `{ z, travel, articulation }` front then rear; `inner` as above; `axlebar` the
 * offset; `tall` whether the body stands over 7.5 ft. Returns `{ bars: [[from, to]], shocks: [[from, to]] }`.
 */
export function evoSuspensionParts({ axles, inner, axlebar, tall }) {
  const barX = axlebar.x > 0 ? axlebar.x - 0.1 : axlebar.x + 0.1;
  const bars = [], shocks = [];
  axles.forEach((axle, k) => {
    const front = k === 0;
    const toward = front ? -0.31 : 0.31;
    const top = (front ? 1.2 : 1.7) + (tall ? (front ? 1.16 : 0.66) : 0);
    for (const side of [1, -1]) {
      const [x, y] = rolled(axle, side * inner, -0.1);
      bars.push([[x, y, axle.z + toward], [side * barX, axlebar.y + 0.05, axlebar.z]]);
      const [fx, fy] = rolled(axle, side * (inner + 0.22), 0.2);
      for (const end of [1, -1]) shocks.push([[fx, fy, axle.z + end * 0.2], [side * (inner - 0.03), top, axle.z + end * 0.2]]);
    }
  });
  return { bars, shocks };
}

/**
 * The corners of a flat strip between `a` and `b` (0x5ffc00): half-width `half` across the strip within the x-y plane
 * (`plane` "xy") or the x-z plane ("xz"), `[a + side, a - side, b - side, b + side]`.
 */
export function stripCorners(a, b, half, plane) {
  const dx = b[0] - a[0], d2 = plane === "xy" ? b[1] - a[1] : b[2] - a[2];
  const length = Math.hypot(dx, d2);
  const k = length > 1e-9 ? half / length : 0;
  const side = plane === "xy" ? [-d2 * k, dx * k, 0] : [d2 * k, 0, -dx * k];
  if (!k) side[plane === "xy" ? 0 : 2] = half;
  const plus = (p) => [p[0] + side[0], p[1] + side[1], p[2] + side[2]];
  const minus = (p) => [p[0] - side[0], p[1] - side[1], p[2] - side[2]];
  return [plus(a), minus(a), minus(b), plus(b)];
}

/** The game's own figures for a TRK that does not give them (0x5ed4b0's constructor). */
const SUSP_DEFAULTS = Object.freeze({ frontSuspType: 0, rearSuspType: 1, frontSuspSpringType: 0, rearSuspSpringType: 2 });
// Where each kind of part lies in susp.raw's four quarters: u, v of a strip's four corners (0x5fd690).
const LO = 0.015625, MID0 = 0.484375, MID1 = 0.515625, HI = 0.984375;
const UV_SHAFT_R = [LO, LO, MID0, LO, MID0, MID0, LO, MID0], UV_SHAFT_L = [MID0, MID0, LO, MID0, LO, LO, MID0, LO];
const UV_ARM_R = [MID1, LO, HI, LO, HI, MID0, MID1, MID0], UV_ARM_L = [HI, MID0, MID1, MID0, MID1, LO, HI, LO];
const UV_SHOCK = [MID1, MID1, HI, MID1, HI, HI, MID1, HI];
/** Springs and housings are one colour: one texel of it. */
const UV_PLAIN = [LO, HI, LO, HI, LO, HI, LO, HI];
const SHAFT_HALF = 0.11, ARM_HALF = 0.13, OWN_SHOCK_HALF = 0.12, DRIVESHAFT_HALF = 0.14;

/**
 * What `evoOwnParts` needs of a truck, or null when it cannot say: its TRK's `specs`, the wheels' `anchors` (right front,
 * left front, right rear, left rear), its tires' width and its body's size in feet.
 */
export function evoOwnSuspension(specs, anchors, tireWidthFt, body) {
  if (!anchors?.[0] || !anchors[2] || !(tireWidthFt > 0)) return null;
  const n = (key) => (Number.isFinite(Number(specs?.[key] ?? NaN)) ? Number(specs[key]) : SUSP_DEFAULTS[key]);
  const axle = (k, type, spring) => ({
    independent: n(type) === 0, solid: n(type) === 1, leaf: n(spring) === 2,
    outer: anchors[k][0] - tireWidthFt * 0.5, inner: anchors[k][1] + 0.8, z: anchors[k][2],
  });
  // A "Race" class truck has a floor under its body too (0x601220), from its length and width (its body's without them).
  const size = (key, own) => (Number(specs?.[key]) || own || 0);
  const race = /RACE/i.test(String(specs?.truckClass ?? ""));
  return {
    axles: [axle(0, "frontSuspType", "frontSuspSpringType"), axle(2, "rearSuspType", "rearSuspSpringType")],
    floor: race ? { halfX: size("truckWidth", body?.width) * 0.5 - 1.4, halfZ: size("truckLength", body?.length) * 0.5 - 1.2 } : null,
  };
}

/** A strip between `a` and `b` (0x5ffc00), across it within the `plane`: nothing when it has no length there. */
function ownStrip(a, b, half, plane, uv, axle) {
  const dx = plane === "yz" ? 0 : a[0] - b[0], dy = plane === "yz" || plane === "xy" ? a[1] - b[1] : 0, dz = plane === "xy" ? 0 : a[2] - b[2];
  const length = Math.hypot(dx, dy, dz), k = length > 0 ? half / length : 0;
  const side = plane === "yz" ? [0, dz * k, -dy * k] : plane === "xy" ? [-dy * k, dx * k, 0] : [dz * k, dx * k * 0.707, -dx * k * 0.707];
  const at = (p, s) => [p[0] + side[0] * s, p[1] + side[1] * s, p[2] + side[2] * s];
  return { corners: k ? [at(a, 1), at(a, -1), at(b, -1), at(b, 1)] : [a, a, a, a], uv, axle, along: [a, b], normal: null };
}

/** A box's six faces from its eight corners (bit 0 x, bit 1 y, bit 2 z; the index table at 0x67db08). */
function boxFaces(corner) {
  const faces = [[0, 4, 6, 2, [-1, 0, 0]], [1, 3, 7, 5, [1, 0, 0]], [0, 1, 5, 4, [0, -1, 0]], [2, 6, 7, 3, [0, 1, 0]], [0, 2, 3, 1, [0, 0, -1]], [4, 5, 7, 6, [0, 0, 1]]];
  return faces.map(([a, b, c, d, normal]) => ({ corners: [a, b, c, d].map((i) => corner(i & 1, (i >> 1) & 1, (i >> 2) & 1)), uv: UV_PLAIN, axle: null, along: null, normal }));
}

/**
 * The quads at one moment of a truck without an axle-bar texture (0x5fdad0, 0x6006d0, 0x601220). `axles` are
 * `{ z, travel, articulation }` front then rear, `own` is `evoOwnSuspension`'s. Each quad has its four `corners`, their
 * `uv`, the `axle` it hangs on (null for what the body carries), and its `normal`, or null for a strip, which is lit
 * toward the viewer, with the line it runs `along`. Their number and order stay the same for a truck.
 */
export function evoOwnParts({ axles, own }) {
  const quads = [];
  own.axles.forEach((o, k) => {
    const { z, travel: y } = axles[k], c = Math.cos(axles[k].articulation), s = Math.sin(axles[k].articulation);
    const strip = (a, b, half, plane, uv) => quads.push(ownStrip(a, b, half, plane, uv, k));
    if (o.independent) {
      const outer = [[o.outer * c, y + o.outer * s, z], [-o.outer * c, y - o.outer * s, z]], inner = [[1, o.inner, z], [-1, o.inner, z]];
      strip(inner[0], outer[0], SHAFT_HALF, "yz", UV_SHAFT_R);
      strip(outer[1], inner[1], SHAFT_HALF, "yz", UV_SHAFT_L);
      // Four edges of a control arm a side, from a tall frame at the middle to a small one at the wheel.
      for (const side of [0, 1]) {
        for (const [ey, ez] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) {
          const at = [inner[side][0], inner[side][1] + (ey < 0 ? -0.32 * 0.1 : 0.32 * 1.5), z + ez * 0.32];
          const end = [outer[side][0], outer[side][1] + ey * 0.15, z + ez * 0.15];
          if (side === 0) strip(at, end, ARM_HALF, "yz", UV_ARM_R); else strip(end, at, ARM_HALF, "yz", UV_ARM_L);
        }
      }
    }
    // One shock a wheel, whatever the axle.
    const footZ = z + (k === 0 ? -0.15 : 0.15), topZ = k === 0 ? z : z + 0.6, footX = 1.7 * c + 0.07 * s;
    for (const side of [1, -1]) strip([side * 1.4, 1, topZ], [side * footX, y + side * 1.7 * s + 0.07 * c, footZ], OWN_SHOCK_HALF, "shock", UV_SHOCK);
    if (o.leaf) {
      for (const side of [1, -1]) {
        const h = y + side * 1.4 * s - 0.12 * c, heights = [0.4, h * 0.6, h, h * 0.6, 0.4];
        const p = (i, across) => [side * (1.4 + across), heights[i], z + (i - 2) * 0.85];
        for (let i = 0; i < 4; i++) quads.push({ corners: [p(i, 0.18), p(i, -0.18), p(i + 1, -0.18), p(i + 1, 0.18)], uv: UV_PLAIN, axle: k, along: null, normal: [0, -1, 0] });
      }
    }
    if (k === 1 && o.solid) strip([0, 0.2, 1], [0, y, z + 0.2], DRIVESHAFT_HALF, "xy", UV_SHOCK);
    // The housing between an independent axle's shafts, on the body.
    if (o.independent) quads.push(...boxFaces((x, up, ahead) => [(x ? 1 : -1) * (up ? 1.4 : 1), up ? 0.5 : o.inner - 0.2, z + (ahead ? 1 : -1) * (up ? 0.65 : 0.5)]));
  });
  if (own.floor) {
    const { halfX, halfZ } = own.floor;
    quads.push(...boxFaces((x, up, ahead) => [(x ? 1 : -1) * (halfX + (up ? 0.4 : 0)), up ? 1.4 : 0.3, ahead ? halfZ - 0.2 + (up ? 0.3 : 0) : -halfZ - (up ? 0.3 : 0)]));
  }
  return quads;
}

/**
 * 1 where the `viewer` sees the front of a quad as it is drawn (the scene's z mirrored, counter-clockwise), else -1. The
 * renderer turns a normal with the face it draws, so a strip seen from its back takes its normal the other way round to
 * keep the light meant for it.
 */
export function quadSide(corners, viewer) {
  const [a, b, c] = corners;
  const p = [b[0] - a[0], b[1] - a[1], a[2] - b[2]], q = [c[0] - a[0], c[1] - a[1], a[2] - c[2]];
  const facing = (p[1] * q[2] - p[2] * q[1]) * (viewer[0] - a[0]) + (p[2] * q[0] - p[0] * q[2]) * (viewer[1] - a[1]) + (p[0] * q[1] - p[1] * q[0]) * (a[2] - viewer[2]);
  return facing < 0 ? -1 : 1;
}
