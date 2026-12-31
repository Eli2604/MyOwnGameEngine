// FEAT-200 (PLAN3 GY): the dogs, the cats, the squirrel, the rabbit, the mouse, the birds and the snakes drawn from their figure files
// (render/partFigures.js: bodies of parts, each part once at the unit size, every breed, species and coat a variant),
// not built by code (render/dogs.js, render/animals.js read them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { SPECIES } from '../src/files/creatures.js';
import { BREEDS } from '../src/files/creatures.js';
import { readFigure, checkFigure } from '../src/objects/figureFile.js';
import { partFigure, buildParts, lin } from '../src/render/partFigures.js';
import { buildDog, poseDog, DOG_FIGURE, DogRenderer } from '../src/render/dogs.js';
import { buildAnimal, poseAnimal, mergeCreature, PARTS_FIGURES, partsFigureOf, AnimalRenderer } from '../src/render/animals.js';

const BIRDS = Object.keys(SPECIES).filter((k) => SPECIES[k].kind === 'bird');
const SNAKES = Object.keys(SPECIES).filter((k) => SPECIES[k].kind === 'snake');

const dir = (id) => new URL(`../public/library/objects/${id}/`, import.meta.url);
const file = (id, name) => new Uint8Array(readFileSync(new URL(name, dir(id))));
const entry = (id) => JSON.parse(readFileSync(new URL('entry.json', dir(id)), 'utf8'));
// (a variant written as another's: { as: key })
const variant = (F, k) => (F.data.variants[k]?.as ? F.data.variants[F.data.variants[k].as] : F.data.variants[k]);
const box = (F) => {
  F.root.updateMatrixWorld(true);
  const b = new THREE.Box3();
  F.root.traverse((o) => o.isMesh && o.visible && b.union(new THREE.Box3().setFromObject(o)));
  return b.getSize(new THREE.Vector3());
};

test('each figure of parts is whole, beside its library object and listed in its entry', () => {
  for (const id of new Set([DOG_FIGURE, ...Object.values(PARTS_FIGURES), ...[...BIRDS, ...SNAKES].map(partsFigureOf)])) {
    const bytes = file(id, 'figure.glb');
    assert.deepEqual(checkFigure(bytes), [], id);
    const F = readFigure(bytes);
    assert.equal(F.data.kind, 'parts', id);
    assert.ok(F.data.variants[F.data.default], `${id}: its default a variant`);
    for (const [k, V] of Object.entries(F.data.variants)) {
      if (V.as) {
        assert.ok(F.data.variants[V.as]?.nodes, `${id} ${k}: the same as ${V.as}`);
        continue;
      }
      assert.equal(V.nodes[0].p, -1, `${id} ${k}: its root first`);
      for (const N of V.nodes) {
        assert.ok(N.p < V.nodes.indexOf(N), `${id} ${k}: a parent before its child`);
        if (N.g != null) assert.ok(F.geometries[N.g] && V.materials[N.m], `${id} ${k}: a part's geometry and material`);
      }
    }
    assert.ok(entry(id).files.some((f) => f.name === 'figure.glb'), `${id}: figure.glb in its entry`);
  }
});

