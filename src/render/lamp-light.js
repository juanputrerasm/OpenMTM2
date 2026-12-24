/*
  How the lamps' light falls on what is in the scene (OpenMetalCrush's light.wgsl `pools_light_of`): every spot light and
  the sparks' point light light the ground in full, and everything that stands on it at a share, `setModelLampLight`
  (Options, Display, Lighting, Night glow; game/lighting.js `modelGlow`), so bright paint and signs do not glow in the
  headlights as if lit from within. A material is the ground's when it is dressed with `litAsGround`.

  And a light marked as standing on a truck's roof (`CAB_BLOCKED`, game/truck-lights.js) does not light that truck's own
  3D cockpit (`insideCab`), which is under it.

  And a turning beacon (`beaconMark`) lights by the way round its truck alone: its light is measured in the truck's own level
  (`beaconUps`), so it sweeps the walls and the road about it as its flash does, however high they stand.

  three.js works every lamp's light out in one place for all its lit materials, the light chunk, which is changed here
  before any is built. CSMShader keeps a copy of that chunk, which the sun's shadows put in its place.
*/
import * as THREE from "three";
import { CSMShader } from "three/addons/csm/CSMShader.js";
import { BEACON } from "../game/truck-lights.js";

/** Each beacon spot light's way up, by its slot, in the scene: the same vectors every lit material reads. */
export const beaconUps = Array.from({ length: BEACON.slots }, () => new THREE.Vector3(0, 1, 0));

const SHARE_GLSL = /* glsl */ `
#if ( NUM_SPOT_LIGHTS > 0 ) || ( NUM_POINT_LIGHTS > 0 )
  // How much less of the lamps' light a model takes than the ground does.
  uniform float mtmModelLampCut;
  float mtmLampShare( const in float decay ) {
    #ifdef MTM_IN_CAB
      if ( decay > 5e-5 && decay < 2e-4 ) return 0.0;
    #endif
    #ifdef MTM_LIT_AS_GROUND
      return 1.0;
    #else
      return 1.0 - mtmModelLampCut;
    #endif
  }
#endif
#if NUM_SPOT_LIGHTS > 0
  uniform vec3 mtmBeaconUp[ ${BEACON.slots} ];
  // How nearly the way \`from\` the point to the light runs along the light's own aim (\`back\`, both view space).
  float mtmSpotCos( const in vec3 from, const in vec3 back, const in float decay ) {
    if ( decay > 5e-4 && decay < 3e-3 ) {
      vec3 up = normalize( ( viewMatrix * vec4( mtmBeaconUp[ clamp( int( floor( ( decay - 1e-3 ) * 1e4 + 0.5 ) ), 0, ${BEACON.slots - 1} ) ], 0.0 ) ).xyz );
      vec3 level = from - up * dot( from, up );
      float far = length( level );
      return far < 1e-5 ? - 2.0 : dot( level / far, back );
    }
    return dot( from, back );
  }
#endif
`;
const SPOT = "light.color = spotLight.color * spotAttenuation;", POINT = "light.color = pointLight.color;";
const ANGLE = "float angleCos = dot( light.direction, spotLight.direction );";
const CUT = "mtmModelLampCut";

function shared(chunk) {
  if (chunk.includes(CUT)) return chunk;
  if (!chunk.includes(SPOT) || !chunk.includes(ANGLE) || !chunk.includes(POINT)) throw new Error("three.js's lamps are not lit where lamp-light.js expects it.");
  return SHARE_GLSL + chunk
    .replace(ANGLE, "float angleCos = mtmSpotCos( light.direction, spotLight.direction, spotLight.decay );")
    .replace(SPOT, "light.color = spotLight.color * ( spotAttenuation * mtmLampShare( spotLight.decay ) );")
    .replace(POINT, "light.color = pointLight.color * mtmLampShare( pointLight.decay );");
}
THREE.ShaderChunk.lights_pars_begin = shared(THREE.ShaderChunk.lights_pars_begin);
CSMShader.lights_pars_begin = shared(CSMShader.lights_pars_begin);

const LIT = ["lambert", "phong", "toon", "standard", "physical"].map((name) => THREE.ShaderLib[name]);
for (const { uniforms } of LIT) { uniforms[CUT] = { value: 0 }; uniforms.mtmBeaconUp = { value: beaconUps }; }

/** The lamps' light on a model against the ground's, for every material built from now on (a race's, as it is set up). */
export function setModelLampLight(share) {
  for (const { uniforms } of LIT) uniforms[CUT].value = 1 - share;
}

function define(material, name) {
  if (material.defines?.[name] !== undefined) return material;
  material.defines = { ...(material.defines ?? {}), [name]: "" };
  material.needsUpdate = true;
  return material;
}

/** The ground's own material, or one of what is laid flat on it: it takes the lamps' light in full. Returns it. */
export const litAsGround = (material) => define(material, "MTM_LIT_AS_GROUND");

/** Everything under `root` is inside a cab: the lamps on its roof do not light it. */
export function insideCab(root) {
  root.traverse((o) => { for (const m of [].concat(o.material ?? [])) define(m, "MTM_IN_CAB"); });
}
