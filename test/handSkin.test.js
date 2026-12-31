// The hand's skin close up (WP-HANDSKIN, FEAT-378 round 320; docs/engine/people/body.md "The skin close up"): the wrinkles
// across the back of each finger joint (stronger with age), the flexion creases on the palm's side, the palm's main lines
// (heart, head, life: the thenar crease; the wrist's crease), at the close rung only (hands.json lod.skin: uHd.w 2), on both
// paths (operator/handShader.js handFine, render/tslHand.js tsl_handFine) from the same rules (hands.json skin), within the
// figure program's budgets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import HANDS from '../src/files/rules/hands.json' with { type: 'json' };
import { HAND_FINE, HAND_FINE_AT, HAND_FINE_ROWS, HAND_FINE_GLSL, HAND_FRAG_FN, HAND_FRAG_DECL, HAND_AFTER, HAND_FRAMES, PALM_LINES, JOINT_KINDS, handFineAt } from '../src/operator/handShader.js';
import { HAND_BONE_UNIFORM, HAND_HAIR_UNIFORM, ARM_ROWS_AT, VEIN_FRAMES, SKIN_FRAG_DECL, SKIN_FRAG_FN, skinUniformValues } from '../src/operator/skinShader.js';
import { ARM_ROW, BODY_HAIR_GLSL } from '../src/render/bodySkin.js';
import { handLod } from '../src/sim/handShape.js';
import { handState } from '../src/operator/handSculpt.js';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const SK = HANDS.skin;
// (render/people.js RUNG: 0 close, 1 near, 2 figure, 3 crowd)
const CLOSE = 0, NEAR = 1, FIGURE = 2, CROWD = 3;
/** A point on bone b at s (m) along it from its start, k × its radius out of its back (k < 0: the palm's side). */
const at = (b, s, k) => b.S.map((x, i) => x + b.D[i] * s + b.Y[i] * b.r * k);
/** A point of hand h's palm at (u, v) of its frame, z (m) out of its middle (> 0 its face, < 0 the back of the hand). */
const palm = (h, u, v, z) => {
  const P = HAND_FINE[h].palm;
  return P.o.map((x, i) => x + P.x[i] * u * P.su + P.y[i] * v * P.sv + P.z[i] * z);
};
const MID = (f) => 5 + f; // (a finger's second phalanx in HAND_FINE's bones: 0 index .. 3 little)

test('the rules: at the close rung only; the wrinkles, creases and lines a fraction of a millimetre, every joint kind and line given', () => {
  assert.ok(Number.isInteger(HANDS.lod.skin) && HANDS.lod.skin <= HANDS.lod.relief, 'no further out than the relief');
  const W = SK.wrinkles;
  assert.ok(W.period > 0.0005 && W.period < 0.002 && W.band > W.period * 2, 'a few wrinkles a joint, each about a millimetre');
  for (const d of [W.depth, SK.creases.depth, SK.palm.depth]) assert.ok(d > 0 && d < 0.0004, `shallow: ${d} m`);
  assert.ok(W.age > 0, 'stronger with age');
  assert.deepEqual(JOINT_KINDS, ['prox', 'thumb', 'mid']);
  for (const k of JOINT_KINDS) for (const f of ['back', 'palm', 'at', 'sep']) assert.equal(SK.joints[k][f].length, 2, `${k}.${f}`);
  assert.deepEqual(PALM_LINES.map((L) => L.n.split(' ')[1]), ['heart', 'head', 'life', 'wrist\'s']);
  // (each line's curve through its own points)
  for (const [i, L] of PALM_LINES.entries())
    for (const [u, v] of SK.palm.lines[i].pts) {
      const [t, o] = L.byV ? [v, u] : [u, v];
      assert.ok(Math.abs(L.c[0] + L.c[1] * t + L.c[2] * t * t - o) < 1e-9, `${L.n} through its points`);
    }
});

test('by the rung: the fine relief at the close rung (uHd.w 2), none from the near rung out (uHd.w 1 or 0)', () => {
  assert.equal(handLod(CLOSE).skin, true);
  for (const r of [NEAR, FIGURE, CROWD]) assert.equal(handLod(r).skin, false, `rung ${r}`);
  assert.equal(handLod(undefined).skin, false, 'no rung: near');
  const fig = { looks: null, body: { layers: { fat: { total: 0.2 } } }, mat: { userData: { uHd: { value: [0, 0, 0, 0] }, uNl: { value: new Float32Array(20) } } } };
  handState(fig, CLOSE);
  assert.equal(fig.mat.userData.uHd.value[3], 2, 'close: the relief and the fine relief');
  handState(fig, NEAR);
  assert.equal(fig.mat.userData.uHd.value[3], 1, 'near: the relief only');
  handState(fig, FIGURE);
  assert.equal(fig.mat.userData.uHd.value[3], 0, 'far: none');
  // (the program draws it only past 1.5 and where the skin's fine detail is on: uSkM.z 0 unset or 3, not 1 or 2)
  assert.ok(HAND_FRAG_FN.includes('if(uHd.w>1.5&&abs(uSkM.z-1.5)>.9)handFine(p,i);'));
  assert.ok(src('src/render/tslHand.js').includes('Hd.w.greaterThan(1.5).and(abs(SkM.z.sub(1.5)).greaterThan(0.9))'));
});

