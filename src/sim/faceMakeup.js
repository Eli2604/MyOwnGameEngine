/**
 * Make-up and marks on the face (FEAT-350, WP-MAKEUP): layers on the head's skin, one table (src/files/rules/makeup.json).
 * Pure (no three.js): sim/faceSculpt.js takes the sliders and colours into FACE_FIELDS and FACE_COLOURS (the Rig's 😀 Face
 * tab, group makeup; normalizeFace keeps them, and the hand-placed marks), operator/faceMakeup.js packs them into the figure's
 * uMK uniform and snaps the pimples and warts onto his ICT head at rest, operator/ictHead.js ictRest makes the lash cards
 * fuller with mascara, sim/personLooks.js draws them for agents by seed (personLooks.json makeup).
 *
 *  - mascara: the lashes darker and fuller (and a smudge along the lids' rims);
 *  - blush (make-up: a colour of its own, apart from the emotional blush, face.json blush), eyeshadow, lipstick (matte ..
 *    glossy);
 *  - freckles: an amount over his looks' own, their density and size, the pattern by his seed (nose, cheeks, shoulders);
 *  - pimples: small raised red bumps with a shiny top (some with a whitehead), by seed on the forehead, chin, cheeks, nose;
 *  - warts: raised, rough, skin-coloured to brown, by seed (chin, nose, cheeks, forehead) or placed by hand (face.marks).
 *
 *   MAKEUP                        the rules
 *   MAKEUP_FIELDS                 key → { group: 'makeup', label, min, max } (FACE_FIELDS' shape)
 *   MAKEUP_COLOURS                key → label (FACE_COLOURS' shape); MAKEUP_COLOUR_DEFAULTS key → '#rrggbb'
 *   MK_HEAD, SPOT_MAX, MK_SCAR, MK_N  the uniform's slots: the header, the spots, the scars (FEAT-368, sim/faceScars.js), all
 *   normalizeMakeup(f)            → { markSeed, marks } kept from a face (only what is set)
 *   normalizeMarks(list)          → [{ k: 'pimple' | 'wart', x, y, z?, s }] (hand-placed, in range; z where clicked) or null
 *   BRUSH_TOOLS, inRegion(p, g), brushFace(face, tool, p, o)   (FEAT-355) the brush clicked on the head: make-up, marks, erase;
 *                                 (FEAT-368 WP-SCARBRUSH) a scar laid where clicked (sim/faceScars.js scarAdd), erase a scar too
 *   spotsOf(face, ctx)            → [{ k, x, y, r }] the pimples and warts (hand-placed first, then by seed)
 *   makeupUniforms(face, ctx, out) → Float32Array(MK_N × 4): the header (the spots' slots 0: operator/faceMakeup.js)
 *   mascaraOf(face), lashKey(face) the mascara (0..1) and its key for the rest head ('' none)
 *   lashThicken(H, s, c, segs, widen, lengthen) the lash cards wider and longer in place → H
 *   pickInRegions(R, regions)     → [x, y] a point in one of the regions by weight
 *   drawMakeup(R, sex, age, face, rules, freckled) an agent's make-up and marks by his random → face
 */
import MAKEUP from '../files/rules/makeup.json' with { type: 'json' };
import { SCAR_SLOTS, normalizeFaceScars, normalizeFaceMoles, scarAdd, scarNear } from './faceScars.js';
import { lipUniform } from './lipCracks.js';

export { MAKEUP };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const HEX = /^#?([0-9a-f]{6})$/i;
const hexOf = (v) => {
  const m = HEX.exec(String(v ?? ''));
  return m ? '#' + m[1].toLowerCase() : null;
};
/** '#rrggbb' → linear rgb. */
export const linOf = (hex) => {
  const v = parseInt(hexOf(hex).slice(1), 16);
  return [16, 8, 0].map((b) => Math.pow(((v >> b) & 255) / 255, 2.2));
};

