// PLAN3 EH: the smaller merges (one clock, one wind, one engine voice, one flung body, one worker
// pool, one set of panel helpers, one browser store, steps independent of the machine).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timeOf, yearSeconds, clockHours, hourOfDay, DAY } from '../src/sim/clock.js';
import { sunTimes } from '../src/sim/sky.js';

test('clock: one timeOf for the hour, the day and the sun by latitude and date', () => {
  // a midsummer noon at 51.5° N: high in the south
  const noon = timeOf({ weather: { time: 12, day: 172, latitude: 51.5 } });
  assert.equal(noon.hour, 12);
  assert.equal(noon.day, 172);
  assert.ok(noon.known && noon.sunUp && noon.daylight === 1 && noon.twilight === 'day');
  assert.ok(noon.elevation > 60 && noon.elevation < 63 && noon.sunDir[2] > 0.4, 'about 62° up, to the south');
  // the same hour in midwinter is much lower; at 70° N it is the polar night
  assert.ok(timeOf({ weather: { time: 12, day: 355, latitude: 51.5 } }).elevation < 16);
  const polar = timeOf({ weather: { time: 12, day: 355, latitude: 70 } });
  assert.ok(!polar.sunUp && polar.daylight < 1, 'no sun at noon in the polar night');
  // ... and at midnight in a polar summer the sun is still up (the old fixed 7–19 h day said night)
  assert.ok(timeOf({ weather: { time: 0, day: 172, latitude: 70 } }).sunUp, 'the midnight sun');
  // sunUp agrees with the sky's sunrise and sunset
  const W = { day: 100, latitude: 51.5 };
  const { sunrise, sunset } = sunTimes(W);
  assert.ok(!timeOf({ ...W, time: sunrise - 0.1 }).sunUp && timeOf({ ...W, time: sunrise + 0.1 }).sunUp);
  assert.ok(timeOf({ ...W, time: sunset - 0.1 }).sunUp && !timeOf({ ...W, time: sunset + 0.1 }).sunUp);
  assert.equal(timeOf({ ...W, time: sunset + 0.5 }).twilight, 'civil twilight');
  // no clock: noon of a season, its sun a little east of south (not known)
  const none = timeOf({ weather: { season: 'summer' } });
  assert.ok(!none.known && none.hour === 12 && none.t === null && none.sunDir[1] > 0.7 && none.sunDir[0] > 0);
  // a simulation without a weather: the same, never the simulation's own fields
  assert.equal(timeOf({ world: {}, weather: null }).known, false);
});

test('clock: the year seconds, the running clock and its speed', () => {
  assert.equal(yearSeconds({ day: 2, time: 6 }), DAY + 6 * 3600);
  assert.equal(yearSeconds({ season: 'summer' }), null);
  assert.equal(clockHours({ clock: 'fixed', day: 3, time: 5 }), null);
  assert.equal(clockHours({ clock: 'running', day: 3, time: 5 }), 77);
  assert.equal(hourOfDay(-3600), 23);
  const run = timeOf({ weather: { clock: 'running', timeSpeed: 120, time: 8, day: 50 } });
  assert.ok(run.running && run.speed === 120);
  assert.equal(timeOf({ weather: { clock: 'fixed', timeSpeed: 120, time: 8 } }).speed, 1);
  // cached per moment: the same answer object until the clock moves
  const W = { time: 9, day: 80 };
  assert.equal(timeOf(W), timeOf(W));
  const a = timeOf(W);
  W.time = 10;
  assert.notEqual(timeOf(W), a);
  assert.equal(timeOf(W).hour, 10);
});

import { windAt, weatherWind, windHeading, windProfile, gustAt } from '../src/sim/wind.js';

