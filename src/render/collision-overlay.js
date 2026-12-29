/*
  The collision boxes and ramps drawn over the world (the GOLD key Ctrl+B: solid, wireframe,
  off). Each is the box the simulation collides with: centred on its position, rotated by its
  angles, sized by its model's vertex bounds when it has one, else by the SIT. Moving boxes
  follow the simulation's poses, animated objects that are not collision boxes (camera-facing
  and drive-through models) get their own bounds, and a 4x4 Evolution tree's trunk box follows
  its lean.
*/
import * as THREE from "three";
import * as mtm2Sim from "../vendor/openphotex/sim/mtm2/index.js";
import { nearestCopy, toSceneMatrix } from "../shared/scene-frame.js";
import { interpolateObject } from "./object-pose.js";

export const OVERLAY_MODES = Object.freeze(["off", "wireframe", "solid"]);

/** A box's full size in feet: its model's bounds, else the SIT's size. */
export function overlaySize(box) {
  const b = box.bounds;
  if (b) return [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
  // SIT stores length, width, height. Scale the local XYZ axes before rotation.
  const [length = 0, width = 0, height = 0] = box.sizeFt ?? [];
  return [width, height, length];
}

/** A scene matrix (column-major) with its x, y and z columns multiplied by `size`. */
function scaledScene(base, size) {
  const [sx, sy, sz] = size;
  return [
    base[0] * sx, base[1] * sx, base[2] * sx, base[3],
    base[4] * sy, base[5] * sy, base[6] * sy, base[7],
    base[8] * sz, base[9] * sz, base[10] * sz, base[11],
    base[12], base[13], base[14], base[15],
  ];
}

/**
 * A level box's scene matrix at its current pose. `pose` is the simulation's box pose (model
 * origin and rotation): its `drawOffset` (4x4 Evolution path and carried objects) is undone so
 * the drawn box is the collision box, not the model's origin. Without `pose` the box stands at
 * its original SIT placement. `cameraFt` puts a copy nearest the camera across the world seam.
 */
export function overlayBoxSceneMatrix(box, pose = null, alpha = 1, worldFt = 8192, cameraFt = null) {
  let pos, matrix;
  if (pose) {
    const at = interpolateObject(pose, alpha, worldFt);
    pos = at.pos;
    matrix = at.matrix;
  } else {
    pos = box.positionFt;
    matrix = mtm2Sim.eulerToMatrix(box.theta ?? 0, box.phi ?? 0, box.psi ?? 0, new Array(9));
  }
  const offset = box.drawOffset;
  if (offset) {
    pos = [0, 1, 2].map((i) => pos[i] - (matrix[i * 3] * offset[0] + matrix[i * 3 + 1] * offset[1] + matrix[i * 3 + 2] * offset[2]));
  }
  const placed = cameraFt ? nearestCopy(pos, cameraFt, worldFt) : pos;
  return scaledScene(toSceneMatrix(matrix, placed), overlaySize(box));
}

/** The bounds of a model's first mesh and every keyframe, for an animated object's box. */
function animatedModelSize(model) {
  let loX = Infinity, loY = Infinity, loZ = Infinity, hiX = -Infinity, hiY = -Infinity, hiZ = -Infinity;
  const add = (positions) => {
    for (let i = 0; i + 2 < positions.length; i += 3) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      if (x < loX) loX = x; if (x > hiX) hiX = x;
      if (y < loY) loY = y; if (y > hiY) hiY = y;
      if (z < loZ) loZ = z; if (z > hiZ) hiZ = z;
    }
  };
  for (const mesh of model.meshes ?? []) add(mesh.positions ?? []);
  for (const frame of model.keyframes ?? []) for (const mesh of frame.meshes ?? []) add(mesh.positions ?? []);
  if (!(hiX >= loX && hiY >= loY && hiZ >= loZ)) return null;
  return [hiX - loX, hiY - loY, hiZ - loZ];
}

