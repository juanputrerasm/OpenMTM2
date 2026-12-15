/*
  The POD manager's mtm2.com tab (docs/CP4_EXE_ANALYSIS.md 22): mtm2.com's tracks and trucks, searched, filtered and
  sorted, with a Download button that installs an item's PODs as the manager adds a dropped ZIP, and remembers where
  they came from, so an item shows as installed, or as having a newer download. Community Patch 4 beta 0.55's Pod
  Manager reads the same catalog (game/pod-catalog.js, app/pod-downloads.js).
*/
import { el } from "./dom.js";
import { browse, catalogTypes, installVerdict } from "../game/pod-catalog.js";
import { Unreachable, countInstall, downloadItem, loadCatalog, podsOfDownload } from "../app/pod-downloads.js";

const PAGE = 100;
const megabytes = (bytes) => (bytes == null ? "" : bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`);

/**
 * Mount the browser in `container`. `installed()` gives the mounted archives' origins (`podList`'s `origin`);
 * `onInstalled()` runs after each install. Returns `{ busy() }`.
 */
export function mountPodBrowser(container, context, { installed, onInstalled }) {
  const { t } = context;
  const state = { kind: "track", query: "", type: "", sort: "newest", installable: false, shown: PAGE, catalog: null, busy: false };
  const kindSelect = el("select", { "aria-label": t("Tracks or trucks"), onchange: () => { state.kind = kindSelect.value; state.type = ""; load(); } },
    el("option", { value: "track" }, t("Tracks")), el("option", { value: "truck" }, t("Trucks")));
  const search = el("input", { type: "search", placeholder: t("Search name, maker or POD"), "aria-label": t("Search"),
    oninput: () => { state.query = search.value; state.shown = PAGE; render(); } });
  const typeSelect = el("select", { "aria-label": t("Type"), onchange: () => { state.type = typeSelect.value; state.shown = PAGE; render(); } });
  const sortSelect = el("select", { "aria-label": t("Sort"), onchange: () => { state.sort = sortSelect.value; render(); } },
    el("option", { value: "newest" }, t("Newest")), el("option", { value: "downloads" }, t("Most downloaded")),
    el("option", { value: "name" }, t("Name")), el("option", { value: "maker" }, t("Maker")));
  const onlyInstallable = el("input", { type: "checkbox", onchange: () => { state.installable = onlyInstallable.checked; state.shown = PAGE; render(); } });
  const refresh = el("button", { title: t("Ask mtm2.com for its newest list"), onclick: () => load({ force: true }) }, t("Refresh"));
  const status = el("p", { class: "muted pod-browser-status" });
  const counted = el("span", { class: "muted pod-browser-count" });
  const body = el("tbody");
  const more = el("button", { onclick: () => { state.shown += PAGE; render(); } }, t("Show more"));
  container.replaceChildren(
    el("div", { class: "pod-browser-controls" }, kindSelect, search, typeSelect, sortSelect,
      el("label", { class: "pod-browser-check" }, onlyInstallable, t("Installable only")), refresh, counted),
    status,
    el("div", { class: "pod-manager-list" }, el("table", {},
      el("thead", {}, el("tr", {}, el("th", {}), el("th", {}, t("Name")), el("th", {}, t("Maker")), el("th", {}, t("Type")),
        el("th", {}, t("Date")), el("th", { class: "num" }, t("Downloads")), el("th", { class: "num" }, t("Size")), el("th", {}))),
      body)),
    el("div", { class: "pod-browser-more" }, more));

  let installedMap = new Map();
  async function readInstalled() {
    installedMap = new Map();
    for (const o of (await installed()).filter((x) => x?.site === "mtm2.com")) installedMap.set(`${o.kind}:${o.id}`, o.sha256);
  }

  async function load({ force = false } = {}) {
    state.catalog = null;
    status.textContent = t("Getting the list from mtm2.com");
    body.replaceChildren();
    try {
      const [catalog] = await Promise.all([loadCatalog(state.kind, { force }), readInstalled()]);
      if (catalog.kind !== state.kind) return;
      state.catalog = catalog;
      typeSelect.replaceChildren(el("option", { value: "" }, t("All types")), ...catalogTypes(catalog.items).map((type) => el("option", { value: type }, type)));
      typeSelect.value = state.type;
      status.textContent = catalog.stale
        ? (catalog.unreachable ? t("Can't reach mtm2.com - this is the list from the last visit.") : t("mtm2.com did not answer - this is the list from the last visit."))
        : "";
    } catch (error) {
      status.replaceChildren(...unreachableText(error));
    }
    render();
  }

  function unreachableText(error) {
    if (!(error instanceof Unreachable)) return [t(error.message)];
    return [t("Can't reach mtm2.com from the browser. mtm2.com does not yet let other sites read its files; until it does, download on "),
      el("a", { href: "https://mtm2.com/", target: "_blank", rel: "noopener" }, "mtm2.com"), t(" and drop the ZIP file here.")];
  }

  function render() {
    if (!state.catalog) { more.hidden = true; return; }
    const items = browse(state.catalog.items, state);
    body.replaceChildren(...items.slice(0, state.shown).map(row));
    more.hidden = items.length <= state.shown;
    counted.textContent = t("<<1>> of <<2>>", items.length, state.catalog.items.length);
  }

  function row(item) {
    const verdict = installVerdict(item);
    const have = installedMap.get(`${item.kind}:${item.id}`);
    const action = el("td", { class: "pod-actions" });
    const open = el("a", { href: item.page || item.url, target: "_blank", rel: "noopener", class: "button-link" }, t("Open on mtm2.com"));
    if (!verdict.ok) action.append(el("span", { class: "muted", title: t(verdict.reason) }, t("Not here")), open);
    else {
      const label = have === item.sha256 ? t("Installed") : have ? t("Update") : t("Download");
      const button = el("button", { disabled: have === item.sha256, title: have === item.sha256 ? t("Installed") : t("Not installed. Download gets it and switches it on."),
        onclick: () => install(item, button) }, label);
      action.append(button);
    }
    return el("tr", {},
      el("td", {}, item.thumb ? el("img", { class: "pod-thumb", src: item.thumb, alt: "", loading: "lazy", width: 64, height: 48, referrerpolicy: "no-referrer" }) : ""),
      el("td", { title: item.pods.join(", ") }, item.name), el("td", {}, item.maker), el("td", {}, item.type), el("td", {}, item.date),
      el("td", { class: "num" }, String(item.downloads)), el("td", { class: "num" }, megabytes(item.size)), action);
  }

  async function install(item, button) {
    if (state.busy) return;
    state.busy = true;
    button.disabled = true;
    try {
      status.textContent = t("Downloading <<1>>", item.name);
      const bytes = await downloadItem(item, {
        onProgress: ({ done, total }) => {
          status.textContent = total
            ? t("Downloading <<1>> - <<2>>% (<<3>> of <<4>>)", item.name, Math.round((done / total) * 100), megabytes(done), megabytes(total))
            : t("Downloading <<1>> - <<2>>", item.name, megabytes(done));
        },
      });
      status.textContent = t("Checking the download");
      const files = await podsOfDownload(item, bytes);
      const done = await context.assets.call("addPods", { files, origin: { site: "mtm2.com", kind: item.kind, id: item.id, sha256: item.sha256, title: item.name } });
      if (done.failed.length) throw new Error(done.failed.join(" "));
      countInstall(item);
      installedMap.set(`${item.kind}:${item.id}`, item.sha256);
      status.textContent = t("<<1>> installed: <<2>>.", item.name, done.added.join(", "));
      await onInstalled();
    } catch (error) {
      status.replaceChildren(...unreachableText(error));
      button.disabled = false;
    }
    state.busy = false;
    render();
  }

  load();
  return { busy: () => state.busy };
}
