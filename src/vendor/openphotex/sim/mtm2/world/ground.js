import { rampHeightAt } from "../collide/ramp.js";
import { groundHeightAt, groundNormalAt, terrainWaterLevelAt, terrainWorldFt } from "./terrain.js";
import { MTM2_RULES, weatherGrip } from "../constants.js";
import { groundBoxTopWords, terrainSurfaceValue } from "./surface.js";
/** The grip factor of the ground's weather under its rules. */
export function groundWeatherGrip(ground) {
    return (ground.rules ?? MTM2_RULES).weatherGrip ? weatherGrip(ground.weather) : 1;
}
export function createTerrainGround(terrain, surface, weather = 0, waterLevelFt = terrain.waterLevelFt, rules = MTM2_RULES, groundBoxes = null) {
    const snow = weather === 5;
    const ramps = [];
    const boxTops = surface && groundBoxes
        ? groundBoxTopWords(groundBoxes.ra0, groundBoxes.ra1, groundBoxes.cl0, groundBoxes.cells ?? surface.cells ?? 256)
        : null;
    // `waterLevelFt` may be set each tick (the tide, water.ts createTide); the queries read the current value.
    const g = {
        height: (x, z) => {
            for (const r of ramps) {
                const h = rampHeightAt(r, x, z);
                if (h !== null)
                    return h;
            }
            return groundHeightAt(terrain, x, z, snow);
        },
        normal: (x, z, out) => groundNormalAt(terrain, x, z, out, snow),
        surface: (x, y, z) => (surface
            ? terrainSurfaceValue(terrain, surface, x, z, g.waterLevelFt, snow, rules.deepWater, rules.surfaceAtPoint ? y : null, boxTops)
            : 200),
        waterLevelFt,
        waterLevelAt: terrain.lakes ? (x, z) => terrainWaterLevelAt(terrain, x, z, g.waterLevelFt) : undefined,
        weather,
        ramps,
        rules,
        worldFt: terrainWorldFt(terrain),
    };
    return g;
}
