/**
 * Grooming of fur and hair (the sculpting tool's phase 3, PLAN3 CM): a man's hair, beard, brows
 * and body hair, a dog's, an animal's coat. Pure JS (no three.js): the Rig's Groom tab
 * (rig/groomPanel.js) drives it, the figures draw it (operator/hairGroom.js for a man's hair,
 * render/furGroom.js for the dogs' and animals' coats), node tests it.
 *
 * **A groom** is kept with the agent, compact (a man's in his looks, `looks.groom`; a dog's in
 * `dog.groom`, an animal's in `animal.groom`):
 *  - a **style base**: a man's hairstyle and beard (ai/agents.js LOOKS: none, short, long, ponytail,
 *    beard; clean, stubble, full), a dog's breed (library/models/dog.json BREEDS) or an animal's species and
 *    coat (library/models/animal.json): `groomBase` gives each region's fields from it;
 *  - **per region** (a man: scalp, brows, beard, body; a creature: its parts, trunk, leg, head, tail,
 *    muzzle, mane, pale) the fields: length (m), density (0..1), clump (0..1), curl (0..1: a wave
 *    to a tight curl), lie (0 straight out .. 1 lying flat along the comb), the colour at the root
 *    and the tip (null: the coat's own) and a pattern (markings) with its colour. Only what differs
 *    from the base is kept (`regions`);
 *  - **per place** (the brushes): a sparse grid over the figure's bind (rest) pose, cells of `h`
 *    (12 mm a man, by the creature's size an animal), each 12 channels quantized to a byte: length
 *    (log2, ×2^(c/32)), density, clump, curl (added), the comb (a lean vector, its 3 components),
 *    the paint's colour (rgb) and weight, the pattern's weight. A vertex takes the grid's value where
 *    it is (trilinear), so the groom belongs to places on the body: any mesh over it (shells, cards,
 *    a dog's merged fur) reads it. Saved sparse: each cell's key delta-coded and only its non-zero
 *    channels, base64 (`GroomDoc.encode`: ~6 bytes a cell combed, ~14 all painted).
 *
 * **Brushes** (`GROOM_BRUSHES`): comb (the strands laid along the stroke), grow and cut (length),
 * fill and thin (density), clump, curl and straighten, paint (colour) and pattern (the markings'
 * weight), reset (back to the base), the mask's paint and erase; radius, strength, falloff and
 * symmetry (the caller's mirror: a man's head by its own frame, it is sculpted turned). Undo and
 * redo by stroke.
 *
 * **Drawn by tier and distance** (`hairLod`, the quality principle): strands or cards up close on
 * high and ultra, shells at medium (cheap: one instanced draw), the painted colour far off.
 *
 * **The weather** (phase 5 drives the values; `wetGroom` is what they do, the shaders the same):
 * wet clumps and flattens the strands, darkens and glosses them; snow whitens their tops.
 */
import HAIR_RULES from '../files/rules/hairStyles.json' with { type: 'json' };
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };
import { normalizeGuideEdits, guideEditsKey, scalpEdits } from './hairGuideEdits.js';
import { FALLOFFS, normalizeZones, zonesKey, hasZoneMask, zoneMaskKey } from './hairMask.js';
import { browThinOf, browAgeOf } from './ageLook.js';

/* ---------- the regions and their fields ---------- */
export const HUMAN_REGIONS = ['scalp', 'brows', 'beard', 'body'];
/** A creature's regions: its parts' ids in the fur shaders (render/dogs.js, render/animals.js part). */
export const CREATURE_REGIONS = ['trunk', 'leg', 'head', 'tail', 'muzzle', 'mane', 'pale'];
export const FIELD_KEYS = ['len', 'dens', 'clump', 'curl', 'lie', 'root', 'tip', 'pattern', 'patCol'];
export const PATTERNS = ['none', 'spots', 'stripes', 'brindle', 'saddle', 'tipped'];
const F0 = { len: 0, dens: 0, clump: 0, curl: 0, lie: 0.6, root: null, tip: null, pattern: 'none', patCol: null };

/** A man's hairstyles (the scalp) and beards: the base of his groom. */
export const HAIR_STYLES = {
  none: { len: 0, dens: 0 },
  short: { len: 0.022, dens: 0.92, clump: 0.25, curl: 0.12, lie: 0.72 },
  // (LOOKS.hair 'beard': short hair and a full beard)
  beard: { len: 0.02, dens: 0.92, clump: 0.25, curl: 0.12, lie: 0.72 },
};
// (the styles that hang as strands: long, a bob, curls, tied back; src/files/rules/hairStyles.json, FEAT-289)
for (const [k, v] of Object.entries(HAIR_RULES.styles)) HAIR_STYLES[k] ??= { ...v.groom };
// (clean, stubble, short, full, a moustache: src/files/rules/hairStyles.json beard.styles; FEAT-357: a style's zone, moustache, kept on the region)
export const BEARD_STYLES = Object.fromEntries(Object.entries(HAIR_RULES.beard.styles).map(([k, v]) => [k, { ...v }]));
/**
 * (WP-MOUSTACHE, FEAT-513) The moustache's styles (hairStyles.json moustache.styles: each its region's base, its zone and its
 * shape); a person's looks.moustache one of them ('none' or none: no moustache of its own). moustacheOf(looks) → its id or null.
 */
