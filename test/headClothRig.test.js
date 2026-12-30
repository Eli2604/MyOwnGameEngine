import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { faceView } from '../src/operator/faceAnim.js';
import { parseIctHead, setIctHead } from '../src/operator/ictHead.js';
import { headMatrix } from '../src/operator/headClothFig.js';
import { HEAD_CLOTH, clothNodes, makeHeadCloth, stepHeadCloth, nodeOffsets, grabNode, pullTo, letGo, setKeepOut, teethKeepOut, jawDelta } from '../src/sim/headCloth.js';
import { mountSkinPull } from '../src/rig/skinPull.js';

// FEAT-377, WP-HEADCLOTH3: the head's skin as cloth pulled with the mouse in the Rig (rig/skinPull.js: shift-drag on his
// face, or ✋ Pull's plain drag), springing back when let go; the lips' and cheeks' skin kept off the teeth (sim/headCloth.js
// setKeepOut: a pulled lip stops in front of them).

const T = HEAD_CLOTH.presets.human.teeth;

test('the rules: the teeth\'s keep-out and the Rig\'s pull in headCloth.json', () => {
  assert.equal(T.part, 'teeth');
  assert.ok(T.pad.length === 3 && T.pad.every((v) => v >= 0 && v < 0.01));
  assert.ok(T.reach > 0 && T.reach < 2 && T.minLoose >= 0 && T.minLoose < 1);
  assert.ok(T.fallback.c.length === 3 && T.fallback.r.every((v) => v > 0.01 && v < 0.1));
  const R = HEAD_CLOTH.pull.rig;
  assert.ok(R.settle > 0 && R.settle <= 10 && R.wait > 0 && R.wait <= 5);
  assert.equal(HEAD_CLOTH.presets.dog.teeth, undefined, 'the dog\'s head: none');
});

/** A flat patch of skin (head-local m) in front of a teeth cylinder: a lip's sheet at z = 0.11, loose. */
function lipSheet() {
  const p = [];
  for (let y = -0.08; y <= -0.03 + 1e-9; y += 0.004) for (let x = -0.04; x <= 0.04 + 1e-9; x += 0.004) p.push(x, y, 0.11 - 3 * x * x);
  const pos = Float32Array.from(p), P = { cell: 0.01, radius: 1.6, sigma: 0.6, base: 0.8, regions: [], pins: [] };
  return { pos, n: pos.length / 3, P };
}

