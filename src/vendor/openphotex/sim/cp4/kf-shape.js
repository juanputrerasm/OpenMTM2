/** One 40 ms tick on CP4's 16.16 clock (0xa3d). */
export const KF_TICK = 0xa3d;
/** The tick the surface velocity divides by, seconds (CP4 0x1409a9dac). */
const KF_DT = 0.04;
/** A vertex's swept range is widened by this, or this share of the range when more, ft (0x140991a90). */
const KF_PAD = 0.25;
/** Frames an ANIMATED_BIN record (type 0x20) holds (0x140055fa0). */
export const KF_MAX_FRAMES = 16;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const f32 = Math.fround;
function corner(t, tri, k) {
    const o = tri * 9 + k * 3;
    return [t[o], t[o + 1], t[o + 2]];
}
/* ---------- the pose ---------- */
/**
 * The frames and 16.16 weights at `clock` (16.16 s) for `frameCount` frames of `frameTicks` each (CP4 0x140056690):
 * the frame index and the fraction in 16 bits, the Catmull-Rom cubic in single precision, each weight truncated.
 */
export function keyframePose(clock, frameCount, frameTicks) {
    if (frameCount < 1 || !(frameTicks > 0))
        return { counter: 0, frames: [0, 0, 0, 0], weights: [0, 0x10000, 0, 0] };
    const span = frameCount * frameTicks;
    const counter = ((Math.trunc(clock) % span) + span) % span;
    const q = Math.min(0x7fff, Math.floor(counter / frameTicks));
    const frac = Math.floor(((counter % frameTicks) * 65536) / frameTicks) & 0xffff;
    const t = f32(frac * 1.52587890625e-5);
    const t2 = f32(t * t), th = f32(t * 0.5);
    const t3 = f32(t2 * t);
    const t3a = f32(t3 * 1.5), t3h = f32(t3 * 0.5), t2b = f32(t2 * 2.5);
    const w = (x) => Math.trunc(f32(x) * 65536);
    const weights = [
        w(f32(f32(t2 - t3h) - th)),
        w(f32(f32(t3a - t2b) + 1)),
        w(f32(f32(f32(t2 + t2) - t3a) + th)),
        w(f32(t3h - f32(t2 * 0.5))),
    ];
    const n = frameCount;
    const i2 = q + 1 < n ? q + 2 : 1;
    const frames = [q - 1 >= 0 ? q - 1 : n - 1, q, q + 1 < n ? q + 1 : 0, i2 < n ? i2 : 0];
    return { counter, frames, weights };
}
/** Write the pose's triangles into `out`. */
function blend(shape, pose, out) {
    const [a, b, c, d] = pose.frames.map((k) => shape.frames[k]);
    const [wa, wb, wc, wd] = pose.weights.map((x) => x / 65536);
    for (let i = 0; i < out.length; i++)
        out[i] = a[i] * wa + b[i] * wb + c[i] * wc + d[i] * wd;
}
/**
 * Pose the shape at `clock` (16.16 s) for this tick (CP4 0x1401e4f80): the triangles now become the previous ones, the
 * new ones are the spline's. When the clock did not move on by exactly one tick (the first pose, a restart) the previous
 * triangles are made the new ones too, so a jump carries no surface velocity (0x1401e4ef0).
 */