test('one mesh a shape: the shepherd, Malinois, husky and wolf share every part; the Labrador only its ears its own', () => {
  const F = partFigure(DOG_FIGURE);
  assert.ok(F, 'read at once in node');
  for (const b of Object.keys(BREEDS)) assert.ok(F.data.variants[b], b);
  const parts = (b) => variant(F, b).nodes.filter((n) => n.g != null).map((n) => n.g);
  for (const b of ['malinois', 'husky', 'wolf']) assert.deepEqual(parts(b), parts('shepherd'), b);
  const own = new Set(parts('labrador').filter((g) => !parts('shepherd').includes(g)));
  assert.equal(own.size, 1, 'its drop ear');
  // (the husky's curled tail: its carriage, not its shape)
  assert.notDeepEqual(variant(F, 'husky').nodes.map((n) => n.r), variant(F, 'shepherd').nodes.map((n) => n.r));
  // (the tiger and the leopard: one shape; the lion his mane besides)
  const C = partFigure('creatures/animals/cat');
  const cp = (k) => variant(C, k).nodes.filter((n) => n.g != null).map((n) => n.g);
  assert.deepEqual(cp('leopard|leopard'), cp('tiger|tiger'));
  assert.equal(cp('lion|lion').length, cp('tiger|tiger').length + 1);
  // (no copies of the same mesh left in the library)
  for (const id of ['creatures/animals/dog-husky', 'creatures/animals/dog-malinois', 'creatures/animals/dog-wolf', 'creatures/animals/leopard']) assert.ok(!existsSync(dir(id)), `${id} is the shape of another`); // libraryLayout:keep
});

test('drawn at its size: a dog of a breed by its withers, a cat by its shoulder, the fur as long whatever the size', () => {
  const a = buildDog('wolf', 1), b = buildDog('wolf', 1.25);
  const ra = box(a), rb = box(b);
  assert.ok(Math.abs(rb.z / ra.z - 1.25) < 0.02, 'a bigger wolf');
  assert.ok(Math.abs(box(buildDog('malinois', 1)).z / box(buildDog('shepherd', 1)).z - BREEDS.malinois.withers / BREEDS.shepherd.withers) < 0.03, 'a Malinois smaller than a shepherd');
  assert.equal(a.mats[0].userData.fur.furLen, b.mats[0].userData.fur.furLen, 'the fur not scaled');
  assert.equal(a.legs.LF.L1, 0.24 * a.s);
  const t = buildAnimal('tiger'), l = buildAnimal('leopard');
  assert.ok(Math.abs(box(l).z / box(t).z - SPECIES.leopard.shoulder / SPECIES.tiger.shoulder) < 0.02, 'the leopard the tiger’s shape at its size');
  assert.equal(lin([0.01, 0.5], 2), 1.01);
  assert.equal(lin({ l: [0.01, 0.5] }, 2), 1.01);
  // (a fur's numbers all numbers: its pattern's scale grows with the size, kept as { l } in the file)
  for (const sp of ['cat', 'tiger', 'squirrel'])
    buildAnimal(sp).root.traverse((o) => {
      const f = o.material?.userData?.fur;
      if (f) for (const k of ['furLen', 's', 'density', 'axis', 'off']) assert.equal(typeof f[k], 'number', `${sp} fur ${k}`);
    });
});

test('every one builds from its file, poses and merges as before; a coat it has not: its default colours, no shape of a coat', () => {
  for (const b of Object.keys(BREEDS)) {
    const F = buildDog(b, 1);
    for (const anim of ['stand', 'walk', 'sit', 'howl', 'bite']) poseDog(F, { anim, speed: anim === 'walk' ? 1.2 : 0 }, 0.4, 0.05);
    mergeCreature(F);
    // (WP-ANIMALHEADS2: its close face's draws of their own besides, hidden past the close rungs: render/creatureFace.js)
    const face = F.faceDraws?.length ?? 0;
    assert.ok(F.merged.length - face >= 2 && F.merged.length - face <= 4, `${b}: ${F.merged.length} draws (${face} its close face's)`);
    assert.ok(F.ears.length === 2 && F.tail.length === 3 && F.legs.RH.low.isObject3D);
  }
  for (const sp of Object.keys(PARTS_FIGURES)) {
    const F = buildAnimal(sp, undefined, 1);
    for (const anim of ['stand', 'walk', 'sit', 'lie']) poseAnimal(F, { species: sp, anim, speed: anim === 'walk' ? 0.6 : 0, p: [0, 0, 0], yaw: 0 }, 0.4, 0.05);
    mergeCreature(F);
    for (const m of F.merged) for (const v of m.geometry.attributes.position.array) assert.ok(Number.isFinite(v));
  }
  const tufts = (c) => buildAnimal('squirrel', c, 1).root.children.length && variant(partFigure('creatures/animals/squirrel'), `squirrel|${c}`)?.nodes.length;
  assert.ok(tufts('red') > variant(partFigure('creatures/animals/squirrel'), 'squirrel|grey').nodes.length, 'a red squirrel’s tufts');
  assert.ok(buildAnimal('squirrel', 'nonsense', 1), 'a coat it has not');
  const P = buildParts(partFigure('creatures/animals/mouse'), 'mouse|*', 2);
  assert.ok(P.root.isObject3D && P.refs.legs.LF.L1 > 0);
});

