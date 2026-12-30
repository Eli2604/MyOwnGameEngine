// WP-LOADOUT (FEAT-200 a): the loadout's numbers in the weapons' rig files. ai/loadout.js PRIMARY and SIDEARM (weights,
// magazines, spares), ai/soldier.js ARMS (magazine, spares, burst, reload), sim/wounds.js WEAPONS (each weapon's
// wound.*; the hits that are no weapon's in src/files/rules/woundKinds.json), the loadout's secondary round
// (firearms#secondary, gear 'sidearm': sim/bulletFlight.js ROUNDS) and operator/kitGear.js WEAPON_OBJECTS and
// SHIELD_OBJECTS (the rigs' `object`). Each as the code had it, to the bit: test/rigTuningMoved.test.js against
// test/fixtures/rigTuningMoved.json; here what is no longer code, and the Rig's edit playing at once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tuningTable, setTuningValue, retune, checkTuning } from '../src/rig/rigTuning.js';
import { rigFile } from '../src/rig/rigFiles.js';
import { gearRigs, gearRef, GEAR_WOUNDS, GEAR_MUNITIONS, SIDEARM_MUNITIONS, HAND_WEAPONS_RIGS } from '../src/ai/gearRigs.js';
import { PRIMARY, SIDEARM, kitMass } from '../src/ai/loadout.js';
import { ARMS } from '../src/ai/soldier.js';
import { WEAPONS, BALLISTICS } from '../src/sim/wounds.js';
import { ROUNDS } from '../src/sim/bulletFlight.js';
import { WEAPON_OBJECTS, SHIELD_OBJECTS, weaponModel } from '../src/operator/kitGear.js';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/rigTuningMoved.json', import.meta.url), 'utf8'));