test('wind: one windAt for the air, the weather by height over land and sea, and its gusts', () => {
  const W = { windSpeed: 5, windDir: 90 };
  const sim = { world: {}, weather: W };
  // the weather's 2 m wind, towards +z (90°)
  const v = weatherWind(W);
  assert.ok(Math.abs(v[0]) < 1e-9 && v[1] === 0 && Math.abs(v[2] - 5) < 1e-9);
  assert.deepEqual(windHeading({ windDir: 0 }), [1, 0]);
  const a2 = windAt(sim, 3, 2, 4);
  assert.ok(!a2.inside && Math.abs(a2.vz - 5) < 1e-9 && Math.abs(a2.speed - 5) < 1e-9, '×1 at 2 m');
  // over land: less near the ground, more aloft, at most ×1.3; over the sea the log profile
  assert.ok(windAt(sim, 0, 0.3, 0).speed < 4.5 && Math.abs(windAt(sim, 0, 200, 0).speed - 6.5) < 1e-9);
  const sea10 = windAt(sim, 0, 10, 0, {}, { sea: true }).speed;
  assert.ok(Math.abs(sea10 - 5 * windProfile(10, true)) < 1e-9 && sea10 > 5.5 && sea10 < 6.5);
  // `above`: the profile for a height over the ground (not the world's y)
  assert.ok(Math.abs(windAt(sim, 0, 102, 0, {}, { above: 2 }).speed - 5) < 1e-9);
  // the gusts: smooth, within ±15 % (±30 % when changeable), the same for everything at a place and time
  let lo = 9, hi = 0;
  for (let t = 0; t < 120; t += 0.25) {
    const g = gustAt(W, t, 10, 20);
    lo = Math.min(lo, g);
    hi = Math.max(hi, g);
  }
  assert.ok(lo >= 0.85 - 1e-9 && hi <= 1.15 + 1e-9 && hi - lo > 0.1, `gusts ${lo}..${hi}`);
  assert.ok(gustAt({ ...W, vary: 'changeable' }, 3, 0, 0) !== gustAt(W, 3, 0, 0));
  const g1 = windAt({ world: { time: 7 }, weather: W }, 1, 2, 1, {}, { gusts: true });
  assert.ok(Math.abs(g1.speed - 5 * gustAt(W, 7, 1, 1)) < 1e-9);
  // no wind: still air
  assert.equal(windAt({ weather: {} }, 0, 5, 0).speed, 0);
});

import { VehicleVoices, MAX_VEHICLE_VOICES, ENGINES, firingHz } from '../src/audio/vehicleVoices.js';
import { CAR_VOICE } from '../src/audio/carVoices.js';
import { BOAT_VOICE } from '../src/audio/boatVoices.js';
import { HELI_VOICE } from '../src/audio/heliVoices.js';
import { firingHz as carFiring } from '../src/audio/carSound.js';
import { firingHz as boatFiring } from '../src/audio/boatSound.js';

/** A stand-in for Web Audio: every param keeps its last target. */
function fakeScape() {
  const param = (v = 0) => ({ value: v, last: v, setTargetAtTime(x) { this.last = x; } });
  const node = () => ({ connect: (n) => n, disconnect() {}, start() {}, stop() { this.stopped = true; }, setPeriodicWave(w) { this.wave = w; }, gain: param(1), frequency: param(440), Q: param(1), playbackRate: param(1), positionX: param(), positionY: param(), positionZ: param() });
  const ctx = { currentTime: 0, createGain: node, createBiquadFilter: node, createOscillator: node, createBufferSource: node, createPanner: node, createPeriodicWave: (re) => ({ re }) };
  const played = [];
  return { running: true, ctx, noise: {}, master: node(), place: () => ({ out: node(), t0: 0, gain: 1 }), noiseTo: (...a) => played.push(a), impact: (o) => played.push(o), played };
}

