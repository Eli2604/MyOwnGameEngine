import { test } from 'node:test';
import assert from 'node:assert/strict';
import { castSpell, stepMagic, whyNotSpell, SPELLS, FOCUS_MAX } from '../src/ai/magic.js';
import { ZONE_SPELLS, zoneRadius, zoneDuration, FADE_IN } from '../src/ai/zoneMagic.js';
import { zoneTactics } from '../src/ai/zoneTactics.js';
import { stepMagicAI } from '../src/ai/magicAI.js';
import { gravityAt } from '../src/sim/gravity.js';
import { timeRateAt } from '../src/sim/timeZones.js';
import { knows, presetTree } from '../src/ai/skills.js';

const host = () => ({ world: { time: 0, events: [], projectiles: [], enemies: [] }, solid: () => false, casters: () => [] });
const mage = (o = {}) => ({ p: [0, 0, 0], yaw: Math.PI / 2, archetype: 'magician', ...o }); // (no tree: he knows every spell)
const run = (H, s, dt = 0.1) => {
  for (let t = 0; t < s - 1e-9; t += dt) {
    H.world.time += dt;
    stepMagic(H, dt);
  }
};

test('every gravity and time spell is in the Magic branch, has a cost and a cooldown', () => {
  for (const k of Object.keys(ZONE_SPELLS)) {
    assert.ok(SPELLS[k]?.cost > 0 && SPELLS[k].cooldown > 0, k);
    assert.equal(knows({ skills: ['gust'] }, k), false, `${k} has to be learnt`);
    assert.equal(knows({ skills: presetTree('magician', 'elite') }, k), true, `${k}: a master magician has it`);
  }
  assert.equal(whyNotSpell({ p: [0, 0, 0], skills: ['gust'] }, 'heavy'), 'not learnt');
});

test('heavy gravity on a point: costed, cooled down, eased in, pins there, gone at its end', () => {
  const H = host();
  const m = mage();
  const r = castSpell(H, m, 'heavy', { at: [6, 1, 0] });
  assert.ok(r.ok, r.why);
  assert.equal(m.focus, FOCUS_MAX - SPELLS.heavy.cost);
  assert.equal(whyNotSpell(m, 'heavy', 1), 'not ready');
  assert.equal(m.anim, 'castSpell');
  assert.ok(H.world.spellFx.some((f) => f.kind === 'heavy'));
  const w = H.world;
  assert.equal(w.gravityZones.length, 1);
  assert.ok(gravityAt(w, [6, 1, 0])[1] > -10, 'not on at once');
  run(H, FADE_IN + 0.2);
  assert.ok(gravityAt(w, [6, 1, 0])[1] < -25, 'heavy now');
  assert.ok(gravityAt(w, [0, 1, 0])[1] > -10, 'not where he stands');
  run(H, zoneDuration(m, 'heavy') + 1.5);
  assert.equal(w.gravityZones, undefined, 'over: no zone left (the fast path again)');
  assert.equal(whyNotSpell(m, 'heavy', w.time + 1), '');
});

test('radius and duration grow with skill', () => {
  assert.ok(zoneRadius(mage({ magicSkill: 1 }), 'slow') > zoneRadius(mage({ magicSkill: 0 }), 'slow') * 1.5);
  assert.ok(zoneDuration(mage({ magicSkill: 1 }), 'slow') > zoneDuration(mage({ magicSkill: 0 }), 'slow') * 2);
});

test('stasis round himself, haste, slow: time zones; a dispel ends one', () => {
  const H = host();
  const m = mage();
  assert.ok(castSpell(H, m, 'stasis', { self: true }).ok);
  run(H, 1);
  const w = H.world;
  assert.ok(timeRateAt(w, [0, 1, 0]) < 0.02, 'frozen round him');
  const o = mage({ p: [20, 0, 0], side: 'blue' });
  assert.equal(castSpell(H, o, 'dispel', { at: [12, 1, 0] }).ok, false, 'out of its reach');
  assert.ok(castSpell(H, o, 'dispel', { at: [1, 1, 0] }).ok);
  run(H, 1);
  assert.equal(w.timeZones, undefined, 'dispelled');
  assert.ok(castSpell(H, o, 'haste', { at: [20, 1, 0] }).ok);
  run(H, 1);
  assert.ok(timeRateAt(w, [20, 1, 0]) > 1.9);
});

