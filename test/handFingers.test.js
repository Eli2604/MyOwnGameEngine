import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// FEAT-284 (WP-HANDS2, 2026-12-25): "the fingers are also still not fixed on the human". The real cause: his hands were
// still the soldier's gloves recoloured (rig.js bareHands): the fingers melted into each other round the rifle's grip (the
// glove's sculpt blends them), all four the same length (3.8 / 3.6 / 3.1 cm, the last as long as the middle one), the
// glove's knuckle pad (id 12, tan cloth) a dark plank across them, at the glove's coarse spacing (3.5 mm: lumps). Now his
// bare hands are a sculpt of their own (sculpt.js handsBare): each digit a chain of capsules on its own bones at a man's
// proportions, joined to the palm and never to another digit, a nail on each, skinned rigidly to its bones past the
// knuckle (figureDetail.js fineSkin, digitsRigid). The tests below guard each of those.
//
// FEAT-284 (WP-HAIR): human.html?dist=1, "issue with hands and the fingers, it's a crippled man". The sailor's hands are
// the gloved, rifle-gripping sculpt recoloured, posed by the digit bones (unarmed: a fist). Three causes: the fingertips'
// rounded ends and the bent joints' outer corners were left on the hand bone (fineSkin cut a segment at t 1.2), so they
// stretched back to the grip (edges ×50–73); the right index's joints were the trigger finger's two sculpted segments
// (6.5 / 1.85 / 1.85 cm: a claw); the thumb's tip and the fingers were blended into each other in the sculpt, so the
// surface ran on between them and stretched into webs. Here: the digits' proportions, their joints' bends in each pose,
// and the hand's mesh posed against its bind at the close rung (the bones) and the near rung (the baked hands).

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const rig = await import('../src/operator/rig.js');
const { stripKit } = await import('../src/render/bareFigure.js');
const { faceView } = await import('../src/operator/faceAnim.js');
const Q = await import('../src/render/quality.js');
const { people, RUNG } = await import('../src/render/people.js');
const { rigFile } = await import('../src/rig/rigFiles.js');

const DIGITS = rigFile('human').rigs.human.digits;
const { SC } = await import('../src/operator/sculpt.js');
const { nailsOf, NAILS, handState } = await import('../src/operator/handSculpt.js');
const { normalizeHands, fingerOf } = await import('../src/sim/handShape.js');
// (his hands at the game level's spacing, the faces page's; the rest of him at the low one, quick)
rig.LOD.low.handsBare = rig.LOD.game.handsBare;
const A = await rig.loadSailorAssets({ lod: 'low', sync: true });
Q.applyLive(Q.presetOf(Q.levelOf('high')));
faceView.on = false;

