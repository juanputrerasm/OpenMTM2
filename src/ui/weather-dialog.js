/*
  "Custom..." of the Races screen's weather list: the weather and the time of day chosen apart, as Community Patch 4 beta
  0.56 has them (docs/CP4_056_FEATURES.md 4.1), of those the track allows (game/weather.js `allowedPairs`), and Sunrise where
  it has both Day and Dusk.
*/
import { el } from "./dom.js";
import { SUNRISE_NAME, TIME_NAMES, WEATHER_NAMES, allowedPairs, isSunrise, plainWeather, sceneWeather, timeOf, timeOfDayFor, weatherCode } from "../game/weather.js";

/** Ask for a weather and a time, `current` the number to start from. The number chosen (at Sunrise the scene's, `isSunrise`), or null when cancelled. */
export function chooseWeather(t, { mask, current = 0 }) {
  const { skies, times } = allowedPairs(mask);
  // Sunrise comes after Day, by the place after the other times.
  const SUNRISE = TIME_NAMES.length, hours = timeOfDayFor("sunrise", mask) === "sunrise" ? times.flatMap((time) => (time === 0 ? [0, SUNRISE] : [time])) : times;
  const list = (label, values, names, chosen) => el("select", { "aria-label": label },
    ...values.map((value) => el("option", { value, selected: value === chosen }, t(names[value]))));
  const sky = list(t("Weather"), skies, WEATHER_NAMES, plainWeather(current)), time = list(t("Time of day"), hours, [...TIME_NAMES, SUNRISE_NAME], isSunrise(current) ? SUNRISE : timeOf(current));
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
      if (dialog.returnValue !== "ok") resolve(null);
      else if (Number(time.value) === SUNRISE) resolve(sceneWeather("sunrise", Number(sky.value)));
      else resolve(weatherCode(Number(sky.value), Number(time.value)));
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  });
}
