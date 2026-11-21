import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { Frigate } from '../src/ship/frigateSim.js';
import { damageOf, damageState, repair, rigStruck, hullStruck } from '../src/ship/shipDamage.js';
import { chooseWhenBeaten, ableMen } from '../src/ship/tactics.js';

/** The seaBattle scene (a Spanish frigate A and a British B), the camera far off, the two placed. */
function battle(setup) {
  const sim = createSimulation(cloneScene(SCENARIOS.seaBattle));
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  const [A, B] = sim.world.frigates;
  for (let k = 0; k < 5; k++) sim.step(sim.dt);
  const place = (F, x, z, yaw, v) => {
    const b = F.ship.body;
    Object.assign(b, { X: x, Z: z, yaw, vx: Math.cos(yaw) * v, vz: -Math.sin(yaw) * v });
  };
  setup({ A, B, place, D: damageOf });
  return { sim, A, B, w: sim.world };
}
const run = (sim, n, until) => {
  for (let k = 0; k < n; k++) {
    sim.step(sim.dt);
    if (until?.()) return true;
  }
  return false;
};

test('beaten: she runs when her rig still draws and she is not sinking; she abandons her when the sea is gaining on her', () => {
  const { sim, A, B } = battle(({ A, B, place, D }) => {
    place(A, 0, 0, 0, 2);
    place(B, 0, 600, 0, 3);
    D(B).hull = 0.2; // battered, but dry and her rig whole
  });
  run(sim, 20);
  assert.equal(B.battle?.state, 'flight', `she runs (${JSON.stringify(B.battle?.choice?.w)})`);
  assert.ok(!B.struck && !B.abandoned);
  assert.ok(B.battle.choice.w.flee > B.battle.choice.w.abandon && B.battle.choice.w.flee > B.battle.choice.w.strike);
  // the same ship sinking: abandon
  const D = damageOf(B);
  D.water = 420;
  D.leaks.push({ q: [5, -2, 5.6], A: 0.4 });
  D.inflow = 1.2;
  const c = chooseWhenBeaten(sim, B, A);
  assert.equal(c.choice, 'abandon', JSON.stringify(c.w));
});

test('abandoned: her boats hoisted out and filled, the rest over the side swimming; the enemy takes them up; she founders and goes down', () => {
  const { sim, A, B, w } = battle(({ A, B, place, D }) => {
    place(A, 0, 0, 0, 2);
    place(B, 0, 300, 0, 2);
    const d = D(B);
    d.water = 380;
    d.hull = 0.3;
    d.leaks.push({ q: [5, -2, 5.6], A: 0.4 }, { q: [-8, -1.5, 5.6], A: 0.3 });
  });
  const y0 = B.ship.toWorld([0, 0, 0])[1];
  run(sim, 40);
  assert.ok(B.abandoned && B.struck, 'abandon ship');
  let boatMen = 0, swimming = 0;
  run(sim, 400, () => {
    const Ab = B.abandoned;
    boatMen = Math.max(boatMen, Ab.boats.reduce((a, b) => a + (b.afloat ? b.men.length : 0), 0));
    swimming = Math.max(swimming, Ab.swimmers.filter((m) => !m.dead && !m.inBoat && !m.prisoner && m.overboard?.swimming).length);
    return boatMen > 10 && swimming > 5;
  });
  assert.ok(boatMen > 10, `${boatMen} men in her boats`);
  assert.ok(swimming > 5, `${swimming} swimming`);
  const m = B.abandoned.swimmers.find((q) => !q.dead && !q.prisoner && !q.inBoat);
  if (m) assert.ok(['swim', 'treadWater'].includes(m.pose.clip), 'in the water, swimming or treading water');
  run(sim, 2500, () => !!B.wreck && B.abandoned.swimmers.every((q) => q.dead || q.prisoner || q.inBoat));
  assert.ok(B.wreck, 'she has gone down');
  assert.ok(B.ship.toWorld([0, 0, 0])[1] < y0 - 10, `on her way to the bottom (${B.ship.toWorld([0, 0, 0])[1].toFixed(1)} m)`);
  assert.ok(w.events.some((e) => /goes down/.test(e.name)));
  const Ab = B.abandoned;
  assert.ok(Ab.taken > 0, `${Ab.taken} taken up by the enemy (${Ab.drowned} drowned)`);
  // (a wreck is stepped no more)
  const t = B.ship.t;
  run(sim, 5);
  assert.equal(B.ship.t, t);
});

