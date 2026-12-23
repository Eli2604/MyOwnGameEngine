import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { newLogicState } from '../src/logic/rules.js';
import { SandboxHost, inlinePort, serveScripts, makeScriptHost, LOGIC_LIMIT_MS } from '../src/logic/scriptSandbox.js';
import { ScriptHost } from '../src/logic/scriptHost.js';

// The game scripts in a sandbox of their own (FEAT-152, WP-G): a Web Worker in the browser, here the
// same protocol on the worker's code in this thread (inlinePort), on a port that never answers (the
// time limit), and on a real worker_threads worker with an endless loop.

const ev = (type, o = {}) => ({ type, ...o });
function hstep(host, events = [], dt = 0.1) {
  host.S.t += dt;
  return [...(host.collect?.() ?? []), ...host.step(events, dt, {})];
}

test('sandbox: handlers, timers, flags and counters shared, effects, stores (the worker code in this thread)', () => {
  const S = newLogicState();
  const host = new SandboxHost(S, { spawn: inlinePort });
  host.sync([
    {
      id: 'door',
      target: { object: 'Gate' },
      source: `
        onStart(() => say('start ' + self.object));
        on('doorOpen', { name: 'gate' }, (e) => { add('opened'); if (counter('opened') >= 2) setFlag('open twice'); });
        const id = every(1, () => add('ticks'));
        after(2.5, () => { cancel(id); emit('ticksDone', { n: counter('ticks') }); act({ drawbridge: 'up' }); disableRule('r9'); });
        onFrame((dt) => { store.frames = (store.frames ?? 0) + 1; });
        log('loaded');
      `,
    },
  ]);
  let fx = hstep(host, [], 0); // (loaded in the worker at t 0, started)
  assert.deepEqual(host.errors, []);
  assert.deepEqual(fx.map((e) => e.kind), ['say']);
  assert.equal(fx[0].text, 'start Gate');
  hstep(host, [ev('doorOpen', { name: 'Gate' })], 0.5);
  hstep(host, [ev('doorOpen', { name: 'gate' })], 0.6);
  assert.equal(S.counters.opened, 2);
  assert.equal(S.flags['open twice'], true);
  assert.equal(S.counters.ticks, 1);
  // (the page's own changes to the state reach the scripts)
  S.counters.ticks = 10;
  hstep(host, [], 1.0);
  fx = hstep(host, [], 0.5);
  assert.equal(S.counters.ticks, 11);
  assert.deepEqual(fx.find((e) => e.kind === 'emit').event, { n: 11, type: 'ticksDone', by: 'logic', script: 'door' });
  assert.deepEqual(fx.find((e) => e.kind === 'world').action, { drawbridge: 'up' });
  assert.equal(S.rules.r9.off, true);
  assert.ok(S.trace.some((t) => t.log === 'loaded' && t.script === 'door'));
  assert.equal(host.seed.door.store.frames, 5);
  const st = host.status();
  assert.equal(st[0].id, 'door');
  assert.deepEqual(st[0].handlers, ['doorOpen']);
});

test('sandbox: hot reload keeps the store and does not start again; a bad script is reported, the others go on', () => {
  const S = newLogicState();
  const errs = [];
  const host = new SandboxHost(S, { spawn: inlinePort, onError: (X, m) => errs.push([X.id, m]) });
  host.sync([{ id: 'a', source: `onStart(() => add('starts')); on('x', () => { store.n = (store.n ?? 0) + 1; });` }, { id: 'bad', source: `on('x', () => { throw new Error('oops'); });` }]);
  hstep(host, [ev('x')]);
  hstep(host, [ev('x')]);
  assert.equal(S.counters.starts, 1);
  assert.equal(host.seed.a.store.n, 2);
  assert.ok(errs.some(([id, m]) => id === 'bad' && /oops/.test(m)));
  host.sync([{ id: 'a', source: `on('x', () => { store.n += 10; });` }]);
  hstep(host, [ev('x')]);
  assert.equal(host.seed.a.store.n, 12);
  assert.equal(S.counters.starts, 1);
  assert.equal(host.status().length, 1);
  assert.equal(host.status()[0].version, 2);
});

