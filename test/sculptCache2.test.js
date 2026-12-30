// The rest of the figure's build kept between opens (WP-SCULPTCACHE2, FEAT-453; operator/figureCache.js,
// docs/engine/people/humans-and-archetypes.md, "The build kept between opens"): the ICT head at rest on his body
// (ictHead.js ictRest), the close detail's skin on the digit bones (figureDetail.js fineSkin), the hair grown on the ICT
// head and from its worker (hairGroom.js), the clothes' drapes from theirs (clothFigure.js drapesFor). Each builder's
// version is the hash of its modules and all they import (files/figureSculpt.js codeClosureVersion) and its own functions;
// a store in memory (ui/store.js MemoryDb) stands in for IndexedDB. What is taken from it is a fresh build's to the bit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MemoryDb } from '../src/ui/store.js';
import { FIGURE_CACHE, FIGURE_CACHE_RULES, defineBuilder, builderCode, cacheSlot, describe, inputHash, keepCached, readCached, workerCached, warmRecent, forgetWarm, loadStats, LOAD_STATS } from '../src/operator/figureCache.js';
import { codeClosureVersion, forgetSources } from '../src/files/figureSculpt.js';
import RULES from '../src/files/rules/figureCache.json' with { type: 'json' };

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx, style: {} }) };

const { BI } = await import('../src/operator/rig.js');
const { parseIctHead, setIctHead, ictRest, ictRelease, ictRests } = await import('../src/operator/ictHead.js');
const { digitSkinOf, humanDetailRig } = await import('../src/operator/figureDetail.js');
const THREE = await import('three');

const withStore = async (fn) => {
  const was = { db: FIGURE_CACHE.db, off: FIGURE_CACHE.off };
  FIGURE_CACHE.db = new MemoryDb('fire-figure', ['derived', 'meta']);
  FIGURE_CACHE.off = false;
  forgetWarm();
  try {
    return await fn(FIGURE_CACHE.db);
  } finally {
    Object.assign(FIGURE_CACHE, was);
    forgetWarm();
  }
};
const bits = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const sameBits = (a, b) => a.constructor === b.constructor && a.length === b.length && bits(a).equals(bits(b));
const settle = () => new Promise((r) => setTimeout(r, 20));

test('the rules: how many of each builder\'s latest entries are read before a figure is made', () => {
  for (const k of ['ict', 'fine', 'hairIct']) {
    assert.equal(FIGURE_CACHE_RULES.recent[k], RULES.recent[k]);
    assert.ok(FIGURE_CACHE_RULES.recent[k] > 0, k);
  }
  assert.ok(!('_' in FIGURE_CACHE_RULES.recent), 'the note is no builder');
});

test('a builder\'s code: its modules and all they import, on and on; null where its entry cannot be read', async () => {
  const a = await codeClosureVersion(['operator/ictHead.js']);
  assert.ok(a, 'readable in node');
  assert.equal(await codeClosureVersion(['operator/ictHead.js']), a, 'the same code, the same version');
  // (skinA6.js is imported by ictHead.js: its closure is in ictHead's, not the other way round)
  const b = await codeClosureVersion(['operator/skinA6.js']);
  assert.ok(b && b !== a);
  assert.equal(await codeClosureVersion(['operator/noSuchModule.js']), null, 'an entry that is not there: not kept');
  // (a builder's version: its closure, its own functions, its hand-bumped v)
  defineBuilder('testB', { v: 1, sources: ['operator/skinA6.js'], parts: [(x) => x + 1] });
  const v1 = await builderCode('testB');
  defineBuilder('testB', { v: 2, sources: ['operator/skinA6.js'], parts: [(x) => x + 1] });
  const v2 = await builderCode('testB');
  defineBuilder('testB', { v: 2, sources: ['operator/skinA6.js'], parts: [(x) => x + 2] });
  const v3 = await builderCode('testB');
  assert.ok(v1 && v2 && v3 && v1 !== v2 && v2 !== v3, 'its v and its functions in the version');
  forgetSources();
});

test('describe: typed arrays, Maps and Sets by their contents (a hash of two different ones differs)', () => {
  assert.notEqual(describe({ a: new Float32Array([1, 2]) }), describe({ a: new Float32Array([1, 3]) }));
  assert.notEqual(describe({ a: new Float32Array([1, 2]) }), describe({ a: new Float64Array([1, 2]) }));
  assert.notEqual(describe(new Map([[1, 'a']])), describe(new Map([[1, 'b']])));
  assert.equal(describe({ m: new Set([1, 2]) }), describe({ m: new Set([1, 2]) }));
});