test('ramming: stronger, the enemy disabled across her bow, she bears down and rams; both hulls hurt (his side stove in under the waterline), men knocked down, the two fouled', () => {
  const { sim, A, B, w } = battle(({ A, B, place, D }) => {
    place(A, 0, 0, 0, 3.2);
    place(B, 200, 0, Math.PI / 2, 0.3);
    D(B).rig = 0.2;
    for (const s of Object.values(B.ship.sails)) s.torn = 0.8;
  });
  const ok = run(sim, 900, () => !!A.rammed);
  assert.ok(ok, 'rammed');
  assert.ok(A.battle?.log.some((l) => /ram/.test(l[1])), 'she bore down to ram');
  assert.ok(damageOf(B).hull < 0.9 && damageOf(A).hull < 1, `hulls ${damageOf(A).hull.toFixed(2)} / ${damageOf(B).hull.toFixed(2)}`);
  assert.ok(damageOf(B).hull < damageOf(A).hull, 'his the worse');
  assert.ok(damageOf(B).leaks.some((L) => L.A >= 0.3), 'his side stove in under the waterline');
  assert.ok([...A.crew.men, ...B.crew.men].some((m) => m.hurt?.by === 'ram'), 'men thrown down');
  assert.ok(w.shipLinks.some((L) => L.kind === 'fouled'), 'fouled');
  assert.ok(A.rammed.v > 0.5, `${A.rammed.v.toFixed(1)} m/s`);
});

test('boarding: alongside, grapnels over, her boarders cross; the melee on his deck; beaten, his colours struck, the prize taken (a prize crew aboard, his men prisoners)', () => {
  const { sim, A, B, w } = battle(({ A, B, place, D }) => {
    place(A, 0, 0, 0, 1.5);
    place(B, 0, 30, 0, 1.5);
    D(B).hull = 0.6;
    for (const m of B.crew.men.slice(0, 18)) m.hurt = { t: 0, lasting: true };
  });
  const before = ableMen(A).length;
  let boarding = null;
  run(sim, 900, () => {
    boarding ||= (w.boardings ?? [])[0];
    return !!B.prize;
  });
  assert.ok(boarding, 'boarders away');
  assert.ok(w.events.some((e) => /grapnels over/.test(e.name)), 'grapnels');
  assert.ok(boarding.n0.att > 10 && boarding.n0.def > 5, `${boarding.n0.att} boarders, ${boarding.n0.def} defenders`);
  assert.ok(B.prize && B.struck, 'the prize taken, her colours struck');
  assert.equal(B.prize.by, A);
  assert.ok(B.prize.crew.length > 5, `${B.prize.crew.length} of the boarders her prize crew`);
  assert.ok(B.prize.crew.every((m) => m.board?.on === B), 'on her deck');
  assert.ok(B.crew.men.some((m) => m.prisoner), 'her men prisoners');
  const fallen = boarding.fighters.filter((f) => !f.alive).length;
  assert.ok(fallen > 3, `${fallen} men down in the melee`);
  // (the cutlass, not the fists: src/ship/crewClips.js; the boarders came over by a jump or along a line)
  assert.ok(boarding.fighters.some((f) => f.m.anim && /c_ship(Cut|Thrust|Parry)/.test(f.m.anim)), 'the cutlass');
  assert.ok(!boarding.fighters.some((f) => f.m.anim && /^(jab|cross|hook|uppercut|frontKick|roundKick|lowKick|hipThrow|shoulderThrow|footSweep|clinch|block|slip)$/.test(f.m.anim)), 'no boxing or judo');
  assert.ok(ableMen(A).length < before);
  run(sim, 5);
  assert.ok(A.lastBattle?.state === 'won' && !A.battle, 'her fight won');
});

