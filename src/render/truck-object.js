/*
  A drivable truck for the scene: the body, and per tire a pivot that follows its axle's
  articulation and travel, turns with the steering and spins with the wheel.

  Poses come from the simulation in game axes (feet; shared/scene-frame.js). The scene mirrors z,
  which turns a rotation about x or y the other way and leaves one about z as it is.
*/
import * as THREE from "three";
import { toSceneMatrix, nearestCopy } from "../shared/scene-frame.js";
import * as mtm2Sim from "../vendor/openphotex/sim/mtm2/index.js";
import { smoothNormals } from "../shared/smooth-normals.js";
import { crushVertices, hingeMatrix, samePartsState } from "../game/truck-parts.js";
import { BAR_HALF_WIDTH_FT, SHOCK_HALF_WIDTH_FT, ribbonCorners, ribbonNormal, suspensionParts } from "../game/suspension.js";
import { EVO_BAR_HALF_FT, EVO_SHOCK_HALF_FT, evoOwnParts, evoSuspensionParts, quadSide, stripCorners } from "../game/evo-suspension.js";
import { BRAKE_ON, EVO_LAMP_PASSES, beamShows, blinkOn, beaconLamps, coloredBeamChannel, dedicatedLampArt, filteredHeadlightPixels, evoLampFacing, evoLampLevel, evoLampLights, freshKnock, knockLamp, lampPhase, lampPlace, lampTone, lensStrength, throwsBeam } from "../game/truck-lights.js";
import { TRUCK_GLASS_ORDER, createModelLibrary, dataTexture } from "./track-scene.js";
import { lightingScales, stretchedBeam } from "../game/lighting-settings.js";
import { BEAM_AXIS, BEAM_INTENSITY, SHAFT_INTENSITY, TRUCK_SHAFT_WIDEN, aimShaft, beamGeometry, beamMaterial, shaftGeometry, shaftMaterial } from "./light-beam.js";
import { aimLens, lampLens } from "./lamp-glow.js";
import { GLOSS } from "./gloss.js";
import { mergeModelParts } from "./part-merge.js";
import { classicFogDims } from "./atmosphere.js";
import { dressTruckGrime } from "./truck-grime.js";
import { createTruckFlags } from "./truck-flags.js";

/** A truck's models by name, for the model library: its parts, and a destructible truck's (worker/truck-build.js `destructible`). */
export const truckModels = (truck) => Object.fromEntries(
  [...Object.values(truck.parts), ...(truck.destructible ?? []).map((part) => part.model)].filter(Boolean).map((m) => [m.name, m]));

/** A truck's body with a destructible truck's parts on: what a cab is fitted to (render/xr/race-vr.js). */
export function wholeBody(truck) {
  const models = [truck.parts.body, ...(truck.destructible ?? []).map((part) => part.model)].filter(Boolean);
  if (models.length < 2) return truck.parts.body;
  const boxes = models.map((m) => m.bounds).filter(Boolean);
  const edge = (side, pick) => [0, 1, 2].map((a) => pick(...boxes.map((b) => b[side][a])));
  return { ...models[0], meshes: models.flatMap((m) => m.meshes), bounds: { min: edge("min", Math.min), max: edge("max", Math.max) } };
}

/** A model's meshes as a group; `joined` (render/part-merge.js) has the parts to draw a model with in place of its own. */
/**
 * Past this from the eye, feet, a truck is drawn as one still piece (`farTruck`), and nearer than `NEAR_TRUCK_FT` in
 * its parts again: at 600 ft a truck is a dozen points tall, and a wheel's turn or an axle's travel under one.
 */
const FAR_TRUCK_FT = 600, NEAR_TRUCK_FT = 540;

/**
 * A truck as one still piece for when it is far off: its body, its tires at their hubs and its axles, joined where only
 * their textures tell them apart (render/part-merge.js), so that a far truck is a draw or two in the picture and in the
 * sun's shadow where its parts are a dozen each. Without the wheels' turning, the suspension's travel or the dents.
 */
function farTruck(library, truck, hubs, corners) {
  const parts = [];
  // A model that runs through keyframes cannot stand still: such a truck has no far piece.
  let still = true;
  const add = (model, x, y, z) => {
    for (const part of library.get(model?.name) ?? []) {
      if (part.frameCount > 1) { still = false; continue; }
      const geometry = part.geometry.clone();
      geometry.morphAttributes = {};
      geometry.translate(x, y, z);
      parts.push({ geometry, material: part.material, renderOrder: part.renderOrder });
    }
  };
  add(truck.parts.body, 0, 0, 0);
  for (const part of truck.destructible ?? []) add(part.model, 0, 0, 0);
  hubs.forEach((hub, i) => add(truck.parts[corners[i]] ?? (hub[0] < 0 ? truck.parts.tireLeft : truck.parts.tireRight), hub[0], hub[1] + (truck.tireLift?.[i] ?? 0), -hub[2]));
  [0, 2].forEach((tire, k) => { if (hubs[tire]) add((k === 0 ? truck.parts.axleFront : truck.parts.axleRear) ?? truck.parts.axle, 0, 0, -hubs[tire][2]); });
  const group = new THREE.Group();
  group.name = "far";
  for (const { geometry, material, renderOrder, depthMaterial } of still ? mergeModelParts([parts]).get(parts) ?? [] : []) {
    const mesh = new THREE.Mesh(geometry, material);
    if (renderOrder) mesh.renderOrder = renderOrder;
    if (depthMaterial) mesh.customDepthMaterial = depthMaterial;
    group.add(mesh);
  }
  group.visible = false;
  return group;
}

/** How near the eye a truck's bars, shocks and driveshafts are drawn, feet: past it they are under a point wide on a 1080 line picture. */
const FINE_PARTS_FT = 300;

function meshesOf(library, model, joined = null) {
  const group = new THREE.Group();
  const parts = library.get(model?.name) ?? [];
  for (const { geometry, material, renderOrder, depthMaterial } of joined?.get(parts) ?? parts) {
    const mesh = new THREE.Mesh(geometry, material);
    if (renderOrder) mesh.renderOrder = renderOrder;
    if (depthMaterial) mesh.customDepthMaterial = depthMaterial;
    group.add(mesh);
  }
  return group;
}

/**
 * @param {object} truck the asset worker's truck build (worker/truck-build.js)
 * @param {[number, number, number][]} hubs wheel anchors used by the simulation (FR, FL, RR, RL)
 * @param {string} look the look (settings.look)
 * @param {{ richLamps?: boolean, grime?: boolean, scale?: number, lighting?: object }} [options] `lighting` Options, Display,
 *   Lighting's figures (game/lighting-settings.js), for the lamps' rays; `scale` draws the whole truck at that share
 *   of its size (Tiny trucks: `truck` and `hubs` stay the full size's, the poses are the small truck's); `richLamps` draws the lamps as the port's own ("Truck lamps",
 *   docs/VISUALS.md); `grime` lets the truck be drawn wet and dirty ("Wet and dirty trucks", render/truck-grime.js `setGrime`)
 */
