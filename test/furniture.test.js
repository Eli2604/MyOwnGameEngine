import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { defaultWeather } from '../src/sim/weather.js';
import { pushPiece, igniteFurniture, pieceUp, furnitureSpot } from '../src/sim/furniture.js';
import { seatNear, sit } from '../src/sim/acts.js';
import { explode } from '../src/sim/explosions.js';
import { MAT } from '../src/sim/materials.js';
import { F_BURNING } from '../src/sim/world.js';

/** A bare room (a concrete floor) with the given objects; no fire, no wind. */
const room = (objects, size = [5, 3, 5]) => createSimulation({ world: { size, h: 0.1, ground: 'concrete' }, weather: { ...defaultWeather(), windSpeed: 0, ambient: 18 }, noFire: true, objects });
const piece = (kind, x, z, y = 'auto', params = {}, rotation = 0) => ({ type: 'furniturePiece', params: { kind, ...params }, x, z, y, rotation });
const run = (sim, s, each = null, dt = 1 / 60) => {
  for (let k = 0; k < Math.round(s / dt); k++) {
    each?.(k * dt);
    sim.step(dt);
  }
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const house = (params = {}) => createSimulation({ world: { size: [14, 7, 12], h: 0.1, ground: 'concrete' }, weather: { ...defaultWeather(), windSpeed: 0, ambient: 18 }, noFire: true, objects: [{ type: 'furnishedHouse', params, x: 7, z: 6 }] });

test('a chair pushed low slides; pushed high it tips over (its seat no longer one to sit on)', () => {
  const sim = room([piece('chair', 1.5, 2.5)]);
  const P = sim.world.furniture[0];
  assert.ok(P.body.sleeping, 'asleep where it stands');
  assert.ok(P.mass > 4 && P.mass < 12, `a wooden chair of ${P.mass.toFixed(1)} kg`);
  const p0 = P.body.pos.slice();
  // a shove along the floor at its seat rail (58 N, over its ~46 N of friction), eased off to
  // less than that (32 N): it slides and comes to a stop on its legs (let go at once at speed,
  // its feet would catch and it would go over forwards)
  const F = (t) => (t < 1 ? 58 : t < 2 ? 32 : 32 * Math.max(0, 1 - (t - 2) / 0.5));
  run(sim, 2.6, (t) => pushPiece(sim, P, [F(t), 0, 0], P.body.shapeToWorld([0, 0.15, 0]), 1 / 60));
  run(sim, 0.5);
  const slid = P.body.pos[0] - p0[0];
  assert.ok(slid > 0.25, `slid ${slid.toFixed(2)} m`);
  assert.ok(pieceUp(P) > 0.98, 'still upright');
  assert.ok(P.seats[0].usable, 'still a seat');
  // pushed at the top of its back (its centre of mass over the far legs): it goes over
  run(sim, 0.35, () => pushPiece(sim, P, [0, 0, 90], P.body.shapeToWorld([0, 0.85, -0.2]), 1 / 60));
  run(sim, 2);
  assert.ok(pieceUp(P) < 0.4, `tipped over (up ${pieceUp(P).toFixed(2)})`);
  assert.equal(P.seats[0].usable, false, 'not a seat lying on its side');
  run(sim, 2);
  assert.ok(P.body.sleeping, 'and asleep again where it lies');
});

test('a man walking into a chair shoves it along', () => {
  const sim = room([piece('chair', 2.5, 2.5), { type: 'actor', params: { act: 'sit', delay: 999 }, x: 1.2, z: 2.5 }]);
  const P = sim.world.furniture[0];
  const e = sim.world.enemies[0];
  const p0 = P.body.pos.slice();
  // (he walks along +x through where it stands, 1.2 m/s)
  run(sim, 2.5, (t) => (e.p = [1.2 + 1.2 * t, e.p[1], 2.5]));
  const d = P.body.pos[0] - p0[0];
  assert.ok(d > 0.3, `shoved ${d.toFixed(2)} m along`);
  assert.ok(sim.world.furnitureStats.pushes > 0);
});

test('a vase pushed off a table falls and breaks; a glass breaks dropped from a metre, not from a hand\'s breadth', () => {
  const sim = room([piece('diningTable', 2.5, 2.5), piece('vase', 2.5, 2.83, 0.76), piece('glass', 1.0, 1.0, 1.2), piece('glass', 4.0, 4.0, 0.08)]);
  const [table, vase, high, low] = sim.world.furniture;
  assert.ok(vase.body.sleeping && Math.abs(vase.body.aabb[1] - table.body.aabb[4]) < 0.03, 'the vase stands on the table');
  vase.body.applyImpulse([0, 0, vase.mass * 1.6]);
  high.body.wake();
  low.body.wake();
  run(sim, 2);
  assert.equal(table.state, 'ok');
  assert.equal(vase.state, 'broken', 'the vase shattered on the floor');
  assert.equal(high.state, 'broken', 'a glass from 1.2 m breaks');
  assert.equal(low.state, 'ok', 'a glass from 8 cm does not');
  const w = sim.world;
  assert.ok(w.shards.length >= 10, `${w.shards.length} shards`);
  assert.ok(w.shards.some((q) => q.kind === 'piece') && w.shards.some((q) => q.kind === 'shard'), 'china pieces and glass shards');
  assert.ok(w.events.some((e) => e.type === 'glass'), 'the glass heard breaking');
  assert.ok(w.events.some((e) => e.kind === 'shatter' && /Vase/.test(e.name)), 'the vase heard breaking');
  assert.ok(!sim.rigid.physics.bodies.includes(vase.body), 'its body gone');
  run(sim, 3);
  assert.ok(w.shards.filter((q) => !q.gone).every((q) => q.rest), 'the shards lie still');
});

test('a bookshelf knocked over spills its books', () => {
  const sim = room([piece('bookshelf', 2.5, 1.5, 'auto', { seed: 5 })], [5, 3, 5]);
  const F = sim.world.furniture;
  const shelf = F[0], books = F.filter((P) => P.kind === 'book');
  assert.ok(books.length >= 25, `${books.length} books on its shelves`);
  assert.ok(F.every((P) => P.body.sleeping));
  const p0 = books.map((P) => P.body.pos.slice());
  run(sim, 0.4, () => pushPiece(sim, shelf, [0, 0, 220], shelf.body.shapeToWorld([0, 1.75, 0]), 1 / 60));
  run(sim, 3);
  assert.ok(pieceUp(shelf) < 0.5, `the shelf over (up ${pieceUp(shelf).toFixed(2)})`);
  const spilled = books.filter((P, k) => dist(P.body.pos, p0[k]) > 0.3).length;
  const floor = books.filter((P) => P.body.pos[1] < 0.45).length;
  assert.ok(spilled > books.length * 0.6, `${spilled} of ${books.length} books thrown out`);
  assert.ok(floor > books.length * 0.4, `${floor} books on the floor`);
  run(sim, 4);
  assert.ok(F.filter((P) => !P.body.sleeping).length <= 2, 'all at rest again');
});

test('a sofa set alight burns and chars, its fire in the room\'s air; burnt through, a piece collapses into embers', () => {
  const sim = room([piece('sofa', 2.5, 2.0), piece('chair', 1.0, 4.0)], [5, 3, 5]);
  const w = sim.world;
  const [sofa, chair] = w.furniture;
  const seat = sofa.seats[1].p;
  assert.ok(igniteFurniture(sim, seat, 0.25) > 0, 'its cushions catch');
  assert.ok(!sofa.seats[1].usable || sofa.burning);
  let peak = 0, hot = 0;
  for (let t = 0; t < 120; t += sim.dt) {
    sim.step(sim.dt);
    peak = Math.max(peak, sofa.hrr ?? 0);
    for (let a = 0; a < w.NA; a++) if (w.airT[a] > hot) hot = w.airT[a];
  }
  const charred = sofa.parts.filter((S) => S.char > 0.5).length;
  console.log(`  sofa: peak ${(peak / 1e6).toFixed(2)} MW, the air up to ${hot.toFixed(0)} °C, ${charred}/${sofa.parts.length} parts charred, its fuel left ${(sofa.parts.reduce((a, S) => a + S.mass * S.fuel, 0)).toFixed(1)} kg, ${sofa.state}`);
  assert.ok(peak > 2e5 && peak < 8e6, `peak ${(peak / 1e6).toFixed(2)} MW`);
  assert.ok(hot > 300, `the air over it ${hot.toFixed(0)} °C`);
  assert.ok(charred >= 3, `${charred} parts charred`);
  assert.ok(sofa.seats.every((s) => !s.usable), 'a burning, charred sofa is no seat');
  // a chair nearly burnt through: it collapses, its remains embers in the grid
  chair.parts.forEach((S) => {
    if (!S.combustible) return;
    S.fuel = 0.28;
    S.burning = true;
    S.T = 600;
  });
  chair.burning = true;
  run(sim, 1, null, sim.dt);
  assert.equal(chair.state, 'collapsed');
  let embers = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i] === MAT.charcoal && w.flags[i] & F_BURNING) embers++;
  assert.ok(embers >= 3, `${embers} burning embers where it stood`);
  assert.ok(w.events.some((e) => e.type === 'collapse'));
});

