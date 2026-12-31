/*
  Community Patch 4's vegetation (docs/CP4_EXE_ANALYSIS.md 3; docs/VISUALS.md, "Vegetation"): the
  trees and grass of WORLD\<stem>.VEG, built by species in the worker (worker/cp4-world.js
  `buildVegetation`), drawn as instanced models.

  Each species' model, and its far card where it has one, is cut into square chunks of the world
  (game/vegetation.js MODEL_CHUNK_FT for models and grass, half that a side for thick grass, CARD_CHUNK_FT for the
  cards, which reach much further), one InstancedMesh a chunk and model part, as 4x4 Evolution's forest is (render/track-scene.js
  `createForest`): each frame a chunk is moved to the copy of the world nearest the eye, and one
  wholly beyond its band is not drawn. Within a chunk each instance is shown by its own distance
  from the eye, as the engine's rules have it (game/vegetation.js `vegDistances`): a tree's model to
  950 ft and its card from there, or the two crossfading over 900..1000 ft where the species asks
  for it; grass fading out from three quarters of its distance. A fade is drawn as a dither of
  the instance's pixels (no sorting, and it writes depth as a solid does), another each frame where TAA
  gathers them (render/aa.js `ditherFrame`); what fades in with distance takes the pixels what fades out
  leaves, so nothing shows through a tree between its model and its card. An instance wholly out
  of its band has its vertices put outside the picture. A chunk goes to the world's other side, all
  its trees at once, half a world off, which may be within sight: it fades before, and in again there.

  Shadows, where the sun casts them: a species' model casts with its "cast shadow" flag and its
  card with "far shadow" (the flags as Traxx 1.7 writes them; the engine's own shadows are not
  traced). A shadow is cast only where the eye draws the instance, fading with it, and grass's only
  out to GRASS_SHADOW_FT. The cascades keep a copy of what stands still (render/sun-shadows.js), and
  a plant that came into its band or left it had all four copies drawn again, ground and all: on a
  track with a thick .VEG every few frames. Each copy is drawn with the plants the eye can come to
  before it is drawn afresh anyway (`cast`), and only with those whose shadows it can show, so none
  asks for a copy again. Options' "Vegetation shadows" off, none casts (`enableSunShadows`).
*/
import * as THREE from "three";
import { CARD_CHUNK_FT, MODEL_CHUNK_FT, castBand, castsInto, grassChunkFt } from "../game/vegetation.js";
import { blockShift } from "../shared/object-chunks.js";
import { ditherFrame } from "./aa.js";
import { addShaderHook } from "./shader-hooks.js";

const FAR = 1e9;
/** After the ground, as the forest (render/track-scene.js FOREST_ORDER). */
const VEGETATION_ORDER = 0.875;
/** The numbers an instance takes in `place` (worker/cp4-world.js VEG_PLACE_STRIDE). */
const STRIDE = 8;
/** Over how many feet a chunk fades before it goes to the world's other side. */
const WRAP_FADE_FT = 400;

const VERTEX_PARS = /* glsl */ `
uniform vec3 uVegEye;
uniform vec4 uVegBand;
#ifdef VEG_SHADOW
  uniform float uVegAhead;
#else
  // The side of the layer's chunks, and half the world's (0 where nothing goes to its other side), feet.
  uniform vec2 uVegWrap;
#endif
// How much of the instance its band shows, below 0 as it fades in with distance (a far card).
varying float vVegFade;
`;
const VERTEX = /* glsl */ `
  {
    #ifdef USE_INSTANCING
      vec3 vegAt = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
    #else
      vec3 vegAt = ( modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
    #endif
    float vegDist = distance( vegAt, uVegEye );
    // A shadow's copy is kept while the eye goes this much further.
    #ifdef VEG_SHADOW
      vegDist = max( vegDist - uVegAhead, 0.0 );
    #endif
    float vegRise = uVegBand.y > uVegBand.x ? clamp( ( vegDist - uVegBand.x ) / ( uVegBand.y - uVegBand.x ), 0.0, 1.0 ) : step( uVegBand.x, vegDist );
    float vegFall = uVegBand.w > uVegBand.z ? 1.0 - clamp( ( vegDist - uVegBand.z ) / ( uVegBand.w - uVegBand.z ), 0.0, 1.0 ) : 1.0 - step( uVegBand.z, vegDist );
    vVegFade = vegRise * vegFall;
    // Fading before its chunk goes to the world's other side: by the middle of the chunk, as \`blockShift\` moves it.
    #if ! defined( VEG_SHADOW ) && defined( USE_INSTANCING )
      if ( uVegWrap.y > 0.0 ) {
        vec2 vegMiddle = vec2( floor( instanceMatrix[ 3 ].x / uVegWrap.x ) + 0.5, - floor( - instanceMatrix[ 3 ].z / uVegWrap.x ) - 0.5 ) * uVegWrap.x;
        vec2 vegOff = abs( vegMiddle + modelMatrix[ 3 ].xz - uVegEye.xz );
        vVegFade *= clamp( ( uVegWrap.y - max( vegOff.x, vegOff.y ) ) / ${WRAP_FADE_FT.toFixed(1)}, 0.0, 1.0 );
      }
    #endif
    // Wholly out of its band: outside the picture, so none of its triangles is drawn.
    if ( vVegFade <= 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
    if ( vegRise < 1.0 ) vVegFade = - vVegFade;
  }
`;
const FRAGMENT_PARS = /* glsl */ `
#ifndef VEG_SHADOW
  uniform float uVegFrame;
#endif
varying float vVegFade;
`;
// A fade as a dither (interleaved gradient noise): over the picture, or over a shadow map's texels, whose filter smooths it.
const FRAGMENT = /* glsl */ `
  if ( abs( vVegFade ) < 1.0 ) {
    vec2 vegPx = gl_FragCoord.xy;
    #ifndef VEG_SHADOW
      vegPx += 5.588238 * uVegFrame;
    #endif
    float vegNoise = fract( 52.9829189 * fract( dot( vegPx, vec2( 0.06711056, 0.00583715 ) ) ) );
    if ( vVegFade < 0.0 ? - vVegFade < 1.0 - vegNoise : vVegFade <= vegNoise ) discard;
  }
`;

