/*
  Destructible trucks (MTM2.2's TRUCK\<name>.TR2; docs/DESTRUCTIBLE_TRUCKS.md): when a truck's parts hang from their
  hinges and come off, and the loose part that is thrown. The specification leaves the rule to each engine
  (openmtm2.github.io, proposals/destructible-trucks-tr2.md, 6.5) and suggests this one, which OpenMetalCrush follows
  too. It is a sight only: nothing here changes how a truck drives, its hit points or whether it is wrecked.

  - With hit points (Combat, Deathmatch, Wheels damage): every part of every truck has the same pool, worn by the hits
    that count on its zones as the wheel at that corner is worn (`wear`, called by those modes' own damage). It hangs
    once a third of its pool is gone and comes off on the next counted hit to one of its zones once the pool is empty.
  - With crash damage alone (`contact`, the hull's contacts): it hangs once one of its zones is at level 2, and comes off
    on a hit to one of its zones that was hurt before it, one of the two at level 3 and the other at 2 or more. A contact
    lasts many steps; it is one hit until the point has been clear for `hitGapS`.
  - The parts are fibreglass: a dent bends them wider and deeper than the frame, and folds them (`crushVertices`).

  Runs in the simulation worker, one for the session. Each truck's parts are judged by the machine that drives it; the
  others are told which are off (`adopt`).
*/
import * as S from "../vendor/openphotex/sim/mtm2/index.js";
import { createLooseCap } from "./loose-cap.js";

export const TRUCK_PARTS = Object.freeze({
  /** A part's pool, whatever the race's toughness; the share of it one hit takes at most; it hangs at this share. */
  pool: 120, capShare: 0.4, hangAt: 0.65,
  /** Crash damage alone: the level of a zone that lets a part hang; the zone's level before a hit and the hit's own that together take it off. */
  hangLevel: 2, offLevels: 5, hitGapS: 0.25,
  /**
   * A dent on a part, against the body's own: how many times as far it reaches and as deep it goes, how much of that is
   * folded any way, and the most a place on the part is moved from where it was built, feet: a hit at level 3's, a lighter one's less by its level.
   */
  crush: Object.freeze({ reach: 2.5, depth: 2, fold: 0.5, mostFt: 2.5 }),
  /** A loose part: its mass (slugs), the least and most speed it is thrown at (ft/s), its lamps' last seconds. */
  slugs: 1, kickFtS: Object.freeze([5, 15]), lampsS: 3,
  /** The least a loose part's box measures on an axis, feet, as a level box's (worker/sim-worker.js `MIN_BOX_FT`). */
  leastBoxFt: 0.5,
});

const bit = (mask, k) => (mask & (1 << k)) !== 0;

/** A part's hinge turn as a row-major matrix on the body axes (OpenPhotex truck/tr2.js `mtmHingePoint`). */
export function hingeMatrix({ axis, angle }) {
  const length = Math.hypot(axis[0], axis[1], axis[2]) || 1;
  const [x, y, z] = axis.map((v) => v / length), c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [
    c + x * x * t, x * y * t - z * s, x * z * t + y * s,
    y * x * t + z * s, c + y * y * t, y * z * t - x * s,
    z * x * t - y * s, z * y * t + x * s, c + z * z * t,
  ];
}
const times = (a, b) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((k) => a[r * 3] * b[k] + a[r * 3 + 1] * b[3 + k] + a[r * 3 + 2] * b[6 + k]));

/**
 * The parts of a race's trucks. `trucks` are the worker's (`{ state, remote }`); `specs[i]` truck i's parts as built
 * (worker/truck-build.js `destructible`: `{ box: { min, max }, pivot, hinge, zones }`, body axes) or null; `now()` the
 * seconds; `cap` the loose objects' shared cap; `enabled` whether crash damage is on.
 */
