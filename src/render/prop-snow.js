/*
  Snow on the track's objects (docs/VISUALS.md, "Snow on props"), with "Snow cover": the placed ones, the ones that
  animate and the ones the trucks have knocked away. Their own materials are given a few more lines of shader, so they
  keep their textures, their light and their shadows; the snow is laid under the light, on the faces turned up.

  Which objects have it is said by their geometry, not their material, since materials are shared: `snowOpen` is how open
  to the sky each vertex is (game/prop-snow.js `openToSky`), and a mesh without it reads 0, no snow. `snowPlace` is the
  placement's: how much less than the most it holds, and when it was last moved (0: never).
  Left out: what turns to the camera, plants and trees with their own fades, what gives off light of its own.
*/
import * as THREE from "three";
import { PROP_SNOW, openToSky, propSnowKept } from "../game/prop-snow.js";
import { addShaderHook } from "./shader-hooks.js";

const glsl = (n) => n.toFixed(5);
const VERTEX_PARS = /* glsl */ `
attribute float snowOpen;
attribute vec2 snowPlace;
uniform float uPropSnowClock;
varying vec4 vPropSnow;
`;
/* Where the point is on its model, so the snow stays with a prop that moves; and how much of the most it holds. */
const VERTEX = /* glsl */ `
  vPropSnow = vec4( transformed, snowOpen * ( 1.0 - snowPlace.x )
    * ( snowPlace.y > 0.0 ? clamp( ( uPropSnowClock - snowPlace.y ) / ${glsl(PROP_SNOW.refill)}, 0.0, 1.0 ) : 1.0 ) );
`;
const FRAGMENT_PARS = /* glsl */ `
uniform vec4 uGfx;
varying vec4 vPropSnow;
float propSnowHash( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
float propSnowNoise( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  vec2 o = vec2( 0.0, 1.0 );
  return mix( mix( mix( propSnowHash( i ), propSnowHash( i + o.yxx ), f.x ), mix( propSnowHash( i + o.xyx ), propSnowHash( i + o.yyx ), f.x ), f.y ),
    mix( mix( propSnowHash( i + o.xxy ), propSnowHash( i + o.yxy ), f.x ), mix( propSnowHash( i + o.xyy ), propSnowHash( i + o.yyy ), f.x ), f.y ), f.z );
}
`;
/* `normal` is the face's as it is seen, turned to the eye: a sheet seen from below has its underside judged. */
const LAY = /* glsl */ `
  if ( uGfx.z > 0.0 && vPropSnow.w > 0.0 ) {
    float propUp = smoothstep( ${glsl(PROP_SNOW.upFrom)}, ${glsl(PROP_SNOW.upFull)}, normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz ).y );
    if ( propUp > 0.0 ) {
      // Thin snow lies in patches, by a noise of the prop's own, and is greyer: what is under it shows through without its colour.
      float propGrain = propSnowNoise( vPropSnow.xyz * 0.6 ) * 0.6 + propSnowNoise( vPropSnow.xyz * 3.0 ) * 0.4;
      float propDeep = smoothstep( 0.5 * propGrain, 0.5 * propGrain + 0.4, propUp * min( 1.0, uGfx.z * 1.6 ) );
      float propCover = ${glsl(PROP_SNOW.most)} * vPropSnow.w * propDeep * diffuseColor.a;
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), min( 1.0, propCover * 1.5 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.74, 0.78, 0.85 ), vec3( 0.9, 0.93, 0.97 ), propDeep ), propCover );
      specularStrength *= 1.0 - propCover;
    }
  }
`;

/** Whether snow lies on a part of this material: one the scene lights, that gives off no light of its own. */
const holds = (m) => !!(m?.isMeshLambertMaterial || m?.isMeshPhongMaterial) && !m.emissiveMap && !(m.emissive?.getHex() && m.emissiveIntensity > 0);

/** The same geometry with attributes of its own beside the shared ones. */
function beside(geometry, attributes) {
  const own = new THREE.BufferGeometry();
  own.index = geometry.index;
  Object.assign(own.attributes, geometry.attributes, attributes);
  Object.assign(own.morphAttributes, geometry.morphAttributes);
  own.morphTargetsRelative = geometry.morphTargetsRelative;
  own.groups = geometry.groups;
  own.drawRange = geometry.drawRange;
  own.boundingBox = geometry.boundingBox;
  own.boundingSphere = geometry.boundingSphere;
  return own;
}

