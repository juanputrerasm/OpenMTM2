/*
  Ground boxes' top texture in the surface lookup (MTM2_PHYSICS.md 2.3): a cell with a ground box uses its
  `.CL0` top face texture, skipping the water rule, whatever the box's height relative to the truck or terrain.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { mtm2Sim as S } from "../src/vendor/openphotex/index.js";
import { createSession } from "../src/worker/sim-worker.js";

const CELLS = 2, N = CELLS * CELLS;

function map() {
  // Texture 0 Dirt (200), texture 1 Mud (400): neither is deep water (1300) nor water density.
  return S.createSurfaceMap(new Uint16Array(N), Int32Array.from([200, 400]), CELLS);
}

test("groundBoxTopWords reads the top face (CL0 face 4) of every cell whose RA0 and RA1 differ", () => {
  const ra0 = new Uint8Array([100, 0, 0, 0]), ra1 = new Uint8Array([110, 0, 0, 0]);
  const cl0 = new Uint8Array(N * 12);
  // Cell 0: word 0x4001 (texture 1, rotated one quarter turn); other faces must not be read.
  cl0[8] = 0x01; cl0[9] = 0x40;
  cl0[10] = 0x02; cl0[11] = 0x40; // bottom face
  const tops = S.groundBoxTopWords(ra0, ra1, cl0, CELLS);
  assert.equal(tops[0], 0x4001);
  assert.equal(tops[1], -1);
  assert.equal(tops[2], -1);
  assert.equal(tops[3], -1);
  // Narrow 6 bytes a cell: one texture index a face.
  const narrow = new Uint8Array(N * 6);
  narrow[4] = 1;
  assert.equal(S.groundBoxTopWords(ra0, ra1, narrow, CELLS)[0], 1);
  // No CL0: the default face is texture 0.
  assert.equal(S.groundBoxTopWords(ra0, ra1, null, CELLS)[0], 0);
  // No boxes at all: no top-word table.
  assert.equal(S.groundBoxTopWords(new Uint8Array(N), new Uint8Array(N), cl0, CELLS), null);
});

test("a cell with a ground box uses its top texture instead of deep water, even far above or below the ground", () => {
  // 20 ft terrain (10 height bytes), level water at 25 ft: every cell without a box is deep water (1300).
  const terrain = S.createTerrain(new Uint8Array(N).fill(10), 25, CELLS);
  const ra0 = new Uint8Array(N), ra1 = new Uint8Array(N), cl0 = new Uint8Array(N * 12);
  // Cell 0: a box from 200 to 220 ft, far above the terrain and a truck on it.
  ra0[0] = 100; ra1[0] = 110;
  // Cell 1: a box from 0 to 4 ft, far below the terrain.
  ra0[1] = 0; ra1[1] = 2;
  // Cell 2: a box from 20 to 22 ft (at the terrain).
  ra0[2] = 10; ra1[2] = 11;
  // Top face texture 1 (Mud 400) on cells 0 and 1.
  for (const cell of [0, 1]) { cl0[cell * 12 + 8] = 1; cl0[cell * 12 + 9] = 0; }
  const ground = S.createTerrainGround(terrain, map(), 0, 25, S.MTM2_RULES, { ra0, ra1, cl0, cells: CELLS });
  // Cell 0 at (0,0); cell 1 at (32 ft, 0); cell 2 at (0, 32 ft); cell 3 at (32 ft, 32 ft).
  assert.equal(ground.surface(1, 300, 1), 400, "box far above the ground");
  assert.equal(ground.surface(33, 300, 1), 400, "box far below the ground");
  assert.equal(ground.surface(1, 300, 33), 200, "box at the ground, default top texture 0 -> Dirt 200");
  assert.equal(ground.surface(33, 300, 33), 1300, "no box: deep water");
  // With a query point inside the water (CP4's surfaceAtPoint), the box cell still wins.
  assert.equal(S.terrainSurfaceValue(terrain, map(), 1, 1, 25, false, true, 1, S.groundBoxTopWords(ra0, ra1, cl0, CELLS)), 400);
});

test("the simulation worker receives cl0 and uses box top texture in water", () => {
  const heights = new Uint8Array(65536).fill(10);
  const clr = new Uint16Array(65536);
  const textureValues = Int32Array.from([200, 400]);
  const ra0 = new Uint8Array(65536), ra1 = new Uint8Array(65536), cl0 = new Uint8Array(65536 * 12);
  // Cell (15, 15) at x,z 500 ft: a box far above the terrain, top texture 1.
  const cell = 15 * 256 + 15;
  ra0[cell] = 100; ra1[cell] = 110;
  cl0[cell * 12 + 8] = 1;
  const session = createSession({
    heights: heights.buffer, clr: clr.buffer, textureValues: textureValues.buffer,
    ra0: ra0.buffer, ra1: ra1.buffer, cl0: cl0.buffer, waterLevelFt: 25, weather: 0, difficulty: 1,
    truck: {}, start: { pos: [500, 25, 500], heading: 0 }, autopilot: false,
  });
  assert.equal(session.ground.surface(500, 300, 500), 400);
  assert.equal(session.ground.surface(500, 300, 300), 1300);
});
