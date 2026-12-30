/*
  Imported mutators in the simulation worker (docs/EXTENSIONS.md, "Imported extensions"): their scripts started for a
  race, the hooks that put them in a truck's step (OpenPhotex `WheelHook`, `DrivelineHook`), what they do when two trucks
  meet (`TruckContactHook`) and what they show and sound. They run in the order
  given, each on what the one before it left; a truck has one driveline, the first's. One that fails is off for the rest
  of the race, and the race goes on.
*/
import { msg } from "../game/strings.js";
import { AFTER_DRIVE, BEFORE_DRIVE, CONTACT, DRIVELINE, EFFECTS, HUD, SETUP_TRUCK, SLOT as B, startScript } from "./script-host.js";

/** The most forward gears a truck may be given, and the weights it may have, lb. */
const GEARS_MOST = 10, WEIGHT_LB = [1000, 60000];
const between = (v, low, high) => Math.max(low, Math.min(high, v));
const G_FT_S2 = 32.174;
/** How far a sound's volume and rate may go. */
const VOLUME_MOST = 2, RATE = [0.05, 8];
/** What a truck weighs against another, lb: a 4x4 Evolution vehicle its own weight, whatever physics it drives on. */
function weightOf({ params: p, evoSpec }) {
  return evoSpec ? evoSpec.dryWeightLb + evoSpec.fuelWeightLb + evoSpec.axleWeightLb.reduce((sum, v) => sum + v, 0) : p.massSlug * G_FT_S2;
}
const speedOf = ({ bvel: v }) => Math.hypot(v[0], v[1], v[2]);
/** The front axle's share of a truck's weight. */
const frontWeight = ({ hubs, cgOffset }) => (hubs[0][2] === hubs[2][2] ? 0.5 : (cgOffset[2] - hubs[2][2]) / (hubs[0][2] - hubs[2][2]));

/**
 * What a script is told of a 4x4 Evolution vehicle under its own physics (`truck.evo`): `file` its .TRK's figures, `p`
 * those it drives on, the Garage's settings in them, and `ownSprings` whether the Garage leaves the springs alone.
 */
export function evoFigures(file, p, ownSprings) {
  const s = p.evo.spec;
  return {
    game: s.game, power: s.ratedHp ?? null, torque: s.torqueTable.map((v) => v * p.evo.torqueModifier), redline: s.redline,
    upshiftRpm: s.upshiftRpm, downshiftRpm: s.dnshiftRpm, gears: s.gearRatios.slice(3, 3 + Math.max(1, s.maxGear - 3)), reverse: s.gearRatios[1] ?? 0,
    finalDrive: s.finalDrive * s.axleRatio, lowRange: s.xfrLowRatio, driveType: s.driveType, torqueShare: s.torquePct, diffType: s.slipDiffType, diffBias: s.axleBias,
    brakeForce: s.maxBrakePct, brakeFront: 1 - p.evo.brakeBalance, axleWeight: p.axleWeightLb, frontWeight: frontWeight(p), springs: ownSprings ? file.springRate : null,
  };
}
/** MTM2's own last forward gear. */
const THIRD = 6;

