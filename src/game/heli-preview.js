/*
  The race console's `helipath` preview (OpenMetalCrush's debug overlay): its modes as the console takes them, and the
  size of its landing ring on the screen (render/heli-path.js draws it).
*/
import { msg } from "./strings.js";

/** The console's `helipath` modes by name, 0 off, 1 the drop (direct), 2 the whole route (path); and their syntax. */
export const HELI_PATH_NAMES = Object.freeze([msg("Off"), msg("Direct"), msg("Path")]);
export const HELI_PATH_USAGE = "helipath [0|1|2|off|direct|path]";
const HELI_PATH_WORDS = new Map([["0", 0], ["off", 0], ["1", 1], ["on", 1], ["direct", 1], ["2", 2], ["path", 2]]);

/** The mode `helipath` sets with the words `args` after it, from `current`: no word goes round; null for none it knows. */
export function heliPathMode(args, current) {
  if (!args.length) return (current + 1) % 3;
  const word = args.length === 1 ? String(args[0]).toLowerCase() : null;
  return HELI_PATH_WORDS.has(word) ? HELI_PATH_WORDS.get(word) : null;
}

/**
 * How many feet a pixel spans at `depth` feet in front of a perspective camera whose projection's y scale is `yScale`
 * (1 / tan(half the field of view), times the zoom), on a picture `viewHeight` pixels tall.
 */
export const feetPerPixel = (depth, yScale, viewHeight) => (2 * depth) / (yScale * viewHeight);
