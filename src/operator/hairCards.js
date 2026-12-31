import RULES from '../files/rules/hairCards.json' with { type: 'json' };
import { groomAt, hexRGB } from '../sim/groom.js';
import { lcg } from '../sim/rng.js';
import { guideSection, sectionTurn, GUIDE_EDIT, faceEdits, faceEditField, applyGuideEdits } from '../sim/hairGuideEdits.js';
import { eyeballAt } from '../sim/hairMask.js';
import { toHead, fromHead, fromHeadDir, toHeadDir, browMask, beardZone, moustacheStyleOf, tipAtLength, SHELL_MAX } from './hairBuild.js';
import { HAIR_RULES, strandStyle, strandArrays, combAt, ictBeardMask, lipDistance, beardEdge, outOfCapsules } from './hairStrands.js';
import { paintedZones, builtInGrow, ownGrow, rootShade, scalpZoneSrc, scalpShare, rootChecked, baryOf, HAIR_ZONE_RULES } from './hairZones.js';
import { hairlineDist } from './hairline.js';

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
 *    follow the face's shapes as MakeHuman's do: operator/mhBrowsLashes.js). WP-BROWFIX (FEAT-291): each card one hair
 *    (aLay.z 2, the flyaways' single strand down a thin card, soft across and fading at its tip; layer 1: no hair's
 *    self-shadow on a sparse layer over the skin), not a slot of the atlas: a lock of 64 strands squeezed into a card a
 *    millimetre wide drew opaque, grey, shaded flakes. browTint: his face's own brow colour over the groom's.
 *    WP-BROWFIX2: the roots by a soft density (browDensity: ramping up from the inner end, thinning at the tail; was whole
 *    triangles in the mask, a straight cut at the inner end), spaced (no clumps), each hair turned in the skin's plane and
 *    kept over the skin under it (no spikes off the brow ridge or the temple), its highlights a share (brows.spec).
 *    WP-BROWHAIRS (round 423): an old man's brows salt and pepper (the groom's brows' grey: that share of the hairs greyCol) and
 *    his long strays wiry (brows.wiry: thicker, up off the skin, curling); the painted band under them faint at the close rung
 *    (operator/browPaint.js), and as many drawn as his brows' thinning keeps (browShare).
 *
 *   cardLevel(tierLevel, mode)              → the level drawn (0 none) for figureLadder.hairCards and hairLod's mode
 *   levelRules(level)                       → the level's row of the rules (null for 0)
 *   clumpCardArrays(src, G, style, o)       → { attrs, index, userData: { cards, perCard, capIndex, guides, byLevel } } or null
 *   scalpCapArrays(src, G, style, o)        → the cap, and short hair's cards over it (attrs, index, userData) or null
 *   isCurly(style data)                     → its cards curly (the atlas's curly slots, twisting)
 *   bakeStrandAtlas(A)                      → { w, h, slots, firstCurly, data (RGBA8: alpha, depth, root-tip, id) }
 *   pixelCover(px, x, hw)                   → how much of pixel px a strand [x - hw, x + hw] covers
 *   browCardArrays(H, P, N, I, skinEnd, G)  → { attrs, index, anchor, offset, userData } or null
 *   browDensity(h, X)                       → a brow root's density at a head-local point, 0..1 (soft at both ends)
 *   browTint(looks)                         → his face's brow colour (looks.face.brows, sRGB 0..1) or null (the groom's)
 *   beardCardArrays(H, P, N, I, skinEnd, G, o) → the beard's cards and strands, each hung on its root's triangle (FEAT-357)
 *   beardFollow(B, P, pos, nrm, side)       → (writes) the beard's cards on the head as drawn now
 *   beardFlow(h, jaw)                       → the face's flow at a head-local point (down, outward at the jaw)
 *   cardWriter(nv, ni)                      → the arrays' writer every card geometry shares (vert(), done(), idx; WP-BODYHAIR)
 *
 * WP-BEARDGROOM (FEAT-374, the user's answers 653-654: "we paint it, and then, as with hair on the scalp, you can make it
 * longer with strands; same for eyebrows"): the hair painted on the face has guide strands, edited in the strands' editor as
 * the scalp's are (operator/hairGuideOverlay.js), their edits kept in the groom's guides tagged with their zone; the beard's
 * and the brows' cards read them (sim/hairGuideEdits.js faceEditField): longer (past the painted 8 cm cap), thicker, combed
 * towards a moved tip; a beard hair past face.long.from hangs (faceHang: turning to gravity, kept off the neck and the
 * chest), its cards skinned further down to the neck and the chest (beardCardArrays' hang, beardFollow). Numbers:
 * hairGuideEdit.json face.
 *   faceGuideArrays(H, P, N, I, skinEnd, G, o) → { guides (head-local, each its zone as face: 'beard' | 'brows'), collide } or null
 *   faceHang(h, nh, d0, len, segs, o)       → a beard hair's points (head-local) from its root, hanging past face.long.bend
 *   hangCollide(p, caps)                    → (moves) a head-local point kept off the neck (face.long.neck) and the chest (caps)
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

/** The arrays' writer: the layout every card geometry shares (position, normal, aSide, aCard, aLay, skin, colours). WP-BODYHAIR: the body hair's cards too (operator/bodyHairCards.js). */
export function cardWriter(nv, ni) {
  return writer(nv, ni);
}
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
 * FEAT-418 stage 2b: src's zones (hairZones.js scalpZoneSrc): its triangles and opacity the scalp's painted grow (a painted-out
 * patch has none: no bald cap under strands, none where they do not grow), each vertex the fields of the system growing most there.
 * WP-HAIRSOFT (cap.open): under short hair the cap is shaded a layer further out (aLay.x) and drawn towards the tip's colour,
 * so the gaps between short cards read as the hair's roots, not dark holes; under long hair as before (layer 0, the root's).
 */
/** (WP-HAIRSOFT) How open the cap is by the hair's length there (cap.open.len): 1 under short hair, 0 under long. */
export const capOpen = (len) => clamp((RULES.cap.open.len[1] - (len ?? 0)) / (RULES.cap.open.len[1] - RULES.cap.open.len[0]));
function capInto(src, G, style, W) {
  const ZS = src.zones ?? null, CR = RULES.cap, R = ZS ? ZS.sys[0].R : G?.regions?.scalp;
  if (ZS ? !ZS.sys.some((Y) => Y.R.len >= CR.minLen) : !R || R.dens <= 0 || !(R.len >= CR.minLen)) return { verts: 0, tris: 0 };
  const { P, N, I } = src, S = strandStyle(style), f = {};
  const map = new Map();
  let tris = 0;
  const headOf = (i) => (src.H ? [src.H[i * 3], src.H[i * 3 + 1], src.H[i * 3 + 2]] : toHead(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
  const vOf = (i, m) => {
    let v = map.get(i);
    if (v !== undefined) return v;
    if (!W) return map.set(i, map.size).get(i);
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n = norm([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]), h = headOf(i);
    const Y = ZS ? ZS.sys[ZS.vSys(i)] : null;
    groomAt(G, Y ? Y.R : R, p, f);
    let c = fromHeadDir(S ? combAt(S, h) : [0, -0.55, -0.85]);
    const cn = dot(c, n);
    c = norm(c.map((x, k) => x - n[k] * cn));
    const sd = norm(cross(c, n)).map((x) => x * 1e-3);
    const vm = src.mask ? src.mask(i) : m;
    const a = sstep(CR.edge[0], CR.edge[1], vm) * clamp(f.dens * 1.6);
    const root0 = Y?.look ? rootShade(f.root ?? [0.23, 0.16, 0.11], Y.look.rootDark) : f.root ?? [0.23, 0.16, 0.11];
    // (WP-HAIRSOFT, cap.open: under short hair a layer further out, its colour towards the tip's: the gaps the hair's roots)
    // (WP-SCRIPTRUN3: its tip the short hair's over it, SHELL_MAX along a hair as long as the region's (or f.len, the longer: at
    // the hairline f.len is cut short, yet its hairs are a long hair's roots): not a long hair's lighter end, tipAtLength)
    const op = capOpen(f.len), tip = tipAtLength(root0, f.tip ?? root0, SHELL_MAX, Math.max(f.len ?? 0, (Y ? Y.R : R)?.len ?? 0)), root = root0.map((x, k) => x + (tip[k] - x) * op * CR.open.tint);
    // (WP-HAIRSTRANDS2: the tip's colour its aTip: under the close rung's strands the cap is drawn towards it, their own mass)
    // (WP-HAIRLINE: aCard.x the metres inside the hairline, operator/hairline.js, the strands' roots' own: under the close rung's
    // strands the cap fades over hairCards.json strands.capUnder.band of them, not over the mask's few hundredths)
    const hd = Math.max(-0.05, Math.min(0.05, hairlineDist(h, src.mask ? vm : undefined, { age: G?.age })));
    v = W.vert([p[0] + n[0] * CR.lift, p[1] + n[1] * CR.lift, p[2] + n[2] * CR.lift], n, sd, [hd, 0.5, 0, 0], [op * CR.open.layer, 0, 1, a], [[src.bones?.head ?? 0, 1]], root, tip);
    map.set(i, v);
    return v;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const m = src.tri(a, b, c);
    if (!(m > 0.05)) continue;
    const g = [0, 1, 2].map((k) => (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3);
    groomAt(G, ZS ? ZS.sys[ZS.best(a, b, c)[1]].R : R, g, f);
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
/**
 * Whether a style's cards are curly (its cards' curl at least curly.amp, turning at least curly.minWave a metre where its
 * wave is given; FEAT-495 WP-SCRIPTRUN2: a long soft wave is no corkscrew): the curly slots, the corkscrew.
 */
export const isCurly = (S) => !!S && (S.cards?.curl?.amp ?? 0) >= RULES.curly.amp && (S.cards.curl.wave == null || S.cards.curl.wave >= (RULES.curly.minWave ?? 0));

/** The scalp's triangles where short hair grows (mask × density, area-weighted, a running total): null where none (stubble, bald). WP-HAIRSTRANDS: the close rung's strands rooted on them too (operator/scalpStrands.js); WP-HAIRSTRANDS2: o.min the least mask of a triangle (the cards' 0.3; the strands' strands.hairline.from, thinning out by their own draw). */
export function shortTris(src, G, o = {}) {
  const ZS = src.zones ?? null, SR = RULES.short, R = ZS ? ZS.sys[0].R : G?.regions?.scalp;
  if (ZS ? !ZS.sys.some((Y) => Y.R.len >= SR.minLen) : !R || !(R.dens > 0) || !(R.len >= SR.minLen)) return null;
  const { P, I } = src, f = {}, tris = [];
  let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const m = src.tri(a, b, c);
    if (!(m > (o.min ?? 0.3))) continue;
    const g = [0, 1, 2].map((k) => (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3);
    const s = ZS ? ZS.best(a, b, c)[1] : 0;
    groomAt(G, ZS ? ZS.sys[s].R : R, g, f);
    if (f.len < SR.minLen || f.dens < 0.05) continue;
    const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
    // (WP-HAIRLINE: o.flat, the close rung's strands: not weighed by the mask, their keep chance by the hairline's band does that)
    total += (Math.hypot(...cross(e1, e2)) / 2) * (o.flat ? 1 : m) * Math.min(1, f.dens);
    tris.push(ZS ? [a, b, c, total, s] : [a, b, c, total]);
  }
  // (FEAT-418 stage 2b: a layer's count × the painted scalp's area against the unpainted one's)
  return tris.length ? (ZS ? { tris, total, share: scalpShare(src, G, 0.3, SR.minLen) } : { tris, total }) : null;
}
/**
 * One layer (pass c) of short hair's cards into a writer (or counted): each rooted on the scalp (area-weighted), lying away
 * from the crown's whorl (short.whorl) along the skin, or the groom's comb where brushed, rising off it by short.tilt ×
 * (1 − lie) and curving back down onto the layer under it; its length the groom's (± lenJitter), the outer layers a
 * little longer and further out (short.lift). → the cards written.
 */
function shortInto(src, G, T, c, W, rnd, segs) {
  const ZS = src.zones ?? null, SR = RULES.short, R = G.regions.scalp ?? ZS?.sys[0].R, f = {};
  const n = Math.round(SR.count * (T.share ?? 1)), perV = (segs + 1) * 2;
  if (!W) return n;
  // (FEAT-418 stage 2b: an outer layer, drawn only at the close levels, looks each card's own root up in the mask)
  const check = !!ZS && rootChecked(c);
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
    const [a, b, cc, , sy] = T.tris[lo];
    let u = rnd(), v = rnd();
    if (u + v > 1) (u = 1 - u), (v = 1 - v);
    const w0 = 1 - u - v, Y = ZS ? ZS.sys[sy] : null, Rc = Y ? Y.R : R;
    const p = [0, 1, 2].map((m) => P[a * 3 + m] * w0 + P[b * 3 + m] * u + P[cc * 3 + m] * v);
    const nF = norm([0, 1, 2].map((m) => N[a * 3 + m] * w0 + N[b * 3 + m] * u + N[cc * 3 + m] * v));
    const ha = headOf(a), hb = headOf(b), hc = headOf(cc);
    const h = [0, 1, 2].map((m) => ha[m] * w0 + hb[m] * u + hc[m] * v);
    const nh = norm(toHeadDir(nF));
    groomAt(G, Rc, p, f);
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
    // (WP-SCALPHAIR: towards the hairline shorter and narrower, short.edge by the scalp mask at the root: the edge thins out
    // into finer hairs, not a wall of flakes over the forehead; no extra random draw, so the cards elsewhere are as before)
    const mr = src.mask ? src.mask(a) * w0 + src.mask(b) * u + src.mask(cc) * v : 1;
    const ek = SR.edge ? sstep(SR.edge[0], SR.edge[1], mr) : 1;
    const eLen = (SR.edgeLen ?? 1) + (1 - (SR.edgeLen ?? 1)) * ek, eWid = (SR.edgeWidth ?? 1) + (1 - (SR.edgeWidth ?? 1)) * ek;
    const len = f.len * SR.len * (1 + (rnd() - 0.5) * 2 * SR.lenJitter) * (1 + 0.12 * c) * eLen;
    const tilt = SR.tilt * (1 - (f.lie ?? 0.7)) * (0.6 + 0.8 * rnd());
    const sd = norm(cross(d, nh));
    const lift = RULES.cap.lift + SR.lift * c;
    // (WP-SCRIPTRUN3: a short card ends as far towards the long hair's lighter tip as it is long of it, the hair as long as the
    // region's: the hairline's short cards were the tips' pale colour all over, a frosted line; tipAtLength)
    const root0 = f.root ?? Rc.root ?? [0.18, 0.12, 0.08], tipC = tipAtLength(root0, f.tip ?? root0, len, Math.max(f.len ?? 0, Rc?.len ?? 0)), root = Y?.look ? rootShade(root0, Y.look.rootDark) : root0;
    const id = rnd(), slot = slotOf(rnd(), curly), wav = curly ? (rnd() - 0.5) * 2 : 0;
    if (check && ZS.at(h, baryOf(ZS.def, a, b, cc, w0, u, v), sy) < ZS.least) continue;
    const thick = (Y?.look ? Y.look.thick : 1) * eWid;
    const v0 = W.v;
    for (let s = 0; s <= segs; s++) {
      const tt = s / segs;
      // (rising off the skin, then lying down on the layer under it; a curl turns it about its line)
      const up = lift + Math.sin(tilt) * len * tt * (1 - 0.6 * tt);
      const q = h.map((x2, m) => x2 + d[m] * len * tt * Math.cos(tilt * 0.5) + nh[m] * up + sd[m] * wav * len * 0.25 * Math.sin(tt * Math.PI * 2));
      const fp = fromHead(q), wd = (SR.width[0] + (SR.width[1] - SR.width[0]) * tt) * thick;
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
  src = scalpZoneSrc(src, G);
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
  src = scalpZoneSrc(src, G);
  const S = strandStyle(style), ZS = src.zones ?? null;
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
  // the ribbon along head-local points: across the lock (facing out), narrowing by wd(tt); twisted by angS × tw; (FEAT-374)
  // turned by its guide's cross-section (ord: its pass, every other one crossed for a round lock) and as wide as its guide's width
  const ribbon = (L, wd, tw, card, lay, ord = -1) => {
    const v0 = W.v;
    const X = ord >= 0 && L.section ? guideSection(L.section) : null, wK = ord >= 0 ? (L.wK ?? 1) * (X?.widthK ?? 1) * (L.thick ?? 1) : 1;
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
      const tt = s / segs, w = wd(tt) * wK;
      const ta = X ? sectionTurn(X, ord, tt) : 0;
      if (ta) sd = norm(sd.map((x, m) => x * Math.cos(ta) + fn[m] * Math.sin(ta)));
      const qF = fromHead(q), nF = fromHeadDir(fn), sF = fromHeadDir(sd).map((x) => x * w);
      // (WP-HAIR3: below the nape on the chains, hairChains.js chainSkin; else by height)
      const skin = g.skinOf ? g.skinOf(qF) : skinOf(qF, src.bones ?? { head: 0, neck: 0, chest: 0 });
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
  const check = Array.from({ length: MAX_PER_GUIDE }, (_, c) => rootChecked(c));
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
      // (FEAT-418 stage 2b: a card of a close level's pass beside its guide: none where its own root's system does not grow)
      if (ZS && lat && check[c] && ZS.at(ptsH[0], L.r.def, L.r.s) < ZS.least) continue;
      ribbon(L, (tt) => (CR.width[0] + (CR.width[1] - CR.width[0]) * tt * (0.5 + 0.5 * C.clump)) * wj, curly ? CU.twist : 0, [id, len], [layer, slot, 0, 1], c);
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
  return { attrs: W.done(), index: W.idx.subarray(0, W.i), userData: { cards: nG * MAX_PER_GUIDE, perCard: segs * 6, capIndex, guides: nG, fly: flyOf.map((l) => l.length), byLevel, style, curly, chains: g.chains ?? null, locks: g.locks ?? null, ...(g.ties ? { ties: g.ties } : {}) } };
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
 * (browCardArrays's) a brow root's density at head-local h, 0..1: the arch (hairBuild.js browMask) × a soft ramp up from the
 * inner end (brows.inner) × fewer at the tail (brows.tail, tailDens). WP-BROWFIX2: the roots taken by triangle (every
 * corner in the mask) stopped the brow's inner end on the mesh's triangles, a straight cut.
 */
export function browDensity(h, X = null, BR = RULES.brows) {
  const ax = Math.abs(h[0]);
  return browMask(h[0], h[1], h[2], X) * sstep(BR.inner[0], BR.inner[1], ax) * (1 - (1 - BR.tailDens) * sstep(BR.tail[0], BR.tail[1], ax));
}
/**
 * Brow cards on the ICT head (count a side): rooted in the brows' arch on its own skin (browDensity, head-local H at rest; X
 * the face's sculpt), laid along the brow (up at the inner end, out along it, down at the tail: brows.arch), each turned
 * in the skin's plane (spread) and tilted a little off it, a few segments curving back to it and kept over the skin under
 * them (rise). P N the head's rest positions and normals (figure space), I its index, skinEnd its skin's end; G the groom
 * (its brows' colour). → the card arrays and, per vertex, the anchor (the skin vertex it hangs on) and its offset from it
 * (figure space, bind): drawn at P_now[anchor] + offset. Each card a single hair (BROW_LAY: the outer layer, one strand,
 * its highlights brows.spec; WP-BROWFIX, WP-BROWFIX2), brows.width wide. The roots by their density (a triangle by its
 * area, a root kept by the density at it), no two of a side nearer than brows.gap × their mean spacing; cards alternate
 * sides, so a prefix (a level's count) holds both.
 *
 * FEAT-418 (WP-HAIRZONE2A): grown from the groom's painted zones (operator/hairZones.js): the brows' own zone's mask over
 * browDensity (joined brows, a slit shaved) and the user's zones of base brows by their masks; each root takes the fields of
 * the system growing most there (its length, thick × the width, rootDark baked into the root's colour). The count a side
 * stays the level's (the hairs spread over what is painted). Nothing painted: exactly as before.
 */
export function browCardArrays(H, P, N, I, skinEnd, G, count = 70, { seed = 5, X = null } = {}) {
  const BR = RULES.brows, WY = BR.wiry ?? null, R0 = G?.regions?.brows, Z = paintedZones(G, 'brows');
  // (WP-BEARDGROOM: the brows' guides edited by hand: longer, thicker, combed; none edited, every card as before)
  const BE = faceEdits(G?.guides, 'brows');
  const has0 = !!R0 && R0.dens > 0;
  if ((!has0 && !Z?.own.length) || !(count > 0)) return null;
  const base = (h) => browDensity(h, X, BR), def = builtInGrow(Z, base);
  // (each system's grow at h, the most of them: the built-in's (when he has brows) and the user's zones')
  const most = (h) => {
    let d = has0 ? def(h) : 0, who = has0 ? null : Z.own[0];
    for (const z of Z.own) {
      const g = ownGrow(z, h);
      if (g > d) (d = g), (who = z);
    }
    return [d, who];
  };
  const dens = Z ? (h) => most(h)[0] : base;
  const hv = (i) => [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]];
  // the triangles any of whose corners or middle has brow density, by area; the skin's vertices round them (the planes
  // the hairs are kept over)
  const tris = [], near = new Set();
  let total = 0, mass = [0, 0];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (a >= skinEnd || b >= skinEnd || c >= skinEnd) continue;
    const A = hv(a), B = hv(b), C = hv(c), M = A.map((x, m) => (x + B[m] + C[m]) / 3);
    const dm = Math.max(dens(A), dens(B), dens(C), dens(M));
    if (dm < 0.005) continue;
    const e1 = B.map((x, m) => x - A[m]), e2 = C.map((x, m) => x - A[m]);
    const ar = Math.hypot(...cross(e1, e2)) / 2;
    total += ar;
    mass[M[0] > 0 ? 1 : 0] += ar * dens(M);
    tris.push([a, b, c, total]);
    for (const v of [a, b, c]) near.add(v);
  }
  if (!tris.length) return null;
  const ring = new Set(near);
  for (let t = 0; t < I.length; t += 3) if (near.has(I[t]) || near.has(I[t + 1]) || near.has(I[t + 2])) for (let k = 0; k < 3; k++) if (I[t + k] < skinEnd) ring.add(I[t + k]);
  const NV = [...ring], NH = NV.map(hv), NN = NV.map((v) => norm(toHeadDir([N[v * 3], N[v * 3 + 1], N[v * 3 + 2]])));
  // (a head-local point onto the plane of the skin's nearest vertex, then out along its normal by ht)
  const overSkin = (q, ht) => {
    let bi = 0, bd = Infinity;
    for (let j = 0; j < NH.length; j++) {
      const p = NH[j], d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
      if (d < bd) (bd = d), (bi = j);
    }
    const p = NH[bi], n = NN[bi], o = dot(q.map((x, m) => x - p[m]), n) - ht;
    return q.map((x, m) => x - n[m] * o);
  };
  const rnd = lcg(seed >>> 0 || 1), f = {};
  const segs = BR.segs, perV = (segs + 1) * 2, n = count * 2;
  const W = writer(n * perV, n * segs * 6);
  const anchor = new Uint32Array(n * perV), offset = new Float32Array(n * perV * 3);
  // the least distance between two roots of a side: gap × their spacing where the density is d (the side's density-weighted
  // area / count / d: wider where sparser, so the gap pushes no roots out of the dense middle into the soft ends)
  const gap2 = mass.map((m) => (BR.gap * Math.sqrt(m / count)) ** 2), roots = [[], []];
  const pick = () => {
    const xx = rnd() * total;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (tris[m][3] < xx) lo = m + 1;
      else hi = m;
    }
    return tris[lo];
  };
  for (let k = 0; k < n; k++) {
    const want = k % 2 ? 1 : -1, sideI = want > 0 ? 1 : 0;
    let best = null;
    for (let tries = 0; tries < 400 && !(best && best.ok); tries++) {
      const tr = pick();
      if (Math.sign(H[tr[0] * 3]) !== want) continue;
      let u = rnd(), v = rnd();
      if (u + v > 1) (u = 1 - u), (v = 1 - v);
      const w0 = 1 - u - v, [a, b, c] = tr;
      const h = [0, 1, 2].map((m) => H[a * 3 + m] * w0 + H[b * 3 + m] * u + H[c * 3 + m] * v);
      const dh = dens(h);
      if (dh < 0.02 || rnd() >= dh) continue;
      const g2 = gap2[sideI] / dh;
      const ok = roots[sideI].every((r) => (r[0] - h[0]) ** 2 + (r[1] - h[1]) ** 2 + (r[2] - h[2]) ** 2 >= g2);
      best = { tr, u, v, h, ok };
    }
    if (!best) {
      // (nowhere dense enough after all the tries: the side's densest triangle's middle)
      const tr = tris.find((t) => Math.sign(H[t[0] * 3]) === want) ?? tris[0];
      best = { tr, u: 1 / 3, v: 1 / 3, h: [0, 1, 2].map((m) => (H[tr[0] * 3 + m] + H[tr[1] * 3 + m] + H[tr[2] * 3 + m]) / 3) };
    }
    const { tr, u, v, h } = best, [a, b, c] = tr, w0 = 1 - u - v, ws = [w0, u, v], vs = [a, b, c];
    // (FEAT-418: the system growing most at the root: its fields, thickness and root shade; a side with nothing painted
    // anywhere: its hairs collapsed to nothing rather than grown on the other side)
    // (WP-FURBRUSH: the built-in brows' own look when theirs wins)
    const who = Z ? most(h)[1] : null, R = who?.R ?? R0, look = who ? who.look : Z?.builtIn?.look ?? null, th = look?.thick ?? 1, gone = !!Z && Math.sign(H[tr[0] * 3]) !== want;
    roots[sideI].push(h);
    const nearV = vs[ws.indexOf(Math.max(...ws))];
    const nF = norm([0, 1, 2].map((m) => N[a * 3 + m] * w0 + N[b * 3 + m] * u + N[c * 3 + m] * v));
    const nh = norm(toHeadDir(nF));
    // along the brow: up at its inner end, out along it, down at its tail; turned in the skin's plane by up to spread
    const ax = Math.abs(h[0]), s = Math.sign(h[0]) || 1;
    const inner = 1 - sstep(BR.arch[0] * 0.6, BR.arch[0], ax), tail = sstep(BR.arch[1] * 0.85, BR.arch[1], ax);
    let d = [s * (1 - 0.55 * inner), 0.2 + 0.85 * inner - 0.45 * tail, 0];
    const dn = dot(d, nh);
    d = norm(d.map((x, m) => x - nh[m] * dn));
    const turn = (rnd() + rnd() - 1) * BR.spread, side0 = norm(cross(nh, d));
    d = norm(d.map((x, m) => x * Math.cos(turn) + side0[m] * Math.sin(turn)));
    // (shorter at the very inner end: the brow's head is short hairs standing up)
    const head = 1 - sstep(BR.inner[0], BR.inner[1], ax);
    let len = (BR.len[0] + (BR.len[1] - BR.len[0]) * rnd()) * (1 - 0.3 * tail) * (1 - BR.innerLen * head) * Math.min(1.4, Math.max(0.6, R.len / 0.008));
    // (WP-AGESKIN4: an old man's few long stray hairs, the groom's brows' stray (sim/ageLook.js browAgeOf); the random draws only
    // where there are strays, so a younger man's brows are the same cards as before)
    // (WP-BROWHAIRS: and wiry, brows.wiry: thicker, standing up off the skin, curling to a side, often pale)
    let wiry = 0, curl = 0;
    if (R.stray > 0 && rnd() < R.stray) {
      len *= R.strayLen ?? 1;
      const tw = (rnd() * 2 - 1) * (R.strayTurn ?? 0), sx = norm(cross(nh, d));
      d = norm(d.map((x, m) => x * Math.cos(tw) + sx[m] * Math.sin(tw)));
      if (WY) (wiry = 1), (curl = WY.curl * (rnd() < 0.5 ? -1 : 1));
    }
    // (WP-BROWHAIRS: salt and pepper, the groom's brows' grey share of the hairs its greyCol; the draw only where there is grey)
    const grey = R.grey > 0 && rnd() < (wiry ? Math.max(R.grey, WY.pale) : R.grey);
    const tilt = Math.max(0, BR.tilt + (rnd() - 0.5) * 2 * BR.tiltJitter) * (1 - 0.4 * Math.max(head, tail)) + wiry * (WY?.tilt ?? 0);
    const bf = BE ? faceEditField(BE, h) : null;
    let wk = 1;
    if (bf) {
      len = Math.min(FACE.brows.max, len * (1 + (bf.k - 1) * bf.wgt));
      wk = 1 + (bf.w - 1) * bf.wgt;
      d = combTo(d, bf, len, nh, false);
    }
    const sd = norm(cross(d, nh));
    groomAt(G, R, fromHead(h), f);
    const gc = grey ? hexRGB(R.greyCol) : null;
    const root0 = gc ?? f.root ?? R.root ?? [0.18, 0.12, 0.08], tipC = gc ?? f.tip ?? root0, root = rootShade(root0, look?.rootDark);
    const id = rnd(), slot = slotOf(rnd(), false);
    const P0 = [P[nearV * 3], P[nearV * 3 + 1], P[nearV * 3 + 2]];
    const v0 = W.v;
    for (let si = 0; si <= segs; si++) {
      const tt = si / segs;
      // (rising off the skin by the tilt and curving back to it, lying on it at the tip; never higher than lift + rise
      // over the skin under it, the brow ridge or the temple curving away under a straight hair)
      // (WP-BROWHAIRS: a wiry hair up to wiry.rise higher, curling sideways by curl × its length × t²)
      const ht = Math.min(BR.lift + BR.rise + wiry * (WY?.rise ?? 0), BR.lift + Math.sin(tilt) * len * tt * (1 - 0.85 * tt));
      const q = si && !gone ? overSkin(h.map((x, m) => x + d[m] * len * tt + sd[m] * curl * len * tt * tt), ht) : h.map((x, m) => x + nh[m] * BR.lift);
      const fp = fromHead(q), wd = gone ? 0 : (BR.width[0] + (BR.width[1] - BR.width[0]) * tt) * th * wk * (1 + wiry * ((WY?.width ?? 1) - 1));
      const sF = fromHeadDir(sd).map((x) => x * wd);
      for (let e = 0; e < 2; e++) {
        // (one hair down the card, the outer layer: BROW_LAY)
        const vi = W.vert(fp, nF, sF, [tt, e, id, 0], [BROW_LAY[0], slot, BROW_LAY[2], BROW_LAY[3]], [[0, 1]], root, tipC);
        anchor[vi] = nearV;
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

/**
 * (WP-BROWFIX) A brow card's aLay but its slot: the outer layer (no hair's self-shadow), a single strand (the shader's z 2),
 * w its share of the strands' highlights (WP-BROWFIX2: brows.spec; the flyaways' 1).
 */
export const BROW_LAY = Object.freeze([1, 0, 2, RULES.brows.spec]);
/** His face's own brow colour (sim/faceSculpt.js FACE_COLOURS brows: looks.face.brows '#rrggbb'), sRGB 0..1; null: the groom's (his hair's). */
export function browTint(looks) {
  return hexRGB(looks?.face?.brows);
}

/* ---------- the beard (FEAT-357, WP-BEARD) ---------- */
/** (beardCardArrays's) a triangle's frame from positions P (figure space): [t, n, b], n facing as sgn says. */
function triFrame(P, a, b, c, sgn, out) {
  const e1x = P[b * 3] - P[a * 3], e1y = P[b * 3 + 1] - P[a * 3 + 1], e1z = P[b * 3 + 2] - P[a * 3 + 2];
  const e2x = P[c * 3] - P[a * 3], e2y = P[c * 3 + 1] - P[a * 3 + 1], e2z = P[c * 3 + 2] - P[a * 3 + 2];
  let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  const nl = (Math.hypot(nx, ny, nz) || 1) * sgn;
  (nx /= nl), (ny /= nl), (nz /= nl);
  const tl = Math.hypot(e1x, e1y, e1z) || 1;
  const tx = e1x / tl, ty = e1y / tl, tz = e1z / tl;
  out[0] = tx; out[1] = ty; out[2] = tz;
  out[3] = nx; out[4] = ny; out[5] = nz;
  out[6] = ny * tz - nz * ty; out[7] = nz * tx - nx * tz; out[8] = nx * ty - ny * tx;
  return out;
}
/** The face's flow at a head-local point (hairCards.json beard.flow): down, outward at the jaw, forward under it; a moustache's outward from the philtrum. */
export function beardFlow(h, jaw = -0.09, F = RULES.beard.flow, L = HAIR_RULES.beard.lips) {
  const ax = Math.abs(h[0]), s = Math.sign(h[0]) || 1;
  if (h[1] > L.y && ax < L.x + 0.006) return [s * F.moOut * sstep(F.moFrom[0], F.moFrom[1], ax), -1, F.fwd * 0.5];
  const under = sstep(jaw + 0.004, jaw - 0.01, h[1]);
  return [s * F.out * sstep(F.outFrom[0], F.outFrom[1], ax), -1, F.fwd + (F.under - F.fwd) * under];
}
/**
 * The beard as cards and short strands on the ICT head's own skin (FEAT-357): rooted where it grows (hairStrands.js
 * ictBeardMask, the style's zone: a moustache's), more where the mask is whole (its density × mask^pow: the line on the
 * cheeks and the neck thins out over a band, beardEdge) and shorter there; laid by the face's flow (beardFlow: down,
 * outward at the jaw, the moustache outward from the philtrum), tilted off the skin by 1 − lie and curving back to it; by
 * the lips no longer than its room to them (hairStrands.js lipDistance), the moustache a little over the upper lip
 * (beard.lipOver). Cards from the strand atlas (a lock: beard.width), single strands on thin cards (aLay.z 2) on high and
 * ultra; a stubble's short cards (beard.stubble) from its fromLevel only. Ordered by level (byLevel: a prefix a level).
 * H head-local at rest, P N the head's rest positions and normals (figure space), I its index, skinEnd its skin's end; G
 * the groom (its beard region: zone, fields, colours). Each card is hung on its root's triangle (tri, bary) with its
 * vertices in that triangle's frame (local, its side and normal too): beardFollow puts it on the head as drawn now, so the
 * roots stay on the skin and turn with the jaw and the lips. → { attrs, index, tri, bary, sgn, local, localSide,
 * localN, userData: { cards, strands, perCard, perV, byLevel, counts } } or null.
 *
 * FEAT-418 (WP-HAIRZONE2A): grown from the groom's painted zones (operator/hairZones.js): the beard's own zone's mask over
 * its formula (a goatee's cheeks shaved, the neck grown), and each of the user's zones of base beard (a goatee, sideburns, a
 * chinstrap) by its mask alone with its own fields (len, dens, clump, curl, lie; thick × the cards' width, rootDark baked
 * into the roots' colour); each its counts by its area against the full beard's (as a style's), all in one geometry merged
 * level by level (a prefix a level still: one draw). Nothing painted: exactly as before.
 */
export function beardCardArrays(H, P, N, I, skinEnd, G, { seed = 11, jawLine = null, caps = null } = {}) {
  const Z = paintedZones(G, 'beard'), R = G?.regions?.beard;
  // (WP-MOUSTACHE: the moustache a system of its own: the beard region itself when it is the moustache alone, else the
  // moustache region (the beard leaving its zone to it); its own edits (zone 'moustache'), its style's shape)
  const RM = moustacheRegion(G);
  const moB = moustacheStyleOf(R?.zone), moM = RM ? moustacheStyleOf(RM.zone) : null;
  // (WP-BEARDGROOM: the beard's guides edited by hand: every system's cards in face.long.segs steps, so one may hang; none: as before)
  const FE = faceEdits(G?.guides, 'beard'), FM = moB || moM ? faceEdits(G?.guides, 'moustache') : null;
  const long = !!(FE || FM || [moB, moM].some((id) => id && moustacheShape(id).over));
  const X = long ? { FE, segs: FACE.long.segs, caps, hang: true } : null;
  const XM = (id) => (long ? { FE: FM, segs: FACE.long.segs, caps, hang: true, mo: id, H } : { mo: id, H });
  const cut = RM ? (h) => 1 - beardZone(h, RM.zone) : null;
  const parts = [];
  if (!Z) {
    parts.push(beardSystem(H, P, N, I, skinEnd, G, R, null, null, seed, jawLine, moB ? XM(moB) : X, moB ? null : cut));
  } else {
    // (the beard itself: its formula, the style's zone, with its painted delta over it)
    // (WP-FURBRUSH: its own thickness and root darkness when its zone sets them)
    if (R && R.len > 0 && R.dens > 0) parts.push(beardSystem(H, P, N, I, skinEnd, G, R, Z.builtIn?.M ? builtInGrow(Z, (h) => ictBeardMask(h, HAIR_RULES.beard, jawLine, R.zone)) : null, Z.builtIn?.look ?? null, seed, jawLine, moB ? XM(moB) : X, moB ? null : cut));
    Z.own.forEach((z, k) => parts.push(beardSystem(H, P, N, I, skinEnd, G, z.R, (h) => ownGrow(z, h), z.look, seed + (k + 1) * HAIR_ZONE_RULES.seedStep, jawLine, X)));
  }
  if (RM) parts.push(beardSystem(H, P, N, I, skinEnd, G, RM, null, null, seed + MO_SEED, jawLine, XM(moM)));
  const out = parts.filter(Boolean);
  return out.length === 1 ? out[0] : mergeBeards(out);
}
/* ---------- the moustache a groom of its own (FEAT-513, WP-MOUSTACHE) ---------- */
const MO = HAIR_RULES.moustache, MO_SEED = 7919;
/** A moustache style's shape (hairStyles.json moustache.styles shape) with its defaults: droop and bend a long beard's (face.long). */
export function moustacheShape(id) {
  const S = MO?.styles?.[id]?.shape ?? {};
  return { over: false, droop: GUIDE_EDIT.face.long.hang, bend: GUIDE_EDIT.face.long.bend, out: 0, rise: 0, curl: null, wax: 0, lenBy: null, ...S };
}
/** (a moustache style's) its length's factor at |x| (shape.lenBy, linear between its points; 1 without). */
export function moustacheLenBy(sh, ax) {
  const T = sh?.lenBy;
  if (!T?.length) return 1;
  if (ax <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (ax <= T[i][0]) return T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (ax - T[i - 1][0])) / (T[i][0] - T[i - 1][0]);
  return T.at(-1)[1];
}
const LIP_IDX = new WeakMap();
/** The ICT head's lip vertices (rest head-local H: lipDistance under 0, in front of guard.lipsZ), cached by H. */
export function lipVertices(H, skinEnd) {
  let L = LIP_IDX.get(H);
  if (L) return L;
  const out = [];
  for (let i = 0; i < skinEnd; i++) {
    const h = [H[i * 3], H[i * 3 + 1], H[i * 3 + 2]];
    if (h[2] > MO.guard.lipsZ && lipDistance(h) < 0) out.push(i);
  }
  LIP_IDX.set(H, (L = Uint32Array.from(out)));
  return L;
}
/**
 * The lips' front by x (moustache.guard): each bin of bin m from -x to x its most forward z and its height (ymin, ymax) over
 * the lip vertices idx of A (head-local, or figure space when fig: taken to the head's frame). → { n, zmax, ymin, ymax }.
 */
export function lipFront(A, idx, fig = false, GD = MO.guard) {
  const n = Math.round((2 * GD.x) / GD.bin) + 1, zmax = new Float32Array(n).fill(-1), ymin = new Float32Array(n).fill(1), ymax = new Float32Array(n).fill(-1);
  for (const i of idx) {
    const p = fig ? toHead(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]) : [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
    const b = Math.round((p[0] + GD.x) / GD.bin);
    if (b < 0 || b >= n) continue;
    if (p[2] > zmax[b]) zmax[b] = p[2];
    if (p[1] < ymin[b]) ymin[b] = p[1];
    if (p[1] > ymax[b]) ymax[b] = p[1];
  }
  return { n, zmax, ymin, ymax };
}
/**
 * A moustache point (head-local p, moved) kept out of the lips and the mouth (T lipFront's): over a bin of the lips (its own and
 * both neighbours) within their height (guard.below more under them) it is held guard.pad in front of their front. → moved or not.
 */
export function mouthGuard(p, T, GD = MO.guard) {
  const b = Math.round((p[0] + GD.x) / GD.bin);
  let z = -1, y0 = 1, y1 = -1;
  for (let k = b - 1; k <= b + 1; k++) {
    if (k < 0 || k >= T.n || T.zmax[k] < -0.5) continue;
    if (T.zmax[k] > z) z = T.zmax[k];
    if (T.ymin[k] < y0) y0 = T.ymin[k];
    if (T.ymax[k] > y1) y1 = T.ymax[k];
  }
  if (z < -0.5 || p[1] < y0 - GD.below || p[1] > y1 || p[2] >= z + GD.pad) return false;
  p[2] = z + GD.pad;
  return true;
}
/**
 * A moustache hair's points (head-local) from its root h (nh the skin's normal, d0 its way off the skin, head-local unit), len
 * long in segs steps, by its style's shape sh (moustacheShape): swept outward along the lip (out, lifted by rise), turning to gravity by droop
 * over bend (a walrus over the mouth, a Fu Manchu's tails), its tip turned up and round (curl: a handlebar's waxed ends), pulled
 * by o.bias (its guides' moved tip), kept out of the lips and the mouth past guard.skip (o.guard: lipFront's) and off the neck and
 * chest (hangCollide, o.caps).
 */
export function moustachePath(h, nh, d0, len, segs, sh, o = {}) {
  const lift = o.lift ?? RULES.beard.lift, b = o.bias ?? null, ds = len / Math.max(1, segs), s = Math.sign(h[0]) || 1, C = sh.curl;
  let p = h.map((x, k) => x + nh[k] * lift);
  const pts = [p.slice()];
  for (let si = 1; si <= segs; si++) {
    const tt = (si - 0.5) / segs, a = ds * (si - 0.5);
    let d = norm([d0[0] + s * (sh.out ?? 0) * tt, d0[1] + (sh.rise ?? 0), d0[2]]);
    // (the curl's part keeps its wax: gravity only before it)
    const w = (sh.droop ?? 0) * sstep(sh.bend[0], sh.bend[1], a) * (C ? 1 - sstep(C.from - 0.15, C.from, tt) : 1);
    d = norm(d.map((x, k) => x * (1 - w) + GRAV_H[k] * w));
    if (C) {
      const th = s * C.up * sstep(C.from, 1, tt), c = Math.cos(th), sn = Math.sin(th);
      d = [d[0] * c - d[1] * sn, d[0] * sn + d[1] * c, d[2]];
    }
    if (b) d = norm(d.map((x, k) => x + b[k]));
    p = p.map((x, k) => x + d[k] * ds);
    if (o.guard && ds * si >= MO.guard.skip) mouthGuard(p, o.guard);
    hangCollide(p, o.caps);
    pts.push(p.slice());
  }
  return pts;
}
/**
 * (beardCardArrays's) one hair system's cards: R its fields (a groom region), grow(h) where it grows (null: the beard's
 * formula, ictBeardMask with the style's zone, as it always was), look { thick, rootDark } (null: none). X (WP-BEARDGROOM): the
 * beard's edits by hand { FE (its zone's edits), segs, caps } or null (none: every card as before). WP-MOUSTACHE: X.mo a moustache's
 * style (its shape: moustachePath, kept out of the lips: mouthGuard; X.hang its vertices' hang kept), cut(h) 0..1 the share of
 * the beard left where a moustache of its own grows.
 */
function beardSystem(H, P, N, I, skinEnd, G, R, grow, look, seed, jawLine, X = null, cut = null) {
  const BR = RULES.beard;
  if (!R || !(R.len > 0) || !(R.dens > 0)) return null;
  // (WP-MOUSTACHE: a moustache's style (X.mo): its shape, its lips' front at rest; cut: the beard leaving the moustache's zone)
  const mo = X?.mo ?? null, sh = mo ? moustacheShape(mo) : null, lipI = mo ? lipVertices(X.H ?? H, skinEnd) : null;
  const guardT = mo ? lipFront(P, lipI, true) : null, guardH = mo ? lipFront(H, lipI) : null;
  const jawOf = (z) => (jawLine ? jawLine(z) : -0.09);
  const mk = (i, zone) => ictBeardMask([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]], HAIR_RULES.beard, jawLine, zone);
  // (a painted zone's grow a vertex, worked out once)
  const gv = grow ? new Float32Array(skinEnd).fill(-1) : null;
  const gAt = (i) => (gv[i] >= 0 ? gv[i] : (gv[i] = grow([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]])));
  const tris = [];
  let total = 0, full = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (a >= skinEnd || b >= skinEnd || c >= skinEnd) continue;
    const mf = (mk(a, null) + mk(b, null) + mk(c, null)) / 3;
    if (mf < 0.02 && !grow) continue;
    const e1 = [0, 1, 2].map((k) => H[b * 3 + k] - H[a * 3 + k]), e2 = [0, 1, 2].map((k) => H[c * 3 + k] - H[a * 3 + k]);
    const area = Math.hypot(...cross(e1, e2)) / 2;
    // (the full beard's area: what the level table's counts are for)
    if (mf >= 0.02) full += area * beardEdge(mf)[0];
    let m = grow ? (gAt(a) + gAt(b) + gAt(c)) / 3 : R.zone ? (mk(a, R.zone) + mk(b, R.zone) + mk(c, R.zone)) / 3 : mf;
    // (WP-MOUSTACHE: the beard leaving the moustache's zone to it)
    if (cut) m *= cut([0, 1, 2].map((k) => (H[a * 3 + k] + H[b * 3 + k] + H[c * 3 + k]) / 3));
    if (m < (grow ? HAIR_ZONE_RULES.grow : 0.02)) continue;
    // (WP-BEARDGROOM, the user's answer 653: no root on an eyeball)
    if (eyeballAt([0, 1, 2].map((k) => (H[a * 3 + k] + H[b * 3 + k] + H[c * 3 + k]) / 3))) continue;
    total += area * beardEdge(m)[0];
    tris.push([a, b, c, total]);
  }
  if (!tris.length || !(total > 0)) return null;
  // the counts a level (a full beard's, by this one's area), a stubble's from its level on
  const stub = R.len < BR.stubble.below, share = (total / (full || total)) * (R.zone ? BR.zoneK?.[mo ? 'moustache' : R.zone] ?? 1 : 1) * (mo ? MO.styles[mo]?.cardsK ?? 1 : 1);
  const lv = Object.keys(BR.levels).map(Number).sort((x, y) => x - y);
  const want = lv.map((l) => {
    const c = BR.levels[l], k = stub ? (l >= BR.stubble.fromLevel ? BR.stubble.k : 0) : 1;
    return [Math.round(c.cards * share * k), stub ? 0 : Math.round(c.strands * share)];
  });
  for (let i = 1; i < want.length; i++) (want[i][0] = Math.max(want[i][0], want[i - 1][0])), (want[i][1] = Math.max(want[i][1], want[i - 1][1]));
  const nCards = want.at(-1)[0], nStr = want.at(-1)[1], n = nCards + nStr;
  if (!n) return null;
  const segs = X?.segs ?? BR.segs, perV = (segs + 1) * 2;
  const W = writer(n * perV, n * segs * 6);
  const tri = new Uint32Array(n * 3), bary = new Float32Array(n * 3), sgn = new Int8Array(n);
  const local = new Float32Array(n * perV * 3), localSide = new Float32Array(n * perV * 3), localN = new Float32Array(n * perV * 3);
  // (WP-BEARDGROOM: how far each vertex hangs free of its skin's triangle, 0..1, and each card's root at rest: beardFollow)
  const FE = X?.FE ?? null, LG = FACE.long;
  const hang = X?.hang || FE ? new Float32Array(n * perV) : null, root0 = hang ? new Float32Array(n * 3) : null;
  // (WP-MOUSTACHE: a moustache card's first segment kept out of the lips, + 1; 0: not kept, beardFollow)
  const moFrom = mo ? new Uint8Array(n) : null;
  const rnd = lcg(seed >>> 0 || 1), f = {}, fr = new Array(9);
  const curly = isCurly({ cards: { curl: { amp: (R.curl ?? 0) * 0.02 } } });
  // (a zone's thickness: × the cards' width; 1 exactly when none)
  const th = look?.thick ?? 1;
  const byLevel = {};
  let k = 0;
  const one = (strand) => {
    // a root: area × density by the mask, thinner where the groom is (resampled)
    let tr = null, u = 0, v = 0;
    for (let tries = 0; tries < BR.tries && !tr; tries++) {
      const x = rnd() * total;
      let lo = 0, hi = tris.length - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (tris[m][3] < x) lo = m + 1;
        else hi = m;
      }
      (u = rnd()), (v = rnd());
      if (u + v > 1) (u = 1 - u), (v = 1 - v);
      const cand = tris[lo], w0 = 1 - u - v;
      const p = [0, 1, 2].map((m) => P[cand[0] * 3 + m] * w0 + P[cand[1] * 3 + m] * u + P[cand[2] * 3 + m] * v);
      groomAt(G, R, p, f);
      if (rnd() <= f.dens / Math.max(R.dens, 1e-3) || tries === BR.tries - 1) tr = cand;
    }
    const [a, b, c] = tr, w0 = 1 - u - v;
    const h = [0, 1, 2].map((m) => H[a * 3 + m] * w0 + H[b * 3 + m] * u + H[c * 3 + m] * v);
    const root = [0, 1, 2].map((m) => P[a * 3 + m] * w0 + P[b * 3 + m] * u + P[c * 3 + m] * v);
    const nF = norm([0, 1, 2].map((m) => N[a * 3 + m] * w0 + N[b * 3 + m] * u + N[c * 3 + m] * v));
    // the triangle's frame, its normal the skin's way
    const e1 = [0, 1, 2].map((m) => P[b * 3 + m] - P[a * 3 + m]), e2 = [0, 1, 2].map((m) => P[c * 3 + m] - P[a * 3 + m]);
    const s = dot(cross(e1, e2), nF) >= 0 ? 1 : -1;
    triFrame(P, a, b, c, s, fr);
    const m = (grow ? grow(h) : ictBeardMask(h, HAIR_RULES.beard, jawLine, R.zone)) * (cut ? cut(h) : 1);
    const [, el] = beardEdge(m);
    // its length: the groom's, shorter out to the line, by the lips no longer than its room (a moustache over the upper lip)
    const L = HAIR_RULES.beard.lips, above = h[1] > L.y;
    const room = Math.max(0, lipDistance(h) + L.clear) * 0.7 + (above ? BR.lipOver : 0);
    const sl = stub ? BR.stubble.len[0] + (BR.stubble.len[1] - BR.stubble.len[0]) * rnd() : 1 + (rnd() - 0.5) * 2 * BR.lenJitter;
    // (WP-MOUSTACHE: a style that hangs over the lips: no cap by its room to them (mouthGuard keeps it in front), × its lenBy)
    const over = !!sh?.over, ax = Math.abs(h[0]);
    let len = over ? Math.max(0.0006, f.len * el * sl * moustacheLenBy(sh, ax)) : Math.max(0.0006, Math.min(f.len * el * sl * (sh ? moustacheLenBy(sh, ax) : 1), above ? room : Math.max(0.0006, room)));
    // (WP-BEARDGROOM: its guides' edits round it: longer, past the painted cap, thicker, combed towards a moved tip)
    const ff = FE ? faceEditField(FE, h) : null;
    let kw = 1;
    if (ff) {
      len = Math.min(LG.max, len * (1 + (ff.k - 1) * ff.wgt));
      kw = 1 + (ff.w - 1) * ff.wgt;
    }
    // the face's flow, along the skin; the groom's comb where brushed
    // (a zone's flow 'comb': the shells' comb, down and a little forward, the groom's comb brush over it)
    let t = fromHeadDir(R.flow === 'comb' ? [0, -1, 0.2] : beardFlow(h, jawOf(h[2])));
    t = norm(t.map((x, q) => x - nF[q] * dot(t, nF)));
    const cl = Math.hypot(...f.comb);
    if (cl > 0.02) {
      t = t.map((x, q) => x * (1 - Math.min(1, cl)) + f.comb[q]);
      t = norm(t.map((x, q) => x - nF[q] * dot(t, nF)));
    }
    if (ff) t = combTo(t, ff, len, nF, true);
    // (off the skin by 1 − lie; flaring out over the jaw's edge: flow.flare, the beard's volume there, not hugging the jaw)
    const jw = jawOf(h[2]), flare = BR.flow.flare * sstep(BR.flow.outFrom[0], BR.flow.outFrom[1], Math.abs(h[0])) * sstep(jw + BR.flow.flareUp, jw, h[1]) * (1 - sstep(jw, jw - 0.012, h[1]));
    const rise = BR.tilt * (1 - Math.min(0.95, f.lie)) + 0.06 + flare;
    const d0 = norm(t.map((x, q) => x * Math.cos(rise) + nF[q] * Math.sin(rise) + (rnd() - 0.5) * 0.3 * (1 - f.clump)));
    const sd = norm(cross(d0, nF));
    const wv = (stub ? BR.stubble.width : strand ? [BR.strandWidth, BR.strandWidth * 0.6] : BR.width).map((x) => x * (strand ? 1 : 0.85 + 0.3 * rnd()));
    const wave = ff || sh?.over ? Math.min(LG.waveMax, (R.curl ?? 0) * BR.curlK * len) : (R.curl ?? 0) * BR.curlK * len, ph = rnd() * 6.283;
    const id = rnd(), slot = strand ? 0 : slotOf(rnd(), curly);
    const rootC0 = f.root ?? R.root ?? [0.23, 0.16, 0.11], tipC = f.tip ?? rootC0, rootC = rootShade(rootC0, look?.rootDark);
    const layer = strand ? 1 : 0.3 + 0.7 * rnd();
    for (let q = 0; q < 3; q++) (tri[k * 3 + q] = [a, b, c][q]), (bary[k * 3 + q] = [w0, u, v][q]);
    sgn[k] = s;
    // (WP-BEARDGROOM: a hair lengthened past face.long.from hangs: its way turning to gravity, kept off the neck and the chest)
    // (WP-MOUSTACHE: a moustache over the lips, or lengthened, by its style's shape, out of the lips and the mouth; a waxed one stiff
    // on the upper lip's skin (no hang), a loose one hanging past face.long.skin as a long beard's)
    const mPath = !!sh && (sh.over || !!ff);
    const path = mPath
      ? moustachePath(h, norm(toHeadDir(nF)), norm(toHeadDir(d0)), len, segs, sh, { caps: X?.caps ?? null, bias: ff ? tipBias(ff, len) : null, guard: guardH })
      : ff && len > LG.from ? faceHang(h, norm(toHeadDir(nF)), norm(toHeadDir(d0)), len, segs, { caps: X.caps, bias: tipBias(ff, len) }) : null;
    const hF = path ? fromHead(h) : null, stiff = mPath && sh.wax >= 0.5;
    const skipSeg = mPath ? Math.min(segs, Math.ceil((MO.guard.skip * segs) / Math.max(1e-6, len))) : 0;
    if (moFrom && mPath) moFrom[k] = skipSeg + 1;
    if (root0) root0.set(root, k * 3);
    const v0 = W.v;
    for (let si = 0; si <= segs; si++) {
      const tt = si / segs;
      // out along it, curving back to the skin (droop), a sideways wave by the curl
      const off = path
        ? ((q0) => q0.map((x, q) => x - hF[q] + sd[q] * wave * Math.sin(ph + tt * 4.7) * tt))(fromHead(path[si]))
        : d0.map((x, q) => x * len * tt + nF[q] * (BR.lift - Math.sin(rise) * len * tt * tt * BR.droop * (1 - flare / Math.max(1e-3, BR.flow.flare) * 0.6)) + sd[q] * wave * Math.sin(ph + tt * 4.7) * tt);
      let fp = root.map((x, q) => x + off[q]);
      // (WP-MOUSTACHE: held in front of the lips as drawn at rest, as beardFollow holds it as the face moves)
      if (mPath && si >= skipSeg) {
        const qh = toHead(fp[0], fp[1], fp[2]);
        if (mouthGuard(qh, guardT)) (fp = fromHead(qh)), off.splice(0, 3, ...fp.map((x, q) => x - root[q]));
      }
      const wd = (wv[0] + (wv[1] - wv[0]) * tt) * th * kw;
      const sF = sd.map((x) => x * wd);
      const hv = path && !stiff ? sstep(LG.skin[0], LG.skin[1], len * tt) : 0;
      for (let e = 0; e < 2; e++) {
        // (WP-MOUSTACHE: a waxed moustache barely bends in the wind either)
        const vi = W.vert(fp, nF, sF, [tt, e, id, len * BR.wind * (stiff ? 1 - sh.wax : 1)], [layer, slot, strand ? 2 : 0, 1], [[0, 1]], rootC, tipC);
        if (hang) hang[vi] = hv;
        for (const [dst, vec] of [[local, off], [localSide, sF], [localN, nF]]) {
          dst[vi * 3] = dot(vec, [fr[0], fr[1], fr[2]]);
          dst[vi * 3 + 1] = dot(vec, [fr[3], fr[4], fr[5]]);
          dst[vi * 3 + 2] = dot(vec, [fr[6], fr[7], fr[8]]);
        }
      }
      if (si < segs) {
        const bb = v0 + si * 2;
        W.idx.set([bb, bb + 1, bb + 2, bb + 1, bb + 3, bb + 2], W.i);
        W.i += 6;
      }
    }
    k++;
  };
  // by level: each level's cards and strands past the one below it (a prefix a level)
  let pc = 0, ps = 0;
  for (let i = 0; i < lv.length; i++) {
    const [c, s] = want[i];
    for (; pc < c; pc++) one(false);
    for (; ps < s; ps++) one(true);
    byLevel[lv[i]] = W.i;
  }
  const counts = Object.fromEntries(lv.map((l, i) => [l, { cards: want[i][0], strands: want[i][1] }]));
  const out = { attrs: W.done(), index: W.idx.subarray(0, W.i), tri, bary, sgn, local, localSide, localN, userData: { cards: n, strands: nStr, perCard: segs * 6, perV, byLevel, counts, stubble: stub } };
  if (hang) Object.assign(out, { hang, root0 }), (out.userData.hangs = hang.some((x) => x > 0));
  // (WP-MOUSTACHE: which cards beardFollow keeps out of the lips, and the lips it reads)
  if (moFrom) Object.assign(out, { mo: moFrom, lips: lipI }), (out.userData.moustache = mo);
  return out;
}
/**
 * (FEAT-418) The hair systems' cards in one geometry (one draw): level by level, each system's cards of that level after
 * the last's, so each level is still a prefix (byLevel, counts summed). One system: itself.
 */
export function mergeBeards(parts) {
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0];
  const U0 = parts[0].userData, perV = U0.perV, perCard = U0.perCard;
  const lv = Object.keys(RULES.beard.levels).map(Number).sort((x, y) => x - y);
  const order = [], done = parts.map(() => 0), byLevel = {}, counts = {};
  for (const l of lv) {
    parts.forEach((B, p) => {
      const upto = Math.round((B.userData.byLevel[l] ?? 0) / perCard);
      for (; done[p] < upto; done[p]++) order.push(p, done[p]);
    });
    byLevel[l] = (order.length / 2) * perCard;
    counts[l] = parts.reduce((o, B) => ({ cards: o.cards + (B.userData.counts[l]?.cards ?? 0), strands: o.strands + (B.userData.counts[l]?.strands ?? 0) }), { cards: 0, strands: 0 });
  }
  const n = order.length / 2, nv = n * perV;
  const attrs = {};
  for (const [k, [a0, w, nz]] of Object.entries(parts[0].attrs)) {
    const out = new a0.constructor(nv * w);
    for (let c = 0; c < n; c++) {
      const src = parts[order[c * 2]].attrs[k][0], q = order[c * 2 + 1];
      out.set(src.subarray(q * perV * w, (q + 1) * perV * w), c * perV * w);
    }
    attrs[k] = [out, w, nz];
  }
  const per = (key, w, Ctor) => {
    const out = new Ctor(n * w);
    // (WP-MOUSTACHE: a part without it: zeros, e.g. a beard's cards beside a hanging moustache's)
    for (let c = 0; c < n; c++) if (parts[order[c * 2]][key]) out.set(parts[order[c * 2]][key].subarray(order[c * 2 + 1] * w, (order[c * 2 + 1] + 1) * w), c * w);
    return out;
  };
  const index = new (nv > 65535 ? Uint32Array : Uint16Array)(n * perCard);
  for (let c = 0; c < n; c++) {
    const B = parts[order[c * 2]], q = order[c * 2 + 1], d = (c - q) * perV;
    for (let j = 0; j < perCard; j++) index[c * perCard + j] = B.index[q * perCard + j] + d;
  }
  const strands = parts.reduce((s, B) => s + B.userData.strands, 0);
  const out = {
    attrs, index, tri: per('tri', 3, Uint32Array), bary: per('bary', 3, Float32Array), sgn: per('sgn', 1, Int8Array),
    local: per('local', perV * 3, Float32Array), localSide: per('localSide', perV * 3, Float32Array), localN: per('localN', perV * 3, Float32Array),
    userData: { cards: n, strands, perCard, perV, byLevel, counts, stubble: parts.every((B) => B.userData.stubble), zones: parts.length },
  };
  // (WP-BEARDGROOM: the hang and the rest roots, when the beard has edits: every system has them then)
  if (parts.some((B) => B.hang)) Object.assign(out, { hang: per('hang', perV, Float32Array), root0: per('root0', 3, Float32Array) }), (out.userData.hangs = parts.some((B) => B.userData.hangs));
  // (WP-MOUSTACHE: the moustache's cards kept out of the lips, beardFollow)
  const M = parts.find((B) => B.mo);
  if (M) Object.assign(out, { mo: per('mo', 1, Uint8Array), lips: M.lips }), (out.userData.moustache = M.userData.moustache);
  return out;
}
/**
 * The beard's cards on the head as drawn now (FEAT-357): each card's root at its triangle's barycentre in positions P
 * (figure space, the drawn head's: its identity, the jaw open, the lips' shapes), its vertices, side and normal turned
 * with that triangle's frame. pos, nrm, side: the geometry's arrays (written; the first count cards: those drawn). B beardCardArrays's.
 * WP-BEARDGROOM: a hanging hair's vertices (B.hang) go from that to their rest place moved with the root (by how far each
 * hangs): a long beard turns with the jaw at the chin and hangs below it (its skin the neck's and the chest's there).
 */
export function beardFollow(B, P, pos, nrm, side, count = B.sgn.length) {
  const fr = new Array(9), perV = B.userData.perV, n = Math.min(count, B.sgn.length), T = B.tri, W = B.bary, L = B.local, S = B.localSide, NN = B.localN;
  const HG = B.userData.hangs ? B.hang : null, R0 = B.root0, P0 = HG ? B.attrs.position[0] : null;
  for (let c = 0; c < n; c++) {
    const a = T[c * 3], b = T[c * 3 + 1], d = T[c * 3 + 2], w0 = W[c * 3], w1 = W[c * 3 + 1], w2 = W[c * 3 + 2];
    triFrame(P, a, b, d, B.sgn[c], fr);
    const rx = P[a * 3] * w0 + P[b * 3] * w1 + P[d * 3] * w2, ry = P[a * 3 + 1] * w0 + P[b * 3 + 1] * w1 + P[d * 3 + 1] * w2, rz = P[a * 3 + 2] * w0 + P[b * 3 + 2] * w1 + P[d * 3 + 2] * w2;
    for (let v = c * perV, ve = v + perV; v < ve; v++) {
      const i = v * 3;
      for (let q = 0; q < 3; q++) {
        pos[i + q] = (q === 0 ? rx : q === 1 ? ry : rz) + fr[q] * L[i] + fr[3 + q] * L[i + 1] + fr[6 + q] * L[i + 2];
        nrm[i + q] = fr[q] * NN[i] + fr[3 + q] * NN[i + 1] + fr[6 + q] * NN[i + 2];
        side[i + q] = fr[q] * S[i] + fr[3 + q] * S[i + 1] + fr[6 + q] * S[i + 2];
      }
      const hv = HG ? HG[v] : 0;
      if (hv > 0) {
        const dr = [rx - R0[c * 3], ry - R0[c * 3 + 1], rz - R0[c * 3 + 2]];
        for (let q = 0; q < 3; q++) pos[i + q] = pos[i + q] * (1 - hv) + (P0[i + q] + dr[q]) * hv;
      }
    }
  }
  // (WP-MOUSTACHE: a moustache's cards held in front of the lips as drawn now: open, smiling, speaking; never into the mouth)
  if (B.mo && B.lips) moustacheFollow(B, P, pos, n);
}
/**
 * (beardFollow's, WP-MOUSTACHE) The moustache's cards (B.mo: the first segment kept, + 1) held in front of the lips as drawn now
 * (P: the head's drawn positions, figure space; B.lips its lip vertices): each vertex past its first kept segment moved forward
 * (mouthGuard, in the head's frame) where it would be inside them or the mouth. pos written; the first count cards.
 */
export function moustacheFollow(B, P, pos, count = B.sgn.length) {
  const T = lipFront(P, B.lips, true), perV = B.userData.perV, n = Math.min(count, B.mo.length);
  for (let c = 0; c < n; c++) {
    const f = B.mo[c];
    if (!f) continue;
    for (let v = c * perV + (f - 1) * 2, ve = (c + 1) * perV; v < ve; v++) {
      const i = v * 3, q = toHead(pos[i], pos[i + 1], pos[i + 2]);
      if (!mouthGuard(q, T)) continue;
      const w = fromHead(q);
      (pos[i] = w[0]), (pos[i + 1] = w[1]), (pos[i + 2] = w[2]);
    }
  }
}

/* ---------- the face's guide strands (WP-BEARDGROOM, FEAT-374) ---------- */
const FACE = GUIDE_EDIT.face;
/** Gravity (figure -y) in the head's frame. */
const GRAV_H = norm(toHeadDir([0, -1, 0]));
/**
 * (the beard's and the brows' cards) a hair's way t (unit) combed towards its guides' moved tip (faceEditField's ff): t × len
 * plus the tip's move × its weight × face.comb, kept along the skin (n its normal). fig: t and n in figure space (else head-local).
 */
function combTo(t, ff, len, n, fig) {
  const o = fig ? fromHeadDir(ff.off) : ff.off, c = ff.wgt * FACE.comb;
  if (Math.hypot(o[0], o[1], o[2]) * c < 1e-5) return t;
  const v = t.map((x, q) => x * Math.max(1e-3, len) + o[q] * c), d = dot(v, n), w = v.map((x, q) => x - n[q] * d);
  return Math.hypot(w[0], w[1], w[2]) < 1e-6 ? t : norm(w);
}
/** (a hanging hair's) the guides' moved tip as a pull on every step (head-local, over the hair's length). */
const tipBias = (ff, len) => ff.off.map((x) => (x * ff.wgt * FACE.comb) / Math.max(1e-3, len));
/** A head-local point kept off the neck (face.long.neck: a vertical cylinder below its y) and the chest (caps: the body's colliders by name, figure space). Moves p; → p. */
export function hangCollide(p, caps = null, LG = FACE.long) {
  const K = LG.neck;
  if (p[1] < K.below) {
    const dx = p[0] - K.c[0], dz = p[2] - K.c[1], r = Math.hypot(dx, dz), want = K.r + LG.pad;
    if (r < want) {
      if (r < 1e-6) p[2] = K.c[1] + want;
      else (p[0] = K.c[0] + (dx * want) / r), (p[2] = K.c[1] + (dz * want) / r);
    }
  }
  const C = caps?.filter((c) => LG.caps.includes(c.name));
  if (C?.length) {
    const q = fromHead(p);
    if (outOfCapsules(q, C, LG.pad)) p.splice(0, 3, ...toHead(q[0], q[1], q[2]));
  }
  return p;
}
/**
 * A beard hair's points (head-local) from its root h (nh the skin's normal there, d0 its way off the skin, both head-local
 * unit), len long in segs steps: lifted off the skin (beard.lift), each step's way turning from d0 to gravity by face.long.hang
 * as the hair passes face.long.bend (a short hair as it grows, a long one hanging), pulled by o.bias (its guides' moved tip) and
 * kept off the neck and the chest (hangCollide, o.caps).
 */
export function faceHang(h, nh, d0, len, segs, o = {}) {
  const LG = FACE.long, lift = o.lift ?? RULES.beard.lift, b = o.bias ?? null, ds = len / Math.max(1, segs);
  let p = h.map((x, k) => x + nh[k] * lift);
  const pts = [p.slice()];
  for (let s = 1; s <= segs; s++) {
    const w = LG.hang * sstep(LG.bend[0], LG.bend[1], ds * (s - 0.5));
    const d = norm([0, 1, 2].map((k) => d0[k] * (1 - w) + GRAV_H[k] * w + (b ? b[k] : 0)));
    p = hangCollide(p.map((x, k) => x + d[k] * ds), o.caps);
    pts.push(p.slice());
  }
  return pts;
}
/** (faceGuideArrays's) the beard's systems: [{ R (its fields), grow(h) }] — the beard itself (its formula, the style's zone, its painted delta) and the user's zones of base beard. */
function beardSystems(G, jawLine) {
  const Z = paintedZones(G, 'beard'), R = G?.regions?.beard, out = [];
  // (WP-MOUSTACHE: the moustache's guides its own: the beard alone the moustache not here; a beard leaving its zone to it)
  const RM = moustacheRegion(G), cut = RM ? (h) => 1 - beardZone(h, RM.zone) : null;
  const def = (h) => ictBeardMask(h, HAIR_RULES.beard, jawLine, R?.zone ?? null) * (cut ? cut(h) : 1);
  if (R && R.len > 0 && R.dens > 0 && !moustacheStyleOf(R.zone)) out.push({ R, grow: Z?.builtIn ? builtInGrow(Z, def) : def });
  for (const z of Z?.own ?? []) out.push({ R: z.R, grow: (h) => ownGrow(z, h) });
  return out;
}
/** (WP-MOUSTACHE) A groom's moustache region of its own (with a beard that grows: groom.regions.moustache), null when none. */
const moustacheRegion = (G) => ((R) => (R && R.len > 0 && R.dens > 0 && moustacheStyleOf(R.zone) ? R : null))(G?.regions?.moustache);
/** (faceGuideArrays's, WP-MOUSTACHE) the moustache's systems: [{ R, grow(h), id (its style) }]: the beard region when it is the moustache alone (its painted delta over it), the moustache's region. */
function moustacheSystems(G, jawLine) {
  const Z = paintedZones(G, 'beard'), R = G?.regions?.beard, RM = moustacheRegion(G), out = [];
  const idB = moustacheStyleOf(R?.zone);
  if (idB && R.len > 0 && R.dens > 0) {
    const def = (h) => ictBeardMask(h, HAIR_RULES.beard, jawLine, R.zone);
    out.push({ R, grow: Z?.builtIn ? builtInGrow(Z, def) : def, id: idB });
  }
  if (RM) out.push({ R: RM, grow: (h) => ictBeardMask(h, HAIR_RULES.beard, jawLine, RM.zone), id: moustacheStyleOf(RM.zone) });
  return out;
}
/** (faceGuideArrays's) roots by area × grow on the skin's triangles: count of them no nearer than gap × their spacing. → [{ h, p, n (figure), w (its grow) }]. */
function faceRoots(H, P, N, I, skinEnd, grow, count, gap, rnd, side = 0) {
  const tris = [];
  let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (a >= skinEnd || b >= skinEnd || c >= skinEnd) continue;
    const M = [0, 1, 2].map((k) => (H[a * 3 + k] + H[b * 3 + k] + H[c * 3 + k]) / 3);
    if (side && Math.sign(M[0]) !== side) continue;
    const m = grow(M);
    if (!(m > 0.02) || eyeballAt(M)) continue;
    const e1 = [0, 1, 2].map((k) => H[b * 3 + k] - H[a * 3 + k]), e2 = [0, 1, 2].map((k) => H[c * 3 + k] - H[a * 3 + k]);
    total += (Math.hypot(...cross(e1, e2)) / 2) * m;
    tris.push([a, b, c, total]);
  }
  if (!tris.length) return { roots: [], total: 0 };
  const n = typeof count === 'function' ? count(total) : count, g2 = (gap * Math.sqrt(total / Math.max(1, n))) ** 2, roots = [];
  for (let tries = 0; roots.length < n && tries < n * 40; tries++) {
    const x = rnd() * total;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (tris[m][3] < x) lo = m + 1;
      else hi = m;
    }
    const [a, b, c] = tris[lo];
    let u = rnd(), v = rnd();
    if (u + v > 1) (u = 1 - u), (v = 1 - v);
    const w0 = 1 - u - v, at = (A) => [0, 1, 2].map((k) => A[a * 3 + k] * w0 + A[b * 3 + k] * u + A[c * 3 + k] * v);
    const h = at(H), gw = grow(h);
    if (!(gw > 0.02) || eyeballAt(h) || roots.some((r) => (r.h[0] - h[0]) ** 2 + (r.h[1] - h[1]) ** 2 + (r.h[2] - h[2]) ** 2 < g2)) continue;
    roots.push({ h, p: at(P), n: norm(at(N)), w: gw });
  }
  return { roots, total };
}
/**
 * The face's guide strands on the ICT head (WP-BEARDGROOM, FEAT-374; the strands' editor draws and edits them as the scalp's):
 *  - **the beard** (its formula and style's zone, its painted delta, the user's zones of base beard: beardSystems): roots by area
 *    × grow (face.beard: perM2 of its area, min..max, gap), each laid as its cards are (beardFlow, or the comb for a zone's flow
 *    'comb'; off the skin by 1 − lie), as long as its system's length there (its edge shorter), face.segs steps (faceHang: a
 *    hair lengthened past face.long.from hangs; grow(k) its points as long × k, so a guide lengthened hangs as its cards do);
 *  - **the brows** (the brows' arch, browDensity, its painted delta and the user's brow zones): face.brows.count a side where the
 *    density is at least face.brows.min, laid along the brow (up at its inner end, out, down at the tail), as long as its hairs.
 * Each guide { r { h, p, n }, len, pad, pts, face ('beard' | 'brows'), collide, grow? }; no root on an eyeball or outside the
 * skin (skinEnd). The groom's edits of those zones on them (sim/hairGuideEdits.js applyGuideEdits: an edit matched among its
 * zone's guides alone). H head-local at rest, P N figure space, I the index; o { jawLine, caps (the body's colliders), seed,
 * X (the face's sculpt: the brows' line) }. → { guides, collide } or null (no face hair).
 */
export function faceGuideArrays(H, P, N, I, skinEnd, G, { jawLine = null, caps = null, seed = FACE.seed, X = null } = {}) {
  const rnd = lcg(seed >>> 0 || 1), guides = [], f = {}, BRB = RULES.beard, LG = FACE.long;
  const collide = (q) => hangCollide(q, caps);
  // the beard
  const SY = beardSystems(G, jawLine);
  if (SY.length) {
    const most = (h) => {
      let best = [0, SY[0]];
      for (const S of SY) {
        const g = S.grow(h);
        if (g > best[0]) best = [g, S];
      }
      return best;
    };
    const FB = FACE.beard;
    const { roots } = faceRoots(H, P, N, I, skinEnd, (h) => most(h)[0], (A) => Math.max(FB.min, Math.min(FB.max, Math.round(A * FB.perM2))), FB.gap, rnd);
    for (const { h, p, n: nF, w } of roots) {
      const [, S] = most(h);
      groomAt(G, S.R, p, f);
      if (!(f.len > 0)) continue;
      const nh = norm(toHeadDir(nF)), jaw = jawLine ? jawLine(h[2]) : -0.09;
      let t = S.R.flow === 'comb' ? [0, -1, 0.2] : beardFlow(h, jaw);
      t = norm(t.map((x, q) => x - nh[q] * dot(t, nh)));
      const rise = BRB.tilt * (1 - Math.min(0.95, f.lie ?? 0.7)) + 0.06;
      const d0 = norm(t.map((x, q) => x * Math.cos(rise) + nh[q] * Math.sin(rise)));
      const len = Math.min(LG.max, f.len * beardEdge(w)[1]);
      const pts = faceHang(h, nh, d0, len, FACE.segs, { caps, lift: FACE.lift });
      guides.push({ r: { h, p, n: nF }, len, pad: LG.pad, pts, face: 'beard', collide, grow: (k) => faceHang(h, nh, d0, Math.min(LG.max, len * k), FACE.segs, { caps, lift: FACE.lift }) });
    }
  }
  // the brows
  const R0 = G?.regions?.brows, Z = paintedZones(G, 'brows'), BR = RULES.brows;
  const has0 = !!R0 && R0.dens > 0;
  if (has0 || Z?.own.length) {
    const def = builtInGrow(Z, (h) => browDensity(h, X, BR));
    const dens = (h) => Math.max(has0 ? def(h) : 0, ...(Z?.own ?? []).map((z) => ownGrow(z, h)));
    const min = FACE.brows.min;
    for (const side of [-1, 1]) {
      const { roots } = faceRoots(H, P, N, I, skinEnd, (h) => (dens(h) >= min ? dens(h) : 0), FACE.brows.count, FACE.brows.gap, rnd, side);
      for (const { h, p, n: nF } of roots) {
        const nh = norm(toHeadDir(nF)), ax = Math.abs(h[0]), s = Math.sign(h[0]) || 1;
        const inner = 1 - sstep(BR.arch[0] * 0.6, BR.arch[0], ax), tail = sstep(BR.arch[1] * 0.85, BR.arch[1], ax);
        let d = [s * (1 - 0.55 * inner), 0.2 + 0.85 * inner - 0.45 * tail, 0];
        d = norm(d.map((x, m) => x - nh[m] * dot(d, nh)));
        const R = R0 ?? Z.own[0].R, len = ((BR.len[0] + BR.len[1]) / 2) * Math.min(1.4, Math.max(0.6, (R.len ?? 0.008) / 0.008));
        const pts = [];
        for (let si = 0; si <= FACE.segs; si++) pts.push(h.map((x, m) => x + nh[m] * FACE.lift + d[m] * len * (si / FACE.segs)));
        guides.push({ r: { h, p, n: nF }, len, pad: 0.001, pts, face: 'brows' });
      }
    }
  }
  // the moustache (WP-MOUSTACHE, FEAT-513: a groom of its own, alone or with a beard): its guides on its zone, laid by its style's
  // shape (moustachePath), kept out of the lips and the mouth (mouthGuard), each grown longer its style's way
  const MS = moustacheSystems(G, jawLine);
  if (MS.length) {
    const FM = FACE.moustache, T = lipFront(H, lipVertices(H, skinEnd)), L = HAIR_RULES.beard.lips;
    const most = (h) => {
      let best = [0, MS[0]];
      for (const S of MS) {
        const g = S.grow(h);
        if (g > best[0]) best = [g, S];
      }
      return best;
    };
    const mcollide = (q) => (mouthGuard(q, T), hangCollide(q, caps));
    const { roots } = faceRoots(H, P, N, I, skinEnd, (h) => most(h)[0], (A) => Math.max(FM.min, Math.min(FM.max, Math.round(A * FM.perM2))), FM.gap, rnd);
    for (const { h, p, n: nF, w } of roots) {
      const [, S] = most(h), sh = moustacheShape(S.id);
      groomAt(G, S.R, p, f);
      if (!(f.len > 0)) continue;
      const nh = norm(toHeadDir(nF)), jaw = jawLine ? jawLine(h[2]) : -0.09;
      let t = beardFlow(h, jaw);
      t = norm(t.map((x, q) => x - nh[q] * dot(t, nh)));
      const rise = BRB.tilt * (1 - Math.min(0.95, f.lie ?? 0.7)) + 0.06;
      const d0 = norm(t.map((x, q) => x * Math.cos(rise) + nh[q] * Math.sin(rise)));
      // (as long as its cards: its style's lenBy; one that does not hang over the lips no longer than its room to them)
      const room = Math.max(0, lipDistance(h) + L.clear) * 0.7 + (h[1] > L.y ? BRB.lipOver : 0);
      let len = f.len * beardEdge(w)[1] * moustacheLenBy(sh, Math.abs(h[0]));
      if (!sh.over) len = Math.max(0.0006, Math.min(len, room));
      len = Math.min(LG.max, len);
      const mk = (l) => moustachePath(h, nh, d0, l, FACE.segs, sh, { caps, lift: FACE.lift, guard: T });
      guides.push({ r: { h, p, n: nF }, len, pad: LG.pad, pts: mk(len), face: 'moustache', style: S.id, collide: mcollide, grow: (k) => mk(Math.min(LG.max, len * k)) });
    }
  }
  if (!guides.length) return null;
  if (G?.guides?.length) applyGuideEdits(guides, G.guides, collide);
  return { guides, collide };
}
