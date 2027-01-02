/*
  Community Patch 4's Hood view (CP4_EXE_ANALYSIS.md 25.5; view 10, "Hood Cam", of monster.exe): the eye over the back of
  the hood, found from the body's own points (`140954d30`), rigid in the body frame and looking along it. An Evolution
  vehicle keeps its own game's eye (game/evo-hood.js).
*/

import { evoHoodEye } from "./evo-hood.js";

/** The eye of a truck whose body gives none, feet (x right, y up, z forward). */
export const CP4_HOOD_DEFAULT = Object.freeze([0, 4, 4]);
/** The hood: the front 30 % of the body's length, and the middle 60 % of its half width when its height is measured. */
const HOOD_LENGTH = 0.3, HOOD_WIDTH = 0.6;
/** The eye clears the hood by its length x tan 14 degrees, held to these feet. */
const CLEAR_SLOPE = Math.tan((14 * Math.PI) / 180), CLEAR_MIN = 0.75, CLEAR_MAX = 3;
/** A body shorter or longer than this has the default eye. */
const BODY_MIN = 3, BODY_MAX = 80;

/** The eye over a body's hood from its meshes (`positions` in the scene's frame, whose z is the game's mirrored). */
export function cp4HoodEye(meshes) {
  let half = 0, front = -Infinity, back = Infinity;
  for (const { positions: p } of meshes ?? []) {
    for (let i = 0; i + 2 < p.length; i += 3) {
      half = Math.max(half, Math.abs(p[i]));
      front = Math.max(front, -p[i + 2]);
      back = Math.min(back, -p[i + 2]);
    }
  }
  const length = front - back;
  if (!(length >= BODY_MIN && length <= BODY_MAX)) return [...CP4_HOOD_DEFAULT];
  const z = front - length * HOOD_LENGTH;
  const highest = (width) => {
    let top = -Infinity;
    for (const { positions: p } of meshes) {
      for (let i = 0; i + 2 < p.length; i += 3) if (-p[i + 2] >= z && Math.abs(p[i]) <= width) top = Math.max(top, p[i + 1]);
    }
    return top;
  };
  let top = highest(half * HOOD_WIDTH);
  if (top === -Infinity) top = highest(Infinity);
  return [0, top + Math.min(CLEAR_MAX, Math.max(CLEAR_MIN, CLEAR_SLOPE * (front - z))), z];
}

const eyes = new WeakMap();
/**
 * A built truck's Hood eye in its own frame, or null without a truck: an Evolution vehicle's by its `driverHead`, any
 * other's over its body with a destructible truck's parts on. Kept by truck.
 */
export function hoodEye(truck, driverHead = null) {
  if (driverHead) return evoHoodEye(driverHead);
  if (!truck) return null;
  if (!eyes.has(truck)) {
    const models = [truck.parts?.body, ...(truck.destructible ?? []).map((part) => part.model)];
    eyes.set(truck, cp4HoodEye(models.flatMap((model) => model?.meshes ?? [])));
  }
  return eyes.get(truck);
}
