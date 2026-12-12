/**
 * The page's life in the browser's back/forward cache (bfcache). Going back from a scene in a Chrome
 * tab kept the whole page alive in the cache, frozen: its WebGL context and every buffer and texture
 * in the GPU process, the sculpt, meshing and prebuild workers with their worlds, the voxel world
 * and its sims on the heap, the audio. The machine stayed slow until the cache let it go.
 *
 * installPageLife({ teardown, reload }): on `pagehide` the page releases all of it (teardown: the
 * caller's own, main.js: the frame loop stopped, the audio closed, the renderer disposed and its
 * context lost, the world dropped; then every worker the page started terminated, trackWorkers);
 * on `pageshow` with `persisted` (it came back out of the cache) it loads again, cleanly (reload).
 * A page hidden without going into the cache (a real unload) is torn down the same way: nothing is
 * lost, the browser was about to free it anyway. The sound: every AudioContext closed (trackAudio).
 *
 * trackWorkers(): from then on every Worker the page makes is kept in a set (the constructor
 * wrapped), so the teardown can end them all without each module (render/meshPool.js,
 * render/sculptClient.js, sim/prebuild.js, models/climbHolds.js, objects/csg.js, objects/scan.js,
 * operator/rig.js) having to be told.
 */
const live = new Set();
let wrapped = false;

/** Keep every Worker made from now on (liveWorkers), so terminateWorkers can end them. */
export function trackWorkers(g = globalThis) {
  if (wrapped || typeof g.Worker !== 'function') return;
  wrapped = true;
  const W = g.Worker;
  class Tracked extends W {
    constructor(...a) {
      super(...a);
      live.add(this);
    }
    terminate() {
      live.delete(this);
      return super.terminate();
    }
  }
  g.Worker = Tracked;
}

/**
 * Keep every AudioContext made from now on (the sound, the radio, the intro's: audio/), so the
 * teardown can close them all (closeAudio). Its constructor wrapped, as trackWorkers does.
 */
const sounds = new Set();
let audioWrapped = false;
export function trackAudio(g = globalThis) {
  if (audioWrapped) return;
  audioWrapped = true;
  for (const k of ['AudioContext', 'webkitAudioContext']) {
    const A = g[k];
    if (typeof A !== 'function') continue;
    g[k] = class extends A {
      constructor(...a) {
        super(...a);
        sounds.add(this);
      }
    };
  }
}
/** Close every tracked AudioContext (its sound off, its graph and buffers let go). Returns how many. */
export function closeAudio() {
  let n = 0;
  for (const c of [...sounds]) {
    try {
      if (c.state !== 'closed') c.close();
    } catch {
      // (closed already)
    }
    sounds.delete(c);
    n++;
  }
  return n;
}

/** The workers still running (made after trackWorkers). */
export const liveWorkers = () => [...live];

/** End every tracked worker. Returns how many were ended. */
export function terminateWorkers() {
  let n = 0;
  for (const w of [...live]) {
    try {
      w.terminate();
    } catch {
      // (gone already)
    }
    live.delete(w);
    n++;
  }
  return n;
}

/**
 * A renderer's GPU memory let go: its render lists, programs and targets disposed, then its
 * context lost on purpose (WEBGL_lose_context), which frees every buffer and texture it still
 * holds in the GPU process at once, without walking the scene.
 */
export function releaseRenderer(renderer) {
  if (!renderer) return;
  try {
    renderer.setAnimationLoop?.(null);
    renderer.dispose?.();
  } catch {
    // (disposed already)
  }
  markReleased(renderer);
  try {
    renderer.forceContextLoss?.();
  } catch {
    // (lost already)
  }
}
/** A renderer whose context is let go on purpose (watchGpuContext says nothing of it). */
export function markReleased(renderer) {
  const c = renderer?.domElement;
  if (c?.dataset) c.dataset.released = '1';
}

/**
 * The teardown on pagehide and the reload on a restore from the cache. o.teardown(reason): the
 * caller's own (once); o.reload(): what a restored page does (location.reload by default).
 * Returns { torn: () => whether it has been torn down, teardown(reason) } (for a test, or by hand).
 */
