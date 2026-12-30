import HAIR from '../files/rules/bodyHair.json' with { type: 'json' };
import { lcg } from '../sim/rng.js';
import { cardWriter } from './hairCards.js';
import { VEIN_FRAMES, HAND_HAIR_SEGS } from './skinShader.js';

/**
 * Short body hair as cards (WP-BODYHAIR, FEAT-379 round 246; docs/engine/people/body.md "Body hair as cards"): on the close rung
 * the painted body hair (render/bodySkin.js bodyHair, both paths) gets hairs of its own over it, a few millimetres to ~2 cm,
 * each one card of the hair cards' kind (operator/hairCards.js's layout, operator/hairCardMaterial.js's single strand down a
 * thin card: aLay.z 2, as the brows' and the flyaways'), so on WebGPU the same port draws them (tslLook.js hairCardNode). Pure
 * (no three.js): operator/bodyHairFig.js makes the mesh and shows it. Its numbers: src/files/rules/bodyHair.json cards.
 *  - **Where**: the roots on the bare skin (aId 1, the parts below the head: aG.x < 2.5; his hands' mesh: aG.x 4) by the painted hair's own density
 *    (bhDensityAt: bodySkin.js bhDensity in JS, the same regions, amounts uBH / uBH2 and the briefs' mark), a triangle by its
 *    density-weighted area; as many as the density-weighted area × cards.perM2, at most the largest budget; in one random
 *    order, so a prefix (the tier's budget) is an even thinning of the whole.
 *  - **How they lie** (bhLie): down the upper arm to the elbow and down the forearm to the hand (the bones' axes,
 *    skinShader.js VEIN_FRAMES), down the trunk and the legs, the chest's turned a little outward; in the skin's plane, each
 *    turned by up to spread; the armpits' curled along their length. Rising off the skin by the tilt at the root, curving back
 *    to lie on it at the tip, following the skin's curvature along the hair (its triangle's normals): a hair across a limb
 *    stays on it.
 *  - **Painted** (WP-HAIRZONE4, FEAT-420): with o.density (operator/bodyHairFig.js: his own chart, operator/bodyHairMask.js
 *    chartDensity, when his body zones are painted) the roots, their length and their lie's turn are the chart's, as the
 *    shader draws them: none where a zone is shaved, more where one is grown; nothing painted: the formulas, as before.
 *  - **The backs of the hands** (WP-HANDBACKS, round 271): on his hands' mesh (part 4) the backs of the hands and of the
 *    fingers' first segments (bhHandAt: bodySkin.js bhHand), a share of the forearms' amount, lying along the nearest bone
 *    (from the wrist to the knuckles, down the finger), none on the palm; their length cards.len.hands.
 *  - **Skinned** as its root's triangle (its corners' weights by the root's place, the four largest), so it follows every
 *    pose with the body; the colour the head hair's × the painted hair's dark (its tip a little lighter).
 *  - (WP-HAIRCOLD, FEAT-421) **Its weather group and length** in aLay.y (the group + the length (m) × 10: bhWetGroup's 0 trunk,
 *    1 arms, 2 legs, 3 hands), so the material (operator/hairCardMaterial.js, render/tslLook.js hairCardNode) wets each card as
 *    its own part of him (uBhWet) and lifts it about its root in the cold (uBhUp) by its own length.
 *
 *   CARD_RULES_BH                          the rules (bodyHair.json cards)
 *   bhDensityAt(p, rg, t, uvY, BH, BH2)    → { d, pit }: the painted hair's density at a bind-pose point (bodySkin.js bhDensity)
 *   bhHandAt(p)                            → { d (the share of the arms' amount), U (its lie), k (the bone: HAND_HAIR_SEGS), hand }: on a hand (bodySkin.js bhHand)
 *   bhRegion(p, rg, d, pit)                → 'arms' | 'chest' | 'armpits' | 'legs' | 'back' | 'hands' (its length's row)
 *   bhLie(p, rg, t)                        → the way a hair grows there (unit, figure space, bind pose)
 *   bhWetGroup(rg, t)                      → (WP-HAIRCOLD) a root's weather group: 0 trunk, 1 arms, 2 legs, 3 hands (BH_WET_GROUPS)
 *   cardLayY(group, len)                   → (WP-HAIRCOLD) a card's aLay.y: the group + the length × 10 (decoded in the shaders)
 *   cardBudget(level)                      → the most cards drawn at a hair-cards step (render/quality.js figureLadder.hairCards)
 *   maxBudget()                            → the largest budget (the geometry is built for it)
 *   bodyHairColour(hair, R)                → the cards' root colour (sRGB 0..1) from the head hair's uniform (linear, a > 0 set)
 *   bodyHairKey(BH, BH2, root)             → what the cards are built from (a rebuild when it changes)
 *   bodyHairCardArrays(src, o)             → { attrs, index, roots (rg, t, y a card), userData: { cards, perCard } } or null
 *   keptIndex(index, roots, perCard, n, covered) → the index of the first n cards not covered (covered(rg, t, y): under clothes)
 */
