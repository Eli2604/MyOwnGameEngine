import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/ship/frigateSim.js';
import { flightRange, sphereCd, GUN } from '../src/vehicles/ship/cannon.js';
import { worldHooks, breakEnergy } from '../src/vehicles/ship/frigateWorld.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT, MATERIALS } from '../src/sim/materials.js';

const D = Math.PI / 180;
const G = 'gun.port.7';
const match = (s, id = G, by = 'gunner') => ({ lit: true, by, at: s.vent(id) });
const run = (s, sec, env = {}) => {
  for (let k = 0; k < sec * 30; k++) s.step(1 / 30, env);
};

test('the drill must be done in order: no firing an unloaded gun, no loading a foul one, nothing through a shut port', () => {
  const s = new Frigate({});
  const g = s.guns[G];
  assert.equal(g.lid, 0, 'housed: the port shut');
  assert.match(s.fire(G, match(s)).reason, /not loaded/);
  assert.match(s.runOut(G).reason, /port is shut/);
  assert.match(s.sponge(G).reason, /run the gun in/);
  assert.ok(s.openPort(G, 1).ok && s.runIn(G, 1).ok);
  run(s, 2);
  assert.equal(g.lid, 1);
  assert.equal(g.x, g.def.recoil, 'run in: its recoil’s length in from the side');
  assert.match(s.loadShot(G).reason, /cartridge first/);
  assert.match(s.ram(G).reason, /nothing to ram/);
  assert.ok(s.sponge(G).ok && s.loadCartridge(G).ok);
  assert.match(s.loadCartridge(G).reason, /already/);
  assert.match(s.sponge(G).reason, /loaded/);
  assert.ok(s.loadWad(G).ok && s.loadShot(G).ok);
  assert.match(s.prime(G).reason, /not rammed/);
  assert.ok(s.ram(G).ok && s.prime(G).ok);
  assert.match(s.fire(G, match(s)).reason, /not run out/);
  assert.ok(s.runOut(G, 1).ok);
  run(s, 2);
  assert.equal(g.x, 0, 'run out');
  assert.match(s.fire(G, { lit: false, by: 'gunner', at: s.vent(G) }).reason, /no lit match/);
  assert.match(s.fire(G, { lit: true, at: s.vent(G) }).reason, /held by a crewman/);
  assert.match(s.fire(G, { lit: true, by: 'gunner', at: [0, 0, 0] }).reason, /from the touch-hole/);
  assert.ok(s.fire(G, match(s)).ok);
  run(s, 3);
  assert.equal(g.fired, 1);
  // fired: foul, empty, run in by its recoil, ready to sponge
  assert.ok(g.foul && !g.loaded.cartridge && !g.loaded.primed);
  assert.match(s.loadCartridge(G).reason, /sponge it first/);
  assert.ok(s.sponge(G).ok && s.loadCartridge(G).ok, 'sponged, it takes a cartridge again');
});

test('fired: the priming flashes at the vent, then the muzzle; the gun recoils within its breeching; the ball flies at 480 m/s, its drag shortening its range', () => {
  const s = new Frigate({});
  s.readyGun(G);
  assert.ok(s.fire(G, match(s)).ok);
  const g = s.guns[G];
  run(s, 0.05);
  assert.equal(g.fired, 0, 'the priming burning down');
  run(s, 0.2);
  assert.equal(g.fired, 1);
  const vent = s.fx.find((e) => e.kind === 'vent'), muzzle = s.fx.find((e) => e.kind === 'muzzle');
  assert.ok(vent && muzzle && muzzle.t > vent.t, 'the vent first, the muzzle after');
  // out of the port side (+z), level
  assert.ok(muzzle.dir[2] > 0.99 && muzzle.p[2] > 5.5, 'out through her port side');
  const ball = s.balls[0];
  const v = Math.hypot(...ball.v);
  assert.ok(v > 380 && v <= 480, `the ball ${v.toFixed(0)} m/s a few metres out`);
  run(s, 3);
  const lim = g.def.recoil + 0.2;
  assert.ok(g.maxRecoil > 0.9 * g.def.recoil && g.maxRecoil < lim, `recoiled ${g.maxRecoil.toFixed(2)} m (its breeching at ${g.def.recoil} m)`);
  assert.ok(Math.abs(g.x - g.def.recoil) < 0.05 && g.v === 0, 'brought up by the breeching, run in for loading');
  // the drag: a sphere's Cd past the speed of sound; the range well short of the vacuum's
  assert.ok(sphereCd(1.4) > 1.7 * sphereCd(0.3));
  const r0 = flightRange({ elevation: 0, y0: 2.3 });
  const r5 = flightRange({ elevation: 5 * D, y0: 2.3 });
  const v5 = flightRange({ elevation: 5 * D, y0: 2.3, drag: false });
  assert.ok(r0.range > 200 && r0.range < 400, `point blank: first graze at ${r0.range.toFixed(0)} m`);
  assert.ok(r5.range > 1200 && r5.range < 2000 && r5.range < 0.5 * v5.range, `at 5°: ${r5.range.toFixed(0)} m (in vacuo ${v5.range.toFixed(0)} m)`);
  assert.ok(r5.v < 0.45 * 480, `arriving at ${r5.v.toFixed(0)} m/s`);
});

