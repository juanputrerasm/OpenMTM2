/*
  Wet and dirty trucks ("Wet and dirty trucks" in Options, Display, Effects; game/truck-grime.js), drawn as OpenMetalCrush
  draws them (omc-render world.wgsl `grime_cover`, `grime_shade`): the cover lies as a soft film over the art, whose
  pattern shows through, with no hard-edged blots.

   - On a wheel the tread takes more than the sidewalls (the wheel's own normal along its axle, x) and the faces of the
     blocks more than the grooves (the art's brightness against a small mip of it), so a tire stays rubber.
   - On the body it lies below the tops of the tires (the hubs as drawn plus the tire's radius), splashed less above,
     faces turned down more.
   - A grimed part keeps less of the sky's light where it shades itself (`grimeShade`: faces turned down, a wheel's inner
     side, the body under its mud line), fully under the cover and half on the clean art.
   - Wet, the cover and the tires are darker and shine with "Glossy paint" (render/gloss.js), and the cover dulls the
     paint's shine. The film is at most 0.9 of the body's art and 0.78 of a tire's.

  Every part of a truck takes the same shader, its grime in uniforms: the truck's (colour, wetness, mud line, where the
  truck is) and the part's (how much it is covered, whether it is a wheel). The parts of a truck have materials of their
  own (render/truck-object.js, `mergeModelParts` with `apart`), so one truck's grime is never another's, and the shaders
  built at the start (the headlights' warm-up, weather-scene.js `warmPools`) are no more than without it.
*/
import * as THREE from "three";
import { addShaderHook } from "./shader-hooks.js";

/** What part of a truck a material draws: the body (and what hangs off it), a wheel, or the running gear. */
export const GRIME_PART = Object.freeze({ body: 0, wheel: 1, gear: 2 });

const VERTEX_PARS = /* glsl */ `
uniform vec3 uGrimeCenter;
varying vec3 vGrimeAt;
varying vec3 vGrimeN;
varying vec3 vGrimeWorldN;
varying float vGrimeSide;
`;

/* The point and its normal in the part's own frame (feet), its normal in the world, and which way along its own x the
   truck's middle is: a wheel's inner side. */
const VERTEX = /* glsl */ `
	vGrimeAt = transformed;
	vGrimeN = normal;
	vGrimeWorldN = ( modelMatrix * vec4( normal, 0.0 ) ).xyz;
	vGrimeSide = dot( uGrimeCenter - modelMatrix[ 3 ].xyz, modelMatrix[ 0 ].xyz ) >= 0.0 ? 1.0 : - 1.0;
`;

const PARS = /* glsl */ `
#define TRUCK_GRIME
uniform vec3 uGrimeTone;
uniform float uGrimeCover, uGrimeWet, uGrimeLine, uGrimeWheel;
varying vec3 vGrimeAt;
varying vec3 vGrimeN;
varying vec3 vGrimeWorldN;
varying float vGrimeSide;
// How much of the part the cover takes here, how wet it is, and how much of the sky's light it keeps: read by the light
// (below) and by render/gloss.js.
float grimeFilm = 0.0;
float grimeWet = 0.0;
float grimeShade = 1.0;

// Smooth noise, 0 to 1, over a part's own frame (feet).
float grimeHash( vec3 p ) {
	return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 );
}
float grimeNoise( vec3 p ) {
	vec3 i = floor( p );
	vec3 f = fract( p );
	vec3 u = f * f * ( 3.0 - 2.0 * f );
	float a = mix( mix( grimeHash( i ), grimeHash( i + vec3( 1.0, 0.0, 0.0 ) ), u.x ), mix( grimeHash( i + vec3( 0.0, 1.0, 0.0 ) ), grimeHash( i + vec3( 1.0, 1.0, 0.0 ) ), u.x ), u.y );
	float b = mix( mix( grimeHash( i + vec3( 0.0, 0.0, 1.0 ) ), grimeHash( i + vec3( 1.0, 0.0, 1.0 ) ), u.x ), mix( grimeHash( i + vec3( 0.0, 1.0, 1.0 ) ), grimeHash( i + vec3( 1.0, 1.0, 1.0 ) ), u.x ), u.y );
	return mix( a, b, u.z );
}

// How thick the cover lies at "at" (its own frame, feet), 0 to 1: "amount" of it as a film that thins and thickens
// softly, not in blots. On a wheel "take" says how much this point of the rubber takes; the body below "line", splashed
// less and less above it, faces turned down more.
float grimeCover( vec3 at, float amount, float line, bool wheel, float down, float take ) {
	float n = grimeNoise( at * 1.7 ) * 0.55 + grimeNoise( at * 5.3 + vec3( 7.0 ) ) * 0.3 + grimeNoise( at * 15.0 ) * 0.15;
	float reach = take;
	if ( ! wheel ) {
		reach = 1.0 - smoothstep( line - 0.5, line + 2.5, at.y + ( n - 0.5 ) * 2.0 );
		reach = min( 1.0, reach + down * 0.3 );
	}
	// Thin where the noise is low, never a hard edge; a thick cover closes over the whole of it.
	float a = amount * reach;
	return clamp( a * ( 0.45 + 1.1 * n ) + a * a * 0.4, 0.0, 1.0 );
}

// What a truck's part keeps from the open sky where it shades itself: faces turned down see the ground, a wheel's inner
// side the body and the frame, the body under its mud line the running gear (1 open).
float grimeShadeOf( float down, float inner, float below ) {
	return mix( 1.0, 0.45, down ) * mix( 1.0, 0.55, inner ) * mix( 1.0, 0.6, below );
}
`;

