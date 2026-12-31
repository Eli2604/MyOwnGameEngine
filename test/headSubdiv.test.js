import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BI } from '../src/operator/rig.js';
import { parseIctHead, setIctHead, IctHead, ictSubdiv, ictSubdivRest, ICT_SUBDIV_PARTS, ictWeights } from '../src/operator/ictHead.js';
import { butterflyStencils, refinedArray } from '../src/operator/headSubdiv.js';
import { rungAllows, peopleTier, RUNG } from '../src/render/people.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';

// WP-DISPLACE (FEAT-477 point 8): the close rung's ICT head refined once by the modified butterfly (operator/headSubdiv.js):
// the originals kept (the first n, unmoved), the new vertices on the edges of the face, head and neck, mouth and sockets.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const S = ictSubdiv(D);

const edgeCounts = (idx, keep = () => true) => {
  const E = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    if (!keep(t / 3)) continue;
    for (let e = 0; e < 3; e++) {
      const a = idx[t + e], b = idx[t + ((e + 1) % 3)], k = a < b ? a + ':' + b : b + ':' + a;
      E.set(k, (E.get(k) ?? 0) + 1);
    }
  }
  return E;
};
const bytesOf = (g) => Object.values(g.attributes).reduce((s, A) => s + A.array.byteLength, 0) + (g.index?.array.byteLength ?? 0);

test('the stencils: built once within the budget, every new vertex an affine mix of the originals (weights sum to 1)', () => {
  // (budget: under 1.5 s on this laptop for the stencils, once per page; measured ~0.3 s)
  assert.ok(S.ms < 1500, `stencils ${S.ms.toFixed(0)} ms`);
  assert.equal(S.n, D.n);
  assert.ok(S.m > 40000 && S.m < 45000, `new vertices ${S.m}`);
  for (let j = 0; j < S.m; j++) {
    let s = 0;
    for (let k = S.off[j]; k < S.off[j + 1]; k++) s += S.w[k];
    assert.ok(Math.abs(s - 1) < 1e-5, `stencil ${j} sums to ${s}`);
  }
  // region triangles split in four, the others (gums, teeth, eyes, lashes) kept
  const inP = new Uint8Array(D.n);
  for (const p of D.parts) if (ICT_SUBDIV_PARTS.includes(p.name)) inP.fill(1, p.s, p.s + p.c);
  let reg = 0;
  for (let t = 0; t < D.idx.length; t += 3) if (inP[D.idx[t]] && inP[D.idx[t + 1]] && inP[D.idx[t + 2]]) reg++;
  assert.equal(S.index.length / 3, D.idx.length / 3 + 3 * reg);
});

test('watertight where the original is: the refined region has no new open edge; its boundary (the neck foot) twice as many edges, its vertices unmoved', () => {
  const inP = new Uint8Array(D.n);
  for (const p of D.parts) if (ICT_SUBDIV_PARTS.includes(p.name)) inP.fill(1, p.s, p.s + p.c);
  const isReg = (I) => (t) => (I[t * 3] >= D.n || inP[I[t * 3]]) && (I[t * 3 + 1] >= D.n || inP[I[t * 3 + 1]]) && (I[t * 3 + 2] >= D.n || inP[I[t * 3 + 2]]);
  const E0 = edgeCounts(D.idx, isReg(D.idx)), E1 = edgeCounts(S.index, isReg(S.index));
  const open = (E) => [...E.values()].filter((c) => c === 1).length, odd = (E) => [...E.values()].filter((c) => c > 2).length;
  assert.equal(open(E1), 2 * open(E0), 'each boundary edge split in two, no new hole');
  assert.equal(odd(E1), 0);
  // its boundary vertices: the originals' places exactly; the new ones on the 4-point curve, within 1 mm of their edge's middle
  const P = refinedArray(S, D.pos, 3, 'stencil');
  for (let i = 0; i < D.n * 3; i++) assert.equal(P[i], D.pos[i]);
  for (const [k, c] of E0) {
    if (c !== 1) continue;
    const [a, b] = k.split(':').map(Number);
    const j = [...Array(S.m).keys()].find((q) => (S.a[q] === a && S.b[q] === b) || (S.a[q] === b && S.b[q] === a));
    const d = Math.hypot(...[0, 1, 2].map((c) => P[(D.n + j) * 3 + c] - 0.5 * (D.pos[a * 3 + c] + D.pos[b * 3 + c])));
    assert.ok(d < 0.001, `neck-foot edge ${k}: ${d}`);
  }
});

