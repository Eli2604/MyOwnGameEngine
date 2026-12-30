import RULES from '../files/rules/hairGuideEdit.json' with { type: 'json' };
const hexRe = /^#?([0-9a-f]{6})$/i;
function hexRGB(h) { const m = hexRe.exec(String(h ?? '')); if (!m) return null; const v = parseInt(m[1], 16); return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; }
function rgbHex(c) { return '#' + c.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join(''); }

/**
 * Hair strands edited by hand (FEAT-374, WP-HAIRSTRAND): a groom's guide strands (the locks' guides that operator/hairStrands.js
 * strandArrays grows for the styles that hang as strands; the strands and the clump cards of operator/hairCards.js are
 * drawn round them) moved point by point, lengthened, made thicker or thinner and given another cross-section. Kept with
 * the groom, `groom.guides` (sim/groom.js normalizeGroom): a list of edits, each found again by its guide's root (head-local
 * m), so an edit stays with the place on the scalp it was made at when the guides are grown again.
 *
 * An edit: { at: [x, y, z] (its guide's root, head-local m), k (× the guide's length, 1 when absent), w (× its cards' width),
 * x (its cross-section: 'flat' when absent, 'round', 'ribbon'), off: [[dx, dy, dz], …] (each point of the guide moved,
 * head-local m, from the root (kept 0) to the tip; the points past the list's end not moved) }. Its numbers:
 * src/files/rules/hairGuideEdit.json. Pure (no three.js).
 *
 *   normalizeGuideEdits(list)               → the edits cleaned (numbers in range, rounded, the empty ones dropped) or null
 *   guideEditsKey(list)                     → a short key of the edits (the drawn meshes' cache)
 *   matchGuideEdits(guides, edits)          → Map(guide index → edit index): each edit's guide, the nearest root within match
 *   applyGuideEdits(guides, edits, collide) → how many guides were edited; each edited guide's pts, len, wK and section set
 *                                             (its pts and len before the edit kept as raw and rawLen, its lengthened pts as base)
 *   lengthened(pts, k)                      → the polyline with each step × k (the root kept)
 *   guideSection(name)                      → the cross-section's numbers (flat when unknown)
 *   sectionTurn(S, order, tt)               → the angle (rad) a card of the lock is turned about its line at tt (0 root .. 1 tip)
 *   editAt(edits, guide)                    → the index of the guide's edit in edits (-1: none)
 *   withGuideEdit(edits, guide, fn)         → a new list: the guide's edit (a new one if it had none) changed by fn(edit)
 *   dragGuide(edit, guide, j, d, wgt)       → the edit with point j moved by d (head-local), the tail with it, the points
 *                                             before it by their share; × wgt (a clump's falloff)
 *   pullGuide(edit, guide, d, wgt)          → the edit lengthened by how far d pulls the tip out along its line
 *   clumpOf(guides, i, radius)              → [[guide index, weight], …] the guides whose roots are within radius of i's
 *   mirrorOf(guides, i)                     → (WP-HAIRSTRAND2) the guide across the head's middle from i (-1: none, or i on it)
 *   mirrorClump(guides, clump)              → the clump's partners not in it: [[index, weight], …] (an edit made on them mirrored)
 *   mirrorDir(d)                            → a head-local step mirrored across the head's middle (x negated)
 *
 * WP-BEARDGROOM (FEAT-374, the user's answers 653-654): the hair painted on the face (the beard and its painted zones, the
 * brows) has guides too (operator/hairCards.js faceGuideArrays, a guide's `face` its zone); their edits are kept in the same
 * list, each tagged z ('beard' | 'brows', hairGuideEdit.json face.zones), k in face.len (past the painted 8 cm cap). An edit
 * is matched, clumped and mirrored only among the guides of its own zone (the scalp's: no z), so a sideburn's edit never
 * lands on the temple's hair:
 *   guideZone(guide | edit)                 → its zone (null: the scalp's)
 *   scalpEdits(list), faceEdits(list, zone) → the scalp's edits (no z), a face zone's
 *   faceEditField(edits, h, reach)          → what a face zone's edits do at a head-local root h: { wgt, k, w, off } or null
 * A guide may carry its own collide (L.collide, its zone's) and its own way of growing longer (L.grow(k) → its points as
 * long × k: a beard that hangs past face.long.from), both used by applyGuideEdits in place of the set's.
 */