export const CARD_RULES_BH = HAIR.cards;
const LOOK = HAIR.look;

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

/**
 * (WP-HANDBACKS) The hair on a hand at bind-pose point p (render/bodySkin.js bhHand, line for line): the nearest of both hands'
 * 18 bones (operator/skinShader.js HAND_HAIR_SEGS: by the distance off its segment), its share (w) by the one window along it,
 * only where the point is on its back (facing) and on its own skin (reach × its radius). → { d (0..1: × the arms' amount
 * BH[0]), U (the bone's way: the hair's lie), k (the bone in its hand), hand (0 right, 1 left) }.
 */
export function bhHandAt(p, L = LOOK) {
  const H = L.hands;
  let bd = 1, f = 0, U = HAND_HAIR_SEGS[0][0].D, kb = 0, hand = 0;
  for (let i = 0; i < 2; i++)
    for (let k = 0; k < HAND_HAIR_SEGS[i].length; k++) {
      const g = HAND_HAIR_SEGS[i][k], q = [p[0] - g.S[0], p[1] - g.S[1], p[2] - g.S[2]], s = dot(q, g.D);
      const l = Math.max(Math.hypot(q[0] - g.D[0] * s, q[1] - g.D[1] * s, q[2] - g.D[2] * s), 1e-5);
      const e = l + Math.max(0, -s, s - g.L);
      if (!(e < bd)) continue;
      bd = e;
      U = g.D;
      kb = k;
      hand = i;
      const t = s / g.L;
      f = g.w * sstep(H.along[0], H.along[1], t) * (1 - sstep(H.along[2], H.along[3], t)) * sstep(H.facing[0], H.facing[1], dot(q, g.Y) / l) * (1 - sstep(g.r * H.reach[0], g.r * H.reach[1], l));
    }
  return { d: f, U, k: kb, hand };
}
/**
 * The painted hair's density at bind-pose point p on part rg (aG.x), along t (aG.y), uvY the briefs' mark (aUV.y), BH / BH2 the
 * figure's uniforms (sim/bodyHair.js bodyHairVec: arms, chest, armpits, legs; back, growth). → { d (0..1), pit (the armpits' share) }.
 * render/bodySkin.js bhDensity and its briefs' fade, line for line.
 */
