import * as THREE from 'three';
import RULES from '../files/rules/caustics.json' with { type: 'json' };
import { waterOptics, effectiveTurbidity } from './waterOptics.js';
import { MAT } from '../sim/materials.js';

/**
 * Caustics on what is under and above the water (FEAT-370, WP-CAUSTICS; docs/engine/rendering/caustics.md; the numbers:
 * src/files/rules/caustics.json).
 *
 * Under the surface the waves focus the sun's light into a moving net of bright lines on whatever lies there (the bed of a
 * lake shore, a river, the harbour, the shallow sea; legs wading, stones, hulls); over it the surface throws the sun back
 * up as a faint flicker on hulls, quay walls and bridge undersides close above it. Both are light, not paint: one named
 * addition to three's lights chunk (the directional lights' loop), as the probes' (render/probeGI.js) and the aerial
 * perspective's (render/aerialPerspective.js) are to theirs, so every lit material gets it with no patch of its own and no
 * program key changed:
 *
 *  - under: each directional light's colour × caUnder (1 + fade × (gain × net − dim)) where the point is under a water's
 *    level, the net sampled where the light's ray, bent by Snell's law, came through the surface; fading in below the
 *    waterline, out with depth by the water's attenuation (its turbidity, clarity, a stirred shore's silt) and with the
 *    eye's distance; on the open sea the net carried and focused by the actual swells (render/ocean.js SEA_WAVES), the
 *    waterline riding them; inland the tiled net (render/waterOptics.js wCaustic's), quicker in the wind;
 *  - above: a second light, the sun mirrored in the water's level (its unshadowed colour: it comes off the water) × the
 *    water's Fresnel at the sun's angle × a softer, larger net, fading with the height over the water.
 *
 * Where the water is: CA.caData, one vec4 array on every lit ShaderLib program by reference (three's clone keeps a
 * Float32Array), its header (on, clock, the window, the sea, the swells) and a window of cells round the eye, each the
 * highest water level in it (the inland water's columns: render/waterSurface.js InlandWaterRenderer.columns; the sea's
 * level tagged + SEA_TAG where the ground is under the open sea, or outside the place), moved by whole cells.
 *
 *   installCaustics(chunks, lib)   the chunk and the uniform (once; idempotent; at load). A ShaderMaterial of its own
 *                                  uniforms with three's lights chunk reads caData 0: off.
 *   CA_GLSL                        the pars (caData, caNet, caLevel, caSwell, caFar, caUnder, caAbove, caHand)
 *   CAUSTICS                       { caData } (the array), HEAD (the header's vec4s), G (cells a side), N (its length)
 *   Caustics                       the per-frame side: setTier(t), update({ world, columns, version, eye, origin, time,
 *                                  water, wind, sea }) (render/view.js updateWater)
 *   causticNet, underFactor, aboveFactor, fresnelUp, farFade, swellFocus, waterAtten, causticTier: the same sums in JS
 *                                  (the tests; the WebGPU port, render/tslCaustics.js, follows the GLSL)
 *
 * Only opaque materials take them (three's OPAQUE: a water's surface, glass, smoke are transparent; the inland water's
 * surface, opaque, is marked CA_SKIP and userData.noCaustics). The water's own shaders hand over: the inland surface (render/waterSurface.js) and the floors under the sea (addUnderwater)
 * drew the net themselves on the floor; where these caustics reach (caHand: on, in the window, within far of the eye) theirs
 * fades out, so it is never drawn twice; off (low, lowest), they draw it as before.
 */
export const CAUSTIC_RULES = RULES;
const W = RULES.window, U = RULES.under, S = RULES.sea, A = RULES.above;
export const G = W.cells;
export const WAVES = S.waves;
export const HEAD = 4 + WAVES;
export const N = HEAD + Math.ceil((G * G) / 4);
/** A cell's value: the water's level (m, the scene's), + SEA_TAG on the open sea, NONE where there is no water. */
export const SEA_TAG = 10000;
export const NONE = -10000;

export const CAUSTICS = { caData: new Float32Array(N * 4) };

const f = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));

/* ------------------------------------------------------------------ the sums in JS ------------------------------------------------------------------ */

/** The tier's caustics (render/quality.js TIER_SECTIONS.caustics): { on, above, k }. */
export const causticTier = (name) => RULES.tiers[name] ?? RULES.tiers.high;

