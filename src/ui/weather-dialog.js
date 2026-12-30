/*
  "Custom..." of the Races screen's weather list: the weather and the time of day chosen apart, as Community Patch 4 beta
  0.56 has them (docs/CP4_056_FEATURES.md 4.1), of those the track allows (game/weather.js `allowedPairs`).
*/
import { el } from "./dom.js";
import { TIME_NAMES, WEATHER_NAMES, allowedPairs, plainWeather, timeOf, weatherCode } from "../game/weather.js";

/** Ask for a weather and a time, `current` the number to start from. The number chosen, or null when cancelled. */
export function chooseWeather(t, { mask, current = 0 }) {
  const { skies, times } = allowedPairs(mask);
  const list = (label, values, names, chosen) => el("select", { "aria-label": label },
    ...values.map((value) => el("option", { value, selected: value === chosen }, t(names[value]))));
  const sky = list(t("Weather"), skies, WEATHER_NAMES, plainWeather(current)), time = list(t("Time of day"), times, TIME_NAMES, timeOf(current));
  return new Promise((resolve) => {
    const dialog = el("dialog", { class: "opponents-modal weather-modal", "aria-label": t("Time & Weather") },
      el("h1", {}, t("Time & Weather")),
      el("label", { class: "form-row" }, `${t("Time of day")} `, time),
      el("label", { class: "form-row" }, `${t("Weather")} `, sky),
      el("div", { class: "screen-actions" },
        el("button", { onclick: () => dialog.close() }, t("Cancel")),
        el("button", { class: "primary", onclick: () => dialog.close("ok") }, t("OK"))));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "ok" ? weatherCode(Number(sky.value), Number(time.value)) : null);
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  });
}
