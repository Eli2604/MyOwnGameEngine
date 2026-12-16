import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyIndex, fitDrapes, mapPoints, unmapPoints, BONE_NAMES, FIT } from '../src/sim/clothDrape.js';

// AAA-9 (PLAN3 GM): the drapes fitted to the sculpted body as drawn (sim/clothDrape.js fitDrapes): pushed out of the
// body's mesh to their offset, the push spread to the cloth round it, over the garments under them, skinned as the
// skin under them; in the space of a build's bone maps (mapPoints, unmapPoints). The figure's side: clothFigure.test.js.

/** A sphere's mesh (radius R about c): positions, normals, index. */
function sphere(R, c = [0, 0, 0], nu = 48, nv = 24) {
  const pos = [], nrm = [], idx = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const th = (j / nv) * Math.PI, ph = (i / nu) * Math.PI * 2;
      const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      pos.push(c[0] + R * n[0], c[1] + R * n[1], c[2] + R * n[2]);
      nrm.push(...n);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, d = a + nu + 1, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), idx: Uint32Array.from(idx), n: pos.length / 3 };
}
/** A drape-like patch: a grid over the sphere's front at radius r (its edges, weights all on bone b). */
function patch(r, off, b = 1, N = 9, c = [0, 0, 0]) {
  const n = N * N, pos = new Float32Array(n * 3), idx = [], edges = [];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const th = Math.PI / 2 + (j / (N - 1) - 0.5) * 0.9, ph = Math.PI / 2 + (i / (N - 1) - 0.5) * 0.9;
      const k = (j * N + i) * 3;
      pos[k] = c[0] + r * Math.sin(th) * Math.cos(ph);
      pos[k + 1] = c[1] + r * Math.cos(th);
      pos[k + 2] = c[2] + r * Math.sin(th) * Math.sin(ph);
    }
  for (let j = 0; j < N - 1; j++)
    for (let i = 0; i < N - 1; i++) {
      const a = j * N + i;
      idx.push(a, a + N, a + 1, a + 1, a + N, a + N + 1);
    }
  // (wound outward, as a drape's are: sim/clothDrape.js finish)
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, d] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
    const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], v = [pos[d] - pos[a], pos[d + 1] - pos[a + 1], pos[d + 2] - pos[a + 2]];
    const nz = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (nz[0] * (pos[a] - c[0]) + nz[1] * (pos[a + 1] - c[1]) + nz[2] * (pos[a + 2] - c[2]) < 0) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) (i < N - 1 && edges.push(j * N + i, j * N + i + 1), j < N - 1 && edges.push(j * N + i, (j + 1) * N + i));
  const si = new Uint8Array(n * 4).fill(0), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) (si[i * 4] = b), (sw[i * 4] = 1);
  return { n, pos, nrm: new Float32Array(n * 3), idx: Uint32Array.from(idx), edges: Uint32Array.from(edges), si, sw, depth: new Float32Array(n), live: new Float32Array(n), pin: new Uint8Array(n), off, seams: new Float64Array(0) };
}
const radius = (D, i, c = [0, 0, 0]) => Math.hypot(D.pos[i * 3] - c[0], D.pos[i * 3 + 1] - c[1], D.pos[i * 3 + 2] - c[2]);
const bodyOf = (S, bone = 0) => {
  const si = new Uint8Array(S.n * 4), sw = new Float32Array(S.n * 4);
  for (let i = 0; i < S.n; i++) (si[i * 4] = bone), (sw[i * 4] = 1);
  return { si, sw };
};

