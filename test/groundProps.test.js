import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { marksOf, marksStats, rutAt, markAt, stampMark, stripPart, stripDepth, IMAGE_STRIPS } from '../src/sim/groundMarks.js';
import { GC } from '../src/sim/contactImage.js';
import { propGround, PROP_RIGS, addGroundProp, stepGroundProps, useGroundProp, groundLoadOf, playerGroundLoad, propNear } from '../src/sim/groundProps.js';
import { rigOf } from '../src/rig/rigFiles.js';
import { tuningTable, checkTuning } from '../src/rig/rigTuning.js';
import { readPublicJson } from '../src/files/publicFiles.js';
import { groundPropsDrawing } from '../src/render/groundProps.js';

// FEAT-258 (WP-TRACE2): (1) a vehicle's tyres and tracks drawn into the contact image as every foot and hoof is, their
// ruts and sinkage kept; (2) carts, balls and crates as real things in the world, each a library object with its rig
// file, leaving their traces.

function ground(material, { moist, size = [40, 4, 16], weather = {}, objects = [] } = {}) {
  const sim = createSimulation({ world: { size, h: 0.2, ground: material }, weather: { ambient: 15, windSpeed: 0, ...weather }, objects, noFire: true });
  const w = sim.world;
  if (moist != null) for (let i = 0; i < w.N; i++) if (w.mat[i]) w.moist[i] = moist;
  return { sim, w };
}
const snowy = (o = {}) => {
  const g = ground('soil', { weather: { ambient: -6, snowCover: 0.25, sunshine: 0 }, ...o });
  g.w.snow.rho.fill(100);
  return g;
};
const steps = (sim, T, each = null) => {
  const dt = 1 / 30;
  for (let t = 0; t < T; t += dt) {
    sim.world.time = (sim.world.time ?? 0) + dt;
    each?.(t, dt);
    stepGroundProps(sim, dt);
  }
};

/* ------------------------------------------------------------------ (1) tyres and tracks on the contact image */

test('a tyre\'s run is a part of the contact image: its pressure the file\'s, rolling; its rut\'s numbers kept with it', () => {
  assert.deepEqual(IMAGE_STRIPS, ['tyre', 'skid', 'track']);
  const c = stripPart('tyre', { ax: 1, az: 1, bx: 1.4, bz: 1, r: 0.1, press: 0.03, add: 0.004, tread: 'road' }, { y: 0, kind: 'mud' });
  assert.equal(c.shape, 'capsule');
  assert.equal(c.pressure, GC.strips.tyre.pressure, 'a tyre\'s patch pressure from contact.json');
  assert.ok(c.rolling && c.slip === 0, 'a tyre rolls');
  assert.equal(c.strip.press, 0.03);
  assert.deepEqual([c.strip.fx, c.strip.fz], [1, 0], 'along its run');
  const s = stripPart('skid', { ax: 1, az: 1, bx: 1.4, bz: 1, r: 0.1 }, { y: 0 });
  assert.ok(!s.rolling && s.slip > GC.image.planted, 'a skid slides');
  assert.ok(GC.strips.track.pressure < GC.strips.tyre.pressure, 'a track bears lighter than a tyre');
  // the rut's section: flat in its middle, its shoulders rounded, nothing outside
  const S = { ...c.strip, tread: null };
  assert.ok(Math.abs(stripDepth(S, 1.2, 1, 0).nd - 0.03 - 0.004) < 1e-9, 'pressed to its sinkage, deeper by a pass');
  assert.ok(stripDepth(S, 1.2, 1.09, 0).e < 1 && stripDepth(S, 1.2, 1.09, 0).e > 0, 'a rounded shoulder');
  assert.equal(stripDepth(S, 1.2, 1.2, 0), null, 'outside it');
  assert.ok(stripDepth(S, 1.2, 1, 0.05).nd > 0.05, 'never shallower than it was');
});

