/*
  Whether the water shows, for the picture it mirrors (game/water-watch.js, render/water-mirror.js).
*/
import test from "node:test";
import assert from "node:assert/strict";
import { HIDDEN_FRAMES, createWaterWatch } from "../src/game/water-watch.js";

const at = (x) => [x, 0, 0, 0, 0, -1];

test("the water is not mirrored once two answers running say that none of it shows, and is again after one that says some does", () => {
  const watch = createWaterWatch();
  assert.equal(HIDDEN_FRAMES, 2);
  assert.equal(watch.hidden(at(0)), false);
  watch.answer(watch.frame, false);
  assert.equal(watch.hidden(at(2)), false);
  watch.answer(watch.frame, false);
  assert.equal(watch.hidden(at(4)), true);
  watch.answer(watch.frame, true);
  assert.equal(watch.hidden(at(6)), false);
});

test("another camera, or water that comes back into view, is mirrored at once, whatever an older answer says", () => {
  const watch = createWaterWatch();
  const hide = (x) => { watch.hidden(at(x)); watch.answer(watch.frame, false); watch.answer(watch.frame, false); };
  hide(0);
  assert.equal(watch.hidden(at(1)), true);
  const before = watch.frame;
  assert.equal(watch.hidden(at(500)), false, "a jump along the track");
  watch.answer(before, false); watch.answer(before, false);
  assert.equal(watch.hidden(at(500)), false, "the answers are about the camera before");
  hide(500);
  assert.equal(watch.hidden([500, 0, 0, 0, 0, 1]), false, "a look back");
  hide(500);
  assert.equal(watch.hidden(null), false, "none in view");
  assert.equal(watch.hidden(at(500)), false, "in view again");
});
