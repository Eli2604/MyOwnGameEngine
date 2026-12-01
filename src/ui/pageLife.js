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
  try {
    renderer.forceContextLoss?.();
  } catch {
    // (lost already)
  }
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
