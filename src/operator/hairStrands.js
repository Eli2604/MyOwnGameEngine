import RULES from '../files/rules/hairStyles.json' with { type: 'json' };
import { groomAt } from '../sim/groom.js';
import { toHead, fromHead, fromHeadDir, SHELL_MAX, beardZone } from './hairBuild.js';
import { lcg } from '../sim/rng.js';
import { paintedZones, strongestAt, rootShade, scalpZoneSrc, scalpShare, baryOf, HAIR_ZONE_RULES } from './hairZones.js';
import { applyGuideEdits, guideSection, sectionTurn } from '../sim/hairGuideEdits.js';
import { bodyColliders, pushOut, depthIn, chainRest, chainSkin, heightSkin, hairSkin, headColliders, scalpLockGroups, knotGroup, lockRest } from './hairChains.js';
import { HAIR_ACC, hairPress } from '../sim/hairAccessories.js';

/**
 * Hair that hangs as hair (FEAT-289, WP-HAIR): long hair, a bob, curls, a tied tail as many fine cards (2–3 mm wide at the
 * root, a few strands each, thinning to the tips) grown from the scalp of the head he wears (the ICT head's own skin within
 * its hairline, or the sculpted head's scalp), in locks (a guide and the cards drawn in to it towards the tip), lying in
 * layers over the skull (a field of the head's own radius by direction: on it, never through it), kept to the sides of
 * the face, and falling onto the neck, shoulders and back (the body's capsules from human.rig.json's ragdoll: resting on
 * them, never through). And the beard grown from the ICT head's own skin (jaw, chin, cheeks, upper lip) clear of the lips
 * and ending before the ears, on the head's own vertices so it moves with the jaw. Its numbers: src/files/rules/hairStyles.json.
 * Pure (no three.js): operator/hairGroom.js makes the meshes.
 *
 *   strandStyle(name)                      → the style's data (a style that hangs as strands) or null
 *   scalpMask(h)                           → 0..1 where hair grows on a head (head-local m)
 *   skullField(H, keep)                    → { at(h) } the head's radius by direction (head-local)
 *   strandArrays(src, G, style, o)         → the cards' arrays (as hairBuild.js cardArrays: attrs, index, userData)
 *   tiePlaces(C, ties, braidAxes, len)     → where a hair tie sits on a tied style (FEAT-459): [{ c, z, R }] head-local
 *   bodyCapsules(ragdoll)                  → the capsules the hair rests on (figure space, the bind)
 *   ictBeardMask(h, B, jawLine, zone)      → 0..1 where the beard grows on the ICT head (head-local m; its line soft over edge.band, a style's zone)
 *   beardEdge(m)                           → [density, length] shares out to the beard's line (FEAT-357)
 *   ictBeardArrays(H, P, N, I, n, G)       → the beard's per-vertex fields over the ICT head's own vertices, its index
 */
export const HAIR_RULES = RULES;
export const STRAND_STYLES = RULES.styles;
export const strandStyle = (name) => RULES.styles[name] ?? null;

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
/** A table [[x, y], …] read at x (linear, held at its ends). */
export function tableAt(T, x) {
  if (x <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (x <= T[i][0]) return T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (x - T[i - 1][0])) / (T[i][0] - T[i - 1][0]);
  return T.at(-1)[1];
}

/* ---------- where it grows ---------- */
/** How much a head-local point is the scalp's (its hairline by the angle round the head, a gap round the ears). */
export function scalpMask(h, L = RULES.hairline) {
  const az = Math.abs(Math.atan2(h[0], h[2]));
  const m = sstep(-L.soft, L.soft, h[1] - tableAt(L.y, az));
  const E = L.ears;
  const ear = sstep(E.x - 0.008, E.x, Math.abs(h[0])) * sstep(E.y[0] - 0.01, E.y[0], h[1]) * (1 - sstep(E.y[1], E.y[1] + 0.01, h[1])) * sstep(E.z[0] - 0.01, E.z[0], h[2]) * (1 - sstep(E.z[1], E.z[1] + 0.01, h[2]));
  return m * (1 - ear);
}

/**
 * The head's radius by direction from its middle (head-local): bins of azimuth and elevation, each the furthest of the
 * head's vertices in it, holes filled from their neighbours, then each bin the largest of its own and its neighbours' (the
 * field never inside the skin between two bins). H head-local positions, keep(i) the skin's. at(h) → the radius there.
 * grow (WP-HAIRLINE): the neighbours a bin takes the largest of (1: as always; 0: none, the skin's own radius by direction,
 * which the close rung's scalp strands lie on: the grown field stands 7-9 mm over the skin at the temples).
 */
