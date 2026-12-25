import RULES from '../files/rules/hairCards.json' with { type: 'json' };
import { groomAt } from '../sim/groom.js';
import { lcg } from '../sim/rng.js';
import { toHead, fromHead, fromHeadDir, toHeadDir, browMask } from './hairBuild.js';
import { HAIR_RULES, strandStyle, strandArrays, combAt } from './hairStrands.js';

/**
 * A person's hair as cards made from the groom's guide strands (FEAT-342, AAA roadmap A7). Pure (no three.js):
 * operator/hairGroom.js makes the meshes, operator/hairCardMaterial.js their one material. Its numbers:
 * src/files/rules/hairCards.json; the step drawn by tier: render/quality.js figureLadder.hairCards.
 *  - **Clump cards**: each guide of hairStrands.js (a lock's centre line over the skull, onto the body) becomes 1–3
 *    ribbons along it, wide as the lock (~1.4 cm at the root, narrowing to the tip by the style's clump), facing out
 *    from the head (oriented across the clump), layered from the scalp out: the first at the guide's own layer, the
 *    second nearer the scalp, the third over them as the outer shell. A prefix by level (cards ordered card-of-guide
 *    first): one geometry for every level.
 *  - **The scalp's cap**: the scalp's own triangles where the groom has hair, lifted a millimetre off the skin, drawn
 *    opaque (strands combed along it in the shader), soft at the hairline: no skin shows through where hair grows.
 *  - **The strand atlas** (bakeStrandAtlas): the cards' pictures drawn from strands, made once at load (no file):
 *    alpha (coverage), depth (which strand is in front: the self-shadow), root-to-tip (along each strand's own length)
 *    and a per-strand id (its shade), `slots` pictures side by side.
 *  - **Brow cards** on the ICT head (browCardArrays): short cards rooted in the brows' arch (hairBuild.js browMask, on
 *    the ICT head's own skin), each hung on the skin vertex nearest its root (an anchor and an offset, so the brows
 *    follow the face's shapes as MakeHuman's do: operator/mhBrowsLashes.js).
 *
 *   cardLevel(tierLevel, mode)              → the level drawn (0 none) for figureLadder.hairCards and hairLod's mode
 *   levelRules(level)                       → the level's row of the rules (null for 0)
 *   clumpCardArrays(src, G, style, o)       → { attrs, index, userData: { cards, perCard, capIndex, guides, byLevel } } or null
 *   scalpCapArrays(src, G, style, o)        → the cap, and short hair's cards over it (attrs, index, userData) or null
 *   isCurly(style data)                     → its cards curly (the atlas's curly slots, twisting)
 *   bakeStrandAtlas(A)                      → { w, h, slots, firstCurly, data (RGBA8: alpha, depth, root-tip, id) }
 *   pixelCover(px, x, hw)                   → how much of pixel px a strand [x - hw, x + hw] covers
 *   browCardArrays(H, P, N, I, skinEnd, G)  → { attrs, index, anchor, offset, userData } or null
 */
export const CARD_RULES = RULES;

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

/** The highest level the rules have (ultra's). */
export const MAX_LEVEL = Math.max(...Object.keys(RULES.levels).map(Number));
/**
 * The level drawn: the tier's (figureLadder.hairCards) where the groom's level of detail draws strands; `far` (2) at
 * most in its shells' reach; in the painted reach none, but low's level 1 (opaque cards) where near (within hairNear ×
 * lowNear: the low tier never draws strands or shells).
 */
export function cardLevel(tierLevel, mode, near = false) {
  const t = Math.max(0, Math.min(MAX_LEVEL, Math.round(tierLevel ?? 0)));
  if (mode === 'strands') return t;
  if (mode === 'shells') return Math.min(RULES.far, t);
  return near && t === 1 ? 1 : 0;
}
export const levelRules = (level) => (level > 0 ? RULES.levels[String(Math.min(MAX_LEVEL, level))] ?? null : null);
/** The most cards a guide at any level (the geometry is built for it; a level draws a prefix). */
const MAX_PER_GUIDE = Math.max(...Object.values(RULES.levels).map((l) => l.perGuide));

/** A card's skin by its height (figure m, bind): the head above, the chest below, the neck between (hairStyles.json skin). */
function skinOf(q, B) {
  const SK = HAIR_RULES.skin;
  const wH = sstep(SK.head[0], SK.head[1], q[1]), wC = sstep(SK.chest[0], SK.chest[1], q[1]), wN = Math.max(0, 1 - wH - wC);
  const W = [[B.head, wH], [B.neck, wN], [B.chest, wC]].filter((e) => e[1] > 1e-4).sort((x, y) => y[1] - x[1]);
  const ws = W.reduce((x, e) => x + e[1], 0) || 1;
  return W.map((e) => [e[0], e[1] / ws]);
}

