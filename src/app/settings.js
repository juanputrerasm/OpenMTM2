/*
  Per-browser preferences, kept in localStorage.

  Storage can be unavailable (private windows, blocked site data), so every access is guarded
  and the defaults always apply. Game data (the install, driver profiles, the Hall of Fame)
  lives in OPFS instead, through the workers.
*/

import { AA_CHOICES, sharpnessShare } from "../game/aa.js";
import { PAD } from "../game/input/pad-bindings.js";
import { ZOOM_ONE, keptZoom } from "../game/z-zoom.js";
import { DEFAULT_LIGHTING, lightingSettings, nightGlowShare } from "../game/lighting-settings.js";
import { GRAPHICS_FLAGS, GRAPHICS_PRESETS } from "../game/graphics.js";
import { VISUAL_OPTIONS } from "../game/visuals.js";
import { extensionSettingDefaults, migrateExtensionSettings } from "../game/extensions/loader.js";
import { createStrings, msg } from "../game/strings.js";

const KEY = "openmtm2.settings";
/** The settings' format, stored with them and with an export (Options, Data). */
export const SETTINGS_VERSION = 17;

/**
 * The physics a race can run under, as Options (Game) and the console's `physics` list them. A model is one more entry
 * here and its rules in the simulation (OpenPhotex `simRules`, `evoSim.evoRules`). "mtm1" is Monster Truck Madness 1.00's
 * differences from MTM2 as read from its executable (MTM1_MONSTER_EXE_ANALYSIS.md 4.3), and its drag pass rules (7.2).
 * "evo2" and "evo1" are 4x4 Evolution 2's and 4x4 Evolution's vehicle model (docs/EVO2_PHYSICS.md): every vehicle drives
 * on it, an Evo vehicle on its own .TRK figures, any other on MTM2's figures for it. Any model runs on any track with any
 * vehicle. "auto" picks one by the player's vehicle, "track" by the track's game (`resolvePhysics`).
 */
export const PHYSICS_MODELS = Object.freeze([
  Object.freeze({ id: "auto", label: msg("Auto (by vehicle)"), note: msg("The model of the player's vehicle's game, on any track: 4x4 Evolution 2 or 4x4 Evolution for their vehicles, CART Precision Racing for its cars, Monster Truck Madness for MTM1 trucks, OpenMTM2 for the rest on MTM2 and 4x4 Evolution tracks (Monster Truck Madness 2 on other games' tracks)") }),
  Object.freeze({ id: "track", label: msg("Auto (by track)"), note: msg("The model of the track's game: 4x4 Evolution 2 or 4x4 Evolution on their tracks, CART Precision Racing on its tracks, Monster Truck Madness on MTM1 tracks, OpenMTM2 on the rest") }),
  Object.freeze({ id: "omtm2", label: msg("OpenMTM2"), note: msg("Monster Truck Madness 2's, with the port's own additions: on a track made for Community Patch 4, its placed models collide by their triangles, so the trucks drive on the streets, decks and ramps they are built of") }),
  Object.freeze({ id: "mtm2", label: msg("Monster Truck Madness 2"), note: msg("The 1998 game's") }),
  Object.freeze({ id: "cp4", label: msg("CommPatch4"), note: msg("Community Patch 4's: MTM2's trucks on a fixed 25 Hz tick (100 Hz online), props that collide by their own shapes instead of their boxes, a gentler suspension, computer trucks that grip 30% harder offline") }),
  Object.freeze({ id: "mtm1", label: msg("Monster Truck Madness"), note: msg("The 1996 game's: tires that touch throw trucks twice as hard, water stops a truck, no deep water, weather does not change the grip, no crash damage, and its own drag rules") }),
  Object.freeze({ id: "evo2", label: msg("4x4 Evolution 2"), note: msg("The 2001 game's vehicle model: each Evo vehicle on its own engine, gears, springs and tires; others on MTM2's figures. Airborne vehicles fall at 1.75 g, the centre of gravity sits 2 ft forward, hard steering at speed loosens the rear") }),
  Object.freeze({ id: "evo1", label: msg("4x4 Evolution"), note: msg("The 2000 game's vehicle model, as Evo 2's but floatier in the air, with the centre of gravity at the middle and bodies that slide further on the ground") }),
  Object.freeze({ id: "cpr", label: msg("CART Precision Racing"), note: msg("The 1998 game's car model for its cars: six gears, springs and dampers from the Garage's setup, grip that falls with the load, wings that press the car down; other vehicles on MTM2's model. The torque curve and the wings' figures are the port's") }),
]);
/** A physics model by id; an unknown id is MTM2's. */
export const physicsModel = (id) => PHYSICS_MODELS.find((m) => m.id === id) ?? PHYSICS_MODELS.find((m) => m.id === "mtm2");

/**
 * The model a race runs. "auto" (by vehicle) is the player's vehicle's (its `<GAME>:<file>` name) on any track: an MTM2
 * truck on a 4x4 Evolution track runs OpenMTM2's, not Evo's (user 2026-12-15: on Evo's model its torque spun the
 * wheels at the rev limit). Every other setting on a 4x4 Evolution track runs that game's, so the track drives as in
 * Evo (with its smoothed ground, worker/evo-track-build.js). Elsewhere the setting; with "track" the one of the track's
 * game (`trackGame`, the build's `game`: "EVO2", "MTM1"...). Either auto picks OpenMTM2's where it would pick MTM2's on
 * an MTM2 track (stock, Community Patch 3 or 4, or a track of no other game) or, by vehicle, on an Evo track: MTM2's
 * physics with a CP4 track's meshes drivable.
 */
export function resolvePhysics(id, vehicle, trackGame = null) {
  const model = physicsModel(id).id;
  const byGame = (game) => (game === "EVO2" ? "evo2" : game === "EVO1" ? "evo1" : game === "MTM1" ? "mtm1" : game === "CPR" ? "cpr" : "mtm2");
  const track = String(trackGame ?? "").toUpperCase();
  const evoTrack = track === "EVO1" || track === "EVO2";
  if (evoTrack && model !== "auto") return byGame(track);
  if (model !== "auto" && model !== "track") return model;
  const picked = byGame(model === "track" ? track : /^([A-Z0-9]+):/i.exec(String(vehicle ?? ""))?.[1]?.toUpperCase());
  return picked === "mtm2" && (track === "" || track === "MTM2" || evoTrack) ? "omtm2" : picked;
}

/** "Computer trucks drive as" choices; "physics" picks by the race's physics model (`resolveAiBehaviour`). */
export const AI_BEHAVIOURS = Object.freeze(["omtm2", "physics", "mtm2", "mtm1", "evo"]);
/** Each behaviour as Options names it. */
export const AI_BEHAVIOUR_NAMES = Object.freeze({ omtm2: msg("OMTM2"), physics: msg("Same as physics"), mtm2: msg("MTM2"), mtm1: msg("MTM1"), evo: msg("EVO") });
const AI_BY_PHYSICS = Object.freeze({ omtm2: "omtm2", mtm1: "mtm1", mtm2: "mtm2", cp4: "mtm2", evo1: "evo", evo2: "evo", cpr: "mtm2" });
/**
 * How a race's computer trucks drive: the setting, or with "Same as physics" the one of the race's physics model
 * (`resolvePhysics`'s): MTM1 for MTM1, EVO for either 4x4 Evolution, MTM2 for MTM2 and CART; OMTM2 for anything else.
 */
