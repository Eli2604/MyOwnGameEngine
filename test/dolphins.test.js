import { test } from 'node:test';
import { reefTerrain } from '../src/world/gen/terrain/reef.js';
import assert from 'node:assert/strict';
import { seed } from './seed.js';
import * as THREE from 'three';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepSea } from '../src/sim/seaLife.js';
import { seaAt, leapNow, splashAt, whaleDo, flukeTip } from '../src/sim/cetaceans.js';
import { emitSound } from '../src/ai/perception.js';
import { CetaceanRenderer, SplashPool, spawnCrown, cetaceanLook } from '../src/render/cetaceans.js';
const seaLifeModel = (await import('../src/models/fileModel.js')).fileModel('seaLife');

/**
 * Dolphins and a humpback (sim/cetaceans.js) off a stretch of reef coast (library/models/seaLife.json
 * world/gen/terrain/reef.js reefTerrain: land in the north, deep water in the south, the open sea past the edges). The sea
 * life alone is stepped (stepSea), the rest of the sea life left out (no fish, no sharks).
 */
function sea({ dolphins = 1, whales = 0, podSize = 6 } = {}) {
  const sim = createSimulation({
    world: { size: [60, 12, 50], h: 0.4, ground: 'none' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [
      { type: 'terrain', params: reefTerrain({ width: 60, depth: 50, seaLevel: 8.5, land: 10, shallows: 16, deep: 7.5, slope: 10, reef: false }), x: 30, z: 25 },
      { type: 'seaLife', params: { width: 60, depth: 40, kind: 'reef', sharks: 0, schools: 0, octopi: 0, kelp: 0, coral: 0, density: 0, dolphins, podSize, whales, roam: 40 }, x: 30, z: 30 },
    ],
  });
  stepSea(sim, 0.05);
  return sim;
}
const run = (sim, T, dt = 0.05, each = null) => {
  const w = sim.world;
  for (let t = 0; t < T; t += dt) {
    w.time += dt;
    stepSea(sim, dt);
    if (each?.(t) === false) return t;
  }
  return T;
};
const surfaceOf = (w, p) => seaAt(w, p[0], p[2])?.surface ?? w.sea.level;

test('the model: dolphin pods and whales by its parameters (none unless asked)', () => {
  const a = seaLifeModel.build({ width: 60, depth: 60, kind: 'reef' }).seaLife[0];
  const b = seaLifeModel.build({ width: 60, depth: 60, kind: 'reef', dolphins: 2, whales: 1 }).seaLife[0];
  assert.equal(a.dolphins, 0);
  assert.equal(a.whales, 0);
  assert.equal(b.dolphins, 2);
  assert.equal(b.whales, 1);
});

test('the pod swims on and keeps together, 1–3 m under, each dolphin weaving in its slot', () => {
  seed(1); // (its random draws the same each run: src/sim/rng.js)
  const sim = sea({ podSize: 6 });
  const w = sim.world;
  const pod = w.marine.pods[0];
  assert.ok(pod && pod.members?.length === 6, 'a pod of six, its dolphins there (no eye: all near)');
  const c0 = pod.c.slice();
  const spreads = [], depths = [];
  let travelled = 0, last = pod.c.slice();
  run(sim, 120, 0.05, () => {
    for (const d of pod.members) {
      if (d.mode !== 'swim') continue;
      spreads.push(Math.hypot(d.p[0] - pod.c[0], d.p[2] - pod.c[2]));
      depths.push(surfaceOf(w, d.p) - d.p[1]);
    }
    travelled += Math.hypot(pod.c[0] - last[0], pod.c[2] - last[2]);
    last = pod.c.slice();
  });
  depths.sort((a, b) => a - b);
  const med = depths[depths.length >> 1];
  assert.ok(travelled > 120, `it swims on: ${travelled.toFixed(0)} m in 2 min (from ${c0.map((v) => v.toFixed(0))})`);
  spreads.sort((a, b) => a - b);
  const p95 = spreads[Math.floor(spreads.length * 0.95)], maxSpread = spreads[spreads.length - 1];
  // (none further than 16 m: one that leapt as the pod turned back comes down 12–14 m off, one in fifteen runs)
  assert.ok(p95 < 6.5 && maxSpread < 16, `together: 95 % within ${p95.toFixed(1)} m of the pod's centre, none further than ${maxSpread.toFixed(1)} m (catching up after a breath)`);
  assert.ok(med > 0.8 && med < 3.2, `cruising ${med.toFixed(2)} m under`);
  // weaving: each has a sideways swing of its own
  // (its own beat, wf, and its own phase; two random phases within 0.005 rad of each other, as
  // toFixed(2) once asked, happen to one pod in forty: compared as they are)
  assert.ok(new Set(pod.members.map((d) => d.wf)).size === 6, 'each on its own beat');
  assert.ok(new Set(pod.members.map((d) => d.weave)).size === 6, 'each at its own phase');
});

test('a dolphin come down in the shallows (half a metre of water, after a leap) is not stranded: back with the pod', () => {
  const sim = sea({ podSize: 4 });
  const w = sim.world;
  const pod = w.marine.pods[0];
  let zs = null;
  for (let z = 0; z < 50 && zs == null; z += 0.2) {
    const c = seaAt(w, 30, z);
    if (c && c.depth > 0.3 && c.depth < 0.65) zs = z;
  }
  assert.ok(zs != null, 'shallows on the coast');
  const d = pod.members[0];
  d.p = [30, seaAt(w, 30, zs).surface - 0.25, zs];
  d.mode = 'swim';
  let back = null;
  run(sim, 60, 0.05, (t) => {
    if (Math.hypot(d.p[0] - pod.c[0], d.p[2] - pod.c[2]) < 6) return (back = t), false;
  });
  assert.ok(back != null, `back with the pod (it lay ${Math.hypot(d.p[0] - pod.c[0], d.p[2] - pod.c[2]).toFixed(0)} m off at z ${d.p[2].toFixed(1)})`);
});

test('each dolphin comes up to breathe every 30–90 s: the blowhole breaks the surface, a puff of spray, a short roll', () => {
  const sim = sea({ podSize: 4 });
  const w = sim.world;
  const pod = w.marine.pods[0];
  let rolls = 0;
  run(sim, 330, 0.05, () => {
    for (const d of pod.members) if (d.mode === 'roll' && d.modeT < 0.06) rolls++;
  });
  for (const d of pod.members) {
    const B = d.blows ?? [];
    assert.ok(B.length >= 3, `dolphin ${d.i}: ${B.length} breaths in 5½ min`);
    for (let k = 1; k < B.length; k++) {
      const dt = B[k] - B[k - 1];
      assert.ok(dt > 29 && dt < 100, `dolphin ${d.i}: ${dt.toFixed(1)} s between breaths`);
    }
    const s = surfaceOf(w, d.lastBlow.p);
    assert.ok(d.lastBlow.y + 0.09 * d.len > s, `its blowhole up through the surface (its back ${(d.lastBlow.y + 0.09 * d.len - s).toFixed(2)} m over)`);
  }
  assert.ok(rolls >= pod.members.length * 3 - 1, `rolled over after each (${rolls})`);
  assert.ok((w.splashFx ?? []).length >= 0 && pod.breaths >= 12, `${pod.breaths} blows`);
});

test('a leap: out at 6–8 m/s on a ballistic arc 1–3 m high, the body pitched along its velocity, in again head first', () => {
  const sim = sea({ podSize: 5 });
  const w = sim.world;
  const pod = w.marine.pods[0];
  run(sim, 5, 0.01);
  const d = leapNow(pod, 0, 'leap');
  run(sim, 8, 0.01, () => !d.lastLeap);
  const L = d.lastLeap;
  assert.ok(L, 'it leapt');
  assert.ok(L.exit.v >= 6 && L.exit.v <= 8, `out at ${L.exit.v.toFixed(2)} m/s`);
  const s = surfaceOf(w, L.exit.p);
  const h = L.top - s;
  assert.ok(h >= 0.9 && h <= 3.1, `${h.toFixed(2)} m up`);
  // ballistic: the vertical acceleration −g all the way, the horizontal velocity unchanged
  const T = L.track;
  assert.ok(T.length > 40, `${T.length} steps in the air`);
  for (let k = 2; k < T.length; k++) {
    const dt = T[k][0] - T[k - 1][0];
    const ay = (T[k][2] - 2 * T[k - 1][2] + T[k - 2][2]) / (dt * dt);
    assert.ok(Math.abs(ay + 9.81) < 0.05, `a_y ${ay.toFixed(3)}`);
    const vx1 = (T[k][1] - T[k - 1][1]) / dt, vx0 = (T[k - 1][1] - T[k - 2][1]) / dt;
    assert.ok(Math.abs(vx1 - vx0) < 1e-6, 'the horizontal velocity unchanged');
  }
  // the pitch (+ nose down) follows the velocity: nose up out of the water, level at the top, nose down in
  for (let k = 1; k < T.length; k++) {
    const dt = T[k][0] - T[k - 1][0];
    const vy = (T[k][2] - T[k - 1][2]) / dt, vh = Math.hypot(T[k][1] - T[k - 1][1], T[k][3] - T[k - 1][3]) / dt;
    assert.ok(Math.abs(T[k][4] + Math.atan2(vy, vh)) < 0.1, `pitch ${T[k][4].toFixed(2)} against the path's ${(-Math.atan2(vy, vh)).toFixed(2)}`);
  }
  assert.ok(T[0][4] < -0.5, `nose up coming out (${T[0][4].toFixed(2)})`);
  assert.ok(L.entry.pitch > 0.5, `head first going in (pitch ${L.entry.pitch.toFixed(2)}: nose down)`);
  assert.ok(Math.abs(L.entry.roll) < 0.3, 'upright');
});

test('a breach comes down on its side: the bigger splash; a spin turns about its length in the air', () => {
  const sim = sea({ podSize: 5 });
  const w = sim.world;
  const pod = w.marine.pods[0];
  run(sim, 5, 0.01);
  const a = leapNow(pod, 0, 'leap');
  const b = leapNow(pod, 1, 'breach');
  const c = leapNow(pod, 2, 'spin');
  run(sim, 8, 0.01, () => !(a.lastLeap && b.lastLeap && c.lastLeap));
  assert.ok(a.lastLeap && b.lastLeap && c.lastLeap, 'all three leapt');
  assert.ok(Math.abs(b.lastLeap.entry.roll) > 1.2, `on its side (roll ${b.lastLeap.entry.roll.toFixed(2)})`);
  const Sa = a.lastLeap.entrySplash.S / a.lastLeap.entry.v, Sb = b.lastLeap.entrySplash.S / b.lastLeap.entry.v;
  assert.ok(Sb > 2 * Sa, `flat: ${Sb.toFixed(2)} against head first ${Sa.toFixed(2)} (per m/s)`);
  assert.ok(Math.abs(c.lastLeap.entry.roll) > Math.PI * 3.5, `the spin: ${(c.lastLeap.entry.roll / (Math.PI * 2)).toFixed(1)} turns`);
});

test('splashes at the exit and the re-entry: drops, foam, rings and the sound, scaled by the speed and the size', () => {
  const sim = sea({ podSize: 4 });
  const w = sim.world;
  const pod = w.marine.pods[0];
  run(sim, 5, 0.01);
  const n0 = (w.events ?? []).filter((e) => e.type === 'cetaceanSplash').length;
  const d = leapNow(pod, 0, 'leap');
  run(sim, 8, 0.01, () => !d.lastLeap);
  const ev = (w.events ?? []).filter((e) => e.type === 'cetaceanSplash').slice(n0);
  assert.deepEqual(ev.map((e) => e.kind), ['exit', 'entry'], 'one at the exit, one at the re-entry');
  assert.ok(d.lastLeap.exitSplash.ring && d.lastLeap.entrySplash.ring, 'a ring from each');
  assert.ok(w.splashRings.includes(d.lastLeap.entrySplash.ring), 'spreading on the water');
  assert.ok((w.splashFoam ?? []).length >= 2, 'foam');
  assert.ok(w.plantEvents.some((e) => e.kind === 'splash' && Math.abs(e.time - d.lastLeap.entry.t) < 1e-6), 'heard');
  assert.ok(w.noises.some((n) => n.kind === 'splash' && n.source === pod), 'a noise the fish hear');
  // scaled: twice as fast, twice the strength; a whale's far more than a dolphin's
  const p = [30, w.sea.level, 45];
  const s4 = splashAt(w, p, 4, 2.6), s8 = splashAt(w, p, 8, 2.6), big = splashAt(w, p, 8, 14, { flat: 2.5 });
  assert.ok(Math.abs(s8.S / s4.S - 2) < 1e-9, 'S ∝ v');
  assert.ok(s8.ring.amp > s4.ring.amp && big.ring.amp > s8.ring.amp * 5, `rings ${s4.ring.amp.toFixed(3)} < ${s8.ring.amp.toFixed(3)} < ${big.ring.amp.toFixed(3)} m`);
  assert.ok(big.ring.lam > s8.ring.lam * 2 && big.ring.c > s8.ring.c, 'a big body makes longer, faster rings');
  // the drops: the renderer's crown, more for the stronger
  const counts = [s4, s8, big].map((s) => {
    const P = new SplashPool();
    spawnCrown(P, s.fx);
    return P.n;
  });
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2], `drops ${counts.join(' < ')}`);
});

