/*
  The About screen's text and its credits roll (MONSTER_EXE_ANALYSIS.md 1, "About screen").

  The screen is OpenMTM2's own, a game of its own: its version, its text and its credits roll (app/credits.js), on
  the modern stage whatever archives are mounted; another game's About art, legal text and credits strip are not used.
*/

/** The game's credits box on the 640 x 480 art: x, y, height; the width is the strip's. */
export const CREDITS_BOX = Object.freeze({ x: 384, y: 127, height: 254 });
/** The roll's speed in pixels per second, and the wait before it moves. */
export const CREDITS_SPEED = 24;
export const CREDITS_DELAY_MS = 500;

/** How far the roll has moved, in pixels, `ms` after the screen opened. */
export function creditsOffset(ms) {
  return Math.max(0, ms - CREDITS_DELAY_MS) * CREDITS_SPEED / 1000;
}

/** True once the roll's last `boxHeight` pixels are in the box: the screen then leaves by itself. */
export function creditsDone(offset, rollHeight, boxHeight = CREDITS_BOX.height) {
  return offset >= rollHeight - boxHeight;
}

/**
 * Everything the About screen writes, translated: the two lines at the top (the project, then the game with its version
 * and build), and the text box's paragraphs. OpenMTM2 is a game of its own: the screen names it alone, whatever other
 * game's archives are mounted.
 */
export function aboutText(t, { openmtm2Version, build = null }) {
  // The version is said once: the text box does not repeat it (OpenMetalCrush's, user 2026-12-14).
  const version = `v${openmtm2Version}`;
  return {
    title: [t("OpenMTM2 project"), build ? t("<<1>> <<2>> build <<3>>", "OpenMTM2 Web", version, build) : `OpenMTM2 Web ${version}`],
    text: [
      t("A free, open-source monster truck racing game that runs in your browser. Apache License 2.0."),
      "",
      t("Its trucks, tracks, art, sounds and music are made by the people in the credits, used with their permission or under the licenses named there."),
    ],
  };
}
