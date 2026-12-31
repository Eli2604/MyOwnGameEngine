import { groomAt } from '../sim/groom.js';
import { lcg } from '../sim/rng.js';
import { fromHead, fromHeadDir, toHeadDir, shortGuideArrays, SHELL_MAX, tipAtLength } from './hairBuild.js';
import { strandStyle, skullField, HAIR_RULES } from './hairStrands.js';
import { edgeNoise, hairlineDist } from './hairline.js';
import { scalpZoneSrc, rootShade } from './hairZones.js';
import { CARD_RULES, cardWriter, shortTris } from './hairCards.js';

/**
 * The close rung's scalp hair as strands grown from the groom's guides (WP-HAIRSTRANDS, round 386; FEAT-463 stage 1 with
 * FEAT-289). Pure (no three.js): operator/hairGroom.js makes the mesh (one draw, the hair cards' own material,
 * operator/hairCardMaterial.js, its strand branch: aLay.z 3), its numbers hairCards.json `strands`.
 *
 * What a reference web bust does, and this does for short hair (a style that does not hang as strands; long hair keeps its
 * cards and fine strand cards: docs/engine/known-limitations.md):
 *  - each strand rooted on the scalp where short hair grows (hairCards.js shortTris: the mask × the groom's density,
 *    area-weighted), following its nearest guide (hairBuild.js shortGuideArrays: the groom's short guides, the strands'
 *    editor's edits in them) as one of its clump: the guide's shape from the strand's own root, its tip pulled towards the
 *    guide's line (clump × t^clumpPow), as long as the groom is there (± lenJitter, shorter towards the hairline), waved
 *    sideways (wave), a share standing off (stray) and a share darker (dark: the reference's dark colour);
 *  - its colours the groom's root and tip there (a painted zone's root shade), its seed its id (the shader's per-strand
 *    value, cardVary), the roots deep in the hair (aLay.x by `layer`: their self-shadow);
 *  - one ribbon a strand turned 45° between the scalp's plane and its side, alternating (seen face-on from outside and at
 *    the silhouette), its lighting normal the outward one (the head's radial way, square to the strand), its tangent
 *    cross(normal, side) along the strand; opaque in the shader, its tip thinned by a hash cut along it, never blended:
 *    its edges are the geometry's, resolved by the frame's MSAA samples.
 * The strands come in a random order of roots: each level draws a prefix (byLevel: strands a guide × the guides).
 *
 *   STRANDS                                   hairCards.json strands
 *   strandsPerGuide(level)                    → the strands a guide at a hair-card level (0: none)
 *   scalpStrandArrays(src, G, style, o)       → { attrs, index, userData: { strands, guides, byLevel, perStrand } } or null
 *   strandWidthK(distance, S)                 → × the strands' width so none is thinner than minPx pixels of the reference view
 *   hairlineIn(d, HL), hairlineKeep(d, HL)   (WP-HAIRLINE) → how far into the hairline's band, the chance a root d m inside it is kept
 *   vellusTris(zs, skin, G, V), isVellus(w)  (WP-BROWHAIRS) → the bare skin a vellus hair roots on; is a strand's aLay.w a vellus's
 *   vellusSkin(c0, c1, lay, skin, V)         (WP-HAIRSPECKS) → the vellus hairs' colours drawn to his own skin (new arrays) or null
 *   overhangK(dr, dt, HL, r)                 (WP-HAIRSPECKS) → × a strand's shape so its tip overhangs the hairline no more than its band allows
 *
 * WP-HAIRLINE (round 409): the roots by their distance into the hairline in metres (operator/hairline.js hairlineDist, the cap's
 * own), none in front of hairline.front, kept by lone + (1 − lone) × the band, shorter and finer towards it; the points held
 * between the skin and hug.out over it (the skin by direction, hairStrands.js skullField(…, 0), its error at the root taken off).
 * WP-BROWHAIRS (round 423): the band wider and the line more irregular (hairCards.json strands._4); every hairline.vellus.every-th
 * strand of each prefix a vellus hair: on the bare skin in front of the line (vellusTris), short, fine, pale, lying on the skin.
 * WP-HAIRSPECKS (round 425): the vellus hairs read as near-black specks: shaded as scalp hair (their layer the roots' 0.15: the
 * self-shadow exp(-1.1 × …) and the indirect × 0.5; the roots × (1 − shade.rootDark); a share × dark.k; a painted zone's root shade)
 * in a colour 45 % of the way to a mid brown, ~5 × darker than the skin round them. Now a vellus hair is the outer layer
 * (hairline.vellus.layer: no self-shadow, the indirect whole), never darker by dark or a zone's root shade, the shader leaves its
 * root as it is (hairCardMaterial.js: rootDark only where aLay.w is 1), its colour pale of the way to the skin (paleCol; his own
 * skin × skinLift where known: vellusSkin), thinner (width: under a pixel, the MSAA samples' share: almost see-through) and lying
 * flatter (lift, out: no depth step for the screen's AO to read as a crease). And the fringe: a strand combed forward over the
 * hairline is shortened so its tip overhangs the line by no more than hairline.over [at band[0], inside] less up to overJitter of it by its seed (overhangK): the line of
 * its tips feathered with the roots, not one straight edge of long strands over it.
 */
