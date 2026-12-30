/*
  A pushable box as a rigid body (MTM2_PHYSICS.md §14.16): its step and its post-step.

  A box with mass is stepped only once something moves it (a pair force or a velocity), so the
  level's scenery stays put until a truck touches it. The step is the truck's without tires:
  gravity, air drag over its faces, aero damping, the shared hull-contact solver on its 8
  corners, the sums and the same integration. The post-step probes the corners against the
  terrain and pushes the box out, as a truck's post-step does with its hull points.
*/
import { AIR_DENSITY, G } from "../constants.js";
import { solveHullContacts } from "../truck/contacts.js";
import { integrateOrientation } from "../truck/dynamics.js";
import { groundWeatherGrip } from "../world/ground.js";
import { surfaceSinkFt } from "../world/surface.js";
import { HIT_SPIN_MIN_INERTIA, limitTurn } from "../../cp4/hit-spin.js";
const SKIN = 0.25;
/** A sunk corner's allowance (`Mtm2Rules.sunkProps`): its depth less this, ft, and what each foot it travels takes of it. */
const SUNK_LESS = 0.2, SUNK_PER_FT = 0.5;
const FORCE_LIMIT = 500000;
const RATE_LIMIT = 13;
/** `Mtm2Rules.hitSpin`: the fastest turn a push gives, rad/s; the push that moves a weight off the centre, lb. */
const SPIN_LIMIT = 8, SPIN_PUSH = 1;
/** A prop whose edge still turns this fast, ft/s, is not at rest; nor is one on two contacts or fewer turning faster than this, (rad/s) squared. */
const SPIN_REST_EDGE = 2, SPIN_REST_RATE2 = 0.0025;
/** A prop on its own centre of gravity whose place, speed or turn (squared) gets here goes back to where it was. */
const SANE = 1e6;
const toWorld = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
const toBody = (m, x, y, z) => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];
/** The inertias I1, I2, I3 (about z, x, y) from the full sizes (§14.16). */
export function boxInertia(box) {
    const w = box.half[0] * 2, h = box.half[1] * 2, l = box.half[2] * 2;
    return [box.mass * (h * h + w * w) / 12, box.mass * (h * h + l * l) / 12, box.mass * (w * w + l * l) / 12];
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** One step of a box (§14.16). Immovable boxes, and boxes at rest with nothing on them, stay. */
export function stepBox(box, ground, dt) {
    if (!box.dynamic)
        return;
    const f = box.force, v = box.vel;
    if (f[0] === 0 && f[1] === 0 && f[2] === 0 && v[0] === 0 && v[1] === 0 && v[2] === 0)
        return;
    const m = box.matrix;
    const mass = box.mass, W = mass * G;
    const w = box.half[0] * 2, h = box.half[1] * 2, l = box.half[2] * 2;
    const area = [h * l, w * l, w * h];
    // Accurate Hit Spin (`Mtm2Rules.hitSpin`; Community Patch 4 0x1408cd2c0): with a push off the centre, or while the prop
    // still turns from one, the turn about the vertical (`up`) has its own limits and the speed is kept in the world.
    const spins = !!ground.rules?.hitSpin;
    const up = [m[3], m[4], m[5]];
    const turned = spins && dot(box.moment, box.moment) !== 0;
    const point = spins && box.cogOn ? box.massPoint ?? null : null;
    const offCentre = !!point && Math.hypot(f[0], f[1], f[2]) > SPIN_PUSH;
    const free = !!point || turned || (spins && (box.spin ?? 0) > 0);
    /** What the push at the weight's height tips the prop by, kept out of the turn's limits. */
    const tip = [0, 0, 0];
    const was = point ? { pos: [...box.pos], matrix: box.matrix.slice(), euler: box.euler.slice(), points: box.points.slice() } : null;
    if (point) {
        // About its weight, for this step.
        const c = toWorld(m, point.at[0], point.at[1], point.at[2]);
        const vc = cross([box.rates[1], box.rates[2], box.rates[0]], point.at);
        for (let k = 0; k < 3; k++) {
            box.pos[k] += c[k];
            box.bvel[k] += vc[k];
        }
        for (let i = 0; i < 24; i++)
            box.points[i] -= point.at[i % 3];
        if (offCentre) {
            const L = cross(point.at, f), Lu = dot(L, up);
            for (let k = 0; k < 3; k++) {
                box.moment[k] -= L[k];
                tip[k] = -(L[k] - up[k] * Lu);
            }
        }
    }
    const before = [box.bvel[0], box.bvel[1], box.bvel[2]];
    // Gravity and drag, body axes.
    const force = [-W * m[3], -W * m[4], -W * m[5]];
    for (let k = 0; k < 3; k++) {
        const vk = box.bvel[k];
        force[k] += -(area[k] * AIR_DENSITY) * 0.5 * vk * Math.abs(vk);
    }
    // Aero damping: coefficients -1, q_bar at least 0.11885.
    const speed = Math.hypot(box.bvel[0], box.bvel[1], box.bvel[2]);
    const qbar = Math.max(0.11885, 0.0011885 * speed * speed);
    const [p, q, r] = box.rates;
    const moment = [-q * area[1] * l * qbar, -r * area[0] * l * qbar, -p * area[0] * l * qbar];
    const inertia = boxInertia(box);
    if (point)
        for (let k = 0; k < 3; k++)
            inertia[k] *= point.spin;
    const contacts = solveHullContacts(box, inertia, ground, force, mass, W, dt);
    // Sums: contacts and the pair forces, at most 500000; then the accumulators are cleared.
    for (let k = 0; k < 3; k++)
        force[k] += contacts.force[k] + box.force[k];
    const fMag = Math.hypot(force[0], force[1], force[2]);
    if (fMag > FORCE_LIMIT)
        for (let k = 0; k < 3; k++)
            force[k] *= FORCE_LIMIT / fMag;
    for (let k = 0; k < 3; k++)
        moment[k] += contacts.moment[k] + box.moment[k];
    box.force.fill(0);
    box.moment.fill(0);
    // Integration, as for a truck (§14.9).
    const [I1, I2, I3] = inertia;
    const clamp = (x) => (x > RATE_LIMIT ? RATE_LIMIT : x < -RATE_LIMIT ? -RATE_LIMIT : x);
    let qDot = ((I3 - I1) / I2) * r * p + moment[0] / I2;
    let pDot = ((I2 - I3) / I1) * r * q + moment[2] / I1;
    let rDot = ((I1 - I2) / I3) * q * p + moment[1] / I3;
    if ((turned || offCentre) && inertia.every((i) => i > HIT_SPIN_MIN_INERTIA)) {
        const most = SPIN_LIMIT / dt;
        const lift = [tip[0] / I2, tip[1] / I3, tip[2] / I1];
        const a = [qDot - lift[0], rDot - lift[1], pDot - lift[2]];
        const au = dot(a, up), keep = Math.max(-most, Math.min(au, most));
        for (let k = 0; k < 3; k++)
            a[k] = clamp(a[k] - up[k] * au) + up[k] * keep;
        if (point) {
            for (let k = 0; k < 3; k++)
                a[k] += lift[k];
            limitTurn(a, up, most);
        }
        [qDot, rDot, pDot] = a;
    }
    else {
        qDot = clamp(qDot);
        pDot = clamp(pDot);
        rDot = clamp(rDot);
    }
    const [vx, vy, vz] = box.bvel;
    const ax = p * vy - r * vz + force[0] / mass;
    const ay = q * vz - p * vx + force[1] / mass;
    const az = r * vx - q * vy + force[2] / mass;
    box.rates[0] += pDot * dt;
    box.rates[1] += qDot * dt;
    box.rates[2] += rDot * dt;
    box.bvel[0] += ax * dt;
    box.bvel[1] += ay * dt;
    box.bvel[2] += az * dt;
    // The speed stays the world's while the prop turns under it.
    if (free)
        for (let k = 0; k < 3; k++)
            box.bvel[k] = before[k] + (force[k] / mass) * dt;
    if (spins)
        turnAboutUp(box, up, turned || offCentre, !!point, contacts, inertia, ground, dt);
    let ivel = toWorld(m, box.bvel[0], box.bvel[1], box.bvel[2]);
    const iv = Math.hypot(ivel[0], ivel[1], ivel[2]);
    // At rest: below 0.1 ft/s, or below 2 with three or more contacts.
    const omega = [box.rates[1], box.rates[2], box.rates[0]];
    const stillTurns = spins && (((box.spin ?? 0) > 0 && Math.abs(dot(up, omega)) * 0.5 * Math.hypot(w, l) >= SPIN_REST_EDGE)
        || (!!point && contacts.count < 3 && dot(omega, omega) > SPIN_REST_RATE2));
    if (!stillTurns && (iv < 0.1 || (iv < 2 && contacts.count >= 3))) {
        box.bvel.fill(0);
        box.rates.fill(0);
        ivel = [0, 0, 0];
    }
    box.vel[0] = ivel[0];
    box.vel[1] = ivel[1];
    box.vel[2] = ivel[2];
    for (let k = 0; k < 3; k++)
        box.pos[k] += ivel[k] * dt;
    integrateOrientation(box, dt);
    if (free)
        box.bvel.set(toBody(box.matrix, ivel[0], ivel[1], ivel[2]));
    if (point && was) {
        // Back to the centre.
        const c = toWorld(box.matrix, point.at[0], point.at[1], point.at[2]);
        for (let k = 0; k < 3; k++)
            box.pos[k] -= c[k];
        box.points.set(was.points);
        const o = [box.rates[1], box.rates[2], box.rates[0]];
        if (!(Math.hypot(...box.pos) < SANE) || !(Math.hypot(...box.vel) < SANE) || !(dot(o, o) < SANE)) {
            for (let k = 0; k < 3; k++) {
                box.pos[k] = was.pos[k];
                box.vel[k] = 0;
            }
            box.matrix.set(was.matrix);
            box.euler.set(was.euler);
            box.bvel.fill(0);
            box.rates.fill(0);
        }
        else if (dot(box.vel, box.vel) !== 0 || dot(o, o) !== 0) {
            const vc = cross(o, point.at);
            for (let k = 0; k < 3; k++)
                box.bvel[k] -= vc[k];
            const v = toWorld(box.matrix, box.bvel[0], box.bvel[1], box.bvel[2]);
            box.vel[0] = v[0];
            box.vel[1] = v[1];
            box.vel[2] = v[2];
        }
    }
    if (box.cogOn)
        box.cogOn = false;
    box.depths.fill(-9999);
}
/**
 * A hit prop's turn about the vertical (`Mtm2Rules.hitSpin`): held to SPIN_LIMIT when a push sets it (`pushed`), then
 * slowed by the friction of the ground under it once it stands on three contacts.
 */
function turnAboutUp(box, up, pushed, onPoint, contacts, inertia, ground, dt) {
    const o = [box.rates[1], box.rates[2], box.rates[0]];
    if (pushed) {
        if (onPoint)
            limitTurn(o, up, SPIN_LIMIT);
        else {
            const t = dot(o, up), more = Math.max(-SPIN_LIMIT, Math.min(t, SPIN_LIMIT)) - t;
            for (let k = 0; k < 3; k++)
                o[k] += up[k] * more;
        }
        box.spin = Math.abs(dot(o, up));
    }
    if ((box.spin ?? 0) > 0 && contacts.count > 2) {
        const factor = onPoint ? box.massPoint.spin : 1;
        const about = (inertia[1] * up[0] ** 2 + inertia[2] * up[1] ** 2 + inertia[0] * up[2] ** 2) / factor;
        const grip = (contacts.mu ?? 0) * 0.5 * groundWeatherGrip(ground);
        let less = SPIN_LIMIT;
        if (grip > 0 && [0, 1, 2].every((k) => inertia[k] / factor > HIT_SPIN_MIN_INERTIA)) {
            less = (Math.sqrt(12 / (about / box.mass)) * grip * 0.5 * G * dt) / factor;
            const t = dot(o, up), left = Math.min(Math.max(Math.abs(t) - less, 0), SPIN_LIMIT);
            const more = (t < 0 ? -left : left) - t;
            for (let k = 0; k < 3; k++)
                o[k] += up[k] * more;
        }
        box.spin = Math.max(0, box.spin - less);
    }
    box.rates[1] = o[0];
    box.rates[2] = o[1];
    box.rates[0] = o[2];
}
/** The box post-step (§14.16): each corner against the terrain, pushed out past the skin. */
export function postStepBox(box, ground) {
    if (!box.dynamic)
        return;
    box.contactCount = 0;
    const m = box.matrix;
    const n = [0, 1, 0];
    // Community Patch 4 beta 0.56 (0x1400ee020): what of each corner's depth is left alone. Taken at the box's first
    // post-step, and less by half of what the corner travels since.
    const first = !!ground.rules?.sunkProps && box.sunk === undefined;
    if (first)
        box.sunk = { allow: new Array(8).fill(0), at: new Array(24).fill(0) };
    const sunk = ground.rules?.sunkProps ? box.sunk : null;
    for (let i = 0; i < 8; i++) {
        const c = toWorld(m, box.points[i * 3], box.points[i * 3 + 1], box.points[i * 3 + 2]);
        const x = box.pos[0] + c[0], y = box.pos[1] + c[1], z = box.pos[2] + c[2];
        ground.normal(x, z, n);
        const gh = ground.height(x, z);
        let d = gh - y - surfaceSinkFt(ground.surface(x, ground.rules?.surfaceAtPoint ? gh : gh + 100, z));
        if (sunk) {
            if (first)
                sunk.allow[i] = d > SKIN ? d - SUNK_LESS : 0;
            else if (sunk.allow[i] > 0) {
                const far = Math.hypot(x - sunk.at[i * 3], y - sunk.at[i * 3 + 1], z - sunk.at[i * 3 + 2]);
                sunk.allow[i] = Math.max(0, sunk.allow[i] - far * SUNK_PER_FT);
            }
            d -= sunk.allow[i];
        }
        let push;
        let nx, ny, nz;
        if (d * n[1] <= box.depths[i]) {
            // The stored contact (from a pair test) is deeper.
            nx = box.normals[i * 3];
            ny = box.normals[i * 3 + 1];
            nz = box.normals[i * 3 + 2];
            const stored = box.depths[i];
            push = stored > SKIN || stored < 0 ? stored - ny * SKIN : 0;
        }
        else {
            box.depths[i] = d * n[1];
            box.normals[i * 3] = n[0];
            box.normals[i * 3 + 1] = n[1];
            box.normals[i * 3 + 2] = n[2];
            nx = n[0];
            ny = n[1];
            nz = n[2];
            push = d > SKIN || d < 0 ? (d - SKIN) * ny : 0;
        }
        if (!(push >= 0) || !(box.depths[i] >= 0))
            continue;
        const px = nx * push, py = ny * push, pz = nz * push;
        for (let j = 0; j < 8; j++) {
            box.depths[j] -= box.normals[j * 3] * px + box.normals[j * 3 + 1] * py + box.normals[j * 3 + 2] * pz;
        }
        box.pos[0] += px;
        box.pos[1] += py;
        box.pos[2] += pz;
        box.contactCount++;
    }
    if (!sunk)
        return;
    if (!sunk.allow.some((a) => a > 0)) {
        box.sunk = null;
        return;
    }
    for (let i = 0; i < 8; i++) {
        const c = toWorld(m, box.points[i * 3], box.points[i * 3 + 1], box.points[i * 3 + 2]);
        for (let k = 0; k < 3; k++)
            sunk.at[i * 3 + k] = box.pos[k] + c[k];
    }
}
