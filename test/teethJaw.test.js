import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { faceView } from '../src/operator/faceAnim.js';
import { parseIctHead, setIctHead, ictShape, skinEndOf, ICT_LANDMARKS } from '../src/operator/ictHead.js';
import { figureSkinCloth } from '../src/operator/headClothFig.js';
import {
  HEAD_CLOTH, clothNodes, makeHeadCloth, stepHeadCloth, nodeOffsets, pullTo, letGo, setKeepOut, teethKeepOut, teethRowsKeepOut,
  lipSides, mouthLineOf, setLips, jawFit, setJaw, jawPose, jawDelta,
} from '../src/sim/headCloth.js';
import { RUNG } from '../src/render/people.js';

// FEAT-377, WP-TEETHJAW (the user's answer 575, 2026-12-30): the teeth's keep-out follows the jaw. The upper row's keep-out
// stays with the skull; the lower row's is carried by the jaw (the ICT head's jaw shapes, each fitted once as an affine move
// of the lower teeth: sim/headCloth.js jawFit, jawPose), each frame at the close rung only (headCloth.json collide.rung).

const P = HEAD_CLOTH.presets.human, T = P.teeth;
const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const SHAPES = T.jaw.shapes.map((n) => D.exprs[D.byName[n]]);
const OPEN = T.jaw.shapes.indexOf('jawOpen');

test('the rules: the lower row on the jaw, its shapes, the least change', () => {
  assert.equal(T.jaw.row, 1);
  assert.ok(OPEN >= 0 && T.jaw.shapes.every((n) => D.byName[n] != null), 'the jaw\'s shapes are the ICT head\'s');
  assert.ok(T.jaw.still > 0 && T.jaw.still < 0.05);
  assert.equal(HEAD_CLOTH.collide.rung, 0, 'the close rung only');
});

/** The ICT head's skin (head-local) with the teeth's rows apart and the jaw on (jaw: false, the old keep-out of the whole set). */
function ictCloth(jaw = true) {
  const H = ictShape(D, new Float32Array(100)), end = skinEndOf(D);
  const sides = lipSides(H, end, P.lips, mouthLineOf(H, ICT_LANDMARKS));
  const N = clothNodes(H, end, P, null, sides), C = makeHeadCloth(N);
  const tp = D.parts.find((p) => p.name === T.part);
  const K = jaw ? teethRowsKeepOut(H, D.teeth, T.jaw.row, T) : teethKeepOut(H, tp.s, tp.c, T);
  setKeepOut(C, K, T);
  setLips(C, P.lips);
  if (jaw) setJaw(C, jawFit(H, K.rows, SHAPES, N), T.jaw);
  return { H, N, C, K };
}
const weights = (open) => Float32Array.from(T.jaw.shapes, (_, k) => (k === OPEN ? open : 0));

test('the rows apart: the upper\'s keep-out above the lower\'s, the whole set\'s round both; the jaw\'s matrix puts the lower teeth where the shapes do', () => {
  const { H, C, K } = ictCloth();
  assert.ok(K.upper && K.lower && K.rows.length === 16, `${K.rows?.length} lower teeth`);
  assert.ok(K.upper.c[1] > K.lower.c[1] + 0.01, `upper ${K.upper.c[1].toFixed(4)} over lower ${K.lower.c[1].toFixed(4)}`);
  assert.ok(K.r[1] >= K.upper.r[1] && K.r[1] >= K.lower.r[1], 'the whole set\'s round both');
  assert.ok(C.keep.low && C.keep.nodes.length > 5 && C.jaw, 'two keep-outs, the jaw on the cloth');
  // the jaw shut: nothing to do, nothing moved
  assert.equal(jawPose(C, weights(0)), false);
  assert.ok(!C.jaw.on && C.jaw.posed === 0);
  // opened by 0.8: the lower teeth by the matrix where jawOpen's shape has them (a tenth of a mm or so)
  assert.equal(jawPose(C, weights(0.8)), true);
  assert.ok(C.jaw.on && C.jaw.posed === 1);
  const e = D.exprs[D.byName.jawOpen], Lm = C.jaw.Lm, t = C.jaw.t, moved = new Map();
  for (let j = 0; j < e.idx.length; j++) moved.set(e.idx[j], j);
  let worst = 0, far = 0;
  for (const [s, end] of K.rows) for (let i = s; i < end; i++) {
    const j = moved.get(i), x = H[i * 3], y = H[i * 3 + 1], z = H[i * 3 + 2];
    const want = [0, 1, 2].map((k) => H[i * 3 + k] + (j == null ? 0 : 0.8 * e.d[j * 3 + k]));
    const got = [0, 1, 2].map((k) => Lm[k] * x + Lm[3 + k] * y + Lm[6 + k] * z + t[k]);
    worst = Math.max(worst, Math.hypot(got[0] - want[0], got[1] - want[1], got[2] - want[2]));
    far = Math.max(far, Math.hypot(want[0] - x, want[1] - y, want[2] - z));
  }
  console.log(`# the lower teeth moved ${far.toFixed(4)} m; the matrix off by ${worst.toFixed(5)} m at most`);
  assert.ok(far > 0.02, `the jaw opened: the lower teeth ${far.toFixed(4)} m down`);
  assert.ok(worst < 0.0005, `the matrix within half a mm of the shape (${worst.toFixed(5)})`);
  // the same weights again: no work
  assert.equal(jawPose(C, weights(0.8)), false);
  assert.equal(C.jaw.posed, 1);
});

