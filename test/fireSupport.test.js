import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepCornered, requestSupport, stepSupport, SUPPORT, waysBlocked, gridRef, closing } from '../src/ai/fireSupport.js';

// Closing in on a cornered enemy, the report on the radio, the cordon, fire support called and
// delivered (ai/fireSupport.js), danger close.

/** A team (a stand-in for ai/squad.js: what fireSupport reads of it). */
function team(unit, side, men, o = {}) {
  const said = [];
  const sq = {
    unit, side, time: 0, radioQueue: [], said, seen: o.seen ?? [], host: { side, solid: o.solid ?? (() => false), peers: () => o.peers?.() ?? [sq], supportWanted: o.support ?? null, supportEta: o.eta ?? null },
    members: () => men, alive: () => true, radioMan: () => men[0], say: (m, text, kind) => said.push({ text, kind }),
  };
  return sq;
}
const man = (p, side, extra = {}) => ({ p: p.slice(), side, health: 100, kit: { radio: 'handheld' }, ...extra });
/** The ballistic landing of a rocket fired with no motor (x, z where it comes down to y). */
function landing(g, y = 0) {
  const [vx, vy, vz] = g.v;
  const h = g.p[1] - y;
  const t = (vy + Math.sqrt(vy * vy + 2 * 9.81 * h)) / 9.81;
  return [g.p[0] + vx * t, y, g.p[2] + vz * t];
}

test('a team closing in on an enemy hemmed in by walls reports it on the radio (where, how many, which way), the other teams move to cut it off, and it calls for support', () => {
  // the enemy in a dead end: walls round it on all sides but one (x < 52 open)
  const E = [55, 0, 20];
  const solid = (x, y, z) => (x > 58 || Math.abs(z - 20) > 3) && Math.abs(x - 55) < 8 && Math.abs(z - 20) < 8;
  assert.ok(waysBlocked(solid, E) >= 5);
  const red = [man(E, 'red', { name: 'r1' }), man([56, 0, 21], 'red', { name: 'r2' })];
  const A = team('Alpha', 'blue', [man([30, 0, 20], 'blue'), man([31, 0, 21], 'blue'), man([30, 0, 22], 'blue')], { seen: red, solid, support: 'jet', peers: () => squads });
  const B = team('Bravo', 'blue', [man([20, 0, 60], 'blue'), man([21, 0, 60], 'blue')], { peers: () => squads });
  const squads = [A, B];
  const w = { time: 0, events: [], projectiles: [], enemies: [...A.members(), ...B.members(), ...red], commandPost: null };
  stepCornered({ world: w, fireRocket: () => {} }, squads);
  const report = A.said.find((s) => s.kind === 'contact');
  assert.ok(report, 'a radio report');
  assert.match(report.text, new RegExp(`^All stations, Alpha: enemy cornered, grid ${gridRef([55.5, 0, 20.5])}, two men, static, 25 metres out, moving up$`));
  assert.ok(w.events.some((e) => e.type === 'cornered'));
  const cut = B.radioQueue.find((q) => q.order?.kind === 'flank');
  assert.ok(cut, 'Bravo answers: to cut it off');
  assert.ok(Math.hypot(cut.order.to[0] - E[0], cut.order.to[2] - E[2]) > 10 && cut.order.to[0] > E[0], 'on the enemy\'s far side from Alpha');
  const call = A.said.find((s) => s.kind === 'order');
  assert.match(call.text, /^Command, Alpha: request air strike, grid \d{4} \d{4}, (laser on|marked by red smoke), danger close 70 metres$/);
  assert.ok(A.radioQueue.some((q) => /Command: air strike approved, Hammer inbound, ETA \d+ seconds/.test(q.text)), 'acknowledged with its ETA');
  stepCornered({ world: w, fireRocket: () => {} }, squads);
  assert.equal(A.said.filter((s) => s.kind === 'contact').length, 1, 'once');
});

test('the cornered call fits how far off the team still is, and is not said again when a man it reported drops out of sight and comes back', () => {
  assert.equal(closing(28), '28 metres out, moving up');
  assert.equal(closing(15), 'closing in');
  assert.equal(closing(5), 'going in');
  const E = [55, 0, 20];
  const solid = (x, y, z) => (x > 58 || Math.abs(z - 20) > 3) && Math.abs(x - 55) < 8 && Math.abs(z - 20) < 8;
  const red = [man(E, 'red', { name: 'r1' }), man([56, 0, 21], 'red', { name: 'r2' })];
  const A = team('Alpha', 'blue', [man([42, 0, 20], 'blue'), man([43, 0, 21], 'blue'), man([42, 0, 22], 'blue')], { seen: red.slice(), solid, peers: () => [A] });
  const w = { time: 0, events: [], projectiles: [], enemies: [...A.members(), ...red], commandPost: null };
  const sim = { world: w, fireRocket: () => {} };
  stepCornered(sim, [A]);
  const said = () => A.said.filter((s) => s.kind === 'contact');
  assert.match(said()[0].text, /, closing in$/, `13 m off: closing in (${said()[0].text})`);
  // r2 out of sight a moment, then back: no new call
  for (const seen of [[red[0]], red.slice(), [red[1]], red.slice()]) {
    A.seen = seen;
    w.time += 1;
    stepCornered(sim, [A]);
  }
  assert.equal(said().length, 1, 'said once');
});

