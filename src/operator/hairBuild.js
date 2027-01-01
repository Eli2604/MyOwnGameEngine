import { groomAt, resolveGroom } from '../sim/groom.js';
import { beardMask, faceShape, eyeMove } from './faceRig.js';
import { SC } from './sculpt.js';
import { lcg } from '../sim/rng.js';
import HAIR_RULES from '../files/rules/hairStyles.json' with { type: 'json' };
import { GUIDE_EDIT, applyGuideEdits } from '../sim/hairGuideEdits.js';
import { hasZoneMask } from '../sim/hairMask.js';
import { pressGroom, hairPress } from '../sim/hairAccessories.js';
import { paintedZones, builtInGrow, ownGrow, zoneRegion, rootShade, scalpZoneSrc, scalpShare, HAIR_ZONE_RULES } from './hairZones.js';

/**
 * A man's hair's geometry as arrays (operator/hairGroom.js draws it; PLAN3 GL, ENG-81): the shells' and the
 * cards' vertices from his face's mesh and his groom, without three, so a worker can make them
 * (operator/hairBuild.worker.js: ~0.2 s each on the main thread the first time a face and a groom met,
 * after a group was placed). shellArrays / cardArrays → { attrs: { name: [array, itemSize, normalized] },
 * index, userData } or null; geo: a BufferGeometry or its arrays ({ attributes: { k: { array, itemSize,
 * normalized } }, index: { array } }). hairArrays(msg): the worker's job (the groom resolved from his looks).
 * WP-HAIRSTRAND2: short hair's guides (shortGuideArrays: the strands' editor edits them) and what their edits do to the
 * shells and the cards round them (guideField: combed towards a moved tip, longer, denser).
 */
const H = SC.P.H;
const toHead = (x, y, z) => {
  const a = x - H.o[0], b = y - H.o[1], c = z - H.o[2];
  return [a * H.x[0] + b * H.x[1] + c * H.x[2], a * H.y[0] + b * H.y[1] + c * H.y[2], a * H.z[0] + b * H.z[1] + c * H.z[2]];
};
const fromHeadDir = (v) => [0, 1, 2].map((i) => v[0] * H.x[i] + v[1] * H.y[i] + v[2] * H.z[i]);
const fromHead = (v) => fromHeadDir(v).map((x, i) => x + H.o[i]);
const sstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const tangentOf = (v, n) => {
  const d = dot(v, n);
  return [v[0] - d * n[0], v[1] - d * n[1], v[2] - d * n[2]];
};

/**
 * The brows' line at |x| (head-local; garment.js browY the same): their height, as sculpted (sim/faceSculpt.js uFX, X:
 * height, arch, angle).
 */
export function browY(ax, X = null) {
  let by = 0.041 + 0.005 * (1 - ((ax - 0.033) / 0.024) ** 2) - 0.004 * sstep(0.042, 0.058, ax);
  if (X) by += 0.004 * X[32] + 0.004 * X[29] * (1 - ((ax - 0.035) / 0.02) ** 2) + 0.0045 * X[30] * (Math.max(0, 1 - Math.abs(ax - 0.044) / 0.026) - 0.4);
  return by;
}
/** The brows' arch at a head-local point (garment.js paints them there): 0..1. X: the face's sculpt (their line, thickness, gap). */
export function browMask(x, y, z, X = null) {
  const ax = Math.abs(x);
  const by = browY(ax, X);
  const th = 0.0052 * (1 - 0.5 * sstep(0.03, 0.058, ax)) * (1 + 0.5 * (X?.[31] ?? 0));
  const g = 0.004 * (X?.[33] ?? 0);
  return sstep(0.009 + g, 0.013 + g, ax) * (1 - sstep(0.054, 0.061, ax)) * (1 - sstep(th * 0.6, th, Math.abs(y - by))) * sstep(0.045, 0.055, z);
}
/**
 * (FEAT-357) Where a beard style's zone lets it grow (head-local m; hairStyles.json beard.moustache): 1 everywhere for a
 * beard, for a moustache (zone 'moustache') only the upper lip: |x| under x, above its low edge (lower at the corners: the
 * moustache's droop), soft at both. 0..1.
 */
export function beardZone(h, zone, B = HAIR_RULES.beard) {
  const id = moustacheStyleOf(zone);
  if (!id) return 1;
  // (WP-MOUSTACHE: a style's own zone over the moustache's: hairStyles.json moustache.styles zone)
  const M = id === 'plain' ? B.moustache : { ...B.moustache, ...(HAIR_RULES.moustache?.styles?.[id]?.zone ?? {}) }, ax = Math.abs(h[0]), s = M.soft;
  let low = M.low[0][1];
  for (let i = 1; i < M.low.length; i++) if (ax >= M.low[i - 1][0]) low = ax >= M.low[i][0] ? M.low[i][1] : M.low[i - 1][1] + ((M.low[i][1] - M.low[i - 1][1]) * (ax - M.low[i - 1][0])) / (M.low[i][0] - M.low[i - 1][0]);
  let m = (1 - sstep(M.x - s, M.x + s, ax)) * sstep(low - s, low + s, h[1]);
  // (a pencil's line: only band over its low edge)
  if (M.band) m *= 1 - sstep(low + M.band - s, low + M.band + s, h[1]);
  // (a horseshoe's sides: down past the mouth's corners)
  if (M.bars) m = Math.max(m, sstep(M.bars.x[0] - s, M.bars.x[0] + s, ax) * (1 - sstep(M.bars.x[1] - s, M.bars.x[1] + s, ax)) * sstep(M.bars.to - s, M.bars.to + s, h[1]) * (1 - sstep(low, low + s * 2, h[1])));
  return m;
}
/**
 * (WP-MOUSTACHE, FEAT-513) A beard region's zone as a moustache style: 'moustache' (the old beard style) 'plain', 'moustache:<id>'
 * its style (hairStyles.json moustache.styles); null for a beard.
 */
