/*
  The tracks, a tab per game, the track's picture with its details behind it, exact CPU field and allowed weather selection, and the Mode
  list: the track's own race, driving alone (Free Roam), a camera-only visit (Fly-by), or a mode
  supplied by the extension loader.
*/
import { AI_SPEED, trackAiSpeed } from "../../game/ai-speed.js";
import { fieldSize } from "../../app/extensions.js";
import { fieldFor } from "../../game/extensions/mutators.js";
import { rosterSlot, startDragWeekend } from "../../app/drag-weekend.js";
import { CPU_NAME_MAX, cpuNames, ordinal, startPlaces } from "../../game/race-setup.js";
import { MAX_FIELD, MIN_FIELD } from "../../game/events/drag-event.js";
import { el } from "../dom.js";
import { currentDriver, getHall, getHallReplayInfos, getProfiles } from "../../app/profile-store.js";
import { driverTruck } from "../../game/profile.js";
import { trackHasHallReplay } from "../../game/hall-of-fame.js";
import { raceLength, resolvePhysics, saveSettings } from "../../app/settings.js";
import { setRaceConfig } from "../../app/flow.js";
import { GAME_MODES, raceTypeName, shortPodPath, trackGroup, trackGroups, trackPreviewBmp, trackTypeLine, trackTypeText, truckKind } from "../../game/menu-data.js";
import { FIRST_PAIR, WEATHER_NAMES, allowedWeathers, isSunrise, plainWeather, resolveWeather, sceneWeather, timeOfDayFor, weatherName } from "../../game/weather.js";
import {
  PLAYER_PICK, availableExtensions, entrantsShortfall, opponentsFor, soloExtension, extensionById, extensionLength, lengthLabel as extensionLengthLabel, optionsOf, setExtensionSetting,
  storedTeamPicks, teamPickerFor, trackForExtension,
} from "../../game/extensions/loader.js";
import { playMenuSound } from "../../audio/menu-sounds.js";
import { buttonArt, setButtonArt, cornerButtons, evoTrackPictureUrl, frame, trackPictureUrl, uiImageUrl } from "../frame.js";
import { captionedMenu } from "../combo.js";
import { openTrackDetails } from "../track-details.js";
import { chooseWeather } from "../weather-dialog.js";
import { msg } from "../../game/strings.js";
import { trackByKey, trackKey } from "../../shared/track-files.js";

const SUPPORTED = new Set(["circuit", "rally", "summit", "drag", "freeroam"]);

/** The race screen's modules (three.js and the renderer, a few hundred files), fetched and compiled while a race is picked. */
function prefetchRace() {
  const load = () => import("./race.js").catch(() => {});
  if (typeof requestIdleCallback === "function") requestIdleCallback(load, { timeout: 3000 }); else setTimeout(load, 500);
}

// The art leaves 189 pixels below the header, enough for seven rows and part of an eighth.
// Keep the first row integral even when a trackpad or the scrollbar moves by a fraction.
function classicTrackList(panel, table, filter, typeMenu, t, settings, show) {
  const stage = panel.parentElement;
  const type = typeMenu.element;
  filter.classList.add("track-search-box");
  type.classList.add("track-type-box");
  const funnel = (control, key, className, label) => {
    const button = el("button", { class: `track-funnel ${className}`, title: label, "aria-label": label });
    const sync = () => {
      control.hidden = !settings[key];
      button.setAttribute("aria-expanded", String(!control.hidden));
    };
    button.onclick = () => {
      settings[key] = control.hidden;
      sync();
      if (control.hidden) typeMenu.close();
      saveSettings(settings);
      show();
      if (!control.hidden) control.focus({ preventScroll: true });
    };
    sync();
    stage.append(button, control);
    return button;
  };
  const search = funnel(filter, "trackFilterOpen", "track-search", t("Filter tracks"));
  const types = funnel(type, "trackTypeOpen", "track-types", t("Track Type"));
  filter.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); search.click(); }
  });
  panel.classList.add("classic-track-list");
  panel.tabIndex = 0;
  panel.setAttribute("aria-label", t("Tracks"));
  panel.append(table);
  const firstRow = () => Math.round(panel.scrollTop / 25);
  panel.addEventListener("wheel", (e) => {
    if (!e.deltaY || e.ctrlKey) return;
    e.preventDefault();
    panel.scrollTop = (firstRow() + Math.sign(e.deltaY)) * 25;
  }, { passive: false });
  return (selected) => {
    search.classList.toggle("lit", !filter.hidden);
    types.classList.toggle("lit", !type.hidden);
    type.textContent = typeMenu.value ?? t("All");
    type.title = type.textContent;
    const first = selected ? Math.max(selected.rowIndex - 6, Math.min(firstRow(), selected.rowIndex)) : 0;
    panel.scrollTop = first * 25;
  };
}

