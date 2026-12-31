import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { normalizeAgent, normalizeCompanion, agentToMan } from '../src/ai/agents.js';
import { normalizeGroup, memberList } from '../src/ai/groups.js';
import { setMemberCompanion, memberCompanion, personAnimal } from '../src/ai/animalLink.js';
import { companionCreature, heelSpot } from '../src/sim/companions.js';
import { LINK, leashGap, linkLength, linkRadius, linkGear, callAnimal } from '../src/sim/animalLink.js';
import { tackLineOf } from '../src/sim/animalTack.js';
import { seedSim } from '../src/sim/rng.js';
import { diskScene } from '../src/files/sceneKeys.js';
import { dogWalkers, stepDogWalkers, dogOut } from '../src/world/life/dogWalkers.js';

/**
 * FEAT-481 (WP-LEASH): an animal tied to a person, on a leash or running free about him; the setting on the link (a
 * companion's, a group member's, a placed person's); the city's dog walkers in the parks (FEAT-479).
 */
const copy = (o) => JSON.parse(JSON.stringify(o));

/** A flat field with one man placed (an enemy of the scene: his agent from the Rig, or the model's own animal params). */
function field(params) {
  return createSimulation({
    world: { size: [60, 6, 60], h: 0.5, ground: 'soil' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'enemy', params: { count: 1, spread: 0.5, ...params }, x: 10, z: 8 }],
  });
}
/** His walk: legs of [dx, dz, speed, secs] (a speed of 0: he stands); each step `each(t)` after the world's step. */
function walk(sim, man, legs, each) {
  man.actTask = 'test';
  let t = 0;
  for (const [dx, dz, v, secs] of legs) {
    const L = Math.hypot(dx, dz) || 1;
    if (v > 0) man.yaw = Math.atan2(dx, dz);
    for (let s = 0; s < secs; s += sim.dt, t += sim.dt) {
      if (v > 0) man.p = [man.p[0] + (dx / L) * v * sim.dt, man.p[1], man.p[2] + (dz / L) * v * sim.dt];
      man.moving = v > 0;
      man.speed = v;
      sim.step(sim.dt);
      each?.(t);
    }
  }
}

test('a leashed dog never beyond its leash, following its owner along a path (stopping to sniff, the lead pulled taut)', () => {
  seedSim(481);
  const agent = agentToMan({ name: 'Walker', kind: 'human', companion: { pick: 'dog:labrador', link: 'leash' } });
  assert.equal(agent.companion.link, 'leash', 'the link carried to the man');
  const sim = field({ agent });
  const man = sim.world.enemies[0];
  const d = sim.world.dogs.find((q) => q.handler === man);
  assert.ok(d, 'his dog in the world');
  assert.equal(d.link, 'leash');
  assert.equal(d.linkLength, LINK.leash.length);
  assert.ok(d.gear.tack.includes('collar') && d.gear.tack.includes('leash'), 'a collar and a leash on');
  const len = linkLength(d);
  let most = 0, taut = 0, stops = 0, last = null;
  walk(sim, man, [[0, 1, 1.4, 14], [1, 0, 1.4, 10], [0, -1, 1.2, 8], [0, 0, 0, 6]], () => {
    const g = leashGap(d, sim.world.time);
    most = Math.max(most, g);
    if (d.leashTaut) taut++;
    if (d.linkPhase === 'sniff' || d.linkPhase === 'pause') stops++;
    last = g;
  });
  assert.ok(most <= len + 0.02, `never past its leash: at most ${most.toFixed(3)} m of ${len}`);
  assert.ok(Math.hypot(d.p[0] - man.p[0], d.p[2] - man.p[2]) < len + 0.6, 'by him where he stopped');
  assert.ok(stops > 0, 'it stopped now and then to sniff or stand');
  assert.ok(taut > 0, 'and the lead pulled taut');
  assert.ok(last < len, 'slack again by him');
  assert.equal(d.anim, 'sit', 'sitting when he has stood a while');
  // (the lead a line from its collar to his hand; his hand on it)
  const line = tackLineOf(d);
  assert.ok(line && line.mode === 'hand', 'the lead in his hand: a line of the line simulation');
  assert.ok(Math.abs(line.N.length - len) < 1e-6, 'the line its link\'s length');
  assert.equal(man.handTouch?.L?.kind, 'leash', 'his left hand holding it (the contact hook)');
});

