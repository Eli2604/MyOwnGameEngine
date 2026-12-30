import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { HEAD_CLOTH, looseAt, clothNodes, makeHeadCloth, stepHeadCloth, nodeOffsets, grabNode, pullTo, letGo, setStiffness, bindSkin, skinOffsets, shakeAt } from '../src/sim/headCloth.js';
import { SkinCloth } from '../src/operator/headClothFig.js';
import { BI } from '../src/operator/rig.js';
import { parseIctHead, setIctHead, IctHead, NECK_FOOT, neckFrameOf } from '../src/operator/ictHead.js';
import { dogHeadPrims, buildDogHead, dogHeadSpec } from '../src/models/dogHead.js';

// FEAT-377 (WP-HEADCLOTH): the head's soft skin as cloth over the skull: held by a stiffness (tight over the skull, loose
// in the cheeks, jowls, lips and the neck's folds), pulled by the mouse and springing back, thrown by a head's shake
// (lag, overshoot, settling); the ICT head's own copy and a dog's head preset (the nose dark and wet, the flews loose).

// (WP-HUMANPAGE: the dog's mesh from its library object, anatomy/animal-heads/dog; its cloth's behaviour the rules' preset)
const H = HEAD_CLOTH.presets.human, DOG = HEAD_CLOTH.presets.dog, DOGM = dogHeadSpec();
/** A head-ish ball of points (head-local m): a sphere of radius r, a lat-long grid. */
function ball(r = 0.1, nA = 48, nE = 32) {
  const p = [];
  for (let e = 1; e < nE; e++)
    for (let a = 0; a < nA; a++) {
      const th = (Math.PI * e) / nE, ph = (2 * Math.PI * a) / nA;
      p.push(r * Math.sin(th) * Math.sin(ph), r * Math.cos(th), r * Math.sin(th) * Math.cos(ph));
    }
  return Float32Array.from(p);
}
const mat = (yaw = 0, x = 0, y = 0, z = 0) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z).elements;
const P1 = { cell: 0.02, radius: 1.6, sigma: 0.6, base: 0.05, regions: [{ c: [0, -0.06, 0.06], r: [0.06, 0.05, 0.06], loose: 1 }], pins: [{ c: [0, -0.1, 0], r: [0.04, 0.02, 0.04] }] };

test('the rules: the springs, the stiffness slider, the presets\' regions where the skin is loose', () => {
  const S = HEAD_CLOTH.sim;
  assert.ok(S.tight > 20 * S.loose && S.zetaLoose < 0.5 && S.zetaTight >= 0.5, 'tight held, loose swings');
  assert.ok(HEAD_CLOTH.stiffness.min < 1 && HEAD_CLOTH.stiffness.max > 1);
  // the human's: the cheeks, jowls, lips and under the chin looser than the forehead and the crown; the neck's foot held
  const at = (p) => looseAt(p, H);
  for (const p of [[0.056, -0.085, 0.07], [0, -0.054, 0.12], [0.05, -0.03, 0.07], [0, -0.13, 0.07]]) assert.ok(at(p) > 0.4, `loose at ${p}: ${at(p)}`);
  for (const p of [[0, 0.09, 0.08], [0, 0.12, 0], [0, 0.03, -0.09]]) assert.ok(at(p) <= H.base + 1e-9, `tight at ${p}`);
  assert.ok(at([0, -0.21, 0.04]) < 0.05, 'the neck\'s foot held');
  // the dog's: its flews, ears and dewlap loose, its skull and nose tight
  const ad = (p) => looseAt(p, DOG);
  for (const p of [[0.05, -0.05, 0.11], [-0.05, -0.05, 0.11], [0.085, -0.04, -0.015], [0, -0.115, 0]]) assert.ok(ad(p) > 0.5, `dog loose at ${p}: ${ad(p)}`);
  for (const p of [[0, 0.083, -0.01], [0, 0.03, 0.205]]) assert.ok(ad(p) <= DOG.base + 1e-9, `dog tight at ${p}`);
});