export function resolveAiBehaviour(setting, physics) {
  if (setting === "physics") return AI_BY_PHYSICS[physics] ?? "omtm2";
  return AI_BEHAVIOURS.includes(setting) ? setting : "omtm2";
}

/**
 * The `tileOverlap` a track build takes: false with Terrain overlap off; null (each track as its own game drew it, so an
 * MTM1 track edge to edge) with "No overlap on MTM1 tracks" on; true otherwise.
 */
export function tileOverlapOf(settings) {
  if (settings?.terrainOverlap === false) return false;
  return settings?.mtm1NoOverlap !== false ? null : true;
}

export const DEFAULT_SETTINGS = Object.freeze({
  look: "enhanced",           // "classic" or "enhanced"
  view: 2,                    // the camera view the race starts in (the exe's modes 0 to 9): Chase Far
  units: "mph",               // the gauges' speed unit: "mph" or "kph"
  dashboard: true,            // the chase view's speedometer and tachometer (the Dashboard key toggles them)
  finder: true,               // the checkpoint finder ring in the cockpit, BlimpCam and RaceCam views (the Finder key)
  replayFreeLook: false,      // the instant replay's "Free mouse look": the mouse turns the outside cameras
  minimap: 0,                 // the course map: 0 off, 1 places, 2 truck names, 3 driver names (the Map key cycles it)
  detailLevel: 2,             // MONSTER.INI detailLevel: boxes with a higher priority are not drawn
  difficulty: 1,              // 0 Rookie, 1 Intermediate, 2 Professional
  laps: 3,
  trackLengths: {},
  weather: 0,                 // 0 Clear ... 8 Pitch Black, or "random" (a track may not allow it)
  timeOfDay: "day",           // "sunrise": a weather of the day drawn at Sunrise, in single races and fly-bys (game/weather.js `raceTimeOfDay`)
  opponents: 3,               // MONSTER.INI defaultOpponents (built-in default 3)
  // Multiplayer (docs/MULTIPLAYER.md): the classic helper's port and pairing token, the last host typed, the room server and
  // the room servers used before.
  net: Object.freeze({ helperPort: 47650, helperToken: "", lastHost: "", serverUrl: "", recentServers: Object.freeze([]), latencyDisplay: true, chat: "all", chatLines: 6, chatFadeS: 8, muted: Object.freeze([]), allowMissingTrucks: true, classicKind: "dplay", cp3Port: 2350, cp4CrossPlay: false }),
  opponentTrucks: Object.freeze([]), // explicitly selected CPU truck files from the Races dialog
  gameMode: "default",        // a core mode id, or an id registered by the extension loader
  extensions: Object.freeze(extensionSettingDefaults()), // settings owned by shipped extensions
  extensionTrucks: Object.freeze({}), // imported extensions' settings a truck has of its own: by extension id, .TRK file and key
  disabledExtensions: Object.freeze([]), // extensions switched off in the Extension Manager, built in or imported, by id
  teamPicks: Object.freeze({}), // the team modes' teams and roles from the Computer Opponents dialog, by mode (game/extensions/loader.js)
  wording: "",                // a .LOC from the install that rewords the game's text ("" is the standard wording)
  skin: "auto",               // "auto" (classic on retail and beta builds, modern on a community patch), "classic" or "modern"
  developer: false,           // list tracks and trucks with the developer views on the Start screen
  skipStartScreen: false,     // open Driver Check-in at launch instead of the Start screen (Options, Game; off by default)
  saveHallReplays: false,     // save your truck's replay with every Hall of Fame result (Options, Game; off by default)
  autoFullscreen: false,      // enter full screen when a race starts and leave it after, unless already full screen in the menus (Options, Display; off by default)
  sound: Object.freeze({ master: 1, effects: 1, music: 0.8, muted: false, centreCommentary: true }),
  commentary: true,           // MONSTER.INI commentaryFlag: the announcer's voice (game/commentary.js)
  textCommentary: false,      // MONSTER.INI textCommentaryFlag: the announcer's lines shown as text
  commentaryTruckNames: false, // the text commentary names the trucks (as the game does) in place of their drivers
  cp3Commentary: false,       // Community Patch 3's announcer: more lines, its own calls, shorter pauses (docs/CP3_EXE_ANALYSIS.md 4)
  menuMusic: true,            // the menus play SOUND\\SPLASH.WAV from MUSIC.POD
  copyVideos: false,          // the setup copies the game's videos (VIDEOS) too; off by default
  introVideos: true,          // the game's start videos at launch (game/videos.js), when the install has them
  resultVideos: true,         // a win, lose or other video after a race (game/videos.js), when the install has them
  kookyHorn: false,           // MONSTER.INI kookyHorn: three horns instead of one
  crashDamage: true,          // MONSTER.INI allowCrashDamage (the game's own default is off): collisions dent the bodies
  looseWheels: false,         // Loose Wheels (game/extensions/loose-wheels.js): wheels and axles come off in every race
  looseWheelsRepairS: 8,      // seconds before they come back on by themselves; 0 never (the pit crew, X, only)
  autoShift: true,            // automatic gears (the game's default)
  steeringResponse: 10,       // MONSTER.INI [Control] steeringResponse, 0 to 20 (the game's default 10; above 10 is Community Patch 3's): higher makes a stick softer near the centre
  steerModel: "original",     // a stick's steering curve: "original" (the game's, CP3's "Original (1998)") or "expo" (CP3's Expo; CP3_EXE_ANALYSIS.md "Steering model")
  steerRange: 90,             // CP3's steerRange, 50 to 100: the share of the stick's throw that reaches full lock
  steerExpo: 100,             // CP3's steerExpo, 0 to 100: the Expo curve's share of x³ (100, CP3's for a gamepad, is all x³)
  steerSpeedSens: 35,         // CP3's steerSpeedSens, 0 to 100: how much the Expo curve eases off with speed
  padSteering: "analog",      // a gamepad's steering: "analog" (the game's joystick mode) or "digital" (the game's gamepad mode: the stick presses the keys)
  padDeadZone: 12,            // a gamepad stick's dead zone, 0 to 25 % of its throw (CP3's dead zone slider)
  wheel: Object.freeze({ on: false, turn: 100, deadZone: 0, steer: null, throttle: null, brake: null }), // a steering wheel and its pedals (game/input/wheel.js)
  installTipSeen: false,      // the phone tip on fullscreen (Add to Home Screen, Install) was closed (ui/display-mode.js)
  padRumble: true,            // the gamepad rumbles with the game's force feedback (MONSTER.INI useForceFeedback; game/input/rumble.js)
  padRumbleStrength: 70,      // MONSTER.INI forceFeedbackStrength, 0 to 100 (the game's default 70)
  padRumbleLevel: 3,          // the Rumble effects: 1 hits only, 2 hits and ground, 3 hits, ground and engine (game/input/rumble.js)
  padPedals: "triggers",      // a gamepad's throttle and brake: "triggers", "stick" (the left stick's y) or "both" (game/input/gamepad.js)
  padAxisBindings: true,      // the right stick's ways are in `padBindings` (32 to 35); a save without it is brought over (`migrateSettings`)
  touchControls: "auto",      // the race's touch overlay: "auto" (touch-only devices), "on" or "off" (game/input/touch.js)
  bindings: Object.freeze({}), // key code overrides by action, see game/input/bindings.js
  aiBehaviour: "omtm2",       // how the computer trucks drive: "omtm2" (the port's), "physics" (by the race's physics), "mtm2", "mtm1" or "evo" (Advanced, Computer trucks)
  checkpointHeli: false,      // the Helicopter key sets the truck down 32 ft behind the last checkpoint passed, as 4x4 Evolution 2's H (Advanced, EVO)
  heliResponse: "fast",       // the player's rescue timing: "fast" (1.5 s to arrive, 5.5 s to carry) or "classic" (5 s and 10 s), the same route (Advanced, MTM2; game/heli-flight.js)
  cameraSystem: "omtm2",      // the Camera key's views: "omtm2", "mtm2", "mtm1" or "evo" (game/cameras.js CAMERA_SYSTEMS), apart from the physics
  inertiaLens: false,         // the Inertia view opens its lens with speed instead of pulling back (game/cameras.js inertiaView; the port's)
  mapCheckpoint: true,        // the course map marks the checkpoints, the next one in its own colour (render/minimap.js; the port's)
  mapLineWidth: 1,            // the course map's line thickness, 0.25 to 1.75 times the game's (render/minimap.js mapLineScale; the port's)
  mapTransparency: 0.5,       // how see-through the course map is, 0 (the game's) to 0.9 (render/minimap.js mapTransparency; the port's)
  mapStyle: "openmtm2",       // the course map: "openmtm2" (a strip on the right, render/open-map.js; the port's) or "classic" (MTM2's, render/minimap.js)
  openMapMode: 1,             // the OpenMTM2 map: 1 no names, 3 driver names, 2 truck names, 0 off (the Map key cycles it; game/course-map-labels.js)
  openMapZoom: 2,             // the OpenMTM2 map's zoom, kept for the next races (the Map zoom keys; render/open-map.js OPEN_MAP_ZOOMS)
  names: 0,                   // the Names key's mode, kept for the next races: 0 off, 1 trucks, 2 drivers, 3 both (game/names.js)
  nameTransparency: 0.5,      // how see-through the names over the trucks and on the map are, 0 to 0.9 (render/name-tag-style.js; the port's)
  systemFont: true,           // every in-game text in OpenMTM2's own font (Russo One) instead of an installed game's bitmap fonts (render/bitmap-text.js useSystemFont)
  hudTextSize: 100,           // the race HUD's text size, percent, 50 to 150 (render/bitmap-text.js hudTextScale; the port's): the timing board, gauge figures, drive mode, end loading board
  soloChat: true,             // a single-player race's chat box: the log of the commentary and the race's messages (game/chat.js soloChatOn)
  captionBar: false,          // MTM2 caption bar: the race's messages in the game's caption bar, and no chat box alone (Advanced, MTM2)
  shiftInAuto: true,          // the automatic box takes the shift keys and LB / RB too, holding the gear to the redline (OpenPhotex autoOverride; the port's)
  padBindings: Object.freeze({}), // gamepad button overrides by action (standard-mapping numbers), see game/input/pad-bindings.js
  hdWeather: true,            // Community Patch 3's HD skies: the install's WeatherArt folder, else the port's copy (worker/weather-art.js)
  mtm1TrucksApart: true,      // MTM1 trucks that MTM2's shadow by file name listed too, as "Bigfoot (MTM1)" (worker/truck-build.js)
  mtm1Particles: false,       // MTM1's particles and tracks in place of the dust, spray and tire tracks (render/mtm1-particles.js)
  txvSky: true,               // a version 6 track's own sky colours, picture and haze (.TXV) in Clear weather (game/ambience.js chosenAmbience)
  txvSkyImage: true,
  txvFog: true,
  originalBackdrops: false,   // the game's own backdrops over HD ones (worker/track-build.js originalBackdrop)
  mtm1Sounds: false,          // MTM1's skid sounds (game/sound-model.js mtm1CornerSample and the rest)
  truckEngineSounds: true,    // a .TR2 truck's own engine loops and gear sounds; off, every truck has the game's (audio/truck-audio.js)
  mtm1EarthSky: false,        // MTM1's flat sky on every track: an MTM1 track's own, any other EARTHSKY (worker/track-build.js loadSky)
  terrainOverlap: true,       // MTM2's two-pixel overlap of the ground tiles, on every track; off, they meet edge to edge as MTM1's do
  mtm1NoOverlap: true,        // with Terrain overlap on: MTM1 tracks still meet edge to edge, as MTM1 draws them (`tileOverlapOf`)
  vsync: true,                // draw with the display's refresh; off draws as fast as the browser allows
  aa: "auto",                 // anti-aliasing (game/aa.js): auto, off, msaa, fxaa, smaa or taa. The next race takes it up
  sharpness: 50,              // with TAA: how much its softness is sharpened back, percent, 0 to 100 (game/aa.js SHARPNESS)
  ambientOcclusion: false,    // the shade in corners the open sky does not reach (render/ambient-occlusion.js). The next race takes it up
  fpsLimit: false,            // hold the frame rate to `fpsLimitValue`
  fpsLimitValue: 60,
  opponentFps: 30,            // the frame rate the computer trucks drive as if the game ran at (the 1998 game's is about 30)
  aiSpeed: 100,               // CP3's AI Speed (game/ai-speed.js): the computer trucks' speed and torque, 50 to 130 %
  aiSpeedDrag: null,          // the same in drag races, null as `aiSpeed`
  aiSpeedRumble: null,        // and in Summit Rumbles
  trackAiSpeeds: {},          // and on the tracks it was set for (Computer Opponents), by track key
  timingHud: true,            // the times, laps and place in the corner (the Timing display key, O, switches them in every view)
  fpsCounter: false,          // the frames per second in the corner (the FPS counter key switches it)
  shortViewCycle: false,      // the Camera key steps through `shortViews` only
  shortViews: Object.freeze([0, 1, 2]), // the short cycle's views (game/cameras.js `shortViews`): the cockpit, Chase Near and Chase Far
  cameraClearance: true,      // the chase camera keeps a few feet over the ground, where the game lets it touch it (game/cameras.js)
  // Hill Following (`hillFollowing`), one of them at most: the chase camera keeps its angle to the truck up and down hills
  // (Standard; game/cameras.js `truckSlope`), or reads the road ahead (Aggressive; `hillPreview`), or with `balancedFollowHill`
  // besides goes halfway between the two (Balanced). With neither it stays level, as the game's.
  cameraFollowSlope: false,
  advancedFollowHill: true,
  balancedFollowHill: false,
  dragRoster: Object.freeze([]), // the Drag weekend's computer drivers by place, [{ name, truck }], "" for the default (app/drag-weekend.js)
  dragRosterSize: 8,          // the Drag weekend's field, 2 to 16
  aiNames: Object.freeze([]), // the computer drivers' own names, by place; an empty one is the game's (game/race-setup.js `cpuNames`)
  zModeCameras: false,        // Z mode's zoom and cameras in any race, without GOLD or slew mode, and the Inertia view
  fullAutopilot: false,       // the game's "Full Autopilot": the player's truck drives itself
  cprSkill: "rookie",         // CART Precision Racing's Skill Level under its physics (game/cpr-driver.js `cprAids`): rookie, intermediate, professional
  freeLook: true,             // the mouse looks round the cameras (game/camera-look.js; Options, Keys, Mouse, "Enable Mouse Camera Control")
  mouseWheelZoom: true,       // the mouse wheel zooms the camera, apart from the mouse's look (game/camera-look.js `cameraWheelDelta`)
  mouseWheelFovZoom: true,    // Shift and the wheel zoom the lens (game/camera-look.js `cameraWheelAction`)
  mouseWheelZoomReverse: false, // both the other way round: wheel down zooms in
  momentaryCockpitLookBack: true, // Look Back looks behind from the cockpit only while held; off, a press keeps it until Look Forward (game/cameras.js `raceDirection`)
  momentaryExternalLookBack: true, // ... and in the other views
  freeLookInvert: false,      // the mouse's look turned the other way
  freeLookHold: false,        // a look stays where it is left, without easing back after two seconds
  freeLookDrag: false,        // the mouse looks round only while a button is held on the picture
  chaseFov: 90,               // the external views' field of view, degrees across a 4:3 screen; 90 is the game's lens (game/cameras.js `fovBase`)
  cameraTiltSwap: false,
  chaseMirror: false,         // Community Patch 3's mirror in the external views (on in CP3; off here unless chosen)
  chaseMirrorSize: "original", // the chase mirror's size: "original" (CP3's 25 % of the width) or "small" (game/cameras.js CHASE_MIRROR_SMALL)
  mirrorOn: false,            // the cockpit's rear-view mirror, its own key (Toggle Rearview Mirror); kept as CP4 keeps monster.ini mirrorOn
  cockpitLook: false,         // Community Patch 4's "Smooth Cockpit Look" ([Control] cockpitLook); no longer read: the head's look is always on (OpenMetalCrush PR #4)
  cp4Collision: "triangles",  // the CommPatch4 physics' collisions ([Game] collisionMode): "triangles" (1, props by their shapes) or "classic" (0, boxes)
  cp4HitSpin: false,          // Community Patch 4 beta 0.56's Accurate Hit Spin ([Game] hitSpin, off there too): props turn as where they were hit says, under the OpenMTM2 and CommPatch4 physics (host rule online)
  cp4SubstepsOffline: false,  // the CommPatch4 physics splits its 40 ms tick into 10 ms steps offline too ([Game] simSubstepOffline)
  cp4ShadowShells: true,      // Community Patch 4 beta 0.53's shadow shells: under a big roofed building the sun's shadows leave its roof out (game/shadow-shells.js)
  cp4VegetationShadows: true, // the trees and grass of a track's .VEG and 4x4 Evolution's trees cast the sun's shadow (render/vegetation.js)
  cp4Waterfalls: true,        // Community Patch 4 beta 0.53's waterfalls ([Graphics] waterfalls): a track's .WFL is read and its falls drawn (render/waterfalls.js)
  cp4WaterfallDroplets: true, // ... with hotfix 3's droplets where each fall lands, SPLASH falls only (render/waterfall-spray.js)
  cp4TerrainNormalAlways: false, // CP4's "Always On Normal-Terrain" ([Graphics] terrNormalAlways): a track without a _MASK gets the default mask (shared/terrain-mask.js)
  cp4TerrainNormalStrength: 100, // CP4's "Normal-Terrain Strength" ([Graphics] terrNormalStrength), 0 to 300 %: the default mask's detail only
  cp4WaterNormalAlways: false, // CP4's "Always On Normal-Water" ([Graphics] waterNormalAlways): Reflective water's detail on a track without a _WMSK
  cp4GroundBoxDetail: false, // CP4's terrain detail on the ground boxes (Traxx 1.8.1's engine rule; render/track-scene.js createGroundBoxes): off, grain on buildings
  cp4NormalMapStrength: 100, // CP4's [Graphics] normalStrength (monster.ini only, 120; 220 from hotfix 4), 0 to 300 %: CP3 normal maps on models; OpenMTM2 keeps 100
  cp4WaterNormalStrength: 100, // CP4's "Normal-Water Strength" ([Graphics] waterNormalStrength), 0 to 300 %: the default mask's detail only
  // Community Patch 4 beta 0.55's race rules (docs/CP4_EXE_ANALYSIS.md 24), each off by default (Advanced, CP4; host rules online):
  cp4DragNoHeli: false,       // no helicopter in a drag race, for the player or the computer trucks
  cp4DragStayCrashed: false,  // a truck that crashes in a drag stays crashed: it is not righted, and its pass is over
  cp4DragSidewaysDq: false,   // a truck that lands sideways in a drag race is disqualified
  cp4HeliSegmentStart: false, // the Helicopter key sets the truck down near the start of the course segment it is on, as the computer trucks' helicopter does
  cp4CpuSelfRight: false,     // a computer truck lying over rights itself and drives on; the helicopter only when that does not free it
  cp4LowSpeedNeutral: false,  // in 1st gear, rolling forward, Neutral and Reverse can be picked only at 30 mph or slower
  raceLine: false,            // Community Patch 3's racing line drawn on the ground (render/race-line.js)
  dragBeams: true,            // the drag strip's lines on the ground, as MTM1 draws them: beams and lane lines (render/drag-beams.js)
  cpxWalls: false,            // a .CPX track's walls drawn see-through (render/cpx-walls.js); CP4 does not say it draws them
  dragSplitScreen: false,     // Community Patch 3's drag split screen: both lanes at once      // keypad plus raises the chase camera and minus lowers it (the game's keys do the opposite)
  aiHorn: true,               // Community Patch 3: computer trucks high in the air may honk (game/air-calls.js)
  aiYeeHaw: true,             // ... or whoop
  aiSfxReduce: false,         // ... 6 to 10 times less often
  cameraTilt: Object.freeze({}), // the Camera up and down keys' tilt of each chase view, kept for the next races
  cameraTurn: Object.freeze({}), // the View Left and Right keys' turn of each chase view round the truck (radians), kept for the next races
  zModeZoom: 0x10000,         // the lens zoom under its old name, still written for older versions
  cameraFovZoom: 0x10000,     // the FOV zoom of every view, kept for the next races (game/z-zoom.js; 0x10000 is 1x)
  cameraZoom: Object.freeze({}), // the mouse wheel's zoom on each external view, kept for the next games (game/camera-look.js)
  autoStage: true,            // drag races: the player's truck stages itself (off: stage it by hand, or press the Auto Stage key)
  dustEffects: true,          // MONSTER.INI smokeEffectFlag: dust puffs behind the wheels on soft ground
  tireTracks: true,           // MONSTER.INI tireTrackFlag: treads left on soft ground (the game reads it but never draws them)
  waterSplash: true,          // drops thrown up where wheels run through water, more with speed (not in the game)
  truckGrime: true,           // wet and dirty trucks: mud, dust and snow off the ground, wet in the rain and in water (game/truck-grime.js; not in the game)
  waterReflections: false,    // MONSTER.INI reflectionFlag: the world mirrored in the game's water (render/water-mirror.js)
  truckReflections: false,    // MONSTER.INI truckReflectionFlag: CLOUDENV over the trucks' bodies (render/truck-reflection.js)
  sparks: true,               // sparks from hull contacts (not in the game); false is the slider's None
  dustAmount: 1,              // the Dust slider, both pictures: 0 None, 1 Few (the default), 2 Normal, 3 Many (game/tire-effects.js)
  mtm2Blimp: true,            // MTM2's blimp over the course, and its hum (game/blimp.js); off, neither
  greyDust: false,            // MTM2's own grey for wheels' dust and collisions' smoke
  sparkAmount: 2,             // the Sparks slider, both pictures: 0 None, 1 Few, 2 Normal, 3 Many (game/tire-effects.js)
  sonicTrucks: false,         // Professional only: the computer trucks drive as on a Sonic track, whatever the SIT's fly-by line says
  defaultOpponents: 3,        // computer trucks in a race until the player picks their own (MONSTER.INI defaultOpponents)
  // Options, Advanced, MTM2's own length for each kind of race, used in place of the track's while its switch is on
  // (`raceLength`; the port's): a Circuit's laps, a Rally's laps and a Summit Rumble's minutes, 1 to 99.
  defaultCircuitLapsOn: false,
  defaultCircuitLaps: 3,
  defaultRallyLapsOn: false,
  defaultRallyLaps: 1,
  defaultSummitMinutesOn: false,
  defaultSummitMinutes: 5,
  startPlace: 0,              // the player's grid place in a single-player race: 0 at random (the game's), 1 the pole to 8
  renderScale: 1,             // the share of the screen's points a race is drawn at, each way: 1, 0.85, 0.75, 0.66 or 0.5 (game/graphics.js `drawnPixelRatio`)
  textureSize: 2048,          // the largest side HD art keeps, 2048 (full, CP4 2.0.52.4), 1024, 512 or 256: for low-memory graphics (worker/art-texture.js)
  drawCells: 128,             // terrain cells (32 ft each): how far the world is drawn (the camera's far plane and the fog)
  backdrops: false,           // the SIT's backdrop models behind the world (off by default)
  sunFlare: true,             // the sun's lens flare with Smooth textures (render/sun-flare.js); off keeps the sun and moon discs
  evoParticles: true,         // 4x4 Evolution tracks: the game's tire debris by surface, and Autumn's leaves (render/evo-particles.js)
  evoEngineCounters: true,    // a 4x4 Evolution vehicle's oil, water, fuel and boost over its drive mode (game/evo-engine.js; the port's own figures)
  evoForest: true,            // 4x4 Evolution tracks without a .VEG (4x4 Evolution's): a forest generated as Evo 2 does (worker/evo-track-build.js)
  evoForestModelFt: 512,      // 4x4 Evolution tracks: how near a forest chunk's trees are 3D models, feet; beyond, flat cards (render/track-scene.js `FOREST_MODEL_FT`)
  evoLife: true,              // 4x4 Evolution tracks: the game's AI life, its flocks of birds (game/evo-life.js; the game's `ailife`)
  evoGrass: true,             // 4x4 Evolution tracks: the grass drawn per cell by each texture's vegetation class (render/evo-grass.js)
  evoGrassRange: 2,           // the Evo grass slider: 0 None, 1 Near, 2 Medium, 3 Far, 4 Very far (render/evo-grass.js `GRASS_RADII`)
  terrainDetail: true,        // Community Patch 3: the terrain's detail normals where a track paints a mask, and HD tiles' normal maps
  reflections: true,          // Community Patch 3: the sky reflected in materials that ask for it (glass, paint)
  trackFilter: "",
  trackType: null,
  trackFilterOpen: false,
  trackTypeOpen: false,
  showHiddenTracks: true,     // the two hidden tracks are listed unless this is turned off
  graphics: "off",            // the scenery preset (game/graphics.js): auto, off, low, high, max or custom. Off is the game's own picture
  terrainSmoothing: false,    // the ground's facets rounded and cliffs given relief (game/terrain-relief.js; docs/VISUALS.md)
  enhancedWater: false,       // water with waves, reflections and a shore, and solid ice in Snow (render/water-surface.js)
  volumetricWeather: false,   // fog in drifting layers, rain and snow falling through the air (render/atmosphere.js, precipitation.js)
  weatherAmount: 2,           // the Volumetric weather slider while it is on: 1 Few, 2 Default, 3 Max, the fog's thickness (game/atmosphere.js FOG_AMOUNTS)
  rainPuddles: false,         // wet ground and standing water in Rain (game/ground-maps.js)
  snowCover: false,           // snow settling on the ground in Snow (render/ground-surface.js)
  groundDetail: false,        // grain over the ground's textures, which are filtered for the distance (render/ground-detail.js)
  groundBoxGrain: false,      // with Ground detail: the grain on the ground boxes too (walls, buildings and signs made of them)
  naturalLight: false,        // the sun's colour, sky and ground light, terrain shadows and the tone curve (render/light-rig.js)
  glossyPaint: false,         // trucks mirror the sky and glint in the sun (render/gloss.js)
  lensEffects: false,         // bright lights glow, on the flat screen (render/lens.js)
  truckLamps: false,          // lamps that glow in their own colour, beams as light in the air, tail lamps that brake bright (render/truck-object.js, light-beam.js)
  lighting: DEFAULT_LIGHTING, // Options, Display, Lighting: how far, long and bright the trucks' lamps shine (game/lighting-settings.js)
  nightGlow: 100,             // how much bright paint and lights glow in the dark weathers, percent, 0 to 150 (game/lighting.js modelGlow, glowCut)
  realisticCrush: true,       // top-crush cars dent where the tires press them, and throw bits, dust and steam (render/crushed-cars.js; the port's own figures); off, the game's two-frame model
  richParticles: false,       // dust, spray, snow and sparks that are lit and fogged, and tracks pressed into the ground (render/particles.js, tire-tracks.js)
  replayEffects: false,       // dust, tracks, sparks and sun shadows in replays, read off the recorded film (game/replay-effects.js)
  vr: Object.freeze({}),      // the headset's preferences, see game/vr/settings.js (docs/VR.md)
  offline: true,              // keep a copy of the app in the browser, to start without a server (app/offline.js)
  physics: "auto",            // the physics model, one of PHYSICS_MODELS: by default the player's vehicle's game
  flyControls: "traxx",       // how the fly-by camera is flown: "traxx" (JSTrackViewer's), "tv" (Terminal Velocity) or "hb" (Hellbender)
  language: null,             // the app's language, one of LANGUAGES by id; null until Setup picks it from the browser's (detectLanguage)
});