/** The arrays' writer: the layout every card geometry shares (position, normal, aSide, aCard, aLay, skin, colours). */
function writer(nv, ni) {
  const A = {
    pos: new Float32Array(nv * 3), nrm: new Float32Array(nv * 3), side: new Float32Array(nv * 3), card: new Float32Array(nv * 4), lay: new Float32Array(nv * 4),
    si: new Uint16Array(nv * 4), sw: new Float32Array(nv * 4), c0: new Uint8Array(nv * 3), c1: new Uint8Array(nv * 3),
    idx: new (nv > 65535 ? Uint32Array : Uint16Array)(ni), v: 0, i: 0,
  };
  A.vert = (p, n, s, c, l, skin, root, tip) => {
    const v = A.v++;
    A.pos.set(p, v * 3);
    A.nrm.set(n, v * 3);
    A.side.set(s, v * 3);
    A.card.set(c, v * 4);
    A.lay.set(l, v * 4);
    for (let j = 0; j < 4; j++) (A.si[v * 4 + j] = skin[j]?.[0] ?? 0), (A.sw[v * 4 + j] = skin[j]?.[1] ?? 0);
    for (let j = 0; j < 3; j++) (A.c0[v * 3 + j] = Math.round(clamp(root[j]) * 255)), (A.c1[v * 3 + j] = Math.round(clamp(tip[j]) * 255));
    return v;
  };
  A.done = () => ({
    position: [A.pos.subarray(0, A.v * 3), 3, false], normal: [A.nrm.subarray(0, A.v * 3), 3, false], aSide: [A.side.subarray(0, A.v * 3), 3, false],
    aCard: [A.card.subarray(0, A.v * 4), 4, false], aLay: [A.lay.subarray(0, A.v * 4), 4, false], skinIndex: [A.si.subarray(0, A.v * 4), 4, false],
    skinWeight: [A.sw.subarray(0, A.v * 4), 4, false], aRoot: [A.c0.subarray(0, A.v * 3), 3, true], aTip: [A.c1.subarray(0, A.v * 3), 3, true],
  });
  return A;
}

/* ---------- the scalp's cap ---------- */
/**
 * The cap's vertices and triangles into a writer (or counted): the scalp's triangles (src.tri > 0.05) where the groom's
 * scalp is at least cap.minLen long, each vertex lifted cap.lift along its normal, its opacity by the scalp mask
 * (src.mask(i), else the triangle's) through cap.edge, its comb (the style's, else back and down) as aSide's normal.
 */