export function moustacheStyleOf(zone) {
  if (zone === 'moustache') return 'plain';
  if (typeof zone === 'string' && zone.startsWith('moustache:')) return HAIR_RULES.moustache?.styles?.[zone.slice(10)] ? zone.slice(10) : 'plain';
  return null;
}
/** The crown's whorl (head-local): the short hair grows away from it. */
const WHORL = [0.012, 0.118, -0.05];
/** The ponytail's tie (head-local). */
export const TIE = [0, 0.03, -0.112];
/** The head as an ellipsoid (head-local) the long hair lies over, and the torso it falls past (figure space). */
const HEAD_E = { c: [0, 0.022, -0.016], r: [0.093, 0.112, 0.106] };

/** (WP-HAIR3) a tied style's ties from hairStyles.json (head-local), or null. */
const tiesOf = (style) => ((C) => C?.ties ?? (C?.tie ? [C.tie] : null))(HAIR_RULES.styles[style]?.cards);
/**
 * The growth direction's comb at a head-local point (before the brushes' lean): unit, tangent.
 * region: scalp, brows, beard, body; style: the hairstyle.
 */
function combOf(region, style, h, n) {
  let v;
  if (region === 'brows') v = [Math.sign(h[0]) || 1, 0.3, 0];
  else if (region === 'beard') v = [0, -1, 0.2];
  else if (region === 'body') v = [0, -1, 0];
  else if (style === 'long') {
    // a centre parting: away from it to each side, down; the front back off the face
    const s = h[0] >= 0 ? 1 : -1;
    v = [s * (0.9 - 0.6 * sstep(0.02, 0.07, Math.abs(h[0]))), -0.8, h[2] > 0.01 ? -0.9 : -0.25];
  } else if (style === 'ponytail') v = [TIE[0] - h[0], TIE[1] - h[1] - 0.02, TIE[2] - h[2]];
  // (WP-HAIR3: a bun, an updo, braids: the scalp's shells combed to its tie, the nearer of two by the side)
  else if (tiesOf(style)) {
    const T = tiesOf(style), t = T.length > 1 ? T[h[0] >= 0 ? 0 : 1] : T[0];
    v = [t[0] - h[0], t[1] - h[1], t[2] - h[2]];
  }
  else {
    // short: away from the crown's whorl, the front swept a little to one side
    v = [h[0] - WHORL[0], (h[1] - WHORL[1]) * 0.5, h[2] - WHORL[2]];
    if (h[2] > 0.02) v[0] += 0.04;
    v[1] -= 0.03;
  }
  const t = tangentOf(norm(v), n);
  return Math.hypot(...t) < 1e-4 ? norm(tangentOf([0, -1, 0], n)) : norm(t);
}

/* ---------- the shells ---------- */
/**
 * The shells' arrays: the hair-bearing triangles of a mesh (figure space, skinned: its own
 * skinIndex and weights), each vertex its region's and the groom's fields. regionOf(i, h) →
 * [region, weight] (h head-local). null where nothing grows.
 */