/** A drawn truck's twelve hull points in the world (`hullPoint`), game feet, those it has: for what its body stirs. */
export function hullPointsOf(object) {
  const out = [];
  for (let zone = 1; zone <= 12; zone++) { const p = object?.hullPoint?.(zone); if (p) out.push(p); }
  return out;
}

export function createTruckObject(truck, hubs, look, { richLamps = false, grime = false, scale = 1, lighting = null } = {}) {
  const library = createModelLibrary(truckModels(truck), truck.textures, look);
  // Each model's parts joined where only their textures tell them apart (render/part-merge.js): a truck is some two
  // dozen parts, drawn again in the sun's shadow, and eight trucks in sight were most of a frame's draws. A body with
  // lens groups (a 4x4 Evolution truck's) keeps its parts, which its lamps' glow is drawn from one by one.
  const lensBody = (truck.parts.body?.meshes ?? []).some((mesh) => mesh.lamp);
  const joined = mergeModelParts([...library].filter(([name]) => !(lensBody && name === truck.parts.body?.name)).map(([, parts]) => parts), { apart: true });
  const root = new THREE.Group();
  root.name = truck.file;
  root.matrixAutoUpdate = false;
  const bodyGroup = meshesOf(library, truck.parts.body, joined);
  // How strongly each part shines with "Glossy paint" (render/gloss.js): the body's paint in full.
  bodyGroup.userData.gloss = GLOSS.body;
  // The body, which "MTM2 Classic truck reflections" draws again (render/truck-reflection.js).
  bodyGroup.userData.body = true;
  root.add(bodyGroup);
  // A destructible truck's parts (game/truck-parts.js), each a body of its own in the body's frame.
  const destructible = truck.destructible ?? [];
  const partGroups = destructible.map((part) => {
    const group = meshesOf(library, part.model, joined);
    group.userData.body = true;
    return group;
  });
  /** Which of them are off and hanging, as last set (`setParts`). */
  let partsNow = { off: 0, hanging: 0 };
  const partsMoved = () => (partsNow.off | partsNow.hanging) !== 0;
  // The body's vertices are copied so that damage can move them (and repair put them back). `owner`: the part they are
  // of, -1 for the body itself.
  const bodyMeshes = [bodyGroup, ...partGroups].flatMap((group, k) => [...group.children].map((mesh) => {
    const original = Float32Array.from(mesh.geometry.getAttribute("position").array);
    const originalNormals = Float32Array.from(mesh.geometry.getAttribute("normal").array);
    mesh.geometry.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(original), 3));
    mesh.geometry.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(originalNormals), 3));
    return { mesh, original, originalNormals, owner: k - 1 };
  }));
  for (const group of partGroups) bodyGroup.add(group);
  /** Whether a mesh of `bodyMeshes` is on the truck, and whether it is where it was built. */
  const isOn = ({ owner }) => owner < 0 || !(partsNow.off & (1 << owner));
  const isHome = ({ owner }) => owner < 0 || !((partsNow.off | partsNow.hanging) & (1 << owner));
  // After a dent the body's normals are smoothed again as a whole, as the worker did (shared/smooth-normals.js).
  const smoothBody = () => {
    // Each model by itself: a part's edge is an edge, on or off.
    for (let k = -1; k < partGroups.length; k++) {
      smoothNormals(bodyMeshes.filter(({ owner }) => owner === k).map(({ mesh }) => ({
        positions: mesh.geometry.getAttribute("position").array, normals: mesh.geometry.getAttribute("normal").array,
      })));
    }
    for (const { mesh } of bodyMeshes) mesh.geometry.getAttribute("normal").needsUpdate = true;
  };

  let standIn = null, bodyHidden = false, far = false;
  const corners = ["tireFR", "tireFL", "tireRR", "tireRL"];
  const farGroup = farTruck(library, truck, hubs, corners);
  root.add(farGroup);
  /** Wheels a mode has taken off (`setTire`). */
  const tireGone = hubs.map(() => false);
  const tires = hubs.map((hub, index) => {
    const pivot = new THREE.Group();   // at the hub: travel, articulation, steering
    const spin = new THREE.Group();    // the wheel's roll
    spin.add(meshesOf(library, truck.parts[corners[index]] ?? (hub[0] < 0 ? truck.parts.tireLeft : truck.parts.tireRight), joined));
    pivot.add(spin);
    pivot.userData.gloss = GLOSS.tire;
    root.add(pivot);
    return { pivot, spin, hub, wobble: 0 };
  });
  // An Evolution truck's own axle models, front and rear (game/evo-suspension.js), else MTM's one axle model for both.
  const axles = [0, 2].map((_, k) => {
    const g = meshesOf(library, (k === 0 ? truck.parts.axleFront : truck.parts.axleRear) ?? truck.parts.axle, joined);
    g.userData.gloss = GLOSS.gear;
    root.add(g);
    return g;
  });

  // The suspension parts between the axles and the body: bars and shocks are ribbons that face the
  // viewer, the driveshafts are a model stretched between the transfer case and each axle (game/suspension.js).
  const suspension = truck.suspension;
  // 4x4 Evolution 2's bars and shocks: flat strips, not ribbons that face the viewer.
  const evoSuspension = !suspension ? truck.evoSuspension ?? null : null;
  const ownParts = evoSuspension?.own ?? null;
  const ribbons = (name, count, half, uvs = null) => {
    const data = truck.textures[name];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 12), 3).setUsage(THREE.DynamicDrawUsage));
    // Lit as the rods they stand for (game/suspension.js `ribbonNormal`). Without a normal the light's sum is not a number,
    // which no fog can veil: the ribbons then stand black under a truck at any distance.
    geometry.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from({ length: count * 12 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uvs ?? Float32Array.from({ length: count * 8 }, (_, i) => [0, 0, 1, 0, 1, 1, 0, 1][i % 8]), 2));
    geometry.setIndex(Array.from({ length: count }, (_, q) => [q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3]).flat());
    const material = new THREE.MeshLambertMaterial({ map: data ? dataTexture(data, look) : null, color: data ? 0xffffff : 0x606060, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    root.add(mesh);
    return { mesh, half, count };
  };
  const bars = suspension ? ribbons(suspension.barTexture, 4, BAR_HALF_WIDTH_FT) : evoSuspension && !ownParts ? ribbons(evoSuspension.barTexture, 4, EVO_BAR_HALF_FT) : null;
  // Every other 4x4 Evolution truck's: one mesh of quads (game/evo-suspension.js `evoOwnParts`).
  const ownUvs = ownParts ? evoOwnParts({ axles: [0, 2].map((i) => ({ z: tires[i].hub[2], travel: tires[i].hub[1], articulation: 0 })), own: ownParts }).flatMap((q) => q.uv) : null;
  const shocks = suspension ? ribbons(suspension.shockTexture, 8, SHOCK_HALF_WIDTH_FT) : ownParts ? ribbons(evoSuspension.shockTexture, ownUvs.length / 8, 0, new Float32Array(ownUvs)) : evoSuspension ? ribbons(evoSuspension.shockTexture, 8, EVO_SHOCK_HALF_FT) : null;
  const shafts = suspension && truck.parts.driveshaft ? [0, 1].map(() => { const g = meshesOf(library, truck.parts.driveshaft, joined); root.add(g); return g; }) : [];
  // Its flags (render/truck-flags.js), in the body's frame; not drawn from as far off as the truck is one still piece.
  const flags = createTruckFlags(truck, look, scale);
  if (flags) root.add(flags.group);
  let flagsSeen = true;
  // Wet and dirty trucks (render/truck-grime.js): the bars and shocks take the body's, as does the far truck's one piece.
  const grimed = grime ? dressTruckGrime({
    body: [bodyGroup, bars?.mesh, shocks?.mesh, farGroup], wheels: tires.map((t) => t.pivot), gear: [...axles, ...shafts],
  }) : null;
  /** The truck's grime as last set (`setGrime`), its mud line over the hubs, and the hubs' height as drawn. */
  let grimeNow = null, grimeLineFt = 0, hubFt = 0;
  const _center = new THREE.Vector3();
  /** Axles a mode has taken off (Combat's wrecks, `setAxle`): front, rear. Their model, bars, shocks and shaft are gone. */
  const axleGone = [false, false];
  /**
   * Which of the truck's pieces are drawn: its parts, or far off the one still piece in their place, where that shows
   * the truck as it is (not with a wheel, an axle or a part off, another body drawn in its place, or its body hidden).
   */
  const show = (wantFar = far) => {
    far = wantFar && !standIn && !bodyHidden && !tireGone.some(Boolean) && !axleGone.some(Boolean) && !partsMoved() && farGroup.children.length > 0;
    bodyGroup.visible = !bodyHidden && !standIn && !far;
    tires.forEach((t, i) => { t.pivot.visible = !bodyHidden && !tireGone[i] && !far; });
    axles.forEach((g, k) => { g.visible = !bodyHidden && !axleGone[k] && !far; });
    farGroup.visible = far;
    if (flags) flags.group.visible = flagsSeen && !bodyHidden && !standIn;
  };
  /*
    The truck's shadow is cast by its one still piece, near or far (render/sun-shadows.js asks while it draws the
    shadows, and puts the truck back after): the shadow of a wheel that does not turn and of a body without its dents is
    the same shadow, and a cascade draws one thing where it drew a dozen. Not where the piece does not show the truck as
    it is (`show`), nor a truck whose body is hidden, which casts nothing.
  */
  let pieceFor = null;
  root.userData.shadowPiece = (on) => {
    if (!on) {
      if (!pieceFor) return;
      for (const [object, visible] of pieceFor) object.visible = visible;
      pieceFor = null;
      return;
    }
    if (pieceFor || far || standIn || bodyHidden || tireGone.some(Boolean) || axleGone.some(Boolean) || partsMoved() || !farGroup.children.length) return;
    pieceFor = [];
    const swap = (object, visible) => { if (object.visible !== visible) { pieceFor.push([object, object.visible]); object.visible = visible; } };
    swap(bodyGroup, false);
    for (const t of tires) swap(t.pivot, false);
    for (const g of axles) swap(g, false);
    for (const g of shafts) swap(g, false);
    if (bars) swap(bars.mesh, false);
    if (shocks) swap(shocks.mesh, false);
    swap(farGroup, true);
  };
  const eye = new THREE.Vector3(), up = new THREE.Vector3(), forward = new THREE.Vector3(0, 0, 1);
  // `update` moves the root once a frame, and sparks then ask where a dozen hull points are. Each ask used to
  // walk the whole truck. The walk is skipped while this frame's pose is the one already in the world matrices.
  let worldStamp = 0, worldReady = -1;
  const ensureWorld = () => {
    if (worldReady === worldStamp && !root.matrixWorldNeedsUpdate) return;
    root.updateMatrixWorld();
    worldReady = worldStamp;
  };

  // The lamps (game/truck-lights.js): a glowing lens decal on the body, and for a headlight or beacon a
  // six-sided cone of light that fades along its length. Both add light to what is behind them.
  const lamps = createLamps(truck, look, richLamps, lightingScales(lighting));
  root.add(lamps.group);
  // A 4x4 Evolution truck's lens groups glow as 4x42.exe draws them (game/truck-lights.js `evoLampLights`).
  const evoGlow = createEvoLampGlow(truck, bodyGroup);
  if (evoGlow) root.add(evoGlow.group);

  /*
    The body as it stands now, dents and all, for whoever needs a place on it: the lamps, which a dent carries with
    the panel they sit on, and sparks, which fly from where the body is and not from where the simulation's hull
    points say a box round it would be. Places are in the body's own frame as the scene has it (z mirrored).
  */
  const _local = new THREE.Vector3();
  /** The body vertex nearest a place: `{ part, vertex, away }`, searched in the body as built (`original`) or as it is. */
  function nearestVertex(x, y, z, original = false) {
    let best = null, least = Infinity;
    bodyMeshes.forEach((part, index) => {
      // A place on the body as it is: not one on a part that is off or hangs open.
      if (!original && !isHome(part)) return;
      const array = original ? part.original : part.mesh.geometry.getAttribute("position").array;
      for (let v = 0; v < array.length; v += 3) {
        const d = (array[v] - x) ** 2 + (array[v + 1] - y) ** 2 + (array[v + 2] - z) ** 2;
        if (d < least) { least = d; best = { part: index, vertex: v }; }
      }
    });
    return best && { ...best, away: Math.sqrt(least) };
  }
  /** How far a dent has moved the body where a place on it was, as built: `[dx, dy, dz]`. Nothing for a place off the body. */
  function shiftAt(x, y, z) {
    const near = nearestVertex(x, y, z, true);
    if (!near || near.away > LAMP_REACH_FT) return [0, 0, 0];
    const { original, mesh } = bodyMeshes[near.part], now = mesh.geometry.getAttribute("position").array;
    return [now[near.vertex] - original[near.vertex], now[near.vertex + 1] - original[near.vertex + 1], now[near.vertex + 2] - original[near.vertex + 2]];
  }
  /** Each hull point's place on the body as it is, found when first asked for and again after the body changes. */
  const hullOnBody = new Map();
  const bodyChanged = () => { hullOnBody.clear(); lamps.fit?.(shiftAt); flags?.fit(shiftAt); };
  /*
    Dents made together (`dents`): each only moves vertices, and the body's normals, bounds and lamps are put right once
    at the end. Smoothing the whole body is the dear part, and one contact can dent a zone several times in a frame.
  */
  let batching = 0, bodyDented = false;
  const dentedMeshes = new Set();

  const scratch = new Array(16);
  const m4 = new THREE.Matrix4();
  return {
    object: root,
    /**
     * Crash damage to zone `zone` (1 to 12, the truck's hull points; docs section 10) at damage `level`:
     * the body's vertices near the point are pushed in along the zone's direction. Returns how many moved.
     */
    dent(zone, level, random = Math.random) {
      const point = truck.scrapePoints?.[zone - 1];
      if (!point) return 0;
      const { radiusFt, direction } = mtm2Sim.zoneDent(zone);
      // Body axes to the model's scene frame: z is mirrored.
      const center = [point[0], point[1], -point[2]], push = [direction[0], direction[1], -direction[2]];
      // A destructible truck's parts bend more than its frame (game/truck-parts.js).
      const deep = mtm2Sim.dentUnits(level, 0.5) / mtm2Sim.MODEL_UNITS_PER_FT, seed = Math.floor(random() * 0x7fffffff);
      let moved = 0;
      for (const part of bodyMeshes) {
        if (!isOn(part)) continue;
        const { mesh } = part, attribute = mesh.geometry.getAttribute("position");
        const count = part.owner < 0 ? mtm2Sim.dentVertices(attribute.array, center, push, radiusFt, level, random)
          : crushVertices(attribute.array, part.original, center, push, radiusFt, deep, level, seed);
        if (!count) continue;
        moved += count;
        attribute.needsUpdate = true;
        if (batching) dentedMeshes.add(mesh);
        else mesh.geometry.computeBoundingSphere();
      }
      if (moved) {
        if (batching) bodyDented = true;
        else { smoothBody(); bodyChanged(); }
      }
      // The same damage call knocks the lamps near the zone's point askew (11b), whatever was dented.
      lamps.knock?.(point, direction, random);
      return moved;
    },
    /**
     * Run `fn`, whose `dent` calls are put right together when it returns: the same body as denting one by one, with
     * the normals smoothed once (the lamps follow the panels as before). Returns what `fn` returns.
     */
    dents(fn) {
      batching++;
      try {
        return fn();
      } finally {
        if (--batching === 0) {
          for (const mesh of dentedMeshes) mesh.geometry.computeBoundingSphere();
          dentedMeshes.clear();
          if (bodyDented) { bodyDented = false; smoothBody(); bodyChanged(); }
        }
      }
    },
    /** Each lamp's knock now (game/truck-lights.js `freshKnock`), by the truck's lights: where its beacons' light comes from. */
    lampKnocks() {
      const knocks = lamps.knocks?.() ?? [], sized = (v) => v.map((x) => x * scale);
      return scale === 1 ? knocks : knocks.map((k) => ({ ...k, pos: sized(k.pos), pose: k.pose?.pivot ? { ...k.pose, pivot: sized(k.pose.pivot) } : k.pose }));
    },
    /** Put every vertex back: the damage is repaired. */
    repair() {
      // Dents still waiting in a batch are undone with the rest.
      bodyDented = false;
      dentedMeshes.clear();
      for (const { mesh, original, originalNormals } of bodyMeshes) {
        const attribute = mesh.geometry.getAttribute("position");
        attribute.array.set(original);
        attribute.needsUpdate = true;
        const normal = mesh.geometry.getAttribute("normal");
        normal.array.set(originalNormals);
        normal.needsUpdate = true;
        mesh.geometry.computeBoundingSphere();
      }
      lamps.unknock?.();
      bodyChanged();
    },
    /**
     * A destructible truck's parts (game/truck-parts.js): `off` and `hanging` are bit masks, part 0 the lowest. A part
     * off is not drawn, nor its lamps; one hanging is turned on its hinge, its lamps with it. Returns whether any changed.
     */
    setParts(state) {
      if (!destructible.length || samePartsState(partsNow, state)) return false;
      partsNow = { off: state?.off ?? 0, hanging: state?.hanging ?? 0 };
      destructible.forEach((part, k) => {
        const off = (partsNow.off & (1 << k)) !== 0, hanging = !off && (partsNow.hanging & (1 << k)) !== 0 && !!part.hinge;
        const group = partGroups[k], pivot = eye.set(part.pivot[0], part.pivot[1], -part.pivot[2]);
        group.visible = !off;
        group.quaternion.identity();
        // The hinge's turn in the scene, whose z is mirrored: the opposite angle about the mirrored axis.
        if (hanging) group.quaternion.setFromAxisAngle(up.set(part.hinge.axis[0], part.hinge.axis[1], -part.hinge.axis[2]).normalize(), -part.hinge.angle);
        group.position.copy(pivot).sub(up.copy(pivot).applyQuaternion(group.quaternion));
        const pose = off ? { gone: true } : hanging ? { pivot: part.pivot, turn: hingeMatrix(part.hinge) } : null;
        for (const lamp of part.lights) lamps.pose(lamp, pose);
      });
      flags?.setParts(partsNow);
      worldReady = -1;
      hullOnBody.clear();
      show();
      return true;
    },
    /** The lamps gone with the parts that are off, by their numbers in the manifest. */
    lampsGone() { return destructible.flatMap((part, k) => (partsNow.off & (1 << k) ? part.lights : [])); },
    /**
     * Part `k` to draw on its own, dented as it is now, its pivot at the origin: `{ object, lamps, dispose }` (`lamps`
     * the glow of those it had lit, to be put out), or null when the truck has no such part.
     */
    partModel(k) {
      const part = destructible[k];
      if (!part?.model) return null;
      const object = new THREE.Group(), glow = new THREE.Group(), geometries = [];
      const place = (o) => { o.position.set(-part.pivot[0], -part.pivot[1], part.pivot[2]).multiplyScalar(scale); o.scale.setScalar(scale); };
      for (const { mesh, owner } of bodyMeshes) {
        if (owner !== k) continue;
        const copy = new THREE.Mesh(mesh.geometry.clone(), mesh.material);
        geometries.push(copy.geometry);
        copy.renderOrder = mesh.renderOrder;
        if (mesh.customDepthMaterial) copy.customDepthMaterial = mesh.customDepthMaterial;
        copy.castShadow = true;
        place(copy);
        object.add(copy);
      }
      place(glow);
      for (const lamp of part.lights) { const lens = lamps.looseLens(lamp); if (lens) glow.add(lens); }
      object.add(glow);
      return { object, lamps: glow, dispose() { for (const g of geometries) g.dispose(); for (const lens of glow.children) lens.material.dispose(); } };
    },
    /**
     * A mode's say over tire `i` (Combat's): `hidden` takes the wheel off (the hub and its parts stay), `wobble` (0 to 1)
     * makes it wobble on its hub as it turns.
     */
    setTire(i, { hidden = false, wobble = 0 } = {}) {
      const t = tires[i];
      if (!t) return;
      tireGone[i] = !!hidden;
      t.wobble = Math.max(0, Math.min(1, wobble));
      show();
    },
    /** A mode's say over axle `k` (0 front, 1 rear; Combat's wrecks): `hidden` takes it off, its bars, shocks and shaft too. */
    setAxle(k, { hidden = false } = {}) {
      if (k !== 0 && k !== 1) return;
      axleGone[k] = !!hidden;
      if (shafts[k]) shafts[k].visible = !hidden;
      show();
    },
    /**
     * Its wet and dirty look (game/truck-grime.js `step`), for a truck made with `grime`: `lineFt` is the height over its
     * hubs above which the body is splashed less and less (the tops of its tires).
     */
    setGrime(g, lineFt) {
      if (!grimed) return;
      grimeNow = g;
      // The truck's own frame is its full size, whatever it is drawn at.
      grimeLineFt = lineFt / scale;
      grimed.set(g, grimeLineFt, hubFt);
    },
    /** A copy of tire `i`'s wheel to draw on its own (it shares the truck's geometry and materials), or null. */
    tireModel(i) {
      const t = tires[i];
      if (!t) return null;
      const copy = t.spin.clone(true), from = [];
      // A copy's meshes keep the depth materials their shadows are drawn with (render/part-merge.js), which three.js does not copy.
      t.spin.traverse((o) => from.push(o));
      let k = 0;
      copy.traverse((o) => { const source = from[k++]; if (source?.customDepthMaterial) o.customDepthMaterial = source.customDepthMaterial; });
      return copy;
    },
    /** Where tire `i`'s hub is in the world, game feet `[x, y, z]` (after `update`). */
    tireHub(i) {
      ensureWorld();
      tires[i].pivot.getWorldPosition(eye);
      return [eye.x, eye.y, -eye.z];
    },
    /**
     * Where hull point `zone` (1 to 12) is in the world, game feet, or null. The simulation's hull points are the
     * corners of a box round the truck; with `onBody` the place is the body's own nearest point to that corner, as the
     * body is now, dents and all: where something that strikes that corner is seen to strike.
     */
    hullPoint(zone, onBody = false) {
      const point = truck.scrapePoints?.[zone - 1];
      if (!point) return null;
      ensureWorld();
      eye.set(point[0], point[1], -point[2]);
      if (onBody) {
        if (!hullOnBody.has(zone)) {
          const near = nearestVertex(eye.x, eye.y, eye.z);
          const array = near && bodyMeshes[near.part].mesh.geometry.getAttribute("position").array;
          hullOnBody.set(zone, near ? [array[near.vertex], array[near.vertex + 1], array[near.vertex + 2]] : [eye.x, eye.y, eye.z]);
        }
        eye.fromArray(hullOnBody.get(zone));
      }
      eye.applyMatrix4(root.matrixWorld);
      return [eye.x, eye.y, -eye.z];
    },
    /** The point of the body, as it is now, nearest a place in the world (game feet), as a place in the world; null without a body. */
    nearestBodyPoint(x, y, z) {
      ensureWorld();
      root.worldToLocal(_local.set(x, y, -z));
      const near = nearestVertex(_local.x, _local.y, _local.z);
      if (!near) return null;
      const array = bodyMeshes[near.part].mesh.geometry.getAttribute("position").array;
      _local.set(array[near.vertex], array[near.vertex + 1], array[near.vertex + 2]).applyMatrix4(root.matrixWorld);
      return [_local.x, _local.y, -_local.z];
    },
    /** Hide the truck's body but not its lamps: the player's headlights still shine from inside the cockpit. */
    setBodyHidden(hidden) {
      bodyHidden = !!hidden;
      for (const child of root.children) child.visible = child === lamps.group || !hidden;
      // A body drawn in the truck's place (the TREX code) stands in for the truck's own.
      if (standIn) standIn.visible = !hidden;
      show();
    },
    /** Draw `object` (in the truck's frame) in place of the body, or with null the body again. */
    setStandIn(object) {
      if (standIn) root.remove(standIn);
      standIn = object ?? null;
      if (standIn) root.add(standIn);
      show();
    },
    /**
     * Place the truck from a simulation snapshot (see worker/sim-worker.js). `env` says how the lamps
     * are used: `{ lamps, clockMs, night, cockpit }` (game/truck-lights.js), and for the port's own
     * lamps `air` (how much there is in the air to show a beam, 0 to 1) and `daylight` (the
     * weather's brightness). `dt` is the seconds since the last one, 0 while the race is held: what its flags wave by.
     */
    update(pose, camera = null, env = {}) {
      worldStamp++;
      m4.fromArray(toSceneMatrix(pose.matrix, pose.pos, scratch));
      // The simulation's truck is the size it is drawn at: its axles' travel is taken to the full size's frame.
      if (scale !== 1) {
        m4.scale(_scale.setScalar(scale));
        pose = { ...pose, axles: pose.axles.map((a) => ({ ...a, travel: a.travel / scale })) };
      }
      root.matrix.copy(m4);
      root.matrixWorldNeedsUpdate = true;
      tires.forEach((t, i) => {
        const axle = pose.axles[i < 2 ? 0 : 1];
        const a = axle.articulation;
        const [ax, , az] = t.hub;
        // A wheel drawn bigger or smaller than the simulation's tire stands higher or lower by the difference (a CPR car's
        // front wheels: worker/foreign-truck-build.js `cprWheelPlaces`).
        t.pivot.position.set(ax * Math.cos(a), ax * Math.sin(a) + axle.travel + (truck.tireLift?.[i] ?? 0), -az);
        const steer = i < 2 ? pose.steer : pose.rearSteer;
        // A damaged wheel (a mode's, Combat's `setTire`) wobbles on its hub as it turns.
        const spin = pose.tires[i].angle, wob = t.wobble;
        t.pivot.rotation.set(0, -steer + wob * 0.07 * Math.sin(spin), a + wob * 0.09 * Math.sin(spin + 1.3), "ZYX");
        t.spin.rotation.x = -pose.tires[i].angle;
      });
      axles.forEach((g, k) => {
        const axle = pose.axles[k];
        g.position.set(0, axle.travel, -tires[k * 2].hub[2]);
        g.rotation.set(0, 0, axle.articulation);
      });
      if (grimed) {
        // The hubs' height over the body's origin as the wheels are drawn, and where the truck's middle is.
        hubFt = tires.reduce((sum, t, i) => sum + pose.axles[i < 2 ? 0 : 1].travel + (truck.tireLift?.[i] ?? 0), 0) / tires.length;
        if (grimeNow) grimed.set(grimeNow, grimeLineFt, hubFt);
        _center.setFromMatrixPosition(m4);
        if (root.parent) _center.applyMatrix4(root.parent.matrixWorld);
        grimed.place(_center.x, _center.y, _center.z);
      }
      let viewerLocal = [0, 8, -30];
      if (camera) {
        ensureWorld();
        root.worldToLocal(eye.copy(camera.position));
        viewerLocal = [eye.x, eye.y, -eye.z];
      }
      // Far from the eye the bars, shocks and driveshafts are thinner than a point of the picture: they are neither
      // worked out nor drawn (nor drawn into the sun's shadow, where each was a draw as well).
      const away = camera ? Math.hypot(viewerLocal[0], viewerLocal[1], viewerLocal[2]) : 0;
      const fine = away < FINE_PARTS_FT;
      if (flags) {
        flagsSeen = away < (flagsSeen ? FAR_TRUCK_FT : NEAR_TRUCK_FT);
        flags.update(pose, env.dt ?? 0, away, flagsSeen && !bodyHidden && !standIn);
      }
      // Far off, the one still piece (`farTruck`); with a little play between the two, so a truck at the line does not flicker.
      const wantFar = away > (far ? NEAR_TRUCK_FT : FAR_TRUCK_FT);
      if (wantFar !== far) show(wantFar);
      if (bars) bars.mesh.visible = fine && !bodyHidden;
      if (shocks) shocks.mesh.visible = fine && !bodyHidden;
      shafts.forEach((g, k) => { g.visible = fine && !bodyHidden && !axleGone[k]; });
      const lampState = {
        lamps: env.lamps ?? 0, night: !!env.night, cockpit: !!env.cockpit,
        braking: (pose.brakeRear ?? 0) > BRAKE_ON, reverse: pose.gear === 2,
        air: env.air ?? (env.night ? 1 : 0), daylight: env.daylight ?? (env.night ? 0.25 : 1),
      };
      lamps.update(lampState, env.clockMs ?? 0, camera?.position ?? null);
      evoGlow?.update(lampState, env.clockMs ?? 0, viewerLocal);
      if ((!suspension && !evoSuspension) || !fine) return;
      const axleNow = [0, 1].map((k) => ({ z: tires[k * 2].hub[2], travel: pose.axles[k].travel, articulation: pose.axles[k].articulation }));
      if (ownParts) {
        const position = shocks.mesh.geometry.getAttribute("position"), normal = shocks.mesh.geometry.getAttribute("normal");
        evoOwnParts({ axles: axleNow, own: ownParts }).forEach((quad, q) => {
          // A lost axle's are folded to nothing.
          if (quad.axle !== null && axleGone[quad.axle]) { position.array.fill(0, q * 12, q * 12 + 12); return; }
          const side = quadSide(quad.corners, viewerLocal);
          const n = (quad.normal ?? ribbonNormal(quad.along[0], quad.along[1], viewerLocal)).map((v) => v * side);
          quad.corners.forEach((c, k) => {
            position.array.set([c[0], c[1], -c[2]], (q * 4 + k) * 3);
            normal.array.set([n[0], n[1], -n[2]], (q * 4 + k) * 3);
          });
        });
        position.needsUpdate = true;
        normal.needsUpdate = true;
        return;
      }
      const parts = suspension
        ? suspensionParts({ axles: axleNow, axlebar: suspension.axlebar, driveshaft: suspension.driveshaft })
        : { ...evoSuspensionParts({ axles: axleNow, ...evoSuspension }), shafts: [] };
      // The viewer in the body's own game axes (the scene's z is mirrored).
      const viewer = viewerLocal;
      for (const { mesh, half, list, plane } of [{ ...bars, list: parts.bars, plane: "xy" }, { ...shocks, list: parts.shocks, plane: "xz" }]) {
        const array = mesh.geometry.getAttribute("position").array, normals = mesh.geometry.getAttribute("normal").array;
        list.forEach(([a, b], q) => {
          // The parts come axle by axle, front first: a lost axle's are folded to nothing.
          if (axleGone[q < list.length / 2 ? 0 : 1]) { array.fill(0, q * 12, q * 12 + 12); return; }
          const corners = suspension ? ribbonCorners(a, b, half, viewer) : stripCorners(a, b, half, plane);
          corners.forEach((c, k) => array.set([c[0], c[1], -c[2]], (q * 4 + k) * 3));
          const side = suspension ? 1 : quadSide(corners, viewer);
          const n = ribbonNormal(a, b, viewer).map((v) => v * side);
          for (let k = 0; k < 4; k++) normals.set([n[0], n[1], -n[2]], (q * 4 + k) * 3);
        });
        mesh.geometry.getAttribute("position").needsUpdate = true;
        mesh.geometry.getAttribute("normal").needsUpdate = true;
      }
      parts.shafts.forEach((shaft, k) => {
        const g = shafts[k];
        if (!g) return;
        const mid = [(shaft.from[0] + shaft.to[0]) / 2, (shaft.from[1] + shaft.to[1]) / 2, (shaft.from[2] + shaft.to[2]) / 2];
        g.position.set(mid[0], mid[1], -mid[2]);
        up.set(shaft.to[0] - shaft.from[0], shaft.to[1] - shaft.from[1], -(shaft.to[2] - shaft.from[2])).normalize();
        g.quaternion.setFromUnitVectors(forward, up);
        g.scale.set(1, 1, Math.max(0.01, shaft.length));
      });
    },
  };
}

