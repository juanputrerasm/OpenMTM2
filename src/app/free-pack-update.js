/*
  The free pack brought up to the app's version at start (docs/STANDALONE_ASSETS.md, "Free pack"). "Play now" copies
  the pack into the browser once; a newer pack at `FREE_PACK_URL` has a new version, and this downloads what changed
  (worker/free-pack-store.js keeps the archives whose hash did not change and deletes those the pack no longer lists)
  before the menus open, with a note of its progress. Offline, or when the server has no pack, the copy kept is used.
*/

/**
 * The free pack's description. The pack is kept and served by the openmtm2.github.io site (its freepack/ folder, with
 * the archives beside pack.json and their sources in freepack/src/), not by the app: GitHub Pages answers any origin,
 * so the app fetches it from wherever it is served, localhost included.
 */
export const FREE_PACK_URL = "https://openmtm2.github.io/freepack/pack.json";

/** The version the site serves, or null when it serves none or cannot be reached. */
async function servedVersion() {
  try {
    const response = await fetch(FREE_PACK_URL, { cache: "no-store" });
    if (!response.ok) return null;
    return (await response.json())?.version ?? null;
  } catch {
    return null;
  }
}

/** Whether the installed pack (`installed`, its manifest) should be replaced by the served one (`served`, a version). */
export const needsUpdate = (installed, served) => !!installed && !!served && installed.version !== served;

/**
 * `freePack` (the installed manifest) brought up to the served version: the new manifest, or the old one when there
 * is nothing newer or the download fails (the game then runs on what it has).
 */
export async function updateFreePack(context, freePack) {
  const served = await servedVersion();
  if (!needsUpdate(freePack, served)) return freePack;
  const t = (tag, ...args) => (context.t ? context.t(tag, ...args) : tag.replace(/<<(\d)>>/g, (_, n) => args[n - 1]));
  const note = document.createElement("div");
  note.className = "free-pack-update";
  note.setAttribute("role", "status");
  note.textContent = t("Updating OpenMTM2's content…");
  document.body.append(note);
  const off = context.assets.on("install-progress", ({ copied, total }) => {
    if (total) note.textContent = t("Updating OpenMTM2's content… <<1>>%", Math.round((100 * copied) / total));
  });
  try {
    return await context.assets.call("installFreePack", { url: FREE_PACK_URL });
  } catch (error) {
    console.warn("The free pack could not be updated; the copy kept is used.", error);
    return freePack;
  } finally {
    off();
    note.remove();
  }
}
