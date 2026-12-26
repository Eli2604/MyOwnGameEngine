// The renderer's switch (WP-GPUSWITCH, FEAT-332; docs/engine/rendering/renderer-core.md "The switch"): the game's
// setting resolved (Auto by the adapter, forced, the fallback, the link over it), the editor's saved choice per surface
// (the world's view, the stage, faces.html), the stage opened on the chosen path, and the View menu's items.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { SWITCH_RULES, GPU_CHOICES, EDITOR_SURFACES, autoVerdict, loadEditorGpu, saveEditorGpu, isEditorMode, worldSetting, stageSetting } from '../src/render/gpuChoice.js';
import { gpuWanted, openRenderer } from '../src/render/gpuPath.js';
import { RENDERERS, RENDERER_DEFAULT, defaults as settingsDefaults, load as loadSettings } from '../src/ui/settings.js';
import { gpuViewGroups, reloadUrl, activeText } from '../src/editor/gpuMenu.js';

installFakeDom();
const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

/** A storage stand-in (localStorage's getItem / setItem). */
const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};
/** A WebGPU adapter as navigator.gpu.requestAdapter gives it: a good desktop card unless told. */
const adapter = (o = {}) => ({
  info: { vendor: 'nvidia', architecture: 'ampere', device: '', description: '', ...(o.info ?? {}) },
  isFallbackAdapter: o.fallback ?? false,
  limits: { maxStorageBufferBindingSize: 2 ** 31, maxTextureDimension2D: 16384, maxComputeInvocationsPerWorkgroup: 1024, maxSampledTexturesPerShaderStage: 16, ...(o.limits ?? {}) },
  features: new Set(o.features ?? []),
});
const navWith = (a) => ({ gpu: { requestAdapter: async () => a } });
const gpuModule = () => {
  class WebGPURenderer {
    constructor(p) {
      this.isWebGPURenderer = true;
      this.params = p;
      this.backend = { isWebGPUBackend: true };
    }
    async init() {}
    dispose() {}
  }
  return { WebGPURenderer };
};
const glMaker = () => async (c) => ({ isWebGLRenderer: true, canvas: c });

/* ------------------------------------------------------------- the rules ------------------------------------------------------------- */

test('the rules file: the choices, their labels, the play default, the editor surfaces, Auto\'s rules', () => {
  assert.deepEqual(GPU_CHOICES, ['auto', 'webgpu', 'webgl']);
  for (const c of GPU_CHOICES) assert.ok(SWITCH_RULES.labels[c], c);
  assert.ok(GPU_CHOICES.includes(SWITCH_RULES.play.default));
  assert.deepEqual(EDITOR_SURFACES, ['world', 'stage', 'faces']);
  assert.equal(SWITCH_RULES.editor.default, 'webgl', 'the editor: WebGL2 unless chosen');
  for (const v of Object.values(SWITCH_RULES.auto.minLimits)) assert.ok(Number.isFinite(v) && v > 0);
  // (no number of the switch in the code)
  assert.doesNotMatch(read('src/render/gpuChoice.js'), /1073741824|16384|swiftshader/);
});

/* ------------------------------------------------------------- Auto ------------------------------------------------------------- */

test("Auto's test of the adapter: good, fallback, software, a vendor kept on WebGL2, a low limit, a feature missing", () => {
  assert.deepEqual(autoVerdict(adapter()), { good: true, why: '' });
  assert.deepEqual(autoVerdict(null), { good: false, why: 'no adapter' });
  assert.match(autoVerdict(adapter({ fallback: true })).why, /fallback/);
  assert.match(autoVerdict(adapter({ info: { isFallbackAdapter: true } })).why, /fallback/);
  assert.match(autoVerdict(adapter({ info: { vendor: 'google', architecture: 'swiftshader' } })).why, /software renderer \(swiftshader\)/);
  assert.match(autoVerdict(adapter({ info: { description: 'Microsoft Basic Render Driver' } })).why, /software/);
  assert.match(autoVerdict(adapter({ limits: { maxStorageBufferBindingSize: 134217728 } })).why, /maxStorageBufferBindingSize 134217728 < 1073741824/);
  assert.match(autoVerdict(adapter({ limits: { maxTextureDimension2D: 8192 } })).why, /maxTextureDimension2D/);
  const R = { ...SWITCH_RULES.auto, webglVendors: ['intel'], features: ['float32-filterable'] };
  assert.match(autoVerdict(adapter({ info: { vendor: 'Intel' } }), R).why, /vendor intel kept on WebGL2/);
  assert.match(autoVerdict(adapter(), R).why, /no float32-filterable/);
  assert.equal(autoVerdict(adapter({ features: ['float32-filterable'] }), R).good, true);
});