export function poseKeyframedShape(shape, clock) {
    const continuous = shape.clock !== null && clock === shape.clock + KF_TICK;
    shape.prevTris.set(shape.tris);
    shape.pose = keyframePose(clock, shape.frames.length, shape.frameTicks);
    blend(shape, shape.pose, shape.tris);
    shape.generation++;
    if (!continuous) {
        shape.prevTris.set(shape.tris);
        shape.generation++;
    }
    shape.clock = clock;
}
/* ---------- the build ---------- */
/** The grid over the triangles' swept boxes: 11.2's sizing, a triangle in every cell its swept box reaches. */
function sweptGrid(s) {
    const MAX_DIM = 96, MAX_CELLS = 32768, MAX_ITEMS = 262144;
    const ext = sub(s.max, s.min);
    const maxExt = Math.max(ext[0], ext[1], ext[2]);
    const origin = [0, 0, 0], size = [0, 0, 0];
    const active = [false, false, false];
    let prod = 1, k = 0;
    for (let i = 0; i < 3; i++) {
        const pad = ext[i] * 1e-4 + 1e-3;
        origin[i] = s.min[i] - pad;
        size[i] = ext[i] + 2 * pad;
        if (ext[i] > 0.001 * maxExt) {
            active[i] = true;
            prod *= size[i];
            k++;
        }
    }
    const cellLen = k === 0 ? 1 : Math.pow(prod / Math.max(1, 2 * s.count), 1 / k);
    const dims = [1, 1, 1];
    for (let i = 0; i < 3; i++)
        if (active[i])
            dims[i] = Math.max(1, Math.min(MAX_DIM, Math.ceil(size[i] / cellLen)));
    while (dims[0] * dims[1] * dims[2] > MAX_CELLS) {
        const j = dims[0] >= dims[1] && dims[0] >= dims[2] ? 0 : dims[1] >= dims[2] ? 1 : 2;
        dims[j] = Math.max(1, Math.floor((dims[j] * 3) / 4));
    }
    const cell = [0, 0, 0];
    for (let i = 0; i < 3; i++)
        cell[i] = Math.max(0.001, size[i] / dims[i]);
    const nCell = dims[0] * dims[1] * dims[2];
    const counts = new Int32Array(nCell + 1);
    const lists = [];
    let total = 0;
    for (let t = 0; t < s.count; t++) {
        const r0 = [], r1 = [];
        for (let i = 0; i < 3; i++) {
            r0[i] = Math.max(0, Math.min(dims[i] - 1, Math.floor((s.triMin[t * 3 + i] - origin[i]) / cell[i])));
            r1[i] = Math.max(0, Math.min(dims[i] - 1, Math.floor((s.triMax[t * 3 + i] - origin[i]) / cell[i])));
        }
        const mine = [];
        for (let z = r0[2]; z <= r1[2]; z++)
            for (let y = r0[1]; y <= r1[1]; y++)
                for (let x = r0[0]; x <= r1[0]; x++) {
                    mine.push(x + dims[0] * (y + dims[1] * z));
                }
        total += mine.length;
        if (total > MAX_ITEMS)
            return null;
        lists.push(mine);
        for (const c of mine)
            counts[c + 1]++;
    }
    for (let c = 0; c < nCell; c++)
        counts[c + 1] += counts[c];
    const items = new Int32Array(total);
    const fill = counts.slice(0, nCell);
    lists.forEach((mine, t) => { for (const c of mine)
        items[fill[c]++] = t; });
    return { origin, cell, dims, start: counts, items };
}
const posKey = (t, o) => `${t[o]},${t[o + 1]},${t[o + 2]}`;
/**
 * The parts (CP4 0x1401de8f0): triangles that share a corner position exactly (frame 0) are one part, numbered in the
 * order of their first triangle. A part is closed when its edges pair up, or when its open edges form simple loops,
 * which are capped by a fan from each loop's first corner (a simplification of CP4's capping walk, 20.2).
 */
