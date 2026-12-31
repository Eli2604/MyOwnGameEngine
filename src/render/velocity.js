import * as THREE from 'three';
import RULES from '../files/rules/taa.json' with { type: 'json' };
import SSR_R from '../files/rules/ssr.json' with { type: 'json' };
import { programSettled } from './gpuAdapter.js';
import { floatAttributes } from './drawLayout.js';
import { copyPatches, patchShader, patchesOf } from './shaderPatch.js';
import COMPILE from '../files/rules/shaderCompile.json' with { type: 'json' };

/**
 * The velocity target (FEAT-339, AAA roadmap A2; docs/engine/rendering/temporal-aa.md): every program drawn into the
 * scene's target writes, beside its colour, how far its surface moved on the screen since the last frame by its own
 * motion, and how reactive it is (how little history the TAA should keep there: render/taa.js).
 *
 * One shared patch for every program, not one per material, in two parts:
 *
 *  1. three's own vertex chunks' text (begin_vertex, skinning_pars_vertex, skinning_vertex, project_vertex), as three
 *     hands a program over (inlineVelocity, by the chunks' own lines: THREE.ShaderChunk itself is never changed, so a
 *     renderer without the hook (the editor stage, the tests) gets three's text to the byte), so every built-in
 *     material and every onBeforeCompile patch of one (the material library's `mat`/`matUnique`, the PBR sets, the
 *     figures, the trees, the feathers...) carries it:
 *       velPrev   the vertex where it was last frame, in the object's space of this frame (begin_vertex: where it is;
 *                 skinning: through last frame's bones; a patch that moves the vertex by time sets it itself:
 *                 `#ifdef VEL_ON velPrev = …; velBase = transformed; #endif`)
 *       velBase   `transformed` when velPrev was last set: whatever a patch adds to `transformed` after that (a
 *                 bend, a bulge, a morph) is added to velPrev too, as standing still (never a false motion)
 *       vVelCur, vVelPrev   both projected by this frame's matrices (project_vertex): the camera's own motion is
 *                 not in it (render/taa.js MOTION adds it from the depth), the jitter cancels
 *     All of it inside `#ifdef VEL_ON` too.
 *  2. the hook (installVelocity) on the WebGL2 context's shaderSource, where three hands over a program's whole
 *     text: the vertex gets VEL_ON and the declarations; the fragment gets the second output (location 1) and its
 *     main wrapped, so every program writes it (ShaderMaterials and the depth programs too):
 *       opaque          (vVelCur − vVelPrev in UV, velReactive, 1): velReactive a global (0) a patch may set
 *                       (`#ifdef VEL_OUT velReactive = VEL_R_HAIR; #endif`: hair, fur, feathers, a dithered fade)
 *       blended         (its motion, VEL_R_BLEND, its alpha): blended as its colour (the target's RG the
 *                       coverage-weighted motion, B the reactive coverage)
 *       no motion of its own (a ShaderMaterial without the chunks, a post pass, a depth program): (0, 0, 0, 0),
 *                       or nothing on a blended one (its alpha 0)
 *
 * The draw buffers (WP-TAA2): the velocity output is drawn into only while the scene and its overlay are drawn with
 * the TAA on (velocityWrites(true): render/post.js). Otherwise a velocity target's second draw buffer is NONE: a
 * program with no output at location 1 (three's OutputPass is a raw GLSL 1 program, never hooked) drawn into a
 * target whose draw buffer 1 has an image is an INVALID_OPERATION in WebGL 2 (ANGLE: "Active draw buffers with
 * missing fragment shader outputs"): the draw is dropped, after FullScreenQuad's clear had made the target black.
 * That was WP-TAA's black frame: the composer's both targets had the velocity attachment, every pass after the scene
 * drew into them, the tone mapping's draw (OutputPass) never happened.
 *
 * The previous bones (WP-TAA2): no change to three's Skeleton or its bone texture (WP-TAA doubled it, for every
 * renderer). Where the hooked renderer binds a skinned object's boneTexture to a program that reads the previous bones
 * (velPrevBoneTexture: only VEL_ON skinned programs), the bones as they were at its first such bind of the last frame
 * go beside it (a texture of their own, three's layout: prevBones; bindPrevBones wraps the program uniforms' setValue).
 *
 *   installVelocity(renderer)   once, on the view's WebGL renderer (render/view.js) → whether the velocity is on
 *   velocitySupport(renderer)   → '' or why not (not WebGL 2, no float colour buffers, too few draw buffers)
 *   velocityWrites(on)          the velocity output drawn into from now (the scene's draw) or not
 *   velocityFrame()             each frame before anything is drawn (render/view.js render): a new frame for the
 *                               previous bones; velocityTimes() just before the main draw (render/taa.js
 *                               beginFrame): the times'
 *   prevTime(u)                 a uniform holding the value u had last frame (a patch's `uTime` → its uTimePrev)
 *   clearVelocity(renderer)     the bound target's velocity zeroed (the overlay's own: render/post.js)
 *   prevObject(matrixWorld)     (WP-TAA3) an object's last pose in this frame's object space (velObjPrev, set at its
 *                               modelMatrix bind: a car, a boat, a door, a wheel); velocityStill(o) none (round the camera)
 *   velPrevPositions(mesh)      (WP-TAA3) a CPU-written sheet's last frame's positions kept (velPrevPos: a cloth, a sail)
 *   new InstanceMotion(cap)     (WP-TAA4) instances re-packed each frame (the city's traffic, the crowds): each one's last
 *                               pose by its owner's id, one instanced attribute (velInstPrev) read under VEL_INST_PREV
 *   materialWrites(on)          (WP-SSR) the third output, the surface's roughness and metalness (MAT_DECL below), drawn
 *                               into with the velocity while the SSR is on (render/ssr.js); ssrSkip(material) opts one out;
 *                               (WP-SSR2) its B and A the normal map's detail; ssrOwn(material) a blended surface with its
 *                               own trace (it clears the mask under it)
 *   velocitySolo(m, makeTwin)   (WP-OPCOMPILE4) a large program (the figure's) drawn into the scene's target with its first
 *                               output alone, its motion and material outputs by its twin (velocityTwin): ANGLE on D3D11
 *                               compiled it again at its first draw with more, the page waiting (render/drawLayout.js)
 *   (WP-OPCOMPILE5) shaderCompile.json motion.autoSolo (or ?autoSolo=1 for a visit): any other large lit program made solo
 *                               at its first draw, its twin litTwin (autoSoloOf)
 */

export const VEL_R = RULES.reactive;
/** The rigid objects' and the CPU positions' rules (taa.json rigid). */
export const VEL_RIGID = RULES.rigid;