export function shellArrays(geo, G, regionOf, style, X = null) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index?.array;
  if (!I) return null;
  const n = P.length / 3;
  const reg = new Array(n), wt = new Float32Array(n), F = new Array(n);
  const f = {};
  const PR = G.press?.length ? hairPress(G.press) : null;
  for (let i = 0; i < n; i++) {
    const h = toHead(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const [r, w0] = regionOf(i, h) ?? [null, 0];
    // (FEAT-495, WP-SCRIPTRUN5: the scalp's shells fade out at their front edge over hairStyles.json hairline.shells, below
    // the cap's hairline: the ICT head's scalp (its id 19) runs 2-3 cm past that line onto the brow, its shells alone there,
    // and they ended at its last triangles in a ragged fringe)
    const w = r === 'scalp' && style !== 'body' ? w0 * shellEdge(h) : w0;
    if (!r || w < 0.02) continue;
    // (FEAT-418: a user's face zone (a goatee, sideburns) its own fields, as a region)
    const R = G.regions[r] ?? zoneRegion(G, r)?.R;
    if (!R || R.len <= 0 || R.dens <= 0) continue;
    // (FEAT-357: a moustache grows only in its zone; FEAT-418: unless the beard's own zone is painted, faceRegions' grow then)
    if (r === 'beard' && R.zone && !hasZoneMask(G.zones?.beard) && beardZone(h, R.zone) < 0.02) continue;
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    groomAt(G, R, p, f);
    // (FEAT-459: under a band or a clip the scalp's shells no longer than its gap: the hair pressed there, not through it)
    if (PR && r === 'scalp') f.len = Math.min(f.len, PR.lenCap(h));
    // (WP-HAIRSTRAND2: short hair's guides edited by hand: longer, denser, combed towards the moved tip; guideField)
    f.gf = r === 'scalp' ? guideField(G, h, style) : null;
    if (f.gf) {
      f.gLen = Math.min(f.len, SHELL_MAX);
      f.len *= 1 + (f.gf.k - 1) * f.gf.wgt;
      f.dens = Math.min(1, f.dens * (1 + (f.gf.w - 1) * f.gf.wgt));
    }
    if (f.len < 0.0008 || f.dens < 0.02) continue;
    reg[i] = r;
    wt[i] = w;
    F[i] = { ...f, h };
  }
  const at = new Int32Array(n).fill(-1), verts = [], idx = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (!reg[a] || !reg[b] || !reg[c]) continue;
    for (const v of [a, b, c]) if (at[v] < 0) (at[v] = verts.length), verts.push(v);
    idx.push(at[a], at[b], at[c]);
  }
  if (!idx.length) return null;
  const nv = verts.length;
  const attrs = {};
  const copy = (k) => {
    const a = geo.attributes[k];
    if (!a) return;
    const w = a.itemSize, out = new a.array.constructor(nv * w);
    for (let j = 0; j < nv; j++) for (let c = 0; c < w; c++) out[j * w + c] = a.array[verts[j] * w + c];
    attrs[k] = [out, w, !!a.normalized];
  };
  for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) copy(k);
  // (a face as sculpted, sim/faceSculpt.js: its skin moved as the vertex shader moves it, faceRig.js eyeMove and
  // faceShape, so the brows, the beard and the hairline stay on it; the brows in the sculpt's own colour)
  const browC = X && X[34] > 0.5 ? [36, 37, 38].map((i) => Math.pow(X[i], 1 / 2.2)) : null;
  if (X && style !== 'body') {
    const P2 = attrs.position[0], ID = geo.attributes.aId?.array, d = [0, 0, 0], E = { c: [0, 0, 0], d: [0, 0, 0] };
    for (let j = 0; j < nv; j++) {
      const h = F[verts[j]].h, id = ID ? ID[verts[j]] : 1;
      faceShape(h, id, X, d);
      if (eyeMove(h, id, X, E)) for (let c = 0; c < 3; c++) d[c] += E.d[c];
      const w = fromHeadDir(d);
      for (let c = 0; c < 3; c++) P2[j * 3 + c] += w[c];
    }
  }
  const A = new Float32Array(nv * 4), D = new Float32Array(nv * 4), C0 = new Uint8Array(nv * 3), C1 = new Uint8Array(nv * 3);
  for (let j = 0; j < nv; j++) {
    const i = verts[j], q = F[i], r = reg[i];
    // (unit: a flesh bake's normals are bytes, -127..127 (operator/sculptLayers.js makeBaked: any body with muscle, fat or
    // age, FEAT-468 WP-AGEBIND); raw, the normal outweighed the comb and the hair stood straight out of an aged head)
    const nrm = norm([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]);
    const nh = norm(toHeadDir(nrm));
    // the comb: the style's, leaned by the brushes' (in figure space)
    let t = fromHeadDir(combOf(r, style, q.h, nh));
    const cl = Math.hypot(...q.comb);
    if (cl > 0.02) t = norm(tangentOf(norm(t.map((x, k) => x * (1 - Math.min(1, cl)) + q.comb[k])), nrm));
    if (q.gf) t = guideComb(t, q.gf, q.gLen, nrm);
    const lie = Math.min(0.94, q.lie);
    const dir = norm(nrm.map((x, k) => x * (1 - lie) + t[k] * lie));
    // (its edge: the shells sink in as the weight goes, so the hairline is soft)
    // (the shells carry the short layer, to 3 cm: what is longer hangs as cards)
    // (FEAT-495, WP-SCRIPTRUN5: in front of the cap's hairline (fr, hairline.shellsRoot) the shells shorter and fuller
    // (hairline.shellsFront: len, dens): lying close on the skin, the hairline's roots, not a halo of sparse hairs over it)
    const fr = r === 'scalp' && style !== 'body' ? 1 - shellEdge(q.h, HAIR_RULES.hairline, 'shellsRoot') : 0;
    const SF = HAIR_RULES.hairline?.shellsFront;
    const len = Math.min(q.len, SHELL_MAX) * (SF && fr > 0 ? 1 + (SF.len - 1) * fr : 1);
    const dens = SF && fr > 0 ? q.dens + (Math.max(q.dens, SF.dens) - q.dens) * fr : q.dens;
    A.set([len * Math.min(1, wt[i] * 1.4), dens * Math.min(1, 0.4 + wt[i]), q.clump, q.curl], j * 4);
    D.set([dir[0], dir[1], dir[2], q.pat], j * 4);
    // (WP-SCRIPTRUN3: a shell's hair SHELL_MAX long at most ends that share of the way to a long hair's lighter tip, the hair as
    // long as its region's (q.len is cut short at the hairline): the long blonde's scalp shells were all tip colour, a frosted
    // pale band round her face; tipAtLength)
    const root0 = (r === 'brows' && browC) || (q.root ?? [0.23, 0.16, 0.11]);
    // (FEAT-495, WP-SCRIPTRUN5: in front of the cap's hairline (fr) the shells the roots' colour to their ends: there they are
    // all the hair there is, and their lighter tips over the bare skin read as a frosted band)
    const tip1 = (r === 'brows' && browC) || tipAtLength(root0, q.tip ?? root0, Math.min(q.len, SHELL_MAX), Math.max(q.len ?? 0, (G.regions?.[r] ?? zoneRegion(G, r)?.R)?.len ?? 0));
    // (WP-FURBRUSH: a built-in region's own root darkness, when its zone sets one)
    const tip = fr > 0 ? tip1.map((x, k) => x + (root0[k] - x) * fr) : tip1;
    const root = G.regions[r] ? rootShade(root0, paintedZones(G, r)?.builtIn?.look?.rootDark) : rootShade(root0, zoneRegion(G, r)?.look.rootDark);
    for (let c = 0; c < 3; c++) (C0[j * 3 + c] = Math.round(root[c] * 255)), (C1[j * 3 + c] = Math.round(tip[c] * 255));
  }
  attrs.aHairA = [A, 4, false];
  attrs.aHairDir = [D, 4, false];
  attrs.aRoot = [C0, 3, true];
  attrs.aTip = [C1, 3, true];
  return { attrs, index: indexArray(idx, nv), userData: { verts: nv } };
}
/** An index as three's setIndex makes it of a plain array (Uint32 where a value needs it, past 65535 vertices). */
function indexArray(idx, nv) {
  if (nv <= 65535) return new Uint16Array(idx);
  for (let i = idx.length - 1; i >= 0; --i) if (idx[i] >= 65535) return new Uint32Array(idx);
  return new Uint16Array(idx);
}
/**
 * (FEAT-495, WP-SCRIPTRUN5) A share by the hairline at head-local h, from none at the band's first value (m over the line; below
 * it, negative) to whole at its second: hairStyles.json hairline (its height by the angle round the head, the same line as the
 * cap's and the strands': operator/hairStrands.js scalpMask, operator/hairline.js) and key its band: shells, how much of the
 * scalp's shells grow there; shellsRoot, how far their own tips' colour is kept (in front of it the roots' colour).
 */