export const GUIDE_EDIT = RULES;
export const GUIDE_SECTIONS = Object.keys(RULES.sections);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fin = (v) => Number.isFinite(v);
const round = (v, d = RULES.digits) => {
  const r = Math.round(v * 10 ** d) / 10 ** d;
  return r === 0 ? 0 : r;
};
const vec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(fin);
const FACE = RULES.face;
/** (WP-BEARDGROOM) A guide's or an edit's zone: a face zone ('beard', 'brows') or null (the scalp's). */
export const guideZone = (o) => (o?.face ?? o?.z ?? null) || null;

/** One edit cleaned, or null (nothing left to do). */
function cleanEdit(e) {
  if (!e || typeof e !== 'object' || !vec3(e.at)) return null;
  const o = { at: e.at.map((x) => round(x)) };
  // (WP-BEARDGROOM: a face zone's edit tagged with it, lengthened in its own range: past the painted 8 cm cap)
  const z = typeof e.z === 'string' && FACE?.zones?.includes(e.z) ? e.z : null;
  if (z) o.z = z;
  const KL = z ? FACE.len : RULES.len;
  if (fin(e.k) && Math.abs(e.k - 1) > 1e-3) o.k = round(clamp(e.k, KL[0], KL[1]), 3);
  if (fin(e.w) && Math.abs(e.w - 1) > 1e-3) o.w = round(clamp(e.w, RULES.width[0], RULES.width[1]), 3);
  if (typeof e.x === 'string' && e.x !== 'flat' && RULES.sections[e.x]) o.x = e.x;
  const col = typeof e.c === 'string' ? e.c : (typeof e.colour === 'string' ? e.colour : null);
  if (col) { const rgb = hexRGB(col); if (rgb) o.c = rgbHex(rgb); }
  if (Array.isArray(e.off)) {
    const M = RULES.offMax;
    const off = e.off.map((p, i) => (i === 0 || !vec3(p) ? [0, 0, 0] : p.map((x) => round(clamp(x, -M, M)))));
    while (off.length && off.at(-1).every((x) => x === 0)) off.pop();
    if (off.length) o.off = off;
  }
  return o.k || o.w || o.x || o.off || o.c ? o : null;
}
/** The edits cleaned: numbers in range and rounded, the empty ones dropped; two at one root: the later kept. null: none. */
export function normalizeGuideEdits(list) {
  if (!Array.isArray(list)) return null;
  const out = [], seen = new Map();
  for (const e of list) {
    const o = cleanEdit(e);
    if (!o) continue;
    const k = o.at.join(',') + (o.z ? '|' + o.z : '');
    if (seen.has(k)) out[seen.get(k)] = o;
    else (seen.set(k, out.length), out.push(o));
  }
  return out.length ? out : null;
}
/** A short key of the edits (FNV-1a of their JSON and its length). */
export function guideEditsKey(list) {
  if (!list?.length) return '';
  const s = JSON.stringify(list);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + s.length;
}
const rootOf = (L) => L.r?.h ?? L.pts[0];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/**
 * Each edit's guide: the nearest pairs first (an edit and a guide whose roots are within match), each edit and each guide
 * taken once; the same guides grown again find their own edits exactly, guides grown on another head the nearest.
 * → Map(guide index → edit index).
 */
export function matchGuideEdits(guides, edits, match = RULES.match) {
  const pairs = [];
  (edits ?? []).forEach((e, ei) => {
    const z = guideZone(e);
    for (let i = 0; i < guides.length; i++) {
      // (WP-BEARDGROOM: an edit finds its guide among its own zone's alone)
      if (guideZone(guides[i]) !== z) continue;
      const d = dist(rootOf(guides[i]), e.at);
      if (d <= match) pairs.push([d, i, ei]);
    }
  });
  pairs.sort((a, b) => a[0] - b[0]);
  const out = new Map(), used = new Set();
  for (const [, gi, ei] of pairs) if (!out.has(gi) && !used.has(ei)) (out.set(gi, ei), used.add(ei));
  return out;
}
/** The polyline with each of its steps × k (the root kept): a guide as much longer, its shape kept. */
export function lengthened(pts, k) {
  const out = [pts[0].slice()];
  for (let s = 1; s < pts.length; s++) out.push([0, 1, 2].map((m) => out[s - 1][m] + (pts[s][m] - pts[s - 1][m]) * k));
  return out;
}
/**
 * The edits on the guides (strandArrays' guides, head-local): each edited guide lengthened (× k), its points moved (off),
 * kept off the head and body by collide(h, pad, side) (its own: strandArrays'), its width (wK) and cross-section (section)
 * set. Its points before the edit kept (raw) and lengthened (base: what off is added to). → how many were edited.
 */
