// The model pipeline (FEAT-330, the AAA plan's A8): objects/meshOpt.js (reindexing, vertex-cache order, quantisation),
// the library's own simplifier for the rungs (objects/lod.js simplifyMesh: objects/decimate.js), both loaders reading the
// optimised files back (objects/glbRead.js readGlbMesh, models/meshTools.js parseModel), the texture rungs by tier
// (render/pbrScans.js scanRung) and scripts/optimizeModels.mjs --check over the library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {
  quantizeSnorm, dequantizeSnorm, quantizeUnorm, dequantizeUnorm, optimizeVertexCache, acmr, optimizeGlb, verifyOptimized, isOptimizedGlb, glbStats, keptOrderGlb, drawnInRuns,
} from '../src/objects/meshOpt.js';
import { readGlbMesh, readGlb } from '../src/objects/glbRead.js';
import { writeGlb } from '../src/objects/glb.js';
import { simplifyMesh } from '../src/objects/lod.js';
import { parseModel } from '../src/models/meshTools.js';
import { scanRung } from '../src/render/pbrScans.js';
import { checkLibrary } from '../scripts/optimizeModels.mjs';

const R = JSON.parse(fs.readFileSync(new URL('../src/files/rules/modelPipeline.json', import.meta.url), 'utf8'));

/** A grid of n × n quads on y = 0 over [-1, 1]², a uv seam down its middle (the two halves' uv apart), two regions. */
function grid(n, { y = (x, z) => 0.15 * Math.sin(x * 3) * Math.cos(z * 2) } = {}) {
  const pos = [], uv = [], idx = [], reg = [];
  const id = new Map();
  const vert = (i, j, half) => {
    const k = `${i},${j},${half}`;
    if (!id.has(k)) {
      const x = -1 + (2 * i) / n, z = -1 + (2 * j) / n;
      id.set(k, pos.length / 3);
      pos.push(x, y(x, z), z);
      uv.push(half ? 0.5 + i / n / 2 : i / n / 2, j / n);
    }
    return id.get(k);
  };
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const half = i >= n / 2 ? 1 : 0;
      const a = vert(i, j, half), b = vert(i + 1, j, half), c = vert(i + 1, j + 1, half), d = vert(i, j + 1, half);
      idx.push(a, c, b, a, d, c);
      reg.push(j < n / 2 ? 0 : 1, j < n / 2 ? 0 : 1);
    }
  return {
    pos: Float32Array.from(pos), uv: Float32Array.from(uv), idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), col: null,
    regions: [{ name: 'Near', color: '#886644', material: 'wood' }, { name: 'Far', color: '#446688', material: 'steel' }],
  };
}
const tri = (ix) => {
  const out = [];
  for (let i = 0; i < ix.length; i += 3) {
    const t = [ix[i], ix[i + 1], ix[i + 2]];
    const m = t.indexOf(Math.min(...t));
    out.push(`${t[m]},${t[(m + 1) % 3]},${t[(m + 2) % 3]}`);
  }
  return out.sort();
};
const bounds = (p) => {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) (b[k] = Math.min(b[k], p[i + k])), (b[k + 3] = Math.max(b[k + 3], p[i + k]));
  return b;
};

