/*
  A truck's lamps (MONSTER_EXE_ANALYSIS.md 11b, 0x579f10 and 0x57a080). The TRK lists each lamp: its
  type, where it sits on the body, its lens bitmap and, for a headlight, the cone of light it throws.
  Whether a lamp is lit depends on its type, on the truck's lamp switch (`lamps`: 0 off, 2 on, 1 the headlights
  without the roof lamps; the game sets 2 in a dusk or night race and the Headlights key, L, turns it for the player's
  truck),
  on the brakes, on the gear and on whether the viewer sits in the truck's own cockpit.
*/
import { darkOf, isSunrise, isWeather, plainWeather } from "./weather.js";

/** The lamp switch the truck starts a race with: on when the weather lights the lamps. */
export const lampsAtStart = (weatherHeadlights) => (weatherHeadlights ? 2 : 0);

/**
 * Whether a race in `weather` starts with every truck's lamps on: the game's lamp weathers (Dusk, Night, Pitch Black:
 * `WEATHER_LOOK`'s `headlights`) and, as OpenMetalCrush (`truck_lights::weather_lamps`, user 2026-12-08), Foggy, Dense
 * Fog, Rain and Snow, where the game left them off. The weather's other lamp rules (the beams in the base look, the
 * pools, the lit ground) stay the game's. `headlights` is the weather's own flag.
 */
export const weatherLamps = (weather, headlights) => !!headlights || plainWeather(weather) >= 2;

/**
 * The Headlights key: the switch goes from off to on and from on to off. A truck with roof lamps or beacons (`hasAux`)
 * has a stop between: off, all its lamps (2), the headlights alone (1), off.
 */
export const toggleLamps = (lamps, hasAux = false) => (!lamps ? 2 : lamps === 2 && hasAux ? 1 : 0);

/** Whether the headlights are lit: at either level of the switch, which both light the tail lamps and the dials too. */
export const mainLampsOn = (lamps) => lamps === 1 || lamps === 2;

/** Whether a truck has roof lamps (type 3), which the switch's middle stop puts out. */
export const hasRoofLamps = (lights = []) => lights.some((l) => l.type === 3);

/** Rear brake pressure above this lights a brake lamp (`0x617e80`). */
export const BRAKE_ON = 0.01;

/**
 * How bright a lamp is, 0 to 1.
 * @param {{ type: number, pos: number[] }} light
 * @param {{ lamps: number, braking: boolean, reverse: boolean, cockpit: boolean, night: boolean }} state
 *   `cockpit` is the viewer sitting in this truck's own cockpit, `night` the weather's lamps flag.
 */
export function lightIntensity(light, { lamps, braking, reverse, cockpit, night }) {
  switch (light.type) {
    case 0:
      return mainLampsOn(lamps) ? 1 : 0;
    case 3:
      return lamps === 2 ? 1 : 0;
    case 1:
      if (cockpit) return 0;
      // A lamp on the centre line (the cab's third brake light) shines only when braking.
      if (light.pos[0] === 0) return braking ? (lamps > 0 ? 1 : 0.6) : 0;
      return (braking ? 0.6 : 0) + (lamps > 0 ? 0.4 : 0);
    case 2:
      return !cockpit && lamps > 0 ? 1 : 0;
    case 5:
      return !cockpit && reverse ? 1 : 0;
    default:
      if (light.type < 0) return night ? 1 : 0;
      return lamps > 1 ? 1 : 0;
  }
}

/** A blinking lamp (`msOff` above 0) is on for `msOn` of every `msOn + msOff` milliseconds. */
export function blinkOn(light, ms) {
  if (!(light.msOff > 0)) return true;
  return ms % (light.msOn + light.msOff) < light.msOn;
}

/** A lamp's heading at `seconds`: a beacon turns by its spin speed. */
export const lampHeading = (light, seconds) => light.heading + light.spin * seconds;

/*
  Damage knocks a lamp askew (MONSTER_EXE_ANALYSIS.md 11b, `0x5323e0`). A lamp's knock is `{ pos, heading, pitch }`:
  how far its current position (body axes, feet) and its heading and pitch (radians) have moved from the TRK's.
*/
/** A lamp within this of the dented zone's point (feet, the current position) is knocked. */
export const LAMP_KNOCK_REACH_FT = 2;
/** The most a knock turns a lamp's heading or pitch away from its own, and the most one knock turns it, radians (20 degrees). */
export const LAMP_KNOCK_RAD = 0.349066;

/** A lamp not knocked yet. */
export const freshKnock = () => ({ pos: [0, 0, 0], heading: 0, pitch: 0 });

/**
 * One damage call on zone point `point` with the zone's direction `direction` (body axes): a lamp near it turns by a
 * random step either way, held within LAMP_KNOCK_RAD of its own aim (only a lamp with a cone), and moves along the
 * direction by up to half a foot on x and y and a fifth of that on z. `random()` is in [0, 1). Whether it was near.
 */
