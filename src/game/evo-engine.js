/*
  The engine counters of a 4x4 Evolution vehicle: oil pressure, water temperature, fuel and boost, over the drive mode
  on the race screen (Options, Advanced, EVO: "Evo engine counters").

  Neither Evolution game works any of them out (docs/EVO2_EXE_ANALYSIS.md 6.8): a .TRK's `eng.fuel_consum` and
  `fuel.weight` are 0 in all 271 stock files, and `eng.aspiration` with the two parts that set it only says that there is a
  blower. So what moves the figures here is the port's own, made to read as a real truck's gauges do from what the race
  knows (the engine's speed, the throttle, the road speed, the vehicle's own torque curve and redline). Nothing in it
  reaches the simulation: a truck never overheats, runs dry or gains power by it.

  Pure: race.js steps it once a frame for the player's vehicle.
*/
import { evoTorqueAt } from "../vendor/openphotex/sim/evo/driveline.js";

/** The vehicle's intake: the .TRK's `eng.aspiration`, or the part fitted (4x42.exe 0x5eaa40 +0x680). */
export const INDUCTION = Object.freeze({ natural: 0, turbo: 1, supercharger: 2 });

/** The port's figures. */
export const EVO_ENGINE = Object.freeze({
  /** Intake vacuum with the throttle shut, inHg, and the most each blower gives, psi. */
  vacuumInHg: 20, turboPsi: 14, superPsi: 8,
  /** A turbo gives nothing under this share of the redline and all it has from the next; its lag, and the others', s. */
  turboFrom: 0.3, turboFull: 0.65, turboLag: 0.6, intakeLag: 0.12,
  /** Oil: psi at rest, the pump's gain up to half the redline, and what each degree over 180 F takes off. */
  oilIdle: 15, oilGain: 45, oilHotLoss: 0.15, oilLag: 0.4,
  /** Water, F: at the start, the thermostat's, the rise at full load, the share of it that 60 mph of air takes, lag s. */
  waterStart: 160, waterOpen: 185, waterLoad: 40, waterAir: 0.4, waterLag: 35,
  /** Fuel: the tank, gallons, pounds a horsepower an hour, pounds a gallon, and the idle's burn as horsepower. */
  tankGal: 20, bsfc: 0.5, lbPerGal: 6.1, idleHp: 8,
});

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** A `.TRK`'s intake with its parts' (`codes`): the game's two codes alone set it, the later one winning. */
export function inductionOf(aspiration, codes = []) {
  let out = aspiration === 1 || aspiration === 2 ? aspiration : INDUCTION.natural;
  for (const code of codes) {
    const c = String(code).trim().toLowerCase();
    if (c === "supercharger") out = INDUCTION.supercharger;
    else if (c === "turbocharger") out = INDUCTION.turbo;
  }
  return out;
}

/** The counters at the start of a race. `boost` is inHg under 0 (vacuum) and psi over it, as a boost gauge is marked. */
export const createEvoEngine = () => ({ oilPsi: 0, waterF: EVO_ENGINE.waterStart, fuel: 1, boost: 0 });

/**
 * One frame of `dt` seconds, in place. `engine` is `{ redline, torqueTable, induction }` (worker/foreign-truck-build.js),
 * `speed` feet a second.
 */
export function stepEvoEngine(state, engine, { rpm = 0, throttle = 0, speed = 0 }, dt) {
  if (!(dt > 0)) return state;
  const E = EVO_ENGINE, turn = clamp(rpm / (engine.redline || 5600), 0, 1.2), gas = clamp(throttle, 0, 1);
  const ease = (from, to, lag) => from + (to - from) * (1 - Math.exp(-dt / lag));
  const turbo = engine.induction === INDUCTION.turbo;
  const blown = turbo ? E.turboPsi * clamp((turn - E.turboFrom) / (E.turboFull - E.turboFrom), 0, 1)
    : engine.induction === INDUCTION.supercharger ? E.superPsi * Math.min(1, turn) : 0;
  const boost = gas * blown - (1 - gas) * E.vacuumInHg;
  // Off the throttle the pressure goes at once, a turbo's valve too.
  state.boost = ease(state.boost, boost, turbo && boost > state.boost && boost > 0 ? E.turboLag : E.intakeLag);
  state.waterF = ease(state.waterF, E.waterOpen + E.waterLoad * gas * Math.min(1, turn) * (1 - E.waterAir * clamp(Math.abs(speed) / 88, 0, 1)), E.waterLag);
  const oil = rpm > 0 ? E.oilIdle + E.oilGain * Math.min(1, turn * 2) - E.oilHotLoss * Math.max(0, state.waterF - 180) : 0;
  state.oilPsi = ease(state.oilPsi, Math.max(0, oil), E.oilLag);
  const hp = rpm > 0 ? E.idleHp + (gas * Math.max(0, evoTorqueAt(engine.torqueTable, rpm)) * rpm) / 5252 : 0;
  state.fuel = Math.max(0, state.fuel - (hp * E.bsfc * dt) / (3600 * E.lbPerGal * E.tankGal));
  return state;
}

/** Whole numbers, without a "-0". */
const whole = (v) => String(Math.round(v) || 0);
const tenth = (v) => (Math.round(v * 10) / 10 || 0).toFixed(1);

/**
 * The four figures as text, `{ oil, water, fuel, boost }`: psi and Fahrenheit, or bar and Celsius where the speed is in
 * kph. The boost under 0 is a vacuum: inches of mercury, or bar.
 */
export function evoEngineFigures(state, units = "mph") {
  const metric = units === "kph", vacuum = state.boost < 0;
  return {
    oil: metric ? `${tenth(state.oilPsi * 0.0689476)} bar` : `${whole(state.oilPsi)} psi`,
    water: metric ? `${whole(((state.waterF - 32) * 5) / 9)} C` : `${whole(state.waterF)} F`,
    fuel: `${whole(state.fuel * 100)}%`,
    boost: metric ? `${tenth(state.boost * (vacuum ? 0.0338639 : 0.0689476))} bar` : `${whole(state.boost)} ${vacuum && Math.round(state.boost) ? "inHg" : "psi"}`,
  };
}