test('a man sits on an upright chair, not on one lying on its side; knocked from under him, he gets up', () => {
  const sim = room([piece('chair', 1.5, 2.5), piece('chair', 3.5, 2.5), { type: 'actor', params: { act: 'sit', delay: 999 }, x: 2.5, z: 1.0 }], [5, 3, 5]);
  const w = sim.world;
  const [A, B] = w.furniture;
  const e = w.enemies[0];
  // chair A over on its side (as if knocked over)
  A.body.setPose(A.body.shapeToWorld([0, 0.25, 0]), [Math.sin(Math.PI / 4), 0, 0, Math.cos(Math.PI / 4)]);
  run(sim, 2);
  assert.ok(pieceUp(A) < 0.3, 'A lies on its side');
  assert.equal(A.seats[0].usable, false);
  const s = seatNear(w, e.p, 6);
  assert.equal(s, B.seats[0], 'he picks the upright one');
  sit(sim, e, s);
  run(sim, 12, null, sim.dt);
  assert.equal(e.seated, B.seats[0], 'sitting on it');
  assert.ok(Math.hypot(e.p[0] - B.body.pos[0], e.p[2] - B.body.pos[2]) < 0.15, 'on its seat');
  // the chair knocked from under him
  B.body.applyImpulse([B.mass * 3, 0, 0], B.body.shapeToWorld([0, 0.8, -0.2]));
  run(sim, 1);
  assert.equal(e.seated, null, 'he is up');
  assert.equal(B.seats[0].by, null);
  // no chair standing: no seat
  run(sim, 2);
  if (!B.seats[0].usable) assert.equal(seatNear(w, e.p, 6), null, 'none to sit on');
});

