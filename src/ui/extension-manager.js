/*
  The Extension Manager (Options, Extensions; docs/EXTENSIONS.md): every extension in one list by name, built in or imported,
  and beside it the chosen one: its switch, category, version, author, the games it works in and, under those, its settings.

  The switches and settings are the Options draft's, stored with Save like every other option. Importing and removing
  change the mounted archives, so they act at once, as the POD manager does (an extension's POD is listed there too).
*/
import { el } from "./dom.js";
import { showConfirm } from "./dialogs.js";
import { expandZips } from "./pod-manager.js";
import { refreshAfterPodChange } from "./pod-refresh.js";
import { VERSION } from "../app/version.js";
import { languageOf, physicsModel } from "../app/settings.js";
import { EXTENSIONS, optionsOf, setExtensionSetting, settingsForExtension } from "../game/extensions/loader.js";
import { GAME_NAMES, THIS_GAME, chosenSettings, readTranslations, settingAvailable, whyNot, withTruck, worksWith } from "../game/extensions/format.js";
import { extensionEnabled, inConflict, setExtensionEnabled } from "../game/extensions/mutators.js";
import { msg } from "../game/strings.js";

const NOT_IN_RACE = msg("Not while a race is on");

function pickExtensionFiles() {
  return new Promise((resolve) => {
    const input = el("input", { type: "file", multiple: true, accept: ".pod,.zip" });
    input.addEventListener("change", () => resolve([...(input.files ?? [])]), { once: true });
    input.addEventListener("cancel", () => resolve([]), { once: true });
    input.click();
  });
}

/**
 * The manager's element and what the Options panel asks of it. `settings` is the panel's draft, `save` says it changed,
 * `row` builds an option's row. `only` opens on that extension (the Races screen's button beside Mode).
 */
