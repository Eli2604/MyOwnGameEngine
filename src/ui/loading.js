import { t } from './i18n.js';

/**
 * The loading screen (PLAN3 phase BU): over everything while a scene or a place is built, its
 * materials baked, a saved game read back; a title, what is being done, a bar. The builds run on
 * the main thread, so the work is cut into steps (run): before each the screen shows how far it
 * is and the browser gets a frame to draw it.
 *
 *   const L = new LoadingScreen(); await L.run(title, [[label, fn, weight], ...])
 */
const nextFrame = () =>
  new Promise((ok) => {
    if (typeof requestAnimationFrame === 'undefined') return setTimeout(ok, 0);
    // (two frames: the first draws what was set before it)
    // (and a timer too: a hidden tab gets no frames)
    let done = false;
    const go = () => !done && ((done = true), ok());
    requestAnimationFrame(() => requestAnimationFrame(go));
    setTimeout(go, 100);
  });

export class LoadingScreen {
  constructor() {
    // (the page's own, shown from the start: index.html; else a new one, hidden)
    this.el = document.getElementById?.('loading') ?? null;
    if (!this.el) {
      this.el = document.createElement('div');
      this.el.id = 'loading';
      this.el.hidden = true;
      this.el.innerHTML = '<div class="ld-box"><div class="ld-title"></div><div class="ld-step"></div><div class="ld-bar"><i></i></div></div>';
      document.body.appendChild(this.el);
    }
    this.el.setAttribute('role', 'progressbar');
    this.el.setAttribute('aria-valuemin', '0');
    this.el.setAttribute('aria-valuemax', '100');
    this.busy = false;
  }
  show(title) {
    this.el.hidden = false;
    this.el.querySelector('.ld-title').textContent = title ?? t('load.title');
    this.progress(0, '');
  }
  progress(k, text) {
    this.at = k;
    const pct = Math.round(Math.max(0, Math.min(1, k)) * 100);
    this.el.querySelector('.ld-bar i').style.width = pct + '%';
    this.el.setAttribute('aria-valuenow', String(pct));
    if (text != null) this.el.querySelector('.ld-step').textContent = text;
  }
  hide() {
    this.el.hidden = true;
  }
  /** Steps [[label, fn, weight = 1], ...] one by one, the screen showing each; → the last one's result. */
  async run(title, steps) {
    if (this.busy) throw new Error('already loading');
    this.busy = true;
    this.show(title);
    const total = steps.reduce((s, x) => s + (x[2] ?? 1), 0) || 1;
    let done = 0, out;
    try {
      this.times = []; // (each step's ms: what a load took)
      for (const [label, fn, w = 1] of steps) {
        this.progress(done / total, label);
        await nextFrame();
        const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
        out = await fn();
        if (t0) this.times.push([label, Math.round(performance.now() - t0)]);
        done += w;
      }
      this.progress(1, t('load.done'));
      return out;
    } finally {
      this.busy = false;
      this.hide();
    }
  }
}