export function bhDensityAt(p, rg, t, uvY, BH, BH2, L = LOOK) {
  const q = [Math.abs(p[0]), p[1], p[2]];
  const c = L.armpit.c;
  const pit = BH[2] * (1 - sstep(L.armpit.r * 0.45, L.armpit.r, Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2])));
  let d = 0;
  if (rg < 0.5) {
    const fr = sstep(-0.03, 0.03, p[2]);
    const ch = sstep(L.chest.y[0], L.chest.y[1], p[1]) * (1 - sstep(L.chest.y[2], L.chest.y[3], p[1])) * (1 - sstep(L.chest.x[0], L.chest.x[1], q[0]));
    const tr = (1 - sstep(L.trail.x[0], L.trail.x[1], q[0])) * sstep(L.trail.y[0], L.trail.y[0] + 0.03, p[1]) * (1 - sstep(L.trail.y[1] - 0.03, L.trail.y[1], p[1]));
    const bk = BH2[0] * sstep(L.back.y[0], L.back.y[1], p[1]) * (1 - sstep(1.42, 1.5, p[1]));
    const front = BH[1] * Math.max(ch, tr);
    d = Math.max(bk + (front - bk) * fr, pit);
  } else if (rg < 1.5) {
    d = BH[0] * (t < 1 ? L.arms.upper * (0.6 + 0.4 * t) : 1) * (1 - sstep(L.arms.wrist[0], L.arms.wrist[1], t));
    if (t < 0.4) d = Math.max(d, pit);
  } else if (rg < 2.5) d = BH[3] * (t < 0 ? 0 : t < 1 ? L.legs.thigh : t < 1.85 ? L.legs.shin : L.legs.foot);
  // (WP-HANDBACKS: the backs of his hands, a share of the forearms' amount)
  else if (rg > 3.5 && rg < 4.5) return { d: BH[0] > 0 ? BH[0] * bhHandAt(p, L).d : 0, pit: 0 };
  if (rg < 2.5 && uvY > 0.001) d *= 1 - sstep(0.35, 0.65, uvY);
  return { d: rg < 2.5 ? d : 0, pit: rg < 1.5 ? pit : 0 };
}
/** The region a root's length is taken from: the armpits where their patch is most of its density, else by part (the trunk's front the chest, its back the back). */
export function bhRegion(p, rg, d, pit) {
  if (rg > 3.5 && rg < 4.5) return 'hands';
  if (rg < 1.5 && pit > 0 && pit >= d * 0.6) return 'armpits';
  if (rg < 0.5) return p[2] >= 0 ? 'chest' : 'back';
  return rg < 1.5 ? 'arms' : 'legs';
}
/**
 * The way a hair grows at p (bind pose, unit, not yet in the skin's plane): the hands' along the nearest bone (bhHandAt: from the
 * wrist to the knuckles, down the finger), the arms along their bones (the upper arm to the
 * elbow, the forearm to the hand: skinShader.js VEIN_FRAMES u, f; the right arm x < 0), the chest's down and a little outward,
 * else down (the trunk, the back, the legs).
 */
export function bhLie(p, rg, t, C = CARD_RULES_BH) {
  if (rg > 3.5 && rg < 4.5) return bhHandAt(p).U;
  if (rg > 0.5 && rg < 1.5) {
    const F = VEIN_FRAMES[p[0] < 0 ? 0 : 1];
    return norm(t < 1 ? F.u : F.f);
  }
  if (rg < 0.5 && p[2] > 0 && p[1] > LOOK.chest.y[0]) return norm([(Math.sign(p[0]) || 1) * C.chestOut, -1, 0]);
  return [0, -1, 0];
}
/**
 * (WP-HAIRCOLD, FEAT-421) The weather regions (operator/sculptLayers.js WX_REGIONS: skinShader.js wxRegion's indices) of each of
 * the cards' four wet groups: the trunk (the neck, chest, belly, back, seat), the arms, the legs (with the feet), the hands.
 */
export const BH_WET_GROUPS = [[1, 2, 3, 4, 5], [6, 7, 8, 9], [12, 13, 14, 15, 16, 17], [10, 11]];
/**
 * (WP-HAIRCOLD) A root's wet group on part rg (aG.x) along t (aG.y), as skinShader.js wxRegion: the trunk (and the seat, a leg's
 * t < 0), the arms (the band past the wrist, t ≥ 2, the hand's), the legs, the hands.
 */
export function bhWetGroup(rg, t) {
  if (rg > 3.5 && rg < 4.5) return 3;
  if (rg > 0.5 && rg < 1.5) return t >= 2 ? 3 : 1;
  if (rg > 1.5 && rg < 2.5) return t < 0 ? 0 : 2;
  return 0;
}
/** (WP-HAIRCOLD) A card's aLay.y: its wet group + its length (m) × 10 (under 0.1 m: the fraction), the shaders' floor and fract. */
export const cardLayY = (group, len) => group + clamp(len * 10, 0, 0.999);
/**
 * (WP-HAIRCOLD) The four groups' wet from his weather (uWx: wet, mud, snow, sweat a region): each the wettest of its regions, its
 * sweat × 0.8 (as the paint's), at most 1. → [trunk, arms, legs, hands].
 */
