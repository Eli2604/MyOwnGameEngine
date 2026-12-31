import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';

// FEAT-378 (WP-HANDSCULPT, the user 2026-12-25 night, P0): "hand sculpting: finger length and thickness, and length of nails;
// allow for nail colouring; fatness, which leads to more or less viewing the bones and veins". His looks.hands (sim/handShape.js)
// laid over the baked bare hands (operator/handSculpt.js: the mesh and the digit bones; operator/handShader.js and
// render/tslHand.js: the nails' polish, the bones, tendons and veins through the skin; render/skinRelief.js how much shows).

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
const rig = await import('../src/operator/rig.js');
const { stripKit } = await import('../src/render/bareFigure.js');
const { people, RUNG } = await import('../src/render/people.js');
const Q = await import('../src/render/quality.js');
const { rigFile } = await import('../src/rig/rigFiles.js');
const { prepared, digitPoints, poseCurl } = await import('../src/rig/rigDetail.js');
const HS = await import('../src/sim/handShape.js');
const { reliefOf } = await import('../src/render/skinRelief.js');
const HC = await import('../src/operator/handSculpt.js');
const { normalizeAgent } = await import('../src/ai/agents.js');
const { personOf } = await import('../src/sim/personLooks.js');

rig.LOD.low.handsBare = rig.LOD.game.handsBare;
const A = await rig.loadSailorAssets({ lod: 'low', sync: true });
Q.applyLive(Q.presetOf(Q.levelOf('high')));
const RIG = rigFile('human').rigs.human;