export function knockLamp(knock, light, point, direction, random = Math.random) {
  const at = [light.pos[0] + knock.pos[0], light.pos[1] + knock.pos[1], light.pos[2] + knock.pos[2]];
  const d2 = (at[0] - point[0]) ** 2 + (at[1] - point[1]) ** 2 + (at[2] - point[2]) ** 2;
  if (!(d2 < LAMP_KNOCK_REACH_FT ** 2)) return false;
  if (light.coneLength > 0) {
    const turn = (now) => Math.max(-LAMP_KNOCK_RAD, Math.min(LAMP_KNOCK_RAD, now + random() * 2 * LAMP_KNOCK_RAD - LAMP_KNOCK_RAD));
    knock.heading = turn(knock.heading);
    knock.pitch = turn(knock.pitch);
  }
  const u = random() * 0.5;
  knock.pos[0] += direction[0] * u;
  knock.pos[1] += direction[1] * u;
  knock.pos[2] += direction[2] * u * 0.2;
  return true;
}

/** The cone shows at night for a lit lamp that has a length; a lens bitmap needs the viewer in front of it. */
export function beamShows(light, intensity, night) {
  return night && intensity > 0 && light.coneLength > 0;
}

/** Is the viewer (in body axes) in the half space the lamp faces? Only the heading counts, as in the game. */
export function lensFacesViewer(light, viewer) {
  const dx = viewer[0] - light.pos[0], dz = viewer[2] - light.pos[2];
  return dx * Math.sin(light.heading) + dz * Math.cos(light.heading) > 0;
}

/*
  A lit lamp now (OpenMetalCrush's `lamp_phase`): how brightly, where it is and which way it points. Its lens and the light
  it throws both take it from here, so they blink, turn, bend and hang together.
*/
/** `v` turned by a part's rotation `turn` (row-major) about `pivot`, body axes. */
function turned(turn, v, pivot = [0, 0, 0]) {
  const d = v.map((x, k) => x - pivot[k]);
  return pivot.map((o, r) => o + turn[r * 3] * d[0] + turn[r * 3 + 1] * d[1] + turn[r * 3 + 2] * d[2]);
}
/** Where a lamp is with its `knock` (`pose` the part it is on, as it hangs: `{ pivot, turn }`), body axes. */
export const lampPlace = (light, knock) => {
  const at = light.pos.map((v, k) => v + knock.pos[k]);
  return knock.pose?.turn ? turned(knock.pose.turn, at, knock.pose.pivot) : at;
};
/** A direction of the lamp's, turned with the part it is on. */
export const lampAim = (way, knock) => (knock.pose?.turn ? turned(knock.pose.turn, way) : way);

/**
 * A lamp's `{ level, at, aim }` at `clockMs`, body axes; null while it is out or gone with its part (`knock.pose.gone`).
 * `rich`: "Truck lamps", by `lampLevel`; else by `lightIntensity`.
 */
export function lampPhase(light, state, knock, clockMs, rich) {
  if (knock?.pose?.gone || !blinkOn(light, clockMs)) return null;
  const level = rich ? lampLevel(light, state) : lightIntensity(light, state);
  if (!(level > 0)) return null;
  const k = knock ?? freshKnock();
  return { level, at: lampPlace(light, k), aim: lampAim(lampWay(lampHeading(light, clockMs / 1000) + k.heading, light.pitch + k.pitch), k) };
}

/** The half-angle a turning beacon's light spreads round, rad, its flash's and the light it throws alike. */
export const BEACON_HALF_ANGLE = 1.35;
/** A lit beacon's lens against the screen's white, in the dark. */
export const BEACON_EMISSION = 6;

/** The names of the game's stock lamp flares, which have no outline of a lamp: a lens of these is a soft glow. */
const STOCK_FLARES = ["HEADLITE.RAW", "BRAKLITE.RAW", "BRLITE.RAW"];
/** Whether a lamp's bitmap (`source`) is art of its own, to be drawn as its lens. */
export const dedicatedLampArt = (source) => !!source && !STOCK_FLARES.includes(String(source).toUpperCase());

/** How bright a lamp's lens is lit at `level`: a beacon's (`beacon`), with "Truck lamps" (`rich`) `lensGlow`, else `level`. */
export function lensStrength(light, level, state, { rich = false, beacon = false } = {}) {
  if (!beacon) return rich ? lensGlow(light, level, state.daylight) : level;
  const daylight = rich ? state.daylight : state.night ? 0 : 1;
  return BEACON_EMISSION * level * (1 - 0.55 * Math.min(1, Math.max(0, daylight)));
}

/*
  Lamps of the port's own, for "Truck lamps" (docs/VISUALS.md, "Lamps"). Which lamp a truck has
  and where is still the TRK's, and the lamp switch, the brakes and the gear still decide what is
  lit. What changes is how a lit lamp is drawn, and three things about when:

   - a headlight lights the ground whenever it is lit, not only in the weathers that light the
     lamps at the start (the Headlights key switched the lens and the beam, and left the light
     on the ground as the weather had it);
   - its beam is seen in the air by what there is in the air to show it: plainly in fog and at
     night, faintly in rain and snow, hardly at all on a clear day;
   - a tail lamp works as a car's does now: dim and steady with the lamps on, full and at once
     under the brakes whether the lamps are on or not.
*/

/*
  Coloured headlights (OpenMetalCrush PR #25, "Custom Patch"): a headlight or roof lamp whose TRK names the game's red or
  blue cone art (REDFUZZ.RAW, BLUEFUZZ.RAW) throws light of that colour, its beam, its pool on the ground and, in the
  classic look, its cone (`filteredHeadlightPixels`). A headlight is 60% the colour and 40% white, in linear light; a
  roof lamp keeps the pure colour.
*/
/** The white in a coloured headlight's light, linear. */
export const HEADLIGHT_WHITE_SHARE = 0.4;