export function createExtensionManager(context, { settings, save, row, t, inRace = false, only = null }) {
  const builtIn = EXTENSIONS.map((extension) => ({ key: extension.id, id: extension.id, builtIn: true, manifest: extension, kind: "mode", words: {} }));
  let imported = [], trucks = [], busy = false;
  /** The truck whose own settings are shown, by extension: none for those of all trucks. */
  const shownTruck = new Map();
  let selected = only ?? context.optionsExtension ?? null;
  const list = el("div", { class: "ext-list-items" });
  const detail = el("div", { class: "ext-detail" });
  const status = el("p", { class: "muted ext-status", role: "status" });
  const importButton = el("button", { type: "button", class: "ext-import", "data-menu-sound": "STARTOFF", onclick: () => run(importFiles), disabled: inRace,
    title: t(inRace ? NOT_IN_RACE : msg("Add extensions from POD files, or ZIP files that hold them")) }, t("Import..."));
  const element = el("div", { class: "ext-manager" }, el("div", { class: "ext-list" }, list, importButton, status), detail);

  /** An extension's own text: its LANG.JSON's words first, then the game's. */
  const say = (item, text) => item.words[text] ?? t(text);
  const nameOf = (item) => (item.manifest ? say(item, item.manifest.name) : item.folder.toUpperCase());
  /** Every extension by its shown name, whatever its category or source. */
  const all = () => [...builtIn, ...imported].sort((a, b) => nameOf(a).localeCompare(nameOf(b), languageOf(settings)));
  const problemOf = (item) => (item.builtIn ? null : whyNot(item, VERSION));
  const isOn = (item) => !problemOf(item) && extensionEnabled(settings, item.id);
  const ownOf = (item, file) => settings.extensionTrucks?.[item.id]?.[file];
  const valuesOf = (item, file = null) => (item.builtIn ? settingsForExtension(settings, item.manifest)
    : chosenSettings(item.manifest.settings, withTruck(item.manifest.settings, settings.extensions?.[item.id], file && ownOf(item, file))));
  /** A truck's own value of a setting; undefined puts it back on that of all trucks. */
  function setOwn(item, file, key, value) {
    const mine = { ...ownOf(item, file), [key]: value };
    if (value === undefined) delete mine[key];
    const files = { ...settings.extensionTrucks?.[item.id], [file]: mine };
    if (!Object.keys(mine).length) delete files[file];
    settings.extensionTrucks = { ...settings.extensionTrucks, [item.id]: files };
  }

  async function load() {
    const records = await context.assets.call("extensions");
    if (records.some((r) => r.manifest?.settings.some((s) => s.perTruck))) trucks = (await context.assets.call("catalog")).trucks.filter((x) => !x.hidden);
    const language = languageOf(settings);
    imported = records.map((r) => ({ ...r, key: `${r.pod.key}/${r.folder}`, builtIn: false, kind: r.manifest?.kind === "mode" ? "mode" : "mutator", words: r.words ? readTranslations(r.words, language) : {} }));
  }

  function draw() {
    // Before the PODs are read, one of theirs is not there to show yet: it stays the choice.
    const items = all(), found = items.find((i) => i.key === selected), item = found ?? items[0];
    if (found) context.optionsExtension = selected;
    list.replaceChildren(...items.map((i) => {
      const problem = problemOf(i);
      return el("button", {
        type: "button", class: `ext-item${i === item ? " selected" : ""}${isOn(i) ? "" : " off"}`, "aria-current": i === item ? "true" : null, title: problem ? t(...problem) : null,
        onclick: () => { selected = i.key; draw(); list.querySelector(".selected")?.focus(); },
      }, el("span", { class: "ext-item-name" }, nameOf(i)), el("span", { class: "ext-item-state" }, problem ? t("Cannot be used") : isOn(i) ? t("On") : t("Off")));
    }));
    detail.replaceChildren(...description(item).filter(Boolean));
  }

  function setOn(item, on) {
    setExtensionEnabled(settings, item.id, on);
    // Two that cannot run side by side: the one just switched on stays.
    if (on && !item.builtIn) for (const other of imported) if (other.manifest && other.id !== item.id && isOn(other) && inConflict(item.manifest, other.manifest)) setExtensionEnabled(settings, other.id, false);
    save();
    draw();
    detail.querySelector(".ext-switch button")?.focus();
  }

  function description(item) {
    const { manifest } = item, problem = problemOf(item);
    const facts = [], fact = (label, value) => facts.push(el("dt", {}, t(label)), el("dd", {}, value));
    fact(msg("Category"), t(item.kind === "mode" ? msg("Racing mode") : msg("Mutator")));
    if (item.builtIn) {
      fact(msg("Version"), VERSION);
      fact(msg("Author"), t("OpenMTM2 Project"));
      fact(msg("Source"), t("Built into the game"));
    } else {
      if (manifest?.version) fact(msg("Version"), manifest.version);
      if (manifest?.author) fact(msg("Author"), manifest.author);
      fact(msg("Source"), item.pod.name);
    }
    if (!item.builtIn && manifest && !item.problem) {
      const games = !manifest.games ? [el("span", {}, t("Its author gave no game versions"))] : Object.entries(GAME_NAMES).map(([game, name]) => {
        const range = manifest.games[game];
        const text = !range ? t("<<1>>: no", name) : range.min && range.max ? t("<<1>>: <<2>> to <<3>>", name, range.min, range.max)
          : range.min ? t("<<1>>: <<2>> and later", name, range.min) : range.max ? t("<<1>>: up to <<2>>", name, range.max) : t("<<1>>: every version", name);
        // This game's row says whether it fits; the other game's version is not known here.
        const fits = game === THIS_GAME ? worksWith(manifest, VERSION) : null;
        return el("span", { class: fits === null ? null : fits ? "ext-fits" : "ext-unfit" }, text);
      });
      fact(msg("Works with"), games);
      fact(msg("Physics"), manifest.physics ? manifest.physics.map((id) => t(physicsModel(id).label)).join(", ") : t("All"));
      fact(msg("Changes"), t({ player: msg("Your truck"), computers: msg("The computer trucks"), all: msg("Every truck") }[manifest.affects]));
      const against = imported.filter((other) => other.manifest && !other.problem && inConflict(manifest, other.manifest));
      if (against.length) fact(msg("Does not run beside"), against.map(nameOf).join(", "));
    }
    const settable = optionsOf(manifest).length > 0 && !item.problem;
    const withMine = el("input", { type: "checkbox", class: "opt-switch" });
    return [
      el("div", { class: "ext-title" },
        el("h2", {}, nameOf(item)),
        el("div", { class: "ext-switch" }, el("span", {}, isOn(item) ? t("On") : t("Off")),
          el("button", { type: "button", disabled: !!problem, onclick: () => setOn(item, !isOn(item)) }, isOn(item) ? t("Disable") : t("Enable")))),
      problem && el("p", { class: "ext-problem" }, t(...problem)),
      manifest?.description && el("p", {}, say(item, manifest.description)),
      el("dl", { class: "ext-facts" }, ...facts),
      item.kind === "mutator" && !problem && el("p", { class: "muted" }, t("Mutators run in single races. They are off in online rooms, tournaments, drag weekends and the demo, and a race with one is not entered in the Hall of Fame.")),
      inRace && el("p", { class: "muted" }, t("Changes here apply from the next race.")),
      settable && configuration(item),
      settable && !item.builtIn && !item.hiddenBy && el("label", { class: "ext-export-mine" }, withMine, el("span", {}, t("Export with my settings as its defaults"))),
      !item.builtIn && el("div", { class: "opt-actions ext-actions" },
        !item.problem && !item.hiddenBy && el("button", { type: "button", onclick: () => run(() => exportItem(item, withMine.checked)) }, t("Export...")),
        el("button", { type: "button", class: "danger", disabled: inRace || !item.pod.removable, onclick: () => run(() => remove(item)),
          title: t(inRace ? NOT_IN_RACE : item.pod.removable ? msg("Delete its POD from this browser") : msg("Its POD is part of the install: the POD manager unmounts it")) }, t("Remove"))),
    ];
  }

  /** The rows of the settings its manifest declares, but for a mode's length. One whose `enabledBy` is off is greyed out and shown off, its own choice kept for when that is on again. */
  function configuration(item) {
    const { manifest } = item, dependents = [], perTruck = !item.builtIn && trucks.length > 0 && manifest.settings.some((s) => s.perTruck);
    const file = perTruck ? shownTruck.get(item.id) ?? null : null;
    const refresh = () => {
      const now = valuesOf(item, file);
      for (const { spec, input } of dependents) {
        const available = settingAvailable(manifest.settings, now, spec);
        input.disabled = !available;
        input.checked = available && !!now[spec.key];
      }
    };
    const change = (spec, value) => {
      if (file) setOwn(item, file, spec.key, value); else setExtensionSetting(settings, manifest, spec.key, value);
      save();
      refresh();
      if (file) redraw(spec.key);
    };
    /** Draw the page again and go on where the player was. */
    const redraw = (key) => { draw(); detail.querySelector(`[data-setting="${key}"] :is(input, select)`)?.focus(); };
    const label = (spec) => say(item, spec.label), aria = (spec) => `${nameOf(item)}: ${label(spec)}`;
    const now = valuesOf(item, file);
    /** A setting's row; one a truck has of its own has the way back to that of all trucks. */
    const settingRow = (spec, input) => {
      const own = file && ownOf(item, file)?.[spec.key] !== undefined;
      return el("div", { class: "ext-setting", "data-setting": spec.key }, row(label(spec), !own ? input : el("span", {}, input,
        el("button", { type: "button", class: "ext-own", title: t("Use the setting for all trucks"), onclick: () => { setOwn(item, file, spec.key, undefined); save(); redraw(spec.key); } }, t("Reset")))));
    };
    const rows = optionsOf(manifest).filter((spec) => !file || spec.perTruck).map((spec) => {
      const current = now[spec.key];
      if (spec.type === "number") {
        const input = el("input", {
          type: "number", min: spec.min, max: spec.max, step: spec.step ?? 1, value: current, "aria-label": aria(spec),
          onchange: (event) => {
            // Whole numbers unless the setting has a finer step (Freestyle's trick physics).
            const raw = Number(event.target.value);
            const typed = spec.step ? Number((Math.round(raw / spec.step) * spec.step).toFixed(4)) : Math.trunc(raw);
            const value = Math.max(spec.min, Math.min(spec.max, Number.isFinite(typed) && event.target.value !== "" ? typed : spec.default));
            event.target.value = String(value);
            change(spec, value);
          },
        });
        // The unit after the box ("minutes"), where there is one.
        return settingRow(spec, spec.suffix ? el("span", {}, input, ` ${say(item, spec.suffix)}`) : input);
      }
      if (spec.type === "boolean") {
        const input = el("input", { type: "checkbox", class: "opt-switch", checked: !!current, "aria-label": aria(spec), onchange: (event) => change(spec, !!event.target.checked) });
        if (spec.enabledBy) dependents.push({ spec, input });
        return settingRow(spec, input);
      }
      return settingRow(spec, el("select", { "aria-label": aria(spec), onchange: (event) => change(spec, event.target.value) },
        ...spec.options.map((option) => el("option", { value: option.value, selected: option.value === current }, say(item, option.label)))));
    });
    refresh();
    // The trucks with settings of their own are marked, so they can be found again.
    const truckRow = perTruck && row(t("Settings for"), el("select", { "aria-label": `${nameOf(item)}: ${t("Settings for")}`, class: "ext-truck",
      onchange: (event) => { shownTruck.set(item.id, event.target.value || null); draw(); detail.querySelector(".ext-truck")?.focus(); } },
      el("option", { value: "", selected: !file }, t("All trucks")),
      ...trucks.map((x) => { const key = x.file.toUpperCase(); return el("option", { value: key, selected: key === file }, ownOf(item, key) ? `${x.name} *` : x.name); })));
    return el("div", { class: "ext-panel" }, ...(truckRow ? [truckRow] : []), ...rows);
  }

  /** One change at a time, its trouble said under the list. */
  async function run(work) {
    if (busy) return;
    busy = true;
    importButton.disabled = true;
    status.textContent = "";
    try {
      await work();
    } catch (error) {
      status.textContent = error.message;
    }
    busy = false;
    importButton.disabled = inRace;
  }

  async function changedPods() {
    await load();
    draw();
    await refreshAfterPodChange(context);
  }

  async function importFiles() {
    const picked = await pickExtensionFiles();
    if (!picked.length) return;
    const { files, problems } = await expandZips(picked, t);
    const wanted = [], replaced = new Set(), names = [];
    for (const [i, found] of (await context.assets.call("inspectExtensions", { files })).entries()) {
      if (found.error) { problems.push(`${found.file}: ${found.error}`); continue; }
      if (!found.extensions.length) { problems.push(t("<<1>> holds no extension. Tracks and trucks are added in the POD manager.", found.file)); continue; }
      const bad = found.extensions.filter((e) => e.problem);
      if (bad.length === found.extensions.length) { problems.push(...bad.map((e) => `${found.file}: ${t(...e.problem)}`)); continue; }
      let take = true;
      for (const { id, manifest, problem } of found.extensions) {
        // The same file name is replaced by itself (worker/addon-store.js `addPods`).
        const old = !problem && imported.find((o) => o.id === id && !o.problem && !o.hiddenBy && o.pod.name.toUpperCase() !== found.file.toUpperCase());
        if (!old || !old.pod.removable || old.otherFiles > 0) continue;
        if (await showConfirm(t, t("<<1>> <<2>> is already here, from <<3>>.\n\nReplace it with version <<4>>?", nameOf(old), old.manifest.version, old.pod.name, manifest.version))) replaced.add(old.pod.key);
        else take = false;
      }
      if (!take) continue;
      wanted.push(files[i]);
      names.push(...found.extensions.filter((e) => !e.problem).map((e) => e.id));
    }
    if (wanted.length) {
      const done = await context.assets.call("addPods", { files: wanted });
      problems.push(...done.failed);
      for (const key of replaced) await context.assets.call("removePod", { key });
      for (const id of names) if (!extensionEnabled(settings, id)) { setExtensionEnabled(settings, id, true); save(); }
      await load();
      selected = imported.find((i) => names.includes(i.id) && !i.hiddenBy)?.key ?? selected;
      draw();
      await refreshAfterPodChange(context);
    }
    status.textContent = problems.join(" ");
  }

  async function remove(item) {
    const pod = (await context.assets.call("podList")).find((p) => p.key === item.pod.key);
    const also = [
      ...imported.filter((i) => i.pod.key === item.pod.key && i !== item).map(nameOf),
      pod?.tracks && t("tracks: <<1>>", pod.tracks), pod?.trucks && t("trucks: <<1>>", pod.trucks),
    ].filter(Boolean);
    const lines = [t("Remove <<1>>? Its file, <<2>>, is deleted from this browser.", nameOf(item), item.pod.name)];
    if (also.length) lines.push(t("The file also holds these, which go with it: <<1>>.", also.join(", ")));
    if (!await showConfirm(t, lines.join("\n\n"))) return;
    await context.assets.call("removePod", { key: item.pod.key });
    await changedPods();
  }

  async function exportItem(item, withMine) {
    const { name, bytes } = await context.assets.call("exportExtension", { id: item.id, settings: withMine ? settings.extensions?.[item.id] ?? {} : null });
    const link = el("a", { href: URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })), download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }

  draw();
  const loaded = load().then(draw).catch((error) => { status.textContent = error.message; });
  return {
    element,
    /** Every imported mutator off in the draft: what the game's own presets ask for. */
    async mutatorsOff() {
      await loaded;
      for (const item of imported) if (item.id && item.kind === "mutator") setExtensionEnabled(settings, item.id, false);
      save();
      draw();
    },
  };
}
