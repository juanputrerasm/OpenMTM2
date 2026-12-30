/*
  Community Patch 4's modern ramps (OpenMTM2 docs/CP4_EXE_ANALYSIS.md 25.2, read from the beta 0.55 hotfix 3
  executable, 0x14021c700, with the changes of beta 0.56 hotfix 2, 0x140301200, docs/CP4_056_FEATURES.md 5.3; its author
  published no source code). A ramp whose SIT record has an `M` block ("Mramp
  front,centre,rear") keeps the truck's nose from dropping at its lip and launches it as the three values say:

  - while an axle on the ground stands on the ramp, the ramp holds the truck;
  - held and driving up it, the truck's pitch rate turns its body to the slope under its axles, and to the ramp's own
    slope once the front axle is past the lip (only for a truck that came onto the ramp over its foot);
  - when both axles are in the air and the rear one is past the lip, the ramp lets go, once: a nose that is dropping
    stops, then each axle's speed upward takes (value / 100 - 1) of the ramp's own launch speed (the speed up the ramp
    times its slope), front and rear, and the truck's own the centre's. 100, 100, 100 adds nothing.

  Beta 0.56: a rear axle still on something level with the lip (a box or another ramp behind it) is in the air too, but
  only a ramp with values of its own then launches; a truck standing steeper than 60 degrees is neither turned nor
  launched; and an axle off the ramp's plan is as high as its tires' bottom, when they stand on a thing the ground's height
  does not know or the ramp's foot is off the ground.

  It runs once after the physics, on every truck. A truck's pitch is `rates[1]`, positive with the nose going down.
*/
import { wrapDelta } from "../mtm2/world/wrap.js";
/** The time the held truck's body takes to reach the slope, seconds. */
export const MODERN_RAMP_ALIGN_S = 0.08;
/** How much of what the physics did to the last pitch rate is taken off the next. */
const ALIGN_LEAD = 0.5;
const ARM_MIN = 1e-4;
/** The least of the wheelbase the axles' arms are apart level, for the pitch to mean anything: 60 degrees. */
const ARM_SHARE = 0.5;
/** A rear tire's bottom this far under the lip still leaves the ramp; a ramp's foot this far off the ground is raised. */
const LIP_FT = 2, RAISED_FT = 2;
/** A tire's bottom this far over the ground stands on something else, feet. */
const OFF_GROUND_FT = 0.6;
export const createModernRampState = () => ({ held: null, overFoot: false, rate: null });
const turn = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
/** A point in the ramp's plan: `across` its middle line, and `back`, how far behind its middle (towards the foot). */
function onPlan(r, x, z, worldFt) {
    const dx = wrapDelta(r.pos[0] - x, worldFt), dz = wrapDelta(r.pos[2] - z, worldFt);
    return { across: r.cosPsi * dx - r.sinPsi * dz, back: r.sinPsi * dx + r.cosPsi * dz };
}
/** Whether an axle at `p` stands on the ramp: over it, or up to a tire's radius past the lip at the lip's height. */
function standsOn(r, p, tireFt, worldFt) {
    const { across, back } = onPlan(r, p[0], p[2], worldFt), half = r.length * 0.5;
    return Math.abs(across) <= r.width * 0.5 && back <= half
        && (-half <= back || (-half - tireFt <= back && r.pos[1] + r.height - tireFt <= p[1]));
}
/** The height under an axle at `p`, for the slope the truck stands on: the ground's, or where its tires' bottom is. */
function heightUnder(r, p, tireFt, down, groundFt, worldFt) {
    const { across, back } = onPlan(r, p[0], p[2], worldFt), bottom = p[1] - tireFt;
    if (!(Math.abs(across) > r.width * 0.5 || Math.abs(back) > r.length * 0.5) || !(bottom - groundFt > OFF_GROUND_FT))
        return groundFt;
    if (down)
        return bottom;
    return r.pos[1] - groundFt <= RAISED_FT ? groundFt : Math.min(bottom, r.pos[1]);
}
/**
 * The launch: `vF` and `vR` the axles' speeds upward, `armF` and `armR` what one radian a second of pitch adds to
 * them, `ideal` the ramp's launch speed. The truck's new speed upward and pitch rate, or null when nothing changes.
 */
export function modernRampLaunch(values, vF, vR, armF, armR, ideal) {
    const [front, centre, rear] = values;
    if (front === 100 && centre === 100 && rear === 100)
        return null;
    if (!(ideal > 0) || Math.abs(armF - armR) < ARM_MIN)
        return null;
    const f = (front / 100 - 1) * ideal + vF, r = (rear / 100 - 1) * ideal + vR;
    const pitch = (f - r) / (armF - armR);
    return { up: (centre / 100 - 1) * ideal + (f - pitch * armF), pitch };
}
/**
 * One call for one truck, after its step and its ground contacts. `ramps`: the level's (those with no `modern` are
 * passed over); `groundAt`: the ground's height with the ramps on it; `dt`: the time since the last call, seconds.
 */
