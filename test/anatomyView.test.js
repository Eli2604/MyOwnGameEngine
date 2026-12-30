// WP-ANATOMY stage 1 (FEAT-439): the anatomy view's index, binary, fit, binding, body fitting, layers and panel
// (src/operator/anatomyFit.js, src/operator/anatomyLayers.js, src/ui/anatomyPanel.js, scripts/fetchAnatomy.mjs).
// test/anatomy.test.js is the body's inside for wounds (sim/anatomy.js); this file is the view's.
// Synthetic parts stand in for BodyParts3D (local-only, not in the repo); the fetched index is checked when it is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import RULES from '../src/files/rules/anatomy.json' with { type: 'json' };
import {
  refusedLicence, parseAnatomyIndex, encodeRung, decodeRung, landmarkOf, landmarksOf, landmarksComplete, rigTargets,
  anatomyFrames, fitAnatomy, mapPoint, frameOf, rigBoneOf, muscleCandidates, blendWeight, trunkBoneAt,
} from '../src/operator/anatomyFit.js';
import { parseElements, pickParts, parseBp3dObj, groupOf, budgets, cutPart, weld, bakeAnatomy, fetchResumable } from '../scripts/fetchAnatomy.mjs';

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const { loadOperatorAssets, OperatorFigure, BI, REST } = await import('../src/operator/rig.js');
const { AnatomyLayers, loadAnatomy, anatomyRest, anatomyModeOf } = await import('../src/operator/anatomyLayers.js');
const { anatomyPanel } = await import('../src/ui/anatomyPanel.js');
const { sexBody, setMuscle } = await import('../src/sim/bodyDesign.js');
const { LIVE } = await import('../src/render/quality.js');

/* ------------------------------------------------------------------ a synthetic source man */

// (his joints as BodyParts3D's are: arms hanging, m, the figure's axes; the right side mirrored)
const SIDE_L = { shoulder: [0.17, 1.33, 0.08], elbow: [0.2, 1.03, 0.07], wrist: [0.25, 0.8, 0.11], handEnd: [0.28, 0.66, 0.19], hip: [0.075, 0.82, 0.08], knee: [0.06, 0.37, 0.075], ankle: [0.07, -0.02, 0.08], toe: [0.14, -0.07, 0.23] };
const mirror = (p) => [-p[0], p[1], p[2]];
const LM = { L: SIDE_L, R: Object.fromEntries(Object.entries(SIDE_L).map(([k, v]) => [k, mirror(v)])), neckBase: [0, 1.38, 0.067], skullBase: [0, 1.47, 0.068], crown: [0, 1.636, 0.075] };

/** A thin tube of points from a to b (r m round it): a part's mesh, closed enough for the fit (8 round, n along). */
function tube(a, b, r = 0.01, n = 6) {
  const pos = [], idx = [];
  const d = a.map((v, i) => b[i] - v), L = Math.hypot(...d), u = d.map((v) => v / L);
  const e1 = Math.abs(u[0]) < 0.9 ? [0, -u[2], u[1]] : [-u[2], 0, u[0]];
  const l1 = Math.hypot(...e1), E1 = e1.map((v) => v / l1);
  const E2 = [u[1] * E1[2] - u[2] * E1[1], u[2] * E1[0] - u[0] * E1[2], u[0] * E1[1] - u[1] * E1[0]];
  for (let i = 0; i <= n; i++) for (let k = 0; k < 8; k++) {
    const t = i / n, th = (k / 8) * Math.PI * 2;
    for (let c = 0; c < 3; c++) pos.push(a[c] + d[c] * t + (E1[c] * Math.cos(th) + E2[c] * Math.sin(th)) * r);
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 8; k++) {
    const p = i * 8 + k, q = i * 8 + ((k + 1) % 8);
    idx.push(p, q, p + 8, q, q + 8, p + 8);
  }
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
}
const near = (a, b, eps = 1e-3) => a.every((v, i) => Math.abs(v - b[i]) < eps);