test('a garment in the body is pushed out to its offset over the body as drawn, the push spread smoothly; one clear of it is left alone', () => {
  const S = sphere(0.1), W = bodyOf(S);
  const B = bodyIndex(S.pos, S.nrm, S.idx, W.si, W.sw);
  // a shirt 8 mm into a belly the drape's field did not know
  const D = patch(0.092, 0.005);
  const [F] = fitDrapes([D], B);
  assert.notEqual(F, D, 'a new drape');
  assert.equal(D.pos[0], patch(0.092, 0.005).pos[0], 'the input untouched');
  for (let i = 0; i < F.n; i++) assert.ok(radius(F, i) >= 0.1 + 0.005 - 0.0012, `vertex ${i} at ${radius(F, i).toFixed(4)} (the body 0.1, its offset 0.005)`);
  assert.ok(F.fit.pushed === F.n && F.fit.maxPush > 0.012 && F.fit.maxPush < 0.015, `pushed ${F.fit.pushed}, at most ${F.fit.maxPush}`);
  // its normals out, its depth grown by the push
  assert.ok(F.nrm[40 * 3 + 2] > 0.9 || F.nrm[40 * 3 + 2] < -0.9, 'normals made again');
  assert.ok(F.depth[40] > 0.012);
  // a jacket 3 cm out: not moved
  const J = patch(0.13, 0.008);
  const [G] = fitDrapes([J], B);
  for (let i = 0; i < G.n; i++) assert.ok(Math.abs(radius(G, i) - 0.13) < 1e-6);
  assert.equal(G.fit.pushed, 0);
  // the spread: one vertex in (a dent of the body under one point) lifts the cloth round it a share per edge
  const P = patch(0.1 + 0.005 + FIT.near * 0.5, 0.005);
  const mid = 40;
  for (let q = 0; q < 3; q++) P.pos[mid * 3 + q] *= 0.09 / radius(P, mid);
  const [Q] = fitDrapes([P], B);
  assert.ok(radius(Q, mid) >= 0.104, 'the dented vertex out');
  assert.ok(Q.fit.pushed > 1, `its neighbours lifted with it (${Q.fit.pushed} pushed)`);
});

test('layers: the garment over another is fitted over it as fitted, not through it', () => {
  const S = sphere(0.1), W = bodyOf(S);
  const B = bodyIndex(S.pos, S.nrm, S.idx, W.si, W.sw);
  const shirt = patch(0.095, 0.005), jacket = patch(0.1035, 0.011);
  const [s, j] = fitDrapes([shirt, jacket], B);
  for (let i = 0; i < s.n; i++) assert.ok(radius(j, i) > radius(s, i) + 0.002, `the jacket ${radius(j, i).toFixed(4)} over the shirt ${radius(s, i).toFixed(4)}`);
});

test('skinned as the skin under it near the body (a jacket near its own offset), its own further out; a live panel keeps its own', () => {
  const S = sphere(0.1), W = bodyOf(S, 0); // the body all hips (0)
  const B = bodyIndex(S.pos, S.nrm, S.idx, W.si, W.sw);
  const near = patch(0.105, 0.005, 2), far = patch(0.105 + FIT.skinOut + 0.01, 0.005, 2);
  const [a] = fitDrapes([near], B);
  for (let i = 0; i < a.n; i++) assert.ok(a.si[i * 4] === 0 && a.sw[i * 4] > 0.99, `vertex ${i}: the skin's bone (${a.si[i * 4]}: ${a.sw[i * 4]})`);
  assert.equal(a.fit.skinned, a.n);
  const [b] = fitDrapes([far], B);
  for (let i = 0; i < b.n; i++) assert.ok(b.si[i * 4] === 2 && b.sw[i * 4] === 1, 'its own weights out of reach of the skin');
  const L = patch(0.105, 0.005, 2);
  L.live.fill(1);
  const [c] = fitDrapes([L], B);
  for (let i = 0; i < c.n; i++) assert.equal(c.si[i * 4], 2, 'a live panel its own');
  // between: blended, summing to 1
  const mid = patch(0.105 + (FIT.skinIn + FIT.skinOut) / 2, 0.005, 2);
  const [m] = fitDrapes([mid], B);
  const w = (i, bone) => [0, 1, 2, 3].reduce((s, k) => s + (m.si[i * 4 + k] === bone ? m.sw[i * 4 + k] : 0), 0);
  assert.ok(w(40, 0) > 0.2 && w(40, 2) > 0.2 && Math.abs(w(40, 0) + w(40, 2) - 1) < 1e-5, `blended ${w(40, 0)} / ${w(40, 2)}`);
  // a jacket at its own offset over the skin (3 cm out) skinned as the skin too: it moves with the shirt under it
  const [j] = fitDrapes([patch(0.13, 0.03, 2)], B);
  for (let i = 0; i < j.n; i++) assert.ok(j.si[i * 4] === 0 && j.sw[i * 4] > 0.99, 'a jacket at its offset: the skin’s bone');
});