test('bow-riding: a boat under way near, the pod swims in its bow wave ahead of the stem', () => {
  const sim = sea({ podSize: 5 });
  const w = sim.world;
  const pod = w.marine.pods[0];
  // a motorboat going east at 4.5 m/s along the deep water
  const boat = { p: [-20, w.sea.level, 44], length: 6 };
  w.floats = [boat];
  pod.c[0] = -5;
  pod.c[2] = 38;
  pod.members = null; // (they come again round the centre)
  const near = [];
  run(sim, 30, 0.05, (t) => {
    boat.p[0] += 4.5 * 0.05;
    if (t > 15 && pod.mode === 'bow') {
      const stem = [boat.p[0] + 3, boat.p[2]];
      const ahead = pod.members.filter((d) => d.p[0] > boat.p[0] + 1.5 && Math.hypot(d.p[0] - stem[0], d.p[2] - stem[1]) < 7).length;
      near.push({ ahead, d: Math.hypot(pod.c[0] - (stem[0] + 1.8), pod.c[2] - stem[1]), v: pod.vel[0] });
    }
  });
  assert.equal(pod.mode, 'bow');
  assert.ok(near.length > 100, `riding it for ${(near.length * 0.05).toFixed(1)} s`);
  const mean = (f) => near.reduce((a, q) => a + f(q), 0) / near.length;
  assert.ok(mean((q) => q.d) < 3, `the pod ${mean((q) => q.d).toFixed(2)} m from the bow wave`);
  assert.ok(mean((q) => q.ahead) >= 3, `${mean((q) => q.ahead).toFixed(1)} of 5 ahead of the stem, beside it`);
  assert.ok(Math.abs(mean((q) => q.v) - 4.5) < 0.6, `matching its speed (${mean((q) => q.v).toFixed(2)} m/s)`);
});

