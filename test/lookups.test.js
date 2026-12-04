import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, F_BROKEN } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { initIce } from '../src/sim/ice.js';
import { groundAt, groundY } from '../src/sim/ground.js';
import { waterAt } from '../src/sim/waterBody.js';

/**
 * The fixture (PLAN3 EC): 24 × 8 × 24 m of 0.25 m voxels, turf at 1 m; the sea (level 0.75 m)
 * over a shore lowered to 0.25 m (x < 4); a pond (8..10, 8..10) 0.75 m deep; a concrete deck at
 * 3.25 m (14..16, 14..16); a vehicle (owner 7, steel to 2 m) at (12..13, 4..5); a brick of rubble
 * at (18, 18); a tree (owner 9: an oak trunk to 3.25 m, a crown of leaves 2.5..3.75 m) at (20, 4).
 */
export function fixture({ ice = 0 } = {}) {
  const w = new World({ size: [24, 8, 24], h: 0.25 });
  const h = w.h;
  const put = (x, y, z, m, o = {}) => w.setVoxel(w.idx(Math.floor(x / h), Math.floor(y / h), Math.floor(z / h)), MAT[m], o);
  const box = (x0, x1, y0, y1, z0, z1, m, o) => {
    for (let x = x0; x < x1; x += h) for (let y = y0; y < y1; y += h) for (let z = z0; z < z1; z += h) put(x + h / 2, y + h / 2, z + h / 2, m, o);
  };
  for (let x = 0; x < 24; x += h)
    for (let z = 0; z < 24; z += h) {
      const top = x < 4 ? 0.25 : 1;
      for (let y = 0; y < top; y += h) put(x + h / 2, y + h / 2, z + h / 2, y + h >= top ? 'grass' : 'soil');
    }
  w.sea = { level: 0.75 };
  // the pond: dug out and filled
  for (let x = 8; x < 10; x += h) for (let z = 8; z < 10; z += h) for (let y = 0.25; y < 1; y += h) w.setVoxel(w.idx(Math.floor(x / h), Math.floor(y / h), Math.floor(z / h)), MAT.water);
  box(14, 16, 3, 3.25, 14, 16, 'concrete');
  box(12, 13, 1, 2, 4, 5, 'steel', { owner: 7 });
  w.carOwners = new Set([7]);
  put(18.1, 1.1, 18.1, 'brick');
  w.flags[w.idx(Math.floor(18.1 / h), Math.floor(1.1 / h), Math.floor(18.1 / h))] |= F_BROKEN;
  box(20, 20.25, 1, 3.25, 4, 4.25, 'oak', { owner: 9 });
  box(19.25, 21, 2.5, 3.75, 3.25, 5, 'leaves', { owner: 9 });
  w.trees = [{ owner: 9 }];
  w.rebuildLists();
  w.updateDerived();
  if (ice) initIce(w, ice);
  return w;
}

/** The fixture's places. */
export const AT = {
  turf: [6, 6], sea: [2, 12], pond: [9, 9], deck: [15, 15], vehicle: [12.5, 4.5], rubble: [18.1, 18.1], crown: [19.5, 3.5], trunk: [20.1, 4.1], off: [-3, 12],
};

test('groundAt: the rules (turf, the sea, a pond, a deck, a vehicle, rubble, a tree, off the world)', () => {
  const w = fixture();
  const g = (k, o) => groundAt(w, AT[k][0], AT[k][1], o);
  assert.deepEqual([g('turf').y, g('turf').kind, g('turf').material], [1, 'ground', 'grass']);
  // the sea: its bed is the ground, the water over it reported; with liquid its surface
  assert.deepEqual([g('sea').y, g('sea').water], [0.25, 0.5]);
  assert.deepEqual([g('sea', { liquid: true }).y, g('sea', { liquid: true }).kind], [0.75, 'sea']);
  // the pond: its bed; with liquid its top
  assert.deepEqual([g('pond').y, g('pond').water, g('pond').material], [0.25, 0.75, 'soil']);
  assert.deepEqual([g('pond', { liquid: true }).y, g('pond', { liquid: true }).kind], [1, 'water']);
  // the deck: a structure from over it, the turf from under it
  assert.deepEqual([g('deck').y, g('deck').kind], [3.25, 'structure']);
  assert.equal(g('deck', { from: 2.9 }).y, 1);
  // a vehicle: seen through unless asked
  assert.deepEqual([g('vehicle').y, g('vehicle').kind], [1, 'ground']);
  const on = g('vehicle', { through: ['trees', 'plants'] });
  assert.deepEqual([on.y, on.kind, on.owner], [2, 'deck', 7]);
  // rubble: ground, unless solidOnly
  assert.deepEqual([g('rubble').y, g('rubble').kind, g('rubble').rubble], [1.25, 'rubble', true]);
  assert.equal(g('rubble', { solidOnly: true }).y, 1);
  // a tree: its crown and trunk seen through, unless asked
  assert.equal(g('crown').y, 1);
  assert.equal(g('trunk').y, 1);
  assert.deepEqual([g('crown', { through: 'vehicles' }).y, g('crown', { through: 'vehicles' }).kind], [3.75, 'tree']);
  assert.equal(g('trunk', { through: 'vehicles,plants' }).y, 2.5); // (the crown's leaves over its top)
  // natural: the terrain only (under the deck: the turf)
  assert.equal(g('deck', { natural: true }).y, 1);
  // off the world: null (the sea with liquid)
  assert.equal(g('off'), null);
  assert.equal(g('off', { liquid: true }).y, 0.75);
  assert.equal(groundY(w, -3, 12, {}, 0), 0);
  // depth: nothing within it is null
  assert.equal(g('deck', { from: 2.9, depth: 1 }), null);
});

