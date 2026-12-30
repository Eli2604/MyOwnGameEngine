#!/usr/bin/env node
/**
 * Where a figure's load ("sculpting…" in human.html) spends its time, in node (WP-SCULPTCACHE, FEAT-453;
 * docs/engine/people/humans-and-archetypes.md, "The build kept between opens"): two opens of the sailor's assets (operator/rig.js loadSailorAssets, as
 * human.html loads them; with the bare body the clothes are fitted to, loadAnatAssets), the first with an empty
 * figure cache (operator/figureCache.js: a store in memory standing in for the browser's IndexedDB), the second
 * reading what the first kept; each open's steps (figureCache.js loadStats) and its total, then whether the second's
 * arrays are the first's to the bit. Then, if asked, the figure built on them (new OperatorFigure, setLooks).
 *
 *   node scripts/figureLoadTimes.mjs                 game level, two opens
 *   node scripts/figureLoadTimes.mjs --lod low       another level
 *   node scripts/figureLoadTimes.mjs --figure        the figure too (its constructor, clothes, looks, first frames)
 *   node scripts/figureLoadTimes.mjs --no-cache      the cache off: as before this package
 *
 * Node's numbers are one thread and no GPU: the page also fetches the files and compiles, but the steps measured here
 * run on the page's thread the same way.
 */
import { MemoryDb } from '../src/ui/store.js';
import { FIGURE_CACHE, LOAD_STATS, loadStats, forgetWarm } from '../src/operator/figureCache.js';

const arg = (k, d = null) => {
  const i = process.argv.indexOf('--' + k);
  return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true;
};
const lod = arg('lod', 'game');
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx, style: {} }) };
if (arg('no-cache')) FIGURE_CACHE.off = true;
else FIGURE_CACHE.db = new MemoryDb('fire-figure', ['derived', 'meta']);

const now = () => performance.now();
/** One open: rig.js afresh (its own asset caches empty: a page opened again), the shared modules as they are. */
async function open(i) {
  for (const k of Object.keys(LOAD_STATS.ms)) delete LOAD_STATS.ms[k], delete LOAD_STATS.n[k];
  for (const k of Object.keys(FIGURE_CACHE.stats)) FIGURE_CACHE.stats[k] = 0;
  forgetWarm();
  const t0 = now();
  const rig = await import(`../src/operator/rig.js?open=${i}`);
  const tImport = now() - t0;
  const t1 = now();
  const A = await rig.loadSailorAssets({ lod, sync: true });
  const tAssets = now() - t1;
  const t2 = now();
  const anat = await rig.loadAnatAssets({ lod, sync: true });
  const tAnat = now() - t2;
  const out = { open: i, importMs: Math.round(tImport), sailorAssetsMs: Math.round(tAssets), anatMs: Math.round(tAnat), steps: loadStats() };
  if (arg('figure')) {
    const { stripKit } = await import('../src/render/bareFigure.js');
    const t3 = now();
    const f = new rig.OperatorFigure(A, { zones: false, loadout: 'unarmed' });
    out.figureMs = Math.round(now() - t3);
    const t4 = now();
    stripKit(f, A);
    f.setLooks({ person: false, skin: 'light', hair: 'short', hairColour: '#3b2a1a', seed: 7 });
    for (let k = 0; k < 3; k++) f.update(1 / 60);
    out.looksMs = Math.round(now() - t4);
  }
  return { out, A, anat };
}
const arraysOf = (A, anat) => {
  const geos = [...A.person, A.carrier, ...(anat ?? []).filter(Boolean)];
  return geos.map((g) => Object.fromEntries(Object.entries(g.attributes).map(([k, a]) => [k, a.array])));
};
const same = (x, y) => x.length === y.length && x.every((g, i) => Object.keys(g).length === Object.keys(y[i]).length && Object.entries(g).every(([k, a]) => y[i][k] && a.length === y[i][k].length && Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(y[i][k].buffer, y[i][k].byteOffset, y[i][k].byteLength))));

const first = await open(1);
// (the cache's writes finish)
await new Promise((r) => setTimeout(r, 50));
const second = await open(2);
for (const r of [first.out, second.out]) {
  console.log(`open ${r.open}: import ${r.importMs} ms, sailor's assets ${r.sailorAssetsMs} ms, bare body ${r.anatMs} ms${r.figureMs != null ? `, figure ${r.figureMs} ms, looks ${r.looksMs} ms` : ''}`);
  console.table(Object.fromEntries(Object.entries(r.steps).map(([k, v]) => [k, v])));
}
console.log(`the second open's arrays the first's to the bit: ${same(arraysOf(first.A, first.anat), arraysOf(second.A, second.anat))}`);
