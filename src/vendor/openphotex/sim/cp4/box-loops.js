import { wrapDelta } from "../mtm2/world/wrap.js";
/** A plate is at least this many times wider and longer than thick. */
const PLATE_RATIO = 3;
/** The cosines of the least and the most two joined plates turn from each other: 35 and 1 degrees. */
const JOIN_COS_MIN = 0.81915, JOIN_COS_MAX = 0.99985;
/** How far apart two plates still touch, each grown by this, feet. */
const TOUCH_FT = 0.5;
/** A loop has a side facing down this much, and one facing up this much. */
const ROOF_Y = -0.9, FLOOR_Y = 0.5;
/** How near a face is to a marked side to be it. */
const SAME_FACE = 0.9;
/** Types that are no plate: gates, billboards, movers and fog. */
const NO_PLATE = new Set([6, 7, 8, 10, 12, 13, 14]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function plateOf(box) {
    if (box.mass !== 0 || box.shape || box.ground || NO_PLATE.has(box.type))
        return null;
    const h = box.half, m = box.matrix;
    const thin = h[0] <= h[1] && h[0] <= h[2] ? 0 : h[1] <= h[2] ? 1 : 2;
    for (let k = 0; k < 3; k++)
        if (k !== thin && !(h[k] >= PLATE_RATIO * h[thin]))
            return null;
    const axes = [0, 1, 2].map((k) => [m[k], m[3 + k], m[6 + k]]);
    return { box, axes, normal: axes[thin], reach: Math.hypot(h[0], h[1], h[2]) + 1 };
}
/** Whether two plates, each grown by TOUCH_FT, overlap (separating axes). `d`: from the first's centre to the second's. */
function touch(a, b, d) {
    const apart = (n) => {
        let r = 0;
        for (let k = 0; k < 3; k++) {
            r += (a.box.half[k] + TOUCH_FT) * Math.abs(dot(a.axes[k], n)) + (b.box.half[k] + TOUCH_FT) * Math.abs(dot(b.axes[k], n));
        }
        return Math.abs(dot(d, n)) > r;
    };
    for (const n of [...a.axes, ...b.axes])
        if (apart(n))
            return false;
    for (const p of a.axes)
        for (const q of b.axes) {
            const n = cross(p, q), l = Math.hypot(n[0], n[1], n[2]);
            if (l >= 1e-3 && apart([n[0] / l, n[1] / l, n[2] / l]))
                return false;
        }
    return true;
}
/**
 * Marks the loops among `boxes`: a level's boxes with no model that nothing moves (the host's to know; those with a mass,
 * a shape or a type of their own are passed over). Returns the marked boxes, in their order.
 */
export function markBoxLoops(boxes) {
    const plates = boxes.map(plateOf).filter((p) => p !== null).sort((a, b) => a.box.pos[0] - b.box.pos[0]);
    // Two sides a plate: 2 i is the one its normal points out of, 2 i + 1 the other.
    const parent = plates.flatMap((_, i) => [2 * i, 2 * i + 1]);
    const root = (i) => { while (parent[i] !== i) {
        parent[i] = parent[parent[i]];
        i = parent[i];
    } return i; };
    let widest = 0;
    for (const p of plates)
        widest = Math.max(widest, p.reach);
    for (let i = 0; i < plates.length; i++) {
        const a = plates[i];
        for (let j = i + 1; j < plates.length; j++) {
            const b = plates[j], reach = a.reach + b.reach;
            const d = [b.box.pos[0] - a.box.pos[0], b.box.pos[1] - a.box.pos[1], b.box.pos[2] - a.box.pos[2]];
            if (d[0] > a.reach + widest)
                break;
            if (!(dot(d, d) <= reach * reach))
                continue;
            const c = dot(a.normal, b.normal), turn = Math.abs(c);
            if (!(turn >= JOIN_COS_MIN && turn <= JOIN_COS_MAX))
                continue;
            // The next plate stands on the inner side of this one, and this one on the inner side of the next.
            const ahead = dot(a.normal, d), behind = dot(b.normal, d) >= 0;
            if ((c > 0) !== (behind !== ahead > 0))
                continue;
            if (!touch(a, b, d))
                continue;
            const p = root(2 * i + (ahead <= 0 ? 1 : 0)), q = root(2 * j + (behind ? 1 : 0));
            if (p !== q)
                parent[q] = p;
        }
    }
    const low = new Map(), high = new Map();
    for (let s = 0; s < parent.length; s++) {
        const g = root(s), y = plates[s >> 1].normal[1] * (s & 1 ? -1 : 1);
        low.set(g, Math.min(low.get(g) ?? Infinity, y));
        high.set(g, Math.max(high.get(g) ?? -Infinity, y));
    }
    for (let s = 0; s < parent.length; s++) {
        const g = root(s);
        if (!(low.get(g) <= ROOF_Y && high.get(g) >= FLOOR_Y))
            continue;
        const p = plates[s >> 1];
        p.box.loop = { normal: p.normal, sides: (p.box.loop?.sides ?? 0) | (s & 1 ? 2 : 1) };
    }
    return boxes.filter((b) => b.loop);
}
/** Whether the box's face with this outward normal (world) is a marked side of a loop. */
export function onLoopSide(box, normal) {
    if (!box.loop)
        return false;
    const c = dot(box.loop.normal, normal);
    return (c > SAME_FACE && (box.loop.sides & 1) !== 0) || (c < -SAME_FACE && (box.loop.sides & 2) !== 0);
}
/**
 * The first marked box on the way from `from` to `to` (0x1409191e0): the share of the way where the line enters it, or
 * null. A line that starts inside one is not stopped by it.
 */
export function loopPlatesHit(plates, from, to, worldFt) {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    let best = null;
    for (const b of plates) {
        const m = b.matrix;
        const o = [wrapDelta(from[0] - b.pos[0], worldFt), from[1] - b.pos[1], wrapDelta(from[2] - b.pos[2], worldFt)];
        let enter = 0, leave = 1;
        for (let k = 0; k < 3 && enter <= leave; k++) {
            const p = m[k] * o[0] + m[3 + k] * o[1] + m[6 + k] * o[2], v = m[k] * d[0] + m[3 + k] * d[1] + m[6 + k] * d[2];
            const h = b.half[k];
            if (v === 0) {
                if (Math.abs(p) > h)
                    leave = -1;
                continue;
            }
            const t1 = (-h - p) / v, t2 = (h - p) / v;
            enter = Math.max(enter, Math.min(t1, t2));
            leave = Math.min(leave, Math.max(t1, t2));
        }
        if (enter <= leave && enter > 0 && (best === null || enter < best))
            best = enter;
    }
    return best;
}