function fadeHook(material, uniforms) {
  return addShaderHook(material, "cp4-veg-fade", 40, (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\n${VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <clipping_planes_fragment>", `${FRAGMENT}\n#include <clipping_planes_fragment>`);
  });
}

/** A model part's material with the band's fade, keeping whatever the library gave it (its own shader hooks among it). */
function fadeMaterial(material, uniforms) {
  const faded = material.clone();
  const hooks = material.userData.shaderHooks;
  if (hooks) faded.userData.shaderHooks = hooks.map((hook) => ({ ...hook }));
  else if (Object.prototype.hasOwnProperty.call(material, "onBeforeCompile")) {
    faded.onBeforeCompile = material.onBeforeCompile;
    faded.customProgramCacheKey = material.customProgramCacheKey;
  }
  return fadeHook(faded, uniforms);
}

/** The part's shadow, with its texture's cut-outs and the same band. */
function fadeDepthMaterial(material, uniforms) {
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: material.map ?? null, alphaTest: material.alphaTest ?? 0 });
  depth.defines = { VEG_SHADOW: "" };
  return fadeHook(depth, uniforms);
}

/**
 * The vegetation of a build (`build.vegetation`) drawn with `library` (render/track-scene.js `createModelLibrary`, which
 * holds the species' models), or null. `grass` false leaves the grass out.
 * @returns {{ group: THREE.Group, update: (camera: THREE.Camera, range?: number, wraps?: boolean) => number[][], cast: (view: object | null) => void, dispose: () => void } | null}
 */
