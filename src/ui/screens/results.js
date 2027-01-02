/*
  Results: each truck's place, time, best lap and laps (MONSTER_EXE_ANALYSIS.md 6), in the
  race order the simulation settled. A headset shows the same table on a board, with the ways
  on from here (docs/VR.md, "Between races").
*/
import { el } from "../dom.js";
import { formatRaceTime, ordinal } from "../../game/race-setup.js";
import { currentDriver, getHall, getProfiles, saveHall, saveProfiles } from "../../app/profile-store.js";
import { prepareHallReplayId, writeHallReplayEntry } from "../../app/hall-replays.js";
import { addEntry } from "../../game/hall-of-fame.js";
import { recordRace } from "../../game/profile.js";
import { raceFromBoard } from "../../app/vr-lobby.js";
import { createMenu } from "../../game/vr/menu.js";
import { racePoints } from "../../game/race-points.js";
import { classicTime, placeCell, frame, uiImageUrl } from "../frame.js";
import { takeRace } from "../../app/tournament.js";
import { isExtensionMode } from "../../game/extensions/loader.js";
import { msg } from "../../game/strings.js";
import { trackKey } from "../../shared/track-files.js";

const DIFFICULTIES = [msg("Rookie"), msg("Intermediate"), msg("Professional")];

/**
 * The seven cells under the headings already painted into RESULTS.BMP. An extension shows its score
 * and its length (`row.raceTime`) as a Rumble shows its own.
 */
export function winnerCells(row, { summit = false, extension = false, laps = 1, difficulty = 1, points = null } = {}) {
  return [
    ordinal(row.place), row.name, row.truckName, DIFFICULTIES[difficulty] ?? DIFFICULTIES[1],
    row.scoreText ?? (summit || extension ? String(Math.round(row.score)) : points === null ? "" : String(points)),
    // A Parallel race's time counts its wall penalties (CP4 2.0.52.4).
    extension ? formatRaceTime(row.raceTime) : summit ? formatRaceTime(laps * 60) : row.rerun ? msg("Rerun") : row.dq ? msg("DQ") : (row.finished ? formatRaceTime(row.raceTime + (row.penaltyMs ?? 0) / 1000) : `${row.laps}/${laps}`),
    row.best && !extension ? formatRaceTime(row.best) : "",
  ];
}

/**
 * Whether the Winner's Circle plays the crowd (0x519212): only when the player's own truck is the one placed first, as
 * the art lights the first frame (RESWIN1) for, and finished the race.
 */
export function crowdCheers(me, summit = false) {
  return !!me && me.place === 1 && !me.dq && !me.rerun && (summit || !!me.finished);
}

/**
 * The headset's Winner's Circle: place, driver, truck, the score (a Rumble) or the time, and
 * the best lap, the player's row marked. `rows` are in finishing order.
 */
export function winnerBoard(rows, { summit = false, extension = false, laps = 1, difficulty = 1, note = null, onAgain, onNew, onLeave, t = (text) => text }) {
  return createMenu({
    title: t("Winner's Circle"),
    lines: note ? [note] : [],
    table: rows.map((row) => {
      const cells = winnerCells(row, { summit, extension, laps, difficulty });
      return Object.assign([t(cells[0]), cells[1], cells[2], summit || extension ? cells[4] : t(cells[5]), cells[6]], { highlight: !!row.player });
    }),
    items: [
      { label: t("Race again"), action: onAgain },
      { label: t("New race"), action: onNew },
      { label: t("Leave VR"), action: onLeave },
    ],
  });
}

