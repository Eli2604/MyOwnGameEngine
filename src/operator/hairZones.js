import { zoneMask, zoneGrow, zoneFields, HAIR_MASK, hasZoneMask } from '../sim/hairMask.js';
import { groomAt } from '../sim/groom.js';
import CARD_RULES from '../files/rules/hairCards.json' with { type: 'json' };
import RULES from '../files/rules/hairZones.json' with { type: 'json' };

/**
 * The face's hair grown where its zones are painted (FEAT-418, WP-HAIRZONE2A: stage 2a of docs/plans/history/hair-growth-brushes.md).
 * Pure (no three.js). The generators ask a groom (sim/groom.js resolveGroom: its `zones`) for the zones of one base that
 * have something painted, and grow each where its mask says:
 *
 *   paintedZones(G, base)   → { builtIn: { name, M (null: not painted), look (its own thickness and root darkness, WP-FURBRUSH;
 *                             null: none) } | null, own: [{ name, M, R, look }] } or null (nothing painted: the
 *                             generators then run exactly as before, byte for byte). builtIn: the base's own zone (beard,
 *                             brows; scalp for stage 2b) with a mask, its delta over the formula; own: the user's zones of
 *                             that base with a mask (a goatee, sideburns…), R their fields as a groom region (groomAt reads
 *                             it: len, dens, clump, curl, lie, root, tip; sim/hairMask.js zoneFields), look { thick, rootDark }.
 *   builtInGrow(Z, def)     → the base's formula with its painted delta over it (def itself when its zone has no mask)
 *   ownGrow(z, h)           → a user's zone's grow at a head-local point (its mask alone: no default)
 *   rootShade(rgb, rd)      → a root colour with a zone's own rootDark baked in (none: the colour itself)
 *   zoneRegion(G, name)     → a user's face zone by name (the sculpted head's shells read their region so)
 *   ownZoneNames(G, base)   → the user's painted zones of a base (the ICT head grows them itself: hairGroom.js ictShellDrop)
 *
 * The scalp (stage 2b, WP-HAIRZONE2B) is the same hook, through the src its generators share:
 *
 *   scalpZoneSrc(src, G)    → src itself (nothing painted on the scalp: every generator as before, byte for byte), or a copy
 *                             whose tri(a, b, c) and mask(i) are the scalp's grow and whose zones (ScalpZones) say which
 *                             system grows where (hairStrands.js strandArrays, hairCards.js scalpCapArrays and
 *                             clumpCardArrays, hairBuild.js shortGuideArrays wrap their src so)
 *   scalpShare(src, G, th, minLen) → the counts' share: the painted scalp's area against the unpainted one's (1 unpainted)
 *   rootChecked(pass)       → whether a card of this pass (hairCards.json levels' perGuide) has its own root looked up
 */
export const HAIR_ZONE_RULES = RULES;
const CACHE = new WeakMap();

/** A zone's look the cards bake in: its thickness (× the cards' width) and its own root darkening (null: the shader's alone). */
const lookOf = (z) => ({ thick: Number.isFinite(z.thick) && z.thick > 0 ? z.thick : 1, rootDark: Number.isFinite(z.rootDark) ? z.rootDark : null });
/** (WP-FURBRUSH, the user's 693, 698) A built-in zone's own look (thickness, root darkness), or null when it sets neither. */
const builtInLookOf = (z) => (z && (Number.isFinite(z.thick) || Number.isFinite(z.rootDark)) ? lookOf(z) : null);