test('the switch off gives today\'s mesh exactly; on, the first n of every attribute are the originals, skin weights ≤ 4 summing to 1', () => {
  const off = new IctHead(D, { BI }), on = new IctHead(D, { BI, subdiv: 1 });
  assert.equal(off.S, null);
  const R = off.rest.geometry;
  for (const [k, A] of Object.entries(R.attributes)) assert.deepEqual(Array.from(off.geometry.getAttribute(k).array), Array.from(A.array), k);
  assert.equal(off.geometry.index, R.index);
  assert.equal(on.count, D.n + S.m);
  for (const [k, A] of Object.entries(R.attributes)) {
    const B = on.geometry.getAttribute(k);
    assert.equal(B.count, D.n + S.m, k);
    const n = D.n * A.itemSize;
    for (let i = 0; i < n; i++) if (B.array[i] !== A.array[i]) assert.fail(`${k}[${i}] changed`);
  }
  const SW = on.geometry.getAttribute('skinWeight').array, SI = on.geometry.getAttribute('skinIndex').array;
  for (let v = D.n; v < D.n + S.m; v++) {
    const s = SW[v * 4] + SW[v * 4 + 1] + SW[v * 4 + 2] + SW[v * 4 + 3];
    assert.ok(Math.abs(s - 1) < 1e-5, `vertex ${v} weights ${s}`);
    for (let c = 0; c < 4; c++) assert.ok(SW[v * 4 + c] >= 0 && Number.isInteger(SI[v * 4 + c]));
  }
  // ids never a mean of two (an end's own), and the memory: before and after
  const id = on.geometry.getAttribute('aId').array, ids = new Set(Array.from(id.subarray(0, D.n)));
  for (let v = D.n; v < D.n + S.m; v++) assert.ok(ids.has(id[v]));
  const before = bytesOf(R), after = bytesOf(ictSubdivRest(on.rest, D)) + 2 * (D.n + S.m) * 12;
  assert.ok(after < 12e6, `refined head ${(after / 1e6).toFixed(1)} MB (rest ${(before / 1e6).toFixed(1)} MB)`);
  off.dispose();
  on.dispose();
});

