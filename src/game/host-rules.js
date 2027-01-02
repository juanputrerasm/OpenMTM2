/*
  Host rules (online rooms, server 0.4.0 `rules`): the game rules the room's owner decides for everyone, sent as one
  flat object with the race's start and applied over each player's own settings for that race only. What each player
  keeps for themselves (cameras, keys, gamepad, graphics, sound) is not a rule.

  Rule names are the settings' keys; an extension's settings travel as `ext.<extension id>.<key>`.
*/
import { trackAiSpeed } from "./ai-speed.js";
import { EXTENSIONS, settingsForExtension } from "./extensions/loader.js";

/** The settings the owner decides for the room. */
export const HOST_RULE_KEYS = Object.freeze([
  "physics", "aiBehaviour", "aiSpeed", "opponentFps", "sonicTrucks", "shiftInAuto", "checkpointHeli", "difficulty",
  // The CommPatch4 physics' collisions, so a room's trucks meet the props the same way (docs/CP4_EXE_ANALYSIS.md 11).
  "cp4Collision",
  // Community Patch 4 beta 0.55's race rules (docs/CP4_EXE_ANALYSIS.md 24).
  "cp4DragNoHeli", "cp4DragStayCrashed", "cp4DragSidewaysDq", "cp4HeliSegmentStart", "cp4CpuSelfRight", "cp4LowSpeedNeutral",
  // Beta 0.56's Accurate Hit Spin (docs/CP4_056_FEATURES.md 5.2, 8.2).
  "cp4HitSpin",
]);

/**
 * Host rules that tune only computer trucks or their driver. They are not saved in replay conditions: a fair
 * race against a recorded truck does not need them. `aiSpeedDrag`, `aiSpeedRumble` and `trackAiSpeeds` feed the
 * resolved `aiSpeed` a room sends.
 */
export const AI_RULE_KEYS = Object.freeze(["aiBehaviour", "aiSpeed", "aiSpeedDrag", "aiSpeedRumble", "opponentFps", "sonicTrucks", "trackAiSpeeds"]);

/**
 * Simulation and driving options shared for a fair replay race that are not room host rules (a room sends Wheels
 * damage separately, and these stay with each player online). `difficulty` stays a shared rule for rooms and
 * events: in MTM2 it changes the player's transfer ratio, Rookie analog steering and the friction circle above
 * Rookie as well as the computer trucks. A live ghost race keeps the driver's own skill level.
 */
export const EXTRA_RACE_RULE_KEYS = Object.freeze([
  "heliResponse", "crashDamage", "looseWheels", "looseWheelsRepairS", "autoShift", "steeringResponse", "steerModel",
  "steerRange", "steerExpo", "steerSpeedSens", "fullAutopilot", "autoStage", "cprSkill", "cp4SubstepsOffline",
]);

/** How a `Settings` key is shared. */
export const SettingClass = Object.freeze({ SharedRaceRule: "shared", AiHostRule: "ai", Local: "local" });

