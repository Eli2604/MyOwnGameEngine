/**
 * The 📦 Objects' material layers (PLAN3 GE; the DOM only, src/objects/panel.js mounts it in Materials): the ★
 * region's stack (objects/materialLayers.js): its base (the look) under its layers, each a thumbnail, on/off, its name,
 * up/down, ✕; + a layer of a kind (paint, rust, dirt, moss, dust, a decal, your own). The layer picked: its colours,
 * opacity, blend, roughness, metal, relief, grain; its mask: procedural (all over, edge wear, cavities, height, facing
 * up, noise, a decal projected) with its amount, breakup, softness, scale, width or band, inverted; painted with the
 * brush on the object (🖌 paint, ⌫ erase; Ctrl swaps them), cleared. Every change is one step of the undo; a slider
 * shows on the object while it moves (a quick bake) and is kept when let go.
 *
 *   drawLayers(to, ctx)  ctx: { doc(), region(), brush, changed(fn, label), live(fn), say(t), redraw(), unwrapFirst() }
 */
import { mk, slider as rangeRow } from '../ui/dom.js';
import { LAYER_KINDS, MASK_SOURCES, BLEND_MODES, DECAL_SHAPES, MAX_LAYERS, newLayer, normalizeLayer } from './materialLayers.js';
import { drawEdgeDecalFields } from './edgeDecalPanel.js';

const btn = (text, fn, title = '', id = '', cls = '') => {
  const b = mk('button', cls, text);
  b.type = 'button';
  if (title) b.title = title;
  if (id) b.dataset.id = id;
  b.addEventListener('click', fn);
  return b;
};
function select(opts, value, onChange, id = '') {
  const s = mk('select');
  if (id) s.dataset.id = id;
  for (const [v, l] of opts) s.add(new Option(l, v, false, v === value));
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  return s;
}
const colour = (value, on, id) => {
  const c = mk('input');
  c.type = 'color';
  c.value = value;
  c.dataset.id = id;
  c.addEventListener('input', () => on(c.value, false));
  c.addEventListener('change', () => on(c.value, true));
  return c;
};

/** The state of the layers' panel (kept across the panel drawn again): the layer picked, by region. */
export const layerUi = { picked: new Map(), addKind: 'rust' };
/** The layer picked of region k (its id; the top one by default). */
export function pickedLayer(r, k) {
  const L = r?.layers ?? [];
  const id = layerUi.picked.get(k);
  return L.find((l) => l.id === id) ?? L[L.length - 1] ?? null;
}

/** A small picture of a layer: its two colours in its grain, its mask's kind written over. */
function thumbOf(l) {
  const c = mk('canvas', 'obj-lthumb');
  c.width = c.height = 28;
  const g = c.getContext?.('2d');
  if (g) {
    for (let y = 0; y < 28; y += 2)
      for (let x = 0; x < 28; x += 2) {
        const n = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
        g.fillStyle = n < 0.5 + (l.grain - 0.5) * 0.6 ? l.color : l.color2;
        g.fillRect(x, y, 2, 2);
      }
    g.globalAlpha = 1 - l.opacity * 0.85;
    g.fillStyle = '#20232a';
    g.fillRect(0, 0, 28, 28);
    g.globalAlpha = 1;
  } else c.style && (c.style.background = l.color);
  c.title = `${LAYER_KINDS[l.kind]}: ${MASK_SOURCES[l.mask.src]}${l.mask.strokes?.length ? `, ${l.mask.strokes.length} dabs painted` : ''}`;
  return c;
}