/** Which channel a headlight's or roof lamp's coloured cone art lights (0 red, 2 blue), or null for another lamp. */
export function coloredBeamChannel(light) {
  if (!(light.type === 0 || light.type === 3) || !(light.coneLength > 0)) return null;
  const name = String(light.coneTexture ?? "").toUpperCase();
  if (name === "REDFUZZ.RAW") return 0;
  if (name === "BLUEFUZZ.RAW") return 2;
  return null;
}

/** A coloured headlight's or roof lamp's tone, linear (`coloredBeamChannel`), or null for one in the usual warm white. */
export function headlightBeamTone(light) {
  const channel = coloredBeamChannel(light);
  if (channel === null) return null;
  const tone = Array(3).fill(light.type === 0 ? HEADLIGHT_WHITE_SHARE : 0);
  tone[channel] = 1;
  return tone;
}

/**
 * A coloured headlight's cone art in the classic look (sRGB bytes, `rgba`): each texel's strongest channel goes to the
 * lamp's `channel` and 40% of it, in linear light, to the others, so the cone keeps its pattern and black stays black.
 * Alpha is kept. A copy; the art itself is left for the lenses and lamps that share it.
 */
export function filteredHeadlightPixels(rgba, channel) {
  const white = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const s = i / 255;
    const linear = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    white[i] = srgbByte(linear * HEADLIGHT_WHITE_SHARE);
  }
  const out = new Uint8Array(rgba);
  for (let i = 0; i < out.length; i += 4) {
    const peak = Math.max(out[i], out[i + 1], out[i + 2]);
    out[i] = out[i + 1] = out[i + 2] = white[peak];
    out[i + channel] = peak;
  }
  return out;
}

