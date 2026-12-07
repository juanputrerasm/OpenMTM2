/*
  The frame rate limit (Options, Display, "Frame rate limit"). Pure, so it runs under Node.

  Each frame is given a due time one interval after the last one's due time, not after the
  moment it happened to be drawn. Frames then come evenly spaced at the chosen rate even when
  the clock that asks for them (the display's refresh, or the timer with V-sync off) ticks at a
  rate that does not divide it: 60 on a 75 Hz display draws four refreshes of five. A frame
  that comes later than a whole interval starts the schedule again from itself, so a stall is
  not followed by a burst of catch-up frames.
*/

/** The rates offered, frames a second. */
export const FPS_LIMITS = [24, 30, 45, 60, 75, 90, 120, 144, 240];
/** A tick this close to its due time is taken (ms): the timer and the refresh both jitter. */
const SLACK_MS = 0.75;

/** The interval the settings ask for in ms, or 0 for no limit. */
export function limitIntervalMs(settings) {
  if (!settings?.fpsLimit) return 0;
  const fps = Math.max(10, Math.min(1000, Number(settings.fpsLimitValue) || 60));
  return 1000 / fps;
}

/**
 * A frame's time (ms, performance.now()'s clock): the display's refresh the browser gives the frame (its animation
 * frame's timestamp) when there is one, else `nowMs` (the timer's frames with V-sync off), never before `lastMs`.
 * Not the moment the frame's code starts to run: that moves with whatever ran just before it (a simulation reply's
 * handler, input, a collection), a few milliseconds a frame, while the frames are still shown a whole refresh apart.
 * The race is stepped to this time, so its trucks then moved by uneven amounts between evenly spaced pictures: a
 * small but steady stutter, plainest at 60 Hz, where a sim step is a refresh.
 */
export function frameTime(time, lastMs, nowMs) {
  return Math.max(Number.isFinite(time) && time > 0 ? time : nowMs, lastMs);
}

export function createFrameLimiter() {
  let due = -Infinity;
  return {
    /** Whether a frame asked for at `now` (ms) is drawn under an interval of `intervalMs` (0: always). */
    take(now, intervalMs) {
      if (!(intervalMs > 0)) { due = -Infinity; return true; }
      if (now < due - SLACK_MS) return false;
      due = now - due > intervalMs ? now + intervalMs : due + intervalMs;
      return true;
    },
    /** Milliseconds until the next frame is due (0 when one is due now). */
    wait(now) { return Math.max(0, due - SLACK_MS - now); },
    reset() { due = -Infinity; },
  };
}

/**
 * A frame's time as the FPS counter takes it, ms. Under the frame rate limit (`intervalMs`) a frame timed by the
 * display's refreshes (`refreshMs`, V-sync on) is shown on a refresh, so at a rate the display's does not divide the
 * frames come a whole number of refreshes apart, the one under the interval or the one over it: 60 FPS on a 165 Hz
 * display is 3, 3, 3 and 2 refreshes, 18.18 and 12.12 ms, 16.67 ms on average, and every frame over 17.67 ms read as a
 * slow one. Such a frame reads as the interval. One a refresh or more further off (a missed refresh, a stall) reads as
 * it came, and so does every frame with no limit or no refresh.
 */
export function countedFrameMs(frameMs, intervalMs, refreshMs) {
  if (!(Number.isFinite(refreshMs) && refreshMs > 0) || !(intervalMs > 0)) return frameMs;
  const perFrame = intervalMs / refreshMs;
  const refreshes = Math.round(frameMs / refreshMs);
  // A limit the refresh divides (60 FPS at 60 or 120 Hz): its own number of refreshes only.
  const whole = Math.abs(perFrame - Math.round(perFrame)) < 1e-3;
  const fewest = whole ? Math.round(perFrame) : Math.floor(perFrame), most = whole ? Math.round(perFrame) : Math.ceil(perFrame);
  return refreshes >= Math.max(1, fewest) && refreshes <= most ? intervalMs : frameMs;
}

/** How many of the last animation frames' gaps the refresh is read from, and the longest gap taken as one, ms. */
const REFRESH_GAPS = 31, REFRESH_GAP_MAX_MS = 100;

/**
 * The display's refresh interval, ms, read from the animation frames' timestamps: each frame the browser offers (taken
 * or turned away by the limit), `tick(time)`; `ms` the middle of the last gaps between them, or null before there are
 * enough (or with V-sync off: `reset()`). The browser gives no refresh rate, but it asks for a frame every refresh.
 */
export function createRefreshClock() {
  let last = null;
  const gaps = [];
  return {
    tick(time) {
      if (!(Number.isFinite(time) && time > 0)) return;
      if (last !== null && time > last && time - last <= REFRESH_GAP_MAX_MS) {
        gaps.push(time - last);
        if (gaps.length > REFRESH_GAPS) gaps.shift();
      }
      last = time;
    },
    get ms() {
      if (gaps.length < 5) return null;
      const sorted = [...gaps].sort((a, b) => a - b);
      return sorted[sorted.length >> 1];
    },
    reset() { last = null; gaps.length = 0; },
  };
}
