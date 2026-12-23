/*
  Tiny trucks (docs/EXTENSIONS.md, "Shipped extension: Tiny trucks"), an addition, not in the game: the track's own race
  with every truck a quarter of its size. Nothing of the race changes (`keepsRace`: its checkpoints, laps, countdown and
  ending), so it needs no runtime of its own: the race hands `truckScale` to the simulation, which scales each truck's
  figures (game/truck-scale.js), and to what draws the trucks and places the cameras.
*/
import { msg } from "../strings.js";
import { hasCheckpoints } from "./track-kinds.js";

/** A tiny truck's size against its own. */
export const TINY_SCALE = 0.25;
export const DEFAULT_TINY_LAPS = 3;

export const TINY_EXTENSION = Object.freeze({
  id: "tiny",
  name: msg("Tiny trucks"),
  description: msg("The track's own race with every truck a quarter of its size, as heavy and as fast as ever. Every bump is a hill."),
  length: Object.freeze({ key: "laps", label: msg("Laps"), default: DEFAULT_TINY_LAPS, min: 1, max: 99 }),
  settings: Object.freeze([
    Object.freeze({ key: "laps", label: msg("Laps"), type: "number", min: 1, max: 99, default: DEFAULT_TINY_LAPS }),
  ]),
  acceptsTrack: hasCheckpoints,
  trackLocked: false,
  keepsRace: true,
  truckScale: TINY_SCALE,
  weather: null,
  detailLevel: null,
});
