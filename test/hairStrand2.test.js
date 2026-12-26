import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } from '../src/operator/ictHead.js';
import { strandArrays, scalpMask, ictSkull, bodyCapsules } from '../src/operator/hairStrands.js';
import { chainSkin, heightSkin, HairChainSim } from '../src/operator/hairChains.js';
import { fromHead, toHead, toHeadDir, shortGuideArrays, guideField, shellArrays, faceRegions, SHELL_MAX } from '../src/operator/hairBuild.js';
import { HairGuideOverlay } from '../src/operator/hairGuideOverlay.js';
import { resolveGroom } from '../src/sim/groom.js';
import { GUIDE_EDIT, mirrorOf, mirrorClump, mirrorDir, matchGuideEdits } from '../src/sim/hairGuideEdits.js';

// WP-HAIRSTRAND2 (FEAT-374's rest): the strands' overlay skinned as the cards are (long hair over a turned neck drawn where it
// hangs, on the chains where it hangs on them), edits mirrored across the head, short hair given guides whose edits comb and
// lengthen its shells.

const RULES = JSON.parse(readFileSync(new URL('../src/files/rules/hairGuideEdit.json', import.meta.url), 'utf8'));
const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, ictCoeffs(D)), n = D.n, se = skinEndOf(D), I = D.idx;
const P = headToFigure(H, n);
const N = new Float32Array(n * 3);
for (let t = 0; t < I.length; t += 3) {
  const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
  const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
  const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v * 3 + k] += nn[k];
}
for (let i = 0; i < n; i++) {
  const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
  for (let k = 0; k < 3; k++) N[i * 3 + k] /= l;
}
const RAG = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human.ragdoll;
const sm = (i) => scalpMask([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]);
const B = { head: 5, neck: 4, chest: 3, nFig: 6 };
const src = { P, N, I, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), skull: ictSkull(H, se), caps: bodyCapsules(RAG), bones: B };
const LONG = resolveGroom('human', { hair: 'long', hairColour: '#3b2a1a' }, null);
const long = strandArrays(src, LONG, 'long', { seed: 3, guides: true });
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A figure of six bones (3 chest, 4 neck, 5 head, a chain from the chest) in its bind; its neck turned by yaw (rad) about y. */
function figure(yaw = 0) {
  const bones = Array.from({ length: 6 }, (_, i) => Object.assign(new THREE.Bone(), { name: ['hips', 'spine', 'spine2', 'chest', 'neck', 'head'][i] }));
  const root = new THREE.Group();
  root.add(bones[0]);
  const at = [[0, 1.0, 0], [0, 0.1, 0], [0, 0.1, 0], [0, 0.1, 0], [0, 0.2, 0], [0, 0.12, 0]];
  bones.forEach((b, i) => (b.position.set(...at[i]), i && bones[i - 1].add(b)));
  root.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(bones);
  skel.calculateInverses();
  bones[4].rotation.y = yaw;
  root.updateMatrixWorld(true);
  return { root, bones, skel };
}
const skinOf = (b, skel) => new THREE.Matrix4().multiplyMatrices(skel.bones[b].matrixWorld, skel.boneInverses[b]);
const blend = (W, skel, q) => {
  const o = new THREE.Vector3();
  for (const [b, w] of W) o.addScaledVector(new THREE.Vector3(...q).applyMatrix4(skinOf(b, skel)), w);
  return o;
};

test('the overlay skinned as the cards are by height: the crown on the head, the tips below the nape on the chest, not on the head', () => {
  const F = figure(1.0);
  const fig = { looks: {}, skel: F.skel, bones: { head: F.bones[5] }, group: F.root, hair: { boneIdx: () => B, guideSet: () => ({ guides: long.guides, collide: long.collide }) } };
  const ov = new HairGuideOverlay(fig, new THREE.Scene());
  ov.follow(null);
  const head = skinOf(5, F.skel);
  let tested = 0, apart = 0;
  ov.guides.forEach((L, gi) => {
    L.fig.forEach((q, j) => {
      const want = blend(heightSkin(q, B), F.skel, q), got = new THREE.Vector3().fromArray(L.world, j * 3);
      assert.ok(got.distanceTo(want) < 1e-5, `guide ${gi} point ${j} as the cards' skin`);
      tested++;
      if (q[1] < 1.41) apart = Math.max(apart, got.distanceTo(new THREE.Vector3(...q).applyMatrix4(head)));
    });
  });
  assert.ok(tested > 1000);
  assert.ok(apart > 0.05, `the long tips not drawn on the head bone: ${(apart * 100).toFixed(1)} cm apart`);
  // (the lines drawn where the points are)
  const pos = ov.lines.geometry.getAttribute('position');
  const L0 = ov.guides[0];
  assert.ok(Math.abs(pos.getX(0) - L0.world[0]) < 1e-6 && Math.abs(pos.getY(1) - L0.world[4]) < 1e-6);
  ov.dispose();
});