/** The synthetic parts: each limb's and the trunk's bones, the joints' bones the landmarks are found from, a muscle across the elbow and one on the chest. */
function sourceParts() {
  const P = [];
  const add = (name, kind, a, b, o = {}) => P.push({ id: 'FJ' + (P.length + 1), fma: 'FMA' + P.length, name, kind, licence: 'CC BY 4.0', ...tube(a, b, o.r ?? 0.012), group: o.group ?? null });
  for (const [s, w] of [['L', 'left'], ['R', 'right']]) {
    const J = LM[s];
    add(`${w[0].toUpperCase()}${w.slice(1)} humerus`, 'bone', J.shoulder, J.elbow);
    add(`${w[0].toUpperCase()}${w.slice(1)} radius`, 'bone', J.elbow, J.wrist);
    add(`Distal phalanx of ${w} middle finger`, 'bone', J.handEnd, J.handEnd.map((v, i) => v + [0, -0.02, 0.01][i]), { r: 0.005 });
    add(`${w[0].toUpperCase()}${w.slice(1)} femur`, 'bone', J.hip, J.knee);
    add(`${w[0].toUpperCase()}${w.slice(1)} tibia`, 'bone', J.knee, J.ankle);
    add(`${w[0].toUpperCase()}${w.slice(1)} talus`, 'bone', J.ankle, J.ankle.map((v, i) => v + [0, 0, 0.03][i]));
    add(`Distal phalanx of ${w} second toe`, 'bone', J.toe, J.toe.map((v, i) => v + [0, 0, 0.015][i]), { r: 0.005 });
    // (the biceps: from the humerus' middle over the elbow onto the radius' top)
    const m0 = J.shoulder.map((v, i) => (v + J.elbow[i]) / 2 + [0, 0, 0.03][i]), m1 = J.elbow.map((v, i) => v + (J.wrist[i] - v) * 0.25 + [0, 0, 0.02][i]);
    add(`Long head of ${w} biceps brachii`, 'muscle', m0, m1, { r: 0.02 });
  }
  add('Seventh cervical vertebra', 'bone', LM.neckBase, LM.neckBase.map((v, i) => v + [0, 0.02, 0][i]));
  add('Atlas', 'bone', LM.skullBase, LM.skullBase.map((v, i) => v + [0, 0.01, 0][i]));
  add('Left parietal bone', 'bone', [0.03, 1.55, 0.07], [0.01, LM.crown[1], 0.075]);
  add('Fifth rib', 'bone', [0.0, 1.2, 0.15], [0.12, 1.2, 0.05]);
  add('Sternocostal part of left pectoralis major', 'muscle', [0.02, 1.25, 0.17], [0.14, 1.28, 0.12], { r: 0.015, group: 'chest' });
  return P;
}

/** The synthetic index and rungs, through the bake's own code (scripts/fetchAnatomy.mjs bakeAnatomy). */
function synthetic() {
  const parts = sourceParts();
  const { index, bins } = bakeAnatomy(parts);
  return { parts, index, bins };
}

/* ------------------------------------------------------------------ licences and the index */

test('anatomy view: licences: NC and ND refused, CC BY kept; the rules\' own source is not refused', () => {
  for (const l of ['CC BY-NC 4.0', 'CC BY-NC-SA 4.0', 'CC BY-NC-ND 4.0', 'CC BY-ND 4.0', 'Attribution-NonCommercial 4.0', '']) assert.equal(refusedLicence(l), true, l);
  for (const l of ['CC BY 4.0', 'CC BY-SA 4.0', 'CC0 1.0']) assert.equal(refusedLicence(l), false, l);
  assert.equal(refusedLicence(RULES.source.licence), false);
  assert.equal(RULES.source.licence, 'CC BY 4.0');
  assert.ok(RULES.source.out.startsWith('local-assets/'), 'fetched into the git-ignored folder');
  assert.ok(/^local-assets\/$/m.test(fs.readFileSync(new URL('../.gitignore', import.meta.url), 'utf8')), 'local-assets/ git-ignored');
});