/** The ICT head's skull as the hair lies over it (its skin above collide.skullBelow, head-local y: the neck's flaring foot left to the body's capsules). */
export const ictSkull = (H, skinEnd, C = RULES.collide) => skullField(H, (i) => i < skinEnd && H[i * 3 + 1] > C.skullBelow);
export function skullField(H, keep, n = H.length / 3, nA = 64, nE = 32, grow = 1) {
  let R = new Float32Array(nA * nE).fill(-1);
  const bin = (x, y, z, r) => {
    const a = Math.floor(((Math.atan2(x, z) / (2 * Math.PI) + 1) % 1) * nA) % nA;
    const e = Math.min(nE - 1, Math.floor((Math.asin(clamp(y / r, -1, 1)) / Math.PI + 0.5) * nE));
    return e * nA + a;
  };
  for (let i = 0; i < n; i++) {
    if (keep && !keep(i)) continue;
    const x = H[i * 3], y = H[i * 3 + 1], z = H[i * 3 + 2], r = Math.hypot(x, y, z);
    if (r < 1e-4 || r > 0.26) continue;
    const b = bin(x, y, z, r);
    if (r > R[b]) R[b] = r;
  }
  for (let pass = 0; pass < nA; pass++) {
    let left = 0;
    const out = R.slice();
    for (let e = 0; e < nE; e++)
      for (let a = 0; a < nA; a++) {
        if (R[e * nA + a] >= 0) continue;
        let s = 0, c = 0;
        for (const [de, da] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const ee = e + de;
          if (ee < 0 || ee >= nE) continue;
          const v = R[ee * nA + ((a + da + nA) % nA)];
          if (v >= 0) (s += v), c++;
        }
        if (c) out[e * nA + a] = s / c;
        else left++;
      }
    R = out;
    if (!left) break;
  }
  const D = R.slice();
  for (let e = 0; e < nE; e++)
    for (let a = 0; a < nA; a++) {
      let m = R[e * nA + a];
      for (let de = -grow; de <= grow; de++)
        for (let da = -grow; da <= grow; da++) {
          const ee = e + de;
          if (ee >= 0 && ee < nE) m = Math.max(m, R[ee * nA + ((a + da + nA) % nA)]);
        }
      D[e * nA + a] = m;
    }
  return {
    R: D,
    at(h) {
      const r = Math.hypot(h[0], h[1], h[2]) || 1e-6;
      const fa = ((Math.atan2(h[0], h[2]) / (2 * Math.PI) + 1) % 1) * nA - 0.5, fe = clamp((Math.asin(clamp(h[1] / r, -1, 1)) / Math.PI + 0.5) * nE - 0.5, 0, nE - 1.001);
      const a0 = Math.floor(fa), ta = fa - a0, e0 = Math.floor(fe), te = fe - e0;
      const A0 = (a0 + nA) % nA, A1 = (a0 + 1 + nA) % nA, E1 = Math.min(nE - 1, e0 + 1);
      return (D[e0 * nA + A0] * (1 - ta) + D[e0 * nA + A1] * ta) * (1 - te) + (D[E1 * nA + A0] * (1 - ta) + D[E1 * nA + A1] * ta) * te;
    },
  };
}

/* ---------- what it rests on ---------- */
/** The colliders the hair falls onto (figure space, bind: hairChains.js bodyColliders: the ragdoll's parts, the torso fitted to the back). */
export const bodyCapsules = (ragdoll, C = RULES.collide) => bodyColliders(ragdoll, C);
/** p (figure space) pushed out of each collider by pad. → whether it moved. */
export function outOfCapsules(p, caps, pad) {
  let moved = false;
  for (const c of caps) moved = pushOut(p, c, pad) || moved;
  return moved;
}
/** How far p (figure space) is inside the nearest collider (> 0 inside, m). */
export function insideCapsules(p, caps) {
  let worst = -Infinity;
  for (const c of caps) worst = Math.max(worst, depthIn(p, c));
  return worst;
}

/* ---------- the cards ---------- */
/** The comb at a root (head-local, before it is laid on the skin): away from the parting and down; the fringe off the face. */
export function combAt(S, h) {
  const P = S.cards.parting ?? { kind: 'centre', x: 0 };
  if (P.kind === 'back') return [-0.25 * h[0], -0.35, -1];
  const dx = h[0] - (P.x ?? 0), s = dx >= 0 ? 1 : -1;
  const front = sstep(0.03, 0.07, h[2]);
  const v = [s * (0.9 - 0.6 * sstep(0.02, 0.07, Math.abs(dx))), -0.8, h[2] > 0.01 ? -0.9 : -0.25];
  if (S.cards.fringe === 'side') (v[0] += s * 1.2 * front), (v[2] -= 0.2 * front);
  else (v[2] -= 1.2 * front);
  return v;
}
/**
 * The cards' arrays. src: { P, N (figure space), I (index), tri(a, b, c) → how much of the triangle is scalp (0..1), H (its
 * head-local positions; else toHead of P), skull (skullField), caps (bodyCapsules), bones { head, neck, chest } (the
 * skeleton's indices) }; G the groom (its scalp's length, density, colours and brushes); style a strandStyle's name.
 * o: { seed, count, guides (FEAT-342: → { guides, collide, style, tris, rnd }, the lock guides alone for operator/hairCards.js) }.
 * (FEAT-374) The groom's guides edited by hand (G.guides, sim/hairGuideEdits.js) on its guides as grown: lengthened, their
 * points moved, their cards' width and cross-section; the cards follow them. The randoms are drawn as before the edits, so
 * a guide not edited is as it was. → { attrs (position, normal, aSide, aCard, skinIndex, skinWeight, aRoot, aTip), index, userData:
 * { cards, perCard, strands } } or null.
 * FEAT-418 stage 2b (WP-HAIRZONE2B): grown from the scalp's painted zones (operator/hairZones.js scalpZoneSrc): its triangles
 * by the scalp's grow (a receding hairline painted: none on the forehead), each guide the fields of the system growing most
 * on its triangle (the built-in scalp's, or a zone of his own: its length, density, colours; thick × its cards' width,
 * rootDark into its roots' colour), the count × the painted scalp's area against the unpainted one's (scalpShare); each
 * strand beside its guide (the close rung's detail) drawn only where its own root's system grows (hairZones.json
 * scalp.rootLeast). Nothing painted: exactly as before.
 * FEAT-459 (WP-HAIRACC): the hair accessories he wears pressing it (G.press: sim/hairAccessories.js pressOf, from his looks'
 * jewellery): under a band's or a clip's line every point (the guides', the cards', the strands': all through collide) held
 * to the skull plus the band's gap, rising out past its edges; round a tie the hair drawn in to its ring. Its places on a
 * tied style (tiePlaces: a ponytail's tie, a bun's base, each braid's end) given the cards' skin there as userData.ties
 * ([{ p, x, y, z (figure space at the bind), R, W (the skin: [[bone, weight]…]) }]: operator/hairGroom.js HairRig hangs the
 * tie there). Nothing worn: exactly as before.
 */