test('the renderers draw them once their files are in; the scene waits for them', () => {
  const g = new THREE.Group();
  const D = new DogRenderer(g);
  const world = { dogs: [{ p: [0, 0, 0], breed: 'husky', size: 1, anim: 'stand' }], animals: [{ species: 'cat', p: [2, 0, 0], anim: 'stand', size: 1 }] };
  assert.equal(D.filesReady(world), true);
  D.update(world, 0, 0.05);
  assert.equal(D.figs.size, 1);
  const A = new AnimalRenderer(g);
  assert.equal(A.filesReady(world), true);
  A.update(world, 0, 0.05);
  assert.equal(A.figs.size, 1);
});

test('the birds and the snakes from their files: a file a species, its coats and sexes its variants; no code makes them', () => {
  assert.ok(BIRDS.length >= 11 && SNAKES.length === 2);
  for (const sp of BIRDS) {
    const id = partsFigureOf(sp);
    const F = partFigure(id);
    assert.ok(F, sp);
    // (a bird on another's figure, WP-BIRDS3: the magpie on the crow's, the mallard on the gull's: its coats that figure's any-coat variants)
    if (SPECIES[sp].figure) assert.ok(F.data.variants['*|0'] && F.data.variants['*|1'], `${sp}: on ${SPECIES[sp].figure}'s figure`);
    else for (const c of SPECIES[sp].coats) assert.ok(F.data.variants[`${c}|0`] && F.data.variants[`${c}|1`], `${sp} ${c}`);
    for (const male of [false, true]) {
      const B = buildAnimal(sp, undefined, 1, { male, winter: 0 });
      for (const anim of ['stand', 'walk', 'fly', 'perch']) poseAnimal(B, { species: sp, anim, speed: anim === 'walk' ? 0.5 : 0, p: [0, 0, 0], yaw: 0 }, 0.4, 0.05);
      assert.equal(B.kind, 'bird');
      B.root.traverse((o) => o.isMesh && assert.ok(o.geometry.attributes.position.count > 0));
    }
    const a = box(buildAnimal(sp, undefined, 1, {})), b = box(buildAnimal(sp, undefined, 2, {}));
    assert.ok(Math.abs(b.x / a.x - 2) < 0.05, `${sp}: drawn × its size`);
  }
  for (const sp of SNAKES) {
    const id = partsFigureOf(sp);
    const S = buildAnimal(sp, undefined, 1);
    assert.equal(S.kind, 'snake');
    for (let t = 0; t < 4; t++) poseAnimal(S, { species: sp, anim: 'slither', speed: 0.3, p: [t * 0.1, 0, 0], yaw: 0 }, t * 0.3, 0.05);
    for (const v of S.mesh.geometry.attributes.position.array) assert.ok(Number.isFinite(v));
    assert.ok(buildAnimal(sp, 'nonsense', 1), 'a coat it has not');
  }
  // (the renderer asks for them and the scene waits for them)
  const A = new AnimalRenderer(new THREE.Group());
  const world = { animals: [{ species: 'owl', p: [0, 2, 0], anim: 'perch', size: 1 }, { species: 'adder', p: [1, 0, 0], anim: 'slither', size: 1 }] };
  assert.equal(A.filesReady(world), true);
  A.update(world, 0, 0.05);
  assert.equal(A.figs.size, 2);
});