/** The chunks' additions (each inside VEL_ON). */
export const VEL_CHUNKS = {
  begin_vertex: /* glsl */ `
#ifdef VEL_ON
	velPrev = transformed;
	#if !defined( USE_INSTANCING ) && !defined( USE_BATCHING )
		// (positions written on the CPU each frame, a cloth's: where each vertex was last frame, velPrevPositions; a
		// jump past the rules' step, a vertex laid out anew, as standing still)
		if ( velPrevPosOn > 0.5 && dot( velPrevPos - transformed, velPrevPos - transformed ) < VEL_STEP2 ) velPrev = velPrevPos;
	#endif
	velBase = transformed;
#endif`,
  skinning_pars_vertex: /* glsl */ `
#if defined( USE_SKINNING ) && defined( VEL_ON )
	// last frame's bone i: a texture of its own, three's layout (render/velocity.js prevBones)
	uniform highp sampler2D velPrevBoneTexture;
	mat4 velPrevBone( const in float i ) {
		int size = textureSize( velPrevBoneTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( velPrevBoneTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( velPrevBoneTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( velPrevBoneTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( velPrevBoneTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
#endif`,
  skinning_vertex_before: /* glsl */ `
#if defined( USE_SKINNING ) && defined( VEL_ON )
	{
		velPrev += transformed - velBase;
		vec4 velSkinV = bindMatrix * vec4( velPrev, 1.0 );
		vec4 velSk = velPrevBone( skinIndex.x ) * velSkinV * skinWeight.x;
		velSk += velPrevBone( skinIndex.y ) * velSkinV * skinWeight.y;
		velSk += velPrevBone( skinIndex.z ) * velSkinV * skinWeight.z;
		velSk += velPrevBone( skinIndex.w ) * velSkinV * skinWeight.w;
		velPrev = ( bindMatrixInverse * velSk ).xyz;
	}
#endif`,
  skinning_vertex_after: /* glsl */ `
#if defined( USE_SKINNING ) && defined( VEL_ON )
	velBase = transformed;
#endif`,
  project_vertex_before: /* glsl */ `
#ifdef VEL_ON
	velPrev += transformed - velBase;
	{
		vec4 velP = vec4( velPrev, 1.0 );
		#ifdef USE_BATCHING
			velP = batchingMatrix * velP;
		#endif
		#ifdef USE_INSTANCING
			velP = instanceMatrix * velP;
			#ifdef VEL_INST_PREV
				// (an instance re-packed each frame, its slot not the same one from frame to frame: where its owner had it
				// last frame, by its own id (InstanceMotion): the turn about the mesh's y through its origin, then the step)
				{
					vec3 velIO = instanceMatrix[3].xyz, velID = velP.xyz - velIO;
					float velIC = cos( velInstPrev.w ), velIS = sin( velInstPrev.w );
					velP.xyz = velIO + vec3( velIC * velID.x + velIS * velID.z, velID.y, velIC * velID.z - velIS * velID.x ) + velInstPrev.xyz;
				}
			#endif
		#endif
		// (the object's own pose last frame in this frame's object space: a car, a door, a wheel; prevObject. Not on a
		// skinned one: last frame's bones are in the world, its whole motion is in them already)
		#ifndef USE_SKINNING
			velP = velObjPrev * velP;
		#endif
		vVelPrev = projectionMatrix * ( modelViewMatrix * velP );
	}
#endif`,
  project_vertex_after: /* glsl */ `
#ifdef VEL_ON
	vVelCur = gl_Position;
#endif`,
	// (FEAT-494 WP-SKINNING: the figure's volume-keeping blend, operator/dqSkin.js, at its marks round three's skinning: the
	// previous point before its skinning kept, then skinned by last frame's bones the same way, its blend and corrective
	// last frame's (the state is in the previous bones' texture too), its bones turned by last frame's twist along the limbs
	// (WP-DQGPU: dqTwist at the bind place dqPb); velBase the blended point, so project_vertex adds nothing)
	dq_pre: /* glsl */ `
#ifdef VEL_ON
	vec3 dqV0 = velPrev + transformed - velBase;
#endif`,
	dq_post: /* glsl */ `
#ifdef VEL_ON
	velBase = transformed;
	{
		mat4 dqP0m = dqBone( velPrevBoneTexture, skinIndex.x ), dqP1m = dqBone( velPrevBoneTexture, skinIndex.y ), dqP2m = dqBone( velPrevBoneTexture, skinIndex.z ), dqP3m = dqBone( velPrevBoneTexture, skinIndex.w );
		dqTwist( velPrevBoneTexture, dqP0m, dqP1m, dqP2m, dqP3m, skinIndex, skinWeight, dqPb );
		DqS dqQ = dqBlend( velPrevBoneTexture, dqP0m, dqP1m, dqP2m, dqP3m, skinIndex, skinWeight, normal );
		if ( dqQ.on > 0. ) {
			vec4 dqVb = bindMatrix * vec4( dqV0 - dqS.off + dqQ.off, 1.0 );
			vec4 dqL = dqP0m * dqVb * skinWeight.x + dqP1m * dqVb * skinWeight.y + dqP2m * dqVb * skinWeight.z + dqP3m * dqVb * skinWeight.w;
			velPrev = ( bindMatrixInverse * vec4( mix( dqL.xyz, dqApply( dqQ, dqVb.xyz ), dqQ.a ), 1.0 ) ).xyz;
		}
	}
#endif`,
};

/**
 * A vertex program's text with the chunks' additions put round three's own chunks, found by their whole text as three
 * put them in (THREE.ShaderChunk, never changed): begin_vertex and skinning_vertex's after them, skinning_pars_vertex's
 * after it, skinning_vertex's and project_vertex's first part before them. A patch that replaced a chunk has none of it
 * there, and sets what it needs itself (the trees' withPrevTime). Text that has them already as it was. C: the chunks
 * (the tests).
 */
export function inlineVelocity(src, C = THREE.ShaderChunk) {
  if (src.includes(MARK)) return src;
  const put = (chunk, before, after) => {
    if (!chunk || !src.includes(chunk)) return;
    src = src.split(chunk).join((before ? MARK + before + '\n' : '') + chunk + (after ? '\n' + MARK + after + '\n' : ''));
  };
  put(C.begin_vertex, '', VEL_CHUNKS.begin_vertex);
  put(C.skinning_pars_vertex, '', VEL_CHUNKS.skinning_pars_vertex);
  put(C.skinning_vertex, VEL_CHUNKS.skinning_vertex_before, VEL_CHUNKS.skinning_vertex_after);
  put(C.project_vertex, VEL_CHUNKS.project_vertex_before, VEL_CHUNKS.project_vertex_after);
  // (the figure's volume-keeping skinning's marks: operator/dqSkin.js DQ_MARK_PRE, DQ_MARK_POST)
  for (const [mark, add] of [['/*dqSkinPre*/', VEL_CHUNKS.dq_pre], ['/*dqSkinPost*/', VEL_CHUNKS.dq_post]]) if (src.includes(mark)) src = src.split(mark).join(MARK + add + '\n');
  return src;
}

const MARK = '/*vel*/';