test('the knuckles\' wrinkles: across the back of the finger joints, stronger with age; none on the palm\'s side', () => {
  for (const h of [0, 1])
    for (let f = 0; f < 4; f++) {
      const b = HAND_FINE[h].bones[MID(f)];
      const young = handFineAt(at(b, 0, 1), h, { age: 0 }), old = handFineAt(at(b, 0, 1), h, { age: 1 });
      assert.ok(young.k > 0.4, `hand ${h} finger ${f}: wrinkles over the middle joint (${young.k})`);
      assert.ok(old.k > young.k * 1.5, 'stronger with age');
      assert.ok(young.h < 0, 'grooves: below the skin');
      assert.equal(young.c, 0, 'no palm crease on the back');
      // (the grooves a period apart: one between two)
      const half = handFineAt(at(b, SK.wrinkles.period / 2, 1), h).k;
      assert.ok(half < young.k * 0.2, `a groove, then none half a period on: ${half}`);
      // (none on the palm's side, none mid-phalanx)
      assert.equal(handFineAt(at(b, 0, -1), h).k, 0, 'none on the palm\'s side');
      assert.ok(handFineAt(at(b, b.L / 2, 1), h).k < 1e-3, 'none half-way along the phalanx');
      // (the last joint's too, and the knuckle's: weaker)
      assert.ok(handFineAt(at(b, b.L, 1), h).k > 0.2, 'over the last joint');
      const kn = handFineAt(at(HAND_FINE[h].bones[f], 0, 1), h).k;
      assert.ok(kn > 0.1 && kn < young.k, `over the knuckle, fewer: ${kn}`);
    }
});

test('the fingers\' creases: on the palm\'s side at the joints (a double one at the middle joint), the base crease past the knuckle; none on the back', () => {
  const J = SK.joints;
  for (const h of [0, 1])
    for (let f = 0; f < 4; f++) {
      const b = HAND_FINE[h].bones[MID(f)];
      const two = handFineAt(at(b, J.mid.sep[0], -1), h), mid = handFineAt(at(b, 0, -1), h);
      assert.ok(two.c > 0.9 && mid.c < 0.2, `a double crease at the middle joint: ${two.c} beside, ${mid.c} between`);
      assert.ok(two.h < 0);
      assert.ok(handFineAt(at(b, b.L, -1), h).c > 0.8, 'the last joint\'s crease');
      const p = HAND_FINE[h].bones[f];
      assert.ok(handFineAt(at(p, J.prox.at[0], -1), h).c > 0.9, 'the finger\'s base crease');
      assert.equal(handFineAt(at(b, J.mid.sep[0], 1), h).c, 0, 'none on the back');
    }
  const t = HAND_FINE[0].bones[4];
  assert.ok(handFineAt(at(t, t.L + SK.joints.thumb.sep[1], -1), 0).c > 0.7, 'the thumb\'s joint crease');
});

test('the palm\'s lines: on the palm\'s face along their curves, none between them nor on the back of the hand', () => {
  for (const h of [0, 1]) {
    for (const L of PALM_LINES) {
      const t = (L.t[0] + L.t[1]) / 2, o = L.c[0] + L.c[1] * t + L.c[2] * t * t;
      const [u, v] = L.byV ? [o, t] : [t, o];
      const on = handFineAt(palm(h, u, v, 0.011), h);
      assert.ok(on.n > 0.5 * L.k, `hand ${h}: ${L.n} on the palm (${on.n})`);
      assert.equal(handFineAt(palm(h, u, v, -0.011), h).n, 0, `${L.n}: not on the back of the hand`);
    }
    // (between the heart and head lines, the palm's middle: none)
    assert.ok(handFineAt(palm(h, 0.3, 0.55, 0.011), h).n < 1e-3, 'none between the lines');
    // (the palm's face is the side the fingers curl to: its frame's z, the bare hand's pal)
    const P = HAND_FINE[h].palm, mid = HAND_FINE[h].bones[MID(1)];
    const toTip = [0, 1, 2].map((i) => mid.S[i] + mid.D[i] * mid.L - P.o[i]);
    assert.ok(toTip[0] * P.z[0] + toTip[1] * P.z[1] + toTip[2] * P.z[2] > 0, 'the curled fingers on the palm\'s side');
  }
});

