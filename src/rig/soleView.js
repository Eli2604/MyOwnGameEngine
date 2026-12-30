import { mk } from '../ui/dom.js';
import { TREADS } from '../ai/agentKit.js';
import { treadId, SOLES } from '../sim/groundMarks.js';

/**
 * The sole seen from below, as a picture to work on (the Footwear group, rig/agentKitPanel.js):
 * the footwear's outsole close up, drawn with the same outline and tread patterns the prints
 * use (sim/groundMarks.js; render/groundMarks.js sole), so what is changed here is what his
 * steps leave in sand, mud, soil, grass and snow.
 *
 *  - The view: the sole, toe up, heel down (a boot's, a shoe's or a bare foot's, from his
 *    footwear). Drag the toe or the heel handle to make it longer or shorter; drag a side
 *    handle to make it wider or narrower.
 *  - The tread: the patterns as small pictures of the sole (lugs, blocks, ribs, knobby, smooth);
 *    click one to choose it (its groove depth is the pattern's own).
 *  - The groove depth: a cut through the ground: drag down to press the grooves deeper, up for
 *    shallower. At 0 mm the sole leaves no grooves.
 *
 * soleView(fs, { onLive(patch), onDone(patch) }): fs is the agent's sole (footSpecOf: L, W in m,
 * tread, groove in m, sole 'boot' | 'shoe' | 'bare'); patch is { L, W, tread, groove } in the
 * gear's units (m). onLive applies it while a drag goes on (the figure follows at once, the
 * panel stays); onDone applies it and lets the panel draw itself again.
 */