/** Community Patch 4's Normal-Terrain and Normal-Water Strength sliders, percent. */
export const CP4_NORMAL_STRENGTH = Object.freeze({ min: 0, max: 300, step: 5 });
/** Options' Evo forest model distance, feet: its default (the fixed distance before), least, most and step (user 2026-12-15). */
export const EVO_FOREST_MODEL_FT = Object.freeze({ value: 512, min: 128, max: 4096, step: 64 });
/** The Evo forest model distance in force, kept within the slider's range. */
export function evoForestModelFt(settings) {
  const ft = Number(settings?.evoForestModelFt);
  return Number.isFinite(ft) ? Math.min(EVO_FOREST_MODEL_FT.max, Math.max(EVO_FOREST_MODEL_FT.min, ft)) : EVO_FOREST_MODEL_FT.value;
}

/**
 * What the track build needs of Community Patch 4's hotfix options (worker/track-build.js `cp4Normals`): whether the
 * Always On default masks are given, and their strengths, percent.
 */
export function cp4NormalsOf(settings = {}) {
  const percent = (v) => (Number.isFinite(v) ? Math.min(CP4_NORMAL_STRENGTH.max, Math.max(CP4_NORMAL_STRENGTH.min, v)) : 100);
  return {
    terrainAlways: settings.cp4TerrainNormalAlways === true, terrainStrength: percent(settings.cp4TerrainNormalStrength),
    waterAlways: settings.cp4WaterNormalAlways === true, waterStrength: percent(settings.cp4WaterNormalStrength),
  };
}

