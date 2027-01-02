/*
  Instant replay (M14, MONSTER_EXE_ANALYSIS.md section 11 "Instant replay and demos"): a recorded
  race (game/replay.js, the `.rpl` format) played back in the race's own scene with the game's
  VCR controls: play, pause, rewind, fast forward, slow, frame step, zoom, rotate, save and open.
  The camera is any of the ten views on any truck. Damage is replayed from the damage codes.
*/
import { clearStandingView, meshCoverTest, meshGroundFromBuild, viewBlocked, viewGroundOn } from "../../game/mesh-ground.js";
import { cameraSight, loopPlatesFromBuild, surfaceModelsFromBuild } from "../../game/surface-models.js";
import { scaleTire } from "../../game/truck-scale.js";
import { STOCK_TIRE, dustLevel, sparkLevel, treadShare, wheelShare } from "../../game/tire-effects.js";
import { terrainOfBuild } from "../../shared/build-terrain.js";
import * as THREE from "three";
import { el } from "../dom.js";
import { mergeBindings } from "../../game/input/bindings.js";
import { trackByKey } from "../../shared/track-files.js";
import { DENT_STEPS, FRAME_SECONDS, RATES, classicTrucks, createPlayback, damageZones, replayTrack, ringReplay } from "../../game/replay.js";
import { parseMtmReplay, writeMtmReplay } from "../../vendor/openphotex/mtm/replay.js";
import * as mtm2Sim from "../../vendor/openphotex/sim/mtm2/index.js";
import { COCKPIT_EYE, CAMERA_CLEAR_FT, CAMERA_MODES, HOOD_MODE, cameraDisplayName, cameraMode, modeForShortcut, blimpCamera, blimpCameraNoCourse, courseCentroid, createChaseCamera, fovBase, fovFor, groundHeightFn, nextInList, raceCamera, zoomToFov, distanceZoom, withHood } from "../../game/cameras.js";
import { CP4_HOOD_DEFAULT, hoodEye } from "../../game/hood-eye.js";
import { createWeatherScene } from "../../render/weather-scene.js";
import { plainWeather, weatherLook, isUnderwater, waterOffsetFt } from "../../game/weather.js";
import { POOL_STRENGTH, beaconLamps, beaconPools, beamAir, beamContrast, headlightPool, lampsAtStart, nearestBeaconPools, roofPool, weatherLamps } from "../../game/truck-lights.js";
import { nightGlowShare } from "../../game/lighting-settings.js";
import { nightScene } from "../../game/lighting.js";
import { loadFont } from "../../render/bitmap-text.js";
import { createCaption } from "../../render/caption.js";
import { createNameTags } from "../../render/name-tags.js";
import { nameLabel, nextNamesMode } from "../../game/names.js";
import { createWaterEffects, createWaterSurface } from "../../render/water-effects.js";
import { lakeMeshes } from "../../render/lakes.js";
import { waterLevelAt } from "../../game/lakes.js";
import { createTireEffects } from "../../render/tire-effects.js";
import { createCrushedCarScene } from "../../render/crushed-cars.js";
import { coverFor, echoTaps, surfaceFamily } from "../../game/sound-model.js";
import { standOnFt } from "../../game/ice.js";
import { ON_GROUND_FT, replayContacts } from "../../game/replay-effects.js";
import { formatRaceTime } from "../../game/race-setup.js";
import { createTrackWorld, setNormalMapStrength, disposeObject, moveObjects, skyColor, skyOf, updateTrackWorld, placeSky } from "../../render/track-scene.js";
import { createTruckObject, hullPointsOf } from "../../render/truck-object.js";
import { nearestCopy, toSceneMatrix, worldFtOf, wrapFt } from "../../shared/scene-frame.js";
import { createStartLamps } from "../../render/start-lamps.js";
import { createTrackLights } from "../../render/track-lights.js";
import { conformPose, createRelief, tireRadiusFt } from "../../game/terrain-relief.js";
import { trackVisuals, visualSettings } from "../../game/visuals.js";
import { applyGraphics, drawnPixelRatio } from "../../game/graphics.js";
import { graphicsHardware } from "../../app/graphics-hardware.js";
import { createScenery } from "../../render/scenery.js";
import { setLightsInFog } from "../../render/atmosphere.js";
import { createFpsCounter } from "../fps-counter.js";
import { saveSettings, tileOverlapOf } from "../../app/settings.js";
import { liftWatermark } from "../watermark.js";
import { createFlyController } from "../fly-controller.js";
import { LOOK_BACK_KEY, cameraWheelDelta, createCameraLook, lookOptions, looksWith, turnedTarget } from "../../game/camera-look.js";
import { enableSunShadows } from "../../render/sun-shadows.js";
import { createExtensionScene } from "../../render/extensions/loader.js";
import { GRASS_RADII, grassLevel } from "../../render/evo-grass.js";
import { createGpuPacer } from "../../render/gpu-pacer.js";
import { createFrameLimiter, limitIntervalMs } from "../../render/frame-limit.js";
import { createAudio } from "../../audio/audio-engine.js";
import { createTruckAudio } from "../../audio/truck-audio.js";
import { createWorldAudio } from "../../audio/world-audio.js";
import { createReplaySound } from "../../game/replay-sound.js";
import { createReplayGates } from "../../game/replay-gates.js";
import { createBoxSolid, createCoverTest, groundBoxGrids } from "../../game/ground-boxes.js";
import { createCameraDecks } from "../../game/camera-decks.js";
import { screenSampled } from "../../game/aa.js";
import { msg } from "../../game/strings.js";
import { listedTruck, truckStem } from "../../shared/truck-files.js";

/** A terrain cell's side: the draw distance is set in cells. */
const TERRAIN_CELL_FT = 32;

