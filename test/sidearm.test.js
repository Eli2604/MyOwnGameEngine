// WP-SIDEARM (FEAT-225, round 331): the loadout's compact 9 mm secondary (firearms#secondary) fires its own round, by its
// own name, 'secondary': its ballistics (sim/wounds.js BALLISTICS, sim/bulletFlight.js ROUNDS), its report (the shot
// event's speed and energy, ai/perception.js LOUDNESS), its ricochets (by its speed) and its wound (sim/wounds.js WEAPONS);
// 'carbine' as a round is only the 5.56 mm carbine's (firearms#carbine, a rifle's wound). Each gun's mass is its rig
// file's (loadout.kg and the magazine in it): ai/weapons.js HANDLING, ai/recoil.js GUNS and ai/loadout.js read the one
// number; the secondary 2.7 kg loaded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tuningTable, setTuningValue, retune } from '../src/rig/rigTuning.js';
import { rigFile } from '../src/rig/rigFiles.js';
import { gearLoadout, gearMunition, firedMunitions, loadedKg, GEAR_MUNITIONS, GEAR_WOUNDS, loadGearRigs } from '../src/ai/gearRigs.js';
import { HANDLING, MASS_RIG, WEAPON_MASS } from '../src/ai/weapons.js';
import { GUNS, recoilSpec } from '../src/ai/recoil.js';
import { PRIMARY, SIDEARM, kitMass } from '../src/ai/loadout.js';
import { ARMS, weaponKind, recoilOf } from '../src/ai/soldier.js';
import { LOUDNESS } from '../src/ai/perception.js';
import { WEAPONS, BALLISTICS, shoot } from '../src/sim/wounds.js';
import { ROUNDS } from '../src/sim/bulletFlight.js';
import { World } from '../src/sim/world.js';
import { Simulation } from '../src/sim/simulation.js';
import { MAT } from '../src/sim/materials.js';
import { defaultWeather } from '../src/sim/weather.js';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg ?? ''} ${a} ≈ ${b}`);

test('the 9 mm secondary\'s own round: a 9 × 19 mm at ~400 m/s, 640 J, not the rifle\'s nor the 5.56 carbine\'s', () => {
  const M = rigFile('firearms').rigs.secondary.munitions.secondary;
  assert.equal(M.calibre, 0.009);
  assert.equal(M.mass, 0.008);
  assert.deepEqual(BALLISTICS.secondary, { v: M.v0, E: M.energy });
  assert.deepEqual(BALLISTICS.secondary, { v: 400, E: 640 });
  near(0.5 * M.mass * M.v0 ** 2, M.energy, 'its energy is ½ m v²');
  assert.notDeepEqual(BALLISTICS.secondary, BALLISTICS.rifle);
  assert.notDeepEqual(BALLISTICS.secondary, BALLISTICS.carbine);
  assert.ok(BALLISTICS.secondary.v > BALLISTICS.pistol.v && BALLISTICS.secondary.v < BALLISTICS.carbine.v, 'from a longer barrel than the pistol\'s, far slower than a 5.56');
  assert.deepEqual(ROUNDS.secondary, { v: 400, kg: 0.008, bc: 0.14, zero: 50 });
  assert.equal(gearMunition('secondary').calibre, 0.009, 'gearMunition reads the sidearms\' rounds too (a hole\'s size, a shield\'s strike)');
  assert.ok(!GEAR_MUNITIONS.secondary, 'still not a hand weapon\'s munition');
  assert.ok(firedMunitions().secondary && firedMunitions().rifle);
});

test('its report and its wound by its own name; "carbine" is the 5.56 mm carbine, a rifle round\'s wound', () => {
  assert.ok(LOUDNESS.secondary < LOUDNESS.rifle && LOUDNESS.secondary > LOUDNESS.pistol);
  assert.ok(LOUDNESS.carbine >= LOUDNESS.rifle, 'the 5.56 short barrel no quieter than the rifle');
  assert.equal(WEAPONS.secondary, GEAR_WOUNDS.secondary);
  assert.ok(WEAPONS.secondary.dmg < WEAPONS.rifle.dmg && WEAPONS.secondary.pen < WEAPONS.rifle.pen);
  assert.equal(WEAPONS.carbine, undefined);
  assert.equal(rigFile('firearms').rigs.secondary.woundKind, undefined, 'its wound under its own id');
  // the AI on its secondary fires 'secondary'; with a 5.56 carbine as his primary, the carbine's own 5.56 round (a rifle's
  // wound and recoil)
  assert.equal(ARMS.secondary.kind, 'secondary');
  assert.equal(weaponKind({ weapon: 'secondary', secArms: 'secondary' }), 'secondary');
  assert.equal(weaponKind({ weapon: 'rifle', primary: 'carbine' }), 'carbine');
  assert.equal(recoilOf({ weapon: 'rifle', primary: 'carbine' }).kind, 'rifle');
  assert.deepEqual(BALLISTICS.carbine, { v: 880, E: 1500 });
  assert.equal(recoilOf({ weapon: 'secondary', secArms: 'secondary' }).kind, 'carbine', 'its recoil: ai/recoil.js GUNS carbine, the compact 9 mm');
});

/** A steel plate (x = 4), a floor. */
function range() {
  const w = new World({ size: [8, 3, 8], h: 0.1, ambient: 15 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.concrete, { anchored: true });
  for (let z = 10; z < 50; z++) for (let y = 1; y < 25; y++) for (let x = 40; x < 42; x++) w.setVoxel(w.idx(x, y, z), MAT.steel, { anchored: true });
  w.rebuildLists();
  return new Simulation(w, defaultWeather());
}

test('a shot of it: the event the sound reads carries its own speed and energy; it ricochets off steel by its own speed', () => {
  const sim = range();
  const w = sim.world;
  const shooter = { p: [1, 0, 3], side: 'red', dead: false };
  shoot(sim, [1, 1.2, 3], [1, 0, 0], { shooter, weapon: 'secondary' });
  const shot = w.events.find((e) => e.type === 'shot');
  assert.ok(shot && shot.weapon === 'secondary');
  assert.equal(shot.speed, BALLISTICS.secondary.v, 'audio/sound.js gunshot: its report from its speed');
  assert.equal(shot.energy, BALLISTICS.secondary.E, 'and its energy');
  const imp = w.events.find((e) => e.type === 'bulletImpact');
  assert.ok(imp && imp.energy === BALLISTICS.secondary.E, 'what reaches the plate is its energy, not a rifle round\'s');
  // grazing the plate: the slow round glances off at least as readily as the fast one (sim/ballistics.js critAngle by speed)
  const glance = (weapon) => {
    let n = 0;
    for (let k = 0; k < 30; k++) {
      w.events.length = 0;
      shoot(sim, [3.6, 1.2, 1.2], [0.2, 0, 1], { shooter, weapon });
      if (w.events.some((e) => e.type === 'bulletImpact' && e.ricochet)) n++;
    }
    return n;
  };
  const nS = glance('secondary'), nR = glance('rifle');
  assert.ok(nS > 0, `${nS} of 30 grazing 9 mm rounds glanced off`);
  assert.ok(nS + 6 >= nR, `the 9 mm (${nS}) not less ready to glance off than the rifle (${nR})`);
});

test('one mass a gun, in its rig file: HANDLING, the recoil and the loadout read it; the secondary 2.7 kg loaded', () => {
  for (const [kind, ref] of Object.entries(MASS_RIG)) {
    const R = rigFile(ref.split('#')[0]).rigs[ref.split('#')[1]];
    assert.ok(R.tuning['loadout.kg'], `${ref}: its loadout.kg`);
    const kg = R.tuning['loadout.kg'].value + (R.tuning['loadout.magKg']?.value ?? 0);
    near(WEAPON_MASS[kind], kg, `${kind}:`);
    if (HANDLING[kind]) assert.equal(HANDLING[kind].mass, WEAPON_MASS[kind], `HANDLING.${kind}`);
    if (GUNS[kind]) assert.equal(GUNS[kind].mass, WEAPON_MASS[kind], `GUNS.${kind}`);
  }
  assert.equal(HANDLING.carbine.mass, 2.7, 'the secondary loaded');
  assert.equal(GUNS.carbine.mass, 2.7);
  near(SIDEARM.carbine.kg + SIDEARM.carbine.mag.kg, 2.7, 'the loadout: the gun and the magazine in it');
  assert.equal(loadedKg(gearLoadout('secondary')), 2.7);
  // the others as they were in his hands: the recoil and the clips unchanged
  assert.deepEqual([HANDLING.rifle.mass, HANDLING.mg.mass, HANDLING.shotgun.mass, HANDLING.pistol.mass, HANDLING.torch.mass], [3.4, 11, 3.6, 0.9, 30]);
  for (const k of ['rifle', 'mg', 'shotgun', 'pistol']) near(PRIMARY[k].kg + PRIMARY[k].mag.kg, HANDLING[k].mass, `PRIMARY.${k}:`);
  assert.equal(PRIMARY.flamer.kg, HANDLING.torch.mass);
  // no mass literal left in the code
  assert.doesNotMatch(src('ai/weapons.js'), /gun: '(rifle|carbine|shotgun|pistol|mg|torch)', mass: [1-9]/);
  assert.doesNotMatch(src('ai/recoil.js'), /charge: [\d.]+, mass:/, 'GUNS: no mass literal (HOLD\'s holder masses are his arms\' and body\'s)');
  assert.doesNotMatch(src('ai/loadout.js'), /kg: HANDLING\.(rifle|mg|shotgun|pistol)\.mass/);
});

test('the Rig\'s edit of the secondary\'s weight plays at once: HANDLING, the recoil, the loadout', () => {
  const S = 'firearms#secondary';
  const T = tuningTable(S);
  const was = kitMass({ primary: 'rifle', sidearm: 'carbine' }).total;
  const E0 = recoilSpec('carbine').energy;
  try {
    retune(S, setTuningValue(T, 'loadout.kg', 2.9));
    assert.equal(HANDLING.carbine.mass, 3.2);
    assert.equal(GUNS.carbine.mass, 3.2);
    assert.equal(SIDEARM.carbine.kg, 2.9);
    const now = kitMass({ primary: 'rifle', sidearm: 'carbine' }).total;
    assert.ok(Math.abs(now - was - 0.5) < 0.011, `his load ${was} → ${now} kg`);
    assert.ok(recoilSpec('carbine').energy < E0, 'heavier: less free recoil energy');
  } finally {
    retune(S, T);
  }
  assert.equal(HANDLING.carbine.mass, 2.7);
  assert.equal(SIDEARM.carbine.kg, 2.4);
});

test('an older firearms.rig.json (its secondary\'s wound named "carbine") is read under the secondary\'s own id', () => {
  const R = rigFile('firearms').rigs.secondary;
  R.woundKind = 'carbine';
  try {
    loadGearRigs();
    assert.ok(GEAR_WOUNDS.secondary, 'the wound under its own id');
    assert.equal(GEAR_WOUNDS.carbine, undefined, 'not as the 5.56 carbine\'s');
  } finally {
    delete R.woundKind;
    loadGearRigs();
  }
  assert.ok(GEAR_WOUNDS.secondary && !GEAR_WOUNDS.carbine);
});

test('the pirate\'s flintlock (WP-REBASE\'s look) has its rig: a .54 ball at 250 m/s, one shot, a long reload, 1.2 kg loaded', () => {
  const R = rigFile('firearms').rigs.flintlock;
  assert.equal(R.object, 'kit/weapons/flintlock');
  assert.equal(R.gear, 'weapon');
  assert.deepEqual(BALLISTICS.flintlock, { v: 250, E: 437 });
  near(0.5 * 0.014 * 250 ** 2, 437.5, 'its energy');
  assert.ok(BALLISTICS.flintlock.v < 343, 'subsonic: no crack');
  assert.deepEqual(ROUNDS.flintlock, { v: 250, kg: 0.014, bc: 0.06, zero: 15 });
  assert.ok(WEAPONS.flintlock && WEAPONS.flintlock.bleed > WEAPONS.pistol.bleed, 'a wide wound');
  near(loadedKg(gearLoadout('flintlock')), 1.2, 'loaded');
  near(PRIMARY.flintlock.kg + PRIMARY.flintlock.mag.kg, 1.2, 'the loadout the same');
  assert.equal(PRIMARY.flintlock.mag.rounds, 1);
  assert.ok(gearLoadout('flintlock').reload >= 5, 'a muzzle-loader\'s long reload');
});