// (three's line before which the vertex's own declarations go: after the prefix's extensions and defines)
const VS_ANCHOR = 'uniform mat4 modelMatrix;';
const FS_ANCHOR = 'layout(location = 0) out highp vec4 pc_fragColor;';
const MAIN = /\bvoid\s+main\s*\(\s*(?:void\s*)?\)/g;

/** A depth or distance program (the shadow maps': no velocity of their own, an output of zeros). */
const isDepth = (src) => /#define (DEPTH_PACKING|DISTANCE)\b/.test(src) || /\bvHighPrecisionZW\b/.test(src);

/**
 * A vertex program's text as handed to the GPU, with VEL_ON and the declarations; → { src, writes } (writes: it
 * sets vVelPrev, so its fragment reads the pair). A raw program (no three prefix) or a depth one as it was.
 */
export function velocityVertex(src) {
  if (!src.includes(VS_ANCHOR) || src.includes('#define VEL_ON') || isDepth(src)) return { src, writes: false };
  const decl = [
    '#define VEL_ON',
    `#define VEL_STEP2 ${(VEL_RIGID.maxStep * VEL_RIGID.maxStep).toFixed(1)}`,
    'vec3 velPrev = vec3(0.0);',
    'vec3 velBase = vec3(0.0);',
    'out highp vec4 vVelCur;',
    'out highp vec4 vVelPrev;',
    'uniform highp mat4 velObjPrev;',
    'uniform float velPrevPosOn;',
    '#if !defined( USE_INSTANCING ) && !defined( USE_BATCHING )',
    'in vec3 velPrevPos;',
    '#endif',
    // (WP-TAA4: an instance's last pose by its owner, only on the materials that ask: VEL_INST_PREV)
    '#if defined( USE_INSTANCING ) && defined( VEL_INST_PREV )',
    'in vec4 velInstPrev;',
    '#endif',
    '',
  ].join('\n');
  const out = inlineVelocity(src.replace(VS_ANCHOR, decl + VS_ANCHOR));
  return { src: out, writes: /\bvVelPrev\s*=/.test(out) && /\bvVelCur\s*=/.test(out) };
}

/** The constants the fragments see (the rules' reactive values). */
export function velocityDefines(R = VEL_R) {
  const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
  return [`#define VEL_R_BLEND ${f(R.blend)}`, `#define VEL_R_HAIR ${f(R.hair)}`, `#define VEL_R_FEATHER ${f(R.feather)}`, `#define VEL_R_FADE ${f(R.fade)}`].join('\n');
}

/**
 * A fragment program's text with the second output and its main wrapped (see the head). writes: its vertex sets the
 * pair. A program with its own outputs (GLSL3, raw) or with no single main as it was. A depth program gets the output
 * too (zeros; never a motion): drawn into a target with the velocity's draw buffer on, it would be an invalid draw.
 */
export function velocityFragment(src, writes, R = VEL_R) {
  if (!src.includes(FS_ANCHOR) || src.includes('location = 1') || src.includes('velMain_')) return src;
  const mains = src.match(MAIN);
  if (!mains || mains.length !== 1) return src;
  if (isDepth(src)) writes = false;
  const decl = [
    'layout(location = 1) out highp vec4 velOut;',
    'highp float velReactive = 0.0;',
    '#define VEL_OUT 1',
    velocityDefines(R),
    writes ? 'in highp vec4 vVelCur;\nin highp vec4 vVelPrev;' : '',
    '',
  ].join('\n');
  let out = src.replace(FS_ANCHOR, FS_ANCHOR + '\n' + decl + '\n' + MAT_DECL);
  // (WP-SSR: the lit surface's roughness and metalness, as three's physical lighting has them; not on the water's
  // surfaces, which have their own mirror, nor on a material that asks not: SSR_SKIP)
  if (!SSR_NOT.test(out)) out = out.replace(MAT_AT, MAT_AT + MAT_SET);
  out = out.replace(MAIN, 'void velMain_()');
  const motion = writes
    ? 'if (vVelCur.w > 0.0 && vVelPrev.w > 0.0) velV = (vVelCur.xy / vVelCur.w - vVelPrev.xy / vVelPrev.w) * 0.5;'
    : '';
  out += `
void main() {
	velMain_();
	highp vec2 velV = vec2(0.0);
	${motion}
#ifdef OPAQUE
	velOut = vec4(velV, clamp(velReactive, 0.0, 1.0), ${writes ? '1.0' : '0.0'});
#else
	highp float velA = ${writes ? 'clamp(pc_fragColor.a, 0.0, 1.0)' : '0.0'};
	#ifdef PREMULTIPLIED_ALPHA
		velOut = vec4(velV * velA, max(VEL_R_BLEND, velReactive) * velA, velA);
	#else
		velOut = vec4(velV, max(VEL_R_BLEND, velReactive), velA);
	#endif
#endif
#ifdef OPAQUE
	velMat = vec4(clamp(velRough, 0.0, 1.0), velSsr > 0.5 ? 0.5 + 0.5 * clamp(velMetal, -0.1, 1.0) : 0.0, (128.0 + 127.0 * clamp(velDet, -1.0, 1.0)) / 255.0);
#elif defined( SSR_OWN )
	velMat = vec4(0.0, 0.0, 128.0 / 255.0, 1.0);
#else
	velMat = vec4(0.0);
#endif
}
`;
  return out;
}

// ---- the surface's roughness and metalness (WP-SSR, AAA-14: render/ssr.js) ----

/**
 * The third output (location 2, the scene target's 'material' texture, RGBA8: render/post.js): R the roughness, G 0
 * where no reflection is to be traced (the sky, a surface not lit by three's physical lighting, the water, a blended
 * surface), else 0.5 + 0.5 × the metalness (WP-FACELIGHT: a skin pixel, where its program's MAT_SKIN says so, sets its metalness to -0.1 here, 0.45: lit as a
 * dielectric, metal 0 to every reader, the GTAO blend's multi-bounce reads it as skin: render/specularOcclusion.js); (WP-SSR2) B and A the normal map's detail: the view-space x and y of how
 * far the final normal (its map, the rain's ripples, a triplanar's maps) is from the mesh's own (nonPerturbedNormal,
 * turned with it where a patch flipped it), over ssr.json detail.range, 128 none. Set after three's physical
 * lighting's own roughness line (its geometry's roughness and the floor added: what its specular uses), so every patch
 * that lowered roughnessFactor before it (the weather's wet masks: render/materials.js, surface.js, voxels.js) is in
 * it. Drawn into only while the SSR is on (materialWrites); a blended surface writes zeros with alpha 0, leaving what
 * is under it, but one with its own trace (SSR_OWN: the window glass, the sea) writes 'not traced' over it.
 */
