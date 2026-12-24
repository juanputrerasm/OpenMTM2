/*
  A truck's flags (MTM2.2's `.TR2`, docs/DESTRUCTIBLE_TRUCKS.md), drawn where the truck is: game/flag-cloth.js moves them,
  this holds each to the frame or to the part it is fixed to. The flags of one picture are one mesh, so one draw.
*/
import * as THREE from "three";
import { FLAG_FLOATS, createFlagCloth, flagPlace, flagTriangles, flagUvs } from "../game/flag-cloth.js";
import { dataTexture } from "./track-scene.js";

/** Nearer than this to the eye, feet, a flag is real cloth, and until it is `CLOTH_TO_FT` away; past it, its line's (game/flag-cloth.js). */
const CLOTH_FT = 150, CLOTH_TO_FT = 170;

/** The flags of `truck` (worker/truck-build.js `flags`) drawn at `scale`, or null when it flies none. */
export function createTruckFlags(truck, look, scale = 1) {
  if (!truck.flags?.length) return null;
  const group = new THREE.Group();
  group.name = "flags";
  const flags = truck.flags.map((flag) => ({
    ...flag, cloth: createFlagCloth({ length: flag.length, height: flag.height, scale }), shift: [0, 0, 0], now: { corner: flag.pos, pole: flag.pole },
  }));
  const meshes = [...new Set(flags.map((f) => f.texture))].map((name) => {
    const list = flags.filter((f) => f.texture === name), image = truck.flagTextures[name], vertices = FLAG_FLOATS / 3;
    const geometry = new THREE.BufferGeometry();
    for (const attribute of ["position", "normal"]) {
      geometry.setAttribute(attribute, new THREE.BufferAttribute(new Float32Array(list.length * FLAG_FLOATS), 3).setUsage(THREE.DynamicDrawUsage));
    }
    geometry.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from(list.flatMap(flagUvs)), 2));
    geometry.setIndex(list.flatMap((_, k) => flagTriangles(k * vertices)));
    // The cloth never leaves this: each flag's corner and its diagonal, with what a hinge can move them by.
    const reach = Math.max(...list.map((f) => Math.hypot(...f.pos) + Math.hypot(f.length, f.height)));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), reach * 2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
      map: dataTexture(image, look), side: THREE.DoubleSide,
      // A PNG's or TGA's see-through texels are holes; a .RAW is whole.
      alphaTest: image.source === "RAW" ? 0 : 0.5,
    }));
    group.add(mesh);
    return { mesh, list };
  });
  let parts = { off: 0, hanging: 0 }, changed = true, cloth = false;

  const place = () => {
    for (const flag of flags) flag.now = flagPlace(flag, truck.destructible?.[flag.part], parts, flag.shift);
    changed = true;
  };

  return {
    group,
    /** The body changed: `shiftAt(x, y, z)` says how far it has moved where a place on it was (the scene's local frame). */
    fit(shiftAt) {
      for (const flag of flags) {
        const [dx, dy, dz] = shiftAt(flag.pos[0], flag.pos[1], -flag.pos[2]);
        flag.shift = [dx, dy, -dz];
      }
      place();
    },
    /** The parts off and hanging (render/truck-object.js `setParts`). */
    setParts(state) {
      parts = state;
      place();
    },
    /** One frame of a truck at `pose`, `dt` seconds after the last (0 while the race is held); `away` feet from the eye; `seen` false: too far off to draw. */
    update(pose, dt, away, seen) {
      group.visible = seen;
      if (!seen) {
        for (const flag of flags) flag.cloth.rest();
        changed = true;
        return;
      }
      const { matrix: m, pos } = pose;
      cloth = away < (cloth ? CLOTH_TO_FT : CLOTH_FT);
      for (const flag of flags) {
        if (!flag.now) { flag.cloth.rest(); continue; }
        const [x, y, z] = flag.now.corner;
        const at = (r) => pos[r] + (m[r * 3] * x + m[r * 3 + 1] * y + m[r * 3 + 2] * z) * scale;
        const p = flag.now.pole, way = (r) => m[r * 3] * p[0] + m[r * 3 + 1] * p[1] + m[r * 3 + 2] * p[2];
        flag.cloth.follow(at(0), at(1), at(2), dt, cloth ? [way(0), way(1), way(2)] : null);
      }
      if (!(dt > 0) && !changed) return;
      changed = false;
      for (const { mesh, list } of meshes) {
        const { position, normal } = mesh.geometry.attributes;
        list.forEach((flag, k) => {
          // One gone with its part is folded to nothing.
          if (!flag.now) position.array.fill(0, k * FLAG_FLOATS, (k + 1) * FLAG_FLOATS);
          else flag.cloth.drape(m, flag.now.corner, flag.now.pole, position.array, normal.array, k * FLAG_FLOATS);
        });
        position.needsUpdate = normal.needsUpdate = true;
      }
    },
  };
}
