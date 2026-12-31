import * as THREE from 'three';
import SHADOW_RULES from '../files/rules/shadows.json' with { type: 'json' };

/**
 * The sun's near cascades (FEAT-346, AAA A12; docs/engine/rendering/shadows.md; numbers: src/files/rules/shadows.json).
 *
 * The sun keeps its own map (render/view.js fitShadows, PLAN3 DK): the far cascade, fitted round what the camera looks
 * at or over the whole world, read by everything that read it before (the media pass, the probes). On the tiers with near
 * cascades a second, shadow-only light carries finer maps round the camera: NearCascades, a light three.js takes for a
 * sun light (isSunLight: its uniforms sunShadowMap, sunShadowMatrix[ ], sunShadowCascade[ ] and the world position
 * varying reach every lit program without a patch of each material), its colour black, its maps one atlas of `near`
 * tiles side by side. The shared chunks (installCascadeChunks, once):
 *  - the sun lights' loop skips a light that gives no light (the shadow-only one: no lighting model run for it);
 *  - the first directional light's shadow (the sun's) is DIR_SHADOW: where a near cascade covers the point, its shadow,
 *    faded into the next over the edge of each tile and into the sun's own map past the last (cascadeShadow below);
 *    the other directional lights and every program without the near light as before (three's getShadow).
 * Each near cascade covers a slice of the view (view depths `splits`), fitted by the slice's bounding sphere (its size
 * the same however the camera turns or moves: sliceSphere) and snapped to its own texels in the light's frame (a point
 * on the ground keeps its place in a texel as the camera moves: no shimmer; nearCascadeFit). Fitted from the camera's
 * place, direction, field of view and aspect, never its projection matrix: the TAA's jitter (render/taa.js) moves no
 * cascade. The nearest is soft by the blocker's distance (PCSS, the tiers with pcss): the blockers searched for with
 * the map's own comparisons (a depth-texture map keeps no raw depth to read) at a few heights above the surface, their
 * mean distance from the share still blocked at each (blockerDistance), the penumbra that × tan of the sun's size.
 * Built at the start tier's count and never more (as the light pool, render/lightRig.js): a light added later would
 * recompile every lit program; a tier with none hides them (no draw, the far map alone).
 */
export const CASCADE_FIT = SHADOW_RULES.fit;
export const PCSS = SHADOW_RULES.pcss;
/** The tiers' sections (render/quality.js TIER_SECTIONS.cascades). */
export const CASCADE_TIERS = SHADOW_RULES.tiers;

/* ───────────────────────── the fit (pure) ───────────────────────── */

/**
 * The smallest sphere round a slice of a perspective view (view depths near..far, tanV the half field of view's
 * tangent, aspect), centred on its axis: { c (its centre's depth along the axis), r }. The same for any place or turn.
 */
export function sliceSphere(near, far, tanV, aspect) {
  const k2 = (tanV * aspect) ** 2 + tanV ** 2;
  let c = ((far + near) * (1 + k2)) / 2;
  if (c > far) c = far;
  const r = Math.max(Math.sqrt(near * near * k2 + (near - c) ** 2), Math.sqrt(far * far * k2 + (far - c) ** 2));
  return { c, r };
}

