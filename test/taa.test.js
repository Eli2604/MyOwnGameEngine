import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { halton, jitterSequence, jitterProjection, toYCoCg, fromYCoCg, clipAABB, neighbourBox, feedbackOf, rcasPixel, TAA_TIERS, TAA_RULES, TemporalAA, MOTION_FRAG, TAA_RESOLVE, RCAS_FRAG, frameBlack, readGrid } from '../src/render/taa.js';
import { VEL_CHUNKS, inlineVelocity, prevBones, velocityVertex, velocityFragment, velocityDefines, withPrevTime, prevTime, velocityFrame, velocityTimes, velocitySupport, installVelocity, velocityWrites, velocityWriting, clearVelocity, bindPrevBones, isVelocityTarget, prevObject, velocityStill, velPrevPositions, VEL_RIGID } from '../src/render/velocity.js';
import { QUALITY_LEVELS, QUALITY_PRESETS, presetOf } from '../src/render/quality.js';

// Temporal AA, velocity and upscaling (FEAT-339, AAA roadmap A2): the jitter, the clipping's maths, the reactive mask,
// the tier table, and the velocity patch in every moving program's shader text.

const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

test('halton: the radical inverse; the jitter cycle inside the pixel, each point its own, centred', () => {
  assert.equal(halton(1, 2), 0.5);
  assert.equal(halton(2, 2), 0.25);
  assert.equal(halton(3, 2), 0.75);
  assert.ok(near(halton(1, 3), 1 / 3));
  assert.ok(near(halton(5, 3), 7 / 9));
  for (const n of [8, 16]) {
    const s = jitterSequence(n);
    assert.equal(s.length, n);
    for (const [x, y] of s) assert.ok(x > -0.5 && x < 0.5 && y > -0.5 && y < 0.5);
    assert.equal(new Set(s.map((p) => p.join())).size, n);
    const mx = s.reduce((a, p) => a + p[0], 0) / n, my = s.reduce((a, p) => a + p[1], 0) / n;
    assert.ok(Math.abs(mx) < 0.07 && Math.abs(my) < 0.07, `${n}: mean ${mx}, ${my}`);
  }
});

test('the jitter on the projection: the picture shifts by +j pixels (pixel k samples k + 0.5 − j), and it is put back', () => {
  const W = 800, H = 600;
  for (const cam of [new THREE.PerspectiveCamera(50, W / H, 0.1, 100), new THREE.OrthographicCamera(-4, 4, 3, -3, 0.1, 100)]) {
    cam.position.set(1, 2, 5);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const p = new THREE.Vector3(0.3, 0.4, -0.2);
    const px = (P) => {
      const v = p.clone().applyMatrix4(cam.matrixWorldInverse).applyMatrix4(P);
      return [(v.x * 0.5 + 0.5) * W, (v.y * 0.5 + 0.5) * H];
    };
    const a = px(cam.projectionMatrix);
    const b = px(jitterProjection(cam.projectionMatrix.clone(), 0.25, -0.375, W, H));
    assert.ok(near(b[0] - a[0], 0.25, 1e-6) && near(b[1] - a[1], -0.375, 1e-6), `${cam.type}: ${b[0] - a[0]}, ${b[1] - a[1]}`);
  }
  // TemporalAA: on the camera for the draw, back after; the cycle from its start after a reset
  const cam = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 100);
  cam.updateMatrixWorld();
  const was = cam.projectionMatrix.clone();
  const T = new TemporalAA();
  T.configure(TAA_TIERS.high, true);
  const j = T.beginFrame(cam, W, H);
  assert.deepEqual(j, jitterSequence(8)[0]);
  assert.ok(!cam.projectionMatrix.equals(was));
  assert.equal(T.takeReset(), true, 'the first frame has no history');
  T.endFrame();
  assert.ok(cam.projectionMatrix.equals(was));
  T.beginFrame(cam, W, H);
  T.endFrame();
  assert.equal(T.takeReset(), false);
  assert.deepEqual(T.jitter, jitterSequence(8)[1]);
  // a cut (moved past reset.move in one frame): the history dropped, the cycle again from its first point
  cam.position.x += TAA_RULES.reset.move + 1;
  cam.updateMatrixWorld();
  assert.deepEqual(T.beginFrame(cam, W, H), jitterSequence(8)[0]);
  assert.equal(T.takeReset(), true);
  T.endFrame();
  // TAA off: no jitter
  T.configure(TAA_TIERS.lowest, false);
  assert.deepEqual(T.beginFrame(cam, W, H), [0, 0]);
  assert.ok(cam.projectionMatrix.equals(was));
  T.endFrame();
});

test('the look bench: a plain average of one jitter cycle after the view stops, then held; any change starts it again', () => {
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  cam.updateMatrixWorld();
  const T = new TemporalAA();
  T.bench = true;
  T.configure(TAA_TIERS.high, true);
  const shares = [];
  for (let i = 0; i < 12; i++) {
    T.beginFrame(cam, 100, 100);
    shares.push(T.fixedShare());
    T.endFrame();
  }
  assert.deepEqual(shares.slice(0, 8), [1, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 7, 1 / 8]);
  assert.deepEqual(shares.slice(8), [0, 0, 0, 0]);
  cam.position.x += 0.01;
  cam.updateMatrixWorld();
  T.beginFrame(cam, 100, 100);
  assert.equal(T.fixedShare(), 1);
  T.endFrame();
  assert.equal(new TemporalAA().fixedShare(), -1, 'off the bench: the usual blend');
});