export const MOUSTACHE_STYLES = Object.fromEntries(Object.entries(HAIR_RULES.moustache?.styles ?? {}).map(([k, v]) => [k, { ...v.groom }]));
export const moustacheOf = (L) => (typeof L?.moustache === 'string' && MOUSTACHE_STYLES[L.moustache] ? L.moustache : null);
export const BROWS = { len: 0.007, dens: 0.75, clump: 0.2, curl: 0.05, lie: 0.88 };
export const BODY_HAIR = { len: 0.012, dens: 0, clump: 0.1, curl: 0.5, lie: 0.75 };

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const hexRe = /^#?([0-9a-f]{6})$/i;
/** '#rrggbb' → [r, g, b] 0..1 (sRGB); null when not a colour. */
export function hexRGB(h) {
  const m = hexRe.exec(String(h ?? ''));
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}
export const rgbHex = (c) => '#' + c.map((x) => Math.round(clamp(x) * 255).toString(16).padStart(2, '0')).join('');
const mixRGB = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const GREY = [0.62, 0.6, 0.57];

/**
 * The base groom's regions for a kind and its base: a man (`looks`: hair, beard, hairColour, age),
 * a dog (`{ breed, size }`, `BREEDS`), an animal (`{ species, coat }`, `SPECIES`, `COATS`). Each
 * region's full fields. (The models are passed in: this file loads none.)
 */
export function groomBase(kind, ctx = {}, models = {}) {
  const R = {};
  if (kind === 'human') {
    const L = ctx;
    const col = hexRGB(L.hairColour) ?? [0.23, 0.16, 0.11];
    // (an old man's grey: at the tips first)
    const age = clamp(((L.age ?? 0) - 0.55) / 0.4);
    const tip = mixRGB(col, GREY, age * 0.9);
    const root = mixRGB(col, GREY, age * 0.6);
    const hs = HAIR_STYLES[L.hair] ?? HAIR_STYLES.short;
    const bs = L.hair === 'beard' || L.beard === true || L.beard === 'full' ? BEARD_STYLES.full : BEARD_STYLES[L.beard] ?? BEARD_STYLES.clean;
    R.scalp = { ...F0, ...hs, root: rgbHex(root), tip: rgbHex(mixRGB(tip, [1, 1, 1], 0.06)) };
    // (FEAT-455, WP-AGESKIN: an old man's brows thinner, sim/ageLook.js browThinOf: src/files/rules/ageLook.json brows.thin)
    // (WP-AGESKIN4: and coarser, untidier: longer hairs and a few long strays, browAgeOf; none under 50 years, the brows as before)
    const BA = browAgeOf(L.age);
    R.brows = { ...F0, ...BROWS, dens: +(BROWS.dens * browThinOf(L.age)).toFixed(3), root: rgbHex(mixRGB(root, [0, 0, 0], 0.15)), tip: rgbHex(tip) };
    if (BA.stray > 0 || BA.len !== 1) Object.assign(R.brows, { len: +(BROWS.len * BA.len).toFixed(4), stray: BA.stray, strayLen: BA.strayLen, strayTurn: BA.strayTurn });
    // (WP-BROWHAIRS: salt and pepper, a share of the hairs grey: ageLook.json brows.grey; none under 50 years)
    if (BA.grey > 0 && BA.greyCol) Object.assign(R.brows, { grey: BA.grey, greyCol: BA.greyCol });
    R.beard = { ...F0, ...bs, root: rgbHex(mixRGB(root, [0, 0, 0], 0.08)), tip: rgbHex(mixRGB(tip, GREY, age * 0.3)) };
    // (WP-MOUSTACHE: a moustache style of his own: with a clean face (or the old moustache beard) the beard region is the
    // moustache, alone; with a beard that grows a region of its own, the beard leaving its zone to it (operator/hairCards.js))
    const mo = moustacheOf(L);
    if (mo) {
      const M = { ...F0, ...MOUSTACHE_STYLES[mo], zone: 'moustache:' + mo, root: R.beard.root, tip: R.beard.tip };
      if (!(bs.len > 0 && bs.dens > 0) || bs.zone) R.beard = M;
      else R.moustache = M;
    }
    R.body = { ...F0, ...BODY_HAIR, root: rgbHex(mixRGB(root, [0, 0, 0], 0.1)), tip: rgbHex(tip) };
    return R;
  }
  // a creature: its fur's length by part, its coat's own colours (null), its markings none
  let fur = 0.02, tail = 1, mane = 0;
  if (kind === 'dog') {
    const B = models.BREEDS?.[ctx.breed] ?? models.BREEDS?.shepherd ?? { fur: 0.045, tail: 'bushy' };
    fur = B.fur;
    tail = B.tail === 'bushy' ? 1.6 : B.tail === 'curled' ? 1.3 : 0.6;
  } else {
    const S = models.SPECIES?.[ctx.species] ?? { fur: 0.01 };
    fur = S.fur ?? 0.01;
    tail = S.kind === 'squirrel' ? 2.2 : 1;
    mane = ctx.coat === 'lion' || ctx.species === 'lion' ? 6 : 0;
  }
  // (each region's length × the fur's and its clump: rules fur.json parts; a dog's legs short and lying, WP-FUR)
  const PL = FUR_RULES.parts.len, PC = FUR_RULES.parts.clump;
  const part = { ...PL, tail, mane: mane || PL.mane };
  for (const k of CREATURE_REGIONS) R[k] = { ...F0, len: fur * part[k], dens: 1, clump: PC[k] ?? 0.15, curl: 0, lie: k === 'muzzle' ? 0.8 : 0.6 };
  return R;
}

