/*
  The POD manager: every archive mounted in the game's file system, in mount order, with the game
  it was read as and where it came from (worker/addon-store.js).

  Archives can be added from any game without that game being installed, removed again, and moved, by dragging a row or
  with its Up and Down: when two archives of one game hold the same file, the one mounted first wins. Every archive is
  optional but the ones OpenMTM2 needs (install/game-content.js); one of the base install's that is
  removed stays copied, and Reload POD.INI mounts it again. A change takes effect when the dialog closes:
  the screen underneath reads the fresh catalogue, with no page reload.

  The free pack's archives (worker/free-pack-store.js) are listed first and stay first: OpenMTM2's own content
  answers before any other archive, but for its 3D cockpit, which any other archive's replaces. Files dropped on the menus (`installPodDrop`) open the manager and are added at once; mtm2.com's
  track and truck pages, where the community's downloads are (behind a free login), are linked from the footer.

  Its mtm2.com tab (ui/pod-browser.js) browses mtm2.com's catalog of tracks and trucks and installs them, as Community
  Patch 4 beta 0.55's Pod Manager does.
*/
import { el } from "./dom.js";
import { isZipName, podsInZip } from "../shared/zip.js";
import { refreshAfterPodChange } from "./pod-refresh.js";
import { mountPodBrowser } from "./pod-browser.js";

/** The community's download pages (a free account is needed to download). */
export const COMMUNITY_PAGES = Object.freeze({
  tracks: "https://mtm2.com/~tracks/tracks.php",
  trucks: "https://mtm2.com/~trucks/trucks.php",
});

/** File names the manager takes. */
const ADDABLE = /\.(pod|epd|zip|lte)$/i;

const megabytes = (bytes) => (bytes == null ? "" : `${(bytes / 1048576).toFixed(1)} MB`);

/**
 * `keys` with the one at `from` put down at `gap`, the space before that row (`keys.length`: after the last); null when
 * it stays where it is. The first `fixed` keys (the free pack's) keep their places: nothing goes between or above them.
 */
export function movedKeys(keys, from, gap, fixed = 0) {
  const to = Math.max(fixed, Math.min(keys.length, gap));
  if (from < fixed || to === from || to === from + 1) return null;
  const out = keys.slice();
  const [key] = out.splice(from, 1);
  out.splice(to > from ? to - 1 : to, 0, key);
  return out;
}

