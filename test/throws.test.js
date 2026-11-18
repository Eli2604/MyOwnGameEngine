import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MELEE, resolveMelee, applyMelee, stepKnocked } from '../src/ai/melee.js';
import { THROW_FLIGHT, startThrown, stepThrown } from '../src/ai/thrown.js';

/**
 * A man (a guard, his patrol held still) thrown in a world: `objects` round him, him at `at`
 * facing the thrower who stands `PAIR` m off towards `towards` ([x, z]). Returns the world and him.
 */
function scene(objects, at, towards, { kind = 'hipThrow', y = null } = {}) {
  const sim = createSimulation({ world: { size: [24, 8, 16], h: 0.2, ground: 'grass' }, weather: { windSpeed: 0 }, objects: [{ type: 'enemy', params: { count: 1, patrol: 'wander' }, x: at[0], z: at[1] }, ...objects], noFire: true });
  sim.step(sim.dt);
  const w = sim.world;
  const m = w.enemies[0];
  const floorY = y ?? sim.ai.floorAt(at[0], at[1], 3) ?? 0;
  m.p = [at[0], floorY, at[1]];
  const l = Math.hypot(towards[0], towards[1]);
  const att = { p: [at[0] + (towards[0] / l) * 0.6, floorY, at[1] + (towards[1] / l) * 0.6], yaw: Math.atan2(-towards[0], -towards[1]) };
  m.yaw = Math.atan2(towards[0], towards[1]);
  const res = resolveMelee(att, m, kind, 0.6, { now: w.time });
  assert.ok(res.hit && res.down);
  const h0 = m.health;
  applyMelee(m, res, w.time, att, { flight: true });
  return { sim, w, m, att, h0, throwDmg: res.dmg };
}

/** Step until he is up (or t s): what happened on the way. */
function run(sim, m, t = 12) {
  const w = sim.world;
  const seen = { release: null, maxY: -Infinity, minY: Infinity, limp: false, lying: null, up: null, path: [] };
  const end = w.time + t;
  while (w.time < end) {
    sim.step(sim.dt);
    const T = m.thrown;
    if (T?.c && !seen.release) seen.release = T.c.slice();
    if (T?.c) {
      seen.maxY = Math.max(seen.maxY, T.c[1]);
      seen.minY = Math.min(seen.minY, m.p[1]);
      seen.path.push(T.c.slice());
    }
    seen.limp ||= !!m.limp;
    seen.walls = T?.hitWall ?? seen.walls ?? 0;
    seen.landHurt = T?.landHurt ?? seen.landHurt ?? 0;
    seen.rolled = T?.rolled ?? seen.rolled ?? 0;
    seen.landings = T?.landings ?? seen.landings ?? 0;
    if (T?.phase === 'lying' && !seen.lying) seen.lying = { p: m.p.slice(), t: w.time };
    if (seen.lying && !T && !seen.up) seen.up = { t: w.time, anim: m.anim, p: m.p.slice() };
    if (seen.up && w.time > seen.up.t + 1) break;
  }
  return seen;
}

test('the flight: let go at the release with the throw\'s momentum; a wall bounces him back; he lands, rolls, stops (pure)', () => {
  // a flat floor at 0 and a wall at x = 3
  const host = { solid: (x, y) => y < 0 || x > 3, floor: () => 0 };
  const m = { p: [0, 0, 0], health: 100 };
  startThrown(m, 'shoulderThrow', [1, 0], 0, { stun: 2 });
  const ev = [];
  for (let t = 0; t < 8 && (m.thrown || !ev.some((e) => e.type === 'up')); t += 0.05) ev.push(...stepThrown(m, 0.05, host, t));
  const rel = ev.find((e) => e.type === 'release');
  assert.ok(rel && Math.abs(rel.v[0] - THROW_FLIGHT.shoulderThrow.vh) < 1e-9, 'his momentum: along the throw');
  const wall = ev.find((e) => e.type === 'wall');
  assert.ok(wall && wall.normal[0] === -1 && wall.speed > 2, 'into the wall');
  assert.ok(m.p[0] < 3 - 0.2, `back off it: ${m.p[0].toFixed(2)}`);
  assert.ok(ev.some((e) => e.type === 'land') && ev.some((e) => e.type === 'up'), 'landed, then up');
});