/** The lower lip's node nearest its middle (the lipBottom landmark), head-local rest. */
function lowerMiddle(C, H) {
  const L = ICT_LANDMARKS.lipBottom, px = H[L * 3], py = H[L * 3 + 1], pz = H[L * 3 + 2];
  let best = -1, bd = Infinity;
  for (let i = 0; i < C.n; i++) {
    if (!(C.side[i] < 0)) continue;
    const d = Math.hypot(C.rest[i * 3] - px, C.rest[i * 3 + 1] - py, C.rest[i * 3 + 2] - pz);
    if (d < bd) (bd = d), (best = i);
  }
  return best;
}

/**
 * The lower lip's middle pulled hard down and in (head-local by `by`, from where the mesh shows it), held, let go; the jaw open
 * by `open`. → the worst of the keep nodes against each row's keep-out (q / its floor; the lower row's in the jaw's frame: where
 * the lower teeth are now), how far the lip moved, the cloth.
 */
function hardPull(open, by = [0, -0.008, -0.03]) {
  const { H, C } = ictCloth();
  jawPose(C, weights(open));
  const M = new THREE.Matrix4().makeRotationY(-0.4).setPosition(-0.1, 1.58, 0.3), E = M.elements;
  for (let f = 0; f < 20; f++) stepHeadCloth(C, E, 1 / 60);
  const u = lowerMiddle(C, H), d = jawDelta(C, u);
  const to = new THREE.Vector3(C.rest[u * 3] + d[0] + by[0], C.rest[u * 3 + 1] + d[1] + by[1], C.rest[u * 3 + 2] + d[2] + by[2]).applyMatrix4(M);
  pullTo(C, u, to.toArray());
  const K = C.keep, L = K.low, J = C.jaw, off = new Float32Array(C.n * 3);
  let up = Infinity, low = Infinity, moved = 0;
  const inside = (G, x, y, z) => (Math.abs(y - G.c[1]) > G.r[1] || z < G.c[2] ? Infinity : ((x - G.c[0]) / G.r[0]) ** 2 + ((z - G.c[2]) / G.r[2]) ** 2);
  const measure = () => {
    nodeOffsets(C, off);
    moved = Math.max(moved, Math.hypot(off[u * 3], off[u * 3 + 1], off[u * 3 + 2]));
    for (let q = 0; q < K.nodes.length; q++) {
      const j = K.nodes[q], e = jawDelta(C, j);
      const x = C.rest[j * 3] + e[0] + off[j * 3], y = C.rest[j * 3 + 1] + e[1] + off[j * 3 + 1], z = C.rest[j * 3 + 2] + e[2] + off[j * 3 + 2];
      up = Math.min(up, inside(K, x, y, z) / K.qn[q]);
      // (the lower teeth where the jaw has them: the point taken into the jaw's frame)
      const Li = J.Li, ax = x - J.t[0], ay = y - J.t[1], az = z - J.t[2];
      low = Math.min(low, inside(L, Li[0] * ax + Li[3] * ay + Li[6] * az, Li[1] * ax + Li[4] * ay + Li[7] * az, Li[2] * ax + Li[5] * ay + Li[8] * az) / L.qn[q]);
    }
  };
  for (let f = 0; f < 60; f++) stepHeadCloth(C, E, 1 / 60), measure();
  letGo(C);
  for (let f = 0; f < 120; f++) stepHeadCloth(C, E, 1 / 60), measure();
  return { up, low, moved, C, u };
}