function buildParts(s) {
    const f0 = s.frames[0];
    const n = s.count;
    const root = Int32Array.from({ length: n }, (_, i) => i);
    const find = (i) => { while (root[i] !== i) {
        root[i] = root[root[i]];
        i = root[i];
    } return i; };
    const firstAt = new Map();
    for (let t = 0; t < n; t++) {
        for (let k = 0; k < 3; k++) {
            const key = posKey(f0, t * 9 + k * 3);
            const other = firstAt.get(key);
            if (other === undefined) {
                firstAt.set(key, t);
                continue;
            }
            const a = find(t), b = find(other);
            if (a !== b)
                root[Math.max(a, b)] = Math.min(a, b);
        }
    }
    const id = new Map();
    for (let t = 0; t < n; t++) {
        const r = find(t);
        if (!id.has(r))
            id.set(r, id.size);
        s.parts[t] = id.get(r);
    }
    s.partCount = id.size;
    s.partClosed = new Uint8Array(s.partCount);
    const caps = [], capParts = [];
    for (let part = 0; part < s.partCount; part++) {
        // Edges by their two corner positions; exact duplicate triangles count once.
        const seen = new Set();
        const edges = new Map();
        for (let t = 0; t < n; t++) {
            if (s.parts[t] !== part)
                continue;
            const keys = [0, 1, 2].map((k) => posKey(f0, t * 9 + k * 3));
            const triKey = [...keys].sort().join("|");
            if (seen.has(triKey))
                continue;
            seen.add(triKey);
            for (let k = 0; k < 3; k++) {
                const a = keys[k], b = keys[(k + 1) % 3];
                if (a === b)
                    continue;
                const key = a < b ? `${a}|${b}` : `${b}|${a}`;
                const e = edges.get(key);
                if (e)
                    e.count++;
                else
                    edges.set(key, { count: 1, a, b, refA: t * 3 + k, refB: t * 3 + ((k + 1) % 3) });
            }
        }
        const open = [...edges.values()].filter((e) => e.count % 2 === 1);
        if ([...edges.values()].some((e) => e.count > 2 && e.count % 2 === 1))
            continue;
        if (!open.length) {
            s.partClosed[part] = 1;
            continue;
        }
        // Open edges must form simple loops: every open corner on exactly two of them.
        const next = new Map();
        const refOf = new Map();
        for (const e of open) {
            (next.get(e.a) ?? next.set(e.a, []).get(e.a)).push({ to: e.b, ref: e.refB });
            (next.get(e.b) ?? next.set(e.b, []).get(e.b)).push({ to: e.a, ref: e.refA });
            refOf.set(e.a, e.refA);
            refOf.set(e.b, e.refB);
        }
        if ([...next.values()].some((l) => l.length !== 2))
            continue;
        const done = new Set();
        const partCaps = [];
        let ok = true;
        for (const start of next.keys()) {
            if (done.has(start))
                continue;
            const loop = [start];
            done.add(start);
            let prev = start, at = next.get(start)[0].to;
            while (at !== start) {
                if (done.has(at)) {
                    ok = false;
                    break;
                }
                loop.push(at);
                done.add(at);
                const l = next.get(at);
                const step = l[0].to === prev ? l[1].to : l[0].to;
                prev = at;
                at = step;
            }
            if (!ok || loop.length < 3) {
                ok = false;
                break;
            }
            for (let k = 1; k < loop.length - 1; k++)
                partCaps.push(refOf.get(loop[0]), refOf.get(loop[k]), refOf.get(loop[k + 1]));
        }
        if (!ok)
            continue;
        s.partClosed[part] = 1;
        for (let k = 0; k < partCaps.length; k += 3) {
            caps.push(partCaps[k], partCaps[k + 1], partCaps[k + 2]);
            capParts.push(part);
        }
    }
    s.caps = Int32Array.from(caps);
    s.capParts = Int32Array.from(capParts);
}
/**
 * A keyframed shape from its key frames (CP4 0x1401e6e30): each frame a soup with the same triangles in the same order,
 * `frameTicks` the time one frame lasts (16.16 s). Null when there are no frames or triangles, the frames disagree, the
 * frame time is not positive, frames x frame time reaches 2^31, or the grid overflows. Posed at frame 0 until
 * `poseKeyframedShape`.
 */
export function buildKeyframedShape(frames, frameTicks) {
    if (!frames.length || !(frameTicks > 0) || frames.length * frameTicks >= 0x80000000)
        return null;
    const len = frames[0].length;
    if (len < 9 || len % 9 !== 0 || frames.some((f) => f.length !== len))
        return null;
    const count = len / 9;
    const own = frames.map((f) => Float32Array.from(f));
    const triMin = new Float64Array(count * 3), triMax = new Float64Array(count * 3);
    triMin.fill(Infinity);
    triMax.fill(-Infinity);
    for (let c = 0; c < count * 3; c++) {
        for (let a = 0; a < 3; a++) {
            let lo = Infinity, hi = -Infinity;
            for (const f of own) {
                const v = f[c * 3 + a];
                if (v < lo)
                    lo = v;
                if (v > hi)
                    hi = v;
            }
            const pad = Math.max(KF_PAD, (hi - lo) * KF_PAD);
            const t = Math.floor(c / 3);
            if (lo - pad < triMin[t * 3 + a])
                triMin[t * 3 + a] = lo - pad;
            if (hi + pad > triMax[t * 3 + a])
                triMax[t * 3 + a] = hi + pad;
        }
    }
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let t = 0; t < count; t++)
        for (let a = 0; a < 3; a++) {
            if (triMin[t * 3 + a] < min[a])
                min[a] = triMin[t * 3 + a];
            if (triMax[t * 3 + a] > max[a])
                max[a] = triMax[t * 3 + a];
        }
    const tris = Float64Array.from(own[0]);
    const shape = {
        tris, count, min, max, degenerate: false, hullVolume: 0, hullVertices: 0, grid: null, surfaceTypes: null,
        keyframed: true, frames: own, frameTicks, prevTris: Float64Array.from(tris), triMin, triMax,
        parts: new Int32Array(count), partCount: 0, partClosed: new Uint8Array(0), caps: new Int32Array(0), capParts: new Int32Array(0),
        pose: { counter: 0, frames: [0, 0, 0, 0], weights: [0, 0x10000, 0, 0] }, clock: null, generation: 0,
    };
    shape.grid = sweptGrid(shape);
    if (!shape.grid)
        return null;
    buildParts(shape);
    return shape;
}
export function isKeyframedShape(s) {
    return !!s && s.keyframed === true;
}
/* ---------- queries ---------- */
/** A triangle's unit normal, or null when it is degenerate (|n| <= 1e-12, CP4 0x1401ec560). */
function unitNormal(t, tri) {
    const a = corner(t, tri, 0);
    const n = cross(sub(corner(t, tri, 1), a), sub(corner(t, tri, 2), a));
    const l = Math.hypot(n[0], n[1], n[2]);
    return l > 1e-12 ? [n[0] / l, n[1] / l, n[2] / l] : null;
}
/**
 * The surface's velocity at `p` on triangle `tri` (CP4 0x1401e14e0), box frame, ft/s: the point's barycentric place on
 * the triangle now, and the same place on the triangle of the tick before, over 0.04 s. Zero for a degenerate triangle.
 */
