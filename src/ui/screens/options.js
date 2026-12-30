/* The full Options route and the modal opened from each menu screen share one control panel. */
import { el } from "../dom.js";
import { frame } from "../frame.js";
import { mountOptionsPanel } from "../options-panel.js";
import { msg } from "../../game/strings.js";

/**
 * `tab` opens on that tab (its English name); `extension` shows only that extension's settings there; `inRace`, from a
 * race's pause menu, greys what would leave the race (options-panel.js `RACE_OFF`).
 */
export async function openOptionsModal(context, { tab = null, extension = null, inRace = false } = {}) {
  if (context.optionsDialog?.isConnected) return;
  const panel = el("div", { class: "options-modal-panel" });
  const dialog = el("dialog", { class: "options-modal", "aria-label": context.t("Options") },
    el("div", { class: "options-modal-title" }, el("h1", {}, context.t("Options"))), panel);
  context.optionsDialog = dialog;
  document.body.append(dialog);
  const close = () => dialog.close();
  const cleanup = await mountOptionsPanel(panel, context, { close, tab, extension, inRace });
  // Escape and a click outside ask about unsaved changes, as the Close button does.
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); cleanup.requestClose(); });
  dialog.addEventListener("close", () => {
    cleanup();
    dialog.remove();
    if (context.optionsDialog === dialog) context.optionsDialog = null;
    // The screen under it may have to follow what was chosen (the Races screen: how many trucks a race takes).
    context.optionsClosed?.();
  }, { once: true });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) cleanup.requestClose(); });
  dialog.showModal();
}

export default async function mount(container, context) {
  const ui = await frame(container, context, {
    title: msg("Options"), backdrop: "BLANK", bar: "none", options: false,
    regions: { main: [20, 16, 600, 448] },
  });
  const cleanup = await mountOptionsPanel(ui.regions.main, context, { close: () => context.router.back() });
  return { unmount: () => { cleanup(); ui.unmount?.(); } };
}