test('the rows in uHH: the hair\'s first as they were, then the second phalanges, palms, joints, lines, the hands\' frames and the arms\' vein frames', () => {
  const A = HAND_FINE_AT;
  assert.equal(HAND_HAIR_UNIFORM.length, A.mid * 4);
  assert.deepEqual([...HAND_BONE_UNIFORM.slice(0, A.mid * 4)], [...HAND_HAIR_UNIFORM]);
  assert.deepEqual([...HAND_BONE_UNIFORM.slice(A.mid * 4, A.end * 4)], [...HAND_FINE_ROWS]);
  assert.equal(ARM_ROWS_AT, A.end);
  assert.equal(ARM_ROW, ARM_ROWS_AT, 'bodySkin.js bsLie reads the arms\' rows where skinShader.js lays them');
  assert.equal(HAND_BONE_UNIFORM.length, (A.end + 16) * 4);
  const row = (i) => [...HAND_BONE_UNIFORM.slice(i * 4, i * 4 + 4)];
  const near = (a, b, what) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-5, `${what}[${i}]: ${x} ≠ ${b[i]}`));
  // (a second phalanx: [S, L], [D, 0], [Y, r]; the prox ones the hair's own rows: the same numbers)
  const m = HAND_FINE[1].bones[MID(2)];
  near(row(A.mid + (4 + 2) * 3), [...m.S, m.L], 'mid S');
  near(row(A.mid + (4 + 2) * 3 + 2), [...m.Y, m.r], 'mid Y');
  const p = HAND_FINE[1].bones[2];
  near(row((9 + 4 + 2) * 3), [...p.S, p.L], 'the hair\'s first phalanx: the same bone');
  // (the knuckles: the first phalanges' starts)
  for (const h of [0, 1]) for (let k = 0; k < 4; k++) near(row(12 + h * 27 + k * 3).slice(0, 3), HAND_FINE[h].bones[k].S, 'knuckle');
  // (the hands' frames, the arms' vein frames)
  near(row(A.frame + 4), [...HAND_FRAMES[1].W, HAND_FRAMES[1].L], 'the left hand\'s wrist');
  near(row(ARM_ROWS_AT + 8 + 5).slice(0, 3), VEIN_FRAMES[1].f, 'the left forearm\'s axis');
  assert.equal(skinUniformValues().uHH.value, HAND_BONE_UNIFORM, 'one array shared by every material');
});