/** The light's frame for a sun direction sd (unit, towards the sun): right, up (as three's lookAt and view.fitShadows build it). */
export function lightFrame(sd) {
  let rx = sd[2], ry = 0, rz = -sd[0]; // (0, 1, 0) × sd
  let l = Math.hypot(rx, ry, rz);
  if (l < 1e-3) (rx = 1), (ry = 0), (rz = 0), (l = 1);
  const right = [rx / l, ry / l, rz / l];
  const up = [sd[1] * right[2] - sd[2] * right[1], sd[2] * right[0] - sd[0] * right[2], sd[0] * right[1] - sd[1] * right[0]];
  const lu = Math.hypot(...up);
  return { right, up: up.map((v) => v / lu) };
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * One near cascade fitted: the view slice near..far of a camera at pos looking along dir (unit) with tanV and aspect, a
 * tile of `tile` texels with `inset` kept round it, the sun towards sd. → { a, b, d (its centre in the light's frame:
 * right, up, towards the sun), r (half its side, m), texel (m), right, up }. a and b whole texels: snapped.
 */
export function nearCascadeFit(pos, dir, tanV, aspect, near, far, tile, inset, sd) {
  const S = sliceSphere(near, far, tanV, aspect);
  const usable = Math.max(8, tile - 2 * inset);
  // (padded by a texel: the snapping moves the centre by up to half of one)
  const r = S.r * (usable / (usable - 2));
  const texel = (2 * r) / usable;
  const W = [pos[0] + dir[0] * S.c, pos[1] + dir[1] * S.c, pos[2] + dir[2] * S.c];
  const { right, up } = lightFrame(sd);
  const a = Math.round(dot(W, right) / texel) * texel;
  const b = Math.round(dot(W, up) / texel) * texel;
  return { a, b, d: dot(W, sd), r, texel, right, up };
}

/** Where a world point falls in a fitted cascade, in its texels (x, y from its corner): for the steadiness check. */
export function texelOf(fit, p) {
  return [(dot(p, fit.right) - fit.a + fit.r) / fit.texel, (dot(p, fit.up) - fit.b + fit.r) / fit.texel];
}

/** The tier's near cascades' view depths: [[near, far], ...] (nearest first). */
export function cascadeSlices(tier) {
  const sp = tier?.splits ?? [];
  return sp.slice(0, tier?.near ?? 0).map((f, i) => [i ? sp[i - 1] : 0, f]);
}

/** The mean blocker distance (m) from the share blocked at each step above the surface (∫ of the survival function). */
export function blockerDistance(steps, blocked) {
  if (!(blocked[0] > 1e-3)) return 0;
  let e = steps[0];
  for (let j = 1; j < steps.length; j++) e += (blocked[j] / blocked[0]) * (steps[j] - steps[j - 1]);
  return e;
}

/** The penumbra's width (m) for a blocker at dist (m): dist × tan(sunDeg), between the PCF's minPen and maxPenumbra. */
export function penumbraOf(dist, minPen = 0, P = PCSS) {
  const t = Math.tan((P.sunDeg * Math.PI) / 180);
  return Math.min(P.maxPenumbra, Math.max(minPen, dist * t));
}

/* ───────────────────────── the shaders ───────────────────────── */

const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(Math.round(x * 1e6) / 1e6));
const ST = PCSS.steps;
const BT = PCSS.blockerTaps, FT = PCSS.filterTaps;
// (the blocker search's lines: a tap compared at each step's height above the surface; the mean distance from the shares)
const SEARCH = ST.slice(1).map((s, j) => `\t\t\tb${j + 1} += 1.0 - csmTap( uv, c.z - ${f(s)} / cd.z, box );`).join('\n');
const MEAN = ST.slice(1).map((s, j) => `b${j + 1} * ${f(s - ST[j])}`).join(' + ') || '0.0';

const FIG = SHADOW_RULES.figure;
/**
 * (WP-FACELIGHT) The key light's close map round the nearest figure's head (render/figureShadow.js), in the programs that
 * ask for it by FIG_CLOSE (the figure's, his ICT head's, the hair cards': figureShadow.js figureCloseShadow). The map's
 * coordinate (vFigC: its normal offset and projection worked out in the vertex stage, exact for an orthographic box) and
 * FIG_TAPS reads of it at its one level (textureLod: no gradients, a constant loop, no read in a branch of it), turned by
 * the cascades' still noise; where it covers the point (faded over FIG_EDGE of its half side at its border and off past its
 * depth) it stands in for the first directional light's shadow (the sun's cascades or the studio key's map). Off (uFigShP.x
 * 0): the shadow as before, no read. Every other program: FIG_SHADOW is its argument.
 */