/** A linear value, 0 to 1, as an sRGB byte. */
function srgbByte(c) {
  const v = Math.min(1, Math.max(0, c));
  const s = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

/**
 * A lit lamp's own colour, linear, by its type: a headlight's warm white (or the colour of its cone art,
 * `headlightBeamTone`), a tail or brake lamp's red (the game's lamp art is a pink that no tail lamp is), a reversing
 * lamp's white. Null for a lamp of another kind, which keeps the colour of its own art.
 */
export function lampTone(light) {
  if (light.type === 0 || light.type === 3) return headlightBeamTone(light) ?? [1, 0.92, 0.8];
  if (light.type === 1) return [1, 0.045, 0.02];
  if (light.type === 5) return [1, 0.97, 0.92];
  return null;
}

/** With the lamps on and the brakes off a tail lamp burns at this share of its brake light. */
export const TAIL_RUNNING = 0.22;

/**
 * How bright a lamp is, 0 to 1, as `lightIntensity` but for the tail lamps: running at
 * `TAIL_RUNNING` with the lamp switch on, full under the brakes with it on or off. The cab's
 * third lamp, on the centre line, is a brake lamp only.
 */
export function lampLevel(light, state) {
  if (light.type !== 1) return lightIntensity(light, state);
  if (state.cockpit) return 0;
  if (state.braking) return 1;
  return light.pos[0] === 0 || !(state.lamps > 0) ? 0 : TAIL_RUNNING;
}

/**
 * How brightly a lit lamp's lens glows against the screen's white, for a lamp at `level` (0 to
 * 1) in a weather as light as `daylight` (game/weather.js `light`, 1 a clear day): a lamp is
 * several times white, so that the lens flares it (render/lens.js), and is seen less by day,
 * when there is a bright picture round it. A headlight is brighter than a tail lamp.
 */
export function lensGlow(light, level, daylight = 1) {
  const full = light.type === 0 || light.type === 3 ? 3.5 : light.type === 1 ? 2.25 : 3;
  return level * full * (1 - 0.55 * Math.min(1, Math.max(0, daylight)));
}

/**
 * How much there is in the air to show a beam, by weather, against the dark of Night doubled: a beam of light is seen
 * from the side only by what it lights on its way. Fog shows it best, the dark shows what
 * little dust and damp there always is, rain and snow show it in part, and on a clear day
 * there is next to nothing to see.
 */
export const BEAM_AIR = Object.freeze({ 0: 0.04, 1: 0.08, 2: 1.3, 3: 1.7, 4: 0.6, 5: 0.7, 6: 0.4, 7: 0.5, 8: 0.55, 9: 0.04 });
export const beamAir = (weather) => (isWeather(weather) || isSunrise(weather) ? Math.max(BEAM_AIR[plainWeather(weather)], BEAM_AIR[darkOf(weather)]) : BEAM_AIR[0]);

/**
 * How much of a beam shows against the weather's own light (OpenMetalCrush `truck_lights::beam_contrast`, user
 * 2026-12-08): a beam is light added to the air, which the eye sees only against the dark. Full from Night's light
 * (0.25) down, fading as the day comes up to `BEAM_DAY_SHARE` in daylight: faint in Dusk and Rain, a trace in Foggy,
 * Dense Fog and Snow. It weighs `beamAir`.
 */
export const BEAM_DAY_SHARE = 0.08;
export function beamContrast(daylight) {
  const dark = Math.min(1, Math.max(0, (1 - daylight) / 0.75));
  return BEAM_DAY_SHARE + (1 - BEAM_DAY_SHARE) * dark ** 1.5;
}

/**
 * How strongly a lit headlight lights the ground before it, against its strength in the dark
 * (render/weather-scene.js): by day the sun's own light drowns it.
 */
export const headlightReach = (daylight = 1) => Math.min(1, Math.max(0.06, 1.2 - 1.15 * daylight));

/** How far past its drawn cone a lamp's light still reaches the ground, as a share of the cone's length. */
export const POOL_REACH = 4;

/** A headlight pool's strength in the dark (three.js's spot light units, which OpenMetalCrush's pools share). */
export const POOL_STRENGTH = 7.2;
/** A pool fades from its middle all the way to its edge. */
export const POOL_PENUMBRA = 1;

/** The pools' warm white, linear (sRGB 0xfff2d8). */
export const POOL_COLOUR = Object.freeze([1, 0.887923, 0.686685]);

/**
 * The light a truck's own lamps throw on the ground ("Truck lamps"), as its TRK defines them: from its headlights (type 0),
 * or its roof lamps (type 3) when it has none, every one of them that throws a beam. `pos` is their middle and `dir`
 * their mean aim, body game axes; `angle` the pool's half-angle: 2.5 times a cone that holds all their cones (each cone's
 * own, widened by how far apart the lamps stand), `DEFAULT_POOL`'s at least and a third of pi at most; `reach` how far it lights, feet; `colour` its light, linear: `POOL_COLOUR`, or with
 * coloured headlights (`headlightBeamTone`) the mean of the lamps' tones, `POOL_COLOUR` for a lamp of the usual white.
 * `roofOnly` says they are its roof lamps. Null for a truck whose lamps throw no beam.
 */
export const headlightPool = (lights = []) => lampPool(lights, 0) ?? lampPool(lights, 3);

/** A second pool, from the roof lamps of a truck that has headlights too (`headlightPool`); null for any other. */
export const roofPool = (lights = []) => (lampPool(lights, 0) ? lampPool(lights, 3) : null);

/** Whether a truck's own pool (`headlightPool`) is lit with its switch at `lamps`: a roof lamps' one only at 2. */
export const poolLit = (lamps, pool) => mainLampsOn(lamps) && !(lamps === 1 && pool?.roofOnly);

/** The pool of a truck's beam lamps of one `type`, or null when it has none. */
function lampPool(lights, type) {
  const lamps = lights.filter((l) => l.type === type && throwsBeam(l));
  if (!lamps.length) return null;
  const pos = [0, 1, 2].map((k) => lamps.reduce((sum, l) => sum + l.pos[k], 0) / lamps.length);
  const dir = [0, 0, 0];
  for (const l of lamps) {
    dir[0] += Math.sin(l.heading) * Math.cos(l.pitch); dir[1] += Math.sin(l.pitch); dir[2] += Math.cos(l.heading) * Math.cos(l.pitch);
  }
  const length = Math.hypot(...dir) || 1;
  for (let k = 0; k < 3; k++) dir[k] /= length;
  const spread = Math.max(...lamps.map((l) => Math.hypot(l.pos[0] - pos[0], l.pos[1] - pos[1])));
  const coneLength = Math.max(...lamps.map((l) => l.coneLength));
  const angle = Math.max(...lamps.map((l) => Math.atan2(Math.max(l.coneRim, l.coneBase) + spread, l.coneLength)));
  const tones = lamps.map(headlightBeamTone);
  const colour = tones.some(Boolean) ? [0, 1, 2].map((k) => tones.reduce((sum, t) => sum + (t ?? POOL_COLOUR)[k], 0) / lamps.length) : [...POOL_COLOUR];
  return { pos, dir, angle: Math.min(Math.max(angle * 2.5, DEFAULT_POOL.angle), Math.PI / 3), reach: coneLength * POOL_REACH, colour, roofOnly: type === 3 };
}

/**
 * Aim the headlight pools and say how strongly each one lights the ground.
 *
 * `slots` are the scene's spot lights, one per truck that can be lit at once. They are shown and
 * hidden all together (`visible`): shown while any truck's pool is lit, the spare ones put out
 * (`intensity` 0), and hidden while none is. Every lit material's shader is built for the
 * number of spot lights shown and sums each of them at every point it draws, lit or put out, so
 * pools that are only put out cost a clear day the same as a night. Two shaders of each
 * material do for the whole race, one with the pools and one without, and the scene builds the
 * one it is not using ahead of need (render/weather-scene.js `warmPools`): hiding the pools one
 * by one made a shader for each count, built on the frame that first drew it, and the
 * Headlights key froze the race on that frame.
 *
 * As the game has it, a weather that lights the lamps lights every truck. With "Truck lamps"
 * (`rich`) each truck follows its own switch (`lit`), in any weather, as strongly as the day
 * leaves it to be seen (`headlightReach`), and its pool is its own lamps' (`pool`, `headlightPool`, placed by the truck's
 * rotation `matrix`): a truck whose lamps throw no beam lights no ground. `strength` is a pool's strength in the dark.
 * `cameraX` and `cameraZ` are the scene camera's (the world's z is mirrored, so a truck's game z
 * is `-cameraZ`). The nearest trucks take the slots. `scales` is what the Lighting options make of them
 * (game/lighting-settings.js `lightingScales`): a headlight pool's reach, a roof lamps' pool's reach and strength.
 * A pool of the roof lamps is not to light the cab of the truck it is on (`cabin`, the one whose 3D cockpit is drawn):
 * its light is marked so (`CAB_BLOCKED`, render/lamp-light.js).
 * @param {Array<{ intensity: number, visible: boolean, position: { set: Function }, target: { position: { set: Function } } }>} slots
 * @param {Array<{ x: number, y: number, z: number, heading: number, lit: boolean, pool?: object, matrix?: number[] }>} trucks
 *   game feet, heading in radians, `matrix` the body's rotation (row-major, body to world, game axes)
 * @param {{ rich: boolean, headlights: boolean, daylight: number, strength: number, cameraX: number, cameraZ: number }} env
 */
export function placeHeadlightPools(slots, trucks, { rich, headlights, daylight, strength, cameraX, cameraZ, scales = null }) {
  const on = rich ? trucks.some((t) => t.lit) : headlights;
  for (const light of slots) light.visible = on;
  const reach = rich ? strength * headlightReach(daylight) : strength;
  const nearest = on
    ? trucks
      .filter((t) => !rich || (t.lit && t.pool !== null))
      .map((t) => ({ t, d: Math.hypot(t.x - cameraX, t.z + cameraZ) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, slots.length)
    : [];
  slots.forEach((light, i) => {
    const near = nearest[i]?.t;
    if (!near) { light.intensity = 0; return; }
    light.intensity = reach;
    // The truck's own lamps' colour, its pool placed or the game's (`headlightPool`).
    const colour = near.pool?.colour ?? POOL_COLOUR;
    light.color?.setRGB(colour[0], colour[1], colour[2]);
    const roof = !!near.pool?.roofOnly, further = (roof ? scales?.roofRange : scales?.range) ?? 1;
    if (roof) light.intensity *= scales?.roofSurface ?? 1;
    if (light.decay !== undefined) light.decay = roof && near.cabin ? CAB_BLOCKED : 0;
    if (rich && near.pool && near.matrix) {
      // The truck's own lamps: from their middle, along their aim, as wide and as far as their cones.
      const m = near.matrix, { pos, dir } = near.pool;
      const at = [0, 1, 2].map((r) => m[r * 3] * pos[0] + m[r * 3 + 1] * pos[1] + m[r * 3 + 2] * pos[2]);
      const way = [0, 1, 2].map((r) => m[r * 3] * dir[0] + m[r * 3 + 1] * dir[1] + m[r * 3 + 2] * dir[2]);
      const x = near.x + at[0], y = near.y + at[1], z = near.z + at[2], far = near.pool.reach;
      light.position.set(x, y, -z);
      light.target.position.set(x + way[0] * far, y + way[1] * far, -(z + way[2] * far));
      light.angle = near.pool.angle;
      light.distance = far * further;
      return;
    }
    const fx = Math.sin(near.heading), fz = Math.cos(near.heading);
    light.position.set(near.x + fx * 6, near.y + 3, -(near.z + fz * 6));
    light.target.position.set(near.x + fx * 90, near.y - 2, -(near.z + fz * 90));
    if (light.angle !== undefined) { light.angle = DEFAULT_POOL.angle; light.distance = DEFAULT_POOL.distance * further; }
  });
}

/**
 * The fall-off of a light that must not come through the roof into the cab it stands on: a pool falls off with nothing,
 * and this little is as good as nothing, but tells the cab's own materials to leave it out (render/lamp-light.js).
 */
export const CAB_BLOCKED = 1e-4;

/** A roof lamps' pool beside the same truck's headlights, against one of theirs. */
export const ROOF_POOL_SHARE = 0.5;

/**
 * Aim the scene's roof lamp spot lights (`slots`), with "Truck lamps": each truck with all its lamps on (`roofLit`) and
 * headlights besides its roof lamps throws a second pool from these (`roof`, `roofPool`), as `placeHeadlightPools` places
 * the first, at `ROOF_POOL_SHARE` of its strength, by its `matrix` (or `roofMatrix`, for a truck whose first pool stands
 * where the game puts it: a replay's). `env` is that call's; whether the lights are shown is `showPools`'s.
 */
export function placeRoofPools(slots, trucks, env) {
  if (!slots.length) return;
  const lit = env.rich ? trucks.filter((t) => t.roofLit && t.roof).map((t) => ({ ...t, lit: true, pool: t.roof, matrix: t.matrix ?? t.roofMatrix })) : [];
  placeHeadlightPools(slots, lit, env);
  for (const light of slots) light.intensity *= ROOF_POOL_SHARE;
}

/**
 * Show or hide every light the trucks' lamps throw on the ground (`groups` of them), all of them while any has light to
 * give, so a lit material's shader is built for two states only. Say so after they are all placed; `on` whether any has.
 */
export function showPools(groups, on) {
  for (const slots of groups) for (const light of slots) light.visible = on;
}

/** The pool of the game's own lamps, the same for every truck: its half-angle (rad) and reach (feet). */
export const DEFAULT_POOL = Object.freeze({ angle: 0.85, distance: 600 });

/** Whether a lamp is one that throws light ahead of the truck: a headlight or a roof lamp, with a cone. */
export const throwsBeam = (light) => (light.type === 0 || light.type === 3) && light.coneLength > 0;

/*
  Beacons (OpenMetalCrush PR #25 and #43, "Custom Patch"), with "Truck lamps": any truck's turning or blinking lamps of
  type 4, and Monster Patrol's others, as the TRK places, switches, times and turns them, light what is about them in their
  own colours, by the phases the game gives them; a lamp that is off throws nothing.
*/
/** A beacon's light against a headlight pool's, the reach of its light (feet), and how many the scene lights at once. */
export const BEACON = Object.freeze({ share: 0.5, rangeFt: 95, slots: 8 });

/**
 * The colour of the bright part of a lamp's art (`rgba`, sRGB bytes), linear, its strongest channel 1; null for art with
 * nothing bright in it. Texels are weighed by their alpha and the cube of their brightness.
 */
export function beaconColour(rgba) {
  const rgb = [0, 0, 0];
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const a = rgba[i + 3] / 255, peak = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) / 255;
    if (peak < 0.08 || a < 0.05) continue;
    const weight = a * peak ** 3;
    for (let k = 0; k < 3; k++) rgb[k] += weight * (rgba[i + k] / 255) ** 2.2;
  }
  const most = Math.max(...rgb);
  return most > 0 ? rgb.map((c) => c / most) : null;
}

/** The colour a lamp art's name says it is: red, blue or white (LITEFUZZ.RAW is white); null when it says none. */
function colourFromName(name) {
  const upper = String(name ?? "").toUpperCase();
  if (upper.includes("RED")) return [1, 0, 0];
  if (upper.includes("BLUE")) return [0, 0, 1];
  if (upper.includes("WHITE") || upper === "LITEFUZZ.RAW") return [1, 1, 1];
  return null;
}

/**
 * A truck's beacons (`truck`: `{ name, lights, lightTextures }`, worker/truck-build.js): its lamps of type 4 that turn or
 * blink, and Monster Patrol's of any type but the headlights, roof, tail and reversing lamps, each `{ lamp, colour }` with the index of its light and its
 * colour, linear. A lamp with a cone takes its cone art's colour (Monster Patrol's white and blue lenses are both
 * HEADLITE, its cones BLUEFUZZ, REDFUZZ or LITEFUZZ), by its name, then by its picture; failing that, its lens's picture,
 * then its lens's name. A lamp with no colour to tell is left out.
 */
export function beaconLamps(truck) {
  const name = String(truck?.name ?? "").replace(/[^0-9a-z]/gi, "").toLowerCase();
  const patrol = name.includes("monsterpatrol");
  const art = (name) => {
    const image = name ? truck.lightTextures?.[name] : null;
    return image?.rgba ? beaconColour(image.rgba) : null;
  };
  const out = [];
  (truck.lights ?? []).forEach((l, lamp) => {
    if ((!patrol && l.type !== 4) || [0, 1, 3, 5].includes(l.type) || !(Math.abs(l.spin ?? 0) > 1e-6 || (l.msOn > 0 && l.msOff > 0))) return;
    const colour = (l.coneLength > 0 ? colourFromName(l.coneTexture) ?? art(l.coneTexture) : null) ?? art(l.source) ?? colourFromName(l.source);
    if (colour) out.push({ lamp, colour });
  });
  return out;
}

/** A lamp's direction in the body's game axes: heading about the vertical, pitch up from the horizon. */
const lampWay = (heading, pitch) => [Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(heading) * Math.cos(pitch)];

/**
 * The light a truck's beacons (`beaconLamps`) throw this frame, one each, as the headlights' pools do
 * (render/weather-scene.js): each lit one (`lampPhase`, never from the cockpit) from its lens, `BEACON.share` of `strength`
 * (a pool's in the dark) shared among all the truck has, so one that blinks off leaves the rest as they were, as strongly
 * as the day (`daylight`) leaves it to be seen. A turning one sweeps round the truck's own level (`up`, the way up of that
 * level; render/lamp-light.js), high and low alike; a still one shines all about it. `pose` is the truck's
 * `{ pos, matrix }` (game feet, row-major body to world), `knocks` the lamps' knocks by light. Each
 * `{ position, target, up, angle, penumbra, distance, intensity, colour }`, scene axes, `up` null for a still one.
 */
export function beaconPools(pose, lights, beacons, state, knocks, daylight, clockMs, strength) {
  const m = pose.matrix;
  const turn = (v) => [0, 1, 2].map((r) => m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2]);
  const seen = { ...state, cockpit: false }, out = [];
  for (const b of beacons) {
    const lamp = lights[b.lamp];
    const phase = lamp ? lampPhase(lamp, seen, knocks?.[b.lamp], clockMs, true) : null;
    if (!phase) continue;
    const spinning = Math.abs(lamp.spin ?? 0) > 1e-6, round = Math.hypot(phase.aim[0], phase.aim[2]);
    if (spinning && round <= 1e-9) continue;
    const at = turn(phase.at), dir = turn(spinning ? [phase.aim[0] / round, 0, phase.aim[2] / round] : [0, -1, 0]), up = turn([0, 1, 0]);
    const pos = [0, 1, 2].map((j) => pose.pos[j] + at[j]), target = [0, 1, 2].map((j) => pos[j] + dir[j] * 10);
    out.push({
      position: [pos[0], pos[1], -pos[2]], target: [target[0], target[1], -target[2]], up: spinning ? [up[0], up[1], -up[2]] : null,
      angle: spinning ? BEACON_HALF_ANGLE : Math.PI, penumbra: spinning ? 1 : 0.01, distance: BEACON.rangeFt,
      intensity: (strength * BEACON.share * phase.level * headlightReach(daylight)) / beacons.length, colour: b.colour,
    });
  }
  return out;
}

