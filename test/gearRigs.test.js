// WP-W (the user's choice: "the parameters are kept in the files of each weapon and shield rig"): each hand weapon and
// each shield is a rig file's rig on its 📦 kit object, the one source of its numbers and of what it fires or throws;
// ai/agentKit.js HAND_WEAPONS, SHIELD_KINDS, SHIELD_MATS, sim/wounds.js BALLISTICS, ai/formations.js MISSILES and
// SHIELDS, sim/bulletFlight.js ROUNDS read them (no code table of numbers left).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { rigFile, rigsOfObject } from '../src/rig/rigFiles.js';
import { tuningTable, setTuningValue, retune } from '../src/rig/rigTuning.js';
import { checkMunition, allMunitions } from '../src/rig/munitions.js';
import { GEAR_DRIVER, GEAR_MUNITIONS, gearMunition, munitionE, gearRigs } from '../src/ai/gearRigs.js';
import { HAND_WEAPONS, SHIELD_KINDS, SHIELD_MATS, shieldKg } from '../src/ai/agentKit.js';
import { BALLISTICS } from '../src/sim/wounds.js';
import { MISSILES, SHIELDS } from '../src/ai/formations.js';
import { ROUNDS } from '../src/sim/bulletFlight.js';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const rigJson = (name) => JSON.parse(readFileSync(new URL(`../public/examples/rigs/${name}.rig.json`, import.meta.url), 'utf8'));

test('no code table of the weapons’, shields’ or rounds’ numbers is left', () => {
  assert.doesNotMatch(src('ai/agentKit.js'), /MISSILE_V|MISSILE_E/, 'the shield strike’s own table is gone');
  assert.doesNotMatch(src('ai/agentKit.js'), /export const (HAND_WEAPONS|SHIELD_KINDS|SHIELD_MATS) = \{\r?\n/, 'no listed table');
  assert.doesNotMatch(src('sim/wounds.js'), /export const BALLISTICS = \{/);
  assert.doesNotMatch(src('ai/formations.js'), /export const (MISSILES|SHIELDS) = \{\r?\n/);
  assert.doesNotMatch(src('ai/formations.js'), /arrow: \{ m: /);
  assert.doesNotMatch(src('sim/bulletFlight.js'), /rifle: \{ v: /);
});

test('the numbers are the files’: the carbine a 5.56 carbine, the arrow the bow’s, the scutum the shield rig’s', () => {
  const F = rigJson('firearms').rigs;
  assert.deepEqual(BALLISTICS.carbine, { v: F.carbine.munitions.carbine.v0, E: F.carbine.munitions.carbine.energy });
  assert.deepEqual(BALLISTICS.carbine, { v: 880, E: 1500 });
  assert.deepEqual(BALLISTICS.rifle, { v: 910, E: 1750 });
  assert.equal(gearMunition('bullet'), gearMunition('rifle'), 'a “bullet” is the rifle’s round');
  assert.equal(ROUNDS.mg.v, F.mg.munitions.mg.v0);
  assert.equal(ROUNDS.mg.zero, F.mg.tuning.zero.value);
  assert.equal(HAND_WEAPONS.rifle.hands, F.rifle.tuning.hands.value);
  assert.equal(HAND_WEAPONS.rifle.label, F.rifle.label);
  const B = rigJson('bows').rigs;
  assert.deepEqual(MISSILES.arrow, { m: B.bow.munitions.arrow.mass, v: B.bow.munitions.arrow.v0 });
  assert.equal(munitionE(gearMunition('arrow')), BALLISTICS.arrow.E);
  assert.ok(Math.abs(BALLISTICS.arrow.E - 90) < 1e-9, 'the arrow’s 90 J (60 m/s, 50 g)');
  assert.deepEqual(MISSILES.stone, { m: B.sling.munitions.stone.mass, v: B.sling.munitions.stone.v0 });
  assert.equal(MISSILES.pilum.m, rigJson('blades').rigs.gladius.munitions.pilum.mass, 'the pilum with the gladius');
  const S = rigJson('shields').rigs;
  assert.equal(SHIELD_KINDS.round.cover, S.round.tuning.cover.value);
  assert.equal(SHIELDS.scutum.w, S.scutum.tuning.w.value, 'the formations’ scutum is the shield rig’s');
  assert.deepEqual(SHIELDS.scutum.layers, S.materials.tuning['hide.layers'].value);
  assert.deepEqual(SHIELD_MATS.steel.layers, S.materials.tuning['steel.layers'].value);
  assert.ok(Math.abs(shieldKg('scutum') - S.scutum.tuning.kg.value * S.materials.tuning['hide.kgK'].value) < 1e-9);
});

test('a Rig edit of a shield’s numbers plays at once (its tuning is live)', () => {
  const was = SHIELD_KINDS.kite.cover;
  const T = setTuningValue(tuningTable(rigFile('shields').rigs.kite), 'cover', 0.3);
  assert.ok(retune('shields#kite', T) >= 1);
  assert.equal(SHIELD_KINDS.kite.cover, 0.3);
  assert.equal(SHIELD_KINDS.kite.label, rigFile('shields').rigs.kite.label, 'its label kept');
  retune('shields#kite', tuningTable(rigFile('shields').rigs.kite));
  assert.equal(SHIELD_KINDS.kite.cover, was);
});

test('every hand weapon and shield is a rig of this driver; every munition checks; each id once', () => {
  for (const k of Object.keys(HAND_WEAPONS).filter((k) => k !== 'none')) assert.ok(gearRigs('weapon').some((R) => R.id === k), `${k} has its rig`);
  for (const k of Object.keys(SHIELD_KINDS).filter((k) => k !== 'none')) assert.ok(gearRigs('shield').some((R) => R.id === k), `${k} has its rig`);
  for (const g of ['weapon', 'launcher', 'shield', 'shieldMaterials']) for (const R of gearRigs(g)) assert.equal(R.rig.driver, GEAR_DRIVER, `${R.file}#${R.id}`);
  for (const [id, M] of Object.entries(GEAR_MUNITIONS)) {
    assert.deepEqual(checkMunition(M), [], id);
    assert.ok(allMunitions()[`${M.rig}/${id}`], `${id} in ${M.rig}`);
  }
  for (const k of Object.keys(HAND_WEAPONS).filter((k) => HAND_WEAPONS[k].throw)) assert.ok(MISSILES[k] || k === 'shuriken' || MISSILES.spear, `${k} thrown: a missile`);
  for (const k of ['arrow', 'bolt', 'stone', 'pilum', 'dagger', 'shuriken', 'handAxe', 'spear']) assert.ok(MISSILES[k], k);
});

test('every kit weapon and shield object has its rig', () => {
  const dir = (p) => readdirSync(new URL(`../public/library/objects/kit/${p}/`, import.meta.url));
  const notHand = new Set(['scabbard', 'staff', 'sword-grip', 'wand', 'blowdart', 'banner']); // (a sheath, a grip, the magicians' WANDS, the blowpipe's dart: its munition, a spear's banner)
  for (const o of dir('weapons').filter((o) => !notHand.has(o)))
    assert.ok(rigsOfObject(`kit/weapons/${o}`).some((x) => x.rig.gear === 'weapon' || x.rig.gear === 'launcher'), `kit/weapons/${o} has its weapon rig (the blowpipe: a launcher, FEAT-239)`);
  for (const o of dir('shields')) assert.ok(rigsOfObject(`kit/shields/${o}`).some((x) => x.rig.gear === 'shield'), `kit/shields/${o} has its shield rig`);
});