export function strandArrays(src, G, style, o = {}) {
  const S = strandStyle(style);
  src = scalpZoneSrc(src, G);
  const ZS = src.zones ?? null;
  const R = ZS ? ZS.sys[0].R : G?.regions?.scalp;
  if (!S || !R || (!ZS && R.dens <= 0)) return null;
  const C = S.cards, segs = C.segs, perV = (segs + 1) * 2, full = o.count ?? (ZS ? Math.max(1, Math.round(C.count * scalpShare(src, G, 0.05, 0.05))) : C.count);
  const { P, N, I } = src;
  const headOf = (i) => (src.H ? [src.H[i * 3], src.H[i * 3 + 1], src.H[i * 3 + 2]] : toHead(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
  const f = {};
  // the scalp's triangles by area × how much is scalp, where the groom's hair is long
  const tris = [];
  let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const m = src.tri(a, b, c);
    if (!(m > 0.05)) continue;
    const g = [0, 1, 2].map((k) => (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3);
    // (FEAT-418 stage 2b: the fields of the system growing most on it)
    const s = ZS ? ZS.best(a, b, c)[1] : 0;
    groomAt(G, ZS ? ZS.sys[s].R : R, g, f);
    if (f.len < 0.05 || f.dens < 0.05) continue;
    const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
    total += (Math.hypot(...cross(e1, e2)) / 2) * m * f.dens;
    tris.push(ZS ? [a, b, c, total, s] : [a, b, c, total]);
  }
  if (!tris.length) return null;
  const rnd = lcg((o.seed ?? 1) >>> 0 || 1);
  const pick = () => {
    const x = rnd() * total;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (tris[m][3] < x) lo = m + 1;
      else hi = m;
    }
    return tris[lo];
  };
  const root = () => {
    const T = pick(), [a, b, c] = T;
    let u = rnd(), v = rnd();
    if (u + v > 1) (u = 1 - u), (v = 1 - v);
    const w = 1 - u - v, ha = headOf(a), hb = headOf(b), hc = headOf(c);
    const r = {
      h: [0, 1, 2].map((k) => ha[k] * w + hb[k] * u + hc[k] * v),
      p: [0, 1, 2].map((k) => P[a * 3 + k] * w + P[b * 3 + k] * u + P[c * 3 + k] * v),
      n: norm([0, 1, 2].map((k) => N[a * 3 + k] * w + N[b * 3 + k] * u + N[c * 3 + k] * v)),
    };
    // (FEAT-418 stage 2b: its system, and the built-in's formula at the root: a card beside it looks its own root up)
    if (ZS) (r.s = T[4]), (r.def = baryOf(ZS.def, a, b, c, w, u, v));
    return r;
  };
  const pad0 = C.layers[0], pad1 = C.layers[1], bodyPad = RULES.collide.pad, F = RULES.collide.face;
  // (FEAT-459: the hair accessories' press: none worn, none)
  const press = G?.press?.length ? hairPress(G.press) : null;
  // (the head's frame at the root, figure ↔ head-local: the ICT head's shape is turned back to the body's down the neck,
  // so its head-local is read from its own positions at the root and the path is walked in the head's frame above the neck)
  const collide = (h, pad, side) => {
    for (let it = 0; it < 3; it++) if (!collideOnce(h, pad, side)) break;
    return h;
  };
  // (→ whether it moved: the skull, the face's guard and the capsules pushing one another back, done again till none moves)
  const collideOnce = (h, pad, side) => {
    let moved = false;
    const r = Math.hypot(h[0], h[1], h[2]), sk = src.skull.at(h);
    // (FEAT-459: under a band's or a clip's line no farther out than its press allows, nor held off the skull past it)
    const lim = press ? press.radial(h, sk) : Infinity, want = Math.min(sk + pad, lim);
    if (r < want - 1e-5) moved = true;
    if (r < want && r > 1e-6) for (let k = 0; k < 3; k++) h[k] *= want / r;
    else if (r > lim) {
      // (the limit eases off with the distance from its line, which shrinks as the point comes in: brought in till it holds)
      if (r > lim + 1e-5) moved = true;
      let rr = r, L = lim;
      for (let it = 0; it < 6 && rr > L; it++) {
        for (let k = 0; k < 3; k++) h[k] *= L / rr;
        rr = L;
        L = press.radial(h, src.skull.at(h));
      }
    }
    // (the face's guard: in front of the cheeks, below the brows, kept to the face's sides)
    if (h[2] > F.z && h[1] < F.y && Math.abs(h[0]) < F.x) {
      const k = sstep(F.y, F.y - 0.02, h[1]);
      h[0] = (h[0] >= 0 ? 1 : -1) * (Math.abs(h[0]) + (F.x - Math.abs(h[0])) * k);
      if (Math.abs(h[0]) < 1e-4) h[0] = side * F.x * k;
    }
    const p = fromHead(h);
    if (outOfCapsules(p, src.caps, bodyPad + pad)) {
      const q = toHead(...p);
      for (let k = 0; k < 3; k++) h[k] = q[k];
      moved = true;
    }
    // (FEAT-459: drawn in through a tie's ring)
    if (press?.ties.length && press.ring(h)) moved = true;
    return moved;
  };
  const tie = C.tie ?? null, ties = C.ties ?? (tie ? [tie] : null), tied = !!ties;
  // (WP-HAIR3: a braid's axis a tie, shared by its strands: hanging from the tie, kept off the body by the plait's width)
  const braidAxes = C.braid ? ties.map((t) => braidAxis(t, C, collide)) : null;
  // (FEAT-459: a tie worn: where it sits on this style, its ring pressing the hair through it from here on)
  const tieAt = press?.tie && tied ? tiePlaces(C, ties, braidAxes, R.len ?? S.groom?.len ?? 0.3) : null;
  if (tieAt) press.setTies(tieAt);
  /** A path (head-local points, segs + 1) from a root, for len (m), its layer's pad, glen its groom's length (a braid's plaited share). */
  const walk = (r, len, pad, glen = len) => {
    const pts = [];
    const nh = norm(r.h);
    let h = r.h.map((x, k) => x + nh[k] * 0.002);
    let c = combAt(S, r.h);
    const dn = dot(c, nh);
    c = norm(c.map((x, k) => x - nh[k] * dn));
    let d = norm(c.map((x, k) => x * 0.85 + nh[k] * 0.15));
    pts.push(h.slice());
    const side = r.h[0] >= 0 ? 1 : -1;
    const g = GRAVITY_H;
    if (tied && (C.knot || C.braid)) return tiedWalk(r, h, len, glen, pts, side, pad);
    if (tie) {
      // to the tie over the scalp, then hanging from it
      const toTie = Math.hypot(tie[0] - h[0], tie[1] - h[1], tie[2] - h[2]);
      const tieSeg = Math.max(2, Math.min(segs - 3, Math.round((toTie / Math.max(len, toTie + 0.05)) * segs)));
      const off = [(rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.012, (rnd() - 0.5) * 0.014];
      const h0 = h.slice();
      for (let s = 1; s <= tieSeg; s++) {
        const q = s / tieSeg;
        h = h0.map((x, k) => x + (tie[k] + off[k] * q - x) * q);
        h = collide(h, pad * (1 - q) + 0.002, side);
        pts.push(h.slice());
      }
      d = norm([0, -0.35, -1]);
      const ds = Math.max(0.01, (len - toTie) / (segs - tieSeg));
      for (let s = tieSeg + 1; s <= segs; s++) {
        d = norm(d.map((x, k) => x + g[k] * C.gravity));
        const prev = pts.at(-1);
        h = prev.map((x, k) => x + d[k] * ds);
        h = collide(h, 0.002, side);
        pts.push(h.slice());
        d = norm(h.map((x, k) => x - prev[k]));
      }
      return pts;
    }
    const ds = len / segs;
    for (let s = 1; s <= segs; s++) {
      const prev = pts.at(-1);
      d = norm(d.map((x, k) => x + g[k] * C.gravity * (0.5 + s / segs)));
      h = prev.map((x, k) => x + d[k] * ds);
      h = collide(h, pad, side);
      // (the length kept: back along the step to ds, and out again)
      const st = norm(h.map((x, k) => x - prev[k]));
      h = collide(prev.map((x, k) => x + st[k] * ds), pad, side);
      pts.push(h.slice());
      d = norm(h.map((x, k) => x - prev[k]));
    }
    return pts;
  };
  /** (WP-HAIR3) a bun's, an updo's or a braid's path: over the scalp to its tie (the nearer of two by the root's side), then coiled or plaited. */
  const tiedWalk = (r, h, len, glen, pts, side, pad) => {
    const T = ties.length > 1 ? ties[r.h[0] >= 0 ? 0 : 1] : ties[0];
    const toTie = Math.hypot(T[0] - h[0], T[1] - h[1], T[2] - h[2]);
    const tieSeg = Math.max(2, Math.min(segs - 4, Math.round((toTie / Math.max(len, toTie + 0.05)) * segs)));
    const off = [(rnd() - 0.5) * 0.016, (rnd() - 0.5) * 0.01, (rnd() - 0.5) * 0.012];
    const h0 = h.slice();
    let q = h;
    for (let s = 1; s <= tieSeg; s++) {
      const t = s / tieSeg;
      q = collide(h0.map((x, k) => x + (T[k] + off[k] * t - x) * t), pad * (1 - t) + 0.002, side);
      pts.push(q.slice());
    }
    const rest = Math.max(0.01, len - toTie), n2 = segs - tieSeg;
    if (C.knot) {
      const K = C.knot, a = norm(K.axis), e1 = norm(Math.abs(a[1]) > 0.95 ? cross(a, [1, 0, 0]) : cross([0, 1, 0], a)), e2 = cross(a, e1);
      const lat = K.lat[0] + (K.lat[1] - K.lat[0]) * rnd(), th0 = rnd() * 2 * Math.PI, rho = K.r * Math.cos(lat), up = K.r * Math.sin(lat);
      const Th = Math.min(rest / Math.max(rho, 0.004), K.turns * 2 * Math.PI), rd = norm(K.rollDir ?? [0, -1, 0]);
      for (let s = 1; s <= n2; s++) {
        const t = s / n2, th = th0 + Th * t, c = [0, 1, 2].map((k) => T[k] + a[k] * K.out + rd[k] * K.roll * t);
        const p = [0, 1, 2].map((k) => c[k] + (e1[k] * Math.cos(th) + e2[k] * Math.sin(th)) * rho + a[k] * up);
        pts.push(collide(p, 0.002, side).slice());
      }
      return pts;
    }
    // a braid: three strands round the plait's axis (a figure of eight: across by sin, out by half sin 2), a loose tuft past its end
    const B = C.braid, X = braidAxes[ties.length > 1 && r.h[0] < 0 ? 1 : 0], k3 = Math.min(2, Math.floor(rnd() * 3)) * ((2 * Math.PI) / 3);
    const jx = (rnd() - 0.5) * 0.5, jz = (rnd() - 0.5) * 0.5, tuft = [(rnd() - 0.5) * 2, (rnd() - 0.5) * 2];
    const endS = B.end * Math.max(0.02, glen - toTie);
    for (let s = 1; s <= n2; s++) {
      const sa = (rest * s) / n2, A = X.at(sa), th = (2 * Math.PI * sa) / B.pitch + k3;
      const w = B.w * (1 - B.taper * Math.min(1, sa / endS)), loose = sstep(endS, endS + 0.04, sa);
      const ox = (Math.sin(th) + jx * 0.5) * w * (1 - loose) + tuft[0] * B.tuft * loose * Math.min(1, (sa - endS) / 0.05);
      const oz = (0.5 * Math.sin(2 * th) + jz * 0.5) * w * (1 - loose) + tuft[1] * B.tuft * 0.5 * loose * Math.min(1, (sa - endS) / 0.05);
      const p = [0, 1, 2].map((k) => A.p[k] + A.e1[k] * ox + A.e2[k] * oz);
      pts.push(collide(p, 0.001, side).slice());
    }
    return pts;
  };
  // (FEAT-495, WP-SCRIPTRUN3: a soft long wave along a loose wavy style's locks, hairStyles.json softWave: the lock waved across
  // it and out from the head, eased in below its top, its phase by its root's place round the head; each point kept off the head
  // and body again)
  const SW = RULES.softWave, waveOn = !!SW && !tied && (C.curl?.amp ?? 0) >= SW.styleAmp && (C.curl?.wave ?? 0) < SW.maxWave;
  const softWave = (L, curl) => {
    const amp = SW.amp * clamp(curl / SW.full), n = L.pts.length - 1;
    if (!(amp > 0) || n < 2) return;
    const side = L.r.h[0] >= 0 ? 1 : -1, ph = Math.atan2(L.r.h[0], L.r.h[2]) * SW.around + (L.phase - Math.PI) * SW.jitter;
    const P0 = L.pts.map((q) => q.slice());
    for (let s = 1; s <= n; s++) {
      const u = s / n, a = u * L.len, k = sstep(SW.from, SW.from + SW.ease, u);
      if (!(k > 0)) continue;
      const q = P0[s], dd = norm(q.map((x, m) => x - P0[s - 1][m])), out = norm([q[0], 0, q[2]]);
      const od = dot(out, dd), o = norm(out.map((x, m) => x - dd[m] * od)), sd = norm(cross(dd, o));
      const w = amp * k * Math.sin((a / SW.wavelength) * 2 * Math.PI + ph);
      const p = q.map((x, m) => x + (o[m] * SW.out + sd[m] * (1 - SW.out)) * w);
      L.pts[s] = collide(p, L.pad, side);
    }
  };
  // the locks: a guide each, its cards round it
  const nLocks = tied ? full : Math.max(1, Math.round(full / C.locks));
  const guides = [];
  for (let g = 0; g < nLocks; g++) {
    const r = root();
    const Y = ZS ? ZS.sys[r.s] : null;
    groomAt(G, Y ? Y.R : R, r.p, f);
    const len = f.len * (1 + C.lenJitter);
    const crown = sstep(-0.04, 0.11, r.h[1]);
    const pad = pad0 + (pad1 - pad0) * clamp(crown * 0.8 + rnd() * 0.3);
    const L = { r, len, pad, pts: walk(r, len, pad, f.len), phase: rnd() * Math.PI * 2, root: f.root ?? [0.23, 0.16, 0.11], tip: f.tip ?? f.root ?? [0.23, 0.16, 0.11], glen: f.len };
    // (FEAT-495, WP-SCRIPTRUN3: a loose wavy style's lock waved along its length as a whole: softWave)
    if (waveOn) softWave(L, f.curl ?? 0);
    // (FEAT-418 stage 2b: a zone's own thickness and root darkening)
    if (Y?.look) (L.root = rootShade(L.root, Y.look.rootDark)), (L.thick = Y.look.thick);
    guides.push(L);
  }
  // (FEAT-374: the guides edited by hand, kept off the head and body as grown)
  if (G.guides?.length) applyGuideEdits(guides, G.guides, collide);
  // (WP-HAIR3: the chains the hair that hangs is skinned to, from the guides as grown and edited: hairChains.js; none where nothing hangs)
  // (WP-HAIRCHAINS: a style whose sim.ring is false (a bob) hangs on its locks alone)
  const onChains = src.bones?.nFig != null && src.chains !== false, ringOn = S.sim?.ring !== false;
  const figPolys = onChains ? guides.map((L) => L.pts.map((q) => fromHead(q))) : null;
  const chains = onChains && ringOn ? chainRest(figPolys, src.caps) : null;
  // (WP-HAIRCHAINS: the hair hanging above the ring (a fringe, a bob's sides) on locks rooted on the head, a bun's or an updo's
  // coil on one from its tie; hairChains.js lockRest, kept off the skull and the chin's neck too)
  const locks = onChains ? scalpLocks(figPolys, C, ringOn, src.caps) : null;
  const skinOf = chains || locks ? (q) => hairSkin(q, chains, locks, src.bones) : (q) => heightSkin(q, src.bones);
  // (FEAT-459: the tie's places in figure space, each skinned as the hair there: it rides the head, the chains or the knot's lock)
  const tiesOut = tieAt && src.bones ? tieAt.map((t) => tieFrame(t, skinOf)) : null;
  // (FEAT-342, AAA A7: the guides alone, for the clump cards of operator/hairCards.js: head-local paths, the style, how a point is kept off the head and body)
  if (o.guides) return { guides, collide, style: S, tris, rnd, chains, locks, skinOf: src.bones ? skinOf : null, ties: tiesOut };
  const nv = full * perV;
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), sideA = new Float32Array(nv * 3), card = new Float32Array(nv * 4);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), c0 = new Uint8Array(nv * 3), c1 = new Uint8Array(nv * 3);
  const idx = new (nv > 65535 ? Uint32Array : Uint16Array)(full * segs * 6);
  const curl = C.curl ?? { amp: 0, wave: 0, from: 0 };
  const pts = Array.from({ length: segs + 1 }, () => [0, 0, 0]);
  let ii = 0;
  for (let k = 0; k < full; k++) {
    const L = guides[tied ? k : k % nLocks];
    // (FEAT-374: its guide's cross-section, its place in the lock)
    const X = L.section ? guideSection(L.section) : null, ord = tied ? 0 : Math.floor(k / nLocks), wK = (L.wK ?? 1) * (X?.widthK ?? 1) * (L.thick ?? 1);
    let gone = false;
    // (this card's place in its lock: round the guide's root on the scalp, drawn in to it towards the tip)
    const own = tied || k < nLocks;
    const spread = own ? [0, 0, 0] : [(rnd() - 0.5) * 0.012, (rnd() - 0.5) * 0.01, (rnd() - 0.5) * 0.012];
    const lf = (1 - C.lenJitter * rnd() * 2 + C.lenJitter) / (1 + C.lenJitter);
    const ph = L.phase + (rnd() - 0.5) * 0.6;
    const amp = curl.amp * (0.7 + 0.6 * rnd());
    const len = L.len * Math.min(1, lf);
    for (let s = 0; s <= segs; s++) {
      // the guide's polyline read at this card's share of its length
      const u = (s / segs) * Math.min(1, lf) * segs, j = Math.min(segs - 1, Math.floor(u)), t = u - j;
      const a = L.pts[j], b = L.pts[j + 1];
      const q = [0, 1, 2].map((m) => a[m] + (b[m] - a[m]) * t);
      const tt = s / segs, keep = 1 - C.clump * sstep(0.1, 1, tt);
      for (let m = 0; m < 3; m++) q[m] += spread[m] * keep;
      // a curl about the lock's line
      if (amp > 0) {
        const dd = norm(s < segs ? [0, 1, 2].map((m) => L.pts[Math.min(segs, j + 1)][m] - a[m]) : [0, 1, 2].map((m) => b[m] - a[m]));
        const out = norm(q);
        const sd = norm(cross(dd, out)), fn = cross(sd, dd), ang = ph + tt * len * curl.wave * 2 * Math.PI, w = amp * sstep(curl.from, curl.from + 0.15, tt);
        for (let m = 0; m < 3; m++) q[m] += (sd[m] * Math.cos(ang) + fn[m] * Math.sin(ang)) * w;
      }
      // (its root on the skin beside the guide's: as high over the skull's field there as the guide's root is over it at its own)
      if (s === 0 && !own) {
        const g0 = L.pts[0], want = Math.hypot(...g0) + src.skull.at(q) - src.skull.at(g0), r = Math.hypot(...q) || 1;
        for (let m = 0; m < 3; m++) q[m] *= want / r;
        // (FEAT-418 stage 2b: none where its own root's system does not grow: no strand off a painted-out cap)
        if (ZS && ZS.at(q, L.r.def, L.r.s) < ZS.least) gone = true;
      }
      const c = s === 0 ? q : collide(q, L.pad * (0.6 + 0.4 * keep), L.r.h[0] >= 0 ? 1 : -1);
      const fp = fromHead(c);
      for (let m = 0; m < 3; m++) pts[s][m] = fp[m];
    }
    // the ribbon: across the card (facing out from the head's middle), tapering
    const base = k * perV;
    const hc = fromHead([0, 0, -0.01]);
    for (let s = 0; s <= segs; s++) {
      const q = pts[s];
      const dd = norm(s < segs ? q.map((x, m) => pts[s + 1][m] - x) : q.map((x, m) => x - pts[s - 1][m]));
      const out = norm([q[0] - hc[0], (q[1] - hc[1]) * 0.25, q[2] - hc[2]]);
      let sd = cross(dd, out);
      if (Math.hypot(...sd) < 1e-4) sd = cross(dd, [1, 0, 0]);
      sd = norm(sd);
      const fn = norm(cross(sd, dd));
      const tt = s / segs, wdt = gone ? 0 : (C.width[0] + (C.width[1] - C.width[0]) * tt) * wK;
      // (FEAT-374: the card turned about the lock's line by its cross-section: crossed cards a round lock, twisting a ribbon; its normal the outward one)
      const ta = X ? sectionTurn(X, ord, tt) : 0;
      if (ta) sd = norm(sd.map((x, m) => x * Math.cos(ta) + fn[m] * Math.sin(ta)));
      const W = skinOf(q);
      for (let e = 0; e < 2; e++) {
        const vi = base + s * 2 + e;
        pos.set(q, vi * 3);
        nrm.set(fn, vi * 3);
        sideA.set([sd[0] * wdt, sd[1] * wdt, sd[2] * wdt], vi * 3);
        card.set([tt, e, k / full, len], vi * 4);
        for (let j = 0; j < 4; j++) (si[vi * 4 + j] = W[j]?.[0] ?? 0), (sw[vi * 4 + j] = W[j] ? W[j][1] : 0);
        for (let j = 0; j < 3; j++) (c0[vi * 3 + j] = Math.round(L.root[j] * 255)), (c1[vi * 3 + j] = Math.round(L.tip[j] * 255));
      }
      if (s < segs) {
        const v0 = base + s * 2;
        idx.set([v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2], ii);
        ii += 6;
      }
    }
  }
  const attrs = { position: [pos, 3, false], normal: [nrm, 3, false], aSide: [sideA, 3, false], aCard: [card, 4, false], skinIndex: [si, 4, false], skinWeight: [sw, 4, false], aRoot: [c0, 3, true], aTip: [c1, 3, true] };
  return { attrs, index: idx, userData: { cards: full, perCard: segs * 6, strands: C.strands, style, chains, locks, ...(tiesOut ? { ties: tiesOut } : {}) } };
}
/** (the way a ponytail's tail leaves its tie: the walk's own) */
const TAIL_DIR = norm([0, -0.35, -1]);
/**
 * (FEAT-459, WP-HAIRACC) Where a hair tie sits on a tied style (head-local; src/files/rules/hairAccessories.json ties): a
 * ponytail's tie moved down its tail, a bun's or an updo's tie moved out along its knot's axis, each braid's end (its plaited
 * share of the groom's length len less ties.braid.toTie, on its axis). → [{ c, z (along the hair through it), R (its radius
 * there) }].
 */
