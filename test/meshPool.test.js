import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MeshPool, meshPool } from '../src/render/meshPool.js';
import { meshFromSamples, SAMPLE_MARGIN, SAMPLE_MARGIN_Y } from '../src/render/mesher.js';

/** A worker as render/mesher.worker.js, in this thread (answers a tick later). */
function fakeWorker({ silent = false, broken = false } = {}) {
  const wk = {
    posted: 0,
    terminate() {
      this.dead = true;
    },
    postMessage(msg) {
      this.posted++;
      if (silent) return;
      setImmediate(() => {
        if (broken) return wk.onmessage({ data: { id: msg.id, error: 'boom' } });
        wk.onmessage({ data: { id: msg.id, res: meshFromSamples(msg.job) } });
      });
    },
  };
  setImmediate(() => wk.onmessage({ data: { ready: true } }));
  return wk;
}
const job = () => {
  // (an 8³ box with the margins a worker is sent round it)
  const E = SAMPLE_MARGIN, EY = SAMPLE_MARGIN_Y;
  const n = [8 + 2 * E, 8 + 2 * EY, 8 + 2 * E];
  const data = new Uint8Array(n[0] * n[1] * n[2]);
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < EY + 1; y++) for (let x = 0; x < n[0]; x++) data[x + n[0] * (y + n[1] * z)] = 1;
  return { box: [E, EY, E, E + 8, EY + 8, E + 8], step: 1, h: 0.1, sub: { o: [0, 0, 0], n, data }, sharp: new Float32Array(64), field: new Uint8Array(64).fill(1) };
};

test('mesh pool: ready once its workers have loaded; jobs spread over them, a few each; a failure makes it give up', async () => {
  assert.equal(meshPool(), null, 'no workers in node: the surfaces mesh in place');
  const pool = new MeshPool(2, () => fakeWorker());
  assert.equal(pool.ready, false);
  await new Promise((r) => setImmediate(r));
  assert.equal(pool.ready, true);
  assert.equal(pool.free, 4);
  const runs = [pool.run(job()), pool.run(job()), pool.run(job())];
  assert.equal(pool.free, 1);
  assert.deepEqual(pool.workers.map((w) => w.posted), [2, 1]);
  const res = await Promise.all(runs);
  assert.ok(res.every((r) => r && r.m.pos.length > 0 && r.e.count > 0));
  assert.equal(pool.free, 4);
  // a worker that errs: the job rejected, the pool failed (the surfaces back on the main thread)
  const bad = new MeshPool(1, () => fakeWorker({ broken: true }));
  await new Promise((r) => setImmediate(r));
  await assert.rejects(bad.run(job()));
  assert.ok(bad.failed && !bad.ready && bad.free === 0);
  await assert.rejects(bad.run(job()));
});
