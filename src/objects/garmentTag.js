/**
 * A piece of one figure kept as a garment another can wear (FEAT-204, PLAN3 HD): what it is (its kind), what part of
 * the body it covers, how it is worn (rigid at an attach point, or fitted and skinned as cloth), its layer, its cloth,
 * and the frame of the figure it was taken from (that figure's box: sim/garmentFit.js reads the source's skeleton from
 * it and moves the garment from that body onto another's). Kept on the 📦 library object's entry as `garment`
 * (objects/modelLibrary.js normalizeEntry); proposed when a piece is saved as an object (objects/library.js
 * promotePiece { garment }), the user's to change in Objects. Pure data: no three.js.
 *
 *   entry.garment = { kind, covers: [regions], fit: 'rigid' | 'cloth', layer, cloth, source: { box, from, piece, pose },
 *                     box (its own mesh's box, in the source's frame), turn (°: the source's facing, 0 = +z) }
 *
 *   garmentTagFor(name, box, figBox, { material })  the proposal for a piece (by its name, else where it is on him)
 *   normalizeGarment(g)                            kept whole (null: not a garment)
 *   garmentSlot(kind) / slotOfTemplate(t)           what it replaces on the one who wears it (a hat a hat, a jacket a coat)
 *   GARMENT_KINDS, GARMENT_KIND_KEYS, BODY_REGIONS
 */

import { CLOTH_MATERIAL_KEYS } from '../sim/clothPattern.js';

/** Where on the body a garment can be (the covers list). */
export const BODY_REGIONS = ['head', 'eyes', 'neck', 'torso', 'arms', 'hands', 'waist', 'hips', 'legs', 'feet', 'back'];

/**
 * The kinds of garment: what each covers by default, how it is worn (rigid: at its attach point `at`, on one bone;
 * cloth: fitted to his body and skinned to his bones), its layer (0 next to the skin), its slot (what it replaces:
 * a jacket and a coat the same), its stand-off from the skin (m, over what is under it) and ease (m: the gap kept
 * where it was looser on the other body), and whether its hem hangs loose (a coat's skirts, a cloak, a dress).
 */
export const GARMENT_KINDS = {
  headwear: { label: 'Headwear (a hat, a cap, a helm)', covers: ['head'], fit: 'rigid', at: 'head', layer: 3, slot: 'head', cloth: 'wool' },
  eyewear: { label: 'Eyewear (glasses, goggles)', covers: ['eyes'], fit: 'rigid', at: 'eyes', layer: 3, slot: 'eyes', cloth: 'leather' },
  top: { label: 'Jacket or coat', covers: ['torso', 'arms'], fit: 'cloth', layer: 2, slot: 'top', off: 0.012, ease: 0.035, loose: true, cloth: 'wool' },
  shirt: { label: 'Shirt or tunic', covers: ['torso', 'arms'], fit: 'cloth', layer: 1, slot: 'shirt', off: 0.006, ease: 0.02, cloth: 'cotton' },
  vest: { label: 'Waistcoat or vest', covers: ['torso'], fit: 'cloth', layer: 2, slot: 'vest', off: 0.01, ease: 0.02, cloth: 'wool' },
  cloak: { label: 'Cloak or cape', covers: ['back', 'torso'], fit: 'cloth', layer: 4, slot: 'cloak', off: 0.02, ease: 0.08, loose: true, cloth: 'wool' },
  dress: { label: 'Dress or robe', covers: ['torso', 'hips', 'legs'], fit: 'cloth', layer: 2, slot: 'top', off: 0.01, ease: 0.04, loose: true, cloth: 'cotton' },
  trousers: { label: 'Trousers or breeches', covers: ['hips', 'legs'], fit: 'cloth', layer: 1, slot: 'legs', off: 0.008, ease: 0.03, cloth: 'cotton' },
  skirt: { label: 'Skirt or kilt', covers: ['hips', 'legs'], fit: 'cloth', layer: 1, slot: 'legs', off: 0.01, ease: 0.05, loose: true, cloth: 'wool' },
  footwear: { label: 'Boots or shoes', covers: ['feet'], fit: 'cloth', layer: 2, slot: 'feet', off: 0.016, ease: 0.02, cloth: 'leather' },
  handwear: { label: 'Gloves', covers: ['hands'], fit: 'cloth', layer: 2, slot: 'hands', off: 0.006, ease: 0.01, cloth: 'leather' },
  belt: { label: 'Belt or sash', covers: ['waist'], fit: 'cloth', layer: 3, slot: 'belt', off: 0.02, ease: 0.01, cloth: 'leather' },
  scarf: { label: 'Scarf or neckcloth', covers: ['neck'], fit: 'cloth', layer: 3, slot: 'neck', off: 0.012, ease: 0.02, cloth: 'wool' },
};
export const GARMENT_KIND_KEYS = Object.keys(GARMENT_KINDS);
// (every cloth of sim/clothPattern.js: the weaves, the sheer cloths and those beyond the weaves, FEAT-408 WP-CLOTHMAT)
const CLOTHS = CLOTH_MATERIAL_KEYS;

