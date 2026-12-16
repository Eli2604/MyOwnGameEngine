import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layersPreset } from '../src/sim/bodyLayers.js';

// A base mesh's basis (its shares of the body's layers) worked out in a worker (PLAN3 GI, ENG-81:
// operator/sculptLayers.js basisLater, operator/fleshBasis.worker.js): the figure wears the average body
// meanwhile, then his bake, the same as made on the main thread.

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
const SL = await import('../src/operator/sculptLayers.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });

// (the worker script run on this thread: its self faked, each message a tick later, cloned as postMessage would)
let to = null;
globalThis.self = { postMessage: (d) => to.onmessage({ data: structuredClone(d) }) };
await import('../src/operator/fleshBasis.worker.js');
const handler = globalThis.self.onmessage;
let sent = 0;
const fake = () => {
  const w = { postMessage: (m) => (sent++, setTimeout(() => ((to = w), handler({ data: structuredClone(m) })), 0)), terminate() {} };
  return w;
};
const tick = () => new Promise((r) => setTimeout(r, 0));

test('the basis in a worker: the average body meanwhile, then his bake, as made on this thread', async () => {
  const was = { ...SL.BASIS_WORKER };
  try {
    // made on this thread first (the reference), then forgotten with a fresh mesh of the same
    SL.clearFlesh();
    SL.BASIS_WORKER.on = false;
    const f0 = new OperatorFigure(A);
    f0.setBody({ layers: layersPreset('obese') });
    const ref = Array.from(f0.lod[0][0].geometry.attributes.position.array);
    // a copy of the base mesh: no basis for it yet
    const A2 = { ...A, person: A.person.map((g) => { const c = g.clone(); c.userData = { ...g.userData }; return c; }) };
    Object.assign(SL.BASIS_WORKER, { on: true, make: fake });
    sent = 0;
    const f = new OperatorFigure(A2), g = new OperatorFigure(A2);
    const base = f.lod[0][0].geometry;
    f.setBody({ layers: layersPreset('obese') });
    g.setBody({ layers: layersPreset('obese') });
    assert.equal(f.lod[0][0].geometry, base, 'the average body while it is worked out');
    assert.ok(SL.basisPending() >= 1);
    const asked = SL.basisPending();
    assert.ok(asked <= A2.person.length + 1, 'one task per base mesh, however many figures wait');
    for (let i = 0; i < 100 && SL.basisPending(); i++) await tick();
    assert.equal(SL.basisPending(), 0);
    assert.equal(sent, asked, 'each sent once');
    for (const x of [f, g]) {
      const m = x.lod[0][0].geometry;
      assert.notEqual(m, base, 'his bake once it is in');
      assert.equal(m.userData.fleshOf, base);
      const P = m.attributes.position.array;
      let d = 0;
      for (let i = 0; i < P.length; i++) d = Math.max(d, Math.abs(P[i] - ref[i]));
      assert.ok(d < 1e-5, `the same as on this thread (${d})`);
    }
    // a third: at once
    const h = new OperatorFigure(A2);
    h.setBody({ layers: layersPreset('obese') });
    assert.notEqual(h.lod[0][0].geometry, base);
    assert.equal(sent, asked, 'nothing asked again');
  } finally {
    Object.assign(SL.BASIS_WORKER, was);
    SL.clearFlesh();
  }
});