export function shellEdge(h, L = HAIR_RULES.hairline, key = 'shells') {
  const B = L?.[key];
  if (!B) return 1;
  const T = L.y, az = Math.abs(Math.atan2(h[0], h[2]));
  let y = T.at(-1)[1];
  if (az <= T[0][0]) y = T[0][1];
  else for (let i = 1; i < T.length; i++) if (az <= T[i][0]) {
    y = T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (az - T[i - 1][0])) / (T[i][0] - T[i - 1][0]);
    break;
  }
  const t = Math.max(0, Math.min(1, (h[1] - y - B[0]) / (B[1] - B[0])));
  return t * t * (3 - 2 * t);
}
/** The shells' longest (m): longer hair hangs as cards (cardArrays). */
export const SHELL_MAX = 0.03;
/**
 * (FEAT-495, WP-SCRIPTRUN3, the lead: "a frosted, pale hairline") The colour a hair of len m reaches at its end, its groom's hair
 * full m long from root to tip: the tip's colour is a long hair's sun-lightened end, so a short hair at the hairline, the scalp's
 * shells and the cap under them (len ≤ SHELL_MAX of hair full long) end that share of the way from the root's colour to the tip's.
 * Hair no longer than its own shells (short hair): its tip as given.
 */
export const tipAtLength = (root, tip, len, full) => {
  if (!root || !tip || !(full > len)) return tip ?? root;
  const k = Math.max(0, len) / full;
  return root.map((x, m) => x + (tip[m] - x) * k);
};
const toHeadDir = (v) => [dot(v, H.x), dot(v, H.y), dot(v, H.z)];

/**
 * Which region a face vertex is in (its aId: 19 the scalp; the skin 1 and the beard's 2: beard, brows). FEAT-418
 * (WP-HAIRZONE2A): G the groom: its painted face zones (operator/hairZones.js) grow there too: the brows' and the beard's
 * own zones' masks over their formulas, a user's zone (a goatee) by its mask as a region of its name (shellArrays reads
 * its fields); a skin vertex the brows' first, else the beard's system that grows most. Nothing painted: as before.
 * FEAT-418 stage 2b (WP-HAIRZONE2B): the scalp's too: its scalp (id 19) the scalp's own zone's delta over 1 (a receding
 * hairline's patch bare, no shells there), the user's zones of base scalp by their masks as regions of their names; a skin
 * vertex (a lower hairline painted) the scalp's after the brows' and the beard's.
 */
export function faceRegions(geo, X = null, G = null) {
  const id = geo.attributes.aId?.array;
  if (!id) return null;
  const ZB = paintedZones(G, 'beard'), ZW = paintedZones(G, 'brows'), ZS = paintedZones(G, 'scalp');
  if (ZB || ZW || ZS) return zoneRegions(id, X, ZB, ZW, G.regions, ZS);
  return (i, h) => {
    if (id[i] === 19) return ['scalp', 1];
    if (id[i] === 1 || id[i] === 2) {
      const b = browMask(h[0], h[1], h[2], X);
      if (b > 0.02) return ['brows', b];
      const m = beardMask(h[0], h[1], h[2]);
      if (m > 0.02) return ['beard', m];
    }
    return null;
  };
}
/**
 * (faceRegions's) the face's regions with painted zones: the most of each base's systems, brows before the beard; a
 * built-in that does not grow (a clean face's beard, no brows) not in the running, so a goatee is the goatee's there.
 */
