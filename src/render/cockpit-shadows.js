/*
  The 3D cockpit's sun shadows (Community Patch 4 beta 0.55 hotfix 3's cockpit shadows, CP4_EXE_ANALYSIS.md 25.4;
  OpenMetalCrush shadows.rs `cab_fit`, view.wgsl `cab_sun`).

  The cab has a shadow map of its own, a square round the whole cab as the sun sees it, since the finest of the track's
  is feet to a texel. Its solid parts are drawn into it every frame, from both sides: the roof's face looks down, away
  from the sun. The cab's faces then take the darker of the track's shadow and the cab's own. Faces lit by themselves
  (the gauges with the headlights on) take neither.
*/
import * as THREE from "three";
import { addShaderHook } from "./shader-hooks.js";

const MAP_SIZE = 2048;
/** How far off its face a point is read, and how much nearer the sun, in the map's texels: over the reach of the nine reads round it. */
const NORMAL_TEXELS = 3, DEPTH_TEXELS = 2;

const _toUnit = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const _centre = new THREE.Vector3(), _scale = new THREE.Vector3();

/** Points `camera` (orthographic) at the sphere of `radius` round `centre` from along `toSun` (unit), and returns the map's matrix, world to 0..1, in `out`. */
export function fitCabLight(camera, toSun, centre, radius, out = new THREE.Matrix4()) {
  camera.left = camera.bottom = -radius;
  camera.right = camera.top = radius;
  camera.near = radius;
  camera.far = 3 * radius;
  camera.updateProjectionMatrix();
  camera.position.copy(centre).addScaledVector(toSun, 2 * radius);
  camera.lookAt(centre);
  camera.updateMatrixWorld(true);
  return out.multiplyMatrices(_toUnit, camera.projectionMatrix).multiply(camera.matrixWorldInverse);
}

/**
 * How much of its strength and of its colour the sky's and the ground's light ("Natural light") keeps inside the cab
 * (OpenMetalCrush light.wgsl `cab_tint`): a cab has a roof, which hides about half of the sky, and what comes in has been
 * round its metal and padding. With all of the open sky's light the black padding and the wheel stood out pale and
 * blue-gray wherever the sun did not reach.
 */
const CAB_SKY_SHARE = 0.5;
const CAB_SKY_TINT = 0.15;
const tinted = (light) => `${light} = ${CAB_SKY_SHARE} * mix( vec3( dot( ${light}, vec3( 0.2126, 0.7152, 0.0722 ) ) ), ${light}, ${CAB_SKY_TINT} );`;

/** The material's shader reads the cab's map (`uniforms`) and takes what the sun gives it down by it. */
function shadeByCab(material, uniforms) {
  addShaderHook(material, "cockpit-shadows", 6, (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `uniform mat4 cabShadowMatrix;\nuniform vec2 cabShadowBias;\nvarying vec3 vCabShadow;\n${shader.vertexShader}`
      .replace("#include <project_vertex>", `#include <project_vertex>
      {
        // Off the face on the driver's side of it, whichever way its normal points.
        vec3 cabAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        vec3 cabOff = normalize( mat3( modelMatrix ) * objectNormal );
        if ( dot( cabOff, cameraPosition - cabAt ) < 0.0 ) cabOff = - cabOff;
        vCabShadow = ( cabShadowMatrix * vec4( cabAt + cabOff * cabShadowBias.x, 1.0 ) ).xyz;
      }`);
    shader.fragmentShader = `uniform highp sampler2DShadow cabShadowMap;\nuniform vec2 cabShadowBias;\nuniform float cabShadowStrength;\nvarying vec3 vCabShadow;\n${shader.fragmentShader}`
      .replace("#include <lights_fragment_end>", `#if NUM_HEMI_LIGHTS > 0
        #ifdef RE_IndirectDiffuse
          ${tinted("irradiance")}
        #endif
        #ifdef RE_IndirectSpecular
          ${tinted("iblIrradiance")}
          ${tinted("radiance")}
          ${tinted("clearcoatRadiance")}
        #endif
      #endif
      #include <lights_fragment_end>
      if ( cabShadowStrength > 0.0 && all( greaterThanEqual( vCabShadow, vec3( 0.0 ) ) ) && all( lessThanEqual( vCabShadow, vec3( 1.0 ) ) ) ) {
        float cabSun = 0.0;
        for ( int i = - 1; i <= 1; i ++ ) for ( int j = - 1; j <= 1; j ++ )
          cabSun += texture( cabShadowMap, vec3( vCabShadow.xy + vec2( float( i ), float( j ) ) * ${(1.5 / MAP_SIZE).toFixed(8)}, vCabShadow.z - cabShadowBias.y ) );
        cabSun = mix( 1.0, cabSun / 9.0, cabShadowStrength );
        reflectedLight.directDiffuse *= cabSun;
        reflectedLight.directSpecular *= cabSun;
      }`);
  });
}

