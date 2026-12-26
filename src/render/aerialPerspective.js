import * as THREE from 'three';
import { SKY_RULES } from './atmosphere.js';

/**
 * The aerial perspective on every material (FEAT-345, AAA A13; docs/engine/weather/sky-and-clouds.md#the-aerial-perspective):
 * the far land and trees fade to the sky's colour that way, the blue lost first (the air's extinction per channel), instead
 * of to one grey haze. One named addition to three's fog chunks, as the irradiance probes' is to its lights chunks
 * (render/probeGI.js, kept apart): every material that takes the scene's fog (the library's, the PBR sets, the voxels, the
 * surface, the trees, the figures, the ShaderMaterials built on three's fog chunks) gets it with no patch of its own and
 * no program key changed.
 *
 *   installAerialPerspective(chunks, lib)  three's fog chunks given it (once; idempotent): the vertex hands the fragment
 *                                          the eye's ray in the world (vFogWorldDir, its length the distance), the
 *                                          fragment reads the sky's colour that way from a small table and the
 *                                          extinction, then the fog as before over it; the uniforms put on every
 *                                          ShaderLib program with fog, by reference (Float32Arrays: three's clone keeps them)
 *   AERIAL                                 those uniforms' arrays: apParams (x the strength: 0 the old fog exactly, y the
 *                                          fog's colour turned to the sky's that way, zw the sun's horizontal direction),
 *                                          apExt (the extinction per m, per channel), apSky (the table)
 *   setAerial(o)                           each frame: render/sky.js SkyRenderer.aerial
 *
 * A ShaderMaterial of its own uniforms with three's fog chunks and no apParams reads 0: the old fog. Lowest and low: 0.
 * The WebGPU path (TSL): render/tslAerial.js, the same sums from these arrays in the scene's fog slot (WP-WGPU4).
 */
const [NA, NR] = SKY_RULES.aerial.bins;
const ROWS = SKY_RULES.aerial.rowsDeg;
export const AERIAL_BINS = [NA, NR];
export const AERIAL_ROWS = ROWS;
export const AERIAL = { apParams: new Float32Array(4), apExt: new Float32Array(3), apSky: new Float32Array(NA * NR * 3) };

const f = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));
// the row of an elevation (°): piecewise over ROWS, 0 .. NR − 1
const rowOf = ROWS.slice(0, -1).map((r, k) => `clamp( ( apEl - ${f(r)} ) / ${f(ROWS[k + 1] - r)}, 0.0, 1.0 )`).join(' + ');

export const AERIAL_PARS_VERTEX = /* glsl */ `
#ifdef USE_FOG

	varying float vFogDepth;
	varying vec3 vFogWorldDir; // (the aerial perspective: render/aerialPerspective.js)

#endif
`;

export const AERIAL_VERTEX = /* glsl */ `
#ifdef USE_FOG

	vFogDepth = - mvPosition.z;
	vFogWorldDir = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;

#endif
`;

export const AERIAL_PARS_FRAGMENT = /* glsl */ `
#ifdef USE_FOG

	uniform vec3 fogColor;
	varying float vFogDepth;

	#ifdef FOG_EXP2

		uniform float fogDensity;

	#else

		uniform float fogNear;
		uniform float fogFar;

	#endif

	// the aerial perspective (FEAT-345: render/aerialPerspective.js)
	varying vec3 vFogWorldDir;
	uniform vec4 apParams;
	uniform vec3 apExt;
	uniform vec3 apSky[ ${NA * NR} ];
	vec3 apSkyAt( vec3 d ) {
		vec2 hd = normalize( d.xz + vec2( 1e-5 ) );
		float fa = acos( clamp( dot( hd, apParams.zw ), -1.0, 1.0 ) ) * ${f(NA - 1)} / 3.14159265;
		float apEl = degrees( asin( clamp( d.y, -1.0, 1.0 ) ) );
		float fr = ${rowOf};
		int a0 = int( min( floor( fa ), ${f(NA - 2)} ) );
		int r0 = int( min( floor( fr ), ${f(NR - 2)} ) );
		float ta = fa - float( a0 ), tr = clamp( fr - float( r0 ), 0.0, 1.0 );
		vec3 lo = mix( apSky[ r0 * ${NA} + a0 ], apSky[ r0 * ${NA} + a0 + 1 ], ta );
		vec3 hi = mix( apSky[ ( r0 + 1 ) * ${NA} + a0 ], apSky[ ( r0 + 1 ) * ${NA} + a0 + 1 ], ta );
		return mix( lo, hi, tr );
	}

#endif
`;

