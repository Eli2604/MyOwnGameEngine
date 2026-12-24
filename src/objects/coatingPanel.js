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

export function drawCoatings(to, ctx) {
  const D = ctx.doc();
  if (!D?.mesh) return;
  const B = ctx.brush;
  const btn = (text, fn, title, id, on = false) => {
    const b = mk('button', on ? 'on' : '', text);
    b.type = 'button';
    b.title = title;
    b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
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
  to.append(mk('p', 'hint', 'A coating is painted on the object: a look (a layer of the material library’s Moss or Rock, in the layers below) and what it does in the world. 🌿 Ivy: climbable, climbers find holds where it covers a wall. 🪨 Boulders: stone against the painted walls at its foot and on its painted tops; they block and give cover. Saved with the object: every copy of it has them.'));
  const row = mk('div', 'row');
  row.append(
    btn('🌿 Ivy', () => pick('coatIvy'), 'Paint ivy on the object (drag): its look, and climbable holds on the walls it covers', 'objCoatIvy', B.kind === 'coatIvy'),
    btn('🪨 Boulders', () => pick('coatBoulders'), 'Paint where boulders lie (drag): against a wall at the object’s foot, or on a top', 'objCoatBoulders', B.kind === 'coatBoulders'),
    btn('⌫ Erase', () => pick('coatErase'), 'Take the coatings away where you paint', 'objCoatErase', B.kind === 'coatErase'),
  );
  to.append(row);
  if (COAT_BRUSH.includes(B.kind)) to.append(rangeRow('Coating brush (m)', { value: B.radius, min: 0.02, max: 1.5, step: 0.01, id: 'objCoatRadius' }, (v) => (B.radius = v)));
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