/**
 * The drawable boxes: collision boxes, ramps, animated objects that are not collision boxes
 * (drive-through and camera-facing models), and 4x4 Evolution's tree-trunk walls indexed for
 * when a truck leans them. Pure (no three.js), for tests and for createCollisionOverlay.
 */
export function overlayItems(boxes = [], ramps = [], { objects = [], models = {}, walls = [] } = {}) {
  const items = [];
  const seen = new Set();
  for (const box of boxes) {
    if (!box.positionFt) continue;
    const size = overlaySize(box);
    if (size.every((v) => v === 0)) continue;
    const matrix = mtm2Sim.eulerToMatrix(box.theta ?? 0, box.phi ?? 0, box.psi ?? 0, new Array(9));
    items.push({ kind: "box", key: box.sitIndex, box, size, base: toSceneMatrix(matrix, box.positionFt) });
    if (box.sitIndex !== undefined) seen.add(box.sitIndex);
  }
  for (const ramp of ramps) {
    if (!ramp.positionFt) continue;
    const size = overlaySize(ramp);
    if (size.every((v) => v === 0)) continue;
    const matrix = mtm2Sim.eulerToMatrix(ramp.theta ?? 0, ramp.phi ?? 0, ramp.psi ?? 0, new Array(9));
    items.push({ kind: "ramp", key: ramp.sitIndex, size, base: toSceneMatrix(matrix, ramp.positionFt) });
  }
  // Animated objects that have no collision box in the simulation (type 7 drive-through and type 8
  // camera-facing models, or a model the game passes through): show their bounds anyway.
  for (const object of objects) {
    if (object.sitIndex !== undefined && seen.has(object.sitIndex)) continue;
    if (!object.matrix) continue;
    const model = models[object.model];
    if (!model) continue;
    const animated = (model.keyframes?.length ?? 0) > 1;
    if (!animated && !object.moving) continue;
    const size = animated ? animatedModelSize(model) : overlaySize({ bounds: model.bounds });
    if (!size || size.every((v) => v === 0)) continue;
    items.push({ kind: "object", key: object.sitIndex, size, base: object.matrix });
    if (object.sitIndex !== undefined) seen.add(object.sitIndex);
  }
  const objectMatrices = new Map();
  for (const object of objects) if (typeof object.sitIndex === "string" && object.sitIndex.startsWith("t") && object.matrix) objectMatrices.set(object.sitIndex, object.matrix);
  const trees = new Map();
  for (const wall of walls) {
    if (!wall.tree || !wall.pos || !wall.size) continue;
    const matrix = wall.matrix ?? mtm2Sim.eulerToMatrix(0, 0, wall.psi ?? 0, new Array(9));
    trees.set(wall.tree, { size: [...wall.size], base: toSceneMatrix(matrix, wall.pos), objectMatrix: objectMatrices.get(wall.tree) ?? null });
  }
  return { items, trees };
}