test('reindexing keeps every triangle: the vertex-cache order is the same triangles (their winding too), fewer cache misses', () => {
  const G = grid(24);
  // (shuffled: the order a file might come in)
  const nt = G.idx.length / 3;
  const perm = [...Array(nt).keys()];
  let s = 7;
  for (let i = nt - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const shuffled = new Uint32Array(nt * 3);
  perm.forEach((t, k) => shuffled.set(G.idx.subarray(t * 3, t * 3 + 3), k * 3));
  const opt = optimizeVertexCache(shuffled, G.pos.length / 3, R.cacheSize);
  assert.equal(opt.length, shuffled.length);
  assert.deepEqual(tri(opt), tri(shuffled), 'the same triangles, each once, winding kept');
  assert.ok(acmr(opt, R.cacheSize) < acmr(shuffled, R.cacheSize) * 0.6, `${acmr(shuffled, 16)} → ${acmr(opt, 16)}`);
  assert.ok(acmr(opt, R.cacheSize) < 0.9);
  // (a degenerate triangle and an unused vertex: kept and ignored)
  const odd = Uint32Array.from([0, 0, 1, 1, 2, 3, 3, 2, 4]);
  assert.deepEqual(tri(optimizeVertexCache(odd, 9, 16)), tri(odd));
});

test('quantisation round-trips within its tolerance (the functions, and a file through optimizeGlb and back)', () => {
  for (const bits of [8, 16]) {
    const s = Math.pow(2, bits - 1) - 1;
    for (let v = -1; v <= 1; v += 0.0137) assert.ok(Math.abs(dequantizeSnorm(quantizeSnorm(v, bits), bits) - v) <= 0.5 / s + 1e-12);
    assert.equal(quantizeSnorm(2, bits), s);
    assert.equal(dequantizeSnorm(-s - 1, bits), -1, 'the most negative reads as -1');
    for (let v = 0; v <= 1; v += 0.0071) assert.ok(Math.abs(dequantizeUnorm(quantizeUnorm(v, bits), bits) - v) <= 0.5 / (2 * s + 1) + 1e-12);
  }
  const bytes = writeGlb(grid(16), { name: 'grid', crease: 40 });
  const r = optimizeGlb(bytes, R);
  assert.ok(!r.skipped, r.skipped);
  assert.equal(r.quant.POSITION, 'snorm16');
  assert.equal(r.quant.NORMAL, 'snorm8');
  assert.equal(r.quant.TEXCOORD_0, 'unorm16');
  assert.ok(r.bytes.length < bytes.length * 0.75, `${bytes.length} → ${r.bytes.length} bytes`);
  assert.equal(r.after.triangles, r.before.triangles);
  assert.ok(isOptimizedGlb(r.bytes) && !isOptimizedGlb(bytes));
  assert.ok(readGlb(r.bytes).json.extensionsRequired.includes('KHR_mesh_quantization'));
  assert.deepEqual(verifyOptimized(bytes, r.bytes, r.map, R), []);
  // (every point within a step of the grid: half a step, or taken onto the millimetre it is within half a step of, as the
  // engine's own files' points mostly are, readGlbMesh: WP-FIX5; every normal within the rules' angle)
  const A = readGlbMesh(bytes), B = readGlbMesh(r.bytes);
  const h = readGlb(r.bytes).json.nodes[0].scale[0];
  for (let v = 0; v < r.map.length; v++) {
    if (r.map[v] < 0) continue;
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(A.pos[v * 3 + k] - B.pos[r.map[v] * 3 + k]) <= h / 32767 + 1e-6);
    const d = A.nrm[v * 3] * B.nrm[r.map[v] * 3] + A.nrm[v * 3 + 1] * B.nrm[r.map[v] * 3 + 1] + A.nrm[v * 3 + 2] * B.nrm[r.map[v] * 3 + 2];
    assert.ok(d > Math.cos((R.check.normalDeg * Math.PI) / 180));
  }
  // (a mesh made on the millimetre, as a building's: every point read back exactly, so the voxels it fills are the same)
  const mm = grid(16, { y: (x, z) => Math.round(400 * Math.sin(x * 3) * Math.cos(z * 2)) / 1000 });
  for (let i = 0; i < mm.pos.length; i++) mm.pos[i] = Math.round(mm.pos[i] * 1000) / 1000;
  const mb = writeGlb(mm, { name: 'mm', crease: 40 }), mr = optimizeGlb(mb, R);
  const MA = readGlbMesh(mb), MB = readGlbMesh(mr.bytes);
  for (let v = 0; v < mr.map.length; v++) if (mr.map[v] >= 0) for (let k = 0; k < 3; k++) assert.ok(MB.pos[mr.map[v] * 3 + k] === MA.pos[v * 3 + k], `${MB.pos[mr.map[v] * 3 + k]} for ${MA.pos[v * 3 + k]}`);
  // (a second run leaves it; a thin sheet keeps float points)
  assert.equal(optimizeGlb(r.bytes, R).skipped, 'optimised already');
  const sheet = grid(4, { y: (x) => (x > 0 ? 0.001 : 0) });
  assert.equal(optimizeGlb(writeGlb(sheet, { name: 'sheet' }), R).quant.POSITION, 'float');
});

