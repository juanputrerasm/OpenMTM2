/*
  Community Patch 4 beta 0.55's modern ramps in the session (docs/CP4_EXE_ANALYSIS.md 25.2; its author provided no
  source code): the level's `modernRamp` values reach the truck, under every MTM2 physics model, and a ramp without
  them flies as before.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { createSession } from "../src/worker/sim-worker.js";
import { bodyToWorld } from "../src/vendor/openphotex/sim/mtm2/index.js";

/** The truck's highest speed upward after it has gone up a 64 ft long, 16 ft high ramp at 60 ft/s. */
function launch(rules, cp4SubstepsOffline, modernRamp) {
  const s = createSession({
    heights: new Uint8Array(65536).fill(50).buffer, clr: new Uint8Array(131072).buffer, textureValues: new Uint8Array(256).buffer,
    boxes: [], ramps: [{ positionFt: [1000, 100, 1100], theta: 0, phi: 0, psi: 0, sizeFt: [64, 40, 16], mass: 0, modernRamp, bounds: null }],
    waterLevelFt: 0, weather: 0, difficulty: 1, rules, cp4SubstepsOffline,
    trucks: [{ truck: {}, start: { pos: [1000, 106, 1000], heading: 0 }, autopilot: false }], race: null,
  });
  const st = s.trucks[0].state;
  let frame = 0;
  for (let i = 0; i < 60; i++) s.advance(++frame / 30, null);
  st.bvel[2] = 60;
  let top = 0;
  for (let i = 0; i < 90; i++) {
    s.advance(++frame / 30, null);
    if (st.tires.every((t) => !(t.compression > 0))) top = Math.max(top, bodyToWorld(st.matrix, st.bvel, [0, 0, 0])[1]);
  }
  return top;
}

for (const [rules, substeps] of [["cp4", false], ["cp4", true], ["mtm2", false], ["openmtm2", false]]) {
  test(`a modern ramp's values launch the truck (${rules}${substeps ? ", 10 ms substeps" : ""})`, () => {
    const plain = launch(rules, substeps, undefined), high = launch(rules, substeps, [100, 150, 100]);
    assert.ok(plain > 1, `the truck jumps (${plain})`);
    assert.ok(high > plain + 3, `${high} against ${plain}`);
  });
}
