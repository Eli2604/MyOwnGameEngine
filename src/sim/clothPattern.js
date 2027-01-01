/**
 * Cloth by patterns (the sculpting tool's phase 4, PLAN3 CM): a garment is made of flat panels
 * (front, back, sleeves, collar, cuffs, legs, hood…) cut as 2D outlines and sewn edge to edge, then
 * draped round the bare sculpted body (sim/clothDrape.js). Pure data, no three.js: it runs in node,
 * a worker or the page.
 *
 * A panel: { n (its name), part (where on the body it is placed: PARTS), at (the angle round the
 * part its middle faces: 0 the front, π the back; an arm's 0 its top), y (m down the part from its
 * top where the panel's v = 0 is), span (the angle round the part it covers when placed), pts:
 * [[u, v, b], …] (the outline, metres: u across, v down; b the bulge of the edge from this point
 * to the next, its handle: the curve's middle pushed out by b × the edge's length, to the edge's
 * left), e: [labels of the edges], pin: [edges held on the body: a waistband, a collar, a cloak's
 * neck], live: 0 | 1 (moves with the wind and his motion close up: a skirt, a cape, a coat's tails)
 * }.
 * A seam: [panel a, edge a, panel b, edge b]: the two edges sewn along their lengths (their
 * direction found when they are placed: the nearer pairing of their ends).
 * A garment: { t (its template), n, mat (CLOTH_MATERIALS), col, col2 ('#rrggbb': the cloth and
 * its print's second colour), print (PRINTS), ease (the fit: × 1 + ease across, −0.1 tight ..
 * 0.5 loose), thick (mm), layer (0 next to the skin: trousers 0, a shirt 1 over them, a jacket 2, a coat 3), panels,
 * seams, tuck (1: tucked into what he wears on his legs: put on before it, its tail cut short inside it; FEAT-353),
 * fasten, open, pockets (FEAT-409: its fastening (one of its template's fastens.kinds: a zip, buttons, snaps, a hood's
 * drawstring), how open it is (0 shut .. 1, from the top down) and its pockets (patch, welt, flap, none): its panels cut
 * for them, sim/clothFasten.js) } or a shell ({ shell: 'feet' | 'hands', h: a boot's shaft (m) }: boots and gloves, no
 * panels). A panel cut in two for a closure is marked half (placed as the whole was); a pocket's lift (m) stands it out
 * over the cloth under it (sim/clothDrape.js).
 * The clothes of a man: { v: 1, g: [garments] } in his looks (`looks.cloth`, ai/agents.js).
 *
 *   CLOTH_MATERIALS, PRINTS, PARTS, CLOTH_TEMPLATES   what there is
 *   templateGarment(key, over)   a garment from its template (a fresh copy)
 *   normalizeCloth(c)            cleaned (null: none), what the agent keeps
 *   encodeCloth(c) / decodeCloth(s)  compact: the template's panels left out where unchanged, mm
 *   clothKey(c), garmentKey(g)   what a drape is cached by
 *   outlineOf(panel, seg)        the outline as a polyline (the bulges drawn), each point's edge and t
 *   edgeCurve(panel, e, seg)     an edge's points
 *   sewn(g)                      whether every panel edge that is not a hem, an opening or pinned is sewn
 *   refasten(g, patch)           its fastening, open or pockets changed (its pattern cut again where it is its template's)
 */
import GARMENT_RULES from '../files/rules/garments.json' with { type: 'json' };
import CLOTH_KINDS from '../files/rules/clothKinds.json' with { type: 'json' };
import { fastenMade, openOf, POCKET_KINDS } from './clothFasten.js';

const TAU = Math.PI * 2;
/** (FEAT-361, WP-PIRATEKIT: a cloth worn on his head: garments.json headCloth, the bandana's turn, knot and tails) */
export const HEAD_CLOTH = GARMENT_RULES.headCloth;
/** The templates his scalp's hair is not drawn under (the bandana). */
export const HIDES_HAIR = new Set(HEAD_CLOTH.hidesHair ?? []);

/**
 * The cloths: stretch (how hard it holds its length, 0..1), bend (how stiff it folds, 0..1), weight
 * (kg/m²), friction (on the body and the layer under it), rough (its look), sheen, thick (mm, its
 * default), label.
 */
export const CLOTH_MATERIALS = {
  cotton: { label: 'Cotton', stretch: 0.9, bend: 0.12, weight: 0.15, friction: 0.5, rough: 0.85, sheen: 0.4, thick: 0.8 },
  wool: { label: 'Wool', stretch: 0.82, bend: 0.3, weight: 0.35, friction: 0.7, rough: 0.92, sheen: 0.6, thick: 2 },
  leather: { label: 'Leather', stretch: 0.98, bend: 0.75, weight: 0.8, friction: 0.6, rough: 0.5, sheen: 0.15, thick: 2.5 },
  canvas: { label: 'Canvas', stretch: 0.97, bend: 0.5, weight: 0.4, friction: 0.6, rough: 0.9, sheen: 0.3, thick: 1.2 },
  denim: { label: 'Denim', stretch: 0.95, bend: 0.42, weight: 0.45, friction: 0.65, rough: 0.88, sheen: 0.3, thick: 1.2 },
  silk: { label: 'Silk', stretch: 0.86, bend: 0.03, weight: 0.07, friction: 0.2, rough: 0.35, sheen: 1, thick: 0.3 },
  nylon: { label: 'Nylon', stretch: 0.9, bend: 0.1, weight: 0.1, friction: 0.25, rough: 0.45, sheen: 0.7, thick: 0.5 },
  // (FEAT-408: the cloths that are not a plain weave. Glitter: a sequinned or metal-fleck cloth, hard and quick to
  // catch the light; faux fur: a pile (hair, fuzzles) that is thick and holds its shape, its pile drawn by its fabric
  // (operator/clothFigure.js FABRICS) and not yet as hair cards; see-through is the sheer cloths' open, below.)
  glitter: { label: 'Glitter (sequins)', stretch: 0.94, bend: 0.2, weight: 0.18, friction: 0.45, rough: 0.18, sheen: 1, thick: 0.4 },
  fauxFur: { label: 'Faux fur (hair, fuzzles)', stretch: 0.78, bend: 0.24, weight: 0.55, friction: 0.85, rough: 0.95, sheen: 0.9, thick: 6 },
};
// the sheer cloths (AAA-4: voile, organza, chiffon, gauze; src/files/rules/garments.json sheer.cloths): open, the share of
// light through the weave (operator/clothFigure.js clothMaterial draws them see-through; their skin is not cut under them)
for (const [k, c] of Object.entries(GARMENT_RULES.sheer.cloths)) {
  const { fabric, ...rest } = c;
  CLOTH_MATERIALS[k] = rest;
}
/** How open a cloth is (0: opaque; the sheer cloths' open). */
// the hair-like cloths (FEAT-408, WP-CLOTHMAT: mohair, angora; src/files/rules/clothKinds.json hairy.cloths): a knit with a
// halo of fibres (its fabric and pile drawn by operator/clothFigure.js, its shells by operator/clothPile.js)
for (const [k, c] of Object.entries(CLOTH_KINDS.hairy.cloths)) {
  const { fabric, pile, ...rest } = c;
  CLOTH_MATERIALS[k] = rest;
}
export const clothOpen = (mat) => CLOTH_MATERIALS[mat]?.open ?? 0;
export const CLOTH_MATERIAL_KEYS = Object.keys(CLOTH_MATERIALS);
/** The prints (drawn in its shader: operator/clothFigure.js). */
export const PRINTS = ['plain', 'stripes', 'check', 'camo', 'dots', 'herringbone', 'cross'];
/** Where a panel is placed (sim/clothDrape.js FRAMES). */
export const PARTS = ['torso', 'armL', 'armR', 'legL', 'legR', 'head', 'neck'];
export const SHELLS = ['feet', 'hands'];

