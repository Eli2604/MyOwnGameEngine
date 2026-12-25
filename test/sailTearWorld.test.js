// FEAT-201 (WP-TEAR): rigTear's first users in the world: a gale's gust on the frigate's sails, round and chain shot
// through them, her jib boom through his canvas in a ram, the kraken's arms hauling through them, a missed blow
// into a hanging sheet or a balloon (src/vehicles/ship/sails.js sailClothLoad, tearSailAt, shotThroughSail,
// sparThroughSails, limbOnSails; sim/rigForceSinks.js rigTearAt).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { Frigate } from '../src/vehicles/ship/frigateSim.js';
import { SAIL, sailNet, sailClothLoad, shotThroughSail, sparThroughSails, limbOnSails, nodeNearSegment } from '../src/vehicles/ship/sails.js';
import { rigTearAt } from '../src/sim/rigForceSinks.js';
import { rigContact } from '../src/sim/rigForces.js';
import { KRAKEN_FORCES } from '../src/sim/kraken.js';
import { FIGHTER_FORCES } from '../src/sim/closeCombat.js';
import { makeCloth, CLOTHS } from '../src/sim/lines.js';
import { makeSoft } from '../src/sim/softBodies.js';
import { snapshotGraph, restoreGraph } from '../src/sim/snapshot.js';
import { damageOf } from '../src/vehicles/ship/damage.js';

const D = Math.PI / 180;
const windDirFor = (twa) => (Math.atan2(Math.sin(twa * D), -Math.cos(twa * D)) * 180) / Math.PI;
const STRONG = CLOTHS.sailcloth.strength * SAIL.sewn;

/** A frigate held still, all plain sail, the wind on her beam at U m/s gusting to `gust`, `s` seconds; edit before. */
function held(U, { s = 12, gust = 1.15, near = false, edit } = {}) {
  const F = new Frigate({ sails: 'set' });
  F.hold = { x: 0, z: 0, yaw: 0, period: 6 };
  F.braceAll(-0.5, 10);
  edit?.(F);
  const env = { wind: { speed: U, dir: windDirFor(90) }, near, gust };
  for (let k = 0; k < 30 * s; k++) F.step(1 / 30, env);
  return F;
}
const tornIds = (F) => Object.values(F.sails).filter((q) => (q.tears ?? 0) > 0).map((q) => q.id);
const mid = (net) => {
  const k = (net.rows >> 1) * net.cols + (net.cols >> 1);
  return [net.x[k * 3], net.x[k * 3 + 1], net.x[k * 3 + 2]];
};

test('a gale splits her unreefed topsails where they belly most; a stiff breeze and a moderate one leave them whole', () => {
  for (const U of [12, 16]) {
    const F = held(U);
    assert.deepEqual(tornIds(F), [], `${U} m/s: no sail split`);
    const q = F.sails.mainTopsail.clothLoad;
    assert.ok(q > 0 && q < STRONG, `${U} m/s: the main topsail's cloth at ${(q / 1000).toFixed(1)} kN/m of ${(STRONG / 1000).toFixed(0)}`);
  }
  const F = held(21);
  const ids = tornIds(F);
  assert.ok(ids.includes('mainTopsail') && ids.includes('foreTopsail'), `21 m/s gusting: the topsails split (${ids.join(', ')})`);
  assert.equal(F.sails.mainTopsail.tornBy, 'gale');
  assert.ok(F.sails.mainTopsail.torn > 0.05, `torn ${F.sails.mainTopsail.torn.toFixed(2)}`);
  // (no gust: the steady load alone a little under its strength at 21 m/s for the main topsail? its gust's snap is what does it)
  assert.ok(sailClothLoad(F.sails.mainTopsail, F.sails.mainTopsail.anchors, 1) < sailClothLoad(F.sails.mainTopsail, F.sails.mainTopsail.anchors, 1.15));
  console.log(`21 m/s gusting 15 %: split ${ids.join(', ')}`);
});

test('near the eye a gale\'s split runs on across its cloths and it blows out', () => {
  const F = held(21, { s: 15, near: true });
  const q = F.sails.mainTopsail;
  assert.ok(q.tears > 0 && q.blownOut, `the main topsail split and blown out (torn ${q.torn.toFixed(2)})`);
});