/** Which parts of a track's own ambience are used (Options, Advanced, OMTM2; game/ambience.js `chosenAmbience`). */
export const txvAmbienceOf = (settings = {}) => ({ sky: settings.txvSky !== false, image: settings.txvSkyImage !== false, fog: settings.txvFog !== false });

/** The languages the app's own wording comes in (assets/lang/), in the order Setup lists them. */
export const LANGUAGES = Object.freeze([
  Object.freeze({ id: "en", label: "English" }),
  Object.freeze({ id: "es", label: "Español" }),
]);

/** The app language for the browser's preferred ones (`navigator.languages`): the first one listed that the app has, else English. */
export function detectLanguage(preferred = []) {
  for (const tag of preferred ?? []) {
    const id = String(tag).toLowerCase().split("-")[0];
    if (LANGUAGES.some((language) => language.id === id)) return id;
  }
  return "en";
}

/** The language in force: the saved one, or the browser's. */
export const languageOf = (settings, preferred = globalThis.navigator?.languages) =>
  (LANGUAGES.some((language) => language.id === settings?.language) ? settings.language : detectLanguage(preferred));

export function loadSettings() {
  try {
    return migrateSettings(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return { ...DEFAULT_SETTINGS, extensions: extensionSettingDefaults() };
  }
}

/** Hill Following's choices (Options, Advanced, Cameras), OpenMetalCrush's `HillFollowing`. */
export const HILL_FOLLOWING = Object.freeze(["off", "standard", "balanced", "aggressive"]);
export const hillFollowing = (settings) => (settings?.advancedFollowHill ? (settings.balancedFollowHill ? "balanced" : "aggressive") : settings?.cameraFollowSlope ? "standard" : "off");
export function setHillFollowing(settings, choice) {
  settings.cameraFollowSlope = choice === "standard";
  settings.advancedFollowHill = choice === "balanced" || choice === "aggressive";
  settings.balancedFollowHill = choice === "balanced";
  return settings;
}

/** A race length's range: laps, or a Summit Rumble's minutes (the Races screen's box). */
export const RACE_LENGTH_MIN = 1, RACE_LENGTH_MAX = 99;

/**
 * Explicit Races edits override the race-type setting and track default. Demos omit the file.
 */
export function raceLength(settings, raceType, trackDefault, file) {
  const saved = file && settings?.trackLengths?.[file];
  if (Number.isInteger(saved) && saved >= RACE_LENGTH_MIN && saved <= RACE_LENGTH_MAX) return saved;
  const own = {
    circuit: settings?.defaultCircuitLapsOn ? settings.defaultCircuitLaps : null,
    rally: settings?.defaultRallyLapsOn ? settings.defaultRallyLaps : null,
    summit: settings?.defaultSummitMinutesOn ? settings.defaultSummitMinutes : null,
  }[raceType] ?? null;
  const n = Math.trunc(Number(own));
  return own === null || !Number.isFinite(n) ? trackDefault : Math.max(RACE_LENGTH_MIN, Math.min(RACE_LENGTH_MAX, n));
}

/**
 * Settings as stored by any version (or imported from a file, Options, Data) brought up to this one: the steps below
 * for what was saved before them, then the defaults for whatever is missing. `stored` is changed.
 */
export function migrateSettings(stored) {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return { ...DEFAULT_SETTINGS, extensions: extensionSettingDefaults() };
  // Version 2 made the enhanced look the default and version 3 listed the hidden tracks; what was saved
  // before them was never a choice.
  if (!(stored.version >= 2)) stored.look = "enhanced";
  if (!(stored.version >= 3)) stored.showHiddenTracks = true;
  // Version 4 made the menus follow the build unless the player picks one.
  if (!(stored.version >= 4)) stored.skin = "auto";
  // Version 5 counts the draw distance in terrain cells, 128 the standard; the feet saved before are dropped.
  if (!(stored.version >= 5)) delete stored.drawDistance;
  // Version 7 sets the scenery from a preset. A save that had turned a part off keeps that
  // mix as Custom. One that had not takes the default, Off: every part is the player's to turn on.
  if (!(stored.version >= 7) && !GRAPHICS_PRESETS.some((preset) => preset.id === stored.graphics)) {
    if (VISUAL_OPTIONS.some((option) => stored[option.key] === false)) stored.graphics = "custom";
    else delete stored.graphics;
  }
  // Version 8 keeps MTM1's trucks apart by default; the "off" saved before it was the old default, not a choice.
  if (!(stored.version >= 8)) delete stored.mtm1TrucksApart;
  // Version 9 turns MTM2's water and truck reflections off by default, and makes MTM1's sky one for every track, off by
  // default; what was saved before them was the old defaults.
  if (!(stored.version >= 9)) { delete stored.waterReflections; delete stored.truckReflections; delete stored.mtm1EarthSky; }
  // Version 10 keeps the chase camera clear of the ground by default; the "off" saved before it was the old default.
  if (!(stored.version >= 10)) delete stored.cameraClearance;
  // "Follow the slope" turned off before Hill Following read the road ahead stays off; left on, it takes the new default.
  if (stored.advancedFollowHill === undefined && stored.cameraFollowSlope === false) stored.advancedFollowHill = false;
  // One of the two at most (`hillFollowing`): reading the road ahead goes first.
  if (stored.advancedFollowHill !== false) stored.cameraFollowSlope = false;
  // Version 11 moved optional mode settings into the extension namespace. Keep values saved by 0.5.3.
  if (!(stored.version >= 11)) stored.extensions = migrateExtensionSettings(stored);
  // Version 12 drives each vehicle on its own game's physics by default; the "mtm2" saved before it was the old default.
  if (!(stored.version >= 12) && stored.physics === "mtm2") stored.physics = "auto";
  // Version 13 starts races in Chase Far and leaves the ground boxes' grain off by default; the Chase Near and the grain
  // saved before it were the old defaults.
  if (!(stored.version >= 13)) {
    if (stored.view === 1) delete stored.view;
    delete stored.groundBoxGrain;
  }
  // Version 14 raises Few dust by default; the Normal saved before it was the old default.
  if (!(stored.version >= 14) && stored.dustAmount === 2) stored.dustAmount = 1;
  // And anti-aliases as Auto picks by default; the MSAA saved before it was the old default.
  if (!(stored.version >= 14) && stored.aa === "msaa") stored.aa = "auto";
  // Version 15 lights roofed arenas as outdoors (Community Patch 4 beta 0.53's shadow shells), on for every save before it.
  if (!(stored.version >= 15)) stored.cp4ShadowShells = true;
  // Version 16 draws Community Patch 4 beta 0.53's waterfalls, on for every save before it (the engine's default).
  if (!(stored.version >= 16)) stored.cp4Waterfalls = true;
  // Version 17 draws the in-game text in OpenMTM2's own font (Russo One) over any installed game's bitmap fonts.
  if (!(stored.version >= 17)) stored.systemFont = true;
  // The right stick's ways became inputs of their own, in place of the "Enable Right Stick Camera Control" switch: an
  // action with buttons of its own keeps them and takes its way too, and with the switch off the ways stay unbound.
  if (stored.padAxisBindings !== true) {
    const on = stored.padCameraRotation !== false;
    const pad = { ...(stored.padBindings ?? {}) };
    for (const [id, way] of [["viewLeft", PAD.RS_LEFT], ["viewRight", PAD.RS_RIGHT], ["cameraUp", PAD.RS_UP], ["cameraDown", PAD.RS_DOWN]]) {
      if (Array.isArray(pad[id])) { if (on && !pad[id].includes(way)) pad[id] = [...pad[id], way]; } else if (!on) pad[id] = [];
    }
    stored.padBindings = pad;
    stored.padAxisBindings = true;
  }
  delete stored.padCameraRotation;
  // The lens zoom works without the Z-mode cameras option now: only a zoom that option showed is kept.
  if (!("cameraFovZoom" in stored)) stored.cameraFovZoom = (stored.zModeCameras === true ? keptZoom(stored.zModeZoom) : null) ?? ZOOM_ONE;
  stored.version = SETTINGS_VERSION;
  delete stored.showHiddenTrucks;
  // "MTM1 no terrain overlap" became "Terrain overlap", for every track.
  delete stored.mtm1TerrainOverlap;
  // The rumble readout is no longer offered (Options, Keys): a race never shows it.
  delete stored.padRumbleReadout;
  // The films became videos, with a switch for the start ones and one for the race's.
  if (stored.films === false) stored.introVideos = stored.resultVideos = false;
  if (stored.copyFilms !== undefined) stored.copyVideos = !!stored.copyFilms;
  delete stored.films;
  delete stored.copyFilms;
  // A value that is not one of the choices draws the default.
  if (!AA_CHOICES.some((mode) => mode.id === stored.aa)) delete stored.aa;
  // The lighting's figures whole and in their ranges, whatever an older save or another app's file left out.
  if ("lighting" in stored) stored.lighting = lightingSettings(stored.lighting);
  if ("nightGlow" in stored) stored.nightGlow = Math.round(nightGlowShare(stored.nightGlow) * 100);
  if ("sharpness" in stored) stored.sharpness = Math.round(sharpnessShare(stored.sharpness) * 100);
  // Community Patch 4's strength sliders are 0 to 300 %, as the engine clamps them on reading.
  for (const key of ["cp4TerrainNormalStrength", "cp4WaterNormalStrength", "cp4NormalMapStrength"]) {
    if (!(key in stored)) continue;
    if (Number.isFinite(stored[key])) stored[key] = Math.min(CP4_NORMAL_STRENGTH.max, Math.max(CP4_NORMAL_STRENGTH.min, stored[key]));
    else delete stored[key];
  }
  // Older MTM2 Classic saves predate the Helicopter response. Keep any explicit override.
  if (stored.physics === "mtm2" && !("heliResponse" in stored)) stored.heliResponse = "classic";
  if (!GRAPHICS_PRESETS.some((preset) => preset.id === stored.graphics)) delete stored.graphics;
  const extensions = extensionSettingDefaults();
  for (const [id, defaults] of Object.entries(extensions)) extensions[id] = { ...defaults, ...(stored.extensions?.[id] ?? {}) };
  // An imported extension's are kept as they are, its POD mounted or not: its manifest checks them where they are used
  // (game/extensions/format.js `chosenSettings`).
  for (const [id, values] of Object.entries(stored.extensions ?? {})) {
    if (!(id in extensions) && /^[a-z0-9-]{1,24}$/.test(id) && values && typeof values === "object" && !Array.isArray(values)) extensions[id] = values;
  }
  if (!stored.extensionTrucks || typeof stored.extensionTrucks !== "object" || Array.isArray(stored.extensionTrucks)) delete stored.extensionTrucks;
  stored.disabledExtensions = Array.isArray(stored.disabledExtensions) ? [...new Set(stored.disabledExtensions.filter((id) => typeof id === "string"))] : [];
  return { ...DEFAULT_SETTINGS, ...stored, extensions };
}

/** The format name an exported options file carries (Options, Data). */
export const OPTIONS_FILE_FORMAT = "openmtm2-options";

/** An options file as Options, Data exports it: `{ format, version, exported, settings }`. */
export function optionsFile(settings, now = new Date()) {
  return { format: OPTIONS_FILE_FORMAT, version: SETTINGS_VERSION, exported: now.toISOString(), settings };
}

/**
 * The settings in an exported options file (its text), brought up to this version: `{ settings }`, or `{ error }` for
 * a file that is not one, or is from a newer version of the app than this one.
 */
export function readOptionsFile(text, t = createStrings()) {
  let data;
  try { data = JSON.parse(text); } catch { return { error: t("That file is not a settings file (it is not JSON).") }; }
  if (data?.format !== OPTIONS_FILE_FORMAT || !data.settings || typeof data.settings !== "object" || Array.isArray(data.settings)) {
    return { error: t("That file is not an OpenMTM2 settings file.") };
  }
  const version = Number.isInteger(data.version) ? data.version : 0;
  if (version > SETTINGS_VERSION) return { error: t("Those settings are from a newer OpenMTM2 (version <<1>>; this one reads up to <<2>>).", version, SETTINGS_VERSION) };
  return { settings: migrateSettings({ ...data.settings, version }) };
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Not persisted; the session keeps working with what it has.
  }
}