const MAT_DECL = ['layout(location = 2) out highp vec4 velMat;', 'highp float velRough = 1.0;', 'highp float velMetal = 0.0;', 'highp float velSsr = 0.0;', 'highp vec2 velDet = vec2(0.0);', '#define VEL_MAT 1', ''].join('\n');
/** (the line of three's lights_physical_fragment after which the material's roughness is final) */
export const MAT_AT = 'material.roughness = min( material.roughness, 1.0 );';
const DET_RANGE = (+SSR_R.detail.range).toFixed(4);
const MAT_SET = `\n\tvelRough = material.roughness; velMetal = material.metalness; velSsr = 1.0;\n\t{ vec3 velNp = dot( normal, nonPerturbedNormal ) < 0.0 ? -nonPerturbedNormal : nonPerturbedNormal; velDet = ( normal - velNp ).xy / ${DET_RANGE}; }\n#ifdef MAT_SKIN\n\tif ( MAT_SKIN ) velMetal = -0.1; // (WP-FACELIGHT: the skin's mark, a program's MAT_SKIN: operator/shader.js)\n#endif`;
/** A program the SSR skips: a material's SSR_SKIP define (ssrSkip), or the water's surfaces (their planar mirror: render/waterOptics.js WATER_SURFACE_GLSL's uWMirror). */
const SSR_NOT = /#define SSR_SKIP\b|uniform sampler2D uWMirror\b/;

/**
 * (WP-SSR2) A blended material that traces its own reflection (render/ssr.js SSR_BLEND_GLSL: the window glass, the
 * sea): its programs write 'not traced' into the material output under it, so the pass does not trace the opaque
 * surface seen through it as well. → material
 */
export function ssrOwn(material) {
  material.defines = { ...(material.defines ?? {}), SSR_OWN: '' };
  material.needsUpdate = true;
  return material;
}

/** A material the SSR is not to trace (its own mirror, a screen): its programs write no reflection mask. → material */
export function ssrSkip(material) {
  material.defines = { ...(material.defines ?? {}), SSR_SKIP: '' };
  material.needsUpdate = true;
  return material;
}

/**
 * A vertex block that ends by setting gl_Position from a time (a wind: render/trees.js) run twice where the velocity is
 * on: first with the time at the last frame (`#define uTime uTimePrev`, in a scope of its own) into vVelPrev, then as
 * it was, into vVelCur. Its other uniforms (a push, a shake) as standing still. The block's early returns are the
 * same both times (they test no time).
 */
export function withPrevTime(block, time = 'uTime', prev = 'uTimePrev') {
  return [
    '#ifdef VEL_ON',
    '{',
    `#define ${time} ${prev}`,
    block,
    'vVelPrev = gl_Position;',
    `#undef ${time}`,
    '}',
    '#endif',
    block,
    '#ifdef VEL_ON',
    'vVelCur = gl_Position;',
    '#endif',
  ].join('\n');
}

// ---- the previous frame's values ----

let frame = 0;
const TIMES = new Map(); // uniform -> { prev: {value}, last }

/** A uniform holding the value `u` (a { value } uniform: a time) had at the last frame (velocityFrame). */
export function prevTime(u) {
  let e = TIMES.get(u);
  if (!e) {
    e = { prev: { value: u.value }, last: u.value };
    TIMES.set(u, e);
  }
  return e.prev;
}

/** The frame's start (before anything is drawn this frame): the skeletons' last bones become the previous ones. */
export function velocityFrame() {
  return ++frame;
}

/**
 * Just before the frame's main draw (after every update set its times: render/taa.js beginFrame): each time's
 * value at the last main draw becomes its previous one.
 */
export function velocityTimes() {
  for (const [u, e] of TIMES) {
    e.prev.value = e.last;
    e.last = u.value;
  }
  for (const e of POSITIONS) keepPositions(e);
}

// ---- the rigid objects' last pose (WP-TAA3) ----

const ID = new THREE.Matrix4();
const _t = new THREE.Vector3();

/**
 * An object's pose last frame in this frame's object space, for its matrixWorld m (three's Matrix4, the object's for
 * life): M⁻¹ · M_prev, so the vertex shader's velP = velObjPrev · velP lands where that vertex was last frame (under
 * this frame's modelViewMatrix: the motion the object made of its own, a car's, a wheel's, a door's). Kept on the matrix
 * itself (m.velPrev: its pose at its first bind of the last frame); moved on at its first bind of a frame (at): not
 * bound last frame, still the same, a step past the rules' maxStep (a teleport, a pooled mesh laid out anew) or flagged
 * still (velocityStill: laid out round the camera, its surface the world's): the identity, no motion of its own.
 */
export function prevObject(m, at = frame) {
  if (!m?.elements || m.velStill) return ID;
  let P = m.velPrev;
  if (!P) {
    P = m.velPrev = { last: m.clone(), delta: new THREE.Matrix4(), frame: at, moved: false };
    return P.delta;
  }
  if (P.frame !== at) {
    let moved = P.frame === at - 1 && !P.last.equals(m);
    if (moved) {
      const a = m.elements, b = P.last.elements;
      moved = _t.set(a[12] - b[12], a[13] - b[13], a[14] - b[14]).lengthSq() <= VEL_RIGID.maxStep * VEL_RIGID.maxStep;
    }
    if (moved) P.delta.copy(m).invert().multiply(P.last);
    else if (P.moved) P.delta.identity();
    P.moved = moved;
    P.last.copy(m);
    P.frame = at;
  }
  return P.delta;
}

/**
 * An object whose own matrix moving is not its surface moving (the sea's mesh and the grass's patches laid out round the
 * camera, the sky's dome, the weather round the eye: render/culling.js alwaysDrawn): no motion of its own from its
 * matrix (prevObject's identity). → o
 */
export function velocityStill(o) {
  if (o?.matrixWorld) o.matrixWorld.velStill = true;
  return o;
}

// ---- positions written on the CPU (a cloth's sheet, a sail): where each vertex was last frame (WP-TAA3) ----

const POSITIONS = new Set();

/**
 * A mesh whose geometry's positions are written on the CPU (a cloth's solver, a sail's): its vertices' positions at the
 * last frame's main draw kept in an attribute of their own (velPrevPos), read by every plain program's begin_vertex
 * where the object asks (velPrevPosOn, a uniform set at its bind: no program of its own). Moved on just before each
 * main draw (velocityTimes): a sheet written since the last one takes the positions it had then, one not written takes
 * its own (no motion). Its geometry may grow or be replaced: the attribute follows. Not for instanced or batched meshes
 * (their vertices are shared by every instance). → mesh
 */
export function velPrevPositions(mesh) {
  if (!mesh?.geometry || mesh.isInstancedMesh || mesh.isBatchedMesh || mesh.velPositions) return mesh;
  const e = { mesh, geo: null, last: null, version: -1, moved: false };
  mesh.velPositions = e;
  POSITIONS.add(e);
  keepPositions(e);
  return mesh;
}

/** (the tests) how many meshes keep their last positions */
export const velPositionsKept = () => POSITIONS.size;