export const STRANDS = CARD_RULES.strands;
/** The most strands a guide at any level (the geometry is built for it; a level draws a prefix). */
const MAX_PER_GUIDE = Math.max(0, ...Object.values(STRANDS.levels));
/** The strands a guide at a hair-card level (hairCards.js cardLevel's): 0 below medium. */
export const strandsPerGuide = (level) => STRANDS.levels[String(level)] ?? 0;
/** The metres a pixel of the reference view at 1 m (lod.js REF_PROJECTION: 800 px tall at 50°), kept here so this stays pure. */
const REF_PX = (2 * Math.tan((50 * Math.PI) / 360)) / 800;
/** × the strands' width at a distance (m, the reference view's) so a root is never thinner than minPx pixels: ≥ 1. */
export function strandWidthK(distance, S = STRANDS) {
  return Math.max(1, (S.minPx * REF_PX * Math.max(0, distance)) / Math.max(1e-7, S.width[0]));
}

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export { edgeNoise };
/**
 * (WP-HAIRLINE) How far into the hairline band a root d m inside the hairline is (operator/hairline.js hairlineDist): 0 at
 * hairline.band[0] and in front of it, 1 from band[1].
 */
export const hairlineIn = (d, HL = STRANDS.hairline) => (HL?.band ? sstep(HL.band[0], HL.band[1], d) : 1);
/**
 * (WP-HAIRSTRANDS2; WP-HAIRLINE: by the distance in metres, not the mask) The chance a strand rooted d m inside the hairline is
 * kept: none in front of hairline.front, else lone + (1 − lone) × hairlineIn(d): the hairline thinning out over a band of
 * millimetres, a few lone hairs in front of it.
 */
export function hairlineKeep(d, HL = STRANDS.hairline) {
  if (!HL?.band) return 1;
  if (d < (HL.front ?? -Infinity)) return 0;
  const lone = HL.lone ?? 0;
  return lone + (1 - lone) * hairlineIn(d, HL);
}
/** (WP-HAIRLINE) The skin's own radius by direction (hairStrands.js skullField without its neighbours' growth), kept by H. */
const SKIN_FIELD = new WeakMap();
function skinFieldOf(src) {
  const H = src?.H;
  if (!H) return null;
  let F = SKIN_FIELD.get(H);
  if (!F) {
    const below = HAIR_RULES.collide.skullBelow, skin = src.skin ?? (() => true);
    F = skullField(H, (i) => skin(i) && H[i * 3 + 1] > below, H.length / 3, 64, 32, 0);
    SKIN_FIELD.set(H, F);
  }
  return F;
}
/**
 * (WP-BROWHAIRS, round 423) The bare skin's triangles a vellus hair may root on (hairCards.json strands.hairline.vellus): every
 * corner skin, its middle within V.band of the hairline (hairline.js hairlineDist, the cap's and the strands' own: age, peak and
 * noise), at most V.az round the head from the front and at least V.y high (the forehead and the temples: not the brows, the
 * sideburns or the ears). → { tris: [a, b, c, cumulative area], total } or null.
 */
