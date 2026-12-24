import * as THREE from 'three';
import RULES from '../files/rules/taa.json' with { type: 'json' };

/**
 * The velocity target (FEAT-339, AAA roadmap A2; docs/engine/rendering/temporal-aa.md): every program drawn into the
 * scene's target writes, beside its colour, how far its surface moved on the screen since the last frame by its own
 * motion, and how reactive it is (how little history the TAA should keep there: render/taa.js).
 *
 * One shared patch for every program, not one per material, in two parts:
 *
 *  1. three's own vertex chunks (THREE.ShaderChunk: begin_vertex, skinning_pars_vertex, skinning_vertex,
 *     project_vertex), so every built-in material and every onBeforeCompile patch of one (the material library's
 *     `mat`/`matUnique`, the PBR sets, the figures, the trees, the feathers...) carries it:
 *       velPrev   the vertex where it was last frame, in the object's space of this frame (begin_vertex: where it is;
 *                 skinning: through last frame's bones; a patch that moves the vertex by time sets it itself:
 *                 `#ifdef VEL_ON velPrev = …; velBase = transformed; #endif`)
 *       velBase   `transformed` when velPrev was last set: whatever a patch adds to `transformed` after that (a
 *                 bend, a bulge, a morph) is added to velPrev too, as standing still (never a false motion)
 *       vVelCur, vVelPrev   both projected by this frame's matrices (project_vertex): the camera's own motion is
 *                 not in it (render/taa.js MOTION adds it from the depth), the jitter cancels
 *     All of it inside `#ifdef VEL_ON`, which only this module's hook defines: without it (the tests, another
 *     renderer, the shadow and depth programs) the chunks are three's.
 *  2. the hook (installVelocity) on the WebGL2 context's shaderSource, where three hands over a program's whole
 *     text: the vertex gets VEL_ON and the declarations; the fragment gets the second output (location 1) and its
 *     main wrapped, so every program writes it (ShaderMaterials too: a fragment output left unwritten is undefined):
 *       opaque          (vVelCur − vVelPrev in UV, velReactive, 1): velReactive a global (0) a patch may set
 *                       (`#ifdef VEL_OUT velReactive = VEL_R_HAIR; #endif`: hair, fur, feathers, a dithered fade)
 *       blended         (its motion, VEL_R_BLEND, its alpha): blended as its colour (the target's RG the
 *                       coverage-weighted motion, B the reactive coverage)
 *       no motion of its own (a ShaderMaterial without the chunks, a post pass): (0, 0, 0, 0), or nothing on a
 *                       blended one (its alpha 0)
 *
 *   installVelocity(renderer)   once, on the view's WebGL renderer (render/view.js)
 *   velocityFrame()             each frame before anything is drawn (render/view.js render): last frame's bones
 *                               become the previous ones; velocityTimes() just before the main draw (render/taa.js
 *                               beginFrame): the times'
 *   prevTime(u)                 a uniform holding the value u had last frame (a patch's `uTime` → its uTimePrev)
 *   clearVelocity(renderer)     the bound target's velocity zeroed (the overlay's own: render/post.js)
 *
 * The skeletons' bone textures hold both frames: three's computeBoneTexture made twice the room, the previous
 * matrices from texel size²/2 on (velPrevBone in the shader), copied over at a skeleton's first update of a frame.
 */

export const VEL_R = RULES.reactive;

/** The chunks' additions (each inside VEL_ON). */
export const VEL_CHUNKS = {
  begin_vertex: /* glsl */ `
#ifdef VEL_ON
	velPrev = transformed;
	velBase = transformed;
#endif`,
  skinning_pars_vertex: /* glsl */ `
#if defined( USE_SKINNING ) && defined( VEL_ON )
	// last frame's bone i: the bone texture's second half (render/velocity.js skeletonPatch)
	mat4 velPrevBone( const in float i ) {
		int size = textureSize( boneTexture, 0 ).x;
		return getBoneMatrix( i + float( size * size / 8 ) );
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
		#endif
		vVelPrev = projectionMatrix * ( modelViewMatrix * velP );
	}
#endif`,
  project_vertex_after: /* glsl */ `
#ifdef VEL_ON
	vVelCur = gl_Position;
#endif`,
};

const MARK = '/*vel*/';

/** three's chunks with the velocity added (once; idempotent). → whether it changed them. */
export function patchChunks(C = THREE.ShaderChunk) {
  if (C.project_vertex.includes(MARK)) return false;
  C.begin_vertex = C.begin_vertex + MARK + VEL_CHUNKS.begin_vertex + '\n';
  C.skinning_pars_vertex = C.skinning_pars_vertex + MARK + VEL_CHUNKS.skinning_pars_vertex + '\n';
  C.skinning_vertex = MARK + VEL_CHUNKS.skinning_vertex_before + '\n' + C.skinning_vertex + VEL_CHUNKS.skinning_vertex_after + '\n';
  C.project_vertex = MARK + VEL_CHUNKS.project_vertex_before + '\n' + C.project_vertex + VEL_CHUNKS.project_vertex_after + '\n';
  return true;
}

// (three's line before which the vertex's own declarations go: after the prefix's extensions and defines)
const VS_ANCHOR = 'uniform mat4 modelMatrix;';
const FS_ANCHOR = 'layout(location = 0) out highp vec4 pc_fragColor;';
const MAIN = /\bvoid\s+main\s*\(\s*(?:void\s*)?\)/g;

/** A depth or distance program (the shadow maps': no velocity there). */
const isDepth = (src) => /#define (DEPTH_PACKING|DISTANCE)\b/.test(src) || /\bvHighPrecisionZW\b/.test(src);