test('a worker\'s job: looked up by its whole message and arrays; kept after the worker, read on the next open', async () => {
  await withStore(async () => {
    defineBuilder('testW', { v: 1, sources: ['operator/hairBuild.worker.js'] });
    const pos = new Float32Array([0, 1, 2, 3, 4, 5]);
    const msg = { kind: 'shells', looks: { hair: 'short' }, style: 'short' };
    const S = await workerCached('testW', msg, [pos]);
    assert.ok(S && S.key.startsWith('testW|') && S.value === null, 'nothing kept yet: send it');
    const r = { attrs: { position: [new Float32Array([9, 8, 7]), 3, false] }, index: new Uint16Array([0, 0, 0]), userData: { verts: 1 } };
    await keepCached(S.key, S.inH, r);
    r.attrs.position[0][0] = -1; // (the page's copy changed after: the kept one is as it was)
    forgetWarm();
    const T = await workerCached('testW', { ...msg }, [pos.slice()]);
    assert.deepEqual([...T.value.attrs.position[0]], [9, 8, 7], 'the same job: the worker\'s result, not sent');
    assert.deepEqual(T.value.userData, { verts: 1 });
    const U = await workerCached('testW', { ...msg, style: 'long' }, [pos]);
    assert.equal(U.value, null, 'another job: sent');
    const p2 = pos.slice();
    p2[3] = 3.5;
    assert.equal((await workerCached('testW', msg, [p2])).value, null, 'another face: sent');
  });
});

test('warmRecent: the latest entries of a builder\'s current version read into memory, at most the rules\' number', async () => {
  await withStore(async (d) => {
    defineBuilder('testR', { v: 1, parts: [() => 1] });
    const v = await builderCode('testR');
    const put = async (key, used) => {
      await d.put('derived', key, { in: key.split('|')[2], value: { a: new Uint8Array(4) } });
      await d.put('meta', key, { key, bytes: 4, used });
    };
    await put(`testR|${v}|a`, 1);
    await put(`testR|${v}|b`, 3);
    await put(`testR|${v}|c`, 2);
    await put('testR|older|d', 9);
    await warmRecent({ testR: 2 });
    const was = FIGURE_CACHE.stats.misses;
    assert.ok(await readCached(`testR|${v}|b`, 'b'), 'the latest: read');
    assert.ok(await readCached(`testR|${v}|c`, 'c'), 'the next: read');
    assert.equal(cacheSlot('testR', 'x'), `testR|${v}|x`, 'its version known once worked out');
    assert.equal(FIGURE_CACHE.stats.misses, was);
  });
});

/* ---- the ICT head at rest on a body ---- */
const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
/** A body's top round the neck's foot: rings of a trunk 1.3–1.56 m, its skin (BODY_SKIN_ID) and weights (chest, neck). */
function bodyTop(r0 = 0.07) {
  const nA = 24, ys = [];
  for (let y = 1.3; y <= 1.56; y += 0.02) ys.push(y);
  const n = nA * ys.length, pos = new Float32Array(n * 3), N = new Float32Array(n * 3), SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), id = new Float32Array(n).fill(1), G = new Float32Array(n * 2);
  ys.forEach((y, j) =>
    Array.from({ length: nA }, (_, a) => {
      const i = j * nA + a, t = (a / nA) * Math.PI * 2, r = r0 + (y < 1.46 ? 0.05 * (1.46 - y) * 10 : 0);
      pos.set([Math.sin(t) * r, y, Math.cos(t) * r], i * 3);
      N.set([Math.sin(t), 0, Math.cos(t)], i * 3);
      SI.set([BI.chest, BI.neck, 0, 0], i * 4);
      SW.set([y < 1.45 ? 1 : 0.4, y < 1.45 ? 0 : 0.6, 0, 0], i * 4);
    }),
  );
  return { pos, N, SI, SW, id, G };
}
const specOf = (B) => ({ BI, bodyPos: B.pos, bodyKeep: (i) => B.G[i * 2] < 0.5, bodySkin: { SI: B.SI, SW: B.SW, id: B.id, N: B.N, curv: null, ao: null } });

