import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ambushSpots, inZone, springWanted, startAmbush, stepAmbush, ambushOn } from '../src/ai/ambush.js';
import { squadPreset } from '../src/ai/squadSkills.js';
const squadModel = (await import('../src/models/fileModel.js')).fileModel('squad');

/** A minimal team for the ambush: its men, its host (stone thrown, said, events). */
function team({ squadSkills = null, lure = 'auto', spring = 'half', skills } = {}) {
  const men = ['CMD', 'MG', 'R1', 'R2'].map((squad, i) => ({ squad, p: [i - 1.5, 0, 0], yaw: 0, health: 100, ...(skills ? { skills } : {}) }));
  const stones = [];
  const said = [];
  const events = [];
  const host = {
    unit: 'Alpha',
    squadSkills,
    ambush: { zone: [0, 0, -15], r: 5, lure, spring },
    solid: () => false,
    stone: (m, at) => stones.push({ m, at }),
    event: (e) => events.push(e),
  };
  const sq = {
    host,
    unit: 'Alpha',
    time: 0,
    members: () => men,
    radioMan: () => men[0],
    say: (m, text) => said.push(text),
    seen: [],
  };
  return { sq, men, stones, said, events };
}
const arrive = (sq) => {
  for (const [m, p] of sq.amb.spots) m.p = p.slice();
};

test('ambush spots: an arc on the team side of the zone, out from its edge, each with a line into it', () => {
  const zone = [0, 0, -15];
  const ps = ambushSpots(zone, 5, [0, 0, 0], 4, () => false);
  assert.equal(ps.length, 4);
  for (const p of ps) {
    const d = Math.hypot(p[0] - zone[0], p[2] - zone[2]);
    assert.ok(d > 5 + 6 && d < 5 + 8, `out from the edge: ${d.toFixed(1)}`);
    assert.ok(p[2] > zone[2] - 2, 'on the team side');
  }
  // spread: not all at one place
  const xs = ps.map((p) => p[0]);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 8, 'spread along the arc');
});

test('ambush: they go quietly to their spots, then wait low and concealed; the gunner in the middle', () => {
  const { sq, men } = team();
  assert.ok(ambushOn(sq));
  const A = startAmbush(sq);
  assert.equal(A.phase, 'occupy');
  assert.ok(men.every((m) => m.stealth === true && m.path?.length), 'sneaking to the spots');
  assert.equal(sq.silentUntil, Infinity, 'radio silence');
  const mg = men.find((m) => m.squad === 'MG');
  const spots = [...A.spots.values()];
  const mid = spots.slice().sort((a, b) => a[0] - b[0])[1];
  assert.ok(Math.abs(A.spots.get(mg)[0]) <= Math.abs(mid[0]) + 1e-6 || Math.abs(A.spots.get(mg)[0]) < 4, 'the gunner near the middle');
  arrive(sq);
  stepAmbush(sq, 0.1);
  assert.equal(A.phase, 'wait');
  for (const m of men) {
    assert.ok(m.exposure < 0.5, 'concealed');
    assert.deepEqual(m.lookAt, A.zone, 'watching the zone');
  }
});

test('ambush: a hostile near the zone is lured in by a stone; in the zone it is sprung at once', () => {
  const { sq, men, stones, said, events } = team({ lure: 'noise' });
  startAmbush(sq);
  arrive(sq);
  stepAmbush(sq, 0.1);
  const h = { p: [0, 0, -30], health: 100 };
  sq.seen = [h];
  sq.time = 1;
  stepAmbush(sq, 0.1);
  assert.equal(stones.length, 1, 'a stone into the zone');
  assert.ok(inZone(sq.amb, stones[0].at), 'aimed into the zone');
  assert.equal(sq.amb.phase, 'wait', 'not yet: he is outside');
  assert.ok(!sq.threat);
  // he comes to look: into the zone
  h.p = [1, 0, -16];
  sq.time = 2;
  stepAmbush(sq, 0.1);
  assert.equal(sq.amb.phase, 'sprung');
  assert.deepEqual(sq.threat, h.p, 'the threat: the man in the zone');
  assert.ok(sq.contacted);
  assert.ok(said.some((t) => /ambush/i.test(t)), 'ambush! fire!');
  assert.ok(events.some((e) => e.type === 'ambushSprung'));
  assert.ok(men.every((m) => m.stealth === undefined && m.exposure === undefined), 'no longer hiding');
});

test('ambush: when to spring (half / all / any); seen by them: at once; no stone without the skill', () => {
  const { sq } = team({ spring: 'all', lure: 'auto', skills: ['marksman'] });
  startAmbush(sq);
  arrive(sq);
  const a = { p: [0, 0, -15], health: 100 };
  const b = { p: [0, 0, -40], health: 100 };
  assert.equal(springWanted(sq, [a, b]), false, "'all': one of two in is not enough");
  sq.amb.spring = 'half';
  assert.ok(springWanted(sq, [a, b]), "'half': one of two");
  sq.amb.spring = 'all';
  // one of them has made out one of the team
  const m0 = [...sq.amb.spots.keys()][0];
  b.memory = new Map([[m0, { a: 1 }]]);
  b.aware = new Map([[m0, 1]]);
  // (no stone: no man has learnt it and the lure is 'auto')
  const { sq: sq2, stones } = team({ lure: 'auto', skills: ['marksman'] });
  startAmbush(sq2);
  arrive(sq2);
  stepAmbush(sq2, 0.1);
  sq2.seen = [{ p: [0, 0, -30], health: 100 }];
  sq2.time = 1;
  stepAmbush(sq2, 0.1);
  assert.equal(stones.length, 0, 'no one who knows how to throw it');
});