/*
  The road behind a truck in its rear lamps' light, with "Truck lamps" (OpenMetalCrush's `rear_pools`): each tail and
  reversing lamp that is lit throws its colour back and down from where it is, brighter under the brakes, whoever's
  cockpit the eye is in. A race's only: a replay keeps no brakes.
*/
/** The rear lamps' light by their type (its reach in feet and its strength), dimmed by `share`; how many at once. */
export const REAR_POOL = Object.freeze({ share: 0.7, pitch: -0.55, slots: 4, tail: Object.freeze([22, 1.2]), reverse: Object.freeze([45, 1.5]) });

/**
 * The light a truck's rear lamps throw this frame, each as `beaconPools` gives a beacon's: `state` as the lamps take it,
 * `knocks` the lamps' knocks by light, `gone` the lamps that went with their parts.
 */
export function rearPools(pose, lights, state, knocks, daylight, clockMs, gone = []) {
  const m = pose.matrix;
  const turn = (v) => [0, 1, 2].map((r) => m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2]);
  const seen = { ...state, cockpit: false }, out = [];
  lights.forEach((lamp, i) => {
    if ((lamp.type !== 1 && lamp.type !== 5) || gone.includes(i) || !blinkOn(lamp, clockMs)) return;
    const level = lampLevel(lamp, seen);
    if (!(level > 0)) return;
    const knock = knocks?.[i] ?? freshKnock();
    const at = turn(lampPlace(lamp, knock)), dir = turn(lampAim(lampWay(Math.PI + knock.heading, REAR_POOL.pitch + knock.pitch), knock));
    const pos = [0, 1, 2].map((j) => pose.pos[j] + at[j]), target = [0, 1, 2].map((j) => pos[j] + dir[j] * 10);
    const [distance, strength] = lamp.type === 5 ? REAR_POOL.reverse : REAR_POOL.tail;
    out.push({
      position: [pos[0], pos[1], -pos[2]], target: [target[0], target[1], -target[2]], angle: 1.35, penumbra: 1, distance,
      intensity: strength * level * REAR_POOL.share * headlightReach(daylight), colour: lampTone(lamp) ?? [1, 1, 1],
    });
  });
  return out;
}

