/**
 * The 📦 Objects editor's coating brushes (FEAT-309, WP-OBRUSH; the DOM and the brush's dabs, src/objects/panel.js
 * mounts it in Materials, src/objects/stage.js hands it the brush's dabs): 🌿 Ivy and 🪨 Boulders painted on the
 * object. Each is a coating (models/coatings.js): its look a material layer of the region painted, made from a
 * built-in look of the material browser (objects/looks.js BUILTIN_LOOKS: Moss, Rock; the rules' `look`), its mask
 * the dabs; its behaviour (ivy: climbable holds; boulders: collision and cover) read from the object's entry, where
 * the panel's save keeps it (`entry.coatings`, from the layers: coatingsFromRegions). A stroke is one step of the
 * undo (the stage's sculpt begin/end over the regions' layers).
 *
 *   COAT_BRUSH                 the brush kinds: coatIvy, coatBoulders, coatErase
 *   coatBrushRow(B, pick, o)   the brushes' row (kinds, ⌫ Erase, Brush size): here and in Edit world (editor/coatBrush.js)
 *   coatRange(R, ext)          the brush size's range: at most a quarter of the object (FEAT-326)
 *   coatLayer(kind, seed)      a coating's material layer (its look from the material library)
 *   coatDab(D, B, h)           a dab of the coating brush on the hit h ({ p, n, region }) → done
 *   drawCoatings(to, ctx)      ctx: { doc(), brush, say(t), redraw(), unwrapFirst(layer, k) }
 */
import { mk, slider as rangeRow } from '../ui/dom.js';
import { newLayer, MAX_LAYERS } from './materialLayers.js';
import { BUILTIN_LOOKS } from './looks.js';
import { COAT_RULES, addCoatDab, eraseCoatDabs, coatingsFromRegions, wallPatches, boulderPrims } from '../models/coatings.js';

export const COAT_BRUSH = ['coatIvy', 'coatBoulders', 'coatErase'];
const KIND_OF = { coatIvy: 'ivy', coatBoulders: 'boulders' };
export const coatBrushOf = (kind) => (kind === 'ivy' ? 'coatIvy' : 'coatBoulders');

/** A coating's material layer: the look the rules name (a built-in look), painted only where the brush went. */
export function coatLayer(kind, seed = 1) {
  const R = COAT_RULES[kind];
  const look = BUILTIN_LOOKS.find((l) => l.name === R.look) ?? BUILTIN_LOOKS[0];
  return newLayer(R.layerKind, { name: R.label, color: look.color, rough: look.rough, metal: look.metal, opacity: R.opacity, blend: 'normal', mask: { src: 'paint', amount: 1 }, coat: { kind, seed } });
}

/** A dab of the coating brush: painted on the hit's region (its coat layer made when it has none), or erased everywhere under it. → done. */
export function coatDab(D, B, h, say = () => {}) {
  const regions = D.mesh?.regions;
  if (!regions || !h) return false;
  if (B.kind === 'coatErase') {
    let any = false;
    regions.forEach((r) => {
      if (!r.layers?.some((l) => l.coat)) return;
      r.layers = r.layers
        .map((l) => {
          if (!l.coat) return l;
          const n = eraseCoatDabs(l, h.p, B.radius);
          if (n.mask.strokes.length !== (l.mask.strokes?.length ?? 0)) any = true;
          return n;
        })
        .filter((l) => !l.coat || l.mask.strokes?.length);
      if (!r.layers.length) delete r.layers;
    });
    return any;
  }
  const kind = KIND_OF[B.kind];
  if (!kind) return false;
  if (!D.mesh.uv) return say('It has no uv yet: pick the coating brush again (it unwraps it first).'), false;
  const k = Math.max(0, Math.min(regions.length - 1, h.region ?? 0));
  const r = regions[k];
  const L = r.layers ?? [];
  let l = L.find((q) => q.coat?.kind === kind);
  if (!l) {
    if (L.length >= MAX_LAYERS) return say(`${r.name} has ${MAX_LAYERS} layers already: take one away for the ${COAT_RULES[kind].label} coating.`), false;
    l = coatLayer(kind, (k * 31 + L.length * 7) % 997 + 1);
    r.layers = [...L, l];
  }
  const next = addCoatDab(l, h.p, h.n, B.radius);
  r.layers = r.layers.map((q) => (q.id === l.id ? next : q));
  return true;
}

/** What a coating does, said in a line (its climb faces, its boulders). */
function summary(c) {
  if (c.kind === 'ivy') {
    const P = wallPatches(c.dabs, COAT_RULES.ivy.climb);
    return `${c.dabs.length} dabs · ${P.length ? `${P.length} climbable wall patch${P.length > 1 ? 'es' : ''} (${P.map((q) => `${q.w.toFixed(1)} × ${q.h.toFixed(1)} m`).join(', ')})` : `no climbable patch yet (a wall area at least ${COAT_RULES.ivy.climb.minWidth} m wide and ${COAT_RULES.ivy.climb.minHeight} m high)`}`;
  }
  const n = boulderPrims(c).filter((q) => q.coating).length / 3;
  return `${c.dabs.length} dabs · about ${Math.round(n)} boulders`;
}

