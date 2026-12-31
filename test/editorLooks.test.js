// PLAN3 HL: the editor's views draw the textured library's looks with the editor stage's copies of the baked layers
// (render/pbr.js pbrDrawsWith: every material() a renderer other than the world's draws, whoever made it), and an
// object's looks (objects/objectLooks.js: the frigate's flags, a figure's variants) picked in 📦 Objects and placed
// as '<id>#<look>' (the Objects' Place, the assistant's placeObject { object, look }).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { objectLooks, lookedId, splitLook, FIGURE_VARIANTS, objectCoats, coatColors, coatPlacement } from '../src/objects/objectLooks.js';

const frigate = JSON.parse(fs.readFileSync(new URL('../public/library/objects/ships/ships/frigate/entry.json', import.meta.url), 'utf8'));

test('objectLooks: the frigate’s flags (entry.looks), the figures’ variants, none for the rest', () => {
  const F = objectLooks(frigate);
  assert.equal(F.kind, 'look');
  assert.equal(F.default, 'spain');
  assert.deepEqual(F.list.map((l) => l.key), Object.keys(frigate.looks.variants));
  assert.equal(F.list.find((l) => l.key === 'britain').label, 'Great Britain');
  const G = objectLooks({ id: 'creatures/animals/gorilla-silverback' });
  assert.equal(G.kind, 'variant');
  assert.equal(G.default, 'silverback');
  assert.ok(G.list.some((l) => l.key === 'female'));
  const D = objectLooks({ id: 'creatures/animals/dog-shepherd' });
  assert.equal(D.default, 'shepherd');
  assert.ok(D.list.some((l) => l.key === 'husky' && /husky/i.test(l.label)));
  assert.equal(objectLooks({ id: 'vehicles/rail/train-car' }), null);
  assert.equal(objectLooks(null), null);
});

test('lookedId and splitLook: <id>#<look>, the default and unknown looks its plain id', () => {
  assert.equal(lookedId(frigate, 'britain'), 'ships/ships/frigate#britain');
  assert.equal(lookedId(frigate, 'spain'), 'ships/ships/frigate', 'the default: its id');
  assert.equal(lookedId(frigate, 'atlantis'), 'ships/ships/frigate', 'not one of its looks');
  assert.equal(lookedId(frigate, null), 'ships/ships/frigate');
  assert.equal(lookedId({ id: 'creatures/animals/gorilla-silverback' }, 'female'), 'creatures/animals/gorilla-silverback#female');
  assert.deepEqual(splitLook('ships/ships/frigate#pirates'), ['ships/ships/frigate', 'pirates']);
  assert.deepEqual(splitLook('frigate'), ['frigate', null]);
});

test('FIGURE_VARIANTS: the figures render/importedModels.js builds a variant of, their lists the figures’ own', async () => {
  const src = fs.readFileSync(new URL('../src/render/importedModels.js', import.meta.url), 'utf8');
  assert.match(src, /FIGURE_VARIANTS/, 'importedModels takes its variant picks from here');
  const ape = fs.readFileSync(new URL('../src/render/apeAnatomy.js', import.meta.url), 'utf8');
  const gor = JSON.parse(ape.match(/const GORILLA = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  assert.deepEqual(FIGURE_VARIANTS['creatures/animals/gorilla-silverback'].list.map((l) => l.key), gor);
  const an = fs.readFileSync(new URL('../src/render/animals.js', import.meta.url), 'utf8');
  const cats = [...an.match(/PARTS_FIGURES = \{([^}]*)\}/)[1].matchAll(/(\w+): 'creatures\/animals\/cat'/g)].map((m) => m[1]);
  assert.deepEqual(FIGURE_VARIANTS['creatures/animals/cat'].list.map((l) => l.key), cats);
  for (const id of Object.keys(FIGURE_VARIANTS)) assert.ok(fs.existsSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url)), id);
});

