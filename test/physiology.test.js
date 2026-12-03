import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepPhysiology, physOf, bleedRate, limbsOf, treatNext, shockClass, BLOOD_L, medsOf } from '../src/sim/physiology.js';
import { anatomyRecord } from '../src/sim/wounds.js';

const man = (o = {}) => ({ p: [0, 0, 0], yaw: 0, health: 100, kit: { medkit: 'ifak' }, ...o });
/** A tiny host: time, the men, damage. */
function host(men) {
  const world = { time: 0, enemies: men, events: [] };
  return { world, ai: { damage: (m, hp) => { m.health -= hp; if (m.health <= 0) m.dead = true; } } };
}
const run = (sim, t, dt = 0.5) => {
  for (let s = 0; s < t; s += dt) {
    sim.world.time += dt;
    stepPhysiology(sim, dt);
    for (const m of sim.world.enemies) if (!m.dead && m.bleed) sim.ai.damage(m, m.bleed * dt); // (sim/wounds.js stepWounds)
  }
};

test('a femoral bleed drains him in minutes; a tourniquet stops it, and his leg goes with time', () => {
  const m = man({ kit: { medkit: 'none' } }); // (no tourniquet of his own: he cannot help himself)
  m.woundList = [{ ...anatomyRecord(m, 'legL', 'rifle', [0.08, 0.75, 0.07], [0, 0, -1]), t: 0 }];
  assert.ok(bleedRate(m.woundList[0]) >= 2.5, 'arterial');
  const sim = host([m]);
  run(sim, 30);
  const lost = BLOOD_L - physOf(m).blood;
  // (the femoral, the deep femoral and the femoral vein by it: sim/anatomy.js)
  assert.ok(lost > 1 && lost < 2, `30 s: ${lost.toFixed(2)} L`);
  assert.equal(treatNext(m, { tourniquets: 1 }, 30), 'tourniquet');
  assert.equal(bleedRate(m.woundList[0]), 0);
  assert.ok(limbsOf(m, 30).legL >= 0.4 && limbsOf(m, 30 + 1800).legL <= 0.15, 'the leg below it goes');
});

test('shock by the blood lost: class IV he goes down; past half he dies; a vein clots by itself', () => {
  assert.deepEqual([0, 0.1, 0.2, 0.35, 0.45].map(shockClass), [0, 1, 2, 3, 4]);
  const m = man({ kit: { medkit: 'none' } });
  m.woundList = [{ ...anatomyRecord(m, 'legL', 'rifle', [0.08, 0.75, 0.07], [0, 0, -1]), t: 0 }];
  m.health = 1e6; // (only the blood decides here)
  const sim = host([m]);
  run(sim, 75);
  assert.ok(m.down && m.unconscious, 'down, unconscious');
  run(sim, 60);
  assert.ok(m.dead, 'bled out');
  // a round through the outer thigh (no artery): it clots
  const n = man();
  n.woundList = [{ ...anatomyRecord(n, 'legL', 'pistol', [0.15, 0.75, 0.04], [0, 0, -1]), t: 0 }];
  const r0 = bleedRate(n.woundList[0]);
  run(host([n]), 240);
  assert.ok(bleedRate(n.woundList[0]) < r0 * 0.2, 'clotted');
  assert.ok(!n.down);
});

test('his limbs: a broken forearm, no rifle but the knife; both legs, he crawls; pain worsens his aim, pills ease it', () => {
  const m = man();
  // through his right forearm, its bones: from in front at the bone
  m.woundList = [{ seg: 'foreArmR', zone: 'armR', type: 'penetrating', bone: true, vessels: [], organs: [], effects: [], bleed: 0, t: 0 }];
  const sim = host([m]);
  run(sim, 1);
  assert.equal(m.canFire, false, 'no two-handed weapon');
  assert.ok(m.limbs.armR < 0.3 && m.limbs.armL === 1);
  assert.ok(m.painK > 1.3, `pain: ×${m.painK.toFixed(2)} on his aim`);
  const k0 = m.painK;
  assert.equal(treatNext(m, { pills: 1, splints: 1 }, 1), 'splint');
  assert.equal(treatNext(m, { pills: 1 }, 1), 'painkiller');
  run(sim, 1);
  assert.ok(m.painK < k0, 'eased');
  const c = man();
  c.woundList = ['thighL', 'thighR'].map((seg) => ({ seg, zone: seg === 'thighL' ? 'legL' : 'legR', type: 'penetrating', bone: true, vessels: [], organs: [], effects: [], bleed: 0, t: 0 }));
  run(host([c]), 1);
  assert.equal(c.crawling, true);
});

test('self-aid: an arterial bleed on his arm, a tourniquet in his kit, his other arm good: he puts it on himself', () => {
  const m = man();
  m.woundList = [{ seg: 'upperArmL', zone: 'armL', type: 'penetrating', bone: false, vessels: ['brachial artery'], organs: [], effects: [], bleed: 1.2, t: 0 }];
  const sim = host([m]);
  assert.equal(medsOf(m).tourniquets, 1);
  run(sim, 12);
  assert.equal(bleedRate(m.woundList[0]), 0, 'stopped');
  assert.ok(sim.world.events.some((e) => e.type === 'treated' && e.self && e.what === 'tourniquet'));
  // a round through the heart: at once
  const h = man();
  h.woundList = [{ ...anatomyRecord(h, 'torso', 'rifle', [0.03, 1.3, 0.12], [0, 0, -1]), t: 0 }];
  run(host([h]), 0.5);
  assert.ok(h.dead);
});

test('a knife in a fight: the wound is where the blade went in, along the line from the man who held it; a blow leaves a bruise', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const sim = createSimulation({
    world: { size: [12, 3, 8], h: 0.2, ground: 'soil' },
    objects: [
      { type: 'squad', params: { unit: 'Alpha', side: 'blue', size: 2, threatX: 0, threatZ: -3 }, x: 4, z: 4 },
      { type: 'squad', params: { unit: 'Bravo', side: 'red', size: 2, threatX: 0, threatZ: 3 }, x: 8, z: 4 },
    ],
    noFire: true,
  });
  sim.step(sim.dt);
  const A = sim.squads.find((s) => s.unit === 'Alpha');
  const [a] = sim.world.enemies.filter((m) => m.unit === 'Alpha');
  const [b, c] = sim.world.enemies.filter((m) => m.unit === 'Bravo');
  a.p = [5, b.p[1], 4];
  b.p = [6, b.p[1], 4];
  b.yaw = -Math.PI / 2; // facing a (towards -x)
  A.host.stab(a, b);
  const r = b.woundList?.at(-1);
  assert.ok(r && r.type === 'stab', 'a stab wound');
  assert.ok(r.at[2] > 0.02, `in his front (facing the blade): ${r.at.map((v) => v.toFixed(2))}`);
  assert.ok(b.bleed > 0 || r.bleed >= 0);
  // (the other one: a stab to the neck may have killed the first)
  c.p = [6, c.p[1], 4.6];
  c.yaw = -Math.PI / 2;
  a.p = [5, c.p[1], 4.6];
  A.host.melee(a, c, { hit: true, zone: 'head', kind: 'jab', dmg: 0 });
  assert.ok(c.woundList?.some((x) => x.type === 'blunt' && x.seg === 'head'), 'a bruise on his head');
});
