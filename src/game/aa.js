/*
  Anti-aliasing choices (docs/VISUALS.md, "Anti-aliasing").

  MSAA is the picture the port already drew: several samples a point, in hardware. The others
  are optional. Each costs a pass over the picture, or a copy of it, and none of them is used
  unless the player picks it. Off draws one sample a point, for the machines where even the
  hardware samples are too much.

  Pure: no three.js, so the tests and the options screen use it, and the renderer
  (render/aa.js, render/lens.js) takes its numbers from here.
*/
import { msg } from "./strings.js";

/** The choices, in the order Options lists them. `post` is the pass over the picture, or null. */
export const AA_MODES = Object.freeze([
  Object.freeze({ id: "off", label: msg("Off"), post: null }),
  Object.freeze({ id: "msaa", label: msg("MSAA"), post: null }),
  Object.freeze({ id: "fxaa", label: msg("FXAA"), post: "fxaa" }),
  Object.freeze({ id: "smaa", label: msg("SMAA"), post: "smaa" }),
  Object.freeze({ id: "taa", label: msg("TAA"), post: "taa" }),
]);

/** What an unknown choice is taken as: the hardware samples the port first drew with. */
export const DEFAULT_AA = "msaa";

/**
 * Auto, what a race draws until the player picks otherwise (`aaFor`): MSAA where the scene is drawn straight onto the
 * screen's own samples, which costs nothing more, and FXAA where "Lens effects" has it drawn into a picture of its own,
 * whose samples are that picture's to keep and bring down every frame. Measured on a picture 3,420 points wide with no
 * dust in view (tools/perf-race.mjs `--freeze`): through the lens 98 frames a second with MSAA, 132 with FXAA and 138
 * with none; without the lens 156, 158 and 155.
 */
export const AUTO_AA = "auto";
/** The choices as Options lists them: Auto, then each way. */
export const AA_CHOICES = Object.freeze([Object.freeze({ id: AUTO_AA, label: msg("Auto"), post: null }), ...AA_MODES]);
/** A choice Options lists, or Auto when `id` is missing or not one of them. */
export const aaSetting = (id) => (AA_CHOICES.some((mode) => mode.id === id) ? id : AUTO_AA);
/** The way a race with `settings` is anti-aliased: the choice itself, or what Auto picks for them. */
export function aaFor(settings = {}) {
  const id = aaSetting(settings.aa);
  return id === AUTO_AA ? (settings.lensEffects === true ? "fxaa" : "msaa") : id;
}

/**
 * Above this many points the hardware path takes two samples a point instead of four, so a
 * very large picture stays in reach. 2560 x 1440 is under it; 3840 x 2160 is over it.
 */
export const MSAA_MANY_POINTS = 5e6;

/** How much of the frame before TAA keeps. The rest is the frame just drawn. */
export const TAA_HISTORY = 0.9;

/** A camera that jumps further than this, feet, or turns further than this, radians, drops the frame TAA kept. */
export const TAA_RESET_FT = 40;
export const TAA_RESET_TURN = 0.2;

/**
 * A point whose distance does not agree with the frame before, by more than this many feet
 * or this share of its distance, is drawn from the new frame alone.
 */
export const TAA_DEPTH_FT = 0.5;
export const TAA_DEPTH_SHARE = 0.02;

/**
 * "RCAS sharpness" (AMD's Robust Contrast Adaptive Sharpening, OpenMetalCrush's rcas.wgsl): how much of what TAA softens
 * is sharpened back, percent, by steps of ten. Only TAA's picture is; 0 leaves the pass out.
 */
export const SHARPNESS = Object.freeze({ standard: 50, most: 100, step: 10 });
/** The saved figure as a share, 0 to 1. */
export const sharpnessShare = (saved) => Math.min(SHARPNESS.most, Math.max(0, Number.isFinite(saved) ? saved : SHARPNESS.standard)) / 100;

/** Shown on the Options screen's Display page. */
export const AA_HINT = msg("Auto uses MSAA, and FXAA where Lens effects is on, which is where MSAA costs most. Off draws each point once and is the fastest. MSAA is the hardware way: four samples a point, two when the picture is very large. FXAA, SMAA and TAA are passes over the picture. FXAA is the cheapest, SMAA keeps edges sharper, and TAA also steadies shimmer. A headset keeps its own sampling. Takes effect from the next race.");

/** A known choice, or the default when `id` is missing or not one of them. */
export function aaChoice(id) {
  return AA_MODES.some((mode) => mode.id === id) ? id : DEFAULT_AA;
}

/** The pass the choice asks for, or null when the picture is only sampled as it is drawn. */
export function aaPost(id) {
  return AA_MODES.find((mode) => mode.id === aaChoice(id)).post;
}

/**
 * How many samples a point the scene picture takes. Four for MSAA, two above
 * `MSAA_MANY_POINTS` points, and none for every other choice: those draw the point once
 * and, where they say so, run a pass afterwards. An id that is not a choice is MSAA.
 */
export function aaSamples(id, width, height) {
  if (aaChoice(id) !== "msaa") return 0;
  const points = Math.max(0, width) * Math.max(0, height);
  return points > MSAA_MANY_POINTS ? 2 : 4;
}

/**
 * Whether the screen's own picture (the canvas) is made with samples, for the settings as they are when the renderer is
 * made, which is once a session (render/xr/xr-host.js). Only MSAA without the lens or ambient occlusion draws the scene straight onto it;
 * every other choice draws into pictures of its own and puts the result on the screen in one last pass, where samples
 * smooth nothing and the browser resolves them every frame all the same (1.5 to 2 ms a frame on an Intel HD 630 at
 * 1920 x 1080). A race that later wants MSAA without the lens on a screen made without samples draws it into a picture
 * of its own that has them (render/scenery.js).
 */
export function screenSampled(settings = {}) {
  return aaFor(settings) === "msaa" && settings.lensEffects !== true && settings.ambientOcclusion !== true;
}

/** The van der Corput radical inverse: the fractional part of `index` written in base `base` and mirrored. */
export function halton(index, base) {
  let f = 1, r = 0, i = Math.max(0, index | 0);
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

/**
 * Where TAA puts the sample for `frame` (1, 2, 3, ...), in pixels, each within half a pixel
 * of the pixel's centre. Bases 2 and 3, so the points fill the pixel without repeating soon.
 */
export function taaJitter(frame) {
  const n = Math.max(1, frame | 0);
  return Object.freeze([halton(n, 2) - 0.5, halton(n, 3) - 0.5]);
}

/** Whether this frame's camera move, in feet and radians, is far enough that the kept frame is no use. */
export function aaResets(movedFt, turnedRad) {
  return movedFt > TAA_RESET_FT || turnedRad > TAA_RESET_TURN;
}
