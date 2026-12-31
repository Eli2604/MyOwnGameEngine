import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { BI } from '../src/operator/rig.js';
import { SC } from '../src/operator/sculpt.js';
import { faceView } from '../src/operator/faceAnim.js';
import { people, RUNG } from '../src/render/people.js';
import {
  parseIctHead, setIctHead, ictShape, ictCoeffs, headToFigure, neckTurn, jawLine, ictSkin, ictRest, ictRelease, ictRests, ictIndexWithout,
  HEAD, ICT_NEAR_OUT,
} from '../src/operator/ictHead.js';

// FEAT-248, FEAT-254 (WP-HEADP): the ICT head every figure's default (WP-NOSCULPTHEAD: his only head, its far rung the
// fallback), its chin whole with the head (turned and skinned with it, not sheared by the neck's twist), a shared still copy
// at the near rung.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const L = D.landmarks;

test('the head\'s use and fit are human.rig.json\'s tuning (group head); no model to choose (WP-NOSCULPTHEAD)', () => {
  const rig = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human;
  for (const k of ['jawFront', 'jawBack', 'jawZ0', 'jawZ1', 'twist', 'skinFade', 'ownKeep', 'nearCopy']) assert.ok(rig.tuning['head.' + k], k);
  assert.equal(rig.tuning['head.model'], undefined, 'the old sculpted head\'s switch gone');
  assert.equal(HEAD.model, undefined);
  assert.equal(HEAD.jawFront, rig.tuning['head.jawFront'].value);
});

test('the chin and the jaw turn and move with the head: whole above the jaw line, the twist and the neck\'s skin below it', () => {
  const H = ictShape(D, ictCoeffs(D));
  for (const k of ['chin', 'jawL', 'jawR', 'lipBottom', 'cornerL', 'cornerR']) {
    const i = L[k];
    assert.ok(H[i * 3 + 1] > jawLine(H[i * 3 + 2]) - 0.004, `${k} above the jaw line`);
    assert.ok(neckTurn(H[i * 3 + 1], H[i * 3 + 2]) > 0.995, `${k} turned with the head: ${neckTurn(H[i * 3 + 1], H[i * 3 + 2]).toFixed(3)}`);
  }
  // (the old flat line turned the chin only 0.68 of the head's 0.42 rad, his left jaw 0.94 and his right 1: a sheared chin)
  assert.ok(Math.abs(neckTurn(H[L.jawL * 3 + 1], H[L.jawL * 3 + 2]) - neckTurn(H[L.jawR * 3 + 1], H[L.jawR * 3 + 2])) < 0.005, 'the jaw\'s sides alike');
  const P = headToFigure(H, D.n);
  const { SI, SW } = ictSkin(P, D.n, BI, H);
  for (const k of ['chin', 'jawL', 'jawR']) {
    const i = L[k];
    assert.equal(SI[i * 4], BI.head, `${k} on the head bone`);
    assert.ok(SW[i * 4] > 0.97, `${k}: ${SW[i * 4].toFixed(3)} of the head`);
  }
  // (the chin's mirror pair: the chin in the face's middle (x ≈ 0 in the head's frame) after the turn, not pulled aside)
  const chin = [0, 1, 2].map((k) => P[L.chin * 3 + k]);
  const nose = [0, 1, 2].map((k) => P[L.noseTip * 3 + k]);
  const F = SC_X(), side = (p) => (p[0] - F.o[0]) * F.x[0] + (p[1] - F.o[1]) * F.x[1] + (p[2] - F.o[2]) * F.x[2];
  assert.ok(Math.abs(side(chin) - side(nose)) < 0.004, `the chin under the nose: ${(side(chin) - side(nose)).toFixed(4)} m aside`);
});
function SC_X() {
  return { o: SC.P.H.o, x: SC.P.H.x };
}