const ORIGIN = [0, 0, 0];
const _scale = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const _ma = new THREE.Matrix4(), _mb = new THREE.Matrix4();
const _sa = new Array(16), _sb = new Array(16);

/**
 * Blend two snapshots for drawing: positions linearly, orientations by quaternion. An `alpha` past 1 carries `b` on along
 * the way from `a` (a frame whose simulation answer came late, game/draw-time.js), to 2 at most.
 */
export function interpolatePose(a, b, alpha, worldFt = 8192) {
  const t = Math.min(2, Math.max(0, alpha));
  // Every truck, every frame: the working matrices and turns are kept (the pose made is new, as callers may keep it).
  _qa.setFromRotationMatrix(_ma.fromArray(toSceneMatrix(a.matrix, ORIGIN, _sa)));
  _qb.setFromRotationMatrix(_mb.fromArray(toSceneMatrix(b.matrix, ORIGIN, _sb)));
  // Back to a game-frame row-major matrix: scene R = S M S, so M = S R S.
  const e = _ma.makeRotationFromQuaternion(_qa.slerp(_qb, t)).elements; // column-major scene rotation
  const matrix = [e[0], e[4], -e[8], e[1], e[5], -e[9], -e[2], -e[6], e[10]];
  const lerp = (x, y) => x + (y - x) * t;
  // A truck that was wrapped across the world between the two (a replay's frames either side of the seam) is blended
  // from the copy of where it was that is beside where it is.
  const from = nearestCopy(a.pos, b.pos, worldFt);
  return {
    ...b,
    pos: [lerp(from[0], b.pos[0]), lerp(from[1], b.pos[1]), lerp(from[2], b.pos[2])],
    matrix,
    axles: b.axles.map((ax, i) => ({
      articulation: lerp(a.axles[i].articulation, ax.articulation), travel: lerp(a.axles[i].travel, ax.travel),
    })),
    steer: lerp(a.steer, b.steer),
    rearSteer: lerp(a.rearSteer, b.rearSteer),
    heli: a.heli && b.heli ? interpolateHeli(a.heli, b.heli, t, worldFt) : b.heli ?? null,
  };
}