export function clearSettings(storage = globalThis.localStorage) {
  try {
    storage.removeItem(KEY);
  } catch {
    // The OPFS data can still be cleared when local storage is unavailable.
  }
}

/**
 * The "MTM1 Classic preset" (Options, Advanced): every MTM1 choice on, the 1996 physics, the original backdrops shown,
 * no port dust or sparks (MTM1's own particles stand in) nor wet and dirty trucks, the enhanced graphics off and the textures smoothed.
 * Changes `settings` in place.
 */
export function applyMtm1Classic(settings) {
  Object.assign(settings, {
    mtm1EarthSky: true, terrainOverlap: false, mtm1TrucksApart: true, originalBackdrops: true, mtm1Particles: true, mtm1Sounds: true,
    backdrops: true, dustAmount: 0, dustEffects: false, sparkAmount: 0, sparks: false, truckGrime: false,
    physics: "mtm1", graphics: "off", look: "enhanced", hdWeather: false, cameraClearance: true, cameraFollowSlope: false, advancedFollowHill: false, balancedFollowHill: false,
    cameraSystem: "mtm1", aiBehaviour: "mtm1", shiftInAuto: false, mapCheckpoint: false, mapTransparency: 0, captionBar: true,
    mapStyle: "classic", nameTransparency: 0, systemFont: false,
  });
  return settings;
}

