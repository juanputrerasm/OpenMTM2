/*
  OpenMTM2's credits, rolled on the About screen (ui/screens/about.js): the game, then everyone whose work its own
  content is made from (docs/STANDALONE_ASSETS.md, "Free pack"; content/PROVENANCE.json is the full ledger). The CC BY
  works carry the credit their license asks for.
*/
import { msg } from "../game/strings.js";

export const AUTHOR = "Juan Pablo Utreras";

/** The team's lines (user 2026-12-15): `[tag, name]`, the tag translated, the name shown as written. */
export const TEAM_CREDITS = Object.freeze([
  [msg("Lead dev: <<1>>"), "JP Utreras (Kmaster)"],
  [msg("Enhanced Graphics, XR, PBR: <<1>>"), "Loren Burkholder"],
]);
/** Who tested it (user 2026-12-15), shown as written inside the translated sentence. */
export const TESTERS = "OG_RuDeE, KimikoFan2, Ford-chan and LegendOfWii";

/** The people and works credited, by section: `[heading tag, lines]`; a line is shown as written (names, titles). */
export const CONTENT_CREDITS = Object.freeze([
  [msg("Trucks"), ["Cale (HD Truck Pack 2.1)"]],
  [msg("Tracks"), ["ZooN (Zo0NeTTe EURO)", "Winterkill (Cliffside, Wake Up!)", "Oops (Gollypop)", "JDAK (JDAK's Jaunt)",
    "Malibu350 (textures)", "VJ (Lakebed Extreme)", "Nrrivas (La Julia)"]],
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
    { text: t("Open source MTM2 engine"), kind: "text" },
    gap,
    { text: t("OpenMetalCrush is the native Win/Mac/Linux rust version of OMTM2"), kind: "text" },
    gap,
    ...TEAM_CREDITS.map(([tag, name]) => ({ text: t(tag, name), kind: "text" })),
    { text: t("& the rest of the OMTM2/OMC contributors"), kind: "text" },
    gap,
    { text: t("Built on OpenPhotex technology."), kind: "text" },
    ...CONTENT_CREDITS.flatMap(([heading, lines]) => [gap, { text: t(heading), kind: "heading" }, ...lines.map((text) => ({ text, kind: "text" }))]),
    gap,
    { text: t("Testing"), kind: "heading" },
    { text: t("Thanks to <<1>> for testing", TESTERS), kind: "text" },
  ];
}