test('a tyre on mud through the image: the rut as deep as the vehicle sinks, its berms, its tread; counted as a tyre', () => {
  const { w } = ground('mud', { moist: 0.6 });
  for (let x = 4; x < 12; x += 0.3) stampMark(w, { kind: 'tyre', by: 'car', ax: x, az: 8, bx: x + 0.3, bz: 8, r: 0.1, y: 0.2, press: 0.04, add: 0.004, tread: 'allTerrain', loose: 0.5 });
  const mid = rutAt(w, 8, 8), side = markAt(w, 8, 8.13), far = rutAt(w, 8, 9);
  assert.ok(mid > 0.03 && mid < 0.06, `the rut ${(mid * 100).toFixed(1)} cm (its sinkage 4 cm)`);
  assert.ok(side && side.berm > 0, 'the soil heaped beside it');
  assert.ok(far < 0.002, 'nothing a metre off');
  assert.equal(marksOf(w).stamps.tyre, Math.ceil((12 - 4) / 0.3), 'every frame of it counted');
  assert.ok(marksStats(w).cells > 100, 'the field pressed');
  // (the tread: the rut's floor not flat along it)
  const along = [];
  for (let x = 6; x < 7; x += 0.05) along.push(rutAt(w, x, 8));
  assert.ok(Math.max(...along) - Math.min(...along) > 1e-4, 'its tread in the rut');
});

test('a tyre in snow through the image: packed under it to its sinkage, dug by its spin; on a wet road a dark line; on ice nothing', () => {
  const { w } = snowy();
  const F = w.snow;
  const d0 = F.depthAt(8, 8);
  const r = stampMark(w, { kind: 'tyre', by: 'car', ax: 6, az: 8, bx: 10, bz: 8, r: 0.1, y: 0.4, sink: 0.08 });
  assert.equal(r.surface, 'snow');
  const d1 = F.depthAt(8, 8);
  assert.ok(d1 < d0 - 0.05 && d1 >= d0 - 0.081, `packed ${(d0 * 100).toFixed(0)} → ${(d1 * 100).toFixed(1)} cm, no more than it sinks`);
  assert.ok(F.depthAt(8, 9) > d0 - 0.001, 'beside it untouched');
  const dug = stampMark(w, { kind: 'tyre', by: 'car', ax: 6, az: 10, bx: 10, bz: 10, r: 0.1, y: 0.4, sink: 0.02, dig: 0.03 });
  assert.ok(dug.thrown > 0, 'a spinning wheel throws snow');
  const { w: wet } = ground('concrete', { weather: { rain: 8 } });
  marksOf(wet).rainWet = 0.8;
  const m = stampMark(wet, { kind: 'tyre', by: 'car', ax: 6, az: 8, bx: 7, bz: 8, r: 0.1, y: 0.2 });
  assert.ok(m && markAt(wet, 6.5, 8)?.crush > 0, 'a wet road takes its line');
  const { w: dry } = ground('concrete');
  assert.equal(stampMark(dry, { kind: 'tyre', by: 'car', ax: 6, az: 8, bx: 7, bz: 8, r: 0.1, y: 0.2 }), null, 'dry tarmac: nothing');
});

test('a track turning on the spot: its berm heaped more to the outside of its sweep', () => {
  const { w } = ground('soil', { moist: 0.4 });
  stampMark(w, { kind: 'track', by: 'tank', ax: 6, az: 8, bx: 10, bz: 8, r: 0.32, y: 0.2, press: 0.05, loose: 0.7, bermW: 0.35, side: 1, sideK: 0.9 });
  const left = markAt(w, 8, 8 + 0.32 + 0.12)?.berm ?? 0, right = markAt(w, 8, 8 - 0.32 - 0.12)?.berm ?? 0;
  assert.ok(rutAt(w, 8, 8) > 0.04, 'pressed');
  assert.ok(left > right * 1.5, `the outside ${(left * 1000).toFixed(1)} mm, the inside ${(right * 1000).toFixed(1)} mm`);
});

test('cost: a car\'s wheel a frame through the image, a tank\'s track a frame', () => {
  const { w } = ground('mud', { moist: 0.6 });
  const n = 400;
  let t0 = process.hrtime.bigint();
  for (let k = 0; k < n; k++) stampMark(w, { kind: 'tyre', by: 'car', ax: 4 + k * 0.05, az: 8, bx: 4.05 + k * 0.05, bz: 8, r: 0.1, y: 0.2, press: 0.03, tread: 'road' });
  const tyre = Number(process.hrtime.bigint() - t0) / 1000 / n;
  t0 = process.hrtime.bigint();
  for (let k = 0; k < 100; k++) stampMark(w, { kind: 'track', by: 'tank', ax: 4 + k * 0.1, az: 6, bx: 8.6 + k * 0.1, bz: 6, r: 0.32, y: 0.2, press: 0.05, bermW: 0.35, tread: 'grouser' });
  const track = Number(process.hrtime.bigint() - t0) / 1000 / 100;
  console.log(`a tyre's frame ${tyre.toFixed(1)} µs, a track's ${track.toFixed(0)} µs`);
  assert.ok(tyre < 300 && track < 3000, `${tyre.toFixed(0)} µs, ${track.toFixed(0)} µs`);
});

