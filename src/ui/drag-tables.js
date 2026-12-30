/*
  A drag weekend's drivers and its bracket as tables, for the weekend's own screen (ui/screens/drag-event.js)
  and an online room's (ui/screens/net-weekend.js).
*/
import { el } from "./dom.js";
import { finalOrder, roundName } from "../game/events/drag-event.js";
import { msg } from "../game/strings.js";

/** Seconds to hundredths, "" for none. */
export const seconds = (value) => (value === null || value === undefined ? "" : value.toFixed(2));

/** The drivers in their order: seed, qualifying time, best pass, and where they stand. `mine`: whose rows are marked. */
export function driversTable(event, trucks, t, mine = (i) => event.drivers[i].player) {
  const truckName = (file) => trucks.find((x) => x.file === file)?.name ?? file;
  const standing = (i) => (i === event.winner ? t("Winner") : event.drivers[i].out !== null ? t("Out: <<1>>", roundName(event, event.drivers[i].out, t)) : "");
  return el("table", { class: "results drag-event-table" },
    el("thead", {}, el("tr", {}, ...["", msg("Driver"), msg("Truck"), msg("Seed"), msg("Qualify"), msg("Best"), ""].map((h) => el("th", {}, h && t(h))))),
    el("tbody", {}, ...finalOrder(event).map((i, k) => {
      const d = event.drivers[i];
      return el("tr", { class: mine(i) ? "player" : null },
        ...[String(k + 1), d.name, truckName(d.truck), String(d.seed), d.qualify === null ? t("no time") : seconds(d.qualify), seconds(d.best), standing(i)]
          .map((cell) => el("td", {}, cell)));
    })));
}

/** The bracket: a column a round, each pairing its two drivers with their seeds and times. `current`: the pairing marked, `{ round, pair }`. */
export function bracketTable(event, t, { current = null, mine = (i) => event.drivers[i].player } = {}) {
  const line = (entry, slot) => {
    const driver = entry.drivers[slot];
    const time = entry.how === "bye" ? "" : entry.how === "forfeit" ? (entry.dq[slot] ? t("left") : "") : entry.dq[slot] ? "DQ" : seconds(entry.times[slot]);
    return el("div", { class: `drag-pair-line${entry.over && entry.winner === slot ? " won" : ""}${driver !== null && mine(driver) ? " player" : ""}` },
      el("span", {}, driver === null ? (entry.how === "bye" ? t("bye") : "") : `${event.drivers[driver].seed}. ${event.drivers[driver].name}`), el("span", {}, time));
  };
  return el("div", { class: "drag-bracket" }, ...event.bracket.map((entries, r) => el("div", { class: "drag-round" },
    el("h2", {}, roundName(event, r, t)),
    ...entries.map((entry, p) => el("div", { class: `drag-pair${current && current.round === r && current.pair === p ? " current" : ""}` }, line(entry, 0), line(entry, 1))))));
}
