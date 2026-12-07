/*
  A missed checkpoint held while the truck is still near it (src/game/miss-hold.js, OpenMTM2's own rule,
  docs/MTM2_PHYSICS.md 14.24a): the session acts on a miss only once the truck has left the checkpoint's reach
  without passing it.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { MISS_CLEAR, MISS_REPORTED, missReported, nearCheckpoint, nearNextCheckpoint, updateMissHold } from "../src/game/miss-hold.js";

test("a miss followed by a pass while the truck is near is never reported", () => {
  // The tick the low car's nose is in the detector under the gate: a miss, held.
  let r = updateMissHold(MISS_CLEAR, true, 1, true, 7);
  assert.deepEqual(r, { hold: { checkpoint: 1, segment: 7 }, report: null });
  assert.ok(!missReported(r.hold));
  // The next tick its roof crosses the gate: the rules' state is a pass, the hold clears.
  r = updateMissHold(r.hold, false, 2, true, 7);
  assert.deepEqual(r, { hold: MISS_CLEAR, report: null });
});

test("a real miss stands once the truck leaves the checkpoint, reported from the segment it was missed on", () => {
  let { hold } = updateMissHold(MISS_CLEAR, true, 3, true, 10);
  // Still near: held, whatever segment it has driven on to; the lift goes to the one it missed from.
  let r = updateMissHold(hold, true, 3, true, 11);
  assert.deepEqual(r, { hold: { checkpoint: 3, segment: 10 }, report: null });
  r = updateMissHold(r.hold, true, 3, false, 12);
  assert.deepEqual(r, { hold: MISS_REPORTED, report: 10 });
  assert.ok(missReported(r.hold));
  // Reported once: it stays, with nothing more to act on, until the race state changes.
  hold = r.hold;
  assert.deepEqual(updateMissHold(hold, true, 3, false, 12), { hold: MISS_REPORTED, report: null });
  assert.deepEqual(updateMissHold(hold, true, 3, true, 12), { hold: MISS_REPORTED, report: null });
  assert.deepEqual(updateMissHold(hold, false, 4, true, 12), { hold: MISS_CLEAR, report: null });
});

test("a miss the rules report away from the checkpoint (a split slot's) stands at once", () => {
  assert.deepEqual(updateMissHold(MISS_CLEAR, true, 0, false, 4), { hold: MISS_REPORTED, report: 4 });
});

test("near is the race rules' sphere pretest: |pos - detector| < (detector radius + truck radius) * 2", () => {
  // Detector radius 134 ft, truck radius 10 ft: reach (134 + 10) * 2 = 288 ft.
  assert.ok(nearCheckpoint([287, 0, 0], [0, 0, 0], 134, 10));
  assert.ok(!nearCheckpoint([288, 0, 0], [0, 0, 0], 134, 10));
  const det = (x) => ({ detector: { pos: [x, 0, 0], radius: 10 } });
  const rt = { checkpoint: 0, s: { pos: [0, 0, 0] } };
  assert.ok(nearNextCheckpoint({ checkpoints: [det(39)] }, rt, 10));
  assert.ok(!nearNextCheckpoint({ checkpoints: [det(41)] }, rt, 10));
  // A split slot: near any copy.
  assert.ok(nearNextCheckpoint({ checkpoints: [{ ...det(500), split: 1, copies: [det(500), det(30)] }] }, rt, 10));
  assert.ok(!nearNextCheckpoint({ checkpoints: [] }, rt, 10), "no next checkpoint (finished): not near");
});