test('a reefed (or furled) sail rides out the same gale', () => {
  const F = held(21, {
    edit: (F) => {
      for (const id of ['mainTopsail', 'foreTopsail']) F.sails[id].set = F.sails[id].setTarget = 0.5;
      F.sails.mainTopgallant.set = F.sails.mainTopgallant.setTarget = 0;
    },
  });
  for (const id of ['mainTopsail', 'foreTopsail', 'mainTopgallant']) assert.ok(!(F.sails[id].tears > 0), `the ${id} whole`);
  const q = F.sails.mainTopsail.clothLoad;
  assert.ok(q < STRONG, `reefed: its cloth at ${(q / 1000).toFixed(1)} kN/m`);
});

test('round shot and chain shot tear a sail where they go through; a miss does nothing', () => {
  const run = (kind) => {
    const F = new Frigate({ sails: 'set' });
    const s = F.sails.mainTopsail;
    const net = sailNet(s, F.rig);
    const p = mid(net);
    const r = shotThroughSail(s, F.rig, [p[0] + 8, p[1], p[2]], [p[0] - 8, p[1], p[2]], { m: 5.4, d: 0.12, v: [-400, 0, 0], kind });
    return { r, s };
  };
  const round = run('round'), chain = run('chain');
  assert.ok(round.r.parted > 0 && round.s.tornBy === 'shot', `round shot: ${round.r.parted} threads`);
  // (at the sail's net's cells, ~2 m, a ball and a chain part the threads of the cell they go through alike)
  assert.ok(chain.r.parted >= round.r.parted && chain.s.tornBy === 'chain', `chain shot: ${chain.r.parted} threads against ${round.r.parted}`);
  // (a miss: its way nowhere near the cloth)
  const F = new Frigate({ sails: 'set' });
  assert.equal(shotThroughSail(F.sails.mainTopsail, F.rig, [0, 80, 30], [1, 80, 30], { m: 5.4, d: 0.12, v: [400, 0, 0] }), null);
});

test('her jib boom driven into his sails in a ram tears them; the kraken\'s arm hauling through them tears them, a touch does not', () => {
  const B = new Frigate({ sails: 'set' });
  const s = B.sails.foreCourse;
  const net = sailNet(s, B.rig);
  const p = mid(net);
  // (a stand-in for the rammer: her jib boom's spar across his fore course, in the world)
  const from = { L: { spars: { jibBoom: { a: B.toWorld([p[0] + 6, p[1], p[2]]), b: B.toWorld([p[0] - 1, p[1], p[2]]), r1: 0.12 } } }, toWorld: (q) => q };
  assert.ok(sparThroughSails(from, B, 1e6) > 0 && s.tornBy === 'ram', 'the fore course torn by the jib boom');
  assert.equal(sparThroughSails({ ...from, L: { spars: { jibBoom: { a: [0, 200, 0], b: [1, 200, 0], r1: 0.12 } } } }, B, 1e6), 0, 'nowhere near: nothing');
  // the kraken's arm: its points across the main topsail
  const K = new Frigate({ sails: 'set' });
  const t = K.sails.mainTopsail;
  const q = mid(sailNet(t, K.rig));
  const pts = new Float64Array(3 * 4);
  for (let i = 0; i < 4; i++) pts.set(K.toWorld([q[0] + 0.2, q[1] - 1.5 + i, q[2]]), i * 3);
  const sucker = rigContact(KRAKEN_FORCES, 'sucker');
  assert.equal(limbOnSails(K, pts, 4, 0.5, sucker, 5e4, 1, 1), 0, 'its suckers pressed on (50 kN): the canvas holds');
  assert.ok(limbOnSails(K, pts, 4, 0.5, sucker, 5e5, 1, 1) > 0 && t.tornBy === 'grip', 'hauling on her (500 kN) through it: torn');
});