/* ------------------------------------------------------------------ (2) carts, balls and crates in the world */

test('each is a library object with its rig file: its object, mass, parts on the ground and numbers', async () => {
  for (const [kind, ref] of Object.entries(PROP_RIGS)) {
    const [file, id] = ref.split('#');
    const R = rigOf(file, id);
    const E = await readPublicJson(`library/objects/${R.object}/entry.json`);
    assert.ok(E?.id === R.object, `${kind}: its 📦 object ${R.object}`);
    const P = propGround(ref);
    assert.ok(P.mass > 0 && P.parts.length >= 1, `${kind}: its mass and parts on the ground`);
    assert.deepEqual(checkTuning(tuningTable(R)), [], `${kind}: its tuning checks clean`);
  }
  assert.equal(propGround(PROP_RIGS.cart).parts.filter((c) => c.roller).length, 2, 'the cart\'s two wheels roll');
  assert.ok(propGround(PROP_RIGS.crate).parts[0].mu > 0, 'the crate slides');
});

test('a cart hitched to a horse in the world: the horse walks its round and pulls it; its ruts; its load in the horse\'s hooves', () => {
  const { sim, w } = ground('mud', { moist: 0.6, size: [40, 4, 24], objects: [{ type: 'groundProp', x: 20, z: 12, params: { what: 'cart', round: 12 } }] });
  const cart = w.groundProps[0];
  const horse = w.animals.find((a) => a.hitch === cart.hitch);
  assert.ok(cart && horse && horse.species === 'horse' && horse.drive?.route.length === 16, 'its horse in its shafts, on its round');
  const T = propGround(cart.ref).T;
  const at0 = cart.p.slice();
  let maxGap = 0, loads = 0;
  for (let k = 0; k < 30 * 12; k++) {
    sim.step(sim.dt);
    // (the shafts' ends on the horse: the cart never further from it than its shafts)
    const hx = horse.p[0] + Math.sin(horse.yaw) * T.hitchHorse, hz = horse.p[2] + Math.cos(horse.yaw) * T.hitchHorse;
    const ax = cart.p[0] + Math.sin(cart.yaw) * T.axle, az = cart.p[2] + Math.cos(cart.yaw) * T.axle;
    maxGap = Math.max(maxGap, Math.abs(Math.hypot(hx - ax, hz - az) - (T.hitchCart - T.axle)));
    if (groundLoadOf(horse, w.time).load > 0) loads++;
  }
  assert.ok(Math.hypot(cart.p[0] - at0[0], cart.p[2] - at0[2]) > 3, 'it went');
  assert.ok(maxGap < 0.05, `its axle behind the hitch (off by ${(maxGap * 100).toFixed(1)} cm at most)`);
  assert.ok(loads > 100, 'its shafts\' weight on the horse');
  const L = groundLoadOf(horse, w.time);
  assert.ok(L.traction > 0, 'its rolling resistance pulled through the hooves');
  // its wheels' ruts where it went (the left wheel now)
  const wl = cart.parts[0];
  assert.ok(rutAt(w, wl.x, wl.z) > 0.005, `a rut under its wheel ${(rutAt(w, wl.x, wl.z) * 100).toFixed(1)} cm`);
  assert.ok(cart.stats.stamps > 100, `${cart.stats.stamps} steps drawn into the image`);
  assert.ok((marksOf(w).stampsBy?.horse ?? 0) > 5, 'the horse\'s hoof prints');
});

test('a ball: dribbled by a man walking into it, kicked by you (E), its trail in fresh snow', () => {
  const { sim, w } = snowy();
  const ball = addGroundProp(w, { kind: 'ball', p: [8, 0.2, 8] });
  const F = w.snow;
  const d0 = F.depthAt(14, 8);
  // you walk into it along +x at 1.5 m/s
  const me = { p: [6, 0.2, 8] };
  sim.ai.player = me;
  steps(sim, 4, (t, dt) => {
    me.p = [me.p[0] + 1.5 * dt, 0.2, 8];
    sim.ai.player = { p: me.p.slice() };
  });
  assert.ok(ball.stats.dribbles >= 2, `dribbled ${ball.stats.dribbles} times`);
  assert.ok(ball.p[0] > me.p[0], `ahead of you (${ball.p[0].toFixed(1)} m, you ${me.p[0].toFixed(1)} m)`);
  const track = F.depthAt(ball.p[0] - 0.6, 8);
  assert.ok(track < d0 && track > d0 * 0.6, `its trail ${(track * 100).toFixed(1)} of ${(d0 * 100).toFixed(1)} cm`);
  // E at your feet: kicked the way you look
  me.p = [ball.p[0] - 0.4, 0.2, 8];
  sim.ai.player = { p: me.p.slice() };
  const x0 = ball.p[0];
  assert.match(useGroundProp(w, me.p, Math.PI / 2), /kick/);
  steps(sim, 1);
  assert.ok(ball.p[0] - x0 > 3, `kicked ${(ball.p[0] - x0).toFixed(1)} m`);
  assert.equal(propNear(w, [100, 0, 100], 'ball'), null);
});

