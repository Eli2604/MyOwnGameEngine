import * as THREE from 'three';
// (WP-FACELIGHT: the sun's cascades' chunks with these, on every page that lights as the view does: the key's shadow line
// FIG_SHADOW(DIR_SHADOW(...)) the same text whichever module is loaded first; render/figureShadow.js reads through it)
import './shadowCascades.js';

/**
 * The point lights' loop kept a loop. three writes out its lights' loop once per light
 * (#pragma unroll_loop_start), the whole lighting model (the physical one: specular, sheen,
 * clearcoat) copied for each: with the scene's sixteen point lights (torches, lamps, fires, the
 * crews' lanterns, most of them off) every lit shader was over 100 KB, and on D3D (ANGLE) each took
 * 1-5 s to compile, the page frozen meanwhile. Here only the shadows of the lights that cast one are
 * written out (their shadow maps must be indexed by a constant), each into an array; then every light,
 * shadowed or not, is one loop whose bound the compiler cannot count (uLightLoop0 is a uniform never
 * set: 0), its light times its shadow from the array, so the lighting model is compiled once per kind
 * of light (until PLAN3 GC the shadowed ones each had their own copy of it too). The same lights, the
 * same light, the same shadow samples: only the shader is smaller.
 */
export const POINT_LOOP_GLSL = /* glsl */ `
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )

	PointLight pointLight;
	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0 && ( defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_BASIC ) )
	PointLightShadow pointLightShadow;
	float plShadow[ NUM_POINT_LIGHT_SHADOWS ];

	// (the shadowed ones' shadows first, each map by a constant index; their light in the loop below)
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {

		pointLight = pointLights[ i ];

		getPointLightInfo( pointLight, geometryPosition, directLight );

		pointLightShadow = pointLightShadows[ i ];
		plShadow[ i ] = ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;

	}
	#pragma unroll_loop_end
	#define PL_SHADOW( i ) ( ( i ) < NUM_POINT_LIGHT_SHADOWS ? plShadow[ min( i, NUM_POINT_LIGHT_SHADOWS - 1 ) ] : 1.0 )
	#else
	#define PL_SHADOW( i ) 1.0
	#endif

	for ( int i = 0; i < NUM_POINT_LIGHTS + uLightLoop0; i ++ ) {

		pointLight = pointLights[ i ];

		getPointLightInfo( pointLight, geometryPosition, directLight );

		directLight.color *= PL_SHADOW( i );

		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

	}
	#undef PL_SHADOW

#endif
`;

/**
 * The spot lights' loop the same (PLAN3 GC): the scene's eight spot lights (the flashlights, the
 * lamps' cones), three of them shadowed, were written out eight times, each a copy of the lighting
 * model (on D3D the figures' program took over 60 s from a cold cache, the smooth surface's ~26 s).
 * The shadows written out (their maps by a constant index), then every light one loop. Only
 * where no spot light projects a picture (NUM_SPOT_LIGHT_MAPS 0: the engine has none); else three's own.
 */
export const SPOT_LOOP_GLSL = /* glsl */ `
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct ) && ( NUM_SPOT_LIGHT_MAPS == 0 )

	SpotLight spotLight;
	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLightShadow;
	float slShadow[ NUM_SPOT_LIGHT_SHADOWS ];

	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {

		spotLight = spotLights[ i ];

		getSpotLightInfo( spotLight, geometryPosition, directLight );

		spotLightShadow = spotLightShadows[ i ];
		slShadow[ i ] = ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;

	}
	#pragma unroll_loop_end
	#define SL_SHADOW( i ) ( ( i ) < NUM_SPOT_LIGHT_SHADOWS ? slShadow[ min( i, NUM_SPOT_LIGHT_SHADOWS - 1 ) ] : 1.0 )
	#else
	#define SL_SHADOW( i ) 1.0
	#endif

	for ( int i = 0; i < NUM_SPOT_LIGHTS + uLightLoop0; i ++ ) {

		spotLight = spotLights[ i ];

		getSpotLightInfo( spotLight, geometryPosition, directLight );

		directLight.color *= SL_SHADOW( i );

		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

	}
	#undef SL_SHADOW

#elif ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
`;
const SPOT_START = '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )\n';

const START = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )';
const END = /#pragma unroll_loop_end\s*#endif/;