/* The cover over the art in its colour, darker wet; a wet tire darker. `around` is the art's brightness in a small mip. */
const COVER = (around) => /* glsl */ `
{
	const vec3 grimeLuma = vec3( 0.2126, 0.7152, 0.0722 );
	float grimeLum = dot( diffuseColor.rgb, grimeLuma );
	float grimeAround = ${around};
	bool grimeWheel = uGrimeWheel > 0.5;
	float grimeDown = max( - normalize( vGrimeWorldN + vec3( 0.0, 1e-6, 0.0 ) ).y, 0.0 );
	vec3 grimeLn = normalize( vGrimeN + vec3( 0.0, 1e-6, 0.0 ) );
	// The art's brightness against its own blur: the raised faces of a tire's tread are drawn lighter than its grooves,
	// so they take the dirt and the grooves stay rubber.
	float grimeRaised = smoothstep( 0.7, 1.15, grimeLum / max( grimeAround, 0.004 ) );
	float grimeTake = 1.0;
	float grimeInner = 0.0;
	if ( grimeWheel ) {
		// The tread rolls on the ground; the sidewalls (their normals along the axle, x) take much less.
		grimeTake = mix( 1.0, 0.3, smoothstep( 0.4, 0.9, abs( grimeLn.x ) ) ) * mix( 0.3, 1.0, grimeRaised );
		grimeInner = max( grimeLn.x * vGrimeSide, 0.0 );
	}
	float grimeC = grimeCover( vGrimeAt, uGrimeCover, uGrimeLine, grimeWheel, grimeDown, grimeTake );
	// A film over rubber and paint, not paint over them: the art's own pattern shows through, a thick cover the least;
	// darker wet.
	grimeFilm = ( grimeWheel ? 0.78 : 0.9 ) * grimeC;
	grimeWet = uGrimeWet;
	vec3 grimeMuck = pow( uGrimeTone, vec3( 2.2 ) ) * ( 1.0 - 0.45 * grimeWet ) * mix( 1.0, clamp( grimeLum / max( grimeAround, 0.004 ), 0.6, 1.3 ), 0.5 );
	diffuseColor.rgb = mix( diffuseColor.rgb * ( grimeWheel ? 1.0 - 0.35 * grimeWet : 1.0 ), grimeMuck, grimeFilm );
	float grimeBelow = grimeWheel ? 0.0 : 1.0 - smoothstep( uGrimeLine - 1.5, uGrimeLine + 1.0, vGrimeAt.y );
	grimeShade = mix( 1.0, grimeShadeOf( grimeDown, grimeInner, grimeBelow ), 0.5 + 0.5 * grimeFilm );
}
`;

