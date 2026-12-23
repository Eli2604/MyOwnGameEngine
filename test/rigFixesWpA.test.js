// WP-A (2026-12-23): the Rig's fixes and the Rig's rain (FEAT-169). The frigate's flags in the world stream down her
// apparent wind (render/frigateSail.js: no more always aft); only plants are mapped as plants (the forge, the beehive,
// the hand cart, the dung heap and the fence posts are not), a plant is shown in the Rig only by its motion map; the
// torpedo's seeker cone is its munition's fov; the rain on the frigate in the Rig (render/rigShipWeather.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

installFakeDom();
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
if (!globalThis.localStorage) globalThis.localStorage = mem();

const { Frigate, FLAG_AT } = await import('../src/vehicles/water/frigateSim.js');
const MM = await import('../src/objects/motionMap.js');
const { rigTargetForEntry, rigListLabel } = await import('../src/rig/objects.js');
const SW = await import('../src/render/rigShipWeather.js');
const { buildRiggedFigure, poseRigged } = await import('../src/render/riggedObject.js');

const LIB = new URL('../public/library/objects/', import.meta.url);
const entryOf = (id) => JSON.parse(fs.readFileSync(new URL(`${id}/entry.json`, LIB), 'utf8'));

test('her flags’ wind: the apparent wind at the gaff’s peak, level, in her frame (the world’s drawing and the Rig’s)', () => {
  const ship = new Frigate({ sails: 'set', hold: { x: 0, z: 0, yaw: 0, period: 6 } });
  // (a wind towards +z, from starboard: her flags stream to port)
  ship.step(1 / 30, { wind: { speed: 10, dir: 90 }, near: false });
  const w = ship.flagWind();
  assert.equal(w[1], 0, 'level');
  assert.ok(w[2] > 5 && Math.abs(w[0]) < 2, `to port: ${w.map((v) => v.toFixed(2))}`);
  // (and dead astern: streaming forward, not aft as the default had it)
  ship.step(1 / 30, { wind: { speed: 10, dir: 0 }, near: false });
  const f = ship.flagWind([9, 9, 9]);
  assert.ok(f[0] > 5 && Math.abs(f[2]) < 2, `forward: ${f.map((v) => v.toFixed(2))}`);
  assert.deepEqual(FLAG_AT, [-21.6, 21, 0]);
  // (the world's drive sets it on her drawing each frame)
  const src = fs.readFileSync(new URL('../src/render/frigateSail.js', import.meta.url), 'utf8');
  assert.match(src, /d\.flagWind = ship\.flagWind\(/);
});

test('only plants are mapped as plants: the forge, the beehive, the hand cart, the dung heap, the fence posts are not', () => {
  for (const id of ['props/village/forge', 'props/village/hive', 'props/village/cart', 'props/village/dung', 'props/village/fence', 'props/village/parts/fence-post-1', 'props/village/woodpile', 'props/village/stall']) {
    const E = entryOf(id);
    assert.notEqual(MM.normalizeMotion(E)?.model, 'plant', `${id}: no plant`);
    assert.equal(MM.mappedInRig(E), false, `${id}: not in the Rig as a mapped plant`);
    assert.equal(MM.isPlantEntry(E), false, id);
    // (nothing of it bends in the wind as a trunk or a branch)
    assert.ok(!(E.motion?.parts ?? []).some((p) => ['trunk', 'branch'].includes(p.phys?.role)), `${id}: no trunk or branch`);
    assert.equal(rigTargetForEntry(E), null, `${id}: not listed`);
  }
  // (a 'plant' left on such a thing by its part names is not taken: it is what its parts say)
  assert.equal(MM.normalizeMotion({ kind: 'thing', motion: { model: 'plant', parts: [{ name: 'Post (bark)', phys: { role: 'trunk' } }, { name: 'Wood', phys: { role: 'body' } }] } }).model, 'rigid');
  // (a plant stays one: by its foliage, its kind, its wind; and one picked a plant with nothing mapped yet)
  assert.equal(MM.normalizeMotion({ kind: 'thing', motion: { model: 'plant', parts: [{ name: 'Trunk', phys: { role: 'trunk' } }, { name: 'Leaves', phys: { role: 'leaves' } }] } }).model, 'plant');
  assert.equal(MM.normalizeMotion({ kind: 'plant', motion: { parts: [{ name: 'Trunk', phys: { role: 'trunk' } }] } }).model, 'plant');
  assert.equal(MM.normalizeMotion({ motion: { model: 'plant' } }).model, 'plant');
  for (const id of ['imported/palm-tree', 'nature/trees/palm', 'nature/trees/oak', 'nature/plants/hedge']) {
    assert.ok(MM.isPlantEntry(entryOf(id)) && MM.mappedInRig(entryOf(id)), `${id}: a plant`);
    assert.match(rigListLabel(entryOf(id)), /^mapped: plant/, id);
  }
  // (a building's leaves, its ivy, do not list it)
  assert.equal(MM.mappedInRig(entryOf('buildings/cottage')), false);
});

test('a plant is shown in the Rig only by its motion map, never as “rigged by its own skeleton”', () => {
  const palm = entryOf('imported/palm-tree');
  // (as saved after its rig was prepared: a rig of its own beside its map, its rig file the palm's)
  for (const E of [palm, { ...palm, rig: { kind: 'skeleton' } }, { ...palm, motion: { model: 'plant', rigFile: 'palm-tree#palmTree' } }]) {
    const T = rigTargetForEntry(E);
    assert.equal(T.standIn.rigged.kind, 'mapped', 'by its map');
    assert.equal(T.standIn.rigged.rigFile, 'palm-tree#palmTree', 'its skeleton the one its map sways');
    assert.doesNotMatch(rigListLabel(E), /own skeleton/);
  }
  // (the bat, not a plant: its own skeleton as before)
  assert.match(rigListLabel(entryOf('creatures/animals/bat')), /own skeleton/);
});

test('rain on her deck, spars and cords: wet through in a downpour, dry again in the wind', () => {
  let w = 0;
  for (let k = 0; k < 60 * 10; k++) w = SW.wetStep(w, 12, 4, 0.1);
  assert.ok(w > 0.95, `a minute of a downpour: ${w.toFixed(2)}`);
  let d = 0;
  for (let k = 0; k < 60 * 10; k++) d = SW.wetStep(d, 1, 4, 0.1);
  assert.ok(d < w && d > 0.2, `a drizzle wets slower: ${d.toFixed(2)}`);
  let still = w, windy = w;
  for (let k = 0; k < 300 * 10; k++) (still = SW.wetStep(still, 0, 0, 0.1)), (windy = SW.wetStep(windy, 0, 16, 0.1));
  assert.ok(windy < still && still < w, `drying, faster in a wind: ${still.toFixed(2)} ${windy.toFixed(2)}`);
  assert.equal(SW.wetStep(0.5, 0, 0, 1e6), 0);
  assert.equal(SW.wetStep(0.5, 100, 0, 1e6), 1);
});

class StubSheets {
  constructor(g) {
    this.group = g;
    this.cloths = new Map();
  }
  begin() {}
  end() {}
  clear() {
    this.cloths.clear();
  }
  draw(N) {
    if (!this.cloths.has(N)) this.cloths.set(N, { mesh: new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ name: 'sail', roughness: 0.9 })) });
  }
  prune(nets) {
    for (const N of this.cloths.keys()) if (!nets.includes(N)) this.cloths.delete(N);
  }
}