export default async function mount(container, context, { track, laps, difficulty = 1, rows, mode, truck, tournament = false, mutators = [] }) {
  // Loaded here, not at the top: the previews need three.js, which the pure parts of this file do not.
  const { createPreviewSlot } = await import("../truck-preview-slot.js");
  const summit = mode === "summit";
  const extension = isExtensionMode(mode);
  const me = rows.find((r) => r.player);
  const driver = currentDriver(await getProfiles(context));
  // Coming back from the replay mounts this screen again with the same rows: count the race once.
  const counted = context.lastResults?.rows === rows;
  if (!counted) context.lastResults = { track, laps, difficulty, rows, mode, truck, tournament, mutators };
  // A player who left the race to the autopilot (Leave and watch) gets no record, no points and no Hall of Fame place.
  const left = !!me?.left;
  if (me && !counted && !left) {
    recordRace(driver, me.place);
    saveProfiles(context);
  }
  // The points (game/race-points.js): a Rumble's score, else the place's base with the lap bonuses.
  const ordered = [...rows].sort((a, b) => a.place - b.place);
  const pointList = racePoints(ordered, laps);
  const pointsOf = new Map(ordered.map((r, i) => [r, r.left ? 0 : summit || extension ? Math.round(r.score) : pointList[i]]));
  // A tournament's race (app/tournament.js): its points go to the tournament, once.
  if (!counted && tournament && context.tournament) await takeRace(context, rows, rows.map((r) => pointsOf.get(r) ?? 0));
  // A finished race, or any Rumble, may earn a Hall of Fame place; an extension race does not.
  let hallNote = context.lastResults.hallNote ?? null;
  // Nor does one driven with an imported mutator on, and the screen says so.
  if (mutators.length && !extension) hallNote = context.t("Raced with <<1>>: not entered in the Hall of Fame.", mutators.join(", "));
  if (me && !counted && !left && !extension && !mutators.length && (summit || (me.finished && !me.dq && me.raceTime > 0))) {
    const hall = await getHall(context);
    const entry = {
      name: driver.name, truck: truck ?? "", track: trackKey(track), trackName: track.name, mode, difficulty, laps,
      points: pointsOf.get(me) ?? 0, time: summit ? laps * 60 : me.raceTime, fastestLap: me.best ?? 0,
      date: new Date().toISOString().slice(0, 10),
    };
    const replay = context.settings.saveHallReplays ? context.lastReplay : null;
    if (replay) await prepareHallReplayId(context, hall, entry);
    const rank = addEntry(hall, entry);
    if (rank) {
      if (replay) await writeHallReplayEntry(context, entry, replay, replay.playerSlot ?? 0);
      await saveHall(context);
      context.lastResults.hall = { track: trackKey(track), selected: rank - 1 };
      hallNote = context.lastResults.hallNote = context.t("Hall of Fame: <<1>> on <<2>>.", context.t(ordinal(rank)), track.name);
    }
  }
  const sorted = ordered;
  // A Parallel race: the truck that crossed first but loses on its wall penalties is named (CP4_ENGINE_UPDATES.md 8.5).
  const penaltyLoser = rows.find((r) => r.lostOnPenalties);
  if (penaltyLoser) hallNote = [hallNote, context.t("<<1>> loses on penalties.", penaltyLoser.name)].filter(Boolean).join(" ");
  const first = sorted[0], second = sorted[1];
  // The artwork has one frame lit green: the player's own, first or second place (RESWIN1, RESWIN2).
  const lit = me && me.place === 2 ? "RESWIN2" : "RESWIN1";
  const toStart = () => context.router.go("start", {}, { replace: false });
  context.xr?.setBoard(winnerBoard(sorted, {
    summit, extension, laps, difficulty, note: hallNote, t: context.t,
    onAgain: () => raceFromBoard(context),
    // Back among the menus the headset shows the race setup.
    onNew: toStart,
    onLeave: () => context.xr.exit(),
  }));
  const ui = await frame(container, context, {
    title: msg("Winner's Circle"), backdrop: "RESULTS", bar: tournament && context.tournament ? "tournament" : "results",
    labels: [[msg("First"), [24, 62, 140, 16]], [msg("Second"), [328, 62, 140, 16]]],
    // Without the art's frames: first on the left and second on the right, each a label over its preview with the
    // names and the figures beside it, and the whole list under both.
    modernRegions: {
      firstPreview: [24, 80, 140, 106], firstName: [172, 80, 144, 54], firstStats: [172, 134, 144, 54],
      secondPreview: [328, 80, 140, 106], secondName: [476, 80, 144, 54], secondStats: [476, 134, 144, 54],
      table: [24, 200, 592, 198],
    },
    regions: {
      lit: [7, 78, 631, 187],
      firstPreview: [35, 96, 114, 85], firstName: [163, 92, 160, 80], firstStats: [315, 92, 150, 80],
      secondPreview: [493, 157, 113, 85], secondName: [226, 185, 160, 80], secondStats: [381, 185, 130, 80],
      table: [32, 287, 572, 95],
    },
  });
  // The crowd cheers while the player's win is shown (0x519212): CROWD.WAV looping on its KLP, until the screen closes.
  const crowd = crowdCheers(me, summit) && !context.settings.sound?.muted ? context.menuAudio?.play("CROWD", { loop: true, gain: 1 }) : null;
  const slots = [];
  const displayCells = (row) => {
    const cells = winnerCells(row, { summit, extension, laps, difficulty, points: pointsOf.get(row) });
    if (ui.art) {
      cells[5] = classicTime(cells[5]);
      cells[6] = classicTime(cells[6]);
    }
    return cells;
  };
  const info = (row) => {
    if (!row) return [null, null];
    const cells = displayCells(row);
    const line = (text) => el("div", { class: "winner-line" }, text);
    const stat = (label, value) => el("div", { class: "winner-line" }, el("span", { class: "winner-label" }, `${label}: `), value);
    return [
      [line(row.name), line(row.truckName), line(context.t(cells[3]))],
      [stat(context.t("Points"), cells[4] || String(pointsOf.get(row) ?? 0)), stat(context.t("Lap"), cells[6] || "-"), stat(context.t("Time"), context.t(cells[5]) || "-")],
    ];
  };
  {
    const win = ui.art ? await uiImageUrl(context.assets, lit) : null;
    if (win) ui.regions.lit.append(el("img", { class: "winner-lit", src: win, alt: "", draggable: "false" }));
    for (const [row, who, mode] of [[first, "first", "crown"], [second, "second", "still"]]) {
      const [names, stats] = info(row);
      if (names) { ui.regions[`${who}Name`].append(...names); ui.regions[`${who}Stats`].append(...stats); }
      const slot = createPreviewSlot(context, { width: 228, height: 170, mode });
      slots.push(slot);
      if (slot.canvas) ui.regions[`${who}Preview`].append(slot.canvas);
      slot.show(row?.file ?? null);
    }
  }
  if (ui.art && hallNote) ui.regions.table.parentElement.append(el("div", { class: "winner-note", title: hallNote }, hallNote));
  ui.regions.table.append(
    el("table", { class: "results winners-table", title: hallNote ?? "" },
      // The art paints the column headings; the modern stage writes them.
      ...(ui.art ? [] : [el("thead", {}, el("tr", {}, ...[msg("Place"), msg("Player Name"), msg("Truck"), msg("Skill Level"), msg("Points"), msg("Time"), msg("Fast Lap")].map((h) => el("th", {}, context.t(h)))))]),
      el("tbody", {}, ...sorted.map((r) => {
        const cells = displayCells(r);
        cells[0] = context.t(cells[0]);
        cells[3] = context.t(cells[3]);
        cells[5] = context.t(cells[5]);
        // Left to the autopilot (Leave and watch): said beside the name.
        if (r.left) cells[1] = context.t("<<1>> (autopilot)", cells[1]);
        const place = ui.classic ? placeCell(context.assets, r.place, cells[0]) : el("td", {}, cells[0]);
        return el("tr", { class: r.player ? "player" : null }, place, ...cells.slice(1).map((cell) => el("td", {}, cell)));
      }))),
    // A mode's breakdown of the player's score (Freestyle's categories), under the table.
    ...(me?.detail?.length ? [el("div", { class: "result-detail" }, ...me.detail.map((line) => el("span", {}, line)))] : []));
  if (ui.art) {
    const table = ui.regions.table;
    const player = table.querySelector("tr.player");
    if (player) table.scrollTop = Math.max(0, player.offsetTop + player.offsetHeight - table.clientHeight);
  }
  return {
    unmount() {
      crowd?.then((voice) => voice?.stop());
      slots.forEach((slot) => slot.dispose());
      context.xr?.setBoard(null);
      ui.unmount?.();
    },
  };
}
