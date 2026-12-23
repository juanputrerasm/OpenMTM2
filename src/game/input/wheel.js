/*
  A steering wheel and its pedals as the game's analog joystick (OpenMetalCrush input/wheel.rs is the same rules).

  Every make numbers its axes its own way, and the pedals may be a USB device of their own, so nothing is guessed: Options
  (Keys, Gamepad, Steering wheel) asks for each control in turn and keeps which device's axis it is, where it rests and
  where it ends (`WheelCapture`). The wheel's buttons are bound as a gamepad's are (pad-bindings.js).

  `settings.wheel`: `{ on, turn, deadZone, steer, throttle, brake }`. `turn` is the percent of the wheel's own turn each
  way that reaches full lock; `deadZone` percent of its turn; the three controls `{ device, axis, rest, full }` or null.

  A reading is `{ device, axis, value }`: an axis of the browser's Gamepad by its index, a button's value (a pedal some
  drivers report as a trigger) by `BUTTON_AXIS` plus its index.
*/
import { msg } from "../strings.js";

export const WHEEL_DEFAULTS = Object.freeze({ on: false, turn: 100, deadZone: 0, steer: null, throttle: null, brake: null });
/** The controls Options sets, in order, with what the player is asked to do. */
export const WHEEL_CONTROLS = Object.freeze([
  Object.freeze({ id: "steer", label: msg("Steering"), ask: msg("Turn the wheel to the right, about half way...") }),
  Object.freeze({ id: "throttle", label: msg("Accelerate"), ask: msg("Press the accelerator pedal all the way, then let it go...") }),
  Object.freeze({ id: "brake", label: msg("Brake"), ask: msg("Press the brake pedal all the way, then let it go...") }),
]);
const BUTTON_AXIS = 100;
/** The share of a pedal's travel at each end that counts as let go and as fully down: worn pedals reach neither end. */
const PEDAL_REST = 0.03, PEDAL_FULL = 0.95;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const number = (v, fallback) => (Number.isFinite(v) ? v : fallback);

/** A saved control, or null when it is not one. */
function control(c) {
  if (!c || typeof c.device !== "string" || ![c.axis, c.rest, c.full].every(Number.isFinite) || c.rest === c.full) return null;
  return { device: c.device, axis: c.axis, rest: c.rest, full: c.full };
}

/** The wheel's settings, whole and in range. */
export function mergeWheel(saved) {
  return {
    on: saved?.on === true, turn: clamp(number(saved?.turn, 100), 10, 100), deadZone: clamp(number(saved?.deadZone, 0), 0, 25),
    steer: control(saved?.steer), throttle: control(saved?.throttle), brake: control(saved?.brake),
  };
}

/** Every axis and button value of the connected pads. */
export function wheelReadings(pads) {
  const out = [];
  for (const pad of pads ?? []) {
    if (!pad?.connected) continue;
    pad.axes.forEach((value, axis) => out.push({ device: pad.id, axis, value }));
    pad.buttons.forEach((b, i) => out.push({ device: pad.id, axis: BUTTON_AXIS + i, value: b?.value ?? 0 }));
  }
  return out;
}

const keyOf = (r) => `${r.axis}:${r.device}`;
const share = (c, value) => (value - c.rest) / (c.full - c.rest);

/** The steering, -1 (left) to 1, for a reading of its axis. */
export const wheelSteer = (wheel, value) => clamp(share(wheel.steer, value) / (wheel.turn / 100), -1, 1);
/** A pedal, 0 (let go) to 1, for a reading of its axis. */
export const wheelPedal = (c, value) => clamp((share(c, value) - PEDAL_REST) / (PEDAL_FULL - PEDAL_REST), 0, 1);

/**
 * What the wheel gives now, `{ steer, throttle, brake, deadZone }`, or null when it is off, has no steering set or is not
 * connected. A browser reports 0 for an axis that has not moved yet, which is half way down for most pedals: until an
 * axis in `moved` (kept from call to call) has said anything else, it is at rest.
 */
export function wheelSample(wheel, readings, moved = new Set()) {
  if (!wheel.on || !wheel.steer) return null;
  const read = (c) => {
    const r = c && readings.find((x) => x.axis === c.axis && x.device === c.device);
    if (!r) return null;
    if (r.value !== 0) moved.add(keyOf(r));
    return moved.has(keyOf(r)) ? r.value : c.rest;
  };
  const steer = read(wheel.steer);
  if (steer === null) return null;
  const pedal = (c) => { const v = read(c); return v === null ? 0 : wheelPedal(c, v); };
  return { steer: wheelSteer(wheel, steer), throttle: pedal(wheel.throttle), brake: pedal(wheel.brake), deadZone: wheel.deadZone / 100 };
}

/**
 * The wheel as a gamepad for the rest of the game: its device's buttons, no sticks (a wheel off its centre must not walk
 * the menus) and `wheel`, what drives. Null as `wheelSample`.
 */
export function wheelPad(wheel, pads, moved) {
  const sample = wheelSample(wheel, wheelReadings(pads), moved);
  if (!sample) return null;
  const device = [...pads].find((p) => p?.connected && p.id === wheel.steer.device);
  const pedals = new Set([wheel.steer, wheel.throttle, wheel.brake].filter((c) => c?.device === device.id).map((c) => c.axis));
  return {
    id: device.id, connected: true, mapping: "standard", axes: [0, 0, 0, 0], wheel: sample,
    buttons: device.buttons.map((b, i) => (pedals.has(BUTTON_AXIS + i) ? { pressed: false, value: 0 } : b)),
    vibrationActuator: device.vibrationActuator,
  };
}

/** Options' wait for one control: `feed` each frame's readings until it gives the control. */
export class WheelCapture {
  #id; #seen = new Map();
  constructor(id) { this.#id = id; }
  feed(readings) {
    for (const r of readings) {
      const key = keyOf(r), v = r.value;
      let s = this.#seen.get(key);
      if (!s) { this.#seen.set(key, { first: v, min: v, max: v }); continue; }
      // An axis reports 0 until it first moves: where it jumps to is where it was.
      if (s.first === 0 && s.min === 0 && s.max === 0 && Math.abs(v) > 0.2) { s.first = s.min = s.max = v; continue; }
      s.min = Math.min(s.min, v);
      s.max = Math.max(s.max, v);
      if (this.#id === "steer") {
        // A wheel is centred on 0; a pedal at rest at either end has not moved.
        if (r.axis < BUTTON_AXIS && Math.abs(v) > 0.4 && Math.abs(v - s.first) > 0.2) return { device: r.device, axis: r.axis, rest: 0, full: Math.sign(v) };
        continue;
      }
      // A pedal: down more than half its axis, and back where it started.
      const travel = s.max - s.min;
      if (travel > 0.5 && Math.abs(v - s.first) <= 0.15 * travel) {
        return { device: r.device, axis: r.axis, rest: v, full: s.max - s.first > s.first - s.min ? s.max : s.min };
      }
    }
    return null;
  }
}
