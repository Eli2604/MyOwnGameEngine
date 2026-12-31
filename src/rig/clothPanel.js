import { CLOTH_TEMPLATES, CLOTH_TEMPLATE_KEYS, CLOTH_MATERIALS, CLOTH_MATERIAL_KEYS, PRINTS, templateGarment, normalizeCloth, normalizeGarment, encodeCloth, clothBytes, edgeAt, edgeControl, outlineOf, seamsOf, sewn, layered, refasten } from '../sim/clothPattern.js';
import { POCKET_KINDS, FASTEN } from '../sim/clothFasten.js';

/**
 * The Cloth tab (the sculpting tool's phase 4; beside 🗿 Body and ✂ Groom in the Rig's sculpt mode,
 * rig/sculptPanel.js): his garments by patterns (sim/clothPattern.js), draped on his bare body as
 * sculpted (sim/clothDrape.js, drawn by operator/clothFigure.js).
 *  - **Garments**, in the order he puts them on (layer: a shirt under a jacket under a coat; his
 *    plate carrier over them all): add one from a template (T-shirt, shirt, jacket, coat, combat
 *    smock, trousers, cargo trousers, breeches, skirt, dress, waistcoat, period coat, cloak or cape,
 *    hood, tabard, apron, scarf; boots and gloves as shells), the soldier's set, move up or down,
 *    take off.
 *  - **Per garment**: its material (cotton, wool, leather, canvas, denim, silk, nylon: stretch, bend,
 *    weight, friction), colour, print and its colour, fit (ease), thickness, layer; its fastening (a zip,
 *    buttons, snaps, a hood's drawstring: what its template has), how open it is (from the top down) and its
 *    pockets (patch, welt, flap, none), its pattern cut again for them (FEAT-409: sim/clothFasten.js).
 *  - **The pattern**: its panels laid flat, each outline's points as square handles (drag), each
 *    edge's curve by its round handle (drag), a point added on an edge (double-click) or taken off
 *    (Alt+click); seams drawn in a colour of their own on both edges, sewn by clicking two edges
 *    (✂ Sew) or unpicked (Unpick); a panel's edges pinned (held on him: a waistband) and whether it
 *    moves live (a skirt, a cape). Every change draped again on him (at most every 400 ms) and saved
 *    into his looks (`looks.cloth`, compact).
 *
 * clothTab(env) → { draw(container), close(), state, api: (add, remove, select, move, set, movePoint,
 *   setBulge, insertPoint, deletePoint, sew, unpick, togglePin, toggleLive, cloth()) }.
 * env: { stored() (his looks' cloth), save(cloth), stats() (the figure's cloth stats) }.
 */
const SEAM_COLS = ['#e8a33d', '#5ac8fa', '#a3e635', '#f472b6', '#c084fc', '#fbbf24', '#34d399', '#f87171', '#60a5fa', '#facc15'];
const el = (t, p = {}, ...c) => {
  const e = document.createElement(t);
  Object.assign(e, p);
  for (const x of c) e.append(x);
  return e;
};

