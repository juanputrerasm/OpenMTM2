/** A truck may name up to 16 parts; a reader ignores the rest (6.2). */
export const MTM_MAX_PARTS = 16;
/** The dent radius of zones 1 to 12, ft: what "reaches" a part without `partZones` (6.4). */
export const MTM_ZONE_RADII = [2, 2, 2, 2, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 1.5];
/** A truck may fly up to 4 flags; a reader ignores the rest (5.5). */
export const MTM_MAX_FLAGS = 4;
/** What each side of a flag is held to, ft (5.5). */
export const MTM_FLAG_SIZE_RANGE = [0.25, 8];
/** The name that makes a gear change silent. */
export const MTM_NO_SOUND = "none";
/** The game's own engine sounds, which a truck's take the place of (4.4). */
export const MTM_STOCK_ENGINE_SOUNDS = {
    idle: "startidl.wav", run: "m1-2-m2.wav", throttle: "accel3b.wav", secondGear: "2ndgear.wav", thirdGear: "3rdgear.wav",
};
/** The manifest's label of each engine sound. */
export const MTM_ENGINE_SOUND_LABELS = {
    idle: "engineIdleSound", run: "engineRunSound", throttle: "engineThrottleSound",
    secondGear: "engineSecondGearSound", thirdGear: "engineThirdGearSound",
};
/** Whether a file name is a `.TR2`: the extension, not the header, is what makes a truck MTM2.2 (5.2). */
export function isTr2Name(name) {
    return /\.tr2$/i.test(name.trim());
}
/** Whether a manifest label belongs to the part block it is in (6.2). */
export function isPartKey(label) {
    return /^part[A-Z]\w*$/.test(label);
}
export function newPart(modelBaseName) {
    return { modelBaseName, offset: { x: 0, y: 0, z: 0 }, pivot: null, hinge: null, zones: null, lights: [] };
}
/** Apply one key of a block. False for a key this version does not know, which is kept and ignored. */
export function readPartKey(part, label, value) {
    const n = value.split(",").map((v) => Number.parseFloat(v) || 0);
    const vec = () => ({ x: n[0] ?? 0, y: n[1] ?? 0, z: n[2] ?? 0 });
    const whole = (low, high) => [...new Set(value.split(",").map((v) => Number.parseInt(v, 10)).filter((v) => v >= low && v <= high))];
    switch (label) {
        case "partOffset":
            part.offset = vec();
            return true;
        case "partPivot":
            part.pivot = vec();
            return true;
        case "partHinge": {
            // An axis of no length turns nothing: no hinge.
            const axis = vec();
            part.hinge = axis.x || axis.y || axis.z ? { axis, angle: n[3] ?? 0 } : null;
            return true;
        }
        case "partZones": {
            const zones = whole(1, MTM_ZONE_RADII.length);
            part.zones = zones.length ? zones : null;
            return true;
        }
        case "partLights":
            part.lights = whole(0, Number.MAX_SAFE_INTEGER);
            return true;
        default: return false;
    }
}
/** Whether a manifest label belongs to the flag block it is in (5.5). */
export function isFlagKey(label) {
    return /^flag[A-Z]\w*$/.test(label);
}
export function newFlag(textureName) {
    return { textureName, pos: null, pole: { x: 0, y: 1, z: 0 }, length: 3, height: 2, part: null };
}
/** Apply one key of a flag's block. False for a key this version does not know, which is kept and ignored. */
export function readFlagKey(flag, label, value) {
    const n = value.split(",").map((v) => Number.parseFloat(v) || 0);
    const vec = () => ({ x: n[0] ?? 0, y: n[1] ?? 0, z: n[2] ?? 0 });
    const side = (v, fallback) => v ? Math.min(MTM_FLAG_SIZE_RANGE[1], Math.max(MTM_FLAG_SIZE_RANGE[0], v)) : fallback;
    switch (label) {
        case "flagPos":
            flag.pos = vec();
            return true;
        case "flagPole": {
            const { x, y, z } = vec(), length = Math.hypot(x, y, z);
            flag.pole = length ? { x: x / length, y: y / length, z: z / length } : { x: 0, y: 1, z: 0 };
            return true;
        }
        case "flagSize":
            flag.length = side(n[0], 3);
            flag.height = side(n[1], 2);
            return true;
        case "flagPart": {
            const part = Number.parseInt(value, 10);
            flag.part = part >= 0 ? part : null;
            return true;
        }
        default: return false;
    }
}
export function newEngineSounds() {
    return { idle: null, run: null, throttle: null, secondGear: null, thirdGear: null };
}
/** Which engine sound a label names, or null. */
export function engineSoundOf(label) {
    const keys = Object.keys(MTM_ENGINE_SOUND_LABELS);
    return keys.find((key) => MTM_ENGINE_SOUND_LABELS[key] === label) ?? null;
}
/** An engine sound's name as read: `none` is a name only for the gear changes, and leaves a loop stock. */
export function engineSoundName(sound, value) {
    const name = value.trim();
    if (name.toLowerCase() !== MTM_NO_SOUND)
        return name || null;
    return sound === "secondGear" || sound === "thirdGear" ? MTM_NO_SOUND : null;
}
/** A part's pivot in body axes: the one it names, or the middle of its box at its offset. */
export function mtmPartPivot(part, box) {
    if (part.pivot)
        return { ...part.pivot };
    const mid = (axis) => (box.min[axis] + box.max[axis]) / 2 + part.offset[axis];
    return { x: mid("x"), y: mid("y"), z: mid("z") };
}
/**
 * The zones that damage a part, from 1: the ones it lists, or every scrape point within its dent
 * radius of the part's box at its offset (6.4). Empty means nothing can ever take the part off.
 */