export function tiePlaces(C, ties, braidAxes, len) {
  const T = HAIR_ACC.ties;
  if (C.knot) {
    const a = norm(C.knot.axis), t = ties[0];
    return [{ c: t.map((v, k) => v + a[k] * T.knot.along), z: a, R: T.knot.R }];
  }
  if (C.braid && braidAxes) {
    const s = C.braid.end * Math.max(0.02, len - T.braid.toTie);
    return braidAxes.map((X) => {
      const A = X.at(s), a = X.at(Math.max(0, s - 0.005)).p, b = X.at(s + 0.005).p;
      return { c: A.p.slice(), z: norm(b.map((v, k) => v - a[k])), R: T.braid.R };
    });
  }
  const t = ties[0];
  return [{ c: t.map((v, k) => v + TAIL_DIR[k] * T.tail.along), z: TAIL_DIR.slice(), R: T.tail.R }];
}
/** (FEAT-459) A tie's place in figure space at the bind (z along the hair, x and y across), skinned as the hair there (skinOf). */
function tieFrame(t, skinOf) {
  const p = fromHead(t.c), z = norm(fromHeadDir(t.z));
  let x = cross([0, 1, 0], z);
  if (Math.hypot(...x) < 1e-3) x = cross([1, 0, 0], z);
  x = norm(x);
  return { p, x, y: cross(z, x), z, R: t.R, W: skinOf(p).filter((w) => w && w[1] > 0).map((w) => [w[0], w[1]]) };
}
/**
 * (WP-HAIR3) A braid's axis from its tie (head-local): first along braid.hang (x by the tie's side), turning down under the
 * style's gravity, kept off the head and body by the plait's width (collide), in steps of braid.step. → { at(s) → { p, e1
 * (across the plait), e2 (out from the body) } } at s m from the tie.
 */