test('sandbox: what scripts read of the world is sent by name (literal names at once, others from the next frame)', () => {
  const S = newLogicState();
  const host = new SandboxHost(S, { spawn: inlinePort });
  host.sync([{ id: 'w', source: `on('look', () => { const g = world.agent('Gate guard'); setFlag('guard', g?.state ?? 'none'); const n = 'Cook'; setFlag('cook', world.agent(n)?.state ?? 'none'); setFlag('place', world.place); });` }]);
  const ctx = { place: 'Harbour', agent: (n) => ({ state: n === 'Cook' ? 'cooking' : 'alert' }) };
  S.t += 0.1;
  host.step([ev('look')], 0.1, ctx);
  assert.equal(S.flags.guard, 'alert');
  assert.equal(S.flags.cook, 'none'); // (a name made in the code: asked for, sent next time)
  assert.equal(S.flags.place, 'Harbour');
  host.step([ev('look')], 0.1, ctx);
  assert.equal(S.flags.cook, 'cooking');
});

test('sandbox: a request over the time limit stops its worker and its script; a new worker takes the others on', () => {
  const S = newLogicState();
  let clock = 0;
  const ports = [];
  const errs = [];
  // (a port that answers, but the first worker hangs in script "loop" on the event 'boom')
  const spawn = () => {
    const p = inlinePort();
    const send = p.postMessage;
    p.postMessage = (m) => {
      if (ports.length === 1 && m.events?.some((e) => e.type === 'boom')) {
        p.onmessage({ data: { op: 'at', seq: m.seq, id: 'loop', where: 'step' } });
        return; // (never done)
      }
      send(m);
    };
    ports.push(p);
    return p;
  };
  const host = new SandboxHost(S, { spawn, now: () => clock, limitMs: 500, onError: (X, m) => errs.push([X.id, m]) });
  host.sync([
    { id: 'loop', source: `on('boom', () => { while (true) {} });` },
    { id: 'count', source: `onStart(() => add('starts')); on('tick', () => { add('ticks'); store.n = (store.n ?? 0) + 1; });` },
  ]);
  hstep(host, [ev('tick')]);
  assert.equal(S.counters.ticks, 1);
  hstep(host, [ev('boom'), ev('tick')]);
  clock += 200;
  hstep(host, [ev('tick')]); // (still waiting: the tick queued)
  assert.equal(S.counters.ticks, 1);
  assert.deepEqual(errs, []);
  clock += 400;
  hstep(host, [ev('tick')]); // (over the limit: stopped, a new worker)
  assert.equal(ports.length, 2);
  assert.ok(ports[0].terminated);
  assert.equal(S.counters.ticks, 3); // (the ticks that waited, in the new worker; those sent to the stopped one are lost)
  assert.equal(errs.length, 1);
  assert.equal(errs[0][0], 'loop');
  assert.match(errs[0][1], /did not finish in 500 ms.*endless loop/);
  const st = host.status();
  assert.match(st.find((s) => s.id === 'loop').stopped, /did not finish/);
  assert.equal(st.find((s) => s.id === 'count').stopped, null);
  // (the other script goes on in the new worker: its store and started state kept)
  hstep(host, [ev('tick'), ev('boom')]);
  assert.equal(S.counters.starts, 1);
  assert.equal(host.seed.count.store.n, 4);
  assert.ok(S.trace.some((t) => t.script === 'loop' && /did not finish/.test(t.error)));
  // (its code changed: tried again)
  host.sync([
    { id: 'loop', source: `on('boom', () => add('booms'));` },
    { id: 'count', source: `onStart(() => add('starts')); on('tick', () => { add('ticks'); store.n = (store.n ?? 0) + 1; });` },
  ]);
  hstep(host, [ev('boom')]);
  assert.equal(S.counters.booms, 1);
  assert.equal(host.status().find((s) => s.id === 'loop').stopped, null);
});

test('sandbox: a script whose load never ends is stopped too', () => {
  const S = newLogicState();
  let clock = 0;
  const errs = [];
  const spawn = () => ({ onmessage: null, postMessage() {}, terminate() {} }); // (never answers, says nothing)
  const host = new SandboxHost(S, { spawn, now: () => clock, onError: (X, m, where) => errs.push([X.id, where]) });
  host.sync([{ id: 'hang', source: `while (true) {}` }]);
  hstep(host);
  clock += LOGIC_LIMIT_MS + 1;
  hstep(host);
  assert.deepEqual(errs, [['hang', 'load']]);
  assert.equal(host.port, null); // (nothing left to run: no new worker)
});

test('sandbox: the worker side answers a failed host, and makeScriptHost falls back to the page in node', () => {
  const out = [];
  const handle = serveScripts((m) => out.push(m));
  handle({ op: 'step', seq: 1, sync: [{ id: 'a', source: 'log(1)' }], events: [], dt: 0.1, t: 0, flags: {}, counters: {}, offs: {}, world: {} });
  assert.equal(out.at(-1).op, 'done');
  assert.ok(out.some((m) => m.op === 'at' && m.id === 'a' && m.where === 'load'));
  assert.ok(makeScriptHost(newLogicState()) instanceof ScriptHost);
  assert.ok(makeScriptHost(newLogicState(), { spawn: inlinePort }) instanceof SandboxHost);
});