/** Its kind by its name (the first rule that says: a waistcoat before a coat, a shirt before a jacket). */
const NAME_RULES = [
  [/\b(hats?|caps?|helm(et)?s?|bonnets?|berets?|hoods?|tricorn(e)?s?|bicorn(e)?s?|bandanas?|turbans?|crowns?|headwear|headgear)\b/i, 'headwear'],
  [/\b(glasses|goggles|spectacles|monocle|eyepatch|eye patch)\b/i, 'eyewear'],
  [/\b(boots?|shoes?|sandals?|slippers?|clogs?|footwear)\b/i, 'footwear'],
  [/\b(gloves?|gauntlets?|mittens?)\b/i, 'handwear'],
  [/\b(belts?|sash(es)?|girdles?|baldric)\b/i, 'belt'],
  [/\b(scarf|scarves|neckerchief|cravat|neckcloth)\b/i, 'scarf'],
  [/\b(cloaks?|capes?|mantles?|ponchos?)\b/i, 'cloak'],
  [/\b(dress(es)?|gowns?|robes?)\b/i, 'dress'],
  [/\b(skirts?|kilts?)\b/i, 'skirt'],
  [/\b(trousers|breeches|pants|leggings|shorts|jeans|slacks)\b/i, 'trousers'],
  [/\b(vests?|waistcoats?|bodices?|jerkins?)\b/i, 'vest'],
  [/\b(shirts?|blouses?|tunics?|t-?shirts?|smocks?)\b/i, 'shirt'],
  [/\b(jackets?|(over)?coats?|tabards?|surcoats?|doublets?|frock|tailcoat|parkas?|anoraks?)\b/i, 'top'],
];
/** A cloth by the piece's name or its sim material (a fabric's wool for a coat, cotton for a shirt). */
function clothOf(name, material, kind) {
  const n = String(name ?? '');
  if (/leather|boot|belt|glove/i.test(n) || material === 'leather') return 'leather';
  if (/denim|jeans/i.test(n)) return 'denim';
  // (FEAT-408, WP-CLOTHMAT: the cloths beyond the weaves by name, before the weaves they could be read as)
  if (/sequin|glitter|spangle|lam[eé](?![a-z])/i.test(n)) return 'glitter';
  if (/mohair/i.test(n)) return 'mohair';
  if (/angora/i.test(n)) return 'angora';
  if (/faux.?fur|\bfur\b|fake.?fur|shearling|plush/i.test(n)) return 'fauxFur';
  if (/silk|satin/i.test(n)) return 'silk';
  if (/canvas|smock/i.test(n) || material === 'canvas') return 'canvas';
  if (/linen|cotton/i.test(n) || material === 'cotton') return 'cotton';
  if (/wool|felt|tweed/i.test(n) || material === 'wool') return 'wool';
  return GARMENT_KINDS[kind]?.cloth ?? 'cotton';
}

/**
 * The kind a piece is, from where it sits on the figure it was taken from (fractions of his height: 0 his soles, 1 the
 * top of his head; the box's width against his): null when its place says nothing (a sword, a pouch).
 */
export function kindByPlace(box, figBox) {
  if (!box || !figBox) return null;
  const H = figBox[1][1] - figBox[0][1];
  if (!(H > 0)) return null;
  const lo = (box[0][1] - figBox[0][1]) / H, hi = (box[1][1] - figBox[0][1]) / H;
  const w = (box[1][0] - box[0][0]) / Math.max(1e-6, figBox[1][0] - figBox[0][0]);
  if (lo > 0.8) return 'headwear';
  if (lo < 0.06 && hi < 0.33) return 'footwear';
  if (lo < 0.28 && hi > 0.68) return 'dress';
  if (lo > 0.3 && hi > 0.68 && hi < 0.92) return w > 0.6 ? 'top' : 'vest';
  if (lo < 0.35 && hi > 0.45 && hi < 0.66) return 'trousers';
  if (hi - lo < 0.08 && lo > 0.48 && hi < 0.66) return 'belt';
  return null;
}

/**
 * The garment tag proposed for a piece: its kind by its name, else by its place on the figure; what it covers, how it
 * is worn, its layer and cloth; the source figure's box (to fit it to another). → a normalized garment, or null.
 */
export function garmentTagFor(name, box = null, figBox = null, { material = null, from = null, piece = null, kind = null } = {}) {
  let k = GARMENT_KINDS[kind] ? kind : null;
  // (the first matching rule wins: the list is in order)
  if (!k) for (const [re, kk] of NAME_RULES) if (re.test(String(name ?? ''))) {
    k = kk;
    break;
  }
  k ??= kindByPlace(box, figBox);
  if (!k) return null;
  const K = GARMENT_KINDS[k];
  return normalizeGarment({ kind: k, covers: K.covers, fit: K.fit, layer: K.layer, cloth: clothOf(name, material, k), box, source: figBox ? { box: figBox, ...(from ? { from } : {}), ...(piece ? { piece } : {}) } : null });
}