test('on chains: the overlay rides the links of the card mesh drawn now, as its cards do', () => {
  const F = figure(0);
  const ch = long.chains;
  assert.ok(ch, 'long hair hangs on chains');
  const sim = new HairChainSim(ch);
  // (his head turned 50° on his neck: the chains stepped to it)
  F.bones[4].rotation.y = 0.9;
  F.root.updateMatrixWorld(true);
  const fs = (b) => skinOf(b, F.skel).toArray();
  sim.step(1 / 60, fs(5), fs(3), [], 'settle');
  const links = [], inv = [];
  const lg = new THREE.Group();
  F.root.add(lg);
  for (let i = 0; i < ch.K; i++)
    for (let j = 0; j < ch.N; j++) {
      const b = new THREE.Bone();
      b.matrixAutoUpdate = false;
      b.matrix.fromArray(sim.mats, (i * ch.N + j) * 16);
      lg.add(b);
      links.push(b);
      inv.push(new THREE.Matrix4().fromArray(sim.restInverse(i, j)));
    }
  F.root.updateMatrixWorld(true);
  const skel2 = new THREE.Skeleton([...F.skel.bones, ...links], [...F.skel.boneInverses, ...inv]);
  const clump = { visible: true, skeleton: skel2, geometry: { userData: { chains: ch } } };
  const fig = { looks: {}, skel: F.skel, bones: { head: F.bones[5] }, group: F.root, hair: { boneIdx: () => B, clump, guideSet: () => ({ guides: long.guides, collide: long.collide }) } };
  const ov = new HairGuideOverlay(fig, new THREE.Scene());
  assert.equal(ov.skinRig().ch, ch);
  ov.follow(null);
  const figSkin = { 3: fs(3), 4: fs(4), 5: fs(5), nFig: 6 };
  let low = 0;
  ov.guides.forEach((L) =>
    L.fig.forEach((q, j) => {
      const want = sim.skinPoint(q, chainSkin(q, ch, B), figSkin);
      assert.ok(dist(Array.from(L.world.subarray(j * 3, j * 3 + 3)), want) < 1e-4);
      if (q[1] < ch.y0 - 0.05) low++;
    }),
  );
  assert.ok(low > 200, `points on the links tested (${low})`);
  // (a mesh hidden, or without chains: by height on his own skeleton)
  clump.visible = false;
  assert.equal(ov.skinRig().ch, null);
  ov.dispose();
});

test('a drag on the turned head: the pointer\'s step taken back by the picked point\'s own skinning', () => {
  const F = figure(0.8);
  const fig = { looks: {}, skel: F.skel, bones: { head: F.bones[5] }, group: F.root, hair: { boneIdx: () => B, guideSet: () => ({ guides: long.guides, collide: long.collide }) } };
  const ov = new HairGuideOverlay(fig, new THREE.Scene());
  ov.follow(null);
  ov.setRadius(0);
  // (a crown guide's second point: on the head alone)
  const gi = ov.guides.findIndex((L) => L.fig[1][1] > 1.6);
  const L = ov.guides[gi];
  assert.deepEqual(L.sw[1], [[5, 1]]);
  const q = new THREE.Vector3().fromArray(L.world, 3), dir = new THREE.Vector3(0, 0, 1);
  const ray = (o) => new THREE.Ray(q.clone().addScaledVector(dir, -0.5).add(o), dir);
  assert.ok(ov.down(ray(new THREE.Vector3())));
  assert.equal(ov.sel, gi);
  ov.move(ray(new THREE.Vector3(0.01, 0, 0)));
  const E = ov.up();
  const back = new THREE.Vector3(0.01, 0, 0).transformDirection(skinOf(5, F.skel).invert()).multiplyScalar(0.01);
  const want = toHeadDir([back.x, back.y, back.z]);
  for (let m = 0; m < 3; m++) assert.ok(Math.abs(E[0].off[1][m] - want[m]) < 2e-4, 'in the turned head\'s frame');
  ov.dispose();
});