/** One region's fields cleaned (missing ones from `base`). */
function cleanRegion(r, base) {
  const o = { ...base };
  if (!r || typeof r !== 'object') return o;
  for (const k of ['len', 'dens', 'clump', 'curl', 'lie']) if (Number.isFinite(r[k])) o[k] = k === 'len' ? clamp(r[k], 0, 1.2) : clamp(r[k]);
  for (const k of ['root', 'tip', 'patCol']) if (r[k] === null || hexRe.test(String(r[k] ?? ''))) o[k] = r[k] === null ? null : '#' + hexRe.exec(r[k])[1].toLowerCase();
  if (PATTERNS.includes(r.pattern)) o.pattern = r.pattern;
  return o;
}

/**
 * Whether a groom is a bare coat (FEAT-322: an elephant's hide): every region it has shorter than `below` m or of no
 * density. false for none or no regions (not known to be bare), or a region without a length.
 */
export function groomBare(g, below) {
  const R = g?.regions;
  if (!R || typeof R !== 'object' || !Object.keys(R).length) return false;
  for (const r of Object.values(R)) {
    if (r?.dens === 0) continue;
    if (!Number.isFinite(r?.len) || r.len >= below) return false;
  }
  return true;
}

/**
 * A stored groom cleaned: { v: 1, regions: { name: partial fields } (only what differs from the
 * base), cells: string (the brushes' grid, GroomDoc.encode) | absent, h: its cell, guides: the guide strands edited
 * by hand (FEAT-374: sim/hairGuideEdits.js) | absent, flow: an animal's own flow by region (WP-GROOM2) | absent, zones: where
 * each hair system grows, painted, and its properties (FEAT-417: sim/hairMask.js normalizeZones; a man's and an object's) |
 * absent }. null: none (the base alone).
 */
export function normalizeGroom(g, kind = 'human') {
  if (!g || typeof g !== 'object') return null;
  // (WP-MOUSTACHE: a man's moustache region of its own kept too: groom.regions.moustache, drawn when he has a moustache style with a beard)
  const names = kind === 'human' ? [...HUMAN_REGIONS, 'moustache'] : CREATURE_REGIONS;
  const regions = {};
  for (const k of names) {
    const r = g.regions?.[k];
    if (!r || typeof r !== 'object') continue;
    const o = {};
    for (const f of ['len', 'dens', 'clump', 'curl', 'lie']) if (Number.isFinite(r[f])) o[f] = f === 'len' ? clamp(r[f], 0, 1.2) : clamp(r[f]);
    for (const f of ['root', 'tip', 'patCol']) if (hexRe.test(String(r[f] ?? ''))) o[f] = '#' + hexRe.exec(r[f])[1].toLowerCase();
    if (PATTERNS.includes(r.pattern)) o.pattern = r.pattern;
    if (Object.keys(o).length) regions[k] = o;
  }
  const out = { v: 1 };
  if (Object.keys(regions).length) out.regions = regions;
  if (typeof g.cells === 'string' && g.cells.length) {
    out.cells = g.cells;
    out.h = Number.isFinite(g.h) && g.h > 0 ? g.h : kind === 'human' ? HUMAN_CELL : 0.012;
  }
  // (FEAT-374: the guide strands edited by hand, a man's scalp)
  const ge = kind === 'human' ? normalizeGuideEdits(g.guides) : null;
  if (ge) out.guides = ge;
  // (WP-GROOM2: an animal's own flow by region, over its kind's groomFlow: sim/kindGroom.js beastGroom; `groomFlow` its entry's name)
  const fl = kind === 'animal' ? g.flow ?? g.groomFlow : null;
  if (fl && typeof fl === 'object') {
    const f = {};
    for (const k of names) if (Array.isArray(fl[k]) && fl[k].length === 3 && fl[k].every(Number.isFinite)) f[k] = fl[k].slice();
    if (Object.keys(f).length) out.flow = f;
  }
  // (FEAT-417: the hair growth zones, a man's or an object's (its own frame); none in an old save: nothing added)
  // (WP-FURBRUSH, the user's 657: a dog's and an animal's zones are its coat's, in its rest frame: sim/coatZones.js)
  const zones = kind === 'human' ? normalizeZones(g.zones, { object: g.object === true }) : normalizeZones(g.zones, { creature: true });
  if (zones) out.zones = zones;
  return out.regions || out.cells || out.guides || out.flow || out.zones ? out : null;
}