test('the net: still with the head, following it whole; a turn leaves the loose skin behind, it swings past and settles', () => {
  const pos = ball(), N = clothNodes(pos, pos.length / 3, P1);
  assert.ok(N.n > 60 && N.n < 400, `${N.n} nodes`);
  const C = makeHeadCloth(N);
  assert.ok(C.links.length / 3 > N.n * 2, 'each node held to its neighbours');
  stepHeadCloth(C, mat(), 1 / 60);
  const off = new Float32Array(C.n * 3), mag = (i) => Math.hypot(off[i * 3], off[i * 3 + 1], off[i * 3 + 2]);
  // moved steadily (walking): nothing left behind once it is going
  for (let f = 1; f <= 120; f++) stepHeadCloth(C, mat(0, f * 0.02, 0, 0), 1 / 60);
  nodeOffsets(C, off);
  for (let i = 0; i < C.n; i++) assert.ok(mag(i) < 2e-4, `steady: ${mag(i)}`);
  // a quick turn (0.6 rad in 0.1 s) then held: the loose nodes lag more than the tight, swing past, settle
  let loose = -1, tight = -1;
  for (let i = 0; i < C.n; i++) {
    if (loose < 0 || C.loose[i] > C.loose[loose]) loose = i;
    if (tight < 0 || C.loose[i] < C.loose[tight]) tight = i;
  }
  assert.ok(C.loose[loose] > 0.6 && C.loose[tight] < 0.06);
  let maxL = 0, maxT = 0, signs = new Set(), x0 = 2.4;
  const trace = [];
  for (let f = 0; f < 240; f++) {
    const yaw = Math.min(1, f / 6) * 0.6;
    stepHeadCloth(C, mat(yaw, x0, 0, 0), 1 / 60);
    nodeOffsets(C, off);
    maxL = Math.max(maxL, mag(loose)), maxT = Math.max(maxT, mag(tight));
    if (f > 6 && mag(loose) > 5e-4) signs.add(Math.sign(off[loose * 3] + off[loose * 3 + 2]));
    trace.push(off[loose * 3]);
  }
  assert.ok(maxL > 4 * maxT, `the loose skin lags further (${maxL.toFixed(4)} vs ${maxT.toFixed(4)})`);
  assert.ok(maxL > 0.004, `a visible swing: ${maxL.toFixed(4)} m`);
  assert.equal(signs.size, 2, 'it swings past (overshoot) before it settles');
  nodeOffsets(C, off);
  for (let i = 0; i < C.n; i++) assert.ok(mag(i) < 1e-4, `settled: ${mag(i)}`);
  // a teleport: no swing of it
  stepHeadCloth(C, mat(0.6, 40, 0, 0), 1 / 60);
  nodeOffsets(C, off);
  for (let i = 0; i < C.n; i++) assert.ok(mag(i) < 1e-9);
});