const TAU = 6.283185;
const wrap = (v) => v - TAU * Math.floor(v / TAU);
/**
 * The net (render/waterOptics.js wCaustic, made tileable: its point taken round a tile, as the net it comes from was made,
 * so its lines are as fine everywhere), its lines' power sharp, × boost: 0..1 at x, z (m), time t, a tile tile m across.
 */
export function causticNet(x, z, t, tile = U.tile, sharp = U.sharp) {
  const px = wrap((x / tile) * TAU) - 250, pz = wrap((z / tile) * TAU) - 250;
  let ix = px, iz = pz, c = 1;
  for (let n = 0; n < 3; n++) {
    const tt = t * 0.55 * (1 - 3.5 / (n + 1));
    const nx = px + Math.cos(tt - ix) + Math.sin(tt + iz);
    const nz = pz + Math.sin(tt - iz) + Math.cos(tt + ix);
    ix = nx;
    iz = nz;
    c += 1 / Math.hypot(px / (Math.sin(ix + tt) / 0.006), pz / (Math.cos(iz + tt) / 0.006));
  }
  c /= 3;
  c = 1.17 - Math.pow(c, 1.4);
  return Math.max(0, Math.min(1, Math.pow(Math.abs(c), sharp) * U.boost));
}

/** The water's attenuation for the net (1/m): absorbed green plus scattered, deep and the stirred shore's extra (× exp(−d/3)). */
export function waterAtten({ clarity = 0.9, turbidity = 0, grease = 0, turbulence = 0 } = {}) {
  const at = (t) => {
    const O = waterOptics({ clarity, turbidity: t, grease });
    return O.absorb[1] + O.scatter;
  };
  const deep = at(effectiveTurbidity(turbidity, turbulence, Infinity));
  const shore = at(effectiveTurbidity(turbidity, turbulence, 0)) - deep;
  return { deep, shore };
}

/** Out with the eye's distance (m): 1 to near, 0 past far. */
export function farFade(dist, near = U.near, far = U.far) {
  const t = Math.max(0, Math.min(1, (dist - near) / Math.max(1e-6, far - near)));
  return 1 - t * t * (3 - 2 * t);
}
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The fade of the net d m under the surface (0..1): in over fadeIn, out by the water's attenuation (att: waterAtten), × the
 * eye's distance's and the tier's k. The light there: 1 + fade × (gain × net − dim) (underFactor).
 */
export function underFade(d, att = { deep: 0.1, shore: 0 }, { k = 1, dist = 0 } = {}) {
  if (!(d > 0) || k <= 0) return 0;
  const a = att.deep + att.shore * Math.exp(-d / 3);
  return smooth(0, U.fadeIn, d) * Math.exp(-d * a * U.attK) * farFade(dist) * k;
}
/** The direct light's factor under the water: d m deep, net 0..1 there. */
export const underFactor = (d, net, att, o) => 1 + underFade(d, att, o) * (U.gain * net - U.dim);
/** The net's blur d m deep (its share mixed towards its mean): 0 at the surface, blur by blurDepth. */
export const underBlur = (d) => U.blur * Math.max(0, Math.min(1, d / U.blurDepth));

/** The share of the sun's light the water mirrors with the sun sunY (the sine of its elevation) high (Schlick, f0). */
export const fresnelUp = (sunY) => A.f0 + (1 - A.f0) * Math.pow(1 - Math.max(0, Math.min(1, sunY)), 5);

/**
 * The mirrored light's strength on a point h m over the water (× its unshadowed sun colour): 0 under the water, past maxH,
 * the sun under 0.03 or the tier without it; the net 0..1 where the light came off the water.
 */
export function aboveFactor(h, sunY, net, { k = 1, above = true, dist = 0 } = {}) {
  if (!above || k <= 0 || !(h > 0) || h > A.maxH || sunY < 0.03) return 0;
  return A.strength * k * fresnelUp(sunY) * (A.base + A.gain * net) * Math.exp(-h / A.height) * farFade(dist);
}

/**
 * The swells' focus on a floor d m down (1 / |det J|, J = I + c H, c = d (1 − 1/1.333), H the surface's Hessian (hxx, hxz,
 * hzz)), at most focusMax: > 1 under a crest (a convex lens), < 1 under a trough.
 */
export function swellFocus(d, H) {
  const c = Math.max(0, d) * (1 - 1 / 1.333);
  const det = (1 + c * H[0]) * (1 + c * H[2]) - c * c * H[1] * H[1];
  return Math.min(S.focusMax, 1 / Math.max(Math.abs(det), 1e-3));
}