/**
 * The groom as drawn: the base's regions with the stored ones over them, and its grid (decoded,
 * cached; or `doc`, a live GroomDoc being brushed: the Rig's Groom tab).
 */
export function resolveGroom(kind, ctx, stored, models = {}, doc = null) {
  const base = groomBase(kind, ctx, models);
  const g = normalizeGroom(stored, kind);
  const regions = {};
  for (const [k, b] of Object.entries(base)) regions[k] = cleanRegion(g?.regions?.[k], b);
  // (FEAT-374: the guides edited by hand drawn with it. shapeKey its key without them: the shells' cache, not made again for an
  // edit; seedKey the style base's alone: the strands' seed, so brushing or editing grows the same guides again and an edit
  // finds its own)
  // (FEAT-417: a painted hairline grows the guides anew: the scalp zone's mask in the seed's key; none painted, the key as before)
  // (WP-BEARDGROOM: the face's edits, tagged with their zone, keyed apart as faceEditKey: the beard's and the brows' cards on the ICT
  // head are made again for them, the scalp's strands, cards and shells not; a groom without any keyed as before)
  const guides = g?.guides ?? null, se = guides ? scalpEdits(guides) : null, fe = guides && se?.length !== guides.length ? guides.filter((e) => e.z) : null;
  const ek = se ? '|ge' + guideEditsKey(se) : '', faceEditKey = fe ? '|fe' + guideEditsKey(fe) : '', sz = hasZoneMask(g?.zones?.scalp) ? '|sz' + zonesKey(zoneMaskKey(g.zones.scalp)) : '', seedKey = groomKey(kind, ctx, null) + sz;
  const zones = g?.zones ?? null;
  // (WP-HAIRLINE: a man's stored age, which his hairline's temple corners recede by: operator/hairline.js recedeOf; in groomKey already)
  const age = kind === 'human' && Number.isFinite(ctx?.age) ? ctx.age : null;
  // (WP-HAIRSTRAND2: short hair's guides are drawn by its shells, operator/hairBuild.js guideField: their edits in the shells' key)
  const sk = kind === 'human' && !HAIR_RULES.styles[ctx?.hair] ? ek : '';
  if (doc) {
    const shapeKey = groomKey(kind, ctx, g) + '|live' + doc.ver + '.' + doc.size + sk;
    return { kind, regions, doc, guides, zones, shapeKey, seedKey, faceEditKey, age, key: sk ? shapeKey : shapeKey + ek };
  }
  const shapeKey = groomKey(kind, ctx, g) + sk;
  return { kind, regions, doc: g?.cells ? docOf(g.cells, g.h) : null, guides, zones, shapeKey, seedKey, faceEditKey, age, key: sk ? shapeKey : shapeKey + ek };
}
/** A groom's identity (the drawn meshes are cached by it). */
export function groomKey(kind, ctx, g) {
  const c = kind === 'human' ? [ctx.hair, ctx.beard, ctx.hairColour, Math.round((ctx.age ?? 0) * 20)] : [ctx.breed ?? ctx.species, ctx.coat, ctx.size];
  // (WP-MOUSTACHE: his moustache's style only when he has one: every other key as before)
  if (kind === 'human' && moustacheOf(ctx)) c.push(moustacheOf(ctx));
  const k = [kind, c, g?.regions ?? null, g?.cells ? hashStr(g.cells) : 0];
  // (FEAT-417: the zones only when there are some: an old groom's key as before)
  if (g?.zones) k.push(zonesKey(g.zones));
  return JSON.stringify(k);
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + s.length;
}
const DOCS = new Map();
function docOf(cells, h) {
  const k = h + '|' + cells;
  let d = DOCS.get(k);
  if (!d) {
    d = GroomDoc.decode(cells, h);
    DOCS.set(k, d);
    if (DOCS.size > 64) DOCS.delete(DOCS.keys().next().value);
  }
  return d;
}