/** Start `list` (game/extensions/mutators.js `mutatorsFor`, each with its `source`). One that cannot start is left out, and said. */
export async function startMutators(list, { seed = (Math.random() * 0xffffffff) >>> 0 } = {}) {
  const messages = [], running = [], rules = {};
  for (const { id, name, affects, source, settings, trucks, files, words = {}, sounds = [], rules: own } of list) {
    try {
      if (source) running.push({ id, name, affects, sounds, words, script: await startScript(source, { seed, settings, trucks, files, sounds }) });
      Object.assign(rules, own);
    } catch (error) {
      messages.push([msg("<<1>> could not start: <<2>>"), name, error.message]);
    }
  }

  /** Off for the rest of the race. */
  function drop(mutator, reason) {
    running.splice(running.indexOf(mutator), 1);
    messages.push([msg("<<1>> was turned off for this race: <<2>>"), mutator.name, reason]);
  }
  const isFor = (mutator, now) => now !== null && (mutator.affects === "all" || mutator.affects === now);
  /** What every function is told of the truck. */
  const known = (b, truck, index) => {
    b[B.TRUCK] = index; b[B.VEHICLE] = truck.vehicle ?? 0; b[B.ACTION] = truck.action ? 1 : 0; b[B.TIRE_RADIUS] = truck.params.tireRadiusFt;
    b[B.TRANSFER_RATIO] = truck.params.transferRatio; b[B.MANUAL_GEARS] = truck.params.autoShift ? 0 : 1; b[B.HANDBRAKE] = truck.handbrake ? 1 : 0;
  };

  /** Where a wheel's numbers begin in the block. */
  const wheelAt = (i) => B.WHEELS + i * B.WHEEL_SIZE;

  /** The truck as it stands after the steps of a picture, for `effects` and `hud`. */
  const seen = (b, truck, index, dt) => {
    const s = truck.state, c = s.controls, hull = truck.params.scrapePoints;
    known(b, truck, index);
    b[B.DT] = dt; b[B.SPEED] = speedOf(s); b[B.FORWARD_SPEED] = s.bvel[2]; b[B.THROTTLE] = c.throttle;
    b[B.BRAKE_FRONT] = c.brakeFront; b[B.BRAKE_REAR] = c.brakeRear; b[B.GEAR] = c.gear; b[B.ENGINE_RPM] = s.rpm;
    b[B.HIT] = Math.max(truck.snd?.collide ?? 0, truck.snd?.impact ?? 0); b[B.CARRIED] = s.heliTimer > 0 || truck.flight ? 1 : 0;
    const reach = (k) => hull.map((p) => p[k]);
    b[B.HULL_BACK] = Math.min(...reach(2)); b[B.HULL_FRONT] = Math.max(...reach(2)); b[B.HULL_SIDE] = Math.max(...reach(0).map(Math.abs));
    b[B.HULL_TOP] = Math.max(...reach(1)); b[B.HULL_BOTTOM] = Math.min(...reach(1));
    s.tires.forEach((w, i) => b.set([w.onGround ? 1 : 0, w.grip, 0, w.onGround ? Math.abs(w.lateral ?? 0) : 0, 1, 0, w.hub[0], w.hub[2], w.spin], wheelAt(i)));
  };

  return {
    /** Whether any of them has something to show or to sound. */
    hasEffects: () => running.some(({ script }) => script.has(EFFECTS)),
    /**
     * What the scripts show and sound since the last call, `dt` seconds ago: for each truck null, or `{ engine, loops, shots,
     * puffs }`, `engine` the volume of the game's own engine, `loops` and `shots` lists of `[sound, volume, rate]` by the
     * names the page asks the asset worker for, and `puffs` numbers, 15 each (script-host.js `SLOT.PUFFS`), in the truck's
     * axes. `kindOf(truck, index)` is `hookFor`'s `kind`.
     */
    effects(trucks, kindOf, dt) {
      return trucks.map((truck, index) => {
        const kind = running.length ? kindOf(truck, index) : null;
        let out = null;
        for (const mutator of [...running]) {
          const { script } = mutator;
          if (!script.has(EFFECTS) || !isFor(mutator, kind)) continue;
          seen(script.block(), truck, index, dt);
          const problem = script.call(EFFECTS);
          if (problem !== null) { drop(mutator, problem); continue; }
          const got = script.block();
          out ??= { engine: 1, loops: [], shots: [], puffs: [] };
          out.engine *= between(got[B.ENGINE_VOLUME], 0, VOLUME_MOST);
          mutator.sounds.forEach((name, i) => {
            const at = B.SOUNDS + i * B.SOUND_SIZE;
            for (const [list, k] of [[out.loops, at], [out.shots, at + 2]]) if (got[k] > 0) list.push([`EXT:${mutator.id}:${name}`, Math.min(VOLUME_MOST, got[k]), between(got[k + 1], ...RATE)]);
          });
          for (let n = 0; n < Math.min(got[B.PUFF_COUNT], B.PUFFS_MOST); n++) for (let k = 0; k < 15; k++) out.puffs.push(got[B.PUFFS + n * B.PUFF_SIZE + k]);
        }
        return out;
      });
    },
    /** Whether any of them draws on the player's screen. */
    hasHud: () => running.some(({ script }) => script.has(HUD)),
    /**
     * What the scripts draw on the screen for the player's truck, for render/extension-hud.js: `{ from, color, opacity, shape }`
     * each, `from` the side and level of the screen it is measured from, 0 to 2, on a screen 480 high, the texts in the
     * player's language. `kind` and `dt` as `effects`'.
     */
    hud(truck, index, kind, dt) {
      const out = [];
      for (const mutator of [...running]) {
        const { script } = mutator;
        if (!script.has(HUD) || !isFor(mutator, kind)) continue;
        seen(script.block(), truck, index, dt);
        const problem = script.call(HUD);
        if (problem !== null) { drop(mutator, problem); continue; }
        const b = script.block(), count = between(b[B.SHAPE_COUNT], 0, B.SHAPES_MOST);
        for (let i = 0; i < count; i++) {
          const q = b.subarray(B.SHAPES + i * B.SHAPE_SIZE, B.SHAPES + (i + 1) * B.SHAPE_SIZE), at = [q[3], q[4]];
          let shape;
          if (q[0] === 0) shape = { rect: at, size: [q[5], q[6]] };
          else if (q[0] === 1) shape = { line: at, to: [q[5], q[6]], width: q[7] };
          else if (q[0] === 2) shape = { circle: at, radius: q[5], width: q[7] };
          else {
            const text = String.fromCharCode(...b.subarray(B.LETTERS + q[13], B.LETTERS + Math.min(q[13] + q[14], B.LETTERS_MOST)));
            shape = { text: Object.hasOwn(mutator.words, text) ? mutator.words[text] : text, at, size: q[7], align: q[12] };
          }
          out.push({ from: [q[1], q[2]], color: [q[8], q[9], q[10]].map((v) => between(v, 0, 1)), opacity: between(q[11], 0, 1), shape });
        }
      }
      return out;
    },
    /**
     * What two trucks do when they meet, for OpenPhotex `contactTrucks`: `{ masses, hook }`, or null for the game's own
     * crash. `a` and `b` are `[truck, index, kind]`, the kind now.
     */
    contactFor(a, b, dt) {
      const [[one, i, kindA], [two, j, kindB]] = [a, b];
      const takes = (mutator) => mutator.script.has(CONTACT) && (isFor(mutator, kindA) || isFor(mutator, kindB));
      if (!running.some(takes)) return null;
      const speeds = [speedOf(one.state), speedOf(two.state)];
      return {
        masses: [weightOf(one) / G_FT_S2, weightOf(two) / G_FT_S2],
        hook(c) {
          for (const mutator of running.filter(takes)) {
            const { script } = mutator, m = script.block();
            known(m, one, i);
            m[B.DT] = dt; m[B.SPEED] = speeds[0];
            m[B.OTHER] = j; m[B.OTHER_VEHICLE] = two.vehicle ?? 0; m[B.OTHER_SPEED] = speeds[1]; m[B.OTHER_ACTION] = two.action ? 1 : 0;
            m[B.KIND] = c.kind; m[B.CLOSING] = c.closing; m[B.DEPTH] = c.depth;
            m[B.BOUNCE] = c.bounce; m[B.STRENGTH] = c.strength; m[B.PUSH] = c.push; m[B.WEIGHT_A] = c.masses[0] * G_FT_S2; m[B.WEIGHT_B] = c.masses[1] * G_FT_S2;
            const problem = script.call(CONTACT);
            if (problem !== null) { drop(mutator, problem); continue; }
            const got = script.block();
            c.bounce = between(got[B.BOUNCE], 0, 1); c.strength = between(got[B.STRENGTH], 0, 1); c.push = between(got[B.PUSH], 0, 1);
            c.masses = [B.WEIGHT_A, B.WEIGHT_B].map((k) => between(got[k], ...WEIGHT_LB) / G_FT_S2);
          }
        },
      };
    },
    /** The MTM physics numbers they change, the later one's where two change the same. */
    rules,
    /** What to tell the player since the last call: messages for the page's `t`. */
    takeMessages: () => messages.splice(0),
    /**
     * What the scripts change of a truck before the race (`setupTruck`): its weight, with the springs and dampers in
     * proportion, factors on both, and how many forward gears it has. `kind` as `hookFor`'s, now.
     * `evo` is `evoFigures`', for a 4x4 Evolution vehicle under its own physics: it keeps its gears, and its weight stays
     * as high over the wheels as its springs hold it.
     */
    setupTruck(truck, index, kind, evo = null) {
      const { params: p } = truck;
      for (const mutator of [...running]) {
        const { script } = mutator;
        if (!isFor(mutator, kind)) continue;
        const unknown = script.vehicle(index, { springs: p.spring, dampers: p.damper, evo });
        if (unknown !== null) { drop(mutator, unknown); continue; }
        if (!script.has(SETUP_TRUCK)) continue;
        const b = script.block();
        known(b, truck, index);
        b[B.WEIGHT_LB] = p.weightLb; b[B.SPRING_SCALE] = b[B.DAMPER_SCALE] = b[B.SPRING_SCALE_REAR] = b[B.DAMPER_SCALE_REAR] = 1; b[B.GEARS] = truck.state.forwardGears ?? 3;
        const problem = script.call(SETUP_TRUCK);
        if (problem !== null) { drop(mutator, problem); continue; }
        const got = script.block(), share = between(got[B.WEIGHT_LB], ...WEIGHT_LB) / p.weightLb;
        const factors = (...places) => places.map((k) => share * between(got[k], 0.1, 10));
        const springs = factors(B.SPRING_SCALE, B.SPRING_SCALE_REAR), dampers = factors(B.DAMPER_SCALE, B.DAMPER_SCALE_REAR), before = p.spring[0] * share;
        if (share !== 1) {
          for (const key of ["bodyWeightLb", "axleWeightLb", "weightLb", "massSlug"]) p[key] *= share;
          p.inertia = p.inertia.map((v) => v * share);
        }
        p.spring = p.spring.map((v, i) => v * springs[i]);
        p.damper = p.damper.map((v, i) => v * dampers[i]);
        if (evo) {
          // 4x4 Evolution puts the centre of gravity over the wheels by how far the front springs give (OpenPhotex `createEvoParams`).
          const give = (k) => Math.min(p.weightLb * frontWeight(p) * 0.5 / k, p.bumpTravelFt?.[0] ?? Infinity);
          if (springs[0] !== share) p.cgOffset = [p.cgOffset[0], p.cgOffset[1] + give(p.spring[0]) - give(before), p.cgOffset[2]];
          continue;
        }
        const gears = between(Math.round(got[B.GEARS]), 1, GEARS_MOST);
        if (gears !== (truck.state.forwardGears ?? 3)) truck.state.forwardGears = gears;
      }
    },
    /** A truck's driveline now (OpenPhotex `DrivelineHook`), or null for the game's own. `kind` as `hookFor`'s. */
    drivelineFor(truck, index, kind) {
      const own = {
        drive(t) {
          const mutator = own.mutator, { script } = mutator, b = script.block();
          known(b, truck, index);
          b[B.DT] = t.dt; b[B.SPEED] = t.speed; b[B.FORWARD_SPEED] = t.forwardSpeed; b[B.THROTTLE] = t.throttle;
          b[B.BRAKE_FRONT] = t.brakeFront; b[B.BRAKE_REAR] = t.brakeRear; b[B.SHIFT_REQUEST] = t.shiftRequest; b[B.AUTO_OVERRIDE] = t.autoOverride ? 1 : 0;
          b[B.WEIGHT_LB] = t.weightLb; b[B.MASS_SLUG] = t.massSlug; b[B.YAW_INERTIA] = t.yawInertia; b[B.GEAR] = t.gear; b[B.ENGINE_RPM] = t.rpm; b[B.TRANSFER] = t.transfer;
          t.wheels.forEach((w, i) => b.set([w.onGround ? 1 : 0, w.grip, w.roadSpeed, w.sideSpeed, w.steerCos, w.steerSin, w.hubX, w.hubZ, w.spin], wheelAt(i)));
          const problem = script.call(DRIVELINE);
          // The step in hand is then one of coasting; the game's own driveline takes the next.
          if (problem !== null) { drop(mutator, problem); return; }
          const got = script.block();
          t.gear = between(Math.round(got[B.GEAR]), 1, 3 + (truck.state.forwardGears ?? 3));
          t.rpm = Math.max(0, got[B.ENGINE_RPM]); t.pitchMoment = got[B.PITCH_MOMENT]; t.driving = got[B.DRIVING] !== 0; t.transfer = got[B.TRANSFER];
          t.wheels.forEach((w, i) => {
            const at = wheelAt(i);
            w.spin = got[at + 8];
            if (w.onGround) { w.force = got[at + 9]; w.sideForce = got[at + 10]; }
          });
        },
      };
      return () => {
        const now = running.length ? kind() : null;
        own.mutator = running.find((mutator) => mutator.script.has(DRIVELINE) && isFor(mutator, now)) ?? null;
        if (own.mutator) return own;
        // Back on the game's gearbox, which has three gears, or a 4x4 Evolution vehicle's own.
        const c = truck.state.controls, top = (truck.state.evo && truck.params.evo?.spec.maxGear) || THIRD;
        if (c.gear > top) c.gear = top;
        return null;
      };
    },
    /**
     * The hook for one truck, or null when no script is for it. `kind()` is "player", "computers" or null (a truck
     * another machine drives), and `truck` has `params`, and
     * `handbrake` and `action` while its driver holds those keys. `index` is its place among the race's trucks.
     */
    hookFor(truck, index, kind) {
      if (!running.some(({ script }) => script.has(BEFORE_DRIVE) || script.has(AFTER_DRIVE))) return null;
      const mine = (mutator) => isFor(mutator, kind());
      const fill = (b, w) => {
        b[B.WHEEL] = w.wheel; b[B.ON_GROUND] = w.onGround ? 1 : 0; b[B.DT] = w.dt; b[B.SPEED] = w.speed; b[B.FORWARD_SPEED] = w.forwardSpeed; b[B.ROAD_SPEED] = w.roadSpeed;
        b[B.GEAR_RATIO] = w.gearRatio; b[B.THROTTLE] = w.throttle; b[B.RPM] = w.rpm; b[B.PREVIOUS_SPIN] = w.previousSpin;
        known(b, truck, index);
        b[B.BRAKE] = w.brake; b[B.TORQUE_RPM] = w.torqueRpm; b[B.TORQUE_SCALE] = w.torqueScale;
      };
      return {
        beforeDrive(w) {
          for (const mutator of [...running]) {
            const { script } = mutator;
            if (!script.has(BEFORE_DRIVE) || !mine(mutator)) continue;
            fill(script.block(), w);
            const problem = script.call(BEFORE_DRIVE);
            if (problem !== null) { drop(mutator, problem); continue; }
            const b = script.block();
            w.brake = b[B.BRAKE]; w.torqueRpm = b[B.TORQUE_RPM]; w.torqueScale = b[B.TORQUE_SCALE];
          }
        },
        afterDrive(w, f) {
          for (const mutator of [...running]) {
            const { script } = mutator;
            if (!script.has(AFTER_DRIVE) || !mine(mutator)) continue;
            const b = script.block();
            fill(b, w);
            b[B.DRIVE] = f.drive; b[B.DRAG] = f.drag; b[B.LIMIT] = f.limit; b[B.FORCE] = f.force; b[B.SPIN] = f.spin; b[B.GRIP_SCALE] = f.gripScale;
            const problem = script.call(AFTER_DRIVE);
            if (problem !== null) { drop(mutator, problem); continue; }
            const after = script.block();
            f.force = after[B.FORCE]; f.spin = after[B.SPIN]; f.gripScale = after[B.GRIP_SCALE];
          }
        },
      };
    },
  };
}