const FIG_GLSL = /* glsl */ `
#if defined( FIG_CLOSE ) && defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
	uniform sampler2DShadow uFigSh;
	uniform vec4 uFigShP; // (on, the normal offset m, the bias in the map's depth, the filter's radius in the map)
	varying vec3 vFigC;
	float figShadow( const in int k, float s ) {
		vec2 e = min( vFigC.xy, 1.0 - vFigC.xy );
		float w = float( k == 0 ) * uFigShP.x * smoothstep( 0.0, ${f(FIG.edge * 0.5)}, min( e.x, e.y ) ) * step( vFigC.z, 1.0 );
		if ( w <= 0.0 ) return s;
		float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, c = 0.0;
		for ( int j = 0; j < ${FIG.taps}; j ++ ) c += textureLod( uFigSh, vec3( vFigC.xy + vogelDiskSample( j, ${FIG.taps}, phi ) * uFigShP.w, vFigC.z - uFigShP.z ), 0.0 );
		return mix( s, c / ${f(FIG.taps)}, w );
	}
	// (the key's close shadow alone at the point, 1 outside the map: the figure's eye, operator/eyeShade.js eyKeySh)
	float figKey() { return figShadow( 0, 1.0 ); }
	#define FIG_SHADOW( k, s ) figShadow( k, s )
#else
	#define FIG_SHADOW( k, s ) s
#endif
`;

/**
 * Appended to three's shadowmap_pars_fragment: the near cascades' lookup (and DIR_SHADOW, which three's lights chunk now
 * calls). Kept cheap and plain for D3D11 through ANGLE (WP-SHADOWS' GPU check: a Radeon 780M lost the tab on the first
 * version): every loop of a constant count, no break or continue round a texture read, the map read at its one level
 * (textureLod: no gradients in the branches), the cascade chosen first (math only) and read at most twice (it, and the
 * next or the far map in its edge's fade), PCSS on the nearest only (`blockerTaps` × the steps, then `filterTaps`).
 */