export function keyframedPointVelocity(s, tri, p) {
    if (!(tri >= 0 && tri < s.count))
        return [0, 0, 0];
    const a = corner(s.tris, tri, 0), b = corner(s.tris, tri, 1), c = corner(s.tris, tri, 2);
    const e1 = sub(b, a), e2 = sub(c, a);
    const d11 = dot(e1, e1), d12 = dot(e2, e1), d22 = dot(e2, e2);
    const det = d22 * d11 - d12 * d12;
    if (!(det > 1e-12))
        return [0, 0, 0];
    const v = sub(p, a);
    const r1 = dot(v, e1), r2 = dot(v, e2);
    const u = (r1 * d22 - r2 * d12) / det, w = (r2 * d11 - r1 * d12) / det, o = 1 - u - w;
    const pa = corner(s.prevTris, tri, 0), pb = corner(s.prevTris, tri, 1), pc = corner(s.prevTris, tri, 2);
    const out = [0, 0, 0];
    for (let k = 0; k < 3; k++)
        out[k] = ((b[k] * u + a[k] * o + c[k] * w) - (pb[k] * u + pa[k] * o + pc[k] * w)) / KF_DT;
    return out;
}
/**
 * The first triangle a point moving from `p0` to `p1` goes through (collShapeSweep, CP4 0x1401e5360 and 0x1401ec100):
 * `p0` against the triangles of the tick before when `moved`, else against today's, `p1` against today's; the planes'
 * signed distances must change sign, and at that share the interpolated point must be inside the interpolated
 * triangle (barycentric >= -1e-4). Only part `part` when it is not negative. The nearest wins, ties the lower index.
 */