test('a file whose drawing takes its triangles in runs keeps their order (keepOrder; the village house, the docks: WP-FIX5)', () => {
  const bytes = writeGlb(grid(16), { name: 'grid', crease: 40 });
  const r = optimizeGlb(bytes, R, { keepOrder: true });
  assert.ok(!r.skipped && keptOrderGlb(r.bytes) && !keptOrderGlb(optimizeGlb(bytes, R).bytes));
  assert.deepEqual(verifyOptimized(bytes, r.bytes, r.map, R, { keepOrder: true }), []);
  // (each region's k-th triangle the original's k-th, mapped)
  const A = readGlbMesh(bytes), B = readGlbMesh(r.bytes);
  A.regions.forEach((g, k) => assert.deepEqual([...B.regions[k].index], Array.from(g.index, (v) => r.map[v])));
  // (the library's: the village house's file marked, so --check passes only with its runs in order)
  const E = JSON.parse(fs.readFileSync(new URL('../public/library/objects/buildings/village/square-tiles/entry.json', import.meta.url), 'utf8'));
  assert.ok(drawnInRuns(E));
  assert.ok(keptOrderGlb(fs.readFileSync(new URL('../public/library/objects/buildings/village/square-tiles/object.glb', import.meta.url))));
});

test('the simplifier (objects/decimate.js, the rungs\' recipe) hits its target and keeps its borders and uv seam', () => {
  const G = grid(32);
  const nt = G.idx.length / 3;
  for (const ratio of R.rungs.levels.map((l) => l.params.ratio)) {
    const S = simplifyMesh(G, ratio);
    const got = S.idx.length / 3, want = Math.round(nt * ratio);
    assert.ok(got <= want * (1 + R.rungs.targetTolerance) && got >= want * 0.5, `${got} triangles for ${want}`);
    // its outline: every open edge of the simplified mesh lies on the square's border, and the corners are there
    const edges = new Map();
    const P = S.pos;
    const key = (a, b) => [a, b].map((v) => `${P[v * 3].toFixed(5)},${P[v * 3 + 2].toFixed(5)}`).sort().join('|');
    for (let i = 0; i < S.idx.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const e = key(S.idx[i + k], S.idx[i + ((k + 1) % 3)]);
        edges.set(e, (edges.get(e) ?? 0) + 1);
      }
    const on = (x) => Math.abs(Math.abs(x) - 1) < 1e-5;
    for (const [e, n] of edges) {
      if (n !== 1) continue;
      const [[x0, z0], [x1, z1]] = e.split('|').map((q) => q.split(',').map(Number));
      // (an open edge: the square's rim, or the uv seam's line down x = 0 where the halves part)
      assert.ok((on(x0) && on(x1) && x0 === x1) || (on(z0) && on(z1) && z0 === z1) || (Math.abs(x0) < 1e-5 && Math.abs(x1) < 1e-5), `an open edge off the border: ${e}`);
    }
    const b = bounds(S.pos), b0 = bounds(G.pos);
    for (const k of [0, 2, 3, 5]) assert.ok(Math.abs(b[k] - b0[k]) < 1e-6, 'its outline the same');
    // the seam: no triangle spans both halves' uv
    for (let i = 0; i < S.idx.length; i += 3) {
      const us = [0, 1, 2].map((k) => S.uv[S.idx[i + k] * 2]);
      assert.ok(us.every((u) => u <= 0.5 + 1e-6) || us.every((u) => u >= 0.5 - 1e-6), 'a triangle across the uv seam');
    }
    assert.ok(new Set(S.reg).size === 2, 'both regions kept');
  }
});