export function soleView(fs, { onLive, onDone }) {
  const shape = SOLES[fs.sole]?.shape ?? 0; // (0/1 boot or shoe, 2 bare: sim/groundMarks.js SOLES)
  const bare = shape > 1.5;
  const st = { L: fs.L * 100, W: fs.W * 100, tread: fs.tread ?? 'lugs', groove: bare ? 0 : Math.round(fs.groove * 1000 * 2) / 2 };
  if (st.tread === 'smooth') st.groove = 0;
  const patch = () => ({ L: +(st.L / 100).toFixed(3), W: +(st.W / 100).toFixed(3), tread: st.tread, groove: +(st.groove / 1000).toFixed(4) });
  const wrap = mk('div', 'agSole');
  wrap.dataset.kit = 'soleEditor';
  wrap.style.cssText = 'margin:4px 0 6px';

  // --- the sole from below
  const CW = 280, CH = 320, PX = 6.8, cx = CW / 2, cy = CH / 2;
  const view = document.createElement('canvas');
  view.width = CW; view.height = CH;
  view.className = 'agSoleView';
  view.dataset.kit = 'soleCanvas';
  view.style.cssText = 'display:block;width:100%;max-width:280px;margin:0 auto;border-radius:6px;background:radial-gradient(circle at 40% 30%,#4b4b4f,#1c1c1f 78%);touch-action:none';
  view.tabIndex = 0;
  const gv = ctx2d(view); // (no canvas in a DOM-less test: the widget is built, nothing is drawn)
  const out = mk('span', 'agSoleOut');
  out.dataset.kit = 'soleOut';
  out.style.cssText = 'display:block;text-align:center;font-size:11px;opacity:.88;margin-top:3px;min-height:14px';

  // --- the tread patterns
  const wraps = mk('div', 'agSoleWraps');
  wraps.dataset.kit = 'soleTreads';
  wraps.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;justify-content:center;margin-top:6px';
  const sw = {};
  for (const k of Object.keys(TREADS)) {
    const b = mk('button', 'agSoleSw');
    b.type = 'button';
    b.dataset.kit = `tread:${k}`;
    b.title = TREADS[k].label + (bare ? ' (bare feet leave the foot itself, no tread)' : `: grooves ${TREADS[k].depth > 0 ? (TREADS[k].depth * 1000).toFixed(0) + ' mm deep' : 'none'}`);
    b.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:1px;padding:2px;border:1px solid transparent;border-radius:5px;background:rgba(255,255,255,.04);color:inherit;font:inherit;cursor:pointer;width:auto !important;height:auto !important;min-height:0 !important;flex:0 0 auto';
    const c = document.createElement('canvas');
    c.width = 48; c.height = 66;
    c.style.cssText = 'display:block;border-radius:3px;background:#242427';
    const lab = mk('span', null, TREADS[k].label.replace(/ \(.*\)$/, '').replace('Small ', ''));
    lab.style.cssText = 'font-size:9px;opacity:.85';
    b.append(c, lab);
    b.addEventListener('click', () => {
      if (bare) return;
      st.tread = k;
      st.groove = Math.round(TREADS[k].depth * 1000 * 2) / 2;
      drawAll();
      onDone(patch());
    });
    sw[k] = { b, c };
    wraps.append(b);
  }

  // --- the groove depth (a cut through the ground)
  const DW = 280, DH = 46;
  const dep = document.createElement('canvas');
  dep.width = DW; dep.height = DH;
  dep.className = 'agSoleDepth';
  dep.dataset.kit = 'soleDepth';
  dep.style.cssText = 'display:block;width:100%;max-width:280px;margin:5px auto 0;border-radius:4px;background:#1c1c1e;touch-action:none';
  const gd = ctx2d(dep);

  const fmt = () => {
    const t = TREADS[st.tread]?.label ?? st.tread;
    out.textContent = bare
      ? `Bare foot · ${st.L.toFixed(1)} × ${st.W.toFixed(1)} cm · no grooves`
      : `${st.L.toFixed(1)} × ${st.W.toFixed(1)} cm · ${t.replace(/ \(.*\)$/, '').toLowerCase()} · ${st.groove > 0 ? 'grooves ' + st.groove.toFixed(1) + ' mm' : 'no grooves'}`;
    view.setAttribute('aria-label', `Sole seen from below: ${out.textContent}`);
    view.title = 'The sole from below: drag the toe or heel handle for its length, the side handles for its width';
    dep.title = bare ? 'Bare feet leave no grooves' : 'Drag down to press the grooves deeper into the ground, up for shallower';
    dep.style.opacity = bare ? '0.35' : '1';
    dep.style.cursor = bare ? 'default' : 'ns-resize';
    for (const [k, o] of Object.entries(sw)) {
      const on = !bare && k === st.tread;
      o.b.classList.toggle('on', on);
      o.b.style.borderColor = on ? '#ffd24a' : 'transparent';
      o.b.style.background = on ? 'rgba(255,210,74,.16)' : 'rgba(255,255,255,.04)';
      o.b.disabled = bare;
      o.b.style.opacity = bare ? '0.35' : '1';
      o.b.style.cursor = bare ? 'default' : 'pointer';
    }
  };

  const handles = () => [
    { id: 'toe', x: cx, y: cy - (st.L * PX) / 2, cur: 'ns-resize' },
    { id: 'heel', x: cx, y: cy + (st.L * PX) / 2, cur: 'ns-resize' },
    { id: 'left', x: cx - (st.W * PX) / 2, y: cy, cur: 'ew-resize' },
    { id: 'right', x: cx + (st.W * PX) / 2, y: cy, cur: 'ew-resize' },
  ];
  const drawView = () => {
    if (!gv) return;
    drawSole(gv, CW, CH, { L: st.L, W: st.W, tread: st.tread, groove: st.groove, shape, px: PX, cx, cy });
    for (const h of handles()) {
      gv.beginPath();
      gv.arc(h.x, h.y, 6.5, 0, Math.PI * 2);
      gv.fillStyle = drag === h.id ? '#ffd24a' : h.id === hover ? '#ffe9a8' : 'rgba(255,255,255,0.88)';
      gv.fill();
      gv.lineWidth = 1.5;
      gv.strokeStyle = 'rgba(0,0,0,0.6)';
      gv.stroke();
    }
  };
  const drawSw = () => {
    for (const [k, o] of Object.entries(sw)) {
      const g = ctx2d(o.c);
      if (!g) continue;
      drawSole(g, o.c.width, o.c.height, { L: 30, W: 11.5, tread: k, groove: Math.max(3, TREADS[k].depth * 1000), shape, px: 1.6, cx: o.c.width / 2, cy: o.c.height / 2 });
    }
  };
  const drawDep = () => {
    const g = gd;
    if (!g) return;
    g.clearRect(0, 0, DW, DH);
    // the ground: a band of soil at the bottom
    const y0 = 18;
    g.fillStyle = '#4b3929';
    g.fillRect(0, y0, DW, DH - y0);
    g.fillStyle = '#6a5340';
    g.fillRect(0, y0, DW, 2);
    // the sole: a strip of rubber over it, with its teeth pressed in to the groove's depth
    const dpx = st.groove * 1.55; // (mm → px; 15 mm goes through the band)
    const id = treadId(st.tread);
    const n = bare || id === 4 || st.groove <= 0 ? 0 : id === 0 || id === 3 ? 9 : id === 1 ? 12 : 8;
    g.fillStyle = '#2b2b2e';
    g.fillRect(70, 4, 140, 10);
    g.fillStyle = '#6e6a62';
    g.fillRect(70, 4, 140, 1.5);
    const tooth = (x, w, d) => {
      g.fillStyle = '#2b2b2e';
      g.fillRect(x, 14, w, d);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(x, 14 + d, w, 1.5);
    };
    if (n) {
      const pitch = 140 / n, tw = pitch * (id === 1 ? 0.5 : 0.45);
      for (let i = 0; i < n; i++) tooth(70 + i * pitch + (pitch - tw) / 2, tw, 2 + dpx);
    } else {
      g.fillStyle = '#2b2b2e';
      g.fillRect(70, 14, 140, 2);
    }
    // what it leaves: the grooves in the soil, as deep as the teeth go
    if (n) {
      const pitch = 140 / n, tw = pitch * (id === 1 ? 0.5 : 0.45);
      g.fillStyle = 'rgba(20,14,9,0.55)';
      for (let i = 0; i < n; i++) g.fillRect(70 + i * pitch + (pitch - tw) / 2, y0 + 2, tw, dpx);
    }
    g.fillStyle = '#f2ead9';
    g.font = 'bold 12px system-ui, sans-serif';
    g.textBaseline = 'middle';
    g.fillText(bare ? 'no grooves' : st.groove > 0 ? `${st.groove.toFixed(1)} mm` : '0 mm · no grooves', 218, DH / 2);
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.font = '10px system-ui, sans-serif';
    g.fillText('grooves', 218, DH / 2 - 12);
  };
  const drawAll = () => {
    fmt();
    drawView();
    drawSw();
    drawDep();
  };

  // --- dragging on the picture
  let drag = null, hover = null;
  const at = (e) => {
    const r = view.getBoundingClientRect();
    return [(e.clientX - r.left) * CW / Math.max(1, r.width), (e.clientY - r.top) * CH / Math.max(1, r.height)];
  };
  const pick = ([x, y]) => {
    let best = null, bd = 16;
    for (const h of handles()) {
      const d = Math.hypot(h.x - x, h.y - y);
      if (d < bd) (bd = d), (best = h.id);
    }
    return best;
  };
  view.addEventListener('pointermove', (e) => {
    const [x, y] = at(e);
    if (drag) {
      if (drag === 'toe' || drag === 'heel') st.L = round1(clamp(2 * ((drag === 'toe' ? cy - y : y - cy) / PX), 18, 42));
      else st.W = round1(clamp(2 * Math.abs(x - cx) / PX, 6, 22));
      drawAll();
      onLive(patch());
      return;
    }
    const h = pick([x, y]);
    view.style.cursor = h ? (h === 'toe' || h === 'heel' ? 'ns-resize' : 'ew-resize') : 'default';
    if (h !== hover) (hover = h), drawView();
  });
  view.addEventListener('pointerleave', () => {
    if (hover) (hover = null), drawView();
  });
  view.addEventListener('pointerdown', (e) => {
    const [x, y] = at(e);
    const h = pick([x, y]);
    if (!h) return;
    e.preventDefault();
    drag = h;
    view.setPointerCapture?.(e.pointerId);
    drawView();
  });
  const endView = (e) => {
    if (!drag) return;
    drag = null;
    view.releasePointerCapture?.(e.pointerId);
    drawView();
    onDone(patch());
  };
  view.addEventListener('pointerup', endView);
  view.addEventListener('pointercancel', endView);

  // --- dragging the groove depth
  let depDrag = null;
  const depAt = (e) => {
    const r = dep.getBoundingClientRect();
    return (e.clientY - r.top) * DH / Math.max(1, r.height);
  };
  const setDepth = (mm) => {
    st.groove = Math.round(clamp(mm, 0, 15) * 2) / 2;
    if (st.groove <= 0 && st.tread !== 'smooth') st.groove = 0;
    drawAll();
    onLive(patch());
  };
  dep.addEventListener('pointerdown', (e) => {
    if (bare) return;
    e.preventDefault();
    depDrag = { y: depAt(e), g: st.groove };
    dep.setPointerCapture?.(e.pointerId);
  });
  dep.addEventListener('pointermove', (e) => {
    if (!depDrag) return;
    setDepth(depDrag.g + (depAt(e) - depDrag.y) / 1.55);
  });
  const endDep = (e) => {
    if (!depDrag) return;
    depDrag = null;
    dep.releasePointerCapture?.(e.pointerId);
    onDone(patch());
  };
  dep.addEventListener('pointerup', endDep);
  dep.addEventListener('pointercancel', endDep);

  wrap.append(view, out, wraps, dep);
  drawAll();
  return wrap;
}