test('the clipping: YCoCg both ways, the box from the neighbourhood, the history clipped toward its centre', () => {
  for (const c of [[0.2, 0.5, 0.9], [1, 0, 0], [0.3, 0.3, 0.3]]) {
    const r = fromYCoCg(toYCoCg(c));
    for (let i = 0; i < 3; i++) assert.ok(near(r[i], c[i], 1e-12));
  }
  assert.deepEqual(toYCoCg([0.5, 0.5, 0.5]), [0.5, 0, 0]);
  const mn = [0, 0, 0], mx = [1, 1, 1];
  assert.deepEqual(clipAABB([0.5, 0.2, 0.9], mn, mx), [0.5, 0.2, 0.9], 'inside: as it was');
  const q = clipAABB([2, 0.5, 0.5], mn, mx);
  assert.ok(near(q[0], 1, 1e-4) && near(q[1], 0.5, 1e-4) && near(q[2], 0.5, 1e-4), String(q));
  // along the line to the centre: the direction kept
  const r = clipAABB([3, 1.5, 0.5], mn, mx);
  assert.ok(near((r[1] - 0.5) / (r[0] - 0.5), 1 / 2.5, 1e-4) && r[0] <= 1 + 1e-4);
  // the variance box sits inside the min-max box, narrower with an outlier
  const S = [[0.5, 0, 0], [0.52, 0, 0], [0.48, 0, 0], [0.5, 0.01, 0], [0.5, -0.01, 0], [0.51, 0, 0.01], [0.49, 0, -0.01], [0.5, 0, 0], [1.5, 0, 0]].map((c) => c);
  const B = neighbourBox(S, TAA_RULES.resolve.clipGamma);
  assert.ok(B.max[0] < 1.5 && B.min[0] >= 0.48 - 1e-12, JSON.stringify(B));
  // the shader has the same clip and the same colour space
  for (const k of ['clipAABB', 'toYCoCg', 'fromYCoCg', 'historyAt', 'uClipGamma', 'mean - uClipGamma * sd']) assert.ok(TAA_RESOLVE.includes(k), k);
});