/* ---------- the brushes' grid ---------- */
export const HUMAN_CELL = 0.012;
/** The channels of a cell (int8 each) and how each is read. */
export const CH = { len: 0, dens: 1, clump: 2, curl: 3, cx: 4, cy: 5, cz: 6, r: 7, g: 8, b: 9, cw: 10, pw: 11 };
export const NCHAN = 12;
export const GROOM_BRUSHES = {
  comb: { label: '🪮 Comb', note: 'the strands laid along the stroke' },
  grow: { label: '⬆ Grow', note: 'longer' },
  cut: { label: '✂ Cut', note: 'shorter (to the skin)' },
  fill: { label: '▦ Fill', note: 'thicker: more strands' },
  thin: { label: '▢ Thin', note: 'fewer strands (bald where it is held long)' },
  clump: { label: '⫴ Clump', note: 'strands gathered into locks' },
  curl: { label: '➰ Curl', note: 'a wave, then a tight curl' },
  straighten: { label: '〰 Straighten', note: 'less curl, less clump' },
  paint: { label: '🎨 Paint', note: 'the colour, root to tip' },
  pattern: { label: '🐆 Pattern', note: "the region's markings painted in" },
  reset: { label: '↺ Reset', note: 'back to the style or coat' },
};
export const GROOM_BRUSH_KEYS = Object.keys(GROOM_BRUSHES);
// (the same table as the hair growth zones' brush: sim/hairMask.js FALLOFFS)
export const GROOM_FALLOFFS = FALLOFFS;
const OFF = 1 << 16; // (a cell's index offset: keys stay positive; within 2^51, exact as a number)
const SPAN = 1 << 17;
const keyOf = (i, j, k) => (i + OFF) + (j + OFF) * SPAN + (k + OFF) * SPAN * SPAN;
const unkey = (key) => {
  const i = (key % SPAN) - OFF;
  const r = Math.floor(key / SPAN);
  return [i, (r % SPAN) - OFF, Math.floor(r / SPAN) - OFF];
};
const q8 = (x) => (x > 127 ? 127 : x < -127 ? -127 : Math.round(x));

