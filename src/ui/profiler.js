import { PROF, setProfiling, report } from '../sim/profile.js';
import { t } from './i18n.js';

/**
 * The profiler overlay (PLAN3 phase BU; F3, the 'profiler' action): the time each part of the
 * simulation's step takes a frame (sim/profile.js: the air solver, the solids, the squads, the
 * cars...), and the frame's other parts (the walk, the view's render), as bars, most first,
 * averaged over about a second; the steps a frame and the frame's total.
 */
export class ProfilerView {
  constructor() {
    this.el = document.createElement('div');
    this.el.id = 'profiler';
    this.el.hidden = true;
    this.el.setAttribute('aria-live', 'off');
    document.body.appendChild(this.el);
    this.t = 0;
  }
  get on() {
    return PROF.on;
  }
  toggle(on = !PROF.on) {
    setProfiling(on);
    this.el.hidden = !on;
    if (on) this.draw();
    return on;
  }
  /** Every frame: redrawn four times a second. */
  update(dt) {
    if (!PROF.on) return;
    this.t += dt;
    if (this.t < 0.25) return;
    this.t = 0;
    this.draw();
  }
  draw() {
    const { rows, total, steps } = report();
    const max = Math.max(1, ...rows.map((r) => r[1]));
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    this.el.innerHTML =
      `<div class="pf-head"><b>${esc(t('prof.title'))}</b><span>${total.toFixed(2)} ms · ${steps.toFixed(1)} ${esc(t('prof.step').toLowerCase())}s / ${esc(t('prof.frame').toLowerCase())}</span></div>` +
      // (the renderer drawing: main.js sets it; FEAT-332)
      (this.renderer ? `<div class="pf-row"><span class="pf-name">${esc(t('prof.renderer'))}: ${esc(this.renderer())}</span></div>` : '') +
      rows
        .slice(0, 24)
        .map(([n, v]) => `<div class="pf-row"><span class="pf-name">${esc(n)}</span><span class="pf-bar"><i style="width:${((100 * v) / max).toFixed(1)}%"></i></span><span class="pf-ms">${v.toFixed(2)}</span></div>`)
        .join('');
  }
}