export function installPageLife(o = {}, win = globalThis.window) {
  let torn = false;
  const teardown = (reason = 'pagehide') => {
    if (torn) return false;
    torn = true;
    try {
      o.teardown?.(reason);
    } catch (e) {
      console.warn('teardown', e);
    }
    terminateWorkers();
    closeAudio();
    return true;
  };
  const reload = o.reload ?? (() => win?.location?.reload());
  if (win?.addEventListener) {
    win.addEventListener('pagehide', (e) => teardown(e?.persisted ? 'bfcache' : 'pagehide'));
    // (back out of the cache: everything was let go on the way in; start again)
    win.addEventListener('pageshow', (e) => {
      if (e?.persisted && torn) reload();
    });
  }
  return { torn: () => torn, teardown };
}

// (from the start: this module is imported first by main.js, before anything makes a worker or a sound)
if (typeof window !== 'undefined') {
  trackWorkers();
  trackAudio();
}

/**
 * The view's GPU context lost (the browser takes it back when the GPU runs out of memory or resets: another
 * program on the GPU, e.g. TRELLIS.2 making a model on an integrated GPU that shares 4 GB). three.js asks for
 * it back and rebuilds what it drew when it comes; till then, and if it never does (a browser that blocked
 * the page's 3D after a reset), the view would stay black without a word. This says so, over the canvas:
 * what happened, that the panes still work (save the scene: File › Save), and a Reload.
 * Every canvas of the page: one listener on the window (capture: the events don't bubble).
 * Returns { lost: () => the canvases lost now, remove() }.
 */
export function watchGpuContext(win = globalThis.window, { reloadAfter = 5000, reload = () => win.location.reload() } = {}) {
  if (!win?.addEventListener) return { lost: () => [], remove() {} };
  const doc = win.document;
  const lost = new Map();
  const note = (canvas) => {
    const r = canvas.getBoundingClientRect?.() ?? { left: 0, top: 0, width: 400, height: 200 };
    const el = doc.createElement('div');
    el.className = 'gpu-lost';
    el.setAttribute('role', 'alert');
    Object.assign(el.style, { position: 'fixed', left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px`, transform: 'translate(-50%, -50%)', maxWidth: '440px', padding: '14px 18px', background: 'rgba(20, 22, 28, 0.94)', color: '#e8e8e8', border: '1px solid #c84', borderRadius: '8px', font: '13px/1.45 system-ui, sans-serif', zIndex: 2147483000, boxShadow: '0 4px 24px rgba(0,0,0,0.5)' });
    el.innerHTML = '<b>The view lost the GPU.</b><br>The browser took back its graphics memory (another program used the GPU, e.g. a 3D model being made by TRELLIS). It is asked back: the view returns by itself if the browser allows it. The panes still work: save your scene first (File › Save), then <button type="button" class="gpu-lost-reload" style="margin-top:6px">Reload</button><span class="gpu-lost-wait"> (waiting…)</span>';
    el.querySelector('.gpu-lost-reload').addEventListener('click', () => reload());
    doc.body.append(el);
    const t = setTimeout(() => {
      const w = el.querySelector('.gpu-lost-wait');
      if (w) w.textContent = ' — it hasn’t come back by itself.';
    }, reloadAfter);
    return { el, t };
  };
  const onLost = (e) => {
    const c = e.target;
    // (let go on purpose: a module closed, the page gone; or no longer shown)
    if (!c || lost.has(c) || c.dataset?.released || c.isConnected === false) return;
    e.preventDefault?.(); // (asked back: three.js's renderer does the same)
    console.warn('The view lost its WebGL context', e.statusMessage ?? '');
    lost.set(c, note(c));
  };
  const onRestored = (e) => {
    const n = lost.get(e.target);
    if (!n) return;
    clearTimeout(n.t);
    n.el.remove();
    lost.delete(e.target);
  };
  win.addEventListener('webglcontextlost', onLost, true);
  win.addEventListener('webglcontextrestored', onRestored, true);
  return {
    lost: () => [...lost.keys()],
    remove() {
      win.removeEventListener('webglcontextlost', onLost, true);
      win.removeEventListener('webglcontextrestored', onRestored, true);
      for (const n of lost.values()) (clearTimeout(n.t), n.el.remove());
      lost.clear();
    },
  };
}