test('engine voices: one pool for the cars, boats and helicopters, one engine voice, one budget across the kinds', () => {
  assert.equal(carFiring, firingHz);
  assert.equal(boatFiring, firingHz);
  assert.equal(firingHz(6000, 4), 200);
  assert.equal(firingHz(6000, 2, 2), 200);
  const s = fakeScape();
  // kinds of a test: their loudness by `heard`, the engine's parameters on each
  const kind = (max) => ({
    max,
    params: (x) => ({ heard: x.heard, level: 1, cutoff: 9000, doppler: 1, src: [0, 0, 0], dist: 10, engine: { on: true, fire: x.fire, cutoff: 900, gain: 0.5, crank: x.fire / 2, rumble: 0.4, intake: 0.2 } }),
    make: (B, V) => CAR_VOICE.make(B, V),
    set: (V, P, at) => CAR_VOICE.set(V, { ...P, roll: 0, rollHz: 800, squeal: 0, squealHz: 1100, scrub: 0, wind: 0, windHz: 500, brake: 0, brakeHz: 2900, hornHz: [420, 500], horn: 0, engine: { ...P.engine, rattle: 0, starter: 0, starterHz: 150 } }, at),
  });
  const pool = new VehicleVoices(s, { max: 5 }).kind('a', kind(4)).kind('b', kind(4));
  const A = [1, 2, 3, 4, 5, 6].map((k) => ({ heard: k / 10, fire: 30 + k }));
  const Bv = [1, 2, 3].map((k) => ({ heard: k, fire: 60 + k }));
  pool.update('a', A, {});
  assert.equal(pool.of('a').length, 4, 'a kind at most its own max');
  pool.update('b', Bv, {});
  // the five loudest of both: the three b and the two loudest a; the other a fading out
  const keep = new Set([...Bv, A[5], A[4]]);
  pool.update('a', A, {});
  for (const x of keep) assert.ok(pool.voices.has(x));
  assert.ok(A.slice(0, 4).every((x) => !pool.voices.has(x) || pool.voices.get(x).level.gain.last === 0), 'the rest silent');
  // the engine voice follows the firing frequency (the exhaust's pulse), its crank and its load's low-pass
  const V = pool.voices.get(Bv[2]);
  assert.equal(V.fire.frequency.last, 63);
  assert.equal(V.crank.frequency.last, 31.5);
  assert.equal(V.fireLp.frequency.last, 900);
  assert.ok(Math.abs(V.engineG.gain.last - 0.5 * ENGINES.car.gain) < 1e-12);
  assert.ok(V.fire.wave && V.intake && V.rumbleG, 'pulse wave, intake and rumble');
  // a boat's outboard: the same engine voice with its parameters (no crank's rumble, its own pulse)
  const BV = new VehicleVoices(s).kind('boat', BOAT_VOICE).make('boat', BOAT_VOICE);
  assert.ok(BV.fire && BV.engineG && !BV.crank && BV.fire.wave !== V.fire.wave);
  // the helicopter's voice in the same pool, lower in level, its panner over the rotor
  const HV = new VehicleVoices(s).kind('heli', HELI_VOICE).make('heli', HELI_VOICE);
  assert.ok(HV.pulse && HV.whine && HV.air.Q.value === 0.5);
  assert.ok(MAX_VEHICLE_VOICES <= 3 + 4 + 3, 'one budget, under the three old caps together');
  // cleared: every source stopped
  const oscs = [...pool.voices.values()].flatMap((v) => v.oscs);
  pool.clear();
  assert.equal(pool.voices.size, 0);
  assert.ok(oscs.every((o) => o.stopped));
});

import { WorkerPool } from '../src/ui/workers.js';

/** A worker that answers its { id } a tick later (progress first when asked), or never (hang). */
function echoWorker(made, { hang = false } = {}) {
  const w = {
    posted: [],
    terminate() { this.dead = true; },
    postMessage(m) {
      this.posted.push(m);
      if (hang) return;
      setImmediate(() => {
        if (m.progress) w.onmessage({ data: { id: m.id, progress: 0.5, what: 'half' } });
        w.onmessage({ data: { id: m.id, out: m.x * 2 } });
      });
    },
  };
  made.push(w);
  return w;
}