test('thrown towards a wall: he hits it (an impact, hurt by it) and comes back off it', () => {
  // the wall 1.4 m beyond the thrower: a shoulder throw carries him into it
  const { sim, w, m, h0, throwDmg } = scene([{ type: 'wall', params: { length: 6, height: 2.5, thickness: 0.4, material: 'brick' }, x: 8.4, z: 8, rotation: 90 }], [6, 8], [1, 0], { kind: 'shoulderThrow' });
  const evBefore = w.events.length;
  const s = run(sim, m);
  assert.ok(s.limp, 'limp through the air (a ragdoll)');
  assert.ok(s.walls >= 1, 'hit the wall');
  const hit = w.events.slice(evBefore).find((e) => e.type === 'impact' && /wall/.test(e.name));
  assert.ok(hit && hit.damage > 2, `the impact: ${hit?.damage?.toFixed(1)} hp, ${hit?.speed?.toFixed(1)} m/s`);
  assert.ok(m.health < h0 - throwDmg - 2, `hurt by it: ${h0} → ${m.health.toFixed(0)} (the throw ${throwDmg})`);
  const maxX = Math.max(...s.path.map((c) => c[0]));
  assert.ok(maxX < 8.2 - 0.1, `not through it: ${maxX.toFixed(2)}`);
  assert.ok(s.lying && s.lying.p[0] < maxX - 0.05, `back off it: lies at ${s.lying.p[0].toFixed(2)}, got to ${maxX.toFixed(2)}`);
  assert.ok(s.up, 'and gets up');
});

test('thrown over a ledge: he goes over it and down, and the fall hurts him', () => {
  // on a block 2 m high whose edge is 1.2 m beyond the thrower
  const block = { type: 'wall', params: { length: 8, height: 2, thickness: 7.6, material: 'concrete' }, x: 4, z: 8, rotation: 90 };
  const { sim, m, h0, throwDmg } = scene([block], [6.2, 8], [1, 0], { kind: 'hipThrow' });
  assert.ok(m.p[1] > 1.9, `on the block: ${m.p[1]}`);
  const s = run(sim, m);
  assert.ok(s.limp);
  assert.ok(s.minY < 0.3 && s.lying && s.lying.p[1] < 0.3, `down off it: lies at ${s.lying?.p[1]?.toFixed(2)} m`);
  assert.ok(s.lying.p[0] > 7.8, 'beyond its edge');
  assert.ok(s.landHurt > 3 && m.health < h0 - throwDmg - 3, `hurt by the fall: ${s.landHurt.toFixed(1)} hp more than the throw`);
});

test('thrown on open ground: he lands, rolls on a little, lies a moment and gets up', () => {
  const { sim, m, h0, throwDmg } = scene([], [8, 8], [1, 0], { kind: 'hipThrow' });
  const s = run(sim, m);
  assert.ok(s.limp && s.landings >= 1, 'landed');
  assert.ok(s.rolled > 0.2, `rolled on: ${s.rolled.toFixed(2)} m`);
  // over the thrower (at 8.6), about the throw's distance
  assert.ok(s.lying.p[0] > 8.6 + 0.3 && s.lying.p[0] < 8 + MELEE.hipThrow.land + 1.6, `lies at ${s.lying.p[0].toFixed(2)}`);
  assert.ok(Math.abs(m.health - (h0 - throwDmg)) < 1e-6, `no harm beyond the throw's own: ${h0 - m.health}`);
  assert.ok(s.up && s.up.anim === 'getUp' && !m.limp, `up again: ${JSON.stringify(s.up)}`);
  assert.ok(Math.abs(s.up.p[1] - 0.2) < 0.25, 'on his feet on the ground');
});