export default async function mount(container, context) {
  prefetchRace();
  const { settings, t } = context;
  const catalog = await context.assets.call("catalog");
  const tracks = catalog.tracks.filter((item) => settings.showHiddenTracks || !item.hidden);
  const trucks = catalog.trucks.filter((item) => !item.hidden);
  const driver = currentDriver(await getProfiles(context));
  // Tracks with a saved Hall of Fame recording get a trophy shortcut that opens their Hall board.
  const hall = await getHall(context).catch(() => null);
  const hallReplayIds = new Set(Object.keys(await getHallReplayInfos(context)));
  const hasHallReplay = (item) => trackHasHallReplay(hall, trackKey(item), hallReplayIds);
  let track = trackByKey(tracks, settings.lastTrack) ?? tracks[0];
  if (!track) {
    container.append(el("section", { class: "screen" }, el("p", { class: "error" }, t("The install has no tracks."))));
    return;
  }
  // A CP4 room plays only what CP4 plays: the track's own race type (circuit, rally, drag, Summit, Parallel), no
  // extension (CP4_INTEROP_QUESTIONS.md 1).
  const extensions = context.net?.cp4 ? [] : availableExtensions(tracks, settings);
  const modes = [...GAME_MODES, ...extensions];
  let gameMode = modes.some((mode) => mode.id === settings.gameMode) ? settings.gameMode : "default";
  // Free Roam used to be its own box: a save with it ticked opens in the Free Roam mode now.
  if (gameMode === "default" && settings.freeRoam) gameMode = "freeroam";
  const isFlyBy = () => gameMode === "flyby";
  /** The track chosen before a track-locking extension took its own track. */
  let trackBeforeExtension = null;
  const initialExtension = extensionById(gameMode);
  if (initialExtension?.trackLocked) {
    trackBeforeExtension = track;
    track = trackForExtension(initialExtension, tracks, track);
  }
  // A track with no checkpoints has no race on it: it is driven in Free Roam.
  if (track.freeRoamOnly && gameMode === "default") gameMode = "freeroam";
  // Extension settings take precedence over the track's saved laps or minutes.
  const lengthFor = (mode, item) => extensionLength(settings, extensionById(mode)) ?? raceLength(settings, item.raceType, item.defaultLaps, trackKey(item));
  const lengthLabelFor = (type, mode) => t(extensionLengthLabel(type, mode));

  const validOpponentFiles = new Set(trucks.filter((item) => item.file !== driver.lastTruck).map((item) => item.file));
  // The player's own list (which may be empty: no opponents), or without one the default number (Options, Game).
  // Spectator mode (the Computer Opponents dialog): the computer's trucks race alone, the player's own among them if
  // picked, a full grid of eight at most.
  let spectator = !!settings.spectator;
  const allFiles = new Set(trucks.map((item) => item.file));
  // An extension may make room for more (`maxTrucks`), on the tracks run from a grid.
  const fieldNow = async (on = {}) => (context.net ? 8 : fieldSize(context, on, resolvePhysics(settings.physics, driver.lastTruck, on.game ?? null)));
  let selectedOpponents = fieldFor((Array.isArray(settings.opponentTrucks) ? settings.opponentTrucks : [])
    .filter((file) => (spectator ? allFiles : validOpponentFiles).has(file)), await fieldNow(), spectator);
  if (!Array.isArray(settings.opponentTrucks)) {
    const count = Number.isInteger(settings.defaultOpponents) ? settings.defaultOpponents : 3;
    selectedOpponents = trucks.filter((item) => item.file !== driver.lastTruck && (!item.game || item.game === "MTM")).slice(0, count).map((item) => item.file);
  }

  // A drag strip takes one computer truck, picked at random until the player picks their own (or none: a pass alone).
  // The list for the other tracks is kept apart and comes back with them.
  let dragOpponents = null;
  // A Parallel race (a track's .CPX, CP4 2.0.52.4) is two trucks too, and counts as a drag weekend's track.
  const onDragStrip = () => track.raceType === "drag" || track.raceRules === "parallel";
  const opponentsNow = () => {
    // A mode driven alone (Freestyle) takes none of them; the list is kept for the other modes.
    if (soloExtension(extensionById(gameMode))) return opponentsFor(extensionById(gameMode), selectedOpponents);
    if (!onDragStrip()) return selectedOpponents;
    if (!dragOpponents) {
      const files = [...validOpponentFiles];
      dragOpponents = files.length ? [files[Math.floor(Math.random() * files.length)]] : [];
    }
    return dragOpponents;
  };

  const laps = el("input", { type: "number", min: 1, max: 99, value: lengthFor(gameMode, track), class: "race-length", "aria-label": t("Laps or minutes") });
  const modeSelect = el("select", { "aria-label": t("Mode"), class: "race-mode" },
    ...modes.map((m) => el("option", { value: m.id, selected: m.id === gameMode }, context.t(m.name))));
  const modeLabel = el("span", { class: "race-length-label race-mode-label" }, context.t("Mode"));
  // Beside Mode while an extension with settings of its own is chosen: its page of Options, Extensions.
  const modeOptionsButton = el("button", {
    type: "button", class: "race-mode-options", title: t("Extension options"),
    onclick: async () => {
      const ext = extensionById(gameMode);
      if (!ext) return;
      const { openOptionsModal } = await import("./options.js");
      await openOptionsModal(context, { tab: "Extensions", extension: ext.id });
    },
  }, t("Settings"));
  const showModeOptions = () => { modeOptionsButton.hidden = !optionsOf(extensionById(gameMode)).length; };
  const lengthLabel = el("span", { class: "race-length-label" });
  const weather = el("select", { "aria-label": t("Time & Weather"), class: "race-weather" });
  const tableBody = el("tbody");
  const table = el("table", { class: "race-track-table", role: "listbox", "aria-label": t("Tracks") }, tableBody);
  const preview = el("img", { class: "track-preview", alt: "" });
  // In the picture's place, for a track whose SIT names none: its name.
  const info = el("div", { class: "track-info", hidden: true });
  const opponentsButton = el("button", { class: "opponents-button" }, t("Computer Opponents"));
  // Free Roam driving: the mode, or a track with no race on it in the Race mode. No opponents, no laps.
  // Fly-by (ui/screens/fly-by.js): the track with no truck on it and a camera to fly through it.
  const isFreeRoam = () => gameMode === "freeroam" || (gameMode === "default" && !!track.freeRoamOnly);
  const updateDrivingUI = () => {
    opponentsButton.disabled = isFreeRoam() || isFlyBy() || soloExtension(extensionById(gameMode));
    // A mode without a length to choose (Time Attack runs its laps until End Race) greys the box too.
    const noLength = !!extensionById(gameMode) && !extensionById(gameMode).length;
    laps.disabled = isFreeRoam() || isFlyBy() || noLength || (gameMode === "default" && onDragStrip());
    // A disabled number box looks the same on the menu art: grey it and its label.
    laps.classList.toggle("race-off", laps.disabled);
    lengthLabel.classList.toggle("race-off", laps.disabled);
  };
  const goButton = el("button", { class: "primary", "data-menu-sound": "STARTOFF" }, t("Race"));
  // On a drag strip: a drag weekend (ui/screens/drag-event.js), a new one or the one in progress.
  const weekendButton = el("button", { class: "stage-event", "data-menu-sound": "STARTOFF", hidden: true });
  const showWeekend = () => {
    weekendButton.hidden = !onDragStrip() && !context.dragWeekend;
    weekendButton.textContent = context.dragWeekend ? t("Resume drag weekend") : t("Drag weekend");
  };
  // Tournaments (ui/screens/tournament.js), beside Options: the list, or the one under way.
  const tourneyButton = el("button", { class: "stage-event stage-tourney", "data-menu-sound": "STARTOFF", onclick: () => { remember(); context.router.go("tournament"); } },
    context.tournament ? t("Resume tournament") : t("Tournament"));
  weekendButton.addEventListener("click", async () => {
    if (!context.dragWeekend) {
      const playerTruck = driverTruck(trucks, driver).file;
      const picked = await chooseField(t, { trucks, settings, playerName: driver.name, playerTruck });
      if (!picked) return;
      settings.dragRosterSize = picked.size;
      settings.dragRoster = picked.roster;
      saveSettings(settings);
      const chosen = remember();
      startDragWeekend(context, {
        track, trucks, playerTruck, playerName: driver.name, size: picked.size, roster: picked.roster,
        difficulty: chosen.difficulty, weather: chosen.weather,
        // Bracket passes run the chosen laps (a looped drag or a Parallel race); qualifying is one lap.
        laps: Math.max(1, Number(laps.value) || 1),
      });
    }
    context.router.go("drag-event");
  });
  let previewRequest = 0;

  /** The chosen weather as it will be drawn: a day's weather at Sunrise has the scene's number (game/weather.js `sceneWeather`). */
  const chosenScene = () => {
    const chosen = resolveWeather(settings.weather, track.weatherMask);
    return settings.weather === "random" ? chosen : sceneWeather(timeOfDayFor(settings.timeOfDay, track.weatherMask), chosen);
  };
  /** The weather the list stands on, as settings and races keep it: Sunrise's without its time. */
  const listedWeather = () => (weather.value === "random" ? "random" : isSunrise(Number(weather.value)) ? plainWeather(Number(weather.value)) : Number(weather.value));
  const fillWeather = () => {
    const fixed = extensionById(gameMode)?.weather;
    weather.disabled = fixed !== null && fixed !== undefined;
    if (weather.disabled) {
      weather.replaceChildren(el("option", { value: fixed, selected: true }, context.t(WEATHER_NAMES[fixed])));
      return;
    }
    const allowed = allowedWeathers(track.weatherMask);
    const chosen = chosenScene();
    weather.replaceChildren(
      allowed.length > 1 ? el("option", { value: "random", selected: settings.weather === "random" }, `<${t("Random")}>`) : null,
      ...allowed.map((value) => el("option", {
        value, selected: settings.weather !== "random" && value === chosen,
      }, context.t(WEATHER_NAMES[value]))),
      // A weather at a time of day of its own, once chosen, and the dialog that chooses one.
      chosen >= FIRST_PAIR ? el("option", { value: chosen, selected: true }, weatherName(chosen, context.t)) : null,
      el("option", { value: "custom" }, t("Custom...")),
    );
  };
  const showPreview = async () => {
    const request = ++previewRequest;
    // The picture the track's SIT names ("Track Logo .BMP file"), and no other: its HD PNG or TGA first, then the BMP
    // (worker/track-picture.js).
    const name = trackPreviewBmp(track);
    let url = name ? await trackPictureUrl(context.assets, name) : null;
    // A 4x4 Evolution track has its own: ART\<its SIT>.TIF among its game's archives (OpenMetalCrush's, user 2026-12-14).
    const stem = String(track.path ?? "").split(/[\\/]/).pop().replace(/\.[^.]*$/, "");
    if (!url && /^EVO[12]$/.test(track.game ?? "") && stem) url = await evoTrackPictureUrl(context.assets, track.game, stem);
    if (request !== previewRequest) return;
    preview.hidden = !url;
    info.hidden = !!url;
    if (url) { preview.src = url; preview.alt = t("<<1>> preview", track.name); }
    else {
      preview.removeAttribute("src");
      info.replaceChildren(el("div", { class: "track-info-name" }, track.name));
    }
  };
  // The whole picture opens the track's details (ui/track-details.js); the plate in its bottom left corner has the
  // essentials, as Driver Check-in's garage has the truck's.
  const detailsButton = el("button", {
    type: "button", class: "track-details-open", title: t("Track details"), "aria-label": t("Track details"),
    onclick: () => openTrackDetails(track, { t, units: settings.units }),
  }, el("span", { class: "track-details-mark", "aria-hidden": "true" }, "i"));
  const plate = el("div", { class: "driver-truck-plate track-plate", "aria-live": "polite" });
  const showPlate = () => {
    const locale = (track.locale ?? "").trim();
    plate.replaceChildren(...[
      [t("Type"), trackTypeLine(track, t)], [t("Pod"), shortPodPath(track.pod)], [t("Location"), locale],
    ].filter(([, value]) => value).map(([label, value]) => el("div", {}, `${label}: ${value}`)));
  };
  // An MTM1 track's zoom map (MTM1_MONSTER_EXE_ANALYSIS.md 2.10): the button is there when the map the SIT names is.
  const zoomButton = el("button", { class: "race-zoom", hidden: true, title: t("The track's map and description") }, t("Zoom"));
  // The classic frame moves the SIT locale beside the picture, leaving Zoom in the footer.
  const localeLabel = el("span", { class: "race-locale", hidden: true });
  const previewFoot = el("div", { class: "race-preview-foot" }, zoomButton);
  const showLocale = () => {
    const locale = (track.locale ?? "").trim();
    localeLabel.textContent = locale;
    localeLabel.title = locale;
    localeLabel.hidden = !locale;
  };
  let zoomRequest = 0;
  const showZoom = async () => {
    const request = ++zoomRequest, item = track;
    zoomButton.hidden = true;
    if (item.game !== "MTM1" || !item.mapBmp) return;
    const url = await uiImageUrl(context.assets, item.mapBmp);
    if (request === zoomRequest) zoomButton.hidden = !url;
  };
  zoomButton.addEventListener("click", async () => {
    const item = track, url = await uiImageUrl(context.assets, item.mapBmp);
    if (!url) return;
    const text = item.descriptionTxt ? await context.assets.call("trackText", { name: item.descriptionTxt }).catch(() => null) : null;
    openZoomMap(item, url, text, t);
  });
  /** Whether the chosen track can be played in the chosen mode: everything but a race runs anywhere; else the race types the port runs. */
  const playable = (item) => extensionById(gameMode)?.acceptsTrack(item) ?? (gameMode !== "default" || SUPPORTED.has(item.raceType));
  /** The Race button reads Fly-by in the Fly-by mode, where it starts a visit and not a race. */
  /** The frame's own GO buttons (the bottom bar's), set once the frame is up: they follow the screen's Race button. */
  let frameGoButtons = [];
  const updateGoButton = () => {
    goButton.textContent = isFlyBy() ? t("Fly-by") : t("Race");
    // A mode that needs more trucks (Tag, Hockey: two at least) waits for the opponents.
    const short = entrantsShortfall(extensionById(gameMode), opponentsNow(), spectator);
    const fits = playable(track);
    goButton.disabled = !fits || short !== null;
    goButton.title = short !== null ? t("<<1>> needs <<2>> trucks at least: pick computer opponents.", t(extensionById(gameMode).name), short)
      : !fits ? t("<<1>> cannot be played on this track.", t(extensionById(gameMode)?.name ?? "Race")) : "";
    // The bar's GO looks and is disabled too: a mode the track does not take must not start as some other race.
    for (const button of frameGoButtons) {
      button.disabled = !fits;
      button.title = !fits ? goButton.title : t("GO");
    }
  };
  const remember = () => {
    const value = Math.max(1, Math.min(99, Math.trunc(Number(laps.value)) || lengthFor(gameMode, track)));
    laps.value = String(value);
    const chosen = {
      mode: track.raceType, track: trackKey(track), laps: value, difficulty: settings.difficulty, gameMode,
      opponents: [...opponentsNow()], weather: listedWeather(),
      freeRoam: isFreeRoam(),
      spectator: spectator && !isFreeRoam() && !isFlyBy() && !soloExtension(extensionById(gameMode)),
      // The bar's GO (app/flow.js goRace) refuses a race the chosen mode cannot run on the chosen track.
      playable: playable(track),
    };
    Object.assign(settings, {
      gameMode, spectator, opponentTrucks: [...selectedOpponents], opponents: selectedOpponents.length,
    });
    const extension = extensionById(gameMode);
    // A locked track and weather are not the player's choices: the previous choices stay remembered.
    if (!extension?.trackLocked) settings.lastTrack = trackKey(track);
    if (extension?.weather === null || extension?.weather === undefined) settings.weather = chosen.weather;
    // Free Roam used to be a separate box; the mode holds it now.
    delete settings.freeRoam;
    if (extension?.length) setExtensionSetting(settings, extension, extension.length.key, value);
    saveSettings(settings);
    setRaceConfig(context, chosen);
    updateGoButton();
    return chosen;
  };
  /** The Race choice needs checkpoints: on a track with none the list offers Free Roam instead. */
  const updateModeOptions = () => {
    for (const option of modeSelect.options) {
      if (option.value === "default") option.disabled = !!track.freeRoamOnly;
      else option.disabled = false;
    }
    showModeOptions();
  };
  const chooseTrack = (item) => {
    // A track-locking extension ignores track choices while it is active.
    if (extensionById(gameMode)?.trackLocked && item !== track) return;
    if (item !== track) playMenuSound(context.menuAudio, settings, "TRACK", 0.7);
    track = item;
    tab = trackGroup(track);
    // A track with no race on it is driven in Free Roam: the list follows.
    if (track.freeRoamOnly && gameMode === "default") {
      gameMode = "freeroam";
      modeSelect.value = gameMode;
    }
    updateModeOptions();
    laps.value = String(lengthFor(gameMode, item));
    lengthLabel.textContent = lengthLabelFor(item.raceType, gameMode);
    fillWeather();
    updateDrivingUI();
    showWeekend();
    showPlate();
    show();
    showZoom();
    showLocale();
    showPreview();
    remember();
  };
  // The game's tab the list shows, the chosen track's own to begin with. The classic menus have one list for all.
  let tab = trackGroup(track);
  const tabList = el("div", { class: "race-tabs", role: "tablist", "aria-label": t("Game") });
  const showTabs = (offered) => {
    const groups = trackGroups(offered);
    if (!groups.some((group) => group.id === tab)) tab = groups[0]?.id ?? tab;
    const choose = (id) => {
      tab = id;
      // The type picked stays where the new tab has it too.
      if (!typeMenu.element.hidden && !typeChoices().includes(typeMenu.value)) typeMenu.value = null;
      show();
    };
    const focused = tabList.contains(document.activeElement);
    tabList.replaceChildren(...groups.map((group, i) => el("button", {
      type: "button", role: "tab", class: group.id === tab ? "race-tab selected" : "race-tab", "aria-selected": String(group.id === tab),
      tabindex: group.id === tab ? 0 : -1,
      onclick: () => choose(group.id),
      onkeydown: (event) => {
        const next = groups[i + (event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : NaN)];
        if (!next) return;
        event.preventDefault();
        choose(next.id);
      },
    }, group.label)));
    if (focused) tabList.querySelector(".selected")?.focus();
  };
  // The filter above the list: tracks whose name, type or file holds what is typed.
  const filter = el("input", { type: "search", class: "race-track-filter", placeholder: context.t("Filter tracks"), "aria-label": t("Filter tracks"), value: settings.trackFilter ?? "" });
  const typeLabel = (item) => !ui.art ? trackTypeText(item, t) : item.typeLabel ?? `${context.t(raceTypeName(item.raceType))}${item.game === "MTM1" ? " (MTM1)" : ""}`;
  // The Type drop-down at the filter's end (OpenMetalCrush's, user 2026-12-14): All, then each track type the list holds.
  const offeredTracks = () => {
    // A party mode is a filter too: only the tracks it can be played on are listed.
    const extension = extensionById(gameMode);
    return extension ? tracks.filter((item) => extension.acceptsTrack(item)) : tracks;
  };
  const tabTracks = () => (ui.art ? offeredTracks() : offeredTracks().filter((item) => trackGroup(item) === tab));
  const typeChoices = () => [...new Set(tabTracks().map(typeLabel))].sort((a, b) => a.localeCompare(b));
  const typeMenu = captionedMenu({
    caption: t("Type"), all: t("All"), value: settings.trackType ?? null,
    choices: () => typeChoices(),
    onChange: (value) => { settings.trackType = value; saveSettings(settings); show(); },
  });
  const listed = () => {
    const words = (filter.hidden ? "" : filter.value).trim().toLowerCase().split(/\s+/).filter(Boolean);
    const tracks = tabTracks();
    const type = typeMenu.element.hidden ? null : typeMenu.value;
    const offered = type && tracks.some((item) => typeLabel(item) === type)
      ? tracks.filter((item) => typeLabel(item) === type) : tracks;
    if (!words.length) return offered;
    return offered.filter((item) => { const text = `${item.name} ${typeLabel(item)} ${item.file}`.toLowerCase(); return words.every((w) => text.includes(w)); });
  };
  const listHead = el("div", { class: "race-track-head" }, filter, typeMenu.element);
  filter.addEventListener("input", () => { settings.trackFilter = filter.value; saveSettings(settings); show(); });
  // Typing in the box is not driving the menus.
  filter.addEventListener("keydown", (event) => event.stopPropagation());
  // MTM2 uses the SIT map for its small list icon. MTM1 maps are full-screen zoom art.
  const icons = new IntersectionObserver((entries, observer) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      const stem = target.dataset.icon;
      (async () => {
        const url = (stem && await uiImageUrl(context.assets, stem)) || await uiImageUrl(context.assets, "TN-NEW");
        if (url) target.src = url;
      })();
    }
  });
  const trackIcon = (item) => {
    if (!ui.art) return null;
    const stem = item.uiSmall || (item.game === "MTM2" && item.mapBmp) || item.logoBmp;
    const img = el("img", { class: "track-icon", alt: "", "data-icon": stem || "" });
    icons.observe(img);
    return img;
  };
  let revealTrack;
  const show = () => {
    icons.disconnect();
    const locked = !!extensionById(gameMode)?.trackLocked;
    filter.disabled = locked;
    table.setAttribute("aria-disabled", String(locked));
    if (!ui.art) showTabs(locked ? [track] : offeredTracks());
    const rows = locked ? [track] : listed();
    tableBody.replaceChildren(...rows.map((item) => {
      const hallShortcut = hasHallReplay(item) ? el("button", {
        type: "button", class: "track-hall-open", title: t("Hall of Fame"), "aria-label": t("<<1>> Hall of Fame", item.name),
        onclick: (event) => { event.stopPropagation(); context.router.go("hall", { track: trackKey(item) }); },
        ondblclick: (event) => event.stopPropagation(),
      }) : null;
      if (hallShortcut) hallShortcut.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M4 1h8v1h2v2c0 1.7-1.3 3-3 3-.4.8-1 1.4-2 1.7V11h2v2H5v-2h2V9.7c-1-.3-1.6-.9-2-1.7C3.3 8 2 6.7 2 5V2h2V1zm0 2H3v1c0 1 .7 1.8 1.7 1.9C4.4 5.3 4 4.7 4 4V3zm8 0v1c0 .7-.4 1.3-.7 1.9C12.3 5.8 13 5 13 4V3h-1z"/></svg>';
      return el("tr", {
        class: item === track ? "selected" : null, role: "option", "aria-selected": item === track,
        onclick: () => chooseTrack(item),
        ondblclick: () => {
          chooseTrack(item);
          if (!playable(item)) return;
          // Fly-by starts its visit from here and skips the Garage.
          if (isFlyBy()) { const chosen = remember(); context.router.go("fly-by", { track, weather: chosen.weather }); }
          else context.router.go("garage");
        },
      }, el("td", {}, trackIcon(item), hallShortcut, item.name), el("td", {}, typeLabel(item)));
    }));
    if (!rows.length) tableBody.append(el("tr", { class: "race-no-tracks" }, el("td", { colspan: 2 }, t("No track matches."))));
    const selected = tableBody.querySelector(".selected");
    if (revealTrack) revealTrack(selected);
    else if (selected) selected.scrollIntoView({ block: "nearest", inline: "nearest" });
    else if (!ui.art) ui.regions.list.scrollTop = 0;
  };

  // An extension that made room for more trucks may have been switched off since they were picked.
  const trimField = async () => {
    const fits = fieldFor(selectedOpponents, await fieldNow(), spectator);
    if (fits.length === selectedOpponents.length) return;
    selectedOpponents = fits;
    remember();
  };
  context.optionsClosed = trimField;
  opponentsButton.addEventListener("click", async () => {
    // A drag strip has two lanes, the other tracks a grid of eight.
    // A team mode (Hockey, Soccer, Race & Rumble) also picks each truck's team, and its role where the mode has roles.
    await trimField();
    const picker = onDragStrip() ? null : teamPickerFor(settings, gameMode);
    const picked = await chooseOpponents(trucks, driver.lastTruck, opponentsNow(), onDragStrip() ? 2 : await fieldNow(track), spectator, settings, t, picker ? { id: gameMode, picker } : null, track);
    if (onDragStrip()) dragOpponents = picked.files; else selectedOpponents = picked.files;
    spectator = picked.spectator;
    remember();
  });
  modeSelect.addEventListener("change", () => {
    let next = modeSelect.value;
    if (next === gameMode) return;
    const previousExtension = extensionById(gameMode);
    const nextExtension = extensionById(next);
    // A track-locking extension owns the track while selected, then restores the player's choice.
    if (nextExtension?.trackLocked) {
      if (!previousExtension?.trackLocked) trackBeforeExtension = track;
      track = trackForExtension(nextExtension, tracks, track);
      if (!track) return;
    } else if (previousExtension?.trackLocked) {
      track = trackBeforeExtension ?? track;
      trackBeforeExtension = null;
    }
    // Any other mode keeps the track when it can be played there, else takes the first one it lists.
    if (nextExtension && !nextExtension.acceptsTrack(track)) {
      const fitting = trackForExtension(nextExtension, tracks, track);
      if (!fitting) return;
      track = fitting;
    }
    // A track with no race on it has no Race mode: the list falls back to Free Roam.
    if (track.freeRoamOnly && next === "default") next = "freeroam";
    gameMode = next;
    modeSelect.value = next;
    updateModeOptions();
    laps.value = String(lengthFor(gameMode, track));
    lengthLabel.textContent = lengthLabelFor(track.raceType, gameMode);
    fillWeather();
    updateDrivingUI();
    tab = trackGroup(track);
    showWeekend();
    showPlate();
    show();
    showZoom();
    showLocale();
    showPreview();
    remember();
  });
  updateModeOptions();
  updateDrivingUI();
  // Browsing tracks also calls remember(). Only an explicit edit overrides the defaults.
  laps.addEventListener("change", () => {
    if (gameMode === "default" && !laps.disabled && laps.value && laps.validity.valid) {
      settings.trackLengths = { ...settings.trackLengths, [trackKey(track)]: laps.valueAsNumber };
    }
    remember();
  });
  weather.addEventListener("change", async () => {
    if (weather.value === "custom") {
      const picked = await chooseWeather(t, { mask: track.weatherMask, current: chosenScene() });
      if (picked !== null) {
        settings.timeOfDay = isSunrise(picked) ? "sunrise" : "day";
        settings.weather = isSunrise(picked) ? plainWeather(picked) : picked;
      }
      fillWeather();
    } else settings.timeOfDay = isSunrise(Number(weather.value)) ? "sunrise" : "day";
    remember();
  });
  goButton.addEventListener("click", () => {
    const chosen = remember();
    // Fly-by starts its visit from here and skips the Garage.
    if (isFlyBy()) context.router.go("fly-by", { track, weather: chosen.weather });
    else context.router.go("garage");
  });
  fillWeather();
  lengthLabel.textContent = lengthLabelFor(track.raceType, gameMode);
  showWeekend();
  showPlate();
  showZoom();
  showLocale();
  await showPreview();
  remember();

  const ui = await frame(container, context, {
    title: msg("Races"), backdrop: "RACES", current: "races",
    regions: {
      tabPage: [42, 88, 0, 0], list: [42, 141, 274, 189], lengthLabel: [48, 350, 58, 24], length: [107, 350, 35, 20],
      opponents: [343, 83, 129, 32], preview: [343, 123, 255, 208], mode: [300, 350, 109, 26], modeLabel: [237, 349, 58, 24],
      // Length, mode and weather share one row, with weather at the far right.
      weather: [487, 350, 110, 26], weatherLabel: [427, 349, 58, 24], tabs: [42, 88, 296, 24], head: [42, 112, 274, 24],
    },
    // Without the art: a tab per game and the list down the left, the track's picture as high as Driver Check-in's
    // garage and in the games' own shape (257 by 210), and the race's own controls in one row under both, each under its name.
    modernRegions: {
      tabPage: [24, 87, 276, 229], tabs: [24, 62, 276, 26], head: [29, 93, 266, 24], list: [29, 119, 266, 192], preview: [308, 64, 308, 252],
      modeLabel: [24, 323, 208, 17], mode: [24, 342, 208, 32], lengthLabel: [240, 323, 60, 17], length: [240, 342, 60, 32],
      weatherLabel: [308, 323, 148, 17], weather: [308, 342, 148, 32], opponents: [464, 342, 152, 32],
    },
  });
  if (!cornerButtons(ui, weekendButton, tourneyButton)) ui.regions.list.parentElement.append(weekendButton, tourneyButton);
  frameGoButtons = ui.goButtons ?? [];
  updateGoButton();
  ui.regions.lengthLabel.append(lengthLabel);
  ui.regions.length.append(laps);
  ui.regions.opponents.append(opponentsButton);
  ui.regions.weather.append(weather);
  ui.regions.modeLabel.append(modeLabel);
  ui.regions.mode.append(modeSelect, modeOptionsButton);
  if (ui.art) {
    opponentsButton.textContent = "";
    opponentsButton.title = t("Computer Opponents");
    setButtonArt(opponentsButton, await buttonArt(context.assets, "OPPBTN", 32));
    ui.regions.tabs.remove();
    ui.regions.tabPage.remove();
    ui.regions.head.remove();
    ui.regions.weatherLabel.remove();
    revealTrack = classicTrackList(ui.regions.list, table, filter, typeMenu, t, settings, show);
    for (const dir of [1, -1]) {
      const arrow = el("button", { type: "button", class: "lap-arrow", tabindex: -1, "aria-label": dir > 0 ? t("Increase") : t("Decrease") });
      arrow.onclick = () => {
        if (laps.disabled) return;
        laps.stepUp(dir);
        laps.dispatchEvent(new Event("change", { bubbles: true }));
      };
      ui.regions.length.append(arrow);
    }
    ui.regions.preview.append(preview, info, detailsButton, previewFoot);
    ui.regions.preview.parentElement.append(localeLabel);
  } else {
    ui.regions.list.parentElement.classList.add("stage-races");
    ui.regions.tabs.append(tabList);
    ui.regions.head.append(listHead);
    ui.regions.list.append(table);
    ui.regions.preview.append(preview, info, detailsButton, plate, previewFoot);
    ui.regions.weatherLabel.append(el("span", { class: "race-length-label" }, t("Time & Weather")));
    if (!typeChoices().includes(typeMenu.value)) typeMenu.value = null;
  }
  show();
  return { unmount() { if (context.optionsClosed === trimField) context.optionsClosed = null; icons.disconnect(); typeMenu.close(); ui.unmount?.(); } };
}