test('anatomy view: the index parsed: its parts\' fields, a refused licence\'s part dropped, no NC part kept', () => {
  const { index } = synthetic();
  const J = JSON.parse(JSON.stringify(index));
  J.parts[0] = { ...J.parts[0], licence: 'CC BY-NC-SA 4.0' };
  J.parts[1] = { ...J.parts[1], licence: 'CC BY-ND 4.0' };
  const I = parseAnatomyIndex(J);
  assert.deepEqual(I.dropped, [index.parts[0].id, index.parts[1].id]);
  assert.equal(I.parts.length, index.parts.length - 2);
  for (const p of I.parts) {
    assert.ok(!refusedLicence(p.licence), p.name);
    assert.ok(['bone', 'muscle'].includes(p.kind) && ['L', 'R', 'C'].includes(p.side) && p.group && p.rungs.close && p.rungs.mid, p.name);
  }
  assert.throws(() => parseAnatomyIndex({ format: 'other' }));
  assert.throws(() => parseAnatomyIndex({ ...J, parts: [{ ...J.parts[3], kind: 'organ' }] }));
});

test('anatomy view: the fetched index (when local-assets/anatomy/ is there): no NC or ND part, every part credited CC BY', (t) => {
  const url = new URL('../local-assets/anatomy/index.json', import.meta.url);
  if (!fs.existsSync(url)) return t.skip('not fetched (node scripts/fetchAnatomy.mjs)');
  const raw = JSON.parse(fs.readFileSync(url, 'utf8'));
  for (const p of raw.parts) assert.ok(!refusedLicence(p.licence ?? raw.licence), `${p.name}: ${p.licence}`);
  assert.equal(raw.licence, 'CC BY 4.0');
  assert.match(raw.credit, /BodyParts3D/);
  const I = parseAnatomyIndex(raw);
  assert.equal(I.dropped.length, 0);
  assert.ok(I.parts.some((p) => p.kind === 'bone') && I.parts.some((p) => p.kind === 'muscle'));
  // (organs left out)
  assert.ok(!I.parts.some((p) => /heart|liver|lung|kidney|brain|stomach|artery|vein/i.test(p.name)));
  assert.deepEqual(landmarksComplete(I.landmarks), []);
});

/* ------------------------------------------------------------------ the bake's pieces */

test('anatomy view: the bake: elements picked by concept (bones; muscles less the head\'s), an OBJ read into m and the figure\'s axes, groups', () => {
  const E = parseElements('concept id\tname\telement file id\nFMA5018\tbone organ\tFJ1\nFMA5018\tbone organ\tFJ2\nFMA5022\tmuscle organ\tFJ3\nFMA5022\tmuscle organ\tFJ4\nFMA9616\tmuscle of head\tFJ4\nFMA9621\tmuscle of upper limb\tFJ3\n');
  const P = pickParts(E);
  assert.deepEqual(P.map((p) => [p.id, p.kind, p.group ?? null]), [['FJ1', 'bone', null], ['FJ2', 'bone', null], ['FJ3', 'muscle', 'arm']]);
  const O = parseBp3dObj('# English name : Left femur\n# Concept ID : FMA24475\nv 100 -50 800\nv 110 -50 800\nv 100 -40 820\nv 0 0 0\nf 1//1 2//2 3//3 4//4\n');
  assert.equal(O.name, 'Left femur');
  assert.equal(O.fma, 'FMA24475');
  assert.ok(near([...O.pos.slice(0, 3)], [0.1, 0.8, 0.05]), 'mm → m; z up → y; y back → −z');
  assert.equal(O.idx.length, 6, 'a quad fanned to two triangles');
  assert.equal(groupOf({ kind: 'bone', name: 'Left femur' }), 'leg');
  assert.equal(groupOf({ kind: 'bone', name: 'Fifth rib' }), 'ribcage');
  assert.equal(groupOf({ kind: 'muscle', name: 'Acromial part of left deltoid', group: null }), 'arm');
  assert.equal(groupOf({ kind: 'muscle', name: 'Left gluteus maximus', group: 'leg' }), 'leg');
});