/** A button of the coating rows. */
function btn(text, fn, title, id, on = false) {
  const b = mk('button', on ? 'on' : '', text);
  b.type = 'button';
  b.title = title;
  b.dataset.id = id;
  b.addEventListener('click', fn);
  return b;
}

/** The brush's size range (rules' brush.objects or brush.world) for an object ext m across: at most a quarter of it. */
export function coatRange(R, ext = Infinity) {
  const max = Math.max(R.min, Math.min(R.max, Number.isFinite(ext) && ext > 0 ? ext / 4 : R.max));
  return { min: R.min, max, value: Math.min(max, R.value) };
}

/**
 * The coating brushes' row (FEAT-326; the same in 📦 Objects and on a placed object in Edit world): 🌿 Ivy, 🪨 Boulders,
 * ⌫ Erase and the brush's size (m: its footprint on the surface, each dab a disc of that radius where the cursor is).
 * B: the brush ({ kind, radius }); pick(kind); o: { range, prefix (the buttons' ids), onRadius(v) }. → [row, slider]
 */
export function coatBrushRow(B, pick, { range, prefix = 'obj', onRadius = (v) => (B.radius = v) } = {}) {
  const row = mk('div', 'row');
  row.append(
    btn('🌿 Ivy', () => pick('coatIvy'), 'Paint ivy where you drag (the brush’s footprint only): its leaves there, and climbable holds where it covers a wall area big enough to climb', `${prefix}CoatIvy`, B.kind === 'coatIvy'),
    btn('🪨 Boulders', () => pick('coatBoulders'), 'Paint where boulders lie (drag): against a wall low down, set into it higher up, or on a top; only where you paint', `${prefix}CoatBoulders`, B.kind === 'coatBoulders'),
    btn('⌫ Erase', () => pick('coatErase'), 'Take the coatings away where you paint', `${prefix}CoatErase`, B.kind === 'coatErase'),
  );
  const out = [row];
  if (COAT_BRUSH.includes(B.kind)) out.push(rangeRow('Brush size (m)', { value: B.radius, min: range.min, max: range.max, step: 0.01, id: `${prefix}CoatRadius`, title: 'The brush’s radius: each dab covers a disc this big on the surface under the cursor, nothing else' }, onRadius));
  return out;
}

export function drawCoatings(to, ctx) {
  const D = ctx.doc();
  if (!D?.mesh) return;
  const B = ctx.brush;
  /** The coating brush picked (unwrapped first when the object has no uv: a layer needs one). */
  const pick = (kind) => {
    B.kind = kind;
    const ck = KIND_OF[kind];
    if (ck && !D.mesh.uv) {
      const k = Math.max(0, Math.min(D.mesh.regions.length - 1, B.region ?? 0));
      if (!D.mesh.regions[k].layers?.some((l) => l.coat?.kind === ck)) return ctx.unwrapFirst(coatLayer(ck, k + 1), k);
    }
    ctx.redraw();
  };
  to.append(mk('div', 'lab', 'Coatings (🌿 Ivy, 🪨 Boulders)'));
  to.append(mk('p', 'hint', 'A coating is brushed on part of the object, only where you drag (the brush’s footprint): a look (a layer of the material library’s Moss or Rock, in the layers below) and what it does in the world. 🌿 Ivy: its leaves where painted; climbers find holds where it covers a wall area big enough to climb. 🪨 Boulders: stone where painted (on the ground against a wall low down, on a top); they block and give cover. Saved with the object: every copy of it has them.'));
  // (the brush's size its own, FEAT-326: not the sculpt brush's; at most a quarter of the object, so one dab never covers it all)
  const S = D.entry?.shape, ext = S?.min && S?.max ? Math.max(S.max[0] - S.min[0], S.max[1] - S.min[1], S.max[2] - S.min[2]) : Infinity;
  const range = coatRange(COAT_RULES.brush.objects, ext);
  if (COAT_BRUSH.includes(B.kind)) B.radius = Math.min(range.max, B.coatRadius ?? range.value);
  to.append(...coatBrushRow(B, pick, { range, prefix: 'obj', onRadius: (v) => (B.coatRadius = B.radius = v) }));
  const list = coatingsFromRegions(D.mesh.regions);
  for (const c of list) {
    const r = mk('div', 'row');
    r.append(mk('span', 'small', `${COAT_RULES[c.kind].label}: ${summary(c)}`));
    r.append(
      btn('✕', () => ctx.changed(() => D.mesh.regions.forEach((g) => {
        if (!g.layers) return;
        g.layers = g.layers.filter((l) => l.coat?.kind !== c.kind);
        if (!g.layers.length) delete g.layers;
      }), `${COAT_RULES[c.kind].label} taken off.`), `Take the ${COAT_RULES[c.kind].label} coating off`, `objCoatClear-${c.kind}`),
    );
    to.append(r);
  }
  if (!list.length) to.append(mk('p', 'hint', 'No coating yet. Pick 🌿 Ivy or 🪨 Boulders and drag on the object.'));
}