test('the loaders read an optimised file to the same bounds: readGlbMesh, and three.js\'s GLTFLoader through parseModel', async () => {
  const G = grid(20);
  const bytes = writeGlb(G, { name: 'grid' });
  const r = optimizeGlb(bytes, R);
  const b0 = bounds(readGlbMesh(bytes).pos);
  const b1 = bounds(readGlbMesh(r.bytes).pos);
  for (let k = 0; k < 6; k++) assert.ok(Math.abs(b0[k] - b1[k]) <= R.check.boundsTolerance, `readGlbMesh: ${b0} vs ${b1}`);
  const box = async (data) => {
    const root = await parseModel([{ name: 'o.glb', data }]);
    root.updateMatrixWorld(true);
    let n = 0;
    root.traverse((o) => o.isMesh && (n += (o.geometry.index?.count ?? 0) / 3));
    return { box: new THREE.Box3().setFromObject(root), n, root };
  };
  const A = await box(bytes), B = await box(r.bytes);
  assert.equal(B.n, A.n, 'every triangle');
  for (const k of ['min', 'max']) for (const c of ['x', 'y', 'z']) assert.ok(Math.abs(A.box[k][c] - B.box[k][c]) <= R.check.boundsTolerance, `${k}.${c}`);
  // (read back as the file it was made from: float attributes, its nodes at rest)
  B.root.traverse((o) => {
    if (o !== B.root) assert.ok(o.position.length() === 0 && o.scale.x === 1, 'its move baked in');
    if (o.isMesh) assert.ok(o.geometry.attributes.position.array instanceof Float32Array && !o.geometry.attributes.position.normalized);
  });
  // a library object as the world reads it (render/fileModels.js uses readGlbMesh): its file the pipeline's
  const lib = new URL('../public/library/objects/buildings/brick-house/', import.meta.url);
  const E = JSON.parse(fs.readFileSync(new URL('entry.json', lib), 'utf8'));
  for (const f of [E.main, ...E.lod.levels.map((l) => l.file)]) {
    const b = new Uint8Array(fs.readFileSync(new URL(f, lib)));
    assert.ok(isOptimizedGlb(b), `${f} optimised`);
    const M = readGlbMesh(b);
    const bb = bounds(M.pos);
    assert.ok(bb[4] > 5 && bb[1] > -0.1 && bb[1] < 1, `${f}: a house standing on its base (${bb.map((x) => x.toFixed(2))}; its far rung without its lowest parts)`);
    assert.equal(glbStats(b).bytes, E.files.find((q) => q.name === f).size, 'its entry\'s size');
  }
});

test('texture rungs by tier: the repo\'s 1K unless a larger file is listed and the tier asks for it; WebP only where it decodes', () => {
  const entry = { rungs: { 2048: { albedo: 'albedo-2k.webp', nh: 'nh-2k.jpg' }, 4096: { albedo: 'albedo-4k.webp' } } };
  assert.equal(scanRung('albedo', 1024, entry, { webp: true }), 'albedo.jpg');
  assert.equal(scanRung('albedo', 512, entry, { webp: true }), 'albedo.jpg');
  assert.equal(scanRung('albedo', 2048, entry, { webp: true }), 'albedo-2k.webp');
  assert.equal(scanRung('albedo', 4096, entry, { webp: true }), 'albedo-4k.webp');
  assert.equal(scanRung('albedo', 2048, entry, { webp: false }), 'albedo.jpg', 'no WebP: the 1K file');
  assert.equal(scanRung('nh', 4096, entry, { webp: false }), 'nh-2k.jpg');
  assert.equal(scanRung('arm', 4096, entry, { webp: true }), 'arm.jpg');
  assert.equal(scanRung('albedo', 4096, {}, { webp: true }), 'albedo.jpg', 'none listed (the repo today)');
  const M = JSON.parse(fs.readFileSync(new URL('../assets/textures/manifest.json', import.meta.url), 'utf8'));
  for (const [n, e] of Object.entries(M)) for (const [size, maps] of Object.entries(e.rungs ?? {})) for (const f of Object.values(maps)) assert.ok(fs.existsSync(new URL(`../assets/textures/${n}/${f}`, import.meta.url)), `${n}: its ${size} rung ${f}`);
});

test('--check passes on the library: every file the pipeline can take is optimised, every ladder it should make is there', () => {
  assert.deepEqual(checkLibrary(), []);
});
