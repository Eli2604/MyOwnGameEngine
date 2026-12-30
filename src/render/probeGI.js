import * as THREE from 'three';
import RULES from '../files/rules/probeGI.json' with { type: 'json' };
import { MATERIALS } from '../sim/materials.js';
import { F_LIQUID } from '../sim/world.js';
import { blackbody } from './colors.js';
import { GLOW_EPS, GLOW_OX } from './heatColor.js';
import { ProbeTracer, TraceGridBuilder, traceCellVoxels, planProbes, openSH, fibonacciSphere, dilateInvalid, sameLight, PROBE_FLOATS, INVALID_BIAS, BOX_OPEN } from './probeTrace.js';

/**
 * Voxel irradiance probes (FEAT-343, the AAA roadmap's A4; docs/engine/rendering/probe-gi.md). A grid of probes over the
 * world's box, traced against the voxels in a worker (render/probeGI.worker.js, render/probeTrace.js), kept as L1
 * spherical harmonics in one 3D texture, and read by every lit material through ONE shared chunk:
 *
 *  - three r187 hands a light-probe grid (an object with isLightProbeGrid in the scene) to every lit program: the
 *    sampler, its box and resolution, NUM_LIGHT_PROBE_GRIDS 1. Ours is such an object (ProbeGrid), always in the scene
 *    (on the lowest tier too, its texture a small one whose header says off): a change of tier compiles nothing.
 *  - installProbeGI swaps three's own use of it (an irradiance added) for ours (PROBE_GI_PARS, PROBE_GI_APPLY): at the
 *    start of lights_fragment_end the old ambient (the hemisphere, the ambient light, the sky's image-based light) is
 *    scaled by E_probe(n) / E_openSky(n), clamped (rules look.factor): darker under eaves, in alleys and rooms, coloured
 *    by the bounce; the sky's reflection (and the clear coat's) by the probe's visibility towards the reflection
 *    (specular occlusion). The library's materials, the PBR sets, the voxels and the smooth surface, the figures, the
 *    cloth, the foliage and the sea all read it so, untouched (they keep three's lights chunks: test/irradianceProbes).
 *  - the lookup: the point moved out along the normal by half a probe spacing; on high and ultra the eight probes round
 *    it fetched one by one, weighted by trilinear × how much they face the point × not inside a solid × inside the
 *    probe's free box (a point beyond a wall from the probe: no light through walls); on medium and low three's
 *    hardware trilinear over the probes (those in a solid filled from their neighbours). Outside the grid's box the old
 *    ambient (faded over a cell).
 *  - the fire's light, the lamps and the glowing voxels (WP-GI2): their bounce is in the probes' harmonics; the factor's
 *    ceiling is raised by the probe's local share (page 5's w), so a campfire's bounce is not cut at the sky's ceiling.
 *
 * The texture (RGBA16F, W = res.x, H = res.y, D = 5 (res.z + 2) + 1): five pages along z, each with a padding slice at
 * either end (three's own atlas layout): R, G, B (4 harmonics each), the visibility (its first harmonic + INVALID_BIAS
 * for a probe inside a solid), the free box (x, y, z packed: probeTrace.js packBox) and the local light's share (w);
 * the last slice a header row: texels 0..2 the open sky's R, G, B harmonics, 3 (on, weighted, strength, specOcc),
 * 4 (factor min, max, normal offset, leak ramp). A probe not traced yet holds the open sky's harmonics: the old
 * ambient until it is.
 *
 * The WebGPU path (?gpu=webgpu): the grid is kept out of the scene (three's node lights would take it for a light) and read by
 * the node materials (render/tslLook.js probeGI: the trilinear lookup on every tier; FEAT-332 stage 2).
 */
export const PROBE_GI = RULES;
export const PROBE_PAGES = 5;
export const PROBE_TIERS = Object.fromEntries(Object.entries(RULES.tiers).filter(([k]) => k !== '_'));

/** A number as a GLSL float literal. */
const glslNum = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