function zoneRegions(id, X, ZB, ZW, regions = {}, ZS = null) {
  const g0 = HAIR_ZONE_RULES.grow, grows = (r) => (regions[r]?.len ?? 0) > 0 && (regions[r]?.dens ?? 0) > 0, style = regions.beard?.zone;
  // (the beard's formula with its style's zone in it: a moustache's, shellArrays leaving the zone to this once painted)
  const brow = builtInGrow(ZW, (h) => browMask(h[0], h[1], h[2], X)), beard = builtInGrow(ZB, (h) => beardMask(h[0], h[1], h[2]) * (style ? beardZone(h, style) : 1));
  const most = (Z, def, h) => {
    let best = ['', def ? def(h) : 0];
    for (const z of Z?.own ?? []) {
      const g = ownGrow(z, h);
      if (g > best[1]) best = [z.name, g];
    }
    return best;
  };
  // (stage 2b: the scalp's formula on the sculpted head is its region, 1 on the scalp and 0 off it, the paint's delta over it)
  const scalp19 = builtInGrow(ZS, () => 1), scalpSkin = builtInGrow(ZS, () => 0), sg = grows('scalp');
  return (i, h) => {
    if (id[i] === 19) {
      if (!ZS) return ['scalp', 1];
      const [sn, g] = most(ZS, sg ? scalp19 : null, h);
      return g > g0 ? [sn || 'scalp', g] : null;
    }
    if (id[i] === 1 || id[i] === 2) {
      const [bn, b] = most(ZW, grows('brows') ? brow : null, h);
      if (b > g0) return [bn || 'brows', b];
      const [mn, m] = most(ZB, grows('beard') ? beard : null, h);
      if (m > g0) return [mn || 'beard', m];
      if (ZS) {
        const [sn, g] = most(ZS, sg ? scalpSkin : null, h);
        if (g > g0) return [sn || 'scalp', g];
      }
    }
    return null;
  };
}
/** Body hair on the bare body (its skin, id 1): the chest and belly's middle, the forearms, the shins, by his bones. */
export function bodyRegions(geo, boneNames) {
  const id = geo.attributes.aId?.array, SI = geo.attributes.skinIndex?.array, SW = geo.attributes.skinWeight?.array, P = geo.attributes.position.array;
  if (!id || !SI) return null;
  const W = { chest: 0.9, spine: 0.6, foreArmR: 1, foreArmL: 1, shinR: 1, shinL: 1, thighR: 0.5, thighL: 0.5, upperArmR: 0.3, upperArmL: 0.3, handR: 0.2, handL: 0.2 };
  return (i) => {
    if (id[i] !== 1) return null;
    let w = 0;
    for (let k = 0; k < 4; k++) w += (W[boneNames[SI[i * 4 + k]]] ?? 0) * SW[i * 4 + k];
    // (the trunk: its front middle only)
    const x = P[i * 3], z = P[i * 3 + 2], y = P[i * 3 + 1];
    if (y > 1.0 && y < 1.5 && Math.abs(x) < 0.18) w *= sstep(-0.02, 0.06, z) * (1 - sstep(0.06, 0.14, Math.abs(x)) * sstep(1.0, 1.3, y) * 0.5);
    return w > 0.02 ? ['body', Math.min(1, w)] : null;
  };
}

/* ---------- the cards ---------- */
const rand = (seed) => lcg(seed >>> 0 || 1);
/** Out of the head's ellipsoid (head-local), by `pad`. */
function outOfHead(h, pad = 0.004) {
  const c = HEAD_E.c, r = HEAD_E.r;
  const q = [(h[0] - c[0]) / (r[0] + pad), (h[1] - c[1]) / (r[1] + pad), (h[2] - c[2]) / (r[2] + pad)];
  const l = Math.hypot(...q);
  if (l >= 1) return h;
  return [c[0] + (q[0] / l) * (r[0] + pad), c[1] + (q[1] / l) * (r[1] + pad), c[2] + (q[2] / l) * (r[2] + pad)];
}
/** Out of the neck and torso (figure space): an elliptic column narrowing to the neck. */
function outOfBody(p) {
  const y = p[1];
  if (y > 1.56) return p;
  const s = sstep(1.53, 1.4, y);
  const rx = 0.07 + 0.15 * s + 0.01, rz = 0.065 + 0.06 * s + 0.01, cz = -0.01 - 0.0 * s;
  const qx = p[0] / rx, qz = (p[2] - cz) / rz, l = Math.hypot(qx, qz);
  if (l >= 1) return p;
  if (l < 1e-4) return [p[0], p[1], cz - rz];
  return [(qx / l) * rx, y, cz + (qz / l) * rz];
}
export const CARD_SEG = 10;
/**
 * The cards' arrays: locks from roots on the scalp where the hair is long (> 6 cm), each a
 * ribbon of CARD_SEG segments; in a random order (drawn as a prefix: the LOD). null where none.
 */