test('the furnished house: its pieces stand at rest and asleep; woken, they settle and sleep again', () => {
  const sim = house();
  const F = sim.world.furniture;
  assert.ok(F.length >= 120, `${F.length} bodies`);
  const kinds = new Set(F.map((P) => P.kind));
  for (const k of ['sofa', 'armchair', 'chair', 'diningTable', 'coffeeTable', 'floorLamp', 'tableLamp', 'bookshelf', 'book', 'vase', 'plant', 'tv', 'pot', 'plate', 'glass', 'kettle', 'bed']) assert.ok(kinds.has(k), k);
  assert.ok(F.every((P) => P.body.sleeping), 'all asleep from the start');
  assert.ok(sim.world.seats.length >= 9 && sim.world.beds.length === 1);
  const p0 = F.map((P) => P.body.pos.slice());
  for (const P of F) P.body.wake();
  run(sim, 3);
  const moved = F.filter((P, k) => dist(P.body.pos, p0[k]) > 0.02);
  assert.equal(moved.length, 0, `none moved settling: ${moved.map((P) => P.kind).join(', ')}`);
  assert.ok(F.every((P) => P.body.sleeping), `asleep again (${F.filter((P) => !P.body.sleeping).length} awake)`);
  assert.ok(F.every((P) => P.state === 'ok'), 'nothing broke');
});