export const AERIAL_FRAGMENT = /* glsl */ `
#ifdef USE_FOG

	#ifdef FOG_EXP2

		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );

	#else

		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );

	#endif

	vec3 fogTint = fogColor;
	if ( apParams.x > 0.0 ) {
		// the aerial perspective: the air's light in front, the blue lost first; the fog's colour the sky's that way
		float apD = length( vFogWorldDir );
		vec3 apS = apSkyAt( vFogWorldDir / max( apD, 1e-4 ) );
		vec3 apT = mix( vec3( 1.0 ), exp( - apExt * apD ), apParams.x );
		gl_FragColor.rgb = gl_FragColor.rgb * apT + apS * ( 1.0 - apT );
		fogTint = mix( fogColor, apS, apParams.y );
	}
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );

#endif
`;

const MARK = 'apSkyAt';

/** three's fog chunks given the aerial perspective, its uniforms on every ShaderLib program with fog (once). */
export function installAerialPerspective(chunks = THREE.ShaderChunk, lib = THREE.ShaderLib) {
  if (!chunks.fog_pars_fragment?.includes(MARK)) {
    if (!chunks.fog_fragment?.includes('fogFactor') || !chunks.fog_vertex?.includes('vFogDepth')) return false;
    chunks.fog_pars_vertex = AERIAL_PARS_VERTEX;
    chunks.fog_vertex = AERIAL_VERTEX;
    chunks.fog_pars_fragment = AERIAL_PARS_FRAGMENT;
    chunks.fog_fragment = AERIAL_FRAGMENT;
  }
  for (const k of Object.keys(lib ?? {})) {
    const U = lib[k]?.uniforms;
    if (!U?.fogColor) continue;
    for (const [n, v] of Object.entries(AERIAL)) U[n] = { value: v };
  }
  return true;
}
export const AERIAL_INSTALLED = installAerialPerspective();

/** The sky's directions the table holds: NA azimuths from the sun (0 .. π) × the rows' elevations, in the sun's frame. */
export function aerialDirs() {
  const out = [];
  for (let r = 0; r < NR; r++)
    for (let a = 0; a < NA; a++) {
      const az = (a / (NA - 1)) * Math.PI, el = (ROWS[r] * Math.PI) / 180;
      out.push([Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)]);
    }
  return out;
}
const DIRS = aerialDirs();

/**
 * The aerial perspective of the moment: { strength 0..1, fogShare 0..1, sunXZ [x, z], ext [r, g, b] per m,
 * skyAt(d, out) the sky's colour along d in the sun's frame (the sun along +x) }.
 */
export function setAerial({ strength = 0, fogShare = 0, sunXZ = [1, 0], ext = [0, 0, 0], skyAt = null } = {}) {
  const P = AERIAL.apParams;
  const on = skyAt ? Math.max(0, Math.min(1, strength)) : 0;
  const l = Math.hypot(sunXZ[0], sunXZ[1]);
  P[0] = on;
  P[1] = on > 0 ? Math.max(0, Math.min(1, fogShare)) : 0;
  P[2] = l > 1e-6 ? sunXZ[0] / l : 1;
  P[3] = l > 1e-6 ? sunXZ[1] / l : 0;
  for (let c = 0; c < 3; c++) AERIAL.apExt[c] = Math.max(0, ext[c] ?? 0);
  if (on > 0) {
    const o = [0, 0, 0];
    for (let i = 0; i < DIRS.length; i++) {
      skyAt(DIRS[i], o);
      AERIAL.apSky[i * 3] = o[0];
      AERIAL.apSky[i * 3 + 1] = o[1];
      AERIAL.apSky[i * 3 + 2] = o[2];
    }
  }
  return AERIAL;
}

/** The shader's table read in JS (tests): the sky's colour along d (world, y up) from AERIAL. */
export function aerialSkyAt(d, out = [0, 0, 0]) {
  const P = AERIAL.apParams, S = AERIAL.apSky;
  const hl = Math.hypot(d[0], d[2]) || 1e-5;
  const fa = (Math.acos(Math.max(-1, Math.min(1, (d[0] * P[2] + d[2] * P[3]) / hl))) * (NA - 1)) / Math.PI;
  const el = (Math.asin(Math.max(-1, Math.min(1, d[1]))) * 180) / Math.PI;
  let fr = 0;
  for (let k = 0; k < ROWS.length - 1; k++) fr += Math.max(0, Math.min(1, (el - ROWS[k]) / (ROWS[k + 1] - ROWS[k])));
  const a0 = Math.min(Math.floor(fa), NA - 2), r0 = Math.min(Math.floor(fr), NR - 2), ta = fa - a0, tr = Math.max(0, Math.min(1, fr - r0));
  for (let c = 0; c < 3; c++) {
    const at = (r, a) => S[(r * NA + a) * 3 + c];
    const lo = at(r0, a0) * (1 - ta) + at(r0, a0 + 1) * ta, hi = at(r0 + 1, a0) * (1 - ta) + at(r0 + 1, a0 + 1) * ta;
    out[c] = lo * (1 - tr) + hi * tr;
  }
  return out;
}