test('sandbox: the runner with the sandbox (rules and scripts, one frame late)', async () => {
  const { LogicRunner } = await import('../src/logic/logicRunner.js');
  const { emit } = await import('../src/sim/events.js');
  const w = { time: 0, events: [], enemies: [] };
  const said = [];
  const scene = {
    logic: {
      rules: [{ id: 'r2', on: { event: 'scored' }, do: [{ say: 'score {score}' }] }, { id: 'r3', on: { when: { flag: 'armed' } }, do: [{ say: 'armed' }] }],
      scripts: [{ id: 's1', source: `on('doorOpen', () => { add('score', 10); setFlag('armed'); emit('scored'); });` }],
    },
  };
  const L = new LogicRunner({ getSim: () => ({ world: w }), scene: () => scene, say: (t) => said.push(t), scriptHost: (S, o) => new SandboxHost(S, { ...o, spawn: inlinePort }) });
  L.frame(0.1);
  emit(w, { type: 'doorOpen' });
  for (let i = 0; i < 4; i++) L.frame(0.1);
  assert.deepEqual(said.sort(), ['armed', 'score 10']);
  assert.equal(L.debug().sandbox, 'worker');
  assert.equal(L.host.limit, 1000);
  scene.logic.limitMs = 300; // (the scene's own time limit)
  L.frame(0.1);
  assert.equal(L.host.limit, 300);
  assert.equal(L.debug().limitMs, 300);
  assert.equal(L.debug().counters.score, 10);
  const host = L.host;
  L.frame(0.1, false);
  assert.ok(host.port === null);
});

test('sandbox: a real worker thread with an endless loop is stopped and reported; the game goes on', async () => {
  const src = new URL('../src/logic/scriptSandbox.js', import.meta.url).href;
  const code = `import { parentPort } from 'node:worker_threads'; import { serveScripts } from ${JSON.stringify(src)}; const h = serveScripts((m) => parentPort.postMessage(m)); parentPort.on('message', (d) => h(d));`;
  const made = [];
  const spawn = () => {
    const wk = new Worker(new URL(`data:text/javascript,${encodeURIComponent(code)}`));
    const port = { onmessage: null, postMessage: (m) => wk.postMessage(m), terminate: () => wk.terminate() };
    wk.on('message', (data) => port.onmessage?.({ data }));
    made.push(wk);
    return port;
  };
  const S = newLogicState();
  const errs = [];
  const host = new SandboxHost(S, { spawn, limitMs: 300, onError: (X, m) => errs.push([X.id, m]) });
  host.sync([
    { id: 'loop', source: `on('boom', () => { for (;;) {} });` },
    { id: 'count', source: `on('tick', () => add('ticks'));` },
  ]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (ok, ms = 5000) => {
    const t0 = Date.now();
    while (!ok() && Date.now() - t0 < ms) {
      hstep(host, [], 0.05);
      await sleep(20);
    }
    return ok();
  };
  try {
    hstep(host, [ev('tick')]);
    assert.ok(await until(() => S.counters.ticks === 1), 'the worker answers');
    hstep(host, [ev('boom')]);
    const t0 = Date.now();
    assert.ok(await until(() => errs.length > 0), 'the endless loop is stopped');
    assert.ok(Date.now() - t0 < 3000);
    assert.equal(errs[0][0], 'loop');
    assert.match(errs[0][1], /did not finish in 300 ms/);
    hstep(host, [ev('tick'), ev('boom')]);
    assert.ok(await until(() => S.counters.ticks === 2), 'the other script goes on in a new worker');
    assert.equal(made.length, 2);
  } finally {
    host.dispose();
    for (const wk of made) await wk.terminate();
  }
});

test('sandbox: a worker that cannot start: reported, the scripts run in the page instead', () => {
  const S = newLogicState();
  const errs = [];
  let bad = null;
  const host = new SandboxHost(S, { spawn: () => (bad = { onmessage: null, onerror: null, postMessage() {}, terminate() {} }), onError: (X, m) => errs.push(m) });
  host.sync([{ id: 'a', source: `on('x', () => add('n'));` }]);
  hstep(host, [ev('x')]);
  bad.onerror({ message: 'module not found' });
  assert.match(errs[0], /worker failed \(module not found\)/);
  hstep(host, [ev('x')]);
  assert.equal(S.counters.n, 1);
});
