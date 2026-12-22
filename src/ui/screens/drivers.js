/* Driver Check-in: editable profile name, skill and truck selection. */
import { el } from "../dom.js";
import { currentDriver, getProfiles, saveProfiles } from "../../app/profile-store.js";
import { saveSettings } from "../../app/settings.js";
import { MAX_NAME_LENGTH, selectOrAddDriver } from "../../game/profile.js";
import { frame } from "../frame.js";
import { captionedMenu, comboBox } from "../combo.js";
import { createTruckPreview } from "../../render/truck-preview.js";
import { msg } from "../../game/strings.js";
import { truckNotices } from "../../game/truck-missing.js";
import { listedTruck } from "../../shared/truck-files.js";

const DIFFICULTIES = [msg("Rookie"), msg("Intermediate"), msg("Professional")];

/** A vehicle's game as the catalogue names it: MTM2 for MTM's own trucks (OpenMetalCrush's `truck_kind`). */
export function truckKind(truck) {
  return !truck?.game || truck.game === "MTM" ? "MTM2" : truck.game;
}

/** A POD's path cut to its last two folders: "../games/evo2/truck.pod" (OpenMetalCrush's `short_pod_path`). */
export function shortPodPath(path) {
  const parts = String(path ?? "").split(/[\\/]+/).filter(Boolean);
  return parts.length > 3 ? `../${parts.slice(-3).join("/")}` : parts.join("/");
}

/**
 * The modern stage (OpenMetalCrush's, user 2026-12-14): the name and skill on the left, moved up to meet the truck's list
 * and its garage, which take the whole right of the screen down to the line Races' last row ends on (y 376).
 */
const MODERN_REGIONS = {
  name: [24, 92, 196, 26], skill: [24, 156, 196, 26], message: [24, 196, 196, 52],
  truck: [240, 92, 376, 26], preview: [240, 124, 376, 252],
};
const MODERN_LABELS = [[msg("Player Name"), [24, 72, 196, 18]], [msg("Skill Level"), [24, 136, 196, 18]], [msg("Select Truck"), [240, 72, 376, 18]]];

export default async function mount(container, context) {
  const { settings, t } = context;
  const profiles = await getProfiles(context);
  const catalog = await context.assets.call("catalog");
  const trucks = catalog.trucks.filter((truck) => !truck.hidden);
  const message = el("p", { class: "driver-message error", "aria-live": "polite" });
  const commitName = (text) => {
    const error = selectOrAddDriver(profiles, text);
    message.textContent = error ? t(error) : "";
    if (!error) saveProfiles(context);
    show();
  };
  // The drivers' names drop just under the name box (a combo box; a name picked or typed checks that driver in).
  const name = comboBox({
    label: t("Player name"), maxlength: MAX_NAME_LENGTH, className: "driver-combo",
    onPick: (index) => commitName(profiles.drivers[index]?.name ?? ""),
    onEnter: (text) => commitName(text),
  });
  const skill = el("select", { "aria-label": t("Skill level"), class: "driver-skill" },
    ...DIFFICULTIES.map((label, index) => el("option", { value: index }, context.t(label))));
  // The truck's list filters as it is typed, and by its game with Type (modern stage).
  let truckType = null, listed = trucks;
  let selected = "";
  const truck = comboBox({
    label: t("Select truck"), filter: true, className: "driver-truck",
    onPick: (index) => chooseTruck(listed[index]?.file),
  });
  const typeMenu = captionedMenu({
    caption: t("Type"), all: t("All"),
    choices: () => [...new Set(trucks.map(truckKind))].sort(),
    onChange: (value) => { truckType = value; show(); },
  });
  const plate = el("div", { class: "driver-truck-plate" });

  const show = () => {
    const driver = currentDriver(profiles);
    if (!driver.lastTruck && trucks[0]) driver.lastTruck = trucks[0].file;
    name.set(profiles.drivers.map((profile) => profile.name), driver.name);
    skill.value = String(settings.difficulty);
    listed = truckType ? trucks.filter((item) => truckKind(item) === truckType) : trucks;
    const current = listedTruck(trucks, driver.lastTruck) ?? trucks[0];
    selected = current?.file ?? "";
    truck.set(listed.map((item) => item.name), current?.name ?? "");
    // The vehicle's game and its POD, inside the garage's bottom left corner.
    plate.replaceChildren(
      el("div", {}, `${t("Type")}: ${current ? truckKind(current) : ""}`),
      el("div", {}, `${t("Pod")}: ${current ? shortPodPath(current.pod) : ""}`),
    );
    plate.hidden = !current;
  };
  skill.addEventListener("change", () => {
    settings.difficulty = Number(skill.value);
    saveSettings(settings);
    // In a network game the others see the new level (0x10).
    context.net?.session.setSkill(settings.difficulty);
  });
  const chooseTruck = (file) => {
    if (!file) return;
    currentDriver(profiles).lastTruck = file;
    saveProfiles(context);
    context.net?.session.setTruck(file);
    show();
    showPreview();
  };
  show();

  const ui = await frame(container, context, {
    title: msg("Driver Check-in"), backdrop: "DRIVER", current: "drivers",
    labels: [[msg("Player Name"), [35, 134, 184, 18]], [msg("Skill Level"), [35, 195, 184, 18]], [msg("Select Truck"), [354, 134, 242, 18]]],
    modernLabels: MODERN_LABELS,
    regions: {
      name: [36, 160, 181, 26], skill: [36, 221, 181, 26], message: [35, 280, 184, 52],
      truck: [355, 160, 239, 25], preview: [355, 201, 239, 180],
    },
    modernRegions: MODERN_REGIONS,
  });
  // The truck turning in the mini garage (render/truck-preview.js), at twice its opening's size.
  const look = context.settings.look === "enhanced" ? "enhanced" : "classic";
  const opening = ui.art ? [239, 180] : MODERN_REGIONS.preview.slice(2);
  let preview = null, previewRequest = 0;
  try { preview = createTruckPreview({ width: opening[0] * 2, height: opening[1] * 2, look }); } catch { /* no WebGL: no preview */ }
  const builds = new Map();
  const showPreview = async () => {
    if (!preview || !selected) return;
    const file = selected;
    const mine = ++previewRequest;
    try {
      if (!builds.has(file)) builds.set(file, context.assets.call("truckPreview", { file }));
      const build = await builds.get(file);
      // A truck built without some of the files it names is logged, once per truck (game/truck-missing.js).
      if (build?.truck) truckNotices([build.truck], t, "preview");
      if (mine === previewRequest) preview.show(build);
    } catch { builds.delete(file); }
  };
  ui.regions.name.append(name.element);
  ui.regions.skill.append(skill);
  ui.regions.message.append(message);
  ui.regions.truck.append(truck.element);
  if (!ui.art) {
    ui.regions.truck.classList.add("driver-truck-row");
    ui.regions.truck.append(typeMenu.element);
  }
  if (preview) ui.regions.preview.append(preview.canvas);
  if (!ui.art) ui.regions.preview.append(plate);
  showPreview();
  return { unmount() { previewRequest++; name.close(); truck.close(); typeMenu.close(); preview?.dispose(); ui.unmount?.(); } };
}