export function createVegetation(library, vegetation, { grass = true, worldFt = 8192 } = {}) {
  // `worldFt`: the world's size, for each chunk's copy nearest the eye (a track format version 6 world may be 16384 ft).
  if (!vegetation?.species?.length) return null;
  const group = new THREE.Group();
  group.name = "vegetation";
  const eye = { value: new THREE.Vector3() }, ahead = { value: 0 };
  const chunks = [], wrapAt = [];
  const materials = [];
  const matrix = new THREE.Matrix4();

  let sight = Infinity;

  const addLayer = (name, band, castShadow, place, chunkFt, grassy = false) => {
    const parts = library.get(name);
    if (!parts || !band) return;
    const bandOf = (b) => ({ value: new THREE.Vector4(...b.map((v) => (Number.isFinite(v) ? v : FAR))) });
    const wrap = { value: new THREE.Vector2(chunkFt, 0) };
    wrapAt.push(wrap);
    const uniforms = { uVegEye: eye, uVegBand: bandOf(band), uVegWrap: wrap, uVegFrame: ditherFrame };
    const shaded = castBand(band, grassy), shadeUniforms = { uVegEye: eye, uVegBand: bandOf(shaded), uVegAhead: ahead };
    // How far the model reaches down and up from its place: with the ground under a chunk, how tall what it casts stands.
    let low = 0, high = 0;
    for (const { geometry } of parts) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      low = Math.min(low, geometry.boundingBox.min.y); high = Math.max(high, geometry.boundingBox.max.y);
    }
    const faded = parts.map(({ material }) => fadeMaterial(material, uniforms));
    const depths = castShadow ? parts.map(({ material }) => fadeDepthMaterial(material, shadeUniforms)) : [];
    materials.push(...faded, ...depths);
    // The instances by chunk (game x and z, the scene's z mirrored).
    const byChunk = new Map();
    for (let i = 0; i + STRIDE <= place.length; i += STRIDE) {
      const cx = Math.floor(place[i] / chunkFt), cz = Math.floor(-place[i + 2] / chunkFt);
      const key = cx * 4096 + cz;
      if (!byChunk.has(key)) byChunk.set(key, { cx, cz, at: [] });
      byChunk.get(key).at.push(i);
    }
    for (const { cx, cz, at } of byChunk.values()) {
      const centre = [(cx + 0.5) * chunkFt, -(cz + 0.5) * chunkFt];
      // The rectangle its instances stand in, which may be much less than the chunk's square.
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const i of at) {
        const s = place[i + 7];
        x0 = Math.min(x0, place[i]); x1 = Math.max(x1, place[i]);
        y0 = Math.min(y0, place[i + 1] + low * s); y1 = Math.max(y1, place[i + 1] + high * s);
        z0 = Math.min(z0, place[i + 2]); z1 = Math.max(z1, place[i + 2]);
      }
      const stands = [(x0 + x1) / 2, (z0 + z1) / 2], half = [(x1 - x0) / 2, (z1 - z0) / 2];
      parts.forEach(({ geometry }, k) => {
        const mesh = new THREE.InstancedMesh(geometry, faded[k], at.length);
        mesh.name = "vegetation";
        mesh.matrixAutoUpdate = false;
        at.forEach((i, n) => {
          const s = place[i + 7];
          matrix.set(
            place[i + 3] * s, 0, place[i + 5] * s, place[i],
            0, s, 0, place[i + 1],
            place[i + 4] * s, 0, place[i + 6] * s, place[i + 2],
            0, 0, 0, 1,
          );
          mesh.setMatrixAt(n, matrix);
        });
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        mesh.computeBoundingSphere();
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        if (castShadow) mesh.customDepthMaterial = depths[k];
        mesh.renderOrder = VEGETATION_ORDER;
        mesh.userData.veg = { centre, stands, half, reach: band[3], edge: Infinity, shown: true, placed: false, casts: { reach: shaded[3], tall: y1 - y0, grass: grassy } };
        group.add(mesh);
        chunks.push(mesh);
      });
    }
  };
  for (const species of vegetation.species) {
    if (species.kind === "grass" && !grass) continue;
    const grassy = species.kind === "grass";
    addLayer(species.model, species.modelBand, species.castShadow, species.place, grassy ? grassChunkFt(species.place, STRIDE) : MODEL_CHUNK_FT, grassy);
    if (species.card) addLayer(species.card, species.cardBand, species.cardShadow, species.place, CARD_CHUNK_FT);
  }
  if (!chunks.length) return null;

  return {
    group,
    /**
     * Once a frame, before the scene is drawn: the eye the bands are measured from, each chunk at the copy of the world
     * nearest it (`wraps`), and left out when wholly beyond its band or beyond `range`. Returns where the casters without
     * an end to their band that went to another copy of the world stand, `[x, y, z, radius]` in scene feet in its first
     * copy (render/track-scene.js `bumpShadowStatic`): a cascade may hold them where they were. The others change copies
     * far out of their band.
     */
    update(camera, range = Infinity, wraps = true) {
      camera.getWorldPosition(eye.value);
      const ex = eye.value.x, ez = eye.value.z;
      const jumped = [];
      sight = range;
      for (const wrap of wrapAt) wrap.value.y = wraps ? worldFt / 2 : 0;
      for (const mesh of chunks) {
        const veg = mesh.userData.veg, { stands: [x, z], half: [hx, hz] } = veg;
        const [dx, dz] = wraps ? blockShift(veg.centre[0], veg.centre[1], ex, ez, worldFt) : [0, 0];
        if (mesh.position.x !== dx || mesh.position.z !== dz) {
          mesh.position.set(dx, 0, dz);
          mesh.updateMatrix();
          if (veg.placed && mesh.castShadow && veg.casts.reach === Infinity) {
            const { center, radius } = mesh.boundingSphere;
            jumped.push([center.x, center.y, center.z, radius]);
          }
        }
        veg.placed = true;
        veg.edge = Math.hypot(Math.max(0, Math.abs(x + dx - ex) - hx), Math.max(0, Math.abs(z + dz - ez) - hz));
        mesh.visible = veg.shown = veg.edge <= veg.reach && veg.edge <= range;
      }
      return jumped;
    },
    /**
     * As a cascade's kept copy is drawn (render/sun-shadows.js `_drawCascade`): the chunks that cast into it shown, by
     * game/vegetation.js `castsInto` with its `view`, and with null as the eye sees them again.
     */
    cast(view) {
      ahead.value = view?.margin ?? 0;
      for (const mesh of chunks) {
        const veg = mesh.userData.veg;
        mesh.visible = view ? mesh.castShadow && veg.edge <= sight + view.margin && castsInto(veg.casts, veg.edge, view) : veg.shown;
      }
    },
    dispose() { for (const m of materials) m.dispose(); },
  };
}