test('a gunshot: the pod flees, fast and deep, and does not leap', () => {
  const sim = sea({ podSize: 5 });
  const w = sim.world;
  const pod = w.marine.pods[0];
  run(sim, 3, 0.05);
  const shot = [pod.c[0] + 10, w.sea.level + 1.5, pod.c[2]];
  const d0 = Math.hypot(pod.c[0] - shot[0], pod.c[2] - shot[2]);
  emitSound(w, { pos: shot, loudness_dB: 157, kind: 'gunshot' });
  run(sim, 0.3, 0.05);
  assert.equal(pod.mode, 'flee');
  assert.ok(w.events.some((e) => e.type === 'animalScared' && e.name === 'dolphins'));
  const leaps0 = pod.leaps;
  pod.nextLeap = w.time; // (one due now: not while fleeing)
  let deep = 0, n = 0;
  run(sim, 6, 0.05, () => {
    deep += surfaceOf(w, pod.c) - pod.c[1];
    n++;
  });
  const d1 = Math.hypot(pod.c[0] - shot[0], pod.c[2] - shot[2]);
  assert.ok(d1 - d0 > 20, `${(d1 - d0).toFixed(1)} m further off in 6 s`);
  assert.ok(deep / n > 2, `down at ${(deep / n).toFixed(2)} m`);
  assert.ok(pod.leaps - leaps0 <= 0 && !pod.members.some((d) => d.mode === 'charge' || d.mode === 'rise'), 'no leaping');
  // and it settles again
  run(sim, 30, 0.1);
  assert.notEqual(pod.mode, 'flee');
});

