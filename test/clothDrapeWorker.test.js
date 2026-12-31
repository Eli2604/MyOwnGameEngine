import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { templateGarment, normalizeCloth } from '../src/sim/clothPattern.js';
import { drapeCloth } from '../src/sim/clothDrape.js';

// The clothes draped off the main thread (PLAN3 GK, ENG-81): operator/clothFigure.js drapesFor sends a design
// to the drape worker (sim/clothDrape.worker.js) and draws his old painted clothes till it is in; the same
// drapes as on the main thread; one task per design however many wait; the main thread where the worker fails.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { loadOperatorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
const CF = await import('../src/operator/clothFigure.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
await loadAnatAssets({ lod: 'low', sync: true });

const CLOTHES = { g: [templateGarment('tshirt'), templateGarment('trousers'), templateGarment('boots')] };
const COAT = { g: [templateGarment('tshirt'), templateGarment('coat'), templateGarment('boots')] };
const tick = () => new Promise((r) => setTimeout(r, 0));
// (a worker in this thread: the message cloned as postMessage would, the drape made a tick later)
let sent = 0;
const fakeWorker = ({ fail = false } = {}) => {
  const w = {
    postMessage(msg) {
      sent++;
      const m = structuredClone(msg);
      setTimeout(() => {
        if (fail) return w.onerror?.({ message: 'boom', preventDefault() {} });
        const D = drapeCloth(m.cloth, { L: m.L, kit: m.kit });
        w.onmessage({ data: structuredClone({ id: m.id, D, ms: 1 }) });
      }, 0);
    },
    terminate() {},
  };
  return w;
};
const was = { ...CF.DRAPE_WORKER };
const useWorker = (opts) => Object.assign(CF.DRAPE_WORKER, { on: true, make: () => fakeWorker(opts) });

test('the drape in a worker: his painted clothes meanwhile, one task for every figure waiting on the design, then the garments', async () => {
  CF.clearDrapes();
  useWorker();
  sent = 0;
  try {
    const f = new OperatorFigure({ ...A, lo: A });
    const g = new OperatorFigure({ ...A, lo: A });
    f.setLooks({ cloth: CLOTHES });
    g.setLooks({ cloth: CLOTHES });
    assert.equal(f.cloth.items.length, 0, 'nothing draped on this thread');
    assert.ok(!f.cloth.bare, 'his old painted clothes till the drape is in');
    assert.equal(CF.drapesPending(), 1, 'one design asked for');
    assert.equal(sent, 1, 'one task for both men');
    for (let i = 0; i < 50 && CF.drapesPending(); i++) await tick();
    assert.equal(CF.drapesPending(), 0);
    for (const x of [f, g]) {
      assert.equal(x.cloth.items.length, 3, 'his garments on him once it is in');
      assert.ok(x.cloth.bare, 'on his bare body');
      assert.ok(x.cloth.items.every((it) => it.mesh.isSkinnedMesh && it.mesh.skeleton === x.skel));
    }
    assert.equal(f.cloth.items[0].mesh.geometry, g.cloth.items[0].mesh.geometry, 'the drape shared');
    // a third man in the same: from the cache at once
    const h = new OperatorFigure({ ...A, lo: A });
    h.setLooks({ cloth: CLOTHES });
    assert.equal(h.cloth.items.length, 3, 'cached: at once');
    assert.equal(sent, 1);
    // changed before it came in: the drape that came is not put on him
    f.setLooks({ cloth: COAT });
    f.cloth.dispose();
    for (let i = 0; i < 50 && CF.drapesPending(); i++) await tick();
    assert.equal(f.cloth.items.length, 0, 'let go meanwhile: nothing put on');
    // the same drape as made on this thread
    const Dw = g.cloth.items.map((it) => it.D);
    CF.clearDrapes();
    CF.DRAPE_WORKER.on = false;
    const k = new OperatorFigure({ ...A, lo: A });
    k.setLooks({ cloth: CLOTHES });
    assert.equal(k.cloth.items.length, 3, 'no worker: draped at once');
    // (to float rounding: the body's field is sampled lazily, the first drape in a thread a hair apart from the next)
    k.cloth.items.forEach((it, i) => {
      assert.equal(it.D.pos.length, Dw[i].pos.length);
      let d = 0;
      for (let j = 0; j < it.D.pos.length; j++) d = Math.max(d, Math.abs(it.D.pos[j] - Dw[i].pos[j]));
      assert.ok(d < 1e-4, `garment ${i}: ${d} m apart`);
    });
  } finally {
    Object.assign(CF.DRAPE_WORKER, was);
    CF.clearDrapes();
  }
});

test('the worker failing: draped on this thread a moment later', async () => {
  CF.clearDrapes();
  useWorker({ fail: true });
  try {
    const f = new OperatorFigure({ ...A, lo: A });
    f.setLooks({ cloth: CLOTHES });
    assert.equal(f.cloth.items.length, 0);
    for (let i = 0; i < 50 && f.cloth.items.length === 0; i++) await tick();
    assert.equal(f.cloth.items.length, 3, 'draped here after all');
    assert.ok(f.cloth.bare);
  } finally {
    Object.assign(CF.DRAPE_WORKER, was);
    CF.clearDrapes();
  }
});

test('the worker script: drapeCloth for the message, its arrays transferred', async () => {
  let out = null;
  globalThis.self = { postMessage: (d, tr) => (out = { d, tr }) };
  await import('../src/sim/clothDrape.worker.js');
  const cloth = normalizeCloth(CLOTHES);
  // (the listener waits for its modules (import(): WP-DESIGNTHUMBS5), so its answer is awaited)
  await globalThis.self.onmessage({ data: { id: 7, cloth, L: null, kit: false } });
  assert.equal(out.d.id, 7);
  assert.equal(out.d.D.length, 3);
  assert.ok(out.tr.length >= 10 && out.tr.every((b) => b instanceof ArrayBuffer), 'the typed arrays’ buffers transferred');
  assert.ok(out.tr.includes(out.d.D[0].pos.buffer));
  await globalThis.self.onmessage({ data: { id: 8, cloth: { g: 5 } } });
  assert.equal(out.d.id, 8);
  assert.ok(out.d.error, 'an error answered, not thrown');
  delete globalThis.self;
});
