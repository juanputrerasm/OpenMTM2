import test from "node:test";
import assert from "node:assert/strict";
import { drawAlpha, drawnTime, DRAW_STALE_MS } from "../src/game/draw-time.js";

const STEP = 1 / 60, FRAME = 1000 / 60;

test("an answer for the frame before is drawn as it came", () => {
  assert.equal(drawAlpha(0.4, 1000, STEP, 1000), 0.4);
  // Never back before the answer's own time.
  assert.equal(drawAlpha(0.4, 1000, STEP, 990), 0.4);
});

test("a late answer is carried on to the frame's time, one step at most", () => {
  // At 60 Hz the answer asked for two frames back: drawn a whole step on, not again where it was.
  assert.ok(Math.abs(drawAlpha(0.4, 1000, STEP, 1000 + FRAME) - 1.4) < 1e-9);
  // At 165 Hz, one frame late is a share of a step.
  assert.ok(Math.abs(drawAlpha(0.2, 1000, STEP, 1000 + 1000 / 165) - (0.2 + 60 / 165)) < 1e-9);
  // Two frames late at 60 Hz: still one step on.
  assert.ok(Math.abs(drawAlpha(0.4, 1000, STEP, 1000 + 2 * FRAME) - 1.4) < 1e-9);
});

test("a held answer (a pause, a hidden page) and an answer without its time are drawn as they came", () => {
  assert.equal(drawAlpha(0.4, 1000, STEP, 1000 + DRAW_STALE_MS + 1), 0.4);
  assert.equal(drawAlpha(0.4, undefined, STEP, 2000), 0.4);
  assert.equal(drawAlpha(0.4, 1000, undefined, 1010), 0.4);
});

test("the drawn time runs from the previous pose through the current one and is capped one step ahead", () => {
  assert.equal(drawnTime(10, 1, STEP), 10);
  assert.ok(Math.abs(drawnTime(10, 0, STEP) - (10 - STEP)) < 1e-12);
  assert.ok(Math.abs(drawnTime(10, 1.5, STEP) - (10 + 0.5 * STEP)) < 1e-12);
  assert.ok(Math.abs(drawnTime(10, 5, STEP) - (10 + STEP)) < 1e-12);
});

test("frames drawn at 60 Hz with one answer in five late move the trucks evenly", () => {
  // The simulation's time as the frames draw it: a frame k asks for time k, and its answer is drawn at frame k + 1,
  // or at k + 2 when late (no new question while one is out). Each frame draws the time of the frame before.
  let latest = null, out = null, drawnAt = 0;
  const drawn = [];
  for (let k = 0; k < 40; k++) {
    const now = k * FRAME;
    if (out && (out.late ? k >= out.k + 2 : k >= out.k + 1)) { latest = out; out = null; }
    const drawMs = drawnAt;
    drawnAt = now;
    if (latest) {
      // An answer for time t: its steps end at a multiple of a step, alpha the share past the last.
      const steps = Math.floor(latest.tMs / (STEP * 1000) + 1e-9), alpha = latest.tMs / (STEP * 1000) - steps;
      drawn.push((steps - 1 + drawAlpha(alpha, latest.tMs, STEP, drawMs)) * STEP * 1000);
    }
    if (!out) out = { k, tMs: now, late: k % 5 === 3 };
  }
  const gaps = drawn.slice(3).map((t, i) => t - drawn[i + 2]);
  for (const g of gaps) assert.ok(Math.abs(g - FRAME) < 1e-6, `uneven: ${gaps.map((x) => x.toFixed(2)).join(" ")}`);
});
