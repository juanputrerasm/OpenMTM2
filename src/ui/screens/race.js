/*
  The race (M7): the player's truck against the CPU trucks on a Circuit track.

  While the track builds, the loading screen (`ART\DATA480.RAW`) shows. The simulation runs in
  its own worker at a fixed 1/60 s; this screen sends the keys each frame and draws every truck
  between its last two simulated states. The HUD follows the game's (MONSTER_EXE_ANALYSIS.md
  11): lap time, best lap and clock, then place and lap. Through the 3 s countdown (6.1) every
  truck sits in Park and the start gantry's red lamps glow; at the start the green ones light. When the player finishes, the trucks still racing are fast-simulated
  ("Determining times for remaining trucks", section 5) and the results follow.

  Keys: arrows or WASD drive, Q / Z shift, H helicopter, Space horn, V camera, Esc or P pause.

  In a headset (docs/VR.md) the same race is drawn around the player: the camera key cycles the
  cab and chase views, C recentres, the HUD hangs from the seat as boards (render/xr/vr-hud.js),
  the pause menu is a board too, and the controllers drive (game/vr/controls.js). The renderer
  is the app's one shared renderer, so a headset session carries over from race to race.
*/
import { hoodEye } from "../../game/hood-eye.js";
import { clearStandingView, meshCoverTest, meshGroundFromBuild, viewBlocked, viewGroundOn } from "../../game/mesh-ground.js";
import { cameraSight, createLineHeights, loopPlatesFromBuild, surfaceModelsFromBuild } from "../../game/surface-models.js";
import { createSpawnGround } from "../../game/spawn-ground.js";
import { createMtm1Particles } from "../../render/mtm1-particles.js";
import { createEvoEngine, evoEngineFigures, stepEvoEngine } from "../../game/evo-engine.js";
import { createEvoParticles } from "../../render/evo-particles.js";
import { createEvoLifeScene } from "../../render/evo-life.js";
import { createLean, stepLean, touchLean } from "../../game/falling-trees.js";
import { createTruckReflections } from "../../render/truck-reflection.js";
import { createWaterMirror } from "../../render/water-mirror.js";
import { scaleParts, scaleTire } from "../../game/truck-scale.js";
import { STOCK_TIRE, dustLevel, sparkLevel, treadShare, wheelShare } from "../../game/tire-effects.js";
import { drawnTileGrid } from "../../game/particles.js";
import { drawAlpha, drawnTime } from "../../game/draw-time.js";
import { WATERMARK } from "../../app/version.js";
import { TREX } from "../../game/cheats.js";
import { moveToEvent, runEvent } from "../../app/tournament.js";
import { keyframeWeights } from "../../shared/keyframe-spline.js";
import { createConsole, distanceCommand } from "../console.js";
import { simGroundOfBuild, terrainOfBuild } from "../../shared/build-terrain.js";
import * as THREE from "three";
import { el } from "../dom.js";
import { createRaceChat } from "../race-chat.js";
import { ANNOUNCER, chatSettings, soloChatOn } from "../../game/chat.js";
import { keepNetCommands, netConsoleCommands } from "../net-console.js";
import { CAMERA_COMMAND_HELP, CAMERA_COMMAND_USAGE, cameraCommand, cameraCompletions } from "../camera-console.js";
import { latencyMs } from "../../net/legacy-session.js";
import { EXIT_CANCELLED } from "../../net/vendor/mtmnet/mtm2-packets.js";
import { AI_BEHAVIOUR_NAMES, DEFAULT_SETTINGS, PHYSICS_MODELS, evoForestModelFt, physicsModel, resolveAiBehaviour, resolvePhysics, saveSettings, tileOverlapOf } from "../../app/settings.js";
import { LOADING_BAR, raceAndSkill, raceInfoLines } from "../../game/loading-bar.js";
import { raceTypeName } from "../../game/menu-data.js";
import { createLoadingBoard } from "../loading-board.js";
import { createFlyController } from "../fly-controller.js";
import { flyStartPose } from "../../game/fly-camera.js";
import { LOOK_PITCH_MAX, cameraWheelAction, createCameraLook, createZoomReadout, keyZoomFactor, lookOptions, looksWith, turnedTarget, wheelPixels } from "../../game/camera-look.js";
import { WorkerClient } from "../../shared/worker-client.js";
import { addDebugInfo, feet, graphicsRefused, onReport, reportError } from "../../shared/error-report.js";
import { currentDriver, getHall, getProfiles, saveHall } from "../../app/profile-store.js";
import { prepareHallReplayId, writeHallReplayEntry } from "../../app/hall-replays.js";
import { fieldMutator, takesMoreTrucks } from "../../game/extensions/mutators.js";
import { moreStartPlaces, raceMutators, settingsByTruck } from "../../app/extensions.js";
import { addEntry } from "../../game/hall-of-fame.js";
import { ghostModelTruck } from "../../app/hall-race.js";
import { applyToGhostSettings, conditionStartSlot, conditionsFromSettings } from "../../game/race-conditions.js";
import { createLiveGhost, ghostEntrant, ghostFrame, ghostMapEntry } from "../../game/ghost-race.js";
import { parseReplayFile } from "../../game/replay.js";
import { createKeyboardInput } from "../../game/input/keyboard.js";
import { actionHeld, mergeBindings, raceKeyCombination, shiftFovUses } from "../../game/input/bindings.js";
import { SunFlare, sunBlocked } from "../../render/sun-flare.js";
import { enableSunShadows } from "../../render/sun-shadows.js";
import * as mtm2Sim from "../../vendor/openphotex/sim/mtm2/index.js";
import { COCKPIT_HEAD, cameraDisplayName, cockpitHeadTurn, cockpitPanelTurn, directionTurn, forgetKept, lookBackModes, raceDirection, shortcutView, stepCockpitHead, tiltRange, turnsWithKeys, viewTurnWay, keepTurn, keptTurn, startView, cameraSystem, COCKPIT_EYE, HOOD_MODE, withHood, CAMERA_CLEAR_FT, CAMERA_MODES, CAMERA_PITCH_RATE, CAMERA_TILT_RATE, INERTIA_MODE, cameraMode, modeForShortcut, systemViews, blimpCamera, blimpCameraNoCourse, courseCentroid, chaseMirrorFigures, chaseMirrorRect, createChaseCamera, fovBase, fovFor, groundHeightFn, nextInList, nextMode, normalZoomText, raceCamera, shortViews, zoomToFov, distanceZoom } from "../../game/cameras.js";
import { blimpGround, createBlimp, hasBlimp } from "../../game/blimp.js";
import { coverFor, echoTaps, soundRange, surfaceFamily } from "../../game/sound-model.js";
import { start as grimeStart, step as grimeStep, tireKinds } from "../../game/truck-grime.js";
import { createTireEffects } from "../../render/tire-effects.js";
import { createOcclusion } from "../../render/occlusion.js";
import { createStartLamps } from "../../render/start-lamps.js";
import { createDragTreeLamps } from "../../render/drag-tree-lamps.js";
import { createDragBeams } from "../../render/drag-beams.js";
import { createCpxWalls } from "../../render/cpx-walls.js";
import { createTrackLights } from "../../render/track-lights.js";
import { createHelicopters } from "../../render/heli-object.js";
import { createNameTags } from "../../render/name-tags.js";
import { NAMES_DRIVERS, nameLabel, nextNamesMode } from "../../game/names.js";
import { createAudio } from "../../audio/audio-engine.js";
import { createCommentaryAudio } from "../../audio/commentary-audio.js";
import { pickVideo, raceVideoKey } from "../../game/videos.js";
import { commentaryTables, createCommentaryQueue, createPhrasePicker, phraseText, textSeconds } from "../../game/commentary.js";
import { createCommentaryWatcher } from "../../game/commentary-events.js";
import { createTruckAudio } from "../../audio/truck-audio.js";
import { createExtensionAudio } from "../../audio/extension-audio.js";
import { createWorldAudio } from "../../audio/world-audio.js";
import { createWeatherScene } from "../../render/weather-scene.js";
import { artWeather, isSunrise, plainWeather, raceTimeOfDay, sceneWeather, weatherLook, WEATHER_CODES, WEATHER_NAMES, isUnderwater, resolveWeather, waterOffsetFt, weatherByName, weatherName } from "../../game/weather.js";
import { BRAKE_ON, POOL_STRENGTH, REAR_POOL, beaconLamps, beaconPools, beamAir, beamContrast, hasRoofLamps, headlightPool, lampsAtStart, nearestBeaconPools, poolLit, rearPools, roofPool, toggleLamps, weatherLamps } from "../../game/truck-lights.js";
import { nightGlowShare } from "../../game/lighting-settings.js";
import { morningSun, nightScene } from "../../game/lighting.js";
import { insideCab } from "../../render/lamp-light.js";
import { createRaceLine } from "../../render/race-line.js";
import { HELI_PATH_LAYER, createHeliPath } from "../../render/heli-path.js";
import { HELI_PATH_NAMES, HELI_PATH_USAGE, heliPathMode as nextHeliPathMode } from "../../game/heli-preview.js";
import { createGoldMode } from "../gold-mode.js";
import { ZOOM_ONE, createFovZoomInput, keptZoom, wheelZoom, zoomFactor, zoomFigure } from "../../game/z-zoom.js";
import { createGamepadInput, padDeadZone } from "../../game/input/gamepad.js";
import { createTouchControls } from "../touch-controls.js";
import { createRumble } from "../../game/input/rumble.js";
import { createRumbleReadout } from "../rumble-readout.js";
import { createExtensionHud } from "../../render/extension-hud.js";
import { createTextPanel, hudFontScale, hudTextScale, loadFont, useSystemFont } from "../../render/bitmap-text.js";
import { createRaceGauges, gearLabel } from "../../render/race-gauges.js";
import { createWaterEffects, createWaterSurface } from "../../render/water-effects.js";
import { lakeMeshes } from "../../render/lakes.js";
import { waterLevelAt } from "../../game/lakes.js";
import { createReplayRecorder } from "../../game/replay.js";
import { cameraAfterEnd, createRaceEnd } from "../../game/race-end.js";
import { createDragTree } from "../drag-tree.js";
import { DQ_CODE, OUT } from "../../game/drag-race.js";
import { createFpsCounter } from "../fps-counter.js";
import { createCrashDamage, crashDamageMessage } from "../../game/crash-damage.js";
import { createCaption } from "../../render/caption.js";
import { courseLoop, createCourseMap } from "../../render/minimap.js";
import { createOpenMap } from "../../render/open-map.js";
import { mapCourse } from "../../game/course-map-gates.js";
import { countedFrameMs, limitIntervalMs } from "../../render/frame-limit.js";
import { createLineGround } from "../../game/line-ground.js";
import { createBoxSolid, createCoverTest, groundBoxGrids } from "../../game/ground-boxes.js";
import { createCameraDecks } from "../../game/camera-decks.js";
import { createSummitSounds } from "../../game/summit-sounds.js";
import { coveredAt } from "../../game/ground-maps.js";
import { createCockpit, finderAngle } from "../../render/cockpit.js";
import { createCockpit3d } from "../../render/cockpit3d.js";
import { cpuNames, fillGrid, formatRaceTime, placePlayerAtSlot, raceDrivers, rankSummitByScore, seatDrivers, summitBoard } from "../../game/race-setup.js";
import { TIME_ATTACK_EXTENSION, createTimeAttack, ghostFromText, ghostKey as ghostKeyOf, ghostText } from "../../game/extensions/time-attack.js";
import {
  addFallingTree, createModelLibrary, createTrackWorld, disposeObject, moveObjects, occludees, poseFallingTree, removeFallingTree, setForestTree,
  setNormalMapStrength, setStartLights, skyColor, skyOf, updateSky, updateTrackWorld, placeSky,
} from "../../render/track-scene.js";
import { createTruckObject, hullPointsOf, interpolatePose, wholeBody } from "../../render/truck-object.js";
import { interpolateObject } from "../../render/object-pose.js";
import { nearestCopy, toSceneMatrix, worldFtOf, wrapFt } from "../../shared/scene-frame.js";
import { conformPose, createRelief, tireRadiusFt } from "../../game/terrain-relief.js";
import { trackVisuals, visualSettings } from "../../game/visuals.js";
import { applyGraphics, drawnPixelRatio } from "../../game/graphics.js";
import { graphicsHardware } from "../../app/graphics-hardware.js";
import { createScenery } from "../../render/scenery.js";
import { setLightsInFog } from "../../render/atmosphere.js";
import { createMenu, cycle } from "../../game/vr/menu.js";
import { msg } from "../../game/strings.js";
import { truckNotices } from "../../game/truck-missing.js";
import { SEAT_STEP_FT } from "../../game/vr/seat.js";
import { CAB_STYLES, VIEW_DISTANCES, VR_VIEWS } from "../../game/vr/settings.js";
import { createRaceVr } from "../../render/xr/race-vr.js";
import { vrButton } from "../vr-button.js";
import {
  extensionFinderTarget, extensionHud, extensionResult, extensionKeepsRace, extensionMapMarks, extensionMapPoints, extensionMarkerTarget, extensionNetFromWire,
  extensionNetOwnFromWire, extensionNetOwnToWire, extensionNetToWire, extensionResultTime, extensionTruckLabels, extensionTruckMarks, prepareExtensionRace, resolveRaceExtension,
  extensionKeyAction, extensionTruckOut, damageColour,
} from "../../game/extensions/race-loader.js";
import { LOOSE_WHEEL_TEXT, damagePercent, damageText, entrantTeamPicks, extensionTruckScale, looseWheelsFor, settingsForExtension, soloExtension, usesCombatDamage } from "../../game/extensions/loader.js";
import { createExtensionScene } from "../../render/extensions/loader.js";
import { GRASS_RADII, grassLevel } from "../../render/evo-grass.js";
import { createNetRace } from "../../net/net-race.js";
import { showPrompt } from "../dialogs.js";
import { effectiveAiSpeed, trackAiSpeed } from "../../game/ai-speed.js";
import { withHostRules } from "../../game/host-rules.js";
import { listedTruck, truckStem } from "../../shared/truck-files.js";
import { createLooseParts } from "../../render/loose-parts.js";
import { createCrushedCarScene } from "../../render/crushed-cars.js";
import { trackByKey, trackKey } from "../../shared/track-files.js";

/** The race HUD text is a light grey with a one-pixel black shadow (the game's own look). */
const DRIVE_MODES = ["2WD", "4WD High", "4WD Low"];
/** An Evolution vehicle's two engine boards: each one's width in font pixels, and the gap between them in 640 x 480 ones. */
const ENGINE_BOARD_W = 118, ENGINE_BOARD_GAP = 12;
const HUD_GREY = "#cfcfcf";
/** A headset draws everything twice: the smoothed ground is drawn fine less far out than on the flat screen (render/track-scene.js). */
const HEADSET_FINE_RANGE_FT = 800;
/** About how tall a headset's picture is for one eye, pixels: rain and snow are kept no thinner than one of them. */
const HEADSET_VIEW_HEIGHT = 1800;

// The demo moves the camera on to the next truck every 10 seconds (MONSTER_EXE_ANALYSIS.md, camera views).
const DEMO_CAPTION = msg("Demo mode. Press any key to begin"), DEMO_CAMERA_S = 10;
/** Before the race's clock starts, this many frames in a row must each take less than `WARM_FRAME_S`; `WARM_LIMIT_MS` at most. */
const WARM_FRAMES = 6, WARM_FRAME_S = 0.08, WARM_LIMIT_MS = 15000;
/** A simulation step not answered in this long is reported: the simulation is stuck or gone. */
const STALL_MS = 10000;
/** A step this late is noted in the console, so a shorter hold-up (the controls seeming to lock for a few seconds) shows. */
const STALL_WARN_MS = 3000;

/** How much of the race the pause menu's instant replay shows: as much as the recorder keeps, an hour. */
const INSTANT_REPLAY_S = 3600;

/** A terrain cell's side: the draw distance is set in cells. */
const TERRAIN_CELL_FT = 32;

/**
 * The loading screen's report: what went wrong (a track that cannot be loaded) or what is missing (files the track
 * names that no archive has). Close goes back to the Races screen; when the race can still run, Race anyway goes on.
 * (`leave`). Resolves true to go on.
 */
function loadReport(container, context, track, { heading, lines, fatal, leave }) {
  return new Promise((resolve) => {
    const shown = lines.slice(0, 14);
    const { t } = context;
    const dialog = el("dialog", { class: "load-report", "aria-label": t(heading) },
      el("h1", {}, t(heading)),
      el("p", { class: "muted" }, track?.name ?? ""),
      el("ul", {}, ...shown.map((line) => el("li", {}, line)), ...(lines.length > shown.length ? [el("li", {}, t("and <<1>> more", lines.length - shown.length))] : [])),
      el("div", { class: "screen-actions" },
        ...(fatal ? [] : [el("button", { onclick: () => { dialog.close("go"); } }, t("Race anyway"))]),
        el("button", { class: "primary", onclick: () => dialog.close("close") }, t("Close"))));
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (dialog.returnValue === "go") { resolve(true); return; }
      resolve(false);
      leave();
    }, { once: true });
    container.append(dialog);
    dialog.showModal();
  });
}

/**
 * The physics line of Z mode (MTM1_MONSTER_EXE_ANALYSIS.md 3): the player's forward speed in ft/s, gear, throttle and
 * brake, and the physics model. The game's line also has the control flag, the course and the substep count, which
 * the page is not told.
 */
export function zPhysicsLine(sound, physics) {
  if (!sound) return null;
  const pct = (v) => `${Math.round((v ?? 0) * 100)}%`;
  return `Vel ${sound.forward.toFixed(1)} Gear ${sound.gear} Thr ${pct(sound.throttle)} Brk ${pct(sound.brake)} ${physics}`;
}

/** The key that switches a watched race's free camera on and off. */
export const SPECTATOR_FLY_KEY = "KeyB";
/** What a spectator race says as it starts, in the free camera it starts in (OpenMetalCrush; user 2026-12-18). */
export const SPECTATOR_CAPTION = msg("Spectator mode, free camera. B: watch the trucks. P: pause the race. Esc: pause menu");
/** P holds a watched race and lets it go, without the pause menu (OpenMetalCrush; user 2026-12-18). */
export const SPECTATOR_HOLD_KEY = "KeyP";

/** Compile what `scene` draws for `camera` and upload its textures; a failure leaves it to the first frames. */
async function warmScene(renderer, scene, camera) {
  try {
    await renderer.compileAsync(scene, camera);
    const textures = new Set();
    scene.traverseVisible((object) => {
      for (const material of Array.isArray(object.material) ? object.material : object.material ? [object.material] : []) {
        for (const value of Object.values(material)) if (value?.isTexture && !value.isRenderTargetTexture) textures.add(value);
        for (const uniform of Object.values(material.uniforms ?? {})) if (uniform?.value?.isTexture && !uniform.value.isRenderTargetTexture) textures.add(uniform.value);
      }
    });
    for (const texture of textures) renderer.initTexture(texture);
  } catch (error) {
    console.warn("Warming the scene's shaders failed; the first frames will build them.", error);
  }
}

/** The nearest the camera draws, feet. */
const CAMERA_NEAR_FT = 0.5;

export default async function mount(container, context, params) {
  // What a race that fails to start must still stop (the simulation worker, started before the track is in).
  const owned = [];
  try {
    return await mountRace(container, context, params, owned);
  } catch (error) {
    console.error(error);
    for (const stop of owned) { try { stop(); } catch { /* already gone */ } }
    container.replaceChildren();
    await loadReport(container, context, params.track, { heading: msg("This track could not be loaded"), lines: [String(error?.message ?? error), ...(graphicsRefused(error) ? [t(graphicsRefused(error))] : [])], fatal: true,
      leave: owned.leave ?? (() => context.router.go("race-select", {}, { replace: true })) });
    return {};
  }
}

