// The figures' build kept between opens (WP-SCULPTCACHE, FEAT-453; operator/figureCache.js, docs/engine/people/humans-and-archetypes.md, "The build kept between opens"):
// what operator/rig.js works out from the baked sculpt parts at run time (each skinned part's curvature and thinness,
// its skin weights, the seaman's bare feet) is kept in the browser's IndexedDB and read back on the next open. Here a
// store in memory (ui/store.js MemoryDb) stands in for IndexedDB.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryDb } from '../src/ui/store.js';
import { FIGURE_CACHE, FIGURE_CACHE_RULES, LOAD_STATS, inputHash, builderVersion, keepCached, takeCached, warmFigureCache, bound, forgetWarm, loadStats } from '../src/operator/figureCache.js';
import RULES from '../src/files/rules/figureCache.json' with { type: 'json' };

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx, style: {} }) };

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

test('the numbers are the rules file\'s', () => {
  assert.equal(FIGURE_CACHE_RULES.maxMB, RULES.maxMB.v);
  assert.equal(FIGURE_CACHE_RULES.maxEntries, RULES.maxEntries.v);
  assert.ok(FIGURE_CACHE_RULES.maxMB > 0 && FIGURE_CACHE_RULES.maxEntries > 0);
});

test('the key: the inputs\' hash changes with any byte of them, the builder\'s version with its code, its numbers or its v', () => {
  const pos = new Float32Array([0, 1, 2, 3, 4, 5]), idx = new Uint16Array([0, 1, 2]);
  const h = inputHash([pos, idx], 'body');
  assert.equal(inputHash([pos.slice(), idx.slice()], 'body'), h, 'the same inputs: the same hash');
  const p2 = pos.slice();
  p2[4] = Math.fround(4.0000005);
  assert.notEqual(inputHash([p2, idx], 'body'), h, 'one value moved');
  assert.notEqual(inputHash([pos, idx], 'face'), h, 'skinned as another part');
  assert.notEqual(inputHash([pos, new Uint32Array([0, 1, 2])], 'body'), h, 'another type');
  assert.notEqual(inputHash([pos, null, idx], 'body'), h, 'an array missing');
  const f = (x) => x + 1, g = (x) => x + 2;
  const v = builderVersion('skin', 1, [f, { a: 1 }]);
  assert.equal(builderVersion('skin', 1, [f, { a: 1 }]), v);
  assert.notEqual(builderVersion('skin', 1, [g, { a: 1 }]), v, 'its code changed');
  assert.notEqual(builderVersion('skin', 1, [f, { a: 2 }]), v, 'its numbers changed');
  assert.notEqual(builderVersion('skin', 2, [f, { a: 1 }]), v, 'its v bumped');
});

test('an entry is taken only for the inputs it was kept for, once, as a copy taken when it was kept', async () => {
  await withStore(async () => {
    const SI = new Uint16Array([1, 2, 3, 4]);
    await keepCached('skin|v1|mag@0.01', 'in-a', { SI });
    SI[0] = 99; // (the figure changes its arrays afterwards: the kept copy is as it was)
    await warmFigureCache(['skin|v1|mag@0.01']);
    assert.equal(takeCached('skin|v1|mag@0.01', 'in-b'), null, 'other inputs: built');
    await warmFigureCache(['skin|v1|mag@0.01']);
    const v = takeCached('skin|v1|mag@0.01', 'in-a');
    assert.deepEqual([...v.SI], [1, 2, 3, 4]);
    assert.equal(takeCached('skin|v1|mag@0.01', 'in-a'), null, 'taken once');
  });
});