export default async function mount(container, context, { replay, namesMode: startNames = 0 }) {
  const t = context.t;
  const back = () => context.router.back();
  const view = el("section", { class: "race-view replay-view" });
  container.append(view);
  let disposed = false;
  const cleanups = [];
  const unmount = () => { disposed = true; for (const f of cleanups.reverse()) f(); };
  if (!replay?.records?.length) {
    view.append(el("p", { class: "race-loading-text" }, t("There is no replay to show.")), el("button", { onclick: back }, t("Back")));
    return { unmount };
  }
  const loading = el("div", { class: "race-loading" }, el("p", { class: "race-loading-text" }, t("Loading the replay…")));
  view.append(loading);

  const catalog = await context.assets.call("catalog").catch(() => ({ tracks: [], trucks: [] }));
  // The race's own track (race.js); a .RPL file names the track's file alone: by its WORLD\ path, or by its file (a Terminal Velocity, Fury3 or Hellbender level is under LEVELS\).
  const trackInfo = trackByKey(catalog.tracks, replay.track) ?? replayTrack(catalog.tracks, replay.level);
  const path = trackInfo.path;
  const truckFiles = replay.vehicles.map((v) => v.truck.toUpperCase());
  // Auto picks again for this machine. A stored preset writes its own switches (game/graphics.js).
  applyGraphics(context.settings, graphicsHardware());
  // Before any material is made: whether the light the port drew from the start is dimmed in the fog.
  setLightsInFog(visualSettings(context.settings).weather);
  // Dust, tracks, sparks and sun shadows read off the film ("Replay effects", docs/VISUALS.md); off, a replay is drawn as it first was.
  const replayFx = visualSettings(context.settings).replay;
  const build = await context.assets.call("trackRender", {
    evoForest: context.settings.evoForest !== false,
    mtm1: { sky: context.settings.mtm1EarthSky === true }, tileOverlap: tileOverlapOf(context.settings),
    path, scope: trackInfo.scope, detailLevel: replay.detailLevel ?? context.settings.detailLevel, raceType: trackInfo.raceType ?? "circuit", truckFiles, weather: replay.weather,
    // A replay's weather never changes, so the puddle map is built only for one recorded in Rain.
    visuals: trackVisuals(context.settings, { weather: replay.weather ?? 0, weatherMask: 0 }),
    smoothTiles: context.settings.look === "enhanced",
    // Sun shadows are drawn: a 4x4 Evolution level's painted ones are left off (worker/evo-track-build.js).
    sunShadows: context.settings.look === "enhanced" && replayFx,
  }).catch((err) => { loading.textContent = t("The replay's track could not be built: <<1>>", err.message); return null; });
  if (disposed || !build) return { unmount };
  // The world's size (8192 ft, or a track format version 6 world's: docs/EXTENSIONS.md).
  const worldFt = worldFtOf(build);
  loading.hidden = true;

  const [messageFont, hudFont, effectsArt] = await Promise.all([loadFont(context.assets, "FNT2_480"), loadFont(context.assets, "FNT1_480"), context.assets.call("effectsArt").catch(() => null)]);
  const look = context.settings.look === "enhanced" ? "enhanced" : "classic";
  const canvas = el("canvas", { class: "race-canvas" });
  view.prepend(canvas);
  // Samples on the screen's own picture only where the scene is drawn straight onto it (game/aa.js `screenSampled`).
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: screenSampled(context.settings) });
  renderer.setPixelRatio(drawnPixelRatio(window.devicePixelRatio, context.settings.renderScale));
  // A frame waits for the graphics card as the race's do (render/gpu-pacer.js).
  const pacer = createGpuPacer(renderer.getContext());
  const limiter = createFrameLimiter();
  const scene = new THREE.Scene();
  const drawDistance = Math.max(16, Math.min(256, context.settings.drawCells ?? 128)) * TERRAIN_CELL_FT;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, drawDistance);
  const background = skyColor(build.sky);
  scene.background = background;
  scene.fog = new THREE.Fog(background, 2500, 7000);
  const v = build.sunVector ?? [46333, -46333, 0];
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-v[0], -v[1], v[2]).normalize();
  const sunTravel = sun.position.clone().negate();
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
  const extensionScene = createExtensionScene(scene, world, replay.extension);
  // Top-crush cars that dent where the tires press them (Options, "Realistic car crushing"), from the film's own trucks.
  const crushedCars = createCrushedCarScene(scene, world, { worldFt });
  let crushClock = 0;
  cleanups.push(() => { extensionScene.dispose(); crushedCars?.dispose(); disposeObject(scene); renderer.dispose(); });

  let shadows = null;
  const playback = createPlayback(replay, { boxes: build.replayBoxes ?? null, worldFt });
  // The size a mode raced its trucks at (Tiny trucks); a replay's file does not keep it.
  const truckScale = replay.truckScale ?? 1;
  const drawn = replay.vehicles.map((vehicle) => {
    const model = build.truckModels[vehicle.truck.toUpperCase()];
    if (!model) return null;
    const object = createTruckObject(model, model.anchors, look, { richLamps: visualSettings(context.settings).lamps, scale: truckScale, lighting: context.settings.lighting });
    scene.add(object.object);
    const hubs = truckScale === 1 ? model.anchors : model.anchors.map((h) => h && h.map((v) => v * truckScale)), tire = scaleTire(model.tire, truckScale);
    return { ...object, model, hubs, tireRadius: tireRadiusFt(model.parts.tireRight ?? model.parts.tireLeft) * truckScale, wheels: wheelShare(tire), tread: treadShare(tire) };
  });
  const terrain = terrainOfBuild(build);

  // Sound: the engines and gears rebuilt from the film (game/replay-sound.js), and the track's ambience and music. In a
  // race's instant replay the race is paused under it: its ambience and music play on, its trucks are hushed, and its
  // mixer goes back to paused after.
  const inRace = !!context.replayInRace;
  if (!inRace) context.menuMusic?.stop();
  const sharedAudio = context.menuAudio ?? createAudio(context.assets, context.settings.sound);
  const audio = sharedAudio.scoped?.() ?? sharedAudio;
  const ambience = await context.assets.call("ambience", { number: trackInfo.ambientSound ?? 0 }).catch(() => null);
  if (disposed) return { unmount };
  const worldAudio = createWorldAudio(audio, {
    ambient: inRace ? null : ambience, cues: ambience, weather: replay.weather ?? 0, music: inRace ? null : build.musicName ?? null, objects: build.soundObjects,
    hitInfo: new Map((build.sim.boxes ?? []).map((b) => [b.sitIndex, { hitSound: b.hitSound, type: b.type }])),
    musicOff: () => !!context.jukebox?.on, worldFt,
  });
  // The jukebox plays on in the track's music's place (audio/jukebox.js).
  const unwatchJukebox = context.jukebox?.subscribe(() => worldAudio.refreshMusic()) ?? (() => {});
  // Every truck is heard from where it is, the watched one too: the camera, not truck 0, is the ear (a free camera
  // flies away from them all).
  // The echo under cover, as in the race (game/sound-model.js `echoTaps`): from the ground boxes and, on a track of
  // models, a drivable model over where each truck is; under water as the camera is.
  const boxCover = createCoverTest(groundBoxGrids(build.sim, build.worldCells ?? 256));
  // Made the first time it is asked (the view's mesh is built further on).
  let meshCover;
  const meshAbove = (x, y, z) => !!(meshCover ??= viewMesh ? meshCoverTest(viewMesh, ground) : null) && meshCover(x, y, z);
  let earUnder = false;
  const truckAudio = createTruckAudio(audio, {
    count: replay.vehicles.length, player: -1, kookyHorn: !!context.settings.kookyHorn, mtm1Sounds: !!context.settings.mtm1Sounds, settings: () => context.settings,
    engineSounds: drawn.map((d) => d?.model.engineSounds),
    echoAt: (i, pos) => {
      const level = plainWeather(replay.weather ?? 0) === 5 ? null : waterLevelAt(build.lakes, pos[0], pos[2], build.waterLevelFt ?? null);
      return echoTaps({ pos, covered: coverFor(pos, { boxes: boxCover, meshAbove }), sourceUnder: level !== null && pos[1] < level, listenerUnder: earUnder });
    },
  });
  const replaySound = createReplaySound(drawn.map((d) => d?.tireRadius ?? 2.75));
  // The checkpoint and lap sounds, found from the film (game/replay-gates.js); a Summit Rumble has none.
  const gates = createReplayGates(trackInfo.raceType === "summit" ? [] : build.sim.checkpoints ?? []);
  const listenerForward = new THREE.Vector3();
  const lastHeight = [];
  /** The effects are heard only while the film plays forward; paused, scrubbed or rewound, the music alone. */
  let effectsOn = null;
  const hearEffects = (on) => { if (on !== effectsOn) { effectsOn = on; audio.setEffectsPaused?.(!on); } };
  audio.resume();
  const resumeAudio = () => audio.resume();
  window.addEventListener("keydown", resumeAudio);
  window.addEventListener("pointerdown", resumeAudio);
  cleanups.push(() => {
    window.removeEventListener("keydown", resumeAudio);
    window.removeEventListener("pointerdown", resumeAudio);
    unwatchJukebox();
    worldAudio.dispose();
    truckAudio.dispose();
    audio.stopAll?.();
    // A paused race's mixer goes back to paused; a network race that ran on under the replay keeps its effects.
    audio.setEffectsPaused?.(inRace && !context.replayRaceRunning);
    if (!inRace) context.menuMusic?.start();
  });
  // With "Smooth terrain" the ground drawn is not quite the ground the trucks were recorded on (game/terrain-relief.js):
  // what follows the ground follows the drawn one, and the drawn trucks are seated on it.
  const relief = build.relief ? createRelief({ heights: build.heights ?? build.heightsFt, ...build.relief }) : null;
  const bareGround = relief ? relief.heightAt : groundHeightFn(terrain);
  const iceLevel = plainWeather(replay.weather ?? 0) === 5 ? build.waterLevelFt ?? null : null;
  let seat = null;
  // The port's own weather, ground and water, each where its switch is on (render/scenery.js; docs/VISUALS.md).
  const scenery = createScenery({
    scene, camera, world, sun, build, settings: context.settings, ground: bareGround, relief,
    ambient: ambientLight, renderer, look,
  });
  for (const truck of drawn) if (truck) scenery.gloss?.dress(truck.object);
  // Seated on the ground as its mesh is drawn (render/scenery.js `groundAt`), against the game's own ground under the wheel.
  seat = relief ? { simAt: relief.simAt, simSlopeAt: relief.simSlopeAt, offsetAt: (x, z) => scenery.groundAt(x, z) - relief.simAt(x, z) } : null;
  // The shade each truck keeps the sky's light off (render/contact-shade.js); a truck whose model is missing has none.
  const shaded = drawn.map((truck, i) => (truck ? i : -1)).filter((i) => i >= 0);
  const contactShade = scenery.contactShade(shaded.map((i) => ({ hubs: drawn[i].hubs, radius: drawn[i].tireRadius })));
  if (contactShade) cleanups.push(() => contactShade.dispose());
  cleanups.push(() => scenery.dispose());
  // The drawn ground, and the snow lying on it.
  const ground = scenery.surfaceAt;
  // On a track made for CP4 the views stand on its meshes near what they watch (game/mesh-ground.js).
  const viewMesh = meshGroundFromBuild(build, { terrainHeight: (x, z) => ground(x, z), wrapDelta: (d) => d - worldFt * Math.round(d / worldFt), worldFt });
  let viewRefY = 0;
  const viewGround = viewGroundOn(viewMesh, ground, () => viewRefY);
  // What the external views see through on meshes: nothing (game/mesh-ground.js `viewBlocked`).
  const viewSight = viewBlocked(viewMesh);
  // The race's surface models (CP4 beta 0.54 hotfix 4's chase cameras, game/surface-models.js), when the replay was made
  // here and kept them (a .rpl file does not carry them).
  const surfaceModels = surfaceModelsFromBuild(build, replay.surfaceBoxes, {
    terrainHeight: (x, z) => ground(x, z), wrapDelta: (d) => d - worldFt * Math.round(d / worldFt), worldFt,
  });
  const surfaceSight = surfaceModels ? (from, to) => surfaceModels.segmentHit(from, to) : null;
  const chaseSight = cameraSight(surfaceSight, loopPlatesFromBuild(build, replay.loopBoxes), worldFt);
  // The bridges Hill Following reads (game/camera-decks.js), made the first time a view asks.
  let cameraDecks = null;
  const deckAt = (x, z, ceiling) => (cameraDecks ??= createCameraDecks({
    sim: build.sim, grids: groundBoxGrids(build.sim, build.worldCells ?? 256), mesh: surfaceModels ?? viewMesh, worldFt,
    meshed: (b, i) => !!replay.surfaceBoxes?.includes(i) || (!!build.sim.cp4Track && !!build.sim.collisionSoups?.[b.modelName]),
  }))(x, z, ceiling);
  const trackLights = createTrackLights(scene, build.trackLights, ground, { shafts: visualSettings(context.settings).lamps, worldFt });
  if (trackLights) cleanups.push(() => trackLights.dispose());
  // The start gantry's lamps, with "Truck lamps" (render/start-lamps.js): a replay is of the race, so the green is lit.
  const startLamps = visualSettings(context.settings).lamps ? createStartLamps({ world, scene, dark: !!weatherLook(replay.weather ?? 0)?.headlights }) : null;
  if (startLamps) { startLamps.set(false); cleanups.push(() => startLamps.dispose()); }
  // Each truck's pool, for its lamps' colour (the pools stand where the game puts them, a second pool from its roof lamps by them), and with "Truck lamps" its
  // beacons (game/truck-lights.js `headlightPool`, `beaconLamps`).
  const replayPools = drawn.map((d) => (d ? headlightPool(d.model.lights ?? []) : null));
  const replayRoofPools = drawn.map((d) => (d ? roofPool(d.model.lights) : null));
  const replayBeacons = drawn.map((d) => (d && visualSettings(context.settings).lamps ? beaconLamps(d.model) : []));
  const weatherScene = createWeatherScene({
    scene, camera, world, sun, ambient: ambientLight, skyAverage: background, look, drawDistance, backdrops: !!context.settings.backdrops, art: effectsArt,
    beacons: replayBeacons.some((b) => b.length), roofLamps: replayRoofPools.some(Boolean), richLamps: visualSettings(context.settings).lamps,
    lens: scenery.lens, lighting: context.settings.lighting, nightGlow: nightGlowShare(context.settings.nightGlow),
    onSun: (_, shadow) => shadows?.follow(sun, shadow), onLightning: () => { if (playing && rate > 0) worldAudio.thunder(); },
    volume: scenery.volume, groundSurface: scenery.groundSurface, groundTexture: scenery.groundTexture, lightRig: scenery.lightRig,
    groundDetail: scenery.groundDetail, dressGround: scenery.dressGround, gloss: scenery.gloss, water: scenery.water,
  });
  weatherScene.set(replay.weather ?? 0);
  cleanups.push(() => weatherScene.dispose());
  // The enhanced look's sun shadows, as in the race.
  if (look === "enhanced" && replayFx) {
    shadows = enableSunShadows({ renderer, scene, camera, world, sun, trucks: drawn.filter(Boolean).map((truck) => truck.object), natural: !!scenery.lightRig,
      shadowShells: context.settings.cp4ShadowShells !== false, vegetationShadows: context.settings.cp4VegetationShadows !== false });
    shadows.follow(sun, scenery.lightRig?.rig?.shadow ?? 1);
    cleanups.push(() => shadows?.dispose?.());
  }
  // Every copy of the world has its own water plane (render/track-scene.js): they bob and are surfaced together.
  const waters = [];
  world.traverse((object) => { if (object.name === "water") waters.push(object); });
  const waterFx = createWaterEffects({ worldFt, scene, art: effectsArt, levelFt: build.waterLevelFt ?? null, ground, legacyIce: !scenery.water, blobs: !scenery.particles, rings: !scenery.particles && !scenery.water, lakes: build.lakes ?? null });
  cleanups.push(() => waterFx.dispose());
  /*
    Dust, tracks, spray and sparks, as in the race (render/tire-effects.js). A replay records where each truck was and
    how it lay, and nothing of its wheels or of what it struck (game/replay.js), so those are read off the picture: a
    wheel is on the ground when its tread is at it, and the hull scrapes where one of its points is down on the ground
    (game/replay-effects.js). What the ground is made of is the level's own.
  */
  // In the dark a shower of sparks lights what is about it.
  // The drivable meshes the tires stand on: a CP4 track's, else the surface models (race.js `effectsMesh`).
  const effectsMesh = viewMesh ?? surfaceModels;
  const tireFx = replayFx ? createTireEffects({ scene, art: effectsArt, ground, floor: effectsMesh ? (x, z, y) => effectsMesh.surfaceBelow(x, (y ?? viewRefY) + 3, z, 40) ?? (scenery.floorAt ? scenery.floorAt(x, z, y) : ground(x, z)) : scenery.floorAt, mesh: effectsMesh ? (x, z, y) => effectsMesh.surfaceBelow(x, y + 3, z, 40) : null, count: drawn.length, rich: scenery.particles, greyDust: !!context.settings.greyDust, dark: !!weatherLook(replay.weather ?? 0)?.headlights }) : null;
  cleanups.push(() => tireFx?.dispose());
  window.__openmtm2Replay = { scene, camera, renderer, tireFx };
  cleanups.push(() => { delete window.__openmtm2Replay; });
  const surfaces = !build.sim?.dirtEverywhere && build.sim?.clr && build.sim?.textureValues ? mtm2Sim.createSurfaceMap(new Uint16Array(build.sim.clr), new Int32Array(build.sim.textureValues), build.worldCells ?? 256) : null;
  // A level with no surface table (`dirtEverywhere`) is Dirt everywhere, as the race's simulation has it.
  const madeOf = surfaces || build.sim?.dirtEverywhere ? mtm2Sim.createTerrainGround(terrain, surfaces, plainWeather(replay.weather ?? 0), build.waterLevelFt ?? null) : null;
  const effectFlags = () => ({ dust: dustLevel(context.settings), tracks: context.settings.tireTracks !== false, sparks: sparkLevel(context.settings), splash: context.settings.waterSplash !== false });
  const contacts = drawn.map(() => new Map());
  /** What a truck at game (x, y, z) stands on: a bridge's deck, the ground, or in Snow the ice over the level's water. */
  const standOn = (x, z, y) => standOnFt(scenery.floorAt(x, z, y), replay.weather ?? 0, build.waterLevelFt ?? null);
  /**
   * Each wheel of truck `i`, as the race's simulation would have it: its hub, whether it is on the ground, and the
   * surface value under it. A wheel on something standing over the ground (a deck more than half a foot over the
   * terrain) never takes the terrain's water (OpenMTM2's own rule, OpenPhotex `objectSurfaceValue`; docs/MTM2_PHYSICS.md 2.4).
   */
  const wheelsOf = (i) => [0, 1, 2, 3].map((k) => {
    const hub = drawn[i].tireHub(k), onGround = hub[1] - drawn[i].tireRadius - standOn(hub[0], hub[2], hub[1]) < ON_GROUND_FT;
    let surface = madeOf ? madeOf.surface(hub[0], hub[1] + 100, hub[2]) : -1;
    if (madeOf && onGround && scenery.floorAt(hub[0], hub[2], hub[1]) > madeOf.height(hub[0], hub[2]) + 0.5) surface = mtm2Sim.objectSurfaceValue(surface);
    return { hub, onGround, surface };
  });
  /** The type most of a truck's wheels on the ground stand on (ties to the lower wheel number), or null with none down. */
  const mostlyOn = (wheels) => {
    const counts = new Map();
    for (const w of wheels) if (w.onGround && w.surface >= 0) counts.set(mtm2Sim.surfaceType(w.surface), (counts.get(mtm2Sim.surfaceType(w.surface)) ?? 0) + 1);
    let type = null, most = 0;
    for (const [t, n] of counts) if (n > most) { type = t; most = n; }
    return type;
  };
  let filmClock = null;
  const waterSurface = scenery.water ?? createWaterSurface(waters, effectsArt, look);
  if (!scenery.water) cleanups.push(() => waterSurface?.dispose());
  // Community Patch 4's lakes take the game's frames too where the port's own water is off (render/lakes.js); they do not bob.
  const lakeSurface = scenery.water ? null : createWaterSurface(lakeMeshes(world), effectsArt, look);
  if (lakeSurface) cleanups.push(() => lakeSurface.dispose());
  const caption = createCaption(messageFont);
  view.append(caption.element);
  // The toggleable FPS counter, in the top right.
  const fpsCounter = createFpsCounter({ visible: !!context.settings.fpsCounter });
  view.append(fpsCounter.element);

  const names = replay.vehicles.map((x) => x.driver);
  // The list names each driver with its truck ("Mark, Bigfoot").
  const truckTitle = (file) => listedTruck(catalog.trucks, file)?.name ?? truckStem(file);
  // The Names key (N, game/names.js) writes the trucks' and drivers' names over the trucks, as in the race.
  const nameTags = createNameTags(replay.vehicles.length, hudFont);
  view.append(nameTags.element);
  // A truck behind a hill or a building has no name tag (game/name-sight.js).
  nameTags.setSight({ height: ground, worldFt, boxes: build.sim.boxes });
  const replayEntrants = replay.vehicles.map((x) => ({ file: x.truck, name: x.driver }));
  let namesMode = startNames;
  let focus = Math.max(0, Math.min(drawn.length - 1, 0));
  let viewMode = CAMERA_MODES[context.settings.view]?.id ?? 2;
  if (viewMode === 0) viewMode = 1;
  // The Camera key's views: the game's ten, with the Hood after the cockpit as Community Patch 4 has it.
  const replayViews = withHood(CAMERA_MODES.map((m) => m.id), true);
  const headOf = (file) => listedTruck(catalog.trucks, file)?.driverHead ?? null;
  let turn = 0, zoom = 1;
  let clock = 0, rate = 1, playing = true;
  const chase = createChaseCamera();
  const boxSolid = createBoxSolid(groundBoxGrids(build.sim, build.worldCells ?? 256));
  /** Where the watched truck was last drawn: the picture's place in its own unbroken space. */
  let drawAnchor = null;
  const straights = build.sim.course, centroid = courseCentroid(straights);
  const cockpitEye = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }, scratchScale = new THREE.Vector3();

  // Damage is replayed from the codes: a zone that appears or worsens is pushed in; going back repairs the body first.
  const applied = replay.vehicles.map(() => 0);
  function syncDamage(i, code) {
    const truck = drawn[i];
    if (!truck || code === applied[i]) return;
    const worse = damageZones(code).some(([zone, level]) => level > mtm2Sim.zoneLevel(applied[i], zone));
    const better = damageZones(applied[i]).some(([zone, level]) => level > mtm2Sim.zoneLevel(code, zone));
    if (better) { truck.repair(); applied[i] = 0; }
    if (worse || better) {
      // Smoothed once for them all (render/truck-object.js `dents`).
      truck.dents(() => {
        for (const [zone, level] of damageZones(code)) {
          if (level <= mtm2Sim.zoneLevel(applied[i], zone)) continue;
          for (let n = 0; n < DENT_STEPS; n++) truck.dent(zone, level);
        }
      });
    }
    applied[i] = code;
  }

  const say = (text, seconds = 2) => caption.show(text, seconds);
  // "Chase Far (MTM2) of Ann": the view's name with its camera systems, as the race's captions (game/cameras.js
  // `cameraDisplayName`, OpenMetalCrush PR #20 by och-dx).
  const announceView = () => say(t("<<1>> of <<2>>", cameraDisplayName(cameraMode(viewMode), t), names[focus] ?? ""));

  // The VCR controls.
  const time = el("span", { class: "replay-time" }, "00:00.00");
  const speed = el("span", { class: "replay-speed" }, "");
  const scrub = el("input", { type: "range", min: 0, max: 1000, value: 0, "aria-label": t("Position"), class: "replay-scrub" });
  scrub.addEventListener("input", () => { clock = (Number(scrub.value) / 1000) * playback.duration; playing = false; refreshButtons(); });
  const button = (label, title, onclick) => el("button", { type: "button", title: t(title), "aria-label": t(title), onclick }, label);
  const playButton = button("⏸", msg("Play or pause (Space)"), () => toggle());
  const toggle = () => { playing = !playing; if (playing && clock >= playback.duration) clock = 0; refreshButtons(); };
  const setRate = (step) => {
    const index = RATES.indexOf(Math.abs(rate)) + step;
    rate = Math.sign(rate || 1) * RATES[Math.max(0, Math.min(RATES.length - 1, index))];
    refreshButtons();
  };
  const rewind = () => { rate = -Math.abs(rate); playing = true; refreshButtons(); };
  const forward = () => { rate = Math.abs(rate); playing = true; refreshButtons(); };
  const stepFrame = (n) => { playing = false; clock = Math.max(0, Math.min(playback.duration, (Math.round(clock / FRAME_SECONDS) + n) * FRAME_SECONDS)); refreshButtons(); };
  function refreshButtons() {
    playButton.textContent = playing ? "⏸" : "▶";
    speed.textContent = playing ? `${rate < 0 ? "◀" : "▶"} ${Math.abs(rate)}x` : t("paused");
  }
  const truckSelect = el("select", { "aria-label": t("Truck"), onchange: (e) => { focus = Number(e.target.value); chase.reset(); announceView(); } },
    ...names.map((n, i) => el("option", { value: i }, `${i + 1}. ${n}, ${truckTitle(replay.vehicles[i].truck)}`)));
  const viewSelect = el("select", { "aria-label": t("Camera"), onchange: (e) => { viewMode = Number(e.target.value); announceView(); } },
    ...replayViews.map(cameraMode).map((m) => el("option", { value: m.id, selected: m.id === viewMode }, cameraDisplayName(m, t))));
  /**
   * Save the whole replay, or (`ring`) only its last 2240 records, as many as the game's own replay holds. A longer file
   * overruns MTM2's ring (its reader trusts the count, 0x565050); Community Patch 3's holds 524,288. Either way the
   * 16 Hz samples go after the records, where neither game reads.
   */
  const save = (ring = false) => {
    const out = ring ? classicTrucks(ringReplay(replay), catalog.trucks) : replay;
    // A destructible truck without a `.TRK` beside it is one the game cannot load.
    if (!out) { say(t("Not saved: Monster Truck Madness 2 cannot load a .TR2 truck that has no .TRK."), 4); return; }
    const link = el("a", { href: URL.createObjectURL(new Blob([writeMtmReplay(out)], { type: "text/plain" })), download: `${replay.level.replace(/\.sit$/i, "")}.rpl` });
    document.body.append(link); link.click(); link.remove();
    say(t("Replay saved"));
  };
  // Free mouse look on the outside cameras: off unless ticked, so a mouse moved over the picture leaves the camera be.
  const freeLookToggle = el("label", { class: "replay-toggle", title: t("The mouse looks round on the outside cameras") },
    el("input", { type: "checkbox", checked: !!context.settings.replayFreeLook, onchange: (e) => {
      context.settings.replayFreeLook = e.target.checked;
      saveSettings(context.settings);
      if (!e.target.checked) mouseLook.reset();
      e.target.blur();
    } }), t("Free mouse look"));
  const controls = el("div", { class: "replay-controls" },
    button("⏮", msg("To the start (Home)"), () => { clock = 0; }),
    button("⏪", msg("Rewind (R)"), rewind),
    button("◀|", msg("Frame back (,)"), () => stepFrame(-1)),
    playButton,
    button("|▶", msg("Frame forward (.)"), () => stepFrame(1)),
    button("⏩", msg("Fast forward (F)"), forward),
    button("⏭", msg("To the end (End)"), () => { clock = playback.duration; }),
    button("−", msg("Slower ([)"), () => setRate(-1)), button("+", msg("Faster (])"), () => setRate(1)),
    scrub, time, speed, truckSelect, viewSelect,
    button(t("Free camera"), msg("Fly the camera free, as a spectator (B)"), (e) => { setFlying(!flyer.enabled); e.currentTarget.blur(); }),
    freeLookToggle,
    button(t("Save"), msg("Save the whole replay as a .rpl file with OpenMTM2's extra detail: OpenMTM2 and Community Patch 3 play it all back; Monster Truck Madness 2 itself cannot load one this long"), () => save(false)),
    button(t("Save to classic MTM2"), msg("Save the last 2240 records as a .rpl file, as much as Monster Truck Madness 2 itself plays back"), () => save(true)),
    button(t("Hide"), msg("Hide this bar (H); H shows it again"), () => showControls(false)),
    button(t("Close"), msg("Back (Esc)"), back));
  // The bar hidden, for a clean picture (CP4 beta 0.56's Hide; its key there, Tab, changes the truck here).
  const showControls = (on) => {
    controls.hidden = !on;
    if (!on) say(t("Press H to show the controls"));
  };
  view.append(controls);
  // Without a keyboard, a touch on the picture brings the bar back.
  canvas.addEventListener("pointerdown", (e) => { if (controls.hidden && e.pointerType === "touch") showControls(true); });
  refreshButtons();
  // The version mark sits over the controls' bar, not under it.
  const controlsSize = new ResizeObserver(() => liftWatermark(controls.offsetHeight));
  controlsSize.observe(controls);
  cleanups.push(() => { controlsSize.disconnect(); liftWatermark(0); });

  const keyMap = mergeBindings(context.settings.bindings);
  const held = new Set();
  const onKey = (e) => {
    held.add(e.code);
    if (e.code === LOOK_BACK_KEY) e.preventDefault();
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.code === "KeyB" && !e.repeat) { setFlying(!flyer.enabled); return; }
    if (e.code === "KeyH" && !e.repeat) { showControls(controls.hidden); return; }
    if (e.code === "Escape") back();
    else if (e.code === "Space") { e.preventDefault(); toggle(); }
    else if (e.code === "Comma") stepFrame(-1);
    else if (e.code === "Period") stepFrame(1);
    else if (e.code === "BracketLeft") setRate(-1);
    else if (e.code === "BracketRight") setRate(1);
    else if (e.code === "KeyR") rewind();
    else if (e.code === "KeyF") forward();
    else if (e.code === "Home") clock = 0;
    else if (e.code === "End") clock = playback.duration;
    else if (e.code === "Tab") { e.preventDefault(); focus = (focus + (e.shiftKey ? drawn.length - 1 : 1)) % drawn.length; truckSelect.value = String(focus); chase.reset(); announceView(); }
    else if ((keyMap.camera.includes(e.code) || modeForShortcut(e) !== null) && !e.repeat) { if (modeForShortcut(e) !== null) e.preventDefault(); viewMode = modeForShortcut(e) ?? nextInList(viewMode, replayViews, e.shiftKey); viewSelect.value = String(viewMode); announceView(); }
    else if (keyMap.names?.includes(e.code) && !e.repeat) namesMode = nextNamesMode(namesMode);
    else if (keyMap.fps?.includes(e.code) && !e.repeat) {
      context.settings.fpsCounter = fpsCounter.toggle();
      saveSettings(context.settings);
    }
  };
  const onKeyUp = (e) => held.delete(e.code);
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKeyUp);
  cleanups.push(() => { window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKeyUp); });
  /*
    The mouse as in a race (game/camera-look.js): moving it looks round, the wheel zooms each view, Backspace held looks
    back. B flies the camera free, as a watched race's spectator does (ui/fly-controller.js).
  */
  const mouseLook = createCameraLook(() => lookOptions(context.settings));
  const flyer = createFlyController({ worldFt,
    canvas, settings: context.settings, save: () => saveSettings(context.settings), course: build.sim.course ?? [], courseOpen: !!build.sim.courseOpen,
    groundAt: bareGround, say, baseFov: fovFor(1, fovBase(context.settings)), font: messageFont, t,
  });
  view.append(flyer.element);
  cleanups.push(() => flyer.dispose());
  const flyTarget = new THREE.Vector3();
  const setFlying = (on) => {
    if (flyer.enabled === !!on) return;
    if (on) {
      camera.getWorldDirection(flyTarget);
      flyer.place([camera.position.x, camera.position.y, -camera.position.z], Math.atan2(flyTarget.x, -flyTarget.z), Math.asin(Math.max(-1, Math.min(1, flyTarget.y))));
      flyer.setEnabled(true);
      flyer.announce();
    } else {
      flyer.setEnabled(false);
      lastView = -1;
      announceView();
    }
  };
  // The wheel zooms every view, the cockpit's lens too, with "Enable Mouse Wheel Zoom" (game/camera-look.js
  // `cameraWheelDelta`, OpenMetalCrush PR #20 by och-dx).
  const onWheel = (e) => {
    if (flyer.enabled) return;
    e.preventDefault();
    const dy = cameraWheelDelta(context.settings, e.deltaY);
    if (dy !== null && viewMode !== HOOD_MODE.id) mouseLook.wheel(viewMode, dy);
  };
  // The RaceCam (4) frames the truck itself: the mouse does not turn it.
  const onLookMove = (e) => { if (context.settings.replayFreeLook && !flyer.enabled && viewMode !== 0 && viewMode !== 4 && looksWith(lookOptions(context.settings), e.buttons)) mouseLook.move(e.movementX ?? 0, e.movementY ?? 0); };
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("pointermove", onLookMove);
  cleanups.push(() => { canvas.removeEventListener("wheel", onWheel); canvas.removeEventListener("pointermove", onLookMove); });

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setSize(w, h, false);
    scenery.setSize(canvas.width, canvas.height);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  cleanups.push(() => observer.disconnect());
  resize();

  let lastView = -1, waterClock = 0, last = performance.now(), frameId = 0;
  const placeCamera = (pose, dt) => {
    if (flyer.enabled) {
      flyer.step(dt);
      if (flyer.apply(camera, flyTarget)) camera.updateProjectionMatrix();
      return;
    }
    if (viewMode !== lastView) {
      lastView = viewMode;
      chase.reset();
      mouseLook.reset();
      camera.fov = fovFor(viewMode, fovBase(context.settings));
      camera.updateProjectionMatrix();
    }
    mouseLook.setBack(held.has(LOOK_BACK_KEY));
    mouseLook.step(dt);
    if (viewMode === 0 || viewMode === HOOD_MODE.id) {
      const hood = viewMode === HOOD_MODE.id;
      const file = replay.vehicles[focus].truck.toUpperCase();
      const eye = hood ? hoodEye(build.truckModels[file], headOf(file)) ?? CP4_HOOD_DEFAULT : COCKPIT_EYE;
      const body = new THREE.Matrix4().fromArray(toSceneMatrix(pose.matrix, pose.pos)).scale(new THREE.Vector3().setScalar(truckScale));
      body.decompose(cockpitEye.position, cockpitEye.quaternion, scratchScale);
      camera.position.set(eye[0], eye[1], -eye[2]).applyMatrix4(body);
      camera.quaternion.copy(cockpitEye.quaternion);
      if (mouseLook.back) camera.rotateY(Math.PI);
      if (hood) {
        if (mouseLook.mouseYaw) camera.rotateY(mouseLook.mouseYaw);
        if (mouseLook.pitch) camera.rotateX(mouseLook.pitch);
        return;
      }
      // The cockpit's zoom is its lens (OMC camera_rig.rs `cockpit_zoomed_fov`).
      const fov = zoomToFov(mouseLook.zoom(0), fovFor(0, fovBase(context.settings)));
      if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
      return;
    }
    const yaw = pose.euler[2];
    // The course is in the simulation's world: these cameras are found there, then moved to where the picture is.
    const sim = [wrapFt(pose.pos[0], worldFt), pose.pos[1], wrapFt(pose.pos[2], worldFt)], off = [pose.pos[0] - sim[0], 0, pose.pos[2] - sim[2]];
    viewRefY = pose.pos[1];
    const stood = viewMode === 3 ? (centroid ? blimpCamera(sim, centroid) : blimpCameraNoCourse(sim, yaw, viewGround))
      : viewMode === 4 ? (raceCamera(straights, sim, pose.course ?? 0, viewGround) ?? blimpCameraNoCourse(sim, yaw, viewGround)) : null;
    const placed = clearStandingView(viewSight, pose.pos, stood && { ...stood, position: stood.position.map((v, k) => v + off[k]), target: stood.target.map((v, k) => v + off[k]) }, distanceZoom);
    const special = placed && { ...placed, target: turnedTarget(placed.position, placed.target, mouseLook.yaw, mouseLook.pitch), zoom: placed.zoom * mouseLook.zoom(viewMode) };
    const result = special ?? chase.update(viewMode, pose.pos, yaw, viewGround, dt, {
      speedFt: pose.speed ?? 0, turn, scale: zoom * mouseLook.zoom(viewMode), look: { yaw: mouseLook.yaw, pitch: mouseLook.pitch },
      clearFt: context.settings.cameraClearance ? CAMERA_CLEAR_FT : 0, solid: boxSolid, blocked: viewSight,
      surfaces: chaseSight, matrix: pose.matrix, followSlope: !!context.settings.cameraFollowSlope, advancedHill: !!context.settings.advancedFollowHill, balancedHill: !!context.settings.balancedFollowHill, roadHeight: ground, deck: deckAt, truckScale,
    });
    if (special) {
      const fov = zoomToFov(special.zoom, fovBase(context.settings));
      if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
    }
    camera.position.set(result.position[0], result.position[1], -result.position[2]);
    camera.lookAt(result.target[0], result.target[1], -result.target[2]);
  };

  const loop = (now) => {
    frameId = requestAnimationFrame(loop);
    // The frame rate limit (Options, Display; render/frame-limit.js), then the graphics card two frames behind: this one
    // is skipped, and the next takes its time.
    if (!limiter.take(now, limitIntervalMs(context.settings))) return;
    if (pacer.behind(now)) { limiter.reset(); return; }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (fpsCounter.visible !== !!context.settings.fpsCounter) fpsCounter.setVisible(!!context.settings.fpsCounter);
    fpsCounter.update(dt);
    if (playing) {
      clock += rate * dt;
      if (clock >= playback.duration) { clock = playback.duration; if (rate > 0) { playing = false; refreshButtons(); } }
      if (clock <= 0) { clock = 0; if (rate < 0) { playing = false; rate = Math.abs(rate); refreshButtons(); } }
    }
    // Arrow keys turn the camera round the truck and zoom it.
    if (held.has("ArrowLeft")) turn -= dt * 1.2;
    if (held.has("ArrowRight")) turn += dt * 1.2;
    if (held.has("ArrowUp")) zoom = Math.max(0.4, zoom / (1 + dt * 1.5));
    if (held.has("ArrowDown")) zoom = Math.min(6, zoom * (1 + dt * 1.5));
    const headlights = !!weatherLook(replay.weather ?? 0)?.headlights;
    const state = playback.at(clock);
    // The top-crush cars as crushed at this moment (OpenMTM2's crush block); a game's file has none and leaves them be.
    if (state.crush) world.userData.crush = state.crush;
    // The world is a torus: every truck is drawn at the copy nearest the one the camera is on.
    // The watched truck where it was last drawn (the picture's space has no seam), and the others beside it.
    const watched = state.trucks[focus] ?? state.trucks.find(Boolean);
    if (watched) {
      watched.pos = drawAnchor = nearestCopy(watched.pos, drawAnchor ?? watched.pos, worldFt);
      for (const pose of state.trucks) if (pose && pose !== watched) pose.pos = nearestCopy(pose.pos, watched.pos, worldFt);
    }
    // What the trucks throw up and leave behind moves with the film, as their flags do, and only forward: played back,
    // or jumped about in, nothing new is thrown.
    const filmDt = filmClock !== null && playing && rate > 0 ? Math.min(0.25, Math.max(0, clock - filmClock)) : 0;
    state.trucks.forEach((pose, i) => {
      if (!pose || !drawn[i]) return;
      // The axles rest on the truck's own hubs (the game does not record the suspension).
      const [fr, , rr] = drawn[i].hubs;
      pose.axles = [{ articulation: 0, travel: fr?.[1] ?? -4 }, { articulation: 0, travel: rr?.[1] ?? -4 }];
      const shown = seat ? conformPose(pose, seat, drawn[i].hubs, drawn[i].tireRadius, iceLevel) : pose;
      state.trucks[i] = shown;
      // The game records neither the brakes nor the lamp switch: the lamps are what the weather gave them.
      drawn[i].update(shown, camera, {
        dt: filmDt,
        lamps: lampsAtStart(weatherLamps(replay.weather ?? 0, headlights)), clockMs: clock * 1000, night: headlights, cockpit: false,
        air: beamAir(replay.weather ?? 0) * beamContrast(weatherLook(replay.weather ?? 0)?.light ?? 1), daylight: weatherLook(replay.weather ?? 0)?.light ?? 1,
      });
    });
    contactShade?.update(shaded.map((i) => state.trucks[i] ?? null), scenery.lightRig?.rig?.shadow ?? 1, iceLevel);
    // The sound follows the film forward; a jump starts each engine afresh where its truck then is.
    const forwardFilm = playing && rate > 0;
    const jumped = filmClock === null || Math.abs(clock - filmClock) > 0.5;
    if (jumped) { replaySound.reset(state.trucks); gates.reset(clock < 0.5); }
    const simPositions = state.trucks.map((pose) => (pose ? [wrapFt(pose.pos[0], worldFt), pose.pos[1], wrapFt(pose.pos[2], worldFt)] : null));
    if (!forwardFilm || jumped) { gates.follow(simPositions); lastHeight.length = 0; }
    filmClock = clock;
    hearEffects(forwardFilm);
    // Where each hull point comes down hard on the ground this frame (sparks, and the sound's knock).
    const hullHits = state.trucks.map((pose, i) => (filmDt > 0 && pose && drawn[i]
      ? replayContacts({ hull: (zone) => drawn[i].hullPoint(zone), ground: standOn, last: contacts[i], dt: filmDt }) : []));
    if (forwardFilm) {
      const listener = [camera.position.x, camera.position.y, -camera.position.z];
      const level = build.waterLevelFt ?? null, weatherId = replay.weather ?? 0;
      // What the picture tells of each truck for its sounds (game/replay-sound.js `extras`).
      const extras = state.trucks.map((pose, i) => {
        if (!pose || !drawn[i]) return null;
        const wheels = wheelsOf(i);
        const tires = wheels.map(({ onGround, surface }) => ({ onGround, surface }));
        // In water (0x41bbd0, as the race's): a hub under the water there (a CP4 lake's or the track's), or a wheel on
        // the ground on water or deep water; never in Snow.
        const inWater = plainWeather(weatherId) !== 5 && wheels.some(({ hub, onGround, surface }) => {
          const at = waterLevelAt(build.lakes, hub[0], hub[2], level);
          return (at !== null && hub[1] < at) || (onGround && surface >= 0 && [3, 13].includes(mtm2Sim.surfaceType(surface)));
        });
        const vy = filmDt > 0 && lastHeight[i] !== undefined ? (pose.pos[1] - lastHeight[i]) / filmDt : 0;
        lastHeight[i] = pose.pos[1];
        return {
          tires, vy, inWater,
          clearance: pose.pos[1] - ground(pose.pos[0], pose.pos[2]), impact: Math.max(0, ...hullHits[i].map((hit) => hit.force)),
        };
      });
      const sounds = replaySound.frame(state.trucks, filmDt, weatherId, extras);
      truckAudio.update(filmDt, state.trucks.map((pose, i) => (pose ? { current: { pos: pose.pos }, sound: sounds[i] } : { current: { pos: [0, 0, 0] }, sound: null })), listener, null);
      const moved = new Map(state.objects.map((o) => [o.sitIndex, o.pos]));
      worldAudio.update(filmDt, [wrapFt(listener[0], worldFt), listener[1], wrapFt(listener[2], worldFt)], moved);
      const passed = gates.pass(simPositions);
      if (passed[focus] === "lap") worldAudio.lapDone();
      else if (passed[focus] === "checkpoint") worldAudio.checkpoint();
    }
    const flags = effectFlags(), weatherNow = replay.weather ?? 0;
    if (tireFx) {
      tireFx.setWater(waters[0] ? waters[0].userData.levelFt + waters[0].position.y : null, build.lakes);
      tireFx.update({
        dt: filmDt, listener: [camera.position.x, camera.position.y, -camera.position.z], flags, noDust: plainWeather(weatherNow) === 4 || plainWeather(weatherNow) === 5,
        light: scenery.lightRig ? Math.min(1, weatherScene.lightLevel() * 1.15) : 1,
        weather: weatherNow, camera, lights: { sun, ambient: ambientLight, hemisphere: scenery.lightRig?.hemisphere ?? null },
        snowDown: scenery.groundSurface?.snowDown ?? 0, viewHeight: canvas.height,
        trucks: state.trucks.map((pose, i) => {
          if (!pose || !drawn[i]) return null;
          // A wheel is on the ground when its tread is at it, at the deck of a bridge it is on, or at the ice.
          const wheels = wheelsOf(i);
          const tires = pose.tires.map((tire, k) => ({ ...tire, onGround: wheels[k]?.onGround ?? false }));
          // What the wheels down stand on, as the race's effects take it; else the ground under the body.
          const type = mostlyOn(wheels) ?? (madeOf ? mtm2Sim.surfaceType(madeOf.surface(pose.pos[0], pose.pos[1] + 100, pose.pos[2])) : 0);
          return { object: drawn[i], pose: { ...pose, tires, forward: pose.speed }, surface: { family: surfaceFamily(type), type }, tires: null, radius: drawn[i].tireRadius, wheels: drawn[i].wheels, tread: drawn[i].tread };
        }),
      });
      // Where a hull point is down on the ground while the truck moves, it scrapes: sparks, clods or chips by what it scrapes on.
      if (filmDt > 0) {
        state.trucks.forEach((pose, i) => {
          if (!pose || !drawn[i]) return;
          for (const contact of hullHits[i]) tireFx.hit(i, drawn[i], contact.zone, contact.steps, contact.force, pose.speed ?? 0, flags);
        });
      }
    }
    if (crushedCars) {
      // Back in the film, the cars are whole again but for what it says of them.
      if (clock < crushClock - 1e-3) crushedCars.reset();
      crushClock = clock;
      const thrown = crushedCars.frame({
        dt: filmDt, shares: state.crush ?? null,
        trucks: state.trucks.map((pose, i) => (pose && drawn[i] ? { hubs: pose.tires.map((_, k) => drawn[i].tireHub(k)), radius: drawn[i].tireRadius, width: STOCK_TIRE.widthFt * drawn[i].tread, points: crushedCars.points ? hullPointsOf(drawn[i]) : null } : null)),
        near: (pos) => nearestCopy(pos, drawAnchor ?? pos, worldFt), floorAt: (x, z, y) => standOn(x, z, y),
      }, weatherScene.lightLevel());
      for (const s of thrown.sparks) tireFx?.touch(s.truck, s.pos, s.steps, s.force, s.speed, flags, true);
      for (const s of thrown.sounds) worldAudio.crunch(s, { sourceUnder: false });
    }
    state.damage.forEach((code, i) => syncDamage(i, code));
    state.parts.forEach((parts, i) => {
      if (!drawn[i]?.setParts(parts)) return;
      const gone = drawn[i].lampsGone();
      const left = (drawn[i].model.lights ?? []).filter((_, n) => !gone.includes(n));
      replayPools[i] = headlightPool(left);
      replayRoofPools[i] = roofPool(left);
      if (visualSettings(context.settings).lamps) replayBeacons[i] = beaconLamps(drawn[i].model).filter((b) => !gone.includes(b.lamp));
    });
    if (state.objects.length) moveObjects(world, state.objects.map((o) => ({ sitIndex: o.sitIndex, matrix: toSceneMatrix(o.matrix, o.pos) })));
    const target = state.trucks[focus] ?? state.trucks.find(Boolean);
    if (target) {
      placeCamera(target, dt);
      drawn.forEach((d, i) => { if (d) d.setBodyHidden(viewMode === 0 && i === focus); });
    }
    camera.updateMatrixWorld();
    // The ear is the camera, every frame, as in the race: the mixer fades each voice by its distance from here. Without
    // it the mixer kept the race's last ear and gains, and the paused race's engine droned on under the film.
    camera.getWorldDirection(listenerForward);
    audio.setListener(camera.position, listenerForward, camera.up);
    nameTags.setTransparency(context.settings.nameTransparency);
    nameTags.update(camera, canvas.clientWidth, canvas.clientHeight, replayEntrants.map((e) => nameLabel(namesMode, e, truckTitle)),
      state.trucks.map((p) => p?.pos ?? null), replayEntrants.map((_, i) => i === focus && viewMode === 0 && !flyer.enabled));
    time.textContent = formatRaceTime(clock);
    if (document.activeElement !== scrub) scrub.value = String(Math.round((clock / Math.max(playback.duration, 1e-6)) * 1000));
    waterClock += playing ? dt * Math.abs(rate) : 0;
    const water = waters[0];
    const bob = waterOffsetFt(waterClock, weatherScene.weather);
    for (const plane of waters) plane.position.y = bob;
    // Over a Community Patch 4 lake the eye's water is the lake's (game/lakes.js); elsewhere the track's, bob and all.
    const eyeWater = waterLevelAt(build.lakes, camera.position.x, -camera.position.z, water ? water.userData.levelFt + water.position.y : null);
    const under = isUnderwater(camera.position.y, eyeWater, weatherScene.weather);
    earUnder = under;
    weatherScene.setUnderwater(under);
    // How far under the eye is, for the lens: it comes on over the first half foot (docs/VISUALS.md, "Under water").
    scenery.underwater(under && eyeWater !== null ? (eyeWater - camera.position.y) / 0.5 : 0, {
      dt: playing ? dt * Math.abs(rate) : 0, levelFt: eyeWater, viewHeight: canvas.height,
    });
    trackLights?.update(camera, !!weatherLook(weatherScene.weather)?.headlights, nightScene(weatherScene.weather));
    startLamps?.update(camera, { daylight: weatherLook(weatherScene.weather)?.light ?? 1, share: nightScene(weatherScene.weather) });
    // The beacons' light, by the film's clock as their lamps (game/truck-lights.js `beaconPools`).
    const beaconLights = nearestBeaconPools(state.trucks.flatMap((p, i) => (p && replayBeacons[i]?.length
      ? beaconPools(p, drawn[i].model.lights, replayBeacons[i], { lamps: lampsAtStart(weatherLamps(replay.weather ?? 0, headlights)), night: headlights }, drawn[i].lampKnocks(),
        weatherLook(replay.weather ?? 0)?.light ?? 1, clock * 1000, POOL_STRENGTH)
      : [])), [camera.position.x, camera.position.y, -camera.position.z]);
    // A pool with no matrix stands where the game puts it, in the truck's lamps' colour; `undefined` for a truck whose
    // lamps throw no beam, which the game's pools light all the same.
    weatherScene.update(dt, state.trucks.map((p, i) => (p ? { x: p.pos[0], y: p.pos[1], z: p.pos[2], heading: p.euler[2], lit: weatherLamps(replay.weather ?? 0, headlights), pool: replayPools[i] ?? undefined, roof: replayRoofPools[i], roofLit: weatherLamps(replay.weather ?? 0, headlights), roofMatrix: p.matrix } : null)).filter(Boolean),
      { floorFt: eyeWater, viewHeight: canvas.height, beacons: beaconLights });
    const sky = skyOf(world);
    if (sky) { placeSky(sky, camera); sky.visible = weatherScene.skyShown; }
    // After the sky is placed: the port's water shows it.
    // The wheels stir the water and the puddles (render/water-ripples.js), as the film runs.
    scenery.stir(state.trucks.map((pose, i) => (pose && drawn[i] ? { hubs: pose.tires.map((_, k) => drawn[i].tireHub(k)), radiusFt: drawn[i].tireRadius, hull: hullPointsOf(drawn[i]) } : null)), filmDt);
    waterSurface?.update(dt, weatherScene.weather, { sun, light: weatherScene.lightLevel(), sky, fog: scene.fog, background, levelFt: water ? water.userData.levelFt + water.position.y : null });
    lakeSurface?.update(dt, weatherScene.weather);
    updateTrackWorld(world, camera, dt);
    if (shadows) {
      shadows.setupMaterials();
      shadows.invalidateIfMoved();
      shadows.update();
    }
    caption.update(dt);
    scenery.draw(camera);
    pacer.drawn(now);
  };
  frameId = requestAnimationFrame(loop);
  cleanups.push(() => cancelAnimationFrame(frameId));
  announceView();
  return { unmount };
}

/** Pick a `.rpl` file and return its parsed replay, or null when none was chosen or it is not a replay. */
export function pickReplayFile() {
  return new Promise((resolve) => {
    const input = el("input", { type: "file", accept: ".rpl,text/plain" });
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      resolve(file ? parseMtmReplay(new Uint8Array(await file.arrayBuffer())) : null);
    });
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}