test('the keep-out: a lip pulled inward stops at the teeth; at rest nothing pushed; none without teeth', () => {
  const { pos, n, P } = lipSheet();
  const K = teethKeepOut(Float32Array.from([-0.034, -0.083, 0.045, 0.034, -0.027, 0.104, 0, -0.05, 0.08]), 0, 3, T);
  assert.ok(Math.abs(K.c[2] - 0.045) < 1e-6 && Math.abs(K.r[2] - (0.104 - 0.045 + T.pad[2])) < 1e-6 && Math.abs(K.r[0] - (0.034 + T.pad[0])) < 1e-6);
  assert.equal(teethKeepOut(null, 0, 0, T), null);
  const run = (keep) => {
    const C = makeHeadCloth(clothNodes(pos, n, P));
    if (keep) setKeepOut(C, K, T);
    const M = new THREE.Matrix4().makeRotationY(0.4).setPosition(0.3, 1.6, -0.2).elements;
    for (let f = 0; f < 30; f++) stepHeadCloth(C, M, 1 / 60);
    const atRest = C.keep?.pushed ?? 0;
    // the middle of the lip pulled 4 cm straight in (the head's -z, in the world)
    const i = grabNode(C, new THREE.Vector3(0, -0.055, 0.11).applyMatrix4(new THREE.Matrix4().fromArray(M)).toArray());
    const to = new THREE.Vector3(0, -0.055, 0.07).applyMatrix4(new THREE.Matrix4().fromArray(M));
    pullTo(C, i, to.toArray());
    let worst = Infinity;
    const off = new Float32Array(C.n * 3), deep = () => {
      nodeOffsets(C, off);
      let w = Infinity;
      for (let j = 0; j < C.n; j++) {
        const x = C.rest[j * 3] + off[j * 3], y = C.rest[j * 3 + 1] + off[j * 3 + 1], z = C.rest[j * 3 + 2] + off[j * 3 + 2];
        if (Math.abs(y - K.c[1]) > K.r[1] || z < K.c[2]) continue;
        w = Math.min(w, ((x - K.c[0]) / K.r[0]) ** 2 + ((z - K.c[2]) / K.r[2]) ** 2);
      }
      return w;
    };
    for (let f = 0; f < 60; f++) stepHeadCloth(C, M, 1 / 60), (worst = Math.min(worst, deep()));
    // let go: it springs back (under-damped: it swings back through and out again) and settles
    letGo(C);
    for (let f = 0; f < 240; f++) stepHeadCloth(C, M, 1 / 60), (worst = Math.min(worst, deep()));
    nodeOffsets(C, off);
    let back = 0;
    for (const v of off) back = Math.max(back, Math.abs(v));
    return { worst, atRest, back, C };
  };
  const without = run(false), withK = run(true);
  assert.ok(withK.C.keep.nodes.length > 10, `${withK.C.keep.nodes.length} of ${withK.C.n} nodes kept off`);
  assert.equal(withK.atRest, 0, 'at rest: nothing pushed (never deeper in than it sits)');
  assert.ok(without.worst < 0.85, `without it the lip goes into the teeth (q ${without.worst.toFixed(3)})`);
  assert.ok(withK.worst >= 0.999, `with it the lip stays in front of them (q ${withK.worst.toFixed(3)})`);
  assert.ok(withK.C.keep.pushed > 0);
  assert.ok(withK.back < 0.003, `let go it springs back: ${withK.back.toFixed(4)} m`);
});

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));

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

/** An event as the canvas sends it (the middle of a 200 px square), its propagation stopped or not. */
const ev = (el, o = {}) => ({ target: el, button: 0, clientX: 100, clientY: 100, pointerId: 1, stopped: false, stopPropagation() { this.stopped = true; }, preventDefault() {}, ...o });

