/*
  Community Patch 3's racing line (`[Game] raceLine`, off by default; CP3_EXE_ANALYSIS.md 7) as Community Patch 4 beta
  0.54 hotfix 4 draws it (CP4_EXE_ANALYSIS.md 21.5; game/race-line.js): a line through the course's straights' ends,
  each piece of it at most 24 ft (128 to a line), 0.35 ft over the height found under each piece's ends (the surface
  models, else the ground), in a Circuit or a Rally only. The game draws only the lines that come within 900 ft of the
  player's truck; the port draws them all, as one mesh, and the fog and the draw distance take the far ones. The
  colour is not traced: the port draws it yellow.
*/
import * as THREE from "three";
import { raceLinePoints } from "../game/race-line.js";

/** `height(x, z, c)`: the line's height there (game/surface-models.js `createLineHeights`), `c` the course's own. */
export function createRaceLine(straights, height) {
  const points = raceLinePoints(straights, height);
  const geometry = new THREE.BufferGeometry();
  // Game feet to the scene: z is mirrored.
  const positions = new Float32Array(points.length * 3);
  points.forEach((p, i) => positions.set([p[0], p[1], -p[2]], i * 3));
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({ color: 0xffd400, fog: true, depthWrite: false });
  const lines = new THREE.LineSegments(geometry, material);
  lines.name = "raceLine";
  lines.frustumCulled = false;
  lines.renderOrder = 2;
  return {
    object: lines,
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
