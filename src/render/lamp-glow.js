/*
  A truck lamp's lens (docs/VISUALS.md, "Lamps"; OpenMetalCrush's glow.rs `append_vehicle_lens` and glow.wgsl): one glow a
  lamp, turned to whoever looks. All of it is worked out where it is drawn, from that picture's own camera, so the main
  view, a mirror, the water and each eye of a headset have their own: a lamp can face the mirror and not the driver.

  Its place is the lamp's on the body, and how much of it is seen goes by the lamp's aim. A lamp with a bitmap of its own
  shows it, rolled with the truck (the body's up axis as the picture has it), mirrored on the body's right and narrower as
  it turns away. The game's stock flares carry no outline of a lamp, so those lamps, and any without art, are a soft round
  glow in the lamp's colour. A beacon is a hot spot that moves over its dome with its reflector, brightest as it sweeps past
  the eye. Each stands a little toward the eye, clear of its panel, and is drawn smaller by as much, so it looks no larger.
*/
import * as THREE from "three";
import { BEACON_HALF_ANGLE } from "../game/truck-lights.js";
import { VEIL_GLSL, lightsDimInFog, veilUniforms } from "./atmosphere.js";

const VERTEX = /* glsl */ `
  // the lamp's aim, the body's axes in the scene
  uniform vec3 aim;
  // how bright it is lit, and -1 for a lamp on the body's right, whose art is mirrored
  uniform float strength, side;
  varying vec2 vUv;
  flat varying float vGlow, vSeen;
  ${VEIL_GLSL}
  void main() {
    vUv = uv;
    vGlow = vSeen = 0.0;
    // Nothing to draw: the whole quad at one point off the picture.
    gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
    // The mesh stands at the lamp, as large as its radius (\`aimLens\`), under the truck's own matrix.
    vec3 world = modelMatrix[ 3 ].xyz, toEye = cameraPosition - world;
    float radius = length( modelMatrix[ 0 ].xyz ), distance_ = length( toEye );
    if ( distance_ <= 1e-5 || strength <= 0.0 || radius <= 0.0 ) return;
    vec3 toward = toEye / distance_;
    mat3 body = mat3( modelMatrix[ 0 ].xyz / radius, modelMatrix[ 1 ].xyz / radius, modelMatrix[ 2 ].xyz / radius );
    vec3 right = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
    vec3 up = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
    vec3 sweep = vec3( 0.0 );
    float glow, size, clearance;
    #ifdef LENS_BEACON
      glow = strength;
      size = 1.25;
      clearance = 0.5;
      #ifdef LENS_TURNS
        // As the light it throws sweeps (render/lamp-light.js): by the way round the body alone, not how high the eye is.
        vec2 local = ( transpose( body ) * toward ).xz;
        float both = length( aim.xz ) * length( local );
        glow *= smoothstep( ${Math.cos(BEACON_HALF_ANGLE).toFixed(8)}, 1.0, both > 1e-6 ? dot( aim.xz, local ) / both : 0.0 );
        vec3 flatAim = vec3( aim.x, 0.0, aim.z );
        vec3 axis = length( flatAim ) > 1e-6 ? body * normalize( flatAim ) : vec3( 0.0 );
        // Kept within a quarter of the lamp's radius of its middle.
        sweep = ( axis - toward * dot( axis, toward ) ) * 0.25;
      #endif
    #else
      float facing = dot( normalize( body * aim ), toward );
      if ( facing <= 0.0 ) return;
      clearance = 0.18;
      #ifdef LENS_ART
        glow = strength * facing;
        size = 1.0;
        vec2 roll = vec2( dot( body[ 1 ], right ), dot( body[ 1 ], up ) );
        float upright = length( roll );
        roll = upright > 1e-6 ? roll / upright : vec2( 0.0, 1.0 );
        vec3 across = right * roll.y - up * roll.x;
        up = right * roll.x + up * roll.y;
        right = across * ( side * ( 0.5 + 0.5 * facing ) );
      #else
        glow = strength * 0.78 * sqrt( facing );
        size = 1.05;
      #endif
    #endif
    if ( glow <= 0.0 ) return;
    float pull = min( radius * clearance, distance_ * 0.25 );
    float across_ = radius * ( 1.0 - pull / distance_ );
    vec3 centre = world + toward * pull + sweep * across_;
    vGlow = glow;
    vSeen = 1.0 - mtmFogVeil( ( viewMatrix * vec4( centre, 1.0 ) ).xyz ).a;
    vec2 corner = position.xy * 2.0 * across_ * size;
    gl_Position = projectionMatrix * viewMatrix * vec4( centre + right * corner.x + up * corner.y, 1.0 );
  }
`;
const FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 tint;
  varying vec2 vUv;
  flat varying float vGlow, vSeen;
  void main() {
    float r = length( vUv - 0.5 ) * 2.0;
    #ifdef LENS_ART
      vec4 art = texture2D( map, vUv );
      // Its last texels fade, where the game's art ends in a hard square.
      vec2 edge = abs( 2.0 * vUv - 1.0 );
      float alpha = art.a * ( 1.0 - smoothstep( 0.8, 1.0, max( edge.x, edge.y ) ) );
      #ifdef LENS_RICH
        // In the lamp's own colour, by its art's light and shade; a lamp of none keeps its art's.
        vec3 lit = all( equal( tint, vec3( 1.0 ) ) ) ? art.rgb : tint * max( art.r, max( art.g, art.b ) );
        gl_FragColor = vec4( lit * vGlow, alpha );
      #else
        gl_FragColor = vec4( art.rgb, alpha * vGlow );
      #endif
    #elif defined( LENS_BEACON )
      float v = min( 1.0, exp( - r * r / 0.065 ) + 0.22 * pow( max( 1.0 - r, 0.0 ), 2.6 ) ) * ( 1.0 - smoothstep( 0.8, 1.0, r ) );
      // The middle of a strong flash goes toward white.
      float white = 0.16 * exp( - r * r / 0.012 ) * smoothstep( 1.0, 5.0, vGlow );
      gl_FragColor = vec4( mix( tint, vec3( 1.0 ), white ) * ( v * vGlow ), 1.0 );
    #else
      // A small hot middle in a wide soft glow.
      float v = min( 1.0, exp( - ( r / 0.17 ) * ( r / 0.17 ) ) + 0.3 * pow( max( 0.0, 1.0 - r ), 2.5 ) );
      gl_FragColor = vec4( tint * ( v * vGlow ), 1.0 );
    #endif
    #include <colorspace_fragment>
    gl_FragColor.rgb *= vSeen;
  }