export const CASCADE_GLSL = /* glsl */ `
// FEAT-346 (AAA A12): the sun's near cascades (render/shadowCascades.js)
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_SUN_LIGHT_SHADOWS > 0 && NUM_DIR_LIGHT_SHADOWS > 0

	#define CSM_BLEND ${f(CASCADE_FIT.blend * 0.5)}
	#define CSM_MAXPEN ${f(PCSS.maxPenumbra)}

	float csmTap( vec2 uv, float z, vec4 box ) {

		return textureLod( sunShadowMap[ 0 ], vec3( clamp( uv, box.xy, box.zw ), z ), 0.0 );

	}

	float csmPcf5( vec3 c, vec4 box, vec2 rad, float phi ) {

		float s = 0.0;
		for ( int k = 0; k < 5; k ++ ) s += csmTap( c.xy + vogelDiskSample( k, 5, phi ) * rad, c.z, box );
		return s * 0.2;

	}

	// the blockers' mean distance from the share still blocked at each step above the surface, the penumbra from it
	float csmPcss( vec3 c, vec4 box, vec4 cd, vec2 uvPerM, float minPen, float phi ) {

		vec2 rs = CSM_MAXPEN * uvPerM;
		// (first the lowest step alone: nothing above it within the search, the point is lit: ${BT} taps)
		float b0 = 0.0;
		for ( int k = 0; k < ${BT}; k ++ ) b0 += 1.0 - csmTap( c.xy + vogelDiskSample( k, ${BT}, phi ) * rs, c.z - ${f(ST[0])} / cd.z, box );
		if ( b0 < 0.01 ) return 1.0;
		${ST.slice(1).map((s, j) => `float b${j + 1} = 0.0;`).join(' ')}
		for ( int k = 0; k < ${BT}; k ++ ) {

			vec2 uv = c.xy + vogelDiskSample( k, ${BT}, phi ) * rs;
${SEARCH}

		}
		float e = ${f(ST[0])} + ( ${MEAN} ) / b0;
		float pen = clamp( e * cd.w, minPen, CSM_MAXPEN );
		vec2 rad = pen * uvPerM;
		float s = 0.0;
		for ( int k = 0; k < ${FT}; k ++ ) s += csmTap( c.xy + vogelDiskSample( k, ${FT}, phi ) * rad, c.z, box );
		return s / ${f(FT)};

	}

	// cascade i's coordinate of this point, and its weight w (1 inside, fading to 0 over its edge)
	vec4 csmCoord( const in int i, out float w ) {

		// ( inset share, texel m, depth range m, tan of the sun's size for PCSS or 0 )
		vec4 cd = sunShadowCascade[ i ];
		vec4 c = sunShadowMatrix[ i ] * vec4( vSunShadowWorldPosition.xyz + vSunShadowWorldNormal * ( cd.y * sunLightShadows[ 0 ].shadowNormalBias ), 1.0 );
		float sc = 1.0 - 2.0 * cd.x;
		vec2 l = vec2( ( c.x * float( SUN_LIGHT_CASCADES ) - float( i ) - cd.x ) / sc, ( c.y - cd.x ) / sc );
		vec2 e = min( l, 1.0 - l );
		w = smoothstep( 0.0, CSM_BLEND, min( e.x, e.y ) );
		return c;

	}

	// cascade i's shadow at c: PCSS where the tier has it on this cascade (pcss), else a 5-tap PCF
	float csmShadow( const in int i, vec4 c, float phi, const in bool pcss ) {

		if ( c.z > 1.0 ) return 1.0;
		SunLightShadow ss = sunLightShadows[ 0 ];
		vec4 cd = sunShadowCascade[ i ];
		float n = float( SUN_LIGHT_CASCADES );
		vec4 box = vec4( ( float( i ) + cd.x ) / n, cd.x, ( float( i ) + 1.0 - cd.x ) / n, 1.0 - cd.x );
		vec3 cz = vec3( c.xy, c.z - ss.shadowBias / cd.z );
		vec2 uvPerM = 1.0 / ( cd.y * ss.shadowMapSize );
		float minPen = ss.shadowRadius * cd.y;
		float sh = ( pcss && cd.w > 0.0 ) ? csmPcss( cz, box, cd, uvPerM, minPen, phi ) : csmPcf5( cz, box, minPen * uvPerM, phi );
		return mix( 1.0, sh, ss.shadowIntensity );

	}

	// the first directional light's (the sun's) shadow: the finest near cascade that covers the point, faded over its edge
	// into the next one or the sun's own map past the last
	float cascadeShadow( const in int k, sampler2DShadow farMap, DirectionalLightShadow ds, vec4 farCoord ) {

		if ( k != 0 || sunLightShadows[ 0 ].shadowIntensity <= 0.0 ) return getShadow( farMap, ds.shadowMapSize, ds.shadowIntensity, ds.shadowBias, ds.shadowRadius, farCoord );
		int sel = SUN_LIGHT_CASCADES;
		float ws = 0.0;
		vec4 cs = vec4( 0.0 );
		for ( int i = SUN_LIGHT_CASCADES - 1; i >= 0; i -- ) {

			float w;
			vec4 c = csmCoord( i, w );
			if ( w > 0.0 ) {

				sel = i;
				ws = w;
				cs = c;

			}

		}
		if ( sel == SUN_LIGHT_CASCADES ) return getShadow( farMap, ds.shadowMapSize, ds.shadowIntensity, ds.shadowBias, ds.shadowRadius, farCoord );
		float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
		float s = csmShadow( sel, cs, phi, sel == 0 );
		if ( ws >= 1.0 ) return s;
		float w2 = 0.0;
		vec4 c2 = vec4( 0.0 );
		if ( sel + 1 < SUN_LIGHT_CASCADES ) c2 = csmCoord( sel + 1, w2 );
		float s2 = w2 > 0.0 ? csmShadow( sel + 1, c2, phi, false ) : getShadow( farMap, ds.shadowMapSize, ds.shadowIntensity, ds.shadowBias, ds.shadowRadius, farCoord );
		return mix( s2, s, ws );

	}

	#define DIR_SHADOW( k, map, ds, coord ) cascadeShadow( k, map, ds, coord )

#else

	#define DIR_SHADOW( k, map, ds, coord ) getShadow( map, ds.shadowMapSize, ds.shadowIntensity, ds.shadowBias, ds.shadowRadius, coord )

#endif
${FIG_GLSL}`;

