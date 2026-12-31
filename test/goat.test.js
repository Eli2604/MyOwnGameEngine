// WP-GOAT (AAA-10): the goat — its species and breeds from its rules file, its figure (horned, bearded, a variant each
// breed and sex), its library object and its groom, its poses (browsing, up on its hind legs), its days in the herd
// (browsing a shrub's twigs, climbing a boulder) and its place in the pasture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import GOAT from '../src/files/rules/goat.json' with { type: 'json' };
import { SPECIES, COATS } from '../src/files/creatures.js';
const animalModel = (await import('../src/models/fileModel.js')).fileModel('animal');
import { readFigure, checkFigure } from '../src/objects/figureFile.js';
import { buildBeast, poseBeast, BEAST_SPECIES, beastObjectId } from '../src/render/beasts.js';
import { kindGroomGaps } from '../src/sim/kindGroom.js';
import { browseSpot, climbSpot } from '../src/sim/herds.js';
import { gaitOf, gaitsOf, stepAnimals } from '../src/sim/animals.js';
import { hoofFeetOf } from '../src/sim/hoofGait.js';
import { RHYTHMS } from '../src/sim/animalLife.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { seed } from './seed.js';

const ID = 'creatures/animals/goat';
const lib = (name) => new URL(`../public/library/objects/${ID}/${name}`, import.meta.url);
const fig = () => readFigure(new Uint8Array(readFileSync(lib('figure.glb'))));
const entry = () => JSON.parse(readFileSync(lib('entry.json'), 'utf8'));

test('the goat is a species of its rules file: a herd of a billy and nannies, its breeds by seed', () => {
  const S = SPECIES.goat;
  assert.equal(S, GOAT.species, 'its numbers the file’s');
  assert.equal(S.kind, 'ungulate');
  assert.equal(S.flee, 'herd');
  assert.ok(S.jump > S.step && S.climbs, 'it leaps up onto things and down off them');
  for (const c of S.coats) {
    assert.ok(COATS[c]?.base && COATS[c].marks, `${c}: its colours and its markings`);
    assert.equal(COATS[c], GOAT.coats[c]);
  }
  assert.ok(BEAST_SPECIES.includes('goat'), 'drawn as the hoofed are');
  assert.equal(beastObjectId('goat'), ID);
  assert.ok(RHYTHMS.goat?.graze, 'its day');
  assert.ok(hoofFeetOf('goat')?.legs?.LF, 'its feet read off its figure (beastTracks.json)');
  // its gaits: its own walk, trot and bound (FEAT-215, WP-BEASTGAIT; test/beastGait.test.js)
  const G = gaitsOf('goat');
  assert.deepEqual([0, G.walk, G.trot, G.bound, G.run].map((v) => gaitOf('goat', v)), ['stand', 'walk', 'trot', 'bound', 'bound']);
  // a herd: its first a billy, the rest nannies; their breeds by seed (a few of them over a few herds)
  const b = animalModel.build({ species: 'goat', count: 6, range: 12, seed: 4 });
  assert.equal(b.animals.length, 6);
  assert.ok(b.animals[0].male && !b.animals[1].male, 'a billy and his nannies');
  const coats = new Set();
  for (let s = 1; s <= 6; s++) for (const a of animalModel.build({ species: 'goat', count: 6, seed: s }).animals) coats.add(a.coat);
  assert.ok(coats.size >= 3, `breeds by seed: ${[...coats]}`);
  assert.ok(animalModel.params.coat.options.includes('goatToggenburg'), 'a breed chosen by hand');
});

