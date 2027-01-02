/*
  Fly-by (not the game's): the selected track with no truck and no race on it, and a camera to fly
  through it (game/fly-camera.js). The track is drawn as the race draws it: its sky and weather, its
  moving models, its music and ambience, and every picture setting the race has (the graphics preset, the port's
  scenery, the sun's shadows and flare in the enhanced look, water reflections, anti-aliasing, V-sync and the frame
  rate limit), on the app's one renderer.

  Three ways of flying (game/input/fly-controls.js): Traxx (JSTrackViewer's keys and mouse),
  Terminal Velocity and Hellbender. C goes round them, as do Options, Controls and the console's
  `flycontrols`. Escape pauses; the console (the key left of 1) has only what makes sense here.
*/
import * as THREE from "three";
import { WATERMARK } from "../../app/version.js";
import { saveSettings, tileOverlapOf } from "../../app/settings.js";
import { createAudio } from "../../audio/audio-engine.js";
import { createWorldAudio } from "../../audio/world-audio.js";
import { groundHeightFn } from "../../game/cameras.js";
import { FLY_SCHEMES, FLY_SCHEME_NAMES, cameraLine, flyStartPose } from "../../game/fly-camera.js";
import { FLY_HELP } from "../../game/input/fly-controls.js";
import { createFlyController } from "../fly-controller.js";
import { createLevelMovers } from "../../game/level-movers.js";
import { soundRange } from "../../game/sound-model.js";
import { artWeather, isSunrise, plainWeather, sceneWeather, timeOfDayFor, WEATHER_CODES, WEATHER_NAMES, isUnderwater, resolveWeather, waterOffsetFt, weatherByName, weatherName } from "../../game/weather.js";
import { morningSun } from "../../game/lighting.js";
import { loadFont } from "../../render/bitmap-text.js";
import { createCaption } from "../../render/caption.js";
import { SunFlare, sunBlocked } from "../../render/sun-flare.js";
import { applyGraphics } from "../../game/graphics.js";
import { graphicsHardware } from "../../app/graphics-hardware.js";
import { setLightsInFog } from "../../render/atmosphere.js";
import { trackVisuals, visualSettings } from "../../game/visuals.js";
import { createScenery } from "../../render/scenery.js";
import { enableSunShadows } from "../../render/sun-shadows.js";
import { createRelief } from "../../game/terrain-relief.js";
import { createWaterMirror } from "../../render/water-mirror.js";
import { createTrackWorld, setNormalMapStrength, disposeObject, moveObjects, skyColor, skyOf, updateSky, updateTrackWorld, placeSky } from "../../render/track-scene.js";
import { createWaterSurface } from "../../render/water-effects.js";
import { lakeMeshes } from "../../render/lakes.js";
import { waterLevelAt } from "../../game/lakes.js";
import { toSceneMatrix, worldFtOf, wrapFt } from "../../shared/scene-frame.js";
import { createWeatherScene } from "../../render/weather-scene.js";
import { nightGlowShare } from "../../game/lighting-settings.js";
import { terrainOfBuild } from "../../shared/build-terrain.js";
import * as mtm2Sim from "../../vendor/openphotex/sim/mtm2/index.js";
import { CONSOLE_KEYS, createConsole, distanceCommand } from "../console.js";
import { el } from "../dom.js";
import { createLoadingBoard } from "../loading-board.js";
import { LOADING_BAR, raceAndSkill } from "../../game/loading-bar.js";
import { msg } from "../../game/strings.js";
import { GRASS_RADII, grassLevel } from "../../render/evo-grass.js";
import { trackByKey, trackKey } from "../../shared/track-files.js";

const TERRAIN_CELL_FT = 32;