function capInto(src, G, style, W) {
  const R = G?.regions?.scalp, CR = RULES.cap;
  if (!R || R.dens <= 0 || !(R.len >= CR.minLen)) return { verts: 0, tris: 0 };
  const { P, N, I } = src, S = strandStyle(style), f = {};
  const map = new Map();
  let tris = 0;
  const headOf = (i) => (src.H ? [src.H[i * 3], src.H[i * 3 + 1], src.H[i * 3 + 2]] : toHead(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
  const vOf = (i, m) => {
    let v = map.get(i);
    if (v !== undefined) return v;
    if (!W) return map.set(i, map.size).get(i);
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n = norm([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]), h = headOf(i);
    groomAt(G, R, p, f);
    let c = fromHeadDir(S ? combAt(S, h) : [0, -0.55, -0.85]);
    const cn = dot(c, n);
    c = norm(c.map((x, k) => x - n[k] * cn));
    const sd = norm(cross(c, n)).map((x) => x * 1e-3);
    const vm = src.mask ? src.mask(i) : m;
    const a = sstep(CR.edge[0], CR.edge[1], vm) * clamp(f.dens * 1.6);
    const root = f.root ?? [0.23, 0.16, 0.11];
    v = W.vert([p[0] + n[0] * CR.lift, p[1] + n[1] * CR.lift, p[2] + n[2] * CR.lift], n, sd, [0, 0.5, 0, 0], [0, 0, 1, a], [[src.bones?.head ?? 0, 1]], root, root);
    map.set(i, v);
    return v;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const m = src.tri(a, b, c);
    if (!(m > 0.05)) continue;
    const g = [0, 1, 2].map((k) => (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3);
    groomAt(G, R, g, f);
    if (f.len < CR.minLen || f.dens < 0.05) continue;
    const va = vOf(a, m), vb = vOf(b, m), vc = vOf(c, m);
    if (W) W.idx.set([va, vb, vc], W.i), (W.i += 3);
    tris++;
  }
  return { verts: map.size, tris };
}
/* ---------- short hair's cards ---------- */
/** The straight slots of the atlas, then the curly ones (atlas.curly.slots, the last): a slot of either kind for r in [0, 1). */
const CURLY_FROM = RULES.atlas.slots - (RULES.atlas.curly?.slots ?? 0);
const slotOf = (r, curly) => (curly && CURLY_FROM < RULES.atlas.slots ? CURLY_FROM + Math.min(RULES.atlas.slots - CURLY_FROM - 1, Math.floor(r * (RULES.atlas.slots - CURLY_FROM))) : Math.min(CURLY_FROM - 1, Math.floor(r * CURLY_FROM)));
/** Whether a style's cards are curly (its cards' curl at least curly.amp): the curly slots, the corkscrew. */
export const isCurly = (S) => !!S && (S.cards?.curl?.amp ?? 0) >= RULES.curly.amp;

/** The scalp's triangles where short hair grows (mask × density, area-weighted, a running total): null where none (stubble, bald). */
function shortTris(src, G) {
  const R = G?.regions?.scalp, SR = RULES.short;
  if (!R || !(R.dens > 0) || !(R.len >= SR.minLen)) return null;
  const { P, I } = src, f = {}, tris = [];
  let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const m = src.tri(a, b, c);
    if (!(m > 0.3)) continue;
    const g = [0, 1, 2].map((k) => (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3);
    groomAt(G, R, g, f);
    if (f.len < SR.minLen || f.dens < 0.05) continue;
    const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
    total += (Math.hypot(...cross(e1, e2)) / 2) * m * Math.min(1, f.dens);
    tris.push([a, b, c, total]);
  }
  return tris.length ? { tris, total } : null;
}
/**
 * One layer (pass c) of short hair's cards into a writer (or counted): each rooted on the scalp (area-weighted), lying away
 * from the crown's whorl (short.whorl) along the skin, or the groom's comb where brushed, rising off it by short.tilt ×
 * (1 − lie) and curving back down onto the layer under it; its length the groom's (± lenJitter), the outer layers a
 * little longer and further out (short.lift). → the cards written.
 */
function shortInto(src, G, T, c, W, rnd, segs) {
  const SR = RULES.short, R = G.regions.scalp, f = {};
  const n = Math.round(SR.count), perV = (segs + 1) * 2;
  if (!W) return n;
  const headOf = (i) => (src.H ? [src.H[i * 3], src.H[i * 3 + 1], src.H[i * 3 + 2]] : toHead(src.P[i * 3], src.P[i * 3 + 1], src.P[i * 3 + 2]));
  const { P, N } = src, curly = (R.curl ?? 0) >= 0.5;
  for (let k = 0; k < n; k++) {
    const x = rnd() * T.total;
    let lo = 0, hi = T.tris.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (T.tris[m][3] < x) lo = m + 1;
      else hi = m;
    }
    const [a, b, cc] = T.tris[lo];
    let u = rnd(), v = rnd();
    if (u + v > 1) (u = 1 - u), (v = 1 - v);
    const w0 = 1 - u - v;
    const p = [0, 1, 2].map((m) => P[a * 3 + m] * w0 + P[b * 3 + m] * u + P[cc * 3 + m] * v);
    const nF = norm([0, 1, 2].map((m) => N[a * 3 + m] * w0 + N[b * 3 + m] * u + N[cc * 3 + m] * v));
    const ha = headOf(a), hb = headOf(b), hc = headOf(cc);
    const h = [0, 1, 2].map((m) => ha[m] * w0 + hb[m] * u + hc[m] * v);
    const nh = norm(toHeadDir(nF));
    groomAt(G, R, p, f);
    // (away from the whorl along the skin; the groom's comb where brushed)
    let d = h.map((x2, m) => x2 - SR.whorl[m]);
    const cl = Math.hypot(...(f.comb ?? [0, 0, 0]));
    if (cl > 0.02) d = norm(d).map((x2, m) => x2 * (1 - Math.min(1, cl)) + toHeadDir(f.comb)[m] * 2);
    const dn = dot(d, nh);
    d = d.map((x2, m) => x2 - nh[m] * dn);
    if (Math.hypot(...d) < 1e-5) d = cross(nh, [1, 0, 0]);
    d = norm(d.map((x2) => x2 + (rnd() - 0.5) * 0.25 * Math.hypot(...d)));
    const dn2 = dot(d, nh);
    d = norm(d.map((x2, m) => x2 - nh[m] * dn2));
    const len = f.len * SR.len * (1 + (rnd() - 0.5) * 2 * SR.lenJitter) * (1 + 0.12 * c);
    const tilt = SR.tilt * (1 - (f.lie ?? 0.7)) * (0.6 + 0.8 * rnd());
    const sd = norm(cross(d, nh));
    const lift = RULES.cap.lift + SR.lift * c;
    const root = f.root ?? R.root ?? [0.18, 0.12, 0.08], tipC = f.tip ?? root;
    const id = rnd(), slot = slotOf(rnd(), curly), wav = curly ? (rnd() - 0.5) * 2 : 0;
    const v0 = W.v;
    for (let s = 0; s <= segs; s++) {
      const tt = s / segs;
      // (rising off the skin, then lying down on the layer under it; a curl turns it about its line)
      const up = lift + Math.sin(tilt) * len * tt * (1 - 0.6 * tt);
      const q = h.map((x2, m) => x2 + d[m] * len * tt * Math.cos(tilt * 0.5) + nh[m] * up + sd[m] * wav * len * 0.25 * Math.sin(tt * Math.PI * 2));
      const fp = fromHead(q), wd = SR.width[0] + (SR.width[1] - SR.width[0]) * tt;
      const sF = fromHeadDir(sd).map((x2) => x2 * wd);
      for (let e = 0; e < 2; e++) W.vert(fp, nF, sF, [tt, e, id, 0], [0.35 + 0.3 * c, slot, 0, 1], [[src.bones?.head ?? 0, 1]], root, tipC);
      if (s < segs) {
        const bb = v0 + s * 2;
        W.idx.set([bb, bb + 1, bb + 2, bb + 1, bb + 3, bb + 2], W.i);
        W.i += 6;
      }
    }
  }
  return n;
}

/**
 * The cap alone (its arrays, as clumpCardArrays's), and for a style without guides (short hair, the man's) its short
 * cards over it, a layer a pass (as many layers as the level's cards a guide: byLevel a prefix). Stubble and bald: the
 * cap alone, or none.
 */
export function scalpCapArrays(src, G, style, o = {}) {
  const n = capInto(src, G, style, null);
  if (!n.tris) return null;
  const T = shortTris(src, G), segs = RULES.short.segs, perV = (segs + 1) * 2;
  const per = T ? shortInto(src, G, T, 0, null, null, segs) : 0;
  const W = writer(n.verts + per * MAX_PER_GUIDE * perV, n.tris * 3 + per * MAX_PER_GUIDE * segs * 6);
  capInto(src, G, style, W);
  const capIndex = W.i, byLevel = {};
  const rnd = lcg(((o.seed ?? 1) * 2246822519) >>> 0 || 1);
  for (let c = 0; c < MAX_PER_GUIDE; c++) {
    if (T) shortInto(src, G, T, c, W, rnd, segs);
    for (const [lv, R] of Object.entries(RULES.levels)) if (R.perGuide === c + 1) byLevel[lv] = W.i;
  }
  return { attrs: W.done(), index: W.idx.subarray(0, W.i), userData: { cards: per * MAX_PER_GUIDE, perCard: T ? segs * 6 : 0, capIndex, guides: 0, short: per, byLevel, style } };
}

/* ---------- the clump cards ---------- */
/**
 * The cards from the guides, and the cap under them. src as hairStrands.js strandArrays's ({ P, N, I, H, tri, mask?,
 * skull, caps, bones }); G the groom; style a strandStyle's name (else the cap and short hair's cards). o: { seed }.
 * Index: the cap's triangles first, then each guide's first card and the first pass's flyaways, then each one's second
 * and the second pass's flyaways, its third and the third's: level L draws byLevel[L] indices (a prefix; a level without
 * flyaways stops before its passes' own). aCard: x along (0 root .. 1 tip), y across (0, 1), z the card's random id, w
 * its length (m: how much the wind bends it); aLay: x its layer (0 the scalp .. 1 the outer shell), y its atlas slot, z
 * 0 a card, 1 the cap, 2 a flyaway (one strand), w the cap's opacity.
 *  - The ribbon faces out from the head: radially over the skull (the crown's cards lie flat on it, not standing on
 *    edge as fins: WP-HAIR2's crown band), out from the head's axis below it (the hanging lengths).
 *  - A curly style (isCurly): its cards from the atlas's curly slots, narrower, twisting round their lock's line with
 *    the curl (a corkscrew, not a flat ribbon); its lighting normal stays the outward one.
 */
export function clumpCardArrays(src, G, style, o = {}) {
  const S = strandStyle(style);
  const g = S ? strandArrays(src, G, style, { seed: o.seed ?? 1, guides: true }) : null;
  if (!g?.guides?.length) return scalpCapArrays(src, G, style, o);
  const C = S.cards, CR = RULES.card, FR = RULES.fly, segs = C.segs, perV = (segs + 1) * 2;
  const curly = isCurly(S), CU = RULES.curly;
  // (a tied style has a guide a card: every so many kept, as many as the loose styles' locks)
  const stride = Math.max(1, Math.ceil(g.guides.length / CR.maxGuides));
  const guides = g.guides.filter((_, i) => i % stride === 0), nG = guides.length;
  // (the flyaways: a share of each pass's guides, chosen apart from the cards' own randoms so the cards stay as they were)
  const anyFly = Object.values(RULES.levels).some((l) => l.fly > 0);
  const rf = lcg(((o.seed ?? 1) * 40503 + 17) >>> 0 || 1);
  const flyOf = Array.from({ length: MAX_PER_GUIDE }, () => (anyFly ? guides.map((_, k) => k).filter(() => rf() < FR.share) : []));
  const nFly = flyOf.reduce((x, l) => x + l.length, 0), nCards = nG * MAX_PER_GUIDE + nFly;
  const cap = capInto(src, G, style, null);
  const W = writer(cap.verts + nCards * perV, cap.tris * 3 + nCards * segs * 6);
  capInto(src, G, style, W);
  const capIndex = W.i;
  const rnd = lcg(((o.seed ?? 1) * 2654435761) >>> 0 || 1);
  const pad0 = C.layers[0], pad1 = C.layers[1], padMax = pad1 + (MAX_PER_GUIDE - 1) * CR.layerStep;
  const curl = C.curl ?? { amp: 0, wave: 0, from: 0 };
  const curlK = curly ? CU.curlK : CR.curlK;
  const ptsH = Array.from({ length: segs + 1 }, () => [0, 0, 0]), angS = new Float32Array(segs + 1);
  // (out from the head: radially over the skull, from its axis below it)
  const outH = (h) => {
    const k = 0.25 + 0.75 * sstep(-0.02, 0.03, h[1]);
    return norm([h[0], h[1] * k, h[2] + 0.01]);
  };
  // the ribbon along head-local points: across the lock (facing out), narrowing by wd(tt); twisted by angS × tw
  const ribbon = (L, wd, tw, card, lay) => {
    const v0 = W.v;
    for (let s = 0; s <= segs; s++) {
      const q = ptsH[s];
      const dd = norm(s < segs ? q.map((x, m) => ptsH[s + 1][m] - x) : q.map((x, m) => x - ptsH[s - 1][m]));
      let sd = cross(dd, outH(q));
      if (Math.hypot(...sd) < 1e-4) sd = cross(dd, [1, 0, 0]);
      sd = norm(sd);
      const fn = norm(cross(sd, dd));
      if (tw) {
        const a = angS[s] * tw, ca = Math.cos(a), sa = Math.sin(a);
        sd = sd.map((x, m) => x * ca + fn[m] * sa);
      }
      const tt = s / segs, w = wd(tt);
      const qF = fromHead(q), nF = fromHeadDir(fn), sF = fromHeadDir(sd).map((x) => x * w);
      const skin = skinOf(qF, src.bones ?? { head: 0, neck: 0, chest: 0 });
      for (let e = 0; e < 2; e++) W.vert(qF, nF, sF, [tt, e, card[0], card[1]], lay, skin, L.root, L.tip);
      if (s < segs) {
        const b = v0 + s * 2;
        W.idx.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], W.i);
        W.i += 6;
      }
    }
  };
  // the guide's path (head-local) at u (0 root .. 1 tip of its whole length)
  const along = (L, u) => {
    const x = clamp(u) * segs, j = Math.min(segs - 1, Math.floor(x)), t = x - j;
    const a = L.pts[j], b = L.pts[j + 1];
    return [[0, 1, 2].map((m) => a[m] + (b[m] - a[m]) * t), norm([0, 1, 2].map((m) => b[m] - a[m]))];
  };
  const byLevel = {};
  for (let c = 0; c < MAX_PER_GUIDE; c++) {
    for (let k = 0; k < nG; k++) {
      const L = guides[k];
      // (its layer: the guide's own, then nearer the scalp, then over them as the outer shell)
      const pad = c === 0 ? L.pad : c === 1 ? Math.max(pad0 * 0.6, L.pad - CR.layerStep) : L.pad + CR.layerStep * (c - 1);
      const layer = clamp((pad - pad0 * 0.6) / (padMax - pad0 * 0.6));
      const lat = c === 0 ? 0 : (rnd() - 0.5) * 2 * CR.spread;
      const lf = 1 - CR.lenJitter * rnd() * (c === 0 ? 0.5 : 1);
      const ph = L.phase + c * 2.1 + (rnd() - 0.5) * 0.6, amp = curl.amp * curlK * (0.7 + 0.6 * rnd());
      const len = L.len * lf, side = L.r.h[0] >= 0 ? 1 : -1;
      // the guide's path read at this card's share of its length, moved across its lock and out to its layer
      for (let s = 0; s <= segs; s++) {
        const [q, dd] = along(L, (s / segs) * lf);
        const tt = s / segs, keep = 1 - C.clump * sstep(0.1, 1, tt);
        const out = norm(q), sd = norm(cross(dd, out)), fn = cross(sd, dd);
        // (out to its layer from the root on: the root itself stays on the skin)
        const lift = (pad - L.pad) * sstep(0, 0.15, tt);
        for (let m = 0; m < 3; m++) q[m] += sd[m] * lat * keep + out[m] * lift;
        angS[s] = 0;
        if (amp > 0) {
          const ang = ph + tt * len * curl.wave * 2 * Math.PI, w = amp * sstep(curl.from, curl.from + 0.15, tt);
          for (let m = 0; m < 3; m++) q[m] += (sd[m] * Math.cos(ang) + fn[m] * Math.sin(ang)) * w;
          angS[s] = ang * sstep(curl.from, curl.from + 0.15, tt);
        }
        // (a root beside the guide's: as high over the skull there as the guide's root is over it at its own)
        if (s === 0 && lat) {
          const g0 = L.pts[0], want = Math.hypot(...g0) + src.skull.at(q) - src.skull.at(g0), r = Math.hypot(...q) || 1;
          for (let m = 0; m < 3; m++) q[m] *= want / r;
        }
        const h = s === 0 ? q : g.collide(q, pad * (0.6 + 0.4 * keep), side);
        for (let m = 0; m < 3; m++) ptsH[s][m] = h[m];
      }
      // the ribbon: across the lock (facing out from the head), narrowing to the tip by the clump; curly: twisting
      const id = rnd(), slot = slotOf(rnd(), curly), wj = (1 + (rnd() - 0.5) * 2 * CR.widthJitter) * (curly ? CU.widthK : 1);
      ribbon(L, (tt) => (CR.width[0] + (CR.width[1] - CR.width[0]) * tt * (0.5 + 0.5 * C.clump)) * wj, curly ? CU.twist : 0, [id, len], [layer, slot, 0, 1]);
    }
    // (the levels without flyaways that draw this many cards a guide)
    for (const [lv, R] of Object.entries(RULES.levels)) if (R.perGuide === c + 1 && !(R.fly > 0)) byLevel[lv] = W.i;
    // this pass's flyaways: a single strand leaving its lock part way down, drifting off it towards its tip
    for (const k of flyOf[c]) {
      const L = guides[k];
      const u0 = FR.from[0] + (FR.from[1] - FR.from[0]) * rf(), fl = FR.len[0] + (FR.len[1] - FR.len[0]) * rf();
      const off = FR.out[0] + (FR.out[1] - FR.out[0]) * rf(), lat = (rf() - 0.5) * 2 * CR.spread, bend = (rf() - 0.5) * 2;
      const pad = L.pad + CR.layerStep * c, side = L.r.h[0] >= 0 ? 1 : -1;
      const [q0, d0] = along(L, u0);
      const out0 = norm(q0), sd0 = norm(cross(d0, out0));
      let q = q0.map((x, m) => x + sd0[m] * lat + out0[m] * (pad - L.pad)), d = d0;
      for (let s = 0; s <= segs; s++) {
        const tt = s / segs;
        if (s > 0) {
          // (along its lock's way at first, then off it: out from the head and to one side)
          const [, dl] = along(L, Math.min(1, u0 + (fl / Math.max(L.len, 1e-3)) * tt));
          const out = norm(q), sd = norm(cross(dl, out));
          d = norm(dl.map((x, m) => x + out[m] * (off / fl) * 3 * tt + sd[m] * bend * 0.5 * tt));
          q = q.map((x, m) => x + d[m] * (fl / segs));
          q = g.collide(q, pad, side);
        }
        angS[s] = 0;
        for (let m = 0; m < 3; m++) ptsH[s][m] = q[m];
      }
      ribbon(L, () => FR.width, 0, [rf(), fl], [1, slotOf(rf(), false), 2, 1]);
    }
    for (const [lv, R] of Object.entries(RULES.levels)) if (R.perGuide === c + 1 && R.fly > 0) byLevel[lv] = W.i;
  }
  return { attrs: W.done(), index: W.idx.subarray(0, W.i), userData: { cards: nG * MAX_PER_GUIDE, perCard: segs * 6, capIndex, guides: nG, fly: flyOf.map((l) => l.length), byLevel, style, curly } };
}