export function vellusTris(zs, skin, G, V) {
  const { I, H } = zs, tris = [];
  if (!I || !H || !skin) return null;
  let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (!skin(a) || !skin(b) || !skin(c)) continue;
    const h = [0, 1, 2].map((m) => (H[a * 3 + m] + H[b * 3 + m] + H[c * 3 + m]) / 3);
    if (h[1] < V.y || Math.abs(Math.atan2(h[0], h[2])) > V.az) continue;
    const m = zs.mask ? (zs.mask(a) + zs.mask(b) + zs.mask(c)) / 3 : undefined;
    const d = hairlineDist(h, m, { age: G?.age });
    if (d < V.band[0] - 0.002 || d > V.band[1] + 0.002) continue;
    const e1 = [0, 1, 2].map((k) => H[b * 3 + k] - H[a * 3 + k]), e2 = [0, 1, 2].map((k) => H[c * 3 + k] - H[a * 3 + k]);
    total += Math.hypot(...cross(e1, e2)) / 2;
    tris.push([a, b, c, total]);
  }
  return tris.length ? { tris, total } : null;
}
/** (WP-BROWHAIRS) Is a strand of these arrays a vellus hair (its aLay.w, its highlights' share, under 1: hairline.vellus.spec)? */
export const isVellus = (aLayW) => aLayW < 0.999;
/**
 * (WP-HAIRSPECKS) The vellus hairs' colours drawn to his own skin: c0, c1 the strands' aRoot and aTip (sRGB bytes, as written), lay
 * their aLay, skin his skin's colour (sRGB 0..1, [r, g, b] or { x, y, z }; w 0 or a missing one: none). A vellus hair was written
 * V.pale of the way to V.paleCol; here that share goes to skin × V.skinLift instead. → { aRoot, aTip } new arrays, or null (no skin,
 * no vellus hairs).
 */
export function vellusSkin(c0, c1, lay, skin, V = STRANDS.hairline?.vellus) {
  const s = Array.isArray(skin) || ArrayBuffer.isView(skin) ? skin : skin && typeof skin === 'object' ? [skin.x, skin.y, skin.z, skin.w] : null;
  if (!V || !s || !(s.length < 4 || s[3] > 0) || ![0, 1, 2].every((m) => Number.isFinite(s[m])) || !c0 || !c1 || !lay) return null;
  const d = [0, 1, 2].map((m) => (clamp(s[m] * (V.skinLift ?? 1)) - V.paleCol[m]) * V.pale * 255);
  const r = Uint8Array.from(c0), t = Uint8Array.from(c1);
  let n = 0;
  for (let v = 0; v < lay.length / 4; v++) {
    if (!isVellus(lay[v * 4 + 3])) continue;
    n++;
    for (let m = 0; m < 3; m++) (r[v * 3 + m] = Math.round(clamp(c0[v * 3 + m] + d[m], 0, 255))), (t[v * 3 + m] = Math.round(clamp(c1[v * 3 + m] + d[m], 0, 255)));
  }
  return n ? { aRoot: r, aTip: t } : null;
}
/**
 * (WP-HAIRSPECKS) × a strand's shape (from its root) so its tip, dt m inside the hairline (hairline.js hairlineDist) for a root dr m
 * inside, comes forward over the line by no more than hairline.over: over[0] for a root at band[0], over[1] for one at band[1]
 * and further in (hairlineIn between), less by up to hairline.overJitter of it by the strand's own r (0..1: its seed), so the tips
 * spread over a band too. 1 where it is within that (or combed back), else the share that brings it there.
 */