const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const boxOk = (b) => (Array.isArray(b) && b.length === 2 && b.every((p) => Array.isArray(p) && p.length === 3 && p.every((v) => Number.isFinite(+v))) ? b.map((p) => p.map((v) => +(+v).toFixed(4))) : null);

/** A garment tag kept whole (null: none, or not one). */
export function normalizeGarment(g) {
  if (!g || typeof g !== 'object' || !GARMENT_KINDS[g.kind]) return null;
  const K = GARMENT_KINDS[g.kind];
  const covers = Array.isArray(g.covers) ? [...new Set(g.covers.filter((r) => BODY_REGIONS.includes(r)))] : [];
  const o = {
    kind: g.kind,
    covers: covers.length ? covers : K.covers.slice(),
    fit: g.fit === 'rigid' || g.fit === 'cloth' ? g.fit : K.fit,
    layer: Math.max(0, Math.min(9, Math.round(num(g.layer, K.layer)))),
    cloth: CLOTHS.includes(g.cloth) ? g.cloth : K.cloth,
  };
  const box = boxOk(g.box);
  if (box) o.box = box;
  const sb = boxOk(g.source?.box);
  if (sb) {
    o.source = { box: sb };
    if (g.source.from) o.source.from = String(g.source.from).slice(0, 80);
    if (g.source.piece) o.source.piece = String(g.source.piece).slice(0, 80);
    const aa = num(g.source.armAngle, null);
    if (aa !== null) o.source.armAngle = Math.max(0, Math.min(95, aa));
  }
  // (made on the operator's own bind pose (WP-D: a kit cloak draped on him, his helmet): fitted from that pose)
  if (g.source?.pose === 'bind') (o.source ??= {}).pose = 'bind';
  // (its own stand-off from his skin and ease (m), over its kind's: a drape that hangs as it was made)
  const off = num(g.off, null), ease = num(g.ease, null);
  if (off !== null) o.off = Math.max(0, Math.min(0.2, off));
  if (ease !== null) o.ease = Math.max(0, Math.min(1, ease));
  const turn = num(g.turn, 0);
  if (turn) o.turn = Math.max(-180, Math.min(180, turn));
  return o;
}

/** What a garment replaces on the one who wears it (one a slot: his own coat goes under the pirate's jacket's place). */
export const garmentSlot = (kind) => GARMENT_KINDS[kind]?.slot ?? null;
/** The slot of a garment cut by a pattern (sim/clothPattern.js templates), the same slots. */
export function slotOfTemplate(t) {
  if (/^(jacket|coat|periodCoat|smock|parka|tabard|surcoat)$/.test(t)) return 'top';
  if (/^(tshirt|shirt|tunic)$/.test(t)) return 'shirt';
  if (/^(waistcoat|vest)$/.test(t)) return 'vest';
  if (/^(trousers|cargo|breeches|shorts)$/.test(t)) return 'legs';
  if (/^(skirt|kilt)$/.test(t)) return 'legs';
  if (/^dress$/.test(t)) return 'top';
  if (/^(boots|shoes)$/.test(t)) return 'feet';
  if (/^gloves$/.test(t)) return 'hands';
  if (/^(hood|hat|cap|bandana)$/.test(t)) return 'head';
  if (/^(cloak|cape)$/.test(t)) return 'cloak';
  if (/^scarf$/.test(t)) return 'neck';
  return null;
}

/** A mesh's box ([[min], [max]]) from its positions (xyz), or null. */
export function boxOf(pos) {
  if (!pos?.length) return null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = pos[i + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  return [lo, hi];
}

/**
 * A garment among the library's entries by what a person calls it: its id, its name, or its figure and piece ("the
 * pirate's hat": the words in its name, its kind, its piece's name and its source figure's name). Garments (with a tag)
 * before other objects. → the entry or null.
 */
export function findGarment(list, q) {
  const s = String(q ?? '').trim();
  if (!s || !Array.isArray(list)) return null;
  const low = s.toLowerCase();
  const byId = list.find((e) => e.id === s);
  if (byId) return byId;
  const byName = list.filter((e) => e.name?.toLowerCase() === low);
  if (byName.length) return byName.find((e) => e.garment) ?? byName[0];
  const STOP = new Set(['the', 'a', 'an', 'his', 'her', 'of', 'from', 's', 'on', 'to', 'and']);
  const words = low.replace(/['’]s\b/g, ' ').split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));
  if (!words.length) return null;
  const nameOf = (id) => list.find((e) => e.id === id)?.name ?? '';
  let best = null, bestScore = 0;
  for (const e of list) {
    const g = e.garment;
    const text = [e.name, g?.kind, g?.source?.piece, nameOf(e.parentId ?? g?.source?.from), ...(e.tags ?? [])].join(' ').toLowerCase();
    const hits = words.filter((w) => text.includes(w) || (w.endsWith('s') && text.includes(w.slice(0, -1)))).length;
    if (hits < words.length) continue;
    const score = hits + (g ? 10 : 0) - (e.name?.length ?? 0) / 1000;
    if (score > bestScore) (best = e), (bestScore = score);
  }
  return best;
}
