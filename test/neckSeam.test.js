import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { parseIctHead, setIctHead, skinEndOf, bodyProfile, NECK_FOOT, HEAD, BODY_SKIN_ID, ictRest, ictRelease } from '../src/operator/ictHead.js';
import { BODY_PRESET_KEYS, presetBody } from '../src/sim/body.js';
import { personOf } from '../src/sim/personLooks.js';
import { dressedAs } from '../src/ai/archetypes.js';

// FEAT-307 (WP-NECK): the ICT head joined cleanly on every figure the scenes draw. The user, ?scenario=climbGym: "the head
// gets stitched weird on some agents". Measured here on every body the engine puts under the ICT head (the seaman's bare
// body and its builds, a woman's and the people's looks by seed, the soldier's with its shemagh, the bare body under
// clothes that every outfit's wearer has: the climbers, the city's people, the armoury's men) at the close rung's own
// copy and the near rung's shared one:
//  - the seam's skin: the neck's foot moves as the body's rim does, at rest on any build and when the neck bends and the
//    head turns (its foot was three quarters the neck bone's, the rim the chest's: 0.4-0.8 cm apart at rest on a woman's or
//    a heavy man's build, 0.8-1.4 cm on every figure when he nodded);
//  - the fit to the body he is drawn with (his build's bake of muscle and fat: the neck was fitted to the unbaked body);
//  - the bare body's own neck (to 1.56 m) covered by the head's (it came through it behind and at the sides, 2-7 cm above
//    the shoulders) and skinned up the neck, not rigid with the chest.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const SE = skinEndOf(D);

const { loadSailorAssets, loadOperatorAssets, loadAnatAssets, OperatorFigure, BI } = await import('../src/operator/rig.js');
const doc = globalThis.document;
const ctx2d = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx2d }) };
let S, O, AN;
try {
  S = await loadSailorAssets({ lod: 'game', sync: true });
  O = await loadOperatorAssets({ lod: 'game', sync: true, distant: false });
  AN = await loadAnatAssets({ lod: 'game', sync: true });
} finally {
  globalThis.document = doc;
}
// (the bare body under his clothes, as operator/clothFigure.js bareOn puts it in his assets)
const BARE = { ...S, person: [AN[0], S.person[1], AN[2], AN[3]] };

/** A figure on assets A, his build and looks, his ICT head (his own copy, the close rung). */
async function figure(A, body, looks) {
  const f = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  if (body) f.setBody(body);
  if (looks) f.setLooks(looks);
  await f.setHeadModel('ict');
  return f;
}
const v3 = new THREE.Vector3();
function skinnedOf(mesh, P0, idx = null) {
  const out = new Float32Array(P0.length);
  const n = idx ?? { length: P0.length / 3 };
  for (let q = 0; q < n.length; q++) {
    const i = idx ? idx[q] : q;
    v3.set(P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]);
    mesh.applyBoneTransform(i, v3);
    out[i * 3] = v3.x;
    out[i * 3 + 1] = v3.y;
    out[i * 3 + 2] = v3.z;
  }
  return out;
}
const range = (a, b, P) => {
  const o = [];
  for (let i = a; i < b; i++) if (P[i * 3 + 1] > 1.38 && P[i * 3 + 1] < 1.64) o.push(i);
  return o;
};
/** Bins of 2 cm: the nearest of P's listed vertices to a point. */
function nearestOf(P, list) {
  const g = new Map(), K = (a, b, c) => a * 1e6 + b * 1e3 + c, c = (v) => Math.floor(v / 0.02) + 300;
  for (const i of list) {
    const k = K(c(P[i * 3]), c(P[i * 3 + 1]), c(P[i * 3 + 2]));
    (g.get(k) ?? g.set(k, []).get(k)).push(i);
  }
  return (x, y, z, max = 0.015) => {
    let best = -1, bd = max * max;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let e = -1; e <= 1; e++)
      for (const i of g.get(K(c(x) + a, c(y) + b, c(z) + e)) ?? []) {
        const d = (P[i * 3] - x) ** 2 + (P[i * 3 + 1] - y) ** 2 + (P[i * 3 + 2] - z) ** 2;
        if (d < bd) (bd = d), (best = i);
      }
    return best;
  };
}
const POSES = { strong: [[0.35, 0, 0], [-0.3, 0.6, 0.2], [0.2, -0.7, -0.3]], mild: [[0.15, 0, 0], [-0.1, 0.3, 0.1]] };
function pose(f, [nx, hy, hx]) {
  f.bones.neck.rotation.set(nx, 0, 0);
  f.bones.head.rotation.set(hx, hy, 0);
  f.group.updateMatrixWorld(true);
}

