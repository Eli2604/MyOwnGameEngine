/**
 * (WP-ISLEFRAMES, ENG-122) The whole page's view (render/view.js View) made in node on the watched stand-in GL
 * (watchedGL.mjs: programs compile some frames; the queries that would wait on the driver and every draw recorded):
 * enough of a DOM, a canvas, an Image for it to start, set a world and draw frames. Nothing is drawn on a GPU: what is
 * measured is the page's own work a frame (its JS, the draw calls it makes, the GL queries it would wait on).
 *
 *   const H = await viewInNode();   H.v (the View), H.W (watchedGL's record), H.frame(dt, sim) → ms (one frame drawn, W ticked)
 *   H.draws  Map 'pass | material type | renderer' → count for the last frame (H.countDraws = true to keep them)
 */
import * as THREE from 'three';
import { installFakeDom } from '../fakeDom.js';
import { canvasStandIn } from './glStandIn.mjs';
import { watchedGL } from './watchedGL.mjs';

export async function viewInNode({ framesFor } = {}) {
  const doc = installFakeDom();
  const mk = doc.createElement.bind(doc);
  const ctx2d = new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) });
  doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx2d, width: 1, height: 1 } : {});
  globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
  globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
  window.devicePixelRatio = 1;
  doc.addEventListener ??= () => {};
  doc.removeEventListener ??= () => {};
  window.addEventListener ??= () => {};
  window.removeEventListener ??= () => {};
  globalThis.location ??= { search: '', href: 'http://localhost/' };
  globalThis.Image ??= class {
    constructor() {
      this.width = this.height = 1;
    }
    addEventListener() {}
    removeEventListener() {}
    set src(v) {}
  };
  const { View } = await import('../../src/render/view.js');
  const { gl, W } = watchedGL(framesFor ? { framesFor } : {});
  const cv = () => Object.assign(canvasStandIn(), { ownerDocument: doc, addEventListener() {}, removeEventListener() {}, getRootNode: () => doc, setPointerCapture() {}, releasePointerCapture() {}, clientWidth: 960, clientHeight: 540, getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }) });
  const r = new THREE.WebGLRenderer({ canvas: cv(), context: gl });
  const v = new View(cv(), { renderer: r });
  const H = { v, W, r, gl, draws: new Map(), countDraws: false };
  // (each draw's pass (its target's size, or the screen), its material's type, the renderer it is of: the view's field whose group holds it)
  const RBD = r.renderBufferDirect;
  const ownerOf = (o) => {
    let q = o;
    while (q.parent && q.parent !== v.root && q.parent !== v.scene) q = q.parent;
    return Object.keys(v).find((k) => v[k] && (v[k] === q || v[k].group === q || v[k].root === q || v[k].mesh === q)) ?? (q.name || q.type);
  };
  r.renderBufferDirect = function (cam, scene, geo, mat, obj) {
    if (H.countDraws) {
      const t = r.getRenderTarget();
      const key = `${t ? `${t.width}x${t.height}` : 'screen'} | ${mat.type} | ${ownerOf(obj)}`;
      H.draws.set(key, (H.draws.get(key) ?? 0) + 1);
    }
    return RBD.apply(this, arguments);
  };
  H.frame = (dt, sim) => {
    H.draws.clear();
    const t0 = performance.now();
    v.render(dt, sim);
    const ms = performance.now() - t0;
    W.tick();
    return ms;
  };
  return H;
}