function keepPositions(e) {
  const g = e.mesh.geometry, pos = g?.attributes?.position;
  // (the uniform says so only while its geometry has them: a vertex never reads an attribute that is not there)
  e.mesh.matrixWorld.velKeepsPos = false;
  if (!pos) return;
  if (e.geo !== g) {
    e.geo = g;
    if (!g.velDisposeListen) {
      g.velDisposeListen = true;
      g.addEventListener?.('dispose', () => {
        for (const x of POSITIONS) if (x.geo === g) POSITIONS.delete(x);
      });
    }
  }
  const src = pos.array, n = src.length;
  let prev = g.attributes.velPrevPos;
  if (!prev || prev.array.length !== n || !e.last || e.last.length !== n) {
    // (new, grown or replaced: this frame's positions, no motion)
    prev = new THREE.BufferAttribute(new Float32Array(src), pos.itemSize).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('velPrevPos', prev);
    e.last = new Float32Array(src);
    e.version = pos.version;
    e.moved = false;
    e.mesh.matrixWorld.velKeepsPos = true;
    return;
  }
  e.mesh.matrixWorld.velKeepsPos = true;
  if (pos.version !== e.version) {
    prev.array.set(e.last);
    e.last.set(src);
    e.version = pos.version;
    e.moved = true;
    prev.needsUpdate = true;
  } else if (e.moved) {
    prev.array.set(src);
    e.moved = false;
    prev.needsUpdate = true;
  }
}

// ---- instances re-packed each frame (the city's traffic, the crowds): each one's last pose by its id (WP-TAA4) ----

/** The define a material asks for its instances' last poses by (render/materials.js mat's instMotion option). */
export const VEL_INST_DEFINE = 'VEL_INST_PREV';
/** The re-packed instances' rules (taa.json instances). */
export const VEL_INST = RULES.instances;
const wrapTurn = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/**
 * An instanced mesh's (or several meshes' with the same slots: a car's paint, glass and detail) instances packed anew
 * each frame by their owner, so slot k is not the same vehicle or person from frame to frame: each one's pose kept by
 * its owner's id, and its last frame's written beside its slot in one instanced attribute (velInstPrev: x, y, z the step
 * from where it is to where it was, in the mesh's space; w the turn about the mesh's y from its yaw now to its yaw then),
 * read by the velocity's project chunk where the material has VEL_INST_PREV (VEL_INST_DEFINE). None (zeros) for an
 * instance not put last frame (new, or with no id), one moved past taa.json instances.maxStep or turned past maxTurn
 * (laid out anew), and for every slot when the owner skipped a frame. Its owner:
 *
 *   const IM = new InstanceMotion(cap); IM.attach(mesh.geometry)    (a geometry of the mesh's own: ownGeometry)
 *   IM.begin(); IM.put(slot, id, x, y, z, yaw) …; IM.end(count)       (each frame, as the instances are written)
 *   IM.swap(i, j)                                                     (two slots swapped after: a sort)
 *
 * The frame is the velocity's (velocityFrame): a second packing in the same frame keeps the last frame's poses.
 */
export class InstanceMotion {
  constructor(cap) {
    this.cap = cap;
    this.attr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.attr.name = 'velInstPrev';
    this.cur = new Map(); // id → Float64Array [x, y, z, yaw] this frame
    this.prev = new Map(); // … last frame
    this.pool = [];
    this.frame = null;
  }

  /** The attribute on a geometry (the mesh's own: the slots are this owner's). → geometry */
  attach(geometry) {
    geometry.setAttribute('velInstPrev', this.attr);
    return geometry;
  }

  /** A new packing at the velocity's frame `at`: this frame's poses become the last ones (none if a frame was skipped). */
  begin(at = frame) {
    if (at === this.frame) {
      this.release(this.cur);
      return;
    }
    const keep = this.frame != null && at === this.frame + 1;
    this.release(this.prev);
    if (keep) [this.prev, this.cur] = [this.cur, this.prev];
    else this.release(this.cur);
    this.frame = at;
  }

  release(M) {
    for (const e of M.values()) this.pool.push(e);
    M.clear();
  }

  /** Instance `slot` is `id`'s (any key: an object, a number; null: none), at (x, y, z) facing yaw (rad about y; NaN: not known, no turn). */
  put(slot, id, x, y, z, yaw = NaN) {
    if (slot < 0 || slot >= this.cap) return;
    const a = this.attr.array, o = slot * 4;
    a[o] = a[o + 1] = a[o + 2] = a[o + 3] = 0;
    if (id == null) return;
    let e = this.cur.get(id);
    if (!e) this.cur.set(id, (e = this.pool.pop() ?? new Float64Array(4)));
    (e[0] = x), (e[1] = y), (e[2] = z), (e[3] = yaw);
    const p = this.prev.get(id);
    if (!p) return;
    const dx = p[0] - x, dy = p[1] - y, dz = p[2] - z;
    if (dx * dx + dy * dy + dz * dz > VEL_INST.maxStep * VEL_INST.maxStep) return;
    const turn = Number.isFinite(p[3]) && Number.isFinite(yaw) ? wrapTurn(p[3] - yaw) : 0;
    if (Math.abs(turn) > VEL_INST.maxTurn) return;
    (a[o] = dx), (a[o + 1] = dy), (a[o + 2] = dz), (a[o + 3] = turn);
  }

  /** Slots i and j swapped (the owner's sort after the packing). */
  swap(i, j) {
    const a = this.attr.array;
    for (let c = 0; c < 4; c++) {
      const t = a[i * 4 + c];
      a[i * 4 + c] = a[j * 4 + c];
      a[j * 4 + c] = t;
    }
  }

  /** The packing done: the first `count` slots uploaded. */
  end(count = this.cap) {
    this.attr.clearUpdateRanges?.();
    if (count > 0) this.attr.addUpdateRange?.(0, Math.min(count, this.cap) * 4);
    this.attr.needsUpdate = true;
  }

  /** (the tests) slot k's step and turn */
  at(k) {
    return Array.from(this.attr.array.subarray(k * 4, k * 4 + 4));
  }
}

/**
 * A geometry of a mesh's own over a shared one (a car family's, read once and drawn by several owners): the same
 * attributes and index (the same buffers on the GPU), so an owner's instanced attribute (velInstPrev) is set on its own
 * and not on every owner's. → the new geometry
 */
export function ownGeometry(g) {
  const o = new THREE.BufferGeometry();
  if (!g) return o;
  if (g.index) o.setIndex(g.index);
  for (const [n, a] of Object.entries(g.attributes)) if (n !== 'velInstPrev') o.setAttribute(n, a);
  for (const gr of g.groups) o.addGroup(gr.start, gr.count, gr.materialIndex);
  o.drawRange = { ...g.drawRange };
  if (g.boundingBox) o.boundingBox = g.boundingBox.clone();
  if (g.boundingSphere) o.boundingSphere = g.boundingSphere.clone();
  o.name = g.name;
  o.userData.ownOf = g;
  return o;
}

/** (the tests: the frame counter) */
export const velocityFrameNo = () => frame;

