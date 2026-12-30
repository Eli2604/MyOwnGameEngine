import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { faceView } from '../src/operator/faceAnim.js';
import { parseIctHead, setIctHead, ictShape, skinEndOf, ICT_LANDMARKS } from '../src/operator/ictHead.js';
import { headMatrix, figureSkinCloth } from '../src/operator/headClothFig.js';
import {
  HEAD_CLOTH, clothNodes, makeHeadCloth, stepHeadCloth, nodeOffsets, pullTo, letGo, setKeepOut, teethKeepOut,
  lipSides, mouthLineOf, setLips, setCollide, collideAt, normalizeHeadSkin, skinStiffOf, bindSkin,
} from '../src/sim/headCloth.js';
import { normalizeBody, handsOnly, ownBody, withHands } from '../src/sim/body.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { mountSkinPull } from '../src/rig/skinPull.js';
import { RUNG } from '../src/render/people.js';

// FEAT-377, WP-HEADCLOTH4 (the user's answers 392, 486, 488 and 489, 2026-12-30): the head skin's stiffness saved with the
// body (body.headSkin), not the looks; 🤏 Pull the skin as the Rig's tool beside ✋ Pull the cloth; the upper lip kept off the
// lower and both off the teeth at the closest rung only (headCloth.json collide, presets.human.lips).

const P = HEAD_CLOTH.presets.human, ST = HEAD_CLOTH.stiffness;
const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));

test('the rules: the collisions at the closest rung, the lips\' split and their numbers', () => {
  assert.equal(HEAD_CLOTH.collide.rung, 0);
  assert.ok(collideAt(RUNG.CLOSE) && !collideAt(RUNG.NEAR) && !collideAt(RUNG.FIGURE) && !collideAt(RUNG.CROWD));
  const L = P.lips;
  assert.ok(L.box.c.length === 3 && L.box.r.every((v) => v > 0.01 && v < 0.06));
  assert.ok(L.line.y < 0 && L.line.corner < 0 && L.line.x > 0.01);
  assert.ok(L.reach > 0.5 && L.reach < 3 && L.squash > 0.3 && L.squash <= 1 && L.iterations >= 1 && L.cut === true);
  assert.equal(HEAD_CLOTH.presets.dog.lips, undefined, 'the dog\'s head: none');
});

test('the stiffness is the body\'s: normalized, kept in the body, read back; an old save\'s in its looks moved over; old saves unchanged', () => {
  assert.deepEqual(normalizeHeadSkin({ stiffness: 2 }), { stiffness: 2 });
  assert.deepEqual(normalizeHeadSkin(2.34567), { stiffness: 2.346 });
  assert.deepEqual(normalizeHeadSkin({ stiffness: 99 }), { stiffness: ST.max });
  assert.equal(normalizeHeadSkin({ stiffness: ST.value }), null, 'the default: nothing kept');
  for (const v of [null, undefined, {}, 'x', -1, { stiffness: 'soft' }]) assert.equal(normalizeHeadSkin(v), null);
  const B = normalizeBody({ headSkin: { stiffness: 2 } });
  assert.deepEqual(B.headSkin, { stiffness: 2 });
  assert.equal(skinStiffOf(B), 2);
  assert.equal(skinStiffOf(null), ST.value);
  assert.equal(normalizeBody({ headSkin: { stiffness: ST.value } }), null, 'the average man with the default skin: no body');
  // (a body of only the head skin counts as none of his own: worn on his person's, as the hands' anatomy)
  assert.ok(handsOnly(B) && !ownBody(B));
  assert.deepEqual(withHands(null, null, { stiffness: 2 })?.headSkin, { stiffness: 2 });
  assert.equal(withHands(null, null, { stiffness: 2 }), withHands(null, null, { stiffness: 2 }), 'the same object');
  // saved with the agent and read back (as a file is)
  const A = normalizeAgent({ name: 'Skin', kind: 'human', body: { preset: 'heavy', headSkin: { stiffness: 0.5 } } });
  const back = normalizeAgent(JSON.parse(JSON.stringify(A)));
  assert.deepEqual(back.body.headSkin, { stiffness: 0.5 });
  assert.equal(back.looks.headSkin, undefined, 'not in the looks');
  // an old save with it in the looks: moved to the body; the body's own wins
  const old = normalizeAgent({ name: 'Old', kind: 'human', looks: { headSkin: { stiffness: 3 } } });
  assert.deepEqual(old.body?.headSkin, { stiffness: 3 });
  assert.ok(!('headSkin' in old.looks));
  const old2 = normalizeAgent({ name: 'Old2', kind: 'human', looks: { skinStiffness: 0.4 } });
  assert.deepEqual(old2.body?.headSkin, { stiffness: 0.4 });
  assert.ok(!('skinStiffness' in old2.looks));
  const both = normalizeAgent({ name: 'Both', kind: 'human', looks: { headSkin: { stiffness: 3 } }, body: { headSkin: { stiffness: 1.5 } } });
  assert.deepEqual(both.body.headSkin, { stiffness: 1.5 });
  // an old save without it: as it was (no body of his own, nothing added)
  const plain = normalizeAgent({ name: 'Plain', kind: 'human', body: { preset: 'heavy' } });
  assert.equal(plain.body.headSkin, undefined);
  assert.equal(normalizeAgent({ name: 'None', kind: 'human' }).body, null);
});