test('a foot sweep: back off his swept foot, down where he stood; badly hurt he stays down', () => {
  const { sim, m } = scene([], [8, 8], [1, 0], { kind: 'footSweep' });
  const s = run(sim, m);
  assert.ok(s.lying.p[0] < 8, `swept back: ${s.lying.p[0].toFixed(2)}`);
  // hurt badly
  const b = scene([], [8, 8], [1, 0], { kind: 'hipThrow' });
  b.m.health = 20;
  const s2 = run(b.sim, b.m);
  assert.ok(s2.up && b.m.anim === 'woundedDown', `stays down: ${b.m.anim}`);
});

test('a squad man thrown: down until he is still, then his stepKnocked gets him up', () => {
  const a = { p: [0, 0, 0.6], yaw: Math.PI };
  const m = { p: [0, 0, 0], yaw: 0, health: 100, squad: 'R1' };
  const r = resolveMelee(a, m, 'hipThrow', 0.6, { now: 0 });
  applyMelee(m, r, 0, a, { flight: true });
  assert.ok(m.thrown && stepKnocked(m, 5), 'down while thrown');
  assert.ok(m.p[2] === 0, 'not put where the clip lands while he flies');
});

test('you, thrown (the walk-through: a stand-in for you on the same flight): into the wall, the harm is yours', async () => {
  const { thrownHost, thrownImpact } = await import('../src/sim/thrown.js');
  const sim = createSimulation({ world: { size: [16, 6, 12], h: 0.2, ground: 'grass' }, objects: [{ type: 'wall', params: { length: 6, height: 2.5, thickness: 0.4, material: 'brick' }, x: 8, z: 8 }], noFire: true });
  sim.step(sim.dt);
  const w = sim.world;
  const me = { p: [8, 0.2, 6], health: 100 };
  // thrown by a man at z 6.6 (towards the wall): over him and on
  startThrown(me, 'shoulderThrow', [0, 1], w.time, { stun: 1.5 });
  let harm = 0, wall = false, t = w.time;
  const host = thrownHost(sim);
  while (me.thrown && t < w.time + 10) {
    for (const ev of stepThrown(me, 0.05, host, t)) {
      thrownImpact(sim, me, 'shoulderThrow', ev, (d) => (harm += d));
      wall ||= ev.type === 'wall';
    }
    t += 0.05;
  }
  assert.ok(wall && harm > 2, `into the wall, hurt: ${harm.toFixed(1)}`);
  assert.ok(!me.thrown && me.p[2] < 7.8, 'stopped short of it, up');
});

test('the dojo yard: each pair throws again and again; into the wall, off the terrace, on open ground; up each time', async () => {
  const { SCENARIOS } = await import('../src/scenarios.js');
  const sc = SCENARIOS.dojo;
  const sim = createSimulation({ world: sc.world, objects: sc.objects, noFire: true });
  const w = sim.world;
  const thrown = w.enemies.filter((e) => e.throwPair?.role === 'thrown');
  assert.equal(thrown.length, 3);
  const S = thrown.map(() => ({ throws: 0, walls: 0, fallHurt: 0, ups: 0, was: false, minY: Infinity }));
  while (w.time < 45) {
    sim.step(sim.dt);
    thrown.forEach((e, i) => {
      const s = S[i];
      if (e.thrown && !s.was) s.throws++;
      if (e.thrown) {
        s.walls = Math.max(s.walls, e.thrown.hitWall ?? 0);
        s.fallHurt = Math.max(s.fallHurt, e.thrown.landHurt ?? 0);
        s.minY = Math.min(s.minY, e.p[1]);
      }
      if (!e.thrown && s.was) s.ups++;
      s.was = !!e.thrown;
    });
  }
  for (const s of S) assert.ok(s.throws >= 4 && s.ups >= 3, `bouts: ${JSON.stringify(s)}`);
  assert.ok(S[0].walls >= 1, 'the left pair: into the wall');
  assert.ok(S[1].minY < 0.5 && S[1].fallHurt > 3, `the middle pair: off the terrace (${S[1].minY.toFixed(2)} m), hurt by the fall`);
  assert.ok(S[2].walls === 0 && S[2].fallHurt < 1, 'the right pair: open ground');
  assert.ok(thrown.every((e) => !e.dead));
});