export function cardArrays(geo, G, style, full = 720, seed = 1) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index?.array, id = geo.attributes.aId?.array;
  if (!I || !id) return null;
  const R = G.regions.scalp;
  if (!R || R.dens <= 0) return null;
  const f = {};
  // (FEAT-418 stage 2b: the scalp's own zone painted: no lock on a patch painted bare, a receding hairline's)
  const ZS = paintedZones(G, 'scalp'), sg = ZS?.builtIn?.M ? builtInGrow(ZS, () => 1) : null, SG0 = sg ? new Float32Array(P.length / 3).fill(-1) : null;
  const bare = (i) => (SG0[i] >= 0 ? SG0[i] : (SG0[i] = sg(toHead(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])))) < 0.05;
  // the scalp's triangles, by area × where it is long
  const tris = [];
  let total = 0;
  const L = new Float32Array(P.length / 3).fill(-1);
  const lenAt = (i) => {
    if (L[i] < 0) {
      L[i] = groomAt(G, R, [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], f).len * (f.dens > 0.05 ? 1 : 0);
      // (WP-HAIRSTRAND2: short hair lengthened by its guides grows cards where it is long enough)
      const gf = guideField(G, toHead(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), style);
      if (gf) L[i] *= 1 + (gf.k - 1) * gf.wgt;
    }
    return L[i];
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (id[a] !== 19 || id[b] !== 19 || id[c] !== 19) continue;
    if (sg && (bare(a) || bare(b) || bare(c))) continue;
    const len = (lenAt(a) + lenAt(b) + lenAt(c)) / 3;
    if (len < 0.06) continue;
    const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]];
    const e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    const area = Math.hypot(...cross(e1, e2)) / 2;
    total += area;
    tris.push([a, b, c, total]);
  }
  if (!tris.length) return null;
  const rnd = rand(seed);
  const segs = CARD_SEG, perV = (segs + 1) * 2;
  const nv = full * perV;
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), side = new Float32Array(nv * 3), card = new Float32Array(nv * 4);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), c0 = new Uint8Array(nv * 3), c1 = new Uint8Array(nv * 3);
  const SI = geo.attributes.skinIndex.array, SW = geo.attributes.skinWeight.array;
  const idx = [];
  const tie = fromHead(TIE);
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
  for (let k = 0; k < full; k++) {
    const [a, b, c] = pick();
    let u = rnd(), v = rnd();
    if (u + v > 1) (u = 1 - u), (v = 1 - v);
    const w0 = 1 - u - v;
    const p0 = [0, 1, 2].map((i) => P[a * 3 + i] * w0 + P[b * 3 + i] * u + P[c * 3 + i] * v);
    const n0 = norm([0, 1, 2].map((i) => N[a * 3 + i] * w0 + N[b * 3 + i] * u + N[c * 3 + i] * v));
    groomAt(G, R, p0, f);
    const h0 = toHead(...p0);
    let t = fromHeadDir(combOf('scalp', style, h0, norm(toHeadDir(n0))));
    const cl = Math.hypot(...f.comb);
    if (cl > 0.02) t = norm(tangentOf(norm(t.map((x, i) => x * (1 - Math.min(1, cl)) + f.comb[i])), n0));
    const gf = guideField(G, h0, style);
    if (gf) {
      t = guideComb(t, gf, Math.min(f.len, SHELL_MAX), n0);
      f.len *= 1 + (gf.k - 1) * gf.wgt;
    }
    const len = f.len * (0.85 + 0.3 * rnd());
    const curl = f.curl, phase = rnd() * Math.PI * 2;
    // the path: from the root along the comb, bending down under gravity, kept out of the head and the body
    const pts = [];
    let p = [p0[0] + n0[0] * 0.003, p0[1] + n0[1] * 0.003, p0[2] + n0[2] * 0.003];
    let d = norm(t.map((x, i) => x * 0.85 + n0[i] * 0.15));
    const pony = style === 'ponytail';
    // (a ponytail: to the tie over the scalp, then hanging from it, each lock a little off its axis)
    const toTie = pony ? Math.hypot(tie[0] - p[0], tie[1] - p[1], tie[2] - p[2]) : 0;
    const off = pony ? [(rnd() - 0.5) * 0.022, (rnd() - 0.5) * 0.01, (rnd() - 0.5) * 0.016] : null;
    const tieSeg = pony ? Math.max(2, Math.min(segs - 3, Math.round((toTie / Math.max(len, toTie + 0.05)) * segs))) : 0;
    const ds = pony ? Math.max(0.01, (len - toTie) / (segs - tieSeg)) : len / segs;
    pts.push(p.slice());
    for (let s = 1; s <= segs; s++) {
      if (pony && s <= tieSeg) {
        const q = s / tieSeg;
        const tt = tie.map((x, i) => x + off[i] * q);
        p = p0.map((x, i) => x + (tt[i] - x) * q);
        p = fromHead(outOfHead(toHead(...p), 0.004 * (1 - q) + 0.002));
        if (s === tieSeg) d = norm(fromHeadDir([0, -0.35, -1]));
      } else {
        const g = pony ? 0.3 : 0.22 + 0.25 * (s / segs);
        d = norm([d[0], d[1] - g, d[2]]);
        p = p.map((x, i) => x + d[i] * ds);
        p = fromHead(outOfHead(toHead(...p), 0.005));
        p = outOfBody(p);
      }
      pts.push(p.slice());
    }
    // the ribbon: each point's side across the lock (facing out from the head), a wave by the curl
    const hc = fromHead(HEAD_E.c);
    const base = k * perV;
    const width = 0.007 + 0.012 * f.clump;
    for (let s = 0; s <= segs; s++) {
      const q = pts[s];
      const dd = norm(s < segs ? q.map((x, i) => pts[s + 1][i] - x) : q.map((x, i) => x - pts[s - 1][i]));
      const out = norm([q[0] - hc[0], (q[1] - hc[1]) * 0.3, q[2] - hc[2]]);
      let sd = cross(dd, out);
      if (Math.hypot(...sd) < 1e-4) sd = cross(dd, [1, 0, 0]);
      sd = norm(sd);
      const fn = norm(cross(sd, dd));
      const tt = s / segs;
      // (a wave: across the lock and out of it, by the curl, starting a little way down)
      const wv = curl * 0.014 * sstep(0.05, 0.3, tt);
      const ang = phase + tt * len * (40 + 60 * curl);
      const o = [0, 1, 2].map((i) => sd[i] * Math.cos(ang) * wv + fn[i] * Math.sin(ang) * wv * 0.6);
      for (let e = 0; e < 2; e++) {
        const vi = base + s * 2 + e;
        pos.set([q[0] + o[0], q[1] + o[1], q[2] + o[2]], vi * 3);
        nrm.set(fn, vi * 3);
        side.set(sd.map((x) => x * width * (1 - 0.45 * tt)), vi * 3);
        card.set([tt, e, k / full, len], vi * 4);
        for (let j = 0; j < 4; j++) (si[vi * 4 + j] = SI[a * 4 + j]), (sw[vi * 4 + j] = SW[a * 4 + j]);
        const root = f.root ?? [0.23, 0.16, 0.11], tip = f.tip ?? root;
        for (let j = 0; j < 3; j++) (c0[vi * 3 + j] = Math.round(root[j] * 255)), (c1[vi * 3 + j] = Math.round(tip[j] * 255));
      }
      if (s < segs) {
        const v0 = base + s * 2;
        idx.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }
    }
  }
  const attrs = { position: [pos, 3, false], normal: [nrm, 3, false], aSide: [side, 3, false], aCard: [card, 4, false], skinIndex: [si, 4, false], skinWeight: [sw, 4, false], aRoot: [c0, 3, true], aTip: [c1, 3, true] };
  return { attrs, index: indexArray(idx, nv), userData: { cards: full, perCard: segs * 6 } };
}