test('expressions intact: shapes mixed on the refined copy and refined equal the refined shape; a corrective on the originals is followed', () => {
  const H = new IctHead(D, { BI, subdiv: 1 }), g = H.geometry, n = D.n;
  const F = { A: new Float32Array(16), B: new Float32Array(16), G: new Float32Array(8), T: null, R: null };
  const w = new Float32Array(D.exprs.length);
  for (const name of ['jawOpen', 'mouthSmile_L', 'browInnerUp_R', 'eyeBlink_L']) if (D.byName[name] != null) w[D.byName[name]] = 0.8;
  assert.ok(H.mix(w));
  assert.ok(H.refine());
  const check = (tol) => {
    const p = g.getAttribute('position').array, want = refinedArray(S, p.subarray(0, n * 3), 3, 'stencil');
    let e = 0;
    for (let i = n * 3; i < want.length; i++) e = Math.max(e, Math.abs(p[i] - want[i]));
    assert.ok(e < tol, `max error ${e}`);
    // normals: the rest's plus half of each end's change
    const nn = g.getAttribute('normal').array, N0 = H.N0, M = H.subN0;
    let en = 0;
    for (let j = 0; j < S.m; j += 7) for (let k = 0; k < 3; k++) en = Math.max(en, Math.abs(nn[(n + j) * 3 + k] - (M[(n + j) * 3 + k] + 0.5 * (nn[S.a[j] * 3 + k] - N0[S.a[j] * 3 + k] + nn[S.b[j] * 3 + k] - N0[S.b[j] * 3 + k]))));
    assert.ok(en < 1e-5, `normal error ${en}`);
  };
  check(5e-6);
  // more frames: the shapes' refined deltas made one a call (the others followed by propagation till then), both in step
  const names = ['jawOpen', 'mouthSmile_L', 'browInnerUp_R', 'eyeBlink_L', 'mouthFunnel', 'cheekPuff', 'noseSneer_L'];
  for (let f = 0; f < 12; f++) {
    names.forEach((nm, q) => D.byName[nm] != null && (w[D.byName[nm]] = 0.5 + 0.45 * Math.sin(f * 0.7 + q)));
    H.mix(w);
    H.refine();
    check(5e-6);
  }
  assert.ok(D.subdiv.dz.filter(Boolean).length >= 5, 'deltas made as used');
  // a corrective (as neckBend's, a swelling's) moving some originals by hand
  const p = g.getAttribute('position').array;
  for (let i = 9500; i < 9600; i++) p[i * 3 + 1] += 0.003;
  g.getAttribute('position').needsUpdate = true;
  H.refine();
  check(5e-6);
  // back to rest (IctHead.mix puts the originals back as built, the hand's move with them): exactly the refined rest
  assert.ok(H.mix(new Float32Array(D.exprs.length)));
  H.refine();
  const P0 = ictSubdivRest(H.rest, D).getAttribute('position').array;
  let e = 0;
  for (let i = 0; i < P0.length; i++) e = Math.max(e, Math.abs(p[i] - P0[i]));
  assert.ok(e < 1e-6, `rest error ${e}`);
  // nothing moved: refine does nothing
  assert.equal(H.refine(), false);
  // the face's controls reach it as before (ictWeights by the pose)
  assert.equal(ictWeights(F, D).length, D.exprs.length);
  H.dispose();
});

test('the hidden parts (MakeHuman\'s eyes or teeth) leave the refined index too', () => {
  const H = new IctHead(D, { BI, subdiv: 1 }).setHide(['eyes']);
  const eye = D.parts.find((p) => p.name === 'eyeL'), I = H.geometry.index.array;
  for (let k = 0; k < I.length; k++) assert.ok(!(I[k] >= eye.s && I[k] < eye.s + eye.c));
  assert.ok(I.length > D.idx.length);
  H.setHide([]);
  assert.equal(H.geometry.index.count, S.index.length);
  H.dispose();
});

test('the ladder: refined at the close rung only, by the tier (ultra and high 1, medium, low, lowest 0)', () => {
  const want = { ultra: 1, high: 1, medium: 0, low: 0, lowest: 0 };
  for (const [t, v] of Object.entries(want)) {
    const L = { ...QUALITY_PRESETS[t] }, T = peopleTier(L);
    assert.equal(QUALITY_PRESETS[t].figureLadder.subdiv, v, t);
    assert.equal(rungAllows(RUNG.CLOSE, T, L).subdiv, v, t);
    assert.equal(rungAllows(RUNG.NEAR, T, L).subdiv, 0);
    assert.equal(rungAllows(RUNG.FIGURE, T, L).subdiv, 0);
  }
});

test('the scheme on a closed surface: an octahedron refined stays closed and convex, the originals kept', () => {
  const P = new Float32Array([1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1]);
  const I = new Uint32Array([0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5]);
  const T = butterflyStencils(I, 6);
  assert.equal(T.m, 12);
  assert.equal(T.index.length, 96);
  const Q = refinedArray(T, P, 3, 'stencil');
  for (let j = 0; j < 12; j++) {
    const r = Math.hypot(Q[(6 + j) * 3], Q[(6 + j) * 3 + 1], Q[(6 + j) * 3 + 2]);
    assert.ok(r > Math.SQRT1_2 && r < 1, `edge point radius ${r}`); // (bulged out of the flat midpoint, inside the sphere)
  }
  assert.equal([...edgeCounts(T.index).values()].filter((c) => c !== 2).length, 0);
});