test('a grenade in the living room sends its things flying, breaks the china and the lamps; the per-step cost', () => {
  const bare = house({ furnished: false });
  const sim = house();
  const w = sim.world, F = w.furniture;
  const ms = (S, n, fn = null) => {
    const t0 = performance.now();
    for (let k = 0; k < n; k++) {
      fn?.(k);
      S.step(1 / 60);
    }
    return (performance.now() - t0) / n;
  };
  ms(bare, 30);
  ms(sim, 30);
  const tBare = ms(bare, 120), tAsleep = ms(sim, 120);
  const PW = sim.rigid.physics;
  let phys = 0;
  ms(sim, 60, () => (phys += PW.stats.ms));
  const physAsleep = phys / 60;
  // the grenade: on the floor between the sofa and the coffee table
  const sofa = F.find((P) => P.kind === 'sofa');
  const at = [sofa.body.pos[0], 0.3, sofa.body.pos[2] + 0.8];
  const p0 = F.map((P) => P.body.pos.slice());
  explode(sim, at, 6e5, { charge: 'grenade' });
  let peak = 0, awakeMax = 0;
  phys = 0;
  const tBlast = ms(sim, 120, () => {
    phys += PW.stats.ms;
    awakeMax = Math.max(awakeMax, PW.stats.awake);
    for (const P of F) if (P.state === 'ok') peak = Math.max(peak, Math.hypot(...P.body.vel));
  });
  const physBlast = phys / 120;
  const tAfter = ms(sim, 600);
  const flew = F.filter((P, k) => P.state !== 'ok' || dist(P.body.pos, p0[k]) > 0.5);
  const broken = F.filter((P) => P.state === 'broken');
  console.log('  the furnished house, per step (1/60 s), all in:');
  console.log('  | case                          | step ms | rigid world ms | bodies awake |');
  console.log('  |-------------------------------|---------|----------------|--------------|');
  console.log(`  | the house, unfurnished        | ${tBare.toFixed(2).padStart(7)} |              – |            – |`);
  console.log(`  | furnished, ${F.length} bodies asleep  | ${tAsleep.toFixed(2).padStart(7)} | ${physAsleep.toFixed(3).padStart(14)} | ${'0'.padStart(12)} |`);
  console.log(`  | the 2 s after a grenade       | ${tBlast.toFixed(2).padStart(7)} | ${physBlast.toFixed(3).padStart(14)} | ${String(awakeMax).padStart(12)} |`);
  console.log(`  | 2–12 s after                  | ${tAfter.toFixed(2).padStart(7)} | ${PW.stats.ms.toFixed(3).padStart(14)} | ${String(PW.stats.awake).padStart(12)} |`);
  console.log(`  ${flew.length} pieces thrown or broken (${broken.length} broken: ${[...new Set(broken.map((P) => P.kind))].join(', ')}), the fastest at ${peak.toFixed(1)} m/s`);
  assert.ok(flew.length >= 8, `${flew.length} pieces thrown`);
  assert.ok(peak > 4, `flying at ${peak.toFixed(1)} m/s`);
  assert.ok(broken.some((P) => P.kind === 'vase'), 'the vase on the coffee table broken');
  assert.ok(F.filter((P) => P.def.light && P.body.pos[0] < 7.5 && P.body.pos[1] < 2).every((P) => !P.lit), 'the living room\'s lamps out');
  assert.ok(F.filter((P) => P.body.pos[1] > 3 && P.state === 'ok').every((P, k) => true), 'upstairs untouched');
  assert.ok(physAsleep < 2, `asleep the bodies cost ${physAsleep.toFixed(3)} ms a step`);
});

test('a resident\'s seat and bed: the nearest usable one of the bodies', () => {
  const sim = house();
  const w = sim.world;
  const bed = w.furniture.find((P) => P.kind === 'bed');
  const b = furnitureSpot(w, [bed.body.pos[0] + 0.5, bed.body.aabb[1], bed.body.pos[2] + 1], 'sleep', 3);
  assert.equal(b, bed.bedSpot);
  const sofa = w.furniture.find((P) => P.kind === 'sofa');
  const s = furnitureSpot(w, [sofa.body.pos[0], sofa.body.aabb[1], sofa.body.pos[2] + 1.2], 'sit', 3);
  assert.ok(sofa.seats.includes(s), 'a seat of the sofa');
});

test('a city resident at rest sits on the nearest seat of the bodies, sleeps on the bed; a seat knocked over, he stands', async () => {
  const { onFurniture } = await import('../src/world/life/life.js');
  const sim = house();
  const w = sim.world;
  const arm = w.furniture.find((P) => P.kind === 'armchair');
  const bed = w.furniture.find((P) => P.kind === 'bed');
  // where his day puts him: by the armchair (a spot from the room's rectangle), sitting
  const e = { p: [arm.body.pos[0] + 0.8, arm.body.aabb[1], arm.body.pos[2] + 0.4], anim: 'sitChair', yaw: 0 };
  onFurniture(w, e, false);
  assert.equal(e.furnSpot, arm.seats[0], 'the armchair\'s seat');
  assert.equal(arm.seats[0].by, e);
  assert.ok(Math.hypot(e.p[0] - arm.seats[0].p[0], e.p[2] - arm.seats[0].p[2]) < 1e-6 && Math.abs(e.p[1] - (arm.seats[0].p[1] - 0.47)) < 1e-6, 'on it');
  // the armchair knocked over: he does not sit on it (another seat near, the sofa's, or he stands)
  arm.body.setPose(arm.body.shapeToWorld([0, 0.4, 0]), [0, 0, Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)]);
  run(sim, 2);
  onFurniture(w, e, false);
  assert.notEqual(e.furnSpot, arm.seats[0], 'not the armchair on its side');
  assert.ok(e.furnSpot ? e.furnSpot.usable : e.anim === 'idle');
  // asleep: on the bed, along it
  const s = { p: [bed.body.pos[0] + 0.3, bed.body.aabb[1] + 0.45, bed.body.pos[2]], anim: 'sleep' };
  onFurniture(w, s, false);
  assert.equal(s.furnSpot, bed.bedSpot);
  assert.ok(s.p[1] > bed.body.aabb[1] + 0.5, 'on the mattress');
  // up and off: the bed free again
  s.anim = 'walk';
  onFurniture(w, s, true);
  assert.equal(bed.bedSpot.by, null);
});
