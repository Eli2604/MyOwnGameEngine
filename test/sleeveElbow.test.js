import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

// The sleeves' skin at the elbow (WP-HUMANWORDS; the lead's shots of human.html: the pirate's right sleeve at the elbow and
// the woman's vest beside her bust (her sleeve's elbow) in broken shards, the cloth's faces turned over). The garments are
// fitted in the bind pose, the elbows bent (the held rifle): each sleeve vertex took the skin nearest it, the upper arm's
// or the forearm's across the crease, and as the arm straightened the faces between them turned in towards the bone. The
// sleeved garments' arm share is smoothed along their edges now (garments.json clear.smooth, smoothBones; the trunk's own
// split kept: sim/clothDrape.js smoothSkin's only).

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { loadSailorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { clearDrapes } = await import('../src/operator/clothFigure.js');
const { smoothSkin, SMOOTH_ONLY, CLEAR_RULE, BONE_NAMES } = await import('../src/sim/clothDrape.js');
const { sexBody } = await import('../src/sim/bodyDesign.js');
const { outfitFor } = await import('../src/ui/humanLabUx.js');
const { LIVE } = await import('../src/render/quality.js');

test('smoothSkin with only the arms’ bones: the arm’s share evened out, the trunk’s split kept as the vertex’s own', () => {
  const B = (n) => BONE_NAMES.indexOf(n);
  // vertex 0: chest 0.8, spine 0.2; vertex 1: the upper arm's alone
  const si = Uint8Array.from([B('chest'), B('spine'), 0, 0, B('upperArmL'), 0, 0, 0]);
  const sw = Float32Array.from([0.8, 0.2, 0, 0, 1, 0, 0, 0]);
  smoothSkin(Uint32Array.from([0, 1]), 2, si, sw, 1, SMOOTH_ONLY);
  const w = (i, b) => [0, 1, 2, 3].reduce((a, k) => a + (si[i * 4 + k] === B(b) ? sw[i * 4 + k] : 0), 0);
  assert.ok(Math.abs(w(0, 'upperArmL') - 0.5) < 1e-6, `the arm's share smoothed: ${w(0, 'upperArmL')}`);
  assert.ok(Math.abs(w(0, 'chest') / w(0, 'spine') - 4) < 1e-5, 'the trunk’s split kept: chest four times the spine');
  assert.ok(Math.abs(w(1, 'upperArmL') + w(1, 'chest') + w(1, 'spine') - 1) < 1e-6, 'the weights sum to one');
  for (const t of ['shirt', 'tshirt', 'jacket', 'coat', 'smock', 'waistcoat']) assert.ok(CLEAR_RULE.smooth[t] > 0, `${t}: its skin smoothed`);
  for (const b of ['upperArmR', 'foreArmR', 'upperArmL', 'foreArmL']) assert.ok(SMOOTH_ONLY.has(B(b)), b);
  assert.ok(!SMOOTH_ONLY.has(B('chest')) && !SMOOTH_ONLY.has(B('spine')), 'the trunk not smoothed');
});

test('no sleeve faces turned over at the elbows standing at rest: the pirate (the bench’s man) and the woman in the page’s default dress', async () => {
  const was = LIVE.cloth;
  LIVE.cloth = 0; // (baked: the skinned drape as the near rung draws it past the live cloth's distance)
  const A = await loadSailorAssets({ lod: 'game', sync: true });
  await loadAnatAssets({ lod: 'game', sync: true });
  const seg = (p, a, b) => {
    const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
    return a.clone().addScaledVector(ab, t);
  };
  try {
    for (const [sex, outfit] of [[null, 'pirate'], ['female', '']]) {
      clearDrapes();
      const f = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
      f.autoDetail = false;
      f.setOutfit(outfitFor(outfit, 7));
      f.setLooks({ person: false, skin: 'light', hair: 'short', seed: 7 });
      if (sex) f.setBody(sexBody(sex));
      f.weapon = 'none';
      f.play('idle', { fade: 0 });
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 0));
        f.update(1 / 30);
      }
      const it = f.cloth.items.find((x) => x.g.t === 'shirt'), m = it.mesh, D = it.D;
      m.updateMatrixWorld(true);
      const bone = (n) => f.skel.bones.find((b) => b.name === n);
      const count = (bind) => {
        const at = (n) => {
          const b = bone(n);
          return new THREE.Vector3().setFromMatrixPosition(bind ? f.skel.boneInverses[f.skel.bones.indexOf(b)].clone().invert() : b.matrixWorld);
        };
        const P = [];
        for (let i = 0; i < m.geometry.attributes.position.count; i++) {
          const v = new THREE.Vector3();
          if (bind) v.fromBufferAttribute(m.geometry.attributes.position, i);
          else m.getVertexPosition(i, v);
          P.push(v);
        }
        const out = {};
        for (const side of ['R', 'L']) {
          const S = at('upperArm' + side), E = at('foreArm' + side), W = at('hand' + side), I = m.geometry.index.array;
          let k = 0, tot = 0;
          for (let t = 0; t < I.length; t += 3) {
            const a = I[t], b = I[t + 1], c = I[t + 2];
            if (D.panelParts?.[D.panel[a]] !== 'arm' + side) continue;
            const C = P[a].clone().add(P[b]).add(P[c]).multiplyScalar(1 / 3);
            if (C.distanceTo(E) > 0.08) continue;
            const N = P[b].clone().sub(P[a]).cross(P[c].clone().sub(P[a]));
            if (N.length() < 1e-10) continue;
            const q1 = seg(C, S, E), q2 = seg(C, E, W), q = C.distanceTo(q1) < C.distanceTo(q2) ? q1 : q2;
            tot++;
            if (N.dot(C.clone().sub(q)) < 0) k++;
          }
          out[side] = { k, tot };
        }
        return out;
      };
      const bind = count(true), posed = count(false), who = outfit || sex;
      for (const s of ['R', 'L']) {
        // (what the drape's own folds turn in at the bent elbow, at most; none more for its skin as the arm straightens)
        assert.ok(posed[s].k <= bind[s].k, `${who}'s ${s} elbow: ${posed[s].k} of ${posed[s].tot} faces turned in standing, ${bind[s].k} in the bind pose`);
        assert.ok(posed[s].k <= Math.max(2, posed[s].tot * 0.06), `${who}'s ${s} elbow: ${posed[s].k} of ${posed[s].tot} faces turned in`);
      }
    }
  } finally {
    LIVE.cloth = was;
  }
});