test('mirrored edits: each guide\'s partner across the head; a drag, a width and a reset made on both', () => {
  const G = long.guides;
  const gi = G.findIndex((L) => L.r.h[0] > 0.04 && L.r.h[1] > 0.02);
  const m = mirrorOf(G, gi);
  assert.ok(m >= 0, 'a partner');
  const r = G[gi].r.h, rm = G[m].r.h;
  assert.ok(dist([-r[0], r[1], r[2]], rm) <= RULES.mirror.match);
  assert.ok(rm[0] < 0, 'on the other side');
  const mid = G.findIndex((L) => Math.abs(L.r.h[0]) < RULES.mirror.centre);
  if (mid >= 0) assert.equal(mirrorOf(G, mid), -1, 'one on the middle its own');
  assert.deepEqual(mirrorDir([0.01, 0.02, 0.03]), [-0.01, 0.02, 0.03]);
  assert.deepEqual(mirrorClump(G, [[gi, 1]]), [[m, 1]]);
  assert.equal(GUIDE_EDIT.mirror.on, false, 'off at first');

  let applied = null;
  const fig = { looks: {}, group: { matrixWorld: new THREE.Matrix4() }, hair: { guideSet: () => ({ guides: strandArrays(src, resolveGroom('human', { hair: 'long', hairColour: '#3b2a1a' }, applied ? { v: 1, guides: applied } : null), 'long', { seed: 3, guides: true }).guides, collide: long.collide }) } };
  const ov = new HairGuideOverlay(fig, new THREE.Scene(), { onChange: (E, done) => done && (applied = E) });
  ov.setRadius(0);
  ov.setMirror(true);
  ov.select(gi);
  assert.deepEqual(ov.mclump, [[m, 1]]);
  const q = new THREE.Vector3(...fromHead(G[gi].pts[6])), dir = new THREE.Vector3(0, 0, 1);
  const ray = (dx) => new THREE.Ray(q.clone().add(new THREE.Vector3(dx, 0, -0.5)), dir);
  ov.follow(null);
  assert.ok(ov.down(ray(0)));
  ov.move(ray(0.01));
  const E = ov.up();
  assert.equal(E.length, 2, 'made on both');
  const [a, b] = [E.find((e) => dist(e.at, r) < 1e-3), E.find((e) => dist(e.at, rm) < 1e-3)];
  assert.ok(a && b);
  const j = a.off.length - 1;
  assert.ok(Math.abs(a.off[j][0] + b.off[j][0]) < 2e-4 && Math.abs(a.off[j][1] - b.off[j][1]) < 2e-4 && Math.abs(a.off[j][2] - b.off[j][2]) < 2e-4, 'mirrored: x the other way');
  assert.equal(ov.info().mirrored, 1);
  ov.refresh();
  ov.select(gi);
  ov.setWidth(2);
  assert.equal(ov.edits.filter((e) => e.w === 2).length, 2);
  ov.reset();
  assert.deepEqual(ov.edits, [], 'both reset');
  ov.setMirror(false);
  assert.deepEqual(ov.mclump, []);
  ov.dispose();
});

const SHORT = resolveGroom('human', { hair: 'short' }, null);
test('short hair has guides: as many as the rules say, as long as its shells, off the skull, the same grown again', () => {
  const S = shortGuideArrays(src, SHORT, 'short', { seed: 3 });
  assert.ok(S?.short);
  assert.equal(S.guides.length, RULES.short.count);
  const len = Math.min(SHORT.regions.scalp.len, SHELL_MAX);
  for (const L of S.guides) {
    assert.equal(L.pts.length, RULES.short.segs + 1);
    assert.ok(Math.abs(L.len - len) < 0.01, 'as long as the shells');
    let pl = 0;
    for (let s = 1; s < L.pts.length; s++) pl += dist(L.pts[s], L.pts[s - 1]);
    assert.ok(pl > len * 0.8 && pl < len * 1.3, `its polyline as long: ${pl}`);
    for (const q of L.pts) assert.ok(Math.hypot(...q) >= src.skull.at(q) - 1e-4, 'off the skull');
  }
  const S2 = shortGuideArrays(src, SHORT, 'short', { seed: 3 });
  assert.deepEqual(S2.guides.map((L) => L.r.h), S.guides.map((L) => L.r.h), 'the same guides again');
  assert.equal(shortGuideArrays(src, LONG, 'long', { seed: 3 }), null, 'long hair: strandArrays\' guides');
  assert.equal(shortGuideArrays(src, resolveGroom('human', { hair: 'none' }, null), 'none', { seed: 3 }), null, 'no hair: none');
  // (an edit finds its own guide again, its points moved)
  const at = S.guides[7].r.h, edits = [{ at: at.map((x) => Math.round(x * 1e4) / 1e4), k: 1.3, off: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, -0.008, 0]] }];
  const S3 = shortGuideArrays(src, resolveGroom('human', { hair: 'short' }, { v: 1, guides: edits }), 'short', { seed: 3 });
  assert.equal(S3.guides[7].edit, 0);
  assert.equal(matchGuideEdits(S3.guides, edits).get(7), 0);
  assert.ok(Math.abs(S3.guides[7].len - S.guides[7].len * 1.3) < 1e-6);
});

