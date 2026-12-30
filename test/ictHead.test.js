import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FC, FACE_VERT } from '../src/operator/faceRig.js';
import { SC } from '../src/operator/sculpt.js';
import { SLIDER_SHAPE_KEYS } from '../src/sim/headShape.js';
import { BI } from '../src/operator/rig.js';
import { faceView } from '../src/operator/faceAnim.js';
import {
  parseIctHead, setIctHead, ictCoeffs, ictShape, ictWeights, ictWeightsFromArkit, arkitToIct, IctHead, ictCarries, headToFigure,
  bodyProfile, skinEndOf, ICT_SLIDERS, NECK_FOOT, JAW_K,
} from '../src/operator/ictHead.js';

// AAA-1 step A5 (WP-HEAD): the ICT-FaceKit head (MIT) in place of the sculpted head at the close rung: the files, the fit to
// the rig's head, the face's controls moving its shapes, the sliders through its identity, the neck met by the body.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const L = D.landmarks;
const at = (P, i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
const part = (name) => D.parts.find((p) => p.name === name);

test('the files: the ICT model kept with its MIT licence, its source pinned; the head, its 55 shapes and 32 identity modes in under 6.5 MB', () => {
  const lic = readFileSync(new URL('LICENSE.txt', DIR), 'utf8');
  assert.match(lic, /MIT License/);
  assert.match(lic, /USC Institute for Creative Technologies/);
  assert.match(lic, /github\.com\/USC-ICT\/ICT-FaceKit/);
  assert.equal(META.source.licence, 'MIT');
  assert.match(META.source.commit, /^[0-9a-f]{40}$/);
  const entry = JSON.parse(readFileSync(new URL('entry.json', DIR), 'utf8'));
  assert.equal(entry.id, 'anatomy/heads/ict-face');
  assert.ok(entry.files.some((f) => f.name === 'head.bin') && entry.files.some((f) => f.name === 'LICENSE.txt'));
  const index = JSON.parse(readFileSync(new URL('../public/library/objects/index.json', import.meta.url), 'utf8'));
  assert.ok(index.items.some((it) => it.id === 'anatomy/heads/ict-face'), 'in the library');
  assert.equal(META.n, 25959);
  assert.ok(D.n > META.n && D.lashCards === D.n - META.n, 'the lash cards grown on it (FEAT-254)');
  assert.equal(D.exprs.length, 55);
  assert.equal(D.identity.K, 32);
  assert.ok(BIN.byteLength < 6.5e6, `${(BIN.byteLength / 1e6).toFixed(2)} MB`);
  for (const n of ['jawOpen', 'eyeBlink_L', 'eyeBlink_R', 'mouthSmile_L', 'browInnerUp_R', 'mouthFunnel', 'mouthPress_L', 'mouthRollUpper', 'noseSneer_L']) assert.ok(D.byName[n] !== undefined, n);
  for (const t of D.idx) assert.ok(t < D.n);
});

test('the fit to the rig\'s head: the eyeballs\' middles on FC.E, the mouth\'s line on FC.MY, a head of an adult\'s size', () => {
  const P = D.pos;
  for (const [name, sx] of [['eyeL', 1], ['eyeR', -1]]) {
    const p = part(name);
    let c = [0, 0, 0];
    // (the sclera: its first 770 vertices; the middle of its box)
    const mn = [9, 9, 9], mx = [-9, -9, -9];
    for (let i = p.s; i < p.s + 770; i++) for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], P[i * 3 + k])), (mx[k] = Math.max(mx[k], P[i * 3 + k]));
    c = mn.map((v, k) => (v + mx[k]) / 2);
    assert.ok(Math.abs(c[0] - sx * FC.E[0]) < 0.0015, `${name} x ${c[0]}`);
    assert.ok(Math.abs(c[1] - FC.E[1]) < 0.0015, `${name} y ${c[1]}`);
  }
  const lips = (P[L.lipTop * 3 + 1] + P[L.lipBottom * 3 + 1]) / 2;
  assert.ok(Math.abs(lips - FC.MY) < 0.001, `the mouth's line at ${lips.toFixed(4)} (FC.MY ${FC.MY})`);
  const H = ictShape(D, ictCoeffs(D));
  const chin = at(H, L.chin), nose = at(H, L.noseTip);
  assert.ok(chin[1] < -0.085 && chin[1] > -0.11, `the chin at ${chin[1].toFixed(3)}`);
  assert.ok(nose[2] > 0.11 && nose[2] < 0.145, `the nose's tip forward ${nose[2].toFixed(3)}`);
  let top = -1;
  for (let i = 0; i < skinEndOf(D); i++) top = Math.max(top, H[i * 3 + 1]);
  assert.ok(top > 0.11 && top < 0.14, `the crown at ${top.toFixed(3)}`);
  // the default man's look: within the scans' own spread, and fitted
  for (const c of D.look.c) assert.ok(Math.abs(c) <= 2.5);
  assert.ok(D.look.fit > 0.7, `the look explained ${D.look.fit}`);
});

