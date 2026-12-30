/*
  Realistic car crushing on the screen (Options; game/car-crush.js the shapes, game/crush-effects.js what flies off).
  `splitCrushCars` gives each top-crush car of a build a finely split copy of its two models before the world is made;
  `createCrushedCarScene` moves their vertices and draws the bits, the dust and the steam.
*/
import * as THREE from "three";
import { refineCar } from "../game/car-crush.js";
import { MODEL_CRUSH } from "../game/model-crush.js";
import { createCrushedCars, paintColour, puffLook, CRUSH_EFFECTS } from "../game/crush-effects.js";
import { softPuffTexture } from "./extensions/combat-scene.js";

/**
 * The track's build with every top-crush car drawn from models of its own, and those cars (`createCrushedCars`'s); the
 * build itself, and none, on a track without one. A model with community materials is taken as any other. The vehicles
 * that crush by their model's record (`crushRecord`, game/model-crush.js) always are; the SIT's top-crush cars, and what
 * flies off either, with `realistic` (Options, "Realistic car crushing").
 */
export function splitCrushCars(build, realistic = true) {
  const groups = new Map(), records = [];
  for (const object of build.objects ?? []) {
    if (object.crushRecord !== undefined && !object.billboard && build.models[object.model]?.meshes?.length) records.push(object);
    const group = object.crushCar ?? object.crushBody;
    if (!realistic || group === undefined || object.billboard || !build.models[object.model]?.meshes?.length) continue;
    if (!groups.has(group)) groups.set(group, {});
    groups.get(group)[object.crushCar !== undefined ? "cab" : "body"] = object;
  }
  if (!groups.size && !records.length) return { build, cars: [] };
  const models = { ...build.models }, replaced = new Map(), cars = [];
  for (const [group, { body = null, cab = null }] of groups) {
    const made = [body, cab].filter(Boolean), split = refineCar(made.map((o) => build.models[o.model].meshes), groups.size + records.length);
    const meshes = new Map(made.map((o, k) => [o, split[k]]));
    for (const object of made) {
      const source = build.models[object.model], name = `${object.model}#${object === cab ? "cab" : "body"}${group}`;
      models[name] = { ...source, name, keyframes: undefined, dentedFrom: source.meshes, meshes: source.meshes.map((mesh, i) => ({ ...mesh, ...meshes.get(object)[i], shade: undefined })) };
      const { crushCar, crushMost, crushBody, forest, ...rest } = object;
      replaced.set(object, { ...rest, model: name, dented: true });
    }
    const base = (body ?? cab).matrix, m = cab?.matrix ?? base, d = [m[12] - base[12], m[13] - base[13], m[14] - base[14]];
    const painted = build.models[(cab ?? body).model].meshes.find((mesh) => build.modelTextures[mesh.textureName]);
    cars.push({
      crushCar: group, matrix: base, colour: paintColour(build.modelTextures[painted?.textureName]),
      body: body && models[replaced.get(body).model].meshes, cab: cab && models[replaced.get(cab).model].meshes,
      cabOffset: [0, 4, 8].map((c) => base[c] * d[0] + base[c + 1] * d[1] + base[c + 2] * d[2]),
    });
  }
  // Vehicles of one model are split once; each has vertices of its own to move.
  const splits = new Map();
  for (const object of records) {
    const source = build.models[object.model];
    if (!splits.has(object.model)) splits.set(object.model, refineCar([source.meshes], groups.size + records.length, MODEL_CRUSH)[0]);
    const name = `${object.model}#record${object.crushRecord}`;
    const meshes = splits.get(object.model).map((split, i) => ({ ...source.meshes[i], ...split, positions: split.positions.slice(), normals: split.normals.slice(), shade: undefined }));
    models[name] = { ...source, name, dentedFrom: source.meshes, meshes };
    const { crushRecord, forest, ...rest } = object;
    replaced.set(object, { ...rest, model: name, dented: true });
    const painted = source.meshes.find((mesh) => build.modelTextures[mesh.textureName]);
    cars.push({ crushCar: crushRecord, record: true, bare: !realistic, matrix: object.matrix, colour: paintColour(build.modelTextures[painted?.textureName]), body: meshes, cab: null, cabOffset: [0, 0, 0] });
  }
  return { build: { ...build, models, objects: build.objects.map((o) => replaced.get(o) ?? o) }, cars };
}