/** The fall-off that says a light is turning beacon `i`: as good as none, as `CAB_BLOCKED`, and read by render/lamp-light.js. */
export const beaconMark = (i) => 1e-3 + i * 1e-4;

/**
 * Aim the scene's beacon or rear lamp spot lights (`slots`) as `beacons` (`nearestBeaconPools`) has them, the spare ones
 * put out. A turning beacon's level goes to `ups`, one a slot (render/lamp-light.js `beaconUps`). Whether they are shown
 * is `showPools`'s, with the headlights' pools.
 */
export function placeBeaconPools(slots, beacons, ups = null) {
  slots.forEach((light, i) => {
    const b = beacons[i];
    if (!b) { light.intensity = 0; return; }
    light.position.set(b.position[0], b.position[1], b.position[2]);
    light.target.position.set(b.target[0], b.target[1], b.target[2]);
    light.angle = b.angle;
    light.penumbra = b.penumbra;
    light.distance = b.distance;
    light.intensity = b.intensity;
    const sweeps = !!(b.up && ups?.[i]);
    light.decay = sweeps ? beaconMark(i) : 0;
    if (sweeps) ups[i].set(b.up[0], b.up[1], b.up[2]);
    light.color?.setRGB(b.colour[0], b.colour[1], b.colour[2]);
  });
}

