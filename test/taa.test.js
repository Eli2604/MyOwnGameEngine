import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { halton, jitterSequence, jitterProjection, toYCoCg, fromYCoCg, clipAABB, neighbourBox, feedbackOf, rcasPixel, TAA_TIERS, TAA_RULES, TemporalAA, MOTION_FRAG, TAA_RESOLVE, RCAS_FRAG } from '../src/render/taa.js';
import { VEL_CHUNKS, patchChunks, velocityVertex, velocityFragment, velocityDefines, withPrevTime, skeletonPatch, prevOffset, prevTime, velocityFrame, velocityTimes } from '../src/render/velocity.js';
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

test('the velocity chunks: three\'s vertex chunks carry it, inside VEL_ON; once only', () => {
  const C = { ...THREE.ShaderChunk };
  for (const k of ['begin_vertex', 'skinning_pars_vertex', 'skinning_vertex', 'project_vertex']) C[k] = C[k].replace(/\/\*vel\*\/[\s\S]*?#endif\n/g, '');
  // (from a fresh copy: the module's own may have been patched by another test)
  const fresh = { begin_vertex: 'vec3 transformed = vec3( position );\n', skinning_pars_vertex: '#ifdef USE_SKINNING\nmat4 getBoneMatrix( const in float i ) { return mat4(1.0); }\n#endif\n', skinning_vertex: '#ifdef USE_SKINNING\n\ttransformed = transformed;\n#endif\n', project_vertex: 'vec4 mvPosition = vec4( transformed, 1.0 );\ngl_Position = projectionMatrix * mvPosition;\n' };
  assert.equal(patchChunks(fresh), true);
  assert.equal(patchChunks(fresh), false, 'idempotent');
  assert.ok(fresh.begin_vertex.includes('velPrev = transformed;'));
  assert.ok(fresh.skinning_pars_vertex.includes('velPrevBone'));
  assert.ok(fresh.skinning_vertex.indexOf('velPrevBone( skinIndex.x )') < fresh.skinning_vertex.indexOf('transformed = transformed;'));
  assert.ok(fresh.project_vertex.indexOf('vVelPrev =') < fresh.project_vertex.indexOf('gl_Position = projectionMatrix'));
  assert.ok(fresh.project_vertex.trim().endsWith('#endif') && fresh.project_vertex.includes('vVelCur = gl_Position;'));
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
  const C = { begin_vertex: 'vec3 transformed = vec3( position );\n', skinning_pars_vertex: '', skinning_vertex: '', project_vertex: 'vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );\ngl_Position = projectionMatrix * mvPosition;\n' };
  patchChunks(C);
  const lit = VS(`in vec3 position;\nvoid main() {\n${C.begin_vertex}${C.project_vertex}}\n`);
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
  const depthF = FS('void main() {}', '#define DEPTH_PACKING 3201\n');
  assert.equal(velocityFragment(depthF, false), depthF);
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
  const C = { begin_vertex: '', skinning_pars_vertex: '', skinning_vertex: '', project_vertex: '' };
  patchChunks(C);
  assert.ok(C.skinning_vertex.includes('velPrevBone') && C.skinning_pars_vertex.includes('size * size / 8'));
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
  for (const k of ['count: 2', 'new SceneMark(this)', 'new MotionPass(', 'new TAAPass(', '!taa && p.aa === \'smaa\'']) assert.ok(post.includes(k), k);
});

test('the skeletons keep last frame\'s bones in their texture\'s second half', () => {
  skeletonPatch();
  assert.equal(skeletonPatch(), false, 'once');
  const bones = [0, 1, 2].map(() => new THREE.Bone());
  bones[1].position.x = 1;
  const S = new THREE.Skeleton(bones);
  for (const b of bones) b.updateMatrixWorld(true);
  S.update();
  S.computeBoneTexture();
  const size = S.boneTexture.image.width;
  assert.ok(prevOffset(size) >= bones.length && Number.isInteger(prevOffset(size)), `${size}`);
  assert.ok(prevOffset(size) + bones.length <= (size * size) / 4);
  const off = prevOffset(size) * 16;
  assert.equal(S.boneMatrices[off + 12], S.boneMatrices[12]);
  velocityFrame();
  S.update();
  bones[1].position.x = 3;
  bones[1].updateMatrixWorld(true);
  velocityFrame();
  S.update();
  assert.equal(S.boneMatrices[16 + 12], 3, 'this frame');
  assert.equal(S.boneMatrices[off + 16 + 12], 1, 'the last frame');
  S.update(); // (a second draw of the same frame: the previous kept)
  assert.equal(S.boneMatrices[off + 16 + 12], 1);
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