/**
 * The seam on a figure (cm): mis, the neck's foot at rest against where the body's nearest vertex's skin puts it; drift,
 * how far a body vertex and the head's nearest (its neck's skin, 1.5 cm or nearer) move apart when he nods and turns his
 * head (below 1.5 m); lip and through, the fit (bind space, the body he is drawn with: past the rim just over the top,
 * past the body under it); seamY, by angle the highest the body's skin shows above the head's neck; out, the body's skin
 * that the head's neck covers at rest come through it in a mild pose.
 */
function seam(f) {
  f.group.updateMatrixWorld(true);
  const bm = f.lod.find(([, k, i]) => k === 'person' && i === 0)[0], hm = f.ictMesh, bg = bm.geometry, hg = hm.geometry;
  const B0 = bg.getAttribute('position').array, H0 = hg.getAttribute('position').array;
  const G = bg.getAttribute('aG').array, ID = bg.getAttribute('aId').array;
  const bSI = bg.getAttribute('skinIndex'), bSW = bg.getAttribute('skinWeight'), hSI = hg.getAttribute('skinIndex'), hSW = hg.getAttribute('skinWeight');
  const trunk = range(0, B0.length / 3, B0).filter((j) => G[j * 2] < 0.5);
  const neck = range(0, SE, H0);
  const B = skinnedOf(bm, B0, trunk), H = skinnedOf(hm, H0, neck);
  const top = NECK_FOOT.top, yr = top - HEAD.neckRim;
  const headOf = (i) => {
    let h = 0;
    for (let k = 0; k < 4; k++) if (hSI.getComponent(i, k) === BI.head) h += hSW.getComponent(i, k);
    return h;
  };
  // the skins at the seam: the foot under the shoulders' line skinned with the body's nearest vertex's weights
  const nearB = nearestOf(B0, trunk.filter((j) => B0[j * 3 + 1] < 1.53));
  let mis = 0;
  const keepI = [0, 0, 0, 0], keepW = [0, 0, 0, 0];
  for (const i of neck) {
    if (H0[i * 3 + 1] > top + 0.01 || H0[i * 3 + 1] < 1.4) continue;
    const j = nearB(H0[i * 3], H0[i * 3 + 1], H0[i * 3 + 2], 0.05);
    if (j < 0) continue;
    for (let k = 0; k < 4; k++) (keepI[k] = hSI.getComponent(i, k)), (keepW[k] = hSW.getComponent(i, k)), hSI.setComponent(i, k, bSI.getComponent(j, k)), hSW.setComponent(i, k, bSW.getComponent(j, k));
    v3.set(H0[i * 3], H0[i * 3 + 1], H0[i * 3 + 2]);
    hm.applyBoneTransform(i, v3);
    for (let k = 0; k < 4; k++) hSI.setComponent(i, k, keepI[k]), hSW.setComponent(i, k, keepW[k]);
    mis = Math.max(mis, Math.hypot(v3.x - H[i * 3], v3.y - H[i * 3 + 1], v3.z - H[i * 3 + 2]));
  }
  // the fit, bind space
  const prof = bodyProfile(B0, { keep: (j) => G[j * 2] < 0.5 });
  let lip = 0, through = 0;
  for (const i of neck) {
    const x = H0[i * 3], y = H0[i * 3 + 1], z = H0[i * 3 + 2], r = Math.hypot(x, z);
    // (the rim and the body's outline as the fit reads them: smooth, between the rows and the bins' middles; FEAT-495
    // WP-SCRIPTRUN4, by the nearest bin alone they are saw-tooth, and the neck's foot fitted to them was one)
    if (y > top && y < top + 0.025) {
      const rr = prof.near(yr, x, z);
      if (rr >= 0) lip = Math.max(lip, r - rr);
    }
    if (y <= NECK_FOOT.full) {
      const rb = prof.near(y, x, z);
      if (rb >= 0) through = Math.max(through, r - rb);
    }
  }
  // the body's skin shown above the head's neck, by angle (bind)
  const Hn = new Float32Array(SE * 3);
  for (const i of neck) Hn.set([H0[i * 3], H0[i * 3 + 1], H0[i * 3 + 2]], i * 3);
  const hp = bodyProfile(Hn, { y0: 1.4, y1: 1.64 });
  const skin = trunk.filter((j) => Math.round(ID[j]) === BODY_SKIN_ID && B0[j * 3 + 1] > top + 0.003 && Math.hypot(B0[j * 3], B0[j * 3 + 2]) < 0.13);
  const seamY = new Float32Array(32);
  for (const j of skin) {
    const x = B0[j * 3], y = B0[j * 3 + 1], z = B0[j * 3 + 2], ri = hp.near(y, x, z);
    if (ri >= 0 && Math.hypot(x, z) - ri > 0.001) {
      const a = Math.floor(((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * 32) % 32;
      seamY[a] = Math.max(seamY[a], y);
    }
  }
  // posed: the pairs drift apart; the covered skin comes out
  const neckSkin = neck.filter((i) => headOf(i) < 0.5);
  const nearH = nearestOf(H0, neckSkin);
  const pairs = [];
  for (const j of trunk) if (B0[j * 3 + 1] >= 1.44 && B0[j * 3 + 1] <= 1.5 && Math.hypot(B0[j * 3], B0[j * 3 + 2]) < 0.13) {
    const i = nearH(B0[j * 3], B0[j * 3 + 1], B0[j * 3 + 2]);
    if (i >= 0) pairs.push([j, i]);
  }
  const outOf = () => {
    const P = skinnedOf(hm, H0, neck), nearP = nearestOf(P, neck), N = hg.getAttribute('normal'), M = new THREE.Matrix4(), N3 = new THREE.Matrix3();
    const o = new Map();
    for (const j of skin) {
      v3.set(B0[j * 3], B0[j * 3 + 1], B0[j * 3 + 2]);
      bm.applyBoneTransform(j, v3);
      const i = nearP(v3.x, v3.y, v3.z, 0.03);
      if (i < 0) continue;
      let bk = 0;
      for (let k = 1; k < 4; k++) if (hSW.getComponent(i, k) > hSW.getComponent(i, bk)) bk = k;
      const b = hSI.getComponent(i, bk);
      M.multiplyMatrices(hm.skeleton.bones[b].matrixWorld, hm.skeleton.boneInverses[b]);
      const n = new THREE.Vector3().fromBufferAttribute(N, i).applyMatrix3(N3.setFromMatrix4(M)).normalize();
      o.set(j, (v3.x - P[i * 3]) * n.x + (v3.y - P[i * 3 + 1]) * n.y + (v3.z - P[i * 3 + 2]) * n.z);
    }
    return o;
  };
  const rest = outOf();
  let drift = 0, out = 0;
  for (const [name, list] of Object.entries(POSES))
    for (const p of list) {
      pose(f, p);
      if (name === 'strong')
        for (const [j, i] of pairs) {
          const vb = new THREE.Vector3(B0[j * 3], B0[j * 3 + 1], B0[j * 3 + 2]), vh = new THREE.Vector3(H0[i * 3], H0[i * 3 + 1], H0[i * 3 + 2]);
          bm.applyBoneTransform(j, vb);
          hm.applyBoneTransform(i, vh);
          drift = Math.max(drift, Math.hypot(vb.x - vh.x - (B[j * 3] - H[i * 3]), vb.y - vh.y - (B[j * 3 + 1] - H[i * 3 + 1]), vb.z - vh.z - (B[j * 3 + 2] - H[i * 3 + 2])));
        }
      else for (const [j, d] of outOf()) if ((rest.get(j) ?? 1) <= 0.001) out = Math.max(out, d);
    }
  pose(f, [0, 0, 0]);
  const cm = (x) => +(x * 100).toFixed(2);
    // (the bins in front and behind, ±45°; the sides between: the trapezius meets the neck there)
  const fb = (a) => a <= 4 || a >= 28 || (a >= 12 && a <= 20);
  const hi = (want) => +Math.max(0, ...Array.from(seamY).filter((y, a) => fb(a) === want)).toFixed(3);
  return { mis: cm(mis), drift: cm(drift), lip: cm(lip), through: cm(through), seamFB: hi(true), seamSide: hi(false), out: cm(out), baked: bg !== f.A.person[0] };
}

/** The people of the example scenes: who they are (his seed), his build and looks, and so which body is under his head. */
// (WP-PERSON2 made a person every figure's default, and these rows are drawn with theirs. FEAT-291, WP-PERSONFIX: a person's
// ICT identity moved the head's neck (its radius at the foot 4.7-17 cm) and so the bare body's seam: the armoury's knight 1
// drifted 1.15 cm as he nodded (0.79 as placed), knight 3's body skin showed over the head's neck in front and behind to
// 1.536 m, a climber's and Port City's drifted to 1.6 cm. Now the neck below the jaw goes to the default head's (ictHead.js
// ictNeckToDefault) and the foot keeps the head bone's share only as the chin's (seamSkin, head.seamKeep). Placed with
// person false they are the looks this test was tuned on: personRows gives both.)
function scenePeople() {
  const P = [];
  // the armoury (public/examples/scenes/armoury): its men as placed, their builds and their clothes
  const arm = JSON.parse(readFileSync(new URL('../public/examples/scenes/armoury/armoury.scene.json', import.meta.url), 'utf8'));
  let k = 0;
  for (const o of arm.scene.objects) for (const m of o.params?.men ?? []) if (k++ % 2 === 0) P.push({ who: `armoury ${m.archetype ?? 'man'} ${k}`, body: m.body ?? null, looks: { seed: m.name ?? `armoury${k}`, ...(m.looks ?? {}) } });
  // the climbing gym (src/sim/climbGym.js newMember): dressed as climbers, a woman or a man by his own, the average build
  for (const v of [7, 15, 23]) P.push({ who: `climbGym climber ${v}`, body: null, looks: { seed: `climber${v}`, ...dressedAs('climber', v).looks } });
  // Port City's people (render/people.js dressOf: the city's residents, the winter coats, a traveller)
  for (const [kind, v] of [['home', 3], ['winter', 4], ['traveller', 5]]) P.push({ who: `portCity ${kind}`, body: null, looks: { seed: `port${kind}`, ...dressedAs(kind, v).looks } });
  // (more people by seed, a man on the armoury's heavy build and a woman on hers: the seam with any person's head, not only
  // the scenes'; his sex his body's, as the engine gives it: sim/personLooks.js bodySex)
  const heavy = P[0].body;
  for (let s = 0; s < 6; s++) P.push({ who: `person h${s} heavy`, body: heavy, looks: { seed: 'heavy ' + s, sex: 'man' } });
  for (let s = 0; s < 6; s++) P.push({ who: `person w${s} woman`, body: presetBody('woman'), looks: { seed: 'woman ' + s, sex: 'woman' } });
  return P;
}

test('FEAT-307: the seam on every build of the bare body and every person by seed: the foot skinned as the rim, fitted to the body drawn', async () => {
  const rows = [];
  for (const k of BODY_PRESET_KEYS) rows.push([`seaman ${k}`, await figure(S, presetBody(k), { seed: 'seaman ' + k })]);
  for (let s = 0; s < 6; s++) {
    const p = personOf('p' + s);
    rows.push([`person p${s} (${p.sex})`, await figure(S, p.body ? presetBody('woman') : null, { person: true, seed: 'p' + s })]);
  }
  rows.push(['soldier', await figure(O, null, { seed: 'soldier' })], ['soldier woman', await figure(O, presetBody('woman'), { seed: 'soldier w' })]);
  for (const [who, f] of rows) {
    const m = seam(f);
    console.log(`# ${who}: ${JSON.stringify(m)}`);
    assert.ok(m.mis <= 0.2, `${who}: the neck's foot skinned as the body's rim (${m.mis} cm apart at rest)`);
    // (the soldier's neck inside his shemagh, 3 cm and more from it: moving a little in it as he turns his head, 2.5 cm before)
    assert.ok(m.drift <= (/^soldier/.test(who) ? 1 : 0.2), `${who}: the seam held when he nods and turns his head (${m.drift} cm)`);
    assert.ok(m.through <= 0.05, `${who}: the foot inside the body he is drawn with (${m.through} cm through)`);
    assert.ok(m.lip <= 1.2, `${who}: the neck no stand over the body's top (${m.lip} cm past the rim)`);
    assert.ok(!m.seamFB && !m.seamSide, `${who}: no body skin over the head's neck`);
    if (/woman|heavy/.test(who) && !/^soldier$/.test(who)) assert.ok(m.baked, `${who}: fitted to his build's bake`);
  }
  // (gone, they let go of their bakes, WP-FIXPEOPLE: since FEAT-468 every aged step of a build is a bake of its own, and
  // figures kept past sculptLayers.js FLESH_BUDGET made the next test's people draw the average body's meshes)
  for (const [, f] of rows) f.dispose();
});

test('FEAT-307: the bare body under clothes (every outfit: the climbers, the city\'s people, the armoury\'s men): its own neck covered by the head\'s and skinned up the neck', async () => {
  const people = scenePeople();
  assert.ok(people.length >= 8, 'the scenes\' people');
  // (and the scenes' men as placed, person false: the looks it was tuned on)
  const placed = people.filter((p) => /^armoury/.test(p.who)).map((p) => ({ ...p, who: p.who + ' placed', looks: { ...p.looks, person: false } }));
  for (const p of [...people, ...placed, { who: 'bare woman', body: presetBody('woman'), looks: { seed: 'bare w', person: false } }]) {
    const f = await figure(BARE, p.body, p.looks);
    const m = seam(f);
    f.dispose();
    console.log(`# ${p.who}: ${JSON.stringify(m)}`);
    assert.ok(m.mis <= 0.2, `${p.who}: the foot skinned as the body (${m.mis} cm)`);
    assert.ok(m.drift <= 1, `${p.who}: the seam held when he nods and turns (${m.drift} cm)`);
    assert.ok(m.through <= 0.05, `${p.who}: the foot inside the body (${m.through} cm)`);
    // (the body's skin shows above the head's neck only at the sides: the trapezius meeting the neck, 2-5 cm above the
    // shoulders' line; it showed all round, up to 7 cm, behind to 1.54 m)
    assert.ok(m.seamFB <= NECK_FOOT.top + 0.01, `${p.who}: the body's own neck under the head's in front and behind (to ${m.seamFB} m)`);
    assert.ok(m.seamSide < 1.535, `${p.who}: at the sides the trapezius meets the neck no higher than it did (${m.seamSide} m)`);
    assert.ok(m.out <= 1.2, `${p.who}: the covered neck not through the head's in a nod or a turn (${m.out} cm)`);
  }
});

test('FEAT-307: the near rung\'s shared copy is built the same: fitted and skinned to the body he is drawn with', async () => {
  const f = await figure(BARE, presetBody('woman'), { seed: 'near' });
  const spec = f.ictSpec();
  const drawn = f.lod.find(([, k, i]) => k === 'person' && i === 0)[0].geometry;
  assert.equal(spec.bodyPos, drawn.getAttribute('position').array, 'the body drawn (his bake), not his assets\' own');
  assert.ok(spec.bodySkin?.SI && spec.bodySkin.id, 'its skin and ids');
  const R = ictRest(D, spec);
  assert.ok(R.seam > 300 && R.moved > 100, `the neck's foot skinned as the body (${R.seam}) and fitted (${R.moved})`);
  const own = f.ictHead.rest;
  assert.equal(R, own, 'the same rest head as his own copy\'s');
  ictRelease(R);
});
