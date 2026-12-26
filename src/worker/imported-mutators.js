/*
  Imported mutators in the simulation worker (docs/EXTENSIONS.md, "Imported extensions"): their scripts started for a
  race, and the wheel hook that puts them in a truck's step (OpenPhotex `WheelHook`). They run in the order given, each
  on what the one before it left. One that fails is off for the rest of the race, and the race goes on.
*/
import { msg } from "../game/strings.js";
import { AFTER_DRIVE, BEFORE_DRIVE, SLOT as B, startScript } from "./script-host.js";

/** Start `list` (game/extensions/mutators.js `mutatorsFor`, each with its `source`). One that cannot start is left out, and said. */
export async function startMutators(list, { seed = (Math.random() * 0xffffffff) >>> 0 } = {}) {
  const messages = [], running = [], rules = {};
  for (const { name, affects, source, settings, rules: own } of list) {
    try {
      if (source) running.push({ name, affects, script: await startScript(source, { seed, settings }) });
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

  return {
    /** The MTM physics numbers they change, the later one's where two change the same. */
    rules,
    /** What to tell the player since the last call: messages for the page's `t`. */
    takeMessages: () => messages.splice(0),
    /**
     * The hook for one truck, or null when no script is for it. `kind()` is "player", "computers" or null (a truck
     * another machine drives), and `truck` has `params`, and `handbrake` while its driver holds that key.
     */
    hookFor(truck, kind) {
      if (!running.length) return null;
      const mine = (mutator) => { const now = kind(); return now !== null && (mutator.affects === "all" || mutator.affects === now); };
      const { params } = truck;
      const fill = (b, w) => {
        b[B.WHEEL] = w.wheel; b[B.ON_GROUND] = w.onGround ? 1 : 0; b[B.DT] = w.dt; b[B.SPEED] = w.speed; b[B.FORWARD_SPEED] = w.forwardSpeed; b[B.ROAD_SPEED] = w.roadSpeed;
        b[B.GEAR_RATIO] = w.gearRatio; b[B.THROTTLE] = w.throttle; b[B.RPM] = w.rpm; b[B.PREVIOUS_SPIN] = w.previousSpin;
        b[B.TIRE_RADIUS] = params.tireRadiusFt; b[B.TRANSFER_RATIO] = params.transferRatio; b[B.MANUAL_GEARS] = params.autoShift ? 0 : 1; b[B.HANDBRAKE] = truck.handbrake ? 1 : 0;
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
