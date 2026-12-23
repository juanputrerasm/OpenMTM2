/*
  A steering wheel and pedals (game/input/wheel.js): each control found by moving it, and the wheel driving as the
  analog joystick through the gamepad's input.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { WheelCapture, mergeWheel, wheelPad, wheelReadings, wheelSample } from "../src/game/input/wheel.js";
import { choosePad, createGamepadInput, useWheel } from "../src/game/input/gamepad.js";

const device = (id, axes, pressed = []) => ({
  id, connected: true, mapping: "", axes, buttons: Array.from({ length: 20 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});
const feed = (capture, frames) => frames.map((pads) => capture.feed(wheelReadings(pads))).find(Boolean) ?? null;
const WHEEL = {
  on: true, turn: 50, deadZone: 0,
  steer: { device: "Wheel", axis: 0, rest: 0, full: 1 }, throttle: { device: "Pedals", axis: 1, rest: -1, full: 1 }, brake: { device: "Pedals", axis: 2, rest: 1, full: -1 },
};

test("steering is the axis turned, whichever way it counts, and never a pedal at its rest", () => {
  const frames = [0, 0.1, 0.2, 0.3, 0.45].map((v) => [device("Wheel", [-v, 1, -1])]);
  assert.deepEqual(feed(new WheelCapture("steer"), frames), { device: "Wheel", axis: 0, rest: 0, full: -1 });
  // A pedal's first word, from the browser's 0 to its rest at -1, is no turn of the wheel.
  assert.equal(feed(new WheelCapture("steer"), [[device("Wheel", [0, 0])], [device("Wheel", [0, -1])], [device("Wheel", [0, -0.95])]]), null);
});

test("a pedal is the axis pressed and let go, with the end it rests at", () => {
  const press = (values) => feed(new WheelCapture("throttle"), values.map((v) => [device("Wheel", [0.05]), device("Pedals", [0, v])]));
  assert.deepEqual(press([1, 0.4, -0.9, 0.2, 1]), { device: "Pedals", axis: 1, rest: 1, full: -0.9 });
  assert.deepEqual(press([0, -0.98, 0, 1, 0, -1]), { device: "Pedals", axis: 1, rest: -1, full: 1 }, "not reported until it moves");
  assert.deepEqual(press([0, -0.1, -0.6, -1, -0.5, 0]), { device: "Pedals", axis: 1, rest: 0, full: -1 }, "one axis for both pedals");
  assert.equal(press([1, 0.4, -0.9]), null, "still down");
});

test("the wheel drives through the gamepad's input, the pedals from their own device", () => {
  const moved = new Set();
  const sample = (steer, throttle, brake) => wheelSample(WHEEL, wheelReadings([device("Wheel", [steer]), device("Pedals", [0, throttle, brake])]), moved);
  // Nothing said yet: an unmoved axis reads 0, and the pedals are up.
  assert.deepEqual(sample(0, 0, 0), { steer: 0, throttle: 0, brake: 0, deadZone: 0 });
  assert.deepEqual(sample(0.25, 1, 1), { steer: 0.5, throttle: 1, brake: 0, deadZone: 0 });
  assert.deepEqual(sample(-0.8, -1, -1), { steer: -1, throttle: 0, brake: 1, deadZone: 0 });
  // Once it has moved, 0 is half way.
  assert.ok(sample(0, 0, 1).throttle > 0.4);
  const pads = [device("Wheel", [0.25], [5]), device("Pedals", [0, 1, 1])];
  const nav = { getGamepads: () => pads };
  useWheel(() => WHEEL);
  try {
    const s = createGamepadInput(nav, () => "stick", undefined, () => 0.12).sample();
    assert.deepEqual([s.x, s.y, s.deadZone, s.shiftUp], [0.5, -1, 0, true]);
    // It works the menus by its buttons only.
    assert.deepEqual(choosePad(pads).axes, [0, 0, 0, 0]);
    // Unplugged, or off, the gamepad is used as before.
    assert.equal(choosePad([pads[1]]), pads[1]);
  } finally {
    useWheel(null);
  }
  assert.equal(choosePad(pads), pads[0]);
  assert.equal(wheelPad({ ...WHEEL, on: false }, pads), null);
});

test("saved settings come back whole, a broken control as none", () => {
  assert.deepEqual(mergeWheel(null), { on: false, turn: 100, deadZone: 0, steer: null, throttle: null, brake: null });
  const m = mergeWheel({ on: true, turn: 5, deadZone: 90, steer: { device: "W", axis: 0, rest: 1, full: 1 }, brake: WHEEL.brake });
  assert.deepEqual(m, { on: true, turn: 10, deadZone: 25, steer: null, throttle: null, brake: WHEEL.brake });
});
