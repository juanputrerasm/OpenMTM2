/*
  Vehicles that crush by their model's own record (Community Patch 4 beta 0.56; the MCRU record, docs/BIN.md; OpenMTM2
  docs/CP4_056_FEATURES.md 5.1). Read from the executable; its author published no source code.

  A vehicle box (SIT type 5) whose model has the record is no solid box: it is a top-crush car made from the one model.
  Its cab is the model's whole box, its body the same footprint up to a little under the record's height, and the
  contacts are the top-crush car's own (sim/mtm2/collide/top-crush.ts). Two rules are added: tires standing in the roof
  bring it down to them each tick (`seatOnCrushCar`), and the sides of cars parked against each other are not met, so a
  truck drives along a row of them without catching on the gaps (`joinCrushCars`).
*/
import { eulerToMatrix } from "../mtm2/math.js";
import { ROOF_GAP } from "../mtm2/collide/top-crush.js";
/** The SIT box type of a vehicle. */
export const VEHICLE_BOX = 5;
/** How a car's parts come from its model: the least share of the height the body has, and its least height, ft. */
const BODY_SHARE = 0.1, BODY_LEAST = 0.1;
/** Tires in a roof: how deep one may stay, the share of the rest the roof falls a tick, and how deep is no longer "in it", ft. */
const SEAT_LEFT = 0.2, SEAT_SHARE = 0.8, SEAT_DEEPEST = 4;
/** A tire whose centre is this far under the roof, ft, is beside the car and not on it. */
const BESIDE = 1;
/** Beside a joined car: how far under the body's stop a tire's bottom still counts, and how far over it the roof goes, ft. */
const JOINED_UNDER = 2.5, JOINED_OVER = 1;
/** A truck farther off than twice the car's radius and this, ft along x and z together, is not looked at. */
const SEAT_REACH = 60;
/** Two cars side by side: how unlike they may be turned (rad), and the gap between their faces, ft. */
const ALIKE = Math.cos(0.05), GAP_LEAST = -2, GAP_MOST = 4;
/** How much of a car's side a box may leave uncovered at each end, ft. */
const BOX_SLACK = 0.5;
/** A crush car from its box, its model's `bounds` and its record's height (`sinkFt`, model feet). */
export function createCrushCar(src, bounds, sinkFt, worldFt = 8192) {
    const { min, max } = bounds;
    const W = max[0] - min[0], H = max[1] - min[1], L = max[2] - min[2];
    const level = Math.min(max[1], Math.max(min[1] + BODY_SHARE * H, sinkFt));
    const bodyH = Math.max(BODY_LEAST, level - min[1] - ROOF_GAP);
    const matrix = new Float64Array(9);
    eulerToMatrix(src.theta, src.phi, src.psi, matrix);
    const wrap = (v) => (v < 0 ? v + worldFt : v);
    const at = (y) => {
        const x = (min[0] + max[0]) / 2, z = (min[2] + max[2]) / 2;
        const p = [0, 1, 2].map((r) => src.positionFt[r] + matrix[r * 3] * x + matrix[r * 3 + 1] * y + matrix[r * 3 + 2] * z);
        return [wrap(p[0]), p[1], wrap(p[2])];
    };
    return {
        pos: at(min[1] + bodyH / 2), pos2: at(min[1] + H / 2), matrix,
        body: { a: W / 2, b: L / 2, bottom: -bodyH / 2, top: bodyH / 2, height: bodyH },
        cab: { a: W / 2, b: L / 2, bottom: -H / 2, top: H / 2, height: H },
        mass: 0, bvel: [0, 0, 0], rates: [0, 0, 0],
        radius: Math.sqrt(W * W + H * H + L * L),
        crush: 0, joined: 0,
    };
}
/** Each side's face number (top-crush.ts), the axis it faces along, that axis' sign and the axis along the side. */
const SIDES = [
    { face: 0, axis: 0, sign: -1, along: 2 }, { face: 1, axis: 0, sign: 1, along: 2 },
    { face: 4, axis: 2, sign: 1, along: 0 }, { face: 5, axis: 2, sign: -1, along: 0 },
];
/** Whether two boxes are turned alike: neither their up axes nor their forward ones more than 0.05 rad apart. */
function alike(a, b) {
    return [1, 2].every((c) => a[c] * b[c] + a[c + 3] * b[c + 3] + a[c + 6] * b[c + 6] >= ALIKE);
}
/**
 * Sets each car's `joined` sides: those with another crush car beside them (over at least half the side, within -2 to
 * 4 ft, standing at about the same height), or a solid vehicle `boxes` covering the whole of them. The cars never move,
 * so once is enough.
 */