/* ------------------------------------------------------------------ the GLSL ------------------------------------------------------------------ */

/** The pars (after three's lights pars): the uniform and the sums. CA_ON marks it for the water's own shaders. */
export const CA_GLSL = /* glsl */ `
// FEAT-370: caustics under and above the water (render/caustics.js)
#define CA_ON
uniform vec4 caData[ ${N} ];
float caCell( int k ) {
	vec4 v = caData[ ${HEAD} + k / 4 ];
	return dot( v, vec4( equal( ivec4( k - ( k / 4 ) * 4 ), ivec4( 0, 1, 2, 3 ) ) ) );
}
// the water's level over xz (< -9000: none); sea 1 on the open sea
float caLevel( vec2 xz, out float sea ) {
	sea = 0.0;
	vec2 g = ( xz - caData[ 1 ].xy ) * caData[ 1 ].w;
	if ( caData[ 1 ].w <= 0.0 || g.x < 0.0 || g.y < 0.0 || g.x >= ${f(G)} || g.y >= ${f(G)} ) return ${f(NONE)};
	float v = caCell( int( g.x ) + ${G} * int( g.y ) );
	if ( v > ${f(SEA_TAG / 2)} ) { sea = 1.0; v -= ${f(SEA_TAG)}; }
	return v;
}
// the open sea's swells at xz (render/ocean.js SEA_WAVES, the first ${WAVES}): x the rise, yz its slope; H: hxx, hxz, hzz
vec3 caSwell( vec2 xz, out vec3 H ) {
	vec3 o = vec3( 0.0 );
	H = vec3( 0.0 );
	vec2 q = xz + caData[ 3 ].yz;
	for ( int k = 0; k < ${WAVES}; k ++ ) {
		vec4 w = caData[ 4 + k ];
		float kk = max( w.z, 1e-5 );
		float ph = kk * dot( w.xy, q ) - sqrt( kk * 9.81 ) * caData[ 3 ].x + float( k ) * 1.7;
		float s = sin( ph ), c = cos( ph );
		o += vec3( w.w * s, w.w * kk * c * w.xy );
		H -= w.w * kk * kk * s * vec3( w.x * w.x, w.x * w.y, w.y * w.y );
	}
	return o;
}
// the net (render/waterOptics.js wCaustic, tileable: a tile tile m across), × boost
float caNet( vec2 xz, float t, float tile ) {
	vec2 p = mod( xz * ( 6.283185 / tile ), 6.283185 ) - 250.0;
	vec2 ip = p;
	float c = 1.0;
	for ( int n = 0; n < 3; n ++ ) {
		float tt = t * 0.55 * ( 1.0 - 3.5 / float( n + 1 ) );
		ip = p + vec2( cos( tt - ip.x ) + sin( tt + ip.y ), sin( tt - ip.y ) + cos( tt + ip.x ) );
		c += 1.0 / length( vec2( p.x / ( sin( ip.x + tt ) / 0.006 ), p.y / ( cos( ip.y + tt ) / 0.006 ) ) );
	}
	c /= 3.0;
	c = 1.17 - pow( c, 1.4 );
	return clamp( pow( abs( c ), ${f(U.sharp)} ) * ${f(U.boost)}, 0.0, 1.0 );
}
float caFar( vec3 P ) { return 1.0 - smoothstep( ${f(U.near)}, ${f(U.far)}, distance( P, cameraPosition ) ); }
// how much of the water's own net these caustics take over at P (the water's shaders: theirs × 1 − this)
float caHand( vec3 P ) {
	float sea;
	return step( 1e-4, caData[ 0 ].x ) * step( -9000.0, caLevel( P.xz, sea ) ) * caFar( P );
}
// P stepped out along its normal's horizontal (a quay's face, a hull's side: the water's cell, not the land's)
vec2 caOut( vec3 P, vec3 N ) {
	float l = length( N.xz );
	return P.xz + ( l > 0.2 ? N.xz / l : vec2( 0.0 ) ) * ${f(A.nudge)} / max( caData[ 1 ].w, 1e-4 );
}
// the direct light's factor under the water: P the point, N its normal, L towards the light (world)
float caUnder( vec3 P, vec3 N, vec3 L ) {
	if ( caData[ 0 ].x <= 0.0 ) return 1.0;
	float ex = caFar( P );
	if ( ex <= 0.0 ) return 1.0;
	float sea;
	float lv = caLevel( caOut( P, N ), sea );
	if ( lv < -9000.0 ) return 1.0;
	vec3 H = vec3( 0.0 ), sw = vec3( 0.0 );
	if ( sea > 0.5 ) { sw = caSwell( P.xz, H ); lv += sw.x; }
	float d = lv - P.y;
	if ( d <= 0.0 ) return 1.0;
	// (where the light's ray, bent into the water, came through the surface)
	vec2 lh = L.xz / 1.333;
	float ly = sqrt( max( 0.05, 1.0 - dot( lh, lh ) ) );
	vec2 q = P.xz + lh / ly * d;
	float att = caData[ 2 ].z + caData[ 2 ].w * exp( - d / 3.0 );
	float fade = smoothstep( 0.0, ${f(U.fadeIn)}, d ) * exp( - d * att * ${f(U.attK)} ) * ex * caData[ 0 ].x;
	float bl = ${f(U.blur)} * clamp( d / ${f(U.blurDepth)}, 0.0, 1.0 );
	float t = caData[ 0 ].y * ${f(U.speed)} * caData[ 0 ].w;
	float net;
	if ( sea > 0.5 ) {
		// (the open sea: the net carried by the swells' slope, brighter under a crest's focus)
		float c = d * 0.24981;
		float det = ( 1.0 + c * H.x ) * ( 1.0 + c * H.z ) - c * c * H.y * H.y;
		net = mix( caNet( q - c * sw.yz, t, ${f(U.tile)} ), ${f(U.mean)}, bl ) * min( ${f(S.focusMax)}, 1.0 / max( abs( det ), 1e-3 ) );
	} else net = mix( caNet( q, t, ${f(U.tile)} ), ${f(U.mean)}, bl );
	return 1.0 + fade * ( ${f(U.gain)} * net - ${f(U.dim)} );
}
// the mirrored light's strength at P over the water (× the light's unshadowed colour)
float caAbove( vec3 P, vec3 N, vec3 L ) {
	if ( caData[ 0 ].x <= 0.0 || caData[ 0 ].z < 0.5 || L.y < 0.03 ) return 0.0;
	float ex = caFar( P );
	if ( ex <= 0.0 ) return 0.0;
	float sea;
	vec2 po = caOut( P, N );
	float lv = caLevel( po, sea );
	if ( lv < -9000.0 ) return 0.0;
	float h = P.y - lv;
	if ( h <= 0.0 || h > ${f(A.maxH)} ) return 0.0;
	// (where on the water the sun's light comes off towards P: water there too)
	vec2 q = P.xz + L.xz / L.y * h;
	if ( caLevel( q + po - P.xz, sea ) < -9000.0 ) return 0.0;
	float R = ${f(A.f0)} + ${f(1 - A.f0)} * pow( 1.0 - L.y, 5.0 );
	float net = mix( caNet( q, caData[ 0 ].y * ${f(A.speed)} * caData[ 0 ].w, ${f(A.tile)} ), ${f(U.mean)}, ${f(A.blur)} );
	return ${f(A.strength)} * caData[ 0 ].x * R * ( ${f(A.base)} + ${f(A.gain)} * net ) * exp( - h / ${f(A.height)} ) * ex;
}
`;