export function keyframedSweep(s, p0, p1, moved, part = -1) {
    const lo = [Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.min(p0[2], p1[2])];
    const hi = [Math.max(p0[0], p1[0]), Math.max(p0[1], p1[1]), Math.max(p0[2], p1[2])];
    for (let k = 0; k < 3; k++)
        if (hi[k] < s.min[k] || lo[k] > s.max[k])
            return null;
    const before = moved ? s.prevTris : s.tris;
    let best = null, bestS = 2;
    for (let t = 0; t < s.count; t++) {
        let inBox = true;
        for (let k = 0; k < 3; k++)
            if (s.triMin[t * 3 + k] > hi[k] || s.triMax[t * 3 + k] < lo[k]) {
                inBox = false;
                break;
            }
        if (!inBox || (part >= 0 && s.parts[t] !== part))
            continue;
        const n0 = unitNormal(before, t), n1 = unitNormal(s.tris, t);
        if (!n0 || !n1)
            continue;
        const d0 = dot(sub(p0, corner(before, t, 0)), n0);
        const d1 = dot(sub(p1, corner(s.tris, t, 0)), n1);
        if (!((d0 > 0 && d1 < 0) || (d0 < 0 && d1 > 0)))
            continue;
        const at = d0 / (d0 - d1);
        const lerp = (k) => {
            const x = corner(before, t, k), y = corner(s.tris, t, k);
            return [x[0] + (y[0] - x[0]) * at, x[1] + (y[1] - x[1]) * at, x[2] + (y[2] - x[2]) * at];
        };
        const a = lerp(0), e1 = sub(lerp(1), a), e2 = sub(lerp(2), a);
        const q = sub([p0[0] + (p1[0] - p0[0]) * at, p0[1] + (p1[1] - p0[1]) * at, p0[2] + (p1[2] - p0[2]) * at], a);
        const d11 = dot(e1, e1), d12 = dot(e2, e1), d22 = dot(e2, e2);
        const det = d22 * d11 - d12 * d12;
        if (!(det > 1e-12))
            continue;
        const r1 = dot(q, e1), r2 = dot(q, e2);
        const u = (r1 * d22 - r2 * d12) / det, w = (r2 * d11 - r1 * d12) / det;
        if (!(1 - u - w >= -1e-4 && u >= -1e-4 && w >= -1e-4))
            continue;
        if (at < bestS) {
            bestS = at;
            best = { tri: t, side: d0 > 0 ? 1 : -1, s: at };
        }
    }
    return best;
}
/** The three directions of the inside test, (1, 2, 3), (-3, 1, 2), (2, -3, 1) over sqrt 14 (0x1409aae18). */
const INSIDE_RAYS = [[1, 2, 3], [-3, 1, 2], [2, -3, 1]].map((d) => d.map((x) => x / Math.sqrt(14)));
/** Where a ray from `o` along `d` meets triangle abc (double-sided), within 1e5 ft, or null. */
function rayTri(o, d, a, b, c) {
    const e1 = sub(b, a), e2 = sub(c, a);
    const pv = cross(d, e2), det = dot(e1, pv);
    if (Math.abs(det) < 1e-12)
        return null;
    const tv = sub(o, a), u = dot(tv, pv) / det;
    if (u < 0 || u > 1)
        return null;
    const qv = cross(tv, e1), v = dot(d, qv) / det;
    if (v < 0 || u + v > 1)
        return null;
    const t = dot(e2, qv) / det;
    return t >= 0 && t <= 1e5 ? t : null;
}
/**
 * Whether `p` is inside part `part` (CP4 0x1401e6050): three rays against the part's triangles and caps (the tick
 * before's when `before`); hits 1e-4 ft or less from the last one, or nearly parallel and at most 0.05 ft apart along
 * the normal, count once; inside when at least two of the three counts are odd.
 */
export function keyframedInside(s, part, p, before = false) {
    if (!(part >= 0 && part < s.partCount))
        return false;
    const t9 = before ? s.prevTris : s.tris;
    let votes = 0;
    for (const dir of INSIDE_RAYS) {
        const hits = [];
        const add = (a, b, c) => {
            const t = rayTri(p, dir, a, b, c);
            if (t === null)
                return;
            const n = cross(sub(b, a), sub(c, a)), l = Math.hypot(n[0], n[1], n[2]);
            hits.push({ t, n: l > 0 ? [n[0] / l, n[1] / l, n[2] / l] : null });
        };
        for (let t = 0; t < s.count; t++)
            if (s.parts[t] === part)
                add(corner(t9, t, 0), corner(t9, t, 1), corner(t9, t, 2));
        for (let k = 0; k < s.capParts.length; k++) {
            if (s.capParts[k] !== part)
                continue;
            const ref = (r) => corner(t9, Math.floor(r / 3), r % 3);
            add(ref(s.caps[k * 3]), ref(s.caps[k * 3 + 1]), ref(s.caps[k * 3 + 2]));
        }
        hits.sort((x, y) => x.t - y.t);
        let count = 0;
        for (let i = 0; i < hits.length; i++) {
            if (i > 0) {
                const h = hits[i], g = hits[i - 1], gap = h.t - g.t;
                if (gap <= 1e-4)
                    continue;
                if (h.n && g.n && Math.abs(dot(h.n, g.n)) >= 0.999) {
                    const slant = Math.max(Math.abs(dot(h.n, dir)), Math.abs(dot(g.n, dir)));
                    if (gap * slant <= 0.05)
                        continue;
                }
            }
            count++;
        }
        if (count % 2 === 1)
            votes++;
    }
    return votes >= 2;
}
/** How thick part `part` is along unit `n`: the spread of its corners (CP4 0x1401e64b0). */
export function keyframedPartExtent(s, part, n) {
    let lo = Infinity, hi = -Infinity;
    for (let t = 0; t < s.count; t++) {
        if (s.parts[t] !== part)
            continue;
        for (let k = 0; k < 3; k++) {
            const d = dot(corner(s.tris, t, k), n);
            if (d < lo)
                lo = d;
            if (d > hi)
                hi = d;
        }
    }
    return hi >= lo ? hi - lo : null;
}
/** The entry plane of triangle `tri` from `side` (+1 or -1) at `p` (CP4 0x1401e5df0), or null. */
export function keyframedEntryPlane(s, tri, side, p) {
    if (!(tri >= 0 && tri < s.count) || (side !== 1 && side !== -1))
        return null;
    const n0 = unitNormal(s.tris, tri);
    if (!n0)
        return null;
    const n = [n0[0] * side, n0[1] * side, n0[2] * side];
    const d = dot(sub(p, corner(s.tris, tri, 0)), n);
    const foot = [p[0] - n[0] * d, p[1] - n[1] * d, p[2] - n[2] * d];
    return { normal: n, foot, depth: dot(sub(foot, p), n) };
}
/** The entry plane capped at the part's thickness along it (CP4 0x1405727f0): the foot moves with the depth. */
export function keyframedEntryContact(s, tri, side, part, p) {
    const e = keyframedEntryPlane(s, tri, side, p);
    if (!e)
        return null;
    const ext = keyframedPartExtent(s, part, e.normal);
    if (ext !== null && ext < e.depth) {
        e.depth = ext;
        e.foot = [p[0] + e.normal[0] * ext, p[1] + e.normal[1] * ext, p[2] + e.normal[2] * ext];
    }
    return e;
}
export function createKfTracker() {
    return { tri: -1, side: 0, part: -1, valid: false, frame: 0, generation: 0, last: [0, 0, 0] };
}
/**
 * Bring a tracker to physics frame `frame` with its point `p` now (box frame), once a frame (CP4 0x1401e56d0). Outside
 * a part: when it was updated the frame before and the shape moved at most one pose since, the swept test from its last
 * point; a crossing into a closed part it was not inside before and is inside now, behind the face, records the face,
 * side and part. Inside: kept while the point stays inside and behind the face. Returns whether it is inside one.
 */