function figure(hands, pose = 'open') {
  const fig = new rig.OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  fig.autoDetail = false;
  stripKit(fig, A);
  // (WP-PERSON2: his own hands only, not a person's by his seed: person false)
  fig.setLooks({ skin: 'light', hair: 'short', seed: 7, person: false, ...(hands ? { hands } : {}) });
  fig.play('idle', { fade: 0 });
  if (pose) fig.handPose = { L: pose, R: pose };
  for (let i = 0; i < 40; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
  return fig;
}
const handsMeshOf = (fig) => fig.lod.find((r) => r[1] === 'person' && r[2] === 3)[0];
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('the hands\' file: kept in range, only what differs; a finger by its role (both hands) or its id; polish by nail, hand, all', () => {
  assert.equal(HS.normalizeHands(null), null);
  assert.equal(HS.normalizeHands({ fingers: { index: { len: 1, thick: 1 } }, nails: { len: 0 } }), null, 'the sculpt\'s: nothing kept');
  const h = HS.normalizeHands({ fingers: { all: { len: 3 }, index: { thick: 0.1 }, ringL: { len: 1.1 }, toe: { len: 2 } }, nails: { len: 1, shape: 'pointed' }, polish: { colour: '#B0122A', nails: { R: 'none', thumbL: { colour: '#00ff00', gloss: 0.2 }, bad: {} } }, fat: 7 });
  assert.equal(h.fingers.all.len, HS.HAND_RULES.len.max);
  assert.equal(h.fingers.index.thick, HS.HAND_RULES.thick.min);
  assert.ok(!('toe' in h.fingers), 'unknown keys dropped');
  assert.equal(h.nails.len, HS.HAND_RULES.nails.len.max);
  assert.equal(h.fat, 1);
  assert.deepEqual(HS.fingerOf(h, 'ringL'), { len: 1.1, thick: 1 }, 'an id over all');
  assert.deepEqual(HS.fingerOf(h, 'indexR'), { len: HS.HAND_RULES.len.max, thick: HS.HAND_RULES.thick.min }, 'a role on both hands');
  assert.equal(HS.polishOf(h, 'indexR'), null, 'the right hand bare');
  assert.deepEqual(HS.polishOf(h, 'thumbL'), { colour: '#00ff00', gloss: 0.2 });
  assert.deepEqual(HS.polishOf(h, 'indexL'), { colour: '#b0122a', gloss: HS.HAND_RULES.polish.gloss });
  const U = HS.nailUniform(h);
  assert.equal(U[HS.DIGIT_IDS.indexOf('indexR') * 2], 0, 'a bare nail 0');
  assert.equal(U[HS.DIGIT_IDS.indexOf('indexL') * 2], 1 + 0xb0122a);
  assert.ok(HS.shapeKey(h).length > 0 && HS.shapeKey({ polish: { colour: '#ffffff' } }) === '', 'polish alone changes no mesh');
  assert.deepEqual(HS.normalizeHands(JSON.parse(JSON.stringify(h))), h, 'saved and loaded: the same');
});

test('saved in the agent file (WP-HANDSPLIT: the anatomy with his body, the styling with his looks); a crowd\'s hands by chance (few meshes: the rules\' types)', () => {
  const hands = { fingers: { all: { len: 1.1 } }, nails: { len: 0.004, shape: 'square' }, polish: { colour: '#7a0f2e', gloss: 0.6 }, fat: 0.2 };
  const a = normalizeAgent({ name: 'H', kind: 'human', looks: { hands } });
  assert.deepEqual(a.looks.hands, HS.looksHands(hands));
  assert.deepEqual(a.body.hands, HS.bodyHands(hands));
  const { fat: _f, ...noFat } = hands;
  assert.deepEqual(HS.mergeHands(a.body.hands, a.looks.hands), HS.normalizeHands(noFat), 'drawn as they were (the old hand fat dropped: the body\'s, WP-HANDLOD)');
  const b = normalizeAgent(JSON.parse(JSON.stringify(a)));
  assert.deepEqual(b.looks.hands, a.looks.hands, 'loaded as saved');
  assert.deepEqual(b.body, a.body, 'loaded as saved');
  assert.equal(normalizeAgent({ name: 'H', kind: 'human', looks: { hands: { fingers: {} } } }).looks.hands, undefined, 'the sculpt\'s: none kept');
  const keys = new Set();
  let polished = 0, women = 0;
  for (let s = 0; s < 400; s++) {
    const P = personOf(s);
    const h = HS.mergeHands(P.body?.hands, P.looks.hands);
    keys.add(HS.shapeKey(h));
    if (P.sex === 'woman') (women++, (polished += h?.polish ? 1 : 0));
    assert.deepEqual(HS.mergeHands(personOf(s).body?.hands, personOf(s).looks.hands), h, 'the same seed the same hands');
  }
  assert.ok(keys.size > 1 && keys.size <= HS.HAND_RULES.cache.budget / 2, `${keys.size} hand meshes in a crowd`);
  assert.ok(polished > 0 && polished < women, `${polished} of ${women} women polished`);
});

test('what shows through the skin: the bones, tendons and veins more as the fat goes down; age, warmth and effort raise the veins', () => {
  let last = null;
  for (const fat of [1, 0.7, 0.4, 0.2, 0]) {
    const r = reliefOf({ fat });
    if (last) for (const k of ['veins', 'tendons', 'bones']) assert.ok(r[k] >= last[k] && (k !== 'bones' || r[k] > last[k]), `${k} at fat ${fat}: ${r[k]} (${last[k]} plumper)`);
    last = r;
  }
  assert.ok(reliefOf({ fat: 1 }).bones < 0, 'plump: dimples over the knuckles');
  const b = reliefOf({ fat: 0.4 }).veins;
  for (const k of ['age', 'warm', 'effort']) assert.ok(reliefOf({ fat: 0.4, [k]: 1 }).veins > b, k);
  // (the figure's uniform: on with his hands, by his body's fat (WP-HANDLOD: no hand fat of its own))
  const mock = (fat) => ({ looks: { hands: { fingers: { all: { len: 1.05 } } } }, body: fat == null ? null : { layers: { fat: { total: fat } } }, mat: { userData: { uHd: { value: [0, 0, 0, 0] }, uNl: { value: new Float32Array(20) } } } });
  const lean = mock(0.05), plump = mock(0.4);
  HC.handState(lean, 0), HC.handState(plump, 0);
  const L = lean.mat.userData.uHd.value, P = plump.mat.userData.uHd.value;
  assert.ok(L[3] >= 1, 'on with his hands (2 at the close rung: the fine relief, WP-HANDSKIN)');
  assert.ok(L[0] > P[0] && L[1] > P[1] && L[2] > P[2], `lean ${L} against plump ${P}`);
  const plain = figure(null, null);
  assert.deepEqual([...plain.mat.userData.uHd.value], [0, 0, 0, 0], 'no hands set, no body fat: as before');
});

test('the nails marked on the bare hands: each its own slot, on its footprint, facing out; none on the palm\'s side', () => {
  const g = A.person[3];
  assert.ok(g.userData.nailsMarked);
  const U = g.attributes.aUV.array, P = g.attributes.position.array, N = g.attributes.normal.array;
  const per = new Array(11).fill(0);
  for (let i = 0; i < U.length / 2; i++) {
    if (U[i * 2] < 0.15) continue;
    const slot = U[i * 2 + 1];
    per[slot]++;
    const F = HC.NAILS[slot - 1], q = [P[i * 3] - F.o[0], P[i * 3 + 1] - F.o[1], P[i * 3 + 2] - F.o[2]];
    assert.ok(Math.abs(dot(q, F.X)) < F.hx + 0.001 && Math.abs(dot(q, F.Y)) < F.hy + 0.001, `vertex ${i} off nail ${slot}'s footprint`);
    assert.ok(dot([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]], F.Z) > 0.1, `vertex ${i} on nail ${slot} faces the palm's way`);
  }
  for (let s = 1; s <= 10; s++) assert.ok(per[s] >= 12, `${HS.DIGIT_IDS[s - 1]}: ${per[s]} vertices on its nail`);
});

