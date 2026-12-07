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

test("a limited frame on the refreshes either side of the limit's interval counts as the interval", async () => {
  const { countedFrameMs } = await import("../src/render/frame-limit.js");
  const r = 1000 / 165, i = 1000 / 60;
  // 60 FPS on a 165 Hz display: 3, 3, 3 and 2 refreshes, 18.18 and 12.12 ms, every one the interval.
  assert.equal(countedFrameMs(3 * r, i, r), i);
  assert.equal(countedFrameMs(2 * r, i, r), i);
  // A refresh or more further off still shows: a missed refresh (4) or a stall.
  assert.equal(countedFrameMs(4 * r, i, r), 4 * r);
  assert.equal(countedFrameMs(50, i, r), 50);
  // A limit the refresh divides (60 at 120 Hz): its own two refreshes only, a third is a slow frame.
  const r120 = 1000 / 120;
  assert.equal(countedFrameMs(2 * r120, i, r120), i);
  assert.equal(countedFrameMs(3 * r120, i, r120), 3 * r120);
  // No limit, or no refresh (V-sync off, a headset): as the frame came.
  assert.equal(countedFrameMs(3 * r, 0, r), 3 * r);
  assert.equal(countedFrameMs(3 * r, i, null), 3 * r);
});

test("the display's refresh is read from the animation frames' timestamps", async () => {
  const { createRefreshClock } = await import("../src/render/frame-limit.js");
  const clock = createRefreshClock();
  const r = 1000 / 165;
  assert.equal(clock.ms, null, "none before any frame");
  for (let k = 1; k <= 40; k++) clock.tick(1000 + k * r + (k % 2 ? 0.3 : -0.3));
  assert.ok(Math.abs(clock.ms - r) < 0.7, `about a 165 Hz refresh, got ${clock.ms}`);
  // A dropped frame now and then does not move it; a long stall is not a gap.
  clock.tick(1000 + 42 * r); clock.tick(5000);
  assert.ok(Math.abs(clock.ms - r) < 0.7);
  clock.reset();
  assert.equal(clock.ms, null, "V-sync off: no refresh");
});