test('workers: one pool, sized by the machine, task kinds sharing it, cancelled on a scene change', async () => {
  const made = [];
  const P = new WorkerPool({ size: 2, on: true });
  P.kind('a', { make: () => echoWorker(made), max: 2 }).kind('b', { make: () => echoWorker(made), max: 2, scene: false });
  // replies by id, progress on the way
  const seen = [];
  assert.deepEqual(await P.run('a', { x: 3, progress: true }, [], { onProgress: (f, what) => seen.push([f, what]) }).then((d) => d.out), 6);
  assert.deepEqual(seen, [[0.5, 'half']]);
  // four tasks of two kinds: never more than 2 workers at once (an idle one of the other kind let go for room)
  const all = await Promise.all([P.run('a', { x: 1 }), P.run('a', { x: 2 }), P.run('b', { x: 3 }), P.run('b', { x: 4 })]);
  assert.deepEqual(all.map((d) => d.out), [2, 4, 6, 8]);
  assert.ok(P.live.length <= 2 && made.length <= 4, `${P.live.length} live, ${made.length} made`);
  // the default size: the machine's threads less the page's own, 1..8
  assert.ok(new WorkerPool().size >= 1 && new WorkerPool().size <= 8);
  // a scene change: the scene's tasks rejected (cancelled), its busy workers ended; the editor's kept
  const H = new WorkerPool({ size: 3, on: true });
  const hung = [];
  H.kind('scene', { make: () => echoWorker(hung, { hang: true }) }).kind('editor', { make: () => echoWorker(hung, { hang: true }), scene: false });
  const s1 = H.run('scene', { x: 1 }).catch((e) => e);
  const e1 = H.run('editor', { x: 1 }).then(() => 'done', (e) => e);
  assert.equal(H.cancel('scene left'), 1);
  const err = await s1;
  assert.ok(err.cancelled && /scene left/.test(err.message));
  assert.ok(hung[0].dead && !hung[1].dead, 'the scene\'s worker ended, the editor\'s not');
  assert.equal(H.info().live, 1);
  H.cancel('page gone', { all: true });
  assert.ok((await e1).cancelled);
  // a worker failing: its tasks rejected ("worker" in the message: the callers do it themselves), the kind off
  const F = new WorkerPool({ size: 1, on: true });
  F.kind('f', { make: () => echoWorker([], { hang: true }) });
  const pf = F.run('f', { x: 1 }).catch((e) => e);
  F.live[0].w.onerror({ message: 'boom' });
  assert.ok(/worker/.test((await pf).message));
  assert.equal(F.send('f', { x: 1 }), 0, 'no worker for it now');
  // no workers at all (node): nothing sent
  assert.equal(new WorkerPool({ on: false }).kind('x', { make: () => ({}) }).send('x', {}), 0);  // (WP-DESIGNTHUMBS4) an open worker (the sculpt's) filling the pool: a task queued behind it starts once it is let go, with
  // no other task coming or going (it waited for the next send: the bake page's drape behind the sculpt)
  const O = new WorkerPool({ size: 1, on: true });
  const om = [];
  O.kind('sculpt', { make: () => echoWorker(om, { hang: true }), scene: false }).kind('drape', { make: () => echoWorker(om), max: 2, scene: false });
  const ow = O.open('sculpt');
  const pd = O.run('drape', { x: 5 });
  assert.equal(O.info().queued, 1, 'queued behind the open worker');
  O.close(ow);
  assert.equal((await pd).out, 10, 'started once the open worker was let go');
});

import { installFakeDom } from './fakeDom.js';

test('editor panel helpers: one el, h, mk and slider (ui/dom.js)', async () => {
  installFakeDom();
  const { el, h, mk, slider } = await import('../src/ui/dom.js');
  let clicked = 0;
  const b = el('button', { class: 'pill', title: 'Go', disabled: true, hidden: false, 'data-id': 'go', onclick: () => clicked++ }, 'Go ', 3, null, false, [mk('i', 'ic', '▶')]);
  assert.equal(b.className, 'pill');
  assert.equal(b.getAttribute('title'), 'Go');
  assert.equal(b.getAttribute('disabled'), '');
  assert.equal(b.getAttribute('hidden'), null, 'false: left out');
  assert.equal(b.children.length, 3, 'two texts and the icon; null and false left out');
  b.click();
  assert.equal(clicked, 1);
  const p = h('div', { className: 'lab', textContent: 'Head' });
  assert.ok(p.className === 'lab' && p.textContent === 'Head');
  const m = mk('span', 'x', 'text');
  assert.ok(m.className === 'x' && m.textContent === 'text');
  assert.equal(mk('div', 'row', mk('b'), mk('i')).children.length, 2, 'children');
  // the slider: its read-out, live while moved and once let go, set from outside
  const got = [];
  let started = 0;
  const s = slider('Size', { value: 0.5, min: 0, max: 1, step: 0.1, show: (v) => v.toFixed(1), id: 'size', rowId: 'row-size', commit: true }, (v, done) => got.push([v, done]), { onStart: () => started++ });
  assert.equal(s.className, 'sl');
  assert.equal(s.dataset.id, 'row-size');
  assert.equal(s.input.dataset.id, 'size');
  s.input.value = '0.7';
  s.input.dispatch('input');
  s.input.dispatch('change');
  assert.deepEqual(got, [[0.7, false], [0.7, true]]);
  assert.equal(started, 1);
  assert.equal(s.children[2].textContent, '0.7');
  s.set(0.2);
  assert.equal(s.children[2].textContent, '0.2');
  // one told only when let go (the cloth's)
  const late = [];
  const c = slider('Fit', { value: 0, min: -1, max: 1, step: 0.1, live: false, commit: true }, (v) => late.push(v));
  c.input.value = '0.3';
  c.input.dispatch('input');
  assert.equal(late.length, 0);
  c.input.dispatch('change');
  assert.deepEqual(late, [0.3]);
});

