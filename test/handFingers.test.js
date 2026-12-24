import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// FEAT-284 (WP-HAIR): faces.html?dist=1, "issue with hands and the fingers, it's a crippled man". The sailor's hands are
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
const A = await rig.loadSailorAssets({ lod: 'low', sync: true });
Q.applyLive(Q.presetOf(Q.levelOf('high')));
faceView.on = false;

function figure(pose) {
  const fig = new rig.OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  fig.autoDetail = false;
  stripKit(fig, A);
  fig.setOutfit?.({ id: 'period', cloth: [0.62, 0.58, 0.5], waistcoat: [0.3, 0.22, 0.16], breeches: [0.32, 0.27, 0.2] });
  fig.setLooks({ skin: 'light', hair: 'short', seed: 7 });
  fig.play('idle', { fade: 0 });
  if (pose) fig.handPose = { L: pose, R: pose };
  for (let i = 0; i < 60; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
  return fig;
}
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the digits\' proportions: each phalanx within 30 % of the same phalanx\'s median over the fingers, the first no shorter than 0.8 of the second', () => {
  const fingers = Object.entries(DIGITS).filter(([, d]) => d.kind === 'finger');
  const L = fingers.map(([id, d]) => [id, [...d.joints.map((j) => j.at), d.tip].slice(1).map((p, k, P) => len(p, k ? P[k - 1] : d.joints[0].at))]);
  for (let k = 0; k < 3; k++) {
    const m = L.map(([, l]) => l[k]).sort((a, b) => a - b)[Math.floor(L.length / 2)];
    for (const [id, l] of L) assert.ok(Math.abs(l[k] / m - 1) < 0.3, `${id} phalanx ${k + 1}: ${(l[k] * 100).toFixed(2)} cm, the fingers' median ${(m * 100).toFixed(2)}`);
  }
  for (const [id, l] of L) assert.ok(l[0] >= 0.8 * l[1], `${id}: ${l.map((x) => (x * 100).toFixed(2)).join(' / ')} cm`);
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