const DIR_START = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
const DIR_INFO = 'getDirectionalLightInfo( directionalLight, directLight );';
const RE_DIRECT = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const MARK = 'caUnder(';

/** Before the directional lights' loop: the point and its normal in the world, the mirrored light (declared once: the loop is unrolled). */
export const CA_DECL = /* glsl */ `
	#if defined( OPAQUE ) && ! defined( CA_SKIP )
	vec3 caP = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
	vec3 caN = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz;
	vec3 caCol = vec3( 0.0 );
	vec3 caLw = vec3( 0.0, 1.0, 0.0 );
	float caA = 0.0;
	IncidentLight caR;
	#endif
`;
const CA_INFO = `
		#if defined( OPAQUE ) && ! defined( CA_SKIP )
		caCol = directLight.color; // (the caustics: the light unshadowed, render/caustics.js)
		caLw = ( vec4( directLight.direction, 0.0 ) * viewMatrix ).xyz;
		#endif`;
const CA_BEFORE = `#if defined( OPAQUE ) && ! defined( CA_SKIP )
		directLight.color *= caUnder( caP, caN, caLw ); // (FEAT-370: the net under the water)
		#endif
		`;
const CA_AFTER = `
		#if defined( OPAQUE ) && ! defined( CA_SKIP )
		caA = caAbove( caP, caN, caLw ); // (FEAT-370: the sun mirrored off the water onto what is over it)
		if ( caA > 0.0 ) {
			caR.direction = normalize( ( viewMatrix * vec4( caLw.x, - caLw.y, caLw.z, 0.0 ) ).xyz );
			caR.color = caCol * caA;
			caR.visible = true;
			RE_Direct( caR, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		}
		#endif`;

