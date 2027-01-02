/* Hall Of Fame: one selected track and the six columns already printed on the classic art. */
import { el } from "../dom.js";
import { getHall, getHallReplayInfos, getProfiles } from "../../app/profile-store.js";
import { showAlert } from "../dialogs.js";
import { currentDriver, driverTruck } from "../../game/profile.js";
import { TOURNAMENT_MODE, topFor, tournamentBoards } from "../../game/hall-of-fame.js";
import { formatRaceTime, ordinal } from "../../game/race-setup.js";
import { classicTime, frame, placeCell } from "../frame.js";
import { msg } from "../../game/strings.js";
import { listedTruck, truckStem } from "../../shared/truck-files.js";
import { trackByKey, trackKey } from "../../shared/track-files.js";
import { physicsModel } from "../../app/settings.js";
import { weatherName } from "../../game/weather.js";
import { hallGhostRaceParams, hallGhostSettings } from "../../app/hall-race.js";
import { loadHallReplay } from "../../app/hall-replays.js";

const DIFFICULTIES = [msg("Rookie"), msg("Intermediate"), msg("Professional")];

/** The board and row the Hall opens on: a race's new place when given, else the last track's first row. */
export function hallOpening(tracks, focusTrack, lastTrack, focusSelected = 0) {
  const track = trackByKey(tracks, focusTrack) ?? trackByKey(tracks, lastTrack) ?? tracks[0];
  return { track, selected: Math.max(0, Math.trunc(Number(focusSelected)) || 0) };
}

