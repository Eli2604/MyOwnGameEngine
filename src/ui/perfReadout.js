/**
 * A frame's readout in a corner (FEAT-293): FPS, the frame's ms, the triangles and the draw calls of the last
 * render (renderer.info.render), as the main page's #perf (main.js) shows FPS and triangles. Used by faces.html;
 * any page with a renderer: `const perf = new PerfReadout(); … each frame after rendering: perf.update(dt, renderer)`.
 */

/** The readout's line: { fps, ms, triangles, calls } → 'FPS 60 · 16.7 ms · △ 12,345 · 8 draws' (– for a number not known). */
export function perfText({ fps, ms, triangles, calls } = {}) {
  const f = Number.isFinite(fps) ? fps.toFixed(0) : '–';
  const m = Number.isFinite(ms) ? ms.toFixed(1) : '–';
  const n = Math.round(Number(calls ?? 0)) || 0;
  return `FPS ${f} · ${m} ms · △ ${(Number(triangles ?? 0) || 0).toLocaleString('en-US')} · ${n} ${n === 1 ? 'draw' : 'draws'}`;
}

/** How it is kept: the frame time eased over ~20 frames (as main.js's FPS), the text redrawn four times a second. */
const EASE = 0.05;
const EVERY = 0.25;

/** Its look: the main page's #perf (src/style.css), for a page without that sheet. */
const STYLE = 'position:fixed;right:8px;top:8px;z-index:46;padding:4px 8px;border-radius:6px;background:rgba(12,14,18,0.86);border:1px solid rgba(255,255,255,0.12);color:#ddd;font:12px/1.4 ui-monospace,monospace;pointer-events:none;white-space:pre';

export class PerfReadout {
  /** parent: where it goes (the page's body); style: its CSS (null: the page styles #perf itself). */
  constructor({ parent = globalThis.document?.body, id = 'perf', style = STYLE } = {}) {
    this.ms = null;
    this.t = 0;
    this.el = globalThis.document?.createElement('div') ?? null;
    if (this.el) {
      this.el.id = id;
      if (style) this.el.style.cssText = style;
      parent?.appendChild(this.el);
    }
  }
  /** The frame's numbers: { fps, ms, triangles, calls }. */
  get numbers() {
    return { fps: this.ms ? 1000 / this.ms : null, ms: this.ms, triangles: this.triangles ?? 0, calls: this.calls ?? 0 };
  }
  /** Each frame, after the render: dt in seconds, the renderer (its info.render: the last render's triangles and calls). */
  update(dt, renderer = null) {
    // (a first frame's 0 not counted)
    if (dt > 0) {
      const ms = Math.max(dt, 1e-3) * 1000;
      this.ms = this.ms == null ? ms : this.ms + (ms - this.ms) * EASE;
    }
    const r = renderer?.info?.render;
    if (r) (this.triangles = r.triangles), (this.calls = r.calls);
    this.t -= dt;
    if (this.t > 0) return;
    this.t = EVERY;
    if (this.el) this.el.textContent = perfText(this.numbers);
  }
}