const rgbHex = (h, d) => (/^#[0-9a-f]{6}$/i.test(String(h ?? '')) ? String(h).toLowerCase() : d);
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const mm = (v) => Math.round(v * 1000) / 1000;

/* ---------- the templates ---------- */
// (the outlines below are the average man's (sim/body.js), in the held-rifle bind pose's measures:
// chest 0.86 m round, waist 0.81, hips 0.92; the torso's wrap starts at 1.50 m, the waist ~0.42 down)
const P = (n, part, at, y, pts, e, o = {}) => ({ n, part, at, y, span: o.span ?? null, pts, e, pin: o.pin ?? [], live: o.live ?? 0 });
/** A panel's outline mirrored across u (its edges' order reversed so it still runs the same way round). */
function mirrorPanel(p, n, at, swap = (l) => l) {
  const k = p.pts.length;
  const pts = [], e = [];
  for (let i = 0; i < k; i++) {
    // (the mirror reverses the outline: point i goes to k-1-i; edge i (i→i+1) to edge k-2-i (from k-2-i to k-1-i))
    const q = p.pts[(k - i) % k];
    pts.push([-q[0], q[1], 0]);
  }
  for (let i = 0; i < k; i++) {
    // the edge from new i to new i+1 is the old edge from (k-i-1) to (k-i): its bulge, to the edge's left again
    const old = (k - i - 1 + k) % k;
    pts[i][2] = p.pts[old][2];
    e.push(swap(p.e[old]));
  }
  return { ...p, n, at, pts, e, pin: p.pin.map(swap) };
}

/**
 * The body of a shirt or a coat: front and back from the shoulders, armholes, side seams, its hem
 * len down. w: half its width at the chest; hemW: half at the hem (a coat's skirts flare); neck: its
 * front's depth.
 */
function bodice({ w = 0.235, len = 0.66, hemW = null, neck = 0.07, ah = 0.23, live = 0 } = {}) {
  const hw = hemW ?? w;
  const front = P('front', 'torso', 0, 0, [
    [-0.075, 0, neck / 0.15], [0.075, 0, 0], [0.19, 0.04, 0.12], [w, ah, 0], [hw, len, 0.02 * Math.sign(hw - w)], [-hw, len, 0], [-w, ah, 0.02 * Math.sign(hw - w)], [-0.19, 0.04, 0.12],
  ], ['neck', 'shL', 'ahL', 'sideL', 'hem', 'sideR', 'ahR', 'shR'], { live });
  // (the edges' bulges: the neckline sags into the chest, the armholes scoop in, the hem flat)
  front.pts[1][2] = 0;
  front.pts[2][2] = 0.12;
  front.pts[3][2] = 0;
  front.pts[4][2] = 0;
  front.pts[5][2] = 0;
  front.pts[6][2] = 0.12;
  front.pts[7][2] = 0;
  const back = mirrorPanel(front, 'back', Math.PI);
  back.pts.forEach((q, i) => back.e[i] === 'neck' && (q[2] = 0.12));
  return [front, back];
}
/** A sleeve on an arm: its cap sewn into the armholes (capF the front's, capB the back's), its seam under the arm, the cuff. */
function sleeve(side, { len = 0.22, w = 0.18, cuffW = 0.16, live = 0 } = {}) {
  return P('sleeve' + side, 'arm' + side, 0, -0.02, [
    [-w, 0.08, -0.12], [0, -0.04, -0.12], [w, 0.08, 0], [cuffW, len, 0], [-cuffW, len, 0],
  ], ['capF', 'capB', 'seamB', 'cuff', 'seamA'], { span: TAU, live });
}
/** A band round an arm at its wrist (a cuff) or turned back (a coat's). */
function cuff(side, y, { w = 0.15, h = 0.06 } = {}) {
  return P('cuff' + side, 'arm' + side, 0, y, [[-w, 0, 0], [w, 0, 0], [w, h, 0], [-w, h, 0]], ['top', 'seamB', 'edge', 'seamA'], { span: TAU });
}
/** A collar's halves round the neck (front, back), standing from the neckline. */
function collar(h = 0.05, [fr, bk] = []) {
  const fw = fr ? edgeLength(fr, fr.e.indexOf('neck')) / 2 : 0.1, bw = bk ? edgeLength(bk, bk.e.indexOf('neck')) / 2 : 0.1;
  const f = P('collarF', 'neck', 0, 0, [[-fw, 0, 0], [fw, 0, 0], [fw, h, 0], [-fw, h, 0]], ['top', 'sideL', 'bottom', 'sideR'], { span: Math.PI });
  const b = P('collarB', 'neck', Math.PI, 0, [[-bw, 0, 0], [bw, 0, 0], [bw, h, 0], [-bw, h, 0]], ['top', 'sideR', 'bottom', 'sideL'], { span: Math.PI });
  return [f, b];
}
/** A leg's front and back (trousers, breeches: len to the ankle or the knee), the crotch's curves, the waist pinned. */
function legs(side, { len = 1.0, w = 0.15, hem = 0.105, ease = 0 } = {}) {
  const k = 1 + ease;
  const hm = hem * k;
  const front = P('front' + side, 'leg' + side, 0, 0, [
    [-0.1 * k, 0, 0], [w * k, 0, -0.06], [hm, len, 0], [-hm + 0.01, len, 0], [-0.135 * k, 0.27, 0.12],
  ], ['waist', 'side', 'hem', 'inseam', 'cf'], { pin: ['waist'] });
  const back = P('back' + side, 'leg' + side, Math.PI, 0, [
    [-(w + 0.01) * k, -0.01, 0], [0.12 * k, -0.035, 0.1], [0.17 * k, 0.29, 0], [hm + 0.01, len, 0], [-hm - 0.005, len, 0],
  ], ['waist', 'cb', 'inseam', 'hem', 'side'], { pin: ['waist'] });
  // (the left leg's front has its crotch inside (u < 0: toward −x); its back, turned π, too at u > 0; the right leg mirrored)
  if (side === 'R') return [mirrorPanel(front, 'frontR', 0), mirrorPanel(back, 'backR', Math.PI)];
  return [front, back];
}
/** A skirt's front and back from the waist, flaring to its hem. */
function skirtPanels(len = 0.55, hem = 0.32, waist = 0.2, y = 0.42) {
  const f = P('front', 'torso', 0, y, [[-waist, 0, 0], [waist, 0, 0], [hem, len, 0], [-hem, len, -0.04]], ['waist', 'sideL', 'hem', 'sideR'], { pin: ['waist'], live: 1, span: Math.PI });
  const b = P('back', 'torso', Math.PI, y, [[-waist, 0, 0], [waist, 0, 0], [hem, len, 0], [-hem, len, -0.04]], ['waist', 'sideR', 'hem', 'sideL'], { pin: ['waist'], live: 1, span: Math.PI });
  return [f, b];
}
const S = (a, ea, b, eb) => [a, ea, b, eb];
/** The seams of a bodice and its sleeves (by name). */
const BODICE_SEAMS = [S('front', 'shL', 'back', 'shL'), S('front', 'shR', 'back', 'shR'), S('front', 'sideL', 'back', 'sideL'), S('front', 'sideR', 'back', 'sideR')];
const SLEEVE_SEAMS = (s) => [S('sleeve' + s, 'capF', 'front', 'ah' + s), S('sleeve' + s, 'capB', 'back', 'ah' + s), S('sleeve' + s, 'seamA', 'sleeve' + s, 'seamB')];
const CUFF_SEAMS = (s) => [S('cuff' + s, 'top', 'sleeve' + s, 'cuff'), S('cuff' + s, 'seamA', 'cuff' + s, 'seamB')];
const COLLAR_SEAMS = [S('collarF', 'bottom', 'front', 'neck'), S('collarB', 'bottom', 'back', 'neck'), S('collarF', 'sideL', 'collarB', 'sideL'), S('collarF', 'sideR', 'collarB', 'sideR')];
const LEG_SEAMS = [S('frontL', 'side', 'backL', 'side'), S('frontL', 'inseam', 'backL', 'inseam'), S('frontR', 'side', 'backR', 'side'), S('frontR', 'inseam', 'backR', 'inseam'), S('frontL', 'cf', 'frontR', 'cf'), S('backL', 'cb', 'backR', 'cb')];

/* ---------- a gown, a dress or a skirt cut to a style (FEAT-495, WP-GOWN2) ---------- */
/**
 * Its top (strapless, straps, sleeves; a skirt none), its silhouette (fitted, flared, mermaid), its length (hip, knee,
 * calf, ankle, floor), a slit (which side, how high: its side seam left open below its top, an opening), a train (its
 * back's hem carried out behind, onto the floor) and its bodice (plain, a corset's narrow waist, draped). The front's
 * sides a profile of half widths down the body, the back its mirror (garments.json gown).
 */
export const GOWN_TOPS = ['strapless', 'straps', 'halter', 'sleeves'];
export const GOWN_SILHOUETTES = ['fitted', 'flared', 'mermaid'];
export const GOWN_LENGTHS = ['hip', 'knee', 'calf', 'ankle', 'floor'];
export const GOWN_BODICES = ['plain', 'corset', 'draped'];
const GOWN = GARMENT_RULES.gown;
/**
 * A style made whole: { top ('none': a skirt), silhouette, length, slit ({ side 'L' | 'R', height: its top, m over the
 * floor } | null), train (m behind), bodice }.
 */
export function gownStyle(s = {}, skirt = false) {
  const sl = s?.slit && (s.slit.side === 'L' || s.slit.side === 'R') ? { side: s.slit.side, height: mm(num(s.slit.height, GOWN.slitHeight[0], GOWN.slitHeight[1], 0.6)) } : null;
  return {
    top: skirt ? 'none' : GOWN_TOPS.includes(s?.top) ? s.top : 'straps',
    silhouette: GOWN_SILHOUETTES.includes(s?.silhouette) ? s.silhouette : 'fitted',
    length: GOWN_LENGTHS.includes(s?.length) ? s.length : skirt ? 'knee' : 'floor',
    slit: sl,
    train: mm(num(s?.train, 0, GOWN.trainMax, 0)),
    bodice: !skirt && GOWN_BODICES.includes(s?.bodice) ? s.bodice : 'plain',
  };
}
/** The side's profile down from its top, [[v, half width], …]: (the bust,) the waist, the hips, (the knee,) the hem. */
export function gownProfile(st, skirt = false) {
  const len = GOWN.hemAt[st.length];
  const W = GOWN.widths[st.silhouette];
  const waist = st.bodice === 'corset' ? GOWN.corsetWaist : GOWN.waist;
  const bust = GOWN.bust + (st.bodice === 'draped' ? GOWN.drape.bust : 0);
  const prof = skirt ? [[GOWN.waistV, waist]] : [[GOWN.armpit, bust], [GOWN.waistV, waist]];
  if (len <= GOWN.hipsV + 0.03) {
    prof.push([len, GOWN.hips]);
    return prof;
  }
  prof.push([GOWN.hipsV, GOWN.hips]);
  // (the hips to the knee: their widths between, then out to the hem by how far below the knee it is)
  const knee = W.knee;
  if (len < GOWN.kneeV - 0.03) prof.push([len, GOWN.hips + ((knee - GOWN.hips) * (len - GOWN.hipsV)) / (GOWN.kneeV - GOWN.hipsV)]);
  else if (len <= GOWN.kneeV + 0.03) prof.push([len, knee]);
  else prof.push([GOWN.kneeV, knee], [len, knee + ((W.hem - knee) * (len - GOWN.kneeV)) / (GOWN.hemAt.floor - GOWN.kneeV)]);
  return prof;
}
/** The style's panels and seams by name (a skirt: from the waist, no top). */
export function gownMade(style = {}, skirt = false) {
  const st = gownStyle(style, skirt);
  const prof = gownProfile(st, skirt);
  const len = prof[prof.length - 1][0];
  // (a slit: a point on its side at its top (v down), the side open below it)
  const slitV = st.slit ? Math.min(len - 0.05, Math.max(prof[0][0] + 0.1, GOWN.wrapTop - st.slit.height)) : null;
  const sideOf = (side) => {
    const p = prof.map((q) => q.slice());
    if (slitV != null && st.slit.side === side && !p.some(([v]) => Math.abs(v - slitV) < 0.01)) {
      const k = p.findIndex(([v]) => v > slitV);
      const [v0, w0] = p[k - 1], [v1, w1] = p[k];
      p.splice(k, 0, [slitV, w0 + ((w1 - w0) * (slitV - v0)) / (v1 - v0)]);
    }
    return p;
  };
  const L = sideOf('L'), R = sideOf('R');
  const edge = (side, k, a, b) => (slitV != null && st.slit.side === side && Math.min(a, b) >= slitV - 0.005 ? 'opening' : `side${side}${k}`);
  const cut = !skirt && st.top !== 'strapless';
  // (FEAT-495, WP-SCRIPTRUN2: a halter: its neckline straight over the bust, thin straps from it up to the sides of her neck; its
  // back strapless)
  const halter = !skirt && st.top === 'halter', H = GOWN.halter;
  const sh = st.top === 'sleeves' ? GOWN.shoulder : GOWN.strap;
  const neckSag = st.bodice === 'draped' ? GOWN.drape.neck : st.top === 'straps' ? GOWN.sweetheart : halter ? H.neckSag : GOWN.neckSag;
  // (its outline: from her right to her left (u < 0 her right), then down her left side, across the hem, up her right;
  // its top cut for straps or sleeves (topCut), else straight across, held at it)
  const outline = (topCut) => {
    const pts = [], e = [];
    if (topCut && halter) {
      // (the neckline across, a strap up to her neck (its inner edge, its top, its outer edge), the neckline on to her side)
      pts.push([-H.base, H.neckV, neckSag], [H.base, H.neckV, 0], [H.neck, 0, 0], [H.neck + H.width, 0, 0], [H.base + H.width, H.neckV, 0]);
      e.push('neck', 'strapInL', 'shL', 'strapOutL', 'cutL');
    } else if (topCut) {
      pts.push([-sh[0], 0, neckSag], [sh[0], 0, 0], [sh[1], sh[2], 0.12]);
      // (no sleeve: its armholes cut open, a hem's edge)
      e.push('neck', 'shL', st.top === 'sleeves' ? 'ahL' : 'cutL');
    } else {
      pts.push([-R[0][1], R[0][0], 0]);
      e.push(skirt ? 'waist' : 'top');
    }
    pts.push([L[0][1], L[0][0], 0]);
    for (let k = 1; k < L.length; k++) {
      e.push(edge('L', k - 1, L[k - 1][0], L[k][0]));
      pts.push([L[k][1], L[k][0], 0]);
    }
    e.push('hem');
    for (let k = R.length - 1; k >= 1; k--) {
      pts.push([-R[k][1], R[k][0], 0]);
      e.push(edge('R', k - 1, R[k - 1][0], R[k][0]));
    }
    if (topCut && halter) {
      pts.push([-R[0][1], R[0][0], 0], [-H.base - H.width, H.neckV, 0], [-H.neck - H.width, 0, 0], [-H.neck, 0, 0]);
      e.push('cutR', 'strapOutR', 'shR', 'strapInR');
    } else if (topCut) {
      pts.push([-R[0][1], R[0][0], 0.12], [-sh[1], sh[2], 0]);
      e.push(st.top === 'sleeves' ? 'ahR' : 'cutR', 'shR');
    }
    return { pts, e };
  };
  // (a skirt's v from its waist: the panel placed there)
  const y0 = skirt ? GOWN.waistV : 0;
  const panelOf = (n, topCut) => {
    const { pts, e } = outline(topCut);
    // (a halter's front held at its neckline over the bust as a strapless top is: its straps too thin to hold it up)
    return P(n, 'torso', 0, y0, pts.map(([u, v, b]) => [u, mm(v - y0), b]), e, { live: 1, pin: topCut ? (halter ? ['neck', 'cutL', 'cutR'] : []) : [skirt ? 'waist' : 'top'], span: skirt ? Math.PI : null });
  };
  const front = panelOf('front', cut);
  const back = mirrorPanel(halter ? panelOf('back', false) : front, 'back', Math.PI);
  if (cut && !halter) back.pts.forEach((q, i) => back.e[i] === 'neck' && (q[2] = 0.12));
  if (st.train > 0) {
    // (its back's hem split at its middle and carried out behind: it lies on the floor)
    const h = back.e.indexOf('hem');
    const a = back.pts[h], b = back.pts[(h + 1) % back.pts.length];
    back.pts.splice(h + 1, 0, [mm((a[0] + b[0]) / 2), mm(Math.max(a[1], b[1]) + st.train), 0]);
    back.e.splice(h, 1, 'hemL', 'hemR');
  }
  const panels = [front, back];
  const seams = front.e.filter((n) => /^(side[LR]\d+|sh[LR])$/.test(n) && back.e.includes(n)).map((n) => S('front', n, 'back', n));
  if (st.top === 'sleeves') {
    const o = GOWN.sleeve;
    panels.push(sleeve('L', o), sleeve('R', o));
    seams.push(...SLEEVE_SEAMS('L'), ...SLEEVE_SEAMS('R'));
  }
  if (halter) {
    // (the cord round the back of her neck, from one strap's top to the other's: behind her (at π) +u is her right)
    // (FEAT-495, WP-SCRIPTRUN4, the lead: the cord's ends floated off her: it went round her neck 4 cm over the straps'
    // tops, the seams pulled up between; now nearer their height (garments.json gown.halter.cord.y), and tied at her nape:
    // the knot's square over it and its two ends hanging from it down her back (one panel, as the bandana's knot:
    // gown.halter.knot, tails), standing knot.lift off the cord. Not pinned round her neck: pinned, its ends stood out
    // from her neck's sides as flat wings where the straps' tops pulled them)
    // (FEAT-495, WP-SCRIPTRUN5, the lead: "a thin cord in the gown's colour, lying smoothly round the neck": the cord, its knot and
    // its two ends drawn as round cords of tube.r along their panels' middle lines (operator/clothFasten.js tube; the panels' own
    // cloth not drawn, sim/clothDrape.js finish), the knot tube.knot thick across it; the panels still placed and seamed as before)
    const C = H.cord, w = C.len / 2, K = H.knot, T = H.tails, v1 = K.h + T.len, TB = C.tube;
    const cord = P('cord', 'neck', Math.PI, C.y, [[-w, 0, 0], [w, 0, 0], [w, C.h, 0], [-w, C.h, 0]], ['top', 'endR', 'bottom', 'endL'], { span: C.len / C.r });
    if (TB) cord.tube = [{ pts: [[-w, mm(C.h / 2)], [w, mm(C.h / 2)]], r: TB.r }];
    panels.push(cord);
    seams.push(S('front', 'shL', 'cord', 'endL'), S('front', 'shR', 'cord', 'endR'));
    if (K && T) {
      const knot = P('knot', 'neck', Math.PI, K.y, [
        [-K.w, 0, 0], [K.w, 0, 0], [K.w, K.h, 0], [K.w + T.spread, v1, 0], [K.w + T.spread - T.tip, v1, 0], [0, K.h + T.notch, 0], [-K.w - T.spread + T.tip, v1, 0], [-K.w - T.spread, v1, 0], [-K.w, K.h, 0],
      ], ['top', 'r', 'edge', 'endB', 'edge', 'edge', 'endA', 'edge', 'l'], { pin: ['top'], span: 0.6 });
      // (the knot a short thick cord on the cord's middle line; each end a cord from it, down its square's middle to its foot's
      // middle: the knot's lines' points on the cord name it, the knot's own panel hangs a little under it)
      const mid = mm(C.h / 2), tip = (sg) => [mm(sg * (K.w + T.spread - T.tip / 2)), mm(v1)];
      if (TB) knot.tube = [{ pts: [[-K.w, mid, 'cord'], [K.w, mid, 'cord']], r: TB.knot }, ...[-1, 1].map((sg) => ({ pts: [[mm((sg * K.w) / 2), mid, 'cord'], [mm((sg * K.w) / 2), mm(K.h)], tip(sg)], r: TB.r }))];
      panels.push({ ...knot, lift: K.lift });
    }
  }
  return { panels, seams };
}

/**
 * How a person walks in what she wears (FEAT-495, WP-SCRIPTRUN2; garments.json gown.walk): 'gown' in a narrow long skirt (a
 * gown's or a styled skirt's silhouette and length among walk's), the calm walk's short steps; else null. cloth: looks.cloth.
 */
export function clothGait(cloth) {
  const W = GOWN.walk, C = normalizeCloth(cloth);
  for (const g of C?.g ?? []) {
    if (!g.style || !CLOTH_TEMPLATES[g.t]?.styled) continue;
    if (W.lengths.includes(g.style.length) && W.silhouettes.includes(g.style.silhouette)) return 'gown';
  }
  return null;
}
/** The gait's numbers (garments.json gown.walk): { amp, knee, speed } for 'gown', else null. */
export const gaitOf = (gait) => (gait === 'gown' ? GOWN.walk : null);
/** The heel she stands on in what she wears (m): her feet shell's heel, 0 without (FEAT-495, WP-SCRIPTRUN2: operator/rig.js heelStep). */
export function clothHeel(cloth) {
  const C = normalizeCloth(cloth);
  return Math.max(0, ...(C?.g ?? []).filter((g) => g.shell === 'feet').map((g) => g.heel ?? 0));
}

/**
 * The templates: label, the garment's defaults (material, colour, print, layer, thickness) and its
 * panels and seams by name (make()); a shell has none.
 */
export const CLOTH_TEMPLATES = {
  tshirt: { label: 'T-shirt', mat: 'cotton', col: '#c8c4b8', layer: 1, make: () => ({ panels: [...bodice(), sleeve('L'), sleeve('R')], seams: [...BODICE_SEAMS, ...SLEEVE_SEAMS('L'), ...SLEEVE_SEAMS('R')] }) },
  shirt: {
    label: 'Shirt (long sleeves, collar, cuffs)', mat: 'cotton', col: '#e4e0d4', layer: 1,
    fastens: { kinds: ['buttons', 'snaps'], line: 'front', count: 7 }, pockets: [{ host: 'front', u: 0.1, v: 0.2, w: 0.11, h: 0.13 }],
    make: () => ({ panels: [...bodice({ len: 0.72 }), sleeve('L', { len: 0.5, cuffW: 0.13 }), sleeve('R', { len: 0.5, cuffW: 0.13 }), cuff('L', 0.48, { w: 0.13 }), cuff('R', 0.48, { w: 0.13 }), ...collar(0.05, bodice({ len: 0.72 }))], seams: [...BODICE_SEAMS, ...SLEEVE_SEAMS('L'), ...SLEEVE_SEAMS('R'), ...CUFF_SEAMS('L'), ...CUFF_SEAMS('R'), ...COLLAR_SEAMS] }),
  },
  jacket: {
    label: 'Jacket', mat: 'wool', col: '#4a4a52', layer: 2, ease: 0.08,
    fastens: { kinds: ['zip', 'buttons', 'snaps'], line: 'front', count: 4 }, pockets: [{ host: 'front', u: 0.13, v: 0.5, w: 0.15, h: 0.15 }, { host: 'front', u: -0.13, v: 0.5, w: 0.15, h: 0.15 }],
    make: () => ({ panels: [...bodice({ w: 0.25, len: 0.74, neck: 0.1, ah: 0.25 }), sleeve('L', { len: 0.55, w: 0.2, cuffW: 0.15 }), sleeve('R', { len: 0.55, w: 0.2, cuffW: 0.15 }), ...collar(0.06, bodice({ w: 0.25, len: 0.74, neck: 0.1, ah: 0.25 }))], seams: [...BODICE_SEAMS, ...SLEEVE_SEAMS('L'), ...SLEEVE_SEAMS('R'), ...COLLAR_SEAMS] }),
  },
  coat: {
    label: 'Coat (to the knee)', mat: 'wool', col: '#3a3630', layer: 3, ease: 0.1,
    fastens: { kinds: ['buttons', 'zip'], line: 'front', count: 5 }, pockets: [{ host: 'front', u: 0.15, v: 0.56, w: 0.17, h: 0.17 }, { host: 'front', u: -0.15, v: 0.56, w: 0.17, h: 0.17 }],
    make: () => ({ panels: [...bodice({ w: 0.26, len: 1.05, hemW: 0.34, neck: 0.1, ah: 0.26, live: 1 }), sleeve('L', { len: 0.56, w: 0.21, cuffW: 0.16 }), sleeve('R', { len: 0.56, w: 0.21, cuffW: 0.16 }), ...collar(0.07, bodice({ w: 0.26, len: 1.05, hemW: 0.34, neck: 0.1, ah: 0.26, live: 1 }))], seams: [...BODICE_SEAMS, ...SLEEVE_SEAMS('L'), ...SLEEVE_SEAMS('R'), ...COLLAR_SEAMS] }),
  },
  smock: {
    label: 'Combat smock', mat: 'canvas', col: '#5a5e44', col2: '#2e3324', print: 'camo', layer: 2, ease: 0.1,
    fastens: { kinds: ['zip', 'snaps', 'buttons'], line: 'front', count: 6 },
    pockets: [{ host: 'front', u: 0.11, v: 0.2, w: 0.13, h: 0.15 }, { host: 'front', u: -0.11, v: 0.2, w: 0.13, h: 0.15 }, { host: 'front', u: 0.14, v: 0.52, w: 0.15, h: 0.16 }, { host: 'front', u: -0.14, v: 0.52, w: 0.15, h: 0.16 }],
    make: () => ({ panels: [...bodice({ w: 0.255, len: 0.8, neck: 0.08, ah: 0.25 }), sleeve('L', { len: 0.56, w: 0.2, cuffW: 0.14 }), sleeve('R', { len: 0.56, w: 0.2, cuffW: 0.14 }), cuff('L', 0.54, { w: 0.14 }), cuff('R', 0.54, { w: 0.14 }), ...collar(0.06, bodice({ w: 0.255, len: 0.8, neck: 0.08, ah: 0.25 }))], seams: [...BODICE_SEAMS, ...SLEEVE_SEAMS('L'), ...SLEEVE_SEAMS('R'), ...CUFF_SEAMS('L'), ...CUFF_SEAMS('R'), ...COLLAR_SEAMS] }),
  },
  trousers: { label: 'Trousers', mat: 'cotton', col: '#3c3a36', layer: 0, fastens: { kinds: ['zip', 'buttons'], line: 'fly', count: 4 }, pockets: [{ host: 'backL', u: -0.02, v: 0.09, w: 0.13, h: 0.14 }, { host: 'backR', u: 0.02, v: 0.09, w: 0.13, h: 0.14 }], make: () => ({ panels: [...legs('L'), ...legs('R')], seams: LEG_SEAMS }) },
  cargo: {
    label: 'Cargo trousers', mat: 'canvas', col: '#5a5e44', col2: '#2e3324', print: 'camo', layer: 0, ease: 0.08,
    // (FEAT-409: its pockets, unless the garment asks for others, the two pinned side panels it always had)
    fastens: { kinds: ['zip', 'buttons'], line: 'fly', count: 4 },
    pockets: [{ part: 'legL', at: Math.PI / 2, y: 0.42, w: 0.14, h: 0.2 }, { part: 'legR', at: -Math.PI / 2, y: 0.42, w: 0.14, h: 0.2 }, ...[{ host: 'backL', u: -0.02, v: 0.09, w: 0.13, h: 0.14 }, { host: 'backR', u: 0.02, v: 0.09, w: 0.13, h: 0.14 }]],
    make: () => {
      const pk = (s) => P('pocket' + s, 'leg' + s, s === 'L' ? Math.PI / 2 : -Math.PI / 2, 0.42, [[-0.07, 0, 0], [0.07, 0, 0], [0.07, 0.2, 0], [-0.07, 0.2, 0]], ['top', 'r', 'bottom', 'l'], { pin: ['top', 'r', 'bottom', 'l'] });
      return { panels: [...legs('L', { w: 0.16, hem: 0.11 }), ...legs('R', { w: 0.16, hem: 0.11 }), pk('L'), pk('R')], seams: LEG_SEAMS };
    },
  },
  breeches: { label: 'Breeches (period, to the knee)', mat: 'wool', col: '#4a3c2e', layer: 0, fastens: { kinds: ['buttons'], line: 'fly', count: 4 }, make: () => ({ panels: [...legs('L', { len: 0.6, hem: 0.085 }), ...legs('R', { len: 0.6, hem: 0.085 })], seams: LEG_SEAMS }) },
  skirt: { label: 'Skirt', mat: 'cotton', col: '#5a4a6a', layer: 2, styled: 'skirt', make: () => ({ panels: skirtPanels(), seams: [S('front', 'sideL', 'back', 'sideL'), S('front', 'sideR', 'back', 'sideR')] }) },
  dress: {
    label: 'Dress', mat: 'cotton', col: '#6a3a3a', layer: 2,
    make: () => {
      const [f, b] = bodice({ w: 0.23, len: 1.2, hemW: 0.42, neck: 0.1, ah: 0.22, live: 1 });
      return { panels: [f, b], seams: BODICE_SEAMS };
    },
  },
  waistcoat: {
    label: 'Waistcoat (period)', mat: 'silk', col: '#7a5a2a', layer: 2,
    fastens: { kinds: ['buttons', 'snaps'], line: 'front', count: 5 }, pockets: [{ host: 'front', u: 0.12, v: 0.44, w: 0.1, h: 0.1 }, { host: 'front', u: -0.12, v: 0.44, w: 0.1, h: 0.1 }],
    make: () => {
      const [f, b] = bodice({ w: 0.235, len: 0.6, neck: 0.16, ah: 0.25 });
      return { panels: [f, b], seams: BODICE_SEAMS };
    },
  },
  periodCoat: {
    label: 'Period coat (skirts to the knee, turned cuffs)', mat: 'wool', col: '#2a3a5a', layer: 3, ease: 0.06,
    make: () => {
      const [, b] = bodice({ w: 0.245, len: 1.06, hemW: 0.38, neck: 0.12, ah: 0.25, live: 1 });
      // (its front cut away below the waist: the skirts part over the breeches)
      const f = P('front', 'torso', 0, 0, [
        [-0.075, 0, 0.8], [0.075, 0, 0], [0.19, 0.04, 0.12], [0.245, 0.25, 0], [0.36, 1.06, 0.1], [0.05, 0.58, 0], [-0.05, 0.58, 0.1], [-0.36, 1.06, 0], [-0.245, 0.25, 0.12], [-0.19, 0.04, 0],
      ], ['neck', 'shL', 'ahL', 'sideL', 'cutL', 'gap', 'cutR', 'sideR', 'ahR', 'shR'], { live: 1 });
      return {
        panels: [f, b, sleeve('L', { len: 0.56, w: 0.2, cuffW: 0.15 }), sleeve('R', { len: 0.56, w: 0.2, cuffW: 0.15 }), cuff('L', 0.48, { w: 0.17, h: 0.1 }), cuff('R', 0.48, { w: 0.17, h: 0.1 })],
        seams: [...BODICE_SEAMS, ...SLEEVE_SEAMS('L'), ...SLEEVE_SEAMS('R'), ...CUFF_SEAMS('L'), ...CUFF_SEAMS('R')],
      };
    },
  },
  cloak: {
    label: 'Cloak or cape', mat: 'wool', col: '#3a2e4a', layer: 4,
    make: () => ({ panels: [P('cape', 'torso', Math.PI, 0.02, [[-0.13, 0, -0.1], [0.13, 0, 0], [0.48, 1.2, 0], [-0.48, 1.2, 0]], ['neck', 'sideA', 'hem', 'sideB'], { pin: ['neck'], live: 1, span: Math.PI * 1.25 })], seams: [] }),
  },
  hood: {
    label: 'Hood', mat: 'wool', col: '#3a2e4a', layer: 4,
    fastens: { kinds: ['drawstring'], line: 'hood' },
    make: () => ({
      panels: [
        P('hoodL', 'head', Math.PI / 2, -0.04, [[-0.16, 0, 0.12], [0.13, 0.02, 0], [0.12, 0.3, 0], [-0.1, 0.3, 0]], ['crown', 'face', 'neck', 'back'], { pin: ['neck'], span: Math.PI }),
        P('hoodR', 'head', -Math.PI / 2, -0.04, [[-0.13, 0.02, 0.12], [0.16, 0, 0], [0.1, 0.3, 0], [-0.12, 0.3, 0]], ['crown', 'back', 'neck', 'face'], { pin: ['neck'], span: Math.PI }),
      ],
      seams: [S('hoodL', 'crown', 'hoodR', 'crown'), S('hoodL', 'back', 'hoodR', 'back')],
    }),
  },
  tabard: {
    label: 'Tabard', mat: 'wool', col: '#e8e2d0', layer: 4, ease: 0.04,
    make: () => {
      const f = P('front', 'torso', 0, 0, [[-0.08, 0, 0.5], [0.08, 0, 0], [0.2, 0.03, 0], [0.19, 0.95, 0], [-0.19, 0.95, 0], [-0.2, 0.03, 0]], ['neck', 'shL', 'sideL', 'hem', 'sideR', 'shR'], { live: 1, span: Math.PI * 0.8 });
      const b = mirrorPanel(f, 'back', Math.PI);
      b.pts.forEach((q, i) => b.e[i] === 'neck' && (q[2] = 0.15));
      return { panels: [f, b], seams: [S('front', 'shL', 'back', 'shL'), S('front', 'shR', 'back', 'shR')] };
    },
  },
  apron: {
    label: 'Apron', mat: 'canvas', col: '#d8d2c0', layer: 4,
    make: () => ({ panels: [P('apron', 'torso', 0, 0.4, [[-0.2, 0, 0], [0.2, 0, 0], [0.22, 0.66, 0], [-0.22, 0.66, 0]], ['waist', 'sideL', 'hem', 'sideR'], { pin: ['waist'], live: 1, span: Math.PI * 0.75 })], seams: [] }),
  },
  // (FEAT-361: a neckerchief, knotted at the throat with two short ends, round the neck over the collar's foot; it had
  // a 50 cm tail hanging down the shirt's front like a tie, to the waist, and its wrap lay in the collar: "the scarf is
  // flickering due to it being stuck inside the cloth". Held over what is under it by garments.json clear.)
  scarf: {
    label: 'Neckerchief (knotted at the throat)', mat: 'cotton', col: '#7a2a24', layer: 5,
    make: () => {
      const end = P('endL', 'torso', 0.2, 0.02, [[-0.02, 0, 0], [0.02, 0, 0], [0.04, 0.11, 0], [0.006, 0.145, 0], [-0.03, 0.1, 0]], ['top', 'r', 'tipR', 'tipL', 'l'], { pin: ['top'], span: 0.5 });
      return {
        panels: [
          P('wrap', 'neck', 0, 0.05, [[-0.28, 0, 0], [0.28, 0, 0], [0.28, 0.045, 0], [-0.28, 0.045, 0]], ['top', 'endA', 'bottom', 'endB'], { pin: ['top', 'bottom'], span: TAU }),
          end,
          mirrorPanel(end, 'endR', -0.2),
        ],
        seams: [S('wrap', 'endA', 'wrap', 'endB')],
      };
    },
  },
  // (FEAT-361: a sash wound round the waist over the trousers' waistband, knotted at the left hip, two ends hanging
  // there; the pirate's, which was the neck scarf's tail down his front. atWaist: its band's middle put at the waist of
  // what he wears on his legs, sim/clothDrape.js drapeCloth)
  sash: {
    label: 'Sash (round the waist)', mat: 'cotton', col: '#8a1c16', layer: 3, atWaist: 0.41,
    make: () => ({
      panels: [
        P('band', 'torso', -Math.PI / 2, 0.36, [[-0.53, 0, 0], [0.53, 0, 0], [0.53, 0.1, 0], [-0.53, 0.1, 0]], ['top', 'endA', 'bottom', 'endB'], { pin: ['top', 'bottom'], span: TAU }),
        P('tailA', 'torso', Math.PI / 2 - 0.12, 0.46, [[-0.03, 0, 0], [0.03, 0, 0], [0.036, 0.2, 0], [-0.036, 0.2, 0]], ['top', 'r', 'end', 'l'], { pin: ['top'], span: 0.6 }),
        P('tailB', 'torso', Math.PI / 2 + 0.14, 0.46, [[-0.03, 0, 0], [0.03, 0, 0], [0.034, 0.15, 0], [-0.034, 0.15, 0]], ['top', 'r', 'end', 'l'], { pin: ['top'], span: 0.6 }),
      ],
      seams: [S('band', 'endA', 'band', 'endB')],
    }),
  },
  // (FEAT-361, WP-PIRATEKIT: the pirate's bandana, a head cloth over his crown knotted at the back of his head, two tails
  // hanging from the knot (one panel with it). Its two crown panels sewn along the middle of his crown and down the back of his head to the
  // knot and down the middle of his forehead; its hem low over his forehead, above his brows, and above his ears. Turned with his head as the bind pose has it, the knot's and the
  // tails' sizes by garments.json headCloth.bandana; fitted to his own ICT head (operator/clothFigure.js bodyWithNeck,
  // garments.json neckFit.head), his scalp's hair not drawn under it (headCloth.hidesHair); the tails live close up)
  bandana: {
    label: 'Bandana (knotted at the back of the head)', mat: 'cotton', col: '#9e1a14', layer: 5,
    make: () => {
      const B = HEAD_CLOTH.bandana, K = B.knot, T = B.tails, back = B.yaw + Math.PI;
      // (its crown panels' outline the rules' (headCloth.bandana.crown): sewn over his crown (crown), down the back of his
      // head to the knot (back) and down the middle of his forehead (face, WP-PIRATEKIT3: its front had started at his
      // crown, his forehead bare); its hem from the knot over his ear (hem) and across his forehead low, above his brows (brow))
      const CP = B.crown;
      const crown = P('crownL', 'head', B.yaw + Math.PI / 2, B.y, CP.pts.map((q) => q.slice()), CP.edges.slice(), { pin: CP.pin.slice() });
      // (the knot and its two tails one panel: the knot's square pinned by its top over the crown panels' back seam, standing
      // out over them (lift), the tails hanging from its foot apart, live)
      const v1 = K.h + T.len;
      const knot = { ...P('knot', 'head', back, K.y, [
        [-K.w, 0, 0], [K.w, 0, 0], [K.w, K.h, 0], [K.w + T.spread, v1, 0], [K.w + T.spread - T.tip, v1, 0], [0, K.h + T.notch, 0], [-K.w - T.spread + T.tip, v1, 0], [-K.w - T.spread, v1, 0], [-K.w, K.h, 0],
      ], ['top', 'r', 'edge', 'endB', 'edge', 'edge', 'endA', 'edge', 'l'], { pin: ['top'], live: 1, span: 0.6 }), lift: K.lift };
      return {
        panels: [crown, mirrorPanel(crown, 'crownR', B.yaw - Math.PI / 2), knot],
        seams: CP.seams.map((e) => S('crownL', e, 'crownR', e)),
      };
    },
  },
  // (FEAT-361, WP-PIRATEKIT: a baldric, a wide leather belt over his right shoulder, across his chest and his back to his
  // left hip, where a sword's scabbard hangs (operator/kitGear.js SHEATH_AT.hip); its front and back strips sewn over the
  // shoulder (held there as a bodice's shoulders are, the edge named shR) and at his left side; held over what is under
  // it, garments.json clear.gap)
  baldric: {
    label: 'Baldric (a shoulder belt to the left hip)', mat: 'leather', col: '#4a3020', layer: 4,
    // (WP-FASTEN round 507: its buckle on his chest, along the strap: sim/clothFasten.js bandAt)
    fastens: { kinds: ['buckle'], line: 'band', panel: 'front', at: [0.06, 0.22], way: 'strap' },
    make: () => {
      const f = P('front', 'torso', 0, 0.01, [[-0.17, 0, 0], [-0.09, 0, 0], [0.29, 0.5, 0], [0.21, 0.5, 0]], ['shR', 'l', 'end', 'r']);
      return { panels: [f, mirrorPanel(f, 'back', Math.PI)], seams: [S('front', 'shR', 'back', 'shR'), S('front', 'end', 'back', 'end')] };
    },
  },
  // (FEAT-361: the waistband of a tucked shirt's trousers or breeches, over the shirt where it goes into them: the
  // shirt's cut there had been a hard, jagged line where the trousers' top started. atWaist as the sash)
  waistband: {
    label: 'Waistband (over a tucked shirt)', mat: 'cotton', col: '#4a3c2e', layer: 1, atWaist: 0.4225,
    // (WP-FASTEN round 507: a belt's buckle at its front where asked)
    fastens: { kinds: ['buckle'], line: 'band', at: [0, 0.0225] },
    make: () => ({
      panels: [P('band', 'torso', 0, 0.4, [[-0.52, 0, 0], [0.52, 0, 0], [0.52, 0.045, 0], [-0.52, 0.045, 0]], ['top', 'endA', 'bottom', 'endB'], { pin: ['top', 'bottom'], span: TAU })],
      seams: [S('band', 'endA', 'band', 'endB')],
    }),
  },
  // (FEAT-495, WP-GOWN2: a gown cut to its style (gownMade: its top, silhouette, length, slit, train, bodice); a skirt
  // given a style is cut the same way from the waist; a corset a short strapless bodice laced in at the waist)
  gown: { label: 'Gown', mat: 'silk', col: '#7a2a3a', layer: 2, styled: 'gown', make: (st) => gownMade(st ?? {}) },
  corset: { label: 'Corset', mat: 'canvas', col: '#3a2a2a', layer: 2, styled: 'gown', style: { top: 'strapless', bodice: 'corset', length: 'hip' }, make: (st) => gownMade(st ?? { top: 'strapless', bodice: 'corset', length: 'hip' }) },
  boots: { label: 'Boots (a shell)', mat: 'leather', col: '#2a2420', layer: 2, shell: 'feet', h: 0.24 },
  // (FEAT-495, WP-GOWN2: heeled shoes and sandals, shells with a heel (m): the foot pitched over it, her stature on it: heelPose)
  heels: { label: 'Heeled shoes (a shell)', mat: 'leather', col: '#1c1a1a', layer: 2, shell: 'feet', h: GOWN.heels.h, heel: GOWN.heels.heel },
  sandals: { label: 'Sandals (a shell)', mat: 'leather', col: '#6a4a32', layer: 2, shell: 'feet', h: GOWN.heels.sandalH, heel: GOWN.heels.sandalHeel },
  gloves: { label: 'Gloves (a shell)', mat: 'leather', col: '#2a2826', layer: 2, shell: 'hands', h: 0.04 },
  // (FEAT-408: a fur trim worn on its own, so faux fur can be trim, not only a whole garment)
  cuffTrim: { label: 'Cuff trim (faux fur)', mat: 'fauxFur', col: '#b9a88e', layer: 4,
    make: () => ({ panels: [cuff('L', 0.48, { w: 0.18, h: 0.12 }), cuff('R', 0.48, { w: 0.18, h: 0.12 })], seams: [S('cuffL', 'seamA', 'cuffL', 'seamB'), S('cuffR', 'seamA', 'cuffR', 'seamB')] }) },
  hoodTrim: { label: 'Hood trim (faux fur)', mat: 'fauxFur', col: '#b9a88e', layer: 4,
    make: () => ({
      panels: [
        P('trimF', 'head', 0, -0.04, [[-0.14, 0, 0.1], [0.14, 0, 0], [0.14, 0.08, 0], [-0.14, 0.08, 0]], ['top', 'sideL', 'bottom', 'sideR'], { span: Math.PI }),
        P('trimB', 'head', Math.PI, -0.04, [[-0.14, 0, 0.1], [0.14, 0, 0], [0.14, 0.08, 0], [-0.14, 0.08, 0]], ['top', 'sideR', 'bottom', 'sideL'], { span: Math.PI }),
      ],
      seams: [S('trimF', 'sideL', 'trimB', 'sideL'), S('trimF', 'sideR', 'trimB', 'sideR')],
    }) },
};
export const CLOTH_TEMPLATE_KEYS = Object.keys(CLOTH_TEMPLATES);

/** The panels' and seams' names resolved to indices. */
function compile(made) {
  const panels = made.panels.map((p) => ({ ...p, pts: p.pts.map((q) => q.slice()), pin: p.pin.map((l) => (typeof l === 'number' ? l : p.e.indexOf(l))).filter((i) => i >= 0) }));
  const at = (name) => panels.findIndex((p) => p.n === name);
  const seams = [];
  for (const [a, ea, b, eb] of made.seams) {
    const pa = at(a), pb = at(b);
    if (pa < 0 || pb < 0) continue;
    const ia = panels[pa].e.indexOf(ea), ib = panels[pb].e.indexOf(eb);
    if (ia >= 0 && ib >= 0) seams.push([pa, ia, pb, ib]);
  }
  return { panels, seams };
}
const TCACHE = new Map();
/** A garment's fastening, open and pockets as its template allows them (FEAT-409): { fasten, open, pockets } (undefined: none). */
export function fastenState(T, g = {}) {
  const fasten = T?.fastens?.kinds?.includes(g?.fasten) ? g.fasten : undefined;
  const open = fasten ? openOf(T, fasten, g.open) : 0;
  const pockets = T?.pockets?.length && POCKET_KINDS.includes(g?.pockets) ? g.pockets : undefined;
  return { fasten, open: open > 0 ? open : undefined, pockets };
}
/** A styled template's style as a garment gives it (undefined: its template's own cut). */
export function styleOf(T, g = {}) {
  if (!T?.styled) return undefined;
  if (g?.style && typeof g.style === 'object') return gownStyle({ ...(T.style ?? {}), ...g.style }, T.styled === 'skirt');
  return T.style ? gownStyle(T.style, T.styled === 'skirt') : undefined;
}
function templateParts(key, g = null) {
  const T = CLOTH_TEMPLATES[key];
  const st = fastenState(T, g ?? {});
  const style = styleOf(T, g ?? {});
  const k = key + '|' + (st.fasten ?? '') + '|' + (st.open ?? 0) + '|' + (st.pockets ?? '') + '|' + (style ? JSON.stringify(style) : '');
  const made = () => (style ? gownMade(style, T.styled === 'skirt') : T.make());
  if (!TCACHE.has(k)) TCACHE.set(k, T?.make ? compile(fastenMade(made(), T, st)) : { panels: [], seams: [] });
  return TCACHE.get(k);
}
const clone = (x) => JSON.parse(JSON.stringify(x));

/** A garment from its template (a fresh copy; over: fields to set). */
export function templateGarment(key, over = {}) {
  const T = CLOTH_TEMPLATES[key] ?? CLOTH_TEMPLATES.tshirt;
  const k = CLOTH_TEMPLATES[key] ? key : 'tshirt';
  const g = { t: k, n: T.label.replace(/ \(.*\)$/, ''), mat: T.mat, col: T.col, col2: T.col2 ?? '#222222', print: T.print ?? 'plain', ease: T.ease ?? 0, thick: CLOTH_MATERIALS[T.mat].thick, layer: T.layer ?? 1 };
  if (T.shell) Object.assign(g, { shell: T.shell, h: T.h ?? 0.2 }, T.heel ? { heel: T.heel } : {});
  else Object.assign(g, clone(templateParts(k, over)));
  return normalizeGarment({ ...g, ...over });
}

/** (a panel's tube lines cleaned: at most 4, each 2 to 16 points [u, v] and its radius r, 0.5 mm to 2 cm) */
const tubeLines = (T) =>
  T.slice(0, 4)
    .map((L) => ({ pts: (L?.pts ?? []).filter((q) => Array.isArray(q) && Number.isFinite(+q[0]) && Number.isFinite(+q[1])).slice(0, 16).map((q) => [mm(num(q[0], -2, 2, 0)), mm(num(q[1], -2, 3, 0)), ...(typeof q[2] === 'string' && q[2] ? [q[2].slice(0, 24)] : [])]), r: Math.round(num(L?.r, 0.0005, 0.02, 0.002) * 10000) / 10000 }))
    .filter((L) => L.pts.length >= 2);
/** A panel cleaned. */
function normalizePanel(p) {
  if (!p || !Array.isArray(p.pts)) return null;
  const pts = p.pts
    .filter((q) => Array.isArray(q) && Number.isFinite(+q[0]) && Number.isFinite(+q[1]))
    .slice(0, 48)
    .map((q) => [mm(num(q[0], -2, 2, 0)), mm(num(q[1], -2, 3, 0)), Math.round(num(q[2], -0.6, 0.6, 0) * 1000) / 1000]);
  if (pts.length < 3) return null;
  const e = Array.from({ length: pts.length }, (_, i) => String(p.e?.[i] ?? 'e' + i).slice(0, 16));
  return {
    n: String(p.n ?? 'panel').slice(0, 24),
    part: PARTS.includes(p.part) ? p.part : 'torso',
    at: num(p.at, -TAU, TAU, 0),
    y: mm(num(p.y, -0.5, 2, 0)),
    span: p.span == null ? null : num(p.span, 0.2, TAU, Math.PI),
    pts,
    e,
    pin: [...new Set((p.pin ?? []).map((i) => i | 0).filter((i) => i >= 0 && i < pts.length))],
    live: p.live ? 1 : 0,
    // (FEAT-409: a half of a panel cut for its closure, placed as the whole was; a pocket's stand over the cloth under it)
    ...(p.half ? { half: 1 } : {}),
    ...(+p.lift > 0 ? { lift: Math.round(num(p.lift, 0, 0.03, 0) * 10000) / 10000 } : {}),
    // (FEAT-495, WP-SCRIPTRUN5: drawn as round cords along these lines, its own cloth not: a halter's cord, its knot)
    ...(Array.isArray(p.tube) && p.tube.length ? { tube: tubeLines(p.tube) } : {}),
  };
}
/** A garment cleaned (null: not one). */
export function normalizeGarment(g) {
  if (!g || typeof g !== 'object') return null;
  const t = CLOTH_TEMPLATES[g.t] ? g.t : 'tshirt';
  const T = CLOTH_TEMPLATES[t];
  const mat = CLOTH_MATERIALS[g.mat] ? g.mat : T.mat;
  const o = {
    t,
    n: String(g.n ?? T.label).slice(0, 32),
    mat,
    col: rgbHex(g.col, T.col),
    col2: rgbHex(g.col2, T.col2 ?? '#222222'),
    print: PRINTS.includes(g.print) ? g.print : 'plain',
    ease: Math.round(num(g.ease, -0.1, 0.5, 0) * 1000) / 1000,
    thick: Math.round(num(g.thick, 0.2, 8, CLOTH_MATERIALS[mat].thick) * 10) / 10,
    layer: num(g.layer, 0, 9, T.layer ?? 1) | 0,
  };
  if (T.shell || g.shell) {
    o.shell = SHELLS.includes(g.shell) ? g.shell : T.shell ?? 'feet';
    o.h = mm(num(g.h, 0.01, 0.5, T.h ?? 0.2));
    // (FEAT-495: a heeled shoe's or a sandal's heel, m)
    const heel = mm(num(g.heel, 0, GOWN.heels.max, T.heel ?? 0));
    if (heel > 0) o.heel = heel;
    // (FEAT-495, WP-SCRIPTRUN2: a strappy sandal: its shell cut to straps, its heel a post: sim/clothDrape.js shellDrape)
    if (g.straps) o.straps = 1;
    return o;
  }
  // (tucked into his trousers or breeches: FEAT-353, layered and sim/clothDrape.js drapeCloth)
  if (g.tuck) o.tuck = 1;
  // (its fastening, how open, its pockets: FEAT-409)
  const st = fastenState(T, g);
  for (const k of ['fasten', 'open', 'pockets']) if (st[k] !== undefined) o[k] = st[k];
  // (FEAT-495: a gown's, a skirt's or a corset's style: what its pattern was cut for)
  if (T.styled && g.style && typeof g.style === 'object') o.style = styleOf(T, g);
  const panels = (Array.isArray(g.panels) ? g.panels : templateParts(t, o).panels).map(normalizePanel).filter(Boolean).slice(0, 24);
  if (!panels.length) return null;
  o.panels = panels;
  o.seams = (Array.isArray(g.seams) ? g.seams : [])
    .filter((s) => Array.isArray(s) && s.length >= 4)
    .map((s) => s.slice(0, 4).map((x) => x | 0))
    .filter(([a, ea, b, eb]) => panels[a] && panels[b] && ea >= 0 && eb >= 0 && ea < panels[a].pts.length && eb < panels[b].pts.length && !(a === b && ea === eb))
    .slice(0, 96);
  return o;
}
/** A man's clothes cleaned: { v: 1, g: [garments] } (layer order kept stable), null when none. */
export function normalizeCloth(c) {
  // (whole or as kept: encodeCloth's, or its JSON)
  c = decodeCloth(c);
  if (!c || !Array.isArray(c.g)) return null;
  const g = c.g.map(normalizeGarment).filter(Boolean).slice(0, 12);
  return g.length ? { v: 1, g } : null;
}

/* ---------- compact: the template's panels left out where they are unchanged ---------- */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** What is kept of a man's clothes (the agent's library, the scene's params): a JSON-safe object, the template's panels and seams dropped where unchanged, the outlines in mm. */
export function encodeCloth(c) {
  const C = normalizeCloth(c);
  if (!C) return null;
  return {
    v: 1,
    g: C.g.map((g) => {
      const T = CLOTH_TEMPLATES[g.t];
      const o = { t: g.t };
      const d = templateGarment(g.t);
      for (const k of ['n', 'mat', 'col', 'col2', 'print', 'ease', 'thick', 'layer', 'shell', 'h', 'heel', 'straps', 'tuck', 'fasten', 'open', 'pockets']) if (g[k] !== undefined && g[k] !== d[k]) o[k] = g[k];
      if (g.style) o.style = g.style;
      if (!T.shell) {
        // (the template's pattern as its fastening and pockets cut it: left out where it is that)
        const st = { t: g.t, fasten: g.fasten, open: g.open, pockets: g.pockets, style: g.style };
        const tp = normalizeGarment(st).panels;
        if (!same(g.panels, tp)) o.p = g.panels.map((p) => ({ ...p, pts: p.pts.map(([u, v, b]) => [Math.round(u * 1000), Math.round(v * 1000), Math.round(b * 1000)]) }));
        if (!same(g.seams, normalizeGarment(st).seams)) o.s = g.seams;
      }
      return o;
    }),
  };
}
/** encodeCloth's back to a garment list (a string: its JSON). */
export function decodeCloth(s) {
  let o = s;
  if (typeof s === 'string') {
    try {
      o = JSON.parse(s);
    } catch {
      return null;
    }
  }
  if (!o || !Array.isArray(o.g)) return null;
  return {
    v: 1,
    g: o.g.map((e) => {
      if (!e || !CLOTH_TEMPLATES[e.t]) return null;
      if (e.panels) return e; // (already whole)
      const g = templateGarment(e.t, Object.fromEntries(Object.entries(e).filter(([k]) => k !== 'p' && k !== 's')));
      if (e.p && g.panels) g.panels = e.p.map((p) => ({ ...p, pts: p.pts.map(([u, v, b]) => [u / 1000, v / 1000, b / 1000]) }));
      if (e.s && g.panels) g.seams = e.s;
      return normalizeGarment(g);
    }).filter(Boolean),
  };
}
/** The bytes kept (encodeCloth's JSON). */
export const clothBytes = (c) => (c ? JSON.stringify(encodeCloth(c) ?? null).length : 0);

/** A garment's key: everything its drape depends on (not its colour or print). */
export function garmentKey(g) {
  if (!g) return '';
  const s = JSON.stringify([g.t, g.mat, g.ease, g.thick, g.layer, g.shell ?? 0, g.h ?? 0, g.panels ?? 0, g.seams ?? 0, g.tuck ?? 0, ...(g.heel ? [g.heel] : []), ...(g.straps ? ['straps'] : [])]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
export const clothKey = (c) => (c?.g ?? []).map(garmentKey).join('.');
/** Whether a garment goes on his legs (trousers, breeches: a panel on a leg). */
export const onLegs = (g) => !!g?.panels?.some((p) => p.part === 'legL' || p.part === 'legR');
/**
 * The garments in the order they are put on (by layer, then as listed); a tucked one (FEAT-353: a shirt in the
 * breeches) before what goes on his legs, whatever its layer.
 */
export const layered = (c) => {
  const gs = c?.g ?? [];
  const legs = gs.filter((g) => !g.tuck && onLegs(g)).map((g) => g.layer);
  const under = legs.length ? Math.min(...legs) - 0.5 : null;
  const L = (g) => (g.tuck && under != null ? Math.min(g.layer, under) : g.layer);
  return gs.map((g, i) => [g, i]).sort((a, b) => L(a[0]) - L(b[0]) || a[1] - b[1]).map(([g]) => g);
};

/* ---------- the outline's geometry ---------- */
/** An edge's quadratic curve: from its start to the next point, its control the middle pushed out by b × length to the left. */
export function edgeControl(panel, e) {
  const a = panel.pts[e], c = panel.pts[(e + 1) % panel.pts.length];
  const du = c[0] - a[0], dv = c[1] - a[1], b = a[2] ?? 0;
  return [(a[0] + c[0]) / 2 - dv * b * 2, (a[1] + c[1]) / 2 + du * b * 2];
}
/** The point of edge e at t (0 its start, 1 the next point). */
export function edgeAt(panel, e, t, out = [0, 0]) {
  const a = panel.pts[e], c = panel.pts[(e + 1) % panel.pts.length];
  const m = edgeControl(panel, e);
  const s = 1 - t;
  out[0] = s * s * a[0] + 2 * s * t * m[0] + t * t * c[0];
  out[1] = s * s * a[1] + 2 * s * t * m[1] + t * t * c[1];
  return out;
}
/** An edge's points (seg + 1, the ends included). */
export function edgeCurve(panel, e, seg = 8) {
  return Array.from({ length: seg + 1 }, (_, i) => edgeAt(panel, e, i / seg, [0, 0]));
}
/** An edge's length. */
export function edgeLength(panel, e, seg = 12) {
  const P = edgeCurve(panel, e, seg);
  let l = 0;
  for (let i = 1; i < P.length; i++) l += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  return l;
}
/** The outline as a polyline: { pts: [[u, v]], edge: [e], t: [t] } (each edge seg points, its end the next's start). */
export function outlineOf(panel, seg = 8) {
  const pts = [], edge = [], t = [];
  for (let e = 0; e < panel.pts.length; e++)
    for (let i = 0; i < seg; i++) {
      pts.push(edgeAt(panel, e, i / seg, [0, 0]));
      edge.push(e);
      t.push(i / seg);
    }
  return { pts, edge, t };
}
/** A panel's area (m², the outline's polygon). */
export function panelArea(panel) {
  const { pts } = outlineOf(panel, 8);
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}
/** Whether its panel's edges are all sewn, pinned, or open by their name (a hem, a neckline, a cuff…). */
const OPEN = /^(neck|hem|hemL|hemR|cuff|edge|top|bottom|waist|face|end|endA|endB|gap|cutL|cutR|strapInL|strapInR|strapOutL|strapOutR|opening|crown|sideA|sideB|r|l|fo)$/;
export function sewn(g) {
  if (!g?.panels) return true;
  const done = new Set(g.seams.flatMap(([a, ea, b, eb]) => [a + ':' + ea, b + ':' + eb]));
  return g.panels.every((p, i) => p.e.every((l, e) => done.has(i + ':' + e) || p.pin.includes(e) || OPEN.test(l)));
}
/** The seam(s) an edge is in. */
export const seamsOf = (g, p, e) => (g?.seams ?? []).filter(([a, ea, b, eb]) => (a === p && ea === e) || (b === p && eb === e));

/** The heel she stands on (m): her shoes' (a heeled shoe's or a sandal's), 0 barefoot or in flat shoes. */
export const heelOf = (c) => Math.max(0, ...((c?.g ?? []).filter((g) => g?.shell === 'feet').map((g) => +g.heel || 0)));
/**
 * Her foot over a heel (FEAT-495): lift (m, her heel bone raised: her stature that much more, her legs as they were),
 * pitch (rad, her foot turned down at the toes about the ball of her foot: over the foot's length heel to ball).
 */
export function heelPose(heel) {
  const h = num(heel, 0, GOWN.heels.max, 0);
  return { lift: mm(h), pitch: Math.round(Math.asin(Math.min(0.95, h / GOWN.heels.footLen)) * 1000) / 1000 };
}
/**
 * Her body's lift on heels (m; FEAT-495, WP-SCRIPTRUN2): her foot pitched (heelPose) about the ball of her foot (heels.ball
 * ahead of her ankle), not her ankle: her ankle that much higher, her toes on the floor.
 */
export const heelLift = (heel) => mm((GOWN.heels.ball ?? GOWN.heels.footLen) * Math.sin(heelPose(heel).pitch));
/** A gown, a skirt or a corset cut to a style (gownStyle's fields; others: as templateGarment). */
export const styledGarment = (key, style = {}, over = {}) => templateGarment(key, { ...over, style });

/**
 * A garment with its fastening, how open it is or its pockets changed (FEAT-409; patch: { fasten, open, pockets }, null
 * or 'none' to take the fastening off): its pattern cut again from its template for them where it is its template's as
 * it was cut; a pattern edited by hand kept as it is (its fields set: what its closure edges, fz and fo, say is drawn).
 */
export function refasten(g, patch = {}) {
  const cur = normalizeGarment(g);
  if (!cur || cur.shell) return cur;
  const fields = (x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'panels' && k !== 'seams'));
  const was = templateGarment(cur.t, fields(cur));
  const own = !same(cur.panels, was.panels) || !same(cur.seams, was.seams);
  const next = { ...fields(cur), ...patch };
  for (const k of ['fasten', 'open', 'pockets']) if (next[k] == null || next[k] === '') delete next[k];
  if (next.fasten === 'none') delete next.fasten;
  if (!next.fasten) delete next.open;
  if (own) return normalizeGarment({ ...next, panels: cur.panels, seams: cur.seams });
  return templateGarment(cur.t, next);
}