export function applyGuideEdits(guides, edits, collide = null) {
  if (!guides?.length || !edits?.length) return 0;
  const M = matchGuideEdits(guides, edits);
  for (const [gi, ei] of M) {
    const L = guides[gi], e = edits[ei], k = e.k ?? 1;
    L.raw = L.pts;
    // (WP-BEARDGROOM: a guide that grows longer its own way, a beard hanging past face.long.from, and keeps off its own colliders)
    L.base = k === 1 ? L.pts.map((p) => p.slice()) : L.grow ? L.grow(k) : lengthened(L.pts, k);
    const side = (L.r?.h?.[0] ?? 0) >= 0 ? 1 : -1, co = L.collide ?? collide;
    L.pts = L.base.map((p, s) => {
      const o = e.off?.[s];
      const q = o ? [p[0] + o[0], p[1] + o[1], p[2] + o[2]] : p.slice();
      return s > 0 && (o || k !== 1) && co ? co(q, L.pad ?? 0.002, side) : q;
    });
    L.rawLen = L.len ?? 0;
    L.len = L.rawLen * k;
    if (e.w) L.wK = e.w;
    if (e.x) L.section = e.x;
    if (e.c) { const rgb = hexRGB(e.c); if (rgb) { L.root = rgb.slice(); L.tip = rgb.slice(); } }
    L.edit = ei;
  }
  return M.size;
}
/** A cross-section's numbers (flat when unknown). */
export const guideSection = (name) => RULES.sections[name] ?? RULES.sections.flat;
/** The angle (rad) a card of the lock (order: its place in the lock, 0 the guide's own) is turned about its line at tt. */
export function sectionTurn(S, order, tt) {
  if (!S) return 0;
  return (S.alternate ? (order % 2) * S.turn : S.turn) + S.twist * tt * 2 * Math.PI;
}
/**
 * The index of the guide's edit in edits, -1 none: the one matched to it (L.edit, as applyGuideEdits found it), else one at
 * its very root (within a millimetre: an edit just made for it), never a neighbour's.
 */
export function editAt(edits, L) {
  const z = guideZone(L);
  if (L.edit != null && edits?.[L.edit] && guideZone(edits[L.edit]) === z && dist(edits[L.edit].at, rootOf(L)) <= RULES.match) return L.edit;
  let best = -1, d = 0.001;
  (edits ?? []).forEach((e, i) => {
    if (guideZone(e) !== z) return;
    const di = dist(e.at, rootOf(L));
    if (di <= d) (d = di), (best = i);
  });
  return best;
}
/** A new list of edits: the guide's (a new one at its root if it had none) changed by fn(edit) → the edit; cleaned. */
export function withGuideEdit(edits, L, fn) {
  const list = (edits ?? []).map((e) => ({ ...e, off: e.off?.map((p) => p.slice()) }));
  const i = editAt(list, L);
  const z = guideZone(L);
  const e = i >= 0 ? list[i] : z ? { at: rootOf(L).map((x) => round(x)), z } : { at: rootOf(L).map((x) => round(x)) };
  const o = fn(e) ?? e;
  if (i >= 0) list[i] = o;
  else list.push(o);
  return normalizeGuideEdits(list) ?? [];
}
/**
 * The edit with the guide's point j (1 .. its last; the root stays) moved by d (head-local m) × wgt: the points after it
 * moved as much (drag.tail), the ones between the root and it by their share of the way (^ drag.head).
 */