test('repair: per-part state (hull holes, water, sails, masts, lines) and repair(ship, part, amount) restores it', () => {
  const s = new Frigate({ sails: 'set' });
  const F = { ship: s, level: 0, pr: { params: { seed: 1 } } };
  hullStruck(null, F, [-6, -1.2, 5.7], [0, 0, -1], 4e5);
  hullStruck(null, F, [8, -0.8, 5.7], [0, 0, -1], 4e5);
  for (let k = 0; k < 3; k++) rigStruck(null, F, [1, 12, 30], [1, 12, -30]);
  rigStruck(null, F, [15.5, 21, 30], [15.5, 21, -30]);
  damageOf(F).water = 120;
  let S = damageState(s);
  assert.equal(S.holes, 2);
  assert.ok(S.hull < 1 && S.water === 120 && S.masts.main.lost && S.lines > 0);
  assert.ok(Object.values(S.sails).some((t) => t > 0 && t < 1), 'a torn sail');
  S = repair(s, 'holes', 1);
  assert.equal(S.holes, 1, 'the lowest plugged');
  assert.ok(S.holeAt[0][1] > -1.0);
  S = repair(s, 'water', 200);
  assert.equal(S.water, 0);
  S = repair(s, 'hull', 1);
  assert.equal(S.hull, 1);
  assert.equal(S.holes, 0);
  S = repair(s, 'masts', 'main');
  assert.ok(!S.masts.main.lost && S.masts.main.hits === 0);
  assert.ok(!s.sails.mainCourse.lost);
  S = repair(s, 'sails', 1);
  assert.ok(Object.values(S.sails).every((t) => t === 0), 'a new suit of sails');
  S = repair(s, 'lines', 99);
  assert.equal(S.lines, 0);
  assert.ok(damageOf(F).rig > 0.99, `rig ${damageOf(F).rig}`);
  assert.throws(() => repair(s, 'figurehead', 1));
});

test('pirates: hostile to every flag, their colours black; a pirate captain closes to board', async () => {
  const { NATIONS, friends, piratical } = await import('../src/ship/nations.js');
  assert.deepEqual(NATIONS.pirates.ensign(0.05, 0.05), [0.04, 0.04, 0.04]);
  const { sim, A, B } = battle(({ A, B, place }) => {
    B.nation = 'pirates';
    place(A, 0, 0, 0, 2);
    place(B, 0, 600, 0, 2);
  });
  assert.ok(piratical(B) && !friends(A, B) && friends(B, { nation: 'pirates' }));
  run(sim, 400, () => B.battle?.state === 'board');
  assert.equal(B.battle?.state, 'board', 'the pirate closes to board');
});

test('aground: steered onto the rocks (a director: captain.order("wreck", [x, z])), she strikes, stops, heels, is holed, and stays there', () => {
  const { sim, A, B, w } = battle(({ A, B, place }) => {
    place(A, 0, 0, 0, 3);
    place(B, 0, 2600, 0, 3);
    // a reef: from x = 150 on, rock a metre over the sea
    const level = A.level;
    A.floor = A.bedAt = (x, z) => (x > 150 && Math.abs(z) < 300 ? level + 1 : level - 30);
    A.rockAt = () => true;
  });
  B.ship.body.X = 9000; // (out of sight: no fight)
  A.captain.order('wreck', [400, 0]);
  const ok = run(sim, 600, () => !!A.aground);
  assert.ok(ok, 'aground');
  assert.ok(w.events.some((e) => /aground/.test(e.name)));
  assert.ok(damageOf(A).hull < 1 && damageOf(A).leaks.length > 0, `holed (${damageOf(A).hull.toFixed(2)})`);
  const x0 = A.ship.body.X;
  run(sim, 300);
  assert.ok(Math.abs(A.ship.body.X - x0) < 3, `she stays on the rocks (${(A.ship.body.X - x0).toFixed(1)} m)`);
  assert.ok(Math.abs(A.ship.state.heel ?? 0) > 0.01 || damageOf(A).water > 1, 'heeled or flooding');
});

test('fleeing a monster: a lookout sights it, any fight broken off, she runs from it; a director can order flee, ram or board', () => {
  const { sim, A, B, w } = battle(({ A, B, place }) => {
    place(A, 0, 0, 0, 2.5);
    place(B, 0, 700, 0, 2.5);
  });
  run(sim, 20);
  assert.ok(A.battle, 'fighting');
  const kraken = { p: [300, 0, 0], kind: 'monster' };
  w.seaMonsters = [kraken];
  run(sim, 20);
  assert.equal(A.fleeing?.from, kraken, 'she flees the monster');
  const d0 = Math.hypot(A.ship.body.X - 300, A.ship.body.Z);
  run(sim, 1200);
  assert.ok(Math.hypot(A.ship.body.X - 300, A.ship.body.Z) > d0 + 150, `away from it (${d0.toFixed(0)} → ${Math.hypot(A.ship.body.X - 300, A.ship.body.Z).toFixed(0)} m)`);
  w.seaMonsters = [];
  // the director: B ordered to ram A, whatever the odds
  const R = B.captain.order('ram', A);
  assert.equal(R.state, 'ram');
  assert.equal(R.forced, 'ram');
  assert.throws(() => B.captain.order('dance'));
});