test('an old breed or species copy opens as its look of the shared figure (layout: <id>#<variant>)', async () => {
  const ids = await import('../src/objects/libraryIds.js');
  const { registerEntries, getEntry } = await import('../src/objects/modelLibrary.js');
  const { loadImportedModel } = await import('../src/render/importedModels.js');
  const saved = ids.renameObjectIds({ objects: [{ id: 'example-dog-husky' }, { id: 'creatures/animals/leopard' }] }); // libraryLayout:keep
  assert.deepEqual(saved.objects.map((o) => o.id), ['creatures/animals/dog-shepherd#husky', 'creatures/animals/cat#leopard']);
  for (const id of ['creatures/animals/dog-shepherd', 'creatures/animals/cat']) registerEntries([entry(id)]);
  assert.equal(getEntry('creatures/animals/dog-shepherd#husky')?.id, 'creatures/animals/dog-shepherd');
  const size = (g) => new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
  const husky = await loadImportedModel(saved.objects[0].id), wolf = await loadImportedModel('example-dog-wolf'); // libraryLayout:keep
  // (its coat: its fur's (its pattern, colours: the fur material's own) and its plain parts' colours)
  const colours = (g) => { const c = new Set(); g.traverse((o) => o.isMesh && [o.material].flat().forEach((m) => c.add(JSON.stringify(m.userData?.fur ?? null) + m.color?.getHex?.() + JSON.stringify(Object.values(m.uniforms ?? m.userData?.uniforms ?? {}).map((u) => u?.value?.isColor ? u.value.getHex() : null))))); return [...c].sort().join(); };
  assert.notEqual(colours(husky), colours(wolf), 'each its breed’s coat');
  const malinois = await loadImportedModel('example-dog-malinois'); // libraryLayout:keep
  assert.ok(Math.abs(size(wolf).z / size(malinois).z - BREEDS.wolf.withers / BREEDS.malinois.withers) < 0.05, 'each at its breed’s size');
  assert.ok(Math.abs(new THREE.Box3().setFromObject(wolf).min.y) < 1e-6, 'its feet at 0');
  const leopard = await loadImportedModel(saved.objects[1].id);
  assert.ok(size(leopard).y > 0.3, 'a leopard drawn');
  // (an ape's build: its figure's sculpt prims, sculpted, FEAT-200)
  for (const id of ['creatures/animals/gorilla-silverback', 'creatures/animals/chimpanzee']) registerEntries([entry(id)]);
  const silverback = await loadImportedModel('creatures/animals/gorilla-silverback#silverback'), young = await loadImportedModel('creatures/animals/gorilla-silverback#young');
  const chimp = await loadImportedModel('creatures/animals/chimpanzee#chimpanzeeYoung');
  assert.ok(size(silverback).y > 1.5 && size(young).y < size(silverback).y && size(chimp).y > 0.8, `the builds: ${size(silverback).y}, ${size(young).y}, ${size(chimp).y}`);
  assert.ok(Math.abs(new THREE.Box3().setFromObject(young).min.y) < 1e-6, 'its feet at 0');
});