/** The cars of `world` (`world.userData.crushCars`, made by `createTrackWorld`), or null without any. */
export function createCrushedCarScene(scene, world, { worldFt = 8192 } = {}) {
  const cars = world.userData.crushCars ?? [];
  if (!cars.length) return null;
  const crushed = createCrushedCars(cars, { worldFt });
  // Every geometry drawn from a car's arrays, by the array (the world's copies share them).
  const geometries = new Map();
  world.traverse((o) => {
    const attribute = o.geometry?.attributes?.position;
    if (!attribute || !o.userData.dented) return;
    if (!geometries.has(attribute.array)) geometries.set(attribute.array, new Set());
    geometries.get(attribute.array).add(o.geometry);
  });
  const root = new THREE.Group();
  root.name = "crushedCars";
  scene.add(root);
  const texture = softPuffTexture();
  const shardGeometry = new THREE.PlaneGeometry(1, 1), shardMaterial = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const shardMesh = new THREE.InstancedMesh(shardGeometry, shardMaterial, CRUSH_EFFECTS.mostShards);
  shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shardMesh.frustumCulled = false;
  shardMesh.count = 0;
  root.add(shardMesh);
  // One sprite a puff, by the puffs' order: made as they are first needed.
  const sprites = [], dummy = new THREE.Object3D(), glass = new THREE.Color(0xbfd8e8), paints = new Map(), grey = new THREE.Color();
  const paintOf = (rgb) => {
    if (!paints.has(rgb)) paints.set(rgb, new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace));
    return paints.get(rgb);
  };
  return {
    /** Whether a car wants the trucks' hull points too (`trucks[].points`). */
    points: cars.some((car) => car.record),
    /** One frame: `createCrushedCars`'s, with `light` how bright the day is (0 to 1). Returns its sparks and sounds. */
    frame(frame, light = 1) {
      const out = crushed.frame(frame);
      for (const car of out.changed) for (const { positions } of [...(car.body ?? []), ...(car.cab ?? [])]) for (const geometry of geometries.get(positions) ?? []) {
        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.normal.needsUpdate = true;
      }
      crushed.shards.forEach((s, n) => {
        const fade = Math.max(0, Math.min(1, s.life));
        dummy.position.set(s.pos[0], s.pos[1], -s.pos[2]);
        dummy.rotation.set(s.angle[0], s.angle[1], s.angle[2]);
        dummy.scale.set(s.size[0] * fade, s.size[1] * fade, 1);
        dummy.updateMatrix();
        shardMesh.setMatrixAt(n, dummy.matrix);
        shardMesh.setColorAt(n, s.kind === "glass" ? glass : s.kind === "metal" ? grey.setRGB(s.shade, s.shade, s.shade * 1.05) : paintOf(s.colour));
      });
      shardMesh.count = crushed.shards.length;
      if (shardMesh.count) { shardMesh.instanceMatrix.needsUpdate = true; if (shardMesh.instanceColor) shardMesh.instanceColor.needsUpdate = true; }
      crushed.puffs.forEach((p, n) => {
        if (!sprites[n]) { sprites[n] = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })); root.add(sprites[n]); }
        const sprite = sprites[n], { size, opacity } = puffLook(p);
        sprite.visible = true;
        sprite.material.color.set(p.colour).multiplyScalar(Math.max(0.08, Math.min(1, light)));
        sprite.material.opacity = opacity;
        sprite.position.set(p.pos[0], p.pos[1], -p.pos[2]);
        sprite.scale.set(size, size, 1);
      });
      for (let n = crushed.puffs.length; n < sprites.length; n++) sprites[n].visible = false;
      return out;
    },
    /** The cars whole again, but for the crush the next frame gives. */
    reset() { crushed.reset(); },
    dispose() {
      scene.remove(root);
      shardGeometry.dispose(); shardMaterial.dispose(); shardMesh.dispose();
      for (const s of sprites) s.material.dispose();
      texture.dispose();
    },
  };
}