export function drawLayers(to, ctx) {
  const D = ctx.doc();
  const k = ctx.region();
  const r = D.mesh.regions[k];
  if (!r) return;
  const L = r.layers ?? [];
  const cur = pickedLayer(r, k);
  /** Region k's stack changed as one step of the undo (fn(list) → the new list). */
  const change = (fn, label) =>
    ctx.changed(() => {
      const R = ctx.doc().mesh.regions[k];
      const next = fn((R.layers ?? []).map((l) => normalizeLayer(l)));
      if (next?.length) R.layers = next;
      else delete R.layers;
    }, label);
  /** The picked layer's fields set (live: shown, not yet a step of the undo). */
  const set = (patch, commit = true, label = '') => {
    if (!cur) return;
    const apply = (list) => list.map((l) => (l.id === cur.id ? normalizeLayer({ ...l, ...patch, mask: { ...l.mask, ...(patch.mask ?? {}) }, ...(patch.decal || l.decal ? { decal: { ...(l.decal ?? {}), ...(patch.decal ?? {}) } } : {}) }) : l));
    if (!commit)
      return ctx.live(() => {
        const R = ctx.doc().mesh.regions[k];
        R.layers = apply(R.layers ?? []);
      });
    change(apply, label || `${r.name}: ${cur.name} changed.`);
  };

  to.append(mk('div', 'lab', `Layers of ★ ${r.name}`));
  if (!D.mesh.uv) to.append(mk('p', 'hint', 'It has no uv yet: the first layer unwraps it (smart), as a texture does.'));
  const list = mk('div', 'obj-mlayers');
  list.dataset.id = 'objMatLayers';
  // top of the stack first; the base (the look) at the bottom
  [...L].reverse().forEach((l) => {
    const i = L.indexOf(l);
    const row = mk('div', `row obj-mlayer${cur?.id === l.id ? ' on' : ''}`);
    row.dataset.layer = l.id;
    const on = mk('input');
    on.type = 'checkbox';
    on.checked = l.on !== false;
    on.dataset.id = `objMatLayerOn-${i}`;
    on.title = 'Shown (off: kept, not drawn)';
    on.addEventListener('change', () => change((list) => list.map((q) => (q.id === l.id ? { ...q, on: on.checked } : q)), `${l.name} ${on.checked ? 'shown' : 'hidden'}.`));
    const nm = mk('input');
    nm.type = 'text';
    nm.value = l.name;
    nm.dataset.id = `objMatLayerName-${i}`;
    nm.addEventListener('change', () => change((list) => list.map((q) => (q.id === l.id ? { ...q, name: nm.value.trim() || q.name } : q)), 'A layer renamed.'));
    nm.addEventListener('focus', () => (layerUi.picked.set(k, l.id), void 0));
    const pick = btn(cur?.id === l.id ? '●' : '○', () => (layerUi.picked.set(k, l.id), ctx.redraw()), 'Pick it: its settings below, the brush paints its mask', `objMatLayerPick-${i}`);
    row.append(pick, on, thumbOf(l), nm);
    row.append(
      btn('▲', () => i < L.length - 1 && change((list) => (list.splice(i + 1, 0, list.splice(i, 1)[0]), list), `${l.name} moved up.`), 'Up the stack (over the one above)', `objMatLayerUp-${i}`),
      btn('▼', () => i > 0 && change((list) => (list.splice(i - 1, 0, list.splice(i, 1)[0]), list), `${l.name} moved down.`), 'Down the stack', `objMatLayerDown-${i}`),
      btn('✕', () => change((list) => list.filter((q) => q.id !== l.id), `${l.name} taken off.`), 'Take it off', `objMatLayerDel-${i}`),
    );
    row.addEventListener('click', (e) => {
      if (e.target === row) (layerUi.picked.set(k, l.id), ctx.redraw());
    });
    list.append(row);
  });
  const base = mk('div', 'row obj-mlayer base');
  base.append(mk('span', 'hint', `Base: ${r.look?.name ?? `plain ${r.material}`}${r.map ? ' over its base colour map' : ''}`));
  list.append(base);
  to.append(list);
  const add = mk('div', 'row');
  add.append(
    select(Object.entries(LAYER_KINDS), layerUi.addKind, (v) => (layerUi.addKind = v), 'objMatLayerKind'),
    btn('+ Layer', () => {
      if (L.length >= MAX_LAYERS) return ctx.say(`At most ${MAX_LAYERS} layers.`);
      const l = newLayer(layerUi.addKind);
      layerUi.picked.set(k, l.id);
      // (edge decals need no uv: strips of their own, FEAT-366)
      if (!ctx.doc().mesh.uv && l.kind !== 'edgeDecal') return ctx.unwrapFirst(l, k);
      change((list) => [...list, l], `${r.name}: + ${l.name} (${MASK_SOURCES[l.mask.src].toLowerCase()}).`);
    }, 'A layer of this kind on top (its preset: colour, roughness, its mask)', 'objMatLayerAdd'),
  );
  to.append(add);
  if (!cur) {
    to.append(mk('p', 'hint', 'A region’s look as a stack: paint over the base, rust at the edges, dirt in the cavities, moss on what faces up, a decal; each with a mask painted with the brush or made by its shape. Its sim material (what burns, breaks, conducts) stays as it is.'));
    return;
  }
  // the layer picked
  const s = (label, v, min, max, step, key, id, sub = null) => rangeRow(label, { value: v, min, max, step, id, commit: true }, (x, commit) => set(sub ? { [sub]: { [key]: x } } : { [key]: x }, commit));
  to.append(mk('div', 'sub', `${cur.name} (${LAYER_KINDS[cur.kind]})`));
  const cr = mk('div', 'row');
  cr.append(mk('span', null, 'Colours'), colour(cur.color, (v, c) => set({ color: v }, c), 'objMatLayerColor'), colour(cur.color2, (v, c) => set({ color2: v }, c), 'objMatLayerColor2'), select(Object.entries(BLEND_MODES), cur.blend, (v) => set({ blend: v }), 'objMatLayerBlend'));
  to.append(cr);
  to.append(s('Opacity', cur.opacity, 0, 1, 0.01, 'opacity', 'objMatLayerOpacity'));
  // (edge decals, FEAT-366: strips along the edges by a rule, not a mask baked: objects/edgeDecalPanel.js; the brush below)
  if (cur.kind === 'edgeDecal') {
    drawEdgeDecalFields(to, { layer: cur, mesh: D.mesh, region: k, set });
    return paintRow(to, ctx, cur, set, M_EDGE);
  }
  to.append(s('Roughness', cur.rough, 0, 1, 0.01, 'rough', 'objMatLayerRough'));
  to.append(s('Metal', cur.metal, 0, 1, 0.01, 'metal', 'objMatLayerMetal'));
  // (relief in mm on the slider, metres kept)
  to.append(rangeRow('Relief (mm)', { value: +(cur.relief * 1000).toFixed(2), min: 0, max: 6, step: 0.05, id: 'objMatLayerRelief', commit: true }, (x, commit) => set({ relief: x / 1000 }, commit)));
  to.append(s('Grain', cur.grain, 0, 1, 0.01, 'grain', 'objMatLayerGrain'));
  to.append(s('Grain size (m)', cur.grainScale, 0.005, 1, 0.005, 'grainScale', 'objMatLayerGrainScale'));
  // its mask
  const M = cur.mask;
  to.append(mk('div', 'sub', 'Mask'));
  to.append(select(Object.entries(MASK_SOURCES), M.src, (v) => set({ mask: { src: v } }, true, `${cur.name}: its mask ${MASK_SOURCES[v].toLowerCase()}.`), 'objMatLayerMask'));
  if (M.src !== 'paint') to.append(s('Amount', M.amount, 0, 1, 0.01, 'amount', 'objMatMaskAmount', 'mask'));
  if (M.src === 'edge' || M.src === 'cavity') to.append(s('Width (m)', M.width, 0.002, 0.3, 0.002, 'width', 'objMatMaskWidth', 'mask'));
  if (M.src === 'height' || M.src === 'slope') {
    to.append(s(M.src === 'height' ? 'From (of its height)' : 'From (facing up)', M.lo, M.src === 'slope' ? -1 : 0, 1, 0.01, 'lo', 'objMatMaskLo', 'mask'));
    to.append(s('To', M.hi, M.src === 'slope' ? -1 : 0, 1, 0.01, 'hi', 'objMatMaskHi', 'mask'));
  }
  to.append(s('Breakup', M.breakup, 0, 1, 0.01, 'breakup', 'objMatMaskBreakup', 'mask'));
  to.append(s('Softness', M.soft, 0, 1, 0.01, 'soft', 'objMatMaskSoft', 'mask'));
  to.append(s('Noise size (m)', M.scale, 0.005, 2, 0.005, 'scale', 'objMatMaskScale', 'mask'));
  const inv = mk('label', 'ck');
  const ii = mk('input');
  ii.type = 'checkbox';
  ii.checked = M.invert;
  ii.dataset.id = 'objMatMaskInvert';
  ii.addEventListener('change', () => set({ mask: { invert: ii.checked } }, true, `${cur.name}: its mask ${ii.checked ? 'inverted' : 'as it was'}.`));
  inv.append(ii, mk('span', null, ' Inverted'));
  to.append(inv);
  to.append(btn('New noise', () => set({ mask: { seed: (M.seed % 9999) + 1 } }, true, `${cur.name}: another breakup.`), 'Another pattern of the same breakup', 'objMatMaskSeed'));
  if (M.src === 'decal' && cur.decal) {
    const d = cur.decal;
    to.append(mk('div', 'sub', 'Decal'));
    to.append(select(Object.entries(DECAL_SHAPES), d.shape, (v) => set({ decal: { shape: v } }, true, `${cur.name}: ${DECAL_SHAPES[v].toLowerCase()}.`), 'objMatDecalShape'));
    to.append(s('Size (m)', d.size, 0.01, 3, 0.005, 'size', 'objMatDecalSize', 'decal'));
    to.append(s('Turn (°)', d.rot, -180, 180, 1, 'rot', 'objMatDecalRot', 'decal'));
    to.append(btn(ctx.brush.kind === 'decal' ? '📍 Click the object where it goes' : '📍 Place it on the object', () => ((ctx.brush.kind = 'decal'), ctx.redraw()), 'A click on the object puts it there, facing out of the surface', 'objMatDecalPlace', ctx.brush.kind === 'decal' ? 'on' : ''));
    const f = mk('input');
    f.type = 'file';
    f.accept = '.png,.jpg,.jpeg,.webp';
    f.hidden = true;
    f.addEventListener('change', async () => {
      const file = f.files?.[0];
      f.value = '';
      if (!file) return;
      const url = await new Promise((res) => {
        const R = new FileReader();
        R.onload = () => res(String(R.result));
        R.readAsDataURL(file);
      });
      set({ decal: { shape: 'image', image: { name: file.name, url } } }, true, `${cur.name}: ${file.name}.`);
    });
    const fb = mk('span');
    fb.append(btn(d.image ? `Image: ${d.image.name}` : 'Its image…', () => f.click(), 'A PNG with transparency, a JPG', 'objMatDecalImage'), f);
    to.append(fb);
  }
  paintRow(to, ctx, cur, set, null);
}
const M_EDGE = { title: 'Add or take away strips', paint: '🖌 Add strips', erase: '⌫ Take away', paintTip: 'Drag along the edges: the brush gives the edges under it a strip (Ctrl: takes them away)', eraseTip: 'Drag along the edges: the brush takes their strips away (Ctrl: adds)', clear: 'The dabs taken off: the rule\'s edges only' };
/** The brush's row: the picked layer's mask painted (an edge-decal layer's: its strips added or taken away, FEAT-366). */
function paintRow(to, ctx, cur, set, T) {
  const M = cur.mask;
  // painted with the brush
  to.append(mk('div', 'sub', T?.title ?? 'Paint its mask'));
  const pr = mk('div', 'row');
  pr.append(
    btn(ctx.brush.kind === 'layer' ? '🖌 Painting: drag on the object' : T?.paint ?? '🖌 Paint', () => ((ctx.brush.kind = 'layer'), ctx.redraw()), T?.paintTip ?? 'The brush adds to its mask where you drag (Ctrl: erases)', 'objMatLayerPaint', ctx.brush.kind === 'layer' ? 'on' : ''),
    btn(ctx.brush.kind === 'layerErase' ? '⌫ Erasing: drag on the object' : T?.erase ?? '⌫ Erase', () => ((ctx.brush.kind = 'layerErase'), ctx.redraw()), T?.eraseTip ?? 'The brush takes its mask away where you drag (Ctrl: paints)', 'objMatLayerErase', ctx.brush.kind === 'layerErase' ? 'on' : ''),
    btn('Clear painted', () => set({ mask: { strokes: [] } }, true, `${cur.name}: its painted mask cleared.`), T?.clear ?? 'The dabs painted taken off (its procedural mask stays)', 'objMatLayerClear'),
  );
  to.append(pr);
  to.append(rangeRow('Brush radius (m)', { value: ctx.brush.radius, min: 0.005, max: 1, step: 0.005, id: 'objMatLayerRadius' }, (v) => (ctx.brush.radius = v)));
  to.append(rangeRow('Brush strength', { value: ctx.brush.strength, min: 0.05, max: 1, step: 0.05, id: 'objMatLayerStrength' }, (v) => (ctx.brush.strength = v)));
  if (!T) to.append(mk('p', 'hint', `${M.strokes?.length ?? 0} dabs painted. The stack is baked into its maps (base colour, normal, roughness + metalness) in its uv: drawn here and in the world, exported in the GLB and OBJ.`));
}
