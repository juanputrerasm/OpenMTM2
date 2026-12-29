/*
  Knocked objects stay drawn under Skip hidden scenery (render/occlusion.js, render/track-scene.js `moveObjects`).
  A still placement knocked loose is drawn by its own unwatched mesh for the rest of the race; a camera-facing model
  stays in its instanced mesh with its box recomputed, and a watched box that changes starts its watch afresh so an
  answer about where it stood cannot hide it where it stands.
*/
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const occlusion = read("render/occlusion.js");
const scene = read("render/track-scene.js");
const race = read("ui/screens/race.js");

test("a watched box that changes forgets earlier answers and is drawn while its watch starts afresh", () => {
  const prepare = occlusion.slice(occlusion.indexOf("const prepare = () =>"), occlusion.indexOf("const ask = () =>"));
  assert.match(prepare, /if \(!sameBox\(local, item\.last\)\) \{\n\s*item\.last = local \? Array\.from\(local\) : null;\n\s*item\.hidden = false; item\.runs = 0; item\.since = frame;\n\s*\}/);
  // The box is sampled before the answer is read, so the answer is checked against the frame the new box was watched in.
  assert.ok(prepare.indexOf("sameBox(local, item.last)") < prepare.indexOf("QUERY_RESULT_AVAILABLE"));
});

test("a knocked placement leaves the watched instanced meshes for an unwatched loose group", () => {
  const occludees = scene.slice(scene.indexOf("export function occludees"), scene.indexOf("export const SKY_EYE_FT"));
  assert.match(occludees, /if \(o\.isInstancedMesh && \(o\.userData\.places \|\| o\.userData\.twinOf\)\)/);
  assert.doesNotMatch(occludees, /loose/i, "loose objects are plain meshes, never watched");
  const loosen = scene.slice(scene.indexOf("function loosen("), scene.indexOf("export function tintObjects"));
  // The instance is shrunk to nothing in the shared instance matrix, and the model's box is recomputed without it.
  assert.match(loosen, /places\[slot\[1\]\] = NOWHERE;\n\s*instanced\.setMatrixAt\(slot\[1\], placement\(NOWHERE, NO_OFFSET, false\)\);/);
  assert.match(loosen, /const mesh = new THREE\.Mesh\(instanced\.geometry, instanced\.material\);/);
  assert.match(scene, /for \(const mesh of touched\) boundInstances\(mesh\);/);
});

test("a camera-facing placement stays in its instanced mesh and moves its box with it", () => {
  const move = scene.slice(scene.indexOf("export function moveObjects"), scene.indexOf("const NOWHERE"));
  assert.match(move, /userData\.facing \? null : loosen\(/);
  assert.match(move, /mesh\.setMatrixAt\(slot\[1\], placement\(matrix, NO_OFFSET, facing\)\);[\s\S]*boundInstances\(mesh\)/);
  // The race watches the world's occludees once it is made (and online races do not create occlusion).
  assert.match(race, /for \(const \{ mesh, box \} of occludees\(world\)\) occlusion\.watch\(mesh, box\);/);
});