test('a missed blow goes on into a hanging sheet (a kick tears cotton, not a shove) and a punch bursts a balloon', () => {
  const sheet = makeCloth({ material: 'cotton', width: 2, height: 2, pinTop: 'all', origin: [0, 2.5, 0] });
  const w = { lines: [sheet] };
  const foot = FIGHTER_FORCES.contacts.find((c) => c.limb === 'foot'), fist = FIGHTER_FORCES.contacts.find((c) => c.limb === 'hand');
  const at = mid(sheet);
  assert.equal(rigTearAt(w, fist, 600, at), 0, 'a shove: it holds');
  assert.ok(rigTearAt(w, foot, 5600, at) > 0, 'a side kick tears it');
  assert.equal(rigTearAt(w, foot, 5600, [at[0] + 5, at[1], at[2]]), 0, 'nowhere near it: nothing');
  const ball = makeSoft({ kind: 'balloon', pos: [0, 1.5, 0] });
  const W = { lines: [ball] };
  assert.ok(rigTearAt(W, fist, 600, [ball.x[0], ball.x[1], ball.x[2]]) > 0 && ball.popped, 'the balloon bursts');
});

test('torn sails drive her less: she is slower under them; and they are saved and loaded with her', () => {
  const run = (tear) => {
    const F = new Frigate({ sails: 'set' });
    F.braceAll(-0.3, 10);
    if (tear) for (const id of ['mainTopsail', 'foreTopsail', 'mainCourse']) {
      const s = F.sails[id];
      const net = sailNet(s, F.rig);
      shotThroughSail(s, F.rig, ...(() => { const p = mid(net); return [[p[0] + 8, p[1], p[2]], [p[0] - 8, p[1], p[2]]]; })(), { m: 5.4, d: 0.12, v: [400, 0, 0], kind: 'chain' });
      for (let k = 0; k < 6; k++) {
        const n = nodeNearSegment(net.x, net.n, [-50, net.x[k * 9 + 1], 0], [50, net.x[k * 9 + 1], 0], 99);
        if (n) shotThroughSail(s, F.rig, [net.x[n.k * 3] + 5, net.x[n.k * 3 + 1], net.x[n.k * 3 + 2]], [net.x[n.k * 3] - 5, net.x[n.k * 3 + 1], net.x[n.k * 3 + 2]], { m: 5.4, d: 0.12, v: [400, 0, 0], kind: 'chain' });
      }
    }
    const env = { wind: { speed: 10, dir: windDirFor(120) }, near: false };
    for (let k = 0; k < 30 * 60; k++) F.step(1 / 30, env);
    return F;
  };
  const whole = run(false), torn = run(true);
  const v = (F) => Math.hypot(F.body.vx, F.body.vz);
  const share = ['mainTopsail', 'foreTopsail', 'mainCourse'].map((id) => torn.sails[id].torn.toFixed(2));
  assert.ok(v(torn) < 0.95 * v(whole), `under torn sails ${v(torn).toFixed(2)} m/s, whole ${v(whole).toFixed(2)} m/s (torn ${share.join(' ')})`);
  // saved and loaded: her sails' torn and their nets' parted threads (sim/snapshot.js, the game's save)
  const bytes = snapshotGraph({ ship: torn });
  const fresh = { ship: new Frigate({ sails: 'set' }) };
  restoreGraph(bytes, fresh);
  const a = torn.sails.mainTopsail, b = fresh.ship.sails.mainTopsail;
  assert.equal(b.torn, a.torn);
  assert.equal(b.tears, a.tears);
  assert.deepEqual([...b.net.broken], [...a.net.broken]);
});

test('the sea battle: chain shot at his rig tears his sails where it goes through', () => {
  const sc = cloneScene(SCENARIOS.seaBattle);
  const sim = createSimulation(sc);
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  const [A, B] = sim.world.frigates;
  let k = 0;
  const tears = () => [A, B].reduce((n, F) => n + Object.values(F.ship.sails).reduce((m, q) => m + (q.tears ?? 0), 0), 0);
  for (; k < 6000 && tears() < 3; k++) {
    sim.step(sim.dt);
    // (both laid for the rig once engaged: chain and bar, src/ai/commanders/battle.js)
    for (const F of [A, B]) if (F.battle && !F.battle.forced) F.battle.forced = 'dismast';
  }
  const by = [A, B].flatMap((F) => Object.values(F.ship.sails).filter((q) => q.tears > 0).map((q) => `${F.nation} ${q.id} ${q.tornBy} ${q.tears}`));
  console.log(`after ${(k * sim.dt).toFixed(0)} s: ${by.join('; ')}; rig hits ${damageOf(A).rigHits + damageOf(B).rigHits}`);
  assert.ok(tears() >= 3, `threads parted by shot (${by.join('; ')})`);
  assert.ok([A, B].some((F) => Object.values(F.ship.sails).some((q) => q.tornBy === 'chain')), 'chain shot among them');
});