/** The lights chunk with the caustics in its directional loop (pure: the text in, the text out; null when an anchor is missing). */
export function withCaustics(begin) {
  if (begin.includes(MARK)) return begin;
  const a = begin.indexOf(DIR_START);
  if (a < 0) return null;
  const info = begin.indexOf(DIR_INFO, a);
  const re = begin.indexOf(RE_DIRECT, a);
  if (info < 0 || re < 0 || re < info) return null;
  const head = a + DIR_START.length;
  const reEnd = re + RE_DIRECT.length;
  return begin.slice(0, head) + '\n' + CA_DECL + begin.slice(head, info + DIR_INFO.length) + CA_INFO + begin.slice(info + DIR_INFO.length, re) + CA_BEFORE + RE_DIRECT + CA_AFTER + begin.slice(reEnd);
}

/** three's lights chunk and its pars given the caustics, caData on every lit ShaderLib program by reference (once). */
export function installCaustics(chunks = THREE.ShaderChunk, lib = THREE.ShaderLib) {
  const begin = chunks.lights_fragment_begin;
  if (!begin || !chunks.lights_pars_begin) return false;
  if (!begin.includes(MARK)) {
    const next = withCaustics(begin);
    if (!next) return false;
    chunks.lights_fragment_begin = next;
  }
  if (!chunks.lights_pars_begin.includes('caLevel(')) chunks.lights_pars_begin += CA_GLSL;
  for (const k of Object.keys(lib ?? {})) {
    const Un = lib[k]?.uniforms;
    if (!Un?.directionalLights) continue;
    Un.caData = { value: CAUSTICS.caData };
  }
  return true;
}
export const CAUSTICS_INSTALLED = installCaustics();

/* ------------------------------------------------------------------ the frame's side ------------------------------------------------------------------ */

/**
 * The water's coarse levels of a place, by cell (m): Map 'i,j' → the highest level there (the scene's local y), and the
 * sea's cells (the ground under the open sea's level, or the hull's footprint's outside): computed when the water changes.
 *  columns: the inland water's (InlandWaterRenderer.columns: Map → { cx, cz, y, depth }), h the voxel's size.
 */
export function coarseWater(world, columns, cell = W.cell) {
  const levels = new Map();
  const h = world?.h ?? 1;
  for (const C of columns?.values?.() ?? []) {
    const k = `${Math.floor(((C.cx + 0.5) * h) / cell)},${Math.floor(((C.cz + 0.5) * h) / cell)}`;
    const lv = (C.y + 1) * h;
    if (!(levels.get(k) >= lv)) levels.set(k, lv);
  }
  const s = world?.sea && !world.vacuum && Number.isFinite(world.sea.level) ? world.sea : null;
  const sea = new Set();
  if (s && world.colTop && !(s.box && s.box[2] - s.box[0] > 0.01)) {
    const { nx, nz, ny, mat, colTop } = world;
    const water = MAT.water;
    for (let cz = 0; cz < nz; cz++)
      for (let cx = 0; cx < nx; cx++) {
        let y = colTop[cx + nx * cz];
        if (water != null && mat) while (y >= 0 && mat[cx + nx * (y + ny * cz)] === water) y--;
        if ((y + 1) * h < s.level - 0.05) sea.add(`${Math.floor(((cx + 0.5) * h) / cell)},${Math.floor(((cz + 0.5) * h) / cell)}`);
      }
  }
  return { levels, sea, cell, h, size: [(world?.nx ?? 0) * h, (world?.nz ?? 0) * h], seaLevel: s?.level ?? null, box: s?.box && s.box[2] - s.box[0] > 0.01 ? s.box : null };
}

/** A cell's value at (i, j) (the coarse cells' indices, local): the inland level, the sea's (+ SEA_TAG), or NONE. */
export function cellValue(cw, i, j) {
  const k = `${i},${j}`;
  const lv = cw.levels.get(k);
  if (cw.seaLevel != null) {
    const cx = (i + 0.5) * cw.cell, cz = (j + 0.5) * cw.cell;
    const out = cx < 0 || cz < 0 || cx >= cw.size[0] || cz >= cw.size[1];
    const B = cw.box;
    const isSea = B ? !(cx > B[0] && cx < B[2] && cz > B[1] && cz < B[3]) : out || cw.sea.has(k);
    if (isSea && !(lv > cw.seaLevel)) return cw.seaLevel + SEA_TAG;
  }
  return lv ?? NONE;
}

