import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEGMENTS, SEGMENT, STRUCTURES, hitAt, pathThrough, posed, stanceOf, toLocal, toWorld, vesselRun } from '../src/sim/anatomy.js';
import { anatomyRecord } from '../src/sim/wounds.js';
import { treatNext, tourniquetable } from '../src/sim/physiology.js';

const man = (o = {}) => ({ p: [0, 0, 0], yaw: 0, ...o });
/** A round from p0 along d (his frame, standing at the origin): marched to where it goes into him, then its way (depth m). */
function shoot(e, p0, d, depth = 0.45) {
  for (let s = 0; s < 1.5; s += 0.002) {
    const p = p0.map((v, i) => v + d[i] * s);
    const P = hitAt(e, p);
    if (P) return { ...pathThrough(e, P, p, d, depth), seg: P.seg.id };
  }
  return null;
}
/** Inside an ellipsoid structure (its half axes square to each other)? */
const inEll = (S, p) => S.ell.ax.reduce((q, a) => q + ((p[0] - S.ell.c[0]) * a[0] + (p[1] - S.ell.c[1]) * a[1] + (p[2] - S.ell.c[2]) * a[2]) ** 2 / (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) ** 2, 0) < 1;
const vol = (S) => (4 / 3) * Math.PI * S.ell.ax.reduce((q, a) => q * Math.hypot(...a), 1);

test('anatomy: every segment has its bone; vessels and organs where they belong; left is +x', () => {
  for (const s of SEGMENTS) {
    assert.ok(s.r > 0 && s.bone?.r > 0, s.id);
    for (const v of s.vessels ?? []) assert.ok(v.rate > 0 && v.t[0] < v.t[1], `${s.id}: ${v.name}`);
  }
  assert.ok(SEGMENT.thighL.a[0] > 0 && SEGMENT.thighR.a[0] < 0);
  assert.ok(STRUCTURES.some((o) => o.name === 'heart' && o.kind === 'organ'));
  // his frame and back
  const e = man({ p: [3, 0, 2], yaw: 1.1 });
  const q = toLocal(e, toWorld(e, [0.2, 1, 0.3]));
  assert.ok(q.every((v, i) => Math.abs(v - [0.2, 1, 0.3][i]) < 1e-9));
});

test('hits: head, chest, his left arm; lying, a low round finds him; crouched, a round over him misses', () => {
  const e = man();
  assert.equal(hitAt(e, [0, 1.66, 0.05]).seg.id, 'head');
  assert.equal(hitAt(e, [0, 1.25, 0.12]).seg.zone, 'torso');
  assert.equal(hitAt(e, [0.25, 1.1, 0.02]).seg.zone, 'armL');
  assert.equal(hitAt(e, [0, 1.7, 0.6]), null);
  const prone = man({ crawling: true });
  assert.equal(stanceOf(prone), 'lie');
  assert.ok(hitAt(prone, [0, 0.15, 0.6]), 'lying: his body along the ground, his head the way he faces');
  assert.equal(hitAt(prone, [0, 1.2, 0]), null, 'nothing of him at chest height');
  const crouched = man({ anim: 'crouchAim' });
  assert.equal(stanceOf(crouched), 'crouch');
  assert.equal(hitAt(crouched, [0, 1.62, 0.05]), null, 'over his head');
  assert.ok(posed(crouched).find((P) => P.seg.id === 'head').a[1] < 1.3);
});

test('a round through the inner thigh cuts the femoral artery; through the outer thigh it does not; through the chest the heart', () => {
  const e = man();
  // from his front, at mid thigh: on the inner side (towards his middle) and on the outer
  // (his thigh's front surface is ~7 cm in front of its axis)
  const inner = hitAt(e, [0.08, 0.75, 0.07]);
  const pIn = pathThrough(e, inner, [0.08, 0.75, 0.07], [0, 0, -1], 0.45);
  assert.ok(pIn.vessels.includes('femoral artery'), JSON.stringify(pIn));
  assert.ok(pIn.bleed >= 1.9);
  const pOut = pathThrough(e, hitAt(e, [0.15, 0.75, 0.04]), [0.15, 0.75, 0.04], [0, 0, -1], 0.45);
  assert.ok(!pOut.vessels.includes('femoral artery'), JSON.stringify(pOut));
  const chest = shoot(e, [0.03, 1.3, 0.5], [0, 0, -1]);
  assert.ok(chest.organs.includes('heart'), JSON.stringify(chest));
  // a fist goes in nowhere: a bruise, no vessels
  const rec = anatomyRecord(e, 'head', 'fist', [0, 1.66, 0.08], [0, 0, -1]);
  assert.equal(rec.type, 'blunt');
  assert.equal(rec.vessels.length, 0);
  // a stab: its type, where it went in (his own frame)
  const stab = anatomyRecord(man({ p: [5, 0, 5], yaw: 0.5 }), 'torso', 'knife', toWorld(man({ p: [5, 0, 5], yaw: 0.5 }), [0.05, 1.05, 0.11]), [0, 0, -1]);
  assert.equal(stab.type, 'stab');
  assert.ok(Math.abs(stab.at[1] - 1.05) < 1e-9 && Math.abs(stab.at[2] - 0.11) < 1e-9);
});