/** The mesh's vertices nearest a digit's chain's tip (in its bind), their mean. */
function tipOf(g, d, r = 0.004) {
  const P = g.attributes.position.array, n = g.attributes.position.count;
  let s = [0, 0, 0], c = 0;
  for (let i = 0; i < n; i++) {
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    if (len(p, d.tip) < r) (s = s.map((x, k) => x + p[k])), c++;
  }
  return c ? s.map((x) => x / c) : null;
}

test('a finger\'s length and thickness: the mesh along its bones (the knuckle kept, the tip out by the length), the digit bones with it', () => {
  const h = HS.normalizeHands({ fingers: { indexR: { len: 1.2, thick: 1.25 } } });
  const g0 = A.person[3], g = HC.shapedHands(g0, h, HS.shapeKey(h), RIG);
  assert.ok(g && g !== g0);
  const R2 = HC.shapedRig(RIG, h), d0 = RIG.digits.indexR, d1 = R2.digits.indexR;
  const want = len(d1.tip, d0.tip);
  assert.ok(Math.abs(want - 0.2 * (len(d0.joints[1].at, d0.joints[0].at) + len(d0.joints[2].at, d0.joints[1].at) + len(d0.tip, d0.joints[2].at))) < 1e-6, 'the bones each 1.2 ×');
  assert.deepEqual(d1.joints[0].at, d0.joints[0].at, 'the knuckle kept');
  assert.ok(Math.abs(d1.joints[1].r / d0.joints[1].r - 1.25) < 1e-3, 'the radii widened');
  assert.equal(R2.digits.middleR, RIG.digits.middleR, 'the other digits the sculpt\'s');
  // (the vertices round the tip moved with it; the middle finger's not)
  const P0 = g0.attributes.position.array, P1 = g.attributes.position.array;
  const moved = (pred) => {
    let m = 0;
    for (let i = 0; i < g0.attributes.position.count; i++) if (pred([P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]])) m = Math.max(m, len([P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]], [P1[i * 3], P1[i * 3 + 1], P1[i * 3 + 2]]));
    return m;
  };
  const dm = RIG.digits.middleR;
  assert.ok(moved((p) => len(p, dm.tip) < 0.006) < 0.0015, `the middle finger's tip kept (${(moved((p) => len(p, dm.tip) < 0.006) * 1000).toFixed(2)} mm)`);
  assert.ok(moved((p) => len(p, d0.joints[0].at) < 0.006) < 0.0012, 'the knuckle kept');
  const t0 = tipOf(g0, d0), t1v = [];
  for (let i = 0; i < g0.attributes.position.count; i++) if (len([P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]], d0.tip) < 0.004) t1v.push([P1[i * 3], P1[i * 3 + 1], P1[i * 3 + 2]]);
  const t1 = t1v.reduce((a, p) => a.map((x, k) => x + p[k] / t1v.length), [0, 0, 0]);
  assert.ok(Math.abs(len(t1, t0) - want) < 0.003, `the tip out ${(len(t1, t0) * 1000).toFixed(1)} mm (its bones ${(want * 1000).toFixed(1)} mm longer)`);
  // (thicker: the middle phalanx's flesh further from its bone)
  const a = d0.joints[1].at, b = d0.joints[2].at, ab = b.map((x, k) => x - a[k]), L2 = dot(ab, ab);
  const a1 = d1.joints[1].at, b1 = d1.joints[2].at, ab1 = b1.map((x, k) => x - a1[k]);
  let r0 = 0, r1 = 0, n = 0;
  for (let i = 0; i < g0.attributes.position.count; i++) {
    const p = [P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]], t = dot(p.map((x, k) => x - a[k]), ab) / L2;
    if (t < 0.35 || t > 0.65) continue;
    const c = a.map((x, k) => x + ab[k] * t), dd = len(p, c);
    if (dd > 0.014) continue;
    const q = [P1[i * 3], P1[i * 3 + 1], P1[i * 3 + 2]], c1 = a1.map((x, k) => x + ab1[k] * t);
    r0 += dd;
    r1 += len(q, c1);
    n++;
  }
  assert.ok(n > 50 && Math.abs(r1 / r0 - 1.25) < 0.08, `round the middle phalanx ×${(r1 / r0).toFixed(2)} (${n} vertices)`);
});

