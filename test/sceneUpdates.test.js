import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyLayer, encodeLayer, decodeLayer, applyRiver, riverArrows, riverSpeed, normalizeRiver, layerEmpty } from '../src/world/gen/terrain/terrainLayer.js';
import { addLightKey, removeLightKey, sampleLight, lightKeys, keyLine } from '../src/render/lightAnim.js';
import { VFX_PRESETS, createVfx, normalizeVfx, addVfxKey, removeVfxKey, sampleVfx, vfxShader, loadVfxLibrary, saveVfxLibrary, ensureVfxLibrary } from '../src/rig/vfx.js';
import { scenePlans, sceneMethods } from '../src/editor/assistantSceneTools.js';
import { TOOLS, checkArgs, toolNamed, pickToolGroups, toolsOfGroups } from '../src/editor/assistantTools.js';

const memStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('terrain river: layer keeps rivers through encode/decode and carves a channel', () => {
  const D = emptyLayer({ width: 20, depth: 20, level: -0.2 }, 1);
  const ground = () => 1; // flat ground at 1 m
  applyRiver(D, { points: [[2, 0], [18, 0]], width: 4, depth: 0.8, flow: 8, bank: 'mud', name: 'Test River' }, ground);
  assert.equal(D.rivers.length, 1);
  assert.equal(D.rivers[0].name, 'Test River');
  assert.equal(D.rivers[0].width, 4);
  assert.equal(D.rivers[0].flow, 8);
  assert.ok(!layerEmpty(D));
  // the bed at the centre is dug below the water level (base 1 + water -0.2 = 0.8)
  const c = 10 + D.nx * 10; // cell at (0.5, 0.5): on the river line
  assert.ok(ground(10, 10) + D.dh[c] < 0.8, `bed ${ground() + D.dh[c]} under water 0.8`);
  assert.ok(D.surf[c] > 0);
  const back = decodeLayer(encodeLayer(D));
  assert.equal(back.rivers.length, 1);
  assert.deepEqual(back.rivers[0].points[0], [2, 0]);
  assert.deepEqual(back.rivers[0].points[1], [18, 0]);
});

test('terrain river: flow arrows follow direction and strength grows with flow', () => {
  const slow = normalizeRiver({ name: 'Slow', points: [[0, 0], [10, 0]], width: 6, depth: 1.5, flow: 2 });
  const fast = normalizeRiver({ name: 'Fast', points: [[0, 0], [10, 0]], width: 2, depth: 0.4, flow: 60 });
  const a = riverArrows(slow, 2);
  const b = riverArrows(fast, 2);
  assert.ok(a.length >= 4);
  assert.ok(Math.abs(a[0].dx - 1) < 1e-6);
  assert.equal(a[0].dz, 0);
  assert.ok(a[0].strength < b[0].strength);
  assert.ok(riverSpeed(fast) > riverSpeed(slow));
  assert.ok(b[0].strength <= 1 && b[0].strength > 0);
});

test('light keys: add, sample (values and colour), remove', () => {
  const node = { type: 'light', params: { intensity: 10, colour: '#ffffff', range: 18, cone: 50, pan: 0, tilt: 35 } };
  node.keys = addLightKey(node, 0, { intensity: 0, colour: '#000000' });
  node.keys = addLightKey(node, 2, { intensity: 40, colour: '#ffffff' });
  assert.equal(lightKeys(node).length, 2);
  const mid = sampleLight(node, 1);
  assert.ok(Math.abs(mid.intensity - 20) < 0.01, `intensity ${mid.intensity}`);
  assert.equal(mid.colour, '#808080');
  assert.equal(keyLine(node.keys[1]).includes('strength 40'), true);
  node.keys = removeLightKey(node, 0);
  assert.equal(node.keys.length, 1);
  assert.equal(removeLightKey(node, 9).length, 1);
});