test('the face\'s controls drive the ICT shapes: jaw, lids, brows, corners, lips, squint, the gaze, funnel, press and rolls', () => {
  const w = (o) => ictWeights({ A: o.A ?? [0, 0, 0, 0], B: o.B ?? [0, 0, 0, 0], G: o.G ?? [0, 0, 0, 0], T: o.T ?? [0, 0, 0, 0], R: o.R ?? [0, 0, 0, 0] }, D);
  const W = (o, n) => w(o)[D.byName[n]];
  assert.ok(w({}).every((v) => v === 0), 'at rest: none');
  assert.equal(W({ A: [1, 0, 0, 0] }, 'jawOpen'), JAW_K);
  assert.equal(W({ A: [0, 1, 0, 0] }, 'eyeBlink_L'), 1);
  assert.equal(W({ A: [0, 1, 0, 0] }, 'eyeBlink_R'), 0, 'his left lid only');
  assert.equal(W({ A: [0, 0, -0.3, 0] }, 'eyeWide_R'), 1);
  assert.equal(W({ A: [0, 0, 0, -1] }, 'mouthPucker'), 1);
  assert.ok(W({ A: [0, 0, 0, 1] }, 'mouthStretch_L') > 0.5);
  assert.equal(W({ B: [1, 0, 0, 0] }, 'browInnerUp_R'), 1);
  assert.equal(W({ B: [-1, 0, 0, 0] }, 'browDown_L'), 1);
  assert.equal(W({ B: [0, 1, 0, 0] }, 'browOuterUp_L'), 1);
  assert.equal(W({ B: [0, 0, 1, 0] }, 'mouthSmile_L'), 1);
  assert.equal(W({ B: [0, 0, -1, 0] }, 'mouthFrown_R'), 1);
  assert.equal(W({ B: [0, 0, 0, 1] }, 'mouthUpperUp_L'), 1);
  assert.ok(W({ B: [0, 0, 0, 1] }, 'noseSneer_L') > 0.5, 'disgust wrinkles the nose');
  assert.equal(W({ G: [0, 0, 1, 0] }, 'eyeSquint_R'), 1);
  assert.ok(W({ G: [0.3, 0, 0, 0] }, 'eyeLookOut_L') > 0.4 && W({ G: [0.3, 0, 0, 0] }, 'eyeLookIn_R') > 0.4, 'looking to his left');
  assert.ok(W({ G: [0, -0.2, 0, 0] }, 'eyeLookDown_R') > 0.4);
  assert.equal(W({ T: [0, 0, 1, 0] }, 'mouthFunnel'), 1);
  assert.equal(W({ T: [0, 0, 0, 1] }, 'mouthPress_L'), 1);
  assert.equal(W({ R: [1, 0, 0, 0] }, 'mouthRollUpper'), 1);
  assert.equal(W({ R: [0, 1, 0, 0] }, 'mouthRollLower'), 1);
  // a captured face (ARKit names) onto the shapes directly (arkitToIct: qwen2.5-coder:7b's, WP-HEAD)
  assert.deepEqual(arkitToIct('eyeBlinkLeft'), ['eyeBlink_L']);
  assert.deepEqual(arkitToIct('mouthLeft'), ['mouthLeft']);
  assert.deepEqual(arkitToIct('browInnerUp'), ['browInnerUp_L', 'browInnerUp_R']);
  assert.deepEqual(arkitToIct('tongueOut'), []);
  const cap = ictWeightsFromArkit({ jawOpen: 0.4, mouthSmileRight: 0.7, browInnerUp: 0.5 }, D);
  assert.ok(Math.abs(cap[D.byName.jawOpen] - 0.4) < 1e-6);
  assert.ok(Math.abs(cap[D.byName.mouthSmile_R] - 0.7) < 1e-6);
  assert.ok(Math.abs(cap[D.byName.browInnerUp_L] - 0.5) < 1e-6);
});