/* ---------- the strand atlas ---------- */
/** How much of pixel px ([px, px + 1]) a strand [x - hw, x + hw] covers (0..1). */
export function pixelCover(px, x, hw) {
  if (hw <= 0) return 0;
  return clamp(Math.min(px + 1, x + hw) - Math.max(px, x - hw));
}
/**
 * The cards' pictures drawn from strands (A: hairCards.json atlas): `slots` pictures side by side, the last
 * `curly.slots` of them curly. Each picture holds a few locks (clumps [min, max]), kept off its sides (edge), each its
 * own shade (lockShade) and depth; `strands` strands from the root (row 0) down, each in one lock, its own length
 * (lenMin..1 of the card), width (root to tip), a sideways wave and a drift, drawn in towards its lock's middle at the
 * tip (clump: the gaps between the locks open towards the tips), fading at its tip. A curly picture's strands wave in
 * step with their lock (curly.wave texels, curly.waves along the card): a ringlet's zigzag. Per texel: R the coverage
 * (strands over one another), G the depth of the strand in front (0 at the back .. 1 in front), B where along that strand
 * (0 root .. 1 its tip), A its id (its lock's shade and its own). Deterministic (the seed).
 */
export function bakeStrandAtlas(A = RULES.atlas) {
  const { w, h, slots } = A, sw = w / slots, CU = A.curly ?? { slots: 0 };
  const firstCurly = slots - (CU.slots ?? 0), nL = A.clumps ?? [1, 1], edge = A.edge ?? 0.06, ls = A.lockShade ?? 0;
  const data = new Uint8Array(w * h * 4);
  const cov = new Float32Array(w * h), dep = new Float32Array(w * h).fill(-1), tip = new Float32Array(w * h), ids = new Float32Array(w * h);
  for (let s = 0; s < slots; s++) {
    const rnd = lcg((A.seed * 7919 + s * 104729) >>> 0 || 1), x0 = s * sw, curly = s >= firstCurly;
    // the picture's locks: their middles across it (off its sides), widths, shades, depths and (curly) their wave
    const nC = nL[0] + Math.floor(rnd() * (nL[1] - nL[0] + 1)), span = sw * (1 - 2 * edge);
    const locks = Array.from({ length: nC }, (_, i) => ({
      mid: x0 + sw * edge + span * ((i + 0.5 + (rnd() - 0.5) * 0.5) / nC),
      half: (span / nC) * (0.55 + 0.45 * rnd()),
      shade: rnd(),
      depth: rnd(),
      drift: (rnd() - 0.5) * sw * 0.08,
      ph: rnd() * Math.PI * 2,
      fq: curly ? CU.waves[0] + (CU.waves[1] - CU.waves[0]) * rnd() : 0,
    }));
    for (let k = 0; k < A.strands; k++) {
      const L = locks[Math.floor(rnd() * nC) % nC];
      const xc = L.mid + (rnd() + rnd() - 1) * L.half * 1.15, len = A.lenMin + (1 - A.lenMin) * rnd();
      const depth = clamp(0.55 * L.depth + 0.45 * rnd()), id = clamp(ls * L.shade + (1 - ls) * rnd());
      const ph = curly ? L.ph + (rnd() - 0.5) * 0.7 : rnd() * Math.PI * 2;
      const amp = curly ? CU.wave * (0.75 + 0.5 * rnd()) : A.wave * (0.3 + 0.7 * rnd());
      const fq = curly ? L.fq * (0.95 + 0.1 * rnd()) : 1 + 2 * rnd(), drift = (rnd() - 0.5) * sw * 0.12;
      const ck = curly ? CU.clump : A.clump, wk = 0.8 + 0.4 * rnd();
      for (let y = 0; y < h; y++) {
        const t = (y + 0.5) / h;
        if (t > len) break;
        const tl = t / len;
        let x = xc + drift * t + amp * Math.sin(ph + t * fq * 2 * Math.PI);
        // (drawn in to its lock's middle (itself waving, curly) towards the tip)
        const target = L.mid + L.drift * t + (curly ? amp * Math.sin(L.ph + t * L.fq * 2 * Math.PI) : 0);
        x += (target - x) * ck * sstep(0, 1, tl);
        const hw = 0.5 * wk * (A.width[0] + (A.width[1] - A.width[0]) * tl), fade = 1 - sstep(0.85, 1, tl);
        for (let px = Math.max(Math.floor(x0), Math.floor(x - hw)); px <= Math.min(Math.ceil(x0 + sw) - 1, Math.floor(x + hw)); px++) {
          const c = pixelCover(px, x, hw) * fade;
          if (c <= 0) continue;
          const i = y * w + px;
          cov[i] = 1 - (1 - cov[i]) * (1 - c);
          if (depth > dep[i]) (dep[i] = depth), (tip[i] = tl), (ids[i] = id);
        }
      }
    }
  }
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = Math.round(cov[i] * 255);
    data[i * 4 + 1] = Math.round(Math.max(0, dep[i]) * 255);
    data[i * 4 + 2] = Math.round(tip[i] * 255);
    data[i * 4 + 3] = Math.round(ids[i] * 255);
  }
  return { w, h, slots, firstCurly, data };
}
/** The atlas's mean coverage by rows (n bands from root to tip): what a card's picture covers along its length. */
export function atlasCoverage(T, n = 8) {
  const out = new Array(n).fill(0), rows = T.h / n;
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) out[Math.floor(y / rows)] += T.data[(y * T.w + x) * 4] / 255;
  return out.map((v) => v / (rows * T.w));
}