import { openDb, MemoryDb, prefs } from '../src/ui/store.js';

/** A small IndexedDB in memory: versions, upgrades, object stores, transactions; `quota` bytes, or it refuses to open. */
function fakeIdb({ refuse = false, quota = Infinity } = {}) {
  const dbs = new Map(); // name → { version, stores: Map(name → Map) }
  const later = (fn) => setImmediate(fn);
  const size = (v) => JSON.stringify(v ?? null).length;
  const used = () => [...dbs.values()].reduce((n, d) => n + [...d.stores.values()].reduce((m, s) => m + [...s.values()].reduce((k, v) => k + size(v), 0), 0), 0);
  const conn = (name) => {
    const D = dbs.get(name);
    return {
      version: D.version,
      objectStoreNames: { contains: (s) => D.stores.has(s) },
      createObjectStore: (s) => D.stores.set(s, new Map()),
      close() {},
      transaction(names, mode) {
        const t = { error: null };
        const ops = [];
        const reqOf = (fn) => {
          const r = {};
          ops.push(() => {
            try {
              r.result = fn();
              r.onsuccess?.();
              return null;
            } catch (e) {
              r.error = e;
              r.onerror?.();
              return e;
            }
          });
          return r;
        };
        t.objectStore = (s) => {
          const S = D.stores.get(s);
          return {
            get: (k) => reqOf(() => S.get(k)),
            getAll: () => reqOf(() => [...S.values()]),
            getAllKeys: () => reqOf(() => [...S.keys()]),
            put: (v, k) => reqOf(() => {
              if (mode !== 'readwrite') throw new Error('read only');
              if (used() + size(v) > quota) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
              S.set(k, v);
            }),
            delete: (k) => reqOf(() => S.delete(k)),
          };
        };
        later(() => {
          let err = null;
          for (const op of ops) err = op() ?? err;
          if (err) {
            t.error = err;
            (t.onerror ?? t.onabort)?.();
          } else t.oncomplete?.();
        });
        return t;
      },
    };
  };
  return {
    dbs,
    open(name, version) {
      const r = {};
      later(() => {
        if (refuse) {
          r.error = new Error('refused');
          return r.onerror?.();
        }
        let D = dbs.get(name);
        const fresh = !D;
        if (fresh) dbs.set(name, (D = { version: 0, stores: new Map() }));
        const want = version ?? (fresh ? 1 : D.version);
        if (want < D.version) {
          r.error = Object.assign(new Error('version'), { name: 'VersionError' });
          return r.onerror?.();
        }
        r.result = conn(name);
        if (want > D.version) {
          D.version = want;
          r.result = conn(name);
          r.onupgradeneeded?.();
        }
        r.result = conn(name);
        r.onsuccess?.();
      });
      return r;
    },
  };
}

test('browser storage: one way into IndexedDB (ui/store.js), versioned stores, private mode, quota', async () => {
  const idb = fakeIdb({ quota: 400 });
  const db = await openDb('t1', ['a'], { idb, fresh: true });
  assert.ok(!db.memory);
  assert.equal(await db.put('a', 'k', { x: 1 }), true);
  assert.deepEqual(await db.get('a', 'k'), { x: 1 });
  assert.equal(await db.get('a', 'none'), null);
  assert.deepEqual(await db.keys('a'), ['k']);
  assert.deepEqual(await db.getMany('a', ['k', 'none']), [{ x: 1 }, null]);
  await db.del('a', 'k');
  assert.deepEqual(await db.all('a'), []);
  // a newer page asks for a store the database has not: added by the next version, the old one kept
  await db.put('a', 'keep', 1);
  const db2 = await openDb('t1', ['a', 'b'], { idb, fresh: true });
  assert.equal(idb.dbs.get('t1').version, 2);
  assert.equal(await db2.get('a', 'keep'), 1);
  assert.equal(await db2.put('b', 'n', 2), true);
  // the quota: a write that does not fit is false, told once; the caller goes on
  let told = 0;
  const q = await openDb('t2', ['s'], { idb, fresh: true, onFull: () => told++ });
  assert.equal(await q.put('s', 'big', 'x'.repeat(1000)), false);
  assert.equal(await q.put('s', 'big2', 'x'.repeat(1000)), false);
  assert.ok(q.full && told === 1);
  // a private window (it refuses to open) and no IndexedDB at all: in memory, the same calls
  const p = await openDb('t3', ['s'], { idb: fakeIdb({ refuse: true }), fresh: true });
  assert.ok(p.memory && p instanceof MemoryDb);
  assert.equal(await p.put('s', 1, 'a'), true);
  assert.equal(await p.get('s', 1), 'a');
  assert.ok((await openDb('t4', ['s'], { idb: null, fresh: true })).memory);
  // opened once a page per name
  assert.equal(openDb('t5', ['s'], { idb: null }), openDb('t5', ['s'], { idb: null }));
  // prefs: localStorage that never throws
  const was = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {} };
  try {
    assert.equal(prefs.get('k', 'd'), 'd');
    assert.equal(prefs.set('k', 1), false);
    assert.deepEqual(prefs.json('k', { a: 1 }), { a: 1 });
  } finally {
    globalThis.localStorage = was;
  }
});