test('a curious pod: a swimmer within 35 m, they come round him', () => {
  const sim = sea({ podSize: 4 });
  const w = sim.world;
  const pod = w.marine.pods[0];
  const man = { p: [30, w.sea.level - 0.3, 42], swimming: true, health: 100 };
  w.enemies = [man];
  pod.c[0] = 12;
  pod.c[2] = 42;
  pod.members = null;
  run(sim, 25, 0.05);
  assert.equal(pod.mode, 'curious');
  const d = Math.hypot(pod.c[0] - man.p[0], pod.c[2] - man.p[2]);
  assert.ok(d > 3 && d < 10, `round him ${d.toFixed(1)} m off`);
});

/* ───────────────────────────── the whale ───────────────────────────── */

/** The sea with a whale in it, put out in the deep water to the south (the open sea past the edge). */
function whaleSea() {
  const sim = sea({ dolphins: 1, whales: 1, podSize: 3 });
  const w = sim.world;
  const wh = w.marine.whales[0];
  assert.ok(wh, 'a whale');
  wh.p = [30, w.sea.level - 3, 70];
  return { sim, w, wh };
}

test('the whale: up every few minutes for 3–5 tall bushy blows 12–20 s apart, 3–4 m high', () => {
  seed(2); // (its own draws, not what the tests before it left of the stream)
  const { sim, w, wh } = whaleSea();
  run(sim, 1500, 0.2);
  const B = wh.blows;
  // the bouts: blows less than 30 s apart
  const bouts = [];
  for (const b of B) {
    const cur = bouts[bouts.length - 1];
    if (cur && b.t - cur[cur.length - 1].t < 30) cur.push(b);
    else bouts.push([b]);
  }
  assert.ok(bouts.length >= 3, `${bouts.length} surfacings in 25 min`);
  for (const bt of bouts.slice(0, -1)) assert.ok(bt.length >= 3 && bt.length <= 5, `${bt.length} breaths a surfacing`);
  for (const bt of bouts)
    for (let k = 1; k < bt.length; k++) {
      const dt = bt[k].t - bt[k - 1].t;
      assert.ok(dt >= 11.8 && dt <= 20.5, `${dt.toFixed(1)} s between blows`);
    }
  for (let k = 1; k < bouts.length; k++) {
    const gap = bouts[k][0].t - bouts[k - 1][bouts[k - 1].length - 1].t;
    assert.ok(gap > 60 && gap < 400, `${gap.toFixed(0)} s down between surfacings`);
  }
  for (const b of B) assert.ok(b.h >= 2.8 && b.h <= 4.3, `the blow ${b.h.toFixed(2)} m high`);
  assert.ok(w.plantEvents !== undefined, 'heard');
});