test('the Rig\'s pull: shift-drag on his face moves the skin, let go it springs back; other clicks untouched; a lip pulled in stays in front of his teeth', async () => {
  const { OperatorFigure, S } = await sailor();
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.setLooks({ skin: 'tan' });
  for (let i = 0; i < 3; i++) f.update(1 / 60);
  const hc = f.headCloth, sc = hc?.sc;
  assert.ok(f.ictOn && sc, 'his own ICT head\'s skin as cloth');
  // his own teeth's keep-out: read off his head (the teeth's part), round the lips' and cheeks' nodes
  const K = sc.C.keep;
  assert.ok(K && K.nodes.length > 5, `the nodes kept off his teeth: ${K?.nodes.length}`);
  assert.ok(K.c[2] > 0.03 && K.c[2] < 0.06 && K.r[2] > 0.05 && K.r[2] < 0.07 && K.r[0] > 0.03 && K.r[0] < 0.045, `his teeth: ${JSON.stringify(K)}`);
  // the camera half a metre in front of his lips, looking at them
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
  let tool = false;
  const sp = mountSkinPull({ el, camera, controls, figs: () => [f], tool: () => tool });
  // a plain drag (no Pull tool), a right-click, another element: not taken (the orbit's, Hit it's, the page's)
  for (const e of [ev(el), ev(el, { button: 2, shiftKey: true }), ev({}, { shiftKey: true })]) assert.equal(sp.down(e), false);
  assert.ok(controls.enabled);
  // shift-drag: taken before the orbit (its propagation stopped, the orbit off), the skin grabbed
  const d = ev(el, { shiftKey: true });
  assert.equal(sp.down(d), true, 'his face hit');
  assert.ok(d.stopped && !controls.enabled && f.faceCloseUp, 'taken; the orbit off; his face held close up');
  assert.ok(sp.state().grabbed, 'grabbed');
  const m = ev(el, { clientX: 140, clientY: 100 });
  assert.equal(sp.move(m), true);
  let max = 0;
  for (let i = 0; i < 30; i++) f.update(1 / 60), sp.update(1 / 60), (max = Math.max(max, sc.max));
  assert.ok(max > 0.008, `the skin pulled: ${max.toFixed(4)} m`);
  console.log(`# the Rig's pull: ${max.toFixed(4)} m`);
  assert.ok(sc.C.pull, 'pulled');
  assert.equal(sp.up(ev(el)), true);
  assert.ok(controls.enabled && !sc.C.pull, 'let go: the orbit back');
  for (let i = 0; i < 240; i++) f.update(1 / 60), sp.update(1 / 60);
  // (back to where his idle clip's own sway and gravity leave it: a fifth of the pull at most)
  assert.ok(sc.max < 0.2 * max, `sprung back: ${sc.max.toFixed(4)} m of ${max.toFixed(4)}`);
  assert.ok(!f.faceCloseUp && !sp.state().closeUp, 'his close-up put back once settled');
  // with ✋ Pull on, a plain drag pulls too (no garment nearer)
  tool = true;
  assert.equal(sp.down(ev(el)), true);
  sp.up(ev(el));
  tool = false;
  // a lip pulled 4 cm straight in (the bench's held pull): every kept node in front of his teeth all the way
  // (WP-TEETHJAW: his upper row's keep-out, K; a node where the mesh has it: its jaw shapes' move too, its floor at the pose qn)
  const off = new Float32Array(sc.C.n * 3);
  const deepest = () => {
    nodeOffsets(sc.C, off);
    let w = Infinity;
    for (let q = 0; q < K.nodes.length; q++) {
      const j = K.nodes[q], e = jawDelta(sc.C, j);
      const x = sc.C.rest[j * 3] + off[j * 3] + e[0], y = sc.C.rest[j * 3 + 1] + off[j * 3 + 1] + e[1], z = sc.C.rest[j * 3 + 2] + off[j * 3 + 2] + e[2];
      if (Math.abs(y - K.c[1]) > K.r[1] || z < K.c[2]) continue;
      w = Math.min(w, (((x - K.c[0]) / K.r[0]) ** 2 + ((z - K.c[2]) / K.r[2]) ** 2) / (K.qn ?? K.q)[q]);
    }
    return w;
  };
  sp.pullAt(f, [0, -0.06, 0.112], [0, 0, -0.04]);
  let worst = Infinity, moved = 0;
  for (let i = 0; i < 60; i++) f.update(1 / 60), sp.update(1 / 60), (worst = Math.min(worst, deepest())), (moved = Math.max(moved, sc.max));
  assert.ok(moved > 0.004, `the lip pulled in: ${moved.toFixed(4)}`);
  assert.ok(worst >= 0.999, `in front of his teeth (q / q at rest ${worst.toFixed(4)})`);
  assert.ok(K.pushed > 0, 'pushed back out');
  sp.letGo();
  for (let i = 0; i < 60; i++) f.update(1 / 60), sp.update(1 / 60), (worst = Math.min(worst, deepest()));
  assert.ok(worst >= 0.999, `and as it springs back (${worst.toFixed(4)})`);
  f.dispose();
});

test('the Rig mounts it: rig/stage.js before the orbit, ✋ Pull\'s garments first, stepped each frame; the docs', () => {
  const st = readFileSync(new URL('../src/rig/stage.js', import.meta.url), 'utf8');
  assert.match(st, /mountSkinPull\(\{/);
  assert.match(st, /target: globalThis/);
  assert.match(st, /tool: \(\) => pullOn/);
  assert.match(st, /garmentNearer:/);
  assert.match(st, /skinPull\.update\(/);
  const doc = readFileSync(new URL('../docs/engine/people/hair-and-faces.md', import.meta.url), 'utf8');
  assert.match(doc, /WP-HEADCLOTH3/);
  assert.match(readFileSync(new URL('../docs/engine/editor/rig.md', import.meta.url), 'utf8'), /skinPull/);
});