test('the jaw opened by 0.8: the lower lip pulled hard down and in stays in front of the lower teeth, where they are now', () => {
  const r = hardPull(0.8);
  console.log(`# jaw 0.8: lower row q ${r.low.toFixed(4)}, upper row q ${r.up.toFixed(4)}; the lip pulled ${r.moved.toFixed(4)} m; pushed ${r.C.keep.low.pushed}`);
  assert.ok(r.C.keep.nodes.includes(r.u), 'the lip\'s middle is kept off the teeth');
  assert.ok(r.C.jaw.on, 'the jaw open');
  assert.ok(r.moved > 0.005, `the lip pulled hard: ${r.moved.toFixed(4)} m`);
  assert.ok(r.low >= 0.999, `in front of the lower teeth at their opened place (${r.low.toFixed(4)})`);
  assert.ok(r.up >= 0.999, `and never into the upper (${r.up.toFixed(4)})`);
  assert.ok(r.C.keep.low.pushed > 0, 'the lower row\'s keep-out did the work');
});

test('the jaw shut: as before (the floors the rest\'s, the lip in front of both rows)', () => {
  const r = hardPull(0);
  console.log(`# jaw shut: lower row q ${r.low.toFixed(4)}, upper row q ${r.up.toFixed(4)}; the lip pulled ${r.moved.toFixed(4)} m`);
  const K = r.C.keep;
  assert.ok(!r.C.jaw.on && r.C.jaw.posed === 0, 'no jaw work');
  assert.deepEqual([...K.qn], [...K.q], 'the upper\'s floors the rest\'s');
  assert.deepEqual([...K.low.qn], [...K.low.q], 'the lower\'s too');
  for (let q = 0; q < K.nodes.length; q++) assert.deepEqual(jawDelta(r.C, K.nodes[q]), [0, 0, 0]);
  assert.ok(r.moved > 0.005, `the lip pulled hard: ${r.moved.toFixed(4)} m`);
  assert.ok(r.low >= 0.999 && r.up >= 0.999, `in front of both rows (${r.low.toFixed(4)}, ${r.up.toFixed(4)})`);
  assert.ok(K.pushed > 0);
  // the old keep-out (the whole set's, no jaw) still as it was
  const old = ictCloth(false);
  assert.ok(!old.C.keep.low && !old.C.jaw);
  assert.deepEqual([...old.C.keep.qn], [...old.C.keep.q]);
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

test('on a figure: his jaw carries his lower teeth\'s keep-out at the close rung; no keep-out work beyond it', async () => {
  const { OperatorFigure, S } = await sailor();
  const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  f.setLooks({ skin: 'tan' });
  for (let i = 0; i < 3; i++) f.update(1 / 60);
  const sc = f.headCloth?.sc, I = f.ictHead;
  assert.ok(f.ictOn && sc && I, 'his own ICT head\'s skin as cloth');
  const C = sc.C;
  assert.ok(C.keep?.low && C.jaw, 'his upper and lower rows apart, the lower on his jaw');
  // his mouth opened by 0.8 (his head's own jaw shape), the close rung: the jaw posed
  const W = new Float32Array(I.D.exprs.length);
  W[I.D.byName.jawOpen] = 0.8;
  I.mix(W);
  f.faceCloseUp = false;
  f.headCloth.vmax = Infinity;
  const was = C.jaw.posed;
  figureSkinCloth(f, 1 / 60, true, RUNG.CLOSE);
  assert.ok(C.collide && C.jaw.posed === was + 1, 'close: his jaw read');
  assert.ok(Math.abs(C.jaw.w[T.jaw.shapes.indexOf('jawOpen')] - 0.8) < 1e-3 && C.jaw.on);
  // further out: his jaw moved again, but no keep-out work at all
  for (const r of [RUNG.NEAR, RUNG.FIGURE, RUNG.CROWD]) {
    W[I.D.byName.jawOpen] = r === RUNG.NEAR ? 0.3 : r === RUNG.FIGURE ? 0.5 : 0.1;
    I.mix(W);
    f.headCloth.vmax = Infinity;
    f.faceCloseUp = false;
    const p = C.jaw.posed, c = C.collided;
    figureSkinCloth(f, 1 / 60, true, r);
    figureSkinCloth(f, 1 / 60, true, r);
    assert.equal(C.collide, false, `rung ${r}: off`);
    assert.equal(C.jaw.posed, p, `rung ${r}: no jaw work`);
    assert.equal(C.collided, c, `rung ${r}: no collision work`);
  }
  f.dispose();
});

test('the docs and the plan: the head skin as cloth section, FEAT-377\'s Left, the user check', () => {
  const doc = readFileSync(new URL('../docs/engine/people/hair-and-faces.md', import.meta.url), 'utf8');
  assert.match(doc, /WP-TEETHJAW/);
  assert.match(readFileSync(new URL('../scripts/planChecks.data.mjs', import.meta.url), 'utf8'), /WP-TEETHJAW/);
});
