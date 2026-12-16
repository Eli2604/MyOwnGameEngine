// FEAT-180 (PLAN3 GS): animal species as presets of the groom, as data (public/examples/grooms/species.groom.json),
// opened and brushed in Groom, kept for a species and drawn on its animals by the renderer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { SPECIES, COATS } from '../src/models/animal.js';
import { CREATURE_REGIONS, normalizeGroom } from '../src/sim/groom.js';
import { BUILTIN_GROOM_PRESETS, normalizePresetsFile, speciesPreset, keepGroomPreset, forgetGroomPreset, groomPresetOf, keptGroomPresets, groomPresetsFile, coatOfSpecies, reloadGroomPresets, GROOM_PRESETS_KEY } from '../src/sim/groomPresets.js';
import { speciesGroomPreset } from '../src/rig/rigWorkbench.js';

const doc = installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

test('the species presets are a file: every species and coat, its coat and markings as region fields', () => {
  const file = JSON.parse(readFileSync(new URL('../public/examples/grooms/species.groom.json', import.meta.url), 'utf8'));
  assert.equal(file.format, 'fireSim.groomPresets');
  const keys = Object.keys(BUILTIN_GROOM_PRESETS);
  assert.equal(keys.length, Object.keys(file.presets).length, 'every preset of the file reads');
  for (const sp of Object.keys(SPECIES)) for (const c of (SPECIES[sp].coats ?? []).filter((k) => COATS[k])) assert.ok(BUILTIN_GROOM_PRESETS[`${sp}/${c}`], `${sp}/${c}`);
  const fox = speciesPreset('fox', 'fox', memory());
  assert.equal(fox.kept, false);
  assert.deepEqual(Object.keys(fox.groom.regions).sort(), [...CREATURE_REGIONS].sort());
  assert.match(fox.groom.regions.trunk.root, /^#[0-9a-f]{6}$/);
  const tiger = Object.values(BUILTIN_GROOM_PRESETS).find((p) => p.groom.regions.trunk.pattern && p.groom.regions.trunk.pattern !== 'none');
  assert.ok(tiger?.groom.regions.trunk.patCol, 'a coat with markings has them as a pattern and its colour');
  // the workbench reads them (no look in code)
  assert.deepEqual(speciesGroomPreset('fox', 'fox').groom, BUILTIN_GROOM_PRESETS['fox/fox'].groom);
  // unknown species dropped; a coat it has not: its first
  const n = normalizePresetsFile({ presets: { 'unicorn/x': { groom: { regions: { trunk: { len: 0.1 } } } }, 'fox/nope': { groom: { regions: { trunk: { len: 0.1 } } } } } });
  assert.deepEqual(Object.keys(n.presets), [`fox/${coatOfSpecies('fox', null)}`]);
});

test('kept for a species and coat: drawn for its animals; forgotten; written as a file', () => {
  const S = memory();
  reloadGroomPresets();
  assert.equal(groomPresetOf('cat', 'ginger', S), null, 'none kept: the coat of code');
  const g = normalizeGroom({ regions: { trunk: { pattern: 'stripes', patCol: '#202020', root: '#c08040' } } }, 'animal');
  keepGroomPreset('cat', 'ginger', g, S);
  assert.deepEqual(groomPresetOf('cat', 'ginger', S), g);
  assert.equal(groomPresetOf('cat', 'auto', S), SPECIES.cat.coats[0] === 'ginger' ? g : null, 'auto: the species first coat');
  assert.equal(speciesPreset('cat', 'ginger', S).kept, true);
  // read again from storage (another page)
  reloadGroomPresets();
  assert.deepEqual(groomPresetOf('cat', 'ginger', S), g, 'kept in storage');
  assert.ok(JSON.parse(S.getItem(GROOM_PRESETS_KEY)).presets['cat/ginger']);
  assert.equal(keptGroomPresets(S).length, 1);
  assert.deepEqual(groomPresetsFile(S).presets['cat/ginger'].groom, g, 'the file has the kept one over the project’s');
  assert.ok(forgetGroomPreset('cat', 'ginger', S));
  assert.equal(groomPresetOf('cat', 'ginger', S), null);
  assert.throws(() => keepGroomPreset('unicorn', 'x', g, S));
  reloadGroomPresets();
});

test('the renderer draws a kept preset on every animal of that species without a groom of its own', async () => {
  const S = memory();
  globalThis.localStorage = S;
  reloadGroomPresets();
  const { AnimalRenderer } = await import('../src/render/animals.js');
  const root = new THREE.Scene();
  const AR = new AnimalRenderer(root);
  const own = normalizeGroom({ regions: { trunk: { pattern: 'spots', patCol: '#101010' } } }, 'animal');
  const animals = [
    { p: [0, 0, 0], species: 'cat', coat: 'ginger', size: 1 },
    { p: [2, 0, 0], species: 'cat', coat: 'ginger', size: 1, groom: own },
  ];
  const eye = new THREE.Vector3(1, 1, 3);
  AR.update({ animals }, 0, 0.016, eye);
  const fur = (a) => AR.figs.get(a).shells[0].material.userData.furU.uMarkKind.value;
  const before = fur(animals[0]);
  // kept: stripes for the ginger cats; the one with its own groom keeps its spots
  keepGroomPreset('cat', 'ginger', normalizeGroom({ regions: { trunk: { pattern: 'stripes', patCol: '#202020' } } }, 'animal'), S);
  const t0 = performance.now();
  AR.update({ animals }, 0.1, 0.016, eye);
  const ms = performance.now() - t0;
  assert.equal(fur(animals[0]), 1, 'stripes from the kept preset');
  assert.notEqual(fur(animals[1]), 1, 'its own groom first');
  // forgotten: back to the coat of code
  forgetGroomPreset('cat', 'ginger', S);
  AR.update({ animals }, 0.2, 0.016, eye);
  assert.equal(fur(animals[0]), before);
  // each frame after: no re-groom (the same object compared)
  const F = AR.figs.get(animals[0]);
  const g0 = F.groomed;
  AR.update({ animals }, 0.3, 0.016, eye);
  assert.equal(F.groomed, g0);
  assert.ok(ms < 2000, `re-groomed in ${ms.toFixed(0)} ms`);
  delete globalThis.localStorage;
  reloadGroomPresets();
});

test('Groom on an animal: Use the preset, brush, Save as species preset, Forget', async () => {
  const S = memory();
  globalThis.localStorage = S;
  reloadGroomPresets();
  const { openCreatureGroom } = await import('../src/rig/groomPanel.js');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  const controls = { target: new THREE.Vector3(0, 0, 0), enabled: true, update() {} };
  const canvas = doc.createElement('canvas');
  const A = { name: 'Tom', kind: 'animal', animal: { species: 'cat', coat: 'ginger', size: 1, groom: null } };
  const saved = [];
  const G = await openCreatureGroom({ renderer: { domElement: canvas }, camera, controls, scene, A, setGroom: (g) => saved.push(g) });
  const box = doc.createElement('div');
  G.draw(box);
  const q = (id) => box.querySelector(`[data-id="${id}"]`);
  assert.ok(q('groomPresetUse') && q('groomPresetKeep'), 'the preset’s buttons');
  assert.equal(q('groomPresetForget'), null, 'nothing kept yet');
  q('groomPresetUse').click();
  const P = BUILTIN_GROOM_PRESETS['cat/ginger'];
  assert.equal(saved.at(-1).regions.trunk.root, P.groom.regions.trunk.root, 'its coat in the regions, saved with the agent');
  q('groomPresetKeep').click();
  assert.equal(groomPresetOf('cat', 'ginger', S).regions.trunk.root, P.groom.regions.trunk.root, 'kept for the species');
  assert.ok(q('groomPresetForget'));
  q('groomPresetForget').click();
  assert.equal(groomPresetOf('cat', 'ginger', S), null);
  G.close();
  delete globalThis.localStorage;
  reloadGroomPresets();
});