export function joinCrushCars(cars, boxes = [], worldFt = 8192) {
    const wrapped = (d) => d - Math.round(d / worldFt) * worldFt;
    const from = (car, pos) => {
        const m = car.matrix, d = [wrapped(pos[0] - car.pos[0]), pos[1] - car.pos[1], wrapped(pos[2] - car.pos[2])];
        return [0, 1, 2].map((c) => m[c] * d[0] + m[c + 3] * d[1] + m[c + 6] * d[2]);
    };
    for (const car of cars) {
        let joined = 0;
        const half = [car.body.a, car.body.height / 2, car.body.b];
        for (const other of cars) {
            if (other === car || !alike(car.matrix, other.matrix))
                continue;
            const bottoms = other.pos[1] - other.body.height / 2 - (car.pos[1] - half[1]);
            if (Math.abs(bottoms) > Math.min(car.cab.height, other.cab.height) / 2)
                continue;
            const at = from(car, other.pos), size = [other.body.a, 0, other.body.b];
            for (const { face, axis, sign, along } of SIDES) {
                const gap = at[axis] * sign - size[axis] - half[axis];
                if (at[axis] * sign <= 0 || gap < GAP_LEAST || gap > GAP_MOST)
                    continue;
                const shared = Math.min(half[along], at[along] + size[along]) - Math.max(-half[along], at[along] - size[along]);
                if (shared >= half[along])
                    joined |= 1 << face;
            }
        }
        for (const box of boxes) {
            if (!alike(car.matrix, box.matrix))
                continue;
            const at = from(car, box.pos);
            const covers = (k) => at[k] - box.half[k] <= -half[k] + BOX_SLACK && at[k] + box.half[k] >= half[k] - BOX_SLACK;
            if (!covers(1))
                continue;
            for (const { face, axis, sign, along } of SIDES) {
                const near = at[axis] * sign - box.half[axis], far = at[axis] * sign + box.half[axis];
                if (covers(along) && near <= half[axis] + GAP_MOST && far > half[axis])
                    joined |= 1 << face;
            }
        }
        car.joined = joined;
    }
}
/**
 * Once a tick, before the contacts: the roof comes down to the tires in it, four fifths of what is over 0.2 ft, and
 * never under its stop. Beside a joined car a tire that comes over from the neighbour holds the roof to a foot over its
 * bottom, so it is not met as a wall. Returns whether the roof moved.
 */
export function seatOnCrushCar(car, trucks, worldFt = 8192) {
    const wrapped = (d) => d - Math.round(d / worldFt) * worldFt;
    const m = car.matrix, { a, b, top: roof } = car.cab;
    const up = (d) => m[1] * d[0] + m[4] * d[1] + m[7] * d[2];
    const stop = up([wrapped(car.pos[0] - car.pos2[0]), car.pos[1] - car.pos2[1], wrapped(car.pos[2] - car.pos2[2])]) + car.body.top + ROOF_GAP;
    let deepest = 0, held = roof;
    for (const { state, params } of trucks) {
        const off = [wrapped(state.pos[0] - car.pos2[0]), state.pos[1] - car.pos2[1], wrapped(state.pos[2] - car.pos2[2])];
        if (!(Math.abs(off[0]) + Math.abs(off[2]) < 2 * car.radius + SEAT_REACH))
            continue;
        const M = state.matrix, r = params.tireRadiusFt;
        for (const { hub } of state.tires) {
            const d = [0, 1, 2].map((k) => off[k] + M[k * 3] * hub[0] + M[k * 3 + 1] * hub[1] + M[k * 3 + 2] * hub[2]);
            if (Math.abs(m[0] * d[0] + m[3] * d[1] + m[6] * d[2]) > a || Math.abs(m[2] * d[0] + m[5] * d[1] + m[8] * d[2]) > b)
                continue;
            const bottom = up([d[0] - M[1] * r, d[1] - M[4] * r, d[2] - M[7] * r]);
            if (up(d) >= roof - BESIDE) {
                const depth = roof - bottom;
                if (depth > deepest && depth < SEAT_DEEPEST)
                    deepest = depth;
            }
            else if (car.joined && bottom > stop - JOINED_UNDER)
                held = Math.min(held, bottom + JOINED_OVER);
        }
    }
    const seated = deepest > SEAT_LEFT ? roof - (deepest - SEAT_LEFT) * SEAT_SHARE : roof;
    const top = Math.max(stop, Math.min(seated, held));
    if (!(top < roof))
        return false;
    car.cab.top = top;
    car.crush = 1 - (top - car.cab.bottom) / car.cab.height;
    return true;
}
