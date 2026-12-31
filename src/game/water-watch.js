/*
  Whether any of the water has shown lately, for the picture it mirrors (render/water-mirror.js).

  The mirrored world is a second picture of the whole track. Where the water lies ahead but behind a hill or a wall, for
  most of a lap on many tracks, no one sees that picture. The graphics card counts the water as it is drawn, and while
  none of it has shown for HIDDEN_FRAMES answers running the mirror is not drawn. The water itself always is, so it is
  asked about every frame; it shows without its mirror for the frame or two between its first pixel and the answer.

  OpenMetalCrush has the same (crates/omc-render/src/occlusion.rs `WaterWatch`). Pure, so it runs under Node.
*/

/** How many answers running none of the water must have shown (render/occlusion.js has the same for what stands). */
export const HIDDEN_FRAMES = 2;
/** How far the eye goes in a frame, feet, and the least its way before and now agree (their cosine), before it is another camera's. */
const CUT_FT = 60, CUT_COS = 0.9;

export function createWaterWatch() {
  let runs = 0, frame = 0, since = 0, last = null;
  return {
    /** The frame an answer is asked in. */
    get frame() { return frame; },
    /**
     * Before the frame's pictures: `camera` the eye and its way, `[x, y, z, wx, wy, wz]`, where the water may be in view,
     * else null. Whether none of it shows, so its mirror need not be drawn. A cut to another camera starts the watching
     * afresh, and so does water that comes back into view: what is not known to be hidden is mirrored.
     */
    hidden(camera) {
      frame++;
      const same = !!camera && !!last && Math.hypot(camera[0] - last[0], camera[1] - last[1], camera[2] - last[2]) < CUT_FT
        && camera[3] * last[3] + camera[4] * last[4] + camera[5] * last[5] > CUT_COS;
      last = camera;
      if (!same) { runs = 0; since = frame; }
      return !!camera && runs >= HIDDEN_FRAMES;
    },
    /** The answer for frame `asked`: whether any of the water showed in it. */
    answer(asked, seen) { if (asked >= since) runs = seen ? 0 : runs + 1; },
  };
}