/** Every MTM1 choice off: MTM2's sky, tile overlap, particles, sounds and physics, and a truck name to the archive mounted first. */
const NO_MTM1 = Object.freeze({
  mtm1EarthSky: false, terrainOverlap: true, mtm1TrucksApart: false, mtm1Particles: false, mtm1Sounds: false, physics: "auto",
});

/** Community Patch 4 beta 0.55's race rules all off: the MTM2 Classic preset is the 1998 game's rules. */
export const NO_CP4_RULES = Object.freeze({
  cp4DragNoHeli: false, cp4DragStayCrashed: false, cp4DragSidewaysDq: false, cp4HeliSegmentStart: false, cp4CpuSelfRight: false, cp4LowSpeedNeutral: false,
  cp4HitSpin: false,
});

/**
 * The "MTM2 Classic preset" (Options, Advanced): the 1998 game's own picture, cameras, computer drivers and truck names in the commentary, and the Classic helicopter response. No MTM1 choice, the original backdrops and
 * grey dust, the game's few puffs, no sparks, splashes or wet and dirty trucks, MTM2's water and truck reflections and the backdrops, none of
 * Community Patch 3's weather or reflections, and the enhanced graphics off. Changes `settings` in place.
 */
export function applyMtm2Classic(settings) {
  Object.assign(settings, NO_MTM1, {
    physics: "mtm2", heliResponse: "classic", originalBackdrops: true, greyDust: true, hdWeather: false, reflections: false, waterSplash: false, truckGrime: false,
    dustAmount: 1, dustEffects: true, sparkAmount: 0, sparks: false,
    waterReflections: true, truckReflections: true, backdrops: true, graphics: "off", cameraClearance: true, cameraFollowSlope: false, advancedFollowHill: false, balancedFollowHill: false,
    cameraSystem: "mtm2", aiBehaviour: "mtm2", shiftInAuto: false, mapCheckpoint: false, commentaryTruckNames: true, ...NO_CP4_RULES,
    mapTransparency: 0, captionBar: true, mapStyle: "classic", nameTransparency: 0, systemFont: false,
  });
  return settings;
}