/**
 * (WP-HAIRCHAINS) The scalp's locks (hairChains.js lockRest): the guides (figure space) that miss the ring (all of them where
 * ringOn is false: a bob) binned into a fringe and locks, a bun's or an updo's coil one chain from its tie (a tied style has no
 * other locks); kept off the body's colliders (caps) and the skull's and the chin's (headColliders). null: none.
 */
export function scalpLocks(polys, C, ringOn, caps = []) {
  const centre = fromHead([0, 0, 0]);
  let groups;
  if (C.knot && C.tie) {
    const a = fromHeadDir(C.knot.axis), al = Math.hypot(...a) || 1, rd = fromHeadDir(C.knot.rollDir ?? [0, -1, 0]), rl = Math.hypot(...rd) || 1;
    groups = [knotGroup(fromHead(C.tie), a.map((x) => x / al), rd.map((x) => (x / rl) * (C.knot.roll ?? 0)), C.knot)];
  } else if (C.tie || C.ties) groups = [];
  else groups = scalpLockGroups(polys, { ring: ringOn, centre: [centre[0], centre[2]] });
  return groups.length ? lockRest(groups, [...(caps ?? []), ...headColliders(fromHead, fromHeadDir)]) : null;
}
function braidAxis(T, C, collide) {
  const B = C.braid, side = T[0] >= 0 ? 1 : -1, ds = B.step, n = Math.ceil(1.2 / ds);
  let d = norm([B.hang[0] * side, B.hang[1], B.hang[2]]);
  const P = [T.slice()];
  for (let s = 1; s <= n; s++) {
    d = norm(d.map((x, k) => x + GRAVITY_H[k] * C.gravity * (ds / 0.02)));
    const prev = P.at(-1);
    const h = collide(prev.map((x, k) => x + d[k] * ds), B.w + 0.002, side);
    P.push(h);
    d = norm(h.map((x, k) => x - prev[k]));
  }
  const F = P.map((p, i) => {
    const t = norm(P[Math.min(n, i + 1)].map((x, k) => x - P[Math.max(0, Math.min(n, i + 1) - 1)][k]));
    const out = norm([p[0], p[1] * 0.25, p[2] + 0.01]);
    let e1 = cross(t, out);
    if (Math.hypot(...e1) < 1e-4) e1 = cross(t, [1, 0, 0]);
    e1 = norm(e1);
    return { p, e1, e2: cross(e1, t) };
  });
  return {
    at(s) {
      const x = Math.max(0, Math.min(n - 1e-6, s / ds)), i = Math.floor(x), t = x - i, a = F[i], b = F[i + 1];
      return { p: a.p.map((v, k) => v + (b.p[k] - v) * t), e1: a.e1, e2: a.e2 };
    },
  };
}
/** Gravity (figure -y) in the head's frame. */
const GRAVITY_H = (() => {
  const a = toHead(0, 0, 0), b = toHead(0, -1, 0);
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
})();