function figure(pose) {
  const fig = new rig.OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  fig.autoDetail = false;
  stripKit(fig, A);
  fig.setOutfit?.({ id: 'period', cloth: [0.62, 0.58, 0.5], waistcoat: [0.3, 0.22, 0.16], breeches: [0.32, 0.27, 0.2] });
  // (his seed's person, WP-PERSON2: seed 7's index fingers 1.06 × as long, sim/handShape.js crowdHands; WP-PERSONFIX runs
  // these with it again)
  fig.setLooks({ skin: 'light', hair: 'short', seed: 7 });
  fig.play('idle', { fade: 0 });
  if (pose) fig.handPose = { L: pose, R: pose };
  for (let i = 0; i < 60; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
  return fig;
}
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A digit's bones' lengths (m): joint to joint, the last to the tip. */
const bonesOf = (d) => [...d.joints.map((j) => j.at), d.tip].slice(1).map((p, k, P) => len(p, k ? P[k - 1] : d.joints[0].at));
test('the digits\' proportions are a man\'s: the middle finger longest, the little one ~0.8 of it, each phalanx shorter than the one before', () => {
  // (a man of ~1.78 m, joint to joint and the last joint to the fingertip, cm: hand-anthropometry means ± a margin)
  const RANGE = { index: [[3.6, 4.4], [2.2, 2.8], [1.8, 2.4]], middle: [[4.1, 4.9], [2.6, 3.2], [1.9, 2.5]], ring: [[3.8, 4.6], [2.5, 3.1], [1.9, 2.5]], little: [[3.0, 3.8], [1.8, 2.4], [1.7, 2.3]], thumb: [[2.4, 3.6], [2.6, 3.6], [2.0, 3.0]] };
  for (const s of ['R', 'L']) {
    const tot = {};
    for (const role of Object.keys(RANGE)) {
      const l = bonesOf(DIGITS[role + s]).map((x) => x * 100);
      l.forEach((x, k) => assert.ok(x >= RANGE[role][k][0] && x <= RANGE[role][k][1], `${role}${s} bone ${k + 1}: ${x.toFixed(2)} cm, a man's ${RANGE[role][k].join('–')}`));
      if (role !== 'thumb') assert.ok(l[0] > l[1] && l[1] >= l[2] * 0.95, `${role}${s}: ${l.map((x) => x.toFixed(2)).join(' / ')} cm`);
      tot[role] = l.reduce((a, b) => a + b);
    }
    assert.ok(tot.middle > tot.index && tot.middle > tot.ring && tot.ring > tot.little && tot.index > tot.little, `${s}: ${JSON.stringify(tot)}`);
    assert.ok(tot.little / tot.middle > 0.72 && tot.little / tot.middle < 0.86, `${s}: the little finger ${(tot.little / tot.middle).toFixed(2)} of the middle one`);
  }
});

test('the rig file\'s digits are where the sculpt puts them (node scripts/rigDigits.mjs --check)', async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, ['scripts/rigDigits.mjs', '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

/** The bare hands' digit capsules in figure space: [{ id ('indexR'), k, a, b, r0, r1 }] (sculpt.js HANDS[i].bare). */
function bareCapsules() {
  const F = SC.P.R, fig = (p) => [0, 1, 2].map((k) => F.o[k] + F.x[k] * p[0] + F.y[k] * p[1] + F.z[k] * p[2]);
  const out = [];
  SC.HANDS.forEach((Hd, i) => Hd.bare.digits.forEach((g) => g.segs.forEach((s, k) => out.push({ id: g.role + (i ? 'L' : 'R'), k, a: fig(s[0]), b: fig(s[1]), r0: s[2], r1: s[3] }))));
  return out;
}
function capDist(p, c) {
  const ab = [0, 1, 2].map((k) => c.b[k] - c.a[k]), ap = [0, 1, 2].map((k) => p[k] - c.a[k]);
  const L2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2, t = (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L2, h = Math.max(0, Math.min(1, t));
  return { d: Math.hypot(ap[0] - ab[0] * h, ap[1] - ab[1] * h, ap[2] - ab[2] * h), r: c.r0 + (c.r1 - c.r0) * h, t };
}
/** Each bind vertex's digit past the web line (its nearest capsule's, on it, beyond the first phalanx's middle), else null. */
function ownDigits(pos) {
  const C = bareCapsules(), n = pos.length / 3, own = new Array(n).fill(null), seg = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    let best = null, be = Infinity;
    for (const c of C) {
      const q = capDist(p, c), e = q.d - q.r;
      if (e < be) (be = e), (best = { c, t: q.t });
    }
    if (be < 0.0015 && (best.c.k > 0 || best.t > 0.5)) (own[i] = best.c.id), (seg[i] = best);
  }
  return { own, seg };
}

test('his bare hands are their own sculpt, not the gloves recoloured: skin only (no glove, no knuckle pad: the dark plank), its digits skinned rigidly', () => {
  const g = A.person[3];
  assert.ok(g.userData.digitsRigid, 'the bare hands\' sculpt (rig.js sculptedBareHands)');
  const ids = new Set(g.attributes.aId.array);
  assert.deepEqual([...ids], [1], `ids ${[...ids]}: 4 the glove, 12 its knuckle pad and cuff`);
});

test('each finger apart: no triangle joins two digits past the web line, in the bind mesh', () => {
  const g = A.person[3], { own } = ownDigits(g.attributes.position.array), I = g.index.array;
  const per = {};
  for (const d of own) if (d) per[d] = (per[d] ?? 0) + 1;
  for (const id of Object.keys(DIGITS).filter((x) => DIGITS[x].kind !== 'toe')) assert.ok((per[id] ?? 0) > 150, `${id}: ${per[id] ?? 0} vertices of its own`);
  let bad = 0;
  for (let t = 0; t < I.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = own[I[t + e]], b = own[I[t + ((e + 1) % 3)]];
      if (a && b && a !== b) bad++;
    }
  assert.equal(bad, 0, `${bad} edges join two digits past the web line`);
});

test('the weights: a finger\'s vertices past the web line on its own bones only (all of it), the rest of the hand on the hand', () => {
  people.force = RUNG.CLOSE;
  try {
    const fig = figure('relaxed');
    const m = fig.lod.filter((x) => x[1] === 'person' && x[0].isSkinnedMesh)[3][0], g = m.geometry;
    assert.ok(g !== A.person[3] && g.userData.digitsRigid, 'his hands skinned to the digit bones');
    const names = m.skeleton.bones.map((b) => b.name), si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array;
    const { own, seg } = ownDigits(g.attributes.position.array);
    let wrong = 0, worst = '';
    for (let i = 0; i < own.length; i++) {
      if (!own[i]) continue;
      let w = 0;
      for (let k = 0; k < 4; k++) if (names[si[i * 4 + k]]?.startsWith(own[i])) w += sw[i * 4 + k];
      // (the first phalanx's and the thumb's base blend into the hand: past the web line they are the digit's from mid-bone)
      const need = seg[i].c.k === 0 || (seg[i].c.k === 1 && own[i].startsWith('thumb')) ? 0.9 : 0.999;
      if (w < need) (wrong++, (worst = `${own[i]} k${seg[i].c.k}: ${w.toFixed(2)}`));
    }
    assert.ok(wrong <= 3, `${wrong} vertices of a finger not on its bones (${worst})`);
  } finally {
    people.force = null;
  }
});

for (const pose of ['fist', 'relaxed', 'open', 'point', 'pinch']) {
  test(`the ${pose} keeps the fingers apart: no finger's posed skin inside another digit (its bones' capsules)`, () => {
    people.force = RUNG.CLOSE;
    try {
      const fig = figure(pose), S = fig.dd;
      const m = fig.lod.filter((x) => x[1] === 'person' && x[0].isSkinnedMesh)[3][0], g = m.geometry;
      m.skeleton.update();
      const { own } = ownDigits(g.attributes.position.array);
      // (each digit's posed capsules: its bones' world segments, the bare radii)
      const caps = [], wp = (o) => o.getWorldPosition(new THREE.Vector3()).toArray();
      const R = Object.fromEntries(bareCapsules().map((c) => [c.id + c.k, c]));
      for (const [id, d] of Object.entries(DIGITS)) {
        if (d.kind === 'toe') continue;
        const last = d.joints.at(-1);
        const tip = new THREE.Vector3(d.tip[0] - last.at[0], d.tip[1] - last.at[1], d.tip[2] - last.at[2]).applyMatrix4(S.bones[last.name].matrixWorld).toArray();
        const P = [...d.joints.map((j) => wp(S.bones[j.name])), tip];
        for (let k = 0; k < 3; k++) caps.push({ id, k, a: P[k], b: P[k + 1], r0: R[id + k].r0, r1: R[id + k].r1 });
      }
      const v = new THREE.Vector3();
      let inside = 0, worst = '', deep = 0;
      const pairs = {};
      for (let i = 0; i < own.length; i++) {
        if (!own[i]) continue;
        v.fromBufferAttribute(g.attributes.position, i);
        m.applyBoneTransform(i, v);
        v.applyMatrix4(m.matrixWorld);
        const p = v.toArray();
        for (const c of caps) {
          // (the thumb laid on the index in a fist or a pinch: touching, not through: 2 mm in)
          if (c.id === own[i] || c.k === 0) continue;
          const q = capDist(p, c);
          if (q.d < q.r - 0.002) {
            inside++;
            const key = `${own[i]} in ${c.id} bone ${c.k + 1}`;
            pairs[key] = Math.max(pairs[key] ?? 0, q.r - q.d);
            if (q.r - q.d > deep) (deep = q.r - q.d), (worst = `${key} by ${(deep * 1000).toFixed(1)} mm`);
          }
        }
      }
      assert.ok(inside <= 10, `${inside} vertices of a finger inside another (the deepest: ${worst}; ${Object.entries(pairs).map(([k, x]) => k + ' ' + (x * 1000).toFixed(1)).join(', ')} mm)`);
    } finally {
      people.force = null;
    }
  });
}

test('the thumb opposes: its root has a second axis, and in a pinch its tip comes to the index finger\'s (pad to pad, under 2.5 cm apart)', () => {
  people.force = RUNG.CLOSE;
  try {
    const fig = figure('pinch'), S = fig.dd;
    for (const s of ['R', 'L']) {
      assert.ok(DIGITS['thumb' + s].axis2, `thumb${s}: an opposition axis`);
      const tipOf = (id) => {
        const d = DIGITS[id], last = d.joints.at(-1);
        return new THREE.Vector3(d.tip[0] - last.at[0], d.tip[1] - last.at[1], d.tip[2] - last.at[2]).applyMatrix4(S.bones[last.name].matrixWorld);
      };
      const g = tipOf('thumb' + s).distanceTo(tipOf('index' + s));
      assert.ok(g < 0.025, `${s}: the thumb's tip ${(g * 100).toFixed(1)} cm from the index's`);
    }
  } finally {
    people.force = null;
  }
});

test('the hand\'s size against a man\'s: knuckles 7.5–9.8 cm across, a finger 1.5–2.2 cm thick at its root and 1.1–1.6 at its tip', () => {
  for (const Hd of SC.HANDS) {
    const B = Hd.bare, D = Object.fromEntries(B.digits.map((g) => [g.role, g]));
    const across = len(D.index.segs[0][0], D.little.segs[0][0]) + D.index.segs[0][2] + D.little.segs[0][2];
    assert.ok(across > 0.075 && across < 0.098, `across the knuckles ${(across * 100).toFixed(1)} cm`);
    for (const f of ['index', 'middle', 'ring', 'little']) {
      const s = D[f].segs;
      assert.ok(s[0][2] * 2 > 0.015 && s[0][2] * 2 < 0.022, `${f} at its root ${(s[0][2] * 200).toFixed(2)} cm`);
      assert.ok(s[2][3] * 2 > 0.011 && s[2][3] * 2 < 0.016, `${f} at its tip ${(s[2][3] * 200).toFixed(2)} cm`);
    }
  }
});

/** The hand meshes' edges touching a digit's bone, posed (world) against their bind: ratios sorted, worst first. */
function stretch(fig) {
  const nB = rig.BONES.length, out = [];
  for (const r of fig.lod.filter((x) => x[1] === 'person' && x[0].isSkinnedMesh && x[0].visible !== false)) {
    const m = r[0], g = m.geometry, n = g.attributes.position.count, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array;
    const dig = new Uint8Array(n);
    let any = 0;
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (sw[i * 4 + k] > 0.01 && si[i * 4 + k] >= nB) (dig[i] = 1), any++;
    if (!any) continue;
    m.skeleton.update();
    const B = [], W = [], v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(g.attributes.position, i);
      B.push(v.clone());
      m.applyBoneTransform(i, v);
      W.push(v.clone().applyMatrix4(m.matrixWorld));
    }
    const I = g.index.array;
    for (let t = 0; t < I.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = I[t + e], b = I[t + ((e + 1) % 3)];
        if (a === b || (!dig[a] && !dig[b])) continue;
        const l0 = B[a].distanceTo(B[b]);
        if (l0 > 5e-4) out.push(W[a].distanceTo(W[b]) / l0);
      }
  }
  return out.sort((a, b) => b - a);
}
/** The near rung's baked hands (their positions, posed in the bake) against the base mesh, the same way. */
function bakedStretch(fig) {
  const out = [];
  for (const e of fig.dd?.meshes ?? []) {
    const g = e.mesh?.geometry ?? e.m?.geometry, b = e.base;
    if (!g || !b || g === b) continue;
    const P0 = b.attributes.position.array, P1 = g.attributes.position.array, I = g.index.array;
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = I[t + k], c = I[t + ((k + 1) % 3)];
        if (a === c) continue;
        const l0 = Math.hypot(P0[a * 3] - P0[c * 3], P0[a * 3 + 1] - P0[c * 3 + 1], P0[a * 3 + 2] - P0[c * 3 + 2]);
        const l1 = Math.hypot(P1[a * 3] - P1[c * 3], P1[a * 3 + 1] - P1[c * 3 + 1], P1[a * 3 + 2] - P1[c * 3 + 2]);
        if (l0 > 5e-4 && Math.abs(l1 - l0) > 1e-7) out.push(l1 / l0);
      }
  }
  return out.sort((a, b) => b - a);
}

for (const pose of ['fist', 'relaxed', 'open']) {
  test(`the close rung, ${pose}: the joints bend forward (no finger bent back or over 115°), the hand's skin follows the fingers (worst 1 % of edges under ×3, none over ×12)`, () => {
    people.force = RUNG.CLOSE;
    try {
      const fig = figure(pose);
      assert.ok(fig.dd?.attached, 'the digit bones on him');
      const S = fig.dd, wp = (o) => o.getWorldPosition(new THREE.Vector3());
      for (const [id, d] of Object.entries(DIGITS)) {
        if (d.kind === 'toe') continue;
        const P = [wp(fig.bones[d.parent]), ...d.joints.map((j) => wp(S.bones[j.name]))];
        const last = d.joints.at(-1);
        P.push(new THREE.Vector3(d.tip[0] - last.at[0], d.tip[1] - last.at[1], d.tip[2] - last.at[2]).applyMatrix4(S.bones[last.name].matrixWorld));
        const seg = P.slice(1).map((p, i) => p.clone().sub(P[i]));
        for (let k = 2; k < seg.length; k++) {
          const a = (seg[k - 1].angleTo(seg[k]) * 180) / Math.PI;
          assert.ok(a < 115, `${id} joint ${k}: ${a.toFixed(0)}°`);
        }
      }
      const r = stretch(fig);
      assert.ok(r.length > 1000, `${r.length} edges on the digits`);
      const p99 = r[Math.floor(r.length * 0.01)];
      assert.ok(p99 < 3, `worst 1 %: ×${p99.toFixed(2)}`);
      assert.ok(r[0] < 12, `worst: ×${r[0].toFixed(2)} (the webs were ×50–73)`);
    } finally {
      people.force = null;
    }
  });
}

test('the near rung: the baked fist the same (worst 1 % under ×3, none over ×12)', () => {
  people.force = RUNG.NEAR;
  try {
    const fig = figure('fist');
    const r = bakedStretch(fig);
    if (!r.length) return; // (no whole-hand bake at this tier: nothing to stretch)
    const p99 = r[Math.floor(r.length * 0.01)];
    assert.ok(p99 < 3, `worst 1 %: ×${p99.toFixed(2)}`);
    assert.ok(r[0] < 12, `worst: ×${r[0].toFixed(2)}`);
  } finally {
    people.force = null;
  }
});

// FEAT-284 (WP-HANDS3, 2026-12-25): the lead's shots (human.html?hands=open, dist 1.4 and 0.6): one fingertip's nail
// black, the fingers tubes. The nail: a joint's skin was split at its pivot, rigid either side; the fingers straightened
// from the grip they were sculpted round, the back of each joint folded inside out (dark, by the nail at the last), and a
// thumb's nail was torn: the back of its last bend, nearer the bone before's end, was that bone's. Now each joint is split
// by the plane halving its bend, blended across it (figureDetail.js fineSkin, digitSkin.band), a vertex past a segment's
// end the next one's. The fingers: flatter on the palm's side with pads, knuckles and creases on the back, the nail set
// into the tip, the webs (sculpt.js sdFinger, FS).
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// (WP-PERSONFIX, FEAT-291: with his person's hands the nail is read where his shaped mesh has it, handSculpt.js nailsOf:
// carried out along a longer finger as its flesh and its bones are; at the sculpt's frame a 1.06 × index finger's nail
// read over its last joint, 15 of its 20 vertices on the last bone)
test('the nails face out and stay on their own last bone (no black nail): each nail plate\'s normals out of the finger\'s back, wholly the last bone\'s at the close rung', () => {
  people.force = RUNG.CLOSE;
  try {
    const fig = figure('open');
    // (WP-HANDSPLIT: the person's finger type is his body's anatomy now, not in his looks: his hands as drawn)
    const h = normalizeHands(handState(fig).all);
    assert.ok(fingerOf(h, 'indexR').len > 1.03, `seed 7's person: a longer index finger (${fingerOf(h, 'indexR').len})`);
    const NF = nailsOf(h);
    assert.ok(NF !== NAILS, 'his nails carried along his fingers');
    const m = fig.lod.filter((x) => x[1] === 'person' && x[0].isSkinnedMesh)[3][0], g = m.geometry;
    const names = m.skeleton.bones.map((b) => b.name), pos = g.attributes.position.array, nrm = g.attributes.normal.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array;
    SC.HANDS.forEach((Hd, hi) => Hd.bare.digits.forEach((dg) => {
      const id = dg.role + (hi ? 'L' : 'R'), F = NF.find((x) => x.id === id), N = { hx: F.hx, hy: F.hy }, o = F.o, X = F.X, Y = F.Y, Z = F.Z, bone = DIGITS[id].joints.at(-1).name;
      let n = 0, out = 0, own = 0;
      for (let i = 0; i < pos.length / 3; i++) {
        const q = [pos[i * 3] - o[0], pos[i * 3 + 1] - o[1], pos[i * 3 + 2] - o[2]];
        if (Math.abs(dot3(q, X)) > N.hx * 0.8 || Math.abs(dot3(q, Y)) > N.hy * 0.8 || dot3(q, Z) < -0.002) continue;
        n++;
        if (dot3([nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]], Z) > 0.3) out++;
        let w = 0;
        for (let k = 0; k < 4; k++) if (names[si[i * 4 + k]] === bone) w += sw[i * 4 + k];
        if (w > 0.9) own++;
      }
      assert.ok(n > 12, `${id}: ${n} vertices on its nail`);
      assert.ok(out / n > 0.95, `${id}: ${out} of its nail's ${n} vertices face out`);
      assert.ok(own / n > 0.97, `${id}: ${own} of its nail's ${n} vertices on ${bone} (90 % or more)`);
    }));
  } finally {
    people.force = null;
  }
});

