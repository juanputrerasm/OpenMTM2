/*
  The names of Monster Truck Madness 2's own archives. They only say in which order to mount archives found without a
  POD.INI (a disc image, the trial), and whether a set is the trial's: what an archive is good for is told by the
  files in it (install/game-content.js).
*/
import { installPathKey } from "./pod-ini.js";

/** The full game's base archives, in its own POD.INI's order. */
export const BASE_PODS = Object.freeze(["STARTUP.POD", "MUSIC.POD", "SOUND.POD", "COCKPIT.POD", "TRUCK2.POD", "UI.POD"]);

/** The trial's archive names, by the full game's archive each stands for. */
export const TRIAL_POD_NAMES = Object.freeze({ "MUSICX.POD": "MUSIC.POD", "SOUNDX.POD": "SOUND.POD", "TRUCK2X.POD": "TRUCK2.POD", "UIX.POD": "UI.POD" });

/** An archive's file name, upper case, from its path in the folder (`system\startup.pod` is STARTUP.POD). */
export const podFileName = (path) => installPathKey(path).split("/").pop();

/** The full game's name for an archive: the trial's MUSICX.POD is MUSIC.POD, any other keeps its own. */
export const podRole = (path) => TRIAL_POD_NAMES[podFileName(path)] ?? podFileName(path);

/** Whether archive names (any paths) are the trial's: one of its own archive names is among them. */
export const isTrialPodSet = (paths) => [...paths].some((path) => podFileName(path) in TRIAL_POD_NAMES);