/**
 * The worker's job (operator/hairBuild.worker.js): { kind: 'shells' | 'cards', geo (the face's arrays:
 * position, normal, index, aId, skinIndex, skinWeight), looks (his groom resolved from them as HairRig.set
 * does), style, X (the face's sculpt), full, seed } → the arrays (shellArrays / cardArrays) or null.
 */
export function hairArrays(m) {
  const a = (k, w, n = false) => (m.geo[k] ? { array: m.geo[k], itemSize: w, normalized: n } : undefined);
  const geo = { attributes: { position: a('position', 3), normal: a('normal', 3, !!m.geo.normalN), aId: a('aId', 1), skinIndex: a('skinIndex', 4), skinWeight: a('skinWeight', 4, m.geo.skinWeightN) }, index: m.geo.index ? { array: m.geo.index } : null };
  const L = m.looks ?? {};
  // (FEAT-459: his hair accessories' press, as operator/hairGroom.js HairRig.set takes it)
  const G = pressGroom(resolveGroom('human', L, L.groom ?? null), L.jewellery);
  if (m.kind === 'cards') return cardArrays(geo, G, m.style, m.full, m.seed);
  return shellArrays(geo, G, faceRegions(geo, m.X, G), m.style, m.X);
}
/** The arrays' buffers (to transfer them). */
export function hairBuffers(r) {
  if (!r) return [];
  const out = [...Object.values(r.attrs).map((v) => v[0].buffer), r.index.buffer];
  return out.filter((b, i) => out.indexOf(b) === i);
}
/** The head's frame (head-local ↔ figure space), for hairGroom.js. */
export { toHead, fromHead, fromHeadDir, toHeadDir };

/* ---------- short hair's guides (WP-HAIRSTRAND2) ---------- */
const SG = GUIDE_EDIT.short;
/**
 * Short hair's guide strands (a style that does not hang as strands: its shells and its brushed cards), for the strands'
 * editor (operator/hairGuideOverlay.js, as strandArrays' guides are): short.count roots on the scalp (src as strandArrays':
 * P, N, I, H head-local, tri(a, b, c) how much a triangle is scalp, skull), by area × density where the hair is at least
 * short.minLen long, each short.segs steps along the shells' way (the style's comb leaned by the brushes', standing out by
 * 1 - lie), as long as the shells (SHELL_MAX at most); the groom's edits on them (applyGuideEdits). Seeded (o.seed): the same
 * guides grown again find their own edits. → { guides (head-local: r { h, p, n }, len, pad, pts, short), collide, short: true }
 * or null (a style that hangs as strands: strandArrays' guides; no hair on the scalp).
 * FEAT-418 stage 2b (WP-HAIRZONE2B): on the scalp's painted zones (hairZones.js scalpZoneSrc): rooted where the scalp grows
 * (none on a receding hairline's bare patch), each the fields of the system growing most on its triangle (a zone of his own:
 * its length), short.count × the painted area's share (scalpShare). Nothing painted: exactly as before.
 */