export default async function mount(container, context, { track: focusTrack, selected: focusSelected = 0 } = {}) {
  // Loaded here, not at the top: the previews need three.js, which the pure parts of this file do not.
  const { createPreviewSlot } = await import("../truck-preview-slot.js");
  const { t } = context;
  const hall = await getHall(context);
  const catalog = await context.assets.call("catalog");
  const driver = currentDriver(await getProfiles(context));
  const replayInfos = await getHallReplayInfos(context);
  // The tournaments that were finished are listed after the tracks, each a board of points totals.
  const tracks = [...catalog.tracks, ...tournamentBoards(hall).map(({ key, name }) => ({ file: key, name: `${name} (${t("tournament")})`, raceType: TOURNAMENT_MODE }))];
  let { track, selected } = hallOpening(tracks, focusTrack, context.settings.lastTrack, focusSelected);
  const picker = el("select", { "aria-label": t("Tracks"), class: "hall-track" },
    ...tracks.map((item) => el("option", { value: trackKey(item), selected: item === track }, item.name)));
  const table = el("table", { class: "results hall-results" });
  const info = el("div", {}), stats = el("div", {});
  const ghostLine = el("div", { class: "hall-ghost-line" });
  const slot = createPreviewSlot(context, { width: 388, height: 292, mode: "crown" });
  const truckName = (entry) => listedTruck(catalog.trucks, entry.truck)?.name ?? truckStem(entry.truck);
  const time = (seconds) => (ui.art ? classicTime(formatRaceTime(seconds)) : formatRaceTime(seconds));
  const recordingOf = (entry) => (entry?.replay && replayInfos[entry.replay] ? entry.replay : null);
  let rows = [];
  let selectedEntry = null;
  let selectedRecording = null;
  let selectedInfo = null;

  const raceButton = el("button", {
    type: "button", class: "hall-race-ghost", "data-menu-sound": "STARTOFF", onclick: () => raceGhost(),
  }, t("Race Ghost"));

  const renderGhostLine = () => {
    if (!selectedEntry) { ghostLine.replaceChildren(); return; }
    const gs = hallGhostSettings(selectedEntry, selectedInfo, {
      settings: context.settings, track, playerTruck: driverTruck(catalog.trucks.filter((item) => !item.hidden), driver)?.file ?? selectedEntry.truck,
    });
    const parts = [[t("Laps"), String(gs.laps)]];
    if (selectedInfo) {
      parts.push([t("Weather"), t(weatherName(selectedInfo.weather))]);
      parts.push([t("Physics"), t(physicsModel(gs.physics).label)]);
    }
    ghostLine.replaceChildren(...parts.flatMap(([label, value], i) => [
      i ? el("span", { class: "hall-ghost-gap" }, " ") : null,
      el("span", { class: "hall-ghost-label" }, `${label}: `),
      el("span", {}, value),
    ]).filter(Boolean));
  };

  /** The selected entry's details and its crowned truck. */
  const showSelected = (board) => {
    const entry = board[selected];
    selectedEntry = entry ?? null;
    selectedRecording = recordingOf(entry);
    selectedInfo = selectedRecording ? replayInfos[selectedRecording] : null;
    raceButton.disabled = !selectedRecording;
    raceButton.title = selectedRecording ? t("Race Ghost") : t("No recording for this entry");
    const line = (text) => el("div", { class: "winner-line" }, text);
    const stat = (label, value) => el("div", { class: "winner-line" }, el("span", { class: "winner-label" }, `${label}: `), value);
    if (!entry) { info.replaceChildren(); stats.replaceChildren(); slot.show(null); renderGhostLine(); return; }
    info.replaceChildren(line(entry.name), line(truckName(entry)), line(context.t(DIFFICULTIES[entry.difficulty] ?? "")));
    stats.replaceChildren(
      stat(context.t("Points"), String(Number.isFinite(entry.points) ? entry.points : 0)),
      stat(context.t("Fast Lap"), Number.isFinite(entry.fastestLap) && entry.fastestLap > 0 ? time(entry.fastestLap) : ""),
      stat(context.t("Time"), Number.isFinite(entry.time) && entry.time > 0 ? time(entry.time) : ""));
    slot.show(entry.truck ? String(entry.truck) : null);
    renderGhostLine();
  };

  async function watchReplay(id) {
    const entry = rows.find((item) => item.replay === id);
    const replay = entry ? await loadHallReplay(context, entry) : null;
    if (!replay) { await showAlert(t, t("There is no replay to show.")); return; }
    context.router.go("replay", { replay });
  }

  async function raceGhost() {
    if (!selectedEntry || !selectedRecording) return;
    const replay = await loadHallReplay(context, selectedEntry);
    if (!replay) { await showAlert(t, t("There is no replay to show.")); return; }
    const ghostTruck = replay.vehicles?.[0]?.truck ?? selectedEntry.truck;
    const params = hallGhostRaceParams(selectedEntry, { track, replay, trucks: catalog.trucks, driver, settings: context.settings, ghostTruck });
    context.router.reset("race", params, { under: { name: "race-select", params: { mode: track.raceType } } });
  }

  const playIcon = () => el("button", {
    type: "button", class: "hall-play", disabled: true, "aria-label": t("No recording for this entry"),
  }, el("span", { class: "hall-play-icon" }));

  const show = (classic = false) => {
    rows = track ? topFor(hall, trackKey(track), track.raceType) : [];
    selected = Math.min(selected, Math.max(0, rows.length - 1));
    showSelected(rows);
    const head = classic ? [] : [el("thead", {}, el("tr", {}, ...[msg("Place"), msg("Player"), msg("Truck"), msg("Skill Level"), msg("Points"), msg("Time"), msg("Fast Lap")].map((label) => el("th", {}, t(label)))))];
    table.replaceChildren(
      ...head, el("tbody", {}, ...rows.map((entry, index) => {
        const recording = recordingOf(entry);
        const play = playIcon();
        play.disabled = !recording;
        const playText = recording ? t("Watch this replay") : t("No recording for this entry");
        play.title = playText;
        play.setAttribute("aria-label", playText);
        play.onclick = (event) => { event.stopPropagation(); if (recording) watchReplay(recording); };
        const lapText = Number.isFinite(entry.fastestLap) && entry.fastestLap > 0 ? time(entry.fastestLap) : "";
        const totalText = Number.isFinite(entry.time) && entry.time > 0 ? time(entry.time) : "";
        const classicTimeText = Number.isFinite(entry.fastestLap) && entry.fastestLap > 0
          ? time(entry.fastestLap) : (Number.isFinite(entry.time) && entry.time > 0 ? time(entry.time) : "");
        const cells = classic
          ? [
            placeCell(context.assets, index + 1, t(ordinal(index + 1))),
            el("td", {}, entry.name),
            el("td", {}, truckName(entry)),
            el("td", {}, context.t(DIFFICULTIES[entry.difficulty] ?? "")),
            el("td", {}, Number.isFinite(entry.points) && entry.points > 0 ? String(entry.points) : ""),
            el("td", { class: "hall-time" }, el("span", { class: "hall-time-text" }, classicTimeText), play),
          ]
          : [
            el("td", {}, t(ordinal(index + 1))),
            el("td", {}, entry.name),
            el("td", {}, truckName(entry)),
            el("td", {}, context.t(DIFFICULTIES[entry.difficulty] ?? "")),
            el("td", {}, Number.isFinite(entry.points) && entry.points > 0 ? String(entry.points) : ""),
            el("td", {}, totalText),
            el("td", { class: "hall-time hall-lap" }, el("span", { class: "hall-time-text" }, lapText), play),
          ];
        return el("tr", {
          class: index === selected ? "selected" : null,
          tabindex: "0",
          onclick: () => { selected = index; show(classic); },
          ondblclick: () => { if (recording) watchReplay(recording); },
          onkeydown: (event) => {
            if (event.key === "Enter" && recording) { event.preventDefault(); watchReplay(recording); }
            else if (event.key === " ") { event.preventDefault(); selected = index; show(classic); }
          },
        }, ...cells);
      })),
    );
    renderGhostLine();
  };
  const revealSelected = () => {
    const row = table.querySelector("tr.selected");
    if (row && ui.art) ui.regions.table.scrollTop = Math.max(0, row.offsetTop + row.offsetHeight - ui.regions.table.clientHeight);
  };
  picker.addEventListener("change", () => {
    track = trackByKey(tracks, picker.value) ?? track;
    selected = 0;
    show(ui.art);
    revealSelected();
  });

  const ui = await frame(container, context, {
    title: msg("Hall Of Fame"), backdrop: "HALLFAME", bar: "hall",
    modernRegions: { hallPreview: [398, 75, 194, 146] },
    regions: {
      hallInfo: [62, 137, 160, 80], hallStats: [227, 137, 150, 80], hallPreview: [397, 74, 194, 145],
      hallGhost: [62, 209, 360, 20], table: [29, 264, 582, 124], tracks: [82, 401, 181, 25],
    },
  });
  show(ui.art);
  if (ui.art) {
    ui.regions.hallInfo.append(info);
    ui.regions.hallStats.append(stats);
    ui.regions.hallGhost.append(ghostLine);
    if (slot.canvas) ui.regions.hallPreview.append(slot.canvas);
    ui.regions.table.append(table);
    ui.regions.tracks.append(picker);
    ui.regions.table.parentElement.append(raceButton);
    revealSelected();
  } else {
    ui.regions.tracks.remove();
    const actions = el("div", { class: "screen-actions hall-actions" }, raceButton);
    ui.regions.hallInfo.append(info);
    ui.regions.hallStats.append(stats);
    ui.regions.hallGhost.append(ghostLine);
    if (slot.canvas) ui.regions.hallPreview.append(slot.canvas);
    ui.regions.table.append(el("label", {}, `${t("Tracks")} `, picker), table, actions);
  }
  return { unmount() { slot.dispose(); ui.unmount?.(); } };
}