/** A group with one wireframe and one solid mesh per box; `setMode` shows one of them. */
export function createCollisionOverlay(boxes, ramps, options = {}) {
  const group = new THREE.Group();
  group.name = "collision-overlay";
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const edges = new THREE.EdgesGeometry(unit);
  const wire = new THREE.Group(), solid = new THREE.Group();
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0xffe14d });
  const rampLine = new THREE.LineBasicMaterial({ color: 0x4dd2ff });
  const fill = new THREE.MeshBasicMaterial({ color: 0xff4d4d, transparent: true, opacity: 0.35, depthWrite: false });
  const rampFill = new THREE.MeshBasicMaterial({ color: 0x4dd2ff, transparent: true, opacity: 0.35, depthWrite: false });
  const { items, trees } = overlayItems(boxes, ramps, options);
  const entries = [];
  const byKey = new Map();
  /** One wireframe and one solid mesh, placed by a column-major scene matrix. */
  const addEntry = (item, lineMat, fillMat, visible = true) => {
    const line = new THREE.LineSegments(edges, lineMat), mesh = new THREE.Mesh(unit, fillMat);
    line.matrixAutoUpdate = false; mesh.matrixAutoUpdate = false;
    line.visible = mesh.visible = visible;
    wire.add(line); solid.add(mesh);
    const entry = { ...item, line, mesh };
    const base = scaledScene(item.base, item.size);
    line.matrix.fromArray(base); mesh.matrix.fromArray(base);
    entries.push(entry);
    if (item.key !== undefined) {
      let list = byKey.get(item.key);
      if (!list) byKey.set(item.key, list = []);
      list.push(entry);
    }
    return entry;
  };
  for (const item of items) addEntry(item, item.kind === "ramp" ? rampLine : lineMaterial, item.kind === "ramp" ? rampFill : fill);
  const treeEntries = new Map();
  const transform = new THREE.Matrix4(), delta = new THREE.Matrix4(), result = new THREE.Matrix4(), scratch = new THREE.Matrix4();
  const applyMatrix = (entry, matrix) => {
    entry.line.matrix.fromArray(matrix); entry.mesh.matrix.fromArray(matrix);
  };
  let mode = 0;
  const setMode = (next) => {
    mode = next % OVERLAY_MODES.length;
    wire.visible = mode === 1;
    solid.visible = mode === 2;
    group.visible = mode !== 0;
    return OVERLAY_MODES[mode];
  };
  /**
   * Move the boxes to the simulation's current poses. `state.boxes` is a Map (or entries) of
   * SIT index to box pose (`boxPose` in worker/sim-worker.js); `state.falls` is the active
   * `game/falling-trees.js` leans (`{ id, matrix }`, scene frame); `state.alpha` is the frame's
   * draw time, `state.worldFt` the world size and `state.cameraFt` the camera's game-frame point
   * for copies nearest the view across the seam.
   */
  const update = (state = {}) => {
    const { boxes = null, falls = null, alpha = 1, worldFt = 8192, cameraFt = null } = state;
    if (boxes) {
      const list = boxes instanceof Map ? boxes.entries() : Array.isArray(boxes) ? boxes.map((b) => [b.sitIndex, b]) : [];
      for (const [key, pose] of list) {
        const entriesFor = byKey.get(key);
        if (!entriesFor) continue;
        for (const entry of entriesFor) {
          if (entry.kind !== "box" || !entry.box) continue;
          applyMatrix(entry, overlayBoxSceneMatrix(entry.box, pose, alpha, worldFt, cameraFt));
        }
      }
    }
    const active = new Set();
    if (falls) {
      for (const fall of falls) {
        const tree = trees.get(fall.id);
        if (!tree) continue;
        active.add(fall.id);
        let entry = treeEntries.get(fall.id);
        if (!entry) {
          const item = { kind: "tree", key: fall.id, size: tree.size, base: tree.base };
          entry = addEntry(item, lineMaterial, fill);
          entry.line.visible = entry.mesh.visible = true;
          treeEntries.set(fall.id, entry);
        }
        // The lean turns the whole tree model about its base: apply that same delta to the trunk box.
        if (tree.objectMatrix) {
          transform.fromArray(fall.matrix);
          scratch.fromArray(tree.objectMatrix);
          delta.copy(transform).multiply(scratch.invert());
          scratch.fromArray(scaledScene(tree.base, tree.size));
          result.multiplyMatrices(delta, scratch);
          applyMatrix(entry, result.toArray());
        } else {
          applyMatrix(entry, scaledScene(tree.base, tree.size));
        }
        entry.line.visible = entry.mesh.visible = true;
      }
    }
    for (const [id, entry] of treeEntries) {
      if (!active.has(id)) entry.line.visible = entry.mesh.visible = false;
    }
  };
  group.add(wire, solid);
  setMode(0);
  return {
    object: group,
    cycle: () => setMode(mode + 1),
    update,
    dispose() { unit.dispose(); edges.dispose(); for (const m of [lineMaterial, rampLine, fill, rampFill]) m.dispose(); },
  };
}