/**
 * MTM1's zoom map as a dialog: the track's map bitmap filling a 640 x 480 stage with its description over it, in the
 * rectangle the game draws it in (344, 26 to 624, 440), and OK.
 */
function openZoomMap(track, url, text, t) {
  const dialog = el("dialog", { class: "zoom-map-modal", "aria-label": t("<<1>> map", track.name) },
    el("div", { class: "zoom-map-stage" },
      el("img", { src: url, alt: t("<<1>> map", track.name), draggable: "false" }),
      text ? el("div", { class: "zoom-map-text" }, ...text.split(/\n/).map((line) => el("p", {}, line))) : null,
      el("button", { class: "primary zoom-map-ok", onclick: () => dialog.close() }, t("OK"))));
  // A click outside the stage closes it, as Escape does.
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

/**
 * The Drag weekend dialog: how many drivers, 2 to 16, and who they are. Each computer driver's place has a name (blank:
 * the Computer drivers' name for it, Options, Game) and a truck (Random: one nobody picked). Returns
 * `{ size, roster: [{ name, truck }] }`, or null when cancelled.
 */
async function chooseField(t, { trucks, settings, playerName, playerTruck }) {
  return new Promise((resolve) => {
    const defaults = cpuNames(settings.aiNames);
    const defaultName = (i) => `${defaults[i % defaults.length]}${i >= defaults.length ? " II" : ""}`;
    const known = new Set(trucks.map((item) => item.file));
    let roster = Array.from({ length: MAX_FIELD - 1 }, (_, i) => rosterSlot(settings.dragRoster?.[i], known));
    const startSize = Math.min(MAX_FIELD, Math.max(MIN_FIELD, Number(settings.dragRosterSize) || 8));
    const size = el("select", { "aria-label": t("Drivers") }, ...Array.from({ length: MAX_FIELD - MIN_FIELD + 1 }, (_, k) => k + MIN_FIELD).map((n) => el("option", { value: n, selected: n === startSize }, t("<<1>> drivers", n))));
    const sorted = [...trucks].sort((a, b) => a.name.localeCompare(b.name));
    const rows = el("tbody");
    const draw = () => {
      const n = Number(size.value);
      const playerItem = trucks.find((item) => item.file === playerTruck);
      rows.replaceChildren(
        el("tr", {}, el("td", {}, "1"), el("td", {}, playerName ?? t("You")), el("td", {}, playerItem?.name ?? playerTruck)),
        ...roster.slice(0, n - 1).map((slot, i) => {
          const name = el("input", { type: "text", value: slot.name, placeholder: defaultName(i), maxlength: CPU_NAME_MAX, "aria-label": t("Driver <<1>>", i + 2),
            oninput: (event) => { roster[i] = { ...roster[i], name: event.target.value }; } });
          const truck = el("select", { "aria-label": t("Truck <<1>>", i + 2), onchange: (event) => { roster[i] = { ...roster[i], truck: event.target.value }; } },
            el("option", { value: "", selected: !slot.truck }, t("Random")),
            ...sorted.map((item) => el("option", { value: item.file, selected: item.file === slot.truck }, item.name)));
          return el("tr", {}, el("td", {}, String(i + 2)), el("td", {}, name), el("td", {}, truck));
        }));
    };
    size.addEventListener("change", draw);
    // Fill: a random truck for every place left on Random, none picked twice while the catalogue lasts.
    const fill = () => {
      const n = Number(size.value) - 1;
      const taken = new Set(roster.slice(0, n).map((slot) => slot.truck).filter(Boolean));
      const pool = sorted.map((item) => item.file).filter((file) => file !== playerTruck && !taken.has(file));
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      roster = roster.map((slot, i) => (i < n && !slot.truck && pool.length ? { ...slot, truck: pool.shift() } : slot));
      draw();
    };
    const clear = () => { roster = roster.map(() => ({ name: "", truck: "" })); draw(); };
    const dialog = el("dialog", { class: "opponents-modal drag-roster-modal", "aria-label": t("Drag weekend") },
      el("h1", {}, t("Drag weekend")),
      el("p", {}, t("Qualifying, then an elimination bracket on this strip. You qualify alone; the order seeds the bracket, and a field short of 2, 4, 8 or 16 gives the best seeds a bye.")),
      el("div", { class: "form-row" }, el("label", {}, `${t("Field")} `, size),
        el("button", { type: "button", onclick: fill }, t("Fill")),
        el("button", { type: "button", onclick: clear }, t("Clear"))),
      el("p", { class: "opp-note" }, t("A blank name is the driver's name from Options, Game, Computer drivers; Random draws a truck nobody picked.")),
      el("div", { class: "drag-roster" }, el("table", {},
        el("thead", {}, el("tr", {}, el("th", {}, "#"), el("th", {}, t("Driver")), el("th", {}, t("Truck")))), rows)),
      el("div", { class: "screen-actions" },
        el("button", { onclick: () => dialog.close() }, t("Cancel")),
        el("button", { class: "primary", onclick: () => dialog.close("start") }, t("Start"))));
    draw();
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "start" ? { size: Number(size.value), roster: roster.map((slot) => rosterSlot(slot, known)) } : null);
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/**
 * The Computer Opponents dialog. `full` is the grid (eight; a drag strip's two lanes): the player drives against up to
 * `full - 1` trucks, or with Spectator mode ticked watches up to `full` of them, their own truck among them if picked.
 * Filling the grid ticks Spectator mode by itself, and taking a truck off a full grid of watched trucks unticks it (unless
 * the player's own truck is still among them). With an extension's larger field Spectator mode is only ever ticked by hand,
 * so the player's truck always counts among its `full`. The default number of opponents (Options, Game) is set here too, and
 * Fill tops the list up to it with trucks at random. In a team mode, `team` (`{ id, picker }`, game/extensions/loader.js
 * `teamPickerFor`) lists the player and each picked truck with a team colour and a role to choose, each "Auto" to leave
 * it to the mode; the picks are kept in `settings.teamPicks`. AI Speed here is the one of `track`, remembered for it
 * once moved (CP4 beta 0.56). Returns `{ files, spectator }`.
 */
async function chooseOpponents(trucks, playerTruck, initial, full = 8, watching = false, settings = {}, t = (text) => text, team = null, track = null) {
  return new Promise((resolve) => {
    let selected = [...initial], spectator = !!watching, cancelled = false;
    const before = { selected: [...initial], spectator };
    const spectatorBox = el("input", { type: "checkbox", checked: spectator });
    const note = el("p", { class: "muted" });
    const limit = () => (spectator ? full : full - 1), large = full > 8;
    const availableList = el("select", { multiple: true, size: 10, "aria-label": t("Available trucks") });
    const selectedList = el("select", { multiple: true, size: 10, "aria-label": t("Selected opponents") });
    const availableHead = el("span", {}), selectedHead = el("span", {});
    // A filter over the available trucks: those whose name or file holds the text typed, any case.
    let kind = null;
    const kindMenu = captionedMenu({
      caption: t("Type"), all: t("All"), choices: () => [...new Set(trucks.map(truckKind))].sort(),
      onChange: (value) => { kind = value; draw(); },
    });
    const filter = el("input", { type: "search", class: "opponent-filter", placeholder: t("Filter"), "aria-label": t("Filter available trucks") });
    const matches = (item) => {
      const text = filter.value.trim().toLowerCase();
      return (!kind || truckKind(item) === kind)
        && (!text || String(item.name ?? "").toLowerCase().includes(text) || String(item.file ?? "").toLowerCase().includes(text));
    };
    // The player's place on the grid (settings.startPlace, also on the Options' Game page); no place while watching.
    const startPlace = el("select", { "aria-label": t("Start position"), onchange: () => {
      settings.startPlace = Number(startPlace.value);
      saveSettings(settings);
    } }, ...startPlaces(Math.max(8, full)).map((n) => el("option", { value: n, selected: n === Math.min(Math.max(8, full), Number(settings.startPlace) || 0) }, n ? t(ordinal(n)) : t("Random"))));
    const draw = () => {
      const picked = new Set(selected);
      spectatorBox.checked = spectator;
      note.textContent = spectator
        ? (selected.length === 1 ? t("Spectator mode: this truck races and you watch. Up to <<1>>.", full) : t("Spectator mode: these trucks race and you watch. Up to <<1>>.", full))
        : large ? t("You race against up to <<1>>: <<2>> trucks with yours. Tick Spectator mode to watch <<2>> race instead.", full - 1, full)
        : t("You race against up to <<1>>. Pick <<2>> to watch them race instead.", full - 1, full);
      startPlace.disabled = spectator;
      availableList.replaceChildren(...trucks.filter((item) => (spectator || item.file !== playerTruck) && !picked.has(item.file) && matches(item))
        .map((item) => el("option", { value: item.file }, item.name)));
      selectedList.replaceChildren(...selected.map((file) => {
        const item = trucks.find((truck) => truck.file === file);
        return el("option", { value: file }, item?.name ?? file);
      }));
      availableHead.textContent = t("Available trucks: <<1>>", availableList.options.length);
      selectedHead.textContent = t("Selected opponents: <<1>>/<<2>>", selected.length, large ? limit() : full);
      drawTeams();
    };
    // The team modes' picks, by the player's key or a truck's file; kept when the dialog closes, not when it is cancelled.
    const picker = team?.picker ?? null;
    const picks = picker ? { ...storedTeamPicks(settings, team.id) } : null;
    const teamsBody = el("tbody");
    const setPick = (key, patch) => {
      const next = { ...(picks[key] ?? {}), ...patch };
      for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
      if (Object.keys(next).length) picks[key] = next; else delete picks[key];
    };
    const truckName = (file) => trucks.find((truck) => truck.file === file)?.name ?? file;
    /** One choice of `names` (team colours or roles) for `key`'s `field`, "Auto" first, with a swatch in the chosen colour. */
    const choice = (key, name, field, names, colours, label) => {
      const swatch = colours ? el("span", { class: "opponent-team-swatch" }) : null;
      const paint = () => { if (swatch) swatch.style.background = Number.isInteger(picks[key]?.[field]) ? colours[picks[key][field]] : "transparent"; };
      const select = el("select", {
        "aria-label": t(label, name),
        onchange: (event) => { setPick(key, { [field]: event.target.value === "" ? undefined : Number(event.target.value) }); paint(); },
      }, el("option", { value: "", selected: !Number.isInteger(picks[key]?.[field]) }, t("Auto")),
      ...names.map((text, k) => el("option", { value: k, selected: picks[key]?.[field] === k }, t(text))));
      paint();
      return el("td", {}, swatch, select);
    };
    const drawTeams = () => {
      if (!picker) return;
      const rows = [...(spectator ? [] : [{ key: PLAYER_PICK, name: t("You") }]), ...selected.map((file) => ({ key: file, name: truckName(file) }))];
      teamsBody.replaceChildren(...rows.map(({ key, name }) => el("tr", {},
        el("td", {}, name),
        picker.teams > 0 ? choice(key, name, "team", picker.teamNames.slice(0, picker.teams), picker.teamColours, "Team of <<1>>") : null,
        picker.roles ? choice(key, name, "role", picker.roles, picker.roleColours ?? null, "Role of <<1>>") : null)));
    };
    const teamsPanel = picker ? el("div", { class: "opponent-teams" },
      el("h2", {}, picker.roles ? (picker.teams > 0 ? t("Teams and roles") : t("Sides")) : t("Teams")),
      el("div", { class: "opponent-teams-scroll" }, el("table", {}, teamsBody)),
      el("p", { class: "muted" }, t("Auto leaves the choice to the mode, which evens the teams out."))) : null;
    /** A full grid of watched trucks that loses one is a race to drive again, unless the player's own truck is still in it. */
    const afterRemove = (wasFull) => {
      if (!large && spectator && wasFull && selected.length < full && !selected.includes(playerTruck)) spectator = false;
    };
    const add = () => {
      for (const option of availableList.selectedOptions) {
        // The truck that fills the grid leaves no place for the player: the race is one to watch.
        if (!large && !spectator && selected.length === full - 1 && !selected.includes(option.value)) spectator = true;
        if (selected.length < limit() && !selected.includes(option.value)) selected.push(option.value);
      }
      draw();
    };
    const remove = () => {
      const removed = new Set([...selectedList.selectedOptions].map((option) => option.value));
      const wasFull = selected.length === full;
      selected = selected.filter((file) => !removed.has(file));
      afterRemove(wasFull);
      draw();
    };
    // The default number of computer opponents, as on the Options' Game page.
    const defaultCount = el("select", { "aria-label": t("Default computer opponents"), onchange: () => {
      settings.defaultOpponents = Number(defaultCount.value);
      saveSettings(settings);
    } }, ...startPlaces(Math.max(8, full) - 1).map((n) => el("option", { value: n, selected: n === Math.min(Math.max(8, full) - 1, settings.defaultOpponents ?? 3) }, String(n))));
    // Fill: random trucks added, the ones picked kept, until the list holds the default number (as many as the grid allows).
    const fill = () => {
      const want = Math.min(limit(), Number(defaultCount.value));
      const pool = trucks.filter((item) => (spectator || item.file !== playerTruck) && !selected.includes(item.file)).map((item) => item.file);
      while (selected.length < want && pool.length) {
        const [file] = pool.splice(Math.floor(Math.random() * pool.length), 1);
        selected.push(file);
        // A field larger than the game's may ask for more trucks than there are: they come round again.
        if (!pool.length && full > 8) pool.push(...trucks.filter((item) => spectator || item.file !== playerTruck).map((item) => item.file));
      }
      draw();
    };
    // AI Speed on this track (game/ai-speed.js `trackAiSpeed`): Options' until it is moved here.
    const aiSpeedNow = track ? trackAiSpeed(settings, track.raceType, trackKey(track)) : null;
    const aiSpeedOut = el("output", { class: "opt-value" }, `${aiSpeedNow}%`);
    const aiSpeedRow = track ? el("label", { class: "form-row", title: t("How fast the computer trucks drive on this track. Once moved it is remembered for the track; the other tracks keep the one in Options, Game") },
      `${t("AI Speed on this track")} `, el("input", {
        type: "range", min: AI_SPEED.min, max: AI_SPEED.max, step: AI_SPEED.step, value: aiSpeedNow, "aria-label": t("AI Speed on this track"),
        oninput: (event) => {
          const v = Number(event.target.value);
          aiSpeedOut.textContent = `${v}%`;
          settings.trackAiSpeeds = { ...settings.trackAiSpeeds, [trackKey(track)]: v };
          saveSettings(settings);
        },
      }), aiSpeedOut) : null;
    const dialog = el("dialog", { class: "opponents-modal", "aria-label": t("Computer Opponents") },
      el("h1", {}, t("Computer Opponents")),
      el("div", { class: "opponent-lists" },
        el("label", { class: "opponent-available" }, availableHead, el("div", { class: "opponent-filter-row" }, filter, kindMenu.element), availableList),
        el("div", { class: "opponent-moves" },
          el("div", { class: "opponent-moves-group" }, el("button", { onclick: add }, t("Add >")), el("button", { onclick: remove }, t("< Remove")),
            el("button", { onclick: () => { const wasFull = selected.length === full; selected = []; afterRemove(wasFull); draw(); } }, t("Remove all"))),
          el("button", {
            class: "opponent-fill", onclick: fill,
            title: t("Add trucks at random, keeping the ones already picked, until the list holds the default number of computer opponents"),
          }, t("Fill"))),
        el("label", {}, selectedHead, selectedList)),
      el("label", { class: "form-row" }, `${t("Default computer opponents")} `, defaultCount),
      el("label", { class: "form-row", title: t("Your place on the starting grid in a single-player race; Random leaves it to chance, as the game does") }, `${t("Start position")} `, startPlace),
      aiSpeedRow,
      el("label", { class: "form-row opponent-spectator" }, spectatorBox, ` ${t("Spectator mode")}`),
      note,
      teamsPanel,
      el("div", { class: "screen-actions" },
        el("button", { onclick: () => { selected = before.selected; spectator = before.spectator; cancelled = true; dialog.close(); } }, t("Cancel")),
        el("button", { class: "primary", onclick: () => dialog.close() }, t("Done"))));
    filter.addEventListener("input", draw);
    availableList.addEventListener("dblclick", add);
    selectedList.addEventListener("dblclick", remove);
    spectatorBox.addEventListener("change", () => {
      spectator = spectatorBox.checked;
      // Driving again: the player's own truck and the grid's last place are the player's.
      if (!spectator) selected = selected.filter((file) => file !== playerTruck).slice(0, full - 1);
      draw();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (picker && !cancelled) {
        settings.teamPicks = { ...(settings.teamPicks ?? {}), [team.id]: picks };
        saveSettings(settings);
      }
      resolve({ files: selected, spectator });
    }, { once: true });
    document.body.append(dialog);
    draw();
    dialog.showModal();
  });
}