/**
 * The window round the eye (local x, z), into the array's cells: its corner (local, whole cells) and the values.
 * dy: the place's height in the scene (its levels shifted by it). → [i0, j0] the corner's cell.
 */
export function fillWindow(out, cw, eye, dy = 0, base = HEAD * 4) {
  const i0 = Math.floor(eye[0] / cw.cell) - G / 2, j0 = Math.floor(eye[1] / cw.cell) - G / 2;
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const v = cellValue(cw, i0 + i, j0 + j);
      out[base + i + G * j] = v === NONE ? NONE : v + dy;
    }
  return [i0, j0];
}

/** The caustics' per-frame side: the tier, the clock, the water's window, the sea's swells (render/view.js updateWater). */
export class Caustics {
  constructor(data = CAUSTICS.caData) {
    this.data = data;
    this.tier = causticTier('high');
    this.cw = null;
    this.key = '';
    this.corner = null;
    data.fill(0);
    for (let k = HEAD * 4; k < data.length; k++) data[k] = NONE;
  }

  setTier(t) {
    this.tier = t ?? causticTier('high');
  }

  /**
   * o: world, columns (the inland water's), version (when they change), eye [x, z] (local), origin [x, y, z] (the place in
   * the scene), time (s), water (the weather's water settings: render/waterOptics.js waterSettings), wind (m/s),
   * sea { waves: [Vector4 …], time, origin: Vector2, on } (render/ocean.js SEA_WAVES' values).
   */
  update(o = {}) {
    const D = this.data, T = this.tier;
    const on = !!T?.on && !!o.world;
    D[0] = on ? (T.k ?? 1) : 0;
    D[1] = o.time ?? 0;
    D[2] = on && T.above ? 1 : 0;
    D[3] = 1 + Math.min(S.windMax - 1, S.windSpeed * Math.max(0, o.wind ?? 0));
    if (!on) return false;
    const w = o.world;
    const key = `${o.version ?? 0}|${w.geomVersion ?? 0}|${w.sea?.level ?? ''}|${w.sea?.box ?? ''}`;
    // (again when the water changes: the inland water's columns at once, a voxel edit at most twice a second)
    const t = o.time ?? 0;
    const due = !this.cw || this.worldRef !== w || o.version !== this.version || Math.abs(t - (this.builtAt ?? -1e9)) >= 0.5;
    if ((key !== this.key || this.worldRef !== w) && due) {
      this.key = key;
      this.version = o.version;
      this.builtAt = t;
      this.worldRef = w;
      this.cw = coarseWater(w, o.columns);
      this.corner = null;
    }
    const [ox, oy, oz] = o.origin ?? [0, 0, 0];
    const eye = o.eye ?? [0, 0];
    const cell = this.cw.cell;
    const ci = Math.floor(eye[0] / cell), cj = Math.floor(eye[1] / cell);
    const ck = `${ci},${cj},${oy}`;
    if (ck !== this.corner) {
      this.corner = ck;
      const [i0, j0] = fillWindow(D, this.cw, eye, oy);
      D[4] = ox + i0 * cell;
      D[5] = oz + j0 * cell;
      D[6] = cell;
      D[7] = 1 / cell;
    }
    // the sea and the water's attenuation
    const att = waterAtten(o.water ?? {});
    D[8] = (this.cw.seaLevel ?? 0) + oy;
    D[9] = this.cw.seaLevel != null ? 1 : 0;
    D[10] = att.deep;
    D[11] = att.shore;
    const sea = o.sea;
    D[12] = sea?.time ?? 0;
    D[13] = sea?.origin?.x ?? 0; // (the waves' phases from the place's origin in the world of places, as render/ocean.js)
    D[14] = sea?.origin?.y ?? 0;
    D[15] = 0;
    for (let k = 0; k < WAVES; k++) {
      const v = sea?.on ? sea.waves?.[k] : null;
      D[16 + k * 4] = v?.x ?? 0;
      D[17 + k * 4] = v?.y ?? 0;
      D[18 + k * 4] = v?.z ?? 0;
      D[19 + k * 4] = v?.w ?? 0;
    }
    return true;
  }
}