/** The art's brightness in a small mip (its 4th), by how the material reads its texture. */
function aroundOf(fragmentShader) {
  // A stack of textures (render/part-merge.js `readsLayers`), whose material has no `map` of its own.
  if (fragmentShader.includes("vMapLayerUv")) return "dot( textureLod( mapLayers, vMapLayerUv, 4.0 ).rgb, grimeLuma )";
  return "\n#ifdef USE_MAP\n\tdot( textureLod( map, vMapUv, 4.0 ).rgb, grimeLuma )\n#else\n\tgrimeLum\n#endif\n\t";
}

/**
 * Give a truck's parts their grime. `parts` is `{ body, wheels, gear }`, each a list of objects whose meshes draw that
 * part (the body's list takes what hangs off it too: the bars and shocks, and the far truck's one still piece). A
 * material two parts share is dressed for the one dressed first. Returns `{ set, place }`.
 */
export function dressTruckGrime(parts) {
  const truck = {
    uGrimeTone: { value: new THREE.Vector3(0.24, 0.19, 0.14) }, uGrimeWet: { value: 0 }, uGrimeLine: { value: 0 },
    uGrimeCenter: { value: new THREE.Vector3() },
  };
  const covers = { [GRIME_PART.body]: { value: 0 }, [GRIME_PART.wheel]: { value: 0 }, [GRIME_PART.gear]: { value: 0 } };
  const dress = (object, part) => object?.traverse((mesh) => {
    if (!mesh.isMesh) return;
    for (const material of [mesh.material].flat()) {
      if (!(material?.isMeshLambertMaterial || material?.isMeshPhongMaterial || material?.isMeshBasicMaterial) || material.userData.truckGrime !== undefined) continue;
      material.userData.truckGrime = part;
      const own = { uGrimeCover: covers[part], uGrimeWheel: { value: part === GRIME_PART.wheel ? 1 : 0 } };
      addShaderHook(material, "truck-grime", 8, (shader) => {
        Object.assign(shader.uniforms, truck, own);
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
          .replace("#include <project_vertex>", `#include <project_vertex>\n${VERTEX}`);
        // Before the shine mask's (track-scene.js `shineMask`, order 10) takes the chunk's place, and after the texture
        // stack's (order 5) has taken the texture's.
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>\n${PARS}`)
          .replace("#include <specularmap_fragment>", `${COVER(aroundOf(shader.fragmentShader))}\n#include <specularmap_fragment>`);
        // The ambient light only, never the sun's (as three.js applies an occlusion map); a part the scene does not light
        // keeps all of it.
        if (!material.isMeshBasicMaterial) {
          shader.fragmentShader = shader.fragmentShader.replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= grimeShade;\n#include <aomap_fragment>");
        }
      });
    }
  });
  // The wheels and the gear first: the far truck's piece, in the body's list, shares an untextured part's material with
  // the part as drawn near.
  for (const object of parts.wheels ?? []) dress(object, GRIME_PART.wheel);
  for (const object of parts.gear ?? []) dress(object, GRIME_PART.gear);
  for (const object of parts.body ?? []) dress(object, GRIME_PART.body);
  return {
    /**
     * The truck's grime (game/truck-grime.js) as drawn, with `lineFt` the height over its hubs above which the body is
     * splashed less and less (the tops of its tires) and `hubFt` the hubs' height over the body's origin as drawn.
     */
    set(g, lineFt, hubFt) {
      covers[GRIME_PART.body].value = g.body;
      covers[GRIME_PART.wheel].value = g.wheels;
      // The axles and shafts as much as between the wheels and the body.
      covers[GRIME_PART.gear].value = (g.wheels + g.body) * 0.5;
      truck.uGrimeTone.value.set(g.tone[0], g.tone[1], g.tone[2]);
      truck.uGrimeWet.value = g.wet;
      truck.uGrimeLine.value = lineFt + hubFt;
    },
    /** Where the truck's middle is in the world (scene units): which side of a wheel is its inner one. */
    place(x, y, z) { truck.uGrimeCenter.value.set(x, y, z); },
  };
}