test('pbrDrawsWith: a material the world made, compiled by the editor stage’s renderer, draws with the stage’s copies', async () => {
  const P = await import('../src/render/pbr.js');
  const world = {}, stage = {};
  const ctx = P.pbrContext(4);
  let fills = 0;
  const R = P.pbrDrawsWith(stage, ctx, () => null);
  const _fill = R.fill;
  R.fill = () => (fills++, _fill());
  const m = P.material('steel');
  assert.equal(m.userData.pbrCtx, undefined, 'made as the world makes it: no context of its own');
  const shaderOf = () => ({ uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <worldpos_vertex>\n#include <beginnormal_vertex>\nvoid main(){}', fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <normal_fragment_maps>\n#include <aomap_fragment>\nvoid main(){}' });
  const sw = shaderOf();
  m.onBeforeCompile(sw, world);
  assert.equal(sw.uniforms.uPbrA, P.PBR_UNIFORMS.uPbrA, 'the world: its own baked layers');
  assert.equal(ctx.wanted.size, 0);
  const ss = shaderOf();
  m.onBeforeCompile(ss, stage);
  assert.equal(ss.uniforms.uPbrA, ctx.uniforms.uPbrA, 'the stage: its copies');
  assert.equal(ss.uniforms.uPbrLRdy, ctx.uniforms.uPbrLRdy);
  assert.ok(ctx.wanted.has(P.PBR.steel), 'its layer asked for');
  assert.equal(fills, 1, 'a fill asked for');
  assert.equal(R.pending, null, 'no world renderer: nothing to read back');
  assert.equal(P.pbrDrawnWith(stage), R);
  assert.equal(P.pbrDrawnWith(world), null);
  // (a material given its own context keeps it, whoever draws it)
  const own = P.pbrContext(4);
  const m2 = P.material('brick', { context: own });
  const s2 = shaderOf();
  m2.onBeforeCompile(s2, stage);
  assert.equal(s2.uniforms.uPbrA, own.uniforms.uPbrA);
  assert.equal(P.pbrStageContext(), P.pbrStageContext(), 'one stage context');
});

test('the editor stage registers its renderer; the Objects panel and stage carry the look picker', () => {
  const st = fs.readFileSync(new URL('../src/render/stage.js', import.meta.url), 'utf8');
  assert.match(st, /pbrDrawsWith\(r, pbrStageContext\(\)/);
  const lt = fs.readFileSync(new URL('../src/objects/layerTextures.js', import.meta.url), 'utf8');
  assert.match(lt, /pbrStageContext\(\)/, 'the Objects’ patterns: the same copies');
  const pn = fs.readFileSync(new URL('../src/objects/panel.js', import.meta.url), 'utf8');
  assert.match(pn, /'objLook'/);
  assert.match(pn, /o\.place\?\.\(D\.entry, D\.look[,)]/);
  const os = fs.readFileSync(new URL('../src/objects/stage.js', import.meta.url), 'utf8');
  assert.match(os, /onLook: \(E, key\)/);
  const lib = fs.readFileSync(new URL('../src/objects/library.js', import.meta.url), 'utf8');
  assert.match(lib, /lookFiles\.has\(f\.name\)/, 'a look’s map is not the object’s photo (the frigate’s flags over her whole hull)');
});

test('placing in a look: the Objects’ Place and the assistant’s placeObject { object, look } write <id>#<look>', async () => {
  const { registerEntries } = await import('../src/objects/modelLibrary.js');
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  const { Editor } = await import('../src/editor/editor.js');
  const { TOOLS, checkArgs } = await import('../src/editor/assistantTools.js');
  registerEntries([{ ...frigate, shape: { min: [-1, 0, -1], max: [1, 2, 1], cell: 0.5, n: [4, 4, 4], cells: '', size: [2, 2, 2] } }]);
  const objects = [{ type: 'ground', params: { width: 40, depth: 40 }, x: 20, z: 20 }];
  const ed = Object.assign(Object.create(Editor.prototype), { ctx: { scene: { world: { size: [40, 10, 40] }, objects }, view: {} }, undo: [], redo: [], sel: -1 });
  ed.snapshot = () => ed.undo.push(JSON.stringify(objects));
  ed.rebuild = () => {};
  ed.selectNode = () => {};
  ed.setMode = async () => {};
  ed.setHint = () => {};
  ed.entries = (S = ed.ctx.scene) => S.objects.map((node, i) => ({ id: i, node }));
  await ed.placeObject(frigate, 'britain');
  assert.equal(objects.at(-1).params.id, 'ships/ships/frigate#britain');
  await ed.placeObject(frigate, null);
  assert.equal(objects.at(-1).params.id, 'ships/ships/frigate');
  assert.deepEqual(checkArgs(TOOLS.find((t) => t.name === 'placeObject').input, { object: 'frigate', look: 'pirates', x: 1, z: 2 }), []);
  const api = new AssistantApi(ed, { storage: null });
  api.entries = ed.entries;
  api.groundY = () => 0;
  for (const [a, want] of [
    [{ object: 'ships/ships/frigate', look: 'pirates' }, 'ships/ships/frigate#pirates'],
    [{ object: 'ships/ships/frigate#france' }, 'ships/ships/frigate#france'],
    [{ object: 'ships/ships/frigate' }, 'ships/ships/frigate'],
  ]) {
    const P = await api.call('placeObject', { ...a, x: 5, z: 6 });
    assert.equal(P.preview, true, P.error);
    const A = await api.call('applyPreview', { previewId: P.previewId });
    assert.equal(A.applied, true, A.error);
    assert.equal(objects.at(-1).params.id, want);
  }
  assert.match((await api.call('placeObject', { object: 'ships/ships/frigate', look: 'atlantis', x: 1, z: 1 })).error, /no look "atlantis".*britain/);
});

test('placedModel keeps a patched material (a dog’s fur, a library look): three’s clone drops its patches', async () => {
  const THREE = await import('three');
  const { placedModel } = await import('../src/models/meshTools.js');
  const { patchShader, patchesOf } = await import('../src/render/shaderPatch.js');
  const fur = new THREE.MeshStandardMaterial();
  patchShader(fur, 'dogs:39', function () {});
  const plain = new THREE.MeshStandardMaterial({ metalness: 1 });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(), fur), new THREE.Mesh(new THREE.BoxGeometry(), plain));
  const ms = [];
  placedModel(g, { id: 't', name: 't', parts: [], transform: {} }).traverse((o) => o.isMesh && ms.push(o.material));
  assert.equal(ms[0], fur, 'the patched one as it is');
  assert.deepEqual(patchesOf(ms[0]), ['dogs:39']);
  assert.notEqual(ms[1], plain, 'the others its own copies');
  assert.equal(ms[1].metalness, 0.4);
});

test('FEAT-275: a creature’s coats are its looks in 📦 Objects: listed, tinted on the stage, placed as the animal in it', async () => {
  const tiger = JSON.parse(fs.readFileSync(new URL('../public/library/objects/creatures/animals/tiger/entry.json', import.meta.url), 'utf8'));
  const C = objectCoats(tiger);
  assert.deepEqual(C.list.map((l) => [l.key, l.species]), [['tiger', 'tiger'], ['leopard', 'leopard']]);
  assert.equal(C.default, 'tiger');
  assert.equal(objectCoats(frigate), null, 'no coats: none');
  const cat = JSON.parse(fs.readFileSync(new URL('../public/library/objects/creatures/animals/cat/entry.json', import.meta.url), 'utf8'));
  assert.deepEqual(objectCoats(cat).list.map((l) => l.key), ['tabby', 'black', 'ginger', 'white']);
  assert.ok(objectLooks(cat), 'the cat keeps its figure’s variants beside its coats');
  const tint = coatColors(cat, 'ginger');
  assert.equal(tint.Trunk, cat.coats.ginger.groom.regions.trunk.root);
  assert.equal(tint.Eyes, undefined, 'its eyes not tinted');
  assert.deepEqual(coatPlacement(tiger, 'leopard'), { species: 'leopard', coat: 'leopard', body: tiger.id });
  // the Objects' Place in a coat: the animal of its species in it
  const { registerEntries } = await import('../src/objects/modelLibrary.js');
  const { Editor } = await import('../src/editor/editor.js');
  registerEntries([{ ...tiger, shape: { min: [-1, 0, -1], max: [1, 2, 1], cell: 0.5, n: [4, 4, 4], cells: '', size: [2, 2, 2] } }]);
  const objects = [];
  const ed = Object.assign(Object.create(Editor.prototype), { ctx: { scene: { world: { size: [40, 10, 40] }, objects }, view: {} }, undo: [], redo: [], sel: -1 });
  Object.assign(ed, { snapshot() {}, rebuild() {}, selectNode() {}, async setMode() {}, setHint() {} });
  await ed.placeObject(tiger, null, 'leopard');
  assert.equal(objects.at(-1).type, 'animal');
  assert.equal(objects.at(-1).params.species, 'leopard');
  assert.equal(objects.at(-1).params.coat, 'leopard');
  assert.equal(objects.at(-1).params.body, tiger.id);
  const pn = fs.readFileSync(new URL('../src/objects/panel.js', import.meta.url), 'utf8');
  assert.match(pn, /'objCoat'/, 'the panel’s coat picker');
});