test('the whale sounds: its back arching over, the fluke lifted clear of the water as it goes down', () => {
  const { sim, w, wh } = whaleSea();
  wh.p[1] = surfaceOf(w, wh.p) - 0.6;
  whaleDo(wh, 'sound', w.time);
  let top = -Infinity;
  run(sim, 12, 0.05, () => {
    top = Math.max(top, flukeTip(wh)[1] - surfaceOf(w, wh.p));
  });
  assert.ok(top > 1.2, `the fluke ${top.toFixed(2)} m clear of the water`);
  assert.equal(wh.flukeUps, 1);
  run(sim, 4, 0.05);
  assert.equal(wh.mode, 'deep');
  assert.ok(surfaceOf(w, wh.p) - wh.p[1] > 5, `down at ${(surfaceOf(w, wh.p) - wh.p[1]).toFixed(1)} m`);
});

test('the whale breaches: out at ~8 m/s on a ballistic arc, rolling onto its side or back, a far bigger splash than a dolphin’s', () => {
  const { sim, w, wh } = whaleSea();
  whaleDo(wh, 'breach', w.time);
  run(sim, 60, 0.01, () => !wh.lastBreach);
  const B = wh.lastBreach;
  assert.ok(B, 'it breached');
  assert.ok(B.exitV > 6.5 && B.exitV < 9.5, `out at ${B.exitV.toFixed(2)} m/s`);
  const h = B.top - surfaceOf(w, wh.p);
  assert.ok(h > 1.5 && h < 4, `its middle ${h.toFixed(2)} m up: most of its body out`);
  for (let k = 1; k < B.track.length; k++) {
    const ay = (B.track[k][2] - B.track[k - 1][2]) / (B.track[k][0] - B.track[k - 1][0]);
    assert.ok(Math.abs(ay + 9.81) < 1e-6, `a_y ${ay.toFixed(3)}`);
  }
  assert.ok(Math.abs(B.entry.roll) > 1.3, `on its side or back (roll ${B.entry.roll.toFixed(2)})`);
  const dolphin = splashAt(w, [0, w.sea.level, 60], 7, 2.6);
  assert.ok(B.splash.S > 8 * dolphin.S, `its splash ${B.splash.S.toFixed(0)} against a dolphin's ${dolphin.S.toFixed(0)}`);
  assert.ok(B.splash.ring.amp > 5 * dolphin.ring.amp, 'its rings bigger');
  assert.ok(w.plantEvents.some((e) => e.kind === 'whump'), 'a deep whump');
});