test('a crate on mud: pushed by a man walking into it (his boots bear its friction), dragged by you (E), too heavy to move', () => {
  const { sim, w } = ground('mud', { moist: 0.6 });
  const crate = addGroundProp(w, { kind: 'crate', p: [10, 0.2, 8] });
  const man = { p: [9, 0.2, 8] };
  w.enemies.push(man);
  steps(sim, 3, (t, dt) => (man.p = [man.p[0] + 0.8 * dt, 0.2, 8]));
  assert.ok(crate.p[0] > 11.5, `pushed to ${crate.p[0].toFixed(2)} m`);
  assert.ok(crate.stats.pushed > 30, 'pushed');
  assert.ok(groundLoadOf(man, w.time).traction > 0, 'its friction through his feet');
  assert.ok(rutAt(w, crate.p[0] - 0.6, 8) > 0 && marksStats(w).cells > 50, `its drag mark (${marksStats(w).cells} cells)`);
  w.enemies.length = 0;
  // you take hold (E) and walk off along −z: it follows behind you
  const me = { p: [crate.p[0], 0.2, 7.2] };
  sim.ai.player = { p: me.p.slice() };
  assert.match(useGroundProp(w, me.p, Math.PI), /take hold/);
  assert.equal(crate.heldBy, 'player');
  steps(sim, 3, (t, dt) => {
    me.p = [me.p[0], 0.2, me.p[2] - 1 * dt];
    sim.ai.player = { p: me.p.slice() };
  });
  assert.ok(crate.p[2] < 6, `dragged to z ${crate.p[2].toFixed(2)}`);
  assert.ok(crate.stats.dragged > 30 && playerGroundLoad(w).traction > 0, 'dragged, its friction through your boots');
  assert.match(useGroundProp(w, me.p, 0), /let go/);
  // a crate loaded past a man's strength does not move
  const heavy = addGroundProp(w, { kind: 'crate', p: [20, 0.2, 8], cargo: 400 });
  const m2 = { p: [19, 0.2, 8] };
  w.enemies.push(m2);
  steps(sim, 1, (t, dt) => (m2.p = [m2.p[0] + 0.8 * dt, 0.2, 8]));
  assert.ok(Math.abs(heavy.p[0] - 20) < 1e-6 && heavy.tooHeavy, 'too heavy to push');
});

test('drawn from their 📦 objects where the sim has them: the cart turned along its shafts, its wheels turning, the ball rolled', () => {
  const w = { groundProps: [] };
  const cart = addGroundProp(w, { kind: 'cart', p: [5, 0, 5], owner: 3 });
  const ball = addGroundProp(w, { kind: 'ball', p: [6, 0, 5], owner: 3 });
  addGroundProp(w, { kind: 'crate', p: [7, 0, 5], owner: 3 });
  addGroundProp(w, { kind: 'crate', p: [9, 0, 5], owner: 4 });
  const d = groundPropsDrawing({ owner: 3 }, w);
  d.update();
  assert.equal(d.group.children.length, 3, 'the object\'s own three');
  assert.ok(d.group.children.every((c) => c.visible), 'their files read');
  let wheels = null;
  d.group.children[0].traverse((o) => o.name === 'wheels' && (wheels = o));
  assert.ok(wheels, 'the cart\'s wheels on their pivot (its rig file\'s draw.joints)');
  cart.p[2] += 0.5;
  ball.p[0] += 0.3;
  d.update();
  assert.ok(Math.abs(d.group.children[0].rotation.y - (-Math.PI / 2)) < 1e-6, 'its object turned to face along its shafts (model.yaw)');
  assert.ok(Math.abs(wheels.rotation.z + 0.5 / propGround(PROP_RIGS.cart).T.wheelR) < 1e-6, 'its wheels turned by the way it went');
  assert.ok(Math.abs(d.group.children[1].children[0].quaternion.w) < 0.99, 'the ball rolled');
  d.dispose();
});
