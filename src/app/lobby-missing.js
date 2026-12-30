/*
  The lobby's missing tracks and trucks, looked for on mtm2.com and installed from there without leaving the game
  (game/lobby-missing.js has the rules). One per network game, kept on `context.net.missing`, so a download goes on
  while the player is on another screen. Downloads run one at a time, in the order asked.

  A row's `state`:
    looking      asking mtm2.com            found        on mtm2.com: Download
    none         mtm2.com does not list it  cannot       listed, but not installed from here (`reason`)
    unreachable  mtm2.com cannot be read    taken        another archive here has the POD's name
    queued, downloading (`percent`), checking, installing, failed (`message`)
*/
import { catalogHasTruck } from "../game/net-catalog.js";
import { findItem, listsFiles, mayDiffer, missingContent, nameTaken } from "../game/lobby-missing.js";
import { installVerdict } from "../game/pod-catalog.js";
import * as downloads from "./pod-downloads.js";

const BUSY = new Set(["queued", "downloading", "checking", "installing"]);

/** `afterInstall` reads the archives again (app/net.js); `service` is app/pod-downloads.js, or a test's stand-in. */
export function createLobbyMissing(context, net, { afterInstall = async () => {}, service = downloads } = {}) {
  const { loadCatalog, downloadItem, podsOfDownload, countInstall, Unreachable } = service;
  const rows = new Map(), listeners = new Set();
  let running = null, disposed = false;
  const emit = () => { if (!disposed) for (const f of [...listeners]) f(); };
  const set = (row, fields) => { Object.assign(row, fields); emit(); };

  /** What is missing now, compared with the rows: new ones are looked for, the ones no longer missing go. */
  function update() {
    if (disposed) return;
    const tracks = new Set(net.catalog.tracks.map((t) => t.file.toUpperCase()));
    const now = missingContent(net.session.state(), { hasTrack: (sit) => tracks.has(String(sit).toUpperCase()), hasTruck: (file) => catalogHasTruck(net.catalog, file) });
    const keys = new Set(now.map((m) => m.key));
    let changed = false;
    for (const [key, row] of rows) {
      if (keys.has(key)) continue;
      // Being downloaded: it ends as it was asked to, and goes then.
      if (row === running?.row) continue;
      rows.delete(key);
      changed = true;
    }
    for (const m of now) {
      const row = rows.get(m.key);
      if (row) {
        row.who = m.who;
        // The host's checksum came, or changed: another item may be the right one.
        if (row.crc !== m.crc) { row.crc = m.crc; if (!BUSY.has(row.state)) look(row); }
        continue;
      }
      const fresh = { ...m, state: "looking", item: null, percent: 0, message: "" };
      rows.set(m.key, fresh);
      changed = true;
      look(fresh);
    }
    if (changed) emit();
  }

  async function look(row, { force = false } = {}) {
    // A newer look at the same row (the host's checksum came) takes over from this one.
    const turn = row.turn = (row.turn ?? 0) + 1;
    set(row, { state: "looking", item: null, message: "" });
    const catalogs = {};
    let unreachable = false, message = "";
    for (const kind of [row.kind, row.kind === "track" ? "truck" : "track"]) {
      try {
        let catalog = await loadCatalog(kind, { force });
        // One kept from before the files were listed says nothing about them.
        if (!listsFiles(catalog) && !force) catalog = await loadCatalog(kind, { force: true });
        if (listsFiles(catalog)) catalogs[kind] = catalog;
        else { unreachable ||= !!catalog.unreachable; message ||= catalog.error ?? ""; }
      } catch (error) {
        unreachable ||= error instanceof Unreachable;
        message ||= error.message;
      }
      if (findItem(row, catalogs)?.installable) break;
    }
    if (disposed || rows.get(row.key) !== row || row.turn !== turn) return;
    const found = findItem(row, catalogs);
    if (!found) return set(row, unreachable ? { state: "unreachable" } : message ? { state: "failed", message } : { state: "none" });
    const verdict = installVerdict(found.item);
    set(row, { item: found.item, differs: mayDiffer(row, found.item), ...(verdict.ok ? { state: "found" } : { state: "cannot", reason: verdict.reason }) });
  }

  /** Download and install a found row's item, after those asked before it. */
  function download(row) {
    if (!row.item || BUSY.has(row.state)) return;
    set(row, { state: "queued", message: "" });
    next();
  }

  async function next() {
    if (running || disposed) return;
    const row = [...rows.values()].find((r) => r.state === "queued");
    if (!row) return;
    const abort = new AbortController();
    running = { row, abort };
    let installed = false;
    try {
      installed = await install(row, abort.signal);
    } catch (error) {
      if (abort.signal.aborted) set(row, { state: "found" });
      else if (error instanceof Unreachable) set(row, { state: "unreachable" });
      else set(row, { state: "failed", message: error.message });
    }
    // The game's list first, then the rows: what was installed is no longer missing.
    if (installed) await afterInstall().catch((error) => set(row, { state: "failed", message: error.message }));
    running = null;
    update();
    next();
  }

  async function install(row, signal) {
    const { item } = row;
    const mounted = await context.assets.call("podList");
    if (nameTaken(item, mounted.map((pod) => pod.name))) { set(row, { state: "taken" }); return false; }
    set(row, { state: "downloading", percent: 0 });
    const bytes = await downloadItem(item, {
      signal,
      onProgress: ({ done, total }) => {
        const percent = total ? Math.min(100, Math.floor((done / total) * 100)) : 0;
        if (percent !== row.percent) set(row, { percent });
      },
    });
    set(row, { state: "checking" });
    const files = await podsOfDownload(item, bytes);
    if (signal.aborted) throw new Error("cancelled");
    set(row, { state: "installing" });
    const done = await context.assets.call("addPods", { files, origin: { site: "mtm2.com", kind: item.kind, id: item.id, sha256: item.sha256, title: item.name } });
    if (done.failed.length) throw new Error(done.failed.join(" "));
    countInstall(item);
    return true;
  }

  /** Stop a row's download, or take it out of the line. The files are being written: too late. */
  function cancel(row) {
    if (row.state === "queued") set(row, { state: "found" });
    else if (running?.row === row && (row.state === "downloading" || row.state === "checking")) running.abort.abort();
  }

  const off = net.session.on("change", update);
  update();
  return {
    rows: () => [...rows.values()],
    update, download, cancel,
    retry: (row) => (row.item && row.state === "failed" ? download(row) : look(row, { force: true })),
    subscribe: (f) => { listeners.add(f); return () => listeners.delete(f); },
    dispose() { disposed = true; off?.(); running?.abort.abort(); listeners.clear(); rows.clear(); },
  };
}