export default async function mount(container, context, params) {
  const { track } = params;
  const t = context.t;
  const leave = () => context.router.go("race-select", { mode: track?.raceType }, { replace: true });
  // The app's one renderer and its canvas (render/xr/xr-host.js), as the race draws with.
  const host = await context.xr.host();
  const { renderer, canvas } = host;
  canvas.className = "race-canvas";
  let disposed = false;
  // The loading screen with MTM2's bar, as the race's (race.js); a fly-by has no skill.
  const board = createLoadingBoard();
  const loading = el("div", { class: "race-loading" }, board.element);
  board.setRace(raceAndSkill(track.name, -1, t).race, "");
  board.begin(LOADING_BAR.loadSteps, t("Loading <<1>>…", track.name));
  loadFont(context.assets, "FNT1_480").then((font) => { if (font) board.setFont(font); });
  context.assets.call("loadingScreen", { raceType: track.raceType }).then((image) => { if (image && !disposed) board.setArt(image); }).catch(() => {});
  const pauseMenu = el("div", { class: "race-pause", hidden: true });
  const caption = createCaption(await loadFont(context.assets, "FNT2_480"));
  const view = el("section", { class: "race-view" }, canvas, caption.element, pauseMenu, loading);
  container.append(view);

  const cleanups = [() => board.dispose(), context.assets.on("load-progress", ({ text }) => board.step(t(text)))];
  // The renderer is the app's: it is handed back, with the headset's rig taken out of the scene, whatever happens.
  cleanups.push(() => host.release());
  const release = (f) => { try { f(); } catch (error) { console.error(error); } };
  const unmount = () => {
    if (disposed) return;
    disposed = true;
    for (const f of cleanups.splice(0).reverse()) release(f);
  };

  let weatherId = resolveWeather(params.weather ?? context.settings.weather ?? 0, track.weatherMask);
  // The picture alone may be at Sunrise, as the race's (game/weather.js `sceneWeather`).
  const timeOfDay = timeOfDayFor(context.settings.timeOfDay, track.weatherMask), sceneId = sceneWeather(timeOfDay, weatherId);
  const mtm1Options = { sky: context.settings.mtm1EarthSky === true };
  // As the race: Auto picks again for this machine, and the light in the fog is set before any material is made.
  applyGraphics(context.settings, graphicsHardware());
  setLightsInFog(visualSettings(context.settings).weather);
  let build;
  try {
    build = await context.assets.call("trackRender", {
      evoForest: context.settings.evoForest !== false,
      path: track.path, scope: track.scope, detailLevel: context.settings.detailLevel, raceType: track.raceType,
      truckFiles: [], weather: weatherId, lightWeather: artWeather(sceneId), mtm1: mtm1Options, tileOverlap: params.tileOverlap ?? tileOverlapOf(context.settings), smoothTiles: context.settings.look === "enhanced",
      visuals: trackVisuals(context.settings, { weather: weatherId, weatherMask: track.weatherMask }),
      sunShadows: context.settings.look === "enhanced",
    });
  } catch (error) {
    console.error(error);
    loading.replaceChildren(el("p", { class: "race-loading-text" }, `${track.name} could not be loaded: ${error?.message ?? error}`),
      el("button", { onclick: leave }, t("Back")));
    return { unmount };
  }
  if (disposed) return { unmount };
  // The world's size (8192 ft, or a track format version 6 world's: docs/EXTENSIONS.md).
  const worldFt = worldFtOf(build);

  const look = context.settings.look === "enhanced" ? "enhanced" : "classic";
  const scene = new THREE.Scene();
  let drawnCells = Math.max(16, Math.min(256, context.settings.drawCells ?? 128));
  const drawDistance = drawnCells * TERRAIN_CELL_FT;
  const BASE_FOV = 60;
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.5, drawDistance);
  const background = skyColor(build.sky);
  scene.background = background;
  scene.fog = new THREE.Fog(background, 2500, 7000);
  const v = build.sunVector ?? [46333, -46333, 0];
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-v[0], -v[1], v[2]).normalize();
  const sunTravel = sun.position.clone().negate(), morningTravel = new THREE.Vector3(...morningSun(sun.position.toArray())).negate();
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
  scene.add(sun, ambientLight);
  // What "Natural light" changes of the world itself (docs/VISUALS.md, "Light"): it is the enhanced look's.
  const naturalLight = look === "enhanced" && visualSettings(context.settings).light;
  setNormalMapStrength(context.settings.cp4NormalMapStrength ?? 100);
  const world = createTrackWorld(build, look, {
    backdrops: !!context.settings.backdrops, drawDistance, naturalLight,
    terrainDetail: context.settings.terrainDetail !== false, reflections: context.settings.reflections !== false,
    grass: GRASS_RADII[grassLevel(context.settings)], groundBoxDetail: context.settings.cp4GroundBoxDetail === true,
  });
  scene.add(world);
  // The headset rig leaves the scene before the scene is disposed of.
  cleanups.push(() => { host.release(); disposeObject(scene); });

  board.step(t("Loading additional graphics"));
  // Sound: the world's ambience and music, heard from the camera.
  context.menuMusic?.stop();
  const audio = context.menuAudio ?? createAudio(context.assets, context.settings.sound);
  const ownsAudio = !context.menuAudio;
  const ambience = await context.assets.call("ambience", { number: track.ambientSound ?? 0 }).catch(() => null);
  const worldAudio = createWorldAudio(audio, { ambient: ambience, weather: weatherId, music: build.musicName ?? null, objects: build.soundObjects, worldFt, musicOff: () => !!context.jukebox?.on });
  // The jukebox plays on in the track's music's place (audio/jukebox.js).
  const unwatchJukebox = context.jukebox?.subscribe(() => worldAudio.refreshMusic()) ?? (() => {});
  audio.resume();
  const resumeAudio = () => audio.resume();
  window.addEventListener("keydown", resumeAudio);
  window.addEventListener("pointerdown", resumeAudio);
  audio.setEffectsPaused?.(false);
  audio.setRange?.(soundRange(weatherId));
  cleanups.push(() => {
    audio.setEffectsPaused?.(false);
    window.removeEventListener("keydown", resumeAudio);
    window.removeEventListener("pointerdown", resumeAudio);
    unwatchJukebox();
    worldAudio.dispose();
    if (ownsAudio) audio.dispose();
    context.menuMusic?.start();
  });

  let flare = null, shadows = null, flareBlocked = () => false;
  const effectsArt = await context.assets.call("effectsArt").catch(() => null);
  const terrain = terrainOfBuild(build);
  // With "Smooth terrain" the ground drawn is not quite the ground under it (game/terrain-relief.js).
  const relief = build.relief ? createRelief({ heights: build.heights ?? build.heightsFt, ...build.relief }) : null;
  // The port's own weather, ground and water, each where its switch is on (render/scenery.js; docs/VISUALS.md).
  const scenery = createScenery({
    scene, camera, world, sun, build, settings: context.settings, ground: relief ? relief.heightAt : groundHeightFn(terrain), relief,
    ambient: ambientLight, renderer, look,
  });
  cleanups.push(() => scenery.dispose());
  const weatherScene = createWeatherScene({
    scene, camera, world, sun, ambient: ambientLight, skyAverage: background, look, drawDistance, backdrops: !!context.settings.backdrops,
    art: effectsArt, indoor: !!build.stadium, onSun: (_, shadow) => shadows?.follow(sun, shadow), onLightning: () => worldAudio.thunder(),
    volume: scenery.volume, groundSurface: scenery.groundSurface, groundTexture: scenery.groundTexture, lightRig: scenery.lightRig,
    groundDetail: scenery.groundDetail, dressGround: scenery.dressGround, gloss: scenery.gloss, water: scenery.water, richLamps: visualSettings(context.settings).lamps,
    lens: scenery.lens, lighting: context.settings.lighting, nightGlow: nightGlowShare(context.settings.nightGlow),
  });
  // The water as the race draws it: the port's own surface or the game's frames, rising and falling with the weather.
  const waters = [];
  world.traverse((object) => { if (object.name === "water") waters.push(object); });
  const water = waters[0] ?? null;
  const waterSurface = scenery.water ?? createWaterSurface(waters, effectsArt, look);
  if (!scenery.water) cleanups.push(() => waterSurface?.dispose());
  // Community Patch 4's lakes take the game's frames too where the port's own water is off (render/lakes.js); they do not bob.
  const lakeSurface = scenery.water ? null : createWaterSurface(lakeMeshes(world), effectsArt, look);
  if (lakeSurface) cleanups.push(() => lakeSurface.dispose());
  let waterClock = 0, waterLevelNow = build.waterLevelFt ?? null;
  // MTM2's water reflections (Options, Advanced), on the game's own water, as in the race.
  const waterMirror = context.settings.waterReflections && !scenery.water && waterSurface?.material && waters.length
    ? createWaterMirror({ renderer, scene, levelAt: () => (plainWeather(weatherScene.weather) === 5 ? null : waterLevelNow), hide: () => waters }) : null;
  if (waterMirror) { waterMirror.dress(waterSurface.material); cleanups.push(() => waterMirror.dispose()); }
  weatherScene.set(sceneId);
  cleanups.push(() => weatherScene.dispose());
  const celestial = (weather) => (weather <= 1 || (isSunrise(weather) && plainWeather(weather) <= 1) ? "sun" : weather === 7 ? "moon" : "none");
  // The enhanced look: the sun's shadows, and the sun, moon and lens flare, hidden behind the hills as in the race.
  if (look === "enhanced") {
    shadows = enableSunShadows({ renderer, scene, camera, world, sun, trucks: [], natural: !!scenery.lightRig,
      shadowShells: context.settings.cp4ShadowShells !== false, vegetationShadows: context.settings.cp4VegetationShadows !== false });
    shadows.follow(sun, scenery.lightRig?.rig?.shadow ?? 1);
    cleanups.push(() => shadows?.dispose?.());
    const data = await context.assets.call("flare").catch(() => null);
    if (data) {
      flare = new SunFlare(world, data);
      flare.setMode(celestial(sceneId));
      flareBlocked = (origin, direction) => sunBlocked((x, z) => mtm2Sim.groundHeightAt(terrain, x, z), origin, direction, true, worldFt);
      cleanups.push(() => flare.dispose());
    }
  }
  const setWeather = async (next) => {
    weatherId = next;
    const drawnAs = sceneWeather(timeOfDay, next);
    updateSky(world.getObjectByName("sky"), await context.assets.call("sky", { path: track.path, scope: track.scope, weather: artWeather(drawnAs), mtm1: mtm1Options }), look);
    weatherScene.set(drawnAs);
    audio.setRange?.(soundRange(next));
    worldAudio.setWeather(next);
    flare?.setMode(celestial(drawnAs));
  };

  // The camera starts behind the course's first point, looking along it; without a course, at the middle of the world.
  const groundAt = groundHeightFn(terrain);
  // The level's moving objects (trains): no simulation runs here, so the fly-by steps them (game/level-movers.js).
  const movers = createLevelMovers(build.sim, terrain);
  const movedPositions = new Map();
  const say = (text, seconds = 5) => caption.show(t(text), seconds);
  let paused = false;
  let gameConsole = null;
  const flyer = createFlyController({ worldFt,
    canvas, settings: context.settings, save: () => saveSettings(context.settings), course: build.sim.course, courseOpen: !!build.sim.courseOpen,
    groundAt, say, blocked: () => paused || !!gameConsole?.open, baseFov: BASE_FOV,
    // The list of keys in the game's font, as the race's rows are.
    font: await loadFont(context.assets, "FNT1_480"), t,
  });
  const fly = flyer.fly;
  const start = flyStartPose(build.viewpoint, worldFt, groundAt);
  flyer.place(start.pos, start.yaw, -0.12);
  flyer.setEnabled(true);
  view.append(flyer.element);
  cleanups.push(() => flyer.dispose());

  const setPaused = (on) => {
    paused = on;
    pauseMenu.hidden = !on;
    flyer.release();
    audio.setEffectsPaused?.(on);
  };
  pauseMenu.append(
    el("p", { class: "race-pause-title" }, t("Pause")),
    el("button", { class: "primary", onclick: () => setPaused(false) }, t("Resume")),
    el("button", { onclick: () => gameConsole?.setOpen(true) }, t("Console")),
    el("button", { onclick: async () => {
      const { openOptionsModal } = await import("./options.js");
      await openOptionsModal(context, { inRace: true });
      context.optionsDialog?.addEventListener("close", () => {
        audio.setVolumes(context.settings.sound);
        if (context.settings.flyControls !== flyer.scheme) flyer.setScheme(context.settings.flyControls);
      }, { once: true });
    } }, t("Options")),
    el("button", { "data-menu-sound": "STARTOFF", onclick: leave }, t("End fly-by")),
  );

  const onKeyDown = (event) => {
    if (gameConsole?.open || CONSOLE_KEYS.includes(event.code)) return;
    if (event.code === "Escape") { event.preventDefault(); setPaused(!paused); }
  };
  window.addEventListener("keydown", onKeyDown);
  cleanups.push(() => window.removeEventListener("keydown", onKeyDown));

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    // A headset sizes its own pictures; the canvas is left alone while it is drawn to.
    if (host.presenting) return;
    renderer.setSize(w, h, false);
    scenery.setSize(canvas.width, canvas.height);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  cleanups.push(() => observer.disconnect());

  // The console: only what a fly-by can do. A race's commands (opponents, laps, skill, truck...) are not there.
  const weatherNames = WEATHER_NAMES.map((n) => n.toLowerCase().replace(/\s+/g, ""));
  const weatherNumber = (n) => `${n} ${weatherName(n).toLowerCase().replace(",", "")}`;
  const onOff = (word) => (/^(1|on)$/i.test(word ?? "") ? true : /^(0|off)$/i.test(word ?? "") ? false : null);
  const said = (on) => (on ? t("on") : t("off"));
  const usage = (syntax, now) => t("Usage: <<1>>. Now <<2>>.", syntax, now);
  const again = (changes) => context.router.go("fly-by", { ...params, weather: weatherId, ...changes }, { replace: true });
  const commands = {
    follow: {
      usage: "follow <0|1>", help: msg("carries the camera along the track's course (the T key)"),
      run: ([word]) => {
        const on = onOff(word);
        if (on === null) return usage("follow <0|1>", said(flyer.following));
        return flyer.setFollowing(on) === on ? t("Follow <<1>>.", said(on)) : t("This track has no course to follow.");
      },
    },
    flycontrols: {
      usage: `flycontrols <${FLY_SCHEMES.join("|")}>`, help: msg("how the camera is flown"), complete: () => [...FLY_SCHEMES],
      run: ([name]) => {
        const next = FLY_SCHEMES.find((s) => s === (name ?? "").toLowerCase());
        if (!next) return usage(`flycontrols <${FLY_SCHEMES.join("|")}>`, `${flyer.scheme}: ${t(FLY_HELP[flyer.scheme])}`);
        flyer.setScheme(next);
        return `${FLY_SCHEME_NAMES[next]}: ${t(FLY_HELP[next])}.`;
      },
    },
    map: {
      usage: "map <sit>", help: msg("changes the track, by its SIT's name or its title"),
      complete: async () => ((await context.assets.call("catalog").catch(() => ({ tracks: [] }))).tracks.map((item) => trackKey(item).replace(/\.SI[T23]$/i, "").toLowerCase())),
      run: async (args, rest) => {
        if (!rest) return usage("map <sit>", trackKey(track));
        const wanted = rest.trim().toUpperCase().replace(/\.SI[T23]$/, "");
        const catalog = await context.assets.call("catalog").catch(() => ({ tracks: [] }));
        const stem = (item) => trackKey(item).toUpperCase().replace(/\.SI[T23]$/, "");
        const next = trackByKey(catalog.tracks, rest.trim()) ?? catalog.tracks.find((item) => stem(item) === wanted) ?? catalog.tracks.find((item) => item.name.toUpperCase() === wanted)
          ?? catalog.tracks.find((item) => item.name.toUpperCase().includes(wanted));
        if (!next) return t("No track named <<1>>.", wanted);
        again({ track: next, weather: undefined });
        return t("Loading <<1>>.", next.name);
      },
    },
    weather: {
      usage: "weather <n|name> [dusk|night|pitchblack]", help: t("changes the weather: <<1>>", weatherNames.map((n, i) => `${i} ${n}`).join(", ")), complete: () => weatherNames,
      run: async (args, rest) => {
        const index = weatherByName(rest);
        if (index < 0) return usage(`weather <0-${WEATHER_CODES - 1}|${weatherNames.join("|")}> [dusk|night|pitchblack]`, weatherNumber(weatherId));
        await setWeather(index);
        return t("Weather: <<1>>.", weatherName(index, t));
      },
    },
    backdrop: {
      usage: "backdrop <0|1>", help: msg("the track's backdrop models on or off (loads the track again)"),
      run: ([word]) => {
        const on = onOff(word);
        if (on === null) return usage("backdrop <0|1>", said(!!context.settings.backdrops));
        context.settings.backdrops = on;
        saveSettings(context.settings);
        again({});
        return t("Backdrop <<1>>.", said(on));
      },
    },
    overlap: {
      usage: "overlap <0|1>", help: msg("the ground tiles' two-pixel overlap on or off, for this visit (loads the track again)"),
      run: ([word]) => {
        const on = onOff(word);
        if (on === null) return usage("overlap <0|1>", said(build.tileOverlap !== false));
        again({ tileOverlap: on });
        return t("Overlap <<1>>.", said(on));
      },
    },
    music: {
      usage: "music <0|1>", help: msg("the music on or off"),
      run: ([word]) => {
        const on = onOff(word), sound = context.settings.sound ?? {};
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
        const on = onOff(word), sound = context.settings.sound ?? {};
        if (on === null) return usage("sound <0|1>", said(!sound.muted));
        context.settings.sound = { ...sound, muted: !on };
        saveSettings(context.settings);
        audio.setVolumes(context.settings.sound);
        return t("Sound <<1>>.", said(on));
      },
    },
    distance: distanceCommand(context),
    quit: { help: msg("back to the Races screen"), run: () => { leave(); } },
  };
  context.consoleHistory ??= [];
  gameConsole = createConsole({
    parent: view, window, commands, history: context.consoleHistory, t,
    // Where the camera is when the console opens (game feet: the scene's z is the game's, negated).
    banner: () => `${WATERMARK}\n${t("Fly-by: <<1>> (<<2>>), <<3>> controls", build.title ?? track.name, track.file, FLY_SCHEME_NAMES[flyer.scheme])}\n${cameraLine(t, [camera.position.x, camera.position.y, -camera.position.z])}\n${t("Type help for commands")}`,
  });
  cleanups.push(() => gameConsole.dispose());

  loading.hidden = true;
  say(`${t("Fly-by")}: ${FLY_SCHEME_NAMES[flyer.scheme]}. ${t(FLY_HELP[flyer.scheme])}. ${t("O: keys")}`, 6);

  const target = new THREE.Vector3(), forwardVector = new THREE.Vector3();
  let last = performance.now();
  /** One frame from the app's renderer (V-sync and the frame rate limit as Options has them, render/xr/xr-host.js). */
  const loop = (_dt, now) => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const cells = Math.max(16, Math.min(256, context.settings.drawCells ?? 128));
    if (cells !== drawnCells) {
      drawnCells = cells;
      camera.far = cells * TERRAIN_CELL_FT;
      weatherScene.setDrawDistance(camera.far);
      const dome = world.getObjectByName("sky");
      if (dome?.userData.radius) dome.scale.setScalar(Math.min(6000, camera.far * 0.95) / dome.userData.radius);
    }
    flyer.step(dt);
    const lens = flyer.apply(camera, target);
    if (lens || cells !== camera.userData.cells) { camera.userData.cells = cells; camera.updateProjectionMatrix(); }
    camera.getWorldDirection(forwardVector);
    audio.setListener(camera.position, forwardVector, camera.up);
    if (!paused) {
      const moves = movers.update(dt, plainWeather(weatherScene.weather) === 5);
      if (moves.length) {
        moveObjects(world, moves.map((m) => ({ sitIndex: m.sitIndex, matrix: toSceneMatrix(m.matrix, m.pos) })));
        for (const m of moves) movedPositions.set(m.sitIndex, m.pos);
      }
      // The level's own sounds are placed in the one world, wherever the camera has flown to.
      worldAudio.update(dt, [wrapFt(fly.pos[0], worldFt), fly.pos[1], wrapFt(fly.pos[2], worldFt)], movedPositions);
      waterClock += dt;
      const bob = waterOffsetFt(waterClock, weatherScene.weather);
      for (const plane of waters) plane.position.y = bob;
      waterLevelNow = water ? water.userData.levelFt + bob : null;
      // The rain and the fog stop at the water under the eye: a Community Patch 4 lake's there, else the track's.
      weatherScene.update(dt, [], { floorFt: waterLevelAt(build.lakes, camera.position.x, -camera.position.z, waterLevelNow), viewHeight: canvas.height });
    }
    // Over a Community Patch 4 lake the eye's water is the lake's (game/lakes.js); elsewhere the track's, bob and all.
    const eyeWater = waterLevelAt(build.lakes, camera.position.x, -camera.position.z, water ? water.userData.levelFt + water.position.y : null);
    const under = isUnderwater(camera.position.y, eyeWater, weatherScene.weather);
    weatherScene.setUnderwater(under);
    // How far under the eye is, for the lens: it comes on over the first half foot (docs/VISUALS.md, "Under water").
    scenery.underwater(under && eyeWater !== null ? (eyeWater - camera.position.y) / 0.5 : 0);
    // The sky goes with the camera, up and down too: however high it flies, the dome is never reached.
    const sky = skyOf(world);
    // A sky fixed in the world (a Terminal Velocity or Hellbender level's ceiling) stays where it is: it can be reached.
    if (sky) { placeSky(sky, camera); sky.visible = weatherScene.skyShown; }
    // After the sky is placed: the port's water shows it.
    waterSurface?.update(paused ? 0 : dt, weatherScene.weather, { sun, light: weatherScene.lightLevel(), sky, fog: scene.fog, background, levelFt: water ? water.userData.levelFt + water.position.y : null });
    lakeSurface?.update(paused ? 0 : dt, weatherScene.weather);
    updateTrackWorld(world, camera, paused ? 0 : dt);
    if (shadows) {
      shadows.setupMaterials();
      shadows.invalidateIfMoved();
      shadows.update();
    }
    flare?.update(camera, isSunrise(weatherScene.weather) && !build.stadium ? morningTravel : sunTravel, true, celestial(weatherScene.weather) === "sun" && context.settings.sunFlare !== false, flareBlocked);
    waterMirror?.render(camera);
    scenery.draw(camera);
    flare?.render(renderer, camera);
    caption.update(dt);
  };
  host.start(scene, loop);

  window.__openmtm2Fly = { scene, camera, renderer, fly, build };
  cleanups.push(() => { delete window.__openmtm2Fly; });
  return { unmount };
}