test('checked against real anatomy (PLAN3 DQ): the brachial medial, the femoral anteromedial, the popliteal behind the knee', () => {
  for (const [tag, s] of [['L', 1], ['R', -1]]) {
    // (round the axis: sin(ang) toward his left (+x); his middle is −x for the left arm, +x for the right)
    const br = SEGMENT['upperArm' + tag].vessels.find((v) => v.name === 'brachial artery');
    const [a] = vesselRun(br, 0.6);
    assert.ok(-s * Math.sin(a) > 0.8, `${tag}: the brachial on the inside of the arm (ang ${a.toFixed(2)})`);
    assert.ok(Math.cos(a) > -0.1, 'by the biceps (in front of the middle), not behind with the triceps');
    const fem = SEGMENT['thigh' + tag].vessels.find((v) => v.name === 'femoral artery');
    const [f0] = vesselRun(fem, 0.1);
    assert.ok(-s * Math.sin(f0) > 0.2 && Math.cos(f0) > 0.5, `${tag}: the femoral in front and to the inside at the top of the thigh`);
    const [f1] = vesselRun(fem, 0.7);
    assert.ok(-s * Math.sin(f1) > 0.7, 'and medial down the adductor canal');
    const pop = SEGMENT['thigh' + tag].vessels.find((v) => v.name === 'popliteal artery');
    assert.ok(Math.cos(vesselRun(pop, 0.95)[0]) < -0.9, 'the popliteal behind the knee');
  }
  const e = man();
  // a round into the back of the knee cuts it
  const knee = shoot(e, [0.105, 0.56, -0.5], [0, 0, 1]);
  assert.ok(knee.vessels.includes('popliteal artery'), JSON.stringify(knee));
  // a round from the front through the inside of the upper arm: the brachial; the outside: none
  assert.ok(shoot(e, [0.19, 1.28, 0.5], [0, 0, -1]).vessels.includes('brachial artery'));
  assert.ok(!shoot(e, [0.27, 1.28, 0.5], [0, 0, -1]).vessels.includes('brachial artery'));
});

test('the rib cage: a frontal round can hit a rib or pass between two; the sternum in front, the clavicle under the skin', () => {
  const e = man();
  let hit = 0, n = 0;
  for (let y = 1.22; y < 1.4; y += 0.002) {
    const r = shoot(e, [0.07, y, 0.5], [0, 0, -1], 0.06);
    if (!r) continue;
    n++;
    if (r.bones.some((b) => /rib|sternum/.test(b)) || r.cartilage.length) hit++;
  }
  assert.ok(n > 50 && hit / n > 0.35 && hit / n < 0.85, `a rib or its cartilage met ${hit} of ${n} times at the midclavicular line`);
  // the cage is the chest's bone now: a round to the front of the chest meets more than the spine
  const mid = shoot(e, [0, 1.35, 0.5], [0, 0, -1], 0.06);
  assert.equal(mid.boneName, 'sternum', JSON.stringify(mid));
  assert.ok(mid.depths.sternum < 0.03, 'the sternum a couple of cm under the skin');
  const cl = shoot(e, [0.1, 1.475, 0.5], [0, 0, -1], 0.05);
  assert.ok(cl.bones.includes('left clavicle') && cl.depths['left clavicle'] < 0.015, JSON.stringify(cl));
  // a round into the back of the shoulder meets the scapula
  assert.ok(shoot(e, [0.1, 1.38, -0.5], [0, 0, 1], 0.05).bones.includes('left scapula'));
  // 12 ribs a side
  for (const side of ['left', 'right']) assert.equal(STRUCTURES.filter((S) => S.kind === 'bone' && S.name.startsWith(side + ' rib ')).length, 12);
});

