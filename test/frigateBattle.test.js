import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { Frigate } from '../src/vehicles/ship/frigateSim.js';
import { Crew } from '../src/ai/crews/crew.js';
import { hullStruck, rigStruck, stepDamage, damageOf, DAMAGE } from '../src/vehicles/ship/damage.js';
import { NATIONS, friends } from '../src/ai/nations.js';
import { BATTLE, layFor, visibility } from '../src/ai/commanders/battle.js';

/** The seaBattle scene (two frigates at sea under the Spanish and the British flags), the camera far off. */
function battle(edit) {
  const sc = cloneScene(SCENARIOS.seaBattle);
  edit?.(sc);
  const sim = createSimulation(sc);
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  return sim;
}

test('two ships of different flags meet: their lookouts see each other, they beat to quarters and engage; the guns fire only when they bear; the shot does them damage', () => {
  const sim = battle();
  const w = sim.world;
  const [A, B] = w.frigates;
  assert.equal(A.nation, 'spain');
  assert.equal(B.nation, 'britain');
  assert.ok(!friends(A, B));
  for (let k = 0; k < 20; k++) sim.step(sim.dt);
  assert.ok(A.battle && B.battle, 'both have sighted the other');
  assert.equal(A.battle.enemy, B);
  assert.ok(A.crew.quarters && B.crew.quarters, 'to quarters');
  // every shot: the bore's way against the way to the enemy as it fires
  const off = [];
  for (const F of [A, B]) {
    const G = F === A ? B : A;
    const fire = F.ship.fire.bind(F.ship);
    F.ship.fire = (id, l) => {
      const r = fire(id, l);
      if (r.ok) {
        const g = F.ship.guns[id];
        const R = F.ship.body.R, ax = g.def.axis;
        const wx = R[0] * ax[0] + R[1] * ax[1] + R[2] * ax[2], wz = R[6] * ax[0] + R[7] * ax[1] + R[8] * ax[2];
        const m = F.ship.toWorld(g.def.muzzle), e = G.ship.toWorld([0, 0, 0]);
        const a = Math.atan2(e[2] - m[2], e[0] - m[0]) - Math.atan2(wz, wx);
        off.push(Math.abs(Math.atan2(Math.sin(a), Math.cos(a))));
      }
      return r;
    };
  }
  let engaged = false;
  for (let k = 0; k < 3600 && !(engaged && off.length >= 12 && damageOf(A).hits + damageOf(B).hits >= 4); k++) {
    sim.step(sim.dt);
    engaged ||= A.battle?.state === 'engaged' || B.battle?.state === 'engaged';
  }
  assert.ok(engaged, 'closed and engaged');
  assert.ok(off.length >= 12, `${off.length} shots fired`);
  // (a gun fires about 1.5 s after its order: her turning since may take it a little off)
  assert.ok(Math.max(...off) < 0.35, `every gun fired bearing on the enemy (worst ${(Math.max(...off) * 57.3).toFixed(0)}°)`);
  const hits = damageOf(A).hits + damageOf(B).hits;
  // (her first lookout's phase from her seed and her place, battle.js lookPhase: 0.44 and 0.13 of a sweep here,
  // the same every run. The first pass's hits depend on it: 2 to 14 over the phases, fewer than 4 when the British
  // first looks at about 0.6 of a sweep and the Spaniard sooner; 4 to 6 around these, docs/engine/sim-core.md)
  assert.ok(hits >= 4, `${hits} strikes on their hulls`);
  assert.ok(Math.min(damageOf(A).hull, damageOf(B).hull) < 1);
  assert.ok(w.events.some((e) => e.type === 'seaBattle' && /beat to quarters/.test(e.name)));
  assert.ok(A.battle.range < BATTLE.open * 1.5, `fighting at ${A.battle.range.toFixed(0)} m`);
});

test('ships of the same flag do not fight: sighted, a friend, no quarters', () => {
  const sim = battle((sc) => (sc.objects[2].params.nation = 'spain'));
  const [A, B] = sim.world.frigates;
  assert.ok(friends(A, B));
  for (let k = 0; k < 300; k++) sim.step(sim.dt);
  assert.ok(!A.battle && !B.battle, 'no battle');
  assert.ok(!A.crew.quarters && !B.crew.quarters, 'nobody at the guns');
  assert.ok(A.friendsSeen?.has(B), 'a friend sighted');
  assert.equal(A.ship.balls.length + B.ship.balls.length, 0);
});