function pickPodFiles() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = ".pod,.epd,.zip,.lte";
    input.addEventListener("change", () => resolve(input.files?.length ? [...input.files] : null), { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}

/** The picked files with each ZIP opened: every POD it holds is added in its place (shared/zip.js). */
export async function expandZips(files, t) {
  const out = [], problems = [];
  for (const file of files) {
    if (!isZipName(file.name)) { out.push(file); continue; }
    try {
      const pods = await podsInZip(new Uint8Array(await file.arrayBuffer()));
      if (!pods.length) problems.push(t("<<1>> holds no POD.", file.name));
      for (const pod of pods) out.push(new File([pod.bytes], pod.name, { lastModified: file.lastModified }));
    } catch (error) {
      problems.push(`${file.name}: ${error.message}.`);
    }
  }
  return { files: out, problems };
}

/**
 * Files dropped anywhere on the menus go to the POD manager (`.pod`, `.epd`, `.zip`, `.lte`): a player who downloaded
 * a track from mtm2.com drags the zip in. `active()` says whether drops are taken now (not in a race, not on Setup,
 * which has its own). Returns a function that removes the handlers.
 */
export function installPodDrop(context, { target = document, active = () => true } = {}) {
  const addable = (event) => [...(event.dataTransfer?.items ?? [])].some((item) => item.kind === "file");
  const over = (event) => {
    if (!active() || !addable(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };
  const drop = (event) => {
    if (!active() || !addable(event)) return;
    event.preventDefault();
    const files = [...(event.dataTransfer?.files ?? [])].filter((file) => ADDABLE.test(file.name));
    if (files.length) openPodManager(context, { files });
  };
  target.addEventListener("dragover", over);
  target.addEventListener("drop", drop);
  return () => { target.removeEventListener("dragover", over); target.removeEventListener("drop", drop); };
}

/** `files`, when given, are added as the manager opens (a drop on the menus); `tab: "mtm2"` opens the mtm2.com tab. */
export async function openPodManager(context, { files: dropped = null, tab = "mounted" } = {}) {
  const { t } = context;
  let pods = [];
  let changed = false;
  let busy = false;
  /** The row being dragged, or null. */
  let dragged = null;
  const body = el("tbody");
  const status = el("span", { class: "muted options-status" });
  const addButton = el("button", { "data-menu-sound": "STARTOFF", onclick: add, title: t("Add POD files, ZIP files (every POD a ZIP holds is added) or 4x4 Evolution Lite tracks (.LTE)") }, t("Add PODs"));
  const browserView = el("div", { class: "pod-browser", hidden: true });
  let browser = null;
  const tabButton = (id, label) => el("button", { role: "tab", class: "pod-manager-tab", "data-tab": id, onclick: () => showTab(id) }, label);
  const tabs = [tabButton("mounted", t("Mounted")), tabButton("mtm2", t("mtm2.com"))];
  // mtm2.com sends no CORS headers yet (docs/CP4_EXE_ANALYSIS.md 22.4): the tab stays off until it does. The tooltip is
  // on a wrapper, since a disabled button shows none in every browser.
  tabs[1].disabled = true;
  const mtm2Tab = el("span", { class: "pod-manager-tab-wrap", title: t("Due to mtm2.com's CORS policy, OpenMTM2 cannot download tracks or trucks directly.") }, tabs[1]);
  const mountedView = el("div", { class: "pod-mounted" },
      el("p", { class: "muted" }, t("Mounted archives, first mounted first: among archives of one game, a file is taken from the first that has it. Drag a row to move it.")),
      el("div", { class: "pod-manager-list" }, el("table", {},
        el("thead", {}, el("tr", {},
          el("th", { class: "num" }, "#"), el("th", {}, t("Archive")), el("th", {}, t("Game")), el("th", {}, t("From")), el("th", {}, t("Format")),
          el("th", { class: "num" }, t("Files")), el("th", { class: "num" }, t("Tracks")), el("th", { class: "num" }, t("Trucks")),
          el("th", { class: "num" }, t("Size")), el("th", {}))),
        body)),
      el("p", { class: "muted" }, withLinks(t("More tracks and trucks: <<1>> and <<2>> at mtm2.com (free account). Drop the downloaded ZIP files here or on the menus."),
        [t("tracks"), COMMUNITY_PAGES.tracks], [t("trucks"), COMMUNITY_PAGES.trucks])));
  const dialog = el("dialog", { class: "options-modal pod-manager", "aria-label": t("POD manager") },
    el("div", { class: "options-modal-title" }, el("h1", {}, t("POD manager")), el("div", { role: "tablist", class: "pod-manager-tabs" }, tabs[0], mtm2Tab)),
    el("div", { class: "options-modal-panel" },
      mountedView, browserView,
      el("div", { class: "options-footer" }, status, addButton,
        el("button", { class: "primary", onclick: () => dialog.close() }, t("Close")))));

  /** Run one change against the asset worker, then list again. */
  async function run(text, work) {
    if (busy) return;
    busy = true;
    addButton.disabled = true;
    status.textContent = text;
    try {
      const said = await work();
      changed = true;
      status.textContent = said ?? "";
    } catch (error) {
      status.textContent = error.message;
    }
    busy = false;
    addButton.disabled = false;
    await refresh();
  }

  async function refresh() {
    try {
      pods = await context.assets.call("podList");
    } catch (error) {
      status.textContent = error.message;
      return;
    }
    // The listed archives whose files are not there come last, shown as missing (OpenMetalCrush; user 2026-12-18).
    const mountedPods = pods.filter((p) => !p.missing);
    const keys = mountedPods.map((p) => p.key);
    const fixed = mountedPods.filter((p) => p.free).length;
    /** Put row `i` in the space before row `gap`. */
    const place = (i, gap) => {
      const next = movedKeys(keys, i, gap, fixed);
      if (next) run(t("Moving..."), () => context.assets.call("setMountOrder", { keys: next }).then(() => {}));
    };
    const move = (i, by) => place(i, by < 0 ? i - 1 : i + 2);
    // A row dragged by the mouse; the line shows where it goes. Files dragged in are the dialog's own (below).
    const mark = (row = null, after = false) => {
      for (const other of body.children) other.classList.remove("pod-drop-before", "pod-drop-after");
      row?.classList.add(after ? "pod-drop-after" : "pod-drop-before");
    };
    const gapAt = (event, i) => {
      const box = event.currentTarget.getBoundingClientRect();
      return event.clientY > box.top + box.height / 2 ? i + 1 : i;
    };
    const dragging = (i) => ({
      draggable: mountedPods[i].free ? null : "true",
      ondragstart: (event) => {
        if (busy) { event.preventDefault(); return; }
        dragged = i;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", mountedPods[i].name);
        event.currentTarget.classList.add("pod-dragged");
      },
      ondragend: (event) => { dragged = null; event.currentTarget.classList.remove("pod-dragged"); mark(); },
      ondragover: (event) => {
        if (dragged === null) return;
        event.preventDefault();
        event.stopPropagation();
        const gap = Math.max(fixed, gapAt(event, i));
        const goes = !!movedKeys(keys, dragged, gap, fixed);
        event.dataTransfer.dropEffect = goes ? "move" : "none";
        if (!goes) mark(); else if (gap === mountedPods.length) mark(body.children[gap - 1], true); else mark(body.children[gap]);
      },
      ondrop: (event) => {
        if (dragged === null) return;
        event.preventDefault();
        event.stopPropagation();
        const from = dragged;
        dragged = null;
        mark();
        place(from, gapAt(event, i));
      },
    });
    const missingRow = (pod) => el("tr", { class: "pod-missing" },
      el("td", { class: "num" }, "-"), el("td", {}, pod.name), el("td", {}, ""), el("td", {}, pod.source),
      el("td", { title: t("Listed, but the file is not there: nothing of it is mounted") }, t("Missing")),
      el("td", {}, ""), el("td", {}, ""), el("td", {}, ""), el("td", {}, ""), el("td", {}));
    body.replaceChildren(...mountedPods.map((pod, i) => el("tr", dragging(i),
      el("td", { class: "num" }, String(i + 1)), el("td", {}, pod.name), el("td", {}, pod.game ?? "?"), el("td", {}, pod.source),
      el("td", {}, pod.format.toUpperCase()), el("td", { class: "num" }, String(pod.entries)), el("td", { class: "num" }, String(pod.tracks)),
      el("td", { class: "num" }, String(pod.trucks ?? 0)), el("td", { class: "num" }, megabytes(pod.size)),
      el("td", { class: "pod-actions" },
        // The free pack's archives stay first (worker/free-pack-store.js freePackFirst): they and the one after them do not move up.
        el("button", { title: t("Mount earlier"), disabled: pod.free || i === 0 || mountedPods[i - 1].free, onclick: () => move(i, -1) }, t("Up")),
        el("button", { title: t("Mount later"), disabled: pod.free || i === mountedPods.length - 1, onclick: () => move(i, 1) }, t("Down")),
        pod.removable && el("button", {
          class: "danger", title: pod.install ? t("Unmount it: it stays copied, and Reload POD.INI (Options, Data) mounts it again") : t("Delete it from this browser"),
          onclick: () => run(t("Removing <<1>>...", pod.name), async () => {
            await context.assets.call("removePod", { key: pod.key });
            return pod.install ? t("<<1>> removed until Reload POD.INI.", pod.name) : t("<<1>> removed.", pod.name);
          }),
        }, t("Remove")),
        pod.install && !pod.removable && el("span", { class: "muted", title: t("OpenMTM2 needs this archive to run") }, t("Required")),
        pod.free && el("span", { class: "muted", title: t("OpenMTM2's own content: it answers before every other archive, except for the 3D cockpit") }, t("Free pack"))))),
      ...pods.filter((p) => p.missing).map(missingRow));
  }

  async function add() {
    const picked = await pickPodFiles();
    if (picked) await addFiles(picked);
  }

  async function addFiles(picked) {
    status.textContent = picked.some((file) => isZipName(file.name)) ? t("Opening the ZIP files...") : status.textContent;
    const { files, problems } = await expandZips(picked, t);
    if (!files.length) { status.textContent = problems.join(" ") || t("Nothing to add."); return; }
    const off = context.assets.on("install-progress", ({ copied, total, name }) => {
      status.textContent = t("Copying <<1>> <<2>>%", name, total ? Math.round((copied / total) * 100) : 100);
    });
    await run(t("Copying..."), async () => {
      const done = await context.assets.call("addPods", { files });
      const said = [t("<<1>> added", done.added.length - (done.replaced?.length ?? 0))];
      if (done.replaced?.length) said.push(t("<<1>> read again (<<2>>)", done.replaced.length, done.replaced.join(", ")));
      if (done.failed.length) said.push(done.failed.join(" "));
      if (problems.length) said.push(problems.join(" "));
      return `${said.join(", ")}.`;
    });
    off();
  }

  /** Show a tab; the mtm2.com one is built the first time it is shown. */
  function showTab(id) {
    if (tabs.find((button) => button.dataset.tab === id)?.disabled) id = "mounted";
    for (const button of tabs) button.setAttribute("aria-selected", String(button.dataset.tab === id));
    mountedView.hidden = id !== "mounted";
    browserView.hidden = id !== "mtm2";
    addButton.hidden = id !== "mounted";
    if (id === "mtm2" && !browser) {
      browser = mountPodBrowser(browserView, context, {
        installed: async () => (await context.assets.call("podList")).map((pod) => pod.origin),
        onInstalled: async () => { changed = true; await refresh(); },
      });
    }
  }

  dialog.addEventListener("cancel", (event) => { if (busy || browser?.busy()) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    dialog.remove();
    // The catalogue is rebuilt and the screen under the dialog reads it again. Only a refresh
    // that fails falls back to a reload, which is what the manager did before.
    if (changed) refreshAfterPodChange(context).catch(() => window.location.reload());
  }, { once: true });
  // Files dropped on the open manager are added as picked ones are.
  dialog.addEventListener("dragover", (event) => { if (dragged !== null) return; event.preventDefault(); event.dataTransfer.dropEffect = "copy"; });
  dialog.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const files = [...(event.dataTransfer?.files ?? [])].filter((file) => ADDABLE.test(file.name));
    if (files.length && !busy) addFiles(files);
  });
  document.body.append(dialog);
  showTab(dropped?.length ? "mounted" : tab);
  if (dropped?.length) queueMicrotask(() => addFiles(dropped));
  dialog.showModal();
  await refresh();
}

/** `text` with `<<1>>`, `<<2>>`... made links, from `[label, href]` pairs. */
function withLinks(text, ...links) {
  return String(text).split(/(<<\d+>>)/).map((part) => {
    const m = /^<<(\d+)>>$/.exec(part);
    const link = m && links[Number(m[1]) - 1];
    return link ? el("a", { href: link[1], target: "_blank", rel: "noopener" }, link[0]) : part;
  });
}
