import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { templateGarment } from '../src/sim/clothPattern.js';
import { LIVE, QUALITY_PRESETS } from '../src/render/quality.js';
import { setFurWind } from '../src/render/furShade.js';

// The cloth across the ladder's rungs (FEAT-262, WP-FIT): the simulated cloth close up and the baked drape past it
// meet at the switch (the live cloth starts from the drape as he is posed, and eases back onto it when it goes), and
// a dead man's cloth starts from his body as it lies (posed on the ragdoll after his animation), not from the pose
// his clip had him in, and settles on him.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { loadOperatorAssets, loadAnatAssets, OperatorFigure, BONES } = await import('../src/operator/rig.js');
const { applyBones } = await import('../src/operator/ragdoll.js');
const { CLOTH_EASE } = await import('../src/operator/clothFigure.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
await loadAnatAssets({ lod: 'low', sync: true });

const ultra = () => {
  const was = { cloth: LIVE.cloth, clothNear: LIVE.clothNear };
  LIVE.cloth = QUALITY_PRESETS.ultra.cloth;
  LIVE.clothNear = QUALITY_PRESETS.ultra.clothNear;
  return () => Object.assign(LIVE, was);
};
const settle = async (f) => {
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => setTimeout(r, 0));
    f.update(1 / 30);
  }
};
/** Where the drape lies on him as he is posed now (world): his bones' matrices over its bind pose. */
function skinnedNow(f, it) {
  f.skel.update();
  const bm = f.skel.boneMatrices, D = it.D, si = it.mesh.geometry.attributes.skinIndex.array, P = D.pos, out = new Float32Array(D.n * 3);
  for (let i = 0; i < D.n; i++) {
    for (let k = 0; k < 4; k++) {
      const w = D.sw[i * 4 + k];
      if (w <= 0) continue;
      const o = si[i * 4 + k] * 16, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      out[i * 3] += w * (bm[o] * x + bm[o + 4] * y + bm[o + 8] * z + bm[o + 12]);
      out[i * 3 + 1] += w * (bm[o + 1] * x + bm[o + 5] * y + bm[o + 9] * z + bm[o + 13]);
      out[i * 3 + 2] += w * (bm[o + 2] * x + bm[o + 6] * y + bm[o + 10] * z + bm[o + 14]);
    }
  }
  return out;
}
/** What is drawn of a garment now (world): its live mesh where it is shown, else the drape skinned. */
function drawn(f, it) {
  if (!it.liveMesh?.visible) return skinnedNow(f, it);
  const a = it.liveMesh.geometry.attributes.position.array, M = it.liveMesh.matrixWorld, v = new THREE.Vector3(), out = new Float32Array(a.length);
  for (let i = 0; i < a.length / 3; i++) v.fromArray(a, i * 3).applyMatrix4(M).toArray(out, i * 3);
  return out;
}
/** Each vertex's distance between two copies: { max, p90, med, up (most any is above the other) }. */
function apart(P, Q) {
  const d = [];
  let up = 0;
  for (let i = 0; i < P.length / 3; i++) {
    d.push(Math.hypot(P[i * 3] - Q[i * 3], P[i * 3 + 1] - Q[i * 3 + 1], P[i * 3 + 2] - Q[i * 3 + 2]));
    up = Math.max(up, P[i * 3 + 1] - Q[i * 3 + 1]);
  }
  d.sort((a, b) => a - b);
  return { max: d.at(-1), p90: d[Math.floor(d.length * 0.9)], med: d[d.length >> 1], up };
}
/** A lying pose: every bone of his as he stands now turned onto his back on the ground (a ragdoll's Map). */
function lyingBones(f) {
  f.group.updateMatrixWorld(true);
  const R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const g = f.group.getWorldPosition(new THREE.Vector3());
  const B = new Map();
  for (const [name] of BONES) {
    const b = f.bones[name];
    if (!b) continue;
    const p = b.getWorldPosition(new THREE.Vector3()).sub(g).applyQuaternion(R).add(g).add(new THREE.Vector3(0, 0.13, 0));
    const q = R.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion()));
    B.set(name, { position: p.toArray(), quaternion: [q.x, q.y, q.z, q.w] });
  }
  return B;
}