/**
 * The previous bones for a bone texture (three's DataTexture of a skeleton's matrices), at this frame: a texture of
 * their own, three's layout and size, holding the bones as they were at the first call of the last frame (a texture not
 * asked for last frame: this frame's, no motion). Called at each bind (bindPrevBones); the first of a frame moves them
 * on. Disposed with the bone texture.
 */
export function prevBones(bt, at = frame) {
  const data = bt?.image?.data;
  if (!data) return null;
  let P = bt.velPrevBones;
  if (!P || P.tex.image.data.length !== data.length) {
    P?.tex.dispose();
    const tex = new THREE.DataTexture(new Float32Array(data), bt.image.width, bt.image.height, THREE.RGBAFormat, THREE.FloatType);
    tex.name = 'velPrevBones';
    tex.needsUpdate = true;
    P = bt.velPrevBones = { tex, last: new Float32Array(data), frame: at };
    if (!bt.velPrevListen) {
      bt.velPrevListen = true;
      bt.addEventListener?.('dispose', () => {
        bt.velPrevBones?.tex.dispose();
        bt.velPrevBones = null;
      });
    }
    return tex;
  }
  if (P.frame !== at) {
    P.tex.image.data.set(P.frame === at - 1 ? P.last : data);
    P.tex.needsUpdate = true;
    P.last.set(data);
    P.frame = at;
  }
  return P.tex;
}

/**
 * The program uniforms' setValue wrapped (three's WebGLUniforms, reached through a program: not exported): where three
 * binds a skinned object's boneTexture, the program's velPrevBoneTexture (if it has one: VEL_ON skinned programs) gets
 * that skeleton's previous bones (prevBones; or the bone texture itself: no motion of the skin); where it binds an
 * object's modelMatrix (its matrixWorld, for every object it draws), the program's velObjPrev (VEL_ON programs) gets
 * the object's last pose (prevObject) and velPrevPosOn whether its positions' last frame is kept (velPrevPositions).
 * One uniform per object, no program of its own. Once per prototype.
 */
export function bindPrevBones(proto) {
  if (!proto || typeof proto.setValue !== 'function' || proto.velBound) return false;
  proto.velBound = true;
  const set = proto.setValue;
  proto.setValue = function (gl, name, value, textures) {
    set.call(this, gl, name, value, textures);
    if (name === 'modelMatrix') {
      const M = this.map;
      if (M?.velObjPrev) set.call(this, gl, 'velObjPrev', prevObject(value));
      if (M?.velPrevPosOn) set.call(this, gl, 'velPrevPosOn', value?.velKeepsPos ? 1 : 0);
    } else if (name === 'boneTexture' && this.map?.velPrevBoneTexture) set.call(this, gl, 'velPrevBoneTexture', prevBones(value) ?? value, textures);
  };
  return true;
}

/**
 * three's WebGLUniforms prototype, from a tiny program compiled for it (or any program already there whose compile is done:
 * reading one still compiling waits for the driver, WP-SHADERCOST2, gpuAdapter.js programSettled).
 */
function uniformsProto(renderer) {
  const progs = renderer.info?.programs ?? [];
  let prog = progs.find((p) => p?.getUniforms && programSettled(p));
  if (!prog && typeof renderer.compile === 'function') {
    const scene = new THREE.Scene();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
    scene.add(m);
    renderer.compile(scene, new THREE.Camera());
    prog = renderer.properties?.get(m.material)?.currentProgram ?? (renderer.info?.programs ?? []).find((p) => p?.getUniforms && programSettled(p));
    const U = prog?.getUniforms?.();
    const proto = U ? Object.getPrototypeOf(U) : null;
    m.geometry.dispose();
    m.material.dispose();
    return proto;
  }
  const U = prog?.getUniforms?.();
  return U ? Object.getPrototypeOf(U) : null;
}

/**
 * Whether the velocity target can be drawn on this renderer: '' if so, else why not (WebGL 2, float colour buffers
 * for the half-float target with two colour attachments, two draw buffers).
 */
export function velocitySupport(renderer) {
  const gl = renderer?.getContext?.();
  if (!gl) return 'no context';
  if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) return 'not WebGL 2';
  const ext = renderer.extensions;
  const has = (n) => (ext?.has ? ext.has(n) : !!gl.getExtension?.(n));
  if (!has('EXT_color_buffer_float') && !has('EXT_color_buffer_half_float')) return 'no float colour buffers (EXT_color_buffer_float)';
  const n = gl.getParameter?.(gl.MAX_DRAW_BUFFERS) ?? 0;
  if (n < 2) return `${n} draw buffers`;
  return '';
}

let installed = null;
let writes = false;
let matWrites = false;

/** Whether a target is a velocity target (the scene's: its second texture named 'velocity', render/post.js). */
export const isVelocityTarget = (t) => !!t && (t.textures?.length ?? 1) >= 2 && t.textures[1]?.name === 'velocity';

/**
 * The velocity output drawn into from now (on: the scene and its overlay with the TAA on) or not (every other draw:
 * the velocity target's draw buffer 1 NONE). Applied to the bound target at once.
 */
export function velocityWrites(on) {
  on = !!on;
  if (on === writes) return;
  writes = on;
  if (installed) applyDrawBuffers(installed, installed.getRenderTarget());
}

/** (the tests) whether the velocity output is drawn into now */
export const velocityWriting = () => writes;

/**
 * The material output (a velocity target's third texture, render/post.js: the SSR's roughness and metalness) drawn into
 * too while the velocity is (on: the SSR is on, render/ssr.js), else its draw buffer NONE (no bandwidth). Applied at once.
 */
export function materialWrites(on) {
  on = !!on;
  if (on === matWrites) return;
  matWrites = on;
  if (installed) applyDrawBuffers(installed, installed.getRenderTarget());
}

/** (the tests) whether the material output is drawn into with the velocity */
export const materialWriting = () => matWrites;

/**
 * A velocity target just bound: its draw buffers as the gate says. three keeps its own record of the draw buffers
 * (both on, set once per framebuffer) and never sets them again while the target's texture count is the same, so
 * this is set after three's at every bind.
 */
function applyDrawBuffers(renderer, target) {
  if (!isVelocityTarget(target)) return;
  const gl = renderer.getContext();
  const n = target.textures.length;
  const bufs = [];
  // (0 the colour always; 1 the velocity while written; 2 the material output while written and the SSR on)
  for (let i = 0; i < n; i++) bufs.push(i === 0 || (writes && (i === 1 || matWrites)) ? gl.COLOR_ATTACHMENT0 + i : gl.NONE);
  gl.drawBuffers(bufs);
}

// ---- a large program drawn with its first output alone, its motion by a twin (WP-OPCOMPILE4) ----