export const PROBE_GI_PARS = /* glsl */ `
#if NUM_LIGHT_PROBE_GRIDS > 0

#define PROBE_GI_GOOD_LO ${glslNum(RULES.look.good[0])}
#define PROBE_GI_GOOD_HI ${glslNum(RULES.look.good[1])}

// FEAT-343 (AAA A4): the voxel irradiance probes (render/probeGI.js), in place of three's additive grid. The atlas: pages
// along z (R, G, B: L1 harmonics; the visibility, its first + 8 inside a solid; the free box packed, the local light's
// share), each nz + 2 slices; the header last.
uniform highp sampler3D probesSH[ NUM_LIGHT_PROBE_GRIDS ];
uniform vec3 probesMin[ NUM_LIGHT_PROBE_GRIDS ];
uniform vec3 probesMax[ NUM_LIGHT_PROBE_GRIDS ];
uniform vec3 probesResolution[ NUM_LIGHT_PROBE_GRIDS ];

float probeGIE( const in vec4 c, const in vec3 n ) {

	return 0.886227 * c.x + 1.023328 * ( c.y * n.y + c.z * n.z + c.w * n.x );

}

// rgb: what the old ambient is scaled by; a: the sky's reflection's (specular occlusion). 1: as before.
vec4 probeGISample( highp sampler3D atlas, const in vec3 bmin, const in vec3 bmax, const in vec3 res, const in vec3 viewPos, const in vec3 viewNormal, const in vec3 viewDir ) {

	ivec3 ts = textureSize( atlas, 0 );
	int hz = ts.z - 1;
	vec4 hp = texelFetch( atlas, ivec3( 3, 0, hz ), 0 );
	if ( hp.x < 0.5 ) return vec4( 1.0 );
	vec4 hq = texelFetch( atlas, ivec3( 4, 0, hz ), 0 );
	vec3 wp = ( ( vec4( viewPos, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
	vec3 wn = transformNormalByInverseViewMatrix( viewNormal, viewMatrix );
	vec3 sp = ( bmax - bmin ) / max( res, vec3( 1.0 ) );
	vec3 q = wp + wn * sp * hq.z;
	vec3 past = max( bmin - q, q - bmax ) / sp;
	float inside = 1.0 - clamp( max( max( past.x, past.y ), past.z ), 0.0, 1.0 );
	if ( inside <= 0.0 ) return vec4( 1.0 );
	int page = int( res.z + 0.5 ) + 2;
	vec4 r = vec4( 0.0 );
	vec4 g = vec4( 0.0 );
	vec4 b = vec4( 0.0 );
	vec4 v = vec4( 0.0 );
	float lc = 0.0;
	bool weighted = hp.y > 0.5;
	// (WP-DARKWALLS) how far the weighted lookup can go by its probes: the share of the eight's weight (trilinear × facing)
	// left after the skips (inside a solid, the leak test); where next to nothing is left (every probe of the eight inside
	// a solid or past a wall: a wall facing a narrow gap, a block of containers) the renormalised skipped probes (a solid's
	// harmonics none, its visibility none) drew the surface black. There the hardware trilinear is mixed in (the medium
	// tier's, those in a solid filled from their neighbours). 0: the hardware trilinear only (medium, low).
	float good = 0.0;
	if ( weighted ) {

		vec3 gc = clamp( ( q - bmin ) / sp - 0.5, vec3( 0.0 ), res - 1.0 );
		vec3 i0f = min( floor( gc ), max( res - 2.0, vec3( 0.0 ) ) );
		vec3 f = gc - i0f;
		ivec3 i0 = ivec3( i0f );
		float wsum = 0.0;
		float wbase = 0.0;
		for ( int k = 0; k < 8; k ++ ) {

			ivec3 o = ivec3( k & 1, ( k >> 1 ) & 1, ( k >> 2 ) & 1 );
			ivec3 ip = i0 + o;
			vec3 tw = mix( 1.0 - f, f, vec3( o ) );
			float w = tw.x * tw.y * tw.z;
			vec3 toProbe = bmin + ( vec3( ip ) + 0.5 ) * sp - wp;
			float dl = length( toProbe );
			float bf = dl > 1e-4 ? 0.5 + 0.5 * dot( toProbe / dl, wn ) : 1.0;
			w *= bf * bf + 0.05;
			wbase += w;
			ivec3 a = ivec3( ip.x, ip.y, ip.z + 1 );
			vec4 pv = texelFetch( atlas, a + ivec3( 0, 0, 3 * page ), 0 );
			if ( pv.x > 5.0 ) {

				w *= 1e-4;
				pv.x -= 8.0;

			}
			vec4 pb = texelFetch( atlas, a + ivec3( 0, 0, 4 * page ), 0 );
			vec3 bl = floor( pb.xyz / 32.0 );
			vec3 dq = ( q - bmin ) / sp - 0.5 - vec3( ip );
			vec3 over = max( abs( dq ) - mix( bl, pb.xyz - 32.0 * bl, step( 0.0, dq ) ) * 0.0625 + 0.5, 0.0 );
			w *= max( 1e-4, 1.0 - hq.w * max( max( over.x, over.y ), over.z ) );
			lc += w * pb.w;
			r += w * texelFetch( atlas, a, 0 );
			g += w * texelFetch( atlas, a + ivec3( 0, 0, page ), 0 );
			b += w * texelFetch( atlas, a + ivec3( 0, 0, 2 * page ), 0 );
			v += w * pv;
			wsum += w;

		}
		float iw = 1.0 / max( wsum, 1e-6 );
		r *= iw;
		g *= iw;
		b *= iw;
		v *= iw;
		lc *= iw;
		good = smoothstep( PROBE_GI_GOOD_LO, PROBE_GI_GOOD_HI, wsum / max( wbase, 1e-6 ) );

	}
	if ( good < 1.0 ) {

		vec3 uvw = clamp( ( q - bmin ) / ( bmax - bmin ), 0.5 / res, 1.0 - 0.5 / res );
		float zb = uvw.z * res.z + 1.0;
		float depth = float( ts.z );
		float pz = float( page );
		r = mix( texture( atlas, vec3( uvw.xy, zb / depth ) ), r, good );
		g = mix( texture( atlas, vec3( uvw.xy, ( zb + pz ) / depth ) ), g, good );
		b = mix( texture( atlas, vec3( uvw.xy, ( zb + 2.0 * pz ) / depth ) ), b, good );
		lc = mix( texture( atlas, vec3( uvw.xy, ( zb + 4.0 * pz ) / depth ) ).w, lc, good );

	}
	vec4 hr = texelFetch( atlas, ivec3( 0, 0, hz ), 0 );
	vec4 hg = texelFetch( atlas, ivec3( 1, 0, hz ), 0 );
	vec4 hb = texelFetch( atlas, ivec3( 2, 0, hz ), 0 );
	vec3 e = max( vec3( probeGIE( r, wn ), probeGIE( g, wn ), probeGIE( b, wn ) ), vec3( 0.0 ) );
	vec3 e0 = max( vec3( probeGIE( hr, wn ), probeGIE( hg, wn ), probeGIE( hb, wn ) ), vec3( 1e-3 ) );
	vec3 fac = clamp( e / e0, vec3( hq.x ), vec3( hq.y + lc ) );
	float so = clamp( dot( fac, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.0, 1.0 );
	if ( good > 0.0 ) {

		// (WP-DARKWALLS) the reflection's occlusion: the visibility toward it, but never under the light the probe gets from
		// round the reflection over the open sky's from there (the same ratio as the ambient's, toward the reflection). The
		// visibility alone took every voxel a probe's ray met for darkness: the lit ground below a wall's reflection, the wall
		// across the street, the wall itself behind the lobe, so every wall seen from above kept a third of the sky's reflection
		// even in the open, and a bare metal (the yard's steel boxes, all reflection) drew near black.
		vec3 rd = reflect( - transformNormalByInverseViewMatrix( viewDir, viewMatrix ), wn );
		vec3 er = max( vec3( probeGIE( r, rd ), probeGIE( g, rd ), probeGIE( b, rd ) ), vec3( 0.0 ) ) / max( vec3( probeGIE( hr, rd ), probeGIE( hg, rd ), probeGIE( hb, rd ) ), vec3( 1e-3 ) );
		float sw = clamp( max( probeGIE( v, rd ) * 0.31831, dot( er, vec3( 0.2126, 0.7152, 0.0722 ) ) ), 0.0, 1.0 );
		so = mix( so, sw, good );

	}
	so = mix( 1.0, so, clamp( hp.w, 0.0, 1.0 ) * inside );
	fac = mix( vec3( 1.0 ), fac, hp.z * inside );
	return vec4( fac, so );

}

#endif
`;