/* ------------------------------------------------------------- the game's setting ------------------------------------------------------------- */

test("the game's setting: Auto, WebGPU, WebGL2 offered and kept, its default from the rules", () => {
  assert.deepEqual(RENDERERS, GPU_CHOICES);
  assert.equal(RENDERER_DEFAULT, SWITCH_RULES.play.default);
  assert.equal(settingsDefaults().graphics.renderer, SWITCH_RULES.play.default);
  const store = (g) => ({ getItem: () => JSON.stringify({ graphics: g }) });
  for (const c of GPU_CHOICES) assert.equal(loadSettings(store({ renderer: c })).graphics.renderer, c);
  assert.equal(loadSettings(store({ renderer: 'metal' })).graphics.renderer, SWITCH_RULES.play.default);
});

test('the path asked for: the setting (auto too), the link over it (?gpu=auto, ?gpu=webgl), another key for the stage', () => {
  assert.deepEqual(gpuWanted({ setting: 'auto' }), { want: 'auto', from: 'setting' });
  assert.deepEqual(gpuWanted({ search: '?gpu=auto', setting: 'webgl' }), { want: 'auto', from: 'url' });
  assert.deepEqual(gpuWanted({ search: '?gpu=webgl', setting: 'auto' }), { want: 'webgl', from: 'url' });
  assert.deepEqual(gpuWanted({ search: '?gpu=webgpu', setting: 'webgl', urlKey: 'stagegpu' }), { want: 'webgl', from: 'setting' }, "the world's key is not the stage's");
  assert.deepEqual(gpuWanted({ search: '?stagegpu=webgpu', setting: 'webgl', urlKey: 'stagegpu' }), { want: 'webgpu', from: 'url' });
});

test('openRenderer on Auto: WebGPU on a good adapter, WebGL2 with the reason on a weak one or none; forced and the link', async () => {
  const c = () => ({ id: 'view' });
  const good = await openRenderer(c(), {}, { search: '', setting: 'auto', nav: navWith(adapter()), loadWebGPU: async () => gpuModule(), makeWebGL: glMaker() });
  assert.equal(good.path, 'webgpu');
  assert.equal(good.want, 'auto');
  assert.deepEqual(good.auto, { good: true, why: '' });
  let loaded = 0;
  const weak = await openRenderer(c(), {}, { search: '', setting: 'auto', nav: navWith(adapter({ limits: { maxTextureDimension2D: 4096 } })), loadWebGPU: async () => (loaded++, gpuModule()), makeWebGL: glMaker() });
  assert.equal(weak.path, 'webgl');
  assert.match(weak.reason, /^Auto kept WebGL2: maxTextureDimension2D/);
  assert.equal(weak.auto.good, false);
  assert.equal(loaded, 0, 'three/webgpu not loaded when Auto keeps WebGL2');
  const none = await openRenderer(c(), {}, { search: '', setting: 'auto', nav: {}, makeWebGL: glMaker() });
  assert.equal(none.path, 'webgl', 'the fallback: no WebGPU in the browser');
  assert.match(none.reason, /navigator\.gpu/);
  assert.equal(none.auto.good, false);
  // forced WebGPU on a weak adapter: taken (Auto's rules are Auto's only)
  const forced = await openRenderer(c(), {}, { search: '', setting: 'webgpu', nav: navWith(adapter({ limits: { maxTextureDimension2D: 4096 } })), loadWebGPU: async () => gpuModule(), makeWebGL: glMaker() });
  assert.equal(forced.path, 'webgpu');
  assert.equal(forced.auto, null);
  // forced WebGL2: no adapter asked for
  let asked = 0;
  const gl = await openRenderer(c(), {}, { search: '', setting: 'webgl', nav: { gpu: { requestAdapter: async () => (asked++, adapter()) } }, makeWebGL: glMaker() });
  assert.equal(gl.path, 'webgl');
  assert.equal(asked, 0);
  // the link over the setting
  const url = await openRenderer(c(), {}, { search: '?gpu=webgl', setting: 'auto', nav: { gpu: { requestAdapter: async () => (asked++, adapter()) } }, makeWebGL: glMaker() });
  assert.equal(url.path, 'webgl');
  assert.equal(url.from, 'url');
  assert.equal(asked, 0);
});

/* ------------------------------------------------------------- the editor's choice ------------------------------------------------------------- */