export function paintedZones(G, base) {
  const Z = G?.zones;
  if (!Z || typeof Z !== 'object') return null;
  let C = CACHE.get(G);
  if (!C) CACHE.set(G, (C = {}));
  if (base in C) return C[base];
  let builtIn = null;
  const own = [];
  for (const [name, z] of Object.entries(Z)) {
    const b = HAIR_MASK.builtIn[name] ?? z?.base;
    if (b !== base) continue;
    // (WP-FURBRUSH, the user's 693, 698: the base's own zone with a look of its own counts too, painted or not: its mask null)
    const look = name === base ? builtInLookOf(z) : null;
    // (WP-CROWDHAIR: a preset's reference counts as painted: hasZoneMask, zoneMask its shared view)
    if (!hasZoneMask(z) && !look) continue;
    const M = hasZoneMask(z) ? zoneMask(z) : null;
    if ((!M || M.empty) && !look) continue;
    if (HAIR_MASK.builtIn[name]) {
      if (name === base) builtIn = { name, M: M && !M.empty ? M : null, look };
      continue;
    }
    const R = zoneFields(name, z, G.regions ?? {});
    if (!(R.len > 0) || !(R.dens > 0)) continue;
    own.push({ name, M, R, look: lookOf(z) });
  }
  return (C[base] = builtIn || own.length ? { builtIn, own } : null);
}
/** The base's formula with its painted delta over it (sim/hairMask.js zoneGrow): def itself when its own zone has no mask. */
export function builtInGrow(Z, def) {
  const M = Z?.builtIn?.M;
  return M ? (h, ...rest) => zoneGrow(M, h, def(h, ...rest), 'head') : def;
}
/** A user's zone's grow at a head-local point: its mask alone (no default; the lips, eyelids and nostrils never grow). */
export const ownGrow = (z, h) => zoneGrow(z.M, h, 0, 'head');
/** A root colour (sRGB 0..1) with a zone's own rootDark baked in against the cards' shader's (hairCards.json shade.rootDark). */
export function rootShade(rgb, rootDark) {
  if (rootDark == null || !rgb) return rgb;
  const k = ((1 - Math.min(0.99, rootDark)) / (1 - CARD_RULES.shade.rootDark)) ** (1 / RULES.rootGamma);
  return rgb.map((x) => Math.min(1, x * k));
}
/** A user's zone by name (beard, brows or scalp base: FEAT-418 stage 2b), or null. */
export function zoneRegion(G, name) {
  for (const b of ['beard', 'brows', 'scalp']) {
    const z = paintedZones(G, b)?.own.find((o) => o.name === name);
    if (z) return z;
  }
  return null;
}
/** The user's painted zones of a base, by name. */
export const ownZoneNames = (G, base) => paintedZones(G, base)?.own.map((z) => z.name) ?? [];
/**
 * Which of a base's systems grows most at a head-local point: [grow, R, look] (look null: the built-in's) among the built-in
 * (def: its formula, its region R0 when it grows: len and dens over 0) and the user's zones; null when none.
 */
export function strongestAt(Z, h, def, R0) {
  let best = null;
  if (R0) {
    const g = Z?.builtIn?.M ? zoneGrow(Z.builtIn.M, h, def(h), 'head') : def(h);
    best = [g, R0, Z?.builtIn?.look ?? null];
  }
  for (const z of Z?.own ?? []) {
    const g = ownGrow(z, h);
    if (!best || g > best[0]) best = [g, z.R, z.look];
  }
  return best;
}

/* ---------- the scalp (FEAT-418 stage 2b, WP-HAIRZONE2B) ---------- */
const SR = RULES.scalp;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/**
 * The scalp's painted zones over a src the scalp's generators read ({ P, N, I, H (head-local, needed), tri(a, b, c), mask(i),
 * skin?(i) (a vertex hair may grow on: the ICT head's skin, the sculpted head's skin and scalp; else every one), skull, caps,
 * bones }). Nothing painted on the scalp (no mask, an empty one), or no system grows (no scalp hair and no zone of his own):
 * src itself. Else a copy with
 *   tri(a, b, c)   the most any system grows over the triangle (each the least of its three vertices', as the hairline was)
 *   mask(i)        the most any system grows at the vertex (the cap's opacity at its edge)
 *   zones          { sys: [{ name, R (its fields: a groom region), look ({ thick, rootDark } or null: the built-in's) }] (the
 *                  built-in scalp first, when it grows), best(a, b, c) → [grow, system] (a zone of his own wins a tie: painted over
 *                  the scalp, it is his there), vSys(i), def(i) (src's own mask: the
 *                  built-in's formula), tri0 (src's own tri), at(h, def0, s) (system s's grow at a head-local point, def0 the
 *                  built-in's formula there: a card's own root), least (hairZones.json scalp.rootLeast) }
 * The built-in's grow is its formula (src's mask) with its painted delta (sim/hairMask.js zoneGrow); a user's zone's its mask
 * alone. Cached on the src for the groom (the clump cards and the cap read the same).
 */
