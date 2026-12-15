import { test } from "node:test";
import assert from "node:assert/strict";
import { boxTopUnder } from "../src/worker/sim-worker.js";

test("evo trains: a box's top under a point is found going down from the limit (FM109's bridge deck)", () => {
  // FM109's deck: 25 x 3.8 x 699.5 ft, its top at 508 ft.
  const deck = { pos: [2976, 506.1, 3634.2], half: [12.5, 1.9, 349.75], matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  assert.ok(Math.abs(boxTopUnder(deck, 2976, 3700, 512) - 508) < 1e-9);
  // Over the limit (the train under the deck), or off its side: none.
  assert.equal(boxTopUnder(deck, 2976, 3700, 450), null);
  assert.equal(boxTopUnder(deck, 3000, 3700, 512), null);
  // A ramp rolled a little: its top under the point is lower toward its low side.
  const c = Math.cos(0.1), s = Math.sin(0.1);
  const ramp = { pos: [0, 0, 0], half: [10, 1, 10], matrix: [c, -s, 0, s, c, 0, 0, 0, 1] };
  assert.ok(boxTopUnder(ramp, -5, 0, 20) < boxTopUnder(ramp, 5, 0, 20));
});