test("the editor's saved choice: WebGL2 by default per surface, kept, mended, an unknown surface refused", () => {
  const S = memory();
  assert.deepEqual(loadEditorGpu(S), { world: 'webgl', stage: 'webgl', faces: 'webgl' });
  assert.deepEqual(saveEditorGpu('stage', 'webgpu', S), { world: 'webgl', stage: 'webgpu', faces: 'webgl' });
  assert.deepEqual(saveEditorGpu('faces', 'webgpu', S), { world: 'webgl', stage: 'webgpu', faces: 'webgpu' });
  assert.deepEqual(loadEditorGpu(S), { world: 'webgl', stage: 'webgpu', faces: 'webgpu' }, 'read back');
  assert.ok(S.m.has(SWITCH_RULES.editor.storageKey));
  assert.deepEqual(loadEditorGpu(memory({ [SWITCH_RULES.editor.storageKey]: '{"world":"vulkan","stage":"webgpu"}' })), { world: 'webgl', stage: 'webgpu', faces: 'webgl' });
  assert.deepEqual(loadEditorGpu(memory({ [SWITCH_RULES.editor.storageKey]: 'not json' })), { world: 'webgl', stage: 'webgl', faces: 'webgl' });
  assert.deepEqual(loadEditorGpu(null), { world: 'webgl', stage: 'webgl', faces: 'webgl' });
  assert.throws(() => saveEditorGpu('kitchen', 'webgpu', S), /no editor surface/);
  assert.throws(() => saveEditorGpu('world', 'auto', S), /not one of/);
});

test("the world's view: the editor's choice on a page opened in an editor mode, the game's setting when opened to play", () => {
  const S = memory();
  saveEditorGpu('world', 'webgpu', S);
  for (const m of SWITCH_RULES.editor.editorModes) assert.ok(isEditorMode(m), m);
  assert.equal(isEditorMode('play'), false);
  assert.deepEqual(worldSetting({ search: '?mode=edit', gameSetting: 'webgl', storage: S }), { setting: 'webgpu', owner: 'editor' });
  assert.deepEqual(worldSetting({ search: '?mode=rig', gameSetting: 'webgl', storage: S }), { setting: 'webgpu', owner: 'editor' });
  assert.deepEqual(worldSetting({ search: '', gameSetting: 'auto', storage: S }), { setting: 'auto', owner: 'play' });
  assert.deepEqual(worldSetting({ search: '?scenario=pasture', storage: S }), { setting: SWITCH_RULES.play.default, owner: 'play' });
  // (the link still wins: openRenderer reads ?gpu= over the setting)
  assert.deepEqual(gpuWanted({ search: '?mode=edit&gpu=webgl', ...worldSetting({ search: '?mode=edit', storage: S }) }), { want: 'webgl', from: 'url' });
  assert.deepEqual(stageSetting('faces', { search: '?x=1', storage: S }), { setting: 'webgl', search: '?x=1', urlKey: SWITCH_RULES.editor.stageUrlKey });
});

test("the editor's stage opened on its surface's choice: nothing opened on WebGL2, WebGPU initialised before it is made, the fallback", async () => {
  const { prepareEditorStage, stageGpu } = await import('../src/render/stage.js');
  const S = memory();
  const canvas = { width: 0, height: 0 };
  const gl = await prepareEditorStage('faces', { search: '', storage: S, canvas });
  assert.equal(gl.path, 'webgl');
  assert.equal(gl.want, 'webgl');
  assert.equal(stageGpu().surface, 'faces');
  saveEditorGpu('faces', 'webgpu', S);
  const nodes = { installNodeMaterials() {}, PBR_NAMES: [] };
  const wg = await prepareEditorStage('faces', { search: '', storage: S, canvas, nav: navWith(adapter()), loadWebGPU: async () => gpuModule(), loadNodes: async () => nodes });
  assert.equal(wg.path, 'webgpu');
  assert.match(wg.label, /^WebGPU/);
  // (?gpu= is the world's: the stage keeps its choice; ?stagegpu= overrides it)
  const viaGpu = await prepareEditorStage('faces', { search: '?gpu=webgl', storage: S, canvas, nav: navWith(adapter()), loadWebGPU: async () => gpuModule(), loadNodes: async () => nodes });
  assert.equal(viaGpu.path, 'webgpu');
  const viaStage = await prepareEditorStage('faces', { search: '?stagegpu=webgl', storage: S, canvas });
  assert.deepEqual([viaStage.path, viaStage.from], ['webgl', 'url']);
  const none = await prepareEditorStage('faces', { search: '', storage: S, canvas, nav: {} });
  assert.equal(none.path, 'webgl', 'no WebGPU: WebGL2');
  assert.match(none.reason, /navigator\.gpu/);
});