export class GroomDoc {
  /** h: the grid's cell (m). */
  constructor(h = HUMAN_CELL) {
    this.h = h;
    this.cells = new Map(); // key → Int8Array(NCHAN)
    this.mask = new Map(); // key → 0..1
    this.undos = [];
    this.redos = [];
    this.cur = null;
    this.ver = 0;
  }
  get size() {
    return this.cells.size;
  }
  /** A stroke begins (undo takes it back whole). */
  begin() {
    this.cur = new Map();
  }
  _touch(key) {
    if (this.cur && !this.cur.has(key)) {
      const c = this.cells.get(key);
      this.cur.set(key, c ? c.slice() : null);
    }
    let c = this.cells.get(key);
    if (!c) this.cells.set(key, (c = new Int8Array(NCHAN)));
    return c;
  }
  /** The stroke ends: whether it changed anything (kept for undo if so). */
  end() {
    const s = this.cur;
    this.cur = null;
    if (!s || !s.size) return false;
    // (cells back to nothing dropped)
    for (const k of s.keys()) {
      const c = this.cells.get(k);
      if (c && c.every((v) => v === 0)) this.cells.delete(k);
    }
    this.undos.push(s);
    if (this.undos.length > 64) this.undos.shift();
    this.redos.length = 0;
    this.ver++;
    return true;
  }
  _swap(from, to) {
    const s = from.pop();
    if (!s) return false;
    const back = new Map();
    for (const [k, prev] of s) {
      const c = this.cells.get(k);
      back.set(k, c ? c.slice() : null);
      if (prev) this.cells.set(k, prev.slice());
      else this.cells.delete(k);
    }
    to.push(back);
    this.ver++;
    return true;
  }
  undo() {
    return this._swap(this.undos, this.redos);
  }
  redo() {
    return this._swap(this.redos, this.undos);
  }
  /** (WP-BARBER) The grid as saved put back (the Groom tab's one history: a step undone or redone): its cells; its own undo dropped. */
  load(cells = '') {
    this.cells = cells ? GroomDoc.decode(cells, this.h).cells : new Map();
    this.undos.length = 0;
    this.redos.length = 0;
    this.cur = null;
    this.ver++;
  }
  maskAt(p) {
    if (!this.mask.size) return 0;
    const h = this.h;
    return this.mask.get(keyOf(Math.round(p[0] / h), Math.round(p[1] / h), Math.round(p[2] / h))) ?? 0;
  }
  clearMask() {
    this.mask.clear();
    this.ver++;
  }
  invertMask(cells = null) {
    // (inverted over the cells the groom knows and those masked: elsewhere, nothing to hold)
    const keys = new Set([...this.mask.keys(), ...(cells ?? this.cells.keys())]);
    for (const k of keys) {
      const v = 1 - (this.mask.get(k) ?? 0);
      if (v > 0.01) this.mask.set(k, v);
      else this.mask.delete(k);
    }
    this.ver++;
  }
  /**
   * A dab of a brush: hit { p (the groom's space), n (the surface's normal there), d (the stroke's
   * direction, comb) }, brush { kind, radius, strength, falloff, colour ('#hex'), mirror },
   * mirror(hit) → the mirrored hit (symmetry). Returns the number of cells changed.
   */
  dab(brush, hit, mirror = null) {
    let n = this._dab(brush, hit);
    if (brush.mirror && mirror) n += this._dab(brush, mirror(hit));
    return n;
  }
  _dab(B, hit) {
    const h = this.h, r = B.radius ?? 0.03, s = B.strength ?? 0.5, fall = GROOM_FALLOFFS[B.falloff] ?? GROOM_FALLOFFS.smooth;
    const [px, py, pz] = hit.p;
    const nrm = hit.n ?? [0, 1, 0];
    const i0 = Math.floor((px - r) / h), i1 = Math.ceil((px + r) / h);
    const j0 = Math.floor((py - r) / h), j1 = Math.ceil((py + r) / h);
    const k0 = Math.floor((pz - r) / h), k1 = Math.ceil((pz + r) / h);
    // the comb: the stroke's direction laid on the surface (its normal's part taken out)
    let cd = null;
    if (B.kind === 'comb' && hit.d) {
      const d = hit.d, dn = d[0] * nrm[0] + d[1] * nrm[1] + d[2] * nrm[2];
      const t = [d[0] - dn * nrm[0], d[1] - dn * nrm[1], d[2] - dn * nrm[2]];
      const l = Math.hypot(...t);
      if (l > 1e-6) cd = t.map((x) => x / l);
      else return 0;
    }
    const col = B.kind === 'paint' ? hexRGB(B.colour) ?? [0.5, 0.5, 0.5] : null;
    let changed = 0;
    for (let k = k0; k <= k1; k++)
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const dx = i * h - px, dy = j * h - py, dz = k * h - pz;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d > r) continue;
          // (only the cells at the surface: a disc under the brush, not the ball round it)
          if (Math.abs(dx * nrm[0] + dy * nrm[1] + dz * nrm[2]) > h * 1.8) continue;
          const key = keyOf(i, j, k);
          if (B.kind === 'mask' || B.kind === 'unmask') {
            const w = fall(d / r) * s * 2;
            const v = clamp((this.mask.get(key) ?? 0) + (B.kind === 'mask' ? w : -w));
            if (v > 0.01) this.mask.set(key, v);
            else this.mask.delete(key);
            changed++;
            continue;
          }
          const w = fall(d / r) * s * (1 - (this.mask.get(key) ?? 0));
          if (w <= 1e-4) continue;
          if (B.kind === 'reset' && !this.cells.has(key)) continue;
          const c = this._touch(key);
          switch (B.kind) {
            case 'comb':
              // (towards the stroke's direction, a full lean at full strength after a few dabs)
              for (let a = 0; a < 3; a++) c[CH.cx + a] = q8(c[CH.cx + a] + (cd[a] * 127 - c[CH.cx + a]) * Math.min(1, w * 1.4));
              break;
            case 'grow':
              c[CH.len] = q8(c[CH.len] + 20 * w);
              break;
            case 'cut':
              c[CH.len] = q8(c[CH.len] - 20 * w);
              break;
            case 'fill':
              c[CH.dens] = q8(c[CH.dens] + 50 * w);
              break;
            case 'thin':
              c[CH.dens] = q8(c[CH.dens] - 50 * w);
              break;
            case 'clump':
              c[CH.clump] = q8(c[CH.clump] + 50 * w);
              break;
            case 'curl':
              c[CH.curl] = q8(c[CH.curl] + 50 * w);
              break;
            case 'straighten':
              c[CH.curl] = q8(c[CH.curl] - 50 * w);
              c[CH.clump] = q8(c[CH.clump] - 25 * w);
              break;
            case 'paint': {
              const cw = c[CH.cw] / 127;
              // (the colour mixed in by the new paint's share of what is there)
              const k2 = Math.min(1, w * 1.5);
              for (let a = 0; a < 3; a++) {
                const was = cw > 0 ? (c[CH.r + a] + 128) / 255 : col[a];
                c[CH.r + a] = q8(((was + (col[a] - was) * k2) * 255) - 128);
              }
              c[CH.cw] = q8(c[CH.cw] + 127 * k2);
              break;
            }
            case 'pattern':
              c[CH.pw] = q8(c[CH.pw] + 60 * w);
              break;
            case 'reset': {
              const k2 = Math.min(1, w * 1.5);
              for (let a = 0; a < NCHAN; a++) if (a < CH.r || a > CH.b) c[a] = q8(c[a] * (1 - k2));
              break;
            }
          }
          changed++;
        }
    return changed;
  }
  /**
   * The grid's value at p (trilinear over the 8 cells round it), into out (Float32Array(NCHAN)):
   * len (log2 ×1/32 → a factor 2^len), dens, clump, curl (−1..1 each), comb (x, y, z: the lean,
   * −1..1), r, g, b (0..1, by their weight), cw (0..1), pw (0..1). False where nothing is.
   */
  sample(p, out) {
    out.fill(0);
    if (!this.cells.size) return false;
    const h = this.h;
    const fx = p[0] / h, fy = p[1] / h, fz = p[2] / h;
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    const tx = fx - i, ty = fy - j, tz = fz - k;
    let any = false, cw = 0;
    for (let c = 0; c < 8; c++) {
      const a = c & 1, b = (c >> 1) & 1, e = c >> 2;
      const cell = this.cells.get(keyOf(i + a, j + b, k + e));
      if (!cell) continue;
      const w = (a ? tx : 1 - tx) * (b ? ty : 1 - ty) * (e ? tz : 1 - tz);
      if (w <= 0) continue;
      any = true;
      for (let q = 0; q < NCHAN; q++) {
        if (q >= CH.r && q <= CH.b) continue;
        out[q] += cell[q] * w;
      }
      // (the colour weighted by its paint's own weight: an unpainted cell does not darken it)
      const pw = (cell[CH.cw] / 127) * w;
      if (pw > 0) for (let q = 0; q < 3; q++) out[CH.r + q] += ((cell[CH.r + q] + 128) / 255) * pw;
      cw += pw;
    }
    if (!any) return false;
    out[CH.len] /= 32;
    for (const q of [CH.dens, CH.clump, CH.curl, CH.cx, CH.cy, CH.cz, CH.cw, CH.pw]) out[q] /= 127;
    if (cw > 0) for (let q = 0; q < 3; q++) out[CH.r + q] /= cw;
    return true;
  }
  /** The bytes saved (encode's length). */
  bytes() {
    return this.encode().length;
  }
  /**
   * Saved: the cells sorted by key, each its key's change from the last (a varint) and a 12-bit
   * set of its non-zero channels, then those channels (a byte each); base64.
   */
  encode() {
    const keys = [...this.cells.keys()].sort((a, b) => a - b);
    const out = [];
    let last = 0;
    for (const key of keys) {
      const c = this.cells.get(key);
      let bits = 0;
      for (let q = 0; q < NCHAN; q++) if (c[q] !== 0) bits |= 1 << q;
      if (!bits) continue;
      let d = key - last;
      last = key;
      // (a varint of up to 53 bits)
      while (d >= 128) {
        out.push((d % 128) | 128);
        d = Math.floor(d / 128);
      }
      out.push(d);
      out.push(bits & 255, bits >> 8);
      for (let q = 0; q < NCHAN; q++) if (bits & (1 << q)) out.push(c[q] & 255);
    }
    let s = '';
    for (let i = 0; i < out.length; i += 4096) s += String.fromCharCode(...out.slice(i, i + 4096));
    return out.length ? b64(s) : '';
  }
  static decode(str, h = HUMAN_CELL) {
    const D = new GroomDoc(h);
    if (!str) return D;
    let s;
    try {
      s = unb64(str);
    } catch {
      return D;
    }
    let i = 0, key = 0;
    while (i < s.length) {
      let d = 0, m = 1, b;
      do {
        b = s.charCodeAt(i++);
        d += (b & 127) * m;
        m *= 128;
      } while (b & 128 && i < s.length);
      key += d;
      const bits = s.charCodeAt(i++) | (s.charCodeAt(i++) << 8);
      const c = new Int8Array(NCHAN);
      for (let q = 0; q < NCHAN; q++) if (bits & (1 << q)) c[q] = (s.charCodeAt(i++) << 24) >> 24;
      if (i <= s.length) D.cells.set(key, c);
    }
    return D;
  }
  /** Each cell's centre (for the overlay, a test): [[x, y, z, cell], …]. */
  entries() {
    const h = this.h;
    return [...this.cells].map(([k, c]) => {
      const [i, j, l] = unkey(k);
      return [i * h, j * h, l * h, c];
    });
  }
}
const b64 = (s) => (typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'latin1').toString('base64'));
const unb64 = (s) => (typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('latin1'));