export function mtmPartZones(part, box, scrapePoints) {
    if (part.zones)
        return [...part.zones];
    const outside = (value, low, high) => Math.max(low - value, 0, value - high);
    return MTM_ZONE_RADII.flatMap((radius, i) => {
        const point = scrapePoints[i];
        if (!point)
            return [];
        const away = ["x", "y", "z"].map((axis) => outside(point[axis], box.min[axis] + part.offset[axis], box.max[axis] + part.offset[axis]));
        return Math.hypot(...away) <= radius ? [i + 1] : [];
    });
}
/**
 * A point of a part, body axes, once the part hangs from its hinge by `angle` (default: all the way).
 *
 * The turn is the usual rotation matrix on the body axes' own numbers: about +x by a positive angle,
 * +y goes to +z. The body axes are left-handed (x right, y up, z forward), so on the truck this looks
 * clockwise from the axis's tip. It is what makes the specification's example open outwards.
 */
export function mtmHingePoint(point, pivot, hinge, angle = hinge.angle) {
    const length = Math.hypot(hinge.axis.x, hinge.axis.y, hinge.axis.z) || 1;
    const kx = hinge.axis.x / length, ky = hinge.axis.y / length, kz = hinge.axis.z / length;
    const x = point.x - pivot.x, y = point.y - pivot.y, z = point.z - pivot.z;
    const c = Math.cos(angle), s = Math.sin(angle), along = (kx * x + ky * y + kz * z) * (1 - c);
    return {
        x: pivot.x + x * c + (ky * z - kz * y) * s + kx * along,
        y: pivot.y + y * c + (kz * x - kx * z) * s + ky * along,
        z: pivot.z + z * c + (kx * y - ky * x) * s + kz * along,
    };
}
/**
 * The truck and car manifests of an archive, in its own order: `TRUCK/*.TRK`, `TRUCK/*.TR2` and
 * `VEHICLE/*.CAR`. Of a `.TRK` and a `.TR2` with one stem only the `.TR2` is listed: the `.TRK`
 * is there for older readers (5.1).
 */
export function findTruckManifests(archive) {
    const tr2 = new Set(archive.entries.map((e) => e.normalizedName).filter((n) => /^TRUCK\/.*\.TR2$/.test(n)));
    return archive.entries.filter(({ normalizedName: name }) => tr2.has(name) || /^VEHICLE\/.*\.CAR$/.test(name)
        || (/^TRUCK\/.*\.TRK$/.test(name) && !tr2.has(name.replace(/TRK$/, "TR2"))));
}
