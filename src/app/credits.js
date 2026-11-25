/*
  OpenMTM2's credits, rolled on the About screen (ui/screens/about.js): the game, then everyone whose work its own
  content is made from (docs/STANDALONE_ASSETS.md, "Free pack"; content/PROVENANCE.json is the full ledger). The CC BY
  works carry the credit their license asks for.
*/
import { msg } from "../game/strings.js";

export const AUTHOR = "Juan Pablo Utreras";

/** The people and works credited, by section: `[heading tag, lines]`; a line is shown as written (names, titles). */
export const CONTENT_CREDITS = Object.freeze([
  [msg("Trucks"), ["Cale (HD Truck Pack 2.1)"]],
  [msg("Tracks"), ["ZooN (Zo0NeTTe EURO)", "Winterkill (Cliffside, Wake Up!)", "Oops (Gollypop)", "JDAK (JDAK's Jaunt)",
    "Malibu350 (textures)", "VJ (Lakebed Extreme)", "La Julia's author"]],
  [msg("Skies and 3D cockpit"), ["Fila"]],
  [msg("Music"), ["Kevin MacLeod (incompetech.com), Creative Commons: By Attribution 4.0", "vitalezzz (OpenGameArt, CC0)"]],
  [msg("Sounds"), ["Freesound's contributors (CC0)", "Lap bell: \"Boxing Bell 1\" by Benboncan (CC BY 4.0)",
    "Damaged landings: \"HEAVY_SMASH_002\" by JoelAudio (CC BY 4.0)"]],
  [msg("Pictures"), ["Loading screen: \"Razin Kane Monster Truck\" by William Andrus (CC BY 2.0)",
    "Start screen: \"Untitled\" by Filipe Fortes (CC BY-SA 2.0)", "Poly Haven and ambientCG (CC0)"]],
  [msg("Fonts"), ["Russo One by Jovanny Lemonad (OFL)", "League Spartan (OFL)"]],
]);

/**
 * The roll as lines: `{ text, kind }` where kind is "title", "heading", "name", "text" or "gap". `t` translates the
 * tags; names are shown as written. A "text" line is wrapped to the credits box.
 */
export function openmtm2Credits(t) {
  const gap = { text: "", kind: "gap" };
  return [
    { text: "OpenMTM2", kind: "title" },
    { text: t("A free monster truck racing game"), kind: "text" },
    gap,
    { text: t("Developed by"), kind: "heading" },
    { text: t("<<1>> & collaborators", AUTHOR), kind: "name" },
    gap,
    { text: t("Special thanks to <<1>> for enhanced graphics.", "Loren Burkholder"), kind: "text" },
    gap,
    { text: t("Built on OpenPhotex technology."), kind: "text" },
    ...CONTENT_CREDITS.flatMap(([heading, lines]) => [gap, { text: t(heading), kind: "heading" }, ...lines.map((text) => ({ text, kind: "text" }))]),
  ];
}