test('a well pulls into its middle, a push throws out, a lift lifts', () => {
  const H = host();
  const m = mage();
  castSpell(H, m, 'well', { at: [10, 1, 0] });
  castSpell(H, mage({ p: [0, 0, 30] }), 'push', { at: [10, 1, 30] });
  castSpell(H, mage({ p: [0, 0, 60] }), 'lift', { at: [10, 1, 60] });
  run(H, 0.6);
  const w = H.world;
  assert.ok(gravityAt(w, [12, 1, 0])[0] < -8, 'the well');
  assert.ok(gravityAt(w, [12, 1, 30])[0] > 15, 'the push');
  assert.ok(gravityAt(w, [10, 1, 60])[1] > 5, 'the lift');
});

// the AI's choice in set-up situations
const fight = (foes, o = {}) => {
  const m = mage(o.m);
  const w = { time: 0, events: [], projectiles: o.projectiles ?? [], enemies: [m, ...foes, ...(o.own ?? [])] };
  return { m, sim: { world: w } };
};
const foe = (p, o = {}) => ({ p, side: 'blue', yaw: 0, ...o });

test('the AI: stasis on a grenade coming in', () => {
  const { m, sim } = fight([foe([20, 0, 0])], { projectiles: [{ p: [2, 0.5, 1], v: [0, 0, 0], fuse: 2, by: { side: 'blue' } }] });
  const z = zoneTactics(sim, m, { foes: [sim.world.enemies[1]] });
  assert.equal(z?.spell, 'stasis');
});

test('the AI: heavy on a charge, lift off a roof, slow on a squad crossing open ground, weightless on a bunch', () => {
  // a charge: running at him
  let s = fight([foe([0, 0, 8], { moving: true, yaw: Math.PI })]);
  assert.equal(zoneTactics(s.sim, s.m, { foes: [s.sim.world.enemies[1]] })?.spell, 'heavy');
  // on a roof
  s = fight([foe([10, 4, 0])]);
  assert.equal(zoneTactics(s.sim, s.m, { foes: [s.sim.world.enemies[1]] })?.spell, 'lift');
  // in cover, two together: a well in the open
  s = fight([foe([15, 0, 0]), foe([15, 0, 2])], { m: { skills: ['well', 'heavy', 'light', 'telekinesis'] } });
  let z = zoneTactics(s.sim, s.m, { foes: s.sim.world.enemies.slice(1), sees: () => false });
  assert.equal(z?.spell, 'well');
  assert.ok(z.o.at[0] < 15, 'between them and him');
  // three crossing the open (in sight, moving, not at him)
  s = fight([foe([20, 0, -6], { moving: true, yaw: Math.PI / 2 }), foe([20, 0, 0], { moving: true, yaw: Math.PI / 2 }), foe([20, 0, 6], { moving: true, yaw: Math.PI / 2 })]);
  assert.equal(zoneTactics(s.sim, s.m, { foes: s.sim.world.enemies.slice(1) })?.spell, 'slow');
  // three bunched, still
  s = fight([foe([20, 0, 0]), foe([21, 0, 1]), foe([20, 0, 2])]);
  assert.equal(zoneTactics(s.sim, s.m, { foes: s.sim.world.enemies.slice(1) })?.spell, 'weightless');
  // his own going in: haste
  s = fight([foe([25, 0, 0])], { own: [{ p: [2, 0, 1], moving: true }, { p: [3, 0, -1], moving: true }] });
  assert.equal(zoneTactics(s.sim, s.m, { foes: [s.sim.world.enemies[1]] })?.spell, 'haste');
  // a fire by him: frozen
  s = fight([]);
  assert.equal(zoneTactics(s.sim, s.m, { foes: [], fire: { p: [3, 0.5, 0], flame: 0.5 } })?.spell, 'stasis');
});

test('the magician casts it in the fight (ai/magicAI.js): heavy on the man charging him', () => {
  const { m, sim } = fight([foe([0, 0, 8], { moving: true, yaw: Math.PI })]);
  const H = { world: sim.world, solid: () => false, casters: () => [m] };
  sim.castSpell = (who, s, o) => castSpell(H, who, s, o);
  sim.magicHost = () => H;
  m.magicT = 0;
  stepMagicAI(sim, 0.1);
  assert.equal(m.zoneTactic, 'a charge');
  assert.ok(sim.world.gravityZones?.length === 1);
  assert.ok(sim.world.events.some((e) => e.type === 'magicAI' && e.name === 'heavy'));
});
