import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { dressFor } from '../src/people/kit/outfits.js';

// FEAT-257 (WP-FIT5, round 453): his long hair and his long beard on his collar and shoulders, not through them. Measured on
// the faces page's figure (the bare body, the ICT head) in a collared outfit with long hair and a full beard, as he stands:
// before, 4.7-9.6 % of the long hair's cards' vertices and 3.8-9.5 % of the beard's lay more than 1 cm inside his shirt,
// waistcoat or kerchief, to 4 cm (the cards hung down his back and chest under the cloth; the chains' colliders are the
// average man's collar and torso, not his garments as fitted). operator/kitFit.js fitHair lays them on the cloth
// (kitFit.json hair), at the rungs up to hair.rung.

installFakeDom();
const doc = globalThis.document, mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { parseIctHead, setIctHead } = await import('../src/operator/ictHead.js');
const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const BIN = readFileSync(new URL('head.bin', DIR));
setIctHead(parseIctHead(JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8')), BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const { loadSailorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { stripKit } = await import('../src/render/bareFigure.js');
const CF = await import('../src/operator/clothFigure.js');
const { HAIR_FIT, unfitHair } = await import('../src/operator/kitFit.js');
const S = await loadSailorAssets({ lod: 'game', sync: true });
const AN = await loadAnatAssets({ lod: 'game', sync: true });
CF.prefetchAnat(() => AN, 'game');
const settle = async (f, n, dt = 1 / 30) => {
  for (let i = 0; i < n; i++) {
    await new Promise((r) => setTimeout(r, 0));
    f.update(dt);
  }
};

/** A mesh's vertices where drawn (world) and its normals (world: a skinned one's by its strongest bone). */
function posed(m) {
  const n = m.geometry.attributes.position.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), v = new THREE.Vector3();
  const na = m.geometry.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld), M = new THREE.Matrix4(), M3 = new THREE.Matrix3();
  const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
  for (let i = 0; i < n; i++) {
    m.getVertexPosition(i, v);
    v.applyMatrix4(m.matrixWorld).toArray(P, i * 3);
    if (!na) continue;
    v.fromBufferAttribute(na, i);
    if (m.isSkinnedMesh && si && sw) {
      let b = 0;
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, b)) b = k;
      const bi = si.getComponent(i, b);
      v.applyMatrix3(M3.setFromMatrix4(M.multiplyMatrices(m.skeleton.bones[bi].matrixWorld, m.skeleton.boneInverses[bi]))).normalize();
    } else v.applyMatrix3(nm).normalize();
    v.toArray(N, i * 3);
  }
  return { P, N, n };
}
/** The vertices on a geometry's open edges. */
function border(geo) {
  const I = geo.index?.array, n = geo.attributes.position.count, out = new Uint8Array(n);
  if (!I) return out;
  const E = new Map();
  for (let t = 0; t < I.length; t += 3)
    for (const [a, b] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]], [I[t + 2], I[t]]]) {
      const k = a < b ? a * n + b : b * n + a;
      E.set(k, (E.get(k) ?? 0) + 1);
    }
  for (const [k, c] of E) if (c === 1) (out[Math.floor(k / n)] = 1), (out[k % n] = 1);
  return out;
}

/**
 * His hanging hair and long beard against his garments as drawn: by kind (the cards the fit lays: kitFit.json hair.kinds),
 * the vertices more than 1 cm inside a garment (over its face: its nearest vertex off its open edges within 4 cm, the hair
 * within 1.5 cm across its normal), their share and the deepest.
 */
function hairInCloth(f) {
  f.group.updateMatrixWorld(true);
  f.skel.update();
  const surf = [];
  for (const it of f.cloth.items) {
    if (!it.mesh.visible) continue;
    const Q = posed(it.mesh), B = border(it.mesh.geometry);
    for (let i = 0; i < Q.n; i++) if (!B[i]) surf.push({ t: it.g.t, P: Q.P.subarray(i * 3, i * 3 + 3), N: Q.N.subarray(i * 3, i * 3 + 3) });
  }
  const C = 0.02, H = new Map(), key = (x, y, z) => `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`;
  surf.forEach((p, i) => {
    const k = key(p.P[0], p.P[1], p.P[2]);
    (H.get(k) ?? H.set(k, []).get(k)).push(i);
  });
  const near = (x, y, z) => {
    let b = -1, bd = 0.04;
    const cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C);
    for (let a = -2; a <= 2; a++)
      for (let bb = -2; bb <= 2; bb++)
        for (let c = -2; c <= 2; c++)
          for (const i of H.get(`${cx + a},${cy + bb},${cz + c}`) ?? []) {
            const q = surf[i].P, d = Math.hypot(q[0] - x, q[1] - y, q[2] - z);
            if (d < bd) (bd = d), (b = i);
          }
    return b;
  };
  const out = {};
  for (const m of f.hair?.meshes ?? []) {
    const k = m.userData.hair;
    if (!HAIR_FIT.kinds.includes(k)) continue;
    const K = posed(m), r = (out[k] ??= { n: 0, in: 0, max: 0 });
    for (let i = 0; i < K.n; i++) {
      const x = K.P[i * 3], y = K.P[i * 3 + 1], z = K.P[i * 3 + 2];
      r.n++;
      const g = near(x, y, z);
      if (g < 0) continue;
      const q = surf[g], dx = x - q.P[0], dy = y - q.P[1], dz = z - q.P[2];
      const d = dx * q.N[0] + dy * q.N[1] + dz * q.N[2];
      if (d < -0.01 && dx * dx + dy * dy + dz * dz - d * d < 0.015 ** 2) (r.in++, (r.max = Math.max(r.max, -d)));
    }
  }
  return out;
}
const show = (R) => Object.entries(R).map(([k, r]) => `${k} ${r.in}/${r.n} (${((100 * r.in) / Math.max(1, r.n)).toFixed(2)} %, to ${(r.max * 100).toFixed(1)} cm)`).join(', ');