/* ---------- the brows ---------- */
/**
 * Brow cards on the ICT head (count a side): rooted in the brows' arch on its own skin (hairBuild.js browMask, head-local
 * H at rest; X the face's sculpt), laid along the brow (up at the inner end, out along it, down at the tail: brows.arch),
 * tilted a little off the skin, each a few segments curving back to it. P N the head's rest positions and normals
 * (figure space), I its index, skinEnd its skin's end; G the groom (its brows' colour). → the card arrays and, per vertex,
 * the anchor (the skin vertex it hangs on) and its offset from it (figure space, bind): drawn at P_now[anchor] + offset.
 */
export function browCardArrays(H, P, N, I, skinEnd, G, count = 70, { seed = 5, X = null } = {}) {
  const BR = RULES.brows, R = G?.regions?.brows;
  if (!R || !(R.dens > 0) || !(count > 0)) return null;
  const tris = [];
  let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (a >= skinEnd || b >= skinEnd || c >= skinEnd) continue;
    const m = Math.min(...[a, b, c].map((i) => browMask(H[i * 3], H[i * 3 + 1], H[i * 3 + 2], X)));
    if (m < 0.25) continue;
    const e1 = [0, 1, 2].map((k) => H[b * 3 + k] - H[a * 3 + k]), e2 = [0, 1, 2].map((k) => H[c * 3 + k] - H[a * 3 + k]);
    total += (Math.hypot(...cross(e1, e2)) / 2) * m;
    tris.push([a, b, c, total]);
  }
  if (!tris.length) return null;
  const rnd = lcg(seed >>> 0 || 1), f = {};
  const segs = BR.segs, perV = (segs + 1) * 2, n = count * 2;
  const W = writer(n * perV, n * segs * 6);
  const anchor = new Uint32Array(n * perV), offset = new Float32Array(n * perV * 3);
  for (let k = 0; k < n; k++) {
    const want = (k % 2 ? 1 : -1), x = rnd() * total;
    let tr = null;
    for (let tries = 0; tries < 12 && !tr; tries++) {
      const xx = tries ? rnd() * total : x;
      let lo = 0, hi = tris.length - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (tris[m][3] < xx) lo = m + 1;
        else hi = m;
      }
      if (Math.sign(H[tris[lo][0] * 3]) === want || tries === 11) tr = tris[lo];
    }
    const [a, b, c] = tr;
    let u = rnd(), v = rnd();
    if (u + v > 1) (u = 1 - u), (v = 1 - v);
    const w0 = 1 - u - v, ws = [w0, u, v], vs = [a, b, c];
    const near = vs[ws.indexOf(Math.max(...ws))];
    const h = [0, 1, 2].map((m) => H[a * 3 + m] * w0 + H[b * 3 + m] * u + H[c * 3 + m] * v);
    const nF = norm([0, 1, 2].map((m) => N[a * 3 + m] * w0 + N[b * 3 + m] * u + N[c * 3 + m] * v));
    const nh = norm(toHeadDir(nF));
    // along the brow: up at its inner end, out along it, down at its tail
    const ax = Math.abs(h[0]), s = Math.sign(h[0]) || 1;
    const inner = 1 - sstep(BR.arch[0] * 0.6, BR.arch[0], ax), tail = sstep(BR.arch[1] * 0.85, BR.arch[1], ax);
    let d = [s * (1 - 0.55 * inner), 0.2 + 0.85 * inner - 0.45 * tail, 0];
    const dn = dot(d, nh);
    d = norm(d.map((x, m) => x - nh[m] * dn));
    d = norm(d.map((x, m) => x * Math.cos(BR.tilt) + nh[m] * Math.sin(BR.tilt) + (rnd() - 0.5) * 0.25));
    const len = (BR.len[0] + (BR.len[1] - BR.len[0]) * rnd()) * (1 - 0.3 * tail) * Math.min(1.4, Math.max(0.6, R.len / 0.008));
    const sd = norm(cross(d, nh));
    groomAt(G, R, fromHead(h), f);
    const root = f.root ?? R.root ?? [0.18, 0.12, 0.08], tipC = f.tip ?? root;
    const id = rnd(), slot = slotOf(rnd(), false);
    const P0 = [P[near * 3], P[near * 3 + 1], P[near * 3 + 2]];
    const v0 = W.v;
    for (let si = 0; si <= segs; si++) {
      const tt = si / segs;
      // (curving back to the skin as it goes: lying on it at the tip)
      const q = h.map((x, m) => x + d[m] * len * tt + nh[m] * (BR.lift - Math.sin(BR.tilt) * len * tt * tt * 0.85));
      const fp = fromHead(q), wd = BR.width[0] + (BR.width[1] - BR.width[0]) * tt;
      const sF = fromHeadDir(sd).map((x) => x * wd);
      for (let e = 0; e < 2; e++) {
        const vi = W.vert(fp, nF, sF, [tt, e, id, 0], [0.7, slot, 0, 1], [[0, 1]], root, tipC);
        anchor[vi] = near;
        for (let m = 0; m < 3; m++) offset[vi * 3 + m] = fp[m] - P0[m];
      }
      if (si < segs) {
        const bb = v0 + si * 2;
        W.idx.set([bb, bb + 1, bb + 2, bb + 1, bb + 3, bb + 2], W.i);
        W.i += 6;
      }
    }
  }
  return { attrs: W.done(), index: W.idx.subarray(0, W.i), anchor, offset, userData: { cards: n, perCard: segs * 6, capIndex: 0, byLevel: { 1: W.i, 2: W.i, 3: W.i } } };
}