test('the GLSL: handFine from the rules, before handSkin; no frames or knuckles as constants in the text', () => {
  assert.ok(SKIN_FRAG_DECL.includes(`uniform vec4 uHH[${HAND_BONE_UNIFORM.length / 4}];`));
  assert.ok(HAND_FRAG_FN.indexOf('void handFine(vec3 p,int h)') >= 0 && HAND_FRAG_FN.indexOf('void handFine(') < HAND_FRAG_FN.indexOf('void handSkin('));
  assert.equal(HAND_FRAG_DECL, 'uniform vec4 uHd;uniform vec4 uNl[5];', 'the knuckles read from uHH');
  assert.ok(HAND_AFTER.includes('if(uHd.w>.5)handSkin(p);if(vUV.x>.001)nailSurf(p);'), 'drawn from handSkin, the hands\' branch');
  const all = SKIN_FRAG_DECL + SKIN_FRAG_FN + BODY_HAIR_GLSL;
  assert.ok(!/\b(HW|HA|HC|HB|HL|HK|VS|VE|VC|VU|VB|VO|VF|VFB|VFO)[01]\b/.test(all), 'the frames in uHH, not the program\'s text');
  assert.ok(SKIN_FRAG_FN.includes('float armVeins(vec3 p,float t,int i)') && SKIN_FRAG_FN.includes('v=armVeins(p,t,p.x<0.?0:1);'));
  assert.ok(SKIN_FRAG_FN.includes('float handVeins(vec3 p,int i)'));
  // (its loops bounded by uOpN where long: one loop for D3D, not nine copies)
  assert.match(HAND_FINE_GLSL, /for\(int i=0;i<uOpN\*3;i\+\+\)\{if\(i>8\)break;/);
  const g = (x) => (+x).toFixed(5).replace(/0+$/, '').replace(/^(-?)0\.(?=\d)/, '$1.');
  for (const x of [SK.fade, SK.wrinkles.depth, SK.creases.depth, SK.palm.depth, SK.wrinkles.base, SK.wrinkles.age, ...SK.wrinkles.across, ...SK.palm.side]) assert.ok(HAND_FINE_GLSL.includes(g(x)), `${x} from the rules`);
  const cl = HAND_FINE_GLSL.replace(/\/\/[^\n]*/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n');
  assert.ok(cl.length < 1250, `short: ${cl.length} chars`);
  assert.equal(cl.split('(').length, cl.split(')').length, 'balanced ()');
  assert.equal(cl.split('{').length, cl.split('}').length, 'balanced {}');
});

test('the figure\'s WebGL program: the fine relief in it, within its budget (test/bodyFix.test.js test 6)', async () => {
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const { gl, sources } = glStandIn();
  const R = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  R.shadowMap.enabled = true;
  const geo = new THREE.BoxGeometry(), n = geo.attributes.position.count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  const bone = new THREE.Bone(), mesh = new THREE.SkinnedMesh(geo, makeOperatorMaterial());
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  // (as test/bodyFix.test.js test 6 measures it: a shadow-casting light and a hemisphere)
  const S = new THREE.Scene(), L = new THREE.DirectionalLight();
  L.castShadow = true;
  S.add(mesh, L, new THREE.HemisphereLight());
  R.compile(S, new THREE.PerspectiveCamera());
  const fs = sources.map((x) => x.src).find((x) => /void handFine/.test(x));
  assert.ok(fs, 'the figure\'s fragment has handFine');
  const f = preprocess(fs).replace(/\/\/[^\n]*/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n');
  console.log(`# the figure's fragment with the hand's fine relief: ${f.length} chars`);
  assert.ok(f.length < 91500, `the fragment's text ${f.length}`); // WP-OPCOMPILE4 (FEAT-337): the batched noises (operator/shader.js vn4, fbm4: one copy of the noise for up to four) 90 627 → 91 265 in text while ~1 800 fewer inlined: 91 000 → 91 500; bodyFix.test.js test 6's bound, raised by WP-EYES2 and WP-FACELIGHT (FEAT-494, 2026-12-31); WP-MAINMERGE: 90 874 with WP-OPCOMPILE and WP-OPCOMPILE2
  assert.ok(f.indexOf('void handFine') < f.indexOf('void handSkin') && f.indexOf('float vn(') < f.indexOf('void handFine'), 'declared before use');
});

test('the WebGPU port: tsl_handFine in the figure\'s fragment, its rules the same, normals from surfaceNormalView, the uniform buffers within the limit', async () => {
  const T = src('src/render/tslHand.js');
  assert.ok(!/\bnormalView\b/.test(T.replace(/surfaceNormalView/g, '')), 'no normalView');
  assert.ok(T.includes("name: 'tsl_handFine'") && T.includes('HAND_FINE') && T.includes('PALM_LINES'), 'from the same bones and lines');
  for (const k of ['WR.band', 'WR.period', 'WR.reach', 'SK.creases.w', 'PM.w', 'PM.side', 'PM.ends', 'WR.depth', 'SK.creases.depth', 'PM.depth']) assert.ok(T.includes(k), `hands.json skin: ${k}`);
  assert.ok(T.includes('length(fwidth(p)).mul(SK.fade)'), 'faded by the footprint, as aF');
  const W = await import('three/webgpu');
  const { nodeMaterialFor } = await import('../src/render/tslMaterials.js');
  const { pbrContext } = await import('../src/render/pbr.js');
  const { GPU_RULES, uniformBuffersPerStage } = await import('../src/render/gpuPath.js');
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const Rr = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
  Rr._bindings = undefined;
  Rr.hasFeature = () => false;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), light = new THREE.DirectionalLight();
  scene.add(light);
  const geo = new THREE.BoxGeometry();
  const n0 = geo.attributes.position.count;
  for (const [name, k] of [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2]]) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n0 * k), k));
  const nm = nodeMaterialFor(makeOperatorMaterial(), { ctx: pbrContext(16), fill() {}, wantAll() {} });
  const obj = new THREE.Mesh(geo, nm);
  scene.add(obj);
  const oe = console.error, ow = console.warn;
  console.error = console.warn = () => {};
  let b;
  try {
    b = new W.WGSLNodeBuilder(obj, Rr);
    b.scene = scene;
    b.camera = cam;
    b.material = nm;
    b.lightsNode = Rr.lighting.getNode(scene, cam);
    b.lightsNode.setLights([light]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
  } finally {
    console.error = oe;
    console.warn = ow;
  }
  assert.ok(b.fragmentShader.includes('tsl_handFine'), 'the fine relief in the fragment');
  const c = uniformBuffersPerStage(b);
  assert.ok(c.fragment <= GPU_RULES.limits.uniformBuffersPerStage, `fragment: ${c.fragment}`);
});
