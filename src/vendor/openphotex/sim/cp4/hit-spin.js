import { crossV, toBody, toWorld } from "../mtm2/collide/truck-pair.js";
/** Inertias at or below this are not divided by. */
export const HIT_SPIN_MIN_INERTIA = 0.001;
/** Points this close to the truck's farthest along the push, ft, may be where it pushes. */
const PATCH_FT = 1;
/** Above this speed along the push, ft/s (40 mph), the speed a push gives is cut by this share of what is over. */
const FAST_FT_PER_SEC = 58.7, FAST_SHARE = 0.4;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
/** Shares out a pair's push on a pushable box between moving it and turning it, before the push is added to box and truck. */
export function shareHitSpin(s, p, box, pair, dt) {
    if (!pair.pushable || !pair.box)
        return;
    const F = pair.box.f, F2 = dot(F, F);
    if (!(F2 > 0))
        return;
    const point = box.massPoint ?? null;
    if (point)
        box.cogOn = true;
    /** Up, in the box's axes. */
    const u = [box.matrix[3], box.matrix[4], box.matrix[5]];
    const w = box.half[0] * 2, h = box.half[1] * 2, l = box.half[2] * 2;
    const k = (box.mass / 12) * (point ? point.spin : 1);
    /** About x, y and z. */
    const I = [(l * l + h * h) * k, (l * l + w * w) * k, (w * w + h * h) * k];
    const solid = I.every((i) => i > HIT_SPIN_MIN_INERTIA);
    let turn = 0;
    if (!point) {
        const M = pair.box.m;
        if (solid)
            turn = dot(u, [M[0] / I[0], M[1] / I[1], M[2] / I[2]]) * dot(u, M);
    }
    else {
        const M = pair.box.m, len = Math.sqrt(F2);
        const L = crossV(point.at, F), Lu = dot(u, L);
        // The push acts where the truck reaches the prop, as near the line through its weight as the truck's front allows.
        const lever = dot(u, M) / len;
        const [lo, hi] = leverRange(s, p, box, [F[0] / len, F[1] / len, F[2] / len], u, lever);
        const add = (clamp(Lu / len, lo, hi) - lever) * len;
        for (let a = 0; a < 3; a++)
            M[a] += u[a] * add;
        if (solid) {
            const about = [M[0] - L[0], M[1] - L[1], M[2] - L[2]];
            turn = dot(u, [about[0] / I[0], about[1] / I[1], about[2] / I[2]]) * dot(u, about);
            for (let a = 0; a < 3; a++)
                turn -= ((L[a] - u[a] * Lu) / I[a]) * about[a];
        }
    }
    const against = (turn * box.mass) / F2;
    let share = against > 0 ? 1 / (1 + against) : 1;
    const fw = toWorld(box.matrix, F[0], F[1], F[2]), fl = Math.hypot(fw[0], fw[1], fw[2]);
    if (fl > 0) {
        const v = toWorld(s.matrix, s.bvel[0], s.bvel[1], s.bvel[2]);
        const over = (dot(fw, v) / fl - FAST_FT_PER_SEC) * FAST_SHARE;
        const gain = (fl * dt) / pair.mEff;
        if (over > 0 && gain > 0)
            share *= over < gain ? (gain - over) / gain : 0;
    }
    if (!(share < 1))
        return;
    for (const side of [pair.box, pair.truck]) {
        if (!side)
            continue;
        for (let a = 0; a < 3; a++) {
            side.f[a] *= share;
            side.m[a] *= share;
        }
    }
}
/**
 * The levers about the vertical that a push along `dir` can have: those of the truck's hull points and tire edges
 * within a foot of the farthest along it, kept to the box, and the push's own (`lever`).
 */
function leverRange(s, p, box, dir, u, lever) {
    const points = [], reach = [];
    const add = (x, y, z, radius) => {
        const c = toWorld(s.matrix, x, y, z);
        const b = toBody(box.matrix, c[0] + s.pos[0] - box.pos[0], c[1] + s.pos[1] - box.pos[1], c[2] + s.pos[2] - box.pos[2]);
        points.push(b);
        reach.push(dot(b, dir) + radius);
    };
    for (let j = 0; j < 12; j++)
        add(s.points[j * 3], s.points[j * 3 + 1], s.points[j * 3 + 2], 0);
    for (const t of s.tires) {
        for (const side of [1, -1])
            add(t.hub[0] + side * p.tireWidthFt * 0.5, t.hub[1], t.hub[2], p.tireRadiusFt);
    }
    const near = Math.max(...reach) - PATCH_FT;
    let lo = lever, hi = lever;
    points.forEach((b, i) => {
        if (!(reach[i] >= near))
            return;
        const at = b.map((x, a) => clamp(x, -box.half[a], box.half[a]));
        const t = dot(u, crossV(at, dir));
        lo = Math.min(lo, t);
        hi = Math.max(hi, t);
    });
    return [lo, hi];
}
/** `v` with its part along `u` (unit) and its part across it each at most `limit`, in place. */
export function limitTurn(v, u, limit) {
    const up = dot(v, u);
    const across = [v[0] - u[0] * up, v[1] - u[1] * up, v[2] - u[2] * up];
    const l = Math.hypot(across[0], across[1], across[2]);
    const k = l > limit ? limit / l : 1, keep = clamp(up, -limit, limit);
    for (let a = 0; a < 3; a++)
        v[a] = u[a] * keep + across[a] * k;
}
