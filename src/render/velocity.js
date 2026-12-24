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
 * The previous bones (WP-TAA2): a texture of their own per skeleton (skeleton.velPrevTexture, three's layout and
 * size), bound as velPrevBoneTexture beside three's boneTexture (installVelocity wraps the program uniforms'
 * setValue); three's bone texture is exactly three's (WP-TAA doubled it, the previous half from size²/8 on).
 *
 *   installVelocity(renderer)   once, on the view's WebGL renderer (render/view.js) → whether the velocity is on
 *   velocitySupport(renderer)   → '' or why not (not WebGL 2, no float colour buffers, too few draw buffers)
 *   velocityWrites(on)          the velocity output drawn into from now (the scene's draw) or not
 *   velocityFrame()             each frame before anything is drawn (render/view.js render): last frame's bones
 *                               become the previous ones; velocityTimes() just before the main draw (render/taa.js
 *                               beginFrame): the times'
 *   prevTime(u)                 a uniform holding the value u had last frame (a patch's `uTime` → its uTimePrev)
 *   clearVelocity(renderer)     the bound target's velocity zeroed (the overlay's own: render/post.js)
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
	// last frame's bone i: a texture of its own, three's layout (render/velocity.js skeletonPatch)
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

/** A depth or distance program (the shadow maps': no velocity of their own, an output of zeros). */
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

let keepPrev = false; // (the previous bones kept only where a renderer has the velocity on: installVelocity)

/**
 * three's Skeleton keeping last frame's bones in a texture of their own (velPrevTexture, the same size and layout as
 * three's boneTexture, which stays exactly three's): at its first update of a frame, before this frame's bones are
 * written, the last ones are copied there (a skeleton not drawn last frame: this frame's, no motion). Once; idempotent.
 * keep: whether to keep them (the tests; installVelocity turns it on).
 */
export function skeletonPatch(S = THREE.Skeleton, keep) {
  if (keep !== undefined) keepPrev = !!keep;
  const P = S.prototype;
  if (P.velPatched) return false;
  P.velPatched = true;
  const update = P.update;
  P.update = function () {
    if (!keepPrev || !this.boneTexture) return update.call(this);
    const first = this.velFrame !== frame;
    const fresh = first && this.velFrame !== frame - 1;
    if (first) {
      this.velFrame = frame;
      velPrevOf(this).image.data.set(this.boneMatrices);
    }
    const r = update.call(this);
    const prev = this.velPrevTexture;
    if (fresh) prev.image.data.set(this.boneMatrices);
    if (first) prev.needsUpdate = true;
    return r;
  };
  const dispose = P.dispose;
  P.dispose = function () {
    this.velPrevTexture?.dispose();
    this.velPrevTexture = null;
    return dispose.call(this);
  };
  return true;
}

/** A skeleton's previous-bones texture, made (or remade) at its bone texture's size; tied to the bone texture. */
function velPrevOf(skel) {
  const bt = skel.boneTexture;
  let t = skel.velPrevTexture;
  if (!t || t.image.width !== bt.image.width || t.image.height !== bt.image.height) {
    t?.dispose();
    const data = new Float32Array(bt.image.data.length);
    data.set(skel.boneMatrices);
    t = new THREE.DataTexture(data, bt.image.width, bt.image.height, THREE.RGBAFormat, THREE.FloatType);
    t.name = 'velPrevBones';
    skel.velPrevTexture = t;
  }
  bt.velPrev = t;
  return t;
}

/**
 * The program uniforms' setValue wrapped (three's WebGLUniforms, reached through a program: not exported): where three
 * binds a skinned object's boneTexture, the program's velPrevBoneTexture (if it has one: VEL_ON skinned programs) gets
 * that skeleton's previous bones (or the bone texture itself: no motion of the skin). Once per prototype.
 */
export function bindPrevBones(proto) {
  if (!proto || typeof proto.setValue !== 'function' || proto.velBound) return false;
  proto.velBound = true;
  const set = proto.setValue;
  proto.setValue = function (gl, name, value, textures) {
    set.call(this, gl, name, value, textures);
    if (name === 'boneTexture' && this.map?.velPrevBoneTexture) set.call(this, gl, 'velPrevBoneTexture', value?.velPrev ?? value, textures);
  };
  return true;
}

/** three's WebGLUniforms prototype, from a tiny program compiled for it (or any program already there). */
function uniformsProto(renderer) {
  const progs = renderer.info?.programs ?? [];
  let prog = progs.find((p) => p?.getUniforms && (p.isReady?.() ?? true));
  if (!prog && typeof renderer.compile === 'function') {
    const scene = new THREE.Scene();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
    scene.add(m);
    renderer.compile(scene, new THREE.Camera());
    prog = renderer.properties?.get(m.material)?.currentProgram ?? (renderer.info?.programs ?? []).find((p) => p?.getUniforms);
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
 * A velocity target just bound: its draw buffers as the gate says. three keeps its own record of the draw buffers
 * (both on, set once per framebuffer) and never sets them again while the target's texture count is the same, so
 * this is set after three's at every bind.
 */
function applyDrawBuffers(renderer, target) {
  if (!isVelocityTarget(target)) return;
  const gl = renderer.getContext();
  const n = target.textures.length;
  const bufs = [];
  for (let i = 0; i < n; i++) bufs.push(i === 0 || writes ? gl.COLOR_ATTACHMENT0 + i : gl.NONE);
  gl.drawBuffers(bufs);
}

/**
 * The velocity on a WebGL2 renderer: the chunks, the skeletons, the previous bones' binding, the hook on its context's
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
  patchChunks();
  skeletonPatch(THREE.Skeleton, true);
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
}

/** Whether the hook is on (the view's renderer). */
export const velocityInstalled = () => !!installed;