/** The ICT head's skin (head-local) as the figure has it: its sides, nodes, net, keep-outs. */
function ictCloth() {
  const H = ictShape(D, new Float32Array(100)), end = skinEndOf(D);
  const line = mouthLineOf(H, ICT_LANDMARKS);
  const sides = lipSides(H, end, P.lips, line);
  const N = clothNodes(H, end, P, null, sides), C = makeHeadCloth(N);
  const tp = D.parts.find((p) => p.name === P.teeth.part);
  const K = teethKeepOut(H, tp.s, tp.c, P.teeth);
  setKeepOut(C, K, P.teeth);
  setLips(C, P.lips);
  return { H, end, line, sides, N, C, K };
}

test('the lips apart: two sheets of nodes, a vertex bound to its own lip, no stretch across, a pull takes one lip', () => {
  const { H, end, line, sides, N, C } = ictCloth();
  assert.ok(Math.abs(line.y - P.lips.line.y) < 0.004 && Math.abs(line.x - P.lips.line.x) < 0.006, `his mouth's line ${JSON.stringify(line)}`);
  const up = [...N.side].filter((s) => s > 0).length, lo = [...N.side].filter((s) => s < 0).length;
  assert.ok(up > 6 && lo > 6, `${up} upper and ${lo} lower nodes`);
  assert.ok(C.lips.u.length > 20, `${C.lips.u.length} pairs`);
  for (let e = 0; e < C.links.length; e += 3) {
    const a = N.side[C.links[e]], b = N.side[C.links[e + 1]];
    assert.ok(!(a && b && a !== b), 'no stretch from lip to lip');
  }
  const B = bindSkin(N, H, end, P, null, sides);
  for (let v = 0; v < B.count; v++) {
    const s = sides[B.idx[v]];
    if (!s) continue;
    for (let q = 0; q < 4; q++) {
      const j = B.nodes[v * 4 + q];
      if (j >= 0) assert.ok(!N.side[j] || N.side[j] === s, 'a lip\'s vertex on its own lip\'s nodes');
    }
  }
  // the upper lip's middle grabbed: no node of the lower lip in its patch
  const u = upperMiddle(C);
  const pl = pullTo(C, u, [0, 0, 0]);
  for (const j of pl.nodes) assert.ok(C.side[j] >= 0, 'the lower lip left where it is');
  letGo(C);
});

/** The upper lip's node nearest the middle of the lip (head-local rest). */
function upperMiddle(C) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < C.n; i++) {
    if (!(C.side[i] > 0)) continue;
    const d = Math.hypot(C.rest[i * 3], C.rest[i * 3 + 1] + 0.047, C.rest[i * 3 + 2] - 0.11);
    if (d < bd) (bd = d), (best = i);
  }
  return best;
}