for (const pose of ['open', 'relaxed']) {
  test(`the ${pose} hand: no triangle of a finger past its web turned inside out (the back of the joints, the nails)`, () => {
    people.force = RUNG.CLOSE;
    try {
      const fig = figure(pose);
      const m = fig.lod.filter((x) => x[1] === 'person' && x[0].isSkinnedMesh)[3][0], g = m.geometry;
      m.skeleton.update();
      const { own } = ownDigits(g.attributes.position.array);
      const n = g.attributes.position.count, W = [], Nn = [], v = new THREE.Vector3(), M = new THREE.Matrix4(), T = new THREE.Matrix4(), nm = new THREE.Matrix3();
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(g.attributes.position, i);
        m.applyBoneTransform(i, v);
        W.push(v.clone().applyMatrix4(m.matrixWorld));
        M.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        for (let k = 0; k < 4; k++) {
          const w = g.attributes.skinWeight.getComponent(i, k);
          if (!w) continue;
          const b = g.attributes.skinIndex.getComponent(i, k);
          T.multiplyMatrices(m.skeleton.bones[b].matrixWorld, m.skeleton.boneInverses[b]);
          for (let e = 0; e < 16; e++) M.elements[e] += T.elements[e] * w;
        }
        Nn.push(new THREE.Vector3().fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm.setFromMatrix4(M.multiply(m.bindMatrix))));
      }
      const I = g.index.array, a = new THREE.Vector3(), b = new THREE.Vector3();
      let flipped = 0, all = 0;
      for (let t = 0; t < I.length; t += 3) {
        const [p, q, r] = [I[t], I[t + 1], I[t + 2]];
        if (!own[p] || !own[q] || !own[r]) continue;
        const f = a.subVectors(W[q], W[p]).cross(b.subVectors(W[r], W[p]));
        if (f.lengthSq() < 1e-14) continue;
        all++;
        if (f.dot(Nn[p].clone().add(Nn[q]).add(Nn[r])) < 0) flipped++;
      }
      assert.ok(all > 5000, `${all} triangles on the fingers`);
      assert.ok(flipped <= all * 0.002, `${flipped} of the fingers' ${all} triangles inside out (the back of the joints folded: 300+ before WP-HANDS3)`);
    } finally {
      people.force = null;
    }
  });
}

