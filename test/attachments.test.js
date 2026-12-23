import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachEffects, normalizeAttach, fits, shotLoudness, attachSummary, GL, DEFAULT_ATTACH } from '../src/ai/attachments.js';
import { fullKit, kitMass } from '../src/ai/loadout.js';
import { LOUDNESS, rangeFromDb } from '../src/ai/perception.js';
import { PlayerArms, glRange, glPitchFor } from '../src/player/arms.js';
import { newGun, fireGL, reloadGL, stepGun } from '../src/ai/weaponState.js';
import { World } from '../src/sim/world.js';
import { Simulation } from '../src/sim/simulation.js';
import { MAT } from '../src/sim/materials.js';
import { defaultWeather } from '../src/sim/weather.js';
import { shoot } from '../src/sim/wounds.js';
import { dropAt, holdAt, chordDir, flyRound, ROUNDS } from '../src/sim/bulletFlight.js';
import { weatherWind as windVec } from '../src/sim/wind.js';

test('attachments change the sound (and how far it is heard), the recoil, the weight and the zoom', () => {
  const bare = attachEffects('rifle', { optic: 'none' });
  const sup = attachEffects('rifle', { muzzle: 'suppressor' });
  // the report: ~27 dB down, heard over a fraction of the range
  const loud = shotLoudness(LOUDNESS.rifle, 'rifle', { muzzle: 'suppressor' });
  assert.ok(loud < LOUDNESS.rifle - 20);
  assert.ok(rangeFromDb(loud) < rangeFromDb(LOUDNESS.rifle) * 0.7, `heard to ${rangeFromDb(loud).toFixed(0)} m, not ${rangeFromDb(LOUDNESS.rifle).toFixed(0)} m`);
  assert.ok(sup.suppressed && sup.flashK < 0.5 && sup.velK < 1 && sup.velK > 0.95 && sup.length > 0.1);
  // the foregrip takes off muzzle rise; the player's kick follows it
  assert.ok(attachEffects('rifle', { under: 'foregrip' }).recoilK < 1);
  const kick = (attach) => {
    const a = new PlayerArms({ primary: 'rifle', attach }, {});
    const ev = a.step(0.016, 0, { trigger: true, canFire: true }, () => 0.5);
    return ev.find((e) => e.type === 'shot').kick;
  };
  assert.ok(kick({ under: 'foregrip' }) < kick({}) * 0.9);
  // the weight: in the loadout and on the weapon
  const K0 = fullKit('rifleman', { attach: { optic: 'none' } }), K1 = fullKit('rifleman', { attach: { optic: 'scope', muzzle: 'suppressor', under: 'gl', glRounds: 6 } });
  assert.ok(Math.abs(kitMass(K1).total - kitMass(K0).total - (0.75 + 0.55 + 1.4 + 6 * GL.roundKg)) < 0.02);
  assert.ok(kitMass(K1).items.some(([l]) => /grenade launcher/.test(l)));
  // the zoom: iron sights 1×, a red dot 1.5×, the scope its levels (stepped through while aiming)
  assert.deepEqual(bare.zoom, [1]);
  assert.deepEqual(attachEffects('rifle', { optic: 'reddot' }).zoom, [1.5]);
  const arms = new PlayerArms({ primary: 'marksman' });
  assert.equal(arms.fx.overlay, 'scope', 'the marksman rifle comes with its scope');
  assert.equal(arms.zoomNow(), 4);
  assert.equal(arms.zoomStep(1), 8);
  assert.equal(arms.zoomStep(1), 12);
  assert.equal(arms.zoomStep(1), 12);
  // what fits: no launcher on the marksman rifle or a pistol, no scope on a pistol, no suppressor on the shotgun
  assert.ok(fits('rifle', 'under', 'gl') && !fits('marksman', 'under', 'gl') && !fits('pistol', 'optic', 'scope') && !fits('shotgun', 'muzzle', 'suppressor'));
  assert.equal(normalizeAttach('pistol', { optic: 'scope', muzzle: 'suppressor' }).optic, 'none');
  assert.equal(normalizeAttach('pistol', { optic: 'scope', muzzle: 'suppressor' }).muzzle, 'suppressor');
  assert.deepEqual(normalizeAttach('marksman', undefined).optic, DEFAULT_ATTACH.marksman.optic);
  assert.match(attachSummary('rifle', { muzzle: 'suppressor', optic: 'scope' }), /Suppressor.*report -27 dB/);
  // a kit keeps them (saved with the agent); a primary they do not fit drops them
  assert.equal(fullKit('rifleman', { primary: 'shotgun', attach: { muzzle: 'suppressor' } }).attach.muzzle, 'none');
  assert.equal(fullKit('rifleman', { primary: 'flamer' }).attach, undefined);
});

/** An open field, 200 m: the shot's events. */
function field(len = 20) {
  const w = new World({ size: [len, 8, 12], h: 0.5, ambient: 15 });
  for (let z = 0; z < w.nz; z++) for (let x = 0; x < w.nx; x++) w.setVoxel(w.idx(x, 0, z), MAT.soil, { anchored: true });
  w.rebuildLists();
  return new Simulation(w, defaultWeather());
}
test('a suppressed shot is quieter for the AI that hears it, and its report says so', () => {
  const sim = field();
  const w = sim.world;
  shoot(sim, [5, 1.5, 5], [1, 0, 0], {});
  shoot(sim, [5, 1.5, 6], [1, 0, 0], { suppressed: true, dB: -27, velK: 0.98 });
  const shots = w.events.filter((e) => e.type === 'shot');
  assert.equal(shots.length, 2);
  assert.ok(!shots[0].suppressed && shots[1].suppressed);
  assert.ok(shots[1].speed < shots[0].speed);
  const heard = (w.noises ?? []).filter((s) => s.kind === 'gunshot');
  assert.equal(heard.length, 2);
  assert.ok(heard[1].dB < heard[0].dB - 20 && heard[1].loud < heard[0].loud * 0.7, 'the AI hears it over a shorter range (ai/perception.js)');
});