/** At the start of lights_fragment_end: the old ambient scaled, the sky's reflection occluded (PROBE_GI_FACTOR for patches after it). */
export const PROBE_GI_APPLY = /* glsl */ `
// FEAT-343 (AAA A4): the voxel irradiance probes (render/probeGI.js)
vec4 probeGI = vec4( 1.0 );
#if NUM_LIGHT_PROBE_GRIDS > 0 && defined( RE_IndirectDiffuse )

	probeGI = probeGISample( probesSH[ 0 ], probesMin[ 0 ], probesMax[ 0 ], probesResolution[ 0 ], geometryPosition, geometryNormal, geometryViewDir );
	irradiance *= probeGI.rgb;
	iblIrradiance *= probeGI.rgb;

	#if defined( RE_IndirectSpecular )

		radiance *= probeGI.a;
		clearcoatRadiance *= probeGI.a;

	#endif

#endif
#ifndef PROBE_GI_FACTOR
#define PROBE_GI_FACTOR probeGI.rgb
#endif
`;

const GRID_IF = '#if NUM_LIGHT_PROBE_GRIDS > 0';
const GRID_OFF = "#if NUM_LIGHT_PROBE_GRIDS > 0 && defined( PROBE_GI_ADDITIVE ) // (three's additive grid off: render/probeGI.js)";

/**
 * three's chunks given the probes (once; idempotent): the pars swapped for ours, three's additive grid in
 * lights_fragment_begin switched off, ours put at the start of lights_fragment_end. Returns whether all three anchors
 * were found (another three: nothing changed, the materials as before).
 */
export function installProbeGI(chunks = THREE.ShaderChunk) {
  if (chunks.lightprobes_pars_fragment?.includes('probeGISample')) return true;
  const begin = chunks.lights_fragment_begin;
  if (!chunks.lightprobes_pars_fragment?.includes('probesSH') || begin.split(GRID_IF).length !== 2 || !chunks.lights_fragment_end?.includes('RE_IndirectDiffuse(')) return false;
  chunks.lightprobes_pars_fragment = PROBE_GI_PARS;
  chunks.lights_fragment_begin = begin.replace(GRID_IF, GRID_OFF);
  chunks.lights_fragment_end = PROBE_GI_APPLY + chunks.lights_fragment_end;
  return true;
}

export const PROBE_GI_INSTALLED = installProbeGI();

/** The grid three hands to every lit program (an object with isLightProbeGrid; never casts a shadow). */
export class ProbeGrid extends THREE.Light {
  constructor() {
    super(0xffffff, 0);
    this.type = 'ProbeGIGrid';
    this.name = 'probeGI';
    this.isLightProbeGrid = true;
    this.priority = -1e9; // (ours first: the chunk reads grid 0)
    this.castShadow = false;
    this.layers.enableAll(); // (in every camera's light list, a mirror's and a probe's too: the same programs everywhere)
    this.boundingBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
    this.resolution = new THREE.Vector3(5, 2, 2);
    this.texture = null;
  }
}

/** Atlas dimensions for a probe resolution. */
export const atlasSize = (res) => [res[0], res[1], PROBE_PAGES * (res[2] + 2) + 1];

/** The texel (×4) of probe (x, y, z)'s page p, or of slice zs straight. */
export const atlasTexel = (res, x, y, slice) => (x + res[0] * (y + res[1] * slice)) * 4;