test('its figure: whole, a variant each breed and sex, horned (a billy’s longer), bearded in long hair', () => {
  const bytes = new Uint8Array(readFileSync(lib('figure.glb')));
  assert.deepEqual(checkFigure(bytes), []);
  const F = readFigure(bytes);
  assert.equal(F.data.species, 'goat');
  assert.equal(F.data.default, `${SPECIES.goat.coats[0]}|0|0`);
  assert.ok(F.bones.length >= 29, 'the hoofed beasts’ skeleton');
  const top = (key) => {
    const P = F.geometries[key].attributes.position.array;
    let y = -Infinity;
    for (let i = 1; i < P.length; i += 3) y = Math.max(y, P[i]);
    return y;
  };
  for (const c of SPECIES.goat.coats) {
    const nanny = F.data.variants[`${c}|0|0`], billy = F.data.variants[`${c}|1|0`];
    assert.ok(nanny && billy, c);
    // (the horns: its plain parts' top over its hide's; a billy's higher)
    assert.ok(top(nanny.plain) > top(nanny.hide), `${c}: a nanny horned`);
    assert.ok(top(billy.plain) > top(nanny.plain) + 0.03, `${c}: a billy’s horns longer`);
    // (the beard: long hair under its jaw)
    for (const V of [nanny, billy]) {
      const H = F.geometries[V.hide].attributes.aHair.array;
      let long = 0;
      for (let i = 2; i < H.length; i += 3) if (H[i] > 0.5) long++;
      assert.ok(long > 20, `${c}: its beard`);
    }
  }
  // (the breeds' colours its hide's: a Saanen pale, a black goat dark)
  const lum = (V) => {
    const C = F.geometries[V.hide].attributes.color.array;
    let s = 0;
    for (let i = 0; i < C.length; i++) s += C[i];
    return s / C.length;
  };
  assert.ok(lum(F.data.variants['goatSaanen|0|0']) > 4 * lum(F.data.variants['goatBlack|0|0']));
});

test('its library object: rigged from its figure, its coats groomed in coarse guard hair, listed in the index', () => {
  const E = entry();
  assert.equal(E.id, ID);
  assert.equal(E.species, 'goat');
  assert.ok(E.files.some((f) => f.name === 'figure.glb') && E.files.some((f) => f.name === 'object.glb'));
  assert.ok(E.lod?.levels?.length === 2, 'its levels');
  assert.equal(E.rig?.kind, 'quadruped');
  assert.ok(E.hitZones.length === 3 && E.pieces.some((p) => p.name === 'Tail'));
  assert.equal(E.thumb, null, 'no picture: the lead bakes it');
  assert.deepEqual(kindGroomGaps(E), [], 'a groom of its own');
  assert.deepEqual(Object.keys(E.coats), SPECIES.goat.coats, 'a coat each breed, in the species’ order');
  for (const c of Object.values(E.coats)) {
    const R = c.groom.regions;
    // (coarse guard hair: longer than a deer's sleek coat, longest along the spine; short on the legs and the face)
    assert.ok(R.trunk.len >= 0.02 && R.mane.len > R.trunk.len && R.leg.len < R.trunk.len / 2 && R.head.len < R.trunk.len / 2);
    assert.ok(R.trunk.clump > 0.2 && R.trunk.curl < 0.2, 'in locks, not curled as wool');
  }
  assert.ok(E.groomFlow.tail[1] > 0, 'its tail carried up');
  const I = JSON.parse(readFileSync(new URL('../public/library/objects/index.json', import.meta.url), 'utf8'));
  assert.ok(I.items.some((x) => x.id === ID && x.files.includes('figure.glb')));
});

test('drawn and posed: browsing with its head up, up on its hind legs, its hind feet where they stood', () => {
  const F = buildBeast('goat', 'goatChamois', 1, { male: true });
  assert.ok(F, 'built from its file');
  const v = new THREE.Vector3();
  const at = (n) => (F.b[n].getWorldPosition(v), v.clone());
  const pose = (anim, rear = false) => {
    poseBeast(F, { species: 'goat', anim, rear, speed: 0, seed: 0.3 }, 1, 0.02);
    F.root.updateMatrixWorld(true);
    for (const o of Object.values(F.b)) assert.ok(o.matrixWorld.elements.every(Number.isFinite), anim);
    return { head: at('jaw'), LH: at('LH3'), LF: at('LF3') };
  };
  const stand = pose('stand'), graze = pose('graze'), browse = pose('browse'), rear = pose('browse', true);
  assert.ok(graze.head.y < stand.head.y - 0.3, 'grazing: its head down');
  assert.ok(browse.head.y > stand.head.y + 0.03, 'browsing: its head up');
  assert.ok(rear.head.y > stand.head.y + 0.15, 'reared: its head higher still');
  assert.ok(rear.LF.y > 0.3, 'reared: its fore feet off the ground');
  assert.ok(Math.abs(rear.LH.y - stand.LH.y) < 0.04 && Math.abs(rear.LH.z - stand.LH.z) < 0.06, `reared: its hind feet where they stood (${rear.LH.toArray()})`);
});