const ctx2d = (c) => (typeof c?.getContext === 'function' ? c.getContext('2d') : null);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round1 = (v) => Math.round(v * 2) / 2; // (half a centimetre: the sizes' step)
const fract = (x) => x - Math.floor(x);
const sdE = (x, y, rx, ry) => (Math.hypot(x / rx, y / ry) - 1) * Math.min(rx, ry);
const smin = (a, b, k) => {
  const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
};

/** The sole's signed distance at q (x: heel −0.5 .. toe +0.5; y: across), as render/groundMarks.js sole. */
function sdSole(x, y, shape) {
  if (shape > 1.5) {
    // a bare foot: the ball, the heel, the outer edge, the toes
    let d = smin(smin(sdE(x - 0.12, y - 0.02, 0.2, 0.42), sdE(x + 0.3, y + 0.03, 0.17, 0.33), 0.06), sdE(x + 0.08, y + 0.22, 0.28, 0.16), 0.05);
    for (let i = 0; i < 5; i++) {
      const f = i, sc = (1 - f * 0.1) * (i === 0 ? 1.35 : 1);
      d = Math.min(d, sdE(x - (0.4 - f * 0.025 - f * f * 0.006), y - (0.3 - f * 0.16), 0.055 * sc, 0.1 * sc));
    }
    return d;
  }
  // a boot or a shoe: the sole's outline, its waist
  return smin(sdE(x - 0.15, y, 0.36, 0.5), sdE(x + 0.31, y, 0.2, 0.44), 0.12);
}