const WRAP = new WeakMap();
export function scalpZoneSrc(src, G) {
  if (!src || src.zones) return src;
  const Z = paintedZones(G, 'scalp');
  if (!Z) return src;
  let byG = WRAP.get(src);
  if (!byG) WRAP.set(src, (byG = new WeakMap()));
  if (byG.has(G)) return byG.get(G);
  const R0 = G.regions?.scalp, sys = [];
  if (R0 && R0.len > 0 && R0.dens > 0) sys.push({ name: 'scalp', R: R0, look: Z.builtIn?.look ?? null, z: null });
  for (const z of Z.own) sys.push({ name: z.name, R: z.R, look: z.look, z });
  if (!sys.length) {
    byG.set(G, src);
    return src;
  }
  const H = src.H, n = src.P.length / 3, S = sys.length, M = Z.builtIn?.M ?? null;
  const skin = src.skin ?? (() => true);
  const def = (i) => (skin(i) && src.mask ? src.mask(i) : 0);
  const gv = new Float32Array(n * S).fill(-1);
  const g = (i, s) => {
    const k = i * S + s;
    if (gv[k] >= 0) return gv[k];
    let v = 0;
    if (skin(i)) {
      const h = [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]], Y = sys[s];
      v = Y.z ? ownGrow(Y.z, h) : M ? zoneGrow(M, h, def(i), 'head') : def(i);
    }
    return (gv[k] = v);
  };
  // (a zone of his own painted over the scalp takes it where it grows as much: the built-in's 1 is not beaten, only matched)
  const over = (s, v, m) => v > m || (sys[s].z && v > 0 && v >= m);
  const best = (a, b, c) => {
    let m = 0, w = 0;
    for (let s = 0; s < S; s++) {
      const v = Math.min(g(a, s), g(b, s), g(c, s));
      if (over(s, v, m)) (m = v), (w = s);
    }
    return [m, w];
  };
  const vSys = (i) => {
    let m = 0, w = 0;
    for (let s = 0; s < S; s++) if (over(s, g(i, s), m)) (m = g(i, s)), (w = s);
    return w;
  };
  const at = (h, def0, s) => (sys[s].z ? ownGrow(sys[s].z, h) : M ? zoneGrow(M, h, def0, 'head') : def0);
  const out = {
    ...src,
    tri: (a, b, c) => best(a, b, c)[0],
    mask: (i) => g(i, vSys(i)),
    zones: { sys, best, vSys, def, tri0: src.tri, at, least: SR.rootLeast, shares: new Map() },
  };
  byG.set(G, out);
  return out;
}
/**
 * The counts' share on a painted scalp (zones from scalpZoneSrc; 1 without): the scalp's triangles over th (each its area ×
 * grow × the groom's density where its length is at least minLen) against the unpainted scalp's (its formula, the built-in's
 * fields; a head with no scalp hair of its own: its hairline's area), held within hairZones.json scalp.share.
 */
export function scalpShare(src, G, th, minLen) {
  const Z = src?.zones;
  if (!Z) return 1;
  const key = th + '|' + minLen;
  if (Z.shares.has(key)) return Z.shares.get(key);
  const { P, I } = src, R0 = G?.regions?.scalp, grows0 = !!R0 && R0.len >= minLen && R0.dens > 0, f = {};
  let now = 0, was = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const m0 = Z.tri0(a, b, c), [m, s] = Z.best(a, b, c);
    if (!(m0 > th) && !(m > th)) continue;
    const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
    const area = Math.hypot(...cross(e1, e2)) / 2, p = [0, 1, 2].map((k) => (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3);
    if (m0 > th) {
      if (!grows0) was += area * m0;
      else if ((groomAt(G, R0, p, f), f.len >= minLen && f.dens >= 0.05)) was += area * m0 * f.dens;
    }
    if (m > th && (groomAt(G, Z.sys[s].R, p, f), f.len >= minLen && f.dens >= 0.05)) now += area * m * f.dens;
  }
  const k = was > 0 ? Math.min(SR.share[1], Math.max(SR.share[0], now / was)) : 1;
  Z.shares.set(key, k);
  return k;
}
/** The lowest level of the cards (hairCards.json levels) that draws pass c of a guide's cards (perGuide over c). */
const passLevel = (c) => Math.min(...Object.entries(CARD_RULES.levels).filter(([, L]) => L.perGuide > c).map(([l]) => Number(l)));
/** Whether a card of pass c (drawn only from its level on) has its own root looked up in the scalp's mask (hairZones.json scalp.rootLevel). */
export const rootChecked = (c) => passLevel(c) >= SR.rootLevel;
/** A triangle's barycentric mix of a per-vertex value. */
export const baryOf = (fn, a, b, c, w, u, v) => fn(a) * w + fn(b) * u + fn(c) * v;