export function updateKfTracker(s, tr, frame, p) {
    if (tr.valid && tr.frame === frame)
        return tr.tri >= 0;
    const moved = tr.generation === s.generation - 1;
    const continuous = tr.valid && tr.frame === frame - 1 && (moved || tr.generation === s.generation);
    if (tr.tri < 0) {
        if (continuous) {
            const hit = keyframedSweep(s, tr.last, p, moved, -1);
            if (hit) {
                const part = s.parts[hit.tri];
                if (s.partClosed[part] && !keyframedInside(s, part, tr.last, moved) && keyframedInside(s, part, p, false)) {
                    const e = keyframedEntryPlane(s, hit.tri, hit.side, p);
                    if (e && e.depth > 0) {
                        tr.tri = hit.tri;
                        tr.side = hit.side;
                        tr.part = part;
                    }
                }
            }
        }
    }
    else {
        if (!keyframedInside(s, tr.part, p, false))
            tr.tri = -1;
        if (tr.tri >= 0) {
            const e = keyframedEntryPlane(s, tr.tri, tr.side, p);
            if (!e || !(e.depth > 0))
                tr.tri = -1;
        }
        if (tr.tri < 0)
            tr.part = -1;
    }
    tr.last = [p[0], p[1], p[2]];
    tr.frame = frame;
    tr.valid = true;
    tr.generation = s.generation;
    return tr.tri >= 0;
}
/**
 * One entry plane for a part (CP4 0x140572db0, 0x1401e5c70): of the trackers inside it, the face and side whose worst
 * depth over all their points is smallest; ties go to the lower triangle. Null when none is inside it.
 */
export function keyframedPartEntry(s, trackers, part) {
    const inside = [...trackers].filter((t) => t.valid && t.tri >= 0 && t.part === part).slice(0, 64);
    let best = null, bestWorst = 0;
    for (const c of inside) {
        let worst = -1e30, ok = true;
        for (const o of inside) {
            const e = keyframedEntryPlane(s, c.tri, c.side, o.last);
            if (!e) {
                ok = false;
                break;
            }
            if (e.depth > worst)
                worst = e.depth;
        }
        if (!ok)
            continue;
        if (!best || worst < bestWorst || (worst === bestWorst && c.tri < best.tri)) {
            best = { tri: c.tri, side: c.side };
            bestWorst = worst;
        }
    }
    return best;
}