test('the Rig’s rain on the frigate: her canvas wet and heavier, her deck and cords darker and glossier, the library’s materials untouched; dry again', async () => {
  const E = entryOf('ships/ships/frigate');
  const placed = new THREE.Group();
  const mats = new Map();
  for (const p of E.parts ?? []) {
    const name = String(p.name).replace(/^object \/ /, '');
    const mat = new THREE.MeshStandardMaterial({ name, color: 0xc9b08a, roughness: 0.8 });
    mats.set(name, mat);
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    m.name = name;
    placed.add(m);
  }
  const F = buildRiggedFigure(E, { fit: 3.6, placed });
  await F.ready;
  let W = { speed: 0, dir: 0, gust: 0, rain: 30 };
  const L = await SW.shipWeather(F, E, () => W, { Sheets: StubSheets, flags: false });
  const deck = F.merged.find((m) => m.material.name === 'Decks');
  assert.ok(deck, 'her deck');
  let t = 0;
  for (let k = 0; k < 30 * 25; k++) {
    poseRigged(F, 'stand', t);
    L.update('stand', t, 1 / 30);
    t += 1 / 30;
  }
  assert.equal(L.active, true, 'on in the rain, no wind');
  assert.ok(L.wet > 0.6, `wet: ${L.wet.toFixed(2)}`);
  const sails = Object.values(L.ship.sails);
  assert.ok(sails.every((s) => s.wet > 0.15), 'her canvas soaked (heavier: vehicles/water/sails.js wetNow)');
  assert.ok(sails.some((s) => s.net && s.net.wetNow > 0.15), 'her nets heavier');
  // (her deck darker and glossier on a material of its own: the library's untouched)
  assert.notEqual(deck.material, mats.get('Decks'));
  assert.ok(deck.material.color.r < mats.get('Decks').color.r * 0.88, 'darker');
  assert.ok(deck.material.roughness < 0.8 * 0.8, 'glossier');
  assert.equal(mats.get('Decks').roughness, 0.8);
  assert.ok(L.lineMesh.material.color.r < new THREE.Color(0x3a2e22).r * 0.85, 'her cords darker');
  // (the rain stops, a breeze: she dries; the layer off once dry, her own materials back)
  W = { speed: 0, dir: 0, gust: 0, rain: 0 };
  const wet0 = L.wet;
  for (let k = 0; k < 30 * 10; k++) L.update('stand', (t += 1 / 30), 1 / 30);
  assert.ok(L.wet < wet0, 'drying');
  L.wet = 0.005;
  L.update('stand', (t += 1 / 30), 1 / 30);
  assert.equal(L.active, false);
  assert.equal(deck.material, mats.get('Decks'), 'dry: its own material');
  L.dispose();
});