test('the digit bones on him: his shaped rig at the close rung, each joint where his finger has it', () => {
  people.force = RUNG.CLOSE;
  try {
    const fig = figure({ fingers: { index: { len: 1.2 } } }, 'open');
    assert.ok(fig.dd?.attached);
    assert.match(fig.dd.R.id, /hands:/, 'his own rig');
    const R2 = fig.dd.R, S = fig.dd;
    const j = R2.digits.indexL.joints[2], j0 = RIG.digits.indexL.joints[2];
    assert.ok(Math.abs(S.bones[j.name].position.length() - len(j.at, R2.digits.indexL.joints[1].at)) < 1e-4, 'the bone as long as his');
    assert.ok(len(j.at, j0.at) > 0.005, 'past the sculpt\'s');
    // (his hands' mesh the shaped one)
    assert.match(handsMeshOf(fig).geometry.userData.handKey ?? '', /indexR1\.20/);
  } finally {
    people.force = null;
  }
});

test('a fist with long fingers still closes, no finger through the palm (each eased no deeper than the sculpt\'s own)', () => {
  people.force = RUNG.CLOSE;
  try {
    const fig = figure({ fingers: { all: { len: 1.25 } } }, 'fist');
    const R2 = fig.dd.R;
    for (const id of ['indexL', 'middleL', 'ringL', 'littleL', 'middleR', 'ringR', 'littleR']) {
      const c0 = poseCurl(RIG, 'fist', id), c = HC.clearPalm(R2, id, poseCurl(R2, 'fist', id), 'fist');
      const s0 = c0.reduce((a, x) => a + x, 0), s = c.slice(0, 3).reduce((a, x) => a + x, 0);
      assert.ok(s >= 0.7 * s0, `${id}: closed ${s.toFixed(2)} rad of the sculpt's ${s0.toFixed(2)}`);
      // (its flesh at its last joint and tip against the palm's skin: no deeper than the sculpt's finger in its fist)
      const deep = (R, cc) => {
        const d = prepared(R).digits[id], P = digitPoints(d, cc), pl = palmOf(d.side);
        return Math.min(...[2, 3].map((k) => dot(P[k].map((x, q) => x - pl.at[q]), pl.pal) - d.joints[2].r * (k === 3 ? 0.75 : 0.9)));
      };
      const base = deep(RIG, c0), now = deep(R2, c);
      assert.ok(now >= Math.min(0, base) - 0.0006, `${id}: ${(now * 1000).toFixed(1)} mm (the sculpt's ${(base * 1000).toFixed(1)})`);
    }
    // (the skin follows the fingers: edges stretched as little as the sculpt's hands' are, handFingers.test.js)
    const r = stretch(fig);
    assert.ok(r.length > 1000);
    assert.ok(r[Math.floor(r.length * 0.01)] < 3, `worst 1 %: ×${r[Math.floor(r.length * 0.01)].toFixed(2)}`);
    assert.ok(r[0] < 12, `worst: ×${r[0].toFixed(2)}`);
  } finally {
    people.force = null;
  }
});
const { SC } = await import('../src/operator/sculpt.js');
function palmOf(side) {
  const B = SC.HANDS[side === 'L' ? 1 : 0].bare, R = SC.P.R;
  const f = (q) => [0, 1, 2].map((k) => R.o[k] + R.x[k] * q[0] + R.y[k] * q[1] + R.z[k] * q[2]);
  const v = (q) => [0, 1, 2].map((k) => R.x[k] * q[0] + R.y[k] * q[1] + R.z[k] * q[2]);
  const pal = v(B.pal), o = f(B.palmF.o);
  return { at: o.map((x, k) => x + pal[k] * B.palm[2]), pal };
}
/** handFingers.test.js stretch: the hand mesh's edges on the digits posed against their bind. */
function stretch(fig) {
  const nB = rig.BONES.length, out = [];
  const m = handsMeshOf(fig), g = m.geometry, n = g.attributes.position.count, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array;
  const dig = new Uint8Array(n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (sw[i * 4 + k] > 0.01 && si[i * 4 + k] >= nB) dig[i] = 1;
  m.skeleton.update();
  const B = [], W = [], v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(g.attributes.position, i);
    B.push(v.clone());
    m.applyBoneTransform(i, v);
    W.push(v.clone());
  }
  const I = g.index.array;
  for (let t = 0; t < I.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = I[t + e], b = I[t + ((e + 1) % 3)];
      if (a === b || (!dig[a] && !dig[b])) continue;
      const l0 = B[a].distanceTo(B[b]);
      if (l0 > 5e-4) out.push(W[a].distanceTo(W[b]) / l0);
    }
  return out.sort((a, b) => b - a);
}

