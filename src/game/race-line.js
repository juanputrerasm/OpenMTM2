/*
  Community Patch 3's racing line as Community Patch 4 beta 0.54 hotfix 4 draws it (docs/CP4_EXE_ANALYSIS.md 21.5;
  CP3_EXE_ANALYSIS.md 7), as points (render/race-line.js draws them). Pure.
*/
import { FOOTING } from "./line-ground.js";

export const RACE_LINE_PIECE_FT = 24, RACE_LINE_MAX_PIECES = 128, RACE_LINE_LIFT_FT = 0.35, RACE_LINE_REACH_FT = 900;
/** The game keeps at most this many points (two a straight). */
export const RACE_LINE_MAX_POINTS = 512;

/**
 * CP4 beta 0.56: the line went from the deck at sample `from` to the one at the last sample without coming down
 * between. What lies more than 1 ft under both is a gap: the line goes straight across it.
 */
function bridgeGap(samples, from) {
  const to = samples.length - 1, a = samples[from][1], b = samples[to][1], under = Math.min(a, b) - 1;
  for (let i = from + 1; i < to; i++) if (samples[i][1] < under) samples[i][1] = a + ((b - a) * (i - from)) / (to - from);
}

/**
 * Line-segment pairs (game feet): a line from each straight's start to its end and on to the next straight's start,
 * the last back to the first, each cut into `1 + trunc(length / 24)` pieces (at most 128), every end 0.35 ft over the
 * height found there. `height(x, z, c)` gives it, `c` the course's own height at that point; it is asked for every
 * sample in order twice round the course, the first time to settle its state (CP4's cached heights), so it may keep
 * one (game/surface-models.js `createLineHeights`). It is given the feet from the line's sample before too (0 at a
 * line's start), and where it has a `footing()` the gaps between two decks are bridged. Without a `c` in the course, `c` is 0.
 */
export function raceLinePoints(straights, height) {
  const pts = [];
  for (const s of straights ?? []) {
    // The course's straights: entries of type 1 (course-shape.js `courseSegments` reads them the same way).
    if (!s?.startFt || !s?.endFt || (s.ctype !== undefined && s.ctype !== 1)) continue;
    if (pts.length + 2 > RACE_LINE_MAX_POINTS) break;
    pts.push(s.startFt, s.endFt);
  }
  if (pts.length < 2) return [];
  const lines = pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    return { a, b, pieces: Math.min(RACE_LINE_MAX_PIECES, 1 + Math.trunc(length / RACE_LINE_PIECE_FT)) };
  });
  const sampleAll = () => {
    // Every sample of the course in order, and the last one on a box or a ramp since the line was on the terrain.
    const all = [];
    let deck = -1;
    const out = lines.map(({ a, b, pieces }) => {
      const samples = [], dist = Math.hypot(b[0] - a[0], b[2] - a[2]) / pieces;
      for (let k = 0; k <= pieces; k++) {
        const t = k / pieces;
        const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, c = (a[1] ?? 0) + ((b[1] ?? 0) - (a[1] ?? 0)) * t;
        const p = [x, height(x, z, c, k ? dist : 0), z];
        samples.push(p); all.push(p);
        const footing = height.footing?.() ?? null;
        if (footing === FOOTING.terrain) deck = -1;
        else if (footing === FOOTING.box) {
          if (deck >= 0) bridgeGap(all, deck);
          deck = all.length - 1;
        }
      }
      return samples;
    });
    for (const p of all) p[1] += RACE_LINE_LIFT_FT;
    return out;
  };
  sampleAll();
  const out = [];
  for (const samples of sampleAll()) for (let k = 0; k + 1 < samples.length; k++) out.push(samples[k], samples[k + 1]);
  return out;
}
