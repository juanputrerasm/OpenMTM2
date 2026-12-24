/*
  Ambient occlusion ("Ambient occlusion (GTAO)" in Options, Display, Advanced; docs/VISUALS.md), off until the player
  turns it on: the shade in the corners the open sky's light does not reach, under trucks and bridges and in the creases
  of rocks and ground. Ground-Truth Ambient Occlusion (Jimenez et al. 2016), OpenMetalCrush's gtao.wgsl.

  From the scene's depth alone, at half the picture's size: about each point the depth is searched both ways along two
  lines across the picture for how high what stands within `RADIUS_FT` rises over it, and the open share of the sky
  between is its visibility. That picture, noisy and small, is smoothed as it is laid on the scene's own light, over
  sixteen of its points weighed by how near their distance is to the point's, so a truck's edge keeps its shade off the
  road behind it. It is laid on before the dust, the glow and the curve, into a picture of its own: the scene's keeps the
  depth being read. Nothing here is made while the option is off.
*/
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }
`;

const SEEN = {
  uniforms: { tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uProjY: { value: 1 }, uFrame: { value: 0 } },
  vertexShader: VERTEX,
  fragmentShader: /* glsl */ `
    uniform highp sampler2D tDepth;
    uniform mat4 uInvProj;
    uniform float uProjY, uFrame;
    const float HALF_PI = 1.57079633;
    // How far off what shades a point may be, feet (a truck is some 14 ft long, a terrain cell 32).
    const float RADIUS_FT = 6.0;
    const int SLICES = 2, STEPS = 4;

    vec3 viewAt( ivec2 p, ivec2 size, float d ) {
      vec4 h = uInvProj * vec4( ( vec2( p ) + 0.5 ) / vec2( size ) * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 );
      return h.xyz / h.w;
    }
    vec3 viewNear( ivec2 p, ivec2 size ) {
      ivec2 at = clamp( p, ivec2( 0 ), size - 1 );
      return viewAt( at, size, texelFetch( tDepth, at, 0 ).r );
    }
    float grain( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
    // The cosine of how high what is at \`q\` stands over the point at \`pos\`, drawn back to the open horizon with distance.
    float horizon( ivec2 q, ivec2 size, vec3 pos, vec3 toEye, float highest ) {
      if ( any( lessThan( q, ivec2( 0 ) ) ) || any( greaterThanEqual( q, size ) ) ) return highest;
      float d = texelFetch( tDepth, q, 0 ).r;
      if ( d >= 0.99999 ) return highest;
      vec3 s = viewAt( q, size, d ) - pos;
      float len2 = dot( s, s );
      if ( len2 <= 1e-4 ) return highest;
      float near = clamp( 1.0 - len2 / ( RADIUS_FT * RADIUS_FT ), 0.0, 1.0 );
      return max( highest, mix( - 1.0, dot( s, toEye ) * inversesqrt( len2 ), near * near ) );
    }
    float arc( float h1, float h2, float n, float cosN ) {
      float sinN = sin( n );
      return 0.25 * ( ( - cos( 2.0 * h1 - n ) + cosN + 2.0 * h1 * sinN ) + ( - cos( 2.0 * h2 - n ) + cosN + 2.0 * h2 * sinN ) );
    }
    void main() {
      ivec2 size = textureSize( tDepth, 0 );
      ivec2 p = clamp( ivec2( gl_FragCoord.xy ) * 2, ivec2( 0 ), size - 1 );
      float d = texelFetch( tDepth, p, 0 ).r;
      // (Past half floats' range is not a number to weigh by: the sky's distance is short of it.)
      if ( d >= 0.99999 ) { gl_FragColor = vec4( 1.0, 6e4, 0.0, 1.0 ); return; }
      vec3 pos = viewAt( p, size, d );
      float dist = max( - pos.z, 0.1 );
      float fade = 1.0 - smoothstep( 350.0, 700.0, dist );
      if ( fade <= 0.001 ) { gl_FragColor = vec4( 1.0, dist, 0.0, 1.0 ); return; }
      vec3 toEye = normalize( - pos );
      // The face there, from the nearer of its neighbours each way, so an edge against the far ground takes no halo.
      vec3 l = viewNear( p + ivec2( - 1, 0 ), size ), r = viewNear( p + ivec2( 1, 0 ), size );
      vec3 b = viewNear( p + ivec2( 0, - 1 ), size ), t = viewNear( p + ivec2( 0, 1 ), size );
      vec3 dx = abs( r.z - pos.z ) < abs( pos.z - l.z ) ? r - pos : pos - l;
      vec3 dy = abs( t.z - pos.z ) < abs( pos.z - b.z ) ? t - pos : pos - b;
      vec3 normal = cross( dx, dy );
      float len = length( normal );
      normal = len > 1e-6 ? normal / len : vec3( 0.0, 0.0, 1.0 );
      if ( dot( normal, toEye ) < 0.0 ) normal = - normal;
      float reach = clamp( RADIUS_FT * uProjY * 0.5 * float( size.y ) / dist, 3.0, 48.0 );
      // The lines and the steps along them turn from point to point, and from frame to frame where TAA gathers them.
      float turning = uFrame * 0.61803399;
      float turn = fract( grain( gl_FragCoord.xy ) + turning );
      float shift = fract( grain( gl_FragCoord.xy + vec2( 17.0, 31.0 ) ) + turning * 1.32471796 );
      float open = 0.0;
      for ( int s = 0; s < SLICES; s ++ ) {
        float phi = ( float( s ) + turn ) * ( 2.0 * HALF_PI / float( SLICES ) );
        vec2 along = vec2( cos( phi ), sin( phi ) );
        vec3 slice = vec3( along, 0.0 );
        vec3 across = slice - dot( slice, toEye ) * toEye;
        vec3 axis = cross( slice, toEye );
        float axisLen = length( axis );
        axis = axisLen > 1e-5 ? axis / axisLen : vec3( 0.0, 1.0, 0.0 );
        vec3 flat_ = normal - axis * dot( normal, axis );
        float flatLen = max( length( flat_ ), 1e-4 );
        float cosN = clamp( dot( flat_, toEye ) / flatLen, - 1.0, 1.0 );
        float n = ( dot( across, flat_ ) >= 0.0 ? 1.0 : - 1.0 ) * acos( cosN );
        float c1 = - 1.0, c2 = - 1.0;
        for ( int k = 0; k < STEPS; k ++ ) {
          float far = ( float( k ) + 0.25 + 0.75 * shift ) / float( STEPS );
          ivec2 off = ivec2( round( along * max( 1.0, far * far * reach ) ) );
          c2 = horizon( p + off, size, pos, toEye, c2 );
          c1 = horizon( p - off, size, pos, toEye, c1 );
        }
        float h1 = n + max( - acos( clamp( c1, - 1.0, 1.0 ) ) - n, - HALF_PI );
        float h2 = n + min( acos( clamp( c2, - 1.0, 1.0 ) ) - n, HALF_PI );
        open += flatLen * arc( h1, h2, n, cosN );
      }
      gl_FragColor = vec4( mix( 1.0, clamp( open / float( SLICES ), 0.0, 1.0 ), fade ), dist, 0.0, 1.0 );
    }
  `,
};

const LAID = {
  uniforms: { tScene: { value: null }, tDepth: { value: null }, tSeen: { value: null }, uInvProj: { value: new THREE.Matrix4() } },
  vertexShader: VERTEX,
  fragmentShader: /* glsl */ `
    uniform sampler2D tScene;
    uniform highp sampler2D tDepth, tSeen;
    uniform mat4 uInvProj;
    varying vec2 vUv;
    // How much of the light it shuts off the occlusion takes away.
    const float STRENGTH = 0.72;
    float seen( float d ) {
      vec4 h = uInvProj * vec4( vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 );
      float z = max( - h.z / h.w, 0.1 ), give = 1.0 / max( 0.35, z * 0.04 );
      ivec2 size = textureSize( tSeen, 0 );
      ivec2 base = ivec2( floor( vUv * vec2( size ) - 0.5 ) );
      float sum = 0.0, weight = 0.0;
      for ( int j = - 1; j <= 2; j ++ ) {
        for ( int i = - 1; i <= 2; i ++ ) {
          vec2 s = texelFetch( tSeen, clamp( base + ivec2( i, j ), ivec2( 0 ), size - 1 ), 0 ).rg;
          float dz = ( s.g - z ) * give;
          float w = exp( - dz * dz * 1.5 - float( i * i + j * j ) * 0.25 );
          sum += s.r * w;
          weight += w;
        }
      }
      return weight > 1e-5 ? clamp( sum / weight, 0.0, 1.0 ) : 1.0;
    }
    void main() {
      ivec2 p = ivec2( gl_FragCoord.xy );
      vec4 scene = texelFetch( tScene, p, 0 );
      float d = texelFetch( tDepth, p, 0 ).r;
      if ( d < 0.99999 ) {
        // Light bounces about in a bright corner: its shade keeps the colour (the same paper's fit).
        float v = seen( d );
        vec3 c = clamp( scene.rgb, 0.0, 1.0 );
        vec3 bounced = max( vec3( v ), ( ( v * ( 2.0404 * c - 0.3324 ) + ( - 4.7951 * c + 0.6417 ) ) * v + ( 2.7552 * c + 0.6903 ) ) * v );
        scene.rgb *= mix( vec3( 1.0 ), bounced, STRENGTH );
      }
      gl_FragColor = scene;
    }
  `,
};

const pass = ({ uniforms, vertexShader, fragmentShader }) => new THREE.ShaderMaterial({
  uniforms: THREE.UniformsUtils.clone(uniforms), vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false,
});

const picture = (w, h, format) => {
  const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format, depthBuffer: false, stencilBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  target.texture.generateMipmaps = false;
  return target;
};

/** @param {{ renderer: THREE.WebGLRenderer, turning?: boolean }} env `turning`: TAA follows, and gathers the grain of many frames. */
export function createAmbientOcclusion({ renderer, turning = false }) {
  const seenPass = pass(SEEN), laidPass = pass(LAID);
  const quad = new FullScreenQuad(seenPass);
  let seen = null, laid = null, frame = 0;
  return {
    /**
     * The picture `target` (its light and `depthTexture`, drawn with `camera`) with the occlusion laid on it: a render
     * target of this module's, with no depth of its own, good until the next call.
     */
    lay(target, camera) {
      const { width: w, height: h } = target, halfW = Math.ceil(w / 2), halfH = Math.ceil(h / 2);
      if (!laid) {
        seen = picture(halfW, halfH, THREE.RGFormat);
        laid = picture(w, h, THREE.RGBAFormat);
        // The glow and TAA read between its points.
        laid.texture.minFilter = laid.texture.magFilter = THREE.LinearFilter;
      } else if (laid.width !== w || laid.height !== h) {
        seen.setSize(halfW, halfH);
        laid.setSize(w, h);
      }
      const before = renderer.getRenderTarget();
      frame = turning ? (frame + 1) % 64 : 0;
      const s = seenPass.uniforms, l = laidPass.uniforms;
      s.tDepth.value = l.tDepth.value = target.depthTexture;
      s.uInvProj.value.copy(camera.projectionMatrixInverse);
      l.uInvProj.value.copy(camera.projectionMatrixInverse);
      s.uProjY.value = Math.abs(camera.projectionMatrix.elements[5]);
      s.uFrame.value = frame;
      quad.material = seenPass;
      renderer.setRenderTarget(seen);
      quad.render(renderer);
      l.tScene.value = target.texture;
      l.tSeen.value = seen.texture;
      quad.material = laidPass;
      renderer.setRenderTarget(laid);
      quad.render(renderer);
      renderer.setRenderTarget(before);
      return laid;
    },
    dispose() {
      seen?.dispose();
      laid?.dispose();
      seenPass.dispose();
      laidPass.dispose();
      quad.dispose();
    },
  };
}