/* ---------- the beard on the ICT head ---------- */
/** The lips' ellipse at a head-local point: < 0 inside, in metres outside (roughly), with its clear gap taken off. */
export function lipDistance(h, B = RULES.beard) {
  const L = B.lips, ry = h[1] >= L.y ? L.up : L.down;
  const e = Math.hypot(h[0] / L.x, (h[1] - L.y) / ry);
  return (e - 1) * Math.min(L.x, ry) - L.clear;
}
/**
 * Where the beard grows on the ICT head (head-local m, at rest): below its top line, out of the lips, in front of the ears,
 * down under the jaw to the neck. 0..1. FEAT-357: its line on the cheeks and under the jaw falls off over edge.band (0.6 of
 * it inside the line: a soft natural edge, not a shell's outline); zone: a style's (beardZone: the moustache's).
 */
export function ictBeardMask(h, B = RULES.beard, jawLine = null, zone = null) {
  const ax = Math.abs(h[0]), s = B.soft, e = B.edge?.band ?? s * 2;
  if (h[2] < B.neck.z) return 0;
  // (under the nose the moustache's top line stays crisp; the band is the cheeks' and the neck's)
  const et = s + (e - s) * sstep(B.edge?.from?.[0] ?? 0.03, B.edge?.from?.[1] ?? 0.045, ax);
  const top = 1 - sstep(-et * 0.6, et * 0.4, h[1] - tableAt(B.top, ax));
  const lips = sstep(0, s, lipDistance(h, B));
  const ears = 1 - sstep(B.ears.x - s, B.ears.x, ax) * (1 - sstep(B.ears.z, B.ears.z + s, h[2]));
  const jaw = jawLine ? jawLine(h[2]) : -0.09;
  const neck = sstep(jaw - B.neck.under - e * 0.4, jaw - B.neck.under + e * 0.6, h[1]);
  const z = zone ? beardZone(h, zone, B) : 1;
  return top * lips * ears * neck * z;
}
/** (FEAT-357) The beard's edge at a mask value m: [its density's share, its length's]: thinning and shortening out to the line (hairStyles.json beard.edge). */
export function beardEdge(m, E = RULES.beard.edge) {
  const k = Math.max(0, Math.min(1, m));
  return [Math.pow(k, E.pow), E.lenMin + (1 - E.lenMin) * k];
}
/**
 * The beard over the ICT head's own vertices (FEAT-289): per vertex (all n: its geometry shares the head's live positions,
 * normals and skin, so it opens with the jaw) its fields as the shells read them (hairBuild.js shellArrays: aHairA,
 * aHairDir, aRoot, aTip), and an index of the triangles where it grows. H head-local at rest, P N figure space at rest, I the
 * head's index, n its vertices, skinEnd its skin's end; G the groom (its beard region). Near the lips the hairs are shorter,
 * so none reaches over them. null where none grows.
 * FEAT-418 (WP-HAIRZONE2A): with painted zones (operator/hairZones.js) each vertex takes the system growing most there: the
 * beard (its formula with its own zone's delta) or a user's zone of base beard (its mask, its fields, its rootDark baked into
 * the root's colour). Nothing painted: exactly as before.
 */