/**
 * A vertex program's text as handed to the GPU, with VEL_ON and the declarations; → { src, writes } (writes: it
 * sets vVelPrev, so its fragment reads the pair). A raw program (no three prefix) or a depth one as it was.
 */
export function velocityVertex(src) {
  if (!src.includes(VS_ANCHOR) || src.includes('#define VEL_ON') || isDepth(src)) return { src, writes: false };
  const decl = ['#define VEL_ON', 'vec3 velPrev = vec3(0.0);', 'vec3 velBase = vec3(0.0);', 'out highp vec4 vVelCur;', 'out highp vec4 vVelPrev;', ''].join('\n');
  const out = src.replace(VS_ANCHOR, decl + VS_ANCHOR);
  return { src: out, writes: /\bvVelPrev\s*=/.test(src) && /\bvVelCur\s*=/.test(src) };
}

/** The constants the fragments see (the rules' reactive values). */
export function velocityDefines(R = VEL_R) {
  const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
  return [`#define VEL_R_BLEND ${f(R.blend)}`, `#define VEL_R_HAIR ${f(R.hair)}`, `#define VEL_R_FEATHER ${f(R.feather)}`, `#define VEL_R_FADE ${f(R.fade)}`].join('\n');
}

/**
 * A fragment program's text with the second output and its main wrapped (see the head). writes: its vertex sets the
 * pair. A program with its own outputs (GLSL3, raw) or with no single main as it was.
 */
export function velocityFragment(src, writes, R = VEL_R) {
  if (!src.includes(FS_ANCHOR) || src.includes('location = 1') || src.includes('velMain_') || isDepth(src)) return src;
  const mains = src.match(MAIN);
  if (!mains || mains.length !== 1) return src;
  const decl = [
    'layout(location = 1) out highp vec4 velOut;',
    'highp float velReactive = 0.0;',
    '#define VEL_OUT 1',
    velocityDefines(R),
    writes ? 'in highp vec4 vVelCur;\nin highp vec4 vVelPrev;' : '',
    '',
  ].join('\n');
  let out = src.replace(FS_ANCHOR, FS_ANCHOR + '\n' + decl);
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
}
`;
  return out;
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
}

/** (the tests: the frame counter) */
export const velocityFrameNo = () => frame;

/**
 * three's Skeleton with room for last frame's bones: computeBoneTexture's texture twice as large (the previous
 * matrices from bone size²/8 on: velPrevBone), update() copying this frame's to the previous half at its first call
 * of a frame. Once; idempotent. (WebGPU skins from boneMatrices' first bones: the same.)
 */
export function skeletonPatch(S = THREE.Skeleton) {
  const P = S.prototype;
  if (P.velPatched) return false;
  P.velPatched = true;
  P.computeBoneTexture = function () {
    let size = Math.sqrt(this.bones.length * 4 * 2);
    size = Math.max(4, Math.ceil(size / 4) * 4);
    const bm = new Float32Array(size * size * 4);
    const n = this.bones.length * 16;
    bm.set(this.boneMatrices.subarray(0, n));
    bm.set(this.boneMatrices.subarray(0, n), prevOffset(size) * 16);
    const tex = new THREE.DataTexture(bm, size, size, THREE.RGBAFormat, THREE.FloatType);
    tex.needsUpdate = true;
    this.boneMatrices = bm;
    this.boneTexture = tex;
    this.velSize = size;
    return this;
  };
  const update = P.update;
  P.update = function () {
    if (this.velSize && this.velFrame !== frame) {
      this.velFrame = frame;
      const n = this.bones.length * 16;
      this.boneMatrices.copyWithin(prevOffset(this.velSize) * 16, 0, n);
    }
    return update.call(this);
  };
  return true;
}

/** The first bone of the previous frame's half in a bone texture `size` texels a side. */
export const prevOffset = (size) => (size * size) / 8;

let installed = null;

/**
 * The velocity on a WebGL2 renderer: the chunks, the skeletons, and the hook on its context's shaderSource (each
 * program's vertex then its fragment, in that order, from three's WebGLProgram). Also its clear(): the velocity
 * output zeroed after a colour clear of a target that has one (the clear colour is the sky's, not a motion).
 */
export function installVelocity(renderer) {
  if (!renderer?.getContext || renderer.velocityOn) return false;
  const gl = renderer.getContext();
  if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) return false;
  patchChunks();
  skeletonPatch();
  const source = gl.shaderSource.bind(gl);
  let pending = false;
  gl.shaderSource = (shader, src) => {
    try {
      const type = gl.getShaderParameter(shader, gl.SHADER_TYPE);
      if (type === gl.VERTEX_SHADER) {
        const v = velocityVertex(src);
        pending = v.writes;
        src = v.src;
      } else {
        src = velocityFragment(src, pending);
        pending = false;
      }
    } catch {
      // (as it was)
    }
    return source(shader, src);
  };
  const clear = renderer.clear.bind(renderer);
  renderer.clear = (color = true, depth = true, stencil = true) => {
    clear(color, depth, stencil);
    if (color) clearVelocity(renderer);
  };
  renderer.velocityOn = true;
  installed = renderer;
  return true;
}

const ZERO = new Float32Array(4);
/** The bound target's velocity (its second colour output) zeroed, if it has one. */
export function clearVelocity(renderer) {
  const t = renderer.getRenderTarget();
  if (!t || (t.textures?.length ?? 1) < 2) return;
  renderer.getContext().clearBufferfv(renderer.getContext().COLOR, 1, ZERO);
}

/** Whether the hook is on (the view's renderer). */
export const velocityInstalled = () => !!installed;