test('the near rung\'s still copy: shared by every figure of one face and body, without the mouth\'s inside; freed with its last wearer', () => {
  const body = new Float32Array(30);
  const a = ictRest(D, { BI, bodyPos: body }), b = ictRest(D, { BI, bodyPos: body });
  assert.equal(a, b, 'one for both');
  assert.equal(a.users, 2);
  const c = ictRest(D, { BI, bodyPos: body, face: { chin: 0.8 } });
  assert.notEqual(c, a, 'another face, another head');
  assert.equal(a.near.getAttribute('position'), a.geometry.getAttribute('position'), 'the same attributes');
  assert.ok(a.near.index.count < a.geometry.index.count * 0.75, `${a.near.index.count} of ${a.geometry.index.count} corners`);
  const idx = ictIndexWithout(D, ICT_NEAR_OUT), teeth = D.parts.find((p) => p.name === 'teeth');
  for (let t = 0; t < idx.length; t += 97) assert.ok(idx[t] < teeth.s || idx[t] >= teeth.s + teeth.c);
  ictRelease(a);
  assert.ok(ictRests().has(a.key));
  ictRelease(b);
  ictRelease(c);
  assert.ok(!ictRests().has(a.key) && !ictRests().has(c.key), 'freed');
});

async function sailor() {
  const { loadSailorAssets } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  try {
    return await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
}

test('every figure wears it: his own moving head close up, the shared still copy near, its far rung on his far meshes; a group\'s men too', async () => {
  const { OperatorFigure } = await import('../src/operator/rig.js');
  const S = await sailor();
  faceView.on = false;
  const figs = [0, 1].map(() => {
    const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
    f.setLooks({ skin: 'tan' });
    return f;
  });
  const [f1, f2] = figs;
  assert.equal(f1.headModelNow(), 'ict');
  const faceMesh = (f) => f.lod.find(([, k, i]) => k === 'person' && i === 2)[0];
  // close: his own
  f1.update(1 / 60);
  assert.ok(f1.ictHead && f1.ictMesh.visible && !faceMesh(f1).visible, 'close: his own ICT head');
  assert.equal(f1.ictMesh.geometry, f1.ictHead.geometry);
  // near: the shared still copy, one for both
  people.force = RUNG.NEAR;
  try {
    f2.update(1 / 60);
    assert.ok(f2.ictMesh.visible && !f2.ictHead, 'near: no own head');
    assert.equal(f2.ictMesh.geometry, f2.ictNear.near);
    f1.ictOwnIdle = HEAD.ownKeep + 1;
    f1.update(1 / 60);
    assert.equal(f1.ictHead, null, 'his own freed after a while away from the close rung');
    assert.equal(f1.ictNear, f2.ictNear, 'one copy for the two of the same face');
  } finally {
    people.force = null;
  }
  // far meshes: the ICT head's far rung (WP-NOSCULPTHEAD), the near copy put by (the hair fits to the head he wears)
  const { loadIctFar, ictFarReady, ICT_FAR } = await import('../src/operator/ictFar.js');
  await loadIctFar();
  f2.detail = false;
  f2.update(1 / 60);
  assert.ok(f2.ictMesh.visible && !faceMesh(f2).visible, 'far: the ICT head');
  assert.ok(f2.ictMesh.geometry.userData.ictFar && f2.ictMesh.geometry.index.count / 3 <= ICT_FAR.faces, 'its far rung, decimated');
  assert.equal(f2.ictNear, null, 'the near copy put by');
  assert.ok(ictFarReady().nt < 5392, 'fewer triangles than the old sculpted head\'s low mesh');
  // an old save's or link's sculpted head: the ICT head all the same
  await f1.setHeadModel('sculpted');
  f1.update(1 / 60);
  assert.ok(f1.ictMesh?.visible && !faceMesh(f1).visible && f1.headModelNow() === 'ict');
  for (const f of figs) f.dispose();
  // a group's men (the Groups editor, the scenes: render/enemies.js EnemyRenderer builds them) wear it too
  const { EnemyRenderer } = await import('../src/render/enemies.js');
  const R = { op: S, scene: new THREE.Scene() };
  const g = EnemyRenderer.prototype.buildOperator.call(R, 'unarmed');
  g.update(1 / 60);
  assert.ok(g.ictMesh?.visible && !faceMesh(g).visible, 'a group\'s man: the ICT head');
  g.dispose();
});