/**
 * (WP-OPCOMPILE3) The cascades' lookup for a program that must compile quickly on D3D (the figure's: operator/shader.js
 * figureShadows): the same shadow, each lookup written once. D3D's compiler (FXC behind ANGLE) writes out every call and
 * unrolls every loop of a constant count: cascadeShadow had three getShadow copies (the far map's: k other than 0, no
 * cascade over the point, the fade past the last) and two csmShadow copies (the cascade's and the next one's in the fade),
 * each with its PCSS search and PCF filter unrolled: ~14 k characters of the figure's far program. Here the far map is read
 * at most once (its value where any of the three asks for it), the cascades by one csmShadow in a loop of one or two turns
 * (the cascade, then the next where the fade needs it: its count worked out first, no break round a read), the cascade's
 * coordinate in a loop, and the taps' loops (PCF, the blocker search, the filter) bounded by a uniform the compiler
 * cannot count (uLightLoop0, 0): one copy of each. The same reads, in the same order, the same sums. Anchors missing
 * (another three, the chunk not installed): the chunk as it was.
 */
const CSM_FN = '\tfloat cascadeShadow( const in int k, sampler2DShadow farMap, DirectionalLightShadow ds, vec4 farCoord ) {';
const CSM_END = '\t#define DIR_SHADOW( k, map, ds, coord ) cascadeShadow( k, map, ds, coord )';
const CSM_ONCE = /* glsl */ `	float cascadeShadow( const in int k, sampler2DShadow farMap, DirectionalLightShadow ds, vec4 farCoord ) {

		int sel = SUN_LIGHT_CASCADES;
		float ws = 0.0;
		vec4 cs = vec4( 0.0 );
		if ( k == 0 && sunLightShadows[ 0 ].shadowIntensity > 0.0 ) {

			for ( int i = SUN_LIGHT_CASCADES - 1; i >= uLightLoop0; i -- ) {

				float w;
				vec4 c = csmCoord( i, w );
				if ( w > 0.0 ) {

					sel = i;
					ws = w;
					cs = c;

				}

			}

		}
		float w2 = 0.0;
		vec4 c2 = vec4( 0.0 );
		if ( sel < SUN_LIGHT_CASCADES && ws < 1.0 && sel + 1 < SUN_LIGHT_CASCADES ) c2 = csmCoord( sel + 1, w2 );
		// (the far map: no cascade over the point, or the fade past the last one)
		float g = 1.0;
		if ( sel == SUN_LIGHT_CASCADES || ( ws < 1.0 && ! ( w2 > 0.0 ) ) ) g = getShadow( farMap, ds.shadowMapSize, ds.shadowIntensity, ds.shadowBias, ds.shadowRadius, farCoord );
		if ( sel == SUN_LIGHT_CASCADES ) return g;
		float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
		float s = 1.0, s2 = g;
		int n = ( ws < 1.0 && w2 > 0.0 ) ? 2 : 1;
		for ( int j = 0; j < n; j ++ ) {

			int i = sel + j;
			float v = csmShadow( i, j == 0 ? cs : c2, phi, i == 0 );
			if ( j == 0 ) s = v;
			else s2 = v;

		}
		if ( ws >= 1.0 ) return s;
		return mix( s2, s, ws );

	}

`;
export function cascadeOnce(chunk) {
  const a = chunk.indexOf(CSM_FN), b = a < 0 ? -1 : chunk.indexOf(CSM_END, a);
  if (b < 0) return chunk;
  const pre = chunk.slice(0, a).replace(/for \( int k = 0; k < (\d+); k \+\+ \)/g, (m, n, i) => (chunk.lastIndexOf('float csmTap(', i) >= 0 ? `for ( int k = 0; k < ${n} + uLightLoop0; k ++ )` : m));
  return pre + CSM_ONCE + chunk.slice(b);
}