test('bounded: a builder\'s older versions dropped first, then the least recently used, past maxEntries or maxMB', async () => {
  await withStore(async (d) => {
    const R = { maxMB: 1, maxEntries: 3 };
    const put = async (key, used, bytes = 1000) => {
      await d.put('derived', key, { in: 'x', value: { a: new Uint8Array(bytes) } });
      await d.put('meta', key, { key, bytes, used });
    };
    await put('skin|old|a', 1);
    await put('skin|new|a', 10);
    await put('skin|new|b', 5);
    await put('skin|new|c', 20);
    await put('feet|f1|legs', 7);
    await bound(d, R);
    const keys = (await d.keys('meta')).sort();
    assert.ok(!keys.includes('skin|old|a'), 'the older version gone');
    assert.ok(!keys.includes('skin|new|b'), 'the least recently used gone');
    assert.deepEqual(keys, ['feet|f1|legs', 'skin|new|a', 'skin|new|c']);
    assert.equal(await d.get('derived', 'skin|new|b'), null, 'its arrays gone with it');
    // warming notes the use: what was read is kept over what was not
    await warmFigureCache(['feet|f1|legs']);
    assert.ok((await d.get('meta', 'feet|f1|legs')).used > 1000, 'used now');
    // by size: 1 MB at most
    await put('skin|new|big', 30, 900 * 1024);
    await put('skin|new|big2', 40, 900 * 1024);
    await bound(d, { maxMB: 1, maxEntries: 99 });
    const k2 = await d.keys('meta');
    assert.ok(k2.includes('skin|new|big2') && !k2.includes('skin|new|big'), 'the older big one dropped');
    assert.ok(k2.includes('feet|f1|legs'), 'the one just read kept');
  });
});

/** One open of human.html's assets: rig.js afresh (its asset caches empty), the cache's store kept. */
async function open(i) {
  for (const k of Object.keys(LOAD_STATS.ms)) delete LOAD_STATS.ms[k], delete LOAD_STATS.n[k];
  for (const k of Object.keys(FIGURE_CACHE.stats)) FIGURE_CACHE.stats[k] = 0;
  const rig = await import(`../src/operator/rig.js?sculptCacheOpen=${i}`);
  const A = await rig.loadSailorAssets({ lod: 'low', sync: true });
  const anat = await rig.loadAnatAssets({ lod: 'low', sync: true });
  await new Promise((r) => setTimeout(r, 20)); // (the writes)
  return { rig, A, anat, steps: loadStats() };
}

test('the loaders use it: a second open reads the curvature, the weights and the bare feet back, and they are a fresh build\'s to the bit', async () => {
  await withStore(async () => {
    const one = await open(1);
    assert.ok(one.steps.skinA6?.n > 0 && one.steps.skinWeights?.n > 0 && one.steps.bareFeet?.n === 1, 'the first open builds them');
    assert.ok(one.steps.figureCache.kept >= 8, 'and keeps them');
    const two = await open(2);
    assert.equal(two.steps.skinA6, undefined, 'no curvature built');
    assert.equal(two.steps.skinWeights, undefined, 'no weights built');
    assert.equal(two.steps.bareFeet, undefined, 'no bare feet built');
    assert.ok(two.steps.figureCache.hits >= 9, 'read back');
    const geos = (o) => [...o.A.person, o.A.carrier, ...o.anat.filter(Boolean)];
    const g1 = geos(one), g2 = geos(two);
    assert.equal(g1.length, g2.length);
    g1.forEach((g, i) => {
      assert.deepEqual(Object.keys(g2[i].attributes).sort(), Object.keys(g.attributes).sort(), `mesh ${i}: the same attributes`);
      for (const [k, a] of Object.entries(g.attributes)) {
        const b = g2[i].attributes[k];
        assert.equal(b.array.constructor, a.array.constructor, `mesh ${i}.${k}: its type`);
        assert.ok(bits(b.array).equals(bits(a.array)), `mesh ${i}.${k}: the same bits`);
      }
      assert.ok(bits(g2[i].index.array).equals(bits(g.index.array)), `mesh ${i}: its index`);
    });
  });
});

test('off (?figureCache=0, the rules\' on, no store): built as before, nothing kept', async () => {
  const was = FIGURE_CACHE.off;
  FIGURE_CACHE.off = true;
  try {
    assert.equal(await keepCached('skin|v|x', 'i', { a: new Uint8Array(1) }), false);
    assert.equal(takeCached('skin|v|x', 'i'), null);
  } finally {
    FIGURE_CACHE.off = was;
  }
});

test('the clips are baked as they are first read: every name there, each the same clip every read', async () => {
  const { operatorClips } = await import('../src/operator/rig.js');
  const C = operatorClips();
  assert.ok(Object.keys(C).length > 100, 'every name');
  const a = C.idle;
  assert.equal(a.constructor.name, 'AnimationClip');
  assert.equal(C.idle, a, 'kept');
  assert.equal(C.swim_u, C.swim, 'the swim the same clip unarmed');
});
