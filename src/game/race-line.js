/*
  Community Patch 3's racing line as Community Patch 4 beta 0.54 hotfix 4 draws it (docs/CP4_EXE_ANALYSIS.md 21.5;
  CP3_EXE_ANALYSIS.md 7), as points (render/race-line.js draws them). Pure.
*/
export const RACE_LINE_PIECE_FT = 24, RACE_LINE_MAX_PIECES = 128, RACE_LINE_LIFT_FT = 0.35, RACE_LINE_REACH_FT = 900;
/** The game keeps at most this many points (two a straight). */
export const RACE_LINE_MAX_POINTS = 512;

/**
 * Line-segment pairs (game feet): a line from each straight's start to its end and on to the next straight's start,
 * the last back to the first, each cut into `1 + trunc(length / 24)` pieces (at most 128), every end 0.35 ft over the
 * height found there. `height(x, z, c)` gives it, `c` the course's own height at that point; it is asked for every
 * sample in order twice round the course, the first time to settle its state (CP4's cached heights), so it may keep
 * one (game/surface-models.js `createLineHeights`). Without a `c` in the course, `c` is 0.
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
  const sampleAll = () => lines.map(({ a, b, pieces }) => {
    const out = [];
    for (let k = 0; k <= pieces; k++) {
      const t = k / pieces;
      const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, c = (a[1] ?? 0) + ((b[1] ?? 0) - (a[1] ?? 0)) * t;
      out.push([x, height(x, z, c) + RACE_LINE_LIFT_FT, z]);
    }
    return out;
  });
  sampleAll();
  const out = [];
  for (const samples of sampleAll()) for (let k = 0; k + 1 < samples.length; k++) out.push(samples[k], samples[k + 1]);
  return out;
}