import { Simulation, TICK } from '../src/sim/simulation.js';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';

test('deterministic steps (hazard 11): fixed steps with the remainder carried, a cap by count, not ms', () => {
  // a stand-in simulation: its steps recorded
  const fake = (dt = 0.2) => {
    const S = Object.create(Simulation.prototype);
    S.dt = dt;
    S.steps = [];
    S.step = (h) => void S.steps.push(h);
    return S;
  };
  // the same 1 s of frames cut two ways: the same steps (1/60 s each), the remainder carried
  const a = fake(), b = fake();
  for (let k = 0; k < 60; k++) a.tick(1 / 60);
  const jitter = [1 / 30, 1 / 120, 1 / 45, 0.005, 1 / 50];
  let t = 0;
  for (let k = 0; t < 1 - 1e-9; k++) {
    const d = Math.min(jitter[k % jitter.length], 1 - t);
    b.tick(d);
    t += d;
  }
  assert.equal(a.steps.length, 60);
  assert.equal(b.steps.length, 60, `${b.steps.length} steps`);
  assert.ok(a.steps.every((h) => h === TICK.dt) && b.steps.every((h) => h === TICK.dt));
  // a time scale: steps of dt × rate (never more than the world's dt), a frame's cap scaled with it
  const c = fake(0.2);
  c.tick(1 / 60, { rate: 6 });
  assert.deepEqual(c.steps, [0.1]);
  const d = fake(0.2);
  d.tick(1 / 60, { rate: 60 });
  assert.ok(d.steps.length === 5 && d.steps.every((h) => h === 0.2), `${d.steps.length} steps of the world's dt`);
  // a long frame (the machine stalled): at most maxSteps, the rest kept up to maxLag, beyond it let go
  const e = fake();
  e.tick(2);
  assert.equal(e.steps.length, TICK.maxSteps);
  assert.ok(e.lastTick.capped && e.lastTick.dropped > 1.5 && e.tickAcc <= TICK.maxLag + 1e-9);
  e.tick(0);
  e.tick(1 / 60);
  assert.ok(e.steps.length <= 2 * TICK.maxSteps);
  // advance: a count of steps (was ms); stepWhole: whole steps only
  const f = fake(0.2);
  assert.equal(f.advance(1, 3), 0.6000000000000001);
  const g = fake(0.2);
  assert.ok(Math.abs(g.stepWhole(0.5) - 0.4) < 1e-12 && g.steps.length === 2);
});

test('deterministic steps: a scene stepped at 60 frames a second and at uneven ones ends the same', () => {
  const run = (frames) => {
    const sim = createSimulation(cloneScene(SCENARIOS.actsYard));
    for (const d of frames) sim.tick(d);
    const w = sim.world;
    let h = 0;
    for (let i = 0; i < w.airT.length; i += 7) h += w.airT[i] * (1 + (i % 13)) + w.vx[i] * 31;
    return { t: w.time, h, steps: sim.lastTick };
  };
  const even = Array.from({ length: 90 }, () => 1 / 60);
  const uneven = [];
  const cut = [1 / 30, 1 / 120, 1 / 40, 1 / 240, 0.02];
  for (let t = 0, k = 0; t < 1.5 - 1e-9; k++) {
    const d = Math.min(cut[k % cut.length], 1.5 - t);
    uneven.push(d);
    t += d;
  }
  const A = run(even), B = run(uneven);
  assert.ok(Math.abs(A.t - B.t) < 1e-9, `${A.t} vs ${B.t}`);
  assert.equal(A.h, B.h, 'the same air, to the bit');
});
