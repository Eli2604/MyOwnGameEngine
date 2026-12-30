import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { faceView } from '../src/operator/faceAnim.js';
import { parseIctHead, setIctHead, ictShape, skinEndOf, ICT_LANDMARKS } from '../src/operator/ictHead.js';
import { figureSkinCloth } from '../src/operator/headClothFig.js';
import {
  HEAD_CLOTH, clothNodes, makeHeadCloth, stepHeadCloth, nodeOffsets, pullTo, setKeepOut, teethKeepOut,
  lipSides, mouthLineOf, setLips, setCollide, setStiffness, setSelf, nodeNormals, eyeKeepOut,
} from '../src/sim/headCloth.js';
import { RUNG } from '../src/render/people.js';

// FEAT-377, WP-SKINCOLLIDE (the lead's triage of 760, 2026-12-30): the head skin kept off itself wherever it can fold, not
// only lip on lip: a cheek pulled over the nose, the lids over each other and the eyes, the chin and jaw over the neck, the
// ears against the head; a spatial hash of the moving nodes, at the close rung only, its numbers in headCloth.json self.

const P = HEAD_CLOTH.presets.human, S = P.self;
const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, new Float32Array(100)), END = skinEndOf(D);
const SIDES = lipSides(H, END, P.lips, mouthLineOf(H, ICT_LANDMARKS));
const N = clothNodes(H, END, P, null, SIDES);
const NN = nodeNormals(H, D.idx, N);
const EYES = S.eyes.parts.map((nm) => D.parts.find((p) => p.name === nm)).map((p) => eyeKeepOut(H, p.s, p.c, S.eyes.pad));
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** The ICT head's net as his figure has it (lips, teeth, the skin's self and eyes), collisions on or off. */
function cloth(on = true, o = {}) {
  const C = makeHeadCloth(N, o);
  const tp = D.parts.find((p) => p.name === P.teeth.part);
  setKeepOut(C, teethKeepOut(H, tp.s, tp.c, P.teeth), P.teeth);
  setLips(C, P.lips);
  setSelf(C, S, { normals: NN, eyes: EYES });
  setCollide(C, on);
  return C;
}
const nearest = (C, p, among = null) => {
  let b = -1, bd = Infinity;
  for (const i of among ?? C.rest.keys()) {
    if (!among && i >= C.n) break;
    const d = Math.hypot(C.rest[i * 3] - p[0], C.rest[i * 3 + 1] - p[1], C.rest[i * 3 + 2] - p[2]);
    if (d < bd) (bd = d), (b = i);
  }
  return b;
};
const dist = (C, a, b) => Math.hypot(C.x[a * 3] - C.x[b * 3], C.x[a * 3 + 1] - C.x[b * 3 + 1], C.x[a * 3 + 2] - C.x[b * 3 + 2]);
const restDist = (C, a, b) => Math.hypot(C.rest[a * 3] - C.rest[b * 3], C.rest[a * 3 + 1] - C.rest[b * 3 + 1], C.rest[a * 3 + 2] - C.rest[b * 3 + 2]);

test('the rules: thickness, stiffness, iterations, the broad phase and the regions that can meet; the dog\'s own', () => {
  assert.ok(S.thickness > 0.005 && S.thickness < P.cell, `thickness ${S.thickness}`);
  assert.ok(S.thickness >= P.cell * 0.7, 'about the grid\'s half diagonal: no node slips between four');
  assert.ok(S.stiffness > 0 && S.stiffness <= 1 && S.iterations >= 1 && S.iterations <= 8);
  assert.ok(S.squash > 0.3 && S.squash <= 1 && S.skip >= 1 && S.across > 0 && S.across < 1 && S.margin >= 0 && S.wake > 0 && S.minShare > 0);
  const names = S.regions.map((g) => g.name);
  for (const nm of ['cheeks', 'nose', 'lids', 'lips', 'chinJaw', 'neck', 'ears']) assert.ok(names.includes(nm), `the region ${nm}`);
  for (const g of S.regions) assert.ok(g.c.length === 3 && g.r.every((v) => v > 0.005 && v < 0.12), g.name);
  assert.deepEqual(S.eyes.parts, ['eyeL', 'eyeR']);
  assert.equal(S.eyes.fallback.length, 2);
  const G = HEAD_CLOTH.presets.dog.self;
  assert.ok(G?.regions.length >= 3 && G.thickness < HEAD_CLOTH.presets.dog.cell && !G.eyes, 'the dog\'s head: its regions, no eyes');
});

