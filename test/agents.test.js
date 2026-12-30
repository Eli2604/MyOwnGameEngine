import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAgent, putAgent, agentToMan, squadFromAgents, loadLibrary, saveLibrary } from '../src/ai/agents.js';
import { createSimulation } from '../src/sim/createSimulation.js';

const knight = { name: 'Knight', kind: 'human', archetype: 'knight', kit: { primary: 'longsword', armour: 'plates' }, skills: ['kendo1'], looks: { hair: 'beard' } };
const rex = { name: 'Rex', kind: 'dog', dog: { breed: 'malinois', hunting: 0.9 } };

test('an agent: its name, kind, looks (the rest the defaults), kept in a library', () => {
  const a = normalizeAgent(knight);
  assert.equal(a.looks.hair, 'beard');
  assert.equal(a.looks.skin, 'medium', 'a default');
  assert.equal(normalizeAgent(rex).dog.breed, 'malinois');
  assert.equal(normalizeAgent(rex).dog.tracking, 0.8, "the breed's default skill");
  const L = [];
  putAgent(L, knight);
  putAgent(L, { ...knight, looks: { hair: 'long' } });
  assert.equal(L.length, 1, 'the same name: replaced');
  const m = new Map();
  const S = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  saveLibrary([...L, normalizeAgent(rex)], S);
  assert.deepEqual(loadLibrary(S).map((q) => q.name), ['Knight', 'Rex']);
  // (an old save's knight, no base: the blank person with his own kit, WP-REBASE stage 3)
  assert.deepEqual(agentToMan(knight).kit, { base: 'person', primary: 'longsword', armour: 'plates', v: 1 });
});

test('a squad of agents: its men as designed, its dogs and vehicle its children, its tactics', () => {
  const node = squadFromAgents({ name: 'Iron Guard', unit: 'Bravo', side: 'red', members: [knight, knight, rex], tactics: ['defend', 'ambush'], vehicle: 'jeep' });
  assert.equal(node.params.men.length, 2);
  assert.equal(node.params.unit, 'Bravo');
  assert.deepEqual(node.params.squadSkills, ['defend', 'ambush']);
  assert.equal(node.children.filter((c) => c.type === 'dog').length, 1);
  assert.equal(node.children.find((c) => c.type === 'dog').params.unit, 'Bravo', 'the dog works with them');
  assert.ok(node.children.some((c) => c.type === 'car' && c.params.side === 'red'));
});

test('placed in a world: named men in their looks and gear, the dog at heel with them, the jeep', () => {
  const node = { ...squadFromAgents({ name: 'Iron Guard', unit: 'Bravo', side: 'red', members: [knight, knight, rex], tactics: ['defend'], vehicle: 'jeep' }), x: 20, z: 20 };
  const sim = createSimulation({ world: { size: [50, 8, 40], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [node] });
  const w = sim.world;
  const men = w.enemies.filter((e) => e.unit === 'Bravo');
  assert.equal(men.length, 2);
  for (const m of men) {
    assert.equal(m.name, 'Knight');
    assert.equal(m.looks.hair, 'beard');
    assert.equal(m.archetype, 'knight');
    assert.equal(m.kit.primary, 'longsword');
    assert.deepEqual(m.squadSkills, ['defend']);
  }
  assert.equal(w.dogs.length, 1);
  assert.equal(w.dogs[0].unit, 'Bravo');
  assert.ok(Math.hypot(w.dogs[0].p[0] - 21.2, w.dogs[0].p[2] - 19.2) < 1, 'beside them');
  sim.step(sim.dt);
  assert.ok((w.cars ?? []).length >= 1, 'their jeep');
});
