/*
  The bridge decks "Hill Following: Advanced" reads over the terrain (game/cameras.js `hillPreview`), ported from
  OpenMetalCrush (race_ground.rs `CameraDecks`, PR #47 by och-dx). Read only: nothing here touches the driving. Pure,
  so it runs under Node.
*/
import { createBox, createLevelBox } from "../vendor/openphotex/sim/mtm2/collide/box.js";

/** A flat, broad, fixed box, as a bridge's deck is; no prop, wall, rail or checkpoint. */
const isSlab = (box) => !(box.mass > 0) && !(box.type >= 6 && box.type <= 9)
  && Math.min(box.half[0], box.half[2]) >= 6 && box.half[1] <= 4 && box.matrix[4] > 0.85;

/**
 * `(x, z, ceiling) => height | null`: the highest deck at (x, z) that is no higher than `ceiling`, feet. From the track
 * build's (`sim`, worker/track-build.js) ground boxes (`grids`, game/ground-boxes.js `groundBoxGrids`), its slab-like
 * boxes and, on 4x4 Evolution's worlds, its solid scenery; and from `mesh` (game/mesh-ground.js), the models driven on
 * by their triangles, or null. `meshed(box, i)` says a box of `sim.boxes` is one of those, so its bounds are not a deck.
 */
export function createCameraDecks({ sim, grids = {}, mesh = null, meshed = () => false, worldFt = 0 }) {
  const slabs = [];
  for (const [i, b] of (sim?.boxes ?? []).entries()) {
    if (b.mass > 0 || b.bvel || b.pathRoot !== undefined || meshed(b, i)) continue;
    const box = createLevelBox(b, b.bounds);
    if (box && isSlab(box)) slabs.push(box);
  }
  for (const w of sim?.evoWorld ? sim.walls ?? [] : []) {
    if (w.tree) continue;
    const box = createBox(w.pos, w.size, 0, [0, 0, w.psi]);
    if (w.matrix) box.matrix.set(w.matrix);
    if (isSlab(box)) slabs.push(box);
  }
  const { ra0, ra1, stepFt = 2, baseFt = 0, cells = 256 } = grids;
  const mask = cells - 1;
  const wrap = (d) => (worldFt > 0 ? d - Math.round(d / worldFt) * worldFt : d);
  return (x, z, ceiling) => {
    let best = -Infinity;
    if (ra0 && ra1) {
      const i = ((Math.trunc(z * 256) >> 13) & mask) * cells + ((Math.trunc(x * 256) >> 13) & mask);
      const top = baseFt + ra1[i] * stepFt;
      if (ra1[i] > ra0[i] && top <= ceiling) best = top;
    }
    if (mesh) best = Math.max(best, mesh.surfaceBelow(x, ceiling, z, 256) ?? -Infinity);
    for (const { pos, half, matrix: m } of slabs) {
      const dx = wrap(x - pos[0]), dz = wrap(z - pos[2]);
      // Where the vertical line at (x, z) meets the box's turned top face.
      const dy = (half[1] - m[1] * dx - m[7] * dz) / m[4], top = pos[1] + dy;
      if (top > best && top <= ceiling && Math.abs(m[0] * dx + m[3] * dy + m[6] * dz) <= half[0]
        && Math.abs(m[2] * dx + m[5] * dy + m[8] * dz) <= half[2]) best = top;
    }
    return best > -Infinity ? best : null;
  };
}
