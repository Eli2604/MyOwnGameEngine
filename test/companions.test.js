import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { normalizeAgent, companionSpec, agentToMan, withCompanionDef, squadFromAgents } from '../src/ai/agents.js';
import { withAgentDefs } from '../src/ai/groups.js';
import { expandGroup } from '../src/models/groupExpand.js';
import { heelSpot, companionCreature } from '../src/sim/companions.js';
import { heelSpot as rigHeelSpot } from '../src/rig/standIn.js';

const LIB = [
  { name: 'Rex', kind: 'dog', dog: { breed: 'malinois', size: 1.1, tracking: 0.9 } },
  { name: 'Tom', kind: 'animal', animal: { species: 'cat', coat: 'ginger' } },
  { name: 'Bob', kind: 'human' },
];

test('a companion as the world spawns it: a breed, a species, an agent of the library (or its copy in him); none for a man', () => {
  const d = companionSpec({ pick: 'dog:husky', side: 'right' });
  assert.equal(d.kind, 'dog');
  assert.equal(d.breed, 'husky');
  assert.equal(d.side, 'right');
  const c = companionSpec({ pick: 'sp:cat' });
  assert.deepEqual([c.kind, c.species, c.side], ['animal', 'cat', 'left']);
  const r = companionSpec({ pick: 'agent:Rex' }, LIB);
  assert.deepEqual([r.kind, r.breed, r.size, r.skills.tracking, r.name], ['dog', 'malinois', 1.1, 0.9, 'Rex']);
  assert.equal(companionSpec({ pick: 'agent:Tom' }, LIB).coat, 'ginger');
  assert.equal(companionSpec({ pick: 'agent:Bob' }, LIB), null, 'a man is no companion');
  assert.equal(companionSpec({ pick: 'agent:Rex' }, []), null, 'not in the library, no copy');
  assert.equal(companionSpec({ pick: 'dog:poodle' }), null, 'no such breed');
  // (the library's agent copied into him: the scene stands without the library)
  const man = withCompanionDef(normalizeAgent({ name: 'Handler', kind: 'human', companion: { pick: 'agent:Rex', side: 'right' } }), LIB);
  assert.equal(normalizeAgent(man).companion.agentDef.dog.breed, 'malinois', 'kept through normalizeAgent');
  assert.equal(companionSpec(normalizeAgent(man).companion, []).breed, 'malinois');
  // agentToMan carries it
  assert.equal(agentToMan(man).companion.breed, 'malinois');
  assert.equal(agentToMan({ kind: 'human', name: 'Lone' }).companion, undefined);
  // a group keeps the copy in its member's definition
  const G = withAgentDefs({ name: 'K9 team', kind: 'squad', members: [{ agent: 'Handler', count: 1 }] }, [...LIB, { name: 'Handler', kind: 'human', companion: { pick: 'agent:Rex' } }]);
  assert.equal(G.members[0].agentDef.companion.agentDef.name, 'Rex');
});

test('the heel spot: on his left (or right), a little behind; the Rig’s and the dogs’ the same', () => {
  const h = { p: [10, 0, 10], yaw: 0 };
  assert.deepEqual(heelSpot(h, 'left').map((v) => +v.toFixed(2)), [10.9, 0, 9.7]);
  assert.deepEqual(heelSpot(h, 'right').map((v) => +v.toFixed(2)), [9.1, 0, 9.7]);
  assert.deepEqual(rigHeelSpot([10, 0, 10], 0, 'right'), heelSpot(h, 'right'));
  // facing +x (yaw π/2): his left is -z
  const L = heelSpot({ p: [0, 0, 0], yaw: Math.PI / 2 }, 'left');
  assert.ok(L[2] < -0.8 && L[0] < 0, `behind and to his left (${L.map((v) => v.toFixed(2))})`);
  const D = companionCreature({ kind: 'dog', breed: 'husky', side: 'right' }, { p: [0, 0, 0], yaw: 0, side: 'blue', unit: 'Alpha' }, 3);
  assert.deepEqual([D.list, D.c.breed, D.c.heelSide, D.c.side, D.c.unit, D.c.owner, D.c.mode], ['dogs', 'husky', 'right', 'blue', 'Alpha', 3, 'heel']);
  const A = companionCreature({ kind: 'animal', species: 'horse' }, { p: [0, 0, 0], yaw: 0 });
  assert.equal(A.list, 'animals');
  assert.ok(A.c.p[0] > 1, 'a horse led further out');
  assert.equal(companionCreature({ kind: 'animal', species: 'dodo' }, { p: [0, 0, 0] }), null);
});

// a flat field; the man (from the Rig: one guard of the enemy model) walked by the test, not his AI
function field(agent) {
  return createSimulation({
    world: { size: [40, 6, 40], h: 0.5, ground: 'soil' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'enemy', params: { count: 1, spread: 0.5, agent }, x: 10, z: 8 }],
  });
}
/** He walks along +z at 1.4 m/s for `secs`, then stands for `stand` s; → the companion's offsets from his heel spot each second. */
function walk(sim, man, C, side, secs, stand, off = {}) {
  man.actTask = 'test';
  man.yaw = 0;
  const out = [];
  for (let t = 0; t < secs + stand; t += sim.dt) {
    const going = t < secs;
    if (going) man.p = [man.p[0], man.p[1], man.p[2] + 1.4 * sim.dt];
    man.moving = going;
    sim.step(sim.dt);
    if (Math.floor((t + sim.dt) * 2) !== Math.floor(t * 2)) {
      const w = heelSpot(man, side, off.lat, off.back);
      out.push({ t, d: Math.hypot(C.p[0] - w[0], C.p[2] - w[2]), x: C.p[0] - man.p[0], anim: C.anim, speed: C.speed });
    }
  }
  return out;
}