test('the organs at their real size: the lungs fill most of the chest, the liver under the right ribs; the great vessels in the trunk', () => {
  const O = (n) => STRUCTURES.filter((S) => S.name === n && S.ell);
  const L = (n) => O(n).reduce((q, S) => q + vol(S), 0) * 1000;
  assert.ok(L('left lung') > 1.8 && L('left lung') < 3.2 && L('right lung') > 1.8 && L('right lung') < 3.2, `lungs ${L('left lung').toFixed(1)}, ${L('right lung').toFixed(1)} L`);
  assert.ok(L('liver') > 1.2 && L('liver') < 2, `the liver ${L('liver').toFixed(2)} L`);
  assert.ok(L('heart') > 0.4 && L('heart') < 0.9, `the heart ${L('heart').toFixed(2)} L`);
  assert.ok(L('spleen') > 0.12 && L('spleen') < 0.3 && L('left kidney') > 0.1 && L('left kidney') < 0.25);
  // the cross-section of the cage at 1.33 m (inside the ribs: ~23 × 17 cm): the lungs most of it
  let inLung = 0, n = 0;
  for (let x = -0.115; x <= 0.115; x += 0.004)
    for (let z = -0.085; z <= 0.085; z += 0.004) {
      if ((x / 0.115) ** 2 + (z / 0.085) ** 2 > 1) continue;
      n++;
      if (O('left lung').some((S) => inEll(S, [x, 1.33, z])) || O('right lung').some((S) => inEll(S, [x, 1.33, z]))) inLung++;
    }
  assert.ok(inLung / n > 0.5, `the lungs ${((100 * inLung) / n).toFixed(0)} % of the cage's cross-section`);
  // the liver: right and under the ribs (its dome at the 5th rib's height, its edge at the costal margin)
  const liv = O('liver')[0];
  assert.ok(liv.ell.c[0] < -0.03 && liv.ell.c[1] + liv.ell.ax[1][1] > 1.27 && liv.ell.c[1] - liv.ell.ax[1][1] < 1.16);
  const e = man();
  const side = shoot(e, [-0.5, 1.2, 0], [1, 0, 0], 0.2);
  assert.ok(side.organs.includes('liver'), JSON.stringify(side));
  // a round through the upper abdomen, near the middle, can cut the aorta; lower, the vena cava
  const up = shoot(e, [0.01, 1.17, 0.5], [0, 0, -1]);
  assert.ok(up.vessels.includes('abdominal aorta'), JSON.stringify(up));
  assert.ok(up.junctional, 'no tourniquet for the aorta');
  assert.ok(shoot(e, [-0.02, 1.12, 0.5], [0, 0, -1]).vessels.includes('inferior vena cava'));
  // the heart from the front, behind the sternum and cartilage, a few cm in
  const h = shoot(e, [0.03, 1.3, 0.5], [0, 0, -1]);
  assert.ok(h.organs[0] === 'heart' && h.depths.heart < 0.06, JSON.stringify(h));
  // the kidney from the back, 4–7 cm under the skin
  const k = shoot(e, [0.05, 1.18, -0.5], [0, 0, 1], 0.12);
  assert.ok(k.organs.includes('left kidney') && k.depths['left kidney'] > 0.03 && k.depths['left kidney'] < 0.08, JSON.stringify(k));
});

test('junctional: a round through the armpit or the groin cuts what no tourniquet reaches; packing for it, a tourniquet below', () => {
  const e = man();
  const kit = () => ({ tourniquets: 2, packing: 2, bandages: 2 });
  // the armpit, from his side (through the top of the arm into the axilla)
  const ax = anatomyRecord(e, 'armL', 'rifle', [0.27, 1.36, 0], [-1, 0, 0]);
  assert.ok(ax.vessels.includes('left axillary artery'), JSON.stringify(ax));
  assert.ok(ax.junctional && !tourniquetable(ax));
  assert.equal(treatNext({ woundList: [ax] }, kit(), 0), 'packing');
  // the groin: the common femoral
  const gr = shoot(e, [0.085, 0.9, 0.5], [0, 0, -1], 0.1);
  assert.ok(gr.vessels.includes('left common femoral artery') && gr.junctional, JSON.stringify(gr));
  // mid-thigh: a tourniquet
  const th = anatomyRecord(e, 'legL', 'rifle', [0.08, 0.75, 0.07], [0, 0, -1]);
  assert.ok(th.vessels.includes('femoral artery') && !th.junctional && tourniquetable(th));
  assert.equal(treatNext({ woundList: [th] }, kit(), 0), 'tourniquet');
  // the shoulder from the front over the clavicle: the subclavian
  assert.ok(shoot(e, [0.07, 1.46, 0.5], [0, 0, -1], 0.1).vessels.includes('left subclavian artery'));
});

test('the muscles as volumes: a wound knows which it crosses', () => {
  const e = man();
  assert.ok(shoot(e, [0.07, 1.33, 0.5], [0, 0, -1], 0.04).muscles.includes('pectoralis major'));
  assert.ok(shoot(e, [0.24, 1.38, 0.5], [0, 0, -1], 0.03).muscles.includes('deltoid'));
  assert.ok(shoot(e, [0.23, 1.25, 0.5], [0, 0, -1], 0.03).muscles.includes('biceps'));
  assert.ok(shoot(e, [0.23, 1.25, -0.5], [0, 0, 1], 0.03).muscles.includes('triceps'));
  assert.ok(shoot(e, [0.105, 0.72, 0.5], [0, 0, -1], 0.04).muscles.includes('quadriceps'));
  assert.ok(shoot(e, [0.105, 0.72, -0.5], [0, 0, 1], 0.04).muscles.includes('hamstrings'));
  assert.ok(shoot(e, [0.11, 0.35, -0.5], [0, 0, 1], 0.04).muscles.some((m) => /calf/.test(m)));
  assert.ok(shoot(e, [0.08, 0.88, -0.5], [0, 0, 1], 0.05).muscles.includes('left gluteus maximus'));
  assert.ok(shoot(e, [0.02, 1.05, 0.5], [0, 0, -1], 0.04).muscles.includes('rectus abdominis'));
  assert.ok(shoot(e, [0.03, 1.2, -0.5], [0, 0, 1], 0.05).muscles.includes('erector spinae'));
});
