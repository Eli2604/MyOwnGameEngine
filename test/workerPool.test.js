import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WorkerPool } from '../src/ui/workers.js';
import RULES from '../src/files/rules/workers.json' with { type: 'json' };

// The page's worker pool (ui/workers.js) never left waiting on a task for good (WP-DESIGNTHUMBS5, FEAT-270: the picture
// page's drape and hair tasks never answered, their workers busy for good, the queue growing behind them), and the worker
// scripts' listeners set before their modules wait for files (the cause: a module worker's first job went to no listener).

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tick = () => new Promise((r) => setImmediate(r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A fake Worker: answers { id } with { id, out: x * 2 } a tick later; mode 'hang' never answers, 'throw' fails as a worker
 * whose script throws (onerror), 'error' answers the task's own error (an exception caught in the worker), 'garbled' a
 * reply that cannot be read (onmessageerror).
 */
function fakeWorker(made, mode = 'echo') {
  const w = {
    posted: [],
    dead: false,
    terminate() {
      this.dead = true;
    },
    postMessage(m) {
      this.posted.push(m);
      if (mode === 'hang') return;
      setImmediate(() => {
        if (w.dead) return;
        if (mode === 'throw') return w.onerror?.({ message: 'boom', preventDefault() {} });
        if (mode === 'garbled') return w.onmessageerror?.({});
        if (mode === 'error') return w.onmessage({ data: { id: m.id, error: 'bad input' } });
        w.onmessage({ data: { id: m.id, out: m.x * 2 } });
      });
    },
  };
  made.push(w);
  return w;
}
const zero = (P) => {
  const I = P.info();
  assert.equal(I.busy, 0, 'none busy');
  assert.equal(I.queued, 0, 'none queued');
  assert.deepEqual(I.oldest, {}, 'no task in flight');
  assert.ok(P.live.every((L) => L.load === 0 && L.tasks.size === 0), 'every worker idle');
};

test('a task queued behind a closing worker starts on its place; the closed worker\'s own task rejected, not left waiting', async () => {
  const made = [];
  const P = new WorkerPool({ size: 1, on: true });
  P.kind('slow', { make: () => fakeWorker(made, 'hang'), scene: false }).kind('drape', { make: () => fakeWorker(made), max: 2, scene: false });
  const p1 = P.run('slow', { x: 1 }).catch((e) => e);
  const p2 = P.run('drape', { x: 5 });
  assert.equal(P.info().queued, 1, 'queued behind the busy worker');
  assert.equal(P.info().busy, 1);
  P.close(made[0]);
  const e1 = await p1;
  assert.ok(e1.closed && /slow worker/.test(e1.message), 'the closed worker\'s task rejected with its kind');
  assert.equal((await p2).out, 10, 'the queued task ran in its place');
  zero(P);
  // an open worker (the sculpt's) filling the pool: the task behind it starts once it is let go
  const O = new WorkerPool({ size: 1, on: true });
  const om = [];
  O.kind('sculpt', { make: () => fakeWorker(om, 'hang'), scene: false }).kind('drape', { make: () => fakeWorker(om), scene: false });
  const ow = O.open('sculpt');
  const pd = O.run('drape', { x: 2 });
  assert.equal(O.info().queued, 1);
  O.close(ow);
  assert.equal((await pd).out, 4);
  zero(O);
  assert.equal(O.info().live, 1, 'the drape worker kept warm, the open one gone');
});

test('a worker that throws: its task rejected ("worker failed"), the kind given up, the pool\'s counts back to zero', async () => {
  const P = new WorkerPool({ size: 2, on: true });
  P.kind('t', { make: () => fakeWorker([], 'throw') });
  const e = await P.run('t', { x: 1 }).catch((x) => x);
  assert.match(e.message, /the t worker failed: boom/);
  assert.equal(P.info().live, 0, 'the worker ended');
  assert.equal(P.send('t', { x: 1 }), 0, 'the kind off: its callers on their own thread');
  zero(P);
  // a task's own error (caught in the worker): rejected with err.task, the worker kept for the next
  const Q = new WorkerPool({ size: 1, on: true });
  Q.kind('e', { make: () => fakeWorker([], 'error') });
  const te = await Q.run('e', { x: 1 }).catch((x) => x);
  assert.ok(te.task && /bad input/.test(te.message));
  assert.equal(Q.info().live, 1);
  zero(Q);
  // a reply that cannot be read: the worker failed, not its task waiting for good
  const G = new WorkerPool({ size: 1, on: true });
  G.kind('g', { make: () => fakeWorker([], 'garbled') });
  assert.match((await G.run('g', { x: 1 }).catch((x) => x)).message, /the g worker failed: a reply could not be read/);
  assert.equal(G.info().live, 0);
  zero(G);
});

test('a worker that never answers: its task rejected after its kind\'s time, its kind named, the worker ended, the queue moving on', async () => {
  const made = [];
  const P = new WorkerPool({ size: 1, on: true });
  let hang = true;
  P.kind('drape', { make: () => fakeWorker(made, hang ? 'hang' : 'echo'), timeoutSec: 0.05, scene: false });
  const warn = console.warn;
  const warned = [];
  console.warn = (...a) => warned.push(a.join(' '));
  try {
    const p1 = P.run('drape', { x: 1 }).catch((e) => e);
    const p2 = P.run('drape', { x: 2 });
    assert.equal(P.info().queued, 1);
    await sleep(20);
    assert.ok('drape' in P.info().oldest, 'the task in flight named with its age');
    hang = false; // (the next worker answers)
    const e1 = await p1;
    assert.ok(e1.timeout && e1.kind === 'drape', 'rejected as a timeout, its kind named');
    assert.match(e1.message, /the drape worker did not answer in 0\.05 s/);
    assert.ok(made[0].dead, 'the silent worker ended');
    assert.equal((await p2).out, 4, 'the task behind it ran on a new worker');
    assert.ok(warned.some((w) => /drape worker did not answer/.test(w)), 'named in the console');
    assert.deepEqual(P.info().timeouts, { drape: 1 });
    assert.equal(P.send('drape', { x: 1 }) > 0, true, 'one timeout: the kind still on');
    await tick();
    await tick();
    zero(P);
    // failAfter timeouts of a kind: given up (its callers on their own thread)
    const Q = new WorkerPool({ size: 2, on: true });
    Q.kind('h', { make: () => fakeWorker([], 'hang'), timeoutSec: 0.02 });
    for (let i = 0; i < RULES.failAfter; i++) assert.ok((await Q.run('h', { x: i }).catch((e) => e)).timeout);
    assert.equal(Q.send('h', { x: 1 }), 0, 'given up');
    assert.match(await Q.run('h', {}).catch((e) => e.message), /the h worker failed: did not answer/);
    zero(Q);
    assert.equal(Q.info().live, 0);
    // progress starts the clock again: a long task that says how far it is is not cut off
    const R = new WorkerPool({ size: 1, on: true });
    R.kind('long', {
      timeoutSec: 0.04,
      make: () => {
        const w = {
          terminate() {},
          postMessage(m) {
            let n = 0;
            const step = () => (++n < 5 ? (w.onmessage({ data: { id: m.id, progress: n / 5 } }), setTimeout(step, 25)) : w.onmessage({ data: { id: m.id, out: 1 } }));
            setTimeout(step, 25);
          },
        };
        return w;
      },
    });
    assert.equal((await R.run('long', {})).out, 1, '125 ms in all, never 40 ms without a word');
    zero(R);
  } finally {
    console.warn = warn;
  }
});

test('the rules: a time for every task, the long editor jobs longer', () => {
  assert.ok(RULES.taskSec > 0 && RULES.failAfter >= 1);
  const P = new WorkerPool({ size: 1, on: true });
  P.kind('holds', {}).kind('remesh', {}).kind('drape', {});
  assert.equal(P.kinds.get('holds').timeoutSec, RULES.taskSec);
  assert.ok(P.kinds.get('drape').timeoutSec < RULES.taskSec, 'a figure\'s drape: made on the page in time for his dressing');
  assert.equal(P.kinds.get('remesh').timeoutSec, RULES.kinds.remesh);
  // (a kind named again: changed in place, its workers and tasks still matched to it)
  const K = P.kinds.get('drape');
  P.kind('drape', { max: 3 });
  assert.equal(P.kinds.get('drape'), K);
  assert.equal(K.max, 3);
});

// (a module's static imports: import … from, export … from, import '…'; import() is not followed: it waits for nothing)
const STATIC = /^[ \t]*(?:import|export)\b[^;'"]*?\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]|^[ \t]*import\s*['"](\.{1,2}\/[^'"]+)['"]/gm;
const TLA = /^(?:await\s|for\s+await\b|(?:export\s+)?(?:const|let|var)\s[^=;]*=\s*await\s)/m;
function waitsAtTop(entry) {
  const seen = new Set();
  const hits = [];
  const walk = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    const s = fs.readFileSync(f, 'utf8');
    if (f !== entry && TLA.test(s)) hits.push(path.relative(ROOT, f).replace(/\\/g, '/'));
    for (const m of s.matchAll(STATIC)) walk(path.resolve(path.dirname(f), m[1] ?? m[2]));
  };
  walk(entry);
  return hits;
}
// (an open worker of a protocol of its own, not the pool's tasks: its first message may go unanswered the same way;
// sim/prebuild.js's own. Taken off this list once its entry imports its modules by import())
// (none now: the place builder's, sim/prebuild.worker.js, imports its modules by import() since WP-PARKS3)
const KNOWN = {};

test('the worker scripts set their listener before any of their modules waits at its top (a job sent meanwhile went to no listener)', () => {
  const entries = [];
  const find = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) find(p);
      else if (e.name.endsWith('.worker.js')) entries.push(p);
    }
  };
  find(path.join(ROOT, 'src'));
  assert.ok(entries.length >= 10, 'the worker scripts found');
  const bad = [];
  for (const f of entries) {
    const rel = path.relative(ROOT, f).replace(/\\/g, '/');
    const hits = waitsAtTop(f);
    if (KNOWN[rel]) assert.ok(hits.length, rel + ' fixed: take it off KNOWN');
    else if (hits.length) bad.push(rel + ' ← ' + hits.join(', '));
  }
  assert.deepEqual(bad, [], 'import those modules by import() inside the listener (as sim/clothDrape.worker.js)');
  // (the two the picture page waited on and the climbers' planner: their modules by import(), the listener first)
  for (const f of ['src/sim/clothDrape.worker.js', 'src/operator/hairBuild.worker.js', 'src/ai/climbPlan.worker.js', 'src/sim/prebuild.worker.js']) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(s.indexOf('import(') >= 0 && s.indexOf('import(') < s.indexOf('self.onmessage'), f + ': its modules by import(), before the listener is set');
    assert.equal([...s.matchAll(STATIC)].length, 0, f + ': no static import');
  }
});

test('the drape worker answers a job sent the moment it was made (its listener there before its modules are in)', async () => {
  const out = [];
  globalThis.self = { postMessage: (d) => out.push(d) };
  try {
    await import('../src/sim/clothDrape.worker.js?first');
    assert.equal(typeof globalThis.self.onmessage, 'function', 'the listener set by the script itself');
    const { normalizeCloth, templateGarment } = await import('../src/sim/clothPattern.js');
    await globalThis.self.onmessage({ data: { id: 3, cloth: normalizeCloth({ g: [templateGarment('tshirt')] }), L: null, kit: false } });
    assert.equal(out[0].id, 3);
    assert.ok(!out[0].error && out[0].D.length === 1, 'draped');
  } finally {
    delete globalThis.self;
  }
});