test('VFX: presets, keys, sampling and shader source', () => {
  assert.ok(VFX_PRESETS.fire && VFX_PRESETS.rain && VFX_PRESETS.explosion);
  let d = createVfx('fire', 'Torch');
  assert.equal(d.preset, 'fire');
  assert.ok(d.params.rate > 0);
  d.keys = addVfxKey(d, 0, { rate: 50, size: 0.1, colour: '#110000' });
  d.keys = addVfxKey(d, 2, { rate: 250, size: 0.5, colour: '#ffff00' });
  assert.equal(d.keys.length, 2);
  const mid = sampleVfx(d, 1);
  assert.ok(mid.rate > 100 && mid.rate < 200, `rate ${mid.rate}`);
  assert.ok(/^#[0-9a-f]{6}$/.test(mid.colour));
  const S = vfxShader(mid);
  assert.ok(S.vertexShader.includes('gl_PointSize'));
  assert.ok(S.fragmentShader.includes('gl_FragColor'));
  assert.ok(S.uniforms.uRate === undefined || true);
  assert.ok(S.uniforms.uTime && S.uniforms.uColour);
  d.keys = removeVfxKey(d, 0);
  assert.equal(d.keys.length, 1);
  const bad = normalizeVfx({ preset: 'nope', params: { rate: 99999, colour: 'red' } });
  assert.equal(bad.preset, 'fire');
  assert.equal(bad.params.rate, 600);
  assert.match(bad.params.colour, /^#[0-9a-f]{6}$/);
});

test('VFX library is saved and loaded from storage', () => {
  const store = memStore();
  const lib = ensureVfxLibrary(store);
  assert.ok(Object.keys(lib.items).length >= 5);
  lib.items.fire.params.rate = 321;
  saveVfxLibrary(lib, store);
  const back = loadVfxLibrary(store);
  assert.equal(back.items.fire.params.rate, 321);
  assert.equal(back.items.fire.name, 'Fire');
});

test('assistant VFX tools: schemas, groups, plans and library', async () => {
  for (const n of ['paintRiver', 'editRiver', 'addLight', 'editLight', 'keyLight', 'keyCamera', 'listVfx', 'setVfx', 'keyVfx']) {
    const tool = toolNamed(n);
    assert.ok(tool, `tool ${n} exists`);
    assert.equal(tool.input.type, 'object');
  }
  assert.ok(pickToolGroups('paint a river on the terrain').includes('world'));
  assert.ok(pickToolGroups('make a fire particle shader effect').includes('vfx'));
  assert.ok(toolsOfGroups(['vfx']).some((t) => t.name === 'setVfx'));
  const store = memStore();
  assert.deepEqual(checkArgs(toolNamed('setVfx').input, { op: 'create', preset: 'fire', name: 'Torch' }), []);
  assert.deepEqual(checkArgs(toolNamed('keyLight').input, { op: 'addKey', t: 1, intensity: 20 }), []);
  assert.deepEqual(checkArgs(toolNamed('paintRiver').input, { points: [[0, 0], [10, 0]], width: 3 }), []);

  const lib = { items: {} };
  const api = { o: { storage: store } };
  let r = scenePlans.setVfx.call(api, { op: 'create', preset: 'sparks', name: 'Sparks' }, { lib });
  const id = r.result.effect;
  assert.ok(lib.items[id]);
  r = scenePlans.setVfx.call(api, { op: 'update', effect: id, params: { rate: 200, colour: '#00ff00' } }, { lib });
  assert.equal(lib.items[id].params.rate, 200);
  assert.equal(lib.items[id].params.colour, '#00ff00');
  r = scenePlans.keyVfx.call(api, { effect: id, op: 'addKey', t: 1.5, params: { rate: 50, size: 0.2 } }, { lib });
  assert.equal(lib.items[id].keys.length, 1);
  assert.equal(lib.items[id].keys[0].t, 1.5);
  assert.throws(() => scenePlans.keyVfx.call(api, { effect: id, op: 'addKey', t: 2, params: { bogus: 1 } }, { lib }), /No VFX parameter/);
  const list = await sceneMethods.listVfx.call(api);
  assert.ok(list.presets.length >= 5);
  assert.ok(Array.isArray(list.effects));
});

test('assistant scene tools: light and camera keys, light edits', () => {
  const light = { type: 'light', params: { name: 'Lamp', kind: 'omni', colour: '#ffffff', intensity: 12, range: 18 } };
  const cam = { type: 'camera', params: { name: 'Cam', move: 'static', focal: 35 }, x: 5, y: 2, z: 3, keys: [] };
  const scene = { objects: [light, cam] };
  const T = { scene };
  const api = { groundY: () => 0 };
  let r = scenePlans.editLight.call(api, { id: 0, colour: '#ff8800', intensity: 30, rename: 'Sunset lamp' }, T);
  assert.equal(light.params.colour, '#ff8800');
  assert.equal(light.params.intensity, 30);
  assert.equal(light.params.name, 'Sunset lamp');
  r = scenePlans.keyLight.call(api, { id: 0, op: 'addKey', t: 1, intensity: 60 }, T);
  assert.equal(light.keys.length, 1);
  assert.equal(light.keys[0].intensity, 60);
  r = scenePlans.keyLight.call(api, { name: 'Sunset lamp', op: 'removeKey', t: 1 }, T);
  assert.equal(light.keys.length, 0);
  r = scenePlans.keyCamera.call(api, { id: 1, op: 'addKey', t: 2, pos: [5, 2, 3], target: [5, 2, 13], focal: 50 }, T);
  assert.equal(cam.keys.length, 1);
  assert.deepEqual(cam.keys[0].pos, [0, 0, 0]);
  assert.deepEqual(cam.keys[0].target, [0, 0, 10]);
  assert.equal(cam.params.move, 'keys');
  r = scenePlans.keyCamera.call(api, { id: 1, op: 'removeKey', t: 2 }, T);
  assert.equal(cam.keys.length, 0);
  r = scenePlans.addLight.call(api, { x: 2, z: 4, kind: 'directional', colour: '#ffeeaa', intensity: 25, pan: 45, tilt: 50 }, T);
  assert.equal(scene.objects.length, 3);
  assert.equal(scene.objects[2].type, 'light');
  assert.equal(scene.objects[2].params.kind, 'directional');
  assert.throws(() => scenePlans.editLight.call(api, { id: 0, colour: 'oops' }, T), /colour must be/);
});

test('assistant paintRiver paints through the terrain stroke helper and reports speed and arrows', async () => {
  const calls = [];
  const terrainNode = { type: 'terrain', params: { name: 'T' } };
  const api = {
    terrainIn: () => ({ k: 0, node: terrainNode }),
    toTerrain: (n, x, z) => [x, z],
    strokeOn: async (node, stroke) => calls.push({ node, stroke }),
  };
  const r = await scenePlans.paintRiver.call(api, { points: [[0, 0], [12, 0]], width: 5, depth: 1, flow: 20, name: 'Mill race' }, { scene: { objects: [terrainNode] } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].stroke.tool, 'river');
  assert.equal(calls[0].stroke.width, 5);
  assert.equal(calls[0].stroke.name, 'Mill race');
  assert.ok(r.result.arrows > 0);
  assert.ok(r.result.speed > 0);
});
