/* Driver Check-in: editable profile name, skill and truck selection. */
import { el } from "../dom.js";
import { currentDriver, getProfiles, saveProfiles } from "../../app/profile-store.js";
import { saveSettings } from "../../app/settings.js";
import { MAX_NAME_LENGTH, selectOrAddDriver } from "../../game/profile.js";
import { frame } from "../frame.js";
import { createTruckPreview } from "../../render/truck-preview.js";
import { msg } from "../../game/strings.js";
import { truckNotices } from "../../game/truck-missing.js";

const DIFFICULTIES = [msg("Rookie"), msg("Intermediate"), msg("Professional")];

export default async function mount(container, context) {
  const { settings, t } = context;
  const profiles = await getProfiles(context);
  const catalog = await context.assets.call("catalog");
  const trucks = catalog.trucks.filter((truck) => !truck.hidden);
  const names = el("datalist", { id: "driver-names" });
  const message = el("p", { class: "driver-message error", "aria-live": "polite" });
  const name = el("input", {
    type: "text", list: "driver-names", maxlength: MAX_NAME_LENGTH,
    autocomplete: "off", "aria-label": t("Player name"), class: "driver-combo",
  });
  const skill = el("select", { "aria-label": t("Skill level"), class: "driver-skill" },
    ...DIFFICULTIES.map((label, index) => el("option", { value: index }, context.t(label))));
  const truck = el("select", { "aria-label": t("Select truck"), class: "driver-truck" });

  const show = () => {
    const driver = currentDriver(profiles);
    if (!driver.lastTruck && trucks[0]) driver.lastTruck = trucks[0].file;
    names.replaceChildren(...profiles.drivers.map((profile) => el("option", { value: profile.name })));
    name.value = driver.name;
    skill.value = String(settings.difficulty);
    truck.replaceChildren(...trucks.map((item) => el("option", {
      value: item.file, selected: item.file === driver.lastTruck,
    }, item.name)));
  };
  const commitName = () => {
    const error = selectOrAddDriver(profiles, name.value);
    message.textContent = error ? t(error) : "";
    if (!error) saveProfiles(context);
    show();
  };
  name.addEventListener("change", commitName);
  name.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); commitName(); name.blur(); }
  });
  skill.addEventListener("change", () => {
    settings.difficulty = Number(skill.value);
    saveSettings(settings);
    // In a network game the others see the new level (0x10).
    context.net?.session.setSkill(settings.difficulty);
  });
  // The truck turning in the mini garage (render/truck-preview.js).
  const look = context.settings.look === "enhanced" ? "enhanced" : "classic";
  let preview = null, previewRequest = 0;
  try { preview = createTruckPreview({ width: 484, height: 368, look }); } catch { /* no WebGL: no preview */ }
  const builds = new Map();
  const showPreview = async () => {
    if (!preview || !truck.value) return;
    const mine = ++previewRequest;
    try {
      if (!builds.has(truck.value)) builds.set(truck.value, context.assets.call("truckPreview", { file: truck.value }));
      const build = await builds.get(truck.value);
      // A truck built without some of the files it names is logged, once per truck (game/truck-missing.js).
      if (build?.truck) truckNotices([build.truck], t, "preview");
      if (mine === previewRequest) preview.show(build);
    } catch { builds.delete(truck.value); }
  };
  truck.addEventListener("change", () => {
    currentDriver(profiles).lastTruck = truck.value;
    saveProfiles(context);
    context.net?.session.setTruck(truck.value);
    showPreview();
  });
  show();
  showPreview();

  const ui = await frame(container, context, {
    title: msg("Driver Check-in"), backdrop: "DRIVER", current: "drivers",
    labels: [[msg("Player Name"), [35, 134, 184, 18]], [msg("Skill Level"), [35, 195, 184, 18]], [msg("Select Truck"), [354, 134, 242, 18]]],
    regions: {
      name: [35, 154, 184, 32], skill: [35, 215, 184, 32], message: [35, 280, 184, 52],
      truck: [354, 154, 242, 32], preview: [354, 199, 242, 184],
    },
  });
  if (ui.classic) {
    ui.regions.name.append(name, names);
    ui.regions.skill.append(skill);
    ui.regions.message.append(message);
    ui.regions.truck.append(truck);
    if (preview) ui.regions.preview.append(preview.canvas);
  } else {
    ui.regions.name.append(
      el("label", {}, `${t("Player name")} `, name, names), message,
      el("label", {}, `${t("Skill level")} `, skill),
      el("label", {}, `${t("Select truck")} `, truck),
      preview ? el("div", { class: "truck-preview" }, preview.canvas) : el("div", { class: "truck-preview-placeholder" }, t("The truck preview needs WebGL.")),
      el("div", { class: "screen-actions" }, el("button", {
        class: "primary", "data-menu-sound": "STARTOFF", onclick: () => context.router.go("race-select"),
      }, t("Races"))),
    );
  }
  return { unmount() { previewRequest++; preview?.dispose(); ui.unmount?.(); } };
}