test('the pull: the skin drawn to the mouse, never too far, the stiffer the less; let go it springs back; stable at any stiffness', () => {
  const pos = ball(), N = clothNodes(pos, pos.length / 3, P1), M = mat();
  const pulled = (s) => {
    const C = setStiffness(makeHeadCloth(N), s);
    stepHeadCloth(C, M, 1 / 60);
    const i = grabNode(C, [0, -0.06, 0.08]);
    const at = [C.rest[i * 3], C.rest[i * 3 + 1], C.rest[i * 3 + 2]];
    pullTo(C, i, [at[0], at[1] - 0.03, at[2] + 0.03]);
    for (let f = 0; f < 120; f++) stepHeadCloth(C, M, 1 / 60);
    const off = nodeOffsets(C);
    const d = Math.hypot(off[i * 3], off[i * 3 + 1], off[i * 3 + 2]);
    // its neighbours drawn with it (cloth), a node across the head not
    const j = grabNode(C, [0, 0.1, 0]);
    const far = Math.hypot(off[j * 3], off[j * 3 + 1], off[j * 3 + 2]);
    const k = grabNode(C, [at[0] + 0.02, at[1], at[2]]);
    const nb = Math.hypot(off[k * 3], off[k * 3 + 1], off[k * 3 + 2]);
    letGo(C);
    for (let f = 0; f < 240; f++) stepHeadCloth(C, M, 1 / 60);
    const back = Math.max(...nodeOffsets(C).map(Math.abs));
    return { d, far, nb, back, C };
  };
  const soft = pulled(HEAD_CLOTH.stiffness.min), mid = pulled(1), hard = pulled(HEAD_CLOTH.stiffness.max);
  assert.ok(mid.d > 0.01 && mid.d <= HEAD_CLOTH.pull.max + 1e-6, `pulled ${mid.d.toFixed(4)} m`);
  assert.ok(mid.nb > 0.2 * mid.d && mid.far < 0.05 * mid.d, `the patch round it with it (${mid.nb.toFixed(4)}), not the far side (${mid.far.toFixed(5)})`);
  assert.ok(soft.d > mid.d && mid.d > hard.d, `the stiffer the less: ${soft.d.toFixed(4)} > ${mid.d.toFixed(4)} > ${hard.d.toFixed(4)}`);
  for (const r of [soft, mid, hard]) assert.ok(r.back < 1e-4, `springs back: ${r.back}`);
  // far past what it stands: capped at the rules' max; a long frame and the stiffest: no blow-up
  const C = setStiffness(makeHeadCloth(N), HEAD_CLOTH.stiffness.max);
  stepHeadCloth(C, M, 1 / 60);
  pullTo(C, 0, [1, 1, 1]);
  for (let f = 0; f < 30; f++) stepHeadCloth(C, mat(f * 0.2), 0.1);
  const off = nodeOffsets(C);
  for (const v of off) assert.ok(Number.isFinite(v));
  for (let i = 0; i < C.n; i++) assert.ok(Math.hypot(off[i * 3], off[i * 3 + 1], off[i * 3 + 2]) <= HEAD_CLOTH.pull.max + 1e-5);
});

test('the binding: up to four nodes a vertex, summing to one, so the skin moved whole moves its vertices whole; the shake', () => {
  const pos = ball(), n = pos.length / 3, N = clothNodes(pos, n, P1), B = bindSkin(N, pos, n, P1);
  assert.equal(B.count, n, 'every vertex bound');
  for (let v = 0; v < B.count; v++) {
    let s = 0;
    for (let q = 0; q < 4; q++) s += B.w[v * 4 + q];
    assert.ok(Math.abs(s - 1) < 1e-5);
  }
  const off = new Float32Array(N.n * 3).map((_, i) => [0.001, -0.002, 0.003][i % 3]);
  const o = skinOffsets(B, off);
  for (let v = 0; v < B.count; v++) assert.ok(Math.abs(o[v * 3] - 0.001) < 1e-6 && Math.abs(o[v * 3 + 1] + 0.002) < 1e-6 && Math.abs(o[v * 3 + 2] - 0.003) < 1e-6);
  const S = H.shake;
  assert.equal(shakeAt(-0.1, S), 0);
  assert.equal(shakeAt(S.time + 0.01, S), 0);
  let mx = 0, zc = 0, last = 0;
  for (let t = 0; t < S.time; t += 0.002) {
    const a = shakeAt(t, S);
    mx = Math.max(mx, Math.abs(a));
    if (a * last < 0) zc++;
    last = a;
  }
  assert.ok(mx <= S.amp && mx > 0.6 * S.amp && Math.abs(zc - 2 * S.freq * S.time) <= 2, `${zc} crossings`);
});

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));

