/*
  Options, Display, Lighting (OpenMetalCrush's `LightingSettings`): what the player makes of the trucks' lamps, saved in
  `settings.lighting` under the names, defaults and ranges OpenMetalCrush saves, so an options file goes from one to the
  other. The two widths shape only OpenMetalCrush's ray-traced lamps: this port keeps them as saved and offers no slider
  for them, its pools being the wide ones all along. Its `combineRoofLights` is ray tracing's too, and is not kept.
*/

/** Each figure's least and most, whole percents. */
export const LIGHTING_RANGES = Object.freeze({
  headlightRange: [100, 200], headlightWidth: [0, 100], beamLength: [100, 150], beamSoftness: [0, 100],
  roofLightRange: [100, 3000], roofLightWidth: [0, 100], roofBeamLength: [50, 3000], roofBeamBrightness: [0, 100],
  roofBeamSoftness: [0, 100], beaconIntensity: [0, 100],
});

/** "Reset to Default". */
export const DEFAULT_LIGHTING = Object.freeze({
  headlightRange: 100, headlightWidth: 0, beamLength: 100, beamSoftness: 0,
  roofLightRange: 100, roofLightWidth: 0, roofBeamLength: 100, roofBeamBrightness: 0, roofBeamSoftness: 0, beaconIntensity: 50,
});

/** "Apply Modern Preset": softer headlight rays, and roof lamps that reach far and burn bright. */
export const MODERN_LIGHTING = Object.freeze({
  headlightRange: 100, headlightWidth: 100, beamLength: 100, beamSoftness: 100,
  roofLightRange: 3000, roofLightWidth: 50, roofBeamLength: 3000, roofBeamBrightness: 100, roofBeamSoftness: 50, beaconIntensity: 50,
});

/** "Night glow": its default and its most, percent. */
export const NIGHT_GLOW = Object.freeze({ standard: 100, most: 150 });

const isNumber = (v) => typeof v === "number" && Number.isFinite(v);
const held = (v, [least, most]) => Math.min(most, Math.max(least, Math.round(v)));

/**
 * The saved figures (`settings.lighting`), whole: a missing or odd one is the default, the rest held in their ranges. A
 * save from when the roof lamps' reach set their rays' length too has the one for the other.
 */
export function lightingSettings(saved) {
  const from = saved && typeof saved === "object" && !Array.isArray(saved) ? { ...saved } : {};
  if (isNumber(from.roofLightRange) && from.roofBeamLength === undefined) from.roofBeamLength = Math.max(100, from.roofLightRange);
  return Object.fromEntries(Object.entries(LIGHTING_RANGES).map(([key, range]) => [key, held(isNumber(from[key]) ? from[key] : DEFAULT_LIGHTING[key], range)]));
}

/** "Night glow" as saved, a share: 1 the port's own. */
export const nightGlowShare = (saved) => held(isNumber(saved) ? saved : NIGHT_GLOW.standard, [0, NIGHT_GLOW.most]) / 100;

/** A roof lamp's ray against a headlight's at "Roof light intensity" 0, the game's own strength, and at 100. */
const ROOF_BEAM = Object.freeze([0.303, 3]);

/**
 * What the figures come to. On the ground: `range` and `roofRange` times a pool's reach, `roofSurface` times a roof
 * lamps' pool's strength, `beacon` times the beacons'. In the air, for the headlights (`beam`) and the roof lamps
 * (`roofBeam`): `length` times a ray's length and `strength` times its brightness.
 */
export function lightingScales(saved) {
  const l = lightingSettings(saved);
  const alpha = (softness) => 1 - 0.8 * softness / 100;
  const roof = ROOF_BEAM[0] + (ROOF_BEAM[1] - ROOF_BEAM[0]) * l.roofBeamBrightness / 100;
  return {
    range: l.headlightRange / 100, roofRange: l.roofLightRange / 100, roofSurface: roof / ROOF_BEAM[0], beacon: l.beaconIntensity / 50,
    beam: { length: l.beamLength / 100, strength: alpha(l.beamSoftness) },
    roofBeam: { length: l.roofBeamLength / 100, strength: alpha(l.roofBeamSoftness) * roof },
  };
}

/** A beam `length` times as long, its sides as steep: `{ length, base, rim }` of a lamp's cone. */
export function stretchedBeam({ length, base, rim }, scale) {
  return scale === 1 ? { length, base, rim } : { length: length * scale, base, rim: Math.max(0, base + (rim - base) * scale) };
}