async function mountRace(container, context, params, owned = []) {
  const { track, laps, difficulty, truck: playerTruck, trucks: catalogTrucks, setup, weather: chosenWeather } = params;
  // The keys are tracked from the loading screen on, so a key held while the track loads is already down at the start.
  let gold = null;
  const keys = createKeyboardInput(window, () => context.settings.bindings, (code) => !!gold?.claimsChord(code));
  owned.push(() => keys.dispose());
  /**
   * A network race (docs/MULTIPLAYER.md, app/net.js): `{ link, entrants, host, policy, rateHz }`. Every machine drives its
   * own truck and the host the computer trucks; the others' come over the network.
   */
  const net = params.net ?? null;
  /**
   * The game's own protocol: a classic session ("legacy") or a Community Patch 4 room ("cp4", its trucks played back
   * as CP4 does, CP4_EXE_ANALYSIS.md 18). Neither has the room protocol's extensions, wheels or mode state.
   */
  const classicNet = !!net && (net.policy === "legacy" || net.policy === "cp4");
  // Recorded runs raced against live as see-through ghosts: a Hall of Fame recording, or other recorded runs.
  const ghostParam = params.ghost && typeof params.ghost === "object" ? params.ghost : null;
  const ghostRuns = [];
  if (ghostParam) {
    for (const run of [ghostParam, ...(Array.isArray(ghostParam.extra) ? ghostParam.extra : [])]) {
      const replay = run?.replay ?? (run?.replayText ? parseReplayFile(run.replayText) : null);
      if (replay?.vehicles?.length) ghostRuns.push({ ...run, replay });
    }
  }
  const ghostConditions = ghostRuns[0]?.conditions ?? ghostRuns[0]?.replay?.conditions ?? null;
  // The game rules this race runs by: the player's settings, with an online room owner's rules over them (game/host-rules.js),
  // and a ghost race's recorded shared rules while keeping the live driver's own difficulty.
  let raceRules = net?.rules ? withHostRules(context.settings, net.rules) : context.settings;
  if (ghostConditions) raceRules = applyToGhostSettings(ghostConditions, raceRules);
  /** Optional race behavior supplied by the extension loader, or null for the track's own race. */
  const extension = !params.demo ? resolveRaceExtension(params.gameMode, track) : null;
  const gameMode = extension?.id ?? null;
  /** An extension played on the track's own race (Race & Rumble): checkpoints, laps and the race's ending. */
  const keepsRace = extensionKeepsRace(extension);
  /** The trucks' size against their own (Tiny trucks), 1 in any other race. */
  const truckScale = extensionTruckScale(extension);
  /** Free roam: the track with no race on it (no checkpoints, laps, places or results) and the player alone. */
  const freeRoam = !!params.freeRoam && !params.demo && !gameMode;
  const opponents = freeRoam ? [] : params.opponents;
  /** Monster Demo: every truck drives itself, the RaceCam moves from truck to truck, and any key goes back to the start screen. */
  const demo = !!params.demo;
  // Spectator mode (the port's): the computer's trucks race and nobody drives. Not free roam, which has no race.
  const spectator = !!params.spectator && !freeRoam && !demo;
  /**
   * Whether the race is watched: in spectator mode from the start, and in a mode whose players watch on when they are
   * out (Combat's, `watchWhenOut`) from when the player is (`startWatching`).
   */
  let watching = spectator;
  /**
   * Whether Leave and watch is offered: a race with other trucks to watch, the player driving, in the default mode,
   * Race & Rumble or a mode whose players watch on when out (Combat). Not in free roam, a demo or a mode driven alone.
   */
  const canLeave = !spectator && !demo && !freeRoam && (params.opponents?.length ?? 1) > 0
    && (!!extension?.watchWhenOut || !gameMode || (keepsRace && !soloExtension(extension)));
  /** The player chose Leave and watch outside Combat: their truck drives on by itself. */
  let leftRace = false;
  /** A mode's own action for the simulation (Combat's repair, leaving the fight), sent with the next input. */
  let modeAction = null;
  /**
   * A pass run for a drag weekend (ui/screens/drag-event.js): `entrants` says who is in which lane (`slot`), a player or not,
   * each with its `driver` in the event. The pass's results go back to the weekend's screen, not to the Winner's Circle.
   */
  const eventPass = params.drag ?? null;
  /** Time Attack's End Race: the laps driven bank to the Hall of Fame (set once the session exists). */
  let bankTimeAttack = null;
  /** Where leaving the race goes: back to the weekend, or the Races screen. */
  const leave = () => (bankTimeAttack?.(), net ? (net.link.leave(), net.link.finish(), context.router.go(net.pass ? "net-weekend" : "multiplayer", {}, { replace: true }))
    : params.tournament ? context.router.go("tournament", {}, { replace: true }) : eventPass
    ? context.router.go("drag-event", {}, { replace: true })
    : context.router.go("race-select", { mode: track?.raceType }, { replace: true }));
  // For the report of a race that could not be made (`mount`).
  owned.leave = leave;
  const t = context.t;
  const weatherId = extension?.weather ?? resolveWeather(chosenWeather ?? context.settings.weather ?? 0, track.weatherMask);
  // The picture alone may be at Sunrise (game/weather.js `sceneWeather`): the simulation, the sounds, the replay and a saved
  // race keep `weatherId`.
  const timeOfDay = raceTimeOfDay(context.settings.timeOfDay, track.weatherMask, {
    net: !!net, demo, tournament: !!params.tournament, drag: !!params.drag, locked: extension?.weather !== null && extension?.weather !== undefined,
  });
  const sceneId = sceneWeather(timeOfDay, weatherId);
  let weatherNow = weatherId;
  const summit = track.raceType === "summit";
  const dragRace = track.raceType === "drag";
  const dragTree = createDragTree();
  // The toggleable FPS counter, in the top right (below the drag tree on a drag strip).
  // A click on it copies its figures with what a report of a slow race needs beside them: the build, the track, the
  // settings that decide the picture's cost, the graphics chip and the size drawn.
  const fpsCounter = createFpsCounter({
    visible: !!context.settings.fpsCounter,
    title: t("Click to copy these figures"),
    report: () => {
      const s = context.settings, hardware = graphicsHardware();
      return [
        `${WATERMARK}, ${track.file ?? track.name}, ${(params.opponents?.length ?? 0) + 1} trucks${gameMode ? `, ${gameMode}` : ""}`,
        `graphics ${s.graphics}, look ${s.look}, aa ${s.aa}, picture ${Math.round((Number(s.renderScale) || 1) * 100)}%, draw distance ${s.drawCells}, physics ${s.physics}, vsync ${s.vsync ? "on" : "off"}`,
        `${hardware.renderer || "unknown graphics"}, ${renderer.domElement.width}x${renderer.domElement.height}`,
      ];
    },
  });
  // The rumble readout (ui/rumble-readout.js): whether the pad rumbles, and how hard. A testing aid, no longer offered
  // in Options, so it stays hidden.
  const rumbleReadout = createRumbleReadout({ visible: false });
  // The app's one renderer and its canvas (render/xr/xr-host.js); a headset shows this note meanwhile.
  context.xr.setBoard(createMenu({ title: t("Loading"), lines: [track.name] }));
  const host = await context.xr.host();
  const { renderer, canvas } = host;
  canvas.className = "race-canvas";
  const loading = el("div", { class: "race-loading" });
  // What goes wrong (a track without a start grid) is said under the loading screen.
  const loadingText = el("p", { class: "race-loading-text" });
  // The loading screen with MTM2's bar (ui/loading-board.js), in the game's font once it is in.
  const board = createLoadingBoard();
  loading.append(board.element, loadingText);
  owned.push(() => board.dispose());
  const truckName = (file) => catalogTrucks.find((t) => t.file === file)?.name ?? file;
  const { race: barRaceLine, skill: barSkillLine } = raceAndSkill(track.name, difficulty, t);
  board.setRace(barRaceLine, barSkillLine);
  // The in-game font (Options, Advanced, OMTM2: OpenMTM2 font in-game), before this race loads any.
  useSystemFont(!!context.settings.systemFont);
  /** The lines at the top left: what this race is, with the physics and computer drivers it runs (`physicsId` once known). */
  const showRaceInfo = (physicsId, mutators = []) => {
    const physicsNow = physicsId ?? resolvePhysics(physicsModel(params.physics ?? raceRules.physics).id, playerTruck, track.game ?? null);
    board.setInfo(raceInfoLines({
      track: track.name, trackType: t(raceTypeName(track.raceType)), truck: truckName(playerTruck),
      mode: [extension ? t(extension.name) : params.freeRoam ? t("Free Roam") : t("Default"), ...mutators.map((m) => m.name)].join(" + "),
      physics: t(physicsModel(physicsNow).label), ai: t(AI_BEHAVIOUR_NAMES[resolveAiBehaviour(raceRules.aiBehaviour, physicsNow)]),
      cameras: t(cameraSystem(context.settings.cameraSystem).name),
    }, t));
  };
  showRaceInfo();
  board.begin(LOADING_BAR.loadSteps, t("Loading <<1>>…", track.name));
  loadFont(context.assets, "FNT1_480").then((font) => { if (font) board.setFont(font); });
  const mtm1Options = { sky: context.settings.mtm1EarthSky === true };
  // Auto picks again for this machine. A stored preset writes its own switches (game/graphics.js).
  applyGraphics(context.settings, graphicsHardware());
  // Before any material is made: whether the light the port drew from the start is dimmed in the fog.
  setLightsInFog(visualSettings(context.settings).weather);
  // The simulation worker is started now, so its modules load while the track is built.
  const sim = new WorkerClient(new URL("../../worker/sim-worker.js", import.meta.url));
  owned.push(() => sim.terminate());
  // The loading screen's art is asked for before the track, which keeps the worker busy (shown below).
  const loadingArt = context.assets.call("loadingScreen", { raceType: track.raceType });
  loadingArt.catch(() => {});
  const driver = currentDriver(await getProfiles(context));
  // The track is asked for first, so the worker builds it while the fonts and the cockpit's art come in. Who races is
  // drawn before it is built, for a full grid (game/race-setup.js `raceDrivers`), so the worker builds those trucks only
  // and not the whole catalogue; the grid's size trims the field once the track is in.
  // The imported mutators the player has on (docs/EXTENSIONS.md, "Imported extensions"): single races only for now. Asked
  // for here because one may make room for more trucks than the game's eight (`maxTrucks`).
  const mutatorsOf = async (model) => (net || demo || params.tournament || eventPass ? [] : raceMutators(context, model));
  const expectedPhysics = resolvePhysics(physicsModel(params.physics ?? raceRules.physics).id, playerTruck, track.game ?? null);
  let mutators = await mutatorsOf(expectedPhysics);
  const roomMaker = takesMoreTrucks(track) ? fieldMutator(mutators) : null;
  // A network race's drivers are the session's, this player first, each with the network's vehicle number.
  const drivers = eventPass ? null
    : net ? [...net.entrants].sort((a, b) => Number(b.local) - Number(a.local)).map((e) => ({
      name: e.name, file: e.file, player: e.local, vehicle: e.vehicle, remote: !e.owned, computer: e.computer,
      // Who drives it in the session (a member id or DirectPlay id), for the chat's colours and teams.
      member: e.computer ? null : e.dpid ?? null,
    }))
    : raceDrivers({ playerTruck, trucks: catalogTrucks, slots: roomMaker?.maxTrucks ?? 8, opponents, playerName: driver.name, spectator, names: cpuNames(context.settings.aiNames) });
  for (const run of ghostRuns) run.modelTruck = ghostModelTruck(run.replay, catalogTrucks, run.truck, playerTruck);
  const raceTruckFiles = [...new Set([playerTruck, ...(eventPass ? eventPass.entrants : drivers).map((e) => e.file), ...ghostRuns.map((r) => r.modelTruck)])];
  // The track build's parts as they begin (worker/track-build.js), each a step of the bar.
  const offLoadProgress = context.assets.on("load-progress", ({ text }) => board.step(t(text)));
  owned.push(offLoadProgress);
  const buildRequest = context.assets.call("trackRender", {
    evoForest: context.settings.evoForest !== false,
    path: track.path, scope: track.scope, detailLevel: extension?.detailLevel ?? context.settings.detailLevel, raceType: track.raceType,
    truckFiles: raceTruckFiles, weather: weatherId, lightWeather: artWeather(sceneId), mtm1: mtm1Options, tileOverlap: params.tileOverlap ?? tileOverlapOf(context.settings),
    // The port's own scenery, each part as Options has it (game/visuals.js; docs/VISUALS.md).
    visuals: trackVisuals(context.settings, { weather: weatherId, weatherMask: track.weatherMask }),
    smoothTiles: context.settings.look === "enhanced",
    // The enhanced look draws the sun's shadows: a 4x4 Evolution level's painted ones are left off (worker/evo-track-build.js).
    sunShadows: context.settings.look === "enhanced",
  });
  // Awaited below; marked as handled now, so a failure while the fonts load is not reported as unhandled first.
  buildRequest.catch(() => {});
  // Community Patch 4's 3D cockpit for the player's truck (worker/cockpit3d.js), where a mounted archive has it.
  const cockpit3dRequest = playerTruck
    ? context.assets.call("cockpit3d", { truck: playerTruck }).catch(() => null) : Promise.resolve(null);
  // The HUD is drawn with the game's own fonts (ART\FNT1_480 for rows, FNT2_480 for messages).
  const [hudFont, messageFont, lcdFont, needle, cockpitArt, effectsArt] = await Promise.all([
    loadFont(context.assets, "FNT1_480"), loadFont(context.assets, "FNT2_480"), loadFont(context.assets, "FNTO_480"), context.assets.call("needle").catch(() => null),
    context.assets.call("cockpit", { weather: artWeather(sceneId), path: track.path, scope: track.scope }).catch(() => null), context.assets.call("effectsArt").catch(() => null),
  ]);
  const scale = Math.max(1, window.innerHeight / 480);
  // The timing board is in the Small LCD font, whose digits all have the same width (the clock reads "0 1:04.91").
  // 202 font pixels wide: Community Patch 3's board, labels 198 font pixels from the values' right edge.
  const hud = createTextPanel(lcdFont ?? hudFont, { width: 202, scale, rowHeight: 15, labelColor: HUD_GREY, valueColor: HUD_GREY });
  hud.element.classList.add("race-hud");
  hud.element.hidden = context.settings.timingHud === false;
  // A watched race with the camera flown free: the watched truck's times give way to the race's lap and clock, at the top.
  const flyHud = createTextPanel(lcdFont ?? hudFont, { fit: true, scale, rowHeight: 15, labelColor: HUD_GREY, valueColor: HUD_GREY });
  flyHud.element.classList.add("race-fly-hud");
  flyHud.element.hidden = true;
  // What imported mutators draw (their `hud`).
  const mutatorHud = createExtensionHud();
  // 4x4 Evolution's transfer case for an Evo vehicle (Evo physics): 2WD, 4WD High or 4WD Low, over the gear strip.
  const driveHud = createTextPanel(hudFont, { fit: true, scale, color: HUD_GREY });
  driveHud.element.classList.add("race-drive-hud");
  driveHud.element.hidden = true;
  // Its engine's oil, water, fuel and boost over that (game/evo-engine.js), two boards of two so that no figure moves another.
  const engineHuds = [0, 1].map(() => {
    const panel = createTextPanel(hudFont, { width: ENGINE_BOARD_W, scale, labelColor: HUD_GREY, valueColor: HUD_GREY });
    panel.element.classList.add("race-drive-hud");
    panel.element.hidden = true;
    return panel;
  });
  const gauges = createRaceGauges(hudFont, { needle, units: context.settings.units });
  gauges.setVisible(context.settings.dashboard !== false);
  /*
    What the cockpit view shows: MTM2's own dashboard, with its three-gear shifter, only for an MTM truck. Another game's
    vehicle (a 4x4 Evolution truck may have any number of gears) has the chase view's gauges and gear strip in its place.
  */
  const fullCockpit = !/^(CPR|EVO1|EVO2):/i.test(playerTruck ?? "");
  const cockpit = createCockpit(cockpitArt, { needle, font: hudFont, units: context.settings.units });
  // The caption bar: the game's large font on a dark rectangle at the bottom, for every in-race message.
  const caption = createCaption(messageFont);
  // The headset's own copies of the rows and messages, at a size it shows sharply (render/xr/vr-hud.js).
  const vrTiming = createTextPanel(lcdFont ?? hudFont, { width: 206, scale: 3, rowHeight: 15, labelColor: HUD_GREY, valueColor: HUD_GREY, backing: "rgba(0, 0, 0, 0.34)" });
  const vrMessage = createTextPanel(messageFont, { width: 360, scale: 2, align: "center", backing: "rgba(0, 0, 0, 0.42)" });
  // The headset's copy is drawn only while a headset shows it; the rows it missed are drawn when it begins to.
  let vrRowsMissed = null;
  /**
   * Advanced damage (Loose Wheels): the board's last line, the damage left before a wheel comes off for the player's
   * truck (the watched one when watching); 0% with a wheel off, with the pit crew's or the wait's seconds.
   */
  let wheelsNow = null;
  const withDamage = (rows) => {
    const view = wheelsNow?.trucks?.[watching ? cameraTarget : 0];
    if (!view) return rows;
    const d = damageText(view);
    const figure = [{ text: `${d.percent}%`, color: damageColour(d.percent / 100) }];
    if (d.extra !== null) figure.push({ text: d.pit ? ` ${t("pit")} ${d.extra}s` : ` ${d.extra}s` });
    return [...rows, [t("Wheels:"), figure]];
  };
  const setHud = (raw) => {
    const rows = withDamage(raw);
    hud.set(rows);
    if (host.presenting) { vrTiming.set(rows); vrRowsMissed = null; } else vrRowsMissed = rows;
  };
  const syncVrHud = () => { if (vrRowsMissed && host.presenting) { vrTiming.set(vrRowsMissed); vrRowsMissed = null; } };
  const showMessage = (text) => { caption.show(text, Infinity); vrMessage.set([text]); };
  host.menu.setFonts(messageFont, hudFont);
  const pauseMenu = el("div", { class: "race-pause", hidden: true });
  // The Names key (game/names.js): what the course map and the labels over the trucks say. A party mode starts with the
  // drivers' names on, so who is It, on which team, racing or blocking, can be told at once.
  // So does every extension's race; the Names key changes it from there.
  // Otherwise the race starts with the mode the Names key last left (settings.names).
  const savedNames = Number.isInteger(context.settings.names) && context.settings.names >= 0 && context.settings.names <= 3 ? context.settings.names : 0;
  // A mode may say so in its manifest (`names: false`: Time Attack, the player alone).
  let namesMode = extension && extension.names !== false ? NAMES_DRIVERS : savedNames;
  const enterVr = vrButton(context, "race-vr");
  const view = el("section", { class: "race-view" }, canvas, ...(cockpit ? [cockpit.dashboard, cockpit.mirror, cockpit.finder] : []), mutatorHud.element, hud.element, flyHud.element, driveHud.element, ...engineHuds.map((p) => p.element), dragTree.element, fpsCounter.element, rumbleReadout.element, gauges.element, caption.element, enterVr.element, pauseMenu, loading);
  container.append(view);

  let disposed = false;
  const cleanups = [() => { enterVr.dispose(); context.xr.setBoard(null); }, () => sim.terminate()];
  // Every cleanup runs, whatever another one throws (a skipped one leaves the track's music and the simulation running
  // under the menus); and what is set up after the screen was left is released at once.
  const release = (f) => { try { f(); } catch (error) { console.error(error); } };
  cleanups.push = (...fns) => {
    if (disposed) { fns.forEach(release); return cleanups.length; }
    return Array.prototype.push.apply(cleanups, fns);
  };
  const unmount = () => {
    if (disposed) return;
    disposed = true;
    for (const f of cleanups.splice(0).reverse()) release(f);
  };
  cleanups.push(() => keys.dispose());

  // The loading screen art, scaled to the window.
  loadingArt.then((image) => { if (image && !disposed) board.setArt(image); }).catch(() => {});

  const build = await buildRequest;
  /** Community Patch 4 2.0.52.4's race rules for this track (`.CPX`, game/cpx-rules.js), or null. */
  const cpxRules = build.sim?.raceRules ?? null;
  offLoadProgress();
  if (disposed) return { unmount };
  // The world's size (8192 ft, or a track format version 6 world's: docs/EXTENSIONS.md): the wrap and the nearest copy.
  const worldFt = worldFtOf(build);
  if (build.problems?.length && !demo) {
    const go = await loadReport(view, context, track, { heading: msg("Files this track names are missing"), lines: build.problems, fatal: false, leave });
    if (!go || disposed) return { unmount };
  }
  cleanups.push(() => board.dispose());
  const extensionTerrain = extension ? terrainOfBuild(build) : null;
  const extensionGround = (x, z) => mtm2Sim.groundHeightAt(extensionTerrain, x, z);
  // Where a party mode sets a truck down: the drivable surface (ground boxes, road and track meshes), not only the terrain.
  const spawnGround = extension ? createSpawnGround(build, extensionTerrain) : roomMaker && drivers.length > build.sim.grid.length ? createSpawnGround(build, terrainOfBuild(build)) : null;
  // A party mode on a track with too few start slots (a free roam level has one, or none) gets a grid round the first;
  // a room fills a full one, the same on every machine, since its vehicle numbers are the slots.
  let grid = extension ? fillGrid(build.sim.grid, net ? 8 : Math.min(8, drivers?.length ?? 8), spawnGround, build.sim.start) : build.sim.grid;
  let roomProblem = null;
  if (roomMaker && drivers.length > grid.length) {
    const course = (Number(difficulty) === 2 && build.sim.proRaceCourse) || build.sim.raceCourse || build.sim.course;
    ({ grid, problem: roomProblem } = await moreStartPlaces(roomMaker, { grid, count: drivers.length, course, closed: track.raceType === "circuit" && !build.sim.courseOpen, worldFt, heightAt: spawnGround }));
    if (disposed) return { unmount };
  }
  let entrants = eventPass
    ? eventPass.entrants.filter((e) => build.truckModels[e.file] && e.slot < grid.length)
    // A network race's slot is its vehicle number's grid place (the host's 0x87).
    : net ? drivers.filter((d) => build.truckModels[d.file] && d.vehicle - 1 < grid.length).map((d) => ({ ...d, slot: d.vehicle - 1 }))
    // Single player: the player's own grid place when one is picked (Start position), else the shuffle.
    : seatDrivers(drivers.filter((d) => build.truckModels[d.file]), grid.length, Math.random,
      spectator || demo ? 0 : Number(params.startPlace ?? raceRules.startPlace) || 0);
  // A ghost race places the player on the recorded human truck's exact grid slot.
  const ghostSlot = conditionStartSlot(ghostConditions);
  if (ghostSlot !== null && !net && !eventPass) entrants = placePlayerAtSlot(entrants, grid.length, ghostSlot);
  const extensionRace = prepareExtensionRace(extension, {
    build, entrants, length: laps, settings: settingsForExtension(raceRules, extension),
    groundHeightAt: extensionGround, spawnHeightAt: spawnGround, raceType: track.raceType, grid,
    // The teams (and roles) picked in the Computer Opponents dialog; a room's are its own.
    picks: extension && !net ? entrantTeamPicks(context.settings, extension, entrants) : null,
  });
  /** What an extension draws, and what its replay draws again. */
  const extensionDress = extensionRace?.dress ?? null;
  // The course map (Map key), from the SIT's primary course.
  // The trucks race the game's course 1, or course 2 on Professional when the SIT has one (MONSTER_EXE_ANALYSIS.md 9;
  // worker/track-build.js `raceCourse`, `proRaceCourse`); the map draws the primary course whichever they race, and none
  // where the race has none, as Hockey and Soccer (game/course-map-gates.js `mapCourse`). A drag strip's courses are
  // its lanes instead (6.4), whatever the difficulty.
  const raceCourse = track.raceType === "drag" ? build.sim.course
    : (Number(difficulty) === 2 && build.sim.proRaceCourse) || build.sim.raceCourse || build.sim.course;
  // A Summit Rumble's map shows the summit and the scoring zone (checkpoints 0 and 1, 6.3), not a course.
  // Options, Advanced, OMTM2: Course map. The OpenMTM2 map (a strip on the right) or MTM2's own, from the next race.
  const minimap = (context.settings.mapStyle === "classic" ? createCourseMap : createOpenMap)(mapCourse(build.sim.course, extensionRace?.course ?? raceCourse), {
    font: hudFont, open: !!build.sim.courseOpen, worldFt, summit: !!summit, zoom: context.settings.openMapZoom,
    // A Parallel race (.CPX mode 2): lane 2 drives course 1, drawn in its own colour (CP4_ENGINE_UPDATES.md 8.6).
    lane2: cpxRules?.mode === 2 ? build.sim.routeCourses?.[1] ?? null : null,
    areas: summit ? { zone: build.sim.checkpoints?.[0]?.gate ?? null, summit: build.sim.checkpoints?.[1]?.gate ?? null } : null,
  });
  // Each map keeps its own Map key mode: the classic one starts off, the OpenMTM2 one shown.
  const mapModeKey = context.settings.mapStyle === "classic" ? "minimap" : "openMapMode";
  minimap.setMode(context.settings[mapModeKey]);
  /** The checkpoints the map marks: each gate's place, heading and half its width (its box's size across the road). */
  const mapGates = (build.sim.checkpoints ?? []).map((c) => (c?.gate?.position ? { pos: c.gate.position, psi: c.gate.angles?.[2] ?? 0, half: (c.gate.size?.[0] ?? 0) / 2 } : null));
  view.append(minimap.element);
  cleanups.push(() => minimap.dispose());
  // Pixel for pixel on the screen, at the size the plain-text labels had (render/name-tags.js `nameTagScale`).
  const nameTags = createNameTags(entrants.length + ghostRuns.length, hudFont);
  view.append(nameTags.element);
  /*
    A single-player race's chat box (Options, Advanced, OMTM2: Chat box in single player; ui/race-chat.js `local`): the
    announcer's text commentary and the race's messages go to it as a log, in place of the caption bar, and the player
    may type lines only they see. MTM2 caption bar (Advanced, MTM2) keeps the game's caption bar instead.
  */
  const soloChat = !net && !demo && soloChatOn(context.settings)
    ? createRaceChat({ context, view, entrants, local: { name: driver.name || t("You") } }) : null;
  if (soloChat) cleanups.push(() => soloChat.dispose());
  /** A race message: to the chat box's log when it is on, else in the caption bar for `seconds`. */
  const say = (text, seconds) => { if (soloChat) soloChat.notice(text); else caption.show(text, seconds); };
  if (!grid.length || !build.truckModels[playerTruck]) {
    loadingText.textContent = `${track.name} has no start grid, or ${truckName(playerTruck)} could not be built.`;
    loading.append(el("button", { "data-menu-sound": "STARTOFF", onclick: () => context.router.back() }, t("Back")));
    return { unmount };
  }

  const look = context.settings.look === "enhanced" ? "enhanced" : "classic";
  const scene = new THREE.Scene();
  const drawDistance = Math.max(16, Math.min(256, context.settings.drawCells ?? 128)) * TERRAIN_CELL_FT;
  const camera = new THREE.PerspectiveCamera(60, 1, CAMERA_NEAR_FT, drawDistance);
  /** A truck's frame in the scene at the size it is drawn: a place in its body, full size, is where the small truck has it. */
  const truckBody = (p) => new THREE.Matrix4().fromArray(toSceneMatrix(p.matrix, p.pos)).scale(new THREE.Vector3().setScalar(truckScale));
  const background = skyColor(build.sky);
  scene.background = background;
  scene.fog = new THREE.Fog(background, 2500, 7000);
  const v = build.sunVector ?? [46333, -46333, 0];
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-v[0], -v[1], v[2]).normalize();
  /** The way the sunlight travels, in the scene. */
  const sunTravel = sun.position.clone().negate();
  // Where the sun's disc and flare stand at Sunrise; in the other weathers they stand at the level's own sun.
  const morningTravel = new THREE.Vector3(...morningSun(sun.position.toArray())).negate();
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
  scene.add(sun, ambientLight);
  // What "Natural light" changes of the world itself (docs/VISUALS.md, "Light"): it is the enhanced look's.
  const naturalLight = look === "enhanced" && visualSettings(context.settings).light;
  setNormalMapStrength(context.settings.cp4NormalMapStrength ?? 100);
  const world = createTrackWorld(build, look, {
    backdrops: !!context.settings.backdrops, drawDistance, naturalLight,
    terrainDetail: context.settings.terrainDetail !== false, reflections: context.settings.reflections !== false,
    grass: GRASS_RADII[grassLevel(context.settings)], groundBoxDetail: context.settings.cp4GroundBoxDetail === true,
    crushedCars: context.settings.realisticCrush !== false,
    crushModels: true,
  });
  scene.add(world);
  // 4x4 Evolution's trees by id, and the leans under way (game/falling-trees.js).
  const treeObjects = new Map((build.objects ?? []).filter((o) => typeof o.sitIndex === "string" && o.sitIndex.startsWith("t")).map((o) => [o.sitIndex, o]));
  const falls = [];
  // The physics model (Options, Game; the console's `physics`): the 1996 game has no crash damage.
  // "auto" picks the model of the player's vehicle's game, "track" the track's (app/settings.js `resolvePhysics`).
  const physicsSetting = physicsModel(params.physics ?? raceRules.physics).id;
  const physics = resolvePhysics(physicsSetting, entrants.find((e) => e.player)?.file ?? playerTruck, build.game ?? track.game ?? null);
  showRaceInfo(physics);
  const playerIndex = Math.max(0, entrants.findIndex((e) => e.player));
  const raceDifficulty = Number.isFinite(Number(difficulty)) ? Number(difficulty) : 1;
  const replayConditions = conditionsFromSettings(raceRules, physics, raceDifficulty, entrants[playerIndex]?.slot ?? null);
  // Loose Wheels (Options, Game; game/extensions/loose-wheels.js): the simulation's payload, or null.
  // Online, the room's rule (its owner's settings), and only in a room: the classic game's packets cannot carry wheels.
  const looseWheels = net
    ? (!classicNet && net.wheels?.on ? looseWheelsFor({ ...raceRules, looseWheels: true, crashDamage: true, looseWheelsRepairS: net.wheels.repairS }, { extension, physics }) : null)
    : looseWheelsFor(raceRules, { extension, physics });
  const extensionScene = createExtensionScene(scene, world, extensionDress, { looseWheels: !!looseWheels });
  // Parts off a destructible truck (docs/DESTRUCTIBLE_TRUCKS.md), in any mode.
  // Top-crush cars that dent where the tires press them (Options, "Realistic car crushing").
  const crushedCars = createCrushedCarScene(scene, world, { worldFt });
  const looseParts = entrants.some((e) => build.truckModels[e.file]?.destructible) ? createLooseParts(scene) : null;
  // Sound: the engines, skids and impacts of every truck, and the world's ambience and music.
  context.menuMusic?.stop();
  // Reuse the already unlocked menu context. A newly created context after the asynchronous
  // track load can be blocked by autoplay policy even though GO was clicked.
  const sharedAudio = context.menuAudio ?? createAudio(context.assets, context.settings.sound);
  const ownsAudio = !context.menuAudio;
  // The race's own view of the mixer: what it started is stopped when it ends, one-shots included.
  const audio = sharedAudio.scoped?.() ?? sharedAudio;
  const ambience = await context.assets.call("ambience", { number: track.ambientSound ?? 0 }).catch(() => null);
  // Started whatever the music's level, which alone makes it heard: the console's `music 1` then needs no restart.
  const musicName = build.musicName ?? null;
  /*
    The echo under cover (game/sound-model.js `echoTaps`; MONSTER_EXE_ANALYSIS.md 12): from the ground boxes over where a
    sound comes from, and on a track of models (a converted city) from a drivable model over it.
  */
  const boxCover = createCoverTest(groundBoxGrids(build.sim, build.worldCells ?? 256));
  // Made the first time it is asked (the view's mesh is built further on).
  let meshCover;
  const meshAbove = (x, y, z) => !!(meshCover ??= viewMesh ? meshCoverTest(viewMesh, ground) : null) && meshCover(x, y, z);
  const echoOf = (pos) => echoTaps({ pos, covered: coverFor(pos, { boxes: boxCover, meshAbove }), sourceUnder: soundUnder(pos), listenerUnder: listenerUnderwater });
  /** Whether a sound at game `pos` starts under water (a lake's there, or the track's); Snow's water is ice. */
  const soundUnder = (pos) => {
    const level = waterLevelAt(build.lakes, pos[0], pos[2], waterLevelNow);
    return plainWeather(weatherScene.weather) !== 5 && level !== null && pos[1] < level;
  };
  const worldAudio = createWorldAudio(audio, {
    ambient: ambience, weather: weatherId, music: musicName, objects: build.soundObjects,
    hitInfo: new Map(build.sim.boxes.map((b) => [b.sitIndex, { hitSound: b.hitSound, type: b.type }])),
    musicOff: () => !!context.jukebox?.on, worldFt,
  });
  // The jukebox plays on through the race in the track's music's place, and can be started or stopped from Options.
  const unwatchJukebox = context.jukebox?.subscribe(() => worldAudio.refreshMusic()) ?? (() => {});
  const truckAudio = createTruckAudio(audio, {
    count: entrants.length, player: 0, kookyHorn: !!context.settings.kookyHorn, mtm1Sounds: !!context.settings.mtm1Sounds, settings: () => context.settings,
    engineSounds: entrants.map((e) => build.truckModels[e.file]?.engineSounds),
    // An object struck under water sounds lower (game/sound-model.js `underwaterMix`); Snow's water is ice.
    onHit: (sitIndex, force, pos) => worldAudio.hit(sitIndex, force, pos, { sourceUnder: soundUnder(pos), echo: echoOf(pos) }),
    // Two trucks met: their crash, from the truck it is sent with (the player's own in the cab).
    onCrash: (pos, own) => worldAudio.crash(own ? null : pos, { sourceUnder: soundUnder(pos), echo: echoOf(pos) }),
    echoAt: (i, pos) => echoOf(pos),
  });
  // The sounds imported mutators make (their `effects`), and how loud they leave the trucks' own engines.
  const extensionAudio = createExtensionAudio(audio, { count: entrants.length });
  let engineVolumes = [];
  // The announcer (game/commentary.js, MONSTER_EXE_ANALYSIS.md 12): the game's triggers about the player's truck and
  // the one the camera follows, its queue, and each phrase as one sound and, when asked for, a line of text.
  const voiceOn = !!context.settings.commentary, textOn = !!context.settings.textCommentary;
  const commentaryOn = voiceOn || textOn;
  // CP3 voice commentary (Options, Advanced; docs/CP3_EXE_ANALYSIS.md 4): its larger bags, new calls and shorter pauses.
  const cp3Commentary = !!context.settings.cp3Commentary;
  const commentaryTable = commentaryTables({ cp3: cp3Commentary });
  const boxModels = new Map(build.sim.boxes.map((b) => [b.sitIndex, b.modelName ?? null]));
  const boxTypes = new Map(build.sim.boxes.map((b) => [b.sitIndex, b.type ?? null]));
  const watcher = createCommentaryWatcher({
    drivers: entrants.length, summit, drag: dragRace, hitModel: (i) => boxModels.get(i), hitType: (i) => boxTypes.get(i),
    cp3: cp3Commentary, sit: track.file, weekend: !!eventPass,
  });
  const commentaryQueue = createCommentaryQueue({ summit, groups: commentaryTable.groups, silenceScale: commentaryTable.silenceScale });
  const phrasePicker = createPhrasePicker(Math.random, commentaryTable.phrases);
  const commentary = createCommentaryAudio(audio, {
    drivers: entrants.map((e) => ({ name: e.name, waves: listedTruck(catalogTrucks, e.file)?.waves ?? [] })),
    // CP3's drag calls need its own Sound.POD: a phrase missing a clip is shown, not half said.
    whole: cp3Commentary,
  });
  /** Say a trigger's phrase now: its voice and its line, each when switched on. */
  const sayPhrase = (trigger) => {
    const phrase = phrasePicker.pick(trigger.group, { ...trigger.ctx, args: trigger.args });
    if (!phrase) return;
    if (voiceOn) commentary.speak(phrase);
    // The game's lines name the trucks (MONSTER_EXE_ANALYSIS.md, truck +0x10c0); the port's default names the drivers.
    const nameOf = (entrant) => (!entrant ? "" : context.settings.commentaryTruckNames ? truckName(entrant.file) : entrant.name ?? "");
    const names = phrase.args.map((n) => nameOf(entrants[n - 1]));
    for (const [arg, value] of Object.entries(phrase.numbers ?? {})) names[Number(arg) - 1] = String(value);
    const line = phrase.text ? phraseText(t(phrase.text), names) : "";
    if (textOn && line && soloChat) soloChat.show({ name: ANNOUNCER, text: line, announcer: true });
    else if (textOn && line && !caption.active) caption.show(line, textSeconds(line));
  };
  /** This frame's triggers into the queue (the start and GO at once), and the queue's phrase, if any, said. */
  const commentaryFrame = (triggers, dt) => {
    for (const trigger of triggers) {
      if (commentaryTable.groups[trigger.group]?.now) { if (!commentary.speaking) sayPhrase(trigger); }
      else commentaryQueue.add(trigger.group, trigger.args, trigger.ctx);
    }
    const next = commentaryQueue.tick(dt, commentary.speaking);
    if (next) sayPhrase({ group: next.group, args: next.args, ctx: next.extra });
  };
  audio.resume();
  const resumeAudio = () => audio.resume();
  window.addEventListener("keydown", resumeAudio);
  window.addEventListener("pointerdown", resumeAudio);
  // The mixer is the menus' too: a race left while paused (End race, Restart race) must not leave it silenced.
  audio.setEffectsPaused?.(false);
  cleanups.push(() => {
    audio.setEffectsPaused?.(false);
    commentary.dispose();
    window.removeEventListener("keydown", resumeAudio);
    window.removeEventListener("pointerdown", resumeAudio);
    unwatchJukebox();
    worldAudio.dispose();
    truckAudio.dispose();
    extensionAudio.dispose();
    audio.stopAll?.();
    if (ownsAudio) sharedAudio.dispose();
    context.menuMusic?.start();
  });
  const forwardVector = new THREE.Vector3();
  const terrain = terrainOfBuild(build);
  // With "Smooth terrain" the ground drawn is not quite the ground driven on (game/terrain-relief.js).
  const relief = build.relief ? createRelief({ heights: build.heights ?? build.heightsFt, ...build.relief }) : null;
  let shadows = null, flare = null, flareBlocked = () => false;
  audio.setRange?.(soundRange(weatherId));
  // The port's own weather, ground and water, each where its switch is on (render/scenery.js; docs/VISUALS.md).
  const scenery = createScenery({
    scene, camera, world, sun, build, settings: context.settings, ground: relief ? relief.heightAt : groundHeightFn(terrain), relief,
    ambient: ambientLight, renderer, look,
  });
  cleanups.push(() => scenery.dispose());
  // What follows the ground (cameras, lights, dust, tracks, spray) follows what is drawn: the drawn ground, and the snow lying on it.
  const ground = scenery.surfaceAt;
  // A truck behind a hill or a building has no name tag (game/name-sight.js).
  nameTags.setSight({ height: ground, worldFt, boxes: build.sim.boxes });
  // On a track made for CP4 the views stand on its meshes near what they watch, not on the terrain under the city
  // (game/mesh-ground.js): the chase, BlimpCam and RaceCam views and the tire effects.
  const viewMesh = meshGroundFromBuild(build, { terrainHeight: (x, z) => ground(x, z), wrapDelta: (d) => d - worldFt * Math.round(d / worldFt), worldFt });
  let viewRefY = 0;
  const viewGround = viewGroundOn(viewMesh, ground, () => viewRefY);
  // What the external views see through on meshes: nothing (game/mesh-ground.js `viewBlocked`).
  const viewSight = viewBlocked(viewMesh);
  /** A truck's lamps where they are on it at the size it is drawn. */
  const scaledLights = (lights) => (truckScale === 1 ? lights : lights.map((l) => ({ ...l, pos: l.pos.map((v) => v * truckScale) })));
  // Each truck's beacons, Monster Patrol's turning lamps, which with "Truck lamps" light what is about it
  // (game/truck-lights.js `beaconLamps`).
  const beacons = entrants.map((e) => beaconLamps(build.truckModels[e.file]));
  const weatherScene = createWeatherScene({
    scene, camera, world, sun, ambient: ambientLight, skyAverage: background, look, drawDistance, backdrops: !!context.settings.backdrops, art: effectsArt, indoor: !!build.stadium,
    beacons: visualSettings(context.settings).lamps && beacons.some((b) => b.length),
    roofLamps: entrants.some((e) => roofPool(build.truckModels[e.file]?.lights)), rearLamps: true,
    lens: scenery.lens, lighting: context.settings.lighting, nightGlow: nightGlowShare(context.settings.nightGlow),
    onSun: (_, shadow) => shadows?.follow(sun, shadow), onLightning: () => worldAudio.thunder(),
    volume: scenery.volume, groundSurface: scenery.groundSurface, groundTexture: scenery.groundTexture, lightRig: scenery.lightRig,
    groundDetail: scenery.groundDetail, dressGround: scenery.dressGround, gloss: scenery.gloss, water: scenery.water, richLamps: visualSettings(context.settings).lamps,
  });
  weatherScene.set(sceneId);
  cleanups.push(() => weatherScene.dispose());
  /** GOLD mode's weather change: the grip, the sky, the fog and the light, at once. */
  const setWeather = async (next) => {
    await sim.call("command", { name: "weather", value: next });
    weatherNow = next;
    const drawnAs = sceneWeather(timeOfDay, next);
    updateSky(world.getObjectByName("sky"), await context.assets.call("sky", { path: track.path, scope: track.scope, weather: artWeather(drawnAs), mtm1: mtm1Options }), look);
    weatherScene.set(drawnAs);
    audio.setRange?.(soundRange(next));
    worldAudio.setWeather(next);
    flare?.setMode(celestialFor(drawnAs));
    if (truckReflections) truckReflections.setImage(await context.assets.call("envMap", { weather: artWeather(drawnAs) }).catch(() => null));
  };
  // The renderer is the app's: it is handed back, with the headset's rig taken out of the scene first.
  cleanups.push(() => { extensionScene.dispose(); looseParts?.dispose(); crushedCars?.dispose(); host.release(); disposeObject(scene); });

  // The lamps as the port draws them, where "Truck lamps" is on (docs/VISUALS.md, "Lamps").
  const richLamps = visualSettings(context.settings).lamps;
  // MTM2's truck reflections (Options, Advanced; render/truck-reflection.js): CLOUDENV over the bodies.
  const truckReflections = context.settings.truckReflections
    ? createTruckReflections(await context.assets.call("envMap", { weather: artWeather(sceneId) }).catch(() => null)) : null;
  if (truckReflections) cleanups.push(() => truckReflections.dispose());
  // The light each truck's own lamps throw on the ground, with "Truck lamps" (game/truck-lights.js `headlightPool`).
  // A truck with roof lamps besides throws a second pool from them (`roofPool`).
  const pools = entrants.map((e) => headlightPool(scaledLights(build.truckModels[e.file]?.lights ?? [])));
  const roofPools = entrants.map((e) => roofPool(scaledLights(build.truckModels[e.file]?.lights ?? [])));
  // Wet and dirty trucks (Options, Display, Effects; game/truck-grime.js), from the next race: every truck clean at the
  // start, wet when it starts in the rain.
  const grimeOn = context.settings.truckGrime !== false;
  const grime = grimeOn ? entrants.map(() => grimeStart(weatherId)) : null;
  // One drawn truck per entrant, at the TRK's own anchors (the simulation clamps the wheelbase, §3.1).
  const drawn = entrants.map((e) => {
    const model = build.truckModels[e.file];
    const object = createTruckObject(model, model.anchors, look, { richLamps, grime: grimeOn, scale: truckScale, lighting: context.settings.lighting });
    scenery.gloss?.dress(object.object);
    truckReflections?.dress(object.object);
    scene.add(object.object);
    return object;
  });
  /*
    Time Attack (the Mode list's extension, game/extensions/time-attack.js; CP4_ENGINE_UPDATES.md 9.5): the player alone against their best lap's ghost, a
    see-through copy of the player's truck that meets nothing. The ghost is kept with the player's data by track.
  */
  // A key the player's data takes (worker/user-data.js: `[a-z0-9-]` only), or the ghost is never kept.
  const ghostKey = ghostKeyOf(trackKey(track));
  const timeAttack = gameMode === TIME_ATTACK_EXTENSION.id && !net ? createTimeAttack({
    ghost: ghostFromText(await context.assets.call("userData", { key: ghostKey }).catch(() => null)),
    names: { track: trackKey(track), trackName: track.name ?? track.file, truck: playerTruck, truckName: truckName(playerTruck), driver: entrants[0]?.name ?? "" },
  }) : null;
  // A cloned material keeping the truck's own shader hooks and texture layers: part-merged parts read their texture from
  // a mapLayers stack through the `map-layers` hook, which Material.clone() does not carry.
  const seeThroughMaterial = (m) => {
    const material = m.clone();
    if (m.mapLayers) material.mapLayers = m.mapLayers;
    const hooks = m.userData?.shaderHooks;
    if (hooks?.length) {
      material.userData = { ...m.userData, shaderHooks: hooks.map((hook) => ({ ...hook })) };
      material.onBeforeCompile = (shader, renderer) => { for (const hook of material.userData.shaderHooks) hook.fn(shader, renderer); };
      material.customProgramCacheKey = () => `mtm-hooks|${material.userData.shaderHooks.map((hook) => (typeof hook.key === "function" ? hook.key() : hook.key)).join("|")}`;
    } else if (Object.prototype.hasOwnProperty.call(m, "onBeforeCompile")) {
      material.onBeforeCompile = m.onBeforeCompile;
      material.customProgramCacheKey = m.customProgramCacheKey;
    }
    material.transparent = true;
    material.opacity = 0.35;
    material.depthWrite = false;
    material.needsUpdate = true;
    return material;
  };
  const seeThrough = (object) => {
    object.traverse((o) => {
      if (!o.material) return;
      o.material = (Array.isArray(o.material) ? o.material : [o.material]).map(seeThroughMaterial);
      if (o.material.length === 1) o.material = o.material[0];
      o.castShadow = false;
    });
    scenery.gloss?.dress(object);
    object.visible = false;
    scene.add(object);
    return object;
  };
  const ghostTruck = timeAttack ? createTruckObject(build.truckModels[playerTruck], build.truckModels[playerTruck].anchors, look) : null;
  if (ghostTruck) seeThrough(ghostTruck.object);
  // Recorded runs raced against live as see-through ghosts (Hall of Fame recordings and other recorded runs). They
  // use the recorded truck's model and follow the race's session clock, not the local Time Attack best-lap ghost.
  const liveGhosts = [];
  for (const run of ghostRuns) {
    const modelFile = build.truckModels[run.modelTruck] ? run.modelTruck : playerTruck;
    const model = build.truckModels[modelFile];
    if (!model) continue;
    const truck = createTruckObject(model, model.anchors, look);
    seeThrough(truck.object);
    const radius = tireRadiusFt(model.parts.tireRight ?? model.parts.tireLeft) * truckScale;
    const hubs = truckScale === 1 ? model.anchors : model.anchors.map((h) => h && h.map((v) => v * truckScale));
    liveGhosts.push({
      ...createLiveGhost(run.replay, { truck: modelFile, truckName: truckName(modelFile), conditions: run.conditions ?? run.replay.conditions ?? null, model: 0, worldFt }),
      object: truck,
      hubs,
      radius,
    });
  }
  cleanups.push(() => { for (const g of liveGhosts) scene.remove(g.object.object); });
  let ghostAt = 0;
  /** A Time Attack frame: the lap's samples, the split gaps and the lap's verdict on the HUD, the ghost kept when beaten. */
  function timeAttackFrame(r) {
    const rt = r.race.trucks[0], event = timeAttack.frame(r.time, r.poses[0].current, rt);
    const signed = (s) => `${s < 0 ? "-" : "+"}${Math.abs(s).toFixed(2)}`;
    if (event?.split) flash(t("Ghost <<1>>", signed(event.split.gap)), performance.now(), 2);
    if (event?.lap) {
      flash(event.lap.best ? t("New best lap: <<1>>", formatRaceTime(event.lap.time)) : t("Lap: <<1>>", formatRaceTime(event.lap.time)), performance.now(), 3);
      if (event.lap.best) {
        const text = ghostText(timeAttack.ghost);
        if (text && !mutators.length) context.assets.call("saveUserData", { key: ghostKey, value: text }).catch(() => {});
      }
    }
    const pose = timeAttack.ghostPose(rt.lapTime ?? 0);
    if (pose) ghostTruck.update({ ...pose, pos: nearestCopy(pose.pos, r.poses[0].current.pos, worldFt) }, null, { dt: Math.max(0, r.time - ghostAt) });
    ghostAt = r.time;
    ghostTruck.object.visible = !liveGhosts.length && !!pose;
  }
  cleanups.push(() => { if (ghostTruck) scene.remove(ghostTruck.object); });
  // A network Parallel race (CP4_ENGINE_UPDATES.md 10): each owner sends its truck's running total; the others' are set.
  const sentPenalty = [];
  const sendPenalties = (totals) => totals.forEach((ms, i) => {
    if (entrants[i]?.remote || sentPenalty[i] === ms) return;
    sentPenalty[i] = ms;
    net.penalties.send(entrants[i].vehicle, ms);
  });
  if (net?.penalties) {
    const take = ({ truck, totalMs }) => {
      const i = entrants.findIndex((e) => e.vehicle === truck);
      if (i >= 0 && entrants[i].remote) sim.call("command", { name: "penalty", value: { truck: i, totalMs } }).catch(() => {});
    };
    for (const [truck, totalMs] of net.penalties.known()) take({ truck, totalMs });
    const off = net.penalties.on(take);
    if (typeof off === "function") cleanups.push(off);
  }
  if (timeAttack) {
    bankTimeAttack = () => {
      const laps = timeAttack.laps;
      bankTimeAttack = null;
      // A lap driven with a mutator on is no record.
      if (!laps.length || mutators.length) return;
      const best = Math.min(...laps);
      const replay = context.settings.saveHallReplays
        ? Object.assign(recorder.build(), { extension: extensionDress, truckScale, surfaceBoxes, loopBoxes, track: trackKey(track), conditions: replayConditions, playerSlot: playerIndex })
        : null;
      getHall(context).then(async (hall) => {
        const entry = {
          name: entrants[0]?.name ?? "", truck: playerTruck ?? "", track: trackKey(track), trackName: track.name, mode: "timeattack", difficulty, laps: 1,
          points: 0, time: best, fastestLap: best, date: new Date().toISOString().slice(0, 10),
        };
        if (replay) await prepareHallReplayId(context, hall, entry);
        if (!addEntry(hall, entry)) return;
        if (replay) await writeHallReplayEntry(context, entry, replay, playerIndex);
        await saveHall(context);
      }).catch(() => {});
    };
  }
  /*
    The 3D cockpits (render/cockpit3d.js), shown in the cockpit view in place of the 2D one (`cockpit3dShown`): one per
    truck file, the player's read with the track and any other the first time the cockpit view sits in it (a watched
    truck, or the one the Camera key put the camera on). An entry is the cockpit, null where that truck keeps the 2D
    one (Community Patch 4's own rules, or no CP4 cockpit in the install), or undefined while it is read.
  */
  const cockpits3d = new Map();
  const addCockpit3d = (file, built) => {
    const made = built && !disposed ? createCockpit3d(built, look) : null;
    if (made) insideCab(made.root);
    if (made) { scene.add(made.root); cleanups.push(() => made.dispose()); }
    cockpits3d.set(file, made);
    return made;
  };
  if (playerTruck) addCockpit3d(playerTruck, await cockpit3dRequest);
  /** Truck `i`'s 3D cockpit: null for the 2D one, undefined while it is read (asked for the first time, it is read now). */
  const cockpit3dOf = (i) => {
    const file = entrants[i]?.file;
    if (!file) return null;
    if (cockpits3d.has(file)) return cockpits3d.get(file);
    cockpits3d.set(file, undefined);
    context.assets.call("cockpit3d", { truck: file }).catch(() => null).then((built) => addCockpit3d(file, built));
    return undefined;
  };

  // Crash damage (game/crash-damage.js): the hull contacts the simulation reports dent the bodies.
  // A mode that owns the Crash Damage key (Combat's repairs) always has damage on.
  const cp4TrackTriangles = !!build.sim.cp4Track && physics === "omtm2" && raceRules.cp4Collision !== "classic";
  // Any other track under the OpenMTM2 physics: its surface models (props with a .SRF) collide by their triangles, so a
  // loop built of them is driven (worker/sim-worker.js `surfaceTriangles`, OpenMTM2's rule).
  const surfaceTriangles = !build.sim.cp4Track && physics === "omtm2" && raceRules.cp4Collision !== "classic";
  const crash = createCrashDamage(entrants.length, { enabled: (extension?.damageKey ? true : raceRules.crashDamage !== false) && physics !== "mtm1" });
  // Instant replay (game/replay.js): a frame every quarter second, kept for the results screen.
  const recorder = createReplayRecorder({
    level: track.path.split(/[\\/]/).pop().toLowerCase(), weather: weatherId, detailLevel: extension?.detailLevel ?? context.settings.detailLevel ?? 2,
    vehicles: entrants.map((e) => ({ truck: e.file, driver: e.name })), originals: build.originals ?? [], boxes: build.replayBoxes ?? null,
  });

  // The enhanced look (settings.look): the sun's shadows, and the sun, moon and lens flare.
  if (look === "enhanced") {
    shadows = enableSunShadows({ renderer, scene, camera, world, sun, trucks: drawn.map((truck) => truck.object), natural: !!scenery.lightRig,
      shadowShells: context.settings.cp4ShadowShells !== false, vegetationShadows: context.settings.cp4VegetationShadows !== false });
    shadows.follow(sun, scenery.lightRig?.rig?.shadow ?? 1);
    const data = await context.assets.call("flare").catch(() => null);
    if (data) {
      flare = new SunFlare(world, data);
      flare.setMode(celestialFor(sceneId));
      flareBlocked = (origin, direction) => sunBlocked((x, z) => mtm2Sim.groundHeightAt(terrain, x, z), origin, direction, true, worldFt);
    }
    cleanups.push(() => { shadows?.dispose?.(); flare?.dispose(); });
  }

  // The track may have settled on another physics model than was expected of it before it was built.
  if (physics !== expectedPhysics) mutators = await mutatorsOf(physics);
  if (mutators.length) showRaceInfo(physics, mutators);
  const init = {
    // Each with the settings of the trucks that have their own (Options, Extensions).
    mutators: mutators.map((m) => ({ ...m, trucks: settingsByTruck(m, entrants.map((e) => e.file)), files: entrants.map((e) => String(e.file).toUpperCase()) })),
    ...simGroundOfBuild(build),
    startOnNearestSegment: !!build.sim.startOnNearestSegment,
    opponentFps: raceRules.opponentFps ?? 30,
    looseWheels,
    // The Crash Damage switch: destructible trucks' parts come off with it.
    crashDamage: crash.enabled,
    // AI Speed (game/ai-speed.js): a tournament's or drag weekend's own value, the room's, else this track's or Options'.
    aiSpeed: effectiveAiSpeed({
      setting: trackAiSpeed(context.settings, track.raceType, trackKey(track)), tournament: params.aiSpeed ?? null, room: net?.rules?.aiSpeed ?? null,
    }).percent,
    // CART Precision Racing's Skill Level: the player's aids under its physics (game/cpr-driver.js `cprAids`).
    cprSkill: raceRules.cprSkill ?? "rookie",
    clr: build.sim.clr.buffer,
    textureValues: build.sim.textureValues.buffer,
    dirtEverywhere: !!build.sim.dirtEverywhere,
    groundBoxStepFt: build.sim.groundBoxStepFt ?? null,
    // A track format version 6 track's ground boxes: u16 layers (`groundBoxDepth` 16) over its height base.
    groundBoxDepth: build.sim.groundBoxDepth ?? 8,
    groundBoxBaseFt: build.sim.groundBoxBaseFt ?? 0,
    // A track format version 6 (.SI3) world: Community Patch 4's computer drag trucks keep its classic drag AI there.
    v6World: !!build.formatV6,
    ra0: build.sim.ra0?.buffer ?? null,
    ra1: build.sim.ra1?.buffer ?? null,
    cl0: build.sim.cl0?.buffer ?? null,
    boxes: build.sim.boxes,
    // 4x4 Evolution 2's object paths and the track's script (game/evo-paths.js, worker/sim-worker.js).
    paths: build.sim.paths ?? [],
    script: build.sim.script ?? null,
    ramps: build.sim.ramps,
    topCrush: build.sim.topCrush ?? [],
    course: extensionRace?.course ?? raceCourse,
    // The SIT's other courses, for a computer truck cut off from the one it races (game/course-route.js).
    routeCourses: extensionRace?.course || track.raceType === "drag" ? [] : (build.sim.routeCourses ?? []).filter((c) => c && c !== raceCourse),
    ...(extensionRace?.walls ? { walls: extensionRace.walls } : {}),
    // The SIT's fly-by flag makes a track Sonic; on Professional the player can also ask for Sonic computer trucks anywhere.
    sonicTrack: build.sim.sonicTrack || (Number(difficulty) === 2 && !!raceRules.sonicTrucks),
    // A level of a game without water gives its own value, so that low ground is not read as deep water.
    waterLevelFt: build.sim.waterLevelFt !== undefined ? build.sim.waterLevelFt : build.waterLevelFt,
    weather: weatherId,
    rules: physics,
    // The CommPatch4 physics (docs/CP4_EXE_ANALYSIS.md 10, 11): props by their triangles or their boxes, each model's
    // triangles from the track build, and whether the 40 ms tick is split into 10 ms steps offline too.
    cp4Collision: raceRules.cp4Collision === "classic" ? "classic" : "triangles",
    cp4SubstepsOffline: !!raceRules.cp4SubstepsOffline,
    cp4HitSpin: !!raceRules.cp4HitSpin,
    collisionSoups: physics === "cp4" || cp4TrackTriangles || surfaceTriangles ? build.sim.collisionSoups ?? null : null,
    // CP4 beta 0.54 hotfix 2's keyframed shapes (docs/CP4_EXE_ANALYSIS.md 20): the CommPatch4 physics with CP4 collisions only.
    keyframedSoups: physics === "cp4" && raceRules.cp4Collision !== "classic" ? build.sim.keyframedSoups ?? null : null,
    // A track made for CP4 (build.sim.cp4Track) is built as meshes: its models collide by their triangles under the
    // OpenMTM2 physics too, unless CP4 collisions is Classic boxes. The MTM2 and MTM1 physics keep the game's boxes, as
    // do stock and CP3 tracks.
    cp4TrackTriangles,
    surfaceTriangles,
    difficulty,
    autoShift: raceRules.autoShift !== false,
    shiftInAuto: raceRules.shiftInAuto !== false,
    checkpointHeli: !!raceRules.checkpointHeli,
    // The player's rescue timing (Options, Advanced, MTM2: Helicopter response; game/heli-flight.js `heliTiming`).
    heliResponse: raceRules.heliResponse === "classic" ? "classic" : "fast",
    // Community Patch 4 beta 0.55's race rules (docs/CP4_EXE_ANALYSIS.md 24), each off unless switched on.
    cp4Rules055: {
      dragNoHeli: !!raceRules.cp4DragNoHeli, dragStayCrashed: !!raceRules.cp4DragStayCrashed, dragSidewaysDq: !!raceRules.cp4DragSidewaysDq,
      heliSegmentStart: !!raceRules.cp4HeliSegmentStart, cpuSelfRight: !!raceRules.cp4CpuSelfRight, lowSpeedNeutral: !!raceRules.cp4LowSpeedNeutral,
    },
    // How the computer trucks drive (Advanced, Computer trucks), and the AI line the EVO drivers follow.
    aiBehaviour: resolveAiBehaviour(raceRules.aiBehaviour, physics),
    evoLine: build.sim.evoLine ?? null,
    // A 4x4 Evolution world: its trains ride the solid boxes under them (worker/evo-track-build.js `evoWorld`).
    ...(build.sim.evoWorld ? { evoWorld: true } : {}),
    steeringResponse: raceRules.steeringResponse ?? 10,
    // Community Patch 3's steering model (Options, Keys, Gamepad; CP3_EXE_ANALYSIS.md "Steering model").
    steerCurveMode: raceRules.steerModel === "expo" ? 1 : 0,
    steerRange: raceRules.steerRange ?? 90,
    steerExpo: raceRules.steerExpo ?? 100,
    steerSpeedSens: raceRules.steerSpeedSens ?? 35,
    truckScale,
    trucks: entrants.map((e) => {
      const model = build.truckModels[e.file];
      return {
        // `evo`: an Evo vehicle's own figures, for the 4x4 Evolution physics (worker/foreign-truck-build.js).
        // `cpr`: a CART Precision Racing car, which the CPR physics model drives on its own figures.
        truck: { anchors: model.anchors, scrapePoints: model.scrapePoints, tire: model.tire ?? null, evo: model.evoSpec ?? null, cpr: model.game === "CPR", restHubs: model.restHubs ?? null },
        // A destructible truck's parts (game/truck-parts.js), without their models.
        parts: scaleParts(model.destructible?.map(({ box, pivot, hinge, zones }) => ({ box, pivot, hinge, zones })) ?? null, truckScale),
        start: extensionRace?.start(entrants.indexOf(e), { pos: grid[e.slot].pos, heading: grid[e.slot].heading })
          // `trail`: where on the course a place an extension added stands (game/extensions/start-places.js).
          ?? { pos: grid[e.slot].pos, heading: grid[e.slot].heading, trail: grid[e.slot].trail ?? null },
        autopilot: !e.remote && (!e.player || !!raceRules.fullAutopilot || demo),
        // Driven by another machine's updates (worker/sim-worker.js `applyRemote`).
        remote: !!e.remote,
        // Another machine's computer truck (a CP4 room lets the client drive one its packets stopped coming for).
        remoteComputer: !!e.remote && !!e.computer,
        // A drag strip's grid slot is the lane.
        lane: e.slot,
        // A drag weekend's computer driver: its launch and how deep it stages.
        launch: e.launch, stageDepth: e.stageDepth,
        // The player's whole Garage setup, the computer trucks' too (Community Patch 4 2.0.52.4, CP4_ENGINE_UPDATES.md
        // 9.2: tyre cut, suspension and transfer); a network race's other humans bring their own.
        setup: e.player || !e.remote ? setup : undefined,
      };
    }),
    // The track's checkpoint gates for the footprint rule (worker/sim-worker.js), whatever the race; none in Summit Rumble.
    checkpointGates: summit ? [] : build.sim.checkpoints ?? [],
    race: freeRoam ? null : gameMode && !keepsRace ? { checkpoints: [], laps: 1, mode: "circuit" }
      : {
        // A .CPX drag runs the menu's laps unless it is a one-run drag (CP4_ENGINE_UPDATES.md 8.5).
        checkpoints: build.sim.checkpoints, laps: (dragRace && !(cpxRules?.mode === 1 && !cpxRules.oneRun)) || track.raceType === "rally" ? 1 : laps, mode: summit ? "summit" : dragRace ? "drag" : "circuit",
        // A drag pass: lane 1's course (the SIT's course 2), and whether the player's truck stages itself.
        laneCourse: dragRace ? build.sim.proCourse : null, autoStage: raceRules.autoStage !== false,
        // Community Patch 4 2.0.52.4's race rules (game/cpx-rules.js), and every course of the SIT for its lanes and lead-ins.
        raceRules: cpxRules, cpxCourses: cpxRules ? build.sim.routeCourses ?? [] : null,
      },
    // The simulation worker reaches this payload through its extension runtime loader.
    extension: extensionRace?.simulation ?? null,
    // A network race: how remote trucks follow their updates.
    // In a room an extension's state is decided on the owner's machine and followed elsewhere (docs/EXTENSIONS.md).
    net: net ? { policy: net.policy, authority: extensionRace && !classicNet ? (net.host ? "owner" : "follower") : null, pass: !!net.pass } : null,
  };
  // Where the player's truck starts, for the frames before the simulation's first reply.
  // The terrain's buffers are the payload's own copies (shared/build-terrain.js): handed over, not copied again.
  board.step(t("Preparing simulator"));
  const startPose = await sim.call("init", init, [init.heights, init.heightsFt, init.fineFt].filter(Boolean));
  // The models the session registered as Community Patch 4 surface boxes (.SRF): CP4 beta 0.54 hotfix 4's chase cameras
  // keep out of them and follow a truck round a loop of them, and the racing line lies on them (game/surface-models.js).
  const surfaceBoxes = await sim.call("surfaceBoxes").catch(() => []);
  const surfaceModels = surfaceModelsFromBuild(build, surfaceBoxes, {
    terrainHeight: (x, z) => ground(x, z), wrapDelta: (d) => d - worldFt * Math.round(d / worldFt), worldFt,
  });
  const surfaceSight = surfaceModels ? (from, to) => surfaceModels.segmentHit(from, to) : null;
  // The flat boxes that make loops (CP4 beta 0.56): the chase cameras follow a truck round them too.
  const loopBoxes = await sim.call("loopBoxes").catch(() => []);
  const chaseSight = cameraSight(surfaceSight, loopPlatesFromBuild(build, loopBoxes), worldFt);
  // The bridges Hill Following reads (game/camera-decks.js), made the first time a view asks.
  let cameraDecks = null;
  const deckAt = (x, z, ceiling) => (cameraDecks ??= createCameraDecks({
    sim: build.sim, grids: groundBoxGrids(build.sim, build.worldCells ?? 256), mesh: surfaceModels ?? viewMesh, worldFt,
    meshed: (b, i) => surfaceBoxes.includes(i) || ((physics === "cp4" || cp4TrackTriangles) && !!build.sim.collisionSoups?.[b.modelName]),
  }))(x, z, ceiling);
  const vrCockpit = await context.assets.call("cockpitPanel").catch(() => null);
  if (disposed) return { unmount };
  if (spectator) say(t(SPECTATOR_CAPTION), 8);
  // What the track's loaders had to say (Community Patch 4 beta 0.53's waterfalls, worker/cp4-falls.js), as the engine shows it on screen.
  if (roomProblem) say(t(...roomProblem), 8);
  if (build.notices?.length && !demo) say(build.notices.map((n) => t(n.text, ...(n.args ?? []).map((a) => (a?.tag ? t(a.tag) : a)))).join(" "), 8);
  // A truck built without some of the files it names (game/truck-missing.js): logged and told, once per truck.
  if (!demo) {
    const missingFiles = truckNotices([...new Set(entrants.map((e) => e.file))].map((file) => build.truckModels[file]).filter(Boolean), t);
    if (missingFiles.length) say(missingFiles.join(" "), 10);
  }
  // The scene's shaders are built and its textures sent to the graphics card now, behind the loading screen, the
  // shaders side by side where the browser can (three.js `compileAsync`); not one at a time inside the first frames.
  board.step(t("Loading additional graphics"));
  shadows?.setupMaterials();
  await warmScene(renderer, scene, camera);
  // A ground shader over the graphics card's textures is built again with fewer, here rather than in the first frames.
  for (let tries = 0; tries < 4 && !disposed && scenery.fitGround(); tries++) await warmScene(renderer, scene, camera);
  if (disposed) return { unmount };
  // A network race waits for every machine to have loaded (the `sync` barrier), then the host gives the start positions.
  let netRace = null, netHostEnded = false, netCancelled = false, netDecides = false;
  if (net) {
    const modeWire = extensionRace && !classicNet ? {
      toWire: (state, vehicleOf) => extensionNetToWire(gameMode, state, vehicleOf),
      fromWire: (data, localOf, count) => extensionNetFromWire(gameMode, data, localOf, count),
      ownToWire: (state, vehicleOf) => extensionNetOwnToWire(gameMode, state, vehicleOf),
      ownFromWire: (data, localOf, count) => extensionNetOwnFromWire(gameMode, data, localOf, count),
    } : null;
    // A CP4 room: a departed player's truck is the host's to drive, and a new host takes them over (net-race.js).
    const cp4Room = net.policy === "cp4";
    netRace = createNetRace({
      // An online weekend's pace truck (vehicle 0) is this machine's alone: never sent.
      entrants: entrants.map((e) => ({ vehicle: e.vehicle, owned: !e.remote && e.vehicle > 0 })), rateHz: net.rateHz, mode: modeWire, pass: !!net.pass,
      departed: cp4Room ? "host" : null, isHost: () => net.link.isHost?.() ?? !!net.host,
    });
    if (cp4Room) cleanups.push(net.link.on("becameHost", () => netRace.becameHost()));
    netDecides = !!modeWire && net.host;
    cleanups.push(net.link.on("event", (e) => netRace.receive(e)));
    cleanups.push(net.link.on("waiting", ({ left }) => {
      board.say(left.length ? `${t("Waiting for other players")} (${left.join(", ")})…` : `${t("Getting ready")}…`);
    }));
    // The host ended the race (0x0e): the results come with the next frame. A CP4 host's End Race (0x0e 9,
    // MODE_RACECANCELLED; reply_to_kmaster_online_rooms_7.md 1c) has no results: straight back to the lobby.
    cleanups.push(net.link.on("hostEnded", ({ code }) => { netHostEnded = true; if (cp4Room && code === EXIT_CANCELLED) netCancelled = true; }));
    board.say(`${t("Waiting for other players")}…`);
    await net.link.sync();
    if (disposed) return { unmount };
    if (net.host) {
      // Indexed by vehicle number, index 0 unused: 9 entries as the classic packet has them, more in a big room.
      const count = classicNet ? 9 : Math.max(9, ...entrants.map((e) => e.vehicle + 1));
      const positions = Array.from({ length: count }, () => [0, 0, 0]);
      for (const e of entrants) if (e.vehicle < count) positions[e.vehicle] = [...grid[e.slot].pos];
      net.link.sendPositions(positions);
    }
    board.say(`${t("Getting ready")}…`);
  }
  // The loading screen stays until the first frames have been drawn at an even pace (`ready` in the frame loop below):
  // the race's clock starts only then, so the countdown is not spent while shaders compile and textures go up.
  board.say(`${t("Getting ready")}…`);
  // A loaded race (Options, Game, Load race; game/saved-race.js): every truck back where it was, with its laps, times
  // and dents.
  if (params.resume && !net) {
    await sim.call("command", { name: "restoreRace", value: params.resume.saved });
    if (disposed) return { unmount };
    (params.resume.damage ?? []).forEach((code, i) => {
      if (code && drawn[i]) drawn[i].dents(() => crash.adopt(i, code, { dent: (zone, level) => drawn[i].dent(zone, level), repair: () => drawn[i].repair() }));
    });
    await sim.call("command", { name: "seedParts", value: params.resume.damage ?? [] });
    if (disposed) return { unmount };
  }

  // The race in a headset: the seat, the boards, the cab and the controllers.
  const vr = createRaceVr(host, {
    settings: context.settings, save: () => saveSettings(context.settings), truckFile: playerTruck,
    body: wholeBody(build.truckModels[playerTruck]), truckObject: drawn[0].object, scene,
    panels: { timing: vrTiming, message: vrMessage, gauges }, cockpit: fullCockpit ? vrCockpit : null, stock: fullCockpit ? cockpitArt : null, needleArt: needle, look,
  });
  cleanups.push(() => vr.dispose());

  // The keys as Options has them now, so a change saved mid-race drives at once (OMC app.rs, OpenMetalCrush PR #20).
  const pad = createGamepadInput(navigator, () => context.settings.padPedals, () => context.settings.padBindings, () => padDeadZone(context.settings.padDeadZone),
    // View and the right stick pick the quick messages (ui/race-chat.js): the camera leaves the stick alone.
    () => !!netChat && padDriving() && (netChat === soloChat || chatSettings(context.settings.net).mode !== "off"));
  // The game's force feedback as the pad's rumble (game/input/rumble.js), while the player drives their own truck.
  const rumble = createRumble();
  let rumbleAt = 0;
  /** Why the pad does not rumble now, or null when it does. */
  const rumbleOff = (info) => (context.settings.padRumble === false ? "Gamepad rumble is off in Options"
    : demo ? "the demo" : spectator ? "spectator mode" : raceRules.fullAutopilot ? "Full Autopilot"
      : !context.padDriving?.() ? "not driving (paused, a menu or chat)"
        : !info.pad ? "no gamepad" : !info.canRumble ? "this browser or pad has no rumble" : null);
  const stopRumble = (reason = "stopped") => {
    rumbleAt = 0; rumble.reset(); pad.rumble(0, 0);
    rumbleReadout.show({ on: false, reason, info: pad.rumbleInfo() });
  };
  cleanups.push(stopRumble);
  // The touch overlay (ui/touch-controls.js, the Touch controls option): shown while the player drives their own truck.
  const touchMap = mergeBindings(context.settings.bindings);
  const touch = createTouchControls(context, {
    actionKey: (action) => touchMap[action]?.[0] ?? null,
    // The shift buttons show in automatic too when the box takes shifts there (Shift gears in automatic).
    autoShift: raceRules.autoShift !== false && raceRules.shiftInAuto === false,
    driving: () => !demo && !spectator && !host.presenting && padDriving(),
  });
  view.append(touch.element);
  cleanups.push(() => touch.dispose());
  let gameConsole = null;
  /** The controllers' joystick, and their presses since the simulation last took the input. */
  let hands = null;
  const handPresses = { shiftUp: false, shiftDown: false, helicopter: false };
  const sampleInput = () => {
    const held = keys.sample();
    // Gamepad steering "Digital (1998)": the retail game's gamepad mode (MONSTER_EXE_ANALYSIS.md section 7, 0x585da0),
    // the stick past its dead zone pressing Turn Left, Turn Right, Accelerate and Brake, the keyboard routine doing
    // the rest with its ramps and its return to the centre.
    // A steering wheel always steers by how far it is turned (`wheel`).
    const sampled = pad.sample(), digital = context.settings.padSteering === "digital" && !sampled?.wheel;
    if (digital) {
      const pressed = sampled;
      if (pressed) {
        const n = pressed.deadZone;
        if (pressed.x < -n) held.left = true;
        if (pressed.x > n) held.right = true;
        if (pressed.y < -n) held.accelerate = true;
        if (pressed.y > n) held.brake = true;
        if (pressed.handbrake) held.handbrake = true;
        if (pressed.shiftUp) held.shiftUp = true;
        if (pressed.shiftDown) held.shiftDown = true;
      }
    }
    if (sampled?.extra) held.extra = true;
    const driving = held.accelerate || held.brake || held.left || held.right;
    // A gamepad at rest leaves the driving to the controllers in the player's hands.
    const stick = digital ? null : sampled;
    const stickBusy = stick && (Math.abs(stick.x) > stick.deadZone || Math.abs(stick.y) > stick.deadZone || stick.shiftUp || stick.shiftDown);
    // A gamepad in use comes first, then the touch stick and pedals while a finger is on them.
    const touchStick = stickBusy ? null : touch.joystick();
    const joystick = stickBusy || (!hands && !touchStick) ? stick : touchStick ?? { ...hands, shiftUp: handPresses.shiftUp, shiftDown: handPresses.shiftDown };
    const helicopter = held.helicopter || handPresses.helicopter;
    // Every controller's shift press goes in with the keys' (they are one-shots the worker keeps until a step takes
    // them), so a press is not lost when the stick is dropped for a held drive key.
    const shiftUp = !!(held.shiftUp || stick?.shiftUp || handPresses.shiftUp);
    const shiftDown = !!(held.shiftDown || stick?.shiftDown || handPresses.shiftDown);
    if (joystick) joystick.shiftUp = joystick.shiftDown = false;
    handPresses.shiftUp = handPresses.shiftDown = handPresses.helicopter = false;
    const action = modeAction;
    modeAction = null;
    // GOLD's slew mode moves the truck the camera is on (MONSTER_EXE_ANALYSIS.md 15), which the Camera key chooses.
    const slew = gold?.slewing ? { ...gold.slewInput(), truck: cameraTarget } : null;
    // Spectator mode: nobody drives, so no key, stick or touch reaches a truck. On a track with no course the first
    // truck has no autopilot to drive it and the simulation would take it for the player's.
    if (spectator) return { slew };
    return { ...held, shiftUp, shiftDown, helicopter, modeAction: action, joystick: driving ? null : joystick, slew };
  };

  // The Inertia view (the Z-mode cameras option) comes after the game's ten.
  const zCameras = () => !!context.settings.zModeCameras;
  /** Whether the player drives a 4x4 Evolution vehicle (its own figures), which has the 4WD indicator. */
  const playerEvo = !!build.truckModels[entrants.find((e) => e.player)?.file]?.evoSpec;
  const evoEngine = playerEvo ? build.truckModels[entrants.find((e) => e.player)?.file]?.evoEngine ?? null : null;
  const engineState = createEvoEngine();
  /** The transfer case last shown (Evo physics), so that a Drive Mode press is answered in the caption. */
  let shownTransfer = null;
  // The Camera key's views: the camera system's (Options, Advanced, Cameras), with the Inertia view under Z-mode cameras.
  // The Hood comes after the cockpit: Community Patch 4's, or an Evolution vehicle's own (game/hood-eye.js).
  const hoodEyeOf = (file) => hoodEye(build.truckModels[file], catalogTrucks?.find?.((c) => c.file === file)?.driverHead ?? null);
  const watchedHoodEye = () => hoodEyeOf(entrants[cameraTarget]?.file);
  const viewList = () => withHood(systemViews(context.settings.cameraSystem, zCameras()), !!watchedHoodEye());
  /** The view's name as the captions give it (game/cameras.js `cameraDisplayName`). */
  const viewName = () => cameraDisplayName(cameraMode(viewMode), t);
  // A saved view the Camera key reaches: one of the system's, or with the short cycle on one of its views (which may be
  // another system's: MTM2's Chase Near under OMTM2's cameras); else the system's third.
  let viewMode = demo || spectator ? 4 : startView(context.settings.cameraSystem, zCameras(), Number(context.settings.view), !!context.settings.shortViewCycle, context.settings.shortViews), paused = false, finishing = false;
  // A saved Hood view comes back, whichever system the Camera key steps through.
  if (!demo && !spectator && Number(context.settings.view) === HOOD_MODE.id && hoodEyeOf(entrants.find((e) => e.player)?.file)) viewMode = HOOD_MODE.id;
  // Each truck's lamp switch (game/truck-lights.js) and the clock the blinking lamps and beacons run on.
  const lamps = entrants.map(() => lampsAtStart(weatherLamps(sceneId, weatherLook(sceneId)?.headlights)));
  let lampClockMs = 0;
  /** A network race's menu, open over the running race (Esc). */
  let netMenuOpen = false;
  const setPaused = async (on) => {
    // A network race does not stop for anyone: the menu opens over the running race.
    if (net) { if (!finishing) { pauseMenu.hidden = !on; netMenuOpen = on; showVrMenu(); } return; }
    if (finishing || paused === on) return;
    paused = on;
    if (on) stopRumble("paused");
    pauseMenu.hidden = !on;
    showVrMenu();
    // Every sound stops but the music. Held with P, the race stays stopped when the menu closes.
    audio.setEffectsPaused?.(on || raceHeld);
    if (!on && !raceHeld) await sim.call("resume");
  };
  /**
   * A watched race held or let go (P, `SPECTATOR_HOLD_KEY`): the simulation and its sounds stop, the menu is not shown,
   * and the cameras still move (OpenMetalCrush; user 2026-12-18). A network race stops for no one.
   */
  let raceHeld = false;
  const setHeld = async (on) => {
    if (net || finishing || raceHeld === on) return;
    raceHeld = on;
    if (paused) return;
    if (on) stopRumble("paused");
    audio.setEffectsPaused?.(on);
    if (!on) await sim.call("resume");
  };
  // Spectator mode: once the race is over, the way on to its results (`watchedOver`).
  const resultsButton = el("button", { class: "primary", hidden: true, "data-menu-sound": "STARTOFF", onclick: async () => { if (finishing) return; await setPaused(false); finish(); } }, t("Results"));
  /*
    Leave and watch: the player leaves the race and watches it to its end, in every mode with others to watch. Combat
    wrecks the truck out of the fight (its own "quit"); anywhere else the truck races on under the full autopilot, and
    its result counts for no points and no Hall of Fame place (results.js, `left`).
  */
  const leaveFightButton = el("button", {
    hidden: !canLeave,
    onclick: async () => {
      leaveFightButton.hidden = true;
      if (extension?.watchWhenOut) modeAction = "quit";
      else { modeAction = "leave"; leftRace = true; }
      await setPaused(false);
      if (leftRace && !watching) startWatching();
    },
  }, t("Leave and watch"));
  /** Save race: offered in a single-player Circuit, Rally or Summit Rumble in the default mode, as the game offers it. */
  const canSave = !net && !demo && !spectator && !freeRoam && !gameMode && !eventPass && !params.tournament
    && ["circuit", "rally", "summit"].includes(track.raceType);
  const saveRace = async () => {
    try {
      const [saved, sitText, catalog] = await Promise.all([
        sim.call("command", { name: "savedRace" }), context.assets.call("trackSit", { path: track.path, scope: track.scope }), context.assets.call("catalog"),
      ]);
      if (!saved || !sitText) throw new Error(t("This race cannot be saved."));
      const { savedGameBytes } = await import("../../game/saved-race.js");
      const bytes = savedGameBytes({
        track, tracks: catalog.tracks, laps, weather: weatherId, entrants, setup: params.setup ?? null, saved,
        damage: entrants.map((_, i) => crash.code(i)), sitText,
      });
      const link = el("a", { href: URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })), download: `${track.file.replace(/\.si[t23]$/i, "")}.mtm` });
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      say(t("Race saved"), 3);
    } catch (error) {
      say(t("The race could not be saved: <<1>>", error.message), 5);
    }
  };
  let overShown = false;
  const watchedOver = () => {
    if (overShown) return;
    overShown = true;
    resultsButton.hidden = false;
    say(t("The race is over. Esc: the pause menu, and Results"), 8);
  };
  pauseMenu.append(
    el("p", { class: "race-pause-title" }, t("Pause")),
    el("button", { class: "primary", onclick: () => setPaused(false) }, t("Resume")),
    // A loaded race starts again from its start, not from where it was saved.
    el("button", { hidden: !!net, "data-menu-sound": "STARTOFF", onclick: () => context.router.go("race", { ...params, resume: undefined }, { replace: true }) }, t("Restart race")),
    // The game has no instant replay with more than one networked player (MONSTER_EXE_ANALYSIS.md 14.4). An OpenMTM2
    // addition: in a network race it plays over the race, which runs on underneath with the player's truck in it.
    el("button", { onclick: () => showInstantReplay() }, t("Instant replay")),
    // Monster Truck Madness 2's saved game (game/saved-race.js): the race as it is now, to load later here or in the game.
    el("button", { hidden: !canSave, onclick: () => saveRace() }, t("Save race")),
    // The console, for a keyboard whose key for it is hard to find; the race stays paused under it.
    el("button", { hidden: demo, onclick: () => gameConsole?.setOpen(true) }, t("Console")),
    el("button", { onclick: async () => {
      const { openOptionsModal } = await import("./options.js");
      await openOptionsModal(context, { inRace: true });
      // The sound sliders and the HUD text size take effect at once; the rest applies to the next race.
      context.optionsDialog?.addEventListener("close", () => { audio.setVolumes(context.settings.sound); layoutHud(); }, { once: true });
    } }, t("Options")),
    resultsButton,
    // A mode whose players watch on when out (Combat): leave the fight and watch the race to its end.
    leaveFightButton,
    el("button", {
      "data-menu-sound": "STARTOFF",
      onclick: leave,
    }, t("End race")),
  );
  /**
   * The pause menu's instant replay: up to the last hour of the race, played over the paused race in the replay screen's own
   * scene. Its Back returns to the pause menu, the race as it was. A network race does not stop for it: the race steps on
   * underneath (the player's truck still in it, its controls let go), and its end closes the replay for the results.
   */
  let replaying = null;
  async function showInstantReplay() {
    if (replaying) return;
    const replay = Object.assign(recorder.build({ lastSeconds: INSTANT_REPLAY_S }), { extension: extensionDress, truckScale, surfaceBoxes, loopBoxes, track: trackKey(track) });
    const overlay = el("div", { class: "race-replay-overlay" });
    view.append(overlay);
    const close = () => {
      replaying?.screen?.unmount?.();
      replaying = null;
      overlay.remove();
      truckAudio.setMuted(false);
      extensionAudio.setMuted(false);
    };
    // The replay has sounds of its own: the race's trucks are hushed under it; its ambience and music play on.
    truckAudio.setMuted(true);
    extensionAudio.setMuted(true);
    replaying = { screen: null, close };
    const { default: mountReplay } = await import("./replay.js");
    const inner = Object.create(context);
    // A network race runs on under the replay: its sound effects are not left paused when the replay closes.
    inner.replayRaceRunning = !!net;
    inner.router = { back: close, go: (...args) => { close(); return context.router.go(...args); }, stack: context.router.stack };
    // The replay's sound knows the race's music plays on and its mixer is paused under it (ui/screens/replay.js).
    inner.replayInRace = true;
    const screen = await mountReplay(overlay, inner, { replay, namesMode });
    if (replaying) replaying.screen = screen; else screen?.unmount?.();
  }
  cleanups.push(() => replaying?.screen?.unmount?.());
  /** The cockpit view's G state (0 the cockpit, 1 no cockpit with the gauges, 2 neither). */
  const cockpitMode = () => context.settings.cockpitMode ?? 0;
  const dashMode = () => (fullCockpit ? cockpitMode() : Math.max(1, cockpitMode()));

  /*
    The pause menu as the headset shows it (render/xr/vr-panel.js): the same choices as the flat
    one, and the headset's own (docs/VR.md, "Options"). Values change at once, so the seat can be
    set by eye.
  */
  const onOff = (on) => (on ? t("On") : t("Off"));
  const signedFeet = (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)} ft`;
  const toggle = (label, key) => ({ label: t(label), value: () => onOff(vr.prefs[key]), change: () => vr.set(key, !vr.prefs[key]) });
  const seatRow = (label, axis) => ({
    label: t(label), value: () => signedFeet(vr.seatOffset[axis]),
    change: (d) => vr.moveSeat([0, 0, 0].map((_, i) => (i === axis ? d * SEAT_STEP_FT : 0))),
  });
  const viewIds = VR_VIEWS.map((v) => v.id), distanceIds = VIEW_DISTANCES.map((v) => v.id), cabIds = CAB_STYLES.map((v) => v.id);
  const vrOptionsMenu = () => createMenu({
    title: t("VR options"),
    items: [
      toggle(msg("Horizon lock"), "horizonLock"),
      seatRow(msg("Seat forward"), 2), seatRow(msg("Seat height"), 1), seatRow(msg("Seat sideways"), 0),
      { label: t("Reset seat"), action: () => vr.moveSeat(null) },
      toggle(msg("Cab"), "cab"), toggle(msg("HUD"), "hud"),
      {
        label: t("Cab style"), value: () => t(CAB_STYLES.find((v) => v.id === vr.prefs.cabStyle).name),
        change: (d) => vr.set("cabStyle", cycle(cabIds, vr.prefs.cabStyle, d)),
      },
      {
        label: t("Steering"), value: () => (vr.prefs.steering === "wheel" ? t("Hands as a wheel") : t("Thumbstick")),
        change: () => vr.set("steering", vr.prefs.steering === "wheel" ? "stick" : "wheel"),
      },
      {
        label: t("View distance"), value: () => t(VIEW_DISTANCES.find((v) => v.id === vr.prefs.viewDistance).name),
        change: (d) => vr.set("viewDistance", cycle(distanceIds, vr.prefs.viewDistance, d)),
      },
      { label: t("Back"), action: () => host.menu.open(vrPauseMenu()) },
    ],
    back: () => host.menu.open(vrPauseMenu()),
  });
  const vrPauseMenu = () => createMenu({
    title: t("Pause"),
    items: [
      { label: t("Resume"), action: () => setPaused(false) },
      { label: t("Recentre view"), action: () => host.recenter() },
      { label: t("View"), value: () => t(vr.view.name), change: (d) => vr.set("view", cycle(viewIds, vr.prefs.view, d)) },
      { label: t("VR options"), action: () => host.menu.open(vrOptionsMenu()) },
      { label: t("End race"), action: leave },
      { label: t("Leave VR"), action: () => host.exit() },
    ],
    back: () => setPaused(false),
  });
  /** The headset's pause menu is up exactly while the race is paused in a headset. */
  function showVrMenu() {
    if (paused && host.presenting) {
      if (!host.menu.isOpen) host.menu.open(vrPauseMenu());
    } else host.menu.close();
  }
  cleanups.push(host.on("start", showVrMenu));
  // Taking the headset off, or the headset's own menu coming up over the game, pauses the race.
  cleanups.push(host.on("visibility", (state) => { if (state !== "visible") setPaused(true); }));

  const keyMap = mergeBindings(context.settings.bindings);
  /**
   * The keys as Options has them now: a change saved mid-race takes effect at once (OMC app.rs, OpenMetalCrush PR #20 by
   * och-dx).
   */
  let keyMapOf = context.settings.bindings;
  const freshKeys = () => {
    if (context.settings.bindings === keyMapOf) return;
    keyMapOf = context.settings.bindings;
    Object.assign(keyMap, mergeBindings(keyMapOf));
  };
  const playerPosition = () => latest?.poses[0].current.pos;
  /** The camera key (or a controller's button): the headset's next view, or the window's next camera. */
  const nextView = (shortcut = null, back = false) => {
    if (host.presenting) flash(vr.nextView().name, performance.now(), 1.5);
    else {
      // The short cycle (Options, Advanced): the views the player listed, the cockpit, Chase Near and Chase Far unless changed.
      viewMode = shortcut ?? (context.settings.shortViewCycle
        ? nextInList(viewMode, shortViews(context.settings.shortViews), back)
        : nextInList(viewMode, viewList(), back));
      context.settings.view = viewMode;
      saveSettings(context.settings);
      sayView();
    }
  };
  /**
   * "Chase Far (MTM2) of Bear Foot": the view's name with the camera systems that list it, so two views of one name are
   * told apart (game/cameras.js `cameraDisplayName`), and the truck being watched (0x52d180). The view's name is the
   * moment's feedback, not the race's news: the caption bar, even with the chat box's log.
   */
  function sayView() {
    if (demo) return;
    const name = t("<<1>> of <<2>>", viewName(), truckName(entrants[cameraTarget]?.file ?? playerTruck));
    caption.show(name, 2);
    vrMessage.set([name]);
  }
  const onKey = (e) => {
    // The Options dialog and the instant replay take the keys while they are up.
    if (replaying || context.optionsDialog?.isConnected) return;
    freshKeys();
    if (demo) { leaveDemo(); return; }
    if (watching && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !paused) {
      // B: the free camera. Left and Right: the truck watched (the free camera has those keys while it flies).
      if (e.code === SPECTATOR_FLY_KEY && flyer) { setFlying(!flyer.enabled); return; }
      if (e.code === SPECTATOR_HOLD_KEY) { setHeld(!raceHeld); return; }
      // Not in GOLD's slew mode, whose arrows move the truck.
      if ((e.code === "ArrowRight" || e.code === "ArrowLeft") && !gold?.slewing) { watch(cameraTarget + (e.code === "ArrowRight" ? 1 : -1)); return; }
    }
    if (netChat?.typing) return;
    // The Chat key opens the box on everyone; Tab in it turns the line to the team (ui/race-chat.js).
    if (netChat && !e.repeat && keyMap.chat.includes(e.code)) {
      e.preventDefault();
      netChat.open("all");
      return;
    }
    // A combination is never a single key's action: Alt or Cmd with a key, and Ctrl with GOLD's and Z mode's keys. With
    // Ctrl given to an action the others are ordinary keys while it is held (game/input/bindings.js).
    if (raceKeyCombination(e, keyMap, gold?.claimsChord)) return;
    // The lens zoom's keys, and Shift with them, are its own (`stepFov`): nothing else acts on them.
    if ((e.shiftKey && shiftFovUses(keyMap, e.code)) || keyMap.fovZoomIn.includes(e.code) || keyMap.fovZoomOut.includes(e.code)) { e.preventDefault(); return; }
    // The browser's own shortcut on a key with Ctrl (Ctrl+S, Ctrl+D) is not wanted where the race takes the key.
    if (e.ctrlKey && Object.values(keyMap).some((codes) => codes.includes(e.code))) e.preventDefault();
    // Recenter Camera, and Look Forward and Look Back pressed: the press is taken up with the camera's next frame
    // (`pressDirection`; OpenMetalCrush PR #4 and #25 by och-dx, app.rs `key_down`).
    if (keyMap.recenterCamera.includes(e.code)) { e.preventDefault(); if (!e.repeat) recenterCamera(); return; }
    if (keyMap.viewForward.includes(e.code) || keyMap.viewBackward.includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) pressDirection(keyMap.viewBackward.includes(e.code));
      return;
    }
    // The game's Camera key (K, MONSTER_EXE_ANALYSIS.md 11): the camera goes to the truck before, or with Shift to the
    // next one, in any view but the cockpit. GOLD's slew mode then moves that truck (section 15).
    if (keyMap.nextTruck.includes(e.code) && !e.repeat && viewMode !== 0 && viewMode !== HOOD_MODE.id && !flyer?.enabled && !host.presenting) stepCameraTruck(e.shiftKey ? 1 : -1);
    if (keyMap.horn.includes(e.code) && !e.repeat) { truckAudio.horn(0, playerPosition()); netSend("horn"); }
    if (keyMap.yeehaw.includes(e.code) && !e.repeat) { truckAudio.yeehaw(0, playerPosition()); netSend("yeehaw"); }
    // 1 to 9 and 0 pick the first ten views of the short cycle when it is on, else of the camera system (game/cameras.js
    // `shortcutViews`, OpenMetalCrush PR #20 by och-dx), unless GOLD mode takes the key for its screenshot.
    const shortcut = gold?.claims?.(e) ? null : shortcutView(context.settings.cameraSystem, context.settings.shortViewCycle ? context.settings.shortViews : null, modeForShortcut(e));
    if (shortcut !== null) e.preventDefault();
    if ((keyMap.camera.includes(e.code) || shortcut !== null) && !e.repeat) nextView(shortcut, e.shiftKey);
    if (keyMap.recenter.includes(e.code) && !e.repeat) host.recenter();
    if (keyMap.pause.includes(e.code)) setPaused(!paused);
    if (keyMap.dashboard.includes(e.code) && !e.repeat) {
      // In the cockpit the key goes round three states: the cockpit; no cockpit with the gauges of the other views; no cockpit and no gauges.
      if (viewMode === 0) context.settings.cockpitMode = fullCockpit ? (cockpitMode() + 1) % 3 : dashMode() === 1 ? 2 : 1;
      else context.settings.dashboard = gauges.toggle();
      saveSettings(context.settings);
    }
    if (keyMap.names.includes(e.code) && !e.repeat) {
      namesMode = nextNamesMode(namesMode);
      context.settings.names = namesMode;
      saveSettings(context.settings);
    }
    // The Timing display key (O) hides the times, laps and place, in every view.
    if (keyMap.hud.includes(e.code) && !e.repeat) {
      context.settings.timingHud = context.settings.timingHud === false;
      hud.element.hidden = context.settings.timingHud === false;
      saveSettings(context.settings);
    }
    // The FPS counter key switches the frames per second in the corner.
    if (keyMap.fps?.includes(e.code) && !e.repeat) {
      context.settings.fpsCounter = fpsCounter.toggle();
      saveSettings(context.settings);
    }
    // The Headlights key (L) switches the player's lamps; every other truck keeps what the weather gave it.
    if (keyMap.headlights.includes(e.code) && !e.repeat) { lamps[0] = toggleLamps(lamps[0], hasRoofLamps(build.truckModels[entrants[0].file]?.lights) || beacons[0].length > 0); netSend("lights", { lamps: lamps[0] }); }
    // In GOLD's Z mode X stops and starts the computer trucks (ui/gold-mode.js), and is no Crash Damage key.
    const zModeX = gold?.state.zMode && e.code === "KeyX";
    // The rear-view mirror's own key (the game's View Forward, 0x4ed1c0, given a key of its own by OpenMetalCrush PR #4).
    if (keyMap.toggleMirror.includes(e.code) && !e.repeat) toggleMirror();
    if (keyMap.crashDamage.includes(e.code) && !e.repeat && !zModeX && extension?.damageKey) {
      // The mode's own use of the key (Combat: repair with the credits).
      const { action, message } = extensionKeyAction(latest?.race?.extension, 0);
      if (message) flash(t(message), performance.now(), 2);
      if (action) modeAction = action;
    } else if (keyMap.crashDamage.includes(e.code) && !e.repeat && !zModeX && looseWheels) {
      // Loose Wheels: the key calls the pit crew (the Crash Damage switch stays in Options).
      const mine = latest?.wheels?.trucks?.[0];
      const body = latest?.parts?.trucks[0], partsOff = !!(body && (body.off || body.hanging));
      if (mine && (mine.pit !== null || (!partsOff && !mine.wheels.some((w) => w < 1) && !mine.axles.some(Boolean)))) flash(t(mine.pit !== null ? LOOSE_WHEEL_TEXT.pit : LOOSE_WHEEL_TEXT.nothing, Math.ceil(mine.pit ?? 0)), performance.now(), 2);
      else modeAction = "pit";
    } else if (keyMap.crashDamage.includes(e.code) && !e.repeat && !zModeX && physics === "mtm1") flash(t("No crash damage in Monster Truck Madness 1 physics"), performance.now(), 3);
    else if (keyMap.crashDamage.includes(e.code) && !e.repeat && !zModeX) {
      const on = crash.toggle((i) => drawn[i].repair());
      // Off puts every part of the destructible trucks back, as it takes out the dents.
      if (looseParts) sim.call("command", { name: "crashParts", value: on }).catch(() => {});
      context.settings.crashDamage = on;
      saveSettings(context.settings);
      flash(t(crashDamageMessage(on, entrants.length)), performance.now(), 3);
    }
    // The Drag beam lines key: shows or hides the strip's beams, kept for the next races. Only on a drag strip.
    if (keyMap.dragBeams?.includes(e.code) && !e.repeat && dragBeams) {
      context.settings.dragBeams = context.settings.dragBeams === false;
      saveSettings(context.settings);
      dragBeams.object.visible = context.settings.dragBeams;
      const words = context.settings.dragBeams ? t("Drag beam lines on") : t("Drag beam lines off");
      caption.show(words, 2);
      vrMessage.set([words]);
    }
    if (keyMap.finder.includes(e.code) && !e.repeat) {
      context.settings.finder = context.settings.finder === false;
      saveSettings(context.settings);
    }
    // The OpenMTM2 map's zoom; the classic map's scale is the game's.
    if ((keyMap.mapZoomIn.includes(e.code) || keyMap.mapZoomOut.includes(e.code)) && minimap.stepZoom) {
      e.preventDefault();
      if (!e.repeat) {
        context.settings.openMapZoom = minimap.stepZoom(keyMap.mapZoomIn.includes(e.code) ? 1 : -1);
        saveSettings(context.settings);
      }
    }
    if (keyMap.map.includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) {
        context.settings[mapModeKey] = minimap.cycle();
        saveSettings(context.settings);
      }
    }
  };
  window.addEventListener("keydown", onKey);
  cleanups.push(() => window.removeEventListener("keydown", onKey));
  // While the race is driven the gamepad's buttons are its keys; paused or in a menu, they work the menu (ui/gamepad-nav.js).
  const padDriving = () => !paused && !replaying && !netMenuOpen && !netChat?.typing && !context.optionsDialog?.isConnected;
  context.padDriving = padDriving;
  cleanups.push(() => { if (context.padDriving === padDriving) context.padDriving = null; });
  // The keys held down, for the Camera keys, which turn and tilt the camera while held.
  const held = new Set();
  // Shift as the player's own key events report it; a gamepad's or a touch button's made up ones say nothing of it.
  let shiftHeld = false;
  // On a Mac the pointer shows while Command is held: it is the crosshair of the system's screenshot of an area
  // (Cmd+Shift+4), which has the keyboard until an area is picked or Escape is pressed.
  const mac = /mac/i.test(navigator.platform ?? "");
  const onHold = (e) => {
    if (e.type === "keydown") held.add(e.code); else held.delete(e.code);
    if (e.isTrusted) {
      shiftHeld = e.shiftKey;
      view.classList.toggle("pointer-shown", mac && e.metaKey);
    }
    freshKeys();
    // Look Back (Backspace) looks back; not in a box being typed in.
    if (keyMap.viewBackward.includes(e.code) && e.type === "keydown" && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName ?? "")) e.preventDefault();
  };
  const letGo = () => { held.clear(); shiftHeld = false; view.classList.remove("pointer-shown"); };
  window.addEventListener("keydown", onHold);
  window.addEventListener("keyup", onHold);
  window.addEventListener("blur", letGo);
  cleanups.push(() => { window.removeEventListener("keydown", onHold); window.removeEventListener("keyup", onHold); window.removeEventListener("blur", letGo); });
  /** What the controllers' buttons do, once per press (game/vr/controls.js). */
  const actOnHands = ({ joystick, actions }) => {
    hands = host.presenting ? joystick : null;
    if (!host.presenting) return;
    if (actions.pause) setPaused(!paused);
    // The rest belongs to the race; a paused one leaves the buttons to the menu.
    if (paused) return;
    handPresses.shiftUp ||= !!joystick?.shiftUp;
    handPresses.shiftDown ||= !!joystick?.shiftDown;
    handPresses.helicopter ||= actions.helicopter;
    if (actions.horn) { truckAudio.horn(0, playerPosition()); netSend("horn"); }
    if (actions.yeehaw) { truckAudio.yeehaw(0, playerPosition()); netSend("yeehaw"); }
    if (actions.camera) nextView();
    if (actions.recenter) host.recenter();
  };

  /*
    The HUD in device pixels, as Community Patch 3 draws it (MONSTER_EXE_ANALYSIS.md 11): fonts at a
    whole-number scale (render/bitmap-text.js `hudFontScale`), the timing board's first letter at
    3/640 of the width and its rows' tops at 16/480 of the height, the gauges over the whole view.
    In a headset the gauges go back to the 640 x 480 screen the headset's copy is cut from.
  */
  const layoutHud = () => {
    if (host.presenting) { gauges.setSize(640, 480, 1); return; }
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(view.clientWidth * ratio), height = Math.round(view.clientHeight * ratio);
    if (!width || !height) return;
    const s = hudFontScale(height);
    // Options' HUD text size (Advanced, OMTM2; the port's): the boards', the drive mode's and the gauges' figures' text.
    const k = s * hudTextScale(context.settings.hudTextSize);
    hud.setScale(k, ratio);
    flyHud.setScale(k, ratio);
    // The board's canvas has 2 font pixels of margin before its first letter and above its first row.
    Object.assign(hud.element.style, { left: `${(Math.round((3 * width) / 640) - 2 * k) / ratio}px`, top: `${(Math.round((16 * height) / 480) - 2 * k) / ratio}px` });
    flyHud.element.style.top = hud.element.style.top;
    // Centred over the gear strip (render/race-gauges.js GEAR_Y 461 of 480), on a whole device pixel.
    driveHud.setScale(k, ratio);
    for (const panel of engineHuds) panel.setScale(k, ratio);
    driveHud.element.style.top = `${Math.round((436 * height) / 480) / ratio}px`;
    gauges.setSize(width, height, s, k);
    cockpit?.setFinderSize(width, height, s, ratio);
  };
  cleanups.push(host.on("start", layoutHud));

  const resize = () => {
    layoutHud();
    // A headset sizes its own pictures; the canvas is left alone while it is drawn to.
    if (host.presenting) return;
    const { clientWidth: w, clientHeight: h } = canvas;
    // The Picture size setting (game/graphics.js): fewer points drawn, stretched over the same canvas.
    renderer.setPixelRatio(drawnPixelRatio(window.devicePixelRatio, context.settings.renderScale));
    renderer.setSize(w, h, false);
    scenery.setSize(canvas.width, canvas.height);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  cleanups.push(() => observer.disconnect());
  // The view's size for the name tags, read when it changes rather than in every frame (which lays the page out again).
  let viewSize = [view.clientWidth, view.clientHeight];
  const viewObserver = new ResizeObserver(() => { viewSize = [view.clientWidth, view.clientHeight]; });
  viewObserver.observe(view);
  cleanups.push(() => viewObserver.disconnect());
  resize();
  // In a headset the flat camera stands in for the head; afterwards it is the chase camera again.
  cleanups.push(host.on("end", () => {
    camera.fov = 60;
    lastView = -1;
    showVrMenu();
    resize();
  }));

  // The ten views (game/cameras.js): chase cameras as the exe places them, and the port's own BlimpCam and RaceCam.
  // A drawn truck is seated on the drawn ground, wheel by wheel; the simulation's truck stays where it is.
  const seats = entrants.map((e) => {
    const model = build.truckModels[e.file];
    // `wheels`: its dust and sparks against a stock truck's, by its tires' volume (game/tire-effects.js `wheelShare`);
    // `tread`: how wide its tire tracks are, by its tires' width (`treadShare`).
    const radius = tireRadiusFt(model.parts.tireRight ?? model.parts.tireLeft) * truckScale;
    const hubs = truckScale === 1 ? model.anchors : model.anchors.map((h) => h && h.map((v) => v * truckScale)), tire = scaleTire(model.tire, truckScale);
    // `presses`: how far round it the grass lies down (render/evo-grass.js), feet: its farthest hub, then its tire.
    const presses = Math.max(0, ...hubs.filter(Boolean).map((h) => Math.hypot(h[0], h[2]))) * 0.7 + radius;
    return { hubs, radius, presses, wheels: wheelShare(tire), tread: treadShare(tire) };
  });
  // The shade each truck keeps the sky's light off (render/contact-shade.js): strongest where the sun's own shadow is faint.
  const contactShade = scenery.contactShade(seats);
  if (contactShade) cleanups.push(() => contactShade.dispose());
  // Seated on the ground as its mesh is drawn (render/scenery.js `groundAt`), against the game's own ground under the wheel.
  const seat = relief ? { simAt: relief.simAt, simSlopeAt: relief.simSlopeAt, offsetAt: (x, z) => scenery.groundAt(x, z) - relief.simAt(x, z) } : null;
  const seated = (pose, i) => (seat ? conformPose(pose, seat, seats[i].hubs, seats[i].radius, plainWeather(weatherScene.weather) === 5 ? build.waterLevelFt ?? null : null) : pose);
  // Community Patch 3 track lights (box type 12), lit at night (render/track-lights.js).
  const trackLights = createTrackLights(scene, build.trackLights, ground, { shafts: richLamps, worldFt });
  if (trackLights) cleanups.push(() => trackLights.dispose());
  // The start gantry's lamps as lamps, with "Truck lamps" (render/start-lamps.js); else the game's coloured faces.
  const startLamps = richLamps ? createStartLamps({ world, scene, dark: !!weatherLook(sceneId)?.headlights }) : null;
  if (startLamps) cleanups.push(() => startLamps.dispose());
  // The Christmas tree model beside a drag strip, lit as MTM1 lights it (render/drag-tree-lamps.js).
  const treeLamps = dragRace ? createDragTreeLamps(world, build.dragTreeColours) : null;
  if (treeLamps) cleanups.push(() => treeLamps.dispose());
  // Ice over the water in Snow, and the spray and ripples of wheels in water (render/water-effects.js).
  // Every copy of the world has its own water plane (render/track-scene.js): they bob and are surfaced together.
  const waters = [];
  world.traverse((object) => { if (object.name === "water") waters.push(object); });
  const waterFx = createWaterEffects({ worldFt, scene, art: effectsArt, levelFt: build.waterLevelFt ?? null, ground, legacyIce: !scenery.water, blobs: !scenery.particles, rings: !scenery.particles && !scenery.water, lakes: build.lakes ?? null });
  cleanups.push(() => waterFx.dispose());
  // Dust, tire tracks and sparks (render/tire-effects.js), each switched in Options.
  // In the dark a shower of sparks lights what is about it.
  /** The ground under a point, as the effects find it (a deck, a rock, else the terrain), world feet. */
  const plainGround = groundHeightFn(terrain);
  const tireFloor = (x, z, y) => (scenery.floorAt ? scenery.floorAt(x, z, y) : plainGround(x, z));
  // The drivable meshes the tires stand on: a CP4 track's, else the surface models (.SRF), on which a tire leaves its
  // tracks and raises the dust of the type its .SRF gives (user 2026-12-17; before, the effects looked at the terrain
  // under them).
  const effectsMesh = viewMesh ?? surfaceModels;
  const meshFloor = effectsMesh ? (x, z, y) => effectsMesh.surfaceBelow(x, (y ?? viewRefY) + 3, z, 40) ?? (scenery.floorAt ? scenery.floorAt(x, z, y) : ground(x, z)) : null;
  // What is wholly behind something else is left out of the race's own picture (render/occlusion.js). Not in a headset.
  const occlusion = createOcclusion({ renderer, scene, camera });
  for (const { mesh, box } of occludees(world)) occlusion.watch(mesh, box);
  cleanups.push(() => occlusion.dispose());
  let drawTally = null;
  const tireFx = createTireEffects({ scene, art: effectsArt, ground, floor: meshFloor ?? scenery.floorAt, mesh: effectsMesh ? (x, z, y) => effectsMesh.surfaceBelow(x, y + 3, z, 40) : null, count: entrants.length, rich: scenery.particles, greyDust: !!context.settings.greyDust, dark: !!weatherLook(sceneId)?.headlights });
  cleanups.push(() => tireFx.dispose());
  // MTM1 particles (Options, Advanced; render/mtm1-particles.js) take the place of the dust, the spray and the tracks.
  const mtm1Particles = context.settings.mtm1Particles
    ? createMtm1Particles({ worldFt, scene, ground, atlas: build.terrain?.atlas ?? null, clr: drawnTileGrid(build) ? new Uint16Array(drawnTileGrid(build)) : null }) : null;
  if (mtm1Particles) cleanups.push(() => mtm1Particles.dispose());
  // 4x4 Evolution's tire debris on its own tracks (Options, Advanced; render/evo-particles.js), beside the dust.
  const evoParticles = !mtm1Particles && /^EVO/.test(build.game ?? "") && context.settings.evoParticles !== false
    ? createEvoParticles({
      scene, ground, atlas: build.terrain?.atlas ?? null, clr: build.sim?.clr ? new Uint16Array(build.sim.clr) : null,
      leaves: /^AUTUMN/i.test(track.path.split(/[\\/]/).pop() ?? ""), waterLevelFt: build.sim?.waterLevelFt ?? build.waterLevelFt ?? null,
    }) : null;
  if (evoParticles) cleanups.push(() => evoParticles.dispose());
  // 4x4 Evolution's AI life (Options, Advanced; game/evo-life.js): its flocks of birds, over the ground or the water.
  const lifeWater = build.sim?.waterLevelFt ?? build.waterLevelFt ?? null;
  const evoLife = build.life && context.settings.evoLife !== false
    ? createEvoLifeScene({
      scene, life: build.life, models: build.models, textures: build.modelTextures, look,
      ground: (x, z) => Math.max(ground(x, z), lifeWater ?? -Infinity),
    }) : null;
  if (evoLife) cleanups.push(() => evoLife.dispose());
  const effectFlags = () => (mtm1Particles
    ? { dust: 0, tracks: false, sparks: sparkLevel(context.settings), splash: false }
    : { dust: dustLevel(context.settings), tracks: context.settings.tireTracks !== false, sparks: sparkLevel(context.settings), splash: context.settings.waterSplash !== false });
  // The water's surface: the port's own (render/water-surface.js) or the game's frames.
  const waterSurface = scenery.water ?? createWaterSurface(waters, effectsArt, look);
  if (!scenery.water) cleanups.push(() => waterSurface?.dispose());
  // Community Patch 4's lakes take the game's frames too where the port's own water is off (render/lakes.js); they do not bob.
  const lakeSurface = scenery.water ? null : createWaterSurface(lakeMeshes(world), effectsArt, look);
  if (lakeSurface) cleanups.push(() => lakeSurface.dispose());
  // MTM2's water reflections (Options, Advanced; render/water-mirror.js), on the game's own water: "Reflective water" has
  // its own. Not in Snow, where the water is ice.
  const waterMirror = context.settings.waterReflections && !scenery.water && waterSurface?.material && waters.length
    ? createWaterMirror({ renderer, scene, levelAt: () => (plainWeather(weatherScene.weather) === 5 ? null : waterLevelNow), hide: () => waters }) : null;
  if (waterMirror) { waterMirror.dress(waterSurface.material); cleanups.push(() => waterMirror.dispose()); }
  /** The water's level as it stands this frame, bob included, or null. */
  let waterLevelNow = build.waterLevelFt ?? null;
  // The water under the eye (a Community Patch 4 lake's there, else the track's): where the rain and the fog stop.
  let eyeWaterNow = waterLevelNow;
  /** The camera under the water level last frame: what the sound is heard through. */
  let listenerUnderwater = false;
  cleanups.push(() => audio.setUnderwater?.(false));
  const chase = createChaseCamera();
  // The ground boxes the chase camera keeps out of (a tunnel's roof and walls).
  const boxSolid = createBoxSolid(groundBoxGrids(build.sim, build.worldCells ?? 256));
  const straights = raceCourse, centroid = courseCentroid(straights);
  // Community Patch 3's racing line (Options, Cameras, "Racing line"; render/race-line.js): in a Circuit or a Rally, on
  // the surface models as CP4 beta 0.54 hotfix 4 lays it (game/surface-models.js `createLineHeights`), and on ground
  // boxes and ramps as beta 0.56 does (game/line-ground.js).
  const raceLine = context.settings.raceLine && !net && (track.raceType === "circuit" || track.raceType === "rally") && straights?.length
    ? createRaceLine(straights, createLineHeights((x, z) => ground(x, z), surfaceSight,
      createLineGround((x, z) => ground(x, z), groundBoxGrids(build.sim, build.worldCells ?? 256), build.sim.ramps))) : null;
  if (raceLine) { world.add(raceLine.object); cleanups.push(() => { raceLine.object.removeFromParent(); raceLine.dispose(); }); }
  // A drag strip's beams on the ground (render/drag-beams.js; Options, Drag beam lines). Built on every drag strip, so
  // the Drag beam lines key can show and hide them mid-race.
  const dragBeams = dragRace ? createDragBeams(build.sim.checkpoints, (x, z) => ground(x, z)) : null;
  if (dragBeams) {
    dragBeams.object.visible = context.settings.dragBeams !== false;
    world.add(dragBeams.object);
    cleanups.push(() => { dragBeams.object.removeFromParent(); dragBeams.dispose(); });
  }
  // A .CPX track's walls (render/cpx-walls.js; Options, Race rule walls): met whether drawn or not.
  const cpxWalls = context.settings.cpxWalls && cpxRules?.walls?.length ? createCpxWalls(cpxRules.walls) : null;
  if (cpxWalls) {
    world.add(cpxWalls.object);
    cleanups.push(() => { cpxWalls.object.removeFromParent(); cpxWalls.dispose(); });
  }
  // The blimp flies the course (game/blimp.js), unless "MTM2 Blimp" is off (Options, Advanced, MTM2); the BlimpCam hangs over the course's centre (game/cameras.js).
  const blimp = context.settings.mtm2Blimp !== false && build.blimp && hasBlimp({ detailLevel: context.settings.detailLevel ?? 2, raceType: track.raceType }) && straights.length
    ? createBlimp(straights, blimpGround(ground, surfaceModels)) : null;
  // The recovery helicopter and the pterodactyl (game/heli-flight.js).
  const helicopters = createHelicopters(build.heli, look, scene, entrants.length);
  if (helicopters) cleanups.push(() => helicopters.dispose());
  // The console's `helipath` preview (render/heli-path.js), seen by the race camera only.
  const heliPath = createHeliPath(scene);
  camera.layers.enable(HELI_PATH_LAYER);
  cleanups.push(() => heliPath.dispose());
  let blimpObject = null, blimpHum = null;
  if (blimp) {
    const library = createModelLibrary({ [build.blimp.model.name]: build.blimp.model }, build.blimp.textures, look);
    blimpObject = new THREE.Group();
    for (const { geometry, material } of library.get(build.blimp.model.name) ?? []) blimpObject.add(new THREE.Mesh(geometry, material));
    scene.add(blimpObject);
    // Its engine hum (blimp2.wav) from where it is.
    blimpHum = audio.play("BLIMP2", { loop: true, gain: 1.4, rate: 1.5, position: blimp.state.pos });
    cleanups.push(() => { blimpHum?.then((v) => v?.stop()); disposeObject(blimpObject); });
  }
  // The rear-view mirror (cockpit only): a second view looking back, drawn small and turned by half a circle.
  const mirrorWindow = cockpit?.mirrorRect;
  const mirrorTarget = mirrorWindow ? new THREE.WebGLRenderTarget(mirrorWindow[2] * 2, mirrorWindow[3] * 2) : null;
  const mirrorCamera = new THREE.PerspectiveCamera(40, mirrorWindow ? mirrorWindow[2] / mirrorWindow[3] : 1, 0.5, drawDistance);
  const mirrorPixels = mirrorTarget ? new Uint8Array(mirrorTarget.width * mirrorTarget.height * 4) : null;
  const flipBack = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  let mirrorTick = 0, mirrorReading = false, mirrorWarmed = false;
  const renderMirror = () => {
    if (!mirrorTarget) return;
    if (!mirrorShown()) { cockpit.setMirror(mirrorPixels, mirrorTarget.width, mirrorTarget.height, false); return; }
    // Every other frame, and not while the picture before is still on its way back.
    if (mirrorTick++ % 2 || mirrorReading) return;
    mirrorCamera.position.copy(cockpitEye.position);
    mirrorCamera.quaternion.copy(cockpitEye.quaternion).multiply(flipBack);
    renderer.setRenderTarget(mirrorTarget);
    // The first time the mirror is drawn: the scene's shaders for the mirror's picture, which are not the screen's,
    // all built now and not one by one as each thing first comes into the mirror (render/weather-scene.js `warmPools`).
    if (!mirrorWarmed) {
      mirrorWarmed = true;
      weatherScene.warmPools(() => renderer.compile(scene, mirrorCamera));
      if (scenery.particles?.over) renderer.compile(scenery.particles.over.scene, mirrorCamera);
    }
    renderer.render(scene, mirrorCamera);
    // The dust and smoke drawn over the scene (render/over-scene.js).
    scenery.drawOver(mirrorCamera);
    // The picture is asked for and not waited for: the graphics card hands it over once it has drawn it, a frame or
    // two on, and the mirror shows it then. Waiting here held every other frame for as long as the card was behind,
    // 15 to 50 ms on a small chip.
    mirrorReading = true;
    renderer.readRenderTargetPixelsAsync(mirrorTarget, 0, 0, mirrorTarget.width, mirrorTarget.height, mirrorPixels)
      .then(() => { if (!disposed && mirrorShown()) cockpit.setMirror(mirrorPixels, mirrorTarget.width, mirrorTarget.height); })
      .catch(() => {})
      .finally(() => { mirrorReading = false; });
    renderer.setRenderTarget(null);
  };
  cleanups.push(() => mirrorTarget?.dispose());
  /*
    Community Patch 3's chase-view mirror (CP3_EXE_ANALYSIS.md 3; Options, Cameras, "Chase mirror", off by default here):
    a look back from the cab drawn over the top of the picture in the external views, `CHASE_MIRROR.pct` of the screen's
    width (in a drag race `dragPct`), `aspect` of that high, centred, its top a 32nd of the screen down. Drawn straight
    into the frame after it, through a scissor.
  */
  const chaseMirrorCamera = new THREE.PerspectiveCamera(40, 1, 0.5, drawDistance);
  const chaseMirrorFrame = el("div", { class: "race-chase-mirror", hidden: true });
  view.append(chaseMirrorFrame);
  let chaseMirrorPose = null;
  const scratchTurn = new THREE.Matrix4();
  const chaseMirrorSize = new THREE.Vector2();
  const renderChaseMirror = () => {
    const on = !!context.settings.chaseMirror && !splitPose && !host.presenting && !replaying && !!cameraMode(viewMode)?.dist && !!chaseMirrorPose && !flyer?.enabled;
    chaseMirrorFrame.hidden = !on;
    if (!on) return;
    const rect = chaseMirrorRect(renderer.getSize(chaseMirrorSize), dragRace, chaseMirrorFigures(context.settings.chaseMirrorSize));
    Object.assign(chaseMirrorFrame.style, { left: `${rect.x}px`, top: `${rect.top}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    const p = chaseMirrorPose;
    const body = truckBody(p);
    chaseMirrorCamera.position.set(COCKPIT_EYE[0], COCKPIT_EYE[1], -COCKPIT_EYE[2]).applyMatrix4(body);
    chaseMirrorCamera.quaternion.setFromRotationMatrix(scratchTurn.extractRotation(body)).multiply(flipBack);
    chaseMirrorCamera.aspect = rect.w / rect.h;
    chaseMirrorCamera.far = camera.far;
    chaseMirrorCamera.updateProjectionMatrix();
    const y = chaseMirrorSize.y - rect.top - rect.h;
    renderer.setScissorTest(true);
    renderer.setScissor(rect.x, y, rect.w, rect.h);
    renderer.setViewport(rect.x, y, rect.w, rect.h);
    try {
      renderer.render(scene, chaseMirrorCamera);
      scenery.drawOver(chaseMirrorCamera);
    } finally {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, chaseMirrorSize.x, chaseMirrorSize.y);
    }
  };
  /*
    Community Patch 3's drag split screen (`[Game] dragSplitScreen`, `FUN_14013d880`, `FUN_14015b3c0`; Options, Cameras,
    "Drag split screen", off by default): in a drag race with two trucks the picture is cut down the middle, the watched
    truck on the left and the other lane's on the right, both in the same chase view. The main picture is drawn whole,
    its lens shifted so that its left half is a complete view (it keeps its effects); the right half is then drawn over
    it from a second chase camera.
  */
  const splitChase = createChaseCamera();
  const splitCamera = new THREE.PerspectiveCamera(60, 1, camera.near, drawDistance);
  const splitSize = new THREE.Vector2();
  let splitPose = null;
  const dragSplitOn = () => dragRace && !!context.settings.dragSplitScreen && !host.presenting && !replaying && !flyer?.enabled
    && !!cameraMode(viewMode)?.dist && entrants.length > 1;
  /** The other lane's truck for the split screen, placed with the watched one's view, or nothing. */
  const placeSplit = (shown, dt) => {
    const other = dragSplitOn() ? shown.findIndex((pose, i) => pose && i !== cameraTarget) : -1;
    splitPose = other >= 0 ? shown[other] : null;
    renderer.getSize(splitSize);
    const w = Math.max(1, splitSize.x), h = Math.max(1, splitSize.y);
    if (!splitPose) {
      if (camera.view?.enabled) { camera.clearViewOffset(); camera.aspect = w / h; camera.updateProjectionMatrix(); }
      return;
    }
    viewRefY = splitPose.pos[1];
    const v = splitChase.update(viewMode, splitPose.pos, splitPose.euler[2], viewGround, dt, {
      speedFt: latest?.poses[other]?.current.speed ?? 0,
      pitchBy, clearFt: context.settings.cameraClearance ? CAMERA_CLEAR_FT : 0, solid: boxSolid, blocked: viewSight,
      surfaces: chaseSight, matrix: splitPose.matrix, followSlope: !!context.settings.cameraFollowSlope, advancedHill: !!context.settings.advancedFollowHill, balancedHill: !!context.settings.balancedFollowHill, roadHeight: ground, deck: deckAt, truckScale,
    });
    splitCamera.position.set(v.position[0], v.position[1], -v.position[2]);
    splitCamera.lookAt(v.target[0], v.target[1], -v.target[2]);
    camera.aspect = w / 2 / h;
    camera.setViewOffset(w / 2, h, 0, 0, w, h);
    camera.updateProjectionMatrix();
    Object.assign(splitCamera, { aspect: w / 2 / h, fov: camera.fov, zoom: camera.zoom, near: camera.near, far: camera.far });
    splitCamera.updateProjectionMatrix();
  };
  const renderSplit = () => {
    if (!splitPose || !dragSplitOn()) return;
    const w = splitSize.x, h = splitSize.y, half = Math.floor(w / 2);
    renderer.setScissorTest(true);
    renderer.setScissor(half, 0, w - half, h);
    renderer.setViewport(half, 0, w - half, h);
    try {
      renderer.render(scene, splitCamera);
      scenery.drawOver(splitCamera);
    } finally {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
    }
  };
  let waterClock = 0, shownPoses = null;
  /** Where the watched truck was last drawn, game feet: the picture's place in its own unbroken space. */
  let drawAnchor = null;
  /** A drawn position (which may be worlds from the simulation's) as the simulation has it, for what is placed in the world. */
  const inWorld = (pos) => [wrapFt(pos[0], worldFt), pos[1], wrapFt(pos[2], worldFt)];
  // An extension race ends as a Rumble does, all at once; one played on the track's race ends as that race does.
  // A network race waits for every other human's own finish (game/race-end.js `humans`).
  const remoteHumans = net ? entrants.map((e, i) => (e.remote && !e.computer ? i : -1)).filter((i) => i >= 0) : [];
  let raceEnd = createRaceEnd({ summit: summit || (!!gameMode && !keepsRace), spectator, humans: remoteHumans });
  let humansWaitShown = false;
  let cameraTarget = 0;
  // The race end's target the tick before (game/race-end.js `cameraAfterEnd`): the Camera key's choice stands until it moves.
  let endTarget = 0;
  // A watched race: the truck the camera is on is the spectator's to choose, and the camera can be flown free
  // (ui/fly-controller.js, the fly-by's own).
  /**
   * What the free camera of a watched race shows over the view, which the O key cycles, in the user's order (as
   * OpenMetalCrush): nothing (0), the race's lap and clock (1), those and the list of keys (2), and round again. It
   * starts at 2.
   */
  let flyShows = 2;
  const showFlyList = () => flyer?.showList(!!flyer.enabled && flyShows === 2);
  const flyer = spectator || canLeave ? createFlyController({ worldFt,
    canvas, settings: context.settings, save: () => saveSettings(context.settings), course: build.sim.course, courseOpen: !!build.sim.courseOpen,
    groundAt: groundHeightFn(terrain), say: (text, seconds) => say(text, seconds ?? 4), baseFov: fovFor(1, fovBase(context.settings)), font: hudFont, t, fovWheel: true,
    blocked: () => paused || finishing || !!gameConsole?.open || !!replaying || !!context.optionsDialog?.isConnected,
    onListKey: () => { flyShows = (flyShows + 1) % 3; showFlyList(); },
  }) : null;
  if (flyer) { view.append(flyer.element); cleanups.push(() => flyer.dispose()); }
  // Spectator mode starts in the free camera, where a fly-by starts: behind the course's first point, looking along
  // it (OpenMetalCrush; user 2026-12-18). B goes to the trucks.
  if (spectator && flyer) {
    const start = flyStartPose(build.viewpoint, worldFt, groundHeightFn(terrain));
    flyer.place(start.pos, start.yaw, -0.12);
    flyer.setEnabled(true);
    showFlyList();
  }
  const flyTarget = new THREE.Vector3();
  /** The player is out of the race (Combat's wrecked or left): the race is watched to its end, on a truck still running. */
  const startWatching = () => {
    watching = true;
    // A Summit Rumble still ends on its round's clock.
    raceEnd = createRaceEnd({ spectator: true, summit: summit || (!!gameMode && !keepsRace) });
    leaveFightButton.hidden = true;
    viewMode = 4;
    const running = latest?.race?.trucks?.map((rt, i) => ({ rt, i })).filter(({ i }) => i !== 0 && !extensionTruckOut(latest.race.extension, i)).sort((a, b) => a.rt.place - b.rt.place) ?? [];
    if (running.length) watch(running[0].i);
  };
  const watch = (index) => {
    cameraTarget = ((index % entrants.length) + entrants.length) % entrants.length;
    say(t("Watching <<1>> (<<2>>)", truckName(entrants[cameraTarget].file), entrants[cameraTarget].name), 2);
  };
  /**
   * The Camera key: the camera on the truck `way` from the one it is on, round the field (0x52cd90). A watched race says
   * whom it watches; otherwise the view and the truck are named, as the game does (0x52d180).
   */
  const stepCameraTruck = (way) => {
    if (watching) { watch(cameraTarget + way); return; }
    cameraTarget = (((cameraTarget + way) % entrants.length) + entrants.length) % entrants.length;
    const name = t("<<1>> of <<2>>", viewName(), truckName(entrants[cameraTarget].file));
    caption.show(name, 2);
    vrMessage.set([name]);
  };
  /** The free camera on or off, in a watched race: it starts where the race's camera is, looking the same way. */
  const setFlying = (on) => {
    if (!flyer || flyer.enabled === !!on) return !!flyer?.enabled;
    if (on) {
      camera.getWorldDirection(flyTarget);
      flyer.place([camera.position.x, camera.position.y, -camera.position.z], Math.atan2(flyTarget.x, -flyTarget.z), Math.asin(Math.max(-1, Math.min(1, flyTarget.y))));
      flyer.setEnabled(true);
      showFlyList();
      flyer.announce();
    } else {
      flyer.setEnabled(false);
      // The race's camera takes its own lens back.
      lastView = -1;
      caption.show(t("<<1>> of <<2>>", viewName(), truckName(entrants[cameraTarget].file)), 2);
    }
    return flyer.enabled;
  };
  let lastView = -1;
  /** How far the player has tilted the chase camera from its view's own pitch (game angle units); a new view starts level. */
  let pitchBy = 0;
  /**
   * How far the Camera Left and Right keys (or the right stick) have turned the chase camera round the truck, or the
   * BlimpCam's and RaceCam's gaze (radians): the game's heading offset, a quarter turn a second (`0x52cd90`); kept for
   * each view in the next races (`settings.cameraTurn`). Look Forward sets it straight ahead, and Look Back straight back
   * where it is latched (`selectDirection`).
   */
  let headingBy = 0;
  /**
   * The head in the cockpit view (game/cameras.js `stepCockpitHead`): Look Back's look behind and the head's angle. The
   * Hood keeps a latched Look Back in `back` too.
   */
  let cockpitHead = COCKPIT_HEAD;
  /**
   * The last Look Forward or Look Back press not yet taken up, `{ view, back }`, or null, and whether a view other than
   * the cockpit is held back this frame (game/cameras.js `raceDirection`; OMC camera_rig.rs `direction_press`,
   * `temporary_external_back`, OpenMetalCrush PR #25 by och-dx). A view held back is never kept as its turn.
   */
  let directionPress = null, heldBack = false;
  /** A View or Camera key is held in the cockpit this frame: the mouse's look is set aside (`cockpitMouse`). */
  let cockpitKeysHeld = false;
  const VIEW_TURN_RAD_PER_S = (CAMERA_PITCH_RATE / 65536) * Math.PI * 2;
  /**
   * A camera action held, on the keys or on the pad's buttons, read apart from each other so either works whatever the
   * other has (OMC app.rs `camera_held`); only while the race is driven.
   */
  const cameraHeld = (id) => padDriving() && (actionHeld(keyMap, id, held, shiftHeld) || pad.held(id));
  const padCamera = () => pad.camera();
  /*
    The FOV zoom (game/z-zoom.js; OMC app.rs `keep_fov`): the lens of every view, apart from each view's own distance
    zoom, in 1/65536ths as the game's Z mode zoom has it, kept for the next races.
  */
  let fovZoom = keptZoom(context.settings.cameraFovZoom) ?? ZOOM_ONE;
  let fovInput = createFovZoomInput();
  const applyFov = () => { camera.zoom = zoomFactor(fovZoom); camera.updateProjectionMatrix(); };
  applyFov();
  const keepFov = (value) => {
    fovZoom = context.settings.cameraFovZoom = context.settings.zModeZoom = value;
    applyFov();
    keepCameraLater();
  };
  const fovText = () => t("FOV Zoom <<1>>x", zoomFigure(fovZoom));
  /** The last zoom's figure at the bottom left for three seconds, out of the way while paused. */
  const zoomReadout = createZoomReadout();
  const zoomLine = el("div", { class: "race-zoom", hidden: true });
  view.append(zoomLine);
  const showZoom = (text) => zoomReadout.show(text, performance.now() / 1000);
  const showNormalZoom = () => {
    const words = normalZoomText(viewMode, mouseLook.zoom(viewMode));
    if (words) showZoom(t(...words));
  };
  const drawZoom = (now) => {
    const text = paused ? "" : zoomReadout.visible(now / 1000);
    if (zoomLine.textContent !== text) zoomLine.textContent = text;
    zoomLine.hidden = !text;
  };
  /** The FOV zoom's keys and buttons held this frame, whatever the view or the free camera. */
  const stepFov = (dt) => {
    const way = (cameraHeld("fovZoomIn") ? 1 : 0) - (cameraHeld("fovZoomOut") ? 1 : 0);
    const next = fovInput.step(fovZoom, way, dt);
    if (next !== null) keepFov(next);
    if (way) showZoom(fovText());
  };
  const turnCamera = (dt) => {
    // Not while the view is held back: let go, it faces as it did.
    if (dt <= 0 || !padDriving() || !turnsWithKeys(viewMode) || heldBack) return;
    const way = viewTurnWay(viewMode, cameraHeld("viewLeft"), cameraHeld("viewRight"), padCamera().turn);
    if (!way) return;
    headingBy = (headingBy + way * VIEW_TURN_RAD_PER_S * Math.min(dt, 0.1)) % (Math.PI * 2);
    // Kept for this view in the next races, as its tilt and the wheel's zoom are.
    context.settings.cameraTurn = keepTurn(context.settings.cameraTurn, viewMode, headingBy);
    clearTimeout(zoomSave);
    zoomSave = setTimeout(() => saveSettings(context.settings), 400);
  };
  /**
   * The 2D cockpit's panel for the head (game angle units, `0x4ec530`: 0x4000 right, 0x8000 back, 0xc000 left): the
   * nearest of the game's four to the head's angle (game/cameras.js `cockpitPanelTurn`); 0 outside the cockpit.
   */
  const panelTurn = () => (viewMode === 0 ? cockpitPanelTurn(cockpitHead) : 0);
  /** The rear-view mirror's switch (its own key, the game's View Forward in the cockpit), off until switched on, kept across races. */
  const mirrorOn = () => !!context.settings.mirrorOn;
  const mirrorShown = () => viewMode === 0 && dashMode() === 0 && mirrorOn() && panelTurn() === 0 && cockpit2dShown();
  /** The mirror's key: in the full cockpit facing forward it switches the mirror, kept for the next races as CP4 keeps it (monster.ini mirrorOn, CP4_EXE_ANALYSIS.md 6). */
  const toggleMirror = () => {
    if (viewMode !== 0 || dashMode() !== 0 || panelTurn() !== 0) return;
    context.settings.mirrorOn = !mirrorOn();
    saveSettings(context.settings);
  };
  /** Saves the views' kept tilts and turns once the keys rest. */
  const keepCameraLater = () => {
    clearTimeout(zoomSave);
    zoomSave = setTimeout(() => saveSettings(context.settings), 400);
  };
  /**
   * Recenter Camera (OMC camera_rig.rs `recenter_camera`, OpenMetalCrush PR #4, #20 and #25 by och-dx): the view's turn,
   * tilt, zoom, mouse look and head back to the view's own, its kept turn, tilt and zoom forgotten, and the FOV zoom at 1x.
   */
  const recenterCamera = () => {
    pitchBy = 0;
    headingBy = 0;
    cockpitHead = COCKPIT_HEAD;
    directionPress = null;
    heldBack = false;
    context.settings.cameraTilt = forgetKept(context.settings.cameraTilt, viewMode);
    context.settings.cameraTurn = forgetKept(context.settings.cameraTurn, viewMode);
    mouseLook.resetZoom(viewMode);
    mouseLook.reset();
    mouseLook.setBack(false);
    chase.reset();
    fovInput = createFovZoomInput();
    keepFov(ZOOM_ONE);
    showZoom(t("Camera recentered (Zoom 1x, FOV 1x)"));
  };
  /**
   * A direction set for good (OMC camera_rig.rs `select_direction`): an external view faces straight ahead or back,
   * keeping its height and distance, kept for the next races; in the cockpit and from the Hood the head faces ahead, or
   * behind.
   */
  const selectDirection = (back) => {
    if (viewMode === 0 || viewMode === HOOD_MODE.id) { cockpitHead = { ...cockpitHead, back, yaw: 0, pitch: 0 }; return; }
    if (!turnsWithKeys(viewMode)) return;
    headingBy = directionTurn(viewMode, back);
    context.settings.cameraTurn = keepTurn(context.settings.cameraTurn, viewMode, headingBy);
    mouseLook.reset();
    mouseLook.setBack(false);
    chase.reset();
    keepCameraLater();
  };
  /**
   * The console's `camera` command changed the settings (OMC app.rs `camera_request`): a view picked is the view now; a
   * reset starts the camera afresh, in the camera system's first view (`startView`), every view's tilt, turn and zoom
   * forgotten; the switches are read as they are. A view picked or a reset is named, as the Camera key's is.
   */
  const followCameraSettings = (request) => {
    if (request === "reset") {
      viewMode = startView(context.settings.cameraSystem, zCameras(), null, !!context.settings.shortViewCycle, context.settings.shortViews);
      context.settings.view = viewMode;
      saveSettings(context.settings);
      mouseLook.resetZooms();
      directionPress = null;
      heldBack = false;
      lastView = -1;
      chase.reset();
    } else if (request?.view !== undefined) viewMode = request.view;
    else return;
    sayView();
  };
  /**
   * Look Forward or Look Back pressed (OMC camera_rig.rs `press_direction`): taken up on the camera's next frame, after a
   * new view is set up, by `raceDirection`.
   */
  const pressDirection = (back) => { directionPress = { view: viewMode, back }; };
  /** The pad's Recenter Camera, Look Forward, Look Back and mirror buttons, each press acting once (OMC app.rs `pad_race_keys`). */
  const PAD_PRESSES = ["recenterCamera", "viewForward", "viewBackward", "toggleMirror"];
  let padPressedBefore = {};
  const padCameraPresses = () => {
    const now = Object.fromEntries(PAD_PRESSES.map((id) => [id, pad.held(id)]));
    const pressed = (id) => now[id] && !padPressedBefore[id];
    padPressedBefore = now;
    if (!padDriving()) return;
    if (pressed("recenterCamera")) recenterCamera();
    if (pressed("viewForward")) pressDirection(false);
    if (pressed("viewBackward")) pressDirection(true);
    if (pressed("toggleMirror")) toggleMirror();
  };
  /**
   * The 3D cockpit the view sits in, or null (undefined while it is read): the cockpit view with the cockpit drawn, of
   * the truck the camera is on (the player's, a watched one, or one the Camera key chose), not in a headset nor with the
   * camera flown free.
   */
  const seatCockpit3d = () => (viewMode === 0 && dashMode() === 0 && !host.presenting && !flyer?.enabled ? cockpit3dOf(cameraTarget) : null);
  const cockpit3dShown = () => !!seatCockpit3d();
  /**
   * The 2D cockpit: the cockpit view with the cockpit drawn, where the truck has no 3D one. Not while the 3D one is
   * still read: an install with Community Patch 4 never shows the 2D cockpit in its place, even for a moment.
   */
  const cockpit2dShown = () => viewMode === 0 && dashMode() === 0 && !host.presenting && !flyer?.enabled && seatCockpit3d() === null;
  /** The 3D cockpit's view: View Backward's turn (radians, right) and the head's yaw and pitch (`cockpitHead`). */
  let cockpit3dView = { turn: 0, yaw: 0, pitch: 0 };
  const cockpit3dBody = new THREE.Matrix4(), cabToSun = new THREE.Vector3();
  /**
   * Tilt the chase camera, or the BlimpCam's and RaceCam's gaze, while Camera Up or Down is held, at the game's rate,
   * held within the pitches it allows (game/cameras.js `tiltRange`). Not the cockpit, whose head the same keys turn.
   */
  const tiltCamera = (dt) => {
    const range = tiltRange(viewMode);
    if (!range || dt <= 0 || !padDriving()) return;
    // Camera Up (keypad minus) raises the camera as the game's does; "Reverse camera tilt" (the port's own) swaps them.
    let way = (cameraHeld("cameraUp") ? 1 : 0) - (cameraHeld("cameraDown") ? 1 : 0);
    if (context.settings.cameraTiltSwap) way = -way;
    // A gamepad's right stick, as far as it is pushed (game/input/gamepad.js `padCamera`).
    if (!way) way = padCamera().tilt;
    if (!way) return;
    pitchBy = Math.max(range[0], Math.min(range[1], pitchBy + way * CAMERA_TILT_RATE * dt));
    // Kept for this view in the next races, as the wheel's zoom is (the game's sticky view keeps one view's pitch, 0x52b780).
    context.settings.cameraTilt = { ...(context.settings.cameraTilt ?? {}), [viewMode]: Math.round(pitchBy) };
    clearTimeout(zoomSave);
    zoomSave = setTimeout(() => saveSettings(context.settings), 400);
  };
  /** The tilt kept for a view from the last races, held to the pitches it allows. */
  const keptTilt = (mode) => {
    const range = tiltRange(mode), kept = Number(context.settings.cameraTilt?.[mode]);
    if (!range || !Number.isFinite(kept)) return 0;
    return Math.max(range[0], Math.min(range[1], kept));
  };
  /*
    The mouse on the external views (game/camera-look.js): moving it looks round, the wheel zooms, and the look eases
    back after two seconds. Not while the camera is flown free, which has the mouse to itself, nor in a headset.
  */
  // The wheel's zoom on each view is kept for the next games, saved once the wheel rests.
  let zoomSave = null;
  const mouseLook = createCameraLook(() => lookOptions(context.settings), {
    saved: context.settings.cameraZoom,
    onZoom: (zooms) => {
      context.settings.cameraZoom = zooms;
      clearTimeout(zoomSave);
      zoomSave = setTimeout(() => saveSettings(context.settings), 400);
    },
  });
  cleanups.push(() => { if (zoomSave !== null) { clearTimeout(zoomSave); saveSettings(context.settings); } });
  const lookFree = () => !flyer?.enabled && !host.presenting && !paused && !context.optionsDialog?.isConnected;
  // The BlimpCam (3) and the RaceCam (4) frame the truck themselves: the mouse does not turn them (the wheel still zooms).
  // The mouse looks round on every view but the BlimpCam and RaceCam: round the truck on the chase views, round the cab
  // in the cockpit (3D, 2D or none) and from the Hood (user 2026-12-15).
  // Not while the view is held back (OMC camera_rig.rs `mouse_move`): let go, it looks as it did.
  const onLookMove = (e) => { if (lookFree() && !heldBack && viewMode !== 3 && viewMode !== 4 && !(viewMode === 0 && cockpit2dShown()) && looksWith(lookOptions(context.settings), e.buttons)) mouseLook.move(e.movementX ?? 0, e.movementY ?? 0); };
  // The wheel zooms every view but the Hood, the cockpit's lens too (OpenMetalCrush PR #20 by och-dx), with "Enable Mouse
  // Wheel Zoom", apart from the mouse's look. Shift with it is the FOV zoom, the free camera's lens too (game/camera-look.js
  // `cameraWheelAction`).
  const onLookWheel = (e) => {
    if (host.presenting || paused || context.optionsDialog?.isConnected) return;
    e.preventDefault();
    const wheel = cameraWheelAction(context.settings, wheelPixels(e), e.shiftKey);
    if (wheel?.fov) {
      const next = wheelZoom(fovZoom, wheel.delta);
      if (next !== null) keepFov(next);
      showZoom(fovText());
    } else if (wheel && lookFree() && viewMode !== HOOD_MODE.id) {
      mouseLook.wheel(viewMode, wheel.delta);
      showNormalZoom();
    }
  };
  canvas.addEventListener("pointermove", onLookMove);
  canvas.addEventListener("wheel", onLookWheel, { passive: false });
  cleanups.push(() => { canvas.removeEventListener("pointermove", onLookMove); canvas.removeEventListener("wheel", onLookWheel); });
  const cockpitEye = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }, scratchScale = new THREE.Vector3();
  // Switching views changes the camera at once, as the game does: only a chase camera's heading takes time to catch up (game/cameras.js).
  const placeCamera = (p, dt) => {
    chaseMirrorPose = p;
    freshKeys();
    padCameraPresses();
    if (viewMode !== lastView) {
      lastView = viewMode;
      pitchBy = keptTilt(viewMode);
      headingBy = keptTurn(context.settings.cameraTurn, viewMode);
      cockpitHead = COCKPIT_HEAD;
      heldBack = false;
      mouseLook.reset();
      if (!cameraMode(viewMode).dist) chase.reset();
      camera.fov = fovFor(viewMode, fovBase(context.settings));
      camera.updateProjectionMatrix();
    }
    // Look Forward and Look Back (OMC camera_rig.rs `step_race_direction`): a press taken up on the view it was made on,
    // and Look Back held on a view other than the cockpit while it is momentary. Paused or in a menu nothing is held,
    // which lets a view held back go.
    const wasHeldBack = heldBack;
    const direction = raceDirection(viewMode, directionPress, { viewForward: cameraHeld("viewForward"), viewBackward: cameraHeld("viewBackward") }, heldBack, lookBackModes(context.settings));
    directionPress = null;
    if (direction.select !== null) selectDirection(direction.select);
    if (direction.edge) {
      // Either way at once, not swung round by the chase's lag; the Hood's head faces ahead.
      heldBack = direction.back;
      if (viewMode === HOOD_MODE.id) cockpitHead = COCKPIT_HEAD;
      else chase.reset();
    }
    // Camera Distance In and Out held, on the keys or the pad's buttons (OMC camera_rig.rs `step_zoom`): every
    // view but the Hood, the cockpit's lens too, kept with the wheel's zoom.
    const nearer = cameraHeld("zoomIn"), farther = cameraHeld("zoomOut");
    if (viewMode !== HOOD_MODE.id) mouseLook.scaleZoom(viewMode, keyZoomFactor(nearer, farther, dt));
    if (nearer !== farther && !raceHeld) showNormalZoom();
    // Held back, and on the frame it is let go, the view keeps its turn, its tilt and the mouse's look as they were
    // (OMC camera_rig.rs `frame_with_pad_turn`).
    const looksOn = !heldBack && !wasHeldBack;
    if (looksOn) { tiltCamera(dt); turnCamera(dt); }
    // The head in the cockpit, the 2D one and the 3D one alike (OMC camera_rig.rs `step_cockpit`): the Camera keys or
    // the right stick set its angle and it comes back ahead when they are let go; Look Back looks behind, while held or
    // till Look Forward as "Momentary Look Back (Cockpit)" says.
    if (viewMode === 0) {
      const keys = Object.fromEntries(["viewLeft", "viewRight", "cameraUp", "cameraDown", "viewForward", "viewBackward"].map((id) => [id, cameraHeld(id)]));
      cockpitHead = stepCockpitHead(cockpitHead, keys, padDriving() ? padCamera() : null, dt, !!context.settings.cameraTiltSwap, lookBackModes(context.settings).cockpit);
      // A View or Camera Up/Down key held looks from straight ahead, the mouse's look set aside until it is let go, as
      // Look Back is (user 2026-12-17).
      cockpitKeysHeld = keys.viewLeft || keys.viewRight || keys.viewForward || keys.viewBackward || keys.cameraUp || keys.cameraDown;
    } else {
      cockpitKeysHeld = false;
    }
    // The keys' or the pad's head turn plus the mouse's (the mouse turns right for a positive yaw here, the other way
    // round from the chase views' look).
    cockpit3dView = { turn: cockpitHead.back ? Math.PI : 0, yaw: cockpitHead.yaw - cockpitMouseYaw(), pitch: mouseCockpitPitch(cockpitHead.pitch) };
    if (looksOn) mouseLook.step(dt);
    // The BlimpCam and RaceCam set their own zoom each frame, from their distance to the truck.
    const zoom = placeCameraNow(p, dt);
    if (zoom !== null) {
      const fov = zoomToFov(zoom, fovBase(context.settings));
      if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
    }
  };
  /**
   * Whether the mouse turns the head in the cockpit: not while a camera key is held (`cockpitKeysHeld`), nor over the 2D
   * cockpit's art, whose four pictures are the cab (user 2026-12-17).
   */
  const cockpitMouse = () => !cockpitKeysHeld && !cockpit2dShown();
  const cockpitMouseYaw = () => (cockpitMouse() ? mouseLook.mouseYaw : 0);
  /** The cockpit head's pitch with the mouse's added, held to the look's range. */
  const mouseCockpitPitch = (pitch) => Math.max(-LOOK_PITCH_MAX, Math.min(LOOK_PITCH_MAX, pitch + (cockpitMouse() ? mouseLook.pitch : 0)));
  const placeCameraNow = (p, dt) => {
    // From inside a small truck its cab is nearer than the picture's usual half foot.
    const near = CAMERA_NEAR_FT * (viewMode === 0 ? truckScale : 1);
    if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }
    const yaw = p.euler[2];
    // The Hood: rigid in the body frame (a truck without an eye for it falls back to the cockpit).
    if (viewMode === HOOD_MODE.id) {
      const eye = watchedHoodEye();
      if (!eye) viewMode = 0;
      else {
        const body = truckBody(p);
        body.decompose(cockpitEye.position, cockpitEye.quaternion, scratchScale);
        camera.position.set(eye[0], eye[1], -eye[2]).applyMatrix4(body);
        camera.quaternion.copy(cockpitEye.quaternion);
        // Look Back, held or latched (OMC camera_rig.rs: the Hood takes the external views' Look Back option), then the
        // mouse looks round from there as in the cockpit.
        if (heldBack || cockpitHead.back) camera.rotateY(Math.PI);
        if (mouseLook.mouseYaw) camera.rotateY(mouseLook.mouseYaw);
        if (mouseLook.pitch) camera.rotateX(mouseLook.pitch);
        cockpitEye.position.copy(camera.position);
        return null;
      }
    }
    if (viewMode === 0) {
      // The cockpit: the eye 4 ft up and 1 ft ahead of the truck's origin, turning with the whole body (0x553cf0).
      const body = truckBody(p);
      body.decompose(cockpitEye.position, cockpitEye.quaternion, scratchScale);
      // The cockpit's zoom is its lens, the 3D cockpit's own or the game's (OMC camera_rig.rs `cockpit_zoomed_fov`).
      const lens = (base) => {
        const fov = zoomToFov(mouseLook.zoom(0), base);
        if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
      };
      // The 3D cockpit: its own eye and lens, and the head turned as the 2D cockpit's is.
      if (cockpit3dShown()) {
        cockpit3dBody.copy(body);
        const seated = seatCockpit3d();
        seated.pose(body);
        seated.placeCamera(camera, body, cockpit3dView);
        cockpitEye.position.copy(camera.position);
        lens(seated.verticalFov);
        return null;
      }
      lens(fovFor(0, fovBase(context.settings)));
      camera.position.set(COCKPIT_EYE[0], COCKPIT_EYE[1], -COCKPIT_EYE[2]).applyMatrix4(body);
      camera.quaternion.copy(cockpitEye.quaternion);
      // The head turned as in the 3D cockpit (render/cockpit3d.js `placeCamera`): round, then up. The camera's x is the truck's right.
      const turn = cockpitHeadTurn(cockpitHead) - cockpitMouseYaw(), headPitch = mouseCockpitPitch(cockpitHead.pitch);
      if (turn) camera.rotateY(-turn);
      if (headPitch) camera.rotateX(headPitch);
      cockpitEye.position.copy(camera.position);
      return null;
    }
    const mode = viewMode;
    // The BlimpCam and the RaceCam stand by the course, which is in the simulation's world: found there, then moved by
    // the whole worlds the picture is from it.
    const sim = inWorld(p.pos), off = [p.pos[0] - sim[0], 0, p.pos[2] - sim[2]];
    viewRefY = p.pos[1];
    const stood = mode === 3 ? (centroid ? blimpCamera(sim, centroid) : blimpCameraNoCourse(sim, yaw, viewGround))
      : mode === 4 ? (raceCamera(straights, sim, p.course ?? 0, viewGround) ?? blimpCameraNoCourse(sim, yaw, viewGround)) : null;
    const placed = clearStandingView(viewSight, p.pos, stood && { ...stood, position: stood.position.map((v, k) => v + off[k]), target: stood.target.map((v, k) => v + off[k]) }, distanceZoom);
    // Held back (`raceDirection`): straight back from the view's own forward, the mouse's look set aside, whatever its
    // turn; let go, it faces as it did (OMC camera_rig.rs, 762a4e8).
    const turnBy = heldBack ? directionTurn(mode, true) : headingBy, lookYaw = heldBack ? 0 : mouseLook.yaw;
    // These two stand still and frame the truck: the Camera keys and the mouse turn their gaze, the wheel changes their lens.
    const gazeYaw = turnBy + lookYaw, gazePitch = (pitchBy / 65536) * Math.PI * 2 + mouseLook.pitch;
    const special = placed && { ...placed, target: turnedTarget(placed.position, placed.target, gazeYaw, gazePitch), zoom: placed.zoom * mouseLook.zoom(mode) };
    // Z mode's orbit swings the chase views; the Inertia view follows the watched truck's speed; the mouse looks round.
    const view = special ?? chase.update(mode, p.pos, yaw, viewGround, dt, {
      turn: turnBy, speedFt: latest?.poses[cameraTarget]?.current.speed ?? latest?.poses[0]?.current.speed ?? 0,
      pitchBy, clearFt: context.settings.cameraClearance ? CAMERA_CLEAR_FT : 0,
      look: { yaw: lookYaw, pitch: mouseLook.pitch }, scale: mouseLook.zoom(mode), solid: boxSolid, blocked: viewSight,
      inertiaLens: !!context.settings.inertiaLens, surfaces: chaseSight, matrix: p.matrix,
      followSlope: !!context.settings.cameraFollowSlope, advancedHill: !!context.settings.advancedFollowHill, balancedHill: !!context.settings.balancedFollowHill, roadHeight: ground, deck: deckAt, truckScale,
    });
    // Game feet to the scene: z is mirrored.
    camera.position.set(view.position[0], view.position[1], -view.position[2]);
    camera.lookAt(view.target[0], view.target[1], -view.target[2]);
    return special ? special.zoom : view.zoom ?? null;
  };

  /** Labels and optional marks are extension presentation hooks. */
  // With Advanced damage, every name shown (N) carries its truck's damage left, coloured as on the board.
  const truckLabels = (state) => {
    const labels = extensionTruckLabels(state, entrants, (entrant) => nameLabel(namesMode, entrant, truckName));
    const wheels = wheelsNow?.trucks;
    if (!wheels || usesCombatDamage(state?.mode)) return labels;
    return labels.map((label, i) => {
      if (!label || !wheels[i]) return label;
      const p = damagePercent(wheels[i]);
      const lines = Array.isArray(label) ? [...label] : [label];
      const first = Array.isArray(lines[0]) ? lines[0] : [{ text: String(lines[0]) }];
      lines[0] = [...first, { text: " " }, { text: `${p}%`, color: damageColour(p / 100) }];
      return lines;
    });
  };
  const extensionMarks = (state) => extensionTruckMarks(state, entrants.length);
  // The demo keeps its own caption up.
  const flash = (text, now, seconds = 3) => { if (!demo) { say(text, seconds); vrMessage.set([text]); } };
  // A function declaration: the key handler above may call it before this line runs.
  function leaveDemo() { if (!leaveDemo.done) { leaveDemo.done = true; context.router.go("start", {}, { replace: true }); } }
  if (demo) {
    showMessage(t(DEMO_CAPTION));
    window.addEventListener("pointerdown", leaveDemo);
    cleanups.push(() => window.removeEventListener("pointerdown", leaveDemo));
  }
  let lastLaps = 0, lastCheckpoint = 0;
  let wasMissed = false, finalLapShown = false, lightsOn = null, dragNoted = false, extensionEvents = 0, extensionPhase = null, extensionMemory = {};
  /** What the player is told when a drag pass puts them out (game/drag-race.js `DQ_CODE`). */
  const DRAG_OUT = {
    "red light": msg("Red light! Disqualified."), "out of lane": msg("Out of your lane! Disqualified."), "reversing": msg("Backing up! Disqualified."),
    "not staged": msg("Not staged in time! Disqualified."), "timeout": msg("Out of time! Disqualified."),
    "rolled": msg("Landed on its side! Disqualified."),
  };
  const showExtension = (race, state, now) => {
    const watched = watching ? cameraTarget : 0;
    const view = extensionHud(state, race, entrants, { t, formatRaceTime, summitBoard, watched }, { ...extensionMemory, events: extensionEvents, phase: extensionPhase });
    if (!view) return false;
    for (const message of view.flashes) flash(message, now);
    // A mode's cheers (a Race & Rumble blocker's horn or YeeHaw), from that truck.
    for (const sound of view.sounds ?? []) {
      const pos = latest?.poses?.[sound.truck]?.current?.pos;
      if (sound.kind === "horn") truckAudio.horn(sound.truck, pos);
      else if (sound.kind === "yeehaw") truckAudio.yeehaw(sound.truck, pos);
    }
    // A mode's repairs (Combat's) take that truck's dents out.
    for (const i of view.repaired ?? []) crash.repairOne(i, () => drawn[i]?.repair());
    extensionEvents = view.events;
    extensionPhase = view.phase;
    // Whatever else the mode's HUD keeps from frame to frame.
    extensionMemory = view.memory ?? {};
    if (!view.rows) return false;
    setHud(view.rows);
    return true;
  };
  const summitSounds = createSummitSounds((sample, options) => audio.play(sample, options));
  const showRace = (race, now) => {
    // The gantry's lamps change only when the countdown state does (6.1).
    if (lightsOn !== !race.started) {
      lightsOn = !race.started;
      if (startLamps) startLamps.set(lightsOn);
      else setStartLights(world, lightsOn, build.startLightColours);
    }
    // The free camera of a watched race: no truck's times, only the race's lap (the leader's) and its clock, or a
    // Rumble's time left; the keys list is the only other thing over the view. O cycles them (`flyShows`).
    const flying = !!flyer?.enabled;
    view.classList.toggle("race-flying", flying);
    flyHud.element.hidden = !flying || flyShows === 0;
    // Put away with the times, and where the camera flies free.
    mutatorHud.show(context.settings.timingHud !== false && !flying && !finishing && !watching);
    if (flying && flyShows !== 0) {
      const leader = race.trucks.find((x) => x.place === 1) ?? race.trucks[0];
      flyHud.set(summit
        ? [[t("Time Remaining:"), formatRaceTime(race.summit?.left ?? 0)]]
        : [[t("[lap count]Lap:"), `${Math.min(leader.lap, race.laps)}/${race.laps}`], [t("Clock:"), formatRaceTime(race.clock)]]);
    }
    // An extension shows its own HUD; one that keeps the race (Race & Rumble) keeps its checkpoint and lap cues too.
    const extensionRows = !!race.extension && showExtension(race, race.extension, now);
    if (extensionRows && !keepsRace) return;
    // A watched race shows the watched truck's times.
    const me = race.trucks[watching ? cameraTarget : 0] ?? race.trucks[0];
    // The level's own sounds for passing a checkpoint and closing a lap (SOUNDnnn.TXT).
    if (me.laps > lastLaps) worldAudio.lapDone();
    else if (me.checkpoint !== lastCheckpoint && !summit && race.started) worldAudio.checkpoint();
    lastLaps = me.laps;
    lastCheckpoint = me.checkpoint;
    if (race.drag) {
      // The tree, left lane first, with the timing slip under it; the clock runs from the green; then the reaction time and the place.
      const byLane = [0, 0], slip = [null, null];
      race.drag.lamps.forEach((bits, i) => {
        byLane[race.drag.lane[i]] = bits;
        const row = race.trucks[i];
        slip[race.drag.lane[i]] = { reaction: row.reaction, et: row.finished && !row.dq && !row.rerun ? row.raceTime : null, out: row.rerun ? "RERUN" : row.dq ? "DQ" : null };
      });
      dragTree.set(byLane, entrants[0].player ? race.drag.lane[0] : null, slip);
      treeLamps?.set(byLane);
      setHud([
        [t("Clock:"), formatRaceTime(me.finished && !me.dq ? me.raceTime : race.clock)],
        [t("Reaction:"), me.reaction === null ? "--.--" : me.reaction.toFixed(2)],
        ["", ""], [t("Place:"), `${me.place}/${race.trucks.length}`],
      ]);
      if (me.dq && !dragNoted) flash(t(DRAG_OUT[me.dq] ?? "Disqualified."), now);
      else if (me.rerun && !dragNoted) flash(t("Hit by a disqualified truck: the pass will be run again."), now);
      else if (me.finished && !dragNoted) flash(t("Elapsed time <<1>> s", me.raceTime.toFixed(2)), now);
      if (me.finished || me.dq) dragNoted = true;
      return;
    }
    if (summit) {
      // The player's scoring sounds (6.3, 0x42a090): never for a watched truck.
      if (!spectator && race.started) summitSounds.update(race.trucks[0].score);
      // A Rumble: the score and the round's time left, then the place by score (6.3).
      // Under them every driver with their score, the leader first, as the game lists them (from play; its drawing
      // code was not traced).
      setHud([
        [t("Time Remaining:"), formatRaceTime(race.summit?.left ?? 0)], [t("Score:"), String(Math.round(me.score))], [t("Place:"), `${me.place}/${race.trucks.length}`], ["", ""],
        // Community Patch 4 2.0.52.4: a computer truck is named after its truck on the Rumble board (CP4_ENGINE_UPDATES.md 9.2).
        ...summitBoard(race.trucks, entrants.map((e) => (e.computer || (!e.player && !e.remote) ? truckName(e.file) : e.name)), spectator ? -1 : 0),
      ]);
      return;
    }
    if (!extensionRows) setHud([
      [t("Lap:"), formatRaceTime(me.lapTime)], [t("Best:"), formatRaceTime(me.best)], [t("Clock:"), formatRaceTime(race.clock)],
      ["", ""], [race.gap?.kind === "lead" ? t("Lead:") : t("Back:"), formatRaceTime(race.gap?.seconds ?? 0)],
      [t("Place:"), `${t("[lap count]Lap:")} ${me.lap}/${race.laps}`, `${me.place}/${race.trucks.length}`],
    ]);
    if (me.missed && !wasMissed) flash(t("Missed checkpoint! Turn around."), now);
    wasMissed = me.missed;
    if (!finalLapShown && race.laps > 1 && me.lap === race.laps && race.started && !me.finished && !me.outOfRace) {
      finalLapShown = true;
      flash(t("Final lap!"), now);
    }
  };

  const finish = async () => {
    // A network race that ends under an instant replay goes on to its results.
    replaying?.close?.();
    finishing = true;
    // The game leaves the race for a silent loading screen: every engine, loop and level sound stops here.
    truckAudio.dispose();
    extensionAudio.dispose();
    worldAudio.dispose();
    audio.stopAll?.();
    // The game leaves the race for its loading screen while it works out the times; a headset keeps the message.
    const determining = t("Determining times for remaining trucks...");
    caption.clear();
    vrMessage.set([determining]);
    // MTM2's bar over the loading screen, 30 steps as the times are worked out (game/loading-bar.js).
    board.setTextScale(hudTextScale(context.settings.hudTextSize));
    board.begin(LOADING_BAR.finishSteps, determining);
    loading.hidden = false;
    const offFinish = sim.on("finish-progress", ({ count }) => board.stepTo(count));
    const race = await sim.call("finish").finally(offFinish);
    board.stepTo(LOADING_BAR.finishSteps);
    if (disposed) return;
    context.lastReplay = Object.assign(recorder.build(), {
      extension: extensionDress, truckScale, surfaceBoxes, loopBoxes, track: trackKey(track), conditions: replayConditions, playerSlot: playerIndex,
    });
    if (net && !net.pass) {
      // The results barrier: every machine's own times for its players (0x18); the instant replay is off (14.4).
      context.lastReplay = entrants.filter((e) => !e.computer).length > 1 ? null : context.lastReplay;
      const syncing = t("Synchronizing scores");
      board.say(`${syncing}…`);
      vrMessage.set([syncing]);
      const me = race.trucks[0];
      const reported = await net.link.exchangeResults({ lapsLed: me.led ?? 0, laps: me.laps ?? 0, total: me.raceTime ?? 0, best: summit ? me.score ?? 0 : me.best ?? 0 });
      if (disposed) return;
      // CP4 beta 0.54 hotfix 4 (CP4_EXE_ANALYSIS.md 21.6): the host cancelled the game while the scores synchronized: no
      // results, back to the lobby.
      if (reported.cancelled) { net.link.finish(); context.router.go("multiplayer", {}, { replace: true }); return; }
      race.trucks.forEach((rt, i) => {
        // An extension's places and points came from the room owner's machine already (docs/EXTENSIONS.md).
        const r = (!gameMode || keepsRace) && entrants[i].remote && reported.get(entrants[i].vehicle);
        if (!r) return;
        Object.assign(rt, { raceTime: r.total, laps: r.laps, led: r.lapsLed, finished: r.laps > 0 || summit, ...(summit ? { score: r.best } : { best: r.best }) });
      });
      // A Rumble's places follow the owners' scores (game/race-setup.js `rankSummitByScore`).
      if (summit && !gameMode) rankSummitByScore(race.trucks);
      net.link.finish();
    }
    const rows = race.trucks.map((t, i) => ({
      ...t, name: entrants[i].name, file: entrants[i].file, truckName: truckName(entrants[i].file), player: entrants[i].player,
      // Left to the autopilot (Leave and watch): its time is shown, not counted.
      ...(i === 0 && leftRace ? { left: true } : {}),
      // An extension supplies the result time shown in the Winner's Circle.
      ...(gameMode && extensionResultTime(gameMode, laps, race) !== undefined ? { raceTime: extensionResultTime(gameMode, laps, race) } : {}),
      // And its score as shown, and the lines under the table (Freestyle's score out of 10 and its categories).
      ...(gameMode ? extensionResult(race.extension, i, context.t) ?? {} : {}),
    }));
    if (eventPass) {
      // What each truck made of the pass, by its driver in the event (game/drag-race.js `DQ_CODE`; not finished is the timeout).
      const results = rows.map((row, i) => ({
        driver: entrants[i].driver ?? null, lane: entrants[i].slot,
        // A Parallel pass's time counts its wall penalties.
        et: row.finished && !row.dq && !row.rerun ? row.raceTime + (row.penaltyMs ?? 0) / 1000 : null,
        code: row.rerun ? OUT.RERUN : row.dq ? DQ_CODE[row.dq] : row.finished ? null : OUT.TIMEOUT,
      }));
      if (net) {
        // An online weekend's pass: what this machine's trucks made of it, with the pace truck's time in qualifying.
        const pace = results.find((_, i) => !entrants[i].vehicle)?.et ?? null;
        net.link.passes(results.flatMap((r, i) => (entrants[i].remote || !entrants[i].vehicle ? [] : [{ vehicle: entrants[i].vehicle, et: r.et, code: r.code, lane: r.lane, pace }])));
        net.link.finish();
        context.router.go("net-weekend", {}, { replace: true });
        return;
      }
      context.router.go("drag-event", { pass: { kind: eventPass.kind, results } }, { replace: true });
      return;
    }
    // The game's video for the player's place (game/videos.js): Win, Lose or Other, the WCW ones after a Summit Rumble.
    // Not in a network race, a demo, spectator mode or free roam.
    const me = rows.find((row) => row.player);
    if (me && Number.isInteger(me.place) && !net && !demo && !spectator && !freeRoam && context.settings.resultVideos !== false && !host.presenting) {
      const { lists, files } = await context.assets.call("videoLists").catch(() => ({ lists: {}, files: [] }));
      const have = new Set(files);
      const video = pickVideo(lists, raceVideoKey(me.place, rows.length, summit), (path) => have.has(path));
      if (video && !disposed) await (await import("../video-player.js")).playVideo(context, video);
      if (disposed) return;
    }
    context.router.go("results", { track, laps: gameMode ? laps : race.laps ?? laps, difficulty, rows, mode: gameMode ?? track.raceType, truck: playerTruck, tournament: !!params.tournament, mutators: mutators.map((m) => m.name) }, { replace: true });
  };

  /** A CP4 host cancelled the race (0x0e 9): no results, no waiting for anybody, back to the lobby. */
  const cancelled = () => {
    finishing = true;
    replaying?.close?.();
    net.link.finish();
    context.router.go("multiplayer", {}, { replace: true });
  };

  /** Send our truck's horn, YeeHaw or headlights to the others at once. */
  const netSend = (kind, extra = {}) => { if (netRace && !finishing) net.link.outgoing(netRace.local(kind, extra)); };
  /** After each tick of a network race: what this machine sends, and what the others' packets do here. */
  const netTick = (r, now) => {
    if (netCancelled && !finishing) { cancelled(); return; }
    if (netHostEnded && !finishing) { finish(); return; }
    // The room's owner left during an extension race and this machine owns the room now: it decides from here on.
    if (!netDecides && extensionRace && !classicNet && context.net?.session.isHost()) { netDecides = true; netRace.authority(true); }
    for (const e of netRace.collect(r, now, (i) => crash.code(i))) net.link.outgoing(e);
    for (const fx of netRace.effects()) {
      const pos = r.poses[fx.truck]?.current?.pos;
      if (fx.kind === "horn") truckAudio.horn(fx.truck, pos);
      else if (fx.kind === "yeehaw") truckAudio.yeehaw(fx.truck, pos);
      else if (fx.kind === "lights") lamps[fx.truck] = fx.lamps;
      else if (fx.kind === "damage") drawn[fx.truck].dents(() => crash.adopt(fx.truck, fx.code, { dent: (zone, level) => drawn[fx.truck].dent(zone, level), repair: () => drawn[fx.truck].repair() }));
      else if (fx.kind === "gone") {
        netChat?.left(entrants[fx.truck].name);
        // A racer leaving mid-race does not end the race (CP4's developers, reply_to_kmaster_online_rooms_5.md Q11:
        // only a machine that loses its own session ends its race). The truck drives on and is not waited for.
        raceEnd.leave(fx.truck);
      }
    }
  };
  /** Chat in a network race (ui/race-chat.js): the feed over the race, the Chat key to type a line, the pad's wheel. */
  const netChat = soloChat ?? (net ? createRaceChat({
    context, view, entrants,
    caption: (text) => flash(text, performance.now(), 4),
    // An extension mode's teams (Hockey, Soccer, Race & Rumble), by entrant; null in a plain race.
    teamOf: (i) => { const teams = latest?.race?.extension?.teams; return Array.isArray(teams) && Number.isInteger(teams[i]) ? teams[i] : null; },
  }) : null);
  if (netChat && netChat !== soloChat) cleanups.push(() => netChat.dispose());

  let busy = false, latest = null, drawnAt = performance.now(), poolsWarmed = false;
  /** How far past its answer's time a frame drew the race (s, game/draw-time.js): the keyframed models keep with it. */
  let drawAheadS = 0;
  /**
   * Wheels damage's news for the player (game/extensions/loose-wheels.js): a wheel or an axle off, the pit crew at work,
   * the wheels back. Its hits dent the bodies (through the crash damage, so only with Crash damage on); the pit crew
   * takes a truck's dents out, the wait does not.
   */
  let wheelsSeen = 0, dentsSeen = 0, pitShown = false;
  const repairsSeen = [], pitsSeen = [];
  const looseWheelsFrame = (state) => {
    const at = performance.now();
    for (const e of state.log ?? []) {
      if (e.id <= wheelsSeen) continue;
      wheelsSeen = e.id;
      if (e.truck !== 0) continue;
      const back = state.trucks[0]?.back;
      flash(e.axle >= 0 ? t(LOOSE_WHEEL_TEXT.axle) : back !== null && back !== undefined ? t(LOOSE_WHEEL_TEXT.offAuto, Math.ceil(back)) : t(LOOSE_WHEEL_TEXT.off), at, 3);
    }
    for (const d of state.dents ?? []) {
      if (d.id <= dentsSeen) continue;
      dentsSeen = d.id;
      if (!entrants[d.truck]?.remote && drawn[d.truck]) drawn[d.truck].dents(() => crash.contacts(d.truck, [d], (zone, level) => drawn[d.truck].dent(zone, level)));
    }
    state.trucks.forEach((truck, i) => {
      if (pitsSeen[i] !== undefined && truck.pits > pitsSeen[i]) crash.repairOne(i, () => drawn[i]?.repair());
      if (repairsSeen[i] !== undefined && truck.repairs > repairsSeen[i] && i === 0) flash(t(LOOSE_WHEEL_TEXT.back), at, 2);
      repairsSeen[i] = truck.repairs;
      pitsSeen[i] = truck.pits;
    });
    const pit = state.trucks[0]?.pit ?? null;
    if (pit !== null && !pitShown) flash(t(LOOSE_WHEEL_TEXT.pit, Math.ceil(pit)), at, 2);
    pitShown = pit !== null;
  };
  /** When the step in flight was asked for, and whether its silence was reported (the watchdog in `loop`). */
  let tickSentAt = 0, stallReported = false, stallWarned = false;
  // Held until the frames come steadily: `WARM_FRAMES` in a row each shorter than `WARM_FRAME_S`, or `WARM_LIMIT_MS` at most.
  let ready = false, steadyFrames = 0;
  const warmStart = performance.now();
  let drawnCells = drawDistance / TERRAIN_CELL_FT;
  /** The level objects still to be drawn moving, by SIT index: each goes once it is drawn at rest. */
  const movingBoxes = new Map();
  /** Where every moved level object now is, by SIT index, kept for the GOLD overlay after it comes to rest. */
  const boxPoses = new Map();
  /** The draw time of the frame being built, for the GOLD overlay's moving boxes. */
  let drawnAlpha = 1;
  const drawMovedBoxes = (alpha) => {
    if (!movingBoxes.size) return;
    moveObjects(world, [...movingBoxes.values()].map((b) => {
      const { pos, matrix } = interpolateObject(b, alpha, worldFt);
      return { sitIndex: b.sitIndex, matrix: toSceneMatrix(matrix, pos) };
    }));
    for (const [k, b] of movingBoxes) if (b.previousPos === b.pos) movingBoxes.delete(k);
  };
  const movedPositions = new Map();
  window.__openmtm2Race = { audio, scene, camera, renderer, sim, entrants, musicName, host, vr, scenery, tireFx, setPaused, occlusion, get latest() { return latest; } };
  cleanups.push(() => { delete window.__openmtm2Race; });
  // The race stops while an error is shown, as for the pause menu; a network race goes on for the others.
  cleanups.push(onReport(() => { if (!disposed && !net) setPaused(true).catch(() => {}); }));
  // What an error report says of the race (shared/error-report.js): the track, the truck, and where it and the camera are.
  cleanups.push(addDebugInfo("race", () => {
    const me = entrants.find((e) => e.player) ?? entrants[0];
    const truckName = catalogTrucks?.find?.((c) => c.file === me?.file)?.name;
    const now = latest?.poses?.[cameraTarget]?.current ?? latest?.poses?.[0]?.current;
    const view = cameraMode(viewMode);
    const lookDeg = (r) => Math.round((r * 180) / Math.PI);
    // A figure that is not a number (a camera zoom kept as something else) still reports, as it is.
    const fixed = (v, digits) => (Number.isFinite(Number(v)) ? Number(v).toFixed(digits) : String(v));
    return [
      ["Track", `${track.name ?? track.file} (${track.file})`],
      ["Game", build.game ?? track.game ?? "MTM2"],
      ["Race", [gameMode ?? track.raceType, net ? "network" : null, spectator ? "spectator" : null, demo ? "demo" : null, freeRoam ? "free roam" : null].filter(Boolean).join(", ")],
      ["Truck", me ? `${truckName ?? me.name ?? "?"} (${me.file})` : null],
      ["Physics", physicsSetting],
      ["Weather", `${weatherName(weatherScene.weather)} (${weatherScene.weather})`],
      ["Truck pos", feet(now?.pos)],
      ["Truck speed", now ? `${Math.round((now.speed ?? 0) * 0.6818)} mph` : null],
      ["Camera", `${view?.name ?? viewMode} (${viewMode})${flyer?.enabled ? ", free camera" : ""}, look yaw ${lookDeg(mouseLook.yaw)} pitch ${lookDeg(mouseLook.pitch)} deg, zoom ${fixed(mouseLook.zoom(viewMode), 2)}`],
      ["Camera pos", feet([camera.position.x, camera.position.y, -camera.position.z])],
      ["Under water", listenerUnderwater ? `yes (water at ${fixed(waterLevelNow, 1)} ft)` : waterLevelNow !== null ? `no (water at ${fixed(waterLevelNow, 1)} ft)` : "no"],
      ["Clock", latest?.race ? formatRaceTime(latest.race.clock ?? 0) : latest?.time !== undefined ? `${fixed(latest.time, 1)} s` : "not started"],
      ["State", [paused ? "paused" : "running", finishing ? "finishing" : null, replaying ? "replaying" : null, host.presenting ? "headset" : null].filter(Boolean).join(", ")],
      ["Draw distance", `${drawnCells} cells`],
    ];
  }));
  // Hidden tabs lose animation frames. Keep the network and physics moving without drawing.
  // Include the first tick back, even if the last hidden request was still busy.
  let backgroundPending = false;
  if (net) {
    let timer;
    const backgroundTick = () => {
      backgroundPending = true;
      tickRace(performance.now());
    };
    const visibility = () => {
      clearInterval(timer);
      if (document.hidden) timer = setInterval(backgroundTick, 50);
      backgroundTick();
    };
    document.addEventListener("visibilitychange", visibility);
    if (document.hidden) visibility();
    cleanups.push(() => {
      document.removeEventListener("visibilitychange", visibility);
      clearInterval(timer);
    });
  }
  function tickRace(now) {
    if (ready && !busy && !paused && !raceHeld && !finishing) {
      busy = true;
      const background = backgroundPending;
      backgroundPending = false;
      const sentAt = tickSentAt = performance.now();
      stallWarned = false;
      sim.call("tick", { tMs: now, background, input: net && document.hidden ? {} : sampleInput(), net: netRace?.commands() })
        .then((r) => {
          r.tMs = now;
          latest = r;
          if (timeAttack && r.race?.trucks?.[0]) timeAttackFrame(r);
          if (net?.penalties && r.race?.penalties) sendPenalties(r.race.penalties.totals);
          wheelsNow = r.wheels ?? null;
          if (r.wheels) looseWheelsFrame(r.wheels);
          const felt = r.poses?.[0]?.sound, padInfo = pad.rumbleInfo();
          const off = felt ? rumbleOff(padInfo) : "no truck to feel";
          if (!off) {
            const at = performance.now(), since = rumbleAt ? Math.min(0.25, (at - rumbleAt) / 1000) : 0;
            rumbleAt = at;
            const strength = (context.settings.padRumbleStrength ?? 70) / 100;
            const motors = rumble.update({
              impact: felt.impact, collide: felt.collide, bottoming: felt.bottoming, hitSpeed: felt.hit?.force ?? 0,
              tires: felt.tires, vx: felt.vx, vz: felt.forward, rpm: felt.rpm,
            }, since, strength, context.settings.padRumbleLevel ?? 3);
            pad.rumble(motors.strong, motors.weak);
            rumbleReadout.show({ on: true, info: padInfo, strength, report: motors });
          } else if (rumbleAt) stopRumble(off);
          else rumbleReadout.show({ on: false, reason: off, info: padInfo });
          if (netRace && !disposed) netTick(r, now);
          if (fpsCounter.visible) fpsCounter.noteSim(performance.now(), r.steps ?? 0, performance.now() - sentAt);
          if ((r.race || freeRoam) && r.time !== undefined) recorder.update(r.time, r.poses.map((p) => p.current), r.boxes ?? [], (i) => crash.code(i), r.crush ?? null, r.race?.penalties?.totals ?? null, r.parts?.trucks ?? null);
          // 4x4 Evolution trees a truck touches lean away from it (game/falling-trees.js).
          for (const f of r.fallen ?? []) {
            let lean = falls.find((l) => l.id === f.id && !l.done);
            if (!lean) {
              const object = treeObjects.get(f.id);
              if (!object) continue;
              // Drawn by itself while it leans (render/track-scene.js `addFallingTree`), its place in the forest left empty.
              const drawnLean = setForestTree(world, f.id, null) ? addFallingTree(world, object.model, [f.pos[0], -f.pos[2]]) : null;
              lean = { ...createLean(f.id, object.matrix, f.pos), drawn: drawnLean };
              falls.push(lean);
            }
            touchLean(lean, f.dir, f.half);
          }
          // A 4x4 Evolution 2 track script's Message() (worker/sim-worker.js), in the caption.
          // Or an imported mutator that failed: a message and its arguments.
          for (const text of r.messages ?? []) flash(Array.isArray(text) ? t(...text) : text, now, 4);
          if (r.boxes?.length) {
            for (const b of r.boxes) movedPositions.set(b.sitIndex, b.pos);
          }
          // Drawn with the trucks, between the last two steps (`drawMovedBoxes`); one these steps left still stands where it is.
          if (r.steps > 0) {
            for (const b of boxPoses.values()) { b.previousPos = b.pos; b.previousMatrix = b.matrix; }
          }
          for (const b of r.boxes ?? []) { movingBoxes.set(b.sitIndex, b); boxPoses.set(b.sitIndex, b); }
          // The race goes on after the player finishes: the RaceCam follows, and the results wait for the others (game/race-end.js).
          if (r.race) {
            // Out of the race in a mode whose players watch on (Combat): the race is watched from here on.
            if (!watching && !demo && extension?.watchWhenOut && extensionTruckOut(r.race.extension, 0)) startWatching();
            const end = raceEnd.update(r.race);
            if (demo) {
              // The RaceCam moves on to the next truck every few seconds; when the race is over the demo starts again.
              cameraTarget = Math.floor(r.time / DEMO_CAMERA_S) % r.race.trucks.length;
              if (end.done && !leaveDemo.done) { leaveDemo.done = true; import("../../app/flow.js").then(({ goDemo }) => goDemo(context, { avoid: trackKey(track), replace: true })); }
            } else {
              if (!watching) cameraTarget = cameraAfterEnd(cameraTarget, end, endTarget);
              endTarget = end.target;
              if (end.justFinished) viewMode = 4;
              // A network race waits for the other humans to finish (game/race-end.js): said once.
              if (end.waitingForHumans && !humansWaitShown && end.playerFinished) {
                humansWaitShown = true;
                flash(t("Waiting for the other players to finish."), performance.now(), 4);
              }
              // A watched race stays on screen when it is over, to be looked round as long as the spectator likes: the
              // pause menu's Results goes on to them. Not in a network race: a player knocked out (Combat) and watching
              // goes on to the results with the others, who wait for this machine's times (the results barrier).
              if (end.done && !finishing && watching && !net) watchedOver();
              else if (end.done && !finishing) finish();
            }
          }
        })
        .catch((err) => { if (!disposed) { showMessage(err.message); reportError(err, { where: "simulation step" }); } })
        .finally(() => { busy = false; });
    }
  }

  /** One frame, from the window or from the headset (the host's loop): `now` as performance.now(). */
  const loop = (_dt, now) => {
    // The frame rate limit is the host's (render/xr/xr-host.js): a frame that comes too soon never reaches this.
    const dt = Math.min(0.1, Math.max(0, (now - drawnAt) / 1000));
    // The race is drawn as it was at the frame before (game/draw-time.js): where the last answer asked for was, or past it.
    const drawMs = drawnAt;
    drawnAt = now;
    // The FPS counter follows the Options at once (Save in the pause menu's dialog).
    if (fpsCounter.visible !== !!context.settings.fpsCounter) fpsCounter.setVisible(!!context.settings.fpsCounter);
    // A limited frame on the refreshes either side of the limit's interval counts as the interval (render/frame-limit.js).
    fpsCounter.update(countedFrameMs(dt * 1000, limitIntervalMs(context.settings), host.refreshMs) / 1000);
    syncVrHud();
    drawZoom(now);
    // A network race steps on under an instant replay (the simulation and the network), drawing nothing.
    if (replaying && !net) return;
    // The draw distance follows the Options at once (Save in the pause menu's dialog).
    const cells = Math.max(16, Math.min(256, context.settings.drawCells ?? 128));
    if (cells !== drawnCells) {
      drawnCells = cells;
      const farFt = cells * TERRAIN_CELL_FT;
      camera.far = mirrorCamera.far = farFt;
      camera.updateProjectionMatrix();
      mirrorCamera.updateProjectionMatrix();
      weatherScene.setDrawDistance(farFt);
      const dome = world.getObjectByName("sky");
      if (dome?.userData.radius) dome.scale.setScalar(Math.min(6000, farFt * 0.95) / dome.userData.radius);
    }
    actOnHands(vr.drive());
    if (!ready) {
      steadyFrames = dt > 0 && dt < WARM_FRAME_S ? steadyFrames + 1 : 0;
      if ((poolsWarmed && steadyFrames >= WARM_FRAMES) || now - warmStart > WARM_LIMIT_MS) {
        ready = true;
        loading.hidden = true;
      }
    }
    // The watchdog: a step the simulation has not answered in 10 s (it is stuck, or gone without a word) would leave the
    // trucks frozen with nothing said. A hidden page's worker may be held back, so only while the page is seen.
    if (busy && !stallWarned && now - tickSentAt > STALL_WARN_MS && document.visibilityState === "visible") {
      stallWarned = true;
      console.warn(`OpenMTM2: the simulation has not answered a step for ${Math.round((now - tickSentAt) / 1000)} s`);
    }
    if (busy && !stallReported && now - tickSentAt > STALL_MS && document.visibilityState === "visible") {
      stallReported = true;
      reportError(Object.assign(new Error(`The simulation has not answered a step for ${Math.round((now - tickSentAt) / 1000)} s`), { kind: "stalled" }), { where: "simulation step", fatal: !net });
    }
    tickRace(now);
    if (replaying) return;
    if (latest) {
      // An answer that came late is carried on to the frame's time, so the trucks never stand still for a frame and then
      // jump two (game/draw-time.js). Not while the simulation is held: then the race stands where it was.
      const alpha = ready && !paused && !raceHeld && !finishing ? drawAlpha(latest.alpha, latest.tMs, latest.step, drawMs) : latest.alpha;
      drawnAlpha = alpha;
      drawAheadS = (alpha - latest.alpha) * (latest.step ?? 0);
      drawMovedBoxes(alpha);
      const shown = latest.poses.map((p, i) => seated(interpolatePose(p.previous, p.current, alpha, worldFt), i));
      // The world is a torus (MONSTER_EXE_ANALYSIS.md "The wrapping world"): every truck is drawn, heard and labelled
      // at the copy nearest the one the camera is on, as the game draws each at the copy nearest the view.
      // The picture's own space runs on without a seam: the watched truck is drawn at the copy nearest where it was drawn
      // last, so it, the camera and the marks it leaves never jump a world when the simulation wraps it. The world is
      // then placed around the camera (render/track-scene.js `placeBlocks`).
      const watchedPose = shown[cameraTarget] ?? shown[0];
      // The free camera (spectator mode) flies where it likes: the trucks are drawn at the copy nearest it, or they would
      // stay behind on the world it left.
      const flown = flyer?.enabled ? [camera.position.x, camera.position.y, -camera.position.z] : null;
      watchedPose.pos = drawAnchor = nearestCopy(watchedPose.pos, flown ?? drawAnchor ?? watchedPose.pos, worldFt);
      for (const p of shown) {
        if (p !== watchedPose) p.pos = nearestCopy(p.pos, watchedPose.pos, worldFt);
        if (p.heli?.pos) p.heli.pos = nearestCopy(p.heli.pos, watchedPose.pos, worldFt);
      }
      shownPoses = shown;
      const ghostTime = drawnTime(latest.time ?? 0, alpha, latest.step ?? 1 / 60);
      const humanDriver = entrants[0]?.name ?? "";
      const liveGhostPoses = liveGhosts.map((g) => {
        const frame = ghostFrame(g, ghostTime, { reference: watchedPose.pos, worldFt });
        if (!frame) { g.object.object.visible = false; return null; }
        const pose = seat ? conformPose(frame, seat, g.hubs, g.radius, plainWeather(weatherScene.weather) === 5 ? build.waterLevelFt ?? null : null) : frame;
        g.object.update(pose, null, { dt: (paused || raceHeld) ? 0 : dt });
        g.object.object.visible = true;
        return { ghost: g, pose };
      });
      tireFx.update({
        dt: (paused || raceHeld) ? 0 : dt, listener: [camera.position.x, camera.position.y, -camera.position.z], flags: effectFlags(),
        noDust: plainWeather(weatherScene.weather) === 4 || plainWeather(weatherScene.weather) === 5,
        // With the light as the weather has it, dust is as dim as the ground it rose from.
        light: scenery.lightRig ? Math.min(1, weatherScene.lightLevel() * 1.15) : 1,
        // For "Rich particles": what each wheel stands on follows the weather and the snow, and what is thrown takes the scene's lights.
        weather: weatherScene.weather, camera, lights: { sun, ambient: ambientLight, hemisphere: scenery.lightRig?.hemisphere ?? null },
        snowDown: scenery.groundSurface?.snowDown ?? 0, viewHeight: host.presenting ? HEADSET_VIEW_HEIGHT : canvas.height, lite: host.presenting,
        trucks: shown.map((p, i) => ({
          object: drawn[i], pose: p, surface: latest.poses[i].sound ? { family: surfaceFamily(latest.poses[i].sound.surface), type: latest.poses[i].sound.surface } : null,
          // What the simulation says of each tire (its grip, the force through it, how fast it turns), for sliding and spinning.
          tires: latest.poses[i].sound?.tires ?? null, radius: seats[i].radius, wheels: seats[i].wheels, tread: seats[i].tread,
        })),
      });
      evoLife?.update((paused || raceHeld) ? 0 : dt, camera, shown.map((p) => p.pos));
      evoParticles?.update({
        dt: (paused || raceHeld) ? 0 : dt, camera,
        trucks: shown.map((p, i) => ({ object: drawn[i], pose: p, tires: latest.poses[i].sound?.tires ?? null, radius: seats[i].radius })),
      });
      mtm1Particles?.update({
        dt: (paused || raceHeld) ? 0 : dt, camera, pixelSize: Math.max(1, Math.round((host.presenting ? HEADSET_VIEW_HEIGHT : canvas.height) / 480)),
        trucks: shown.map((p, i) => ({ object: drawn[i], pose: p, tires: latest.poses[i].sound?.tires ?? null, radius: seats[i].radius })),
      });
      contactShade?.update(shown, scenery.lightRig?.rig?.shadow ?? 1, plainWeather(weatherScene.weather) === 5 ? build.waterLevelFt ?? null : null);
      helicopters?.update(shown.map((p) => p.heli ?? null), (paused || raceHeld) ? 0 : dt);
      lampClockMs += (paused || raceHeld) ? 0 : dt * 1000;
      const night = !!weatherLook(weatherScene.weather)?.headlights;
      trackLights?.update(camera, night, nightScene(weatherScene.weather));
      const lampWeather = weatherScene.weather;
      startLamps?.update(camera, { daylight: weatherLook(lampWeather)?.light ?? 1, share: nightScene(lampWeather) });
      // Wet and dirty trucks: each truck's grime on by what its tires stood on and the weather (not while the race is
      // held), its body splashed above the tops of its tires.
      if (grime) {
        latest.poses.forEach((p, i) => {
          const sound = p.sound;
          if (!drawn[i] || !grime[i]) return;
          if (sound?.tires && !paused && !raceHeld) {
            grime[i] = grimeStep(grime[i], {
              weather: weatherScene.weather, inWater: !!sound.inWater, speedFtS: sound.speed ?? 0,
              tires: tireKinds(sound.tires.map((t) => [t.onGround, t.surface])),
            }, dt);
          }
          drawn[i].setGrime(grime[i], (seats[i]?.radius ?? 3) + 0.3);
        });
      }
      // Destructible trucks: the parts gone or hanging, and the ground's light without the lamps that went with them.
      latest.parts?.trucks.forEach((state, i) => {
        if (!state || !drawn[i]?.setParts(state)) return;
        const gone = drawn[i].lampsGone(), { lights = [] } = build.truckModels[entrants[i].file];
        const left = scaledLights(lights.filter((_, n) => !gone.includes(n)));
        pools[i] = headlightPool(left);
        roofPools[i] = roofPool(left);
        beacons[i] = beaconLamps(build.truckModels[entrants[i].file]).filter((b) => !gone.includes(b.lamp));
      });
      shown.forEach((p, i) => drawn[i].update(p, camera, {
        dt: (paused || raceHeld) ? 0 : dt,
        lamps: lamps[i], clockMs: lampClockMs, night, cockpit: i === 0 && viewMode === 0,
        // For the port's own lamps: what there is in the air to show a beam, and how light the day is.
        air: beamAir(lampWeather) * beamContrast(weatherLook(lampWeather)?.light ?? 1), daylight: weatherLook(lampWeather)?.light ?? 1,
      }));
      const heardAt = [camera.position.x, camera.position.y, -camera.position.z];
      if (!latest.damageHandled) {
        latest.damageHandled = true;
        if (latest.hud) mutatorHud.draw(latest.hud);
        if (latest.effects) {
          engineVolumes = latest.effects.map((e) => e?.engine ?? 1);
          if (!finishing) extensionAudio.take(latest.effects, shown.map((p) => p.pos), heardAt);
          latest.effects.forEach((e, i) => {
            const { matrix: m } = latest.poses[i].current, { pos } = shown[i];
            const turned = (x, y, z) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
            for (let k = 0; k < (e?.puffs.length ?? 0); k += 15) {
              const p = e.puffs.slice(k, k + 15), at = turned(p[0], p[1], p[2]);
              tireFx.puff([pos[0] + at[0], pos[1] + at[1], pos[2] + at[2]], turned(p[3], p[4], p[5]), p.slice(6));
            }
          });
        }
        latest.poses.forEach((p, i) => {
          // A remote truck's damage is its owner's (packet 0x20); its contacts here only make sparks.
          // A frame's dents together: the body is smoothed once, not once a dent (render/truck-object.js `dents`).
          if (!entrants[i].remote) drawn[i].dents(() => crash.contacts(i, p.damage, (zone, level) => drawn[i].dent(zone, level)));
          if (p.touch) tireFx.touch(i, p.touch.pos, p.touch.steps, p.touch.force, p.current.speed ?? 0, effectFlags(), p.touch.hull !== false);
          for (const d of p.damage ?? []) tireFx.hit(i, drawn[i], d.zone, d.steps, d.force, p.current.speed ?? 0, effectFlags());
        });
      }
      const listener = heardAt;
      extensionAudio.follow(shown.map((p) => p.pos));
      const raceNow = latest.race;
      const clock = raceNow ? (raceNow.started ? 3 + raceNow.clock : 3 - raceNow.countdown) : null;
      if (!finishing) truckAudio.update(dt, latest.poses.map((p, i) => ({ ...p, current: shown[i] === undefined ? p.current : { ...p.current, pos: shown[i].pos } })), listener, clock, entrants.map((_, i) => crash.damaged(i)), { listenerUnder: listenerUnderwater, engines: engineVolumes });
      // The level's own sounds are placed in the simulation's world. The rain drums on the cab's roof in the cockpit under open sky.
      const heard = inWorld(listener);
      worldAudio.setListener({ underwater: listenerUnderwater, cockpit: viewMode === 0, covered: coveredAt(build.cover, heard[0], heard[1], heard[2]) });
      if (!finishing) worldAudio.update(dt, heard, movedPositions);
      {
        const now = performance.now() / 1000;
        if (raceNow && !paused && !raceHeld && !finishing) {
          const triggers = watcher.update({
            now, race: raceNow, watched: cameraTarget, blimp: viewMode === 3, weather: weatherId, lamps,
            checkpoints: build.sim.checkpoints?.length ?? 0,
            trucks: latest.poses.map((p, i) => ({ pos: shown[i].pos, up: p.current.matrix[4], forwardY: p.current.matrix[5], sound: p.sound })),
          });
          if (commentaryOn) commentaryFrame(triggers, dt);
        }
      }
      camera.getWorldDirection(forwardVector);
      audio.setListener(camera.position, forwardVector, camera.up);
      nameTags.setTransparency(context.settings.nameTransparency);
      const baseLabels = truckLabels(latest.race?.extension);
      const labels = [...baseLabels, ...liveGhostPoses.map((g) => (g ? nameLabel(namesMode, ghostEntrant(g.ghost, humanDriver), truckName) : null))];
      const tagPositions = [...shown.map((p) => p.pos), ...liveGhostPoses.map((g) => (g ? g.pose.pos : null))];
      const tagHidden = [...entrants.map((_, i) => i === 0 && viewMode === 0), ...liveGhosts.map(() => false)];
      const tagMarks = [...extensionMarks(latest.race?.extension), ...liveGhosts.map(() => null)];
      nameTags.update(camera, viewSize[0], viewSize[1], labels, tagPositions, tagHidden, tagMarks);
      // The beacons' light, by the same clock as their lamps (game/truck-lights.js `beaconPools`), with "Truck lamps".
      const beaconLights = richLamps ? nearestBeaconPools(shown.flatMap((p, i) => (beacons[i]?.length
        ? beaconPools(p, scaledLights(build.truckModels[entrants[i].file].lights ?? []), beacons[i], { lamps: lamps[i], night }, drawn[i].lampKnocks(), weatherLook(lampWeather)?.light ?? 1, lampClockMs, POOL_STRENGTH)
        : [])), [camera.position.x, camera.position.y, -camera.position.z]) : [];
      // The rear lamps' light on the road (`rearPools`), as the lamps themselves are lit.
      const rearLights = richLamps ? nearestBeaconPools(shown.flatMap((p, i) => rearPools(p, scaledLights(build.truckModels[entrants[i].file].lights ?? []),
        { lamps: lamps[i], braking: (p.brakeRear ?? 0) > BRAKE_ON, reverse: p.gear === 2, night }, drawn[i].lampKnocks(), weatherLook(lampWeather)?.light ?? 1, lampClockMs, drawn[i].lampsGone())), [camera.position.x, camera.position.y, -camera.position.z], REAR_POOL.slots) : [];
      weatherScene.update(dt, shown.map((p, i) => ({ x: p.pos[0], y: p.pos[1], z: p.pos[2], heading: p.euler[2], lit: poolLit(lamps[i], pools[i]), pool: pools[i], roof: roofPools[i], roofLit: lamps[i] === 2, matrix: p.matrix, cabin: i === cameraTarget && !!seatCockpit3d() })),
        { floorFt: eyeWaterNow, viewHeight: host.presenting ? HEADSET_VIEW_HEIGHT : canvas.height, lite: host.presenting, beacons: beaconLights, rear: rearLights });
      // In a headset the seat follows the player's truck and the flat camera takes the head's place. The
      // RaceCam's truck (cameraTarget, another one once the player has finished) is the flat camera's only:
      // the cab and the seat's settings are the player's truck's, and a headset is never moved without warning.
      stepFov(dt);
      if (host.presenting) vr.place(shown[0], dt, camera);
      else if (flyer?.enabled) {
        flyer.step(paused ? 0 : dt);
        if (flyer.apply(camera, flyTarget)) camera.updateProjectionMatrix();
      } else placeCamera(shown[cameraTarget] ?? shown[0], dt);
      if (!host.presenting) placeSplit(shown, dt);
      // The console's `helipath`: the drop or the route, at the copies nearest the player's truck, drawn from where it is.
      const preview = latest.heliPreview;
      const nearPlayer = (p) => nearestCopy(p, shown[0].pos, worldFt);
      heliPath.update(preview?.drop ? [shown[0].pos, nearPlayer(preview.drop)] : preview?.path ? preview.path.map(nearPlayer) : null, camera, canvas.height);
      // The truck the cockpit view sits in is not drawn from inside it (the player's own, or the one the camera is on).
      const inside = viewMode === 0 && !host.presenting && !flyer?.enabled ? cameraTarget : -1;
      drawn.forEach((d, i) => { d.object.visible = i !== inside; });
      const mine = latest.poses[0].current;
      // The gauges and the cockpit are those of the truck the camera is on.
      const watchedState = latest.poses[cameraTarget]?.current ?? mine;
      // The Drive Mode key's answer (worker/sim-worker.js): the transfer case as it now is.
      if (mine.transfer !== null && mine.transfer !== undefined && mine.transfer !== shownTransfer) {
        if (shownTransfer !== null) flash(DRIVE_MODES[mine.transfer] ?? "", now, 2);
        shownTransfer = mine.transfer;
      }
      // The indicator: an Evo vehicle's transfer case, shown all along (not in a headset, nor with the camera flown free).
      const driveShown = playerEvo && shownTransfer !== null && !host.presenting && !flyer?.enabled;
      driveHud.element.hidden = !driveShown;
      if (driveShown) {
        driveHud.set([DRIVE_MODES[shownTransfer] ?? ""]);
        // Centred on a whole device pixel, so the font's pixels stay sharp.
        const ratio = window.devicePixelRatio || 1, panel = driveHud.element;
        panel.style.left = `${Math.round((view.clientWidth * ratio - (panel.width || panel.offsetWidth * ratio)) / 2) / ratio}px`;
      }
      const gaugesShown = viewMode === 0 ? dashMode() === 1 : context.settings.dashboard !== false;
      gauges.setVisible(gaugesShown);
      if (evoEngine) {
        stepEvoEngine(engineState, evoEngine, mine, paused ? 0 : dt);
        const engineShown = context.settings.evoEngineCounters !== false && gaugesShown && !host.presenting && !flyer?.enabled;
        for (const panel of engineHuds) panel.element.hidden = !engineShown;
        if (engineShown) {
          const f = evoEngineFigures(engineState, context.settings.units);
          engineHuds[0].set([[t("Oil"), f.oil], [t("Fuel"), f.fuel]]);
          engineHuds[1].set([[t("Water"), f.water], [t("Boost"), f.boost]]);
          // Side by side in the middle, their feet on the drive mode's top (436 of 480), on whole device pixels.
          const ratio = window.devicePixelRatio || 1, middle = Math.round((view.clientWidth * ratio) / 2), foot = Math.round((436 * view.clientHeight * ratio) / 480);
          const gap = Math.round((ENGINE_BOARD_GAP * view.clientHeight * ratio) / 480 / 2);
          engineHuds.forEach(({ element }, i) => {
            const w = element.width || element.offsetWidth * ratio, h = element.height || element.offsetHeight * ratio;
            element.style.left = `${(i ? middle + gap : middle - gap - w) / ratio}px`;
            element.style.top = `${(foot - h) / ratio}px`;
          });
        }
      }
      gauges.set(watchedState);
      const shownCockpit3d = seatCockpit3d() ?? null;
      for (const c of cockpits3d.values()) c?.setVisible(c === shownCockpit3d);
      // The gauges and needles lit with the watched truck's headlights (OpenMetalCrush PR #6, race_looks.rs `instruments_on`).
      shownCockpit3d?.update({ ...watchedState, instrumentsOn: !!lamps[cameraTarget] });
      if (cockpit) {
        cockpit.setDashboard({
          visible: cockpit2dShown(), speed: watchedState.speed, rpm: watchedState.rpm, gear: watchedState.gear, steer: watchedState.steer,
          look: panelTurn(), mirror: mirrorShown(),
        });
        const next = build.sim.checkpoints[latest.race?.trucks[0].checkpoint ?? 0];
        // An extension may point the finder at something else (Tag's It, the ball) or hide it.
        const modeTarget = latest.race?.extension ? extensionFinderTarget(latest.race.extension, 0, shown.map((p) => inWorld(p.pos))) : undefined;
        const target = modeTarget !== undefined ? modeTarget : (!gameMode || keepsRace) && next ? next.gate.position : null;
        cockpit.setFinder({
          // No finder over the free camera (OpenMetalCrush; user 2026-12-18).
          visible: context.settings.finder !== false && !!target && !summit && !freeRoam && !flyer?.enabled,
          angle: target ? finderAngle(inWorld(shown[0].pos), shown[0].euler[2], target) : 90,
          number: modeTarget !== undefined ? "" : (latest.race?.trucks[0].checkpoint ?? 0) + 1,
        });
      }
      /** The course's checkpoints and the watched truck's next one for the map (Advanced, OMTM2: Checkpoints on the map), or null. */
      const mapCheckpoints = (focus, modeState) => {
        if (context.settings.mapCheckpoint === false || summit || freeRoam || (gameMode && !keepsRace)) return null;
        if (modeState && extensionFinderTarget(modeState, focus, []) === null) return null;
        const rt = latest.race?.trucks[focus];
        // Over the free camera no truck's next checkpoint is marked: every one is drawn blue (OpenMetalCrush; user 2026-12-18).
        return { gates: mapGates, current: rt && !rt.finished && !flyer?.enabled ? (rt.checkpoint ?? 0) : -1 };
      };
      if (minimap.visible) {
        const focus = watching ? cameraTarget : 0;
        const modeState = latest.race?.extension ?? null;
        const mapMarks = extensionMapMarks(modeState, entrants.length);
        minimap.setLineScale(context.settings.mapLineWidth);
        minimap.setTransparency(context.settings.mapTransparency);
        minimap.setNameTransparency(context.settings.nameTransparency);
        const mapTrucks = [
          ...shown.map((p, i) => ({ pos: inWorld(p.pos), heading: p.euler[2], place: latest.race?.trucks[i] ? latest.race.trucks[i].place : i + 1, truck: entrants[i] ? truckName(entrants[i].file) : "", driver: entrants[i]?.name ?? "", ...(mapMarks[i] ?? {}) })),
          ...liveGhostPoses.filter(Boolean).map(({ ghost, pose }) => {
            const entry = ghostMapEntry(ghost, pose, humanDriver);
            return { pos: inWorld(pose.pos), heading: pose.euler[2], place: null, truck: entry.truck, driver: entry.driver };
          }),
        ];
        minimap.set(mapTrucks, dt,
          { focus, player: spectator ? -1 : 0, state: latest.race?.summit?.states?.[focus] ?? 0, points: extensionMapPoints(modeState), checkpoints: mapCheckpoints(focus, modeState) });
      }
      if (latest.race && !finishing) showRace(latest.race, now);
      // Free roam has only the clock.
      else if (freeRoam && !latest.race) setHud([[t("Clock:"), formatRaceTime(latest.time ?? 0)]]);
    } else if (host.presenting) vr.place(startPose, dt, camera);
    // After the camera is placed: the arrow faces it, and a wall in front of it hides it.
    if (crushedCars && shownPoses) {
      const thrown = crushedCars.frame({
        dt: (paused || raceHeld) ? 0 : dt, shares: latest?.crush ?? null,
        trucks: shownPoses.map((p, i) => (p && drawn[i] ? { hubs: p.tires.map((_, k) => drawn[i].tireHub(k)), radius: seats[i].radius, width: STOCK_TIRE.widthFt * seats[i].tread, points: crushedCars.points ? hullPointsOf(drawn[i]) : null } : null)),
        near: (pos) => nearestCopy(pos, shownPoses[cameraTarget]?.pos ?? pos, worldFt), floorAt: tireFloor,
      }, weatherScene.lightLevel());
      for (const s of thrown.sparks) tireFx.touch(s.truck, s.pos, s.steps, s.force, s.speed, effectFlags(), true);
      for (const s of thrown.sounds) worldAudio.crunch(s, { sourceUnder: soundUnder(s.pos), echo: echoOf(s.pos) });
    }
    looseParts?.update(latest?.parts?.loose ?? [], drawn, (pos) => nearestCopy(pos, shownPoses?.[cameraTarget]?.pos ?? pos, worldFt));
    if (extensionDress || looseWheels) {
      const extensionNow = latest?.race?.extension;
      const itIndex = extensionMarkerTarget(extensionNow);
      const itPose = itIndex >= 0 ? shownPoses?.[itIndex] : null;
      // From inside that truck's cab the roof does not hide an arrow above it (its inside faces are not drawn).
      const inCab = host.presenting ? vr.view?.id === "cab" : viewMode === 0;
      const insideIt = inCab && itIndex === (host.presenting ? 0 : cameraTarget);
      extensionScene.updateMarker(itPose && !insideIt ? itPose.pos : null, camera, now / 1000);
      // What the mode draws as the race runs (Combat's loose wheels, debris, smoke and the sparks of a bare axle).
      extensionScene.update?.({
        state: extensionNow ?? null, wheels: latest?.wheels ?? null, poses: shownPoses, drawn, dt: (paused || raceHeld) ? 0 : dt, camera, effects: tireFx, flags: effectFlags(),
        near: (pos) => nearestCopy(pos, shownPoses?.[cameraTarget]?.pos ?? pos, worldFt), floorAt: (x, z, y) => tireFloor(x, z, y), truckScale,
      });
    }
    vr.update({ state: latest?.poses[0].current ?? startPose, timing: !!latest?.race, message: caption.active, light: weatherScene.lightLevel() });
    host.menu.update(now);
    if (!paused) caption.update(dt);
    // The water bobs a quarter foot every eight seconds (frozen in Snow), and under it the world is fogged to 320 ft with no sky.
    if (blimp && !paused && !raceHeld) {
      blimp.update(dt);
      // The blimp flies in the simulation's world: drawn at the copy nearest the camera.
      const blimpAt = nearestCopy(blimp.state.pos, [camera.position.x, 0, -camera.position.z], worldFt);
      blimpObject.position.set(blimpAt[0], blimpAt[1], -blimpAt[2]);
      blimpObject.rotation.y = -blimp.state.heading;
      blimpObject.visible = viewMode !== 3;
      blimpHum?.then((v) => v?.setPosition(blimp.state.pos));
    }
    waterClock += dt;
    const water = waters[0];
    // Under CP4's physics the water steps with the simulation's tide (CP4_ENGINE_UPDATES.md 7.4); else it bobs by time.
    const tideFt = latest?.race?.tideFt;
    const bob = tideFt != null && water ? tideFt - water.userData.levelFt : waterOffsetFt(waterClock, weatherScene.weather);
    for (const plane of waters) plane.position.y = bob;
    waterLevelNow = water ? water.userData.levelFt + bob : null;
    // Over a Community Patch 4 lake the eye's water is the lake's (game/lakes.js); elsewhere the track's, bob and all.
    const eyeWater = waterLevelAt(build.lakes, camera.position.x, -camera.position.z, water ? water.userData.levelFt + water.position.y : null);
    eyeWaterNow = eyeWater;
    const under = isUnderwater(camera.position.y, eyeWater, weatherScene.weather);
    weatherScene.setUnderwater(under);
    // The sound under water (game/sound-model.js): the master level drops, and the trucks and the world are heard muffled.
    listenerUnderwater = under;
    audio.setUnderwater?.(under);
    // How far under the eye is, for the lens: it comes on over the first half foot (docs/VISUALS.md, "Under water").
    scenery.underwater(under && eyeWater !== null ? (eyeWater - camera.position.y) / 0.5 : 0, {
      dt: (paused || raceHeld) ? 0 : dt, levelFt: eyeWater, viewHeight: host.presenting ? HEADSET_VIEW_HEIGHT : canvas.height,
    });
    tireFx.setWater(water ? water.userData.levelFt + water.position.y : null, build.lakes);
    if (latest && shownPoses) {
      waterFx.update(dt, {
        trucks: shownPoses.map((p) => ({ pos: p.pos, yaw: p.euler[2] })),
        camera: [camera.position.x, camera.position.y, -camera.position.z],
        level: water ? water.userData.levelFt + water.position.y : null, weather: weatherScene.weather,
      });
    }
    const sky = skyOf(world);
    // The sky goes with the camera, up as well as across: it is never reached (render/track-scene.js `placeSky`).
    if (sky) { placeSky(sky, camera); sky.visible = weatherScene.skyShown; }
    if (latest?.crush) world.userData.crush = latest.crush;
    // The keyframed models collide where they are drawn: on the session's race clock and CP4's spline (render/track-scene.js).
    world.userData.keyframeClock = Number.isFinite(latest?.keyframeClock) ? latest.keyframeClock + drawAheadS : undefined;
    // After the sky is placed: the port's water shows it.
    // The wheels stir the water and the puddles (render/water-ripples.js).
    // How fast each wheel turns, as the simulation says: its tread beats the water white (game/water.js `wheelStir`).
    if (shownPoses) scenery.stir(shownPoses.map((p, i) => (p && drawn[i] ? { hubs: p.tires.map((_, k) => drawn[i].tireHub(k)), radiusFt: seats[i].radius, spins: latest?.poses[i]?.sound?.tires?.map((tire) => tire.spin) ?? null, hull: hullPointsOf(drawn[i]) } : null)), (paused || raceHeld) ? 0 : dt);
    waterSurface?.update(dt, weatherScene.weather, { sun, light: weatherScene.lightLevel(), sky, fog: scene.fog, background, levelFt: water ? water.userData.levelFt + water.position.y : null });
    lakeSurface?.update(dt, weatherScene.weather);
    // A headset draws everything twice: terrain past the fog's end, which nothing can be seen of, is left out.
    const sight = vr.sight(scene.fog);
    if (falls.length) {
      const moves = [];
      for (const fall of falls) {
        const matrix = stepLean(fall, (paused || raceHeld) ? 0 : dt);
        if (!matrix) continue;
        fall.drawnMatrix = matrix;
        if (!fall.drawn) moves.push({ sitIndex: fall.id, matrix });
        else if (!fall.done) poseFallingTree(fall.drawn, matrix);
        else {
          // Upright again: the tree stands in the forest again, and its own drawing goes.
          setForestTree(world, fall.id, matrix);
          removeFallingTree(world, fall.drawn);
        }
      }
      if (moves.length) moveObjects(world, moves);
      for (let i = falls.length - 1; i >= 0; i--) if (falls[i].done) falls.splice(i, 1);
    }
    // 4x4 Evolution's grass lies down under the trucks (render/evo-grass.js), game feet.
    if (build.grass && context.settings.evoGrass !== false && shownPoses) world.userData.grassPressers = shownPoses.flatMap((p, i) => (p ? [[p.pos[0], p.pos[2], seats[i].presses]] : []));
    updateTrackWorld(world, camera, dt, { viewRange: host.presenting ? sight : undefined, fineRange: host.presenting ? HEADSET_FINE_RANGE_FT : undefined, forestModelFt: evoForestModelFt(context.settings) });
    animateRex((paused || raceHeld) ? 0 : dt);
    if (shadows) {
      shadows.setupMaterials();
      shadows.invalidateIfMoved();
      shadows.update();
    }
    // The 3D cockpit's own sun shadows (render/cockpit-shadows.js), as strong as the track's.
    if (shadows && !host.presenting && cockpit3dShown()) {
      seatCockpit3d().drawShadows(renderer, cabToSun.copy(sun.position).normalize(), scenery.lightRig?.rig?.shadow ?? 1);
    }
    if (flare) {
      // A headset has no frame to draw the flare over: it stands in the scene instead.
      flare.setStereo(host.presenting);
      flare.update(camera, isSunrise(weatherScene.weather) && !build.stadium ? morningTravel : sunTravel, true, celestialFor(weatherScene.weather) === "sun" && context.settings.sunFlare !== false, flareBlocked,
        cockpit3dShown() ? (o, d) => seatCockpit3d().covers(o, d) : null);
    }
    // The lens is the flat screen's (render/lens.js): a headset draws each eye straight to its display.
    truckReflections?.update(camera, weatherScene.weather);
    // The world mirrored in the water, drawn first, without the trucks' reflections (the game draws none in it).
    if (waterMirror && !host.presenting) {
      truckReflections?.setVisible(false);
      waterMirror.render(camera);
      truckReflections?.setVisible(true);
    }
    // GOLD mode's collision boxes follow the simulation's moved boxes, animated objects and leaned trees.
    gold?.syncOverlay();
    if (host.presenting) scenery.draw(host.camera, { plain: true }); else scenery.draw(camera);
    // The frame's draw calls and triangles, every pass of it: three.js counts from nothing at each picture it draws (the
    // scene, a mirror, the passes laid over it), so the last one alone would be read here, a single square with the lens on.
    if (fpsCounter.visible) {
      const info = renderer.info;
      if (!drawTally) {
        drawTally = { calls: 0, triangles: 0 };
        const reset = info.reset.bind(info);
        info.reset = () => { drawTally.calls += info.render.calls; drawTally.triangles += info.render.triangles; reset(); };
        cleanups.push(() => { info.reset = reset; });
      }
      fpsCounter.noteDraw(now, drawTally.calls + info.render.calls, drawTally.triangles + info.render.triangles);
      // What is counted now and not yet set to nothing is taken off the next frame's.
      drawTally.calls = -info.render.calls;
      drawTally.triangles = -info.render.triangles;
    }
    // Once the scene has been drawn with the trucks in it, so every material is as it will be and what waits unseen
    // (the helicopters) is there: the shaders of all of it, and for the headlights' pools shown and hidden, built
    // before a rescue or the Headlights key needs them (render/weather-scene.js `warmPools`).
    if (!poolsWarmed) { poolsWarmed = true; weatherScene.warmPools(() => scenery.compile(camera)); }
    if (!host.presenting) renderMirror();
    // The 3D cockpit's mirror, once its key has switched it on (render/cockpit3d.js `drawMirror`).
    if (cockpit3dShown() && mirrorOn()) seatCockpit3d().drawMirror(renderer, scene, camera, cockpit3dBody, { ...cockpit3dView, drawOver: (c) => scenery.drawOver(c) });
    flare?.render(renderer, camera);
    renderSplit();
    renderChaseMirror();
    gold?.afterRender(dt, build.title ?? track.name);
  };
  // MTM1's TREX code (game/cheats.js): the player's truck drawn as the dinosaur, its four frames looping, until the race ends.
  let rex = null, rexClock = 0;
  const becomeRex = () => {
    if (rex) return null;
    if (!build.rex) return msg("TREX: REX.BIN is not in any mounted archive (it is in Monster Truck Madness 1's GAME.POD).");
    const library = createModelLibrary({ [build.rex.model.name]: build.rex.model }, build.rex.textures, look);
    const group = new THREE.Group(), meshes = [];
    for (const { geometry, material } of library.get(build.rex.model.name) ?? []) { const mesh = new THREE.Mesh(geometry, material); group.add(mesh); meshes.push(mesh); }
    // The game sets the tires 24 ft under the truck's origin: here the wheels stay and the dinosaur stands that high over their hubs.
    const hubs = build.truckModels[entrants[0].file].anchors;
    group.position.y = TREX.tireDropFt + hubs.reduce((sum, hub) => sum + hub[1], 0) / hubs.length;
    drawn[0].setStandIn(group);
    rex = { meshes, frames: build.rex.model.keyframes?.length ?? 0, seconds: build.rex.model.frameSeconds || 1 };
    return "TREX";
  };
  const animateRex = (dt) => {
    if (!rex || rex.frames < 2) return;
    rexClock += dt;
    const weights = keyframeWeights(rexClock, rex.frames, rex.seconds);
    for (const mesh of rex.meshes) if (mesh.morphTargetInfluences) for (let f = 1; f < rex.frames; f++) mesh.morphTargetInfluences[f - 1] = weights[f];
  };
  host.start(scene, loop);
  showVrMenu();
  if (!net) gold = createGoldMode({
    window, sim, scene, renderer, canvas, view, build, font: hudFont, scale, t, track, setWeather, audio, trex: becomeRex,
    zoomText: fovText,
    getWeather: () => weatherNow,
    flash: (text) => flash(text, performance.now()),
    zCameras,
    physicsLine: () => zPhysicsLine(latest?.poses[0]?.sound, physics),
    // The poses the GOLD collision-box overlay follows: every moved level box, at this frame's draw time.
    boxState: () => ({
      boxes: boxPoses, alpha: drawnAlpha, worldFt,
      cameraFt: [camera.position.x, camera.position.y, -camera.position.z],
      falls: falls.map((fall) => ({ id: fall.id, matrix: fall.drawnMatrix ?? fall.matrix })),
    }),
    // Ctrl+L (Z mode): another track by its SIT's name, with the same trucks and settings.
    loadSit: async () => {
      const name = await showPrompt(t, t("Load a track by its .SIT name:"), trackKey(track));
      if (!name) return;
      const said = await loadTrackByName(name);
      if (said) flash(said, performance.now());
    },
  });
  cleanups.push(() => gold?.dispose());

  /** Another track by its SIT's name (or its title), with the same trucks and settings. Returns what went wrong, or null. */
  async function loadTrackByName(name) {
    const wanted = name.trim().toUpperCase().replace(/\.SI[T23]$/, "");
    const catalog = await context.assets.call("catalog").catch(() => ({ tracks: [] }));
    const stem = (item) => trackKey(item).toUpperCase().replace(/\.SI[T23]$/, "");
    const next = trackByKey(catalog.tracks, name.trim()) ?? catalog.tracks.find((item) => stem(item) === wanted) ?? catalog.tracks.find((item) => item.name.toUpperCase() === wanted)
      ?? catalog.tracks.find((item) => item.name.toUpperCase().includes(wanted));
    if (!next) return t("No track named <<1>>.", wanted);
    context.router.go("race", { ...params, track: next, mode: next.raceType, laps: next.defaultLaps, freeRoam: !!params.freeRoam || !!next.freeRoamOnly }, { replace: true });
    return null;
  }

  // The console (ui/console.js, the backquote key). What changes who races or where starts the race again with it.
  if (!demo) {
    const restart = (changes) => { context.router.go("race", { ...params, ...changes }, { replace: true }); };
    const bare = (file) => truckStem(file).toUpperCase();
    const findTruck = (text) => {
      const w = bare(text.trim());
      return catalogTrucks.find((item) => bare(item.file) === w) ?? catalogTrucks.find((item) => item.name.toUpperCase() === w)
        ?? catalogTrucks.find((item) => item.name.toUpperCase().includes(w));
    };
    const truckNames = () => catalogTrucks.map((item) => bare(item.file).toLowerCase());
    const bots = () => entrants.filter((e) => !e.player);
    const onOff = (word) => (/^(1|on)$/i.test(word ?? "") ? true : /^(0|off)$/i.test(word ?? "") ? false : null);
    const said = (on) => (on ? t("on") : t("off"));
    const usage = (syntax, now) => t("Usage: <<1>>. Now <<2>>.", syntax, now);
    /** The lines the console opens with, and `info`'s first ones. */
    const summary = () => {
      const pos = latest?.poses[0]?.current.pos ?? [0, 0, 0];
      const me = latest?.race?.trucks[0];
      const lap = freeRoam || !latest?.race ? t("free roam") : extension?.fixedLaps ? t("Lap <<1>>", me?.lap ?? 1) : extension ? t(extension.name) : (summit ? "Rumble" : t("Lap <<1>>/<<2>>", me?.lap ?? 1, latest.race.laps));
      return [
        t("Track: <<1>> (<<2>>), Truck: <<3>> (<<4>>)", track.name, track.file, truckName(playerTruck), playerTruck),
        t("Position X:<<1>> Y:<<2>> Z:<<3>>, <<4>>, Weather: <<5>>, Backdrop: <<6>>, Bots: <<7>>", Math.round(pos[0]), Math.round(pos[1]), Math.round(pos[2]), lap, weatherName(weatherScene.weather, t), said(!!context.settings.backdrops), bots().length),
      ].join("\n");
    };
    const SKILLS = ["rookie", "intermediate", "professional", "sonic"];
    // `helipath`: 0 off, 1 the drop, 2 the whole route (render/heli-path.js).
    let heliPathMode = 0;
    const weatherNames = WEATHER_NAMES.map((n) => n.toLowerCase().replace(/\s+/g, ""));
    const weatherNumber = (n) => `${n} ${weatherName(n).toLowerCase().replace(",", "")}`;
    const commands = {
      info: {
        help: msg("the track, the truck and the simulation, as they are now"),
        run: () => {
          const now = latest?.poses[0]?.current, me = latest?.race?.trucks[0];
          const sound = context.settings.sound ?? {};
          return [
            WATERMARK, summary(),
            t("Game: <<1>>, Type: <<2>>, Skill: <<3>>, Look: <<4>>", build.game ?? track.game ?? "MTM2", track.typeLabel ?? track.raceType, `${SKILLS[Math.min(2, Number(difficulty))]}${Number(difficulty) === 2 && context.settings.sonicTrucks ? " (sonic)" : ""}`, look),
            t("Physics: <<1>>", `${physicsSetting === "auto" ? `auto: ${physics}` : physics} (${t(physicsModel(physics).label)})`),
            t("Speed: <<1>> mph, Gear: <<2>>, RPM: <<3>>, Heading: <<4>> deg", Math.round((now?.speed ?? 0) * 0.6818), now?.gear ? gearLabel(now.gear) || "-" : "-", Math.round(now?.rpm ?? 0), Math.round((((shownPoses?.[0]?.euler[2] ?? 0) * 180) / Math.PI + 360) % 360)),
            t("Clock: <<1>>, Place: <<2>>, Checkpoint: <<3>>", formatRaceTime(latest?.race?.clock ?? latest?.time ?? 0), me && me.place !== null ? `${me.place}/${latest.race.trucks.length}` : "-", me ? `${me.checkpoint + 1}/${build.sim.checkpoints.length}` : "-"),
            t("Overlap: <<1>>, Music: <<2>>, Sound: <<3>>, Trucks: <<4>>, Objects: <<5>>", said(build.tileOverlap !== false), said((sound.music ?? 0.8) > 0), said(!sound.muted), entrants.length, build.objects?.length ?? 0),
          ].join("\n");
        },
      },
      bots: {
        help: msg("lists the computer opponents: number, driver, truck"),
        run: () => (bots().length ? bots().map((e, i) => `${i + 1}  ${e.name.padEnd(10)} ${truckName(e.file)} (${e.file})`).join("\n") : t("There are no computer opponents.")),
      },
      ...(spectator ? {
        fly: {
          usage: "fly <0|1>", help: msg("the free camera in a watched race (the B key)"),
          run: ([word]) => {
            const on = onOff(word);
            if (on === null) return usage("fly <0|1>", said(!!flyer.enabled));
            return t("Free camera <<1>>.", said(setFlying(on)));
          },
        },
        watch: {
          usage: "watch <n>", help: t("the truck the camera is on, 1 to <<1>>", entrants.length),
          run: ([word]) => {
            const n = Math.trunc(Number(word));
            if (!(n >= 1 && n <= entrants.length)) return usage(`watch <1-${entrants.length}>`, `${cameraTarget + 1}, ${truckName(entrants[cameraTarget].file)}`);
            watch(n - 1);
            return t("Watching <<1>>.", truckName(entrants[cameraTarget].file));
          },
        },
      } : {}),
      physics: {
        usage: "physics <model>", help: t("the physics model: <<1>> (restarts the race)", PHYSICS_MODELS.map((m) => `${m.id} ${t(m.label)}`).join(", ")),
        complete: () => PHYSICS_MODELS.map((m) => m.id),
        run: ([word]) => {
          const model = PHYSICS_MODELS.find((m) => m.id === (word ?? "").toLowerCase());
          if (!model) return usage(`physics <${PHYSICS_MODELS.map((m) => m.id).join("|")}>`, `${physicsSetting === "auto" ? `auto: ${physics}` : physics} (${t(physicsModel(physics).label)})`);
          context.settings.physics = model.id;
          saveSettings(context.settings);
          restart({ physics: model.id });
          return t("Physics: <<1>>.", t(model.label));
        },
      },
      backdrop: {
        usage: "backdrop <0|1>", help: msg("the track's backdrop models on or off (restarts the race)"),
        run: ([word]) => {
          const on = onOff(word);
          if (on === null) return usage("backdrop <0|1>", said(!!context.settings.backdrops));
          context.settings.backdrops = on;
          saveSettings(context.settings);
          restart({});
          return t("Backdrop <<1>>.", said(on));
        },
      },
      overlap: {
        usage: "overlap <0|1>", help: msg("the ground tiles' two-pixel overlap on or off, for this race (restarts it)"),
        run: ([word]) => {
          const on = onOff(word);
          if (on === null) return usage("overlap <0|1>", said(build.tileOverlap !== false));
          restart({ tileOverlap: on });
          return t("Overlap <<1>>.", said(on));
        },
      },
      music: {
        usage: "music <0|1>", help: msg("the music on or off"),
        run: ([word]) => {
          const on = onOff(word);
          const sound = context.settings.sound ?? {};
          if (on === null) return usage("music <0|1>", said((sound.music ?? 0.8) > 0));
          if (!on && (sound.music ?? 0.8) > 0) context.musicLevelBefore = sound.music ?? 0.8;
          context.settings.sound = { ...sound, music: on ? ((sound.music ?? 0) > 0 ? sound.music : context.musicLevelBefore ?? 0.8) : 0 };
          saveSettings(context.settings);
          audio.setVolumes(context.settings.sound);
          return t("Music <<1>>.", said(on));
        },
      },
      sound: {
        usage: "sound <0|1>", help: msg("all sound on or off"),
        run: ([word]) => {
          const on = onOff(word);
          if (on === null) return usage("sound <0|1>", said(!context.settings.sound?.muted));
          context.settings.sound = { ...context.settings.sound, muted: !on };
          saveSettings(context.settings);
          audio.setVolumes(context.settings.sound);
          return t("Sound <<1>>.", said(on));
        },
      },
      fps: {
        usage: "fps <0|1>", help: msg("the FPS counter on or off"),
        run: ([word]) => {
          const on = onOff(word);
          if (on === null) return usage("fps <0|1>", said(!!context.settings.fpsCounter));
          context.settings.fpsCounter = on;
          fpsCounter.setVisible(on);
          saveSettings(context.settings);
          return t("FPS counter <<1>>.", said(on));
        },
      },
      addbot: {
        usage: "addbot [truck]", help: msg("adds a computer opponent (restarts the race)"), complete: truckNames,
        run: (args, rest) => {
          if (freeRoam) return t("Free roam has no opponents (freeroam 0 first).");
          if (entrants.length >= grid.length) return t("The grid is full.");
          const racing = new Set(entrants.map((e) => e.file));
          const pick = rest ? findTruck(rest) : catalogTrucks.find((item) => !racing.has(item.file)) ?? catalogTrucks[0];
          if (!pick) return t("No truck named <<1>>.", rest);
          if (racing.has(pick.file)) return t("<<1>> is already racing.", pick.name);
          restart({ opponents: [...bots().map((e) => e.file), pick.file] });
          return t("Adding <<1>>.", pick.name);
        },
      },
      kickbot: {
        usage: "kickbot [n|name]", help: msg("removes a computer opponent by its number in `bots` or its name, the last one by default (restarts the race)"),
        complete: () => bots().map((e) => e.name.toLowerCase()),
        run: (args, rest) => {
          const list = bots();
          if (!list.length) return t("There are no computer opponents.");
          const w = rest.trim().toUpperCase();
          const out = /^\d+$/.test(w) ? list[Number(w) - 1]
            : w ? list.find((e) => e.name.toUpperCase() === w || bare(e.file) === bare(w) || truckName(e.file).toUpperCase().includes(w)) : list[list.length - 1];
          if (!out) return t("No opponent named <<1>>.", rest);
          restart({ opponents: list.filter((e) => e !== out).map((e) => e.file) });
          return t("Removing <<1>>.", out.name);
        },
      },
      laps: {
        usage: "laps <n>", help: msg("sets the race's laps, from now on"),
        run: async ([n]) => {
          const value = Math.trunc(Number(n));
          if (!(value >= 1)) return t("Usage: <<1>>", "laps <n>");
          const set = await sim.call("command", { name: "laps", value });
          return set ? t("<<1>> laps.", set) : t("This race has no laps.");
        },
      },
      finish: {
        help: msg("ends the race now: the times of the trucks still racing are worked out"),
        run: () => { if (freeRoam) return t("Free roam has no race to finish."); if (finishing) return t("The race is finishing."); finish(); return t("Finishing."); },
      },
      map: {
        usage: "map <sit>", help: msg("changes the track, by its SIT's name or its title"),
        complete: async () => ((await context.assets.call("catalog").catch(() => ({ tracks: [] }))).tracks.map((item) => trackKey(item).replace(/\.SI[T23]$/i, "").toLowerCase())),
        run: async (args, rest) => (rest ? (await loadTrackByName(rest)) ?? t("Loading <<1>>.", rest) : usage("map <sit>", trackKey(track))),
      },
      weather: {
        usage: "weather <n|name> [dusk|night|pitchblack]", help: t("changes the weather: <<1>>", weatherNames.map((n, i) => `${i} ${n}`).join(", ")), complete: () => weatherNames,
        run: async (args, rest) => {
          const index = weatherByName(rest);
          if (index < 0) return usage(`weather <0-${WEATHER_CODES - 1}|${weatherNames.join("|")}> [dusk|night|pitchblack]`, weatherNumber(weatherNow));
          await setWeather(index);
          return t("Weather: <<1>>.", weatherName(index, t));
        },
      },
      skill: {
        usage: "skill <n|level>", help: t("the opponents' difficulty: <<1>> (restarts the race)", SKILLS.map((n, i) => `${i} ${n}`).join(", ")), complete: () => SKILLS,
        run: ([name]) => {
          const index = /^[0-3]$/.test(name ?? "") ? Number(name) : SKILLS.findIndex((n) => n.startsWith((name ?? "").toLowerCase()));
          if (!name || index < 0) return t("Usage: <<1>>", `skill <0-3|${SKILLS.join("|")}>`);
          // Sonic is Professional with the computer trucks driving as on a Sonic track (Options, Advanced).
          if (index >= 2) { context.settings.sonicTrucks = index === 3; saveSettings(context.settings); }
          restart({ difficulty: Math.min(2, index) });
          return t("Skill: <<1>>.", SKILLS[index]);
        },
      },
      truck: {
        usage: "truck <name>", help: msg("changes your truck (restarts the race)"), complete: truckNames,
        run: (args, rest) => {
          const pick = rest ? findTruck(rest) : null;
          if (!pick) return rest ? t("No truck named <<1>>.", rest) : usage("truck <name>", truckName(playerTruck));
          restart({ truck: pick.file, opponents: bots().map((e) => e.file).filter((file) => file !== pick.file) });
          return t("Truck: <<1>>.", pick.name);
        },
      },
      freeroam: {
        usage: "freeroam <0|1>", help: msg("free roam on or off (restarts the race)"),
        run: ([on]) => {
          if (on !== "0" && on !== "1") return usage("freeroam <0|1>", freeRoam ? 1 : 0);
          if (on === "0" && track.freeRoamOnly) return t("This track has no checkpoints: free roam only.");
          restart({ freeRoam: on === "1" });
          return t("Free roam <<1>>.", said(on === "1"));
        },
      },
      // OpenMetalCrush's debug overlay (render/heli-path.js). Each new race starts with it off.
      helipath: {
        usage: HELI_PATH_USAGE, help: msg("cycle helicopter preview (0 off, 1 direct, 2 full path)"),
        complete: () => ["off", "direct", "path"],
        run: (args) => {
          const mode = nextHeliPathMode(args, heliPathMode);
          if (mode === null) return usage(HELI_PATH_USAGE, t(HELI_PATH_NAMES[heliPathMode]));
          sim.call("command", { name: "heliPath", value: mode }).catch(() => {});
          heliPathMode = mode;
          return t("Helicopter preview <<1>>.", t(HELI_PATH_NAMES[mode]));
        },
      },
      // OpenMetalCrush's (race_console.rs, the user's request 2026-12-10): the camera from the console, its settings kept
      // for the next races as the Options keep them, and the race's camera following at once (ui/camera-console.js).
      camera: {
        usage: CAMERA_COMMAND_USAGE, help: CAMERA_COMMAND_HELP, complete: cameraCompletions,
        run: (args) => {
          const { text, request } = cameraCommand(context.settings, args, { defaults: DEFAULT_SETTINGS, t });
          if (request) { saveSettings(context.settings); followCameraSettings(request); }
          return text;
        },
      },
      exit: { help: msg("closes the console"), run: () => { gameConsole?.setOpen(false); } },
      restart: { help: msg("starts the race again"), run: () => { restart({}); } },
      quit: { help: msg("leaves the race for the Races screen"), run: () => { leave(); } },
    };
    context.consoleHistory ??= [];
    commands.distance = distanceCommand(context);
    // A tournament under way (app/tournament.js): where it stands, and moving between its events.
    commands.tourney = {
      usage: "tourney [next|prev|goto <n>]", help: msg("the tournament's events: the status, or another event (one passed over scores nothing)"),
      complete: () => ["next", "prev", "goto"],
      run: async ([word, number]) => {
        const tournament = context.tournament;
        if (!tournament) return t("No tournament is under way. Start one from the Races screen.");
        const { run } = tournament, list = () => run.events.map((e, i) => `${i === run.current ? ">" : " "} ${i + 1}. ${e.name}${e.points ? ` (${t("run")})` : e.skipped ? ` (${t("passed over")})` : ""}`).join("\n");
        const to = word === "next" ? run.current + 1 : word === "prev" ? run.current - 1 : word === "goto" ? Number(number) - 1 : null;
        if (to === null || !Number.isInteger(to)) return `${run.name}\n${list()}\n${t("Usage: <<1>>", "tourney [next|prev|goto <n>]")}`;
        if (to < 0 || to > run.events.length) return t("The tournament has events 1 to <<1>>.", run.events.length);
        const event = await moveToEvent(context, to);
        if (!event) { context.router.go("tournament", {}, { replace: true }); return t("The tournament is over."); }
        await runEvent(context);
        return t("Event <<1>>: <<2>>.", to + 1, event.name);
      },
    };
    // A network race keeps only what acts at once, and adds the players' commands (ui/net-console.js).
    if (net) {
      keepNetCommands(commands);
      Object.assign(commands, netConsoleCommands(context, {
        save: saveSettings,
        latency: (p) => { const ms = latencyMs(p); return ms === null ? (p.local ? t("Local") : "-") : `${ms} ms`; },
      }));
    }
    gameConsole = createConsole({
      parent: view, window, commands, history: context.consoleHistory, t,
      banner: () => `${WATERMARK}\n${summary()}\n${t("Type help for commands")}`,
    });
    cleanups.push(() => gameConsole.dispose());
  }

  return { unmount };
}

/** What the sky shows besides the weather's art: the sun with its flare, the moon, or nothing. */
function celestialFor(weather) {
  return weather <= 1 || (isSunrise(weather) && plainWeather(weather) <= 1) ? "sun" : weather === 7 ? "moon" : "none";
}