test('no code table of the loadout\'s numbers is left', () => {
  assert.doesNotMatch(src('ai/loadout.js'), /mag: \{ rounds: \d/, 'PRIMARY, SIDEARM: no magazine literal');
  assert.doesNotMatch(src('ai/loadout.js'), /kg: (?!0,)\d+(\.\d+)?, mag: null, mags: 0, arms: null, loadout: 'unarmed', rig: 'unarmed', sword/, 'no blade weight literal (the builder\'s kg: 0 is a placeholder fillPrimary fills from the rig)');
  assert.doesNotMatch(src('ai/soldier.js'), /size: \d+, mags: \d+/, 'ARMS: no literal');
  assert.doesNotMatch(src('sim/wounds.js'), /\{ dmg: [\d.]+, pen: /, 'WEAPONS: no literal');
  assert.doesNotMatch(src('sim/bulletFlight.js'), /secondary: \{ v: /, 'the secondary\'s round is its rig\'s');
  assert.doesNotMatch(src('operator/kitGear.js'), /shuriken: 'kit\/weapons\/shuriken'|round: 'kit\/shields\/round-shield'/, 'the objects are the rigs\'');
});

test('the tables are what the code had (the fixture), read from the rigs', () => {
  const same = (name, v) => assert.deepEqual(JSON.parse(JSON.stringify(v)), FIXTURE[name], name);
  same('src/ai/loadout.js#PRIMARY', PRIMARY);
  same('src/ai/loadout.js#SIDEARM', SIDEARM);
  same('src/ai/soldier.js#ARMS', ARMS);
  same('src/sim/wounds.js#WEAPONS', WEAPONS);
  same('src/sim/bulletFlight.js#ROUNDS', ROUNDS);
  same('src/operator/kitGear.js#WEAPON_OBJECTS', WEAPON_OBJECTS);
  same('src/operator/kitGear.js#SHIELD_OBJECTS', SHIELD_OBJECTS);
  // (one number, one place: a magazine's rounds are the loadout's and the AI's alike)
  for (const k of ['rifle', 'carbine', 'mg', 'shotgun', 'marksman', 'pistol']) assert.equal(PRIMARY[k].mag.rounds, ARMS[k].size, k);
  assert.equal(SIDEARM.carbine.mag.rounds, ARMS.secondary.size);
});

test('the wounds by kind: each weapon rig\'s, the bow\'s the arrow\'s and the crossbow\'s the bolt\'s; the rest the rules file\'s', () => {
  assert.equal(WEAPONS.arrow, GEAR_WOUNDS.arrow, 'the live table itself');
  assert.equal(gearRigs('weapon').find((r) => r.id === 'bow').rig.woundKind, 'arrow');
  assert.equal(WEAPONS.bow, undefined, 'no wound of the bow itself (a hit by "bow" is still a rifle round\'s)');
  assert.equal(WEAPONS.secondary, GEAR_WOUNDS.secondary, 'the pistol-calibre compact carbine: the secondary\'s, under its own id (WP-SIDEARM)');
  assert.equal(WEAPONS.carbine, undefined, 'the 5.56 mm carbine has no wound of its own: a rifle round\'s');
  assert.equal(gearRef('secondary'), 'firearms#secondary');
  const rules = JSON.parse(readFileSync(new URL('../src/files/rules/woundKinds.json', import.meta.url), 'utf8')).kinds;
  for (const k of Object.keys(rules)) assert.ok(!GEAR_WOUNDS[k], `${k}: one source`);
  assert.deepEqual(Object.keys(WEAPONS).sort(), [...Object.keys(GEAR_WOUNDS), ...Object.keys(rules)].sort());
});

test('the secondary is a sidearm rig: no hand weapon of the Agent tab, its round not a hand weapon\'s munition', () => {
  assert.ok(!HAND_WEAPONS_RIGS.secondary);
  assert.ok(!GEAR_MUNITIONS.secondary, 'not among the hand weapons\' munitions');
  assert.deepEqual(BALLISTICS.secondary, { v: 400, E: 640 }, 'its own report and ricochets (WP-SIDEARM)');
  const M = rigFile('firearms').rigs.secondary.munitions.secondary;
  assert.equal(SIDEARM_MUNITIONS.secondary.v0, M.v0);
  assert.deepEqual(ROUNDS.secondary, { v: 400, kg: 0.008, bc: 0.14, zero: 50 });
  for (const id of ['secondary', 'pistol', 'rifle', 'bow', 'crossbow', 'mace']) assert.deepEqual(checkTuning(rigFile(gearRef(id).split('#')[0]).rigs[id].tuning), [], id);
});

test('the Rig\'s edit plays at once: a magazine, a sidearm\'s spares, a blade\'s weight, a wound', () => {
  const R = 'firearms#rifle', P = 'firearms#pistol', S = 'firearms#secondary', D = 'blades#dagger';
  const T = { [R]: tuningTable(R), [P]: tuningTable(P), [S]: tuningTable(S), [D]: tuningTable(D) };
  const rifle = ARMS.rifle, carbineWound = WEAPONS.secondary;
  try {
    assert.ok(retune(R, setTuningValue(T[R], 'loadout.magRounds', 20)) >= 2);
    assert.equal(ARMS.rifle.size, 20);
    assert.equal(ARMS.rifle, rifle, 'the same object (ai/soldier.js compares ARMS.mg by identity)');
    assert.equal(PRIMARY.rifle.mag.rounds, 20);
    retune(P, setTuningValue(T[P], 'loadout.sideMags', 4));
    assert.equal(SIDEARM.pistol.mags, 4);
    assert.equal(PRIMARY.pistol.mags, 3, 'as a primary its own spares');
    retune(S, setTuningValue(T[S], 'wound.dmg', 0.9));
    assert.equal(WEAPONS.secondary.dmg, 0.9);
    assert.equal(WEAPONS.secondary, carbineWound);
    const was = kitMass({ primary: 'dagger' }).total;
    retune(D, setTuningValue(T[D], 'loadout.kg', 1.4));
    assert.ok(Math.abs(kitMass({ primary: 'dagger' }).total - was - 1) < 1e-9, 'his load with it');
  } finally {
    for (const [ref, t] of Object.entries(T)) retune(ref, t);
  }
  assert.equal(ARMS.rifle.size, 30);
  assert.equal(PRIMARY.rifle.mag.rounds, 30);
  assert.equal(SIDEARM.pistol.mags, 2);
  assert.equal(WEAPONS.secondary.dmg, 0.7);
  assert.equal(PRIMARY.dagger.kg, 0.4);
});

test('the kit objects: each a rig\'s object (or drawnFrom); the figure\'s own weapons none', () => {
  for (const [id, o] of Object.entries(WEAPON_OBJECTS)) {
    const R = gearRigs('weapon').find((r) => r.id === id);
    assert.equal(R.rig.drawnFrom ?? R.rig.object, o, id);
  }
  assert.equal(WEAPON_OBJECTS.bannerSpear, 'kit/weapons/spear', 'a banner spear the spear with its banner');
  for (const k of ['longsword', 'katana', 'bow', 'pistol', 'rifle', 'gladius', 'machete']) assert.equal(weaponModel(k), null, `${k}: the figure draws it`);
  for (const R of gearRigs('shield')) assert.equal(SHIELD_OBJECTS[R.id], R.rig.object, R.id);
});