`;

let quad = null;
/** The unit quad every lens is drawn from, its bitmap's first row at the top; bounded for wherever about the lamp it is put. */
function lensQuad() {
  if (quad) return quad;
  quad = new THREE.PlaneGeometry(1, 1);
  const uv = quad.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.6);
  return quad;
}

/**
 * A lens, unlit until `aimLens`. `map` its own bitmap or null (`dedicatedLampArt`), `tint` its colour (linear), `mirror` a
 * lamp on the body's right, `beacon` null or whether the beacon turns, `rich` "Truck lamps", whose lenses glow past white.
 */
export function lampLens({ radius, map = null, tint = [1, 1, 1], mirror = false, beacon = null, rich = false }) {
  const defines = beacon !== null ? { LENS_BEACON: "", ...(beacon ? { LENS_TURNS: "" } : {}) } : map ? { LENS_ART: "", ...(rich ? { LENS_RICH: "" } : {}) } : {};
  const lens = new THREE.Mesh(lensQuad(), new THREE.ShaderMaterial({
    defines,
    uniforms: {
      ...veilUniforms(), map: { value: beacon === null ? map : null }, tint: { value: new THREE.Color(tint[0], tint[1], tint[2]) },
      aim: { value: new THREE.Vector3(0, 0, -1) }, strength: { value: 0 }, side: { value: mirror ? -1 : 1 },
    },
    vertexShader: VERTEX, fragmentShader: FRAGMENT,
    // The base look's shows through the fog unless such light is dimmed in it (render/atmosphere.js `setLightsInFog`).
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: rich || lightsDimInFog(),
  }));
  lens.scale.setScalar(radius);
  lens.renderOrder = 2;
  lens.visible = false;
  // The most its light is taken as: a beacon's is its own (`lensStrength`).
  lens.userData.most = beacon !== null ? Infinity : rich ? 3.5 : 1;
  return lens;
}

/** Put a lens at `at`, aimed along `aim` (the body's game axes, feet), lit `strength`: 0 puts it out. */
export function aimLens(lens, at, aim, strength) {
  lens.visible = strength > 0;
  if (!lens.visible) return;
  const { uniforms } = lens.material;
  lens.position.set(at[0], at[1], -at[2]);
  uniforms.aim.value.set(aim[0], aim[1], -aim[2]);
  uniforms.strength.value = Math.min(strength, lens.userData.most);
}