test('the shapes on the mesh: the jaw drops the chin, a lid shuts, a smile lifts the corners; at rest again exactly; the cost of a mix', () => {
  const H = new IctHead(D, { BI });
  const P = H.geometry.getAttribute('position').array, P0 = P.slice();
  const pose = (A = [0, 0, 0, 0], B = [0, 0, 0, 0]) => H.pose({ A, B, G: [0, 0, 0, 0], T: [0, 0, 0, 0], R: [0, 0, 0, 0] });
  assert.equal(pose(), false, 'nothing to do at rest');
  assert.equal(pose([1, 0, 0, 0]), true);
  assert.ok(P0[L.chin * 3 + 1] - P[L.chin * 3 + 1] > 0.01, `the chin down ${((P0[L.chin * 3 + 1] - P[L.chin * 3 + 1]) * 1000).toFixed(1)} mm`);
  assert.ok(Math.abs(P[L.noseTip * 3 + 1] - P0[L.noseTip * 3 + 1]) < 0.001, 'the nose stays');
  // the left lid: its edge (the vertex eyeBlink_L moves most) comes down over the eye, the right one stays
  const B = D.exprs[D.byName.eyeBlink_L];
  let lid = -1, most = 0;
  for (let j = 0; j < B.idx.length; j++) if (Math.abs(B.d[j * 3 + 1]) > most) (most = Math.abs(B.d[j * 3 + 1])), (lid = B.idx[j]);
  pose([0, 1, 0, 0]);
  assert.ok(D.pos[lid * 3] > 0 && D.pos[lid * 3 + 1] > FC.E[1], 'an upper lid, his left');
  assert.ok(P0[lid * 3 + 1] - P[lid * 3 + 1] > 0.006, `the left lid comes down ${((P0[lid * 3 + 1] - P[lid * 3 + 1]) * 1000).toFixed(1)} mm`);
  pose([0, 0, 0, 0], [0, 0, 1, 0]);
  assert.ok(P[L.cornerL * 3 + 1] - P0[L.cornerL * 3 + 1] > 0.003 && P[L.cornerR * 3 + 1] - P0[L.cornerR * 3 + 1] > 0.003, 'the corners up');
  pose();
  for (let i = 0; i < P.length; i++) assert.equal(P[i], P0[i]);
  // the cost: a talking face (the jaw, the lips) a frame
  const t0 = performance.now();
  for (let k = 0; k < 200; k++) pose([0.3 + 0.3 * Math.sin(k), 0.1, 0.1, 0.2 * Math.cos(k)], [0.1, 0, 0.3 * Math.sin(k * 0.7), 0.2]);
  const ms = (performance.now() - t0) / 200;
  console.log(`# an ICT face mixed: ${ms.toFixed(3)} ms a frame (jaw, lids, mouth, brows moving; ${D.n} vertices)`);
  assert.ok(ms < 4, `${ms} ms`);
});

