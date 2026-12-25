import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { parseIctHead, setIctHead, headToFigure, ICT_LANDMARKS } from '../src/operator/ictHead.js';
import { MhOnFigure } from '../src/operator/mhBrowsLashes.js';
import { fitMh, readObj } from '../tools/authoring/mhBrowsLashes.mjs';
import { HEAD_PRESET_IDS, headPreset } from '../src/objects/headPreset.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { studioPlans } from '../src/editor/assistantStudio.js';

// FEAT-268 (1): MakeHuman's CC0 eyebrows and eyelashes fitted to the ICT head, beside its own (faces.html brows=mh,
// lashes=mh); (3): the woman's head preset brings the woman's body.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const MH = new URL('mh/', DIR);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const buf = BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength);
const FIT = JSON.parse(readFileSync(new URL('fit.json', MH), 'utf8'));
const FITTED = JSON.parse(readFileSync(new URL('fitted.json', MH), 'utf8'));

test('the MakeHuman files are in the library with their CC0 licence; fitted.json is what the tool makes of fit.json', () => {
  assert.match(readFileSync(new URL('LICENSE.txt', MH), 'utf8'), /CC0 1\.0/);
  for (const s of ['brows', 'lashes']) {
    for (const f of [FIT[s].obj, FIT[s].texture]) assert.ok(existsSync(new URL(f, MH)), f);
    assert.match(readFileSync(new URL(FIT[s].obj, MH), 'utf8'), /released as\s*#?\s*CC0/);
  }
  const bare = parseIctHead(META, buf, { lashes: false });
  const objs = Object.fromEntries(['brows', 'lashes'].map((s) => [s, readObj(readFileSync(new URL(FIT[s].obj, MH), 'utf8'))]));
  const sets = fitMh(bare, FIT, objs);
  for (const s of ['brows', 'lashes']) {
    assert.deepEqual(sets[s].anchor, FITTED.sets[s].anchor, s + ' anchors');
    assert.deepEqual(sets[s].off, FITTED.sets[s].off, s + ' offsets');
    assert.equal(FITTED.sets[s].texture, FIT[s].texture);
  }
});

test('fitted where they belong: the brows on the skin over the eyes, the lashes on the lids, each side on its own', () => {
  const D = parseIctHead(META, buf, { lashes: false });
  const P = D.pos, face = D.parts.find((p) => p.name === 'face');
  const B = FITTED.sets.brows, L = FITTED.sets.lashes;
  for (const S of [B, L]) for (const a of S.anchor) assert.ok(a >= face.s && a < face.s + face.c, 'anchored on the skin');
  const at = (S, i, k) => P[S.anchor[i] * 3 + k] + S.off[i * 3 + k];
  let maxOff = 0, ys = [];
  for (let i = 0; i < B.n; i++) (maxOff = Math.max(maxOff, Math.hypot(B.off[i * 3], B.off[i * 3 + 1], B.off[i * 3 + 2]))), ys.push(at(B, i, 1));
  assert.ok(maxOff < 0.004, `the brows within 4 mm of their skin vertices (${maxOff.toFixed(4)})`);
  const yMid = ys.reduce((s, v) => s + v, 0) / ys.length, yBrow = (P[ICT_LANDMARKS.browL * 3 + 1] + P[ICT_LANDMARKS.browR * 3 + 1]) / 2;
  assert.ok(Math.abs(yMid - yBrow) < 0.006, `the brows' height ${yMid.toFixed(4)} by the landmarks' ${yBrow.toFixed(4)}`);
  for (let i = 0; i < L.n; i++) {
    const x = at(L, i, 0), y = at(L, i, 1);
    assert.equal(Math.sign(x), Math.sign(P[L.anchor[i] * 3]), 'a lash on its own eye\'s lid');
    assert.ok(Math.hypot(Math.abs(x) - FIT.eye[0], y - FIT.eye[1]) < 0.03, 'round the eye');
  }
});

test('lashes \'off\': neither the cards nor the source\'s strips drawn', () => {
  const D = parseIctHead(META, buf, { lashes: 'off' });
  assert.ok(!D.lashCards);
  const strips = D.parts.filter((p) => p.name === 'lashL' || p.name === 'lashR');
  for (let t = 0; t < D.idx.length; t += 3) assert.ok(!strips.some((p) => D.idx[t] >= p.s && D.idx[t] < p.s + p.c && D.idx[t + 1] >= p.s && D.idx[t + 1] < p.s + p.c), 'no strip triangle');
  assert.ok(parseIctHead(META, buf).lashCards > 0, 'the default: the cards');
});

test('on a head: each vertex its anchor\'s place plus its offset; a blink takes the upper lashes down with the lid', () => {
  const D = setIctHead(parseIctHead(META, buf, { lashes: 'off' }));
  const pos = headToFigure(D.pos, D.n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(D.n * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(D.n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
  const bone = new THREE.Bone(), parent = new THREE.Group();
  const head = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
  parent.add(bone, head);
  head.bind(new THREE.Skeleton([bone]));
  const fig = { ictMesh: head, ictOn: true };
  const sets = Object.fromEntries(Object.entries(FITTED.sets).map(([k, S]) => [k, { ...S, map: null }]));
  const M = new MhOnFigure(fig, sets, { brows: true, lashes: true });
  M.update();
  const lash = M.sets.find((o) => o.key === 'lashes').mesh;
  assert.equal(lash.parent, parent);
  assert.ok(lash.visible);
  const L = FITTED.sets.lashes, a = lash.geometry.getAttribute('position').array;
  // (the upper lid's: anchored above the eye's middle)
  const top = L.anchor.map((x, i) => i).filter((i) => D.pos[L.anchor[i] * 3 + 1] > FIT.eye[1] + 0.003);
  assert.ok(top.length > 10, 'upper lashes');
  const y0 = top.map((i) => a[i * 3 + 1]);
  // (at rest: where the fit put it, the head-local place turned into the figure's frame)
  const want = headToFigure(Float32Array.from({ length: L.n * 3 }, (_, j) => D.pos[L.anchor[(j / 3) | 0] * 3 + (j % 3)] + L.off[j]), L.n);
  for (let j = 0; j < L.n * 3; j++) assert.ok(Math.abs(a[j] - want[j]) < 2e-4, `lash vertex ${(j / 3) | 0}: ${a[j]} vs ${want[j]}`);
  // (the lids shut: the blink shapes' deltas on the head, as IctHead.mix lays them)
  const P = g.getAttribute('position');
  for (const name of ['eyeBlink_L', 'eyeBlink_R']) {
    const e = D.exprs[D.byName[name]];
    const d = headToFigure(e.d, e.idx.length), o = headToFigure(new Float32Array(e.idx.length * 3), e.idx.length);
    for (let j = 0; j < e.idx.length; j++) for (let k = 0; k < 3; k++) P.array[e.idx[j] * 3 + k] += d[j * 3 + k] - o[j * 3 + k];
  }
  P.needsUpdate = true;
  M.update();
  const fell = top.filter((i, j) => a[i * 3 + 1] < y0[j] - 0.002).length;
  assert.ok(fell > top.length * 0.6, `the upper lashes down with the lids (${fell} of ${top.length})`);
  fig.ictOn = false;
  M.update();
  assert.ok(!lash.visible, 'hidden with the ICT head');
  M.dispose();
});

test('the woman\'s head preset brings the woman\'s body; the others none; the assistant gives it with the head', async () => {
  assert.equal(headPreset('female').body, 'woman');
  for (const id of HEAD_PRESET_IDS) if (!id.endsWith('/female')) assert.equal(headPreset(id).body, null, id);
  const T = { lib: [normalizeAgent({ name: 'Ines', kind: 'human' })] };
  const r = await studioPlans.setAgentLooks.call({ ed: {} }, { name: 'Ines', looks: { face: { head: 'female' } } }, T);
  assert.match(r.summary, /body \(woman, with the head\)/);
  assert.equal(T.lib[0].body.preset, 'woman');
  assert.ok(T.lib[0].body.layers, 'her build too (its fat and muscle)');
  assert.equal(T.lib[0].looks.face.head, 'anatomy/heads/female');
  // (chosen again: her body as she has it now, not set again)
  const r2 = await studioPlans.setAgentLooks.call({ ed: {} }, { name: 'Ines', looks: { face: { head: 'female', chin: 0.2 } } }, T);
  assert.doesNotMatch(r2.summary, /body/);
});