/** The tread's pressed depth (0..1) at q, as render/groundMarks.js sole: lugs, blocks, ribs, knobby, smooth. */
function treadAt(x, y, id, td) {
  if (td <= 0.01 || id > 3) return 0;
  const ay = Math.abs(y);
  const k = Math.min(td, 1);
  if (id === 0) return (fract(x * 8.5 + ay * 2.4) >= 0.5 ? 1 : 0) * (Math.abs(x + 0.12) - 0.04 >= 0.06 ? 1 : 0) * k;
  if (id === 1) return (fract(x * 13) * fract(y * 6 + 0.5) >= 0.35 ? 0.6 : 0) * k;
  if (id === 2) return (fract(x * 9) >= 0.45 ? 0.85 : 0) * k;
  return (fract(x * 7 + ay * 3) >= 0.55 ? 1 : 0) * k;
}

/**
 * The sole drawn into a 2D canvas: rubber lit from the upper left, its grooves carved darker (deeper
 * grooves bite harder; 0 mm: none), a pale rim at its edge (the sole's wall seen from below).
 * o: { L, W (cm), tread, groove (mm), shape, px (pixels per cm), cx, cy }.
 */
export function drawSole(g, cw, ch, o) {
  if (!g?.createImageData) return;
  const hl = (o.L * o.px) / 2, hw = (o.W * o.px) / 2;
  const img = g.createImageData(cw, ch);
  const D = img?.data;
  if (!D) return; // (a stand-in canvas: no pixels to write)
  const id = treadId(o.tread);
  const bare = o.shape > 1.5;
  const td = bare ? 0 : clamp((o.groove / 1000) * 100, 0, 1.5);
  const kd = clamp(o.groove / 12, 0, 1); // (how dark a groove reads: the deeper, the more)
  const pad = 1.35;
  const x0 = Math.max(0, Math.floor(o.cx - hw * pad)), x1 = Math.min(cw - 1, Math.ceil(o.cx + hw * pad));
  const y0 = Math.max(0, Math.floor(o.cy - hl * pad)), y1 = Math.min(ch - 1, Math.ceil(o.cy + hl * pad));
  const pxQ = 1.6 / Math.max(1, Math.min(hl, hw)); // (q units in 1.6 px: the edge's softness)
  for (let y = y0; y <= y1; y++) {
    const qx = (o.cy - y) / hl;
    for (let x = x0; x <= x1; x++) {
      const qy = (x - o.cx) / hw;
      const d = sdSole(qx, qy, o.shape);
      if (d > pxQ) continue;
      const a = clamp(0.5 - d / pxQ, 0, 1);
      if (a <= 0) continue;
      const tr = bare ? 0 : treadAt(qx, qy, id, td);
      const lit = 0.78 + 0.32 * clamp(0.55 - 0.55 * qy - 0.12 * qx, 0, 1);
      let r = 50 * lit, gg = 49 * lit, b = 48 * lit;
      if (tr > 0) {
        const dark = 1 - 0.78 * clamp(tr, 0, 1) * (0.3 + 0.7 * kd);
        r *= dark; gg *= dark; b *= dark;
      }
      const rim = clamp(1 + d / (pxQ * 3.4), 0, 1);
      if (rim > 0) {
        const w = rim * 0.8;
        r += (132 - r) * w; gg += (124 - gg) * w; b += (108 - b) * w;
      }
      const i = (x + y * cw) * 4;
      D[i] = r; D[i + 1] = gg; D[i + 2] = b; D[i + 3] = a * 255;
    }
  }
  g.clearRect(0, 0, cw, ch);
  g.putImageData(img, 0, 0);
}
