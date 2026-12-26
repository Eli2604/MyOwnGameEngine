// The editor's stage on WebGPU (WP-GPUSWITCH2, FEAT-332; docs/engine/rendering/renderer-core.md "The switch"): a
// view's renderer runs three's WebGPURenderer methods on the one renderer (its state is on `this`, not in closures as
// WebGL's), so faces.html's compileAsync and a render target set through a view reach the renderer; the frame is drawn
// and copied out in the same task, from the canvas's top; the renderer's GPU errors are counted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';

installFakeDom();
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/** A stand-in for three's WebGPURenderer: a class whose state lives on `this` (as three's common Renderer). */
function gpuModule(log) {
  class WebGPURenderer {
    constructor(p) {
      this.isWebGPURenderer = true;
      this.params = p;
      this.domElement = p.canvas;
      this.backend = { isWebGPUBackend: true };
      this._renderTarget = null;
      this._currentRenderContext = null;
      this.shadowMap = { enabled: false, type: 0 };
      this.info = { memory: {}, render: { triangles: 0 } };
      this.onError = (e) => log.push(['onError', e.message]);
    }
    async init() {}
    setPixelRatio() {}
    setSize(w, h) {
      this.domElement.width = w;
      this.domElement.height = h;
    }
    setRenderTarget(t) {
      this._renderTarget = t;
    }
    getRenderTarget() {
      return this._renderTarget;
    }
    setViewport() {}
    setScissor() {}
    setScissorTest() {}
    render() {
      // (what the frame reads: the renderer's own render context and target, as three's _renderScene)
      log.push(['render', this === R.self, this._renderTarget]);
      this.domElement.frame = (this.domElement.frame ?? 0) + 1;
    }
    async compileAsync() {
      // (three's compileAsync: the render context set on `this` while the node materials build; read by Bindings
      // through the backend's renderer, the real one)
      this._currentRenderContext = 'compile';
      log.push(['compile', R.self._currentRenderContext]);
      this._currentRenderContext = null;
    }
    dispose() {}
  }
  const R = { self: null };
  const W = { WebGPURenderer: class extends WebGPURenderer {
    constructor(p) {
      super(p);
      R.self = this;
    }
  }, PMREMGenerator: class {} };
  return W;
}
const fakeCanvas = (log) => {
  const c = { width: 1, height: 1, style: {}, setAttribute() {} };
  c.getContext = () => ({
    save() {},
    restore() {},
    drawImage: (src, sx, sy, sw, sh) => log.push(['copy', src.frame, sy, sw, sh]),
  });
  return c;
};

test('rendererFacade: overrides first, then what was set through it; the renderer\'s methods bound to it', async () => {
  const { rendererFacade } = await import('../src/render/stage.js');
  class R0 {
    constructor() {
      this.x = 1;
    }
    setX(v) {
      this.x = v;
    }
  }
  const r = new R0();
  const f = rendererFacade(r, { mine: 7 });
  assert.equal(f.mine, 7);
  f.setX(5);
  assert.equal(r.x, 5, "the method ran on the renderer (Object.create's view would have kept x)");
  assert.equal(f.x, 5);
  f.x = 9;
  assert.equal(r.x, 5, 'a value set through the view stays the view\'s');
  assert.equal(f.x, 9);
  assert.equal(f.setX, f.setX, 'one bound method per function');
  assert.ok('setX' in f && 'mine' in f);
  assert.ok(f instanceof R0);
});

test('the stage on WebGPU: compileAsync and setRenderTarget through a view reach the renderer; the frame copied from the top, same task', async () => {
  const S = await import('../src/render/stage.js');
  const log = [];
  const nodes = { installNodeMaterials() {}, PBR_NAMES: [] };
  const storage = { getItem: () => null, setItem() {} };
  const nav = { gpu: { requestAdapter: async () => ({ info: { vendor: 'amd', architecture: 'rdna-3' }, isFallbackAdapter: false, limits: {}, features: new Set() }) } };
  const canvas = fakeCanvas(log);
  globalThis.requestAnimationFrame ??= () => 0;
  globalThis.cancelAnimationFrame ??= () => {};
  S.disposeEditorStage();
  const rec = await S.prepareEditorStage('faces', { search: '?stagegpu=webgpu', storage, nav, canvas, loadWebGPU: async () => gpuModule(log), loadNodes: async () => nodes });
  assert.equal(rec.path, 'webgpu');
  const stage = S.editorStage();
  assert.equal(stage.webgpu, true);
  const viewCanvas = fakeCanvas(log);
  viewCanvas.width = 320;
  viewCanvas.height = 200;
  const v = stage.view({ canvas: viewCanvas, pixelRatio: 1, env: false });
  const renderer = v.renderer;
  assert.equal(renderer.domElement, viewCanvas, "the view's canvas");

  // (faces.html: renderer.compileAsync(scene, camera) through the view: the renderer's own context set, not the view's)
  await renderer.compileAsync({}, {});
  assert.deepEqual(log.find((e) => e[0] === 'compile'), ['compile', 'compile'], 'compileAsync ran on the renderer');

  // (a frame to the screen: drawn on the renderer, then copied out of the same frame's canvas, from its top)
  const scene = new (await import('three')).Scene();
  const camera = new (await import('three')).PerspectiveCamera();
  log.length = 0;
  renderer.render(scene, camera);
  const at = log.findIndex((e) => e[0] === 'render');
  const cp = log.findIndex((e) => e[0] === 'copy');
  assert.ok(at >= 0 && cp > at, 'drawn, then copied');
  assert.equal(log[at][1], true, 'drawn by the renderer itself');
  assert.equal(log[cp][1], canvas.frame, "the copy reads the frame just drawn (the same task: before WebGPU presents and clears it)");
  assert.deepEqual(log[cp].slice(2), [0, 320, 200], 'from the top of the canvas (WebGPU\'s viewport), the view\'s size');

  // (the camp's monitors: a render target set through the view is the renderer's, drawn into it, not copied out)
  log.length = 0;
  const rt = { isRenderTarget: true };
  renderer.setRenderTarget(rt);
  assert.equal(stage.renderer.getRenderTarget(), rt, 'the renderer\'s target');
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  assert.ok(log.some((e) => e[0] === 'render' && e[2] === rt) && !log.some((e) => e[0] === 'copy'), 'into the target');

  // (renderAsync: as render, the copy in the same task)
  log.length = 0;
  await renderer.renderAsync(scene, camera);
  assert.ok(log.some((e) => e[0] === 'copy'), 'renderAsync copied out');

  // (the GPU's errors counted for the stats: one invalid draw drops a WebGPU pass)
  stage.renderer.onError({ type: 'GPUValidationError', message: 'bind group invalid' });
  assert.equal(stage.stats().gpu.errors.n, 1);
  assert.match(stage.stats().gpu.errors.first[0], /bind group invalid/);
  assert.ok(log.some((e) => e[0] === 'onError'), "three's own handler still called");
  S.disposeEditorStage();
});

test('wired: the WebGL2 view is as ever (Object.create), the WebGPU view through rendererFacade', () => {
  const s = read('src/render/stage.js');
  assert.match(s, /stage\.webgpu\)[\s\S]{0,400}rendererFacade\(R,/);
  assert.match(s, /else this\.renderer = Object\.create\(R, own\)/);
  assert.match(s, /g\.drawImage\(cv, 0, this\.webgpu \? 0 : cv\.height - h, w, h, 0, 0, w, h\)/);
});