/** A depth texture the graphics card compares as it reads it, `side` texels square. */
function depthMap(side) {
  const depth = new THREE.DepthTexture(side, side, THREE.UnsignedIntType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  return depth;
}

const takesSun = (m) => !!(m?.isMeshLambertMaterial || m?.isMeshPhongMaterial || m?.isMeshStandardMaterial || m?.isMeshToonMaterial);

/**
 * The shadows of the cockpit under `root` (render/cockpit3d.js), its cab the group `cab`, both not yet placed. Make it
 * before the materials are first drawn. `draw` once a frame before the scene, the cockpit placed.
 */
export function createCockpitShadows(root, cab) {
  const bounds = new THREE.Box3().setFromObject(cab);
  if (bounds.isEmpty()) return null;
  const middle = bounds.getCenter(new THREE.Vector3()), reach = bounds.getSize(new THREE.Vector3()).length() / 2;
  // A texel stands in until the map is first drawn: with nothing bound to a shadow sampler WebGL refuses the whole draw.
  const empty = depthMap(1);
  empty.needsUpdate = true;
  const uniforms = {
    cabShadowMap: { value: empty }, cabShadowMatrix: { value: new THREE.Matrix4() }, cabShadowBias: { value: new THREE.Vector2() }, cabShadowStrength: { value: 0 },
  };
  const light = new THREE.OrthographicCamera();
  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = false;
  const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  const own = [], casts = [], receivers = [], shaded = new Set();
  root.traverse((o) => {
    if (!o.isMesh || !takesSun(o.material)) return;
    receivers.push(o);
    if (!shaded.has(o.material)) { shaded.add(o.material); shadeByCab(o.material, uniforms); }
    if (o.material.transparent) return;
    let material = solid;
    if (o.material.alphaTest > 0 && o.material.map) {
      material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, map: o.material.map, alphaTest: o.material.alphaTest });
      own.push(material);
    }
    const mesh = new THREE.Mesh(o.geometry, material);
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    casts.push({ mesh, from: o });
  });
  let target = null;
  const off = () => {
    if (!uniforms.cabShadowStrength.value) return;
    uniforms.cabShadowStrength.value = 0;
    for (const o of receivers) o.receiveShadow = false;
  };
  return {
    /** `toSun` the way to the sun (unit, scene), `strength` how dark its shadows are, 0 for none. */
    draw(renderer, toSun, strength) {
      if (!(strength > 0) || !(toSun.y > 0) || !root.visible) { off(); return; }
      if (!target) {
        const depth = depthMap(MAP_SIZE);
        target = new THREE.WebGLRenderTarget(MAP_SIZE, MAP_SIZE, { format: THREE.RedFormat, generateMipmaps: false, depthTexture: depth });
        uniforms.cabShadowMap.value = depth;
      }
      root.updateMatrixWorld(true);
      for (const { mesh, from } of casts) mesh.matrixWorld.copy(from.matrixWorld);
      const radius = reach * _scale.setFromMatrixScale(root.matrixWorld).x, texel = 2 * radius / MAP_SIZE;
      fitCabLight(light, toSun, _centre.copy(middle).applyMatrix4(root.matrixWorld), radius, uniforms.cabShadowMatrix.value);
      uniforms.cabShadowBias.value.set(texel * NORMAL_TEXELS, texel * DEPTH_TEXELS / (2 * radius));
      if (!uniforms.cabShadowStrength.value) for (const o of receivers) o.receiveShadow = true;
      uniforms.cabShadowStrength.value = strength;
      const previous = renderer.getRenderTarget(), autoClear = renderer.autoClear;
      try {
        renderer.autoClear = true;
        renderer.setRenderTarget(target);
        renderer.render(scene, light);
      } finally {
        renderer.setRenderTarget(previous);
        renderer.autoClear = autoClear;
      }
    },
    dispose() {
      solid.dispose();
      empty.dispose();
      for (const m of own) m.dispose();
      target?.depthTexture?.dispose();
      target?.dispose();
    },
  };
}