test('a team that has not drilled the ambush does not lay one', () => {
  const { sq } = team({ squadSkills: squadPreset('regular') });
  assert.equal(ambushOn(sq), false, 'regular: tier 2, the ambush is tier 3');
  const { sq: v } = team({ squadSkills: squadPreset('veteran') });
  assert.equal(ambushOn(v), true);
});

test("the squad model's Mission: ambush gives a kill zone and no threat to go for", () => {
  const en = squadModel.build({ mission: 'ambush', killX: 2, killZ: -12, killR: 6 }).enemies;
  for (const e of en) {
    assert.ok(!e.threat);
    assert.deepEqual(e.ambush.zone, [2, 0, -12]);
    assert.equal(e.ambush.r, 6);
  }
  assert.ok(squadModel.build({}).enemies.every((e) => !e.ambush));
});

test('in the simulation: the team takes its spots round the zone, hidden; one walks in: sprung at once', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const sim = createSimulation({
    world: { size: [40, 4, 60], h: 0.25, ground: 'grass' },
    objects: [
      { type: 'squad', params: { unit: 'Red', side: 'red', size: 4, mission: 'ambush', killX: 0, killZ: -20, killR: 5 }, x: 20, z: 50 },
      { type: 'squad', params: { unit: 'Blue', side: 'blue', size: 1, threatX: 0, threatZ: 40 }, x: 20, z: 5 },
    ],
    noFire: true,
  });
  const w = sim.world;
  sim.step(sim.dt); // (the men are made on the first step)
  const red = w.enemies.filter((e) => e.unit === 'Red');
  const blues = w.enemies.filter((e) => e.unit === 'Blue');
  const blue = blues[0];
  for (const b of blues) b.dead = true; // (not in play while they set it up)
  const run = (t) => {
    const end = w.time + t;
    while (w.time < end) sim.step(sim.dt);
  };
  run(20);
  for (const m of red) {
    const d = Math.hypot(m.p[0] - 20, m.p[2] - 30);
    assert.ok(d > 8 && d < 16, `${m.squad} round the zone: ${d.toFixed(1)} m`);
    assert.ok(m.exposure < 0.2 && m.stealth, `${m.squad} hidden, quiet (${m.exposure}, ${m.stealth})`);
  }
  assert.ok(!w.events.some((e) => e.type === 'ambushSprung'), 'waiting');
  blue.dead = false;
  blue.p = [20, 0.25, 30];
  run(1.5);
  const ev = w.events.find((e) => e.type === 'ambushSprung');
  assert.ok(ev, 'sprung');
  assert.equal(ev.why, 'in the kill zone');
  assert.ok(red.every((m) => m.exposure === undefined), 'out of hiding: fighting');
});

test('a tell beyond the glint and the moving bush: birds put up by a man give him away; the other side looks into it', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { SquadAI } = await import('../src/ai/squad.js');
  const sim = createSimulation({ world: { size: [80, 12, 40], h: 0.25, ground: 'grass' }, weather: { windSpeed: 0 }, noFire: true, objects: [
    { type: 'animal', params: { species: 'pigeon', count: 8, range: 6, seed: 3 }, x: 30, z: 20 },
  ] });
  const w = sim.world;
  for (let t = 0; t < 2; t += sim.dt) sim.step(sim.dt);
  const B = w.animals;
  const c = B.reduce((s, b) => [s[0] + b.p[0] / B.length, s[1] + b.p[1] / B.length, s[2] + b.p[2] / B.length], [0, 0, 0]);
  // you, creeping up on the flock (you are blue): it goes up
  sim.ai.player = { p: [c[0] - 2, c[1], c[2]], isPlayer: true, side: 'blue' };
  let flushed = null;
  for (let t = 0; t < 3 && !flushed; t += sim.dt) {
    sim.step(sim.dt);
    flushed = w.events.find((e) => e.type === 'birdsFlushed');
  }
  assert.ok(flushed, 'the flock went up');
  const n = w.noises.find((q) => q.kind === 'birds');
  assert.ok(n && n.source === sim.ai.player, 'and it is heard, put up by you');
  // a red team 30 m off hears it: they send men to look where the birds went up; a blue one does not
  const team = (side) => {
    const ms = [['CMD', 60, 20], ['R1', 61, 21]].map(([r, x, z]) => ({ p: [x, 0, z], yaw: 0, squad: r, unit: side, side, health: 100, mag: 30, mags: 5, skill: 'regular' }));
    const sq = new SquadAI({ unit: side, members: () => ms, solid: (x, y) => y < 0, lineOfSight: () => true, seed: 3, floor: () => 0, bounds: [0, 0, 80, 40], noises: () => [{ p: n.p, loud: n.loud, dB: n.dB, time: n.time, kind: 'birds', source: n.source }], radio: () => {}, shout: () => {}, fire: () => {}, hostiles: () => [] });
    sq.on = true;
    sq.heardT = -1;
    sq.senses(0.1);
    return sq;
  };
  const red = team('red');
  assert.ok(red.inv && red.inv.why === 'birds put up', `the red team looks into it (${red.inv?.why})`);
  assert.ok(Math.hypot(red.inv.p[0] - c[0], red.inv.p[2] - c[2]) < 12, 'where the birds went up');
  assert.ok(!team('blue').inv, 'birds put up by one of their own: nothing to look into');
});