test('the taking part: the face\'s folding regions, not the whole head; the eyes read off his eye parts; the normals', () => {
  const C = cloth();
  const m = C.self.nodes.length;
  assert.ok(m > 200 && m < C.n * 0.6, `${m} of ${C.n} nodes take part`);
  for (const e of EYES) {
    assert.ok(e.r > 0.013 && e.r < 0.022, `an eyeball's radius ${e.r.toFixed(4)}`);
    assert.ok(Math.abs(Math.abs(e.c[0]) - 0.031) < 0.006 && e.c[2] > 0.06 && e.c[2] < 0.09, `its middle ${e.c.map((v) => v.toFixed(3))}`);
  }
  // (unit normals on the taking-part nodes)
  for (const i of C.self.nodes) assert.ok(Math.abs(Math.hypot(NN[i * 3], NN[i * 3 + 1], NN[i * 3 + 2]) - 1) < 1e-3);
  // none in the back of the head
  const back = nearest(C, [0, 0.08, -0.08]);
  assert.ok(!C.self.nodes.includes(back), 'the back of the scalp: none');
});

/** A fold made by hand: node a put 2 mm off node b (toward a's rest side), one tiny substep (the springs all but still). → their distance after. */
function fold(on, pa, pb) {
  const C = cloth(on);
  stepHeadCloth(C, ID, 1 / 60);
  const a = nearest(C, pa, C.self.nodes), b = nearest(C, pb, C.self.nodes), r0 = restDist(C, a, b);
  for (let k = 0; k < 3; k++) C.x[a * 3 + k] = C.x[b * 3 + k] + (0.002 * (C.rest[a * 3 + k] - C.rest[b * 3 + k])) / r0;
  C.v.fill(0);
  stepHeadCloth(C, ID, 1e-4);
  return { d: dist(C, a, b), r0, C };
}

test('each fold kept apart (a cheek on the nose, the chin on the neck, the ear on the head, lid on lid); without the collisions it passes', () => {
  const folds = {
    cheekOnNose: [[0.04, -0.02, 0.09], [0, -0.01, 0.12]],
    chinOnNeck: [[0, -0.105, 0.09], [0, -0.14, 0.06]],
    earOnHead: [[0.089, 0.005, -0.016], [0.06, 0.005, -0.03]],
    lidOnLid: [[0.031, 0.03, 0.09], [0.031, 0.005, 0.09]],
  };
  for (const [nm, [a, b]] of Object.entries(folds)) {
    const on = fold(true, a, b), off = fold(false, a, b);
    console.log(`# ${nm}: rest ${on.r0.toFixed(4)}, with ${on.d.toFixed(4)}, without ${off.d.toFixed(4)}`);
    assert.ok(on.d >= 0.9 * Math.min(S.thickness, on.r0 * S.squash), `${nm}: kept apart (${on.d.toFixed(4)})`);
    assert.ok(off.d < 0.003, `${nm}: without the collisions it stays folded (${off.d.toFixed(4)})`);
    assert.ok(on.C.self.pushed > 0 && on.C.self.pairs > 0);
    assert.equal(off.C.self.pairs, 0, 'collisions off: no pair work');
  }
});

test('neighbours on the skin are its stretch\'s, not paired: a cheek squeezed against the next node stays squeezed', () => {
  const { d, r0, C } = fold(true, [0.04, -0.02, 0.09], [0.04, -0.034, 0.09]);
  assert.ok(r0 < S.skip * P.cell, `neighbours (${r0.toFixed(4)} at rest)`);
  assert.ok(d < 0.003, `left to the stretch (${d.toFixed(4)})`);
  assert.equal(C.self.pushed, 0);
});