test('anatomy view: the bake: repeated vertices welded, a part cut to its budget, budgets by surface within the rung\'s min', () => {
  const T = tube([0, 0, 0], [0, 0.4, 0], 0.03, 40);
  // (each triangle's corners its own copies: the source's way)
  const pos = new Float32Array(T.idx.length * 3), idx = new Uint32Array(T.idx.length);
  T.idx.forEach((v, i) => (pos.set(T.pos.subarray(v * 3, v * 3 + 3), i * 3), (idx[i] = i)));
  const W = weld(pos, idx);
  assert.equal(W.pos.length, T.pos.length);
  const C = cutPart({ pos, idx }, 120);
  assert.ok(C.idx.length / 3 <= 140 && C.idx.length / 3 >= 60, `${C.idx.length / 3} triangles`);
  assert.equal(C.nrm.length, C.pos.length);
  const big = { kind: 'muscle', ...tube([0, 0, 0], [0, 0.5, 0], 0.05, 20) }, small = { kind: 'muscle', ...tube([0, 0, 0], [0, 0.05, 0], 0.01, 20) };
  const B = budgets([big, small], { muscle: 100, bone: 0, min: 10 });
  assert.ok(B[0] > B[1] && B[1] >= 10, `${B}`);
});

test('anatomy view: the bake resumes a download from where it stopped (HTTP Range) and keeps a whole one', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anatomy-fetch-'));
  const to = dir + '/f.bin';
  const full = Buffer.from('0123456789abcdef');
  fs.writeFileSync(to, full.subarray(0, 6));
  const calls = [];
  const fetchFn = async (url, o = {}) => {
    calls.push(o.headers?.Range ?? o.method ?? 'GET');
    if (o.method === 'HEAD') return { ok: true, headers: { get: () => String(full.length) } };
    const from = o.headers?.Range ? +/bytes=(\d+)-/.exec(o.headers.Range)[1] : 0;
    const body = full.subarray(from);
    let sent = false;
    return { ok: true, status: from ? 206 : 200, body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { done: false, value: body })) }) } };
  };
  await fetchResumable('http://x/f.bin', to, { log: () => {}, fetchFn });
  assert.deepEqual(fs.readFileSync(to), full);
  assert.deepEqual(calls, ['HEAD', 'bytes=6-']);
  calls.length = 0;
  await fetchResumable('http://x/f.bin', to, { log: () => {}, fetchFn });
  assert.deepEqual(calls, ['HEAD'], 'a whole file kept');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('anatomy view: a rung\'s binary round trip (positions, normals within int8, local indices, ranges)', () => {
  const a = tube([0, 0, 0], [0, 1, 0]), b = tube([1, 0, 0], [1, 1, 0]);
  const nrm = (p) => new Float32Array(p.pos.length).map((_, i) => (i % 3 === 0 ? 1 : 0));
  const E = encodeRung([{ ...a, nrm: nrm(a) }, { ...b, nrm: nrm(b) }]);
  assert.deepEqual(E.ranges[1].v, [a.pos.length / 3, b.pos.length / 3]);
  const D = decodeRung(E.bytes, { layout: E.layout });
  assert.deepEqual([...D.pos.subarray(0, 6)], [...a.pos.subarray(0, 6)]);
  assert.ok(Math.abs(D.nrm[0] - 1) < 1e-6 && D.nrm[1] === 0);
  assert.equal(D.idx[E.ranges[1].t[0] * 3], b.idx[0], 'indices local to their part');
});

/* ------------------------------------------------------------------ joints, maps and binding */

test('anatomy view: the source\'s joints: top, bottom, medial and the highest point', () => {
  const pts = Float32Array.from([0.1, 1, 0, 0.3, 1, 0, 0.2, 0, 0, 0.2, 0.5, 0]);
  assert.ok(near(landmarkOf(pts, { end: 'top', share: 0.5 }), [0.2, 1, 0]));
  assert.ok(near(landmarkOf(pts, { end: 'top', share: 0.5, medial: 0.5 }), [0.1, 1, 0]));
  assert.ok(near(landmarkOf(pts, { end: 'bottom', share: 0.25 }), [0.2, 0, 0]));
  assert.ok(near(landmarkOf(pts, { end: 'max' }), [0.1, 1, 0]));
  const lm = landmarksOf(sourceParts().filter((p) => p.kind === 'bone'));
  assert.deepEqual(landmarksComplete(lm), []);
  assert.ok(Math.abs(lm.L.elbow[1] - LM.L.elbow[1]) < 0.03 && lm.L.shoulder[1] > lm.L.elbow[1]);
});