/**
 * (WP-OPCOMPILE4, FEAT-337) A material whose program is too large to be compiled twice: ANGLE on D3D11 links a program's
 * pixel shader for its first output alone and compiles it again, synchronously, at its first draw with more (the velocity's
 * and the SSR's outputs), the page waiting about as long as its compile took (the figure's near program, ~40 s in the
 * pasture on a Radeon 780M; render/drawLayout.js). Marked solo, it is drawn into the scene's target with its first output
 * only (draw buffers [0, NONE, …]: the set its link foresaw), and right after, over the same pixels, its twin draws the
 * motion and material outputs alone (draw buffers [NONE, 1, 2]): makeTwin(material) → a material skinned and moved as it
 * is (the same vertex stage) with a fragment that writes nothing else (operator/shader.js makeOperatorMotion; its depth
 * test LEQUAL, no depth written). The twin is compiled in the background as any program (render/asyncCompile.js: nothing
 * drawn for it till it is in, marked late for the loading screen): meanwhile the figure's pixels keep the motion of what
 * was drawn under them. Its integer attributes are given as floats before its first draw (render/drawLayout.js
 * floatAttributes: ANGLE's other first-draw compile, the vertex input's).
 *   velocitySolo(material, makeTwin)   marks it (makeTwin kept in its userData: its siblings copied from it keep it too)
 *   velocityTwin(material)             its twin (made once), or null
 */
export function velocitySolo(material, makeTwin) {
  if (material?.userData && typeof makeTwin === 'function') material.userData.velSolo = makeTwin;
  return material;
}
const AUTO = new WeakMap(); // (WP-OPCOMPILE5: a material made solo at its first draw → its twin maker)
const soloOf = (m) => (typeof m?.userData?.velSolo === 'function' && !Object.prototype.hasOwnProperty.call(m.userData, 'motionOf') ? m.userData.velSolo : AUTO.get(m) ?? null);

// ---- (WP-OPCOMPILE5) any large lit program solo, its twin made here ----