async function figure(id, o) {
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.autoDetail = false;
  stripKit(f, S);
  f.setOutfit(dressFor(id, 7, o));
  f.setLooks({ person: false, skin: 'light', hair: 'long', beard: 'full', hairColour: '#3b2a1a', seed: 7 });
  f.weapon = 'none';
  f.play('idle', { fade: 0, restart: true });
  await settle(f, 6);
  await f.setHeadModel('ict');
  await settle(f, 6);
  f.cloth.force = 1;
  await settle(f, 20);
  return f;
}

for (const [id, o] of [['gentleman', {}], ['seaman', {}], ['pirate', { hat: 'none', baldric: false }]]) {
  test(`the ${id}'s long hair and full beard lie on his collar, his shirt and his ${id === 'seaman' ? 'kerchief' : 'waistcoat'}, not in them; put back when he is not fitted`, async () => {
    const f = await figure(id, o);
    assert.ok(f.cloth.hairFit?.meshes >= 2, `his long hair's cards and his beard's fitted: ${JSON.stringify(f.cloth.hairFit)}`);
    const after = hairInCloth(f);
    // (the same figure with the fit taken off: what it was before WP-FIT5)
    const fitted = [...(f.hairFitted ?? [])];
    unfitHair(f);
    const before = hairInCloth(f);
    console.log(`# ${id}: before ${show(before)}\n#   after ${show(after)}; fit ${JSON.stringify(f.cloth.hairFit)}`);
    assert.ok(fitted.length >= 2 && !f.hairFitted, 'put back as they were');
    for (const k of ['clump', 'beardCards']) {
      assert.ok(before[k] && before[k].in / before[k].n > 0.02, `${k}: the case it is for (${show({ [k]: before[k] })})`);
      // (the bound: a handful of vertices where a strand crosses two layers' edges at once)
      assert.ok(after[k].in / after[k].n < 0.001, `${k} on his clothes: ${show({ [k]: after[k] })}`);
    }
    // fitted again once his garments or his hair change (the key): the same
    f.cloth.hairKey = null;
    f.cloth.hairNow();
    const again = hairInCloth(f);
    assert.ok(again.clump.in / again.clump.n < 0.001 && again.beardCards.in / again.beardCards.n < 0.001, `fitted again: ${show(again)}`);
    // the beard's cards follow his face each frame (beardFollow writes their positions): the push is added after it
    const C = f.hair.beardCards;
    if (C?.mesh?.visible) {
      C.ver = -1;
      C.n = 0;
      const BL = C.B.userData.byLevel, lv = Number(Object.keys(BL).find((k) => BL[k] === C.mesh.geometry.drawRange.count));
      f.hair.beardCardsAt(lv > 0 ? lv : 1);
      const follow = hairInCloth(f);
      assert.ok(follow.beardCards.in / follow.beardCards.n < 0.001, `the beard's cards after his face moved: ${show({ beardCards: follow.beardCards })}`);
    }
  });
}

test('by rung: his hair is laid on his clothes only at the rungs up to kitFit.json hair.rung; past it the fit is kept as it was, not done', async () => {
  const f = await figure('gentleman', {});
  assert.ok(HAIR_FIT.rung >= 0 && HAIR_FIT.rung < 3, `hair.rung ${HAIR_FIT.rung}`);
  unfitHair(f);
  f.cloth.hairKey = null;
  f.rung = HAIR_FIT.rung + 1;
  f.cloth.hairNow();
  assert.ok(!f.hairFitted, 'not fitted past its rung');
  f.rung = HAIR_FIT.rung;
  f.cloth.hairNow();
  assert.ok(f.hairFitted?.size >= 2, 'fitted at its rung');
  // his garments taken off: his hair as it was
  f.cloth.bareOff();
  assert.ok(!f.hairFitted, 'put back with his garments off');
});
