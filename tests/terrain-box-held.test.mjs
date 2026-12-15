/*
  MONSTER.EXE 0x4fc370 (docs/MONSTER_EXE_ANALYSIS.md "Ground boxes drawn"): a terrain cell with a ground box whose four
  terrain corners all lie from the box's lower height to its upper one, both included, is not drawn. Every ground mesh
  (plain, fine with its far levels, smoothed) leaves it out.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { terrainCellsInBoxes } from "../src/worker/ground-box-mesh.js";
import { buildFineTerrainMesh, buildTerrainAtlas, buildTerrainMesh, fineTerrainLevel } from "../src/worker/terrain-mesh.js";
import { buildReliefData, createRelief } from "../src/game/terrain-relief.js";
import { buildReliefMesh } from "../src/worker/relief-mesh.js";

const G = 256, CELLS = G * G;

/** Level ground at 100 (200 ft); cell (2,2) holds a box 95..100 (190..200 ft), as does (5,5) with one corner at 101. */
function level() {
  const heights = new Uint8Array(CELLS).fill(100);
  const ra0 = new Uint16Array(CELLS), ra1 = new Uint16Array(CELLS);
  ra0[2 * G + 2] = 95; ra1[2 * G + 2] = 100;
  ra0[5 * G + 5] = 95; ra1[5 * G + 5] = 100;
  heights[6 * G + 6] = 101;
  return { heights, ra0, ra1 };
}

const collapsed = (indices, from, count) => {
  for (let i = from; i < from + count; i++) if (indices[i] !== indices[from]) return false;
  return true;
};

test("a cell whose four corners lie within its box, ends included, is held; one corner poking out is not", () => {
  const { heights, ra0, ra1 } = level();
  const held = terrainCellsInBoxes({ ra0, ra1 }, heights);
  assert.equal(held[2 * G + 2], 1, "box top level with the ground: held");
  assert.equal(held[5 * G + 5], 0, "a corner above the box's top: drawn");
  assert.equal(held.reduce((a, b) => a + b, 0), 1);
  // A box whose lower and upper agree is no box; no heights, no boxes, or nothing held: null.
  assert.equal(terrainCellsInBoxes({ ra0: new Uint16Array(CELLS), ra1: new Uint16Array(CELLS) }, heights), null);
  assert.equal(terrainCellsInBoxes({ ra0, ra1 }, null), null);
  assert.equal(terrainCellsInBoxes({ ra0: null, ra1: null }, heights), null);
  // In feet, with a version 6 track's base and step: corners at the bottom are held too.
  const heightsFt = new Float32Array(CELLS).fill(190);
  const feet = terrainCellsInBoxes({ ra0, ra1 }, null, { heightsFt, stepFt: 2 });
  assert.equal(feet[2 * G + 2], 1);
  const based = terrainCellsInBoxes({ ra0, ra1 }, null, { heightsFt: new Float32Array(CELLS).fill(1190), baseFt: 1000 });
  assert.equal(based[2 * G + 2], 1);
});

test("the plain mesh collapses a held cell's triangles and keeps the rest", () => {
  const { heights, ra0, ra1 } = level();
  const hidden = terrainCellsInBoxes({ ra0, ra1 }, heights);
  const atlas = buildTerrainAtlas([null]);
  const mesh = buildTerrainMesh({ heights, clr: new Uint16Array(CELLS), lte: null, atlas, hidden });
  assert.ok(collapsed(mesh.indices, (2 * G + 2) * 6, 6));
  assert.ok(!collapsed(mesh.indices, (5 * G + 5) * 6, 6));
  assert.ok(!collapsed(mesh.indices, (2 * G + 3) * 6, 6));
});

test("the fine mesh leaves a held cell out at every level of detail", () => {
  const sub = 4, side = G * sub;
  const hidden = new Uint8Array(CELLS);
  hidden[70 * G + 70] = 1;
  const atlas = buildTerrainAtlas([null]);
  const mesh = buildFineTerrainMesh({ fineFt: new Float32Array(side * side).fill(10), sub, clr: new Uint16Array(CELLS), atlas, hidden });
  const per = sub * sub * 6, perCell = (sub + 1) * (sub + 1);
  assert.ok(collapsed(mesh.indices, (70 * G + 70) * per, per));
  assert.ok(!collapsed(mesh.indices, (70 * G + 71) * per, per));
  const owner = (v) => Math.floor(v / perCell);
  for (const detail of ["mid", "coarse"]) {
    const used = new Set(mesh.levels[detail].indices.map(owner));
    assert.ok(!used.has(70 * G + 70), `${detail}: held cell not drawn`);
    assert.ok(used.has(70 * G + 71), `${detail}: its neighbour drawn`);
  }
  const plainLevel = fineTerrainLevel({ sub, step: sub });
  assert.ok(new Set(plainLevel.indices.map(owner)).has(70 * G + 70), "without `hidden` every cell is drawn");
});

test("the smoothed mesh draws no vertex inside a held cell, at either level", () => {
  const heights = new Uint8Array(CELLS).fill(20);
  const clr = new Uint16Array(CELLS);
  const relief = createRelief({ heights, ...buildReliefData({ clr, textureValues: [1200] }) });
  const atlas = buildTerrainAtlas([null]);
  const hidden = new Uint8Array(CELLS);
  hidden[100 * G + 100] = 1;
  const whole = buildReliefMesh({ heights, clr, lte: null, atlas, relief });
  const mesh = buildReliefMesh({ heights, clr, lte: null, atlas, relief, hidden });
  for (const detail of ["fine", "coarse"]) {
    const lod = mesh[detail];
    for (let i = 0; i < lod.indices.length; i += 3) {
      let x = 0, z = 0;
      for (let k = 0; k < 3; k++) { x += lod.positions[lod.indices[i + k] * 3] / 3; z -= lod.positions[lod.indices[i + k] * 3 + 2] / 3; }
      assert.ok(!(Math.floor(x / 32) === 100 && Math.floor(z / 32) === 100), `${detail}: a triangle in the held cell`);
    }
    assert.equal(lod.indices.length, whole[detail].indices.length - 6, `${detail}: only the held cell's two triangles go`);
  }
});