/* ---------- a place's fields: the region's and the grid's ---------- */
const _s = new Float32Array(NCHAN);
/**
 * The fields at a place p (the groom's space) of region `reg` (resolveGroom's regions[name]), into
 * out: { len (m), dens, clump, curl, lie, comb [x, y, z] (the brushes' lean, 0 where none), root,
 * tip ([r, g, b] sRGB 0..1, null: the coat's), paint (0..1: how much the root and tip are the
 * paint), pat (the pattern's weight 0..1) }.
 */
export function groomAt(G, reg, p, out = {}) {
  const has = G.doc ? G.doc.sample(p, _s) : false;
  const lenK = has ? 2 ** _s[CH.len] : 1;
  out.len = (reg?.len ?? 0) * lenK;
  out.dens = clamp((reg?.dens ?? 0) + (has ? _s[CH.dens] : 0));
  out.clump = clamp((reg?.clump ?? 0) + (has ? _s[CH.clump] : 0));
  out.curl = clamp((reg?.curl ?? 0) + (has ? _s[CH.curl] : 0));
  out.lie = reg?.lie ?? 0.6;
  out.comb = has ? [_s[CH.cx], _s[CH.cy], _s[CH.cz]] : [0, 0, 0];
  const root = hexRGB(reg?.root), tip = hexRGB(reg?.tip);
  out.paint = has ? clamp(_s[CH.cw]) : 0;
  if (out.paint > 0) {
    const pc = [_s[CH.r], _s[CH.g], _s[CH.b]];
    out.root = root ? mixRGB(root, pc, out.paint) : pc;
    out.tip = tip ? mixRGB(tip, pc, out.paint) : pc;
  } else {
    out.root = root;
    out.tip = tip;
  }
  // (a region's own pattern everywhere on it; painted in where it has none, as spots)
  out.pattern = reg?.pattern ?? 'none';
  out.pat = out.pattern !== 'none' ? 1 : has ? clamp(_s[CH.pw]) : 0;
  out.patCol = hexRGB(reg?.patCol);
  return out;
}

