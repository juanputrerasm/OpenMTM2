import test from "node:test";
import assert from "node:assert/strict";
import { createFrameLimiter, frameTime, limitIntervalMs } from "../src/render/frame-limit.js";

const drawnOver = (tickMs, intervalMs, seconds = 10) => {
  const limiter = createFrameLimiter();
  let drawn = 0;
  for (let now = 0; now < seconds * 1000; now += tickMs) if (limiter.take(now, intervalMs)) drawn++;
  return drawn / seconds;
};

test("the limit is off unless switched on", () => {
  assert.equal(limitIntervalMs({ fpsLimit: false, fpsLimitValue: 60 }), 0);
  assert.equal(limitIntervalMs({ fpsLimit: true, fpsLimitValue: 60 }), 1000 / 60);
  assert.equal(limitIntervalMs({ fpsLimit: true }), 1000 / 60);
});

test("a fast timer is held to the chosen rate", () => {
  // V-sync off: the timer wakes about every 4 ms.
  assert.ok(Math.abs(drawnOver(4, 1000 / 60) - 60) < 1.5);
  assert.ok(Math.abs(drawnOver(1, 1000 / 90) - 90) < 1.5);
});

test("60 on a 75 Hz display draws 60 frames a second, not 37.5", () => {
  assert.ok(Math.abs(drawnOver(1000 / 75, 1000 / 60) - 60) < 1.5);
});

test("a stall is not followed by a burst of frames", () => {
  const limiter = createFrameLimiter();
  assert.ok(limiter.take(0, 16));
  assert.ok(limiter.take(200, 16));
  assert.equal(limiter.take(204, 16), false);
  assert.ok(limiter.take(216, 16));
});

test("a frame keeps the display's refresh time, not the moment its code ran", () => {
  // At 60 Hz, refreshes 16.67 ms apart while the code starts up to 3 ms late: the race is stepped to the refresh.
  const refresh = [1000, 1016.667, 1033.333, 1050];
  const ran = [1000.4, 1019.6, 1033.5, 1052.9];
  let last = 0;
  const times = refresh.map((t, i) => (last = frameTime(t, last, ran[i])));
  assert.deepEqual(times, refresh);
  // The timer's frames (V-sync off) have no refresh: the moment they run.
  assert.equal(frameTime(null, 1050, 1055.2), 1055.2);
  // Never before the last frame (V-sync switched back on).
  assert.equal(frameTime(1054, 1055.2, 1056), 1055.2);
});