export function dragGuide(e, L, j, d, wgt = 1) {
  const n = L.pts.length;
  j = clamp(Math.round(j), 1, n - 1);
  const off = Array.from({ length: n }, (_, s) => (e.off?.[s] ?? [0, 0, 0]).slice());
  const D = RULES.drag;
  for (let s = 1; s < n; s++) {
    const f = (s <= j ? (s / j) ** D.head : D.tail) * wgt;
    for (let m = 0; m < 3; m++) off[s][m] += d[m] * f;
  }
  return { ...e, off };
}
/** The edit lengthened by how far d (head-local m) pulls the tip out along its last step (in: shorter), × wgt. */
export function pullGuide(e, L, d, wgt = 1) {
  const P = L.pts, a = P.at(-2), b = P.at(-1);
  const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], tl = Math.hypot(...t) || 1;
  const along = (d[0] * t[0] + d[1] * t[1] + d[2] * t[2]) / tl;
  const len = L.len || 1e-3, k0 = e.k ?? 1;
  // (WP-BEARDGROOM: a face zone's guide in its own range, past the painted cap)
  const KL = guideZone(L) ? FACE.len : RULES.len;
  return { ...e, k: clamp(k0 * (1 + (along * wgt) / len), KL[0], KL[1]) };
}
/** The guides whose roots are within radius of guide i's: [[index, weight]] (i first, 1; edgeW at the edge). */
export function clumpOf(guides, i, radius) {
  const out = [[i, 1]];
  if (!(radius > 0)) return out;
  const r0 = rootOf(guides[i]), eW = RULES.clump.edgeW, z = guideZone(guides[i]);
  guides.forEach((L, k) => {
    // (WP-BEARDGROOM: a clump of its own zone's guides alone)
    if (k === i || guideZone(L) !== z) return;
    const d = dist(rootOf(L), r0);
    if (d <= radius) out.push([k, 1 - (1 - eW) * (d / radius) ** 2]);
  });
  return out;
}
/* ---------- mirrored edits (WP-HAIRSTRAND2) ---------- */
/**
 * The guide across the head's middle from guide i: the one whose root is nearest i's mirrored (head-local x negated: the
 * head's own frame, symmetric about x = 0) within mirror.match; -1 where none, or i's root within mirror.centre of the middle
 * (a guide on the parting is its own partner).
 */
export function mirrorOf(guides, i, M = RULES.mirror) {
  const r = rootOf(guides[i]);
  if (Math.abs(r[0]) < M.centre) return -1;
  const m = [-r[0], r[1], r[2]], z = guideZone(guides[i]);
  let best = -1, bd = M.match;
  guides.forEach((L, k) => {
    if (k === i || guideZone(L) !== z) return;
    const d = dist(rootOf(L), m);
    if (d <= bd) (bd = d), (best = k);
  });
  return best;
}
/** A clump's partners across the head (mirrorOf), those not in the clump itself: [[index, weight]] (each once, its largest weight). */
export function mirrorClump(guides, clump, M = RULES.mirror) {
  const own = new Set(clump.map(([k]) => k)), out = new Map();
  for (const [k, w] of clump) {
    const m = mirrorOf(guides, k, M);
    if (m < 0 || own.has(m)) continue;
    out.set(m, Math.max(out.get(m) ?? 0, w));
  }
  return [...out];
}
/** A head-local step mirrored across the head's middle. */
export const mirrorDir = (d) => [-d[0], d[1], d[2]];

/* ---------- the face's hair (WP-BEARDGROOM) ---------- */
/** The scalp's edits (those with no zone), null when none. */
export function scalpEdits(list) {
  const o = (list ?? []).filter((e) => !guideZone(e));
  return o.length ? o : null;
}
/** A face zone's edits ('beard', 'brows'), null when none. */
export function faceEdits(list, zone) {
  const o = (list ?? []).filter((e) => guideZone(e) === zone);
  return o.length ? o : null;
}
/**
 * What a face zone's edits (faceEdits) do at a head-local root h: those within reach (face.reach), each weighed 1 at its root
 * to 0 at the reach (a smooth bump) → { wgt (their weight, 1 at most), k (× length), w (× width), off (the tips' moves,
 * head-local m) } or null (none near). The beard's and the brows' cards read it (operator/hairCards.js).
 */
export function faceEditField(edits, h, reach = FACE.reach) {
  if (!edits?.length) return null;
  let tw = 0, k = 0, w = 0, ox = 0, oy = 0, oz = 0;
  for (const e of edits) {
    const d = Math.hypot(e.at[0] - h[0], e.at[1] - h[1], e.at[2] - h[2]);
    if (d >= reach) continue;
    const q = 1 - (d / reach) ** 2, wi = q * q;
    tw += wi;
    k += wi * (e.k ?? 1);
    w += wi * (e.w ?? 1);
    const tip = e.off?.at(-1);
    if (tip) (ox += wi * tip[0]), (oy += wi * tip[1]), (oz += wi * tip[2]);
  }
  if (tw < 1e-4) return null;
  return { wgt: Math.min(1, tw), k: k / tw, w: w / tw, off: [ox / tw, oy / tw, oz / tw] };
}