export function createTruckParts({ trucks, specs, now, cap = createLooseCap(), random = Math.random, enabled = true }, T = TRUCK_PARTS) {
  let on = enabled, nextId = 1, hitPoints = false;
  const loose = [];
  const state = trucks.map((_, i) => (specs[i]?.length ? {
    parts: specs[i], pools: specs[i].map(() => T.pool), off: 0, hanging: 0,
    // Crash damage alone: the zones' levels, when each was last touched and its level as that hit began.
    code: 0, touchedAt: new Array(13).fill(-Infinity), levelBefore: new Array(13).fill(0),
  } : null));

  /** Throw part `k` of truck `i`, struck on `zone`: its box at its pivot, turned as it hung, with the truck's motion there and a push away. */
  function throwPart(i, k, zone, hung) {
    const s = trucks[i].state, { box, pivot, hinge } = state[i].parts[k], m = s.matrix;
    const world = (v) => [0, 1, 2].map((r) => m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2]);
    const at = world(pivot), size = [0, 1, 2].map((a) => Math.max(T.leastBoxFt, box.max[a] - box.min[a]));
    const angles = S.matrixToEuler(hung && hinge ? times(m, hingeMatrix(hinge)) : m, [0, 0, 0]);
    const object = S.createBox([0, 1, 2].map((a) => s.pos[a] + at[a]), size, T.slugs, angles);
    // The body's velocity at the pivot (its own and the turn's, w x r with w the rates about x, y and z), and a push
    // away from the truck, against the way the struck zone is dented.
    const w = [s.rates[1], s.rates[2], s.rates[0]], push = S.zoneDent(zone).direction, length = Math.hypot(...push) || 1;
    const kick = (T.kickFtS[0] + random() * (T.kickFtS[1] - T.kickFtS[0])) / length;
    const v = world([
      s.bvel[0] + w[1] * pivot[2] - w[2] * pivot[1] - push[0] * kick,
      s.bvel[1] + w[2] * pivot[0] - w[0] * pivot[2] - push[1] * kick,
      s.bvel[2] + w[0] * pivot[1] - w[1] * pivot[0] - push[2] * kick,
    ]);
    for (let a = 0; a < 3; a++) object.vel[a] = v[a];
    S.worldToBody(object.matrix, v, object.bvel);
    object.rates.set([0, 1, 2].map((a) => s.rates[a] + (random() - 0.5) * 4));
    // Drawn by the page from this session's view, not as one of the level's boxes.
    object.extensionOwned = true;
    cap.add(loose, { id: nextId++, truck: i, part: k, box: object, since: now() });
  }

  /** Part `k` of truck `i` comes off, struck on `zone`. */
  function takeOff(i, k, zone) {
    const t = state[i], hung = bit(t.hanging, k);
    t.off |= 1 << k;
    t.hanging &= ~(1 << k);
    t.pools[k] = 0;
    throwPart(i, k, zone, hung);
  }
  const hang = (t, k) => { if (t.parts[k].hinge) t.hanging |= 1 << k; };

  /** Truck `i`'s parts back on and whole. Returns whether any was off or hanging. */
  function restore(i) {
    const t = state[i];
    if (!t) return false;
    const missing = (t.off | t.hanging) !== 0;
    t.pools.fill(T.pool);
    t.off = t.hanging = t.code = 0;
    t.levelBefore.fill(0);
    return missing;
  }

  return {
    /** Whether any truck of the race has parts. */
    any: state.some(Boolean),
    loose,
    boxes: () => loose.map((l) => l.box),
    /** Whether truck `i` has a part off or hanging: something for a repair. */
    missing: (i) => !!state[i] && (state[i].off | state[i].hanging) !== 0,
    /** A mode with hit points runs (Combat's damage, Loose Wheels): it wears the parts by `wear`, and `contact` leaves them. */
    useHitPoints() { hitPoints = true; },
    /**
     * With hit points: a hit that counts on truck `i`. `amounts[z - 1]` is what the hit takes from a wheel at zone z's
     * corner; a part loses the most of its zones'. `takes` false (a landing, a roll) wears it and never takes it off.
     */
    wear(i, amounts, { takes = true } = {}) {
      const t = state[i];
      if (!on || !t) return;
      t.parts.forEach((part, k) => {
        if (bit(t.off, k)) return;
        let zone = 0, amount = 0;
        for (const z of part.zones) if ((amounts[z - 1] ?? 0) > amount) { zone = z; amount = amounts[z - 1]; }
        if (!zone) return;
        const before = t.pools[k];
        t.pools[k] = Math.max(0, before - Math.min(amount, T.pool * T.capShare));
        if (before <= 0 && takes) takeOff(i, k, zone);
        else if (t.pools[k] <= T.pool * T.hangAt) hang(t, k);
      });
    },
    /** With crash damage alone: one step of truck `i`'s hull contacts, `depths` by hull point, at the impact force `force`. */
    contact(i, depths, force) {
      const t = state[i];
      if (!on || hitPoints || !t) return;
      const time = now();
      for (let zone = 1; zone <= S.DAMAGE_ZONES; zone++) {
        if (!(depths[zone - 1] >= -0.25)) continue;
        if (time - t.touchedAt[zone] > T.hitGapS) t.levelBefore[zone] = S.zoneLevel(t.code, zone);
        t.touchedAt[zone] = time;
        const hit = S.recordZoneHit(t.code, zone, force);
        t.code = hit.code;
        const level = S.zoneLevel(t.code, zone);
        if (level < T.hangLevel) continue;
        t.parts.forEach((part, k) => {
          if (bit(t.off, k) || !part.zones.includes(zone)) return;
          if (hit.level >= T.hangLevel && hit.level + t.levelBefore[zone] >= T.offLevels) takeOff(i, k, zone);
          else hang(t, k);
        });
      }
    },
    restore,
    /** The Crash Damage key: off puts every truck's parts back and keeps them on. */
    setEnabled(value) {
      on = !!value;
      if (!on) state.forEach((_, i) => restore(i));
    },
    /** A loaded race: truck `i`'s damage code as it was saved, its parts hanging by it (which were off is not saved). */
    seed(i, code) {
      const t = state[i];
      if (!on || !t) return;
      t.code = code >>> 0;
      t.parts.forEach((part, k) => { if (part.zones.some((z) => S.zoneLevel(t.code, z) >= T.hangLevel)) hang(t, k); });
    },
    /** Another machine's truck `i` as it judged it: its parts off and hanging, a part newly off thrown here too. */
    adopt(i, { off = 0, hanging = 0 } = {}) {
      const t = state[i];
      if (!on || !t) return;
      t.parts.forEach((part, k) => { if (bit(off, k) && !bit(t.off, k)) takeOff(i, k, part.zones[0] ?? 0); });
      const known = (1 << t.parts.length) - 1;
      t.off = off & known;
      t.hanging = hanging & known & ~t.off;
      t.parts.forEach((_, k) => { if (!bit(t.off, k) && t.pools[k] <= 0) t.pools[k] = T.pool; });
    },
    /** For the page: each truck's `{ off, hanging }` masks (null without parts), and the loose parts with their age in seconds. */
    view: () => ({
      trucks: state.map((t) => t && { off: t.off, hanging: t.hanging }),
      loose: loose.map((l) => ({ id: l.id, truck: l.truck, part: l.part, pos: [...l.box.pos], matrix: Array.from(l.box.matrix), age: now() - l.since })),
    }),
  };
}