test('short hair\'s edits drawn by its shells: longer and combed near the edited root, as grown far off; the shells\' key has them', () => {
  // (a cap of scalp round the head's top: figure space, aId 19, radial normals)
  const pos = [], nrm = [], idx = [];
  const nU = 24, nV = 12, R0 = 0.1, c = [0, 0.02, -0.01];
  for (let v = 0; v <= nV; v++)
    for (let u = 0; u <= nU; u++) {
      const th = (v / nV) * (Math.PI / 2), ph = (u / nU) * Math.PI * 2;
      const d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      const h = d.map((x, k) => c[k] + x * R0);
      pos.push(...fromHead(h));
      const f = fromHead(h.map((x, k) => x + d[k])), o = fromHead(h);
      nrm.push(...f.map((x, k) => x - o[k]));
    }
  for (let v = 0; v < nV; v++)
    for (let u = 0; u < nU; u++) {
      const a = v * (nU + 1) + u, b = a + 1, d = a + nU + 1, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  const nv = pos.length / 3;
  const geo = { attributes: { position: { array: new Float32Array(pos), itemSize: 3 }, normal: { array: new Float32Array(nrm), itemSize: 3 }, aId: { array: new Float32Array(nv).fill(19), itemSize: 1 }, skinIndex: { array: new Uint16Array(nv * 4), itemSize: 4 }, skinWeight: { array: new Float32Array(nv * 4).map((_, i) => (i % 4 ? 0 : 1)), itemSize: 4 } }, index: { array: new Uint16Array(idx) } };
  const vi = 4 * (nU + 1) + 3, at = toHead(pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]).map((x) => Math.round(x * 1e4) / 1e4), edits = [{ at, k: 1.25, off: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, -0.01]] }];
  const G1 = resolveGroom('human', { hair: 'short' }, { v: 1, guides: edits });
  const a0 = shellArrays(geo, SHORT, faceRegions(geo), 'short'), a1 = shellArrays(geo, G1, faceRegions(geo), 'short');
  assert.equal(a0.attrs.aHairA[0].length, a1.attrs.aHairA[0].length);
  const A0 = a0.attrs.aHairA[0], A1 = a1.attrs.aHairA[0], D0 = a0.attrs.aHairDir[0], D1 = a1.attrs.aHairDir[0], P0 = a0.attrs.position[0];
  let near = 0, far = 0, turned = 0;
  for (let j = 0; j < A0.length / 4; j++) {
    const h = toHead(P0[j * 3], P0[j * 3 + 1], P0[j * 3 + 2]), d = dist(h, at);
    const dd = dist([D0[j * 4], D0[j * 4 + 1], D0[j * 4 + 2]], [D1[j * 4], D1[j * 4 + 1], D1[j * 4 + 2]]);
    if (d < 0.004) {
      near++;
      assert.ok(A1[j * 4] > A0[j * 4] * 1.15, 'longer near the edit');
      if (dd > 0.05) turned++;
    } else if (d > RULES.short.reach) {
      far++;
      assert.equal(A1[j * 4], A0[j * 4], 'as grown far off');
      assert.ok(dd < 1e-6);
    }
  }
  assert.ok(near > 0 && far > 50);
  assert.ok(turned > 0, 'combed towards the moved tip');
  // (a style that hangs as strands: its edits move its guides, not its shells)
  assert.equal(guideField(resolveGroom('human', { hair: 'long' }, { v: 1, guides: edits }), at, 'long'), null);
  assert.ok(guideField(G1, at, 'short').wgt > 0.99);
  // (the shells' cache key: with short hair's edits; long hair's without)
  assert.notEqual(G1.shapeKey, SHORT.shapeKey);
  assert.equal(G1.key, G1.shapeKey);
  const L1 = resolveGroom('human', { hair: 'long' }, { v: 1, guides: edits });
  assert.equal(L1.shapeKey, resolveGroom('human', { hair: 'long' }, null).shapeKey);
});
