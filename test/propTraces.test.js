import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openScenario } from './scenes.js';
import { defaultParams } from '../src/models/index.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { marksOf, marksStats, rutAt } from '../src/sim/groundMarks.js';
import { propGround, PROP_RIGS, propMass, stepGroundProps, useGroundProp, groundLoadOf } from '../src/sim/groundProps.js';
import { groundPropsDrawing } from '../src/render/groundProps.js';

// FEAT-246 (WP-PROPTRACE): the world's own carts, balls and crates move over the ground and leave their traces, through
// the props of sim/groundProps.js (FEAT-258) and the contact image: a village cart hitched to a horse (models/villageProp.js
// moves 'hitched'), a scene's crate a man pushes (library/models/crate.json moves 'pushed', scaled from its rig's), a football;
// shown in the pet yard (?scenario=petYard), its mud patch.

const withDefaults = (objects) => objects.map((o) => ({ ...o, params: { ...defaultParams(o.type), ...o.params } }));
function yard(objects, { size = [40, 4, 24], material = 'mud', moist = 0.6 } = {}) {
  const sim = createSimulation({ world: { size, h: 0.2, ground: material }, weather: { ambient: 15, windSpeed: 0 }, objects: withDefaults(objects), noFire: true });
  const w = sim.world;
  for (let i = 0; i < w.N; i++) if (w.mat[i]) w.moist[i] = moist;
  return { sim, w };
}
const steps = (sim, T, each = null) => {
  const dt = 1 / 30;
  for (let t = 0; t < T; t += dt) {
    sim.world.time = (sim.world.time ?? 0) + dt;
    each?.(t, dt);
    stepGroundProps(sim, dt);
  }
};

test('a scene\'s crate that moves: a prop of its size (its base, its side, its own mass by its volume), no voxels; pushed on mud, its drag mark', () => {
  const { sim, w } = yard([{ type: 'crate', x: 10, z: 8, params: { size: 0.8, moves: 'pushed', cargo: 100 } }]);
  assert.equal(w.groundProps?.length, 1, 'one prop');
  const crate = w.groundProps[0];
  const P = propGround(PROP_RIGS.crate);
  const s = 0.8 / P.parts[0].W;
  assert.equal(crate.kind, 'crate');
  assert.ok(Math.abs(crate.scale - s) < 1e-9, 'scaled from its rig\'s base to its size');
  assert.ok(Math.abs(crate.parts[0].W - 0.8) < 1e-9 && Math.abs(crate.parts[0].L - 0.8) < 1e-9, 'its base its size');
  assert.ok(Math.abs(propMass(crate) - (P.mass * s ** 3 + 100)) < 1e-9, 'its own mass by its volume, its cargo the scene\'s');
  // (no voxels of wood where it stands: it is the prop)
  let wood = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i] && w.matName?.[w.mat[i]] === 'wood') wood++;
  assert.equal(wood, 0, 'no voxels');
  // a man walking into it along +x
  const man = { p: [9, 0.2, 8] };
  w.enemies.push(man);
  steps(sim, 3, (t, dt) => (man.p = [man.p[0] + 0.8 * dt, 0.2, 8]));
  assert.ok(crate.p[0] > 11.4, `pushed to ${crate.p[0].toFixed(2)} m`);
  // (it stays ahead of him by its half side and his reach: the half its size's)
  assert.ok(crate.p[0] - man.p[0] > 0.4 * 1 + 0.3, 'kept ahead of him by its larger half');
  assert.ok(groundLoadOf(man, w.time).traction > 0, 'its friction through his boots');
  assert.ok(rutAt(w, crate.p[0] - 0.8, crate.p[2]) > 0 && marksStats(w).cells > 50, 'its drag mark');
  // drawn from its object at its scale
  const d = groundPropsDrawing({ owner: crate.owner }, w);
  d.update();
  assert.ok(Math.abs(d.group.children[0].scale.x - s) < 1e-9, 'drawn at its size');
  d.dispose();
  // a crate that does not move keeps its voxels and is no prop
  const { w: w2 } = yard([{ type: 'crate', x: 10, z: 8, params: { size: 0.8 } }]);
  assert.ok(!w2.groundProps?.length, 'a still crate is voxels');
});