test('anatomy view: the maps: the source\'s joints land on the rig\'s rest joints (limbs exactly, the trunk\'s hips and shoulders)', () => {
  const rest = anatomyRest();
  const { index } = synthetic();
  const F = anatomyFrames(index.landmarks, rest);
  const J = (n) => REST[n].toArray();
  for (const s of ['L', 'R']) {
    const S = index.landmarks[s];
    assert.ok(near(mapPoint(frameOf(F, 'upperArm' + s), S.shoulder), J('upperArm' + s)));
    assert.ok(near(mapPoint(frameOf(F, 'upperArm' + s), S.elbow), J('foreArm' + s)));
    assert.ok(near(mapPoint(frameOf(F, 'foreArm' + s), S.elbow), J('foreArm' + s)), 'the elbow one place from both bones');
    assert.ok(near(mapPoint(frameOf(F, 'shin' + s), S.ankle), J('foot' + s)));
    assert.ok(near(mapPoint(F.trunk, S.hip), J('thigh' + s), 0.01), 'the hip bone meets the femur');
    assert.ok(near(mapPoint(F.trunk, S.shoulder), J('upperArm' + s), 0.012), 'the shoulder blade meets the humerus');
  }
  assert.ok(Math.abs(mapPoint(F.trunk, index.landmarks.crown)[1] - RULES.trunk.crown) < 1e-3);
  assert.equal(trunkBoneAt(0.9), 'hips');
  assert.equal(trunkBoneAt(1.3), 'chest');
  assert.equal(trunkBoneAt(1.7), 'head');
});

test('anatomy view: binding: a bone whole on one rig bone, by its name and side; a muscle across the elbow on both arm bones', () => {
  const { index, bins } = synthetic();
  const I = parseAnatomyIndex(index);
  const data = Object.fromEntries(Object.entries(I.rungs).map(([n, R]) => [n, decodeRung(bins[n], R)]));
  const F = fitAnatomy(I, 'close', data.close, anatomyRest(), { boneIndex: BI, ref: { rung: 'mid', data: data.mid } });
  const byPart = (M, name) => {
    const k = I.parts.findIndex((p) => p.name === name);
    const out = [];
    for (let v = 0; v < M.part.length; v++) if (M.part[v] === k) out.push(v);
    return out;
  };
  for (const [name, bone] of [['Left humerus', 'upperArmL'], ['Right radius', 'foreArmR'], ['Left femur', 'thighL'], ['Atlas', 'neck'], ['Left parietal bone', 'head'], ['Fifth rib', 'chest'], ['Right talus', 'footR']]) {
    const vs = byPart(F.bone, name);
    assert.ok(vs.length, name);
    for (const v of vs) {
      assert.equal(F.bone.skinIndex[v * 4], BI[bone], `${name} on ${bone}`);
      assert.equal(F.bone.skinWeight[v * 4], 1, `${name} rigid`);
    }
  }
  assert.equal(rigBoneOf({ name: 'Left humerus', side: 'L', centre: LM.L.shoulder }, F.frames), 'upperArmL');
  assert.deepEqual(muscleCandidates('arm', 'R').sort(), ['chest', 'foreArmR', 'handR', 'upperArmR'].sort());
  assert.ok(muscleCandidates('chest', 'L').includes('upperArmL') && !muscleCandidates('chest', 'L').includes('upperArmR'));
  for (const s of ['left', 'right']) {
    const S = s === 'left' ? 'L' : 'R';
    const vs = byPart(F.muscle, `Long head of ${s} biceps brachii`);
    const bones = new Set(), pairs = new Set();
    for (const v of vs) {
      bones.add(F.muscle.skinIndex[v * 4]);
      const w2 = F.muscle.skinWeight[v * 4 + 1];
      assert.ok(Math.abs(F.muscle.skinWeight[v * 4] + w2 - 1) < 1e-6, 'weights sum to 1');
      if (w2 > 0) pairs.add([F.muscle.skinIndex[v * 4], F.muscle.skinIndex[v * 4 + 1]].sort().join());
    }
    assert.ok(bones.has(BI['upperArm' + S]) && bones.has(BI['foreArm' + S]), `the ${s} biceps on its upper arm and forearm`);
    assert.ok(pairs.has([BI['upperArm' + S], BI['foreArm' + S]].sort().join()), 'blended across the elbow');
    for (const b of bones) assert.ok(muscleCandidates('arm', S).map((n) => BI[n]).includes(b), 'only its own side\'s arm');
  }
  assert.equal(blendWeight(0.01, 0.01, 0.03), 0.5);
  assert.equal(blendWeight(0.01, 0.05, 0.03), 0);
});