test('a man from the Rig with a dog at heel: placed, his dog comes with him (its handler), walks on his right, sits when he stops', () => {
  const man = normalizeAgent({ name: 'Handler', kind: 'human', companion: { pick: 'dog:shepherd', side: 'right' } });
  const sim = field(agentToMan(man));
  const w = sim.world;
  assert.equal(w.enemies.length, 1);
  assert.equal(w.dogs?.length, 1, 'his dog spawned with him');
  const d = w.dogs[0], h = w.enemies[0];
  assert.equal(d.handler, h, 'he is its handler');
  assert.equal(d.heelSide, 'right');
  assert.equal(d.mode, 'heel');
  const S = walk(sim, h, d, 'right', 8, 4);
  const walking = S.filter((s) => s.t > 2 && s.t < 8);
  assert.ok(walking.every((s) => s.d < 1.5), `at heel while he walks (${walking.map((s) => s.d.toFixed(2)).join(' ')})`);
  assert.ok(walking.every((s) => s.x < -0.3), 'on his right (−x, facing +z)');
  assert.ok(Math.max(...walking.map((s) => s.speed)) > 1, 'walking with him');
  assert.equal(S.at(-1).anim, 'sit', 'sits when he stops');
  assert.ok(S.at(-1).d < 0.6, 'at his heel');
});

test('a cat at a man’s heel: an animal following him on his left; a horse led further out; a library agent spawned from its copy', () => {
  const sim = field(agentToMan({ name: 'Cat lady', kind: 'human', companion: { pick: 'sp:cat' } }));
  const w = sim.world;
  assert.equal(w.animals?.length, 1);
  const c = w.animals[0], h = w.enemies[0];
  assert.equal(c.handler, h);
  assert.equal(c.species, 'cat');
  const S = walk(sim, h, c, 'left', 8, 4, { lat: 0.7, back: 0.36 });
  const walking = S.filter((s) => s.t > 3 && s.t < 8);
  assert.ok(walking.every((s) => s.d < 1.8), `keeps up (${walking.map((s) => s.d.toFixed(2)).join(' ')})`);
  assert.ok(walking.every((s) => s.x > 0.2), 'on his left (+x, facing +z)');
  assert.equal(S.at(-1).anim, 'sit', 'a cat sits when he has stood a moment');
  // a horse, and a dog of the library from its copy in him
  const horse = field(agentToMan({ name: 'Groom', kind: 'human', companion: { pick: 'sp:horse', side: 'right' } }));
  const H = horse.world.animals[0];
  assert.ok(H.p[0] < horse.world.enemies[0].p[0] - 1, 'a horse led a body’s width off on his right');
  const k9 = field(agentToMan(withCompanionDef(normalizeAgent({ name: 'K9', kind: 'human', companion: { pick: 'agent:Rex' } }), LIB)));
  assert.equal(k9.world.dogs[0].breed, 'malinois');
  assert.equal(k9.world.dogs[0].name, 'Rex');
});

test('a group’s man and a squad’s man bring their companions: the dog in their unit, at his heel', () => {
  const handler = { name: 'Handler', kind: 'human', companion: { pick: 'dog:labrador', side: 'left' } };
  const out = expandGroup({ def: withAgentDefs({ name: 'Patrol', kind: 'squad', unit: 'Bravo', members: [{ agent: 'Handler', count: 1 }, { agent: 'Bob', count: 1 }], behaviour: { mode: 'tactics' } }, [...LIB, handler]) });
  assert.equal(out.enemies.filter((e) => e.companion).length, 1, 'his companion with him');
  assert.equal(out.enemies.find((e) => e.companion).companion.breed, 'labrador');
  // placed: the dog of his unit, he its handler
  const sq = squadFromAgents({ name: 'K9', unit: 'Bravo', side: 'red', members: [handler, LIB[2]] });
  assert.equal(sq.params.men.filter((m) => m.companion).length, 1);
  const sim = createSimulation({ world: { size: [40, 6, 40], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ ...sq, x: 20, z: 20 }] });
  const w = sim.world;
  assert.equal(w.dogs.length, 1);
  const d = w.dogs[0];
  assert.equal(d.unit, 'Bravo');
  assert.equal(d.handler?.name, 'Handler');
  assert.equal(d.breed, 'labrador');
  for (let t = 0; t < 3; t += sim.dt) sim.step(sim.dt);
  assert.equal(d.handler?.name, 'Handler', 'still his after the squad’s orders');
  assert.ok(Math.hypot(d.p[0] - d.handler.p[0], d.p[2] - d.handler.p[2]) < 3, 'by him');
});