/** `Settings` keys that are this player's own preferences or machine state, never shared or saved in conditions. */
export const LOCAL_SETTING_KEYS = Object.freeze([
  "aa", "advancedFollowHill", "aiHorn", "aiNames", "aiSfxReduce", "aiYeeHaw", "ambientOcclusion",
  "autoFullscreen", "backdrops", "balancedFollowHill", "bindings", "cameraClearance", "cameraFollowSlope",
  "cameraFovZoom", "cameraSystem", "cameraTilt", "cameraTiltSwap", "cameraTurn", "cameraZoom", "captionBar",
  "chaseFov", "chaseMirror", "chaseMirrorSize", "cockpitLook", "commentary", "commentaryTruckNames", "copyVideos",
  "cp3Commentary", "cp4GroundBoxDetail", "cp4NormalMapStrength", "cp4ShadowShells", "cp4TerrainNormalAlways",
  "cp4TerrainNormalStrength", "cp4VegetationShadows", "cp4WaterNormalAlways", "cp4WaterNormalStrength",
  "cp4WaterfallDroplets", "cp4Waterfalls", "cpxWalls", "dashboard", "defaultCircuitLaps", "defaultCircuitLapsOn",
  "defaultOpponents", "defaultRallyLaps", "defaultRallyLapsOn", "defaultSummitMinutes", "defaultSummitMinutesOn",
  "detailLevel", "developer", "disabledExtensions", "dragBeams", "dragRoster", "dragRosterSize",
  "dragSplitScreen", "drawCells", "dustAmount", "dustEffects", "enhancedWater", "evoEngineCounters", "evoForest",
  "evoForestModelFt", "evoGrass", "evoGrassRange", "evoLife", "evoParticles", "extensionTrucks", "extensions",
  "finder", "flyControls", "fpsCounter", "fpsLimit", "fpsLimitValue", "freeLook", "freeLookDrag", "freeLookHold",
  "freeLookInvert", "gameMode", "glossyPaint", "graphics", "greyDust", "groundBoxGrain", "groundDetail",
  "hdWeather", "hudTextSize", "inertiaLens", "installTipSeen", "introVideos", "kookyHorn", "language", "laps",
  "lensEffects", "lighting", "look", "mapCheckpoint", "mapLineWidth", "mapStyle", "mapTransparency", "menuMusic",
  "minimap", "mirrorOn", "momentaryCockpitLookBack", "momentaryExternalLookBack", "mouseWheelFovZoom",
  "mouseWheelZoom", "mouseWheelZoomReverse", "mtm1EarthSky", "mtm1NoOverlap", "mtm1Particles", "mtm1Sounds",
  "mtm1TrucksApart", "mtm2Blimp", "nameTransparency", "names", "naturalLight", "net", "nightGlow", "offline",
  "openMapMode", "openMapZoom", "opponentTrucks", "opponents", "originalBackdrops", "padAxisBindings",
  "padBindings", "padDeadZone", "padPedals", "padRumble", "padRumbleLevel", "padRumbleStrength", "padSteering",
  "raceLine", "rainPuddles", "realisticCrush", "reflections", "renderScale", "replayEffects", "replayFreeLook",
  "resultVideos", "richParticles", "saveHallReplays", "sharpness", "shortViewCycle", "shortViews",
  "showHiddenTracks", "skin", "skipStartScreen", "snowCover", "soloChat", "sound", "sparkAmount", "sparks",
  "startPlace", "sunFlare", "systemFont", "teamPicks", "terrainDetail", "terrainOverlap", "terrainSmoothing",
  "textCommentary", "textureSize", "timeOfDay", "timingHud", "tireTracks", "touchControls", "trackFilter",
  "trackFilterOpen", "trackLengths", "trackType", "trackTypeOpen", "truckEngineSounds", "truckGrime",
  "truckLamps", "truckReflections", "txvFog", "txvSky", "txvSkyImage", "units", "view", "volumetricWeather", "vr",
  "vsync", "waterReflections", "waterSplash", "weather", "weatherAmount", "wheel", "wording", "zModeCameras",
  "zModeZoom",
]);

/**
 * The class of a setting key, or null when a new field has not been classified yet. Every key in
 * `DEFAULT_SETTINGS` must return a class; `everySettingIsClassified` test enforces this.
 */
export function settingClass(key) {
  if (AI_RULE_KEYS.includes(key)) return SettingClass.AiHostRule;
  if (HOST_RULE_KEYS.includes(key) || EXTRA_RACE_RULE_KEYS.includes(key)) return SettingClass.SharedRaceRule;
  if (LOCAL_SETTING_KEYS.includes(key)) return SettingClass.Local;
  return null;
}

/** Whether a setting is a shared race rule for a fair replay race. */
export const isSharedRaceRule = (key) => settingClass(key) === SettingClass.SharedRaceRule;

const ruleValue = (v) => (typeof v === "boolean" || typeof v === "string" || (typeof v === "number" && Number.isFinite(v)) ? v : undefined);

/**
 * The owner's rules from their settings, with the chosen extension's settings (`extensionId`, or none) and the AI Speed
 * they have for the room's `track` (`{ key, raceType }`, or none).
 */
export function hostRules(settings, extensionId = null, track = null) {
  const out = {};
  for (const key of HOST_RULE_KEYS) {
    const v = ruleValue(settings?.[key]);
    if (v !== undefined) out[key] = v;
  }
  if (track) out.aiSpeed = trackAiSpeed(settings, track.raceType, track.key);
  const extension = extensionId ? EXTENSIONS.find((e) => e.id === extensionId) : null;
  if (extension) {
    for (const [key, value] of Object.entries(settingsForExtension(settings, extension))) {
      const v = ruleValue(value);
      if (v !== undefined) out[`ext.${extension.id}.${key}`] = v;
    }
  }
  return out;
}

/**
 * A player's settings with the owner's rules over them, for one race: a new object, the player's own left as they were.
 * Unknown rule names are ignored, and a value of another type than the setting's is too.
 */
export function withHostRules(settings, rules) {
  if (!rules || typeof rules !== "object") return settings;
  const out = { ...settings, extensions: { ...(settings?.extensions ?? {}) } };
  for (const [name, value] of Object.entries(rules)) {
    if (HOST_RULE_KEYS.includes(name)) {
      const mine = settings?.[name];
      if (mine === undefined || typeof mine === typeof value) out[name] = value;
      continue;
    }
    const m = /^ext\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_]+)$/.exec(name);
    const extension = m && EXTENSIONS.find((e) => e.id === m[1]);
    if (!extension || !extension.settings.some((s) => s.key === m[2])) continue;
    out.extensions[extension.id] = { ...settingsForExtension(settings, extension), ...(out.extensions[extension.id] ?? {}), [m[2]]: value };
  }
  return out;
}