/** A hard pull: the upper lip's middle drawn 4 cm down (through the lower lip), held, then let go; → the worst of each pair and of the teeth. */
function hardPull(collide) {
  const { C, K } = ictCloth();
  setCollide(C, collide);
  const M = new THREE.Matrix4().makeRotationY(0.3).setPosition(0.2, 1.62, -0.1), E = M.elements;
  for (let f = 0; f < 20; f++) stepHeadCloth(C, E, 1 / 60);
  const u = upperMiddle(C), to = new THREE.Vector3(C.rest[u * 3], C.rest[u * 3 + 1] - 0.04, C.rest[u * 3 + 2]).applyMatrix4(M);
  pullTo(C, u, to.toArray());
  const off = new Float32Array(C.n * 3), L = C.lips;
  const at = (j, k) => C.rest[j * 3 + k] + off[j * 3 + k];
  let lip = Infinity, cross = Infinity, teeth = Infinity, moved = 0;
  const measure = () => {
    nodeOffsets(C, off);
    moved = Math.max(moved, Math.hypot(off[u * 3], off[u * 3 + 1], off[u * 3 + 2]));
    for (let q = 0; q < L.u.length; q++) {
      const a = L.u[q], b = L.l[q];
      if ((at(a, 0) - at(b, 0)) ** 2 + (at(a, 2) - at(b, 2)) ** 2 > L.reach ** 2) continue;
      const dy = at(a, 1) - at(b, 1);
      lip = Math.min(lip, dy - L.g[q]);
      cross = Math.min(cross, dy);
    }
    for (let q = 0; q < C.keep.nodes.length; q++) {
      const j = C.keep.nodes[q];
      if (Math.abs(at(j, 1) - K.c[1]) > K.r[1] || at(j, 2) < K.c[2]) continue;
      teeth = Math.min(teeth, (((at(j, 0) - K.c[0]) / K.r[0]) ** 2 + ((at(j, 2) - K.c[2]) / K.r[2]) ** 2) / C.keep.q[q]);
    }
  };
  for (let f = 0; f < 60; f++) stepHeadCloth(C, E, 1 / 60), measure();
  letGo(C);
  for (let f = 0; f < 120; f++) stepHeadCloth(C, E, 1 / 60), measure();
  return { lip, cross, teeth, moved, C };
}

test('a hard pull at the close rung: the upper lip stays above the lower and both in front of the teeth; without the collisions it passes', () => {
  const on = hardPull(true), off = hardPull(false);
  console.log(`# lips: with ${on.lip.toFixed(4)} (cross ${on.cross.toFixed(4)}), without ${off.cross.toFixed(4)}; teeth q ${on.teeth.toFixed(3)}; pulled ${on.moved.toFixed(4)} m`);
  // (the pull is hard: free, the lip goes 2 cm down; with the collisions the lower lip stops it at ~8 mm, so less there)
  assert.ok(off.moved > 0.015, `the lip pulled hard: ${off.moved.toFixed(4)} m without the collisions`);
  assert.ok(on.moved > 0.005 && on.moved < off.moved, `with them it moves until it meets the lower lip: ${on.moved.toFixed(4)} m`);
  assert.ok(off.cross < 0, `without the collisions the upper lip goes below the lower (${off.cross.toFixed(4)})`);
  assert.ok(on.cross > 0, `with them it stays above it (${on.cross.toFixed(4)})`);
  assert.ok(on.lip > -0.001, `never pressed more than the rules' squash (${on.lip.toFixed(4)})`);
  assert.ok(on.teeth >= 0.999, `in front of the teeth (${on.teeth.toFixed(4)})`);
  assert.ok(on.C.lips.pushed > 0 && on.C.collided > 0);
  assert.equal(off.C.lips.pushed, 0, 'collisions off: no lip work');
  assert.equal(off.C.keep.pushed, 0, 'collisions off: no teeth work');
  assert.equal(off.C.collided, 0);
});

async function sailor() {
  const { OperatorFigure, loadSailorAssets } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  faceView.on = false;
  return { OperatorFigure, S };
}

test('on a figure: his stiffness his body\'s; his lips and teeth collide at the close rung only, no collision work further out', async () => {
  const { OperatorFigure, S } = await sailor();
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.setLooks({ skin: 'tan' });
  f.setBody(normalizeBody({ headSkin: { stiffness: 2 } }));
  for (let i = 0; i < 3; i++) f.update(1 / 60);
  const sc = f.headCloth?.sc;
  assert.ok(f.ictOn && sc, 'his own ICT head\'s skin as cloth');
  assert.equal(sc.C.stiffness, 2, 'his body\'s stiffness on his skin');
  assert.ok(sc.C.lips?.u.length > 20 && sc.C.keep?.nodes.length > 5, 'his lips paired, his teeth kept out');
  // his body changed: read again
  f.setBody(normalizeBody({ headSkin: { stiffness: 0.5 } }));
  f.update(1 / 60);
  assert.equal(f.headCloth.sc.C.stiffness, 0.5);
  // the close rung: collisions on; the near rung and further: none (the step, the counters untouched)
  const C = f.headCloth.sc.C;
  f.headCloth.vmax = Infinity;
  figureSkinCloth(f, 1 / 60, true, RUNG.CLOSE);
  assert.ok(C.collide, 'close: on');
  for (const r of [RUNG.NEAR, RUNG.FIGURE, RUNG.CROWD]) {
    f.headCloth.vmax = Infinity;
    f.faceCloseUp = false;
    const was = C.collided;
    figureSkinCloth(f, 1 / 60, true, r);
    figureSkinCloth(f, 1 / 60, true, r);
    assert.equal(C.collide, false, `rung ${r}: off`);
    assert.equal(C.collided, was, `rung ${r}: no collision work`);
  }
  f.dispose();
});