test('the sliders through the identity: carried ones move the head (the chin, the face\'s width), the rest its shape modes (WP-HEADID); a woman\'s head', () => {
  const carried = Object.keys(ICT_SLIDERS).filter((k) => ictCarries(D, k));
  assert.ok(carried.includes('chin') && carried.includes('faceWidth'), carried.join(','));
  // (the identity's: a fit of 0.35 or more; the nose's width, bridge and tip and the cheekbones: headShape.json sliders, test/headId.test.js)
  for (const k of carried) assert.ok(D.sliders[k].fit >= 0.35 || SLIDER_SHAPE_KEYS.includes(k), k);
  const H0 = ictShape(D, ictCoeffs(D));
  const Hc = ictShape(D, ictCoeffs(D, { chin: 1 }));
  assert.ok(Hc[L.chin * 3 + 2] - H0[L.chin * 3 + 2] > 0.001, 'the chin forward');
  const Hw = ictShape(D, ictCoeffs(D, { faceWidth: 1 })), Hn = ictShape(D, ictCoeffs(D, { faceWidth: -1 }));
  const wide = (H) => H[L.jawL * 3] - H[L.jawR * 3];
  assert.ok(wide(Hw) - wide(Hn) > 0.004, `the face wider (${((wide(Hw) - wide(Hn)) * 1000).toFixed(1)} mm)`);
  // the woman's head: her sliders' deltas (sim/faceSculpt.js FEM) through the identity too
  const Hf = ictShape(D, ictCoeffs(D, null, { woman: true }));
  assert.ok(H0[L.chin * 3 + 2] - Hf[L.chin * 3 + 2] > 0.0005 || wide(H0) - wide(Hf) > 0.001, 'a smaller jaw or chin');
  // on the mesh: the same face no rebuild, a new one rebuilt
  const I = new IctHead(D, { BI });
  const before = I.geometry.getAttribute('position').array.slice();
  I.setFace(null);
  assert.deepEqual(I.geometry.getAttribute('position').array, before);
  I.setFace({ chin: 1 });
  assert.notDeepEqual(I.geometry.getAttribute('position').array, before);
});

test('the neck meets the body with no gap: its foot inside the body\'s shoulders, the neck out of the body\'s top; skinned head, neck, chest', async () => {
  const body = SC.polygonize('personBare', null, 0.006);
  // (his trunk: not his arms, sculpt.js labels 3 and 4; rig.js passes the trunk's by aG.x 0)
  const keep = (i) => body.lb[i] !== 3 && body.lb[i] !== 4;
  const prof = bodyProfile(body.pos, { keep });
  const H = new IctHead(D, { BI, bodyPos: body.pos, bodyKeep: keep });
  const P = H.geometry.getAttribute('position').array, skin = skinEndOf(D);
  assert.ok(H.moved > 0, 'the neck\'s foot fitted');
  // the skin's open edges below the jaw: the neck's foot (an edge in one triangle only)
  const E = new Map();
  const idx = D.idx;
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)];
      if (a >= skin || b >= skin) continue;
      const key = a < b ? a * 65536 + b : b * 65536 + a;
      E.set(key, (E.get(key) ?? 0) + 1);
    }
  const foot = new Set();
  for (const [key, c] of E) if (c === 1) for (const v of [Math.floor(key / 65536), key % 65536]) if (P[v * 3 + 1] < NECK_FOOT.full) foot.add(v);
  assert.ok(foot.size > 20, `the neck's foot: ${foot.size} vertices`);
  let outside = 0;
  for (const v of foot) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], rb = prof.at(y, x, z);
    if (rb >= 0 && Math.hypot(x, z) > rb - 0.001) outside++;
  }
  assert.equal(outside, 0, 'every vertex of the neck\'s foot inside the body');
  // where the body's top closes (1.48 m and up), the neck is outside it: the two surfaces cross, closed all round
  let ring = 0, out = 0;
  for (let i = 0; i < skin; i++) {
    const y = P[i * 3 + 1];
    if (y < 1.485 || y > 1.495) continue;
    ring++;
    const rb = prof.at(y, P[i * 3], P[i * 3 + 2]);
    if (rb < 0 || Math.hypot(P[i * 3], P[i * 3 + 2]) > rb) out++;
  }
  assert.ok(ring > 20 && out === ring, `the neck out of the body's top: ${out} of ${ring}`);
  // the skin weights: the head's bone at the eyes, the chest's at the foot, each vertex's sum 1
  const SI = H.geometry.getAttribute('skinIndex').array, SW = H.geometry.getAttribute('skinWeight').array;
  const eye = 21451 - 0; // (the left eyeball's first vertex in the source: the same index here)
  assert.equal(SI[eye * 4], BI.head);
  assert.equal(SW[eye * 4], 1);
  let chest = 0;
  for (const v of foot) if (SI[v * 4] === BI.chest || SI[v * 4 + 1] === BI.chest) chest++;
  assert.ok(chest > foot.size / 2, 'the foot with the chest');
  for (let i = 0; i < D.n; i += 97) assert.ok(Math.abs(SW[i * 4] + SW[i * 4 + 1] + SW[i * 4 + 2] + SW[i * 4 + 3] - 1) < 1e-5);
  // the neck turned from the head's frame (sculpt.js P.H, turned 0.42 rad) to the body's down its length: its foot square
  // to the body (as wide to his left as to his right)
  const F = headToFigure(D.pos, D.n);
  let l = 0, r = 0;
  for (let i = 0; i < skin; i++) if (F[i * 3 + 1] < 1.43) (l = Math.max(l, F[i * 3])), (r = Math.min(r, F[i * 3]));
  assert.ok(Math.abs(l + r) < 0.01, `the foot's sides ${l.toFixed(3)} / ${r.toFixed(3)}`);
});