export function stepModernRamps(m, s, p, ramps, groundAt, dt, worldFt) {
    const last = m.rate;
    m.rate = null;
    const M = s.matrix, tire = p.tireRadiusFt;
    const front = turn(M, 0, s.axles[0].travel, p.hubs[0][2]), rear = turn(M, 0, s.axles[1].travel, p.hubs[2][2]);
    const armF = turn(M, 0, -p.hubs[0][2], s.axles[0].travel)[1], armR = turn(M, 0, -p.hubs[2][2], s.axles[1].travel)[1];
    for (let k = 0; k < 3; k++) {
        front[k] += s.pos[k];
        rear[k] += s.pos[k];
    }
    const frontDown = s.tires[0].compression > 0 || s.tires[1].compression > 0;
    const rearDown = s.tires[2].compression > 0 || s.tires[3].compression > 0;
    const before = m.held;
    let leaving = null;
    const under = ramps.find((r) => r.modern && ((frontDown && standsOn(r, front, tire, worldFt)) || (rearDown && standsOn(r, rear, tire, worldFt))));
    if (under)
        m.held = under;
    else if (m.held) {
        const r = m.held, half = r.length * 0.5;
        const at = onPlan(r, rear[0], rear[2], worldFt);
        const flying = !frontDown && (!rearDown || rear[1] - tire >= r.pos[1] + r.height - LIP_FT);
        const inAir = flying && at.back <= half && Math.abs(at.across) <= r.width * 0.5 + tire;
        // In the air over the ramp still: it holds on until the rear axle is a tire past the lip.
        if (!inAir || !(-half - tire <= at.back || -half <= onPlan(r, front[0], front[2], worldFt).back)) {
            m.held = null;
            if (inAir && !(rearDown && r.modern.every((v) => v === 100)))
                leaving = r;
        }
    }
    if (!m.held)
        m.overFoot = false;
    else if (m.held !== before)
        m.overFoot = onPlan(m.held, rear[0], rear[2], worldFt).back > m.held.length * 0.5;
    const v = turn(M, s.bvel[0], s.bvel[1], s.bvel[2]);
    const wheelbase = Math.abs(p.hubs[0][2] - p.hubs[2][2]);
    const upright = wheelbase > 0 && Math.abs(armF - armR) >= wheelbase * ARM_SHARE;
    if (leaving) {
        if (!upright)
            return;
        const r = leaving;
        // The nose would drop: it does not.
        if ((armF - armR) * s.rates[1] < 0)
            s.rates[1] = 0;
        const along = v[0] * r.sinPsi + v[2] * r.cosPsi;
        const ideal = along > 0 && r.length > 0 ? (along * r.height) / r.length : 0;
        const launch = modernRampLaunch(r.modern, armF * s.rates[1] + v[1], armR * s.rates[1] + v[1], armF, armR, ideal);
        if (launch) {
            s.bvel[0] = M[0] * v[0] + M[3] * launch.up + M[6] * v[2];
            s.bvel[1] = M[1] * v[0] + M[4] * launch.up + M[7] * v[2];
            s.bvel[2] = M[2] * v[0] + M[5] * launch.up + M[8] * v[2];
            s.rates[1] = launch.pitch;
        }
        return;
    }
    const r = m.held;
    if (!r || !m.overFoot || !upright || !(v[0] * r.sinPsi + v[2] * r.cosPsi > 0))
        return;
    const noseUp = armF - armR > 0 ? 1 : -1;
    const nose = turn(M, 0, 0, p.hubs[0][2] < p.hubs[2][2] ? -1 : 1), level = Math.hypot(nose[0], nose[2]);
    const pitch = Math.atan2(nose[1], level);
    let slope = 0;
    if (onPlan(r, front[0], front[2], worldFt).back < -r.length * 0.5) {
        if (level > 0 && r.length > 0)
            slope = Math.atan(((nose[0] * r.sinPsi + nose[2] * r.cosPsi) / level) * (r.height / r.length));
    }
    else {
        const under = (a, down) => heightUnder(r, a, tire, down, groundAt(a[0], a[2]), worldFt);
        slope = Math.atan2(under(front, frontDown) - under(rear, rearDown), Math.hypot(front[0] - rear[0], front[2] - rear[2]));
    }
    const err = slope - pitch;
    let rate = err / MODERN_RAMP_ALIGN_S;
    if (dt > 0 && Math.abs(err) < Math.abs(rate * dt))
        rate = err / dt;
    if (last !== null)
        rate -= (s.rates[1] * noseUp - last) * ALIGN_LEAD;
    m.rate = rate;
    s.rates[1] = rate * noseUp;
}