/** An event as the canvas sends it (the middle of a 200 px square), its propagation stopped or not. */
const ev = (el, o = {}) => ({ target: el, button: 0, clientX: 100, clientY: 100, pointerId: 1, stopped: false, stopPropagation() { this.stopped = true; }, preventDefault() {}, ...o });

test('the Rig\'s 🤏 Pull the skin: a plain drag on his face pulls it (even past a garment), let go it springs back', async () => {
  const { OperatorFigure, S } = await sailor();
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.setLooks({ skin: 'tan' });
  for (let i = 0; i < 3; i++) f.update(1 / 60);
  const sc = f.headCloth.sc;
  f.group.updateMatrixWorld(true);
  const M = headMatrix(f, new THREE.Matrix4()), lip = new THREE.Vector3(0, -0.058, 0.112).applyMatrix4(M);
  const fwd = new THREE.Vector3().setFromMatrixColumn(M, 2).normalize();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
  camera.position.copy(lip).addScaledVector(fwd, 0.5);
  camera.lookAt(lip);
  camera.updateMatrixWorld(true);
  f.ictMesh.skeleton?.update();
  const el = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }), setPointerCapture() {} };
  const controls = { enabled: true };
  let skin = false;
  const sp = mountSkinPull({ el, camera, controls, figs: () => [f], tool: () => false, skinTool: () => skin, garmentNearer: () => true });
  assert.equal(sp.down(ev(el)), false, 'tool off: a plain drag is the orbit\'s');
  skin = true;
  const d = ev(el);
  assert.equal(sp.down(d), true, 'tool on: his face taken (a garment nearer or not)');
  assert.ok(d.stopped && !controls.enabled && sp.state().grabbed);
  sp.move(ev(el, { clientX: 140, clientY: 110 }));
  let max = 0;
  for (let i = 0; i < 30; i++) f.update(1 / 60), sp.update(1 / 60), (max = Math.max(max, sc.max));
  assert.ok(max > 0.008, `the skin pulled: ${max.toFixed(4)} m`);
  assert.equal(sp.up(ev(el)), true);
  assert.ok(controls.enabled && !sc.C.pull);
  for (let i = 0; i < 240; i++) f.update(1 / 60), sp.update(1 / 60);
  assert.ok(sc.max < 0.2 * max, `sprung back: ${sc.max.toFixed(4)} of ${max.toFixed(4)}`);
  f.dispose();
});

test('the Rig and the head editor wired: the tool beside ✋ Pull the cloth, the Head tab\'s, the stiffness saved with the body; the docs', () => {
  const st = readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  assert.match(st, /data-id="tgSkinPull"/);
  assert.match(st, /skinTool: \(\) => skinPullOn/);
  assert.match(st, /skinPullTool:/);
  assert.match(st, /man\.body\?\.hands, man\.body\?\.headSkin/);
  const hs = readFileSync(new URL('../src/rig/headSculpt.js', import.meta.url), 'utf8');
  assert.match(hs, /headSkinPull/);
  assert.match(hs, /env\.skin\?\.set/);
  const sp = readFileSync(new URL('../src/rig/sculptPanel.js', import.meta.url), 'utf8');
  assert.equal((sp.match(/layers: L, headSkin \}/g) ?? []).length, 5, 'the sculpt mode keeps it in every body it commits');
  const lab = readFileSync(new URL('../src/ui/headClothLab.js', import.meta.url), 'utf8');
  assert.match(lab, /saveStiffness/);
  assert.match(lab, /f\.setBody\(normalizeBody\(B\)\)/);
  assert.match(readFileSync(new URL('../src/operator/rig.js', import.meta.url), 'utf8'), /figureSkinCloth\(this, dt, [^\n]+, R\.rung\)/);
  const doc = readFileSync(new URL('../docs/engine/people/hair-and-faces.md', import.meta.url), 'utf8');
  assert.match(doc, /WP-HEADCLOTH4/);
  assert.match(readFileSync(new URL('../docs/engine/editor/rig.md', import.meta.url), 'utf8'), /Pull the skin/);
});