/** A probe's four pages written into the atlas data (half floats), with the padding slices at either end of a page. */
export function writeProbe(data, res, i, sh, o, valid) {
  const [rx, ry, rz] = res;
  const x = i % rx;
  const r = (i - x) / rx;
  const y = r % ry;
  const z = (r - y) / ry;
  const P = rz + 2;
  const h = THREE.DataUtils.toHalfFloat;
  for (let p = 0; p < PROBE_PAGES; p++) {
    const slices = [p * P + 1 + z];
    if (z === 0) slices.push(p * P);
    if (z === rz - 1) slices.push(p * P + rz + 1);
    for (const s of slices) {
      const t = atlasTexel(res, x, y, s);
      for (let c = 0; c < 4; c++) {
        let v = sh[o + p * 4 + c];
        if (p === 3 && c === 0 && !valid) v = (v > 5 ? v - INVALID_BIAS : v) + INVALID_BIAS; // (a valid one is at most 3.55)
        data[t + c] = h(v);
      }
    }
  }
}

/** The header row (the last slice): the open sky's harmonics (12), the switches and the look's numbers (leak: the free box's ramp, 0 off). */
export function writeHeader(data, res, open, { on = false, weighted = false, strength = 1, specOcc = 0, factor = [0.12, 3], normalOffset = 0.5, leak = 0 } = {}) {
  const D = atlasSize(res)[2];
  const h = THREE.DataUtils.toHalfFloat;
  const set = (x, a) => {
    const t = atlasTexel(res, x, 0, D - 1);
    for (let c = 0; c < 4; c++) data[t + c] = h(a[c]);
  };
  set(0, open ? [open[0], open[1], open[2], open[3]] : [1, 0, 0, 0]);
  set(1, open ? [open[4], open[5], open[6], open[7]] : [1, 0, 0, 0]);
  set(2, open ? [open[8], open[9], open[10], open[11]] : [1, 0, 0, 0]);
  set(3, [on ? 1 : 0, weighted ? 1 : 0, strength, specOcc]);
  set(4, [factor[0], factor[1], normalOffset, leak]);
}

/** A 3D texture for the atlas of res (RGBA16F, linear, clamped). */
export function makeAtlas(res) {
  const [W, H, D] = atlasSize(res);
  const data = new Uint16Array(W * H * D * 4);
  const t = new THREE.Data3DTexture(data, W, H, D);
  t.format = THREE.RGBAFormat;
  t.type = THREE.HalfFloatType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.name = 'probeGI';
  t.needsUpdate = true;
  return t;
}

/**
 * The weighted lookup's eight probes and their weights (the GLSL's loop in PROBE_GI_PARS, for the tests): the point p
 * (world-local m) on the unit normal n, the grid's spacing sp and res; validAt(i) false for a probe inside a solid;
 * boxAt(i) a probe's free box ([x, y, z] packed; null: open), leak the ramp. Returns { idx, w, share, good } (w summing
 * to 1; share: the eight's weight left after the skips over theirs before (trilinear × facing); good: how much of the
 * weighted lookup is used, smoothstep(look.good) of the share, the rest the hardware trilinear: WP-DARKWALLS).
 */