test('the ICT head: its face and neck bound (not the eyes, teeth, gums), none at the neck\'s foot, kept through the shapes, back exactly at rest', () => {
  const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
  const h = new IctHead(D, { BI });
  const g = h.geometry, P = g.getAttribute('position').array, P0 = P.slice();
  const Hh = h.H, end = h.skinEnd;
  const t0 = performance.now();
  const sc = (h.skinCloth = new SkinCloth({
    geometry: g, pos: Hh, n: end, P: H, rest: h.P0, tri: D.idx,
    frames: (idx) => {
      const F = new Float32Array(idx.length * 9), f = {};
      idx.forEach((i, j) => (neckFrameOf(Hh[i * 3 + 1], Hh[i * 3 + 2], f), F.set(f.x, j * 9), F.set(f.y, j * 9 + 3), F.set(f.z, j * 9 + 6)));
      return F;
    },
    scale: (i) => Math.min(1, Math.max(0, (h.P0[i * 3 + 1] - NECK_FOOT.top - 0.004) / 0.03)),
  }));
  console.log(`# the ICT head's skin: ${sc.C.n} nodes, ${sc.B.count} vertices, ${sc.C.links.length / 3} links, made in ${(performance.now() - t0).toFixed(0)} ms`);
  assert.ok(sc.C.n > 200 && sc.C.n < 2500 && sc.B.count > 0.9 * end);
  for (const i of sc.B.idx) assert.ok(i < end, 'only the skin');
  // a shake: the head's matrix turned back and forth (its own frame at the origin)
  const M = new THREE.Matrix4(), S = H.shake;
  let max = 0, seam = 0;
  const t1 = performance.now();
  for (let f = 0; f < 60; f++) {
    M.makeRotationY(shakeAt(f / 60, S)).setPosition(0, 1.6, 0);
    max = Math.max(max, sc.step(M, 1 / 60));
    for (let i = 0; i < D.n; i++) if (h.P0[i * 3 + 1] <= NECK_FOOT.top && (P[i * 3] !== P0[i * 3] || P[i * 3 + 1] !== P0[i * 3 + 1])) seam++;
  }
  console.log(`# 60 frames of a shake: ${((performance.now() - t1) / 60).toFixed(2)} ms a frame, ${max.toFixed(4)} m at most`);
  assert.equal(seam, 0, 'the seam untouched');
  assert.ok(max > 0.002, `the loose skin moves: ${max.toFixed(4)}`);
  // the jowls moved further than the forehead
  const dAt = (sel) => {
    let s = 0, c = 0;
    for (let j = 0; j < sc.B.count; j++) {
      const i = sc.B.idx[j];
      if (!sel(Hh[i * 3], Hh[i * 3 + 1], Hh[i * 3 + 2])) continue;
      s += Math.hypot(P[i * 3] - P0[i * 3], P[i * 3 + 1] - P0[i * 3 + 1], P[i * 3 + 2] - P0[i * 3 + 2]), c++;
    }
    return s / Math.max(1, c);
  };
  // (mid-swing: the head stopped, a frame on)
  M.makeRotationY(0).setPosition(0, 1.6, 0);
  sc.step(M, 1 / 60);
  const jowl = dAt((x, y, z) => Math.abs(x) > 0.04 && y < -0.07 && y > -0.1 && z > 0.02), brow = dAt((x, y, z) => y > 0.05 && z > 0.06);
  assert.ok(jowl > 3 * brow, `the jowls swing (${jowl.toFixed(5)}) more than the forehead (${brow.toFixed(5)})`);
  // the face's shapes over it, mixed and back to rest: its moves kept (IctHead.mix's reapply)
  const moved = P.slice(), w = new Float32Array(D.exprs.length);
  w[0] = 0.8;
  h.mix(w);
  h.mix(new Float32Array(D.exprs.length));
  let drift = 0;
  for (let k = 0; k < P.length; k++) drift = Math.max(drift, Math.abs(P[k] - moved[k]));
  assert.ok(drift < 1e-5, `kept through the shapes: ${drift}`);
  // settled and taken off: the rest exactly
  for (let f = 0; f < 300; f++) sc.step(M, 1 / 60);
  sc.dispose();
  let back = 0;
  for (let k = 0; k < P.length; k++) back = Math.max(back, Math.abs(P[k] - P0[k]));
  assert.ok(back < 2e-5, `back at rest (float32's sums of many frames): ${back}`);
});