test('a dead man’s cloth: close up it starts from his body as it lies on the ragdoll and settles on him, not on his standing pose', async () => {
  const back = ultra();
  try {
    const f = new OperatorFigure(A);
    f.play('idle', { fade: 0 });
    f.setLooks({ cloth: { g: [templateGarment('cloak'), templateGarment('tshirt')] } });
    await settle(f);
    setFurWind(0, 0, 0);
    // close and standing first (his cloak simulated), then off past the live distance
    f.cloth.force = 2;
    for (let i = 0; i < 10; i++) f.update(1 / 30);
    f.cloth.force = 30;
    for (let i = 0; i < 10; i++) f.update(1 / 30);
    // killed out there: his clip goes on underneath, the ragdoll lays his bones on the ground after it, each frame
    const lie = lyingBones(f);
    const frame = () => {
      f.update(1 / 30);
      applyBones(f, lie, 1);
    };
    for (let i = 0; i < 10; i++) frame();
    // the camera comes close
    f.cloth.force = 2;
    frame();
    const it = f.cloth.items.find((x) => x.g.t === 'cloak');
    assert.equal(f.cloth.stats().mode, 'live');
    assert.ok(it.liveMesh?.visible, 'his cloak simulated close up');
    const at = apart(drawn(f, it), skinnedNow(f, it));
    console.log(`# dead man's cloak at the switch: max ${at.max.toFixed(3)} m, p90 ${at.p90.toFixed(3)} m, above him ${at.up.toFixed(3)} m`);
    assert.ok(at.max < 0.05 && at.p90 < 0.03, `at the switch the cloak lies where the drape is on his body as he lies (${at.max.toFixed(3)} m off at most)`);
    for (let i = 0; i < 45; i++) frame();
    const S = apart(drawn(f, it), skinnedNow(f, it));
    console.log(`# after 1.5 s: med ${S.med.toFixed(3)} m, p90 ${S.p90.toFixed(3)} m, above him ${S.up.toFixed(3)} m`);
    assert.ok(S.med < 0.05 && S.up < 0.05, `settled on him: median ${S.med.toFixed(3)} m from the drape, none more than ${S.up.toFixed(3)} m above it`);
  } finally {
    back();
  }
});

test('the cloth across the switch: live to baked eased back onto the drape over CLOTH_EASE.out, baked to live from the drape as he is posed', async () => {
  const back = ultra();
  const out = CLOTH_EASE.out;
  try {
    const f = new OperatorFigure(A);
    f.play('walk', { fade: 0 });
    f.setLooks({ cloth: { g: [templateGarment('cloak')] } });
    await settle(f);
    setFurWind(0, -10, 0.5);
    const it = f.cloth.items[0];
    const run = (n) => {
      for (let i = 0; i < n; i++) f.update(1 / 30);
    };
    // how far what is drawn jumps from one frame to the next at the switch, beyond how far his skin moved meanwhile
    const jump = () => {
      const P0 = drawn(f, it), S0 = skinnedNow(f, it);
      f.update(1 / 30);
      const P1 = drawn(f, it), S1 = skinnedNow(f, it);
      let j = 0;
      for (let i = 0; i < P0.length; i += 3) j = Math.max(j, Math.hypot(P1[i] - P0[i] - (S1[i] - S0[i]), P1[i + 1] - P0[i + 1] - (S1[i + 1] - S0[i + 1]), P1[i + 2] - P0[i + 2] - (S1[i + 2] - S0[i + 2])));
      return j;
    };
    // the old snap (no easing): what the switch did before
    CLOTH_EASE.out = 0;
    f.cloth.force = 2;
    run(30);
    f.cloth.force = 30;
    const snap = jump();
    // eased
    CLOTH_EASE.out = out;
    f.cloth.force = 2;
    run(30);
    const live = apart(drawn(f, it), skinnedNow(f, it));
    f.cloth.force = 30;
    const eased = jump();
    console.log(`# live → baked: the cloak blown ${live.max.toFixed(3)} m off the drape; jump at the switch ${snap.toFixed(3)} m snapped, ${eased.toFixed(3)} m eased`);
    assert.ok(live.max > 0.05, 'the cloak moved off the drape while live');
    assert.ok(eased < snap * 0.3 && eased < 0.05, `eased, not snapped (${eased.toFixed(3)} against ${snap.toFixed(3)} m)`);
    assert.ok(it.liveMesh.visible && !it.mesh.visible, 'still drawn by its live mesh while it eases');
    run(Math.ceil(out * 30) + 1);
    assert.equal(f.cloth.stats().mode, 'baked');
    assert.ok(it.mesh.visible && !it.liveMesh.visible, 'baked once eased');
    // back close: from the drape as he is now (not where it was last simulated, metres behind him by then)
    f.group.position.x += 3;
    run(5);
    f.cloth.force = 2;
    const back2 = jump();
    // (against how far the live cloak moves on his skin from one frame to the next in this wind, walking)
    const steady = Array.from({ length: 20 }, jump).sort((a, b) => a - b)[10];
    console.log(`# baked → live: jump at the switch ${back2.toFixed(3)} m (a live frame's own ${steady.toFixed(3)} m; before, it went on from where it was last simulated, 3 m back, held by its tether only)`);
    assert.ok(back2 < steady * 1.5 + 0.02, `live again from the drape as he is posed (${back2.toFixed(3)} m)`);
    assert.ok(it.liveMesh.visible);
  } finally {
    CLOTH_EASE.out = out;
    setFurWind(0, 0, 0);
    back();
  }
});