/** A strike from the air: rockets onto the mark, after the ETA; the caller's men pulled out of its danger radius first. */
function airStrike(kind) {
  const E = [100, 0, 50];
  const friend = man([100 + SUPPORT[kind].danger * 0.4, 0, 52], 'blue');
  const A = team('Alpha', 'blue', [man([60, 0, 50], 'blue'), friend], { eta: { [kind]: 3 } });
  const enemy = man(E, 'red');
  const w = { time: 0, events: [], projectiles: [], enemies: [...A.members(), enemy], helis: kind === 'heli' ? [{ ai: { side: 'blue', p: [40, 30, 50] } }] : [] };
  const fired = [];
  const sim = { world: w, fireRocket: (from, vel) => (w.projectiles.push({ type: 'rocket', p: from.slice(), v: vel.slice() }), fired.push({ t: w.time, friend: friend.p.slice() })) };
  const M = requestSupport(sim, A, E, kind);
  assert.ok(M, `${kind}: called`);
  for (let t = 0; t < 10; t += 0.05) {
    w.time += 0.05;
    A.time += 0.05;
    stepSupport(sim, 0.05);
  }
  return { E, w, fired, friend, A };
}

test('support delivered by a helicopter\'s gun run and a jet\'s strike: rockets onto the mark after the ETA; danger close, the friendly men pulled back first and not hit', () => {
  for (const kind of ['heli', 'jet']) {
    const { E, w, fired, friend, A } = airStrike(kind);
    assert.ok(fired.length >= 4, `${kind}: ${fired.length} rockets`);
    assert.ok(fired[0].t >= 3 - 1e-6, 'not before its ETA');
    for (const g of w.projectiles) {
      const q = landing(g);
      assert.ok(Math.hypot(q[0] - E[0], q[2] - E[2]) < 4, `${kind}: on the mark (${q[0].toFixed(1)}, ${q[2].toFixed(1)})`);
      assert.ok(Math.hypot(q[0] - friend.p[0], q[2] - friend.p[2]) > SUPPORT[kind].danger * 0.8, `${kind}: well clear of the friendly`);
    }
    for (const f of fired) assert.ok(Math.hypot(f.friend[0] - E[0], f.friend[2] - E[2]) >= SUPPORT[kind].danger, 'he was out of the danger radius when it struck');
    assert.ok(A.said.some((s) => /danger close, pulling back/.test(s.text)), 'danger close, called');
    if (kind === 'heli') assert.equal(w.projectiles[0].p[0], 40, 'from the helicopter, where it is');
  }
});

test('support delivered by a sniper (an aimed shot from where he lies) and a tank (its gun laid on the mark, HE)', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  // the sniper: a real world (the shot's flight and its wound), the men put in it
  {
    const sim = createSimulation({ world: { size: [120, 8, 30], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [] });
    const w = sim.world;
    const sniper = man([10, 0.5, 15], 'blue', { primary: 'marksman', name: 'Hawk' });
    const enemy = man([90, 0.5, 15], 'red', { name: 'target' });
    w.enemies.push(sniper, enemy);
    const A = team('Alpha', 'blue', [man([70, 0.5, 15], 'blue')], { eta: { sniper: 1 } });
    const M = requestSupport(sim, A, enemy.p, 'sniper');
    assert.ok(M && M.unit === sniper, 'the sniper tasked');
    for (let t = 0; t < 5; t += 0.1) {
      w.time += 0.1;
      stepSupport(sim, 0.1);
    }
    assert.ok(w.events.some((e) => e.type === 'supportShot'), 'he fired');
    assert.ok(enemy.health < 100 || enemy.dead || (enemy.wounds && Object.keys(enemy.wounds).length), `the target hit (${enemy.health})`);
  }
  // the tank: its crew lay on the mark and fire HE
  {
    const sim = createSimulation({ world: { size: [200, 8, 40], h: 1, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'tank', params: { side: 'blue', crewMen: 2 }, x: 20, z: 20, y: 'auto' }, { type: 'wall', params: { length: 3, height: 2, thickness: 1, material: 'concrete' }, x: 140, z: 26, y: 'auto', rotation: 90 }] });
    sim.step(sim.dt);
    const w = sim.world;
    const tank = w.cars[0];
    const A = team('Alpha', 'blue', [man([60, 0.5, 5], 'blue')], { eta: { tank: 2 } });
    const mark = [140, tank.y, 26];
    const M = requestSupport(sim, A, mark, 'tank');
    assert.ok(M && M.unit === tank && tank.td.fireMission, 'the tank tasked');
    for (let t = 0; t < 16 && tank.td.fireMission; t += sim.dt) sim.step(sim.dt);
    assert.ok(tank.td.fired >= 1, `it fired (${tank.td.fired})`);
    const shot = w.tankShots.find((s) => s.kind === 'he' && s.hitAt);
    assert.ok(shot && Math.hypot(shot.hitAt[0] - mark[0], shot.hitAt[2] - mark[2]) < 5, `HE on the mark (${shot?.hitAt?.map((v) => v.toFixed(1))})`);
  }
});