export function groupWet(W) {
  return BH_WET_GROUPS.map((rs) => {
    let w = 0;
    for (const r of rs) if (W && r * 4 + 3 < W.length) w = Math.max(w, W[r * 4], W[r * 4 + 3] * 0.8);
    return Math.min(1, w);
  });
}
/** The most cards drawn at hair-cards step `level` (render/quality.js figureLadder.hairCards; cards.budget). */
export function cardBudget(level, C = CARD_RULES_BH) {
  const k = String(Math.max(0, Math.min(4, Math.round(level ?? 0))));
  return Math.max(0, C.budget?.[k] ?? 0);
}
/** The largest budget: the cards are built for it, a step draws its prefix. */
export const maxBudget = (C = CARD_RULES_BH) => Math.max(0, ...Object.values(C.budget ?? {}));
/**
 * The cards' root colour (sRGB 0..1; the card shader takes it to linear): the head hair's (hair: the figure's uHair, linear,
 * a > 0 when set; else the painted hair's fallback) × cards.dark (null: the painted hair's look.dark), as the painted hair's own.
 */
export function bodyHairColour(hair, C = CARD_RULES_BH, L = LOOK) {
  const k = Number.isFinite(C.dark) ? C.dark : L.dark;
  const lin = hair && hair[3] > 0 ? [hair[0], hair[1], hair[2]] : L.fallback.map((x) => Math.pow(x, 2.2));
  return lin.map((x) => clamp(Math.pow(Math.max(0, x * k), 1 / 2.2)));
}
/** What the cards are built from: the amounts and the colour (rounded: a slider's last digit does not rebuild them). */
export function bodyHairKey(BH, BH2, root) {
  const r = (x) => Math.round((x ?? 0) * 1000);
  return [...[0, 1, 2, 3].map((i) => r(BH?.[i])), r(BH2?.[0]), r(BH2?.[1]), ...(root ?? []).map((x) => Math.round(x * 255))].join(',');
}
/** The skin's curvature along unit d in triangle a, b, c (1/m; > 0 convex: the skin falls away under a straight hair), from its corners' normals. */
function curvAlong(P, N, a, b, c, d) {
  const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]];
  const e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
  const g11 = dot(e1, e1), g12 = dot(e1, e2), g22 = dot(e2, e2), det = g11 * g22 - g12 * g12;
  if (!(Math.abs(det) > 1e-14)) return 0;
  const r1 = dot(d, e1), r2 = dot(d, e2);
  const al = (g22 * r1 - g12 * r2) / det, be = (g11 * r2 - g12 * r1) / det;
  const nv = (i) => norm([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]);
  const na = nv(a), nb = nv(b), nc = nv(c);
  const dN = [0, 1, 2].map((m) => al * (nb[m] - na[m]) + be * (nc[m] - na[m]));
  return dot(dN, d);
}
/** A root's skin: its triangle's corners' weights by its place (bary), the four largest, summing to 1. */
function skinAt(SI, SW, vs, ws) {
  const acc = new Map();
  for (let j = 0; j < 3; j++)
    for (let k = 0; k < 4; k++) {
      const w = SW[vs[j] * 4 + k] * ws[j];
      if (w > 0) acc.set(SI[vs[j] * 4 + k], (acc.get(SI[vs[j] * 4 + k]) ?? 0) + w);
    }
  const top = [...acc.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
  const s = top.reduce((x, e) => x + e[1], 0) || 1;
  return top.map((e) => [e[0], e[1] / s]);
}

/**
 * The cards on a body mesh. src { P, N (positions and normals, bind pose, figure space), G (aG: part, along), I (the index),
 * id (aId), UV (aUV, or null), SI, SW (skinIndex, skinWeight) }; o { BH, BH2 (the figure's uniforms), root (sRGB: bodyHairColour),
 * seed, max (the most cards: maxBudget), density (WP-HAIRZONE4: (p, rg, t, uvY) → { d, pit, len, turn }: operator/bodyHairMask.js
 * chartDensity on his painted chart; none: the formulas, bhDensityAt) }. → { attrs (hairCards.js's layout), index, roots (Float32Array: rg, t, y a card, for
 * what covers them), userData: { cards, perCard, mass } } or null where nothing grows.
 */
export function bodyHairCardArrays(src, o = {}, C = CARD_RULES_BH) {
  const { P, N, G, I, id, UV = null, SI, SW } = src;
  const BH = o.BH ?? [0, 0, 0, 0], BH2 = o.BH2 ?? [0, 0, 0, 0];
  if (!P || !N || !G || !I || !id || !SI || !SW) return null;
  if (!(BH[0] + BH[1] + BH[2] + BH[3] + BH2[0] > 0)) return null;
  const max = Math.max(0, Math.round(o.max ?? maxBudget(C)));
  if (!max) return null;
  const growth = clamp(BH2[1] ?? 1);
  const pt = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  // (WP-HAIRZONE4: the painted chart's density, length and turn when he has painted body zones; else the formulas)
  const dens = o.density ?? ((p, rg, t, uy) => bhDensityAt(p, rg, t, uy, BH, BH2));
  // the triangles of the bare skin below the head where the hair grows, by their density-weighted area
  const tris = [], cum = [];
  let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (Math.round(id[a]) !== 1 || Math.round(id[b]) !== 1 || Math.round(id[c]) !== 1) continue;
    const rg = G[a * 2];
    // (the body below the head, and his hands' backs: WP-HANDBACKS)
    if ((rg > 2.5 && !(rg > 3.5 && rg < 4.5)) || Math.abs(G[b * 2] - rg) > 0.5 || Math.abs(G[c * 2] - rg) > 0.5) continue;
    const A = pt(a), B = pt(b), Cc = pt(c), M = [0, 1, 2].map((m) => (A[m] + B[m] + Cc[m]) / 3);
    const tt = (G[a * 2 + 1] + G[b * 2 + 1] + G[c * 2 + 1]) / 3, uy = UV ? (UV[a * 2 + 1] + UV[b * 2 + 1] + UV[c * 2 + 1]) / 3 : 0;
    const { d } = dens(M, rg, tt, uy);
    if (d < C.min) continue;
    const ar = Math.hypot(...cross([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [Cc[0] - A[0], Cc[1] - A[1], Cc[2] - A[2]])) / 2;
    total += ar * d;
    tris.push(t);
    cum.push(total);
  }
  const n = Math.min(max, Math.round(total * C.perM2));
  if (!tris.length || n < 1) return null;
  const rnd = lcg((o.seed ?? C.seed) >>> 0 || 1);
  const segs = Math.max(1, C.segs | 0), perV = (segs + 1) * 2;
  const W = cardWriter(n * perV, n * segs * 6);
  const roots = new Float32Array(n * 3);
  const root = o.root ?? bodyHairColour(null, C), tipC = root.map((x) => clamp(x * C.tip));
  // (WP-HAIRCOLD: aLay.y each card's own, cardLayY)
  const lay = [1, 0, 2, C.spec];
  const gl = clamp(C.growthLen);
  for (let k = 0; k < n; k++) {
    // a triangle by its mass, a place in it; (WP-HANDBACKS) the place's own density at least min, else another (a triangle is
    // taken by its middle's density: on the edge of a patch, on a hand's back by its side, a corner of it can have none; at
    // most cards.tries places, the last kept)
    let a, b, c, ws, vs, p, nr, rg, tv, uy, d, pit, D;
    for (let tr = 0, tries = Math.max(1, C.tries ?? 1); tr < tries; tr++) {
      const x = rnd() * total;
      let lo = 0, hi = cum.length - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (cum[m] < x) lo = m + 1;
        else hi = m;
      }
      const t0 = tris[lo];
      (a = I[t0]), (b = I[t0 + 1]), (c = I[t0 + 2]);
      let u = rnd(), v = rnd();
      if (u + v > 1) (u = 1 - u), (v = 1 - v);
      (ws = [1 - u - v, u, v]), (vs = [a, b, c]);
      const at = (A, w) => [0, 1, 2].map((m) => A[a * w + m] * ws[0] + A[b * w + m] * ws[1] + A[c * w + m] * ws[2]);
      (p = at(P, 3)), (nr = norm(at(N, 3)));
      (rg = G[vs[ws.indexOf(Math.max(...ws))] * 2]), (tv = G[a * 2 + 1] * ws[0] + G[b * 2 + 1] * ws[1] + G[c * 2 + 1] * ws[2]);
      uy = UV ? UV[a * 2 + 1] * ws[0] + UV[b * 2 + 1] * ws[1] + UV[c * 2 + 1] * ws[2] : 0;
      ({ d, pit } = D = dens(p, rg, tv, uy));
      if (d >= C.min) break;
    }
    const reg = bhRegion(p, rg, d, pit);
    // its way in the skin's plane, turned by up to spread (the armpits' any way)
    let dir = bhLie(p, rg, tv, C);
    const dn = dot(dir, nr);
    dir = [dir[0] - nr[0] * dn, dir[1] - nr[1] * dn, dir[2] - nr[2] * dn];
    if (Math.hypot(...dir) < 0.15) dir = cross(nr, Math.abs(nr[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]);
    dir = norm(dir);
    // (WP-HAIRZONE4: a painted zone's turn of the lie, in the skin's plane)
    if (D.turn) {
      const sd = norm(cross(nr, dir));
      dir = norm(dir.map((q, m) => q * Math.cos(D.turn) + sd[m] * Math.sin(D.turn)));
    }
    const curly = reg === 'armpits';
    const turn = curly ? rnd() * Math.PI * 2 : (rnd() + rnd() - 1) * C.spread;
    const side0 = norm(cross(nr, dir));
    dir = norm(dir.map((q, m) => q * Math.cos(turn) + side0[m] * Math.sin(turn)));
    const kv = clamp(curvAlong(P, N, a, b, c, dir), C.curv[0], C.curv[1]);
    const LR = C.len[reg] ?? C.len.arms;
    const len = (LR[0] + (LR[1] - LR[0]) * rnd()) * (1 - gl + gl * growth) * (D.len ?? 1);
    const tilt = Math.max(0, C.tilt + (rnd() - 0.5) * 2 * C.tiltJitter);
    const curl = curly ? C.curl * clamp(d > 0 ? pit / d : 0) * (rnd() < 0.5 ? -1 : 1) : 0;
    const cid = rnd();
    lay[1] = cardLayY(bhWetGroup(rg, tv), len);
    const skin = skinAt(SI, SW, vs, ws);
    roots.set([rg, tv, p[1]], k * 3);
    const v0 = W.v;
    let off = [0, 0, 0], dNow = dir;
    for (let si = 0; si <= segs; si++) {
      const tt = si / segs;
      if (si) {
        // (the armpits' curl: the way turned round the skin's normal along the hair)
        const ang = (curl * (si - 0.5)) / segs, sd0 = norm(cross(nr, dir));
        dNow = norm(dir.map((q, m) => q * Math.cos(ang) + sd0[m] * Math.sin(ang)));
        off = off.map((q, m) => q + (dNow[m] * len) / segs);
      }
      const s = len * tt;
      // (off the skin by the tilt, curving back to lie on it; the skin falling away (convex) or rising (concave) under it followed)
      const ht = C.lift + Math.sin(tilt) * s * (1 - 0.85 * tt) - 0.5 * kv * s * s;
      const fp = [0, 1, 2].map((m) => p[m] + off[m] + nr[m] * ht);
      const wd = C.width[0] + (C.width[1] - C.width[0]) * tt;
      const sF = norm(cross(dNow, nr)).map((q) => q * wd);
      // (WP-HAIRWIND: its bend weight in the wind, its length × cards.wind: hairCardMaterial.js aCard.w)
      for (let e = 0; e < 2; e++) W.vert(fp, nr, sF, [tt, e, cid, len * (C.wind ?? 0)], lay, skin, root, tipC);
      if (si < segs) {
        const bb = v0 + si * 2;
        W.idx.set([bb, bb + 1, bb + 2, bb + 1, bb + 3, bb + 2], W.i);
        W.i += 6;
      }
    }
  }
  return { attrs: W.done(), index: W.idx.subarray(0, W.i), roots, userData: { cards: n, perCard: segs * 6, mass: total } };
}

/**
 * The index of the first n cards (a prefix of the random order) not covered: covered(rg, t, y) → true where his clothes cover
 * the skin (operator/clothFigure.js skinCovered), null none. index the full one (perCard entries a card).
 */
export function keptIndex(index, roots, perCard, n, covered = null) {
  const cards = Math.floor(index.length / perCard);
  const out = new index.constructor(Math.min(cards, Math.max(0, n)) * perCard);
  let w = 0, kept = 0;
  for (let i = 0; i < cards && kept < n; i++) {
    if (covered && covered(roots[i * 3], roots[i * 3 + 1], roots[i * 3 + 2])) continue;
    out.set(index.subarray(i * perCard, (i + 1) * perCard), w);
    w += perCard;
    kept++;
  }
  return out.subarray(0, w);
}