/** A number in [0, 1) from a place and a dent, the same wherever that place is met: a part stays welded across its meshes. */
function scatter(x, y, z, seed) {
  let h = seed | 0;
  for (const v of [x, y, z]) h = Math.imul(h ^ Math.round(v * 1e3), 0x9e3779b1) ^ (h >>> 15);
  h = Math.imul(h ^ (h >>> 13), 0x85ebca6b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * One dent on a part: the vertices of `positions` (x, y, z in feet, flat, in place) within the crush's reach of `center`
 * are pushed along `push` by up to its depth times `amountFt`, less the farther they are, and folded any way by a share
 * of it. A dent at `level` takes none farther than its share of `mostFt` from its place in `original`, so light scrapes
 * never add up to a wreck. `radiusFt` and `amountFt` are the body's own dent;
 * `seed` tells one dent from another. Returns how many moved.
 */
export function crushVertices(positions, original, center, push, radiusFt, amountFt, level, seed, { reach, depth, fold, mostFt } = TRUCK_PARTS.crush) {
  const limit = (radiusFt * reach) ** 2, most = mostFt * Math.min(1, Math.max(1, level) / 3);
  let moved = 0;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const at = [positions[i], positions[i + 1], positions[i + 2]];
    const away = (at[0] - center[0]) ** 2 + (at[1] - center[1]) ** 2 + (at[2] - center[2]) ** 2;
    if (!(away < limit)) continue;
    // By the place as built, which the copies of a corner share whatever the dents before.
    const built = [original[i], original[i + 1], original[i + 2]], r = (n) => scatter(...built, seed + n * 7919);
    const amount = amountFt * depth * (1 - away / limit) * (0.6 + 0.8 * r(0));
    const off = [0, 1, 2].map((a) => at[a] + (push[a] + (r(a + 1) * 2 - 1) * fold) * amount - built[a]);
    const far = Math.hypot(...off), room = Math.max(most, Math.hypot(...at.map((v, a) => v - built[a]))), keep = far > room ? room / far : 1;
    for (let a = 0; a < 3; a++) positions[i + a] = built[a] + off[a] * keep;
    moved++;
  }
  return moved;
}

/** The mask changes a replay needs to be drawn: whether two views' truck states differ. */
export const samePartsState = (a, b) => (a?.off ?? 0) === (b?.off ?? 0) && (a?.hanging ?? 0) === (b?.hanging ?? 0);