export const MAKEUP_FIELDS = Object.fromEntries(Object.entries(MAKEUP.fields).map(([k, F]) => [k, { group: 'makeup', label: F.label, min: F.min, max: F.max }]));
export const MAKEUP_KEYS = Object.keys(MAKEUP_FIELDS);
export const MAKEUP_COLOURS = Object.fromEntries(Object.entries(MAKEUP.colours).map(([k, C]) => [k, C.label]));
export const MAKEUP_COLOUR_DEFAULTS = Object.fromEntries(Object.entries(MAKEUP.colours).map(([k, C]) => [k, C.def]));

const SP = MAKEUP.spots, PI = SP.pimples, WA = SP.warts;
/** The uniform's header (vec4s; FEAT-373: its last the lips', sim/lipCracks.js), the most spots (pimples and warts), all its vec4s. */
export const MK_LIP = 5;
export const MK_HEAD = MK_LIP + 1;
export const SPOT_MAX = PI.max + WA.max;
/** (FEAT-368: the face's scars after the spots, three vec4s a scar: sim/faceScars.js snapScars) */
export const MK_SCAR = MK_HEAD + SPOT_MAX;
export const MK_N = MK_SCAR + SCAR_SLOTS;
export const MARK_KINDS = { pimple: PI, wart: WA };