test('a free dog within its radius, catching up when its owner walks off, coming to heel when he stops or calls', () => {
  seedSim(482);
  const agent = agentToMan({ name: 'Rambler', kind: 'human', companion: { pick: 'dog:husky', link: 'free', radius: 10 } });
  const sim = field({ agent });
  const man = sim.world.enemies[0];
  const d = sim.world.dogs.find((q) => q.handler === man);
  assert.equal(d.link, 'free');
  assert.equal(linkRadius(d), 10);
  assert.ok(!d.gear.tack.includes('leash'), 'no lead on');
  const R = linkRadius(d);
  let most = 0, ahead = 0;
  // (he stands, then walks off, then runs)
  walk(sim, man, [[0, 0, 0, 5], [0, 1, 1.4, 20], [1, 0, 3.2, 6]], (t) => {
    const g = Math.hypot(d.p[0] - man.p[0], d.p[2] - man.p[2]);
    if (t > 0.5) most = Math.max(most, g);
    const f = (d.p[0] - man.p[0]) * Math.sin(man.yaw) + (d.p[2] - man.p[2]) * Math.cos(man.yaw);
    if (man.moving && f > 2) ahead++;
  });
  assert.ok(most <= R + 1, `within its radius (and a step): at most ${most.toFixed(2)} m of ${R}`);
  assert.ok(ahead > 0, 'it ran on ahead of him');
  assert.ok(Math.hypot(d.p[0] - man.p[0], d.p[2] - man.p[2]) <= R, 'it kept up with him running');
  // (he stops: it comes to his heel and sits)
  walk(sim, man, [[0, 0, 0, LINK.free.comeAfter + 5]]);
  const h = heelSpot(man, 'left');
  assert.ok(Math.hypot(d.p[0] - h[0], d.p[2] - h[2]) < 1.5, 'at his heel');
  assert.equal(d.anim, 'sit');
  // (walking again it ranges off; called, it comes back)
  walk(sim, man, [[0, -1, 1.3, 6]]);
  callAnimal(d);
  let came = Infinity;
  walk(sim, man, [[0, -1, 1.3, 4]], () => {
    if (!d.linkState.called) came = Math.min(came, Math.hypot(d.p[0] - man.p[0], d.p[2] - man.p[2]));
  });
  assert.ok(came < 1.6, `called back to his heel (${came.toFixed(2)} m)`);
});

test('a placed person\'s own animal (the scene editor\'s params) over his agent\'s', () => {
  const sim = field({ animal: 'labrador', animalLink: 'free', animalRadius: 20 });
  const man = sim.world.enemies[0];
  const d = sim.world.dogs.find((q) => q.handler === man);
  assert.ok(d && d.link === 'free' && d.breed === 'labrador' && d.linkRadius === 20);
  const none = field({ agent: agentToMan({ name: 'W', kind: 'human', companion: { pick: 'dog:labrador' } }), animal: 'none' });
  assert.equal(none.world.dogs?.length ?? 0, 0, 'none: his agent\'s dog left out');
  const own = personAnimal({ animal: 'auto', animalLink: 'leash', animalLength: 3 }, agentToMan({ name: 'W', kind: 'human', companion: { pick: 'dog:husky' } }));
  assert.deepEqual([own.companion.breed, own.companion.link, own.companion.length], ['husky', 'leash', 3], 'his agent\'s dog on a lead of 3 m');
  assert.deepEqual(personAnimal({ animal: 'auto', animalLink: 'auto' }, null), {}, 'auto: as his agent has it');
  const cat = personAnimal({ animal: 'cat' }, null);
  assert.deepEqual([cat.companion.kind, cat.companion.species, cat.companion.link], ['animal', 'cat', 'leash'], 'a cat chosen here: on a lead');
  // (a cat on a lead: a line of its own from its neck to his hand, kept within its length)
  const C = companionCreature(cat.companion, { p: [0, 0, 0], yaw: 0 });
  assert.equal(C.list, 'animals');
  assert.equal(C.c.link, 'leash');
});