test('long nails: a plate past each fingertip by its length, its shape\'s outline, rigid on the last bone at the close rung', () => {
  people.force = RUNG.CLOSE;
  try {
    const hands = { nails: { len: 0.008, shape: 'pointed' }, polish: { colour: '#b0122a' } };
    const fig = figure(hands, 'relaxed');
    const m = handsMeshOf(fig), g = m.geometry, base = A.person[3];
    const n0 = base.attributes.position.count, n = g.attributes.position.count;
    assert.ok(n > n0 + 500, `${n - n0} vertices of the nails' plates`);
    const names = m.skeleton.bones.map((b) => b.name), U = g.attributes.aUV.array, P = g.attributes.position.array;
    const si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array;
    for (const N of HC.NAILS) {
      const last = RIG.digits[N.id].joints.at(-1).name;
      let far = 0, own = 0, cnt = 0, wide = 0;
      for (let i = n0; i < n; i++) {
        if (U[i * 2 + 1] !== N.slot + 1) continue;
        cnt++;
        const x = dot([P[i * 3] - N.o[0], P[i * 3 + 1] - N.o[1], P[i * 3 + 2] - N.o[2]], N.X);
        far = Math.max(far, x);
        if (x > N.hx + 0.006) wide = Math.max(wide, Math.abs(dot([P[i * 3] - N.o[0], P[i * 3 + 1] - N.o[1], P[i * 3 + 2] - N.o[2]], N.Y)));
        if (names[si[i * 4]] === last && sw[i * 4] > 0.99) own++;
      }
      assert.ok(cnt > 100, `${N.id}: ${cnt}`);
      assert.ok(far > N.hx + 0.006 && far < N.hx + 0.013, `${N.id}: out ${(far * 1000).toFixed(1)} mm from the nail's middle (its half length ${(N.hx * 1000).toFixed(1)})`);
      assert.ok(wide < N.hy * 0.6, `${N.id}: pointed: ${(wide * 1000).toFixed(1)} mm wide near its tip`);
      assert.equal(own, cnt, `${N.id}: all on ${last}`);
    }
    // (the polish's uniform: every slot the colour)
    const uNl = fig.mat.userData.uNl.value;
    for (let s = 0; s < 10; s++) assert.equal(uNl[s * 2], 1 + 0xb0122a);
  } finally {
    people.force = null;
  }
});