const DIR_LINE =
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
const DIR_NEW = 'directLight.color *= ( directLight.visible && receiveShadow ) ? FIG_SHADOW( UNROLLED_LOOP_INDEX, DIR_SHADOW( UNROLLED_LOOP_INDEX, directionalShadowMap[ i ], directionalLightShadow, vDirectionalShadowCoord[ i ] ) ) : 1.0; // (FEAT-346, WP-FACELIGHT: render/shadowCascades.js)';
const SUN_START = '#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )';
const SUN_INFO = 'getSunLightInfo( sunLight, directLight );';
const RE_DIRECT = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const CASCADES_DEFINE = /#define SUN_LIGHT_CASCADES \d+/;

let INSTALLED = false;
let COUNT = 2;
let LOCKED = false;

/**
 * three's chunks given the near cascades (once; idempotent): the cascades' lookup after the shadow pars, the directional
 * lights' shadow by DIR_SHADOW, the sun lights' loop skipping a light that gives none. Returns whether every anchor was
 * found (another three: nothing changed, NearCascades never made).
 */
export function installCascadeChunks(chunks = THREE.ShaderChunk) {
  if (chunks.shadowmap_pars_fragment?.includes('cascadeShadow(')) return (INSTALLED = true);
  const pars = chunks.shadowmap_pars_fragment, begin = chunks.lights_fragment_begin;
  if (!pars || !begin || !CASCADES_DEFINE.test(pars) || begin.split(DIR_LINE).length !== 2 || begin.split(SUN_START).length !== 2) return false;
  const a = begin.indexOf(SUN_START);
  const end = begin.indexOf('#endif\n', begin.indexOf('#pragma unroll_loop_end', a));
  const sun = begin.slice(a, end);
  if (end < 0 || sun.split(SUN_INFO).length !== 2 || sun.split(RE_DIRECT).length !== 2) return false;
  const sunNew = sun
    .replace(SUN_INFO, `${SUN_INFO}\n\t\tif ( dot( directLight.color, vec3( 1.0 ) ) > 0.0 ) { // (a shadow-only sun gives no light: FEAT-346)`)
    .replace(RE_DIRECT, `${RE_DIRECT}\n\t\t}`);
  chunks.lights_fragment_begin = (begin.slice(0, a) + sunNew + begin.slice(end)).replace(DIR_LINE, DIR_NEW);
  chunks.shadowmap_pars_fragment = pars.replace(CASCADES_DEFINE, `#define SUN_LIGHT_CASCADES ${COUNT}`) + CASCADE_GLSL;
  return (INSTALLED = true);
}

/** The near cascades' count in the chunks: set before the first NearCascades (then fixed: the programs are made with it). */
export function setCascadeCount(n, chunks = THREE.ShaderChunk) {
  if (LOCKED || !INSTALLED || !(n >= 1)) return COUNT;
  COUNT = n | 0;
  chunks.shadowmap_pars_fragment = chunks.shadowmap_pars_fragment.replace(CASCADES_DEFINE, `#define SUN_LIGHT_CASCADES ${COUNT}`);
  return COUNT;
}

export const CASCADES_INSTALLED = installCascadeChunks();

/* ───────────────────────── the light ───────────────────────── */

/** The near cascades' shadow: one atlas of n tiles, a camera, matrix and frustum each (three's sun-light shadow interface). */
export class CascadeShadow extends THREE.LightShadow {
  constructor(n, tile) {
    super(new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100));
    this.n = n;
    this.mapSize.set(tile, tile);
    this._cameras = [];
    this._matrices = [];
    this._frustums = [];
    this._cascadeData = [];
    this._viewportCount = n;
    this._frameExtents.set(n, 1);
    this._viewports = [];
    for (let i = 0; i < n; i++) {
      const c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
      c.matrixAutoUpdate = false;
      this._cameras.push(c);
      this._matrices.push(new THREE.Matrix4());
      this._frustums.push(new THREE.Frustum());
      this._cascadeData.push(new THREE.Vector4());
      this._viewports.push(new THREE.Vector4(i, 0, 1, 1));
    }
  }
  getCamera(i = 0) {
    return this._cameras[i];
  }
  getMatrix(i = 0) {
    return this._matrices[i];
  }
  getFrustum(i = 0) {
    return this._frustums[i];
  }
  /** (the renderer's, before it draws the map: the cameras as fitted, their matrices into the atlas's tiles) */
  updateMatrices() {
    for (let i = 0; i < this.n; i++) this._updateMatrix(this._cameras[i], this._matrices[i], this._frustums[i], this._viewports[i]);
  }
}