/** A string or number → 32 bits (FNV-1a). */
function hash(s) {
  let h = 2166136261;
  for (const ch of String(s ?? '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
/** mulberry32. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The hand-placed marks made whole: kind, x (|x| ≤ 0.09), y (-0.14 .. 0.1), s (its size, 0..1); at most each kind's max. → list or null. */
export function normalizeMarks(list) {
  if (!Array.isArray(list)) return null;
  const n = { pimple: 0, wart: 0 }, out = [];
  for (const m of list) {
    if (!m || !MARK_KINDS[m.k] || !Number.isFinite(m.x) || !Number.isFinite(m.y)) continue;
    if (n[m.k]++ >= MARK_KINDS[m.k].max) continue;
    // (FEAT-355: z, its depth, where it was clicked on the head: snapped to the skin nearest that place, not the front-most)
    out.push({ k: m.k, x: +clamp(m.x, -0.09, 0.09).toFixed(4), y: +clamp(m.y, -0.14, 0.1).toFixed(4), ...(Number.isFinite(m.z) ? { z: +clamp(m.z, -0.15, 0.16).toFixed(4) } : {}), s: +clamp(Number.isFinite(m.s) ? m.s : 0.5, 0, 1).toFixed(2) });
  }
  return out.length ? out : null;
}

/* ---------- FEAT-355 (WP-HEADEDIT): make-up and marks by a brush clicked on the head ---------- */

const BR = MAKEUP.brush;
/** The brush's tools: each make-up with a region, the two marks, a scar (FEAT-368 WP-SCARBRUSH), and erase. */
export const BRUSH_TOOLS = [...Object.keys(BR.regions), ...Object.keys(MARK_KINDS), 'scar', 'erase'];
/** Is head-local p ([x, y, z]) inside region g ({ c, r, mirror, pad })? */
export function inRegion(p, g) {
  if (!p || !g) return false;
  const pad = Number.isFinite(g.pad) ? g.pad : 0;
  const x = g.mirror ? Math.abs(p[0]) : p[0], y = p[1];
  const rx = g.r[0] * (1 + pad), ry = g.r[1] * (1 + pad);
  if (![x, y, rx, ry, g.c[0], g.c[1]].every(Number.isFinite) || rx <= 0 || ry <= 0) return false;
  return ((x - g.c[0]) / rx) ** 2 + ((y - g.c[1]) / ry) ** 2 <= 1;
}
/**
 * The brush clicked (or a dab painted) on his head at p (head-local m, his head at rest: [x, y, z]): a make-up inside its
 * region raised by step × strength (within its slider's range: the value the slider writes), a pimple or a wart put there
 * (face.marks, size o.size), a scar laid there (WP-SCARBRUSH: face.scars, its depth z kept; o.scar its { len, w, rot, age },
 * sim/faceScars.js scarAdd), erase the hand-placed mark nearest within erase taken away, else the scar whose line passes
 * nearest (faceScars.json brush.erase). o: { strength (0..1, 1), size, scar }.
 * → { face (a new face; the same where nothing changed), done (what it did, or null), why (when not) }.
 */
export function brushFace(face, tool, p, o = {}) {
  const f = { ...(face ?? {}) };
  if (!Array.isArray(p) || !p.slice(0, 3).every(Number.isFinite)) return { face, done: null, why: 'not on his head' };
  const s = clamp(Number.isFinite(o.strength) ? o.strength : 1, 0, 1);
  if (BR.regions[tool]) {
    if (!inRegion(p, BR.regions[tool])) return { face, done: null, why: `not where ${MAKEUP.fields[tool]?.label ?? tool} goes` };
    const F = MAKEUP.fields[tool];
    const v = +clamp((Number.isFinite(f[tool]) ? f[tool] : 0) + BR.step * s, F.min, F.max).toFixed(2);
    if (v === f[tool]) return { face, done: null, why: `${tool} at its most` };
    f[tool] = v;
    return { face: f, done: `${tool} ${v}` };
  }
  if (MARK_KINDS[tool]) {
    const list = normalizeMarks(f.marks) ?? [];
    if (list.filter((m) => m.k === tool).length >= MARK_KINDS[tool].max) return { face, done: null, why: `${tool}s: at most ${MARK_KINDS[tool].max}` };
    f.marks = normalizeMarks([...list, { k: tool, x: p[0], y: p[1], z: p[2], s: Number.isFinite(o.size) ? o.size : BR.size }]);
    return { face: f, done: `${tool} at ${p.map((v) => v.toFixed(3)).join(', ')}` };
  }
  if (tool === 'scar') return scarAdd(face, p, o.scar ?? {});
  if (tool === 'erase') {
    const list = normalizeMarks(f.marks) ?? [];
    let best = -1, bd = BR.erase;
    list.forEach((m, i) => {
      const d = Math.hypot(m.x - p[0], m.y - p[1], Number.isFinite(m.z) ? m.z - p[2] : 0);
      if (d <= bd) (bd = d), (best = i);
    });
    if (best < 0) {
      // (WP-SCARBRUSH: no mark there: the scar under the brush, if any)
      const sc = normalizeFaceScars(f.scars) ?? [], j = scarNear(sc, p);
      if (j < 0) return { face, done: null, why: 'no mark there' };
      const rest = sc.filter((_, i) => i !== j);
      if (rest.length) f.scars = rest;
      else delete f.scars;
      return { face: f, done: 'scar taken away' };
    }
    const left = list.filter((_, i) => i !== best);
    if (left.length) f.marks = left;
    else delete f.marks;
    return { face: f, done: `${list[best].k} taken away` };
  }
  return { face, done: null, why: `no tool "${tool}"` };
}
/** What normalizeFace keeps of the marks: the seed their places are drawn from (an integer) and the hand-placed ones. */
export function normalizeMakeup(f) {
  const o = {};
  if (Number.isInteger(f?.markSeed)) o.markSeed = f.markSeed;
  const m = normalizeMarks(f?.marks);
  if (m) o.marks = m;
  // (FEAT-368: the face's scars, sim/faceScars.js)
  const sc = normalizeFaceScars(f?.scars);
  if (sc) o.scars = sc;
  // (FEAT-291 WP-PERSON2: his moles, drawn in the scars' slots)
  const mo = normalizeFaceMoles(f?.moles);
  if (mo) o.moles = mo;
  return o;
}

/** A point in one of the regions ({ c, r, w, mirror }: a mirrored one on both sides, each its weight) by weight, uniform in its ellipse. → [x, y] or null. */
export function pickInRegions(R, regions) {
  const list = [];
  for (const g of Object.values(regions ?? {})) {
    if (!(g.w > 0)) continue;
    list.push({ ...g, s: 1 });
    if (g.mirror) list.push({ ...g, s: -1 });
  }
  const total = list.reduce((a, g) => a + g.w, 0);
  if (!(total > 0)) return null;
  let t = R() * total, g = list[list.length - 1];
  for (const q of list) if ((t -= q.w) <= 0) {
    g = q;
    break;
  }
  const r = Math.sqrt(R()), a = 2 * Math.PI * R();
  return [g.c[0] * g.s + g.r[0] * r * Math.cos(a), g.c[1] + g.r[1] * r * Math.sin(a)];
}

/** A spot's radius (m) at its size s (0..1), jittered by j (0..1). */
const radiusOf = (K, s, j) => (K.size[0] + (K.size[1] - K.size[0]) * clamp(s, 0, 1)) * (1 + (j * 2 - 1) * K.jitter);

/**
 * The pimples and warts on a face: the hand-placed (face.marks) first, then as many by seed as the sliders say (pimples, warts:
 * 0..1 of each kind's max, the hand-placed counted in), each in its kind's regions, its size by the kind's slider. The seed:
 * face.markSeed, else ctx.seed (his looks' seed or name). → [{ k, x, y, r }].
 */
export function spotsOf(face, ctx = {}) {
  const out = [];
  const hand = normalizeMarks(face?.marks) ?? [];
  for (const m of hand) out.push({ k: m.k, x: m.x, y: m.y, ...(Number.isFinite(m.z) ? { z: m.z } : {}), r: +radiusOf(MARK_KINDS[m.k], m.s, 0.5).toFixed(5) });
  for (const [k, K, field, sizeK] of [['pimple', PI, 'pimples', 'pimpleSize'], ['wart', WA, 'warts', 'wartSize']]) {
    const want = Math.round(clamp(Number.isFinite(face?.[field]) ? face[field] : 0, 0, 1) * K.max);
    const have = hand.filter((m) => m.k === k).length;
    if (want <= have) continue;
    const R = rng(hash(face?.markSeed ?? ctx?.seed ?? 'marks') ^ hash(k));
    const s = Number.isFinite(face?.[sizeK]) ? face[sizeK] : 0.5;
    for (let i = have; i < want; i++) {
      const p = pickInRegions(R, K.regions);
      if (!p) break;
      out.push({ k, x: +p[0].toFixed(4), y: +p[1].toFixed(4), r: +radiusOf(K, s, R()).toFixed(5) });
    }
  }
  return out;
}

const val = (f, k) => {
  const F = MAKEUP_FIELDS[k], v = f?.[k];
  return Number.isFinite(v) ? clamp(v, F.min, F.max) : 0;
};
const colourOf = (f, k) => linOf(hexOf(f?.[k]) ?? MAKEUP_COLOUR_DEFAULTS[k]);

/**
 * The uniform's header (operator/faceMakeup.js reads it by these slots; the spots' slots, MK_HEAD.., left 0 for the figure to
 * fill once they are on his head):
 *  0 mascara, lidSmudge, blush, eyeshadow · 1 blush rgb (linear), lipstick · 2 eyeshadow rgb, lipGloss
 *  3 lipstick rgb, freckles (over his looks') · 4 freckleDensity, freckleSize, the freckles' seed (0..1), wartTint
 *  5 (FEAT-373) the lips' lines, chapped, moist, 0 (sim/lipCracks.js lipUniform: his face's alone here; operator/faceMakeup.js
 *  applyLips lays his weather's exposure over it)
 */
export function makeupUniforms(f, ctx = {}, out = new Float32Array(MK_N * 4)) {
  out.fill(0);
  const put = (slot, a, b, c, d) => out.set([a, b, c, d], slot * 4);
  put(0, val(f, 'mascara'), val(f, 'lidSmudge'), val(f, 'blush'), val(f, 'eyeshadow'));
  put(1, ...colourOf(f, 'blushColor'), val(f, 'lipstick'));
  put(2, ...colourOf(f, 'shadowColor'), val(f, 'lipGloss'));
  put(3, ...colourOf(f, 'lipstickColor'), val(f, 'freckles'));
  put(4, val(f, 'freckleDensity'), val(f, 'freckleSize'), (hash(f?.markSeed ?? ctx?.seed ?? 'marks') % 1000) / 1000, val(f, 'wartTint'));
  lipUniform(f, null, out, MK_LIP);
  return out;
}

/** The mascara (0..1). */
export const mascaraOf = (f) => val(f, 'mascara');
/** The mascara's part of the rest head's key ('' none). */
export const lashKey = (f) => {
  const m = mascaraOf(f);
  return m > 0 ? 'ma' + m.toFixed(2) : '';
};

/**
 * The lash cards (H: head-local xyz; vertices s..s+c-1, each lash segs+1 pairs across it, its root first: operator/ictHead.js
 * ictLashes) wider (each pair's half-width × (1 + widen)) and longer (each pair's middle from the root's × (1 + lengthen)),
 * in place. → H.
 */
export function lashThicken(H, s, c, segs, widen, lengthen) {
  if (!widen && !lengthen) return H;
  const per = 2 * (segs + 1), n = Math.floor(c / per);
  for (let l = 0; l < n; l++) {
    const b = s + l * per;
    const r = [0, 1, 2].map((k) => (H[b * 3 + k] + H[(b + 1) * 3 + k]) / 2);
    for (let j = 0; j <= segs; j++) {
      const i0 = (b + 2 * j) * 3, i1 = i0 + 3;
      for (let k = 0; k < 3; k++) {
        const m = (H[i0 + k] + H[i1 + k]) / 2, a = (H[i1 + k] - H[i0 + k]) / 2;
        const m2 = r[k] + (m - r[k]) * (1 + lengthen);
        H[i0 + k] = m2 - a * (1 + widen);
        H[i1 + k] = m2 + a * (1 + widen);
      }
    }
  }
  return H;
}

/**
 * An agent's make-up and marks (personLooks.json makeup: each by its chance for his sex, its amount within range; the colours by
 * weight; pimples more often young (chance × (1 - fall × age)), warts more often old (chance + rise × age); the freckles'
 * density and size where he has freckles), drawn by R (a stream of its own) into face. → face.
 */
export function drawMakeup(R, sex, age, face, rules, freckled = false) {
  if (!rules) return face;
  const within = ([a, b]) => +(a + (b - a) * R()).toFixed(2);
  const pickHex = (table) => {
    const E = Object.entries(table ?? {}).filter(([, w]) => w > 0);
    let t = R() * E.reduce((a, [, w]) => a + w, 0);
    for (const [k, w] of E) if ((t -= w) <= 0) return k;
    return E.at(-1)?.[0] ?? null;
  };
  for (const [k, D] of Object.entries(rules[sex] ?? {})) {
    const on = R() < D.chance, v = within(D.range);
    if (on && MAKEUP_FIELDS[k]) face[k] = v;
  }
  for (const [k, table] of Object.entries(rules.colours ?? {})) {
    const h = pickHex(table);
    if (h && MAKEUP_COLOURS[k] && (k !== 'lipstickColor' || face.lipstick) && (k !== 'blushColor' || face.blush) && (k !== 'shadowColor' || face.eyeshadow)) face[k] = h;
  }
  const a = clamp(Number.isFinite(age) ? age : 0.5, 0, 1);
  const P = rules.pimples;
  if (P && R() < P.chance * (1 - P.fall * a)) (face.pimples = within(P.amount)), (face.pimpleSize = within(P.size));
  const W = rules.warts;
  if (W && R() < W.chance + W.rise * a) (face.warts = within(W.amount)), (face.wartSize = within(W.size)), (face.wartTint = within(W.tint));
  const F = rules.freckles;
  const fd = within(F?.density ?? [0, 0]), fs = within(F?.size ?? [0, 0]);
  if (F && freckled) {
    if (Math.abs(fd) > 0.02) face.freckleDensity = fd;
    if (Math.abs(fs) > 0.02) face.freckleSize = fs;
  }
  return face;
}