test('the feedback: still keeps the most, fast and reactive less, off the screen or reset none', () => {
  const Q = TAA_RULES.resolve, K = TAA_RULES.reactive.k;
  assert.equal(feedbackOf({}), Q.feedMax);
  assert.ok(near(feedbackOf({ speedPx: Q.fastPx * 4 }), Q.feedMin));
  assert.ok(feedbackOf({ speedPx: Q.fastPx / 2 }) < Q.feedMax && feedbackOf({ speedPx: Q.fastPx / 2 }) > Q.feedMin);
  assert.ok(near(feedbackOf({ reactive: 1 }), Q.feedMax * (1 - K)));
  assert.ok(feedbackOf({ reactive: 0.5 }) > feedbackOf({ reactive: 1 }));
  assert.equal(feedbackOf({ off: true }), 0);
  assert.equal(feedbackOf({ reset: true }), 0);
  // the reactive values: hair, feathers, particles (blend), fades, in 0..1, each keeping less than a still pixel
  for (const k of ['blend', 'hair', 'feather', 'fade']) {
    const v = TAA_RULES.reactive[k];
    assert.ok(v > 0 && v <= 1, k);
    assert.ok(feedbackOf({ reactive: v }) < Q.feedMax, k);
  }
  assert.match(velocityDefines(), /#define VEL_R_HAIR 0\.5/);
});

test('RCAS: a flat patch unchanged, an edge steeper, never out of range; none at sharpen −1', () => {
  const g = [0.4, 0.4, 0.4];
  assert.deepEqual(rcasPixel(g, g, g, g, g, 0).map((v) => +v.toFixed(9)), g);
  const dark = [0.2, 0.2, 0.2], light = [0.8, 0.8, 0.8], mid = [0.5, 0.5, 0.5];
  const out = rcasPixel(light, light, mid, dark, dark, 0);
  // (the centre between a light and a dark side: pushed away from their mean only within the local range)
  for (const v of out) assert.ok(v >= 0 && v <= 1);
  const c = rcasPixel(mid, mid, [0.6, 0.6, 0.6], mid, mid, 0);
  assert.ok(c[0] > 0.6 && c[0] <= 1, `a bright dot brighter: ${c[0]}`);
  const soft = rcasPixel(mid, mid, [0.6, 0.6, 0.6], mid, mid, 2);
  assert.ok(soft[0] < c[0] && soft[0] > 0.6);
  for (const k of ['-0.1875', 'hitMin', 'hitMax', 'uSharp']) assert.ok(RCAS_FRAG.includes(k), k);
});

test('the tier table: every tier, TAA on from low up, TAAU on medium and low (rendering below the screen), the numbers in the rules', () => {
  assert.deepEqual(Object.keys(TAA_TIERS), QUALITY_LEVELS);
  for (const L of QUALITY_LEVELS) {
    const t = presetOf(QUALITY_LEVELS.indexOf(L)).taa;
    assert.deepEqual(t, TAA_TIERS[L], L);
    assert.equal(QUALITY_PRESETS[L].taa, TAA_TIERS[L]);
    assert.ok([8, 16].includes(t.jitter), L);
    assert.equal(typeof t.on, 'boolean');
    if (t.upscale) assert.ok(QUALITY_PRESETS[L].scale < 1 && t.on, `${L}: upscales from below the screen`);
  }
  for (const L of ['ultra', 'high', 'medium', 'low']) assert.ok(TAA_TIERS[L].on, L);
  for (const L of ['medium', 'low']) assert.ok(TAA_TIERS[L].upscale, L);
  for (const L of ['ultra', 'high']) assert.ok(!TAA_TIERS[L].upscale && QUALITY_PRESETS[L].scale === 1, L);
  for (const k of ['feedMax', 'feedMin', 'fastPx', 'clipGamma', 'filter']) assert.ok(Number.isFinite(TAA_RULES.resolve[k]), k);
  assert.ok(TAA_RULES.resolve.feedMax > TAA_RULES.resolve.feedMin);
});

test('the velocity chunks: put round three\'s own chunks in the program\'s text, inside VEL_ON, once; THREE.ShaderChunk never changed', () => {
  const C = THREE.ShaderChunk;
  const before = { ...C };
  const body = ['void main() {', C.begin_vertex, C.skinning_vertex, C.project_vertex, '}'].join('\n');
  const src = C.skinning_pars_vertex + '\n' + body;
  const out = inlineVelocity(src);
  assert.equal(inlineVelocity(out), out, 'once');
  for (const k of Object.keys(before)) assert.equal(C[k], before[k], `ShaderChunk.${k} as three's`);
  // each chunk still whole, the additions round it
  for (const k of ['begin_vertex', 'skinning_pars_vertex', 'skinning_vertex', 'project_vertex']) assert.equal(out.split(C[k]).length, 2, k);
  assert.ok(out.indexOf('velPrev = transformed;') > out.indexOf(C.begin_vertex));
  assert.ok(out.indexOf('velPrevBone( skinIndex.x )') < out.indexOf(C.skinning_vertex));
  assert.ok(out.indexOf('velBase = transformed;', out.indexOf(C.skinning_vertex)) > out.indexOf(C.skinning_vertex));
  assert.ok(out.indexOf('vVelPrev =') < out.indexOf(C.project_vertex) && out.indexOf('vVelCur = gl_Position;') > out.indexOf(C.project_vertex));
  // a patch's own copy of a line (not the whole chunk) left alone
  const own = 'void main() { vec4 mvPosition = vec4(1.0); gl_Position = projectionMatrix * mvPosition; }';
  assert.equal(inlineVelocity(own), own);
  for (const [k, v] of Object.entries(VEL_CHUNKS)) {
    assert.equal((v.match(/#if/g) ?? []).length, (v.match(/#endif/g) ?? []).length, k);
    assert.equal((v.match(/\{/g) ?? []).length, (v.match(/\}/g) ?? []).length, k);
    assert.match(v, /VEL_ON/, k);
  }
});

/** A program's text as three hands it over (the prefix's anchors), for the hook. */
const VS = (body, defs = '') => `#version 300 es\n#define attribute in\n#define varying out\n#define texture2D texture\n${defs}#define SHADER_TYPE MeshStandardMaterial\nuniform mat4 modelMatrix;\nuniform mat4 modelViewMatrix;\nuniform mat4 projectionMatrix;\n${body}`;
const FS = (body, defs = '') => `#version 300 es\n#define varying in\nlayout(location = 0) out highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\n${defs}precision highp float;\n${body}`;

test('the hook: the vertex gets VEL_ON and the pair; the fragment the second output and its main wrapped', () => {
  const C = THREE.ShaderChunk;
  const lit = VS(`in vec3 position;\nvoid main() {\n${C.begin_vertex}\n${C.project_vertex}\n}\n`);
  const v = velocityVertex(lit);
  assert.equal(v.writes, true);
  assert.ok(v.src.indexOf('#define VEL_ON') < v.src.indexOf('uniform mat4 modelMatrix;'));
  assert.ok(v.src.startsWith('#version 300 es\n'));
  for (const d of ['vec3 velPrev = vec3(0.0);', 'vec3 velBase = vec3(0.0);', 'out highp vec4 vVelCur;', 'out highp vec4 vVelPrev;']) assert.ok(v.src.includes(d), d);
  // a ShaderMaterial of its own (no chunks): declared, not written; its fragment reads nothing of it
  const plain = velocityVertex(VS('in vec3 position;\nvoid main() { gl_Position = vec4(position, 1.0); }\n'));
  assert.equal(plain.writes, false);
  const frag = FS('void main() {\n  if (pc_fragColor.a < 0.0) return;\n  gl_FragColor = vec4(1.0);\n}\n', '#define OPAQUE\n');
  const fw = velocityFragment(frag, true);
  assert.ok(fw.includes('layout(location = 1) out highp vec4 velOut;'));
  assert.ok(fw.indexOf('velOut;') < fw.indexOf('precision highp float;'), 'before any statement that needs a precision');
  assert.ok(fw.includes('in highp vec4 vVelCur;'));
  assert.equal((fw.match(/\bvoid\s+main\s*\(/g) ?? []).length, 1);
  assert.ok(fw.includes('void velMain_()') && fw.includes('velMain_();'));
  assert.ok(fw.includes('#ifdef OPAQUE') && fw.includes('VEL_R_BLEND'));
  const fn = velocityFragment(frag, false);
  assert.ok(!fn.includes('in highp vec4 vVelCur;'));
  assert.match(fn, /velOut = vec4\(velV, clamp\(velReactive, 0\.0, 1\.0\), 0\.0\)/, 'no motion of its own: flagged so');
  // left alone: raw programs, depth and distance programs, a program with outputs of its own, twice
  assert.equal(velocityVertex('#version 300 es\nvoid main() {}').src, '#version 300 es\nvoid main() {}');
  assert.equal(velocityFragment('#version 300 es\nout vec4 c;\nvoid main() {}', true), '#version 300 es\nout vec4 c;\nvoid main() {}');
  const depthV = VS('varying vec2 vHighPrecisionZW;\nvoid main() {}');
  assert.equal(velocityVertex(depthV).src, depthV);
  // a depth program: the output too (zeros, never a motion): drawn with the velocity's draw buffer on it is valid
  const depthF = FS('void main() {}', '#define DEPTH_PACKING 3201\n');
  const df = velocityFragment(depthF, true);
  assert.ok(df.includes('layout(location = 1) out highp vec4 velOut;') && !df.includes('in highp vec4 vVelCur;'));
  assert.equal(velocityFragment(fw, true), fw);
  const mrt = FS('layout(location = 1) out vec4 g;\nvoid main() {}');
  assert.equal(velocityFragment(mrt, false), mrt);
});

test('withPrevTime: the block run at the last frame\'s time into vVelPrev, then as it was', () => {
  const block = 'vec4 mvPosition = vec4(transformed + vec3(sin(uTime), 0.0, 0.0), 1.0);\ngl_Position = projectionMatrix * modelViewMatrix * mvPosition;';
  const t = withPrevTime(block);
  const i = t.indexOf('#define uTime uTimePrev'), j = t.indexOf('vVelPrev = gl_Position;'), k = t.indexOf('#undef uTime'), l = t.lastIndexOf(block), m = t.indexOf('vVelCur = gl_Position;');
  assert.ok(i > 0 && i < j && j < k && k < l && l < m, t);
  assert.equal(t.split(block).length - 1, 2);
  assert.equal((t.match(/#ifdef VEL_ON/g) ?? []).length, 2);
});

test('every moving program writes its motion or its reactive mask (the shader text)', () => {
  const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  // skinned figures: three's skinning chunk (every skinned material); the bones' previous half
  assert.ok(VEL_CHUNKS.skinning_vertex_before.includes('velPrevBone') && VEL_CHUNKS.skinning_pars_vertex.includes('uniform highp sampler2D velPrevBoneTexture;'));
  assert.ok(!VEL_CHUNKS.skinning_pars_vertex.includes('boneTexture,') && !/getBoneMatrix\(/.test(VEL_CHUNKS.skinning_pars_vertex), 'never three\'s bone texture: a texture of its own');
  // the trees, their leaf cards and the grass tufts: their wind at the last frame's time
  const trees = src('render/trees.js');
  assert.equal((trees.match(/withPrevTime\(/g) ?? []).length, 3);
  assert.match(trees, /uTimePrev = prevTime\(this\.windU\.uTime\)/);
  // the fine grass: the wind's bend at the last frame's time
  const grass = src('render/grassFur.js');
  for (const k of ['uTimePrev', 'velPrev = transformed + vec3(offp.x - off.x', 'velBase = transformed;', 'prevTime(this.shared.uTime)']) assert.ok(grass.includes(k), k);
  // the particles: where each was at the last frame's time
  const parts = src('render/particles.js');
  for (const k of ['vVelPrev = projectionMatrix * velMv;', 'vVelCur = gl_Position;', 'uTimePrev', 'prevTime(this.uniforms.uTime)']) assert.ok(parts.includes(k), k);
  // hair, fur and feather cards: the reactive mask
  assert.match(src('operator/hairGroom.js'), /velReactive = VEL_R_HAIR/);
  assert.match(src('render/coatCards.js'), /velReactive = VEL_R_HAIR/);
  assert.match(src('render/feathers.js'), /velReactive = VEL_R_FEATHER/);
  // the camera's own motion: the motion pass from the depth (static geometry)
  for (const k of ['uInvVP', 'uPrevVP', 'texelFetch(tDepth', 'motion += v.xy']) assert.ok(MOTION_FRAG.includes(k), k);
  // the chain: the scene's target has the velocity output, the passes in it, SMAA/FXAA off under TAA
  const post = src('render/post.js');
  for (const k of ['count: 3', 'new SceneMark(this)', 'new MotionPass(', 'new TAAPass(', '!taa && p.aa === \'smaa\'']) assert.ok(post.includes(k), k);
});

test('three\'s Skeleton untouched; last frame\'s bones a texture of their own, moved on at the first bind of a frame', () => {
  assert.equal(THREE.Skeleton.prototype.velPatched, undefined, 'no prototype patch');
  const threeSize = (n) => Math.max(4, Math.ceil(Math.sqrt(n * 4) / 4) * 4);
  for (const n of [3, 130]) {
    const S = new THREE.Skeleton(Array.from({ length: n }, () => new THREE.Bone()));
    S.computeBoneTexture();
    assert.equal(S.boneTexture.image.width, threeSize(n), `${n} bones: three's size`);
    assert.equal(S.boneMatrices.length, threeSize(n) ** 2 * 4, `${n} bones: three's array`);
  }
  const bones = [0, 1, 2].map(() => new THREE.Bone());
  bones[1].position.x = 1;
  const S = new THREE.Skeleton(bones);
  for (const b of bones) b.updateMatrixWorld(true);
  S.computeBoneTexture();
  S.update();
  const bt = S.boneTexture;
  const P = prevBones(bt, 10);
  assert.ok(P && P !== bt && P.image.width === bt.image.width && P.image.data.length === bt.image.data.length);
  assert.equal(P.image.data[16 + 12], 1, 'first asked: this frame\'s (no motion)');
  bones[1].position.x = 3;
  bones[1].updateMatrixWorld(true);
  S.update();
  assert.equal(prevBones(bt, 11), P, 'the same texture');
  assert.equal(S.boneMatrices[16 + 12], 3, 'this frame, where three has it');
  assert.equal(P.image.data[16 + 12], 1, 'the last frame');
  assert.equal(prevBones(bt, 11).image.data[16 + 12], 1, 'a second bind of the frame: kept');
  bones[1].position.x = 4;
  bones[1].updateMatrixWorld(true);
  S.update();
  prevBones(bt, 12);
  assert.equal(P.image.data[16 + 12], 3);
  S.update();
  prevBones(bt, 20);
  assert.equal(P.image.data[16 + 12], 4, 'not asked for some frames: this frame\'s, no motion');
  let disposed = 0;
  P.addEventListener('dispose', () => disposed++);
  S.dispose();
  assert.equal(disposed, 1, 'gone with the bone texture');
});

test('the previous bones bound beside three\'s boneTexture, only in programs that read them', () => {
  class U {
    constructor(map) {
      this.map = map;
      this.calls = [];
    }
    setValue(gl, name, value) {
      this.calls.push([name, value]);
    }
  }
  assert.equal(bindPrevBones(U.prototype), true);
  assert.equal(bindPrevBones(U.prototype), false, 'once');
  const S = new THREE.Skeleton([new THREE.Bone()]);
  S.computeBoneTexture();
  const bt = S.boneTexture;
  const vel = new U({ boneTexture: {}, velPrevBoneTexture: {} });
  vel.setValue(null, 'boneTexture', bt);
  assert.equal(vel.calls.length, 2);
  assert.equal(vel.calls[1][0], 'velPrevBoneTexture');
  assert.equal(vel.calls[1][1].name, 'velPrevBones');
  const odd = new U({ boneTexture: {}, velPrevBoneTexture: {} });
  odd.setValue(null, 'boneTexture', { name: 'no data' });
  assert.equal(odd.calls[1][1].name, 'no data', 'nothing to copy: the bones themselves (no motion)');
  const plain = new U({ boneTexture: {} });
  plain.setValue(null, 'boneTexture', bt);
  assert.deepEqual(plain.calls, [['boneTexture', bt]], 'a program without VEL_ON: three\'s alone');
});

// ---- a WebGL 2 stand-in: the draw buffers, the hook, the read-back ----
globalThis.WebGL2RenderingContext ??= class WebGL2RenderingContext {};
function fakeGL({ drawBuffers = 8, read = () => 0 } = {}) {
  const gl = Object.create(globalThis.WebGL2RenderingContext.prototype);
  Object.assign(gl, {
    COLOR_ATTACHMENT0: 0x8ce0, NONE: 0, COLOR: 0x1800, VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, SHADER_TYPE: 0x8b4f,
    MAX_DRAW_BUFFERS: 0x8824, NO_ERROR: 0, RGBA: 0x1908, FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401,
    drawingBufferWidth: 100, drawingBufferHeight: 50,
    log: { drawBuffers: [], clears: [], sources: [] },
    drawBuffers(b) { this.log.drawBuffers.push([...b]); },
    clearBufferfv(kind, i) { this.log.clears.push(i); },
    getParameter(p) { return p === this.MAX_DRAW_BUFFERS ? drawBuffers : 0; },
    getShaderParameter(sh) { return sh.type; },
    shaderSource(sh, src) { this.log.sources.push(src); },
    getError() { return 0; },
    readPixels(x, y, w, h, f, t, buf) { const v = read(this.bound, x, y); buf[0] = buf[1] = buf[2] = t === this.FLOAT ? v : Math.round(v * 255); buf[3] = 1; },
  });
  return gl;
}
function fakeRenderer(gl, exts = ['EXT_color_buffer_float']) {
  return {
    gl,
    rt: null,
    getContext: () => gl,
    extensions: { has: (n) => exts.includes(n) },
    setRenderTarget(t) { this.rt = t; gl.bound = t; },
    getRenderTarget() { return this.rt; },
    clear() {},
    info: { programs: [] },
    properties: { get: () => ({ currentProgram: { diagnostics: { runnable: true } } }) },
  };
}
const velTarget = () => {
  const t = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, count: 2 });
  t.textures[1].name = 'velocity';
  return t;
};

test('the velocity only where it can be drawn: WebGL 2, float colour buffers, two draw buffers', () => {
  assert.equal(velocitySupport(fakeRenderer(fakeGL())), '');
  assert.match(velocitySupport(fakeRenderer(fakeGL(), [])), /float colour buffers/);
  assert.match(velocitySupport(fakeRenderer(fakeGL({ drawBuffers: 1 }))), /draw buffers/);
  assert.match(velocitySupport({ getContext: () => ({}) }), /WebGL 2/);
  const R = fakeRenderer(fakeGL(), []);
  assert.equal(installVelocity(R), false);
  assert.match(R.velocityWhyNot, /float/);
});

test('the draw buffers: the velocity\'s on only while the scene is drawn with the TAA on, every other draw NONE', () => {
  const gl = fakeGL();
  const R = fakeRenderer(gl);
  assert.equal(installVelocity(R), true);
  const C0 = gl.COLOR_ATTACHMENT0;
  const T = velTarget();
  assert.ok(isVelocityTarget(T) && isVelocityTarget(T.clone()), 'the composer\'s clone too');
  velocityWrites(false);
  R.setRenderTarget(T);
  assert.deepEqual(gl.log.drawBuffers.at(-1), [C0, gl.NONE], 'a post pass: its draw buffer 1 off (three\'s OutputPass has no output there)');
  R.clear();
  assert.deepEqual(gl.log.clears, [], 'no velocity cleared while it is not drawn');
  velocityWrites(true);
  assert.deepEqual(gl.log.drawBuffers.at(-1), [C0, C0 + 1], 'the scene\'s draw: both, on the bound target at once');
  assert.equal(velocityWriting(), true);
  R.clear();
  assert.deepEqual(gl.log.clears, [1], 'the colour clear zeroes the velocity');
  R.setRenderTarget(T);
  assert.deepEqual(gl.log.drawBuffers.at(-1), [C0, C0 + 1], 'set again at every bind (three set its own once)');
  velocityWrites(false);
  assert.deepEqual(gl.log.drawBuffers.at(-1), [C0, gl.NONE]);
  const n = gl.log.drawBuffers.length;
  R.setRenderTarget(new THREE.WebGLRenderTarget(4, 4));
  R.setRenderTarget(null);
  assert.equal(gl.log.drawBuffers.length, n, 'other targets and the canvas as three leaves them');
  clearVelocity(R);
  assert.deepEqual(gl.log.clears, [1]);
});

test('every fragment program: one output at location 0, one at location 1 (the hook through the context); the chain\'s last writes alpha 1', () => {
  const gl = fakeGL();
  const R = fakeRenderer(gl);
  installVelocity(R);
  const count = (src, loc) => (src.match(new RegExp(`layout\\(location = ${loc}\\)`, 'g')) ?? []).length;
  const pairs = [
    [VS('in vec3 position;\nvoid main() {\nvVelPrev = vec4(0.0);\nvVelCur = vec4(0.0);\ngl_Position = vec4(position, 1.0);\n}\n'), FS('void main() { gl_FragColor = vec4(1.0); }\n', '#define OPAQUE\n')],
    [VS('varying vec2 vHighPrecisionZW;\nvoid main() {}\n'), FS('void main() { gl_FragColor = vec4(1.0); }\n', '#define DEPTH_PACKING 3201\n')],
    ...[MOTION_FRAG, TAA_RESOLVE, RCAS_FRAG].map((f) => [VS('varying vec2 vUv;\nvoid main() {}\n'), FS(f)]),
  ];
  for (const [v, f] of pairs) {
    gl.shaderSource({ type: gl.VERTEX_SHADER }, v);
    gl.shaderSource({ type: gl.FRAGMENT_SHADER }, f);
    const out = gl.log.sources.at(-1);
    assert.equal(count(out, 0), 1, out.slice(0, 200));
    assert.equal(count(out, 1), 1, out.slice(0, 200));
    assert.equal((out.match(/\bvoid\s+main\s*\(/g) ?? []).length, 1);
  }
  // a raw GLSL 1 program (three's OutputPass): left as it is: drawn only with the velocity's draw buffer off (above)
  const raw = 'precision highp float;\nuniform sampler2D tDiffuse;\nvarying vec2 vUv;\nvoid main() { gl_FragColor = texture2D(tDiffuse, vUv); }';
  gl.shaderSource({ type: gl.VERTEX_SHADER }, 'void main() {}');
  gl.shaderSource({ type: gl.FRAGMENT_SHADER }, raw);
  assert.equal(gl.log.sources.at(-1), raw);
  // the sharpening (the screen) writes alpha 1 at every exit; the resolve (the history) its weight only on the bench
  for (const f of [RCAS_FRAG]) {
    const writes = f.match(/gl_FragColor = [^;]+;/g);
    assert.ok(writes.length >= 2);
    for (const w of writes) assert.match(w, /, 1\.0\);$/, w);
  }
  // and the chain: the scene's and the overlay's draw the only ones with the velocity on
  const post = fs.readFileSync(new URL('../src/render/post.js', import.meta.url), 'utf8');
  assert.equal((post.match(/velocityWrites\((this|P)\.taaOn\)/g) ?? []).length, 2);
  assert.equal((post.match(/velocityWrites\(false\)/g) ?? []).length, 3);
});

test('the fallback: a black resolve of a lit frame found by reading a few texels; the TAA off, SMAA back, warned once', async () => {
  assert.equal(frameBlack([0.5, 0.2], [0, 0]), true);
  assert.equal(frameBlack([0.5, 0.2], [0.3, 0.1]), false);
  assert.equal(frameBlack([0.001, 0], [0, 0]), null, 'a dark input: nothing known yet');
  assert.equal(frameBlack(null, [0]), null);
  // the read-back: the targets as float, the canvas as bytes
  const gl = fakeGL({ read: (t) => (t ? 0.6 : 0) });
  const R = fakeRenderer(gl);
  const T = velTarget();
  const inp = readGrid(R, T);
  assert.equal(inp.length, 25);
  assert.ok(inp.every((v) => Math.abs(v - 0.6) < 1e-6));
  assert.ok(readGrid(R, null).every((v) => v === 0));
  const { TAAPass, MotionPass } = await import('../src/render/taa.js');
  const failed = [];
  const pass = Object.assign(Object.create(TAAPass.prototype), { renderToScreen: true, resolve: {}, sharpen: {}, motion: { material: {} }, post: { taaFail: (r) => failed.push(r) } });
  assert.match(pass.selfCheck(R, null, T), /black/);
  assert.equal(pass.checked, true);
  const fine = fakeGL({ read: () => 0.6 });
  const pass2 = Object.assign(Object.create(TAAPass.prototype), { renderToScreen: true, resolve: {}, sharpen: {}, motion: { material: {} } });
  assert.equal(pass2.selfCheck(fakeRenderer(fine), null, T), '');
  // a program that did not link
  const R3 = fakeRenderer(fakeGL({ read: () => 0.6 }));
  R3.properties.get = () => ({ currentProgram: { diagnostics: { runnable: false } } });
  assert.match(Object.assign(Object.create(TAAPass.prototype), { resolve: {}, sharpen: {}, motion: { material: {} } }).selfCheck(R3, null, T), /did not link/);
  // a pass that throws: the TAA given up, not the frame
  const boom = Object.assign(Object.create(TAAPass.prototype), { draw() { throw new Error('boom'); }, post: { taaFail: (r) => failed.push(r) } });
  boom.render(R, null, T);
  const mboom = Object.assign(Object.create(MotionPass.prototype), { draw() { throw new Error('bang'); }, post: { taaFail: (r) => failed.push(r) } });
  mboom.render(R, null, T);
  assert.ok(failed.some((r) => /boom/.test(r)) && failed.some((r) => /bang/.test(r)));
  // the chain's switch: TAA off, SMAA on, the view told, once
  const { PostFX } = await import('../src/render/post.js');
  const on = () => ({ enabled: false });
  const P = Object.assign(Object.create(PostFX.prototype), {
    ao: { enabled: false, updateGtaoMaterial() {} }, overlayEarly: on(), overlayLate: on(), bloom: on(), firefly: { uniforms: { uSpeckle: {} } }, grade: on(),
    temporal: new TemporalAA(), motion: on(), taaPass: on(), smaa: on(), fxaa: on(), taaWhyNot: '', taaBroken: '',
  });
  const warn = console.warn;
  const warned = [];
  console.warn = (...a) => warned.push(a.join(' '));
  try {
    P.configure({ aa: 'smaa', taa: TAA_TIERS.high });
    assert.ok(P.taaOn && P.taaPass.enabled && !P.smaa.enabled);
    let told = 0;
    P.onTaaFail = () => told++;
    P.taaFail('its frame came out black');
    P.taaFail('again');
    assert.ok(!P.taaOn && !P.taaPass.enabled && !P.motion.enabled && P.smaa.enabled, 'SMAA back');
    assert.equal(told, 1);
    assert.equal(warned.length, 1, warned.join('\n'));
    P.configure({ aa: 'fxaa', taa: TAA_TIERS.high });
    assert.ok(!P.taaOn && P.fxaa.enabled, 'stays off at a tier change');
    // no velocity on the renderer: off from the start, warned once
    const Q = Object.assign(Object.create(PostFX.prototype), { ...P, taaBroken: '', taaWarned: false, taaWhyNot: 'no float colour buffers' });
    Q.configure({ aa: 'smaa', taa: TAA_TIERS.high });
    assert.ok(!Q.taaOn && Q.smaa.enabled);
    assert.equal(warned.length, 2);
  } finally {
    console.warn = warn;
  }
});

test('prevTime: the value at the last main draw', () => {
  const u = { value: 1 };
  const p = prevTime(u);
  assert.equal(prevTime(u), p);
  velocityTimes();
  u.value = 2;
  velocityTimes();
  assert.equal(p.value, 1);
  u.value = 3.5;
  velocityTimes();
  assert.equal(p.value, 2);
});

// ---- WP-TAA3: motion for everything that moves ----

const applyTo = (M, v) => new THREE.Vector3(...v).applyMatrix4(M);

test('a rigid object\'s last pose: M⁻¹ · M_prev at its first bind of a frame; still, not drawn, a jump or flagged still: none', () => {
  const o = new THREE.Object3D();
  o.position.set(1, 0, 0);
  o.updateMatrixWorld(true);
  const m = o.matrixWorld;
  assert.ok(prevObject(m, 100).equals(new THREE.Matrix4()), 'its first bind: no motion');
  o.position.set(1.5, 0, 0);
  o.rotation.y = 0.3;
  o.updateMatrixWorld(true);
  const D = prevObject(m, 101);
  // (a vertex at its rest place p: D·p under this frame's matrix is where it was last frame)
  const p = [0.2, 0.1, -0.4];
  const was = applyTo(m, applyTo(D, p).toArray());
  const last = new THREE.Object3D();
  last.position.set(1, 0, 0);
  last.updateMatrixWorld(true);
  assert.ok(was.distanceTo(applyTo(last.matrixWorld, p)) < 1e-6, 'last frame\'s place');
  assert.equal(prevObject(m, 101), D, 'a second bind of the frame: the same');
  assert.ok(applyTo(prevObject(m, 101), p).distanceTo(applyTo(D, p)) < 1e-9);
  assert.ok(prevObject(m, 102).equals(new THREE.Matrix4()), 'not moved since: none');
  o.position.x = 3;
  o.updateMatrixWorld(true);
  assert.ok(prevObject(m, 104).equals(new THREE.Matrix4()), 'not drawn last frame: none');
  o.position.x += VEL_RIGID.maxStep + 1;
  o.updateMatrixWorld(true);
  assert.ok(prevObject(m, 105).equals(new THREE.Matrix4()), 'a jump past the rules\' step: laid out anew, none');
  const s = velocityStill(new THREE.Object3D());
  prevObject(s.matrixWorld, 105);
  s.position.x = 1;
  s.updateMatrixWorld(true);
  assert.ok(prevObject(s.matrixWorld, 106).equals(new THREE.Matrix4()), 'flagged still (round the camera): none');
});

test('alwaysDrawn (laid out round the camera): no motion of its own from its matrix', async () => {
  const { alwaysDrawn } = await import('../src/render/culling.js');
  const o = alwaysDrawn(new THREE.Mesh(), 'the sea');
  assert.equal(o.matrixWorld.velStill, true);
});

test('the last pose and the CPU positions\' flag set at each object\'s modelMatrix bind, only in programs that read them', () => {
  class U {
    constructor(map) {
      this.map = map;
      this.calls = [];
    }
    setValue(gl, name, value) {
      this.calls.push([name, value]);
    }
  }
  assert.equal(bindPrevBones(U.prototype), true);
  const o = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  o.updateMatrixWorld(true);
  const vel = new U({ modelMatrix: {}, velObjPrev: {}, velPrevPosOn: {} });
  vel.setValue(null, 'modelMatrix', o.matrixWorld);
  assert.deepEqual(vel.calls.map((c) => c[0]), ['modelMatrix', 'velObjPrev', 'velPrevPosOn']);
  assert.ok(vel.calls[1][1].isMatrix4);
  assert.equal(vel.calls[2][1], 0, 'no positions kept: off');
  const plain = new U({ modelMatrix: {} });
  plain.setValue(null, 'modelMatrix', o.matrixWorld);
  assert.deepEqual(plain.calls.map((c) => c[0]), ['modelMatrix'], 'a program without VEL_ON (a depth one): three\'s alone');
});

test('CPU-written positions: last frame\'s kept beside them, moved on before each main draw; not written, none; grown, none', () => {
  const g = new THREE.PlaneGeometry(1, 1, 1, 1);
  const m = velPrevPositions(new THREE.Mesh(g, new THREE.MeshBasicMaterial()));
  assert.equal(velPrevPositions(m), m, 'once');
  const pos = g.attributes.position, prev = g.attributes.velPrevPos;
  assert.ok(prev && prev.array.length === pos.array.length, 'its attribute');
  assert.equal(m.matrixWorld.velKeepsPos, true, 'the uniform on while it has them');
  const x0 = pos.array[0];
  pos.array[0] = x0 + 0.1;
  pos.needsUpdate = true;
  velocityTimes();
  assert.ok(near(prev.array[0], x0, 1e-6), 'written since the last draw: last frame\'s');
  velocityTimes();
  assert.ok(near(prev.array[0], x0 + 0.1, 1e-6), 'not written since: its own (no motion)');
  const big = new Float32Array(pos.array.length * 2);
  g.setAttribute('position', new THREE.BufferAttribute(big, 3));
  velocityTimes();
  assert.equal(g.attributes.velPrevPos.array.length, big.length, 'grown: the attribute follows');
  assert.ok(g.attributes.velPrevPos.array.every((v, i) => v === big[i]), 'grown: no motion');
  const bare = velPrevPositions(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()));
  velocityTimes();
  assert.equal(bare.matrixWorld.velKeepsPos, false, 'no positions yet: the uniform off (no attribute read that is not there)');
  const inst = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial(), 2);
  velPrevPositions(inst);
  assert.equal(inst.geometry.attributes.velPrevPos, undefined, 'not for instances');
});