test('the design\'s fat (WP-HANDLOD: the body\'s, withBodyFat): the mesh fuller (plump) or thinner (lean) along its normals, none at the wrist', () => {
  const g0 = A.person[3];
  const plump = HC.shapedHands(g0, HS.normalizeHands({ fat: 1 }), undefined, RIG), lean = HC.shapedHands(g0, HS.normalizeHands({ fat: 0 }), undefined, RIG);
  const P0 = g0.attributes.position.array, N0 = g0.attributes.normal.array;
  const out = (g) => {
    const P = g.attributes.position.array;
    let s = 0;
    for (let i = 0; i < g0.attributes.position.count; i++) s += (P[i * 3] - P0[i * 3]) * N0[i * 3] + (P[i * 3 + 1] - P0[i * 3 + 1]) * N0[i * 3 + 1] + (P[i * 3 + 2] - P0[i * 3 + 2]) * N0[i * 3 + 2];
    return s / g0.attributes.position.count;
  };
  assert.ok(out(plump) > 0.0008 && out(lean) < -0.0005, `plump ${(out(plump) * 1000).toFixed(2)} mm, lean ${(out(lean) * 1000).toFixed(2)} mm`);
});

test('the shader: GLSL declared and spliced in the figure\'s program (the nails, the back of the hand), the WebGPU port built', async () => {
  const { HAND_FRAG_FN, HAND_AFTER, HAND_FRAG_DECL } = await import('../src/operator/handShader.js');
  for (const s of [HAND_FRAG_FN, HAND_AFTER, HAND_FRAG_DECL]) {
    assert.ok(!/NaN|undefined/.test(s));
    assert.equal((s.match(/\(/g) ?? []).length, (s.match(/\)/g) ?? []).length);
    assert.equal((s.match(/\{/g) ?? []).length, (s.match(/\}/g) ?? []).length);
  }
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const { gl, sources } = glStandIn();
  const R = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  const S = new THREE.Scene(), bones = [new THREE.Bone()];
  const geo = A.person[3];
  const m = new THREE.SkinnedMesh(geo, makeOperatorMaterial());
  m.add(bones[0]);
  m.bind(new THREE.Skeleton(bones));
  S.add(m);
  R.compile(S, new THREE.PerspectiveCamera());
  const fs = sources.map((x) => x.src).find((x) => /void nailSurf/.test(x));
  assert.ok(fs, 'the figure\'s fragment has the nails');
  const act = preprocess(fs);
  for (const re of [/uniform\s+(?:highp\s+)?vec4 uHd;/, /uniform\s+(?:highp\s+)?vec4 uNl\[5\];/, /void handSkin\(vec3 p\)/, /if\(uHd\.w>\.5\)handSkin\(p\);if\(vUV\.x>\.001\)nailSurf\(p\);/, /rg>3\.5&&rg<4\.5&&uHd\.w<\.5/]) assert.match(act, re);
  // (each function used after it is declared)
  assert.ok(act.indexOf('void handVeins') < act.indexOf('void handSkin') && act.indexOf('void handSkin') < act.indexOf('handSkin(p);'));
  assert.equal(m.material.userData.uNl, m.material.userData.U.uNl, 'the uniforms on the material');
  // the WebGPU port: the figure's material built to WGSL with the hands' surface (its polish's packed colour unpacked)
  const W = await import('three/webgpu');
  const { installNodeMaterials } = await import('../src/render/tslMaterials.js');
  const { pbrContext } = await import('../src/render/pbr.js');
  const RG = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
  RG._bindings = undefined;
  RG.hasFeature = () => false;
  RG.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
  installNodeMaterials(RG, { ctx: pbrContext(16), fill() {}, wantAll() {} });
  const n = RG.library.fromMaterial(m.material);
  const b = new W.WGSLNodeBuilder(m, RG);
  b.scene = new THREE.Scene();
  b.camera = new THREE.PerspectiveCamera();
  b.material = n;
  b.lightsNode = RG.lighting.getNode(b.scene, b.camera);
  b.environmentNode = null;
  b.fogNode = null;
  b.build();
  assert.match(b.fragmentShader, /65536/, 'the polish\'s colour unpacked in the WGSL');
  assert.match(b.vertexShader, /aUV/, 'the nails\' marks read');
});