test('the under-barrel launcher arcs: its own round and reload, the leaf sight\'s pitch for a range', () => {
  const g = newGun('rifle', { attach: { under: 'gl', glRounds: 3 } });
  assert.ok(g.gl && g.gl.loaded && g.gl.rounds === 2);
  assert.ok(fireGL(g).ok);
  assert.equal(fireGL(g).ok, false, 'one round a load');
  const T = reloadGL(g, 0);
  assert.ok(T > 1.5);
  stepGun(g, T * 0.5);
  assert.equal(fireGL(g).why, 'reloading');
  stepGun(g, T + 0.01);
  assert.ok(g.gl.loaded && g.gl.rounds === 1);
  // the arc: 150 m wants ~7.5° up; the round flies over the line and comes down there
  const pitch = glPitchFor(150);
  assert.ok(pitch > 0.1 && pitch < 0.16, `${(pitch * 57.3).toFixed(1)}°`);
  assert.ok(Math.abs(glRange(pitch) - 150) < 0.5);
  assert.equal(glPitchFor(800), null, 'out of reach');
  // flown as a projectile of the world (sim/explosions.js: a rocket with no motor): it rises, falls, lands near the range
  const sim = field(170);
  const w = sim.world;
  w.projectiles.push({ type: 'rocket', gl: true, burn: 0, p: [1, 1.5, 5], v: [GL.v * Math.cos(glPitchFor(150)), GL.v * Math.sin(glPitchFor(150)), 0], resting: false, energy: 1 });
  let apex = 0, landed = null;
  const g0 = w.projectiles[0];
  for (let i = 0; i < 300 && !landed; i++) {
    sim.advance(0.02, 1);
    apex = Math.max(apex, g0.p[1]);
    if (!w.projectiles.includes(g0)) landed = g0.hitPos ?? g0.p;
  }
  assert.ok(landed, 'it came down');
  assert.ok(apex > 1.5 + 3.5, `an arc (apex ${apex.toFixed(1)} m)`);
  assert.ok(Math.abs(landed[0] - 1 - 150) < 10, `landed at ${(landed[0] - 1).toFixed(1)} m`);
});

test('a long shot drops and drifts as the ballistics say; the hitscan is bent to match', () => {
  const D = dropAt('marksman', 500);
  assert.ok(D.drop > 1.8 && D.drop < 2.9, `drop at 500 m ${D.drop.toFixed(2)} m`);
  assert.ok(D.v > 450 && D.v < 650, `speed at 500 m ${D.v.toFixed(0)} m/s`);
  assert.ok(Math.abs(holdAt('marksman', ROUNDS.marksman.zero)) < 0.01, 'on at the zero');
  assert.ok(holdAt('marksman', 400) < -0.8, 'low at 400 m');
  const W = dropAt('marksman', 300, { cross: 5 });
  assert.ok(W.drift > 0.1 && W.drift < 0.6, `5 m/s of crosswind at 300 m: ${W.drift.toFixed(2)} m`);
  const c = chordDir('marksman', [0, 0, -1], 400, { wind: [5, 0, 0] });
  assert.ok(c[1] < 0 && c[0] > 0, 'aimed level the round goes low, and downwind');
  assert.deepEqual(windVec({ windSpeed: 4, windDir: 90 }).map((v) => Math.round(v * 1000) / 1000), [0, 0, 4]);
  const F = flyRound('rifle', [0, 1, 0], [1, 0, 0], { range: 100 });
  assert.ok(F.pts.length > 5 && F.pts.at(-1)[0] >= 100);
});

test('the Rig: what is fitted is drawn on the weapon, and the sniper gear wants the marksman branch', async () => {
  const { attachGroup } = await import('../src/operator/attachMeshes.js');
  const { attachWhyNot } = await import('../src/rig/attachPanel.js');
  const bare = attachGroup({}, 'rifle');
  const full = attachGroup({ optic: 'scope', muzzle: 'suppressor', under: 'gl', bipod: true, light: true, laser: true }, 'rifle');
  assert.equal(bare.children.length, 0);
  assert.ok(full.children.length >= 12, `${full.children.length} parts`);
  const reach = (g) => {
    let m = 0;
    g.traverse((o) => {
      if (!o.geometry) return;
      o.geometry.computeBoundingSphere();
      m = Math.max(m, o.geometry.boundingSphere.center.length() + o.geometry.boundingSphere.radius);
    });
    return m;
  };
  assert.ok(reach(attachGroup({ muzzle: 'suppressor' }, 'rifle')) > 1.1, 'the can out past the muzzle');
  const rifleman = { skills: ['firearms'] }, sniper = { skills: ['firearms', 'sniperRifle', 'sniperScope', 'bipod'] };
  assert.match(attachWhyNot(rifleman, 'marksman', 'optic', 'scope'), /Not trained/);
  assert.equal(attachWhyNot(sniper, 'marksman', 'optic', 'scope'), '');
  assert.match(attachWhyNot(rifleman, 'rifle', 'bipod', true), /Not trained/);
  assert.equal(attachWhyNot({}, 'rifle', 'bipod', true), '', 'no tree: anything');
  assert.match(attachWhyNot(sniper, 'marksman', 'under', 'gl'), /Does not fit/);
});