test('hits: below the waterline a hole lets the sea in (she settles and lists, the pumps against it); through the rig sails torn, a mast shot away; splinters among the men', () => {
  const s = new Frigate({ sails: 'set' });
  const crew = new Crew(s, { size: 50, seed: 3 });
  const env = { wind: { speed: 6, dir: 0 }, floor: () => -40, near: false };
  crew.order('beatToQuarters', 'port', { guns: 9 });
  for (let k = 0; k < 30 * 100; k++) (crew.step(1 / 30), s.step(1 / 30, env));
  const F = { ship: s, crew, level: 0, pr: { params: { seed: 1 } } };
  const y0 = s.state.position[1] ?? s.toWorld([0, 0, 0])[1];
  // three strikes on her port side at the gun deck's guns, and two under the waterline
  const gun = s.L.guns.find((g) => crew.guns[g.id] && g.deck === 'gun');
  for (let k = 0; k < 3; k++) hullStruck(null, F, [gun.at[0] + k * 0.6, gun.at[1] + 0.5, 5.6], [0, 0, -1], 3e5);
  hullStruck(null, F, [-6, -1.2, 5.7], [0, 0, -1], 3e5);
  hullStruck(null, F, [8, -0.8, 5.7], [0, 0, -1], 3e5);
  const D = damageOf(F);
  assert.equal(D.hits, 5);
  assert.ok(D.hull < 1 && D.hull > 0.5, `hull ${D.hull.toFixed(2)}`);
  assert.equal(D.leaks.length, 2, 'two holes the sea comes in by');
  assert.ok(D.down >= 1, `${D.down} men down by splinters`);
  assert.ok(crew.men.some((m) => m.injuries?.length), 'their injuries (sim/injury.js)');
  // the sea coming in: a few minutes
  for (let k = 0; k < 30 * 240; k++) {
    crew.step(1 / 30);
    stepDamage(null, F, 1 / 30);
    s.step(1 / 30, env);
  }
  assert.ok(D.water > 5, `${D.water.toFixed(1)} m³ aboard (in at ${D.inflow.toFixed(3)} m³/s, the pumps out at ${DAMAGE.pump})`);
  const y1 = s.toWorld([0, 0, 0])[1];
  assert.ok(y1 < y0 - 0.01, `she settles (${(y0 - y1).toFixed(2)} m)`);
  assert.ok(s.state.heel != null);
  // the rig: shot through her main topsail, then three times through the mainmast
  const sail = s.sails.mainTopsail;
  rigStruck(null, F, [1.5, 21, 30], [1.5, 21, -30]);
  assert.ok(sail.torn > 0 || Object.values(s.sails).some((q) => q.torn > 0), 'a sail torn');
  for (let k = 0; k < 3; k++) rigStruck(null, F, [1, 12, 30], [1, 12, -30]);
  assert.ok(s.mastLost?.main, 'the mainmast shot away');
  assert.ok(Object.values(s.sails).filter((q) => q.def.mast === 'main').every((q) => q.lost), 'its sails gone with it');
  for (let k = 0; k < 30 * 30; k++) s.step(1 / 30, env);
  assert.equal(s.sails.mainCourse.set, 0, 'and they cannot be set');
  assert.ok(D.rig < 0.7, `rig ${D.rig.toFixed(2)}`);
  // (a torn sail draws less)
  assert.ok(D.lines > 0);
});

test('beaten, she strikes her colours: the guns fall silent, nobody fires at her; the other has won and resumes her cruise', () => {
  const sim = battle();
  const [A, B] = sim.world.frigates;
  for (let k = 0; k < 20; k++) sim.step(sim.dt);
  assert.ok(B.battle);
  // her hull battered past bearing
  damageOf(B).hull = BATTLE.strikeHull - 0.01;
  // (and her rig shot to pieces: she cannot run, and is not sinking: she strikes, src/ai/commanders/naval.js chooseWhenBeaten)
  damageOf(B).rig = 0.2;
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  assert.ok(B.struck, 'struck');
  assert.equal(B.battle.state, 'struck');
  assert.ok(!B.crew.quarters, 'her guns secured');
  assert.ok(sim.world.events.some((e) => /strikes her colours/.test(e.name)));
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  assert.ok(!A.battle && A.lastBattle?.state === 'won', 'the other has won');
  assert.ok(A.voyage && A.voyage.route.length, 'her cruise resumed');
  const n = A.ship.fx.filter((e) => e.kind === 'muzzle').length;
  for (let k = 0; k < 600; k++) sim.step(sim.dt);
  assert.equal(A.ship.fx.filter((e) => e.kind === 'muzzle').length, n, 'no more shots at her');
  assert.ok(!A.battle, 'and no new fight with the ship that struck');
});

test('the flags: each nation its ensign and colours; the lookout sees less in fog; the guns laid higher for longer ranges', () => {
  for (const [id, N] of Object.entries(NATIONS)) {
    for (const f of [N.ensign, N.pennant]) for (const [u, v] of [[0.1, 0.1], [0.9, 0.9], [0.5, 0.5]]) assert.equal(f(u, v).length, 3, id);
  }
  assert.notDeepEqual(NATIONS.britain.ensign(0.1, 0.1), NATIONS.britain.ensign(0.9, 0.9), 'the union in the red ensign’s canton');
  assert.ok(visibility({ fog: 0 }) > 2500 && visibility({ fog: 0.8 }) < 300);
  assert.ok(layFor(300) < layFor(800) && layFor(800) < layFor(1400));
});

test('the sea battle opens with both ships under way (a wake from the first frame), not lying still', () => {
  const sim = battle();
  const [A, B] = sim.world.frigates;
  for (const F of [A, B]) assert.ok(F.ship.state.speed > 2, `${F.nation}: ${F.ship.state.speed.toFixed(2)} m/s at the start`);
  for (let k = 0; k < 25; k++) sim.step(sim.dt);
  for (const F of [A, B]) assert.ok(F.ship.state.speed > 2, `${F.nation}: still making her way after 5 s (${F.ship.state.speed.toFixed(2)} m/s)`);
});