export function shortGuideArrays(src, G, style, o = {}) {
  if (HAIR_RULES.styles[style]) return null;
  src = scalpZoneSrc(src, G);
  const ZS = src.zones ?? null, R = ZS ? ZS.sys[0].R : G?.regions?.scalp;
  if (!R || (!ZS && (!(R.len > 0) || R.dens <= 0))) return null;
  const { P, N, I } = src, f = {};
  const headOf = (i) => (src.H ? [src.H[i * 3], src.H[i * 3 + 1], src.H[i * 3 + 2]] : toHead(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
  const tris = [];
  let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], m = src.tri(a, b, c);
    if (!(m > 0.05)) continue;
    const sy = ZS ? ZS.best(a, b, c)[1] : 0;
    groomAt(G, ZS ? ZS.sys[sy].R : R, [0, 1, 2].map((k) => (P[a * 3 + k] + P[b * 3 + k] + P[c * 3 + k]) / 3), f);
    if (f.len < SG.minLen || f.dens < 0.05) continue;
    const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
    total += (Math.hypot(...cross(e1, e2)) / 2) * m * f.dens;
    tris.push(ZS ? [a, b, c, total, sy] : [a, b, c, total]);
  }
  if (!tris.length) return null;
  const count = ZS ? Math.max(1, Math.round(SG.count * scalpShare(src, G, 0.05, SG.minLen))) : SG.count;
  const rnd = rand(o.seed ?? 1);
  // (kept off the skull by pad, head-local; the other side ignored: short hair lies on the head)
  const collide = (h, pad = 0.001) => {
    const r = Math.hypot(h[0], h[1], h[2]), want = (src.skull?.at(h) ?? 0) + pad;
    if (r < want && r > 1e-6) for (let k = 0; k < 3; k++) h[k] *= want / r;
    return h;
  };
  const guides = [];
  for (let g = 0; g < count; g++) {
    const x = rnd() * total;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (tris[m][3] < x) lo = m + 1;
      else hi = m;
    }
    const [a, b, c, , sy] = tris[lo];
    let u = rnd(), v = rnd();
    if (u + v > 1) (u = 1 - u), (v = 1 - v);
    const w = 1 - u - v, ha = headOf(a), hb = headOf(b), hc = headOf(c);
    const h = [0, 1, 2].map((k) => ha[k] * w + hb[k] * u + hc[k] * v);
    const p = [0, 1, 2].map((k) => P[a * 3 + k] * w + P[b * 3 + k] * u + P[c * 3 + k] * v);
    const n = norm([0, 1, 2].map((k) => N[a * 3 + k] * w + N[b * 3 + k] * u + N[c * 3 + k] * v));
    groomAt(G, ZS ? ZS.sys[sy].R : R, p, f);
    // (the shells' way, as shellArrays lays them: the style's comb, the brushes' lean, standing out by 1 - lie)
    let nh = norm(toHeadDir(n));
    if (dot(nh, h) < 0) nh = norm(h);
    let t = combOf('scalp', style, h, nh);
    const cl = Math.hypot(...f.comb);
    if (cl > 0.02) t = norm(tangentOf(norm(t.map((x, k) => x * (1 - Math.min(1, cl)) + toHeadDir(f.comb)[k])), nh));
    const lie = Math.min(0.94, f.lie), len = Math.min(f.len, SHELL_MAX), ds = len / SG.segs;
    const pts = [collide(h.map((x, k) => x + nh[k] * 0.001), 0.001)];
    for (let s = 1; s <= SG.segs; s++) {
      // (out from the scalp at first, lying along it towards the tip)
      const out = (1 - lie) * (1 - (s - 1) / SG.segs);
      const d = norm(t.map((x, k) => x * lie + nh[k] * out));
      pts.push(collide(pts[s - 1].map((x, k) => x + d[k] * ds), 0.001));
    }
    guides.push({ r: { h, p, n }, len, pad: 0.001, pts, glen: f.len, short: true });
  }
  if (G.guides?.length) applyGuideEdits(guides, G.guides, collide);
  return { guides, collide, short: true };
}
/**
 * What short hair's edited guides do at a head-local point h of the scalp (a style that does not hang as strands; null for
 * those, where the edits move the guides themselves): the edits within short.reach of h, each weighed 1 at its root to 0 at
 * the reach (a smooth bump) → { wgt (their weight, 1 at most), k (× length), w (× density), off (the tips' moves, head-local m) }
 * or null (none near).
 */
export function guideField(G, h, style) {
  const E = G?.guides;
  if (!E?.length || HAIR_RULES.styles[style]) return null;
  const r = SG.reach;
  let tw = 0, k = 0, w = 0, ox = 0, oy = 0, oz = 0;
  for (const e of E) {
    // (WP-BEARDGROOM: the face's edits, tagged with their zone, are the beard's and the brows' cards': hairCards.js)
    if (e.z) continue;
    const d = Math.hypot(e.at[0] - h[0], e.at[1] - h[1], e.at[2] - h[2]);
    if (d >= r) continue;
    const q = 1 - (d / r) ** 2, wi = q * q;
    tw += wi;
    k += wi * (e.k ?? 1);
    w += wi * (e.w ?? 1);
    const tip = e.off?.at(-1);
    if (tip) (ox += wi * tip[0]), (oy += wi * tip[1]), (oz += wi * tip[2]);
  }
  if (tw < 1e-4) return null;
  return { wgt: Math.min(1, tw), k: k / tw, w: w / tw, off: [ox / tw, oy / tw, oz / tw] };
}
/** A shell's or card's way t (figure space, unit) combed towards its guides' moved tips (guideField's gf, len its length; n its normal). */
function guideComb(t, gf, len, n) {
  const o = fromHeadDir(gf.off), L = Math.max(SG.minLen, len), c = gf.wgt * SG.comb;
  if (Math.hypot(...o) * c < 1e-5) return t;
  const v = tangentOf(t.map((x, k) => x * L + o[k] * c), n);
  return Math.hypot(...v) < 1e-6 ? t : norm(v);
}
