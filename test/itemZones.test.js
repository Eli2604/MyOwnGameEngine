// FEAT-172: the user's hit zones used by the simulation in place of the fixed tables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultZones, applyItemZones, applyStoredZones, ZONE_TABLE_ITEMS } from '../src/sim/zoneTables.js';
import { itemZoneSet, zoneScale, extraZoneAt, toItemFrame, strikeZone, clearAllItemZones } from '../src/sim/itemZones.js';
import { VEHICLE_ZONES, hitPart, rayZone, integrity } from '../src/models/vehicleZones.js';
import { CREATURE_ZONES, creatureZoneAt } from '../src/models/creatureZones.js';
import { DRAGON_ZONES } from '../src/ai/dragon.js';
import { PHOENIX_ZONES } from '../src/ai/phoenix.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { shoot } from '../src/sim/wounds.js';
import { toLibraryZone, normalizeZone } from '../src/models/hitZones.js';

test('the fixed tables are the defaults the zones are seeded from, for every kind', () => {
  for (const item of Object.keys(ZONE_TABLE_ITEMS)) {
    const Z = defaultZones(item);
    assert.ok(Z.length >= 3, item);
    for (const z of Z) assert.ok(z.id && z.name && z.multiplier >= 0 && z.hp > 0 && z.center.length === 3, `${item} ${z.id}`);
  }
  assert.equal(defaultZones('car').find((z) => z.id === 'engine').multiplier, 1.5);
  assert.equal(defaultZones('human').find((z) => z.id === 'head').multiplier, 4);
  assert.equal(defaultZones('dragon').find((z) => z.id === 'neck').amount, DRAGON_ZONES.neck.bleed);
});

test('a car: the user changes the engine, adds a radio and removes the tyres; rayZone, hitPart and integrity use them; null puts the table back', () => {
  const was = JSON.stringify(VEHICLE_ZONES.car);
  const Z = defaultZones('car')
    .filter((z) => z.id !== 'tyres')
    .map((z) => (z.id === 'engine' ? { ...z, multiplier: 3, hp: 50, hpMax: 50, effect: 'fire', amount: 4 } : z));
  Z.push({ id: 'radio', name: 'Radio', center: [0.5, 1.6, 0], size: [0.3, 0.3, 0.3], multiplier: 5, hp: 10, effect: 'smoke', amount: 2 });
  applyItemZones('car', Z);
  assert.ok(!VEHICLE_ZONES.car.some((z) => z.k === 'tyres'), 'removed');
  const eng = VEHICLE_ZONES.car.find((z) => z.k === 'engine');
  assert.equal(eng.mult, 3);
  assert.equal(eng.hp, 50);
  const dmg = {};
  const r = hitPart(dmg, 'car', 'engine', 25); // 25 × 3 / 50
  assert.equal(r.amount, 75);
  assert.equal(r.destroyed, true);
  assert.equal(r.effect, 'fire', 'the user effect on the result');
  const h = rayZone('car', [0.5, 3, 0], [0, -1, 0]);
  assert.equal(h.k, 'radio', 'a round from above meets the radio first');
  assert.ok(integrity(dmg, 'car') < 1);
  assert.equal(zoneScale('car', 'engine'), 2);
  applyItemZones('car', null);
  assert.equal(JSON.stringify(VEHICLE_ZONES.car), was, 'the table as it was');
});

test('an animal, the dragon and the phoenix: the tables take the user ×; an animal zone added is found', () => {
  const Z = defaultZones('animal').map((z) => (z.id === 'head' ? { ...z, multiplier: 9 } : z));
  Z.push({ id: 'collar', name: 'Collar', shape: 'sphere', center: [0, 0.9, 0.85], size: [0.2, 0.2, 0.2], multiplier: 7 });
  applyItemZones('dog', Z);
  assert.equal(CREATURE_ZONES.find((z) => z.k === 'head').mult, 9);
  assert.equal(creatureZoneAt([0, 1.05, 1.0], [0, 0, 0], 0, 1).mult, 9);
  assert.equal(extraZoneAt('animal', toItemFrame([0, 0.9, 0.85], [0, 0, 0], 0, 'z')).id, 'collar');
  applyItemZones('animal', null);
  assert.equal(CREATURE_ZONES.find((z) => z.k === 'head').mult, 3);
  applyItemZones('dragon', defaultZones('dragon').filter((z) => z.id !== 'tail').map((z) => (z.id === 'head' ? { ...z, multiplier: 6 } : z)));
  assert.equal(DRAGON_ZONES.head.mult, 6);
  assert.equal(DRAGON_ZONES.tail.mult, 0, 'removed: no damage');
  applyItemZones('dragon', null);
  assert.equal(DRAGON_ZONES.head.mult, 2.5);
  assert.equal(DRAGON_ZONES.tail.mult, 0.5);
  applyItemZones('phoenix', defaultZones('phoenix').map((z) => (z.id === 'body' ? { ...z, multiplier: 2, size: z.size.map((v) => v * 2) } : z)));
  assert.equal(PHOENIX_ZONES.body.mult, 2);
  assert.ok(Math.abs(PHOENIX_ZONES.body.r - 0.48) < 1e-9, 'resized');
  applyItemZones('phoenix', null);
  assert.equal(PHOENIX_ZONES.body.r, 0.24);
});