test('the phoenix from its figure: each feather shape once, each feather its own seed (made by a seeded generator)', async () => {
  const { PHOENIX_FIGURE, PhoenixRenderer } = await import('../src/render/phoenix.js');
  const bytes = file(PHOENIX_FIGURE, 'figure.glb');
  assert.deepEqual(checkFigure(bytes), []);
  const F = readFigure(bytes);
  const feathers = F.data.variants.phoenix.nodes.filter((n) => n.seed != null);
  assert.equal(feathers.length, 70);
  assert.ok(feathers.every((n) => n.seed >= 0 && n.seed < 1) && new Set(feathers.map((n) => n.seed)).size === 70, 'a seed each');
  assert.ok(new Set(feathers.map((n) => n.g)).size < 25, 'a feather shape a length and width, stored once');
  assert.ok(entry(PHOENIX_FIGURE).files.some((f) => f.name === 'figure.glb'));
  const R = new PhoenixRenderer(new THREE.Group(), null);
  assert.equal(R.filesReady({ phoenixes: [{}] }), true);
  const b = R.build();
  assert.ok(b.g.isObject3D && b.ash.isMesh && b.wings.length === 2 && b.tips.length > 4);
  let n = 0;
  // (its parts' own: the feathers drawn together are one skinned mesh over them, FEAT-208 render/phoenix.js phoenixSkin)
  b.g.traverse((o) => o.isMesh && !o.isSkinnedMesh && o.geometry.getAttribute('aSeed') && n++);
  assert.equal(n, 70);
});

test('the dragon from its figure: its parts once at k = 1, its body’s fixed data; built and posed finite at its size, no code makes its object', async () => {
  const { DRAGON_FIGURE, DragonRenderer } = await import('../src/render/dragon.js');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const bytes = file(DRAGON_FIGURE, 'figure.glb');
  assert.deepEqual(checkFigure(bytes), []);
  const F = readFigure(bytes);
  for (const v of ['head', 'footFL', 'footHR', 'legF', 'legH', 'wingL', 'wingR']) assert.ok(F.data.variants[v], v);
  const B = F.data.body;
  assert.equal(B.ring.length, B.RS + 1);
  assert.equal(B.radius.length, B.rings);
  assert.ok(F.data.membrane.index.length % 3 === 0 && F.data.membrane.colours.length === F.data.membrane.vertices);
  assert.ok(entry(DRAGON_FIGURE).files.some((q) => q.name === 'figure.glb'));
  // (built and posed: stand-in materials, no canvas in node)
  const sim = createSimulation({ world: { size: [60, 3, 60], h: 0.4, ground: 'soil' }, objects: [{ type: 'dragon', params: { start: 'ground', length: 8 }, x: 30, z: 30, rotation: 90 }], noFire: true });
  const w = sim.world;
  const R = new DragonRenderer(new THREE.Group(), null);
  const K = ['skin', 'body', 'fin', 'mouth', 'tooth', 'claw', 'horn', 'tongue', 'eye'];
  R.mats = { bronze: { pal: { back: '#1d3830', flank: '#7d6d3e', belly: '#ddd6bd', fin: '#4f3a22', ray: '#1e140a' }, ...Object.fromEntries(K.map((k) => [k, new THREE.MeshBasicMaterial({ name: k })])) } };
  R.mats.bronze.body.userData.glow = { value: 0 };
  R.stainTex = new THREE.Texture();
  w.dragons[0].colours = 'bronze';
  assert.equal(R.filesReady(w), true);
  for (let i = 0; i < 20; i++) {
    w.time += 0.05;
    sim.dragonAI.step(0.05);
    R.update(w, w.time, 0.05);
  }
  const f = R.figures[0];
  assert.ok(f && f.legs.length === 4 && f.wings.length === 2 && f.head.jaw, 'its parts');
  let n = 0, teeth = 0;
  R.scene.updateMatrixWorld(true);
  R.scene.traverse((o) => {
    if (!o.isMesh) return;
    n++;
    // (WP-ISLEFRAMES: its still head parts one mesh a parent and material, render/mergeStill.js: 'parts ×52')
    if (o.material?.name === 'tooth') teeth += Number(/×(\d+)$/.exec(o.name)?.[1] ?? 1);
    for (const v of o.geometry.attributes.position.array) assert.ok(Number.isFinite(v));
  });
  assert.ok(n > 20, `${n} meshes`);
  assert.ok(teeth >= 98, `${teeth} teeth`);
  // (its size: the head as long as PLAN.head × k)
  assert.ok(Math.abs(f.head.L - 1.25 * w.dragons[0].k) < 1e-9);
});