test('groundAt: the normal and slope; never NaN', () => {
  const w = fixture();
  const flat = groundAt(w, 6, 6, { normal: true });
  assert.deepEqual([flat.slope, flat.normal[1]], [0, 1]);
  // the step down to the shore at x = 4: a slope
  const edge = groundAt(w, 4.1, 12, { normal: true });
  assert.ok(edge.slope > 0.5 && edge.normal[0] < 0, JSON.stringify(edge));
  for (const p of [[NaN, 1], [1, Infinity], [undefined, 3]]) assert.equal(groundAt(w, p[0], p[1]), null);
});

test('groundAt: ice that bears is the ground over the pond', () => {
  const w = fixture({ ice: 0.2 });
  const I = groundAt(w, 9, 9);
  assert.equal(I.kind, 'ice');
  assert.ok(Math.abs(I.y - 1) < 0.05, `${I.y}`);
  // a load it does not bear: through to the bed
  assert.equal(groundAt(w, 9, 9, { load: 1e6 }).y, 0.25);
  assert.equal(groundAt(w, 9, 9, { ice: false }).y, 0.25);
});

test('waterAt is the one water body: the sea, the pond, a vehicle standing in it, dry turf', () => {
  const w = fixture();
  assert.equal(waterAt(w, 2, 12, { flow: false }).kind, 'sea');
  assert.equal(waterAt(w, 9, 9, { flow: false }).surface, 1);
  assert.equal(waterAt(w, 6, 6, { flow: false }), null);
  // the groundAt and the water agree on the bed and the surface
  for (const k of ['sea', 'pond']) {
    const W = waterAt(w, AT[k][0], AT[k][1], { flow: false });
    const G = groundAt(w, AT[k][0], AT[k][1]);
    assert.equal(W.bed, G.y, k);
    assert.equal(W.surface, G.y + G.water, k);
    assert.equal(groundAt(w, AT[k][0], AT[k][1], { liquid: true }).y, W.surface, k);
  }
});

test('groundAt is cheap (< 2 µs a call over turf)', () => {
  const w = fixture();
  const n = 200000;
  let s = 0;
  const t = performance.now();
  for (let k = 0; k < n; k++) s += groundAt(w, 4 + (k % 70) * 0.27, (k % 53) * 0.31).y;
  const us = ((performance.now() - t) * 1000) / n;
  assert.ok(s > 0 && us < 2, `${us.toFixed(3)} µs`);
});

test('every lookup agrees with groundAt on the fixture (the dragon, a bird, a man, the flyers, the water)', async () => {
  const w = fixture();
  const { groundAt: dragonGround } = await import('../src/ai/dragon.js');
  const { groundAt: birdGround } = await import('../src/sim/animals.js');
  const { groundY: heliGround } = await import('../src/ai/helicopter.js');
  const { waterAt: shakeWater } = await import('../src/sim/shake.js');
  const { waterSurfaceAt } = await import('../src/sim/stirrers.js');
  const { waterColumn } = await import('../src/sim/seaLife.js');
  const { seaAt } = await import('../src/sim/cetaceans.js');

  const { EnemyAI } = await import('../src/ai/enemies.js');
  const ai = Object.create(EnemyAI.prototype);
  ai.sim = { world: w };
  for (const k of ['turf', 'sea', 'pond', 'deck', 'rubble', 'crown']) {
    const [x, z] = AT[k];
    const G = groundAt(w, x, z);
    const L = groundAt(w, x, z, { liquid: true });
    const W = waterAt(w, x, z, { flow: false });
    // the dragon: the ground and the water over it as groundAt (a crown's limbs it may stand on)
    // (its feet in the turf: the grass walked through)
    const D = groundAt(w, x, z, { through: 'plants', skip: (i, m) => m === MAT.grass, load: 3000 }) ?? { y: 0, water: 0.75 }; // (the shore's turf all grass: the sea's floor)
    if (k !== 'crown') assert.deepEqual(dragonGround(w, x, z), { y: D.y, water: D.water }, k);
    // the water: the one body, the shake's, the stirrers', the sea life's, the dolphins'
    assert.equal(W?.surface ?? null, G.water > 0 ? L.y : null, k);
    assert.equal(shakeWater(w, x, z)?.y ?? null, W?.surface ?? null, k);
    assert.equal(waterSurfaceAt(w, x, z), W?.surface ?? null, k);
    assert.equal(waterColumn(w, x, z)?.surface ?? null, W?.surface ?? null, k);
    assert.equal(seaAt(w, x, z)?.bed ?? null, W?.bed ?? null, k);
    // a man's floor from 0.5 m over it: the ground (on the water's bed: he wades)
    if (k !== 'crown') assert.equal(ai.floorAt(x, z, G.y + 0.5), G.y, k);
    // a bird lands on the top of what is there; none on the water
    assert.equal(birdGround(w, x, z), L.kind === 'water' || L.kind === 'sea' ? null : groundAt(w, x, z, { through: 'none' }).y, k);
    // a flyer's height over it: the top of whatever is there, the water's
    assert.equal(heliGround(w, x, z), groundAt(w, x, z, { through: 'none', liquid: true }).y, k);
  }
  // a vehicle: the man and the bird stand on its roof, the dragon too; the water and the wheels see under it
  const [vx, vz] = AT.vehicle;
  assert.equal(ai.floorAt(vx, vz, 2.5), 2);
  assert.equal(birdGround(w, vx, vz), 2);
  assert.equal(groundAt(w, vx, vz).y, 1);
});