test('the dog\'s head: its skull and muzzle sculpted, the nose dark and wet, the flews and ears loose and thrown by a shake', () => {
  const prims = dogHeadPrims(DOGM);
  assert.ok(prims.length > DOGM.prims.length, 'the mirrored masses laid out');
  const nose = prims.find((p) => p.bare > 1.5 && p.c && p.c[2] > 0.17);
  assert.ok(nose && Math.max(...nose.col) < 0.05, 'the nose: dark, wet');
  const D = buildDogHead(DOGM), M = D.sculpt;
  assert.ok(M.vertices > 5000 && M.vertices < 60000, `${M.vertices} vertices`);
  // the nose's leather: its vertices dark and wet (bare 2: glossy in the coat's shader)
  let dark = 0, tip = 0;
  for (let v = 0; v < M.vertices; v++) {
    if (M.position[v * 3 + 2] < 0.195) continue;
    tip++;
    if (M.color[v * 3] < 0.05 && M.bare[v] > 1.5) dark++;
  }
  assert.ok(tip > 20 && dark > 0.8 * tip, `the nose dark and wet: ${dark}/${tip}`);
  // the coat's hair over the skull, none on the nose
  let furTop = 0;
  for (let v = 0; v < M.vertices; v++) if (M.position[v * 3 + 1] > 0.07) furTop += M.fur[v] > 0.003 ? 1 : 0;
  assert.ok(furTop > 50);
  // the loose and the tight nodes; a shake throws the flews and ears, the crown hardly moves
  const C = D.skin.C, off = new Float32Array(C.n * 3);
  const sel = (f) => [...Array(C.n).keys()].filter((i) => f(C.rest[i * 3], C.rest[i * 3 + 1], C.rest[i * 3 + 2]));
  const flews = sel((x, y, z) => Math.abs(x) > 0.035 && y < -0.04 && z > 0.08), crown = sel((x, y, z) => y > 0.06);
  assert.ok(flews.length > 5 && crown.length > 5);
  D.update(1 / 60);
  D.shake();
  let mf = 0, mc = 0;
  for (let f = 0; f < 90; f++) {
    D.update(1 / 60);
    nodeOffsets(C, off);
    for (const i of flews) mf = Math.max(mf, Math.hypot(off[i * 3], off[i * 3 + 1], off[i * 3 + 2]));
    for (const i of crown) mc = Math.max(mc, Math.hypot(off[i * 3], off[i * 3 + 1], off[i * 3 + 2]));
  }
  assert.ok(mf > 0.015 && mf > 4 * mc, `the flews thrown (${mf.toFixed(4)} m), the crown not (${mc.toFixed(4)})`);
  for (let f = 0; f < 300; f++) D.update(1 / 60);
  nodeOffsets(C, off);
  assert.ok(Math.max(...off.map(Math.abs)) < 1e-4, 'settled after');
});

test('the head editor: human.html mounts it (ui/headClothLab.js) and steps it each frame; the query documented', () => {
  const html = readFileSync(new URL('../human.html', import.meta.url), 'utf8');
  assert.match(html, /import \{ mountHeadCloth \} from '\.\/src\/ui\/headClothLab\.js'/);
  assert.match(html, /headCloth\.update\(dt\)/);
  assert.match(html, /clothHead=dog/);
  const ui = readFileSync(new URL('../src/ui/headClothLab.js', import.meta.url), 'utf8');
  for (const k of ['skinStiff', 'skinShake', 'skinPull', 'clothHead']) assert.ok(ui.includes(k), k);
});