const corner = new THREE.Vector3(), placed = new THREE.Matrix4();
/** The highest point of a box (`THREE.Box3`) placed by a column-major matrix, scene feet. */
function topOf(box, matrix) {
  placed.fromArray(matrix);
  let top = -Infinity;
  for (let k = 0; k < 8; k++) top = Math.max(top, corner.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).applyMatrix4(placed).y);
  return top;
}

/**
 * Give the track's objects their snow. `world` is the track (render/track-scene.js), `gfx` the ground's own weather
 * (render/ground-surface.js `uGfx`), `cover` the cover map and `courseShareAt(x, z)` how thin the course keeps the snow,
 * where the track was built in Snow. What it returns is also the world's `userData.propSnow`, for what knocks a prop away.
 */
export function createPropSnow({ world, gfx, cover = null, courseShareAt = null }) {
  const uniforms = { uGfx: gfx, uPropSnowClock: { value: 1 } };
  const dressed = new Set();
  const dress = (material) => {
    if (dressed.has(material)) return;
    dressed.add(material);
    addShaderHook(material, "prop-snow", 40, (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
        .replace("#include <project_vertex>", `#include <project_vertex>\n${VERTEX}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${LAY}`);
    });
  };
  /** A model's geometries told how open each vertex is under its own roof. */
  const open = (geometries) => {
    const fresh = [...new Set(geometries)];
    if (fresh.every((g) => g.attributes.snowOpen)) return;
    // What animates has no one shape to judge.
    const still = fresh.every((g) => !g.morphAttributes.position);
    const shares = still ? openToSky(fresh.map((g) => ({ positions: g.attributes.position.array, indices: g.index?.array ?? null }))) : null;
    fresh.forEach((g, i) => { g.setAttribute("snowOpen", new THREE.BufferAttribute(shares?.[i] ?? new Float32Array(g.attributes.position.count).fill(1), 1)); });
  };

  const models = new Map();
  for (const master of world.getObjectByName("objects")?.userData.masters ?? []) {
    if (master.userData.facing) continue;
    if (!models.has(master.name)) models.set(master.name, []);
    models.get(master.name).push(master);
  }
  for (const masters of models.values()) {
    open(masters.map((mesh) => mesh.geometry));
    const box = new THREE.Box3();
    for (const { geometry } of masters) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      box.union(geometry.boundingBox);
    }
    const { places } = masters[0].userData, less = new Float32Array(places.length * 2);
    places.forEach((matrix, i) => {
      const x = matrix[12], z = -matrix[14];
      less[i * 2] = 1 - propSnowKept(cover, x, z, topOf(box, matrix), courseShareAt?.(x, z) ?? 1);
    });
    const snowPlace = new THREE.InstancedBufferAttribute(less, 2);
    for (const mesh of masters) {
      if (!holds(mesh.material)) continue;
      dress(mesh.material);
      mesh.geometry = beside(mesh.geometry, { snowPlace });
      for (const twin of mesh.userData.twins ?? []) twin.geometry = mesh.geometry;
    }
  }
  world.traverse((object) => {
    if (object.name !== "placedObject" || object.userData.billboard) return;
    const parts = object.children.filter((mesh) => mesh.isMesh);
    open(parts.map((mesh) => mesh.geometry));
    for (const mesh of parts) if (holds(mesh.material)) dress(mesh.material);
  });

  const props = {
    /** A knocked prop is drawn by itself from now on (track-scene.js `loosen`): `mesh`, that was instance `slot` of its geometry. */
    loosen(mesh, slot) {
      const { snowPlace } = mesh.geometry.attributes;
      if (snowPlace) mesh.geometry = beside(mesh.geometry, { snowPlace: new THREE.InstancedBufferAttribute(new Float32Array([snowPlace.getX(slot), uniforms.uPropSnowClock.value]), 2) });
    },
    /** It moved: what lay on it has fallen off, and settles again (`PROP_SNOW.refill`). */
    moved(group) {
      for (const { geometry } of group.children) {
        const at = geometry?.attributes.snowPlace;
        if (!at) continue;
        at.setY(0, uniforms.uPropSnowClock.value);
        at.needsUpdate = true;
      }
    },
    update(dt) { uniforms.uPropSnowClock.value += dt; },
  };
  world.userData.propSnow = props;
  return props;
}