/** Patch three's chunks (once; idempotent). Returns whether the point lights' loop was replaced. */
export function installLightLoops(chunks = THREE.ShaderChunk) {
  const src = chunks.lights_fragment_begin;
  if (src.includes('uLightLoop0')) return true;
  const a = src.indexOf(START);
  const m = a < 0 ? null : END.exec(src.slice(a));
  if (!m) return false; // (another three: left as it is)
  let out = src.slice(0, a) + POINT_LOOP_GLSL.trim() + src.slice(a + m.index + m[0].length);
  // (the spot lights' block: ours first, three's own after its #elif for a scene with light maps)
  if (out.split(SPOT_START).length === 2) out = out.replace(SPOT_START, SPOT_LOOP_GLSL.trimStart());
  chunks.lights_fragment_begin = out;
  chunks.lights_pars_begin = 'uniform int uLightLoop0;\n' + chunks.lights_pars_begin;
  return true;
}

/**
 * Lambert and Phong materials lit as before three r187: by the lights and the hemisphere, not also by the
 * scene's environment map. three r187 adds the environment's diffuse light (scene.environment, our sky's PMREM)
 * to them as it does to the standard ones (r169 did not); ours are the grass, the shore's tufts and wrack, small
 * props, lit by the hemisphere light that stands for the sky already, so with both they were drawn near white (PLAN3 FV).
 * The standard and physical materials keep it. Returns whether three's chunk had the line (idempotent).
 */
const IBL_KINDS = '#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )';
export function installNoLambertIBL(chunks = THREE.ShaderChunk) {
  const src = chunks.lights_fragment_maps;
  if (src.includes('(no Lambert IBL')) return true;
  if (!src.includes(IBL_KINDS)) return false; // (another three: left as it is)
  chunks.lights_fragment_maps = src.replace(IBL_KINDS, '#if defined( STANDARD ) // (no Lambert IBL: render/lightLoops.js)');
  return true;
}

/**
 * (WP-OPCOMPILE2) The sun lights' and the directional lights' lighting model compiled once for a program, not once for each
 * light: three writes their loops out a light at a time (#pragma unroll_loop_start, their shadow maps indexed by a constant),
 * and with the caustics' mirrored sun (render/caustics.js caR) each directional light called RE_Direct twice; on D3D (ANGLE)
 * every call is the whole model inlined again (~5.8 k characters of the figure's program each: operator/shader.js; the
 * pasture's figure had three). Here each of those calls stores its light (opPut: the next of k slots, in their order) and one
 * loop after the directional lights' block, bounded by a uniform the compiler cannot count (uLightLoop0, 0), calls RE_Direct
 * for each stored light in the same order: the same lights, the same sums, the model once. The point and spot lights' own
 * loops (installLightLoops) come before, as they did. chunk: lights_fragment_begin as installed now; k: at most how many such
 * calls the program has (its sun lights + twice its directional lights). → the chunk for this one program (as it was where
 * k < 2 or its blocks are not found).
 */
const SUN_BLOCK = '#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )';
const RECT_BLOCK = '#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )';
const DIRECT_CALL = /RE_Direct\(\s*(\w+)\s*,\s*geometryPosition\s*,\s*geometryNormal\s*,\s*geometryViewDir\s*,\s*geometryClearcoatNormal\s*,\s*material\s*,\s*reflectedLight\s*\);/g;
export function oneDirectCall(chunk, k) {
  const a = chunk.indexOf(SUN_BLOCK), b = chunk.indexOf(RECT_BLOCK);
  if (!(k >= 2) || a < 0 || b < a) return chunk;
  const mid = chunk.slice(a, b);
  if ((mid.match(DIRECT_CALL) ?? []).length < 1) return chunk;
  const slots = Array.from({ length: k }, (_, i) => `opL${i}`);
  const put = slots.map((n, i) => `${i ? 'else ' : ''}if(opN==${i})${n}=L;`).join('');
  const pick = slots.slice(1).map((n, i) => `${i ? 'else ' : ''}if(opQ==${i + 1})opLq=${n};`).join('');
  // (the store a macro: its slot by the count so far; the loop's call the model's one copy)
  const head = `#if defined( RE_Direct )
IncidentLight ${slots.join(',')};int opN=0;
#define opPut(L) {${put}opN++;}
#endif
`;
  const loop = `
#if defined( RE_Direct )
for(int opQ=0;opQ<${k}+uLightLoop0;opQ++){if(opQ>=opN)break;IncidentLight opLq=opL0;${pick}
RE_Direct(opLq,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);}
#undef opPut
#endif
`;
  return chunk.slice(0, a) + head + mid.replace(DIRECT_CALL, 'opPut($1);') + loop + chunk.slice(b);
}