test('the Rig\'s Hands section: a finger\'s length and thickness, the nails, the polish on one nail, the fat; reset', async () => {
  const { mountHandsSection } = await import('../src/rig/handsPanel.js');
  let H = null;
  const el = doc.createElement('div');
  mountHandsSection(el, { get: () => H, set: (h) => (H = h) });
  const q = (id) => el.querySelector(`[data-id="${id}"]`);
  const f = q('handFinger');
  f.value = 'ring';
  f.dispatch('change');
  const side = q('handSide');
  side.value = 'L';
  side.dispatch('change');
  const L = q('handLen');
  L.value = 1.15;
  L.dispatch('input');
  assert.deepEqual(H.fingers, { ringL: { len: 1.15 } });
  const T = q('handThick');
  T.value = 0.9;
  T.dispatch('input');
  assert.deepEqual(H.fingers.ringL, { len: 1.15, thick: 0.9 });
  const nl = q('nailLen');
  nl.value = 6;
  nl.dispatch('input');
  assert.equal(H.nails.len, 0.006);
  const sh = q('nailShape');
  sh.value = 'square';
  sh.dispatch('change');
  assert.equal(H.nails.shape, 'square');
  const tg = q('polishTarget');
  tg.value = 'finger';
  tg.dispatch('change');
  const col = q('polishColour');
  col.value = '#123456';
  col.dispatch('input');
  assert.deepEqual(HS.polishOf(H, 'ringL'), { colour: '#123456', gloss: HS.HAND_RULES.polish.gloss });
  assert.equal(HS.polishOf(H, 'ringR'), null, 'that nail only');
  // (WP-HANDLOD: no fat slider; the hands follow his body's fat, age and skin's stiffness)
  assert.equal(q('handFat'), null, 'no hand fat');
  assert.ok(q('handsFromBody'), 'the note: his body\'s');
  q('handsReset').click();
  assert.equal(H, null);
});