test('a twig to browse: the nearest shrub’s, the lowest in reach on its four feet, a high one up on its hind legs', () => {
  const S = SPECIES.goat;
  const a = { p: [10, 0, 10], size: 1 };
  const seg = (a0, b0, trunk = false) => ({ a: a0, b: b0, r: 0.05, trunk });
  const w = {
    trees: [
      { kind: 'oak', segs: [seg([13, 0, 10], [13, 4, 10], true), seg([13, 0.6, 10], [12.2, 0.7, 10]), seg([13, 1.4, 10], [12.4, 1.45, 10])] },
      { kind: 'oak', segs: [seg([30, 0, 10], [30, 4, 10], true), seg([30, 0.6, 10], [29, 0.6, 10])] },
    ],
  };
  const low = browseSpot(w, a, S, false);
  assert.ok(low, 'found');
  assert.deepEqual(low.at, [13, 0.6, 10], 'the lowest twig');
  assert.equal(low.rear, false);
  assert.ok(Math.abs(Math.hypot(low.stand[0] - 13, low.stand[2] - 10) - GOAT.herd.standOff * S.shoulder) < 1e-9, 'it stands a head’s reach from it, towards where it was');
  const high = browseSpot(w, a, S, true);
  assert.deepEqual(high.at, [13, 1.4, 10], 'the highest twig in its reach');
  assert.equal(high.rear, true, 'up on its hind legs for it');
  assert.equal(browseSpot({ trees: [w.trees[1]] }, a, S), null, 'none beyond browseR');
  assert.equal(browseSpot({ trees: [] }, a, S), null);
});

test('in a meadow: a herd of goats browses a tree, climbs onto a boulder, keeps finite', () => {
  seed(7);
  const sim = createSimulation({
    world: { size: [60, 12, 60], h: 0.25, ground: 'grass' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [
      { type: 'boulder', params: { size: 2, seed: 11 }, x: 30, z: 26, y: 'auto' },
      { type: 'animal', params: { species: 'goat', count: 4, range: 8, seed: 3 }, x: 30, z: 30 },
    ],
  });
  const w = sim.world;
  assert.equal(w.animals.length, 4);
  const g = w.animals[0];
  const ground = sim.ai.floorAt(g.p[0], g.p[2], 2) ?? 0.25;
  // (the boulder found as somewhere to climb: its top higher than where it stands, within its reach)
  const top = climbSpot(sim, { ...g, p: [30, ground, 29] }, SPECIES.goat);
  assert.ok(top && top[1] - ground >= GOAT.herd.climbMin && Math.hypot(top[0] - 30, top[2] - 26) < 2, `the boulder’s top (${top})`);
  const anims = new Set();
  let up = 0;
  const DT = 0.1;
  for (let t = 0; t < 240; t += DT) {
    w.time = (w.time ?? 0) + DT;
    stepAnimals(sim, DT);
    for (const a of w.animals) {
      anims.add(a.anim);
      up = Math.max(up, a.p[1] - ground);
    }
  }
  for (const a of w.animals) assert.ok([...a.p, a.yaw ?? 0].every(Number.isFinite));
  assert.ok(anims.size >= 3, `its acts: ${[...anims]}`);
  assert.ok(up > GOAT.herd.climbMin, `one climbed up (${up.toFixed(2)} m)`);
});

test('the pasture has its goats by the boulders at the wood’s west end', () => {
  const P = JSON.parse(readFileSync(new URL('../public/examples/scenes/pasture/pasture.scene.json', import.meta.url), 'utf8'));
  const O = P.scene?.objects ?? P.objects;
  const goats = O.filter((o) => o.type === 'animal' && o.params.species === 'goat');
  assert.equal(goats.length, 1);
  const stones = O.filter((o) => o.type === 'boulder' && Math.hypot(o.x - goats[0].x, o.z - goats[0].z) < 8);
  assert.ok(stones.length >= 1, 'something to climb near them');
});