test('a finger\'s shape: wider than deep, flatter on the palm\'s side than its back, a pad in the middle of each phalanx and a crease at its joint, the webs between the fingers', () => {
  const field = (p) => SC.CHUNKS.handsBare.map(p[0], p[1], p[2]);
  /** How far from the axis point c the surface is along the unit u (m): marched out from inside. */
  const reach = (c, u) => {
    let lo = 0, hi = 0.03;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (field([c[0] + u[0] * m, c[1] + u[1] * m, c[2] + u[2] * m]) < 0) lo = m;
      else hi = m;
    }
    return lo;
  };
  const neg = (u) => u.map((x) => -x);
  const Hd = SC.HANDS[1], D = Object.fromEntries(Hd.bare.digits.map((g) => [g.role, g]));
  for (const f of ['index', 'middle', 'ring', 'little']) {
    const s = D[f].segs[1], F = s[4], mid = s[0].map((x, k) => x + (s[1][k] - x) * 0.5);
    const across = reach(mid, F.x) + reach(mid, neg(F.x)), back = reach(mid, F.y), palm = reach(mid, neg(F.y));
    assert.ok((back + palm) / across < 0.95, `${f}: ${((back + palm) * 1000).toFixed(1)} mm deep, ${(across * 1000).toFixed(1)} across (round: 1)`);
    // (flatter: the surface 45° round from the palm's middle further out, against the radius there, than from the back's)
    const tilt = (y) => [0, 1, 2].map((k) => (F.x[k] + y * F.y[k]) * Math.SQRT1_2), flatP = reach(mid, tilt(-1)) / palm, flatB = reach(mid, tilt(1)) / back;
    assert.ok(flatP > flatB + 0.03, `${f}: the palm's side ${flatP.toFixed(2)} as flat as the back's ${flatB.toFixed(2)} (a circle 1, a flat face 1.41)`);
  }
  // (the pads and the creases: along the right forefinger, straight on the trigger, its middle and last joints)
  const I = SC.HANDS[0].bare.digits.find((g) => g.role === 'index');
  for (const k of [1, 2]) {
    const s = I.segs[k], F = s[4], at = (t) => s[0].map((x, j) => x + (s[1][j] - x) * t);
    const pad = reach(at(0.5), neg(F.y)), crease = reach(at(0.02), neg(F.y));
    assert.ok(crease < pad - 0.0004, `the forefinger's joint ${k + 1}: its crease ${(crease * 1000).toFixed(1)} mm from the axis, the pad ${(pad * 1000).toFixed(1)}`);
    assert.ok(reach(at(0.02), F.y) > reach(at(0.5), F.y), `the forefinger's joint ${k + 1}: a knuckle on its back`);
  }
  // (the web: skin between two fingers' first phalanges a quarter of the way along them, none at their middles)
  for (let i = 0; i < 3; i++) {
    const A = Hd.bare.digits[i].segs[0], B = Hd.bare.digits[i + 1].segs[0], P = Hd.bare.pal;
    const at = (t) => [0, 1, 2].map((k) => (A[0][k] + (A[1][k] - A[0][k]) * t + B[0][k] + (B[1][k] - B[0][k]) * t) / 2 + P[k] * 0.002);
    assert.ok(field(at(0.25)) < 0, `the web between ${Hd.bare.digits[i].role} and ${Hd.bare.digits[i + 1].role}`);
    assert.ok(field(at(0.75)) > 0, `${Hd.bare.digits[i].role} and ${Hd.bare.digits[i + 1].role} apart past the web`);
  }
});
