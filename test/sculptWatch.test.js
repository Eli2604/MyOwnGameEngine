import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sculptParts, sculptStatus, SCULPT_WATCH, workerFactory } from '../src/operator/rig.js';
import { SC } from '../src/operator/sculpt.js';

// A worker of our own (Node has none): how it misbehaves is the test's. Each is given the list of parts
// as the page's sculpt gives it (sculpt.worker.js) and answers (or not) on a timer.
function fakeWorker(kind, made) {
  const w = {
    terminated: false,
    terminate() {
      this.terminated = true;
    },
    postMessage(msg) {
      made.push(kind);
      const list = msg.list;
      const say = (d, ms) => setTimeout(() => !w.terminated && w.onmessage?.({ data: d }), ms);
      if (kind === 'silent') return; // (died without a word: no error, nothing)
      if (kind === 'messageerror') return void setTimeout(() => !w.terminated && w.onmessageerror?.({}), 20);
      list.forEach(({ n, h }, i) => {
        say({ t: 'p', n, p: 0.5 }, 10 + i * 20);
        // (lost: the part's data never comes, the worker says nothing more)
        if (kind === 'loses' && i === list.length - 1) return;
        say(Object.assign({ t: 'd', n }, SC.polygonize(n, null, h)), 20 + i * 20);
      });
    },
  };
  return w;
}

async function withWorkers(kinds, fn) {
  const saved = { make: workerFactory.make, W: globalThis.Worker, watch: { ...SCULPT_WATCH } };
  const made = [];
  let k = 0;
  globalThis.Worker ??= class {};
  workerFactory.make = () => fakeWorker(kinds[Math.min(k++, kinds.length - 1)], made);
  Object.assign(SCULPT_WATCH, { stallMs: 150, firstMs: 200, tries: 2 });
  try {
    return await fn(made);
  } finally {
    workerFactory.make = saved.make;
    if (saved.W === undefined) delete globalThis.Worker;
    Object.assign(SCULPT_WATCH, saved.watch);
  }
}

const H = { mag: 0.012, gun: 0.02 };
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`still waiting after ${ms} ms: ${JSON.stringify(sculptStatus().pending)}`)), ms))]);

test('the sculpt comes back when its worker dies without a word: a new worker, then the page itself', async () => {
  await withWorkers(['silent'], async (made) => {
    const before = sculptStatus().restarts;
    const R = await within(sculptParts(['mag'], H), 20000);
    assert.ok(R.mag?.pos?.length > 0, 'the part sculpted');
    assert.deepEqual(made, ['silent', 'silent'], 'given up, tried once more, then sculpted on the page');
    const s = sculptStatus();
    assert.equal(s.pending.length, 0, 'nothing left waiting');
    assert.equal(s.restarts - before, 2, 'both workers given up');
    assert.ok(s.onPage >= 1);
    assert.match(s.lost.at(-1).why, /silent/);
  });
});

test('a part whose message is lost (the worker said it was half done, then nothing) is sculpted again', async () => {
  await withWorkers(['loses', 'ok'], async (made) => {
    const R = await within(sculptParts(['mag', 'gun'], H), 20000);
    assert.ok(R.mag?.pos?.length > 0 && R.gun?.pos?.length > 0);
    assert.ok(made.length >= 2 && made.includes('ok'), `workers: ${made}`);
    assert.equal(sculptStatus().pending.length, 0);
  });
});

test('a message that cannot be read (messageerror) gives the worker up at once', async () => {
  await withWorkers(['messageerror', 'ok'], async () => {
    const t0 = Date.now();
    const R = await within(sculptParts(['mag'], H), 20000);
    assert.ok(R.mag?.pos?.length > 0);
    assert.ok(Date.now() - t0 < 5000, 'not waiting for the stall');
    assert.match(sculptStatus().lost.at(-1).why, /message lost/);
  });
});

test('while it waits, the status says on what: the part, where, how far, how long its worker has been quiet', async () => {
  await withWorkers(['silent'], async () => {
    Object.assign(SCULPT_WATCH, { stallMs: 400, firstMs: 400 });
    const p = sculptParts(['mag'], H);
    await new Promise((r) => setTimeout(r, 100));
    const s = sculptStatus();
    const mine = s.pending.find((x) => x.part === 'mag@' + H.mag);
    assert.ok(mine, JSON.stringify(s.pending));
    assert.equal(mine.where, 'worker');
    assert.ok(mine.quiet >= 0 && mine.tries === 0);
    await within(p, 20000);
  });
});
