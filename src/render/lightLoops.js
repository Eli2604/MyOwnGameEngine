import * as THREE from 'three';

/**
 * The point lights' loop kept a loop. three writes out its lights' loop once per light
 * (#pragma unroll_loop_start), the whole lighting model (the physical one: specular, sheen,
 * clearcoat) copied for each: with the scene's sixteen point lights (torches, lamps, fires, the
 * crews' lanterns, most of them off) every lit shader was over 100 KB, and on D3D (ANGLE) each took
 * 1-5 s to compile, the page frozen meanwhile. Here only the lights that cast a shadow are written
 * out (their shadow maps must be indexed by a constant); the rest are one loop whose bound the
 * compiler cannot count (uLightLoop0 is a uniform never set: 0), so it compiles its body once.
 * The same lights, the same light: only the shader is smaller.
 */
export const POINT_LOOP_GLSL = /* glsl */ `
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )

	PointLight pointLight;
	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLightShadow;

	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {

		pointLight = pointLights[ i ];

		getPointLightInfo( pointLight, geometryPosition, directLight );

		#if defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_BASIC )
		pointLightShadow = pointLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
		#endif

		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

	}
	#pragma unroll_loop_end
	int plFirst = NUM_POINT_LIGHT_SHADOWS;
	#else
	int plFirst = 0;
	#endif

	for ( int i = plFirst; i < NUM_POINT_LIGHTS + uLightLoop0; i ++ ) {

		pointLight = pointLights[ i ];

		getPointLightInfo( pointLight, geometryPosition, directLight );

		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

	}

#endif
`;

/**
 * The spot lights' loop the same (PLAN3 GC): the scene's eight spot lights (the flashlights, the
 * lamps' cones), three of them shadowed, were written out eight times, each a copy of the lighting
 * model (on D3D the figures' program took ~60 s from a cold cache, the smooth surface's ~26 s).
 * The shadowed ones stay written out (their maps by a constant index); the rest are one loop. Only
 * where no spot light projects a picture (NUM_SPOT_LIGHT_MAPS 0: the engine has none); else three's own.
 */
export const SPOT_LOOP_GLSL = /* glsl */ `
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct ) && ( NUM_SPOT_LIGHT_MAPS == 0 )

	SpotLight spotLight;
	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLightShadow;

	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {

		spotLight = spotLights[ i ];

		getSpotLightInfo( spotLight, geometryPosition, directLight );

		spotLightShadow = spotLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;

		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

	}
	#pragma unroll_loop_end
	int slFirst = NUM_SPOT_LIGHT_SHADOWS;
	#else
	int slFirst = 0;
	#endif

	for ( int i = slFirst; i < NUM_SPOT_LIGHTS + uLightLoop0; i ++ ) {

		spotLight = spotLights[ i ];

		getSpotLightInfo( spotLight, geometryPosition, directLight );

		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

	}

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

installLightLoops();
installNoLambertIBL();