const AUTO_R = COMPILE.motion.autoSolo ?? {};
/** Whether large programs are made solo at their first draw: the rules' motion.autoSolo.on, or ?autoSolo=1 / 0 for a visit. */
export function autoSoloOn(search = globalThis.location?.search ?? '') {
  const q = /[?&]autoSolo=([01])(?:&|$)/.exec(search);
  return q ? q[1] === '1' : AUTO_R.on === true;
}
let autoOn = autoSoloOn();
/** (the tests) switch it, → as it was */
export function setAutoSolo(on) {
  const was = autoOn;
  autoOn = !!on;
  return was;
}
const FRAG = new WeakMap(); // GL fragment shader → { chars, twinable } (installVelocity's shaderSource hook)
// (three's blocks that discard under their own defines: the alpha test, the alpha hash, and any block three's numbers made dead
// (its clipping planes' '#if 0 > 0' with none); a program with the alpha test or hash on is not twinned, nor one with clipping
// planes (autoSoloOf: the material's and the renderer's))
const OWN_DISCARDS = /^[ \t]*#(?:ifdef (?:USE_ALPHATEST|USE_ALPHAHASH)\b|if 0 > 0\s*$)/;
const OWN_ON = /#define (?:USE_ALPHATEST|USE_ALPHAHASH)\b/;
/** The text without three's discarding blocks (OWN_DISCARDS: from the line that opens one to its #endif). */
function withoutOwnDiscards(t) {
  const out = [];
  let depth = 0;
  for (const line of t.split('\n')) {
    if (depth > 0) {
      if (/^\s*#if/.test(line)) depth++;
      else if (/^\s*#endif\b/.test(line)) depth--;
      continue;
    }
    if (OWN_DISCARDS.test(line)) {
      depth = 1;
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
}
/**
 * A fragment text as handed over (before the velocity's hook): its length and whether a twin can stand for its outputs 1 and 2:
 * nothing of its own discards (a pixel its program drops is one its twin would write: a cut-out leaf's motion over what is
 * behind it), and it sets no reactivity of its own (velReactive: hair, feathers, a dithered fade; the twin's would be 0).
 */
export function twinableFragment(src) {
  const t = withoutOwnDiscards(String(src ?? ''));
  return !OWN_ON.test(src) && !SSR_NOT.test(t) && !/\bdiscard\b/.test(t) && !/\bvelReactive\s*=/.test(t) && !/\bgl_FragData\b|layout\s*\(\s*location\s*=\s*[1-9]/.test(t);
}
/**
 * A material drawn into the scene's target for the first time: made solo (velocitySolo) when the rules say so (autoSoloOn), its
 * program is in (three's current one) and large (its fragment motion.autoSolo.minFragment characters or more as handed over),
 * it is three's lit standard or physical material, opaque, no alpha test, hash or coverage, every patch of it a patchShader
 * one (render/shaderPatch.js: copied onto its twin), its fragment twinable; and its twin made (litTwin). Decided once a
 * material. → the twin maker or null
 */
const DECIDED = new WeakSet();
function autoSoloOf(renderer, material, object) {
  if (!autoOn || !material || DECIDED.has(material) || !object?.isMesh) return null;
  const prog = renderer.properties?.get?.(material)?.currentProgram;
  if (!prog) return null;
  DECIDED.add(material);
  if (!(material.isMeshStandardMaterial) || material.clippingPlanes?.length || renderer.clippingPlanes?.length || material.transparent || material.alphaTest > 0 || material.alphaHash || material.alphaToCoverage || material.userData?.motionOf || material.userData?.noAutoSolo) return null;
  // (a patch of its own not made by patchShader: not one a twin can copy)
  const own = material.onBeforeCompile, P = patchesOf(material);
  if (typeof own === 'function' && own !== THREE.Material.prototype.onBeforeCompile && (!P.length || P.includes('own'))) return null;
  const f = FRAG.get(prog.fragmentShader);
  if (!f || !f.twinable || f.chars < (AUTO_R.minFragment ?? Infinity)) return null;
  AUTO.set(material, litTwin);
  if (!velocityTwin(material)) {
    AUTO.delete(material);
    return null;
  }
  return litTwin;
}
/** The lit twin's fragment: the material's own roughness and metalness for the SSR (its maps' detail not read), nothing else. */
export const LIT_TWIN_FRAG = `uniform float roughness;uniform float metalness;
void main(){
 gl_FragColor=vec4(0.);
#if defined( VEL_MAT ) && !defined( SSR_SKIP )
 velRough=roughness;velMetal=metalness;velSsr=1.;
#endif
}`;
/**
 * (WP-OPCOMPILE5) A lit material's motion twin (autoSoloOf): its own kind with its settings (three's copy: maps, colours,
 * side, defines: the same vertex stage), its patches copied (each run on the twin; the twin's userData its source's behind
 * its own, so what a patch reads there is the source's and what it writes the twin's), a fragment of the velocity's and
 * material outputs alone (LIT_TWIN_FRAG), drawn LEQUAL a hair nearer, no depth written, compiled in the background with
 * nothing in its place (userData.noStandIn, compileLate), as operator/shader.js makeOperatorMotion's. → the twin
 */
export function litTwin(src) {
  const m = new src.constructor();
  const ud = src.userData;
  src.userData = {};
  try {
    m.copy(src);
  } finally {
    src.userData = ud;
  }
  m.userData = Object.create(ud ?? null, { standIn: { value: null, writable: true }, standInFirst: { value: null, writable: true }, velSolo: { value: null, writable: true } });
  Object.assign(m.userData, { noStandIn: true, compileLate: true, motionOf: src });
  m.name = `${src.name || src.type}:motion`;
  copyPatches(src, m);
  patchShader(m, 'motion', litTwinShader);
  const key = src.customProgramCacheKey;
  m.customProgramCacheKey = () => `${key.call(src)}~motion2`;
  m.depthWrite = false;
  m.depthFunc = THREE.LessEqualDepth;
  m.polygonOffset = true;
  [m.polygonOffsetFactor, m.polygonOffsetUnits] = COMPILE.motion.polygonOffset;
  return m;
}
const litTwinShader = (sh) => {
  sh.fragmentShader = LIT_TWIN_FRAG;
};
const TWINS = new WeakMap();
export function velocityTwin(material) {
  if (TWINS.has(material)) return TWINS.get(material);
  const make = soloOf(material);
  let twin = null;
  try {
    twin = make ? make(material) ?? null : null;
  } catch (e) {
    console.warn('[velocity] no motion twin for', material?.name, e?.message ?? e);
  }
  TWINS.set(material, twin);
  if (twin) material.addEventListener?.('dispose', () => twin.dispose());
  return twin;
}
// (the draw buffers by the outputs drawn: the rest NONE)
const SOLO_OWN = [0], SOLO_TWIN = [1], SOLO_TWIN_MAT = [1, 2];
const drawList = (gl, n, on) => Array.from({ length: n }, (_, i) => (on.includes(i) ? gl.COLOR_ATTACHMENT0 + i : gl.NONE));

/**
 * The velocity on a WebGL2 renderer: the previous bones' binding, the hook on its context's
 * shaderSource (each program's vertex then its fragment, in that order, from three's WebGLProgram), its
 * setRenderTarget (the draw buffers: velocityWrites) and its clear() (the velocity output zeroed after a colour clear
 * of a velocity target while it is drawn into: the clear colour is the sky's, not a motion). → whether it is on (not:
 * velocitySupport's reason in renderer.velocityWhyNot).
 */
export function installVelocity(renderer) {
  if (!renderer?.getContext || renderer.velocityOn) return !!renderer?.velocityOn;
  const why = velocitySupport(renderer);
  if (why) {
    renderer.velocityWhyNot = why;
    return false;
  }
  const gl = renderer.getContext();
  const source = gl.shaderSource.bind(gl);
  // (WP-OPCOMPILE2: each shader's type as it was made, kept here: asking the context (getShaderParameter SHADER_TYPE) was a
  // round trip to the GPU process for every shader handed over, the page waiting behind whatever the GPU process was doing;
  // a shader made before the hook, or by another path, is asked as before)
  const types = new WeakMap();
  if (typeof gl.createShader === 'function') {
    const create = gl.createShader.bind(gl);
    gl.createShader = (type) => {
      const sh = create(type);
      if (sh) types.set(sh, type);
      return sh;
    };
  }
  let pending = false;
  gl.shaderSource = (shader, src) => {
    try {
      const type = types.get(shader) ?? gl.getShaderParameter(shader, gl.SHADER_TYPE);
      if (type === gl.VERTEX_SHADER) {
        const v = velocityVertex(src);
        pending = v.writes;
        src = v.src;
      } else {
        // (WP-OPCOMPILE5: its size and whether a twin can stand for its outputs, for autoSoloOf; only while it is on)
        if (autoOn) FRAG.set(shader, { chars: src.length, twinable: twinableFragment(src) });
        src = velocityFragment(src, pending);
        pending = false;
      }
    } catch {
      // (as it was)
    }
    return source(shader, src);
  };
  const setRT = renderer.setRenderTarget.bind(renderer);
  renderer.setRenderTarget = (target, face, mip) => {
    setRT(target, face, mip);
    applyDrawBuffers(renderer, target);
  };
  const clear = renderer.clear.bind(renderer);
  renderer.clear = (color = true, depth = true, stencil = true) => {
    clear(color, depth, stencil);
    if (color) clearVelocity(renderer);
  };
  // (WP-OPCOMPILE4: a solo material's draws, velocitySolo)
  if (typeof renderer.renderBufferDirect === 'function') {
    const rbd = renderer.renderBufferDirect;
    renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      // (its geometry's integer attributes as floats before its first draw, the shadow pass's too: render/drawLayout.js; not for one
      // made solo by autoSoloOf, whose geometry may be instanced or shared: its vertex input as it was)
      if ((soloOf(object?.material) && !AUTO.has(object.material)) || (soloOf(material) && !AUTO.has(material))) floatAttributes(geometry);
      // (WP-OPCOMPILE5: a large lit program made solo at its first draw into the scene's target, where the rules say so)
      const make = soloOf(material) ?? (writes && autoOn && isVelocityTarget(this.getRenderTarget()) ? autoSoloOf(this, material, object) : null);
      const target = make ? this.getRenderTarget() : null;
      if (!make || !writes || !isVelocityTarget(target)) return rbd.call(this, camera, scene, geometry, material, object, group);
      const n = target.textures.length;
      // its own draw: its first output alone (the set its link foresaw: no second compile of its pixel shader here)
      gl.drawBuffers(drawList(gl, n, SOLO_OWN));
      try {
        rbd.call(this, camera, scene, geometry, material, object, group);
      } finally {
        applyDrawBuffers(this, target);
      }
      // its motion and material outputs by its twin, over the same pixels (through the background compile's gate: drawn
      // once its program is in, nothing meanwhile)
      const twin = velocityTwin(material);
      if (!twin) return;
      gl.drawBuffers(drawList(gl, n, matWrites ? SOLO_TWIN_MAT : SOLO_TWIN));
      try {
        this.renderBufferDirect(camera, scene, geometry, twin, object, group);
      } finally {
        applyDrawBuffers(this, target);
      }
    };
  }
  installed = renderer;
  renderer.velocityOn = true;
  try {
    // (after the hooks: the tiny program compiled for it is a hooked one)
    if (!bindPrevBones(uniformsProto(renderer))) console.warn('[velocity] the previous bones not bound: skinned surfaces carry no motion of their own');
  } catch (e) {
    console.warn('[velocity] the previous bones not bound:', e?.message ?? e);
  }
  return true;
}

const ZERO = new Float32Array(4);
/** The bound target's velocity (its second colour output) zeroed, if it has one and it is drawn into now. */
export function clearVelocity(renderer) {
  const t = renderer.getRenderTarget();
  if (!writes || !isVelocityTarget(t)) return;
  renderer.getContext().clearBufferfv(renderer.getContext().COLOR, 1, ZERO);
  // (the material output: no reflection where nothing was drawn)
  if (matWrites && t.textures.length >= 3) renderer.getContext().clearBufferfv(renderer.getContext().COLOR, 2, ZERO);
}

/** Whether the hook is on (the view's renderer). */
export const velocityInstalled = () => !!installed;