/**
 * The "OpenMTM2 preset" (Options, Advanced, and Setup's Enhanced graphics): the port's own picture. No MTM1 or MTM2
 * choice (MTM1's trucks stay listed apart, which hides nothing), the track backdrops (HD ones where an archive has them), tire tracks, splashes, wet and dirty trucks, Few dust and the normal sparks, every enhanced part, the glossy
 * paint among them (Max), Community Patch 3's terrain detail, HD weather and reflections, and the Fast helicopter response. Changes `settings` in place.
 */
export function applyOpenMtm2(settings) {
  Object.assign(settings, NO_MTM1, {
    heliResponse: "fast", mtm1TrucksApart: true, originalBackdrops: false, greyDust: false, waterReflections: false, truckReflections: false, backdrops: true,
    tireTracks: true, waterSplash: true, truckGrime: true, dustAmount: 1, dustEffects: true, sparkAmount: 2, sparks: true,
    ...GRAPHICS_FLAGS.max, glossyPaint: true, graphics: "max", look: "enhanced",
    terrainDetail: true, hdWeather: true, reflections: true, cameraClearance: true, cameraFollowSlope: false, advancedFollowHill: true, balancedFollowHill: false, groundBoxGrain: false,
    cameraSystem: "omtm2", aiBehaviour: "omtm2", shiftInAuto: true, mapCheckpoint: true, commentaryTruckNames: false,
    mapTransparency: 0.5, captionBar: false, soloChat: true, mapStyle: "openmtm2", nameTransparency: 0.5, systemFont: true,
  });
  return settings;
}