test('the storm (krakenStorm without its kraken): her topsails split in the gale', () => {
  const sc = cloneScene(SCENARIOS.krakenStorm);
  sc.objects = sc.objects.filter((o) => o.type !== 'kraken');
  const sim = createSimulation(sc);
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  const F = sim.world.frigates[0];
  let k = 0;
  for (; k < 2400 && !tornIds(F.ship).length; k++) sim.step(sim.dt);
  const ids = tornIds(F.ship);
  console.log(`the storm: ${ids.join(', ')} split after ${(k * sim.dt).toFixed(0)} s`);
  assert.ok(ids.length > 0, 'a sail split in the gale');
});

test('her sails\' cloth meets her masts and hull (FEAT-241): aback a sail lies against its mast, not through it; a piece torn off falls on her deck, not through her', async () => {
  const { halfBreadth, DECK_Y, BREAKS } = await import('../src/vehicles/ship/frigateLayout.js');
  const { part } = await import('../src/sim/lines.js');
  // aback: the wind from ahead on her square sails, braced square
  const F = new Frigate({ sails: 'set' });
  F.hold = { x: 0, z: 0, yaw: 0, period: 6 };
  F.braceAll(0, 10);
  const env = { wind: { speed: 14, dir: windDirFor(0) }, near: true };
  let inside = 0, minD = Infinity;
  const mast = F.L.masts.find((m) => m.id === 'main');
  for (let k = 0; k < 30 * 8; k++) {
    F.step(1 / 30, env);
    if (k < 30 * 4) continue;
    for (const id of ['mainTopsail', 'mainCourse']) {
      const x = F.sails[id].net.x;
      for (let i = 0; i < x.length / 3; i++) {
        const pt = mast.parts.find((p) => x[i * 3 + 1] >= p.a[1] && x[i * 3 + 1] <= p.b[1]);
        if (!pt) continue;
        const d = Math.hypot(x[i * 3] - pt.a[0], x[i * 3 + 2] - pt.a[2]);
        minD = Math.min(minD, d);
        if (d < 0.8 * pt.r0) inside++;
      }
    }
  }
  assert.ok(F.sails.mainTopsail.backed, 'aback');
  assert.equal(inside, 0, `no point of her main sails inside her mainmast (nearest ${minD.toFixed(2)} m from its axis)`);
  // the main course torn right across at its head: it falls; on her deck, not through her
  const G = new Frigate({ sails: 'set' });
  G.hold = { x: 0, z: 0, yaw: 0, period: 6 };
  G.braceAll(-0.5, 10);
  const e2 = { wind: { speed: 4, dir: windDirFor(90) }, near: true };
  for (let k = 0; k < 30 * 3; k++) G.step(1 / 30, e2);
  const s = G.sails.mainCourse, net = s.net;
  const g = net.cols;
  for (let i = 0; i < g - 1; i++) part(net, net.downStart + i + 1 + 0 * g, 'cut'), part(net, i + 1 * (g - 1), 'cut');
  for (let i = 0; i < g; i++) part(net, net.downStart + i, 'cut');
  for (let k = 0; k < 30 * 10; k++) G.step(1 / 30, e2);
  let under = 0, low = Infinity;
  const x = net.x;
  for (let i = 0; i < x.length / 3; i++) {
    const px = x[i * 3], py = x[i * 3 + 1], pz = x[i * 3 + 2];
    low = Math.min(low, py);
    const deck = px < BREAKS.quarterdeck || px > BREAKS.forecastle ? DECK_Y.quarterdeck : DECK_Y.upper;
    if (py < deck - 0.3 && py > -1 && Math.abs(pz) < halfBreadth(px, deck) - 0.3) under++;
  }
  console.log(`the main course cut from its yard: its lowest point ${low.toFixed(2)} m over her waterline, ${under} inside her hull`);
  assert.ok(s.rent > 0.5 || low < 15, 'it came down');
  assert.equal(under, 0, 'none of it inside her hull');
});