/* ------------------------------------------------------------------ on a figure */

const A0 = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
/** The synthetic anatomy read through loadAnatomy (a fake fetch serving the bake's files). */
async function loadSynthetic(base) {
  const { index, bins } = synthetic();
  const files = { 'index.json': JSON.stringify(index), ...Object.fromEntries(Object.entries(bins).map(([n, b]) => [n + '.bin', b])) };
  const fetchFn = async (u) => {
    const f = files[u.slice(u.lastIndexOf('/') + 1)];
    if (f == null) return { ok: false };
    return { ok: true, json: async () => JSON.parse(f), arrayBuffer: async () => f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) };
  };
  return loadAnatomy(base, { fetchFn });
}

test('anatomy view: fitted to two bodies: the skeleton grows with a taller man, the muscles stand out on a muscular one', async () => {
  const A = await loadSynthetic('synthetic-a/');
  const fig = new OperatorFigure(A0, { zones: false, loadout: 'unarmed' });
  const L = new AnatomyLayers(fig, A);
  L.set({ skeleton: true, muscles: true });
  L.update(null);
  const bone = L.meshes.close.bone, pos = bone.geometry.attributes.position;
  let top = 0, low = 0;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > pos.getY(top)) top = i;
    if (pos.getY(i) < pos.getY(low)) low = i;
  }
  const world = (i) => {
    fig.group.updateMatrixWorld(true);
    fig.skel.update();
    return bone.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(bone.matrixWorld);
  };
  const avgTop = world(top).y, avgLow = world(low).y;
  assert.ok(Math.abs(avgTop - RULES.trunk.crown) < 0.02, `the crown at the blank person's (${avgTop})`);
  fig.setBody(sexBody('male', { height: 1.12 }));
  const tallTop = world(top).y;
  assert.ok(tallTop > avgTop + 0.1, `taller: ${avgTop} → ${tallTop}`);
  assert.ok(Math.abs(world(low).y - avgLow) < 0.05, 'the feet stay on the ground');
  fig.setBody(sexBody('female'));
  assert.ok(world(top).y < avgTop, 'a woman\'s smaller');
  // (his muscle: the muscles stand out along their normals)
  fig.setBody(setMuscle(sexBody('male'), 1));
  L.update(null);
  assert.ok(L.inflate > 0.005, `${L.inflate}`);
  const M = A.fits.close.muscle, P = L.meshes.close.muscle.geometry.attributes.position;
  assert.ok(Math.abs(P.array[0] - (M.pos[0] + M.nrm[0] * L.inflate)) < 1e-6);
  fig.setBody(setMuscle(sexBody('male'), 0.5));
  L.update(null);
  assert.ok(Math.abs(L.inflate) < 0.003, 'the average\'s none');
  L.dispose();
});

