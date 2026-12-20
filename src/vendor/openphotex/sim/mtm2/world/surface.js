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
  - In a cell with a ground box (`.RA0` and `.RA1` differ) whose bottom is below the point, the box's top texture
    (`.CL0` face 4) is used, with no water rule (`0x502210`; a box overhead is not the point's).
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
 * The ground boxes from the level's height grids (`ra0`, `ra1`: 8-bit bytes or version 6 16-bit values, each `stepFt`
 * feet over `baseFt`) and its `.CL0`, wide (12 bytes a cell: six 2-byte words) or narrow (6 bytes a cell: one texture
 * index a face); without it the boxes take texture 0. Null without a box.
 */
export function createGroundBoxTops(ra0, ra1, cl0, cells, baseFt = 0, stepFt = 2) {
    const n = cells * cells;
    if (ra0.length < n || ra1.length < n)
        return null;
    let any = false;
    for (let i = 0; i < n && !any; i++)
        any = ra0[i] !== ra1[i];
    if (!any)
        return null;
    const wide = !!cl0 && cl0.length >= n * 12;
    const narrow = !wide && !!cl0 && cl0.length === n * 6;
    const at = (v) => Math.round((baseFt + v * stepFt) * 64);
    const bottom = new Int32Array(n), top = new Int32Array(n), words = new Uint16Array(n);
    for (let i = 0; i < n; i++) {
        bottom[i] = at(ra0[i]);
        top[i] = at(ra1[i]);
        words[i] = wide ? cl0[i * 12 + 8] | (cl0[i * 12 + 9] << 8) : narrow ? cl0[i * 6 + 4] : 0;
    }
    return { cells, bottom, top, words };
}
/**
 * `0x502210`'s ground box at the point (x, y, z): the cell under it (on a cell's exact west or south edge, the
 * neighbour across it where that one's top is higher), when it has a box whose bottom is below the point. The box's
 * top texture word, or null. A box over the point (a bridge over water) is not the point's.
 */
export function groundBoxWordAt(boxes, x, y, z) {
    const n = boxes.cells, m = n - 1;
    const fx = (x * 256) | 0, fz = (z * 256) | 0;
    let col = (fx >> 13) & m, row = (fz >> 13) & m;
    const top = (c, r) => boxes.top[r * n + c];
    if (col << 13 === fx && top((col - 1) & m, row) > top(col, row))
        col = (col - 1) & m;
    if (row << 13 === fz && top(col, (row - 1) & m) > top(col, row))
        row = (row - 1) & m;
    const i = row * n + col;
    const fy = (y * 256) | 0;
    return boxes.bottom[i] < Math.trunc(fy / 4) && boxes.bottom[i] !== boxes.top[i] ? boxes.words[i] : null;
}
export function terrainSurfaceValue(terrain, map, x, z, waterLevelFt, snow = false, deepWater = true, pointY = null, groundBoxes = null) {
    if (groundBoxes) {
        const word = groundBoxWordAt(groundBoxes.boxes, x, groundBoxes.y, z);
        if (word !== null)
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
    const n = map.cells ?? TERRAIN_CELLS;
    const col = (Math.trunc(x * 256) >> 13) & (n - 1);
    const row = (Math.trunc(z * 256) >> 13) & (n - 1);
    return textureWordValue(map, map.clr[row * n + col]);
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
