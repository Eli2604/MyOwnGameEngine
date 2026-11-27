// The cost of sculpted agents (the sculpting tool's phase 2): node scripts/sculptCost.mjs
// Sculpts the operator at 'game' (near) and 'low' (far) in node, then for 4, 20 and 100 agents of
// their own designs: the bakes (near for the few within NEAR_DETAIL, coarse for the rest), their
// memory, the time to bake them, and a frame's update per man against the plain figure's.
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
const SL = await import('../src/operator/sculptLayers.js');
const { SculptDoc } = await import('../src/sim/bodySculpt.js');
const { sculptBytes } = await import('../src/sim/bodySculpt.js');

const t0 = performance.now();
const G = await loadOperatorAssets({ lod: 'game', sync: true, distant: false });
G.lo = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
console.log(`sculpted game + low in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
const verts = (set) => [...set.person, set.carrier].reduce((s, g) => s + g.attributes.position.count, 0);
console.log(`vertices: near ${verts(G)}, coarse ${verts(G.lo)}`);

/** A design: its own build and a sculpted patch somewhere on the chest. */
function design(i, n) {
  const doc = new SculptDoc();
  for (let k = 0; k < 60; k++) doc.layers[0].field.cell(150 + (i % 20) + (k % 10), 230 + Math.floor(k / 10), 155, true).set([0.002, 0.001 * (i % 5), 0.004]);
  return { layers: { fat: { total: 0.08 + (0.3 * i) / n }, muscle: { all: { v: ((i % 7) / 7) * 1.6 - 0.6, d: 0.5 } } }, sculpt: doc.toJSON() };
}
const rows = [];
for (const n of [4, 20, 100]) {
  SL.clearFlesh();
  const heap0 = process.memoryUsage().heapUsed + process.memoryUsage().arrayBuffers;
  const figs = [];
  const tb = performance.now();
  let saved = 0;
  for (let i = 0; i < n; i++) {
    const f = new OperatorFigure(G);
    f.autoDetail = false;
    // (the nearest four in full detail, as within NEAR_DETAIL of the camera; the rest far)
    if (i >= 4) f.setDetail(false);
    const B = design(i, n);
    saved += sculptBytes(B.sculpt);
    f.setBody(B);
    figs.push(f);
  }
  const bakeMs = performance.now() - tb;
  const M = SL.fleshMemory();
  const heap = process.memoryUsage().heapUsed + process.memoryUsage().arrayBuffers - heap0;
  const plain = Array.from({ length: Math.min(n, 20) }, (_, i) => {
    const f = new OperatorFigure(G);
    f.autoDetail = false;
    if (i >= 4) f.setDetail(false);
    return f;
  });
  const frame = (list) => {
    for (const f of list) f.update(1 / 30);
    const t = performance.now();
    for (let k = 0; k < 20; k++) for (const f of list) f.update(1 / 30);
    return ((performance.now() - t) / 20 / list.length) * 1000;
  };
  const tp = frame(plain), ts = frame(figs.slice(0, plain.length));
  rows.push({ agents: n, designsBaked: M.designs, near: M.near, coarse: M.coarse, bakeMB: +(M.bytes / 1e6).toFixed(2), heapMB: +(heap / 1e6).toFixed(1), bakeMsAll: Math.round(bakeMs), savedBytesPerAgent: Math.round(saved / n), frameUsPerMan: +ts.toFixed(1), plainUsPerMan: +tp.toFixed(1) });
  for (const f of figs) f.setBody(null);
}
console.table(rows);
// one near bake alone
SL.clearFlesh();
const f = new OperatorFigure(G);
f.autoDetail = false;
const tn = performance.now();
f.setBody(design(1, 4));
console.log(`one design near: ${(performance.now() - tn).toFixed(0)} ms, ${(SL.fleshMemory().bytes / 1e6).toFixed(2)} MB`);