test('anatomy view: the layers: skeleton and muscles shown and hidden, the skin hidden and given back, the x-ray fading and giving back', async () => {
  const A = await loadSynthetic('synthetic-b/');
  const fig = new OperatorFigure(A0, { zones: false, loadout: 'unarmed' });
  const L = new AnatomyLayers(fig, A);
  L.update(null);
  const { bone, muscle } = L.meshes.close;
  assert.equal(bone.visible || muscle.visible, false, 'off at first');
  assert.equal(bone.skeleton, fig.skel, 'skinned to his own rig');
  L.set({ skeleton: true });
  assert.equal(bone.visible, true);
  assert.equal(muscle.visible, false);
  L.set({ muscles: true, skeleton: false });
  assert.equal(bone.visible, false);
  assert.equal(muscle.visible, true);
  assert.equal(L.meshes.mid.muscle.visible, false, 'one rung at a time');
  const own = [...L.ownMeshes()];
  assert.ok(own.length > 0 && !own.some((o) => o.userData.anatomyLayer));
  const masks = own.map((o) => o.layers.mask);
  L.set({ skin: false });
  assert.ok(own.every((o) => o.layers.mask === 0), 'his skin and clothes hidden');
  L.set({ skin: true });
  assert.deepEqual(own.map((o) => o.layers.mask), masks, 'and given back');
  L.set({ xray: 0.5 });
  assert.equal(fig.mat.transparent, true);
  assert.ok(Math.abs(fig.mat.opacity - 0.5) < 1e-6);
  assert.equal(fig.mat.depthWrite, false);
  L.set({ xray: 1 });
  assert.ok(own.every((o) => o.layers.mask === 0), 'hidden at the top');
  L.set({ xray: 0 });
  assert.equal(fig.mat.transparent, false);
  assert.equal(fig.mat.opacity, 1);
  assert.equal(L.faded.size, 0);
  assert.deepEqual(own.map((o) => o.layers.mask), masks);
  // (the rung by the camera's distance)
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 1.3, 2);
  L.update(cam);
  assert.equal(L.rung, 'close');
  cam.position.set(0, 1.3, RULES.rungs.close.within + 2);
  L.update(cam);
  assert.equal(L.rung, 'mid');
  cam.position.set(0, 1.3, RULES.rungs.mid.within + 5);
  L.update(cam);
  assert.equal(L.rung, null);
  assert.equal(L.meshes.mid.muscle.visible || L.meshes.close.muscle.visible, false);
  L.dispose();
});

test('anatomy view: human.html\'s group and link: &anatomy=both lays both on every figure with the x-ray; the boxes toggle them', async () => {
  assert.deepEqual(anatomyModeOf('both'), { skin: true, muscles: true, skeleton: true, xray: RULES.view.xray });
  assert.equal(anatomyModeOf('skeleton').muscles, false);
  assert.equal(anatomyModeOf('nope'), null);
  const figs = [0, 1].map(() => new OperatorFigure(A0, { zones: false, loadout: 'unarmed' }));
  const lab = { figs };
  const sss = LIVE.figureLadder?.sss;
  const P = anatomyPanel(lab, { qs: new URLSearchParams('anatomy=both&xray=0.6'), load: () => loadSynthetic('synthetic-c/') });
  await P.ready;
  assert.equal(P.viewDist, RULES.view.dist);
  assert.deepEqual(P.state(), { skin: true, muscles: true, skeleton: true, xray: 0.6, loaded: true, failed: null });
  P.update(null);
  assert.equal(P.stats().length, 2);
  for (const s of P.stats()) assert.ok(s.triangles > 0 && s.rung === 'close');
  assert.equal(LIVE.figureLadder.sss, 0, 'the SSS off while the x-ray fades');
  const box = P.el.querySelector('[data-id="anatomySkeleton"]');
  box.checked = false;
  box.dispatch('change');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(P.state().skeleton, false);
  await P.set({ xray: 0 });
  assert.equal(LIVE.figureLadder.sss, sss, 'and back');
  // (not fetched: said so, nothing laid on)
  const Q = anatomyPanel({ figs }, { qs: new URLSearchParams('anatomy=skeleton'), load: () => Promise.reject(new Error('not fetched')) });
  await Q.ready;
  assert.match(Q.state().failed, /not fetched/);
});