test('a broadside rocks her; one gun barely heels her', () => {
  const one = new Frigate({});
  one.readyGun(G);
  one.fire(G, match(one));
  let r1 = 0;
  for (let k = 0; k < 30 * 8; k++) {
    one.step(1 / 30, {});
    r1 = Math.max(r1, Math.abs(one.body.roll));
  }
  const s = new Frigate({});
  const side = Object.values(s.guns).filter((g) => g.def.side === 'port' && g.def.deck === 'gun');
  assert.equal(side.length, 13);
  for (const g of side) {
    s.readyGun(g.id);
    assert.ok(s.fire(g.id, match(s, g.id, `crew.${g.id}`)).ok);
  }
  let r = 0;
  for (let k = 0; k < 30 * 8; k++) {
    s.step(1 / 30, {});
    r = Math.max(r, Math.abs(s.body.roll));
  }
  assert.ok(r1 < 0.15 * D, `one gun: ${(r1 / D).toFixed(3)}°`);
  assert.ok(r > 8 * r1 && r > 0.3 * D && r < 3 * D, `a broadside: ${(r / D).toFixed(2)}°`);
  assert.equal(s.balls.length + s.fx.filter((e) => e.kind === 'splash').length, 13);
});

test('a ball falling into the sea throws up a splash; fired low along the water it skips (ricochets) before it goes in', () => {
  const s = new Frigate({ level: 0 });
  s.readyGun(G);
  s.elevate(G, 4 * D);
  s.fire(G, match(s));
  const w = { time: 0 };
  const splashes = [];
  run(s, 10, { hooks: { splash: (e) => splashes.push(e) } });
  const sp = s.fx.find((e) => e.kind === 'splash');
  assert.ok(sp && Math.abs(sp.p[1]) < 1e-6 && sp.p[2] > 900 && sp.p[2] < 1800, `splash ${sp?.p[2].toFixed(0)} m off`);
  assert.ok(splashes.length === 1 && splashes[0].kind === 'splash');
  void w;
  const low = new Frigate({ level: 0 });
  low.readyGun(G);
  low.elevate(G, 0);
  low.fire(G, match(low));
  run(low, 10);
  const kinds = low.fx.filter((e) => e.kind === 'ricochet' || e.kind === 'splash').map((e) => e.kind);
  assert.ok(kinds[0] === 'ricochet' && kinds.length >= 2 && kinds.at(-1) === 'splash', `${kinds.join(', ')}`);
  const first = low.fx.find((e) => e.kind === 'ricochet');
  assert.ok(first.graze < 7 * D, `grazing at ${(first.graze / D).toFixed(1)}°`);
});

test('in the world: a splash in the sea, and round shot breaking through a brick wall (the voxels thrown on ahead of it)', () => {
  const sim = createSimulation({ world: { size: [40, 12, 60], h: 0.25, ground: 'none' }, weather: { windSpeed: 0 }, objects: [] });
  const w = sim.world;
  // a brick wall 0.5 m thick, 8 m high, across her line of fire 30 m off her port side
  let n0 = 0;
  for (let x = 8; x < 32; x += 0.25)
    for (let y = 0.125; y < 8; y += 0.25)
      for (let z = 40.125; z < 40.6; z += 0.25) {
        const i = w.voxelAt(x, y, z);
        w.setVoxel(i, MAT.brick);
        n0++;
      }
  const count = () => {
    let n = 0;
    for (let x = 8; x < 32; x += 0.25) for (let y = 0.125; y < 8; y += 0.25) for (let z = 40.125; z < 40.6; z += 0.25) if (w.mat[w.voxelAt(x, y, z)]) n++;
    return n;
  };
  assert.equal(count(), n0);
  const s = new Frigate({ x: 20, z: 10, level: 2 });
  const F = { ship: s, owner: -99 };
  const hooks = worldHooks(sim, F);
  s.readyGun(G);
  s.fire(G, match(s));
  run(s, 2, { hooks });
  const hit = s.fx.find((e) => e.kind === 'strike');
  assert.ok(hit && Math.abs(hit.p[2] - 40.1) < 0.3, `struck the wall at z ${hit?.p[2].toFixed(2)}`);
  const broken = n0 - count();
  assert.ok(broken >= 2 && broken <= 12, `${broken} bricks broken out`);
  assert.ok(w.debris.length >= 1, 'thrown on ahead');
  assert.ok(w.tankImpacts?.length, 'its dust where it struck');
  // brick takes ~1.1 MJ a metre: an 18-pounder at ~470 m/s (0.9 MJ) through 0.5 m of it
  assert.ok(breakEnergy(MATERIALS[MAT.brick]) > 8e5);
  // the splash: one fired into the sea beyond the wall's end
  const s2 = new Frigate({ x: 5, z: 10, level: 2, heading: Math.PI });
  const h2 = worldHooks(sim, { ship: s2, owner: -99 });
  const g2 = 'gun.starboard.7';
  s2.readyGun(g2);
  s2.elevate(g2, 2 * D);
  s2.fire(g2, match(s2, g2));
  run(s2, 6, { hooks: h2 });
  assert.ok(s2.fx.some((e) => e.kind === 'splash' || e.kind === 'ricochet'), 'into the sea');
  assert.ok(w.waveImpacts?.some((e) => e.kind === 'splash'), 'the sea spray throws up its splash');
  assert.ok(w.events.some((e) => e.type === 'splash'));
});