/**
 * (WP-OPCOMPILE3) Every light's lighting model compiled once for a program (the figure's: operator/shader.js): the point lights'
 * loop, the spot lights' loop and the directional lights' stored calls (oneDirectCall's) one loop after the directional lights'
 * block, bounded by a uniform the compiler cannot count (uLightLoop0): its first NUM_POINT_LIGHTS turns the point lights' (as
 * their loop had them: the light, its shadow from the array), the next NUM_SPOT_LIGHTS the spot lights', then each stored
 * directional call; one RE_Direct for all, in the same order as before (the point lights', the spot lights', the directional
 * ones'): the same lights, the same sums. On D3D (ANGLE) every RE_Direct is the whole model inlined again: three copies were
 * ~17 k of the figure's ~5.7 k model under the pasture's lights. The shadows still come first as before (the shadowed point
 * and spot lights' maps indexed by a constant). The sun lights' block left out: the engine's only sun light is the near
 * cascades' shadow-only light (render/shadowCascades.js NearCascades: black, its block's `dot(color) > 0` never true; its
 * shadow reaches the figure through the directional light's DIR_SHADOW). A spot light with a picture (NUM_SPOT_LIGHT_MAPS > 0:
 * none in the engine) keeps three's own block. chunk: lights_fragment_begin as installed; nDir: the program's directional
 * lights, nSun its sun lights. → the chunk for this program (oneDirectCall's where its anchors are not found).
 */
const POINT_MAIN = '\tfor ( int i = 0; i < NUM_POINT_LIGHTS + uLightLoop0; i ++ ) {';
const SPOT_MAIN = '\tfor ( int i = 0; i < NUM_SPOT_LIGHTS + uLightLoop0; i ++ ) {';
export function oneLightLoop(chunk, nDir, nSun = 0) {
  const k = 2 * Math.max(0, nDir | 0);
  const cut = (s, a, end) => {
    const i = s.indexOf(a), j = i < 0 ? -1 : s.indexOf(end, i);
    return i < 0 || j < 0 || s.indexOf(a, i + 1) >= 0 ? null : s.slice(0, i) + s.slice(j + end.length);
  };
  let s = cut(chunk, POINT_MAIN, '#undef PL_SHADOW\n');
  s = s && cut(s, SPOT_MAIN, '#undef SL_SHADOW\n');
  if (s) {
    const a = s.indexOf(SUN_BLOCK), e = a < 0 ? -1 : s.indexOf('#pragma unroll_loop_end', a), end = e < 0 ? -1 : s.indexOf('#endif\n', e);
    s = end < 0 ? null : `${s.slice(0, a)}// (no sun lights' block: the near cascades' sun is shadow-only, render/lightLoops.js oneLightLoop)\n${s.slice(end + 7)}`;
  }
  const a = s ? s.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )') : -1, b = s ? s.indexOf(RECT_BLOCK) : -1;
  if (a < 0 || b < a) return oneDirectCall(chunk, (nSun | 0) + k);
  const mid = s.slice(a, b);
  const slots = Array.from({ length: k }, (_, i) => `opL${i}`);
  const put = slots.map((n, i) => `${i ? 'else ' : ''}if(opN==${i})${n}=L;`).join('');
  const pick = slots.slice(1).map((n, i) => `if(opJ==${i + 1})directLight=${n};`).join('');
  const head = `#if defined( RE_Direct )
${k ? `IncidentLight ${slots.join(',')};` : ''}int opN=0;
#define opPut(L) {${put}opN++;}
#endif
`;
  const loop = `
#if defined( RE_Direct )
for(int opQ=0;opQ<NUM_POINT_LIGHTS+NUM_SPOT_LIGHTS+${k}+uLightLoop0;opQ++){
#if ( NUM_POINT_LIGHTS > 0 )
if(opQ<NUM_POINT_LIGHTS){pointLight=pointLights[opQ];getPointLightInfo(pointLight,geometryPosition,directLight);directLight.color*=PL_SHADOW(opQ);}else
#endif
#if ( NUM_SPOT_LIGHTS > 0 ) && ( NUM_SPOT_LIGHT_MAPS == 0 )
if(opQ<NUM_POINT_LIGHTS+NUM_SPOT_LIGHTS){spotLight=spotLights[opQ-NUM_POINT_LIGHTS];getSpotLightInfo(spotLight,geometryPosition,directLight);directLight.color*=SL_SHADOW(opQ-NUM_POINT_LIGHTS);}else
#elif ( NUM_SPOT_LIGHTS > 0 )
if(opQ<NUM_POINT_LIGHTS+NUM_SPOT_LIGHTS)continue;else
#endif
{int opJ=opQ-NUM_POINT_LIGHTS-NUM_SPOT_LIGHTS;if(opJ>=opN)break;${k ? `directLight=opL0;${pick}` : ''}}
RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);}
#undef opPut
#endif
#ifdef PL_SHADOW
#undef PL_SHADOW
#endif
#ifdef SL_SHADOW
#undef SL_SHADOW
#endif
`;
  return s.slice(0, a) + head + mid.replace(DIRECT_CALL, 'opPut($1);') + loop + s.slice(b);
}

installLightLoops();
installNoLambertIBL();