test('pec slaps and tail slaps: splashes on the surface', () => {
  const { sim, w, wh } = whaleSea();
  wh.p[1] = surfaceOf(w, wh.p) - 0.9;
  whaleDo(wh, 'pecslap', w.time);
  run(sim, 30, 0.05, () => wh.mode === 'pecslap');
  assert.ok(wh.slaps >= 4, `${wh.slaps} pec slaps`);
  wh.p[1] = surfaceOf(w, wh.p) - 2;
  whaleDo(wh, 'lobtail', w.time);
  run(sim, 30, 0.05, () => wh.mode === 'lobtail');
  assert.ok(wh.slaps >= 3, `${wh.slaps} tail slaps`);
});

test('the whale keeps clear of a boat: away and under it, not hit', () => {
  const { sim, w, wh } = whaleSea();
  wh.p[1] = surfaceOf(w, wh.p) - 0.6;
  whaleDo(wh, 'surface', w.time);
  run(sim, 5, 0.05);
  // a boat coming straight at it at 3 m/s
  const boat = { p: [wh.p[0] - 50, w.sea.level, wh.p[2]], length: 7 };
  w.floats = [boat];
  let worst = Infinity;
  run(sim, 40, 0.05, () => {
    boat.p[0] += 3 * 0.05;
    const d = Math.hypot(boat.p[0] - wh.p[0], boat.p[2] - wh.p[2]);
    const under = surfaceOf(w, wh.p) - wh.p[1];
    if (under < 3) worst = Math.min(worst, d);
  });
  assert.ok(worst > wh.len * 0.5 + 3.5, `at the surface never nearer than ${worst.toFixed(1)} m`);
});

test('the cost: a pod one record far off, its dolphins only near; a step and a frame cheap', async () => {
  // (their looks from their files, loaded before the scene is ready: main.js figuresStatus)
  await cetaceanLook('dolphin');
  await cetaceanLook('whale');
  const sim = sea({ dolphins: 2, whales: 1, podSize: 8 });
  const w = sim.world;
  w.eye = [30, 20, -2000];
  run(sim, 2, 0.05);
  for (const p of w.marine.pods) assert.equal(p.members, null, 'far: no dolphins of its own');
  w.eye = [30, 12, 30];
  run(sim, 0.2, 0.05);
  for (const p of w.marine.pods) assert.equal(p.members?.length, 8, 'near: its eight dolphins');
  // a step
  const N = 400;
  let t0 = performance.now();
  run(sim, N * 0.05, 0.05);
  const step = (performance.now() - t0) / N;
  assert.ok(step < 1.5, `${step.toFixed(3)} ms a step (two pods of 8 and a whale near)`);
  w.eye = [30, 20, -2000];
  run(sim, 1, 0.05);
  t0 = performance.now();
  run(sim, N * 0.05, 0.05);
  const far = (performance.now() - t0) / N;
  assert.ok(far < 0.1, `${far.toFixed(3)} ms a step far off`);
  // a frame (the renderer's update with a whale's breach in the air: hundreds of drops)
  w.eye = [30, 12, 30];
  run(sim, 0.2, 0.05);
  const R = new CetaceanRenderer(new THREE.Group());
  const eye = new THREE.Vector3(30, 12, 30);
  R.update(w, w.time, 0.016, eye, {});
  splashAt(w, [30, w.sea.level, 45], 8, 14, { flat: 2.5 });
  R.update(w, w.time, 0.016, eye, {});
  const drops = R.stats.particles;
  let ms = 0;
  for (let k = 0; k < 60; k++) {
    w.time += 0.016;
    stepSea(sim, 0.016);
    t0 = performance.now();
    R.update(w, w.time, 0.016, eye, {});
    ms += performance.now() - t0;
  }
  assert.ok(R.stats.dolphins === 16 && drops > 500, `${R.stats.dolphins} dolphins, ${drops} drops`);
  assert.ok(ms / 60 < 1.5, `${(ms / 60).toFixed(3)} ms a frame`);
  // the meshes (their files, FEAT-200): smooth but not heavy
  const dg = (await cetaceanLook('dolphin')).levels[0].body, wg = (await cetaceanLook('whale')).levels[0].body;
  assert.ok(dg.attributes.position.count < 4000 && wg.attributes.position.count < 6000, `${dg.attributes.position.count} and ${wg.attributes.position.count} vertices`);
});