/**
 * The helicopter between two steps, on the truck's draw time (its one step ahead included), so the airframe stays over
 * the load between ticks: blended from the copy of where it was beside where it is, turned the short way round
 * (OpenMetalCrush app.rs `heli_draw`). Whether it is drawn follows the current step.
 */
function interpolateHeli(a, b, t, worldFt) {
  const from = nearestCopy(a.pos, b.pos, worldFt);
  const turn = ((((b.heading - a.heading + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return { ...b, pos: [0, 1, 2].map((k) => from[k] + (b.pos[k] - from[k]) * t), heading: a.heading + turn * t };
}

/*
  The lamps, drawn as MTM2 has them (MONSTER_EXE_ANALYSIS.md 11b):
  - the lens is a glow at the lamp's place, turned to each view that draws it (render/lamp-glow.js, as OpenMetalCrush; the
    game lays the lamp's bitmap flat on the body);
  - a beam is an open cone of 24 sides, its fuzz texture repeated around and along it, brightest at the lamp and fading to
    nothing at the rim and toward its edges as seen, so it reads as light in the air rather than a solid cone.
*/
/** A lamp's direction in the body's game axes: heading about the vertical, pitch up from the horizon. */
function lampDirection(heading, pitch, out) {
  return out.set(Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(heading) * Math.cos(pitch));
}

/** The lens of a lamp on a part that came off, as bright as when it last shone, at its place on the body; null when it was out. */
function looseLensOf(item) {
  if (!item?.lens || !(item.lit > 0)) return null;
  const { light, knock } = item, dir = lampDirection(light.heading + knock.heading, light.pitch + knock.pitch, new THREE.Vector3());
  const lens = lampLens(item.glass);
  aimLens(lens, lampPlace(light, { pos: lampShift(item) }), dir.toArray(), item.lit);
  return lens;
}
/** How far a lamp is from where the TRK has it, by its knock and its panel's dent, body axes. */
const lampShift = ({ knock, shift }) => knock.pos.map((v, k) => v + shift[k]);
/** A lamp's knock as game/truck-lights.js `lampPhase` takes it: with its panel's dent and the part it is on. */
const lampKnock = (item) => ({ pos: lampShift(item), heading: item.knock.heading, pitch: item.knock.pitch, pose: item.pose ?? null });
/**
 * Each lamp's lens (render/lamp-glow.js) for a truck of either look: `glass` its make, null without a radius. `art` gives a
 * lamp's own bitmap by its name. A beacon's is in its light's colour (`beaconLamps`).
 */
function lampGlasses(truck, rich, art) {
  const beacons = new Map(beaconLamps(truck).map((b) => [b.lamp, b.colour]));
  return (truck.lights ?? []).map((light, n) => {
    const tone = beacons.get(n), beacon = tone ? Math.abs(light.spin ?? 0) > 1e-6 : null;
    const glass = light.radius > 0
      ? { radius: light.radius, map: dedicatedLampArt(light.source) ? art(light.source) : null, tint: tone ?? lampTone(light) ?? [1, 1, 1], mirror: light.pos[0] > 0, beacon, rich } : null;
    return { glass, isBeacon: !!tone };
  });
}

/** A dent carries a lamp with it when the lamp sits within this of the body, feet. */
const LAMP_REACH_FT = 2;

/** A lamp's lens as the port draws it: a small hot middle in a wide soft glow. One picture for every lamp, tinted by each. */
let lensPicture = null;
export function lensTexture() {
  if (lensPicture) return lensPicture;
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const v = Math.round(255 * Math.min(1, Math.exp(-((r / 0.17) ** 2)) + 0.3 * Math.max(0, 1 - r) ** 2.5));
      data.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  lensPicture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  lensPicture.magFilter = lensPicture.minFilter = THREE.LinearFilter;
  lensPicture.needsUpdate = true;
  return lensPicture;
}

/*
  The lamps as the port draws them ("Truck lamps", docs/VISUALS.md; game/truck-lights.js has the rules): a lens that
  glows in the lamp's colour, as large as the TRK makes it, far brighter than white, so the lens flares it
  (render/lamp-glow.js); a headlight's beam as light in the air
  (render/light-beam.js), seen by what the weather puts in the air; tail lamps that run dim and brake bright; and lamps
  that a dent carries with the panel they sit on.
*/
function createRichLamps(truck, scales) {
  const group = new THREE.Group();
  group.name = "lamps";
  const bitmaps = new Map();
  const bitmap = (name) => {
    if (!name || !truck.lightTextures?.[name]) return null;
    if (!bitmaps.has(name)) bitmaps.set(name, dataTexture(truck.lightTextures[name], "enhanced", false));
    return bitmaps.get(name);
  };
  const glasses = lampGlasses(truck, true, bitmap);
  const items = (truck.lights ?? []).map((light, n) => {
    const tone = lampTone(light) ?? [1, 1, 1], { glass, isBeacon } = glasses[n];
    const lens = glass ? lampLens(glass) : null;
    let beam = null;
    if (lens) group.add(lens);
    const air = light.type === 3 ? scales.roofBeam : scales.beam;
    if (throwsBeam(light) && !isBeacon) {
      // Opened wider than the cone, then as long as Options, Display, Lighting has it (game/lighting-settings.js).
      const wide = light.coneBase + Math.max(light.coneRim - light.coneBase, 0) * TRUCK_SHAFT_WIDEN;
      const b = stretchedBeam({ length: light.coneLength, base: light.coneBase, rim: wide }, air.length);
      beam = new THREE.Mesh(shaftGeometry(b.length, b.base, b.rim), shaftMaterial(b.length, b.base, b.rim, tone, { truck: true }));
      beam.renderOrder = 1;
      beam.visible = false;
      beam.frustumCulled = false;
      group.add(beam);
    }
    // `shift` is how far a dent has moved the panel it sits on, body axes.
    return { light, glass, isBeacon, lens, beam, beamStrength: air.strength, shift: [0, 0, 0], knock: freshKnock() };
  });
  const scene = new THREE.Vector3();
  return {
    group,
    /** The body changed: `shiftAt(x, y, z)` says how far it has moved where a place on it was (the scene's local frame). */
    fit(shiftAt) {
      for (const item of items) {
        const [dx, dy, dz] = shiftAt(item.light.pos[0], item.light.pos[1], -item.light.pos[2]);
        item.shift = [dx, dy, -dz];
      }
    },
    /** A damage call at zone point `point` (body axes): the lamps near it are knocked askew (game/truck-lights.js). */
    knock(point, direction, random) {
      for (const item of items) knockLamp(item.knock, item.light, point, direction, random);
    },
    unknock() { for (const item of items) item.knock = freshKnock(); },
    knocks() { return items.map(lampKnock); },
    /** Lamp `n` with the part it is on: `{ gone }`, `{ pivot, turn }` or null where it was built. */
    pose(n, pose) { if (items[n]) items[n].pose = pose; },
    looseLens(n) { return looseLensOf(items[n]); },
    /** `eyeWorld` is the camera in the scene, for the beams. */
    update(state, clockMs, eyeWorld) {
      for (const item of items) {
        const { light, lens, beam } = item;
        const phase = lampPhase(light, state, lampKnock(item), clockMs, true);
        // (One gone with its part keeps how bright it last shone, for the part's own lens: `looseLensOf`.)
        if (!item.pose?.gone) item.lit = phase ? lensStrength(light, phase.level, state, { rich: true, beacon: item.isBeacon }) : 0;
        if (lens) aimLens(lens, phase?.at, phase?.aim, phase && !state.cockpit ? item.lit : 0);
        if (!beam) continue;
        beam.visible = !!phase && state.air > 0.01;
        if (!beam.visible) continue;
        beam.position.set(phase.at[0], phase.at[1], -phase.at[2]);
        beam.quaternion.setFromUnitVectors(BEAM_AXIS, scene.set(phase.aim[0], phase.aim[1], -phase.aim[2]));
        beam.material.uniforms.intensity.value = SHAFT_INTENSITY * phase.level * state.air * item.beamStrength;
        if (eyeWorld) aimShaft(beam, eyeWorld);
      }
    },
  };
}

/*
  A 4x4 Evolution truck's lamp glow (EVO2_EXE_ANALYSIS.md 6.6, `0x5f8a40`): each lens group of the body drawn again in
  its own texture, added to the picture, in white at its light's brightness: the lamp's level times how squarely it
  faces the viewer, the fog's clear share by the material. The head, fog and brake lamps are drawn twice, so twice as
  bright. Null for a truck with no lens group paired with a light.
*/
function createEvoLampGlow(truck, bodyGroup) {
  const paired = evoLampLights(truck.lights ?? []);
  const group = new THREE.Group();
  group.name = "evo-lamp-glow";
  const items = [];
  (truck.parts.body?.meshes ?? []).forEach((mesh, index) => {
    const light = mesh.lamp && paired[mesh.lamp];
    const base = bodyGroup.children[index];
    if (!light || !base) return;
    const material = classicFogDims(new THREE.MeshBasicMaterial({
      map: base.material.map ?? null, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false, side: base.material.side,
    }));
    material.color.setScalar(EVO_LAMP_PASSES[mesh.lamp]);
    const glow = new THREE.Mesh(base.geometry, material);
    // Over its lens, which is drawn among the glass (render/track-scene.js `TRUCK_GLASS_ORDER`).
    glow.renderOrder = TRUCK_GLASS_ORDER + 1;
    glow.visible = false;
    group.add(glow);
    items.push({ glow, light });
  });
  if (!items.length) return null;
  return {
    group,
    /** `state` as the lamps take it, `viewer` the camera in the body's game axes. */
    update(state, clockMs, viewer) {
      for (const { glow, light } of items) {
        const level = blinkOn(light, clockMs) ? evoLampLevel(light, state) : 0;
        const brightness = level > 0 ? level * evoLampFacing(light, viewer) : 0;
        glow.visible = brightness > 1 / 255;
        glow.material.opacity = brightness;
      }
    },
  };
}

function createLamps(truck, look, rich = false, scales = lightingScales()) {
  if (rich) return createRichLamps(truck, scales);
  const group = new THREE.Group();
  group.name = "lamps";
  const textures = new Map();
  // `channel`: a coloured headlight's cone, its art in the lamp's colour and 40% white (game/truck-lights.js
  // `filteredHeadlightPixels`), a copy of its own, so a lens or a lamp sharing the art keeps it as painted.
  const texture = (name, repeat = false, channel = null) => {
    if (!name || !truck.lightTextures?.[name]) return null;
    const key = `${name}|${repeat}|${channel ?? ""}`;
    if (!textures.has(key)) {
      const image = truck.lightTextures[name];
      const art = channel === null ? image : { ...image, rgba: filteredHeadlightPixels(image.rgba, channel) };
      const t = dataTexture(art, look === "classic" ? "enhanced" : look, repeat);
      textures.set(key, t);
    }
    return textures.get(key);
  };
  const glasses = lampGlasses(truck, false, texture);
  const items = (truck.lights ?? []).map((light, n) => {
    const { glass, isBeacon } = glasses[n];
    const lens = glass ? lampLens(glass) : null;
    let beam = null;
    if (lens) group.add(lens);
    // A headlight's red or blue cone in its colour (`coloredBeamChannel`); a roof lamp's as it is.
    const fuzz = light.coneLength > 0 ? texture(light.coneTexture, true, light.type === 0 ? coloredBeamChannel(light) : null) : null;
    const air = light.type === 3 ? scales.roofBeam : scales.beam;
    if (fuzz) {
      const b = stretchedBeam({ length: light.coneLength, base: light.coneBase, rim: light.coneRim }, air.length);
      beam = new THREE.Mesh(beamGeometry(b.length, b.base, b.rim), beamMaterial(fuzz, b.length));
      beam.position.set(light.pos[0], light.pos[1], -light.pos[2]);
      beam.renderOrder = 1;
      beam.visible = false;
      beam.frustumCulled = false;
      group.add(beam);
    }
    return { light, glass, isBeacon, lens, beam, beamStrength: air.strength, knock: freshKnock(), shift: [0, 0, 0] };
  });
  // The lamps on a destructible truck's parts, which bend far: they go with the panel they sit on.
  const onParts = new Set((truck.destructible ?? []).flatMap((part) => part.lights));
  const scene = new THREE.Vector3();
  return {
    group,
    /** A damage call at zone point `point` (body axes): the lamps near it are knocked askew (game/truck-lights.js). */
    knock(point, direction, random) { for (const item of items) knockLamp(item.knock, item.light, point, direction, random); },
    unknock() { for (const item of items) item.knock = freshKnock(); },
    knocks() { return items.map(lampKnock); },
    /** The body changed: `shiftAt(x, y, z)` says how far it has moved where a place on it was (the scene's local frame). */
    fit(shiftAt) {
      for (const n of onParts) {
        const item = items[n];
        if (!item) continue;
        const [dx, dy, dz] = shiftAt(item.light.pos[0], item.light.pos[1], -item.light.pos[2]);
        item.shift = [dx, dy, -dz];
      }
    },
    /** Lamp `n` with the part it is on: `{ gone }`, `{ pivot, turn }` or null where it was built. */
    pose(n, pose) { if (items[n]) items[n].pose = pose; },
    looseLens(n) { return looseLensOf(items[n]); },
    update(state, clockMs) {
      for (const item of items) {
        const { light, lens, beam } = item;
        const phase = lampPhase(light, state, lampKnock(item), clockMs, false);
        // (One gone with its part keeps how bright it last shone, for the part's own lens: `looseLensOf`.)
        if (!item.pose?.gone) item.lit = phase ? lensStrength(light, phase.level, state, { beacon: item.isBeacon }) : 0;
        if (lens) aimLens(lens, phase?.at, phase?.aim, phase && !state.cockpit ? item.lit : 0);
        if (!beam) continue;
        beam.visible = !!phase && beamShows(light, phase.level, state.night);
        if (!beam.visible) continue;
        beam.position.set(phase.at[0], phase.at[1], -phase.at[2]);
        beam.material.uniforms.intensity.value = BEAM_INTENSITY * phase.level * item.beamStrength;
        beam.quaternion.setFromUnitVectors(BEAM_AXIS, scene.set(phase.aim[0], phase.aim[1], -phase.aim[2]));
      }
    },
  };
}