export function lookupWeights(p, n, sp, res, validAt = () => true, normalOffset = RULES.look.normalOffset, boxAt = () => null, leak = RULES.look.leak) {
  const q = [0, 1, 2].map((a) => p[a] + n[a] * sp[a] * normalOffset);
  const gc = q.map((v, a) => Math.min(res[a] - 1, Math.max(0, v / sp[a] - 0.5)));
  const i0 = gc.map((v, a) => Math.min(Math.floor(v), Math.max(res[a] - 2, 0)));
  const f = gc.map((v, a) => v - i0[a]);
  const idx = [], w = [];
  let sum = 0, base = 0;
  for (let k = 0; k < 8; k++) {
    const o = [k & 1, (k >> 1) & 1, (k >> 2) & 1];
    const ip = i0.map((v, a) => v + o[a]);
    let wt = o.reduce((m, oa, a) => m * (oa ? f[a] : 1 - f[a]), 1);
    const d = ip.map((v, a) => (v + 0.5) * sp[a] - p[a]);
    const dl = Math.hypot(...d);
    const bf = dl > 1e-4 ? 0.5 + (0.5 * (d[0] * n[0] + d[1] * n[1] + d[2] * n[2])) / dl : 1;
    wt *= bf * bf + 0.05;
    base += wt;
    const i = ip[0] + res[0] * (ip[1] + res[1] * ip[2]);
    if (!validAt(i)) wt *= 1e-4;
    const box = boxAt(i);
    if (box) {
      let over = 0;
      for (let a = 0; a < 3; a++) {
        const dq = q[a] / sp[a] - 0.5 - ip[a];
        const bl = Math.floor(box[a] / 32);
        over = Math.max(over, Math.abs(dq) - (dq >= 0 ? box[a] - 32 * bl : bl) / 16 + 0.5);
      }
      wt *= Math.max(1e-4, 1 - leak * over);
    }
    idx.push(i);
    w.push(wt);
    sum += wt;
  }
  const share = sum / Math.max(base, 1e-6);
  return { idx, w: w.map((v) => v / Math.max(sum, 1e-6)), share, good: smoothstep(RULES.look.good[0], RULES.look.good[1], share) };
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The weighted lookup's reflection occlusion (PROBE_GI_PARS; WP-DARKWALLS): visE the visibility's irradiance toward the
 * reflection (its harmonics' E(rd)), ratio the luminance of the probe's irradiance toward it over the open sky's; the
 * visibility (visE / π) but never under the ratio, 0..1. (The visibility alone took the lit ground, a lit wall across the
 * street and the wall itself for darkness: a third of the sky's reflection on any wall seen from above.)
 */
export function probeSpecOcc(visE, ratio) {
  return Math.min(1, Math.max(0, visE / Math.PI, ratio));
}

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** The light the probes are traced with, from the view's sun and hemisphere (world): divided by the sky's luminance. */
export function probeEnv(sun, hemi, out = { sun: [0, 0, 0], sunDir: [0, 1, 0], sky: [1, 1, 1], ground: [0.2, 0.2, 0.2] }) {
  const d = (out._d ??= new THREE.Vector3());
  if (sun) {
    d.copy(sun.position);
    if (sun.target) d.sub(sun.target.position);
    if (d.lengthSq() < 1e-12) d.set(0, 1, 0);
    d.normalize();
  } else d.set(0, 1, 0);
  out.sunDir[0] = d.x;
  out.sunDir[1] = d.y;
  out.sunDir[2] = d.z;
  const hi = hemi ? Math.max(0, hemi.intensity) : 1;
  const sky = hemi ? [hemi.color.r * hi, hemi.color.g * hi, hemi.color.b * hi] : [1, 1, 1];
  const ground = hemi ? [hemi.groundColor.r * hi, hemi.groundColor.g * hi, hemi.groundColor.b * hi] : [0.2, 0.2, 0.2];
  const si = sun ? Math.max(0, sun.intensity) : 0;
  const k = 1 / Math.max(1e-4, lum(sky));
  out.k = k; // (the near lights and the glowing voxels are put in the same units: × k)
  const sc = sun ? [sun.color.r, sun.color.g, sun.color.b] : [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    out.sky[c] = sky[c] * k;
    out.ground[c] = ground[c] * k;
    out.sun[c] = sc[c] * si * k;
  }
  return out;
}

/** Whether the light moved enough to trace every probe again: the sun past stepDeg, the sun against the sky past envStep. */
export function envMoved(a, b, stepDeg = 3, envStep = 0.15) {
  if (!a || !b) return true;
  const dot = a.sunDir[0] * b.sunDir[0] + a.sunDir[1] * b.sunDir[1] + a.sunDir[2] * b.sunDir[2];
  if (Math.acos(Math.min(1, Math.max(-1, dot))) > (stepDeg * Math.PI) / 180) return true;
  const sa = lum(a.sun), sb = lum(b.sun);
  if (Math.abs(sa - sb) > envStep * Math.max(0.05, sa, sb)) return true;
  for (let c = 0; c < 3; c++) if (Math.abs(a.sky[c] - b.sky[c]) > envStep || Math.abs(a.ground[c] - b.ground[c]) > envStep) return true;
  return false;
}

/** A voxel's see-through weight by material id (rules trace.seeThrough; the rest 1). */
export function seeThroughWeights(rules = RULES.trace) {
  const w = new Float32Array(MATERIALS.length).fill(1);
  MATERIALS.forEach((m, i) => {
    if (m.name in (rules.seeThrough ?? {})) w[i] = rules.seeThrough[m.name];
  });
  w[0] = 0;
  return w;
}

/**
 * The near lights for the probes from the light rig's candidates of the frame (render/lightRig.js: every stand-in
 * drawn and every one-off, given a slot or not): the strongest rules lights.max within the world's box (o its corner,
 * size m) and their reach, a flash (fading, or lasting less than lights.minTtl s) left out. 16 numbers each (as
 * probeTrace.js lightHit), world-local, × k (the sky's units).
 */
export function gatherLights(cands, o, size, k, R = RULES.lights) {
  const list = [];
  for (const c of [...(cands?.point ?? []), ...(cands?.spot ?? [])]) {
    const s = c.s;
    if (s.fade || (s.ttl > 0 && s.ttl < R.minTtl)) continue;
    const I = (s.now ?? s.intensity) * k;
    const col = s.color;
    const peak = I * Math.max(col.r, col.g, col.b);
    if (!(peak > R.minE)) continue;
    const decay = s.decay ?? 2;
    const cut = s.distance ?? s.range ?? 0;
    const reach = Math.min(R.maxReach, cut > 0 ? cut : Infinity, (peak / R.minE) ** (1 / Math.max(0.5, decay)));
    const p = [c.p.x - o.x, c.p.y - o.y, c.p.z - o.z];
    if (p.some((v, a) => v < -reach || v > size[a] + reach)) continue;
    const L = new Float32Array(16);
    L.set(p, 0);
    L.set([col.r * I, col.g * I, col.b * I, reach, decay, cut], 3);
    L[12] = -2;
    if (s.kind === 'spot') {
      const d = s.target?.matrixWorld ? [s.target.matrixWorld.elements[12] - c.p.x, s.target.matrixWorld.elements[13] - c.p.y, s.target.matrixWorld.elements[14] - c.p.z] : s.dir ? [s.dir[0] ?? s.dir.x, s.dir[1] ?? s.dir.y, s.dir[2] ?? s.dir.z] : [0, -1, 0];
      const dl = Math.hypot(...d) || 1;
      const co = Math.cos(s.angle ?? 0.5);
      L.set([d[0] / dl, d[1] / dl, d[2] / dl, co, Math.max(co + 1e-3, Math.cos((s.angle ?? 0.5) * (1 - (s.penumbra ?? 0))))], 9);
    }
    list.push([peak, L]);
  }
  list.sort((a, b) => b[0] - a[0]);
  const out = new Float32Array(16 * Math.min(R.max, list.length));
  for (let j = 0; j < out.length / 16; j++) out.set(list[j][1], 16 * j);
  return out;
}

/** Whether two light lists are the same for the probes (each light of either has its match in the other: probeTrace.js sameLight). */
export function sameLights(A, B, R = RULES.lights) {
  if (A.length !== B.length) return false;
  for (const [X, Y] of [[A, B], [B, A]])
    for (let a = 0; a < X.length; a += 16) {
      let ok = false;
      for (let b = 0; b < Y.length && !ok; b += 16) ok = sameLight(X, a, Y, b, R);
      if (!ok) return false;
    }
  return true;
}

const colorOf = (id) => MATERIALS[id]?.color ?? [0.5, 0.5, 0.5];
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * The probes of the view's world: their grid (ProbeGrid, in the scene), the trace grid built from the voxels a slice
 * a frame, the worker (or, without one, the tracing here), the texture. setTier(preset.probeGI), setWorld(world),
 * update(view) a frame (view: { camera, sun, hemi, root }).
 */
export class ProbeGI {
  constructor(scene, { off = false, worker = typeof Worker !== 'undefined' } = {}) {
    this.off = off;
    this.useWorker = worker;
    this.grid = new ProbeGrid();
    this.tier = PROBE_TIERS.lowest;
    this.world = null;
    this.res = [5, 2, 2];
    this.setTexture(this.res);
    writeHeader(this.data, this.res, null, { on: false });
    if (!off && scene) scene.add(this.grid);
    this.gen = 0;
    this.frames = 0;
    this.stats = { probes: 0, traced: 0, workerMs: 0, msPerProbe: 0, uploads: 0, bytes: this.data.byteLength, left: 0, grids: 0, gridMs: 0, failed: false };
    this.seeW = seeThroughWeights();
  }

  setTexture(res) {
    this.grid.texture?.dispose();
    this.res = res;
    this.grid.texture = makeAtlas(res);
    this.data = this.grid.texture.image.data;
    this.grid.resolution.set(res[0], res[1], res[2]);
  }

  /** The tier's numbers (render/quality.js TIER_SECTIONS.probeGI): a new grid if its spacing or size changed. */
  setTier(T) {
    if (!T) return;
    const was = this.tier;
    this.tier = T;
    if (was && was.on === T.on && was.spacing === T.spacing && was.maxProbes === T.maxProbes && was.rays === T.rays && was.reach === T.reach && was.sunReach === T.sunReach) {
      this.writeHeaderNow(); // (weighted, specOcc: the header only)
      return;
    }
    this.plan();
  }

  setWorld(world) {
    this.world = world ?? null;
    this.plan();
  }

  get active() {
    return !this.off && !!this.world && !!this.tier?.on && !this.stats.failed && !!this.probes;
  }

  writeHeaderNow() {
    const L = RULES.look;
    const T = this.tier ?? {};
    const on = !this.off && !!T.on && !!this.probes && !!this.filled && !this.stats.failed;
    writeHeader(this.data, this.res, this.open, { on, weighted: !!T.weighted, strength: L.strength, specOcc: T.specOcc ?? 0, factor: L.factor, normalOffset: L.normalOffset, leak: L.leak ?? 0 });
    this.grid.texture.needsUpdate = true;
  }

  /** The probes' grid laid over the world at the tier's spacing; every probe to be traced. */
  plan() {
    this.gen++;
    this.inflight = false;
    this.builder = null;
    this.builtVersion = -1;
    this.lastEnv = null;
    this.filled = false;
    this.open = null;
    this.sentLights = new Float32Array(0);
    this.lightsAt = -Infinity;
    this.emitScan = null;
    this.emitAt = -Infinity;
    this.sentEmit = new Map();
    const w = this.world;
    if (this.off || !w || !this.tier?.on || !w.size || !w.nx) {
      this.probes = null;
      if (this.res.join() !== '5,2,2') this.setTexture([5, 2, 2]);
      this.writeHeaderNow();
      return;
    }
    const T = this.tier;
    this.probes = planProbes(w.size, T.spacing, T.maxProbes);
    const res = this.probes.res;
    const P = res[0] * res[1] * res[2];
    this.setTexture(res);
    this.sh = new Float32Array(P * PROBE_FLOATS);
    this.valid = new Uint8Array(P).fill(1);
    this.invalid = new Set();
    this.dirs = fibonacciSphere(Math.max(4, T.rays | 0));
    this.f = traceCellVoxels([w.nx, w.ny, w.nz], w.h, Math.min(...this.probes.spacing), RULES.trace.div, RULES.trace.maxCells);
    this.stats.probes = P;
    this.stats.bytes = this.data.byteLength;
    const setup = { type: 'setup', probes: { res, spacing: this.probes.spacing }, tier: { rays: T.rays, reach: T.reach, sunReach: T.sunReach }, rules: { ...RULES.trace, lights: RULES.lights } };
    if (this.useWorker) {
      if (!this.worker) {
        try {
          this.worker = new Worker(new URL('./probeGI.worker.js', import.meta.url), { type: 'module' });
          this.worker.onmessage = (e) => this.onDone(e.data);
          this.worker.onerror = (e) => this.fail(e);
        } catch (e) {
          this.worker = null;
          this.useWorker = false;
        }
      }
    }
    if (this.worker) this.worker.postMessage(setup);
    else {
      this.tracer = new ProbeTracer();
      this.tracer.setup(setup.probes, setup.tier, setup.rules);
    }
    this.writeHeaderNow();
  }

  /** The worker failed: the old ambient (the header off), said once. */
  fail(e) {
    if (!this.stats.failed) console.warn('probeGI: the probes are off (the old ambient)', e?.message ?? e);
    this.stats.failed = true;
    this.writeHeaderNow();
  }

  /** Every probe as the open sky (the old ambient) until it is traced. */
  fillOpen() {
    const P = this.valid.length;
    const one = new Float32Array(PROBE_FLOATS);
    one.set(this.open, 0);
    one[12] = 4 * Math.PI * 0.282095; // (the visibility of a probe that sees the whole sky)
    one[16] = one[17] = one[18] = BOX_OPEN; // (its free box open: the leak test passes it)
    for (let i = 0; i < P; i++) this.sh.set(one, i * PROBE_FLOATS);
    // (every texel of each page the same: its four halves made once, the padding slices with them)
    const half = Uint16Array.from(one, (v) => THREE.DataUtils.toHalfFloat(v));
    const [W, H] = this.res;
    const slice = W * H * 4;
    const Pz = this.res[2] + 2;
    for (let p = 0; p < PROBE_PAGES; p++)
      for (let t = p * Pz * slice, end = (p + 1) * Pz * slice; t < end; t += 4) {
        this.data[t] = half[p * 4];
        this.data[t + 1] = half[p * 4 + 1];
        this.data[t + 2] = half[p * 4 + 2];
        this.data[t + 3] = half[p * 4 + 3];
      }
    this.filled = true;
  }

  /** A batch back from the tracer: the probes written, those in a solid filled from their neighbours. */
  onDone(m) {
    if (m.type !== 'done' || m.gen !== this.gen) return;
    this.inflight = false;
    const n = m.idx.length;
    this.stats.left = m.left;
    if (!n || !this.sh) return;
    this.stats.traced += n;
    this.stats.workerMs = m.ms;
    this.stats.msPerProbe = m.ms / n;
    const touched = new Set();
    for (let k = 0; k < n; k++) {
      const i = m.idx[k];
      this.sh.set(m.sh.subarray(k * PROBE_FLOATS, (k + 1) * PROBE_FLOATS), i * PROBE_FLOATS);
      this.valid[i] = m.valid[k];
      if (m.valid[k]) this.invalid.delete(i);
      else this.invalid.add(i);
      touched.add(i);
    }
    if (this.invalid.size) {
      const list = [...this.invalid];
      dilateInvalid(this.sh, this.valid, this.res, list);
      for (const i of list) touched.add(i);
    }
    for (const i of touched) writeProbe(this.data, this.res, i, this.sh, i * PROBE_FLOATS, this.valid[i]);
    this.texDirty = true;
  }

  /** A frame: the light looked at, the trace grid built a slice, a batch asked for, the texture sent at most every uploadMs. */
  update(view) {
    this.frames++;
    if (!this.active) return;
    const U = RULES.update;
    const w = this.world;
    const t = now();
    // (the grid's box in the scene: the world's root moved with it)
    const root = view.root;
    const o = (this._o ??= new THREE.Vector3());
    if (root) o.setFromMatrixPosition(root.matrixWorld);
    else o.set(0, 0, 0);
    this.grid.boundingBox.min.copy(o);
    this.grid.boundingBox.max.set(o.x + w.size[0], o.y + w.size[1], o.z + w.size[2]);
    // the light: traced again when the sun or the sky's balance moved
    const env = probeEnv(view.sun, view.hemi, (this._env ??= { sun: [0, 0, 0], sunDir: [0, 1, 0], sky: [1, 1, 1], ground: [0.2, 0.2, 0.2] }));
    if (envMoved(this.lastEnv, env, U.sunStepDeg, U.envStep)) {
      this.lastEnv = JSON.parse(JSON.stringify({ sun: env.sun, sunDir: env.sunDir, sky: env.sky, ground: env.ground }));
      this.open = openSH(this.dirs, this.lastEnv);
      if (!this.filled) this.fillOpen();
      if (this.worker) this.worker.postMessage({ type: 'env', env: this.lastEnv, all: true });
      else this.tracer.setEnv(this.lastEnv, true);
      this.writeHeaderNow();
    }
    // the voxels: the trace grid built again when they changed (at most every rebuildS), a slice of solids a frame
    if (!this.builder && w.geomVersion !== this.builtVersion && t - (this.builtAt ?? -Infinity) >= U.rebuildS * 1000) {
      this.builder = new TraceGridBuilder(w, this.f, this.seeW, colorOf, RULES.trace.invalid);
      this.builder.version = w.geomVersion;
      this.builder.t0 = t;
      this.builder.ms = 0;
    }
    if (this.builder) {
      const b0 = now();
      const done = this.builder.step(U.sliceSolids);
      this.builder.ms += now() - b0;
      if (done) {
        const G = this.builder.result();
        this.builtVersion = this.builder.version;
        this.builtAt = t;
        this.stats.grids++;
        this.stats.gridMs = this.builder.ms;
        this.stats.cells = G.occ.length;
        this.builder = null;
        if (this.worker) this.worker.postMessage({ type: 'grid', G, reach: U.dirtyReach, all: U.dirtyAll }, [G.occ.buffer, G.alb.buffer]);
        else this.tracer.setGrid(G, { dirtyReach: U.dirtyReach, dirtyAll: U.dirtyAll });
        this.gridSent = true;
      }
    }
    // the near lights (the fire, the torches, the lamps: the light rig's) and the glowing voxels, in the sky's units
    if (this.gridSent && t - this.lightsAt >= RULES.lights.everyS * 1000) {
      this.lightsAt = t;
      const L = gatherLights(view.lightRig?.cands, o, w.size, env.k ?? 1);
      if (!sameLights(L, this.sentLights)) {
        this.sentLights = L;
        this.stats.lights = L.length / 16;
        if (this.worker) this.worker.postMessage({ type: 'lights', L });
        else this.tracer.setLights(L);
      }
    }
    if (this.gridSent) this.scanEmit(w, t, env.k ?? 1);
    // a batch: the tier's budget a frame since the last (one in flight; at most four frames' worth)
    if (this.gridSent && !this.inflight) {
      const frames = Math.max(1, Math.min(4, this.frames - (this.tickFrame ?? this.frames - 1)));
      const n = (this.tier.budget | 0) * frames;
      const cam = view.camera ? [view.camera.position.x - o.x, view.camera.position.y - o.y, view.camera.position.z - o.z] : [0, 0, 0];
      this.tickFrame = this.frames;
      if (n > 0) {
        if (this.worker) {
          this.inflight = true;
          this.worker.postMessage({ type: 'tick', n, cam, gen: this.gen });
        } else {
          const r = this.tracer.tick(n, cam);
          if (r) this.onDone({ type: 'done', ...r, gen: this.gen });
        }
      }
    }
    if (this.texDirty && t - (this.uploadAt ?? -Infinity) >= U.uploadMs) {
      this.grid.texture.needsUpdate = true;
      this.texDirty = false;
      this.uploadAt = t;
      this.stats.uploads++;
    }
  }

  /**
   * The glowing voxels (hot: lava, embers, a red-hot beam) gathered into the trace grid's cells, a slice of the world's
   * solids a frame (rules emit.slice), a pass every emit.everyS s; the cells whose glow changed sent to the tracer.
   * A voxel's glow as the voxels' shader has it (render/voxels.js shadeVoxel: blackbody × the material's emissivity).
   */
  scanEmit(w, t, k) {
    const E = RULES.emit;
    if (!w.temp || !w.solids) return;
    if (!this.emitScan) {
      if (t - this.emitAt < E.everyS * 1000) return;
      this.emitScan = { k: 0, acc: new Map() };
    }
    const S = this.emitScan, f = this.f, { nx, ny, mat, temp, skin, char, flags, solids } = w;
    const cx = Math.ceil(w.nx / f), cy = Math.ceil(w.ny / f);
    const end = w.solidCount ?? solids.length;
    const stop = Math.min(end, S.k + E.slice);
    const bb = (this._bb ??= [0, 0, 0]), bc = (this._bc ??= [0, 0, 0]);
    for (let q = S.k; q < stop; q++) {
      const i = solids[q];
      const T = skin && skin[i] > temp[i] ? skin[i] : temp[i];
      if (!(T > E.minT)) continue;
      const m = mat[i];
      if (!m) continue;
      blackbody(T, bb);
      // (lava open to the air: crusted over but for its cracks, as the voxels' shader draws it)
      if (flags && flags[i] & F_LIQUID && MATERIALS[m]?.crust && !mat[i + nx]) {
        blackbody(Math.min(T, 560 + (T - 1100) * 0.8), bc);
        for (let c = 0; c < 3; c++) bb[c] = bb[c] * E.crack + bc[c] * (1 - E.crack);
      }
      const g = GLOW_EPS[m] + GLOW_OX[m] * (char ? char[i] : 0);
      const x = i % nx, r = (i - x) / nx, y = r % ny, z = (r - y) / ny;
      const c = ((x / f) | 0) + cx * (((y / f) | 0) + cy * ((z / f) | 0));
      const a = S.acc.get(c) ?? [0, 0, 0];
      for (let ch = 0; ch < 3; ch++) a[ch] += bb[ch] * g;
      S.acc.set(c, a);
    }
    S.k = stop;
    if (stop < end) return;
    // (a cell's radiance: its glowing voxels over a face of it, in the sky's units)
    this.emitScan = null;
    this.emitAt = t;
    const area = f * f;
    const now = new Map();
    for (const [c, a] of S.acc) {
      const e = a.map((v) => (Math.min(v / area, E.maxGlow) * k));
      if (e[0] + e[1] + e[2] > E.minE) now.set(c, e);
    }
    let changed = now.size !== this.sentEmit.size;
    for (const [c, e] of now) {
      if (changed) break;
      const p = this.sentEmit.get(c);
      const a = e[0] + e[1] + e[2], b = p ? p[0] + p[1] + p[2] : 0;
      if (!p || Math.abs(a - b) > E.step * Math.max(a, b)) changed = true;
    }
    if (!changed) return;
    this.sentEmit = now;
    this.stats.glowCells = now.size;
    const cells = Int32Array.from(now.keys());
    const rgb = new Float32Array(cells.length * 3);
    let j = 0;
    for (const e of now.values()) rgb.set(e, 3 * j++);
    if (this.worker) this.worker.postMessage({ type: 'emit', cells, rgb, reach: E.reach, step: E.step }, [cells.buffer, rgb.buffer]);
    else this.tracer.setEmit(cells, rgb, E.reach, E.step);
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
    this.grid.removeFromParent();
    this.grid.texture?.dispose();
  }
}