test('a hard pull of the cheek over the nose: it goes round the nose, not through; without the collisions it passes into it', () => {
  const run = (on) => {
    const C = cloth(on, { pull: { ...HEAD_CLOTH.pull, k: 40000 } });
    setStiffness(C, HEAD_CLOTH.stiffness.min);
    const M = new THREE.Matrix4().makeRotationY(0.3).setPosition(0.2, 1.62, -0.1), E = M.elements;
    for (let f = 0; f < 10; f++) stepHeadCloth(C, E, 1 / 60);
    const g = nearest(C, [0.04, -0.02, 0.09]);
    pullTo(C, g, new THREE.Vector3(-0.03, -0.015, 0.11).applyMatrix4(M).toArray());
    const nose = [];
    for (let i = 0; i < C.n; i++) {
      const x = C.rest[i * 3], y = C.rest[i * 3 + 1], z = C.rest[i * 3 + 2];
      if (Math.abs(x) < 0.015 && y > -0.035 && y < 0.02 && z > 0.095 && !C.pull.nodes.includes(i)) nose.push(i);
    }
    const off = new Float32Array(C.n * 3);
    let min = Infinity;
    for (let f = 0; f < 90; f++) {
      stepHeadCloth(C, E, 1 / 60);
      nodeOffsets(C, off);
      const at = (j, k) => C.rest[j * 3 + k] + off[j * 3 + k];
      for (const j of nose) min = Math.min(min, Math.hypot(at(g, 0) - at(j, 0), at(g, 1) - at(j, 1), at(g, 2) - at(j, 2)));
    }
    return { min, C, nose: nose.length };
  };
  const on = run(true), off = run(false);
  console.log(`# the cheek over the nose: nearest a nose node with ${on.min.toFixed(4)}, without ${off.min.toFixed(4)} (${on.nose} nose nodes)`);
  assert.ok(on.nose >= 6);
  assert.ok(on.min >= 0.85 * S.thickness, `kept off the nose (${on.min.toFixed(4)})`);
  assert.ok(off.min < 0.7 * S.thickness, `without: into it (${off.min.toFixed(4)})`);
  assert.ok(on.C.self.awake > 0 && on.C.self.pushed > 0);
});

test('the eyes: a lid (or a cheek) pushed into the eyeball comes back out to where it sits at rest; never pushed out of its rest', () => {
  const C = cloth(true);
  stepHeadCloth(C, ID, 1 / 60);
  const e = EYES[0], a = nearest(C, [e.c[0], e.c[1] + 0.01, e.c[2] + 0.015], C.self.nodes);
  const q0 = Math.hypot(C.rest[a * 3] - e.c[0], C.rest[a * 3 + 1] - e.c[1], C.rest[a * 3 + 2] - e.c[2]) / e.r;
  for (let k = 0; k < 3; k++) C.x[a * 3 + k] = e.c[k] + (C.rest[a * 3 + k] - e.c[k]) * 0.4;
  C.v.fill(0);
  stepHeadCloth(C, ID, 1e-4);
  const q = Math.hypot(C.x[a * 3] - e.c[0], C.x[a * 3 + 1] - e.c[1], C.x[a * 3 + 2] - e.c[2]) / e.r;
  assert.ok(q >= Math.min(1, q0) * 0.99, `back out (${q.toFixed(3)} of ${q0.toFixed(3)})`);
  assert.ok(C.self.eyePushed > 0);
});

test('cheap: a still skin does no pair or eye work; none past the close rung', () => {
  const C = cloth(true);
  for (let f = 0; f < 60; f++) stepHeadCloth(C, ID, 1 / 60);
  assert.equal(C.self.awake, 0, 'nothing moving: no node asks the hash');
  assert.equal(C.self.pairs, 0);
  assert.equal(C.self.pushed + C.self.eyePushed, 0, 'nothing moves at rest');
  const off = fold(false, [0.04, -0.02, 0.09], [0, -0.01, 0.12]).C;
  assert.equal(off.self.awake + off.self.pairs + off.self.pushed + off.self.eyePushed, 0, 'collisions off: no work at all');
});

async function sailor() {
  const { OperatorFigure, loadSailorAssets } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let A;
  try {
    A = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  faceView.on = false;
  return { OperatorFigure, A };
}

test('on a figure: his own eyes and regions; the skin\'s self at the close rung only', async () => {
  const { OperatorFigure, A } = await sailor();
  const f = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  f.setLooks({ skin: 'tan' });
  for (let i = 0; i < 3; i++) f.update(1 / 60);
  const C = f.headCloth?.sc?.C;
  assert.ok(C?.self?.nodes.length > 200, 'his skin\'s regions');
  assert.equal(C.self.eyes.length, 2, 'his own two eyes');
  assert.ok(C.self.N, 'the rest normals from his head\'s triangles');
  for (const r of [RUNG.NEAR, RUNG.FIGURE, RUNG.CROWD]) {
    f.headCloth.vmax = Infinity;
    f.faceCloseUp = false;
    const was = C.self.awake + C.self.pairs;
    figureSkinCloth(f, 1 / 60, true, r);
    assert.equal(C.collide, false);
    assert.equal(C.self.awake + C.self.pairs, was, `rung ${r}: no self work`);
  }
  f.dispose();
});

test('the docs and the known limitations', () => {
  const doc = readFileSync(new URL('../docs/engine/people/hair-and-faces.md', import.meta.url), 'utf8');
  assert.match(doc, /WP-SKINCOLLIDE/);
  assert.match(doc, /test\/skinCollide\.test\.js/);
  assert.match(readFileSync(new URL('../docs/engine/known-limitations.md', import.meta.url), 'utf8'), /WP-SKINCOLLIDE/);
});