test("a build's bone maps: points mapped and back; the fit made where the maps put the body and the cloth", () => {
  const nb = BONE_NAMES.length;
  const M = new Float64Array(nb * 9), t = new Float64Array(nb * 3);
  for (let b = 0; b < nb; b++) {
    M.set([1.1 + b * 0.01, 0.02, 0, 0, 0.92, 0.03, 0.01, 0, 1.05], b * 9);
    t.set([0.01 * b, -0.04, 0.002 * b], b * 3);
  }
  const maps = { M, t };
  const P = Float32Array.from([0.1, 1.2, 0.05, -0.2, 0.6, 0.1, 0, 1.6, 0.02]);
  const si = Uint8Array.from([0, 1, 0, 0, 3, 11, 0, 0, 4, 0, 0, 0]), sw = Float32Array.from([0.7, 0.3, 0, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0]);
  const Q = mapPoints(P, si, sw, maps);
  assert.ok(Math.abs(Q[1] - (0.7 * (0.92 * 1.2 + 0.03 * 0.05 - 0.04) + 0.3 * (0.92 * 1.2 + 0.03 * 0.05 - 0.04))) < 1e-6);
  const back = unmapPoints(Q, si, sw, maps);
  for (let i = 0; i < P.length; i++) assert.ok(Math.abs(back[i] - P[i]) < 1e-5, `back ${back[i]} ${P[i]}`);
  // the body (bone 0) mapped wider than the cloth's bone (1) carries it: the cloth fitted where they meet
  const S = sphere(0.1), W = bodyOf(S, 0);
  const M2 = new Float64Array(nb * 9), t2 = new Float64Array(nb * 3);
  for (let b = 0; b < nb; b++) M2.set([1, 0, 0, 0, 1, 0, 0, 0, 1], b * 9);
  M2.set([1.15, 0, 0, 0, 1.15, 0, 0, 0, 1.15], 0); // the body's bone: 15 % larger about the middle
  const maps2 = { M: M2, t: t2 };
  const B = bodyIndex(S.pos, S.nrm, S.idx, W.si, W.sw, undefined, maps2);
  const D = patch(0.108, 0.005, 1); // clear of the body at rest, inside it once mapped (0.115)
  D.si.fill(1);
  for (let i = 0; i < D.n; i++) (D.sw[i * 4] = 1), (D.sw[i * 4 + 1] = D.sw[i * 4 + 2] = D.sw[i * 4 + 3] = 0);
  const [F] = fitDrapes([D], B, maps2);
  const Fm = mapPoints(F.pos, F.si, F.sw, maps2);
  for (let i = 0; i < F.n; i++) assert.ok(Math.hypot(Fm[i * 3], Fm[i * 3 + 1], Fm[i * 3 + 2]) >= 0.115 + 0.005 - 0.0012, `vertex ${i} mapped at ${Math.hypot(Fm[i * 3], Fm[i * 3 + 1], Fm[i * 3 + 2]).toFixed(4)}`);
  // without the maps it would have been left inside
  const [G] = fitDrapes([D], bodyIndex(S.pos, S.nrm, S.idx, W.si, W.sw));
  assert.equal(G.fit.pushed, 0);
});
