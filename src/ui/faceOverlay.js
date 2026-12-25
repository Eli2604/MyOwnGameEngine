/**
 * Handles drawn as an overlay over a 3D view (FEAT-375, WP-EMOTE; the user: "hair strands and emotions via view as overlay so
 * these can be tweaked"): points (and lines through points) given in the world, drawn as an SVG over the canvas each frame,
 * picked and dragged with the mouse; the drag handed back in screen pixels. Knows nothing of faces, hair or heads: the face's
 * emotion editor (rig/emotionEditor.js) draws its control points with it; a hair guide's polyline is a line and its points.
 *
 *   faceOverlay({ canvas, camera, points, lines, onDrag, onEnd, onPick }) → { el, update(), show(on), shown, dragging, dispose() }
 *     points()  → [{ id, at (THREE.Vector3, world), label, colour, on (drawn larger), r (px) }]
 *     lines()   → [{ id, pts: [THREE.Vector3], colour }]  (optional)
 *     onDrag(id, [dx, dy] px since the last move, ev); onEnd(id); onPick(id) (pressed)
 *   toScreen(v, camera, rect, out) → [x, y] px in the canvas's box, or null behind the camera (pure but three's project)
 * update() each frame (the camera or the figure moved); it runs its own animation frame while shown, run: false not.
 * (WP-FIX9, ENG-139) update() writes only what changed (an attribute, a style, a label): a still face costs no DOM work a
 * frame, so the page's layout is not dirtied 60 times a second; update() inside update() (a points() that asks for one) is
 * ignored, not recursed.
 */
const NS = 'http://www.w3.org/2000/svg';

/** A world point on the screen: px in the canvas's box (rect: { width, height }), null behind the camera. */
export function toScreen(v, camera, rect, out = [0, 0]) {
  const p = v.clone().project(camera);
  if (p.z > 1 || p.z < -1) return null;
  out[0] = (p.x * 0.5 + 0.5) * rect.width;
  out[1] = (-p.y * 0.5 + 0.5) * rect.height;
  return out;
}

export function faceOverlay({ canvas, camera, points = () => [], lines = () => [], onDrag = null, onEnd = null, onPick = null, run = true } = {}) {
  const svg = document.createElementNS(NS, 'svg');
  svg.dataset.id = 'faceOverlay';
  svg.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:20;overflow:visible;display:none';
  (document.body ?? canvas.parentNode).append(svg);
  const dots = new Map(), paths = new Map();
  const O = { el: svg, shown: false, dragging: null, writes: 0 };
  let raf = null, busy = false;
  // (an element's attributes and styles as last written: written again only when they change)
  const last = new WeakMap();
  const memo = (e) => {
    let m = last.get(e);
    if (!m) last.set(e, (m = {}));
    return m;
  };
  const attr = (e, k, v) => {
    const m = memo(e), s = String(v);
    if (m['a:' + k] === s) return;
    m['a:' + k] = s;
    e.setAttribute(k, s);
    O.writes++;
  };
  const css = (e, k, v) => {
    const m = memo(e);
    if (m['s:' + k] === v) return;
    m['s:' + k] = v;
    e.style[k] = v;
    O.writes++;
  };
  const text = (e, v) => {
    const m = memo(e);
    if (m.t === v) return;
    m.t = v;
    e.textContent = v;
    O.writes++;
  };

  function dot(id) {
    let c = dots.get(id);
    if (c) return c;
    c = document.createElementNS(NS, 'circle');
    c.dataset.id = 'handle-' + id;
    c.style.cssText = 'pointer-events:auto;cursor:grab;stroke:#111;stroke-width:1.5';
    const t = document.createElementNS(NS, 'title');
    c.append(t);
    let last = null;
    c.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation?.();
      ev.preventDefault?.();
      c.setPointerCapture?.(ev.pointerId);
      last = [ev.clientX, ev.clientY];
      O.dragging = id;
      onPick?.(id);
    });
    c.addEventListener('pointermove', (ev) => {
      if (!last || O.dragging !== id) return;
      const d = [ev.clientX - last[0], ev.clientY - last[1]];
      last = [ev.clientX, ev.clientY];
      if (d[0] || d[1]) onDrag?.(id, d, ev);
    });
    const up = () => {
      if (!last) return;
      last = null;
      O.dragging = null;
      onEnd?.(id);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    svg.append(c);
    dots.set(id, c);
    return c;
  }

  O.update = () => {
    if (!O.shown || busy) return;
    busy = true;
    try {
      draw();
    } finally {
      busy = false;
    }
  };
  function draw() {
    const rect = canvas.getBoundingClientRect();
    css(svg, 'left', rect.left + 'px');
    css(svg, 'top', rect.top + 'px');
    attr(svg, 'width', rect.width);
    attr(svg, 'height', rect.height);
    const s = [0, 0], seenL = new Set();
    for (const L of lines() ?? []) {
      let p = paths.get(L.id);
      if (!p) {
        p = document.createElementNS(NS, 'polyline');
        p.style.cssText = 'fill:none;stroke-width:1.5;pointer-events:none';
        if (svg.prepend) svg.prepend(p);
        else svg.append(p);
        paths.set(L.id, p);
      }
      seenL.add(L.id);
      const xy = [];
      for (const v of L.pts) if (toScreen(v, camera, rect, s)) xy.push(s[0].toFixed(1) + ',' + s[1].toFixed(1));
      attr(p, 'points', xy.join(' '));
      css(p, 'stroke', L.colour ?? '#9cf');
    }
    for (const [id, p] of paths) if (!seenL.has(id)) p.remove(), paths.delete(id);
    const seen = new Set();
    for (const P of points() ?? []) {
      const c = dot(P.id);
      seen.add(P.id);
      const at = toScreen(P.at, camera, rect, s);
      css(c, 'display', at ? '' : 'none');
      if (!at) continue;
      attr(c, 'cx', s[0].toFixed(1));
      attr(c, 'cy', s[1].toFixed(1));
      attr(c, 'r', (P.r ?? 5) * (P.on || O.dragging === P.id ? 1.4 : 1));
      css(c, 'fill', P.colour ?? '#ffd24a');
      if (c.firstChild) text(c.firstChild, P.label ?? P.id);
    }
    for (const [id, c] of dots) if (!seen.has(id)) c.remove(), dots.delete(id);
  }

  const loop = () => {
    raf = null;
    if (!O.shown) return;
    O.update();
    raf = globalThis.requestAnimationFrame?.(loop) ?? null;
  };
  O.show = (on = true) => {
    O.shown = !!on;
    svg.style.display = O.shown ? '' : 'none';
    if (O.shown) (O.update(), run && raf == null && (raf = globalThis.requestAnimationFrame?.(loop) ?? null));
    else if (raf != null) globalThis.cancelAnimationFrame?.(raf), (raf = null);
    return O.shown;
  };
  O.dispose = () => {
    O.show(false);
    svg.remove();
    dots.clear();
    paths.clear();
  };
  return O;
}
