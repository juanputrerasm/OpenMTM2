/*
  The level objects the trucks knock about, as drawn between the simulation's last two steps (OpenMetalCrush
  omc-render/truck.rs `interpolate_object`): on the trucks' own draw time, so a cone or a crate rolling beside a truck
  keeps with it instead of chopping along at the simulation's rate. No three.js: plain game-frame numbers.
*/
import { nearestCopy } from "../shared/scene-frame.js";

/** The farthest one is drawn moving within a step (ft): one put somewhere else (a script's, a restart's) is drawn there at once. */
const OBJECT_JUMP_FT = 30;

/** Row-major rotation `a` turned the share `t` of the way to `b`, the short way round, about the one axis between them. */
function turned(a, b, t) {
  // The turn from a to b in the world's frame: d = b a^T.
  const d = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) d.push(b[r * 3] * a[c * 3] + b[r * 3 + 1] * a[c * 3 + 1] + b[r * 3 + 2] * a[c * 3 + 2]);
  const axis = [d[7] - d[5], d[2] - d[6], d[3] - d[1]];
  const twiceSin = Math.hypot(...axis), angle = Math.atan2(twiceSin, d[0] + d[4] + d[8] - 1);
  // Turned by nothing, or by exactly half a turn (no one axis to read off): as it is now.
  if (twiceSin < 1e-9) return b;
  const [x, y, z] = axis.map((v) => v / twiceSin), s = Math.sin(angle * t), c = Math.cos(angle * t), k = 1 - c;
  const q = [k * x * x + c, k * x * y - s * z, k * x * z + s * y, k * x * y + s * z, k * y * y + c, k * y * z - s * x, k * x * z - s * y, k * y * z + s * x, k * z * z + c];
  const out = [];
  for (let r = 0; r < 3; r++) for (let n = 0; n < 3; n++) out.push(q[r * 3] * a[n] + q[r * 3 + 1] * a[n + 3] + q[r * 3 + 2] * a[n + 6]);
  return out;
}

/** A moved object (the worker's `boxPose`) at `alpha` between its last two steps, past 1 carried on to 2 at most: `{ pos, matrix }`. */
export function interpolateObject(box, alpha, worldFt = 8192) {
  const { pos, matrix, previousPos, previousMatrix } = box;
  if (!previousPos) return { pos, matrix };
  const t = Math.min(2, Math.max(0, alpha));
  const was = nearestCopy(previousPos, pos, worldFt);
  const d = [pos[0] - was[0], pos[1] - was[1], pos[2] - was[2]];
  if (Math.hypot(d[0], d[1], d[2]) > OBJECT_JUMP_FT) return { pos, matrix };
  const at = [was[0] + d[0] * t, was[1] + d[1] * t, was[2] + d[2] * t];
  return { pos: at, matrix: matrix.every((v, i) => v === previousMatrix[i]) ? matrix : turned(previousMatrix, matrix, t) };
}
