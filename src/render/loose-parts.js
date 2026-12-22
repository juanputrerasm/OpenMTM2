/*
  The parts that came off destructible trucks (docs/DESTRUCTIBLE_TRUCKS.md), drawn where the simulation has them
  (game/truck-parts.js `view().loose`): each a copy of the truck's part as it was dented when it went, its lamps glowing
  for a few seconds more. In every race with such a truck, whatever takes the parts off. None of it is in a replay.
*/
import * as THREE from "three";
import { toSceneMatrix } from "../shared/scene-frame.js";
import { TRUCK_PARTS } from "../game/truck-parts.js";

export function createLooseParts(scene) {
  const root = new THREE.Group();
  root.name = "loose-parts";
  scene.add(root);
  /** The loose parts drawn, by the simulation's number: what `partModel` gave (render/truck-object.js), or null. */
  const shown = new Map();
  const remove = (id) => {
    const model = shown.get(id);
    if (model) { root.remove(model.object); model.dispose(); }
    shown.delete(id);
  };
  return {
    /** One frame: `loose` the simulation's list, `drawn` the trucks' objects, `near(pos)` the copy of a place nearest the eye. */
    update(loose, drawn, near) {
      const live = new Set();
      for (const part of loose) {
        live.add(part.id);
        if (!shown.has(part.id)) {
          const model = drawn[part.truck]?.partModel(part.part) ?? null;
          if (model) { model.object.matrixAutoUpdate = false; root.add(model.object); }
          shown.set(part.id, model);
        }
        const model = shown.get(part.id);
        if (!model) continue;
        model.object.matrix.fromArray(toSceneMatrix(part.matrix, near(part.pos)));
        model.object.matrixWorldNeedsUpdate = true;
        model.lamps.visible = part.age < TRUCK_PARTS.lampsS;
      }
      for (const id of [...shown.keys()]) if (!live.has(id)) remove(id);
    },
    dispose() { for (const id of [...shown.keys()]) remove(id); scene.remove(root); },
  };
}
