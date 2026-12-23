/**
 * The sight pictures over the walk-through's view (player/walk.js): the scope's (a black ring round a
 * round field, a mil-dot reticle that wanders with your sway: ai/sway.js), the red dot's, the
 * launcher's leaf sight (the range the arc reaches at your pitch: player/arms.js glRange) and the
 * bullet cam's caption. DOM only (no three.js); made on first use, nothing done while hidden.
 *
 * The reticle's dots are a milliradian apart at the scope's zoom: the field of view's mrad per pixel
 * from the camera's fov, so a dot is where a round dropping that far lands (sim/bulletFlight.js holdAt).
 */
export class ScopeView {
  constructor(parent) {
    this.parent = parent ?? (typeof document !== 'undefined' ? document.body : null);
    this.el = null;
    this.shown = null;
  }
  make() {
    if (this.el || !this.parent || typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.className = 'scopeView';
    el.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:6;display:none';
    const cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    el.appendChild(cv);
    const cap = document.createElement('div');
    cap.style.cssText = 'position:absolute;left:50%;bottom:9%;transform:translateX(-50%);font:600 13px system-ui,sans-serif;color:#e8eef5;text-shadow:0 1px 2px #000;letter-spacing:.04em;white-space:nowrap';
    el.appendChild(cap);
    this.parent.appendChild(el);
    this.el = el;
    this.cv = cv;
    this.cap = cap;
  }
  hide() {
    if (this.el && this.shown) {
      this.el.style.display = 'none';
      this.shown = null;
    }
  }
  /**
   * Draw: o.kind 'scope' | 'reddot' | 'gl' | 'cam'; o.k (0..1, how far up to the eye); o.sway [x, y]
   * mrad; o.fov (deg, the camera's vertical); o.zoom; o.breath ('hold' …); o.text (a caption);
   * o.range (the launcher's arc, m).
   */
  draw(o) {
    this.make();
    if (!this.el) return;
    if (this.shown !== o.kind) {
      this.el.style.display = '';
      this.shown = o.kind;
    }
    const cv = this.cv;
    const W = cv.clientWidth || 800, H = cv.clientHeight || 600;
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const g = cv.getContext('2d');
    g.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2;
    // px per mrad at this fov
    const pxPerMrad = H / ((o.fov ?? 10) * (Math.PI / 180) * 1000);
    const sx = (o.sway?.[0] ?? 0) * pxPerMrad, sy = -(o.sway?.[1] ?? 0) * pxPerMrad;
    this.cap.textContent = o.text ?? '';
    if (o.kind === 'scope') {
      const R = Math.min(W, H) * 0.46;
      // the tube's black round the field (the field drifts a little with the sway)
      g.globalAlpha = Math.min(1, (o.k ?? 1) * 1.4);
      g.fillStyle = '#000';
      g.beginPath();
      g.rect(0, 0, W, H);
      g.arc(cx + sx * 0.15, cy + sy * 0.15, R, 0, Math.PI * 2, true);
      g.fill('evenodd');
      // the lens' darkening at its rim
      const grd = g.createRadialGradient(cx, cy, R * 0.75, cx, cy, R);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(1, 'rgba(0,0,0,0.55)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.fill();
      // the reticle: fine cross, thick posts outside, mil dots
      const rx = cx + sx, ry = cy + sy;
      g.strokeStyle = '#0b0b0b';
      g.fillStyle = '#0b0b0b';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(rx - R, ry);
      g.lineTo(rx + R, ry);
      g.moveTo(rx, ry - R);
      g.lineTo(rx, ry + R);
      g.stroke();
      const post = Math.min(R * 0.55, 5 * pxPerMrad);
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(rx - R, ry);
      g.lineTo(rx - post, ry);
      g.moveTo(rx + post, ry);
      g.lineTo(rx + R, ry);
      g.moveTo(rx, ry + post);
      g.lineTo(rx, ry + R);
      g.stroke();
      for (let i = 1; i <= 4; i++) {
        const d = i * pxPerMrad;
        if (d > post) break;
        for (const [ax, ay] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
          g.beginPath();
          g.ellipse(rx + ax, ry + ay, ay ? 2.2 : 1.6, ay ? 1.6 : 2.2, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.globalAlpha = 1;
      g.font = '600 12px system-ui,sans-serif';
      g.fillStyle = '#d8e0e8';
      g.fillText(`${o.zoom ?? 4}×`, cx + R * 0.62, cy + R * 0.82);
      if (o.breath && o.breath !== 'free') {
        g.fillStyle = o.breath === 'hold' ? '#9fe0a0' : o.breath === 'strain' ? '#ff8a6a' : '#e0d090';
        g.fillText({ hold: 'breath held', strain: 'straining…', recover: 'breathing' }[o.breath], cx - R * 0.8, cy + R * 0.82);
      }
    } else if (o.kind === 'reddot') {
      g.fillStyle = 'rgba(255,40,24,0.95)';
      g.beginPath();
      g.arc(cx + sx, cy + sy, 2.4, 0, Math.PI * 2);
      g.fill();
    } else if (o.kind === 'gl') {
      // the leaf sight: a post and the arc's range at your pitch
      g.strokeStyle = 'rgba(230,240,255,0.85)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(cx - 14, cy);
      g.lineTo(cx + 14, cy);
      g.moveTo(cx, cy);
      g.lineTo(cx, cy + 12);
      g.stroke();
      g.font = '600 12px system-ui,sans-serif';
      g.fillStyle = '#e8eef5';
      g.fillText(o.range ? `${Math.round(o.range)} m` : '—', cx + 18, cy + 4);
    } else if (o.kind === 'cam') {
      // the follow cam: bars top and bottom
      g.fillStyle = 'rgba(0,0,0,0.85)';
      g.fillRect(0, 0, W, H * 0.07);
      g.fillRect(0, H * 0.93, W, H * 0.07);
    }
  }
}