/* ------------------------------------------------------------- the View menu ------------------------------------------------------------- */

test("the editor's View menu: the world's view and the stage, each WebGL2 or WebGPU, the path now, ↻ Reload when the choice differs", () => {
  const S = memory();
  const reloads = [];
  const active = { world: { path: 'webgl', want: 'webgl', from: 'default', owner: 'editor', label: 'WebGL2 · ANGLE' }, stage: { path: 'webgl', want: 'webgl', from: 'default', label: 'WebGL2' } };
  let G = gpuViewGroups({ active, mode: 'rig', storage: S, reload: (m) => reloads.push(m) });
  assert.equal(G.length, 2);
  assert.match(G[0].title, /world's view.*now WebGL2 · ANGLE/);
  assert.deepEqual(G[0].items.map((i) => [i.key, i.on, i.hint]), [['gpu:world:webgl', true, 'now'], ['gpu:world:webgpu', false, '']]);
  assert.ok(!G[1].items.some((i) => i.key.endsWith(':reload')), 'nothing to apply');
  G[1].items.find((i) => i.key === 'gpu:stage:webgpu').select();
  assert.equal(loadEditorGpu(S).stage, 'webgpu', 'kept');
  G = gpuViewGroups({ active, mode: 'rig', storage: S, reload: (m) => reloads.push(m) });
  const r = G[1].items.find((i) => i.key === 'gpu:stage:reload');
  assert.ok(r, '↻ Reload offered');
  r.select();
  assert.deepEqual(reloads, ['rig']);
  // (a page opened to play: the world's view is the game's setting's; said)
  const play = gpuViewGroups({ active: { ...active, world: { ...active.world, owner: 'play' } }, storage: S, reload: () => {} });
  assert.match(play[0].items.at(-1).hint, /opened to play/);
  // (WebGPU asked for and not there: the reason shown, nothing to reload)
  saveEditorGpu('stage', 'webgpu', S);
  const fell = { path: 'webgl', want: 'webgpu', from: 'setting', reason: 'no navigator.gpu', label: 'WebGL2' };
  assert.match(activeText(fell), /WebGPU asked for: no navigator\.gpu/);
  assert.ok(!gpuViewGroups({ active: { stage: fell }, storage: S, reload: () => {} })[1].items.some((i) => i.key.endsWith(':reload')));
  assert.equal(activeText(null), 'not open yet');
  // the reload opens the editor's mode without the link's overrides
  const u = new URL(reloadUrl('http://x/?scenario=pasture&gpu=webgpu&stagegpu=webgl', 'terrain'));
  assert.equal(u.searchParams.get('mode'), 'terrain');
  assert.equal(u.searchParams.get('scenario'), 'pasture');
  assert.ok(!u.searchParams.has('gpu') && !u.searchParams.has('stagegpu'));
  assert.equal(new URL(reloadUrl('http://x/', 'play')).searchParams.get('mode'), 'edit');
});

test('the top bar shows the editor\'s view groups in its View menu', async () => {
  const { TopBar } = await import('../src/editor/topBar.js');
  let picked = 0;
  const bar = new TopBar({ viewGroups: () => [{ title: 'Renderer · x', items: [{ key: 'gpu:world:webgpu', label: 'WebGPU', on: true, hint: 'now', select: () => picked++ }] }] });
  bar.toggleView(true);
  const b = bar.viewMenu.querySelector('[data-view-opt="gpu:world:webgpu"]');
  assert.ok(b, 'the item drawn');
  b.click();
  assert.equal(picked, 1);
});

test('wired: main.js opens the world by worldSetting and prepares the stage, faces.html its own, the game menu shows the path now', () => {
  const main = read('src/main.js');
  assert.match(main, /worldSetting\(\{ search: location\.search/);
  assert.match(main, /await prepareEditorStage\('stage'\)/);
  assert.match(main, /gpu: \(\) => view\.gpu/);
  assert.doesNotMatch(main, /from '\.\/editor\/gpuMenu\.js'/);
  const faces = read('faces.html');
  assert.match(faces, /await prepareEditorStage\('faces'\)/);
  assert.match(faces, /mountGpuSwitch\(\{ surface: 'faces'/);
  assert.match(read('src/ui/gameMenu.js'), /SWITCH_RULES\.labels/);
  assert.match(read('src/editor/editor.js'), /viewGroups: \(\) =>/);
});