/** The lights (`beaconPools`, `rearPools`) nearest the camera (`camera`, game feet), `most` of them. */
export function nearestBeaconPools(lights, camera, most = BEACON.slots) {
  const distance = (p) => Math.hypot(p.position[0] - camera[0], p.position[2] + camera[2]);
  return [...lights].sort((a, b) => distance(a) - distance(b)).slice(0, most);
}

/*
  The start gantry's lamps (MONSTER_EXE_ANALYSIS.md 6.1), as the port draws them with "Truck lamps". The game fills
  each lamp bar's texture with one palette colour: dark red through the countdown, then black, and the green bar black,
  then green. The port keeps when each is lit and draws the bar as a row of round lamps behind glass, lit far past
  white so the lens flares them, with a glow about each seen from in front, and in the dark a light of their colour on
  the ground and the trucks under the gantry.
*/
/**
 * `red` and `green` are the lit lamps' own colours, linear. A bar holds as many lamps as fit at `pitchFt` apart, each
 * `radiusFt` across its glass. A lit lamp's face is `face` times white at its middle and its glow `glow` (a tail lamp's
 * is 2.25, `lensGlow`), both less by day as `lensGlow`. In the dark a light of the lit bar's colour, `light`
 * strong (a headlight's pool is `POOL_STRENGTH`), is thrown forward and down from the bar, out to `reachFt`.
 */
