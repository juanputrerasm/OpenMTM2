/*
  A track's details: everything the game knows of it, in a dialog the Races screen opens from the track's picture. What
  its SIT (or level) says first, then what its .TXV declares (game/menu-data.js `trackInfoRows`, `txvRows`).
*/
import { el } from "./dom.js";
import { trackInfoRows, trackTypeText, txvRows } from "../game/menu-data.js";

export function openTrackDetails(track, { t, units }) {
  const facts = (rows) => el("dl", { class: "track-facts" }, ...rows.flatMap(([label, value]) => [el("dt", {}, t(label)), el("dd", {}, value)]));
  const declared = txvRows(track, { t });
  const dialog = el("dialog", { class: "track-details", "aria-label": t("Track details") },
    el("h1", {}, track.name),
    el("div", { class: "track-details-body" },
      facts(trackInfoRows(track, { type: trackTypeText(track, t), units, t })),
      declared.length ? el("h2", {}, t("Track version file (.TXV)")) : null,
      declared.length ? facts(declared) : null),
    el("div", { class: "screen-actions" }, el("button", { class: "primary", autofocus: true, onclick: () => dialog.close() }, t("Close"))));
  // A click outside closes it, as Escape does.
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}