test('a park crowd has dog walkers, on a lead and free, out with their dogs', () => {
  const scene = diskScene('portCity');
  const sim = createSimulation({ ...copy(scene), zone: 'city', noFire: true });
  const C = sim.world.city;
  const W = dogWalkers(C);
  assert.ok(W.length >= 4, `dog owners: ${W.length}`);
  assert.ok(W.some((q) => q.dog.link === 'leash') && W.some((q) => q.dog.link === 'free'), 'both settings among them');
  for (const { dog } of W) assert.ok(LINK.crowd.breeds.includes(dog.breed));
  // (their time in the park a walk with the dog, most of them along its walking round)
  const walks = [];
  for (const { r } of W) for (const a of r.plan ?? []) if (a.place?.park && a.place.dog) walks.push({ r, a });
  assert.ok(walks.length >= 3, `dog walks in the parks: ${walks.length}`);
  assert.ok(walks.some((q) => q.a.place.loop), 'walking the round with it');
  // (near and out with it: his dog in the world at his side, on its link; gone with him)
  const { r, a } = walks.find((q) => q.a.place.loop) ?? walks[0];
  r.trip = null;
  r.cur = a;
  r.near = true;
  r.inside = false;
  r.rec = { p: a.place.p.slice(), yaw: a.place.yaw ?? 0, side: 'neutral', civilian: true, moving: true, speed: 1.2, name: r.name };
  sim.world.enemies.push(r.rec);
  assert.ok(dogOut(r));
  stepDogWalkers(C, sim);
  const d = sim.world.dogs.find((q) => q.handler === r.rec);
  assert.ok(d, 'his dog with him');
  assert.equal(d.link, r.dog.link);
  assert.equal(d.side, 'neutral');
  r.near = false;
  stepDogWalkers(C, sim);
  assert.ok(!sim.world.dogs.includes(d), 'gone when he is far');
});

test('the data round-trip: a companion\'s link, a group member\'s own animal, a dog\'s tack for it', () => {
  const c = normalizeCompanion({ pick: 'dog:labrador', side: 'right', link: 'leash', length: 2.5 });
  assert.deepEqual(c, { pick: 'dog:labrador', side: 'right', link: 'leash', length: 2.5 });
  assert.deepEqual(normalizeCompanion(copy(c)), c, 'through JSON as it was');
  assert.equal(normalizeCompanion({ pick: 'dog:husky', link: 'heel' }).link, undefined, 'at heel: as before');
  assert.equal(normalizeCompanion({ pick: 'dog:husky', link: 'chain' }).link, undefined, 'not a link');
  assert.equal(normalizeCompanion({ pick: 'dog:husky', link: 'leash', length: 99 }).length, LINK.leash.lengthMax, 'within the rules');
  assert.equal(normalizeCompanion({ pick: 'dog:husky', link: 'free', radius: 25 }).radius, 25);
  const A = normalizeAgent({ name: 'Walker', kind: 'human', companion: { pick: 'dog:husky', link: 'free', radius: 25 } });
  assert.deepEqual(normalizeAgent(copy(A)).companion, { pick: 'dog:husky', side: 'left', link: 'free', radius: 25 });
  // (a group: a member's own animal over his agent's; split from his run, through JSON)
  const LIB = [{ name: 'Walker', kind: 'human' }];
  const G = normalizeGroup({ name: 'Strollers', kind: 'patrol', members: [{ agent: 'Walker', count: 3 }] });
  const M = setMemberCompanion(G, 1, { pick: 'dog:labrador', link: 'leash' }, LIB);
  assert.deepEqual(M.map((m) => m.count), [1, 1, 1], 'his run split round him');
  const G2 = normalizeGroup(copy({ ...G, members: M }));
  assert.deepEqual(G2.members[1].companion, { pick: 'dog:labrador', side: 'left', link: 'leash' });
  assert.equal(memberCompanion(G2.members[0]), undefined, 'the others: their agent\'s');
  const men = memberList(G2, LIB);
  assert.equal(agentToMan(men[1].agent).companion.link, 'leash', 'the man spawned with it');
  assert.equal(agentToMan(men[0].agent).companion, undefined);
  // (none at all: kept as none; his agent's again: merged back into one run)
  const none = normalizeGroup(copy({ ...G, members: setMemberCompanion(G, 0, null, LIB) }));
  assert.equal(memberCompanion(none.members[0]), null);
  const back = setMemberCompanion(G2, 1, undefined, LIB);
  assert.deepEqual(back.map((m) => m.count), [3], 'one run again');
  // (a dog's tack for its link)
  assert.deepEqual(linkGear(null, 'leash'), { tack: ['collar', 'leash'], lead: 'hand' });
  assert.deepEqual(linkGear({ tack: ['collar', 'leash'], lead: 'hand' }, 'free'), { tack: ['collar'] });
  const D = companionCreature({ kind: 'dog', breed: 'labrador', link: 'leash', length: 2 }, { p: [0, 0, 0], yaw: 0 });
  assert.deepEqual([D.c.link, D.c.linkLength, D.c.gear.lead], ['leash', 2, 'hand']);
});