export const START_LAMPS = Object.freeze({
  red: Object.freeze([1, 0.045, 0.02]), green: Object.freeze([0.1, 1, 0.32]), pitchFt: 2.2, radiusFt: 0.72, face: 3, glow: 5, light: 2.2, reachFt: 70,
});
/** Which bar is lit, 0 or 1 each: the red through the countdown (`counting`), the green from the start, as the game has it. */
export const startLampsLit = (counting) => ({ red: counting ? 1 : 0, green: counting ? 0 : 1 });
/** How many lamps a bar `lengthFt` long holds. */
export const startLampCount = (lengthFt) => Math.max(1, Math.round(lengthFt / START_LAMPS.pitchFt));
/** How bright a lit start lamp's glow is against the screen's white, in a weather as light as `daylight`. */
export const startLampGlow = (lit, daylight = 1) => lit * START_LAMPS.glow * (1 - 0.55 * Math.min(1, Math.max(0, daylight)));

/*
  4x4 Evolution's lamp groups (EVO2_EXE_ANALYSIS.md 6.6). An Evolution truck's body model has a group per lamp lens
  (LIGHTHL, LIGHTBL and the rest). At load 4x42.exe moves each a little off the body (`0x5d6f50`) and pairs it with a
  TRK light by the light's type and side. After the body it draws each group again, added to the picture, in white at
  the light's brightness this frame (`0x5f8a40`). That brightness (`0x44cc50`) is the lamp's level times how squarely
  it faces the viewer; the fog's clear share is applied by the material (render/atmosphere.js `classicFogDims`).
*/

/** How far 4x42.exe moves each lamp group off the body, game axes (feet): sideways out and forward or back. */
export const EVO_LAMP_NUDGE = Object.freeze({
  BC: [0, 0, -0.04], BL: [-0.02, 0, -0.04], BR: [0.02, 0, -0.04], FL: [0, 0, 0.02], FR: [0, 0, 0.02],
  HL: [-0.02, 0, 0.04], HR: [0.02, 0, 0.04], RL: [-0.02, 0, -0.04], RR: [0.02, 0, -0.04],
});

/** How many times `0x5f8a40` draws each group's glow: twice for the head, fog and brake lamps, once for the rest. */
export const EVO_LAMP_PASSES = Object.freeze({ BC: 1, BL: 2, BR: 2, FL: 2, FR: 2, HL: 2, HR: 2, RL: 1, RR: 1 });

/** A body group's lamp ("HL" for LIGHTHL), or null for a group that is not one. */
export function evoLampGroup(groupName) {
  const match = /^LIGHT(BC|BL|BR|FL|FR|HL|HR|RL|RR)$/i.exec(String(groupName ?? ""));
  return match ? match[1].toUpperCase() : null;
}

/**
 * Each lamp group's light, as `0x5d6f50` pairs them: a headlight (type 0) with HL and FL left of the middle, HR and
 * FR right of it; a brake lamp (type 1) more than 0.1 ft off the middle with BL or BR, else BC; a reversing lamp
 * (type 5) with RL or RR. A later light of the same place takes it. `{ HL: light, ... }`.
 */
export function evoLampLights(lights = []) {
  const paired = {};
  for (const light of lights) {
    const x = light.pos[0];
    if (light.type === 1) {
      if (x <= -0.1 || x > 0.1) paired[x >= 0 ? "BR" : "BL"] = light;
      else paired.BC = light;
    } else if (light.type === 0) {
      if (x >= 0) { paired.HR = light; paired.FR = light; } else { paired.HL = light; paired.FL = light; }
    } else if (light.type === 5) {
      paired[x >= 0 ? "RR" : "RL"] = light;
    }
  }
  return paired;
}

/**
 * A lamp's level, 0 to 1, by `0x44cc50`. With the lamp switch as MTM2's (`lamps`, 0 to 2): a headlight (type 0) at 1 or
 * 2, a roof lamp (3) at 2, type 2 at 1 or more, a reversing lamp (5) in reverse, a lamp of another type at 2. A brake lamp (1) off
 * the middle runs at half and is full under the brakes; on the middle it shines only under the brakes. None from the
 * truck's own cockpit.
 */
export function evoLampLevel(light, { lamps, braking, reverse, cockpit, night }) {
  if (light.type < 0) return night ? 1 : 0;
  if (cockpit) return 0;
  switch (light.type) {
    case 0: return mainLampsOn(lamps) ? 1 : 0;
    case 3: return lamps === 2 ? 1 : 0;
    case 1: return braking ? 1 : light.pos[0] !== 0 ? 0.5 : 0;
    case 2: return lamps >= 1 ? 1 : 0;
    case 5: return reverse ? 1 : 0;
    default: return lamps >= 2 ? 1 : 0;
  }
}

/**
 * How squarely a lamp faces the viewer (`viewer` in body game axes), by `0x44cc50`: the share of the way to the viewer
 * that lies along the lamp's heading, not below 0. A brake or reversing lamp shows at least 0.7 of itself.
 */
export function evoLampFacing(light, viewer) {
  const dx = viewer[0] - light.pos[0], dy = viewer[1] - light.pos[1], dz = viewer[2] - light.pos[2];
  const facing = Math.max(0, (dx * Math.sin(light.heading) + dz * Math.cos(light.heading)) / (Math.hypot(dx, dy, dz) || 1));
  return (light.type === 1 || light.type === 5) && facing < 0.7 ? 0.7 : facing;
}