export function overhangK(dr, dt, HL = STRANDS.hairline, r = 0) {
  if (!HL?.over || !HL.band || !Number.isFinite(dr) || !Number.isFinite(dt)) return 1;
  const fwd = dr - dt, most = (HL.over[0] + (HL.over[1] - HL.over[0]) * hairlineIn(dr, HL)) * (1 - (HL.overJitter ?? 0) * clamp(r));
  return fwd > most ? Math.max(0.05, most / fwd) : 1;
}

/**
 * The strands of a short style's scalp (src as hairStrands.js strandArrays's: { P, N, I, H, tri, mask?, skull, bones }),
 * G the groom, style its name; o: { seed } (the guides' own: hairGroom.js cardSeed). null for a style that hangs as
 * strands, stubble, or a bald scalp.
 */
export function scalpStrandArrays(src, G, style, o = {}) {
  if (!src || !G || strandStyle(style) || MAX_PER_GUIDE <= 0) return null;
  const g = shortGuideArrays(src, G, style, { seed: o.seed ?? 1 });
  if (!g?.guides?.length) return null;
  const S = STRANDS, HL = S.hairline ?? null;
  // (WP-HAIRSTRANDS2: rooted down to hairline.from's mask, thinning out by the draw below; the cards' 0.3 without it)
  const zs = scalpZoneSrc(src, G), T = shortTris(zs, G, { min: HL?.from ?? 0.3, flat: !!HL?.band });
  if (!T) return null;
  const SR = CARD_RULES.short, ZS = zs.zones ?? null, R0 = G.regions?.scalp ?? ZS?.sys[0].R;
  const guides = g.guides, nG = guides.length;
  // (each guide's shape from its root, head-local; its root's normal)
  const shape = guides.map((q) => q.pts.map((p) => [p[0] - q.pts[0][0], p[1] - q.pts[0][1], p[2] - q.pts[0][2]]));
  const segsMax = Math.max(1, ...guides.map((q) => q.pts.length - 1));
  const want = nG * MAX_PER_GUIDE;
  const W = cardWriter(want * (segsMax + 1) * 2, want * segsMax * 6);
  const rnd = lcg((((o.seed ?? 1) ^ 0x5bd1e995) * 2654435761) >>> 0 || 1);
  const { P, N } = zs, f = {};
  const headOf = (i) => (zs.H ? [zs.H[i * 3], zs.H[i * 3 + 1], zs.H[i * 3 + 2]] : null);
  const head = zs.bones?.head ?? 0;
  // (the levels' prefixes: strands a guide × the guides, as strands are written)
  const marks = Object.entries(S.levels).map(([lv, k]) => [lv, nG * k]).sort((a, b) => a[1] - b[1]);
  const byLevel = {};
  let mi = 0, written = 0;
  const mark = () => {
    while (mi < marks.length && written >= marks[mi][1]) byLevel[marks[mi++][0]] = W.i;
  };
  const maskAt = (a, b, c, u, v) => (zs.mask ? zs.mask(a) * (1 - u - v) + zs.mask(b) * u + zs.mask(c) * v : 1);
  // (WP-HAIRLINE: the hairline in metres at a root, the same as the cap's (hairCards.js capInto), finer noise on it for the draw;
  // the skin under the strands, its error at each root taken off: they lie on the skin, not on the skull field 7-9 mm over it)
  const HG = S.hug ?? null, skinF = HG ? skinFieldOf(zs) ?? skinFieldOf(src) : null;
  const hOf = (a, b, c, u, v) => [0, 1, 2].map((m) => zs.H[a * 3 + m] * (1 - u - v) + zs.H[b * 3 + m] * u + zs.H[c * 3 + m] * v);
  const distAt = (h, m) => hairlineDist(h, zs.mask ? m : undefined, { age: G.age });
  // (WP-BROWHAIRS: the fine short vellus hairs on the bare skin in front of the hairline: every V.every-th strand of each level's
  // prefix, rooted on vellusTris by area, kept denser towards the line; none where there is no skin to read)
  const V = HL?.vellus && HL.band && zs.H ? HL.vellus : null, VT = V ? vellusTris(zs, zs.skin ?? src.skin, G, V) : null;
  for (let k = 0; k < want; k++) {
    const vel = !!VT && k % V.every === V.every - 1;
    // a root, area-weighted where short hair grows; (WP-HAIRSTRANDS2) kept by the hairline's thinning, else drawn again
    // (WP-HAIRLINE: by its distance into the hairline; none kept after the tries: not one in front of the line)
    let a = 0, b = 0, c = 0, sy = 0, u = 0, v = 0, mr = 1, dr = Infinity, ok = !HL || !zs.H;
    const TT = vel ? VT : T;
    for (let tr = 0, tries = Math.max(1, (vel ? V.tries : HL?.tries) ?? 1); tr < tries; tr++) {
      const x = rnd() * TT.total;
      let lo = 0, hi = TT.tris.length - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (TT.tris[m][3] < x) lo = m + 1;
        else hi = m;
      }
      [a, b, c, , sy] = TT.tris[lo];
      (u = rnd()), (v = rnd());
      if (u + v > 1) (u = 1 - u), (v = 1 - v);
      mr = maskAt(a, b, c, u, v);
      const rKeep = rnd();
      if (!HL || !zs.H) break;
      const hh = hOf(a, b, c, u, v);
      dr = distAt(hh, mr);
      // (a vellus hair: within its band, denser towards the line)
      if (vel ? dr >= V.band[0] && dr <= V.band[1] && rKeep < V.floor + (1 - V.floor) * sstep(V.band[0], V.band[1], dr) : rKeep < hairlineKeep(dr + (HL.fine ? (edgeNoise(hh, HL.fineScale) - 0.5) * 2 * HL.fine : 0), HL)) {
        ok = true;
        break;
      }
    }
    if (vel) sy = 0;
    const w0 = 1 - u - v;
    // (the draws of a strand all taken before any is skipped: the same roots and guides whatever is skipped)
    const rLen = rnd(), rId = rnd(), rSide = rnd(), rWave = rnd(), rPh = rnd(), rStray = rnd(), rDark = rnd(), rDir = rnd();
    if (!ok) continue;
    const ha = headOf(a), hb = headOf(b), hc = headOf(c);
    if (!ha) continue;
    const h = [0, 1, 2].map((m) => ha[m] * w0 + hb[m] * u + hc[m] * v);
    const p = [0, 1, 2].map((m) => P[a * 3 + m] * w0 + P[b * 3 + m] * u + P[c * 3 + m] * v);
    let nh = norm(toHeadDir(norm([0, 1, 2].map((m) => N[a * 3 + m] * w0 + N[b * 3 + m] * u + N[c * 3 + m] * v))));
    if (dot(nh, h) < 0) nh = norm(h);
    const Y = ZS ? ZS.sys[sy ?? 0] : null, Rc = Y ? Y.R : R0;
    groomAt(G, Rc, p, f);
    if (!vel && (!(f.len >= SR.minLen) || !(f.dens > 0.02))) continue;
    // its guide: the nearest root
    let j = 0, best = Infinity;
    for (let i = 0; i < nG; i++) {
      const r = guides[i].r.h, d = (r[0] - h[0]) ** 2 + (r[1] - h[1]) ** 2 + (r[2] - h[2]) ** 2;
      if (d < best) (best = d), (j = i);
    }
    const gd = guides[j], sh = shape[j], segs = sh.length - 1, gr = gd.r.h;
    // its length: the groom's here against the guide's, ± lenJitter, shorter towards the hairline (short.edge; WP-HAIRLINE: by its
    // distance into the hairline's band, × hairline.len at band[0])
    const ein = vel ? 0 : HL?.band ? hairlineIn(dr, HL) : 1;
    const ek = HL?.band ? ein : SR.edge ? sstep(SR.edge[0], SR.edge[1], mr) : 1;
    const eLen = HL?.band ? HL.len + (1 - HL.len) * ein : (SR.edgeLen ?? 1) + (1 - (SR.edgeLen ?? 1)) * ek;
    // (WP-BROWHAIRS: a vellus hair V.len long along its guide's lie, not pulled to the guide's line, hardly waved)
    const lenK = vel ? (V.len[0] + (V.len[1] - V.len[0]) * rLen) / Math.max(1e-4, gd.len) : (Math.min(f.len, SHELL_MAX) / Math.max(1e-4, gd.len)) * S.len * (1 + (rLen - 0.5) * 2 * S.lenJitter) * eLen;
    const clumpK = vel ? 0 : S.clump * (0.6 + 0.8 * clamp(f.clump ?? 0.5));
    const toGuide = [gr[0] - h[0], gr[1] - h[1], gr[2] - h[2]];
    const amp = S.wave.amp * (0.5 + clamp(f.curl ?? 0)) * (0.6 + 0.8 * rWave) * (vel ? 0.3 : 1), waves = S.wave.waves[0] + (S.wave.waves[1] - S.wave.waves[0]) * rWave, ph = rPh * Math.PI * 2;
    const stray = !vel && rStray < S.stray.share ? S.stray.out * (0.5 + rStray / Math.max(1e-6, S.stray.share)) : 0;
    const sgn = rSide < 0.5 ? 1 : -1;
    // (WP-BROWHAIRS: a vellus hair on the bare skin, no cap under it: V.lift over the skin)
    const lift = vel ? V.lift : S.lift;
    // the points: the guide's shape from this root, pulled to its line towards the tip, waved, a stray standing off
    const pts = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / Math.max(1, segs), pull = clumpK * t ** S.clumpPow;
      const q = [0, 1, 2].map((m) => h[m] + sh[s][m] * lenK + toGuide[m] * pull + nh[m] * (lift + stray * t * t));
      pts.push(q);
    }
    // (the wave: sideways to the strand along the scalp, by how far along)
    for (let s = 1; s <= segs; s++) {
      const t = s / segs, d = norm([0, 1, 2].map((m) => pts[s][m] - pts[s - 1][m])), sd = norm(cross(d, nh));
      const wv = amp * t * Math.sin(ph + t * waves * Math.PI * 2) + (rDir - 0.5) * amp * t;
      for (let m = 0; m < 3; m++) pts[s][m] += sd[m] * wv;
    }
    // (WP-HAIRSPECKS: a strand combed forward over the hairline no further than hairline.over by its root's place in the band:
    // its shape from the root shortened, so the fringe's tips feather with the roots, not one straight edge over them)
    if (!vel && HL?.over && Number.isFinite(dr)) {
      const k = overhangK(dr, distAt(pts[segs], undefined), HL, rId);
      if (k < 1) for (let s = 1; s <= segs; s++) for (let m = 0; m < 3; m++) pts[s][m] = h[m] + (pts[s][m] - h[m]) * k;
    }
    // kept off the skull (the guides' own collide, head-local); (WP-HAIRLINE: hug) else between the skin + lift and out m over it
    // (out[0] at the hairline's band[0], out[1] inside; a stray stray m more at its tip), the skin the head's own radius by
    // direction less that field's error at this root (the root lift off the skin along its normal, over the cap as before):
    // lying with the hair's flow close to the head, not on the skull field that stands 7-9 mm over the skin at the temples and
    // sides (the strands' fringe round the cap's outline)
    if (skinF) {
      const r0 = Math.hypot(...[0, 1, 2].map((m) => h[m] + nh[m] * lift)), err = skinF.at(h) - r0, top = vel ? V.out : HG.out[0] + (HG.out[1] - HG.out[0]) * ein;
      for (let s = 0; s <= segs; s++) {
        const q = pts[s], t = s / segs, r = Math.hypot(q[0], q[1], q[2]) || 1e-6, lo = skinF.at(q) - err;
        const want = Math.min(Math.max(r, lo), lo + top + (stray ? HG.stray * t * t : 0));
        if (want !== r) for (let m = 0; m < 3; m++) q[m] *= want / r;
      }
    } else for (let s = 0; s <= segs; s++) g.collide(pts[s], lift);
    // its colours: the groom's here (a painted zone's root shade); a share darker
    // (WP-SCRIPTRUN3: a short scalp hair ends as far towards the long hair's lighter tip as it is long of it: tipAtLength)
    const root0 = f.root ?? Rc?.root ?? [0.18, 0.12, 0.08], tip0 = vel ? f.tip ?? root0 : tipAtLength(root0, f.tip ?? root0, lenK * gd.len, Math.max(f.len ?? 0, gd.glen ?? 0));
    // (WP-HAIRSPECKS: a vellus hair never one of the darker share, nor a painted zone's root shade)
    const dk = !vel && rDark < S.dark.share ? S.dark.k : 1;
    let root = (Y?.look && !vel ? rootShade(root0, Y.look.rootDark) : root0).map((x) => x * dk), tip = tip0.map((x) => x * dk);
    // (WP-BROWHAIRS: a vellus hair pale, little pigment in it)
    if (vel) (root = root.map((x, m) => x + (V.paleCol[m] - x) * V.pale)), (tip = tip.map((x, m) => x + (V.paleCol[m] - x) * V.pale));
    const thick = Y?.look ? Y.look.thick ?? 1 : 1;
    // (WP-HAIRSTRANDS2: finer towards the hairline; WP-HAIRLINE: × hairline.width at its band[0], whole at band[1])
    const hlW = vel ? V.width : HL?.band ? HL.width + (1 - HL.width) * ein : 1;
    const v0 = W.v;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const q = pts[s], tn = norm([0, 1, 2].map((m) => pts[Math.min(segs, s + 1)][m] - pts[Math.max(0, s - 1)][m]));
      // the outward way, square to the strand (the head's radial; the root's normal where that fails)
      let on = norm(q);
      const od = dot(on, tn);
      on = [0, 1, 2].map((m) => on[m] - tn[m] * od);
      on = Math.hypot(...on) < 1e-4 ? nh : norm(on);
      const sd = norm(cross(tn, on));
      // (45° between the scalp's plane and its side, alternating: cross(normal, side) is the strand's way either way)
      const wd = (S.width[0] + (S.width[1] - S.width[0]) * t) * thick * hlW;
      const side = norm([0, 1, 2].map((m) => sd[m] + on[m] * sgn)).map((x) => x * wd);
      const fp = fromHead(q), fn = fromHeadDir(on), fs = fromHeadDir(side);
      // (WP-HAIRSPECKS: a vellus hair the outer layer, hairline.vellus.layer: no self-shadow, the indirect light whole)
      const lay = vel ? V.layer ?? 1 : S.layer[0] + (S.layer[1] - S.layer[0]) * t;
      // (WP-BROWHAIRS: a vellus hair's highlights its share, aLay.w < 1: isVellus)
      for (let e = 0; e < 2; e++) W.vert(fp, fn, fs, [t, e, rId, 0], [lay, 0, 3, vel ? V.spec : 1], [[head, 1]], root, tip);
      if (s < segs) {
        const bb = v0 + s * 2;
        W.idx.set([bb, bb + 1, bb + 2, bb + 1, bb + 3, bb + 2], W.i);
        W.i += 6;
      }
    }
    written++;
    mark();
  }
  if (!written) return null;
  for (const [lv] of marks) byLevel[lv] ??= W.i;
  return { attrs: W.done(), index: W.idx.subarray(0, W.i), userData: { strands: written, guides: nG, byLevel, perStrand: segsMax * 6, style } };
}