export function ictBeardArrays(H, P, N, I, n, skinEnd, G, { jawLine = null } = {}) {
  const R0 = G?.regions?.beard, Z = paintedZones(G, 'beard');
  const has0 = !!R0 && !(R0.len <= 0 || R0.dens <= 0);
  if (!has0 && !Z?.own.length) return null;
  const def = (h) => ictBeardMask(h, RULES.beard, jawLine, R0.zone);
  const w = new Float32Array(n), f = {};
  const A = new Float32Array(n * 4), D = new Float32Array(n * 4), C0 = new Uint8Array(n * 3), C1 = new Uint8Array(n * 3);
  let any = 0;
  for (let i = 0; i < skinEnd; i++) {
    const h = [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]];
    const [m, R, look] = Z ? strongestAt(Z, h, def, has0 ? R0 : null) : [def(h), R0, null];
    if (m < (Z ? HAIR_ZONE_RULES.grow : 0.02)) continue;
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    groomAt(G, R, p, f);
    if (f.len < 0.0008 || f.dens < 0.02) continue;
    // (by the lips: no longer than most of its way to them, so none lies over them; right at them none)
    // (FEAT-357: its own distance to them, the edge no longer shortening it there)
    const room = Math.max(0, lipDistance(h));
    const [ed, el] = beardEdge(m);
    const len = Math.min(f.len * el, SHELL_MAX, room * 0.7);
    if (len < 0.0005) continue;
    w[i] = m;
    any++;
    const nr = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
    let t = fromHeadDir([0, -1, 0.2]);
    const tn = dot(t, nr);
    t = norm(t.map((x, k) => x - nr[k] * tn));
    const cl = Math.hypot(...f.comb);
    if (cl > 0.02) {
      t = norm(t.map((x, k) => x * (1 - Math.min(1, cl)) + f.comb[k]));
      const d2 = dot(t, nr);
      t = norm(t.map((x, k) => x - nr[k] * d2));
    }
    const lie = Math.min(0.94, f.lie);
    const dir = norm(nr.map((x, k) => x * (1 - lie) + t[k] * lie));
    A.set([len, f.dens * ed, f.clump, f.curl], i * 4);
    D.set([dir[0], dir[1], dir[2], f.pat], i * 4);
    const root0 = f.root ?? [0.23, 0.16, 0.11], tip = f.tip ?? root0, root = rootShade(root0, look?.rootDark);
    for (let c = 0; c < 3; c++) (C0[i * 3 + c] = Math.round(root[c] * 255)), (C1[i * 3 + c] = Math.round(tip[c] * 255));
  }
  if (!any) return null;
  const idx = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (w[a] > 0 && w[b] > 0 && w[c] > 0) idx.push(a, b, c);
  }
  if (!idx.length) return null;
  return { attrs: { aHairA: [A, 4, false], aHairDir: [D, 4, false], aRoot: [C0, 3, true], aTip: [C1, 3, true] }, index: Uint32Array.from(idx), userData: { verts: any }, weight: w };
}
