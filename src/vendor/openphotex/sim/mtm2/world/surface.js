/*
  What the ground is made of at a point (MTM2_PHYSICS.md §2.3).

  - Every texture has a type value, `type * 100 + depth`, from the level's `.TTY`: entries are
    matched to `.TEX` names, a later entry overriding an earlier one; a texture with no entry
    gets 0 (Default), and an empty `.TTY` makes every texture 200 (Dirt).
  - On the terrain, the cell's `.CLR` word (bits 0-11) picks the texture. Ground at or below
    the water level reads 1300 (deep water), or 800 (ice) in Snow.
  - Ground at exactly 0 (raised to the water level in Snow) is neither: `0x502210` sets it apart
    (it returns 3, not 0, for "open terrain"), and `0x503060` then skips both the texture and the
    water test and reads the type table at an index it never set. That index is a stack slot its
    only caller (`0x4de180`) leaves holding `__ftol`'s FPU control word, so it is at least 0xC00:
    past the table, in memory nothing writes, which reads 0. Ground at 0 is Default (0) whatever its
    texture, with water over it or not: full grip, no sinking, no water drag.
    Monster Truck Madness 1 has no such rules (`deepWater` false): water is what the texture says.
  - In a cell with a ground box (`.RA0` and `.RA1` differ, whatever the box's vertical placement), the box's
    top texture (`.CL0` face 4) is used, with no water rule.
*/
import { AIR_DENSITY, CUT_FACTORS, DEEP_WATER_TYPE, FROZEN_WATER_TYPE, SURFACE_MU, TERRAIN_CELLS, TIRE_GRIP_K, WATER_DRAG_DENSITY, WATER_TYPES, weatherGrip, } from "../constants.js";
import { terrainHeightAt, terrainLakeAt } from "./terrain.js";
/** Type values per texture index, from the `.TEX` names and the parsed `.TTY` entries. */
export function textureTypeValues(textureNames, tty) {
    const out = new Int32Array(textureNames.length);
    if (tty.length === 0)
        return out.fill(200);
    const index = new Map();
    textureNames.forEach((name, i) => { if (!index.has(name.toUpperCase()))
        index.set(name.toUpperCase(), i); });
    for (const entry of tty) {
        const i = index.get(entry.name.toUpperCase());
        if (i !== undefined)
            out[i] = entry.value;
    }
    return out;
}
export function createSurfaceMap(clr, textureValues, cells = TERRAIN_CELLS) {
    if (clr.length !== cells * cells) {
        throw new RangeError(`surface map needs ${cells * cells} cells, got ${clr.length}`);
    }
    return cells === TERRAIN_CELLS ? { clr, textureValues } : { cells, clr, textureValues };
}
/** The type value of a texture word (unknown textures read 0). */
export function textureWordValue(map, word) {
    return map.textureValues[word & 0x0fff] ?? 0;
}
/**
 * The ground boxes' top-face texture words (MTM2_PHYSICS.md 2.3): one per cell, -1 where the cell has no
 * ground box, else the `.CL0` face 4 word (texture index in bits 0-11). A cell has a box when its stored
 * lower and upper heights differ, whatever the box's vertical placement (boxes above or below the truck,
 * even far above or below the ground, count too). `cl0` may be the wide form (12 bytes a cell: six 2-byte
 * words) or the narrow form (6 bytes a cell: one texture index a face); without it the boxes take texture 0.
 * `ra0` and `ra1` are the level's height grids (8-bit bytes or version 6 16-bit values).
 */
export function groundBoxTopWords(ra0, ra1, cl0, cells = TERRAIN_CELLS) {
    if (!ra0 || !ra1)
        return null;
    const n = cells * cells;
    if (ra0.length < n || ra1.length < n)
        return null;
    const wide = !!cl0 && cl0.length >= n * 12;
    const narrow = !wide && !!cl0 && cl0.length === n * 6;
    const out = new Int32Array(n).fill(-1);
    let any = false;
    for (let i = 0; i < n; i++) {
        if (ra0[i] === ra1[i])
            continue;
        let word = 0;
        if (wide) {
            const o = i * 12 + 8;
            word = cl0[o] | (cl0[o + 1] << 8);
        }
        else if (narrow) {
            word = cl0[i * 6 + 4];
        }
        out[i] = word;
        any = true;
    }
    return any ? out : null;
}
/**
 * The terrain's type value at (x, z): the cell's ground-box top texture, its texture, or water below the
 * level. `waterLevelFt` null is treated as the game's level 0. `boxTops` is `groundBoxTopWords`.
 */
export function terrainSurfaceValue(terrain, map, x, z, waterLevelFt, snow = false, deepWater = true, pointY = null, boxTops = null) {
    const n = map.cells ?? TERRAIN_CELLS;
    const col = (Math.trunc(x * 256) >> 13) & (n - 1);
    const row = (Math.trunc(z * 256) >> 13) & (n - 1);
    const cell = row * n + col;
    if (boxTops) {
        const word = boxTops[cell];
        if (word >= 0)
            return textureWordValue(map, word);
    }
    if (deepWater) {
        const height = terrainHeightAt(terrain, x, z);
        // A Community Patch 4 lake tile is deep water below the lake's surface (FUN_140203ed0, CP4_EXE_ANALYSIS.md 2).
        // CP4's own physics tests the queried point (`pointY`, the tire's bottom, 10.3); otherwise the ground.
        const lake = terrainLakeAt(terrain, x, z);
        const probeY = pointY ?? height;
        if (lake && probeY < terrain.lakes.levelFt[lake])
            return (snow ? FROZEN_WATER_TYPE : DEEP_WATER_TYPE) * 100;
        const level = waterLevelFt ?? 0;
        // In the game's units (1/256 ft, floored): ground at 0 is Default, before the water test.
        if (Math.floor((snow && height < level ? level : height) * 256) === 0)
            return 0;
        if (height <= level)
            return (snow ? FROZEN_WATER_TYPE : DEEP_WATER_TYPE) * 100;
    }
    return textureWordValue(map, map.clr[cell]);
}
export function surfaceType(value) {
    return Math.floor(value / 100);
}
/** How far a wheel sinks, in feet: the depth is in inches. */
export function surfaceSinkFt(value) {
    return (value % 100) / 12;
}
/** Base friction coefficient of a ground type. */
export function surfaceMu(type) {
    return SURFACE_MU[type] ?? 1;
}
/** Fluid density used for drag over a ground type, slug/ft³. */
export function surfaceDragDensity(type, waterDensity = WATER_DRAG_DENSITY) {
    return WATER_TYPES.has(type) ? waterDensity : AIR_DENSITY;
}
/** Tire-cut factor: cut 0 shallow, 1 medium, 2 deep. */
export function cutFactor(type, cut) {
    return CUT_FACTORS[type]?.[cut] ?? 1;
}
/** A tire's friction coefficient, μ_tire = cutFactor · K · μ · weather (§5.1). */
export function tireMu(type, cut, weather, k = TIRE_GRIP_K) {
    return cutFactor(type, cut) * k * surfaceMu(type) * weatherGrip(weather);
}