test('human.html\'s sculpted hands (WP-FIX9, ENG-139): each design built once, then frame after frame nothing rebuilt (the mesh, the skin, the rig)', async () => {
  // (the lead's page: &hands=open&fingerLen=1.2&fingerThick=0.85&nails=8&nailShape=pointed&polish=%23b0122a&gloss=0.9, and each
  // parameter alone; human.html's view is off, so every face is at the close rung)
  const { DETAIL_COST } = await import('../src/operator/figureDetail.js');
  const cases = {
    all: { fingers: { all: { len: 1.2, thick: 0.85 } }, nails: { len: 0.008, shape: 'pointed' }, polish: { colour: '#b0122a', gloss: 0.9 } },
    fingerLen: { fingers: { all: { len: 1.2, thick: 1 } }, nails: { len: 0 } },
    nails: { fingers: { all: { len: 1, thick: 1 } }, nails: { len: 0.008, shape: 'pointed' } },
    polish: { fingers: { all: { len: 1, thick: 1 } }, nails: { len: 0 }, polish: { colour: '#b0122a', gloss: 0.9 } },
  };
  people.force = RUNG.CLOSE;
  try {
    for (const [name, hands] of Object.entries(cases)) {
      const fig = figure(hands, 'open');
      const R = fig.dd?.R, geo = handsMeshOf(fig).geometry;
      const was = { meshes: HC.HAND_COST.meshes, refused: HC.HAND_COST.refused, skins: DETAIL_COST.skins, bakes: DETAIL_COST.bakes, attach: DETAIL_COST.attach };
      for (let i = 0; i < 60; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
      assert.equal(HC.HAND_COST.meshes, was.meshes, `${name}: no hands' mesh made again`);
      assert.equal(HC.HAND_COST.refused, was.refused, `${name}: none asked for past the budget`);
      assert.equal(DETAIL_COST.skins, was.skins, `${name}: no skin worked again`);
      assert.equal(DETAIL_COST.bakes, was.bakes, `${name}: no whole hand baked again`);
      assert.equal(DETAIL_COST.attach, was.attach, `${name}: the digit bones not put on again`);
      assert.equal(fig.dd?.R, R, `${name}: the same rig`);
      assert.equal(handsMeshOf(fig).geometry, geo, `${name}: the same mesh`);
      if (name !== 'polish') assert.equal(HC.shapedHands(handsMeshOf(fig).geometry.userData.shapedFrom ?? geo, fig.handSt.h, fig.handSt.key), HC.shapedHands(handsMeshOf(fig).geometry.userData.shapedFrom ?? geo, fig.handSt.h, fig.handSt.key), `${name}: one mesh a design`);
    }
  } finally {
    people.force = null;
  }
});

test('a flesh bake\'s hands (its normals bytes) shaped as the sculpt\'s: not crumpled (FEAT-495, WP-SCRIPTRUN2)', () => {
  // (operator/sculptLayers.js makeBaked keeps a designed body's normals as normalized bytes: read as floats, the shaping moved
  // every vertex by up to 127 × its offset along them, a woman's hands crumpled by 4-5 cm once her bake was in)
  const g0 = A.person[3];
  const bake = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g0.attributes)) if (k !== 'normal') bake.setAttribute(k, a);
  const N = g0.attributes.normal, n8 = new Int8Array(N.count * 3);
  for (let i = 0; i < N.count; i++) (n8[i * 3] = Math.round(N.getX(i) * 127)), (n8[i * 3 + 1] = Math.round(N.getY(i) * 127)), (n8[i * 3 + 2] = Math.round(N.getZ(i) * 127));
  bake.setAttribute('normal', new THREE.BufferAttribute(n8, 3, true));
  bake.setIndex(g0.index);
  bake.userData = { ...g0.userData };
  const h = HS.normalizeHands({ fingers: { all: { len: 0.92, thick: 1.12 } } });
  const a = HC.shapedHands(g0, h, HS.shapeKey(h), RIG), b = HC.shapedHands(bake, h, HS.shapeKey(h), RIG);
  assert.ok(a && b && a !== g0 && b !== bake);
  const P = a.attributes.position.array, Q = b.attributes.position.array;
  let m = 0;
  for (let i = 0; i < g0.attributes.position.count * 3; i += 3) m = Math.max(m, Math.hypot(P[i] - Q[i], P[i + 1] - Q[i + 1], P[i + 2] - Q[i + 2]));
  assert.ok(m < 0.001, `the bake's hands where the sculpt's are (${(m * 1000).toFixed(2)} mm apart)`);
});