test('the ICT head at rest: built and kept on the first open, taken on the next, the same to the bit', async () => {
  await withStore(async () => {
    await warmRecent();
    assert.ok(cacheSlot('ict', 'x'), 'the ICT head\'s code read');
    const B = bodyTop();
    for (const R of [...ictRests().values()]) while (ictRests().has(R.key)) ictRelease(R);
    const a = ictRest(D, { ...specOf(B), face: { cheekbones: 0.3 } });
    assert.ok(a.inH && !a.kept, 'built, its inputs hashed');
    await settle();
    const first = Object.fromEntries(Object.entries(a.geometry.attributes).map(([k, v]) => [k, v.array.slice()]));
    const scalars = { moved: a.moved, seam: a.seam, seamShaded: a.seamShaded };
    ictRelease(a);
    assert.ok(!ictRests().has(a.key), 'freed: the page opened again');
    forgetWarm();
    for (const k of Object.keys(LOAD_STATS.ms)) delete LOAD_STATS.ms[k], delete LOAD_STATS.n[k];
    await warmRecent();
    const b = ictRest(D, { ...specOf(bodyTop()), face: { cheekbones: 0.3 } });
    assert.ok(b.kept, 'taken from the cache');
    assert.equal(b.inH, a.inH);
    assert.deepEqual(Object.keys(b.geometry.attributes), Object.keys(first), 'the same attributes, in the same order');
    for (const [k, arr] of Object.entries(first)) assert.ok(sameBits(b.geometry.attributes[k].array, arr), `${k} the same to the bit`);
    assert.deepEqual({ moved: b.moved, seam: b.seam, seamShaded: b.seamShaded }, scalars);
    assert.ok(loadStats().ictKept, 'counted as taken');
    ictRelease(b);
    // (another body, another face: built, not another's taken)
    forgetWarm();
    await warmRecent();
    const c = ictRest(D, { ...specOf(bodyTop(0.075)), face: { cheekbones: 0.3 } });
    assert.ok(!c.kept && c.inH !== a.inH, 'another body: built');
    ictRelease(c);
    const e = ictRest(D, { ...specOf(bodyTop()), face: { cheekbones: 0.5 } });
    assert.ok(!e.kept && e.inH !== a.inH, 'another face: built');
    ictRelease(e);
  });
});

test('the ICT head with the cache off (node without a store): built as before, nothing hashed', () => {
  const was = FIGURE_CACHE.db;
  FIGURE_CACHE.db = null;
  try {
    const R = ictRest(D, { BI, bodyPos: bodyTop().pos, face: { jaw: 0.2 } });
    assert.equal(R.inH, null);
    assert.equal(R.kept, false);
    ictRelease(R);
  } finally {
    FIGURE_CACHE.db = was;
  }
});

/* ---- the close detail's skin on the digit bones ---- */
/** A mesh of a few vertices round each finger's joints, skinned wholly to its hand. */
function handMesh() {
  const R = humanDetailRig(), pos = [], si = [], sw = [], idx = [];
  for (const d of Object.values(R.digits)) {
    if (d.kind === 'toe' || BI[d.parent] == null) continue;
    for (const j of d.joints) {
      const v0 = pos.length / 3;
      for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        pos.push(j.at[0] + dx * j.r * 0.9, j.at[1], j.at[2] + dz * j.r * 0.9);
        si.push(BI[d.parent], 0, 0, 0);
        sw.push(1, 0, 0, 0);
      }
      idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(si), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(sw), 4));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
  return g;
}

test('the close detail\'s skin: built and kept, taken on the next open (another mesh of the same arrays), the same to the bit', async () => {
  await withStore(async () => {
    await warmRecent();
    assert.ok(cacheSlot('fine', 'x'), 'its version known');
    for (const k of Object.keys(LOAD_STATS.ms)) delete LOAD_STATS.ms[k], delete LOAD_STATS.n[k];
    const a = digitSkinOf(handMesh());
    assert.ok(a && a.verts > 0 && a.hand, 'the fingers\' vertices on their joints');
    assert.ok(loadStats().fine && !loadStats().fineKept, 'built');
    await settle();
    forgetWarm();
    await warmRecent();
    const b = digitSkinOf(handMesh());
    assert.ok(loadStats().fineKept, 'taken');
    assert.ok(sameBits(b.geo.attributes.skinIndex.array, a.geo.attributes.skinIndex.array), 'skinIndex the same to the bit');
    assert.ok(sameBits(b.geo.attributes.skinWeight.array, a.geo.attributes.skinWeight.array), 'skinWeight the same to the bit');
    assert.ok(sameBits(b.geo.index.array, a.geo.index.array), 'the index the same');
    assert.deepEqual([b.hand, b.foot, b.verts], [a.hand, a.foot, a.verts]);
    // (one of its positions moved: built)
    forgetWarm();
    await warmRecent();
    const g = handMesh();
    g.attributes.position.array[0] += 0.001;
    const was = LOAD_STATS.n.fine;
    digitSkinOf(g);
    assert.equal(LOAD_STATS.n.fine, was + 1, 'another mesh: built');
  });
});

test('the builders are named where they build (each module defines its own)', async () => {
  await import('../src/operator/hairGroom.js');
  await import('../src/operator/clothFigure.js');
  for (const n of ['ict', 'fine', 'hairIct', 'hairW', 'drape']) assert.ok(await builderCode(n), n + ': its version readable in node');
  assert.ok(inputHash([new Float32Array(3)], 'x'));
});