/* ---------- the weather on it ---------- */
/**
 * What the weather does to the fields (phase 5 drives `wet` and `snow`, 0..1; the shaders do the
 * same): wet clumps the strands (+0.6), flattens them (lie up, length down a quarter: they hang
 * and stick), darkens (×0.55) and glosses them (×3 the highlight); snow sits white on their tops.
 */
export function wetGroom(f, wet = 0, snow = 0) {
  const w = clamp(wet), s = clamp(snow);
  return {
    ...f,
    clump: clamp(f.clump + 0.6 * w),
    lie: clamp(f.lie + 0.3 * w),
    len: f.len * (1 - 0.25 * w),
    dark: 1 - 0.45 * w,
    gloss: 1 + 2 * w,
    snow: s,
  };
}

/* ---------- drawn by tier and distance ---------- */
/**
 * The hair's tier of the quality presets (render/quality.js `hair`): 3 ultra, 2 high, 1 medium,
 * 0 low and lowest (painted only). How many shells and cards (a fraction of the full count) at
 * the tier and the distance d (m; the reference view's), near: the tier's `hairNear`.
 *  - strands: tier ≥ 2 within near: the most shells, cards (long hair's locks, a ponytail) all on
 *    ultra, 60 % on high, the fine strands in the shells' fragments;
 *  - shells: tier ≥ 1 within near × 2.5: 4 shells at medium (6 above), a third of the cards;
 *  - painted: the colour the body's shader paints (the scalp, the beard's painted shell); long hair
 *    keeps an eighth of its cards (its silhouette), drawn plain.
 */
export const HAIR_LOD = {
  strands: { 3: { shells: 12, cards: 1 }, 2: { shells: 8, cards: 0.6 } },
  shells: { 3: { shells: 6, cards: 0.35 }, 2: { shells: 6, cards: 0.3 }, 1: { shells: 4, cards: 0.25 } },
  painted: { shells: 0, cards: 0.12 },
};
export function hairLod(tier, d, near = 3) {
  const t = Math.max(0, Math.min(3, Math.round(tier ?? 1)));
  if (t >= 2 && d < near) return { mode: 'strands', ...HAIR_LOD.strands[t] };
  if (t >= 1 && d < near * 2.5) return { mode: 'shells', ...HAIR_LOD.shells[t] };
  return { mode: 'painted', ...HAIR_LOD.painted };
}
