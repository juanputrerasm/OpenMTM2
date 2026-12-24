// A 4x4 Evolution vehicle's engine counters (game/evo-engine.js): the port's own figures, for show only.
import test from "node:test";
import assert from "node:assert/strict";
import { INDUCTION, createEvoEngine, evoEngineFigures, inductionOf, stepEvoEngine } from "../src/game/evo-engine.js";

const engine = (induction) => ({ redline: 5600, torqueTable: [190, 200, 210, 220, 220, 250, 245, 245, 240, 220, 200, 180, 150], induction });
const run = (induction, input, seconds, state = createEvoEngine()) => {
  for (let i = 0; i < seconds * 60; i++) stepEvoEngine(state, engine(induction), input, 1 / 60);
  return state;
};
const FLAT_OUT = { rpm: 5000, throttle: 1, speed: 60 }, IDLE = { rpm: 800, throttle: 0, speed: 0 };

test("the intake is the .TRK's, or the part's that 4x42.exe knows", () => {
  assert.equal(inductionOf(0), INDUCTION.natural);
  assert.equal(inductionOf(2), INDUCTION.supercharger);
  assert.equal(inductionOf(0, ["RingGearSet", "TurboCharger"]), INDUCTION.turbo);
  assert.equal(inductionOf(1, ["Supercharger"]), INDUCTION.supercharger);
  assert.equal(inductionOf(undefined, ["RaceEcu"]), INDUCTION.natural);
});

test("boost: a vacuum off the throttle, none without a blower, each blower's own with it; a turbo lags", () => {
  assert.ok(Math.abs(run(INDUCTION.natural, IDLE, 3).boost + 20) < 0.1);
  assert.ok(Math.abs(run(INDUCTION.natural, FLAT_OUT, 3).boost) < 0.1);
  assert.ok(Math.abs(run(INDUCTION.supercharger, FLAT_OUT, 3).boost - (8 * 5000) / 5600) < 0.1);
  assert.ok(Math.abs(run(INDUCTION.turbo, FLAT_OUT, 5).boost - 14) < 0.1);
  assert.ok(run(INDUCTION.turbo, FLAT_OUT, 0.3).boost < 8);
  assert.ok(run(INDUCTION.turbo, { rpm: 1500, throttle: 1 }, 5).boost < 0.1);
});

test("oil follows the engine's speed, water the load, and fuel only goes down, slowly", () => {
  const idle = run(0, IDLE, 5), hard = run(0, FLAT_OUT, 300);
  assert.ok(idle.oilPsi > 20 && idle.oilPsi < 35 && hard.oilPsi > 50 && hard.oilPsi <= 60, `${idle.oilPsi} ${hard.oilPsi}`);
  assert.ok(hard.waterF > 200 && hard.waterF < 225, `${hard.waterF}`);
  assert.ok(hard.fuel < 0.96 && hard.fuel > 0.9, `${hard.fuel}`);
  assert.ok(run(0, { rpm: 0 }, 5).oilPsi === 0);
  const before = { ...hard };
  assert.deepEqual(stepEvoEngine(hard, engine(0), IDLE, 0), before, "a paused race");
});

test("the figures in both sets of units", () => {
  const state = { oilPsi: 42.4, waterF: 212, fuel: 0.876, boost: -19.6 };
  assert.deepEqual(evoEngineFigures(state), { oil: "42 psi", water: "212 F", fuel: "88%", boost: "-20 inHg" });
  assert.deepEqual(evoEngineFigures({ ...state, boost: 13.8 }, "kph"), { oil: "2.9 bar", water: "100 C", fuel: "88%", boost: "1.0 bar" });
  assert.equal(evoEngineFigures({ ...state, boost: -0.2 }).boost, "0 psi");
});