test('on a figure: setHeadModel(\'ict\') at the close rung, its far rung off it (the old sculpted head never drawn), its material his program\'s sibling, his sliders on its own copy', async () => {
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  const fig = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  fig.setLooks({ skin: 'tan', face: { chin: 0.5, eyeSize: 0.4, noseWidth: 0.3 } });
  const H = await fig.setHeadModel('ict');
  assert.ok(H && fig.ictMesh?.isSkinnedMesh, 'his ICT head');
  assert.equal(fig.ictMesh.parent.name, 'person');
  const faceMesh = fig.lod.find(([, k, i]) => k === 'person' && i === 2)[0];
  faceView.on = false;
  fig.update(1 / 60);
  assert.equal(fig.faceLevel, 2);
  assert.ok(fig.ictMesh.visible && !faceMesh.visible, 'close: the ICT head, the sculpted one hidden');
  fig.say('Good evening to you, Captain.', 2);
  let moved = false;
  for (let i = 0; i < 30; i++) (fig.update(1 / 60), (moved ||= H.weights[D.byName.jawOpen] > 0.05));
  assert.ok(moved, 'his speech opens its jaw');
  // (WP-NOSCULPTHEAD: his low meshes' rung: the ICT head's far rung, not the old sculpted head)
  const { loadIctFar } = await import('../src/operator/ictFar.js');
  await loadIctFar();
  fig.detail = false;
  fig.update(1 / 60);
  assert.ok(fig.ictMesh.visible && fig.ictMesh.geometry.userData.ictFar && !faceMesh.visible, 'off the close rung: its far rung');
  fig.detail = true;
  fig.update(1 / 60);
  assert.ok(fig.ictMesh.visible && fig.ictMesh.geometry === H.geometry, 'back: his own');
  // its material: his program (the same key and patch), his uniforms (his pose too: the vertex shader leaves the sculpt's
  // face fields out on the ICT head, aG.x 3.25, so the fragment's wrinkles follow his face: FEAT-287) and its own sliders
  const M = fig.ictMat, U = M.userData.U, B = fig.mat.userData.U;
  assert.equal(M.customProgramCacheKey(), fig.mat.customProgramCacheKey(), 'no program to compile');
  assert.equal(U.skin, B.skin, 'his skin');
  assert.equal(U.uFG, B.uFG, 'his gaze turns its eyeballs');
  assert.equal(U.uFA, B.uFA, 'his pose shared');
  assert.ok(FACE_VERT.includes('fIct=aG.x>3.1') && FACE_VERT.includes('if(fid<3&&fIct)w=0.') && FACE_VERT.includes('float a=fIct?0.:'), 'the sculpt\'s fields and jaw off the ICT head');
  assert.equal(fig.ictMesh.geometry.getAttribute('aG').array[0], 3.25);
  const X = M.userData.uFX.value, X0 = fig.mat.userData.garment.uFX.value;
  assert.equal(X[ICT_SLIDERS.chin], 0, 'the chin by the identity');
  assert.ok(X0[ICT_SLIDERS.chin] > 0);
  assert.equal(X[8], X0[8], 'the eyes\' size by the shader, as before');
  assert.equal(ictCarries(D, 'noseWidth') ? X[ICT_SLIDERS.noseWidth] : X[ICT_SLIDERS.noseWidth] - X0[ICT_SLIDERS.noseWidth], 0);
  // an old save's or link's sculpted head (WP-NOSCULPTHEAD): the ICT head all the same
  await fig.setHeadModel('sculpted');
  assert.equal(fig.headModelNow(), 'ict');
  fig.update(1 / 60);
  assert.ok(fig.ictMesh?.visible && !faceMesh.visible);
});
