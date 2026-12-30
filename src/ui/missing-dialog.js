/*
  "You don't have": the tracks and trucks a network game uses and this install lacks, with what mtm2.com has of them
  (app/lobby-missing.js). Community Patch 4 beta 0.56 shows the same in its lobby (docs/CP4_056_FEATURES.md 8.3).
*/
import { el } from "./dom.js";
import { msg } from "../game/strings.js";
import { COMMUNITY_PAGES, openPodManager } from "./pod-manager.js";

const megabytes = (bytes) => (bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`);

/** What a row says: its status in the player's words. */
export function missingStatus(t, row) {
  switch (row.state) {
    case "looking": return t(msg("Looking on mtm2.com..."));
    case "found": return row.differs ? t(msg("<<1>> - may be a different version"), megabytes(row.item.size)) : megabytes(row.item.size);
    case "none": return t(msg("Not on mtm2.com"));
    case "cannot": return t(row.reason);
    case "unreachable": return t(msg("Can't reach mtm2.com from here"));
    case "taken": return t(msg("You have a different file with that name - use the POD manager"));
    case "queued": return t(msg("Queued"));
    case "downloading": return t(msg("Downloading <<1>>%"), row.percent);
    case "checking": return t(msg("Checking the download"));
    case "installing": return t(msg("Installing"));
    default: return t(row.message);
  }
}

export function openMissingDialog(context, missing) {
  const { t } = context;
  const body = el("tbody");
  const byHand = el("p", { class: "muted" }, t("Downloaded it yourself? Drop the ZIP or POD file here."));
  const dialog = el("dialog", { class: "options-modal pod-manager net-missing-dialog", "aria-label": t("You don't have") },
    el("div", { class: "options-modal-title" }, el("h1", {}, t("You don't have"))),
    el("div", { class: "options-modal-panel" },
      el("div", { class: "pod-manager-list" }, el("table", {}, el("thead", {}, el("tr", {}, ...[msg("Name"), msg("Type"), msg("Status")].map((h) => el("th", {}, t(h))), el("th", {}))), body)),
      byHand,
      el("div", { class: "options-footer" }, el("button", { class: "primary", onclick: () => dialog.close() }, t("Close")))));

  function actions(row) {
    const link = (label, href) => el("a", { href, target: "_blank", rel: "noopener", class: "button-link" }, t(label));
    switch (row.state) {
      case "found": return [el("button", { onclick: () => missing.download(row) }, t("Download"))];
      case "cannot": return [link(msg("Open on mtm2.com"), row.item.page || row.item.url)];
      case "unreachable": return [el("button", { onclick: () => missing.retry(row) }, t("Retry")), link(msg("Open mtm2.com"), row.kind === "track" ? COMMUNITY_PAGES.tracks : COMMUNITY_PAGES.trucks)];
      case "failed": return [el("button", { onclick: () => missing.retry(row) }, t("Retry"))];
      case "queued": case "downloading": case "checking": return [el("button", { onclick: () => missing.cancel(row) }, t("Cancel"))];
      default: return [];
    }
  }

  function render() {
    const rows = missing.rows();
    // Everything is here now.
    if (!rows.length) { dialog.close(); return; }
    // Only a changed row is made again, so a button under the pointer or the pad stays while a download counts up.
    const old = new Map([...body.rows].map((tr) => [tr.dataset.key, tr]));
    body.replaceChildren(...rows.map((row) => {
      const kept = old.get(row.key);
      const status = missingStatus(t, row);
      if (kept?.dataset.state === row.state) { kept.cells[2].textContent = status; return kept; }
      return el("tr", { "data-key": row.key, "data-state": row.state },
        el("td", { title: row.file }, row.item?.name ?? row.name, row.who.length ? ` (${row.who.join(", ")})` : ""),
        el("td", {}, t(row.kind === "track" ? msg("Track") : msg("Truck"))), el("td", {}, status), el("td", { class: "pod-actions" }, ...actions(row)));
    }));
  }

  const off = missing.subscribe(render);
  dialog.addEventListener("close", () => { off(); dialog.remove(); }, { once: true });
  dialog.addEventListener("dragover", (event) => { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; });
  dialog.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const files = [...(event.dataTransfer?.files ?? [])];
    if (!files.length) return;
    dialog.close();
    openPodManager(context, { files });
  });
  document.body.append(dialog);
  dialog.showModal();
  render();
}