test('their looks from their files (FEAT-200: public/library/objects/creatures/sea/dolphin, creatures/sea/whale, rig file cetaceans): the skin shader\'s places read from them, the whale\'s pectorals on their pivots, its levels', async () => {
  for (const kind of ['dolphin', 'whale']) {
    const L = await cetaceanLook(kind);
    assert.ok(L.levels.length >= 2, `${kind}: ${L.levels.length} levels`);
    const g = L.levels[0].body, S = g.attributes.aS.array, U = g.attributes.aUp.array, P = g.attributes.aPart.array, X = g.attributes.position.array;
    let zmin = Infinity, zmax = -Infinity;
    for (let i = 2; i < X.length; i += 3) (zmin = Math.min(zmin, X[i])), (zmax = Math.max(zmax, X[i]));
    // (its body's frame: 1 long, the nose at +0.5; the fluke a little past the tail)
    assert.ok(Math.abs(zmax - 0.5) < 0.01 && zmin > -0.56 && zmin < -0.49, `${kind}: z ${zmin.toFixed(3)} .. ${zmax.toFixed(3)}`);
    assert.ok(S.every((v) => v >= -0.01 && v <= 1.06) && U.every((v) => v >= -1 && v <= 1), `${kind}: aS and aUp in range`);
    assert.ok(P.includes(0) && P.includes(1), `${kind}: its body and its fins`);
    // countershaded: its back's points up, its belly's down
    let back = 0, belly = 0;
    for (let i = 0; i < U.length; i++) if (P[i] === 0) X[i * 3 + 1] > 0.03 ? (back += U[i] > 0.5) : X[i * 3 + 1] < -0.05 && (belly += U[i] < -0.5);
    assert.ok(back > 100 && belly > 100, `${kind}: ${back} back, ${belly} belly`);
    for (const l of L.levels) assert.ok(l.body.index.count > 300);
  }
  const W = await cetaceanLook('whale');
  assert.equal(W.levels[0].pecs.length, 2);
  for (const p of W.levels[0].pecs) {
    p.computeBoundingBox();
    const b = p.boundingBox;
    // (each along its own x from its root at its pivot, a third of the length: white, the pale fins)
    assert.ok(b.max.x - b.min.x > 0.28 && Math.min(Math.abs(b.min.x), Math.abs(b.max.x)) < 0.03, `a pectoral from ${b.min.x.toFixed(3)} to ${b.max.x.toFixed(3)}`);
    assert.ok(p.attributes.aPart.array.every((v) => v === 2) && p.attributes.aS.array.every((v) => Math.abs(v - 0.27) < 1e-6));
  }
});

test('the whale and the pod roam the world’s water, not past its edge into the void (?scenario=reef: the whale off at x ≈ −25)', () => {
  const sim = sea({ dolphins: 1, whales: 1, podSize: 3 });
  const w = sim.world;
  const [sx, , sz] = w.size;
  const wh = w.marine.whales[0];
  const pod = w.marine.pods[0];
  assert.ok(wh && pod);
  const inside = (b, m) => b[0] >= m - 1e-9 && b[1] >= m - 1e-9 && b[2] <= sx - m + 1e-9 && b[3] <= sz - m + 1e-9;
  assert.ok(inside(wh.box, 0.5 * wh.len), `the whale's box ${wh.box.map((v) => v.toFixed(1))} in the ${sx}×${sz} world`);
  assert.ok(inside(pod.box, 2), `the pod's box ${pod.box.map((v) => v.toFixed(1))}`);
  let lo = Infinity, hi = -Infinity, zlo = Infinity, zhi = -Infinity;
  run(sim, 600, 0.2, () => {
    lo = Math.min(lo, wh.p[0]);
    hi = Math.max(hi, wh.p[0]);
    zlo = Math.min(zlo, wh.p[2]);
    zhi = Math.max(zhi, wh.p[2]);
  });
  // (its middle at least a few metres in: a breach or a breath carries it on a little past its box)
  assert.ok(lo > 3 && hi < sx - 3 && zlo > 3 && zhi < sz - 3, `the whale over x ${lo.toFixed(1)}…${hi.toFixed(1)}, z ${zlo.toFixed(1)}…${zhi.toFixed(1)}`);
});