export function clothTab(env) {
  let C = normalizeCloth(env.stored?.()) ?? { v: 1, g: [] };
  const state = { sel: C.g.length ? 0 : -1, panel: -1, mode: 'move', pick: null, drag: null, msg: '' };
  let box = null, canvas = null, layout = null;
  let saveT = 0;
  const cloth = () => (C.g.length ? C : null);
  const save = (now = false) => {
    clearTimeout(saveT);
    const go = () => {
      env.save?.(cloth() ? encodeCloth(C) : null);
      readOut();
    };
    if (now) go();
    else saveT = setTimeout(go, 400);
  };
  const G = () => C.g[state.sel] ?? null;
  const changed = (redraw = true, now = false) => {
    C = normalizeCloth(C) ?? { v: 1, g: [] };
    if (state.sel >= C.g.length) state.sel = C.g.length - 1;
    if (redraw) draw();
    else paint();
    save(now);
  };

  /* ---------- the pattern's edits ---------- */
  const api = {
    cloth,
    add(t, over = {}) {
      const g = templateGarment(t, over);
      if (!g) return null;
      C.g.push(g);
      state.sel = C.g.length - 1;
      state.panel = -1;
      changed(true, true);
      return g;
    },
    /** A whole set at once (templates and their fields: [[key, over]…]): draped once. */
    replace(list) {
      C.g = list.map(([t, o]) => templateGarment(t, o ?? {})).filter(Boolean);
      state.sel = C.g.length - 1;
      state.panel = -1;
      changed(true, true);
    },
    /** The soldier's: a combat smock, cargo trousers, boots, gloves. */
    soldier() {
      C.g = [templateGarment('cargo'), templateGarment('smock'), templateGarment('boots'), templateGarment('gloves')];
      state.sel = 1;
      changed(true, true);
    },
    remove(i = state.sel) {
      C.g.splice(i, 1);
      state.sel = Math.min(state.sel, C.g.length - 1);
      changed(true, true);
    },
    select(i) {
      state.sel = i;
      state.panel = -1;
      state.pick = null;
      draw();
    },
    /** Up or down the order he puts them on (its layer swapped with the next one's). */
    move(i, d) {
      const L = layered(C);
      const a = C.g[i];
      const k = L.indexOf(a), b = L[k + d];
      if (!b) return;
      if (a.layer === b.layer) a.layer = Math.max(0, Math.min(9, a.layer + d));
      else [a.layer, b.layer] = [b.layer, a.layer];
      changed();
    },
    set(patch, i = state.sel) {
      const g = C.g[i];
      if (!g) return;
      Object.assign(g, patch);
      C.g[i] = normalizeGarment(g) ?? g;
      changed(false);
    },
    movePoint(pi, k, u, v) {
      const p = G()?.panels?.[pi];
      if (!p) return;
      p.pts[k][0] = u;
      p.pts[k][1] = v;
      changed(false);
    },
    setBulge(pi, e, b) {
      const p = G()?.panels?.[pi];
      if (!p) return;
      p.pts[e][2] = Math.max(-0.6, Math.min(0.6, b));
      changed(false);
    },
    /** A point added on edge e at t (the edge split; its seams stay on the first half, the edges after renumbered). */
    insertPoint(pi, e, t = 0.5) {
      const g = G(), p = g?.panels?.[pi];
      if (!p || p.pts.length >= 48) return;
      const q = edgeAt(p, e, t, [0, 0]);
      const b = p.pts[e][2];
      p.pts.splice(e + 1, 0, [q[0], q[1], b / 2]);
      p.pts[e][2] = b / 2;
      p.e.splice(e + 1, 0, p.e[e] + "'");
      p.pin = p.pin.map((x) => (x > e ? x + 1 : x));
      if (p.pin.includes(e)) p.pin.push(e + 1);
      g.seams = g.seams.map(([a, ea, b2, eb]) => [a, a === pi && ea > e ? ea + 1 : ea, b2, b2 === pi && eb > e ? eb + 1 : eb]);
      changed();
    },
    /** A point taken off (at least three kept): its two edges one, their seams unpicked. */
    deletePoint(pi, k) {
      const g = G(), p = g?.panels?.[pi];
      if (!p || p.pts.length <= 3) return;
      const n = p.pts.length;
      const e0 = (k - 1 + n) % n; // the edge into it stays (to the point after)
      g.seams = g.seams.filter(([a, ea, b, eb]) => !((a === pi && (ea === k || ea === e0)) || (b === pi && (eb === k || eb === e0))));
      p.pts.splice(k, 1);
      p.e.splice(k, 1);
      const fix = (x) => (x > k ? x - 1 : x);
      p.pin = p.pin.filter((x) => x !== k).map(fix);
      g.seams = g.seams.map(([a, ea, b, eb]) => [a, a === pi ? fix(ea) : ea, b, b === pi ? fix(eb) : eb]);
      changed();
    },
    sew(pa, ea, pb, eb) {
      const g = G();
      if (!g?.panels || (pa === pb && ea === eb)) return false;
      g.seams = g.seams.filter((s) => !((s[0] === pa && s[1] === ea) || (s[2] === pa && s[3] === ea) || (s[0] === pb && s[1] === eb) || (s[2] === pb && s[3] === eb)));
      g.seams.push([pa, ea, pb, eb]);
      changed();
      return true;
    },
    unpick(pa, ea) {
      const g = G();
      if (!g?.panels) return;
      g.seams = g.seams.filter((s) => !((s[0] === pa && s[1] === ea) || (s[2] === pa && s[3] === ea)));
      changed();
    },
    togglePin(pi, e) {
      const p = G()?.panels?.[pi];
      if (!p) return;
      p.pin = p.pin.includes(e) ? p.pin.filter((x) => x !== e) : [...p.pin, e];
      changed();
    },
    toggleLive(pi) {
      const p = G()?.panels?.[pi];
      if (!p) return;
      p.live = p.live ? 0 : 1;
      changed();
    },
    /** Back to its template's pattern (its material, colour and fit kept). */
    /** Its fastening, how open it is, its pockets (FEAT-409; patch: { fasten, open, pockets }): its pattern cut again for them where it is its template's (sim/clothPattern.js refasten). */
    fasten(patch, i = state.sel) {
      const g = C.g[i];
      if (!g || g.shell) return;
      C.g[i] = refasten(g, patch) ?? g;
      state.panel = -1;
      changed(true);
    },
    resetPattern() {
      const g = G();
      if (!g) return;
      const t = templateGarment(g.t, { fasten: g.fasten, open: g.open, pockets: g.pockets });
      g.panels = t.panels;
      g.seams = t.seams;
      changed();
    },
  };

  /* ---------- the canvas: the panels laid flat ---------- */
  const PAD = 14;
  const doLayout = (g, W) => {
    if (!g?.panels) return null;
    // each panel's box, laid left to right, wrapped into rows
    const boxes = g.panels.map((p) => {
      const o = outlineOf(p, 6).pts;
      let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
      for (const [u, v] of [...o, ...p.pts]) (u0 = Math.min(u0, u)), (v0 = Math.min(v0, v)), (u1 = Math.max(u1, u)), (v1 = Math.max(v1, v));
      return { u0: u0 - 0.03, v0: v0 - 0.03, w: u1 - u0 + 0.06, h: v1 - v0 + 0.06 };
    });
    const total = boxes.reduce((s, b) => s + b.w * b.h, 0);
    let k = Math.min(260, Math.sqrt((W * W * 0.9) / Math.max(0.02, total)) * 0.62);
    const place = () => {
      let x = PAD, y = PAD, row = 0;
      const at = [];
      for (const b of boxes) {
        if (x + b.w * k > W - PAD && x > PAD) (x = PAD), (y += row + PAD), (row = 0);
        at.push({ x: x - b.u0 * k, y: y - b.v0 * k, b });
        x += b.w * k + PAD;
        row = Math.max(row, b.h * k);
      }
      return { at, H: y + row + PAD };
    };
    let P = place();
    while (P.H > W * 1.3 && k > 40) (k *= 0.9), (P = place());
    return { k, at: P.at, H: Math.max(120, P.H) };
  };
  const toPx = (pi, u, v) => [layout.at[pi].x + u * layout.k, layout.at[pi].y + v * layout.k];
  const toUV = (pi, x, y) => [(x - layout.at[pi].x) / layout.k, (y - layout.at[pi].y) / layout.k];
  const midOf = (p, e) => edgeAt(p, e, 0.5, [0, 0]);
  const seamCol = (g) => {
    const M = new Map();
    g.seams.forEach((s, i) => {
      const c = SEAM_COLS[i % SEAM_COLS.length];
      M.set(s[0] + ':' + s[1], c);
      M.set(s[2] + ':' + s[3], c);
    });
    return M;
  };
  function paint() {
    const g = G();
    if (!canvas) return;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return;
    layout = doLayout(g, canvas.width);
    if (layout && canvas.height !== Math.round(layout.H)) canvas.height = Math.round(layout.H);
    ctx.fillStyle = '#1d1d1f';
    ctx.fillRect?.(0, 0, canvas.width, canvas.height);
    if (!g?.panels || !layout) {
      ctx.fillStyle = '#aaa';
      ctx.font = '13px sans-serif';
      ctx.fillText?.(g ? 'A shell: no pattern (its shaft height above)' : 'No garment: add one', PAD, 30);
      return;
    }
    const SC = seamCol(g);
    g.panels.forEach((p, pi) => {
      // its cloth
      ctx.beginPath();
      outlineOf(p, 10).pts.forEach(([u, v], i) => {
        const [x, y] = toPx(pi, u, v);
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = pi === state.panel ? 'rgba(232,163,61,.22)' : p.live ? 'rgba(90,200,250,.14)' : 'rgba(255,255,255,.08)';
      ctx.fill?.();
      // its edges: a seam's colour, pinned thick and white, open grey
      p.pts.forEach((_, e) => {
        const c = SC.get(pi + ':' + e);
        const pin = p.pin.includes(e);
        ctx.beginPath();
        edgeCurveTo(ctx, p, e, pi);
        ctx.strokeStyle = c ?? (pin ? '#ffffff' : '#777');
        ctx.lineWidth = pin ? 4 : c ? 3 : 1.5;
        if (state.pick && state.pick[0] === pi && state.pick[1] === e) (ctx.strokeStyle = '#ff5050'), (ctx.lineWidth = 4);
        ctx.stroke?.();
      });
      // its handles: the points (squares), the curves (circles)
      p.pts.forEach((q, k) => {
        const [x, y] = toPx(pi, q[0], q[1]);
        ctx.fillStyle = '#e8e8e8';
        ctx.fillRect?.(x - 4, y - 4, 8, 8);
        const m = midOf(p, k);
        const [mx, my] = toPx(pi, m[0], m[1]);
        ctx.beginPath();
        ctx.arc?.(mx, my, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = Math.abs(q[2]) > 1e-3 ? '#e8a33d' : '#888';
        ctx.fill?.();
      });
      ctx.fillStyle = '#ccc';
      ctx.font = '11px sans-serif';
      const [lx, ly] = toPx(pi, p.pts[0][0], Math.min(...p.pts.map((q) => q[1])));
      ctx.fillText?.(`${p.n}${p.live ? ' ~' : ''}`, lx, ly - 6);
    });
  }
  function edgeCurveTo(ctx, p, e, pi) {
    for (let i = 0; i <= 10; i++) {
      const q = edgeAt(p, e, i / 10, [0, 0]);
      const [x, y] = toPx(pi, q[0], q[1]);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
  }
  /** What is under the canvas point (x, y): a point, a curve's handle, an edge, a panel. */
  function hitAt(x, y) {
    const g = G();
    if (!g?.panels || !layout) return null;
    let best = null, bd = 9;
    g.panels.forEach((p, pi) => {
      p.pts.forEach((q, k) => {
        const [px, py] = toPx(pi, q[0], q[1]);
        const d = Math.hypot(px - x, py - y);
        if (d < bd) (bd = d), (best = { kind: 'point', pi, k });
        const m = midOf(p, k);
        const [mx, my] = toPx(pi, m[0], m[1]);
        const dm = Math.hypot(mx - x, my - y);
        if (dm < bd) (bd = dm), (best = { kind: 'bulge', pi, e: k });
      });
    });
    if (best) return best;
    // an edge (its nearest t)
    let be = 7;
    g.panels.forEach((p, pi) =>
      p.pts.forEach((_, e) => {
        for (let i = 0; i <= 20; i++) {
          const q = edgeAt(p, e, i / 20, [0, 0]);
          const [px, py] = toPx(pi, q[0], q[1]);
          const d = Math.hypot(px - x, py - y);
          if (d < be) (be = d), (best = { kind: 'edge', pi, e, t: i / 20 });
        }
      }),
    );
    if (best) return best;
    // inside a panel
    for (let pi = g.panels.length - 1; pi >= 0; pi--) {
      const [u, v] = toUV(pi, x, y);
      const o = outlineOf(g.panels[pi], 6).pts;
      let c = false;
      for (let i = 0, j = o.length - 1; i < o.length; j = i++) if (o[i][1] > v !== o[j][1] > v && u < ((o[j][0] - o[i][0]) * (v - o[i][1])) / (o[j][1] - o[i][1]) + o[i][0]) c = !c;
      if (c) return { kind: 'panel', pi };
    }
    return null;
  }
  const evXY = (ev) => {
    const r = canvas.getBoundingClientRect?.() ?? { left: 0, top: 0, width: canvas.width };
    const k = canvas.width / (r.width || canvas.width);
    return [(ev.clientX - r.left) * k, (ev.clientY - r.top) * k];
  };
  const onDown = (ev) => {
    const [x, y] = evXY(ev);
    const h = hitAt(x, y);
    ev.preventDefault?.();
    if (!h) return;
    if (state.mode === 'sew' || state.mode === 'unpick') {
      if (h.kind !== 'edge' && h.kind !== 'bulge') return;
      const e = h.e;
      if (state.mode === 'unpick') return void api.unpick(h.pi, e);
      if (!state.pick) return void ((state.pick = [h.pi, e]), paint());
      const [pa, ea] = state.pick;
      state.pick = null;
      api.sew(pa, ea, h.pi, e);
      return;
    }
    if (state.mode === 'pin' && (h.kind === 'edge' || h.kind === 'bulge')) return void api.togglePin(h.pi, h.e);
    if (h.kind === 'point' && ev.altKey) return void api.deletePoint(h.pi, h.k);
    if (h.kind === 'panel') {
      state.panel = h.pi;
      return void draw();
    }
    if (h.kind === 'point' || h.kind === 'bulge') {
      state.drag = h;
      state.panel = h.pi;
      canvas.setPointerCapture?.(ev.pointerId);
    }
  };
  const onMove = (ev) => {
    const d = state.drag;
    if (!d) return;
    const [x, y] = evXY(ev);
    const g = G(), p = g?.panels?.[d.pi];
    if (!p) return;
    const [u, v] = toUV(d.pi, x, y);
    if (d.kind === 'point') {
      p.pts[d.k][0] = Math.round(u * 1000) / 1000;
      p.pts[d.k][1] = Math.round(v * 1000) / 1000;
    } else {
      // the curve's handle: how far its middle stands off the chord, to the chord's left
      const a = p.pts[d.e], c = p.pts[(d.e + 1) % p.pts.length];
      const du = c[0] - a[0], dv = c[1] - a[1];
      const L2 = du * du + dv * dv || 1;
      const mu = (a[0] + c[0]) / 2, mv = (a[1] + c[1]) / 2;
      p.pts[d.e][2] = Math.max(-0.6, Math.min(0.6, ((u - mu) * -dv + (v - mv) * du) / L2));
    }
    paint();
    save();
  };
  const onUp = () => {
    if (!state.drag) return;
    state.drag = null;
    changed(false);
  };
  const onDbl = (ev) => {
    const [x, y] = evXY(ev);
    const h = hitAt(x, y);
    if (h?.kind === 'edge') api.insertPoint(h.pi, h.e, h.t);
  };

  /* ---------- the panel ---------- */
  let readEl = null;
  function readOut() {
    if (!readEl) return;
    const S = env.stats?.() ?? null;
    const g = G();
    readEl.textContent = [
      `${C.g.length} garment${C.g.length === 1 ? '' : 's'}, saved ${clothBytes(cloth())} chars`,
      g?.panels ? `${g.panels.length} panels, ${g.seams.length} seams${sewn(g) ? '' : ' — edges left open'}` : '',
      S ? `on him: ${S.mode}${S.bare ? '' : ' (preparing his bare body…)'}, ${S.verts} vertices${S.live ? `, ${S.live} live` : ''}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const btn = (label, fn, title = '', on = false, id = '') => {
    const b = el('button', { textContent: label, title });
    if (on) b.classList?.add('on');
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const slider = (label, v, lo, hi, step, fn, fmt = (x) => x.toFixed(2)) => {
    const i = el('input', { type: 'range', min: lo, max: hi, step, value: v });
    const o = el('output', { textContent: fmt(v) });
    i.addEventListener('input', () => (o.textContent = fmt(+i.value)));
    i.addEventListener('change', () => fn(+i.value));
    return el('label', { className: 'sl' }, el('span', { textContent: label }), i, o);
  };
  const head = (t) => el('div', { className: 'lab', textContent: t });
  function draw(container) {
    if (container) box = container;
    if (!box) return;
    box.replaceChildren();
    readEl = el('div', { className: 'sumbox' });
    readEl.dataset.id = 'clothRead';
    box.append(readEl);
    // the garments, in the order he puts them on
    box.append(head('Garments (put on from the top: next to his skin first)'));
    for (const g of layered(C)) {
      const i = C.g.indexOf(g);
      const row = el('div', { className: 'row' });
      const pick = el('input', { type: 'radio', name: 'clothSel', checked: i === state.sel, title: 'Edit this garment' });
      pick.addEventListener('change', () => api.select(i));
      const sw = el('span', { textContent: '■', title: g.col });
      sw.style && (sw.style.color = g.col);
      row.append(pick, sw, el('span', { textContent: `${g.n} (${CLOTH_MATERIALS[g.mat].label.toLowerCase()}, layer ${g.layer})` }), btn('▲', () => api.move(i, -1), 'Put on earlier (under)'), btn('▼', () => api.move(i, 1), 'Put on later (over)'), btn('✕', () => api.remove(i), 'Take it off'));
      row.dataset.id = 'garment-' + i;
      box.append(row);
    }
    const add = el('select');
    add.dataset.id = 'clothAdd';
    add.add(new Option('＋ Add a garment…', ''));
    for (const k of CLOTH_TEMPLATE_KEYS) add.add(new Option(CLOTH_TEMPLATES[k].label, k));
    add.addEventListener('change', () => add.value && api.add(add.value));
    box.append(el('div', { className: 'row' }, add, btn('Soldier’s set', () => api.soldier(), 'A combat smock, cargo trousers, boots and gloves', false, 'clothSoldier'), btn('✕ All', () => ((C.g = []), changed(true, true)), 'Take everything off (his old clothes again)')));
    const g = G();
    if (g) {
      box.append(head(`${g.n}`));
      const name = el('input', { type: 'text', value: g.n, size: 16 });
      name.addEventListener('change', () => api.set({ n: name.value }));
      const mat = el('select');
      for (const k of CLOTH_MATERIAL_KEYS) mat.add(new Option(CLOTH_MATERIALS[k].label, k, false, k === g.mat));
      mat.addEventListener('change', () => api.set({ mat: mat.value, thick: CLOTH_MATERIALS[mat.value].thick }));
      const col = el('input', { type: 'color', value: g.col });
      col.addEventListener('change', () => api.set({ col: col.value }));
      const pr = el('select');
      for (const k of PRINTS) pr.add(new Option(k, k, false, k === g.print));
      pr.addEventListener('change', () => api.set({ print: pr.value }));
      const col2 = el('input', { type: 'color', value: g.col2 });
      col2.addEventListener('change', () => api.set({ col2: col2.value }));
      box.append(
        el('label', { className: 'sl' }, el('span', { textContent: 'Name' }), name),
        el('label', { className: 'sl' }, el('span', { textContent: 'Material' }), mat),
        el('label', { className: 'sl' }, el('span', { textContent: 'Colour' }), col),
        el('label', { className: 'sl' }, el('span', { textContent: 'Print · its colour' }), pr, col2),
        slider('Fit (ease)', g.ease, -0.1, 0.5, 0.01, (v) => api.set({ ease: v }), (x) => (x >= 0 ? '+' : '') + Math.round(x * 100) + ' %'),
        slider('Thickness (mm)', g.thick, 0.2, 8, 0.1, (v) => api.set({ thick: v }), (x) => x.toFixed(1)),
        slider('Layer', g.layer, 0, 9, 1, (v) => api.set({ layer: v }), (x) => String(x)),
      );
      if (g.shell) box.append(slider(g.shell === 'feet' ? 'Shaft (cm)' : 'Cuff (cm)', g.h * 100, 1, 50, 1, (v) => api.set({ h: v / 100 }), (x) => x.toFixed(0)));
      // (FEAT-495, WP-GOWN2: a heeled shoe's or a sandal's heel: her foot pitched over it, her stature on it, sim/clothPattern.js heelPose)
      if (g.shell === 'feet') box.append(slider('Heel (cm)', (g.heel ?? 0) * 100, 0, 15, 0.5, (v) => api.set({ heel: v / 100 }), (x) => x.toFixed(1)));
      // its fastening, how open, its pockets (FEAT-409), where its template has them
      const T = CLOTH_TEMPLATES[g.t];
      if (!g.shell && (T?.fastens || T?.pockets?.length)) {
        box.append(head('Fastening and pockets'));
        if (T.fastens) {
          const fz = el('select');
          fz.dataset.id = 'clothFasten';
          fz.add(new Option('none', '', false, !g.fasten));
          for (const k of T.fastens.kinds) fz.add(new Option(k, k, false, k === g.fasten));
          fz.addEventListener('change', () => api.fasten({ fasten: fz.value || null }));
          box.append(el('label', { className: 'sl' }, el('span', { textContent: 'Fastening' }), fz));
          // (a drawstring or a buckle is not undone from the top: fastenings.json fixed)
          if (g.fasten && !FASTEN.fixed.includes(g.fasten)) {
            const step = g.fasten === 'zip' ? 0.05 : 1 / (T.fastens.count ?? 5);
            const sl = slider(g.fasten === 'zip' ? 'Open (from the top)' : 'Undone (from the top)', g.open ?? 0, 0, 1, step, (v) => api.fasten({ open: v }), (x) => (g.fasten === 'zip' ? Math.round(x * 100) + ' %' : Math.round(x * (T.fastens.count ?? 5)) + ' of ' + (T.fastens.count ?? 5)));
            sl.dataset.id = 'clothOpen';
            box.append(sl);
          }
        }
        if (T.pockets?.length) {
          const pk = el('select');
          pk.dataset.id = 'clothPockets';
          pk.add(new Option(g.t === 'cargo' ? 'as cut (pinned side panels)' : 'none (as cut)', '', false, !g.pockets));
          for (const k of POCKET_KINDS) pk.add(new Option(k, k, false, k === g.pockets));
          pk.addEventListener('change', () => api.fasten({ pockets: pk.value || null }));
          box.append(el('label', { className: 'sl' }, el('span', { textContent: 'Pockets' }), pk));
        }
      }
      if (g.panels) {
        box.append(head('Pattern (drag the squares and the round handles; double-click an edge to add a point, Alt+click a point to take it off)'));
        const tools = el('div', { className: 'row' });
        for (const [m, label, title] of [['move', '✥ Shape', 'Drag points and curves'], ['sew', '✂ Sew', 'Click two edges to sew them'], ['unpick', 'Unpick', 'Click an edge to unpick its seam'], ['pin', '📌 Pin', 'Click an edge to hold it on him (a waistband)']])
          tools.append(btn(label, () => ((state.mode = m), (state.pick = null), draw()), title, state.mode === m, 'tool-' + m));
        tools.append(btn('↺ Template', () => api.resetPattern(), 'Back to its template’s pattern'));
        box.append(tools);
        canvas = el('canvas', { width: 330, height: 260 });
        canvas.dataset.id = 'clothCanvas';
        canvas.style && Object.assign(canvas.style, { width: '100%', background: '#1d1d1f', borderRadius: '4px', touchAction: 'none', cursor: 'crosshair' });
        canvas.addEventListener('pointerdown', onDown);
        canvas.addEventListener('pointermove', onMove);
        canvas.addEventListener('pointerup', onUp);
        canvas.addEventListener('dblclick', onDbl);
        box.append(canvas);
        const p = g.panels[state.panel];
        if (p) {
          const pr2 = el('div', { className: 'row' });
          pr2.append(el('span', { textContent: `${p.n} (on his ${p.part})` }), btn(p.live ? '~ Live' : '~ Still', () => api.toggleLive(state.panel), 'Moves with the wind and his motion close up (a skirt, a cape)', !!p.live, 'panelLive'));
          box.append(pr2);
        }
        paint();
      } else canvas = null;
    } else canvas = null;
    readOut();
  }
  return {
    draw,
    paint,
    api,
    state,
    readOut,
    get cloth() {
      return cloth();
    },
    close() {
      clearTimeout(saveT);
      if (saveT) env.save?.(cloth() ? encodeCloth(C) : null);
    },
  };
}