test('strikeZone: the zone’s own hit points on one thing, its effect once when they run out', () => {
  const z = normalizeZone({ id: 'tank', name: 'Tank', hp: 50, effect: 'leak', fluid: 'fuel', amount: 3 });
  const car = {};
  assert.equal(strikeZone(car, z, 30).effect, 'none');
  const r = strikeZone(car, z, 30);
  assert.equal(r.broken, true);
  assert.equal(r.effect, 'leak');
  assert.equal(r.fluid, 'fuel');
  assert.equal(strikeZone(car, z, 30).effect, 'none', 'once');
  assert.equal(toLibraryZone(z).effect, 'fuel', 'saved on a 📦 entry in its words');
  assert.equal(normalizeZone({ effect: 'blood' }).effect, 'bleed');
});

function range() {
  const sim = createSimulation({ world: { size: [12, 3, 4], h: 0.1, ground: 'stone' }, objects: [{ type: 'enemy', params: { count: 1, spread: 0 }, x: 5, z: 2 }], noFire: true });
  const e = sim.world.enemies[0];
  e.yaw = -Math.PI / 2;
  e.fov = 360;
  return { sim, w: sim.world, e };
}

test('a round in a scene hits the user’s zones: a torso at × 0 takes nothing; one at ×1.5 with fire sets him alight', () => {
  clearAllItemZones();
  const a = range();
  shoot(a.sim, [1, 1.3, 2.05], [1, 0, 0]);
  const plain = 100 - a.e.health;
  assert.ok(plain > 0, 'hurt as the table says');
  applyItemZones('human', defaultZones('human').map((z) => (z.id === 'torso' ? { ...z, multiplier: 0 } : z)));
  const b = range();
  shoot(b.sim, [1, 1.3, 2.05], [1, 0, 0]);
  assert.equal(b.e.health, 100, 'the user made the torso take nothing');
  applyItemZones('human', defaultZones('human').map((z) => (z.id === 'torso' ? { ...z, multiplier: 1.5, hp: 1, hpMax: 1, effect: 'fire', amount: 1 } : z)));
  const c = range();
  shoot(c.sim, [1, 1.3, 2.05], [1, 0, 0]);
  assert.ok(100 - c.e.health > plain * 1.3, 'half again the damage');
  assert.ok(c.e.onFire > 0, 'its effect: on fire');
  assert.ok(c.w.events.some?.((ev) => ev.type === 'zoneEffect' && ev.effect === 'fire') ?? true);
  // a zone added on his chest (a grenade pouch: kills)
  applyItemZones('human', [...defaultZones('human'), { id: 'pouch', name: 'Grenade pouch', center: [0, 1.15, 0.2], size: [0.3, 0.2, 0.2], multiplier: 1, hp: 1, effect: 'kill', linkedPart: 'torso' }]);
  assert.equal(itemZoneSet('human').extras.length, 1);
  const d = range();
  shoot(d.sim, [1, 1.25, 2.05], [1, 0, 0]);
  assert.ok(d.e.dead || d.e.health <= 0, 'the pouch kills him');
  applyItemZones('human', null);
});

test('saved with the rig item (its rig definition): applied when a scene starts', () => {
  const store = new Map([['fireSim.rigEvents', JSON.stringify({ jet: { id: 'jet', animations: [], events: [], hitZones: defaultZones('jet').map((z) => (z.id === 'cockpit' ? { ...z, multiplier: 10 } : z)) } })]]);
  const done = applyStoredZones({ getItem: (k) => store.get(k) ?? null });
  assert.deepEqual(done, ['jet']);
  assert.equal(VEHICLE_ZONES.jet.find((z) => z.k === 'cockpit').mult, 10);
  applyItemZones('jet', null);
  assert.equal(VEHICLE_ZONES.jet.find((z) => z.k === 'cockpit').mult, 3);
});