test('a figure that failed stays given up on while it is asked again: a scene said ready does not flip to files: false every retry (WP-M)', async () => {
  const { partFigure: get, partFigureSettled, figuresPending } = await import('../src/objects/figureCache.js');
  const id = 'creatures/none/no-such-figure';
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(get(id), null);
    assert.equal(partFigureSettled(id), false, 'asked: coming');
    assert.deepEqual(figuresPending().map((f) => f.id), [id], 'named while it is out (the files status: filesPending)');
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(partFigureSettled(id), true, 'failed: given up on');
    assert.deepEqual(figuresPending(), [], 'given up on: not waited on');
    // past the retry time: asked again; given up on still while that is out
    const now = Date.now;
    Date.now = () => now() + 6000;
    try {
      assert.equal(get(id), null);
      assert.equal(partFigureSettled(id), true, 'retrying: still given up on');
    } finally {
      Date.now = now;
    }
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(partFigureSettled(id), true, 'failed again');
  } finally {
    console.warn = warn;
  }
});

test('creatures a placed prop makes at the sim’s first step, and the insects: their files asked for and waited on from the start, each read once (FEAT-223: the fantasy scene said ready, then files: false)', async () => {
  const G = () => new THREE.Group();
  const { partFigureSettled, partFigure: fig } = await import('../src/objects/figureCache.js');
  const { InsectRenderer, INSECTS_FIGURE, insectsWanted } = await import('../src/render/insects.js');
  const { MonkeyRenderer } = await import('../src/render/monkeys.js');
  const { monkeyFigureOf } = await import('../src/render/monkeyAnatomy.js');
  const { ApeRenderer } = await import('../src/render/apes.js');
  const { APE_FIGURES } = await import('../src/render/apeAnatomy.js');
  const { GiantSpiderRenderer, SPIDER_FIGURE } = await import('../src/render/giantSpider.js');
  const { KrakenRenderer, krakenModel } = await import('../src/render/kraken.js');
  // a world as built, before its first step: the props placed, nothing made of them yet; trees (ants), flowers (bees)
  const w = {
    trees: [{}],
    props: [
      { type: 'monkeys', p: [0, 0, 0], params: { species: 'capuchin', coat: 'auto' } },
      { type: 'apes', p: [0, 0, 0], params: { species: 'chimpanzee' } },
      { type: 'giantSpider', p: [0, 0, 0], params: {} },
      { type: 'kraken', p: [0, 0, 0], params: {} },
    ],
  };
  assert.ok(insectsWanted(w) && !insectsWanted({}) && insectsWanted({ props: [{ type: 'village', kind: 'hive' }] }));
  for (const R of [InsectRenderer, MonkeyRenderer, ApeRenderer, GiantSpiderRenderer]) assert.equal(new R(G()).filesReady(w), true, `${R.name}: node reads the figure at once`);
  for (const id of [INSECTS_FIGURE, monkeyFigureOf('capuchin'), APE_FIGURES.chimpanzee, SPIDER_FIGURE]) {
    assert.ok(partFigureSettled(id), `${id} asked for before its creatures are made`);
    assert.equal(fig(id), fig(id), `${id}: one read`);
  }
  const K = new KrakenRenderer(G());
  assert.equal(K.filesReady(w), false, 'the kraken’s look asked for and waited on before it is made');
  await krakenModel();
  assert.equal(K.filesReady(w), true, 'the kraken’s look in');
  assert.equal(krakenModel(), krakenModel(), 'the kraken’s look: one load');
  // made: the prop's own (pr.troop, pr.spider, pr.kraken) no longer counted; nothing placed: nothing waited on
  for (const R of [MonkeyRenderer, ApeRenderer, GiantSpiderRenderer, KrakenRenderer]) assert.equal(new R(G()).filesReady({ props: [] }), true);
});