const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3();

/**
 * The shadow-only light of the near cascades (three takes it for a sun light; its colour black: no light of its own).
 * n tiles of `tile` texels; fit(camera, sd, diag, tier) each frame.
 */
export class NearCascades extends THREE.Light {
  constructor(n, tile = 2048) {
    super(0x000000, 0);
    this.isSunLight = true;
    this.type = 'SunLight';
    this.name = 'sunNear';
    this.castShadow = true;
    this.n = setCascadeCount(n);
    LOCKED = true;
    this.shadow = new CascadeShadow(this.n, tile);
    this.shadow.bias = CASCADE_FIT.bias; // (m: the shader divides by each cascade's depth range)
    this.shadow.normalBias = CASCADE_FIT.normalBias; // (texels of each cascade)
    this.shadow.radius = CASCADE_FIT.radius; // (texels)
    this.on = false;
    this.shadow.autoUpdate = false;
    this.shadow.intensity = 0;
    this.fits = [];
  }
  /** Shown or hidden (no draw, its shadow at nothing: the far map alone), without touching castShadow (no compile). */
  show(on) {
    this.on = !!on;
    this.shadow.intensity = on ? 1 : 0;
    // (drawn on the frame's first render with shadows on, once: fit() asks for it; not again in the frame's other
    // passes that draw the scene with the shadows on, as autoUpdate would)
    this.shadow.autoUpdate = false;
    if (!on) this.shadow.needsUpdate = false;
  }
  /** The tile's size (a new map, no compile). */
  setTile(tile) {
    if (!(tile > 0) || this.shadow.mapSize.x === tile) return;
    this.shadow.mapSize.set(tile, tile);
    this.shadow.map?.dispose();
    this.shadow.map = null;
  }
  /**
   * The cascades fitted round the camera (a perspective one) for the sun towards sd (unit, world = the view's frame),
   * the world's diagonal diag, the tier's section (splits, pcss). Returns whether they are drawn this frame.
   */
  fit(camera, sd, diag, tier) {
    if (!this.on || !camera?.isPerspectiveCamera) return false;
    const S = this.shadow, tile = S.mapSize.x, inset = CASCADE_FIT.inset, ins = inset / tile;
    camera.updateMatrixWorld();
    camera.getWorldPosition(_p);
    camera.getWorldDirection(_d);
    const tanV = Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1);
    const sds = [sd.x, sd.y, sd.z];
    const tanSun = Math.tan((PCSS.sunDeg * Math.PI) / 180);
    const sp = tier?.splits ?? [];
    for (let i = 0; i < this.n; i++) {
      const near = i ? sp[i - 1] ?? sp[sp.length - 1] ?? 4 : 0, far = sp[i] ?? near * 2.5;
      const F = (this.fits[i] = nearCascadeFit([_p.x, _p.y, _p.z], [_d.x, _d.y, _d.z], tanV, camera.aspect, near, far, tile, inset, sds));
      const back = CASCADE_FIT.back + diag;
      _x.set(...F.right);
      _y.set(...F.up);
      _z.copy(sd);
      const cam = S._cameras[i];
      cam.matrixWorld.makeBasis(_x, _y, _z).setPosition(_x.clone().multiplyScalar(F.a).addScaledVector(_y, F.b).addScaledVector(_z, F.d + back));
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      cam.left = -F.r;
      cam.right = F.r;
      cam.top = F.r;
      cam.bottom = -F.r;
      cam.near = 0.1;
      cam.far = back + F.r * 2 + CASCADE_FIT.back;
      cam.updateProjectionMatrix();
      S._viewports[i].set(i + ins, ins, 1 - 2 * ins, 1 - 2 * ins);
      S._cascadeData[i].set(ins, F.texel, cam.far - cam.near, i === 0 && tier?.pcss ? tanSun : 0);
    }
    S.needsUpdate = true;
    return true;
  }
}