/** The settings the OpenMTM2 preset writes, recorded by running it on a scratch copy of the defaults. */
const ENHANCED_KEYS = (() => {
  const written = new Set();
  applyOpenMtm2(new Proxy({ ...DEFAULT_SETTINGS }, { set(target, key, value) { written.add(key); target[key] = value; return true; } }));
  return Object.freeze([...written]);
})();

/**
 * Setup's "Standard" graphics: every setting the OpenMTM2 preset writes back to its default, so the picture is the one a
 * new player had before Setup offered the choice. Changes `settings` in place.
 */
export function applyStandardGraphics(settings) {
  for (const key of ENHANCED_KEYS) settings[key] = DEFAULT_SETTINGS[key];
  return settings;
}

/** Setup's two graphics choices: "enhanced" (the OpenMTM2 preset) and "standard" (the defaults). */
export const SETUP_GRAPHICS = Object.freeze(["standard", "enhanced"]);

/** Apply one of Setup's graphics choices to `settings`. */
export const applySetupGraphics = (settings, choice) => (choice === "standard" ? applyStandardGraphics(settings) : applyOpenMtm2(settings));

/** Which of Setup's choices `settings` match: "enhanced" when every OpenMTM2 preset setting is in place, else "standard". */
export function setupGraphicsOf(settings) {
  const enhanced = applyOpenMtm2({ ...DEFAULT_SETTINGS });
  return ENHANCED_KEYS.every((key) => JSON.stringify(settings?.[key]) === JSON.stringify(enhanced[key])) ? "enhanced" : "standard";
}

/** Whether settings were ever saved in this browser (a first start has none). */
export function hasSavedSettings(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(KEY) != null;
  } catch {
    return false;
  }
}