test("a village cart hitched: a horse walks it round; its ruts in the mud, the horse's hoof prints, its shafts' weight on the horse", () => {
  const { sim, w } = yard([{ type: 'villageProp', x: 20, z: 12, params: { kind: 'cart', moves: 'hitched', round: 10 } }]);
  const cart = w.groundProps?.[0];
  assert.ok(cart && cart.kind === 'cart' && cart.object === 'props/village/cart', "the village cart's own object as the prop");
  const horse = w.animals.find((a) => a.hitch === cart.hitch);
  assert.ok(horse?.species === 'horse' && horse.drive?.route.length === 16, 'its horse in its shafts, on its round');
  const at0 = cart.p.slice();
  let loads = 0;
  for (let k = 0; k < 30 * 10; k++) {
    sim.step(sim.dt);
    if (groundLoadOf(horse, w.time).load > 0) loads++;
  }
  assert.ok(Math.hypot(cart.p[0] - at0[0], cart.p[2] - at0[2]) > 3, 'it went');
  const wl = cart.parts[0];
  assert.ok(rutAt(w, wl.x, wl.z) > 0.005, `a rut under its wheel ${(rutAt(w, wl.x, wl.z) * 100).toFixed(1)} cm`);
  assert.ok((marksOf(w).stampsBy?.horse ?? 0) > 5, "the horse's hoof prints");
  assert.ok(loads > 100, "its shafts' weight on the horse");
  // not hitched: the village cart stays voxels
  const { w: w2 } = yard([{ type: 'villageProp', x: 20, z: 12, params: { kind: 'cart' } }]);
  assert.ok(!w2.groundProps?.length, 'a still cart is no prop');
});

test("the pet yard (?scenario=petYard): its cart round the mud, a football and a crate to push; the cart's ruts and the ball kicked into the mud", () => {
  const sc = openScenario('petYard');
  for (const o of sc.objects) o.params = { ...defaultParams(o.type), ...o.params };
  const sim = createSimulation(sc);
  const w = sim.world;
  const kinds = (w.groundProps ?? []).map((g) => g.kind).sort();
  assert.deepEqual(kinds, ['ball', 'cart', 'crate'], 'its three props that move');
  const cart = w.groundProps.find((g) => g.kind === 'cart'), ball = w.groundProps.find((g) => g.kind === 'ball');
  assert.ok(w.animals.some((a) => a.hitch === cart.hitch && a.species === 'horse'), "the cart's horse");
  // its two still crates (the cats sleep on them) are voxels yet
  assert.equal(sc.objects.filter((o) => o.type === 'crate' && o.params.moves !== 'pushed').length, 2);
  const stamps0 = cart.stats.stamps;
  for (let t = 0; t < 25; t += sim.dt) sim.step(sim.dt);
  assert.ok(cart.stats.stamps - stamps0 > 100, `the cart pressed the ground ${cart.stats.stamps - stamps0} times`);
  const muddy = (marksOf(w).stampsBy?.cart ?? 0) > 0 || marksStats(w).cells > 30;
  assert.ok(muddy, `its ruts: ${JSON.stringify(marksStats(w).stampsBy)}`);
  // you at the ball, E: kicked toward the mud patch (west), it rolls and its trail is drawn
  const x0 = ball.p[0];
  sim.ai.player = { p: [ball.p[0] + 0.4, ball.p[1], ball.p[2]] };
  assert.match(useGroundProp(w, sim.ai.player.p, -Math.PI / 2), /kick/);
  const st0 = ball.stats.stamps;
  for (let t = 0; t < 2; t += sim.dt) sim.step(sim.dt);
  assert.ok(x0 - ball.p[0] > 2, `kicked ${(x0 - ball.p[0]).toFixed(1)} m west`);
  assert.ok(ball.stats.stamps > st0, 'its trail drawn');
});
