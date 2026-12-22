/**
 * A hair piece of an object as a groom (FEAT-212): the groom that the Rig's brushes edit
 * (sim/groom.js: GroomDoc, resolveGroom, groomAt) drawn on the object's own mesh instead of a
 * human's face mesh.
 *
 * Pure JS (no three.js, no DOM): the Objects stage, the world's imported models
 * (operator/objectGroom.js draws it) and node tests use it.
 *
 *  - a piece is a hair piece by its physics role `hair`, its tag `hair` or its name (hair, beard,
 *    moustache, brow, mane, fur, whisker, eyelash; objects/pieces.js HINTS gives these their role);
 *  - its region: beard → `beard`, brow → `brows`, else `scalp` (the human groom's regions,
 *    sim/groom.js HUMAN_REGIONS: the brushes already know them); the base is groomBase('human')
 *    with the hair piece's colour and style (long for a long hair / mane piece);
 *  - the groom is kept on the object's entry as `groom` (models/modelLibrary.js normalizeEntry:
 *    normalizeGroom's regions and cells, its cell h, and the object marker);
 *  - its shells and cards: the hair piece's own triangles, each vertex the groom's fields at its
 *    place (root → tip colour, length, density, clump, curl, the brushes' comb); the default
 *    comb falls down the surface and away from the piece's middle, laid flat by `lie`; long hair
 *    (past 5 cm) hangs as ribbon cards under gravity.
 */

import { groomAt, normalizeGroom, resolveGroom, HUMAN_CELL } from '../sim/groom.js';
import { pieceFaces } from './pieces.js';
import { lcg } from '../sim/rng.js';

export const HAIR_PIECE_RE = /(hair\b|beard|moustache|mustache|brow|eyebrow|mane|fur\b|whisker|eyelash)/i;
const REGION_OF_NAME = [
  [/beard|moustache|mustache|whisker/i, 'beard'],
  [/brow|eyelash/i, 'brows'],
  [/hair|mane|fur/i, 'scalp'],
];
export const OBJECT_REGIONS = ['scalp', 'brows', 'beard'];
const RI = { scalp: 0, brows: 1, beard: 2 };
const DEFAULT_COLOUR = '#3a2a1c';

/** The groom's region a piece is (`scalp`, `brows`, `beard`), or null when it is not a hair piece. */
export function hairRegionOfPiece(p) {
  if (!p) return null;
  const name = String(p.name ?? '');
  const hair = p.phys?.role === 'hair' || (p.tags ?? []).includes('hair') || HAIR_PIECE_RE.test(name) || HAIR_PIECE_RE.test((p.tags ?? []).join(' '));
  if (!hair) return null;
  for (const [re, r] of REGION_OF_NAME) if (re.test(name)) return r;
  return 'scalp';
}

/** The object's hair pieces by region: Map region → { region, piece, index }. One piece each (the first). */
export function hairPiecesOf(entry, pieces) {
  const out = new Map();
  for (const [index, piece] of (pieces ?? []).entries()) {
    const region = hairRegionOfPiece(piece);
    if (region && !out.has(region)) out.set(region, { region, piece, index });
  }
  return out;
}

/** Has the object a hair piece? (the Hair section's hint, the world's scene groom). */
export function hasHairPiece(entry, pieces) {
  return hairPiecesOf(entry, pieces).size > 0;
}

function pieceColour(mesh, piece) {
  const regs = [...(piece.regions ?? [])];
  // (a piece of faces only: the region of its first face gives its colour)
  if (!regs.length && piece.faces?.length && mesh?.reg) {
    const k = mesh.reg[piece.faces[0]];
    if (Number.isInteger(k)) regs.push(k);
  }
  for (const k of regs) {
    const c = mesh?.regions?.[k]?.color;
    if (/^#[0-9a-f]{6}$/i.test(String(c ?? ''))) return String(c).toLowerCase();
  }
  return null;
}

/** What the groom's base is for this object's hair pieces: the hairstyle, beard and colour. */
export function objectGroomContext(entry, pieces, mesh) {
  const H = hairPiecesOf(entry, pieces);
  let style = 'short', beard = 'clean', colour = null;
  for (const [region, info] of H) {
    if (region === 'scalp') {
      if (/long|mane|flowing|tail|lock/i.test(info.piece.name ?? '')) style = 'long';
      colour ??= pieceColour(mesh, info.piece);
    }
    if (region === 'beard') beard = 'full';
  }
  return { hair: style, beard, hairColour: colour ?? DEFAULT_COLOUR };
}

/** The brushes' cell (m) for the object: fine enough for its hair piece, not smaller than 4 mm. */
export function objectGroomCell(entry, pieces, mesh) {
  const H = hairPiecesOf(entry, pieces);
  if (!H.size || !mesh?.pos) return HUMAN_CELL;
  const P = mesh.pos, I = mesh.idx;
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const { piece } of H.values()) {
    for (const t of pieceFaces(mesh, piece)) {
      for (let q = 0; q < 3; q++) {
        const v = I[t * 3 + q];
        for (let k = 0; k < 3; k++) {
          const x = P[v * 3 + k];
          if (x < mn[k]) mn[k] = x;
          if (x > mx[k]) mx[k] = x;
        }
      }
    }
  }
  const span = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
  if (!Number.isFinite(span) || span <= 0) return HUMAN_CELL;
  return Math.round(Math.max(0.004, Math.min(0.025, span / 36)) * 1e4) / 1e4;
}

/** A stored object groom cleaned: { v: 1, h, object: true, regions?, cells? } or null. */
export function normalizeObjectGroom(g) {
  if (!g || typeof g !== 'object') return null;
  const base = normalizeGroom(g, 'human');
  // (a groom made with its base alone has its cell or its marker; anything else is no groom)
  if (!base && g.object !== true && !(Number.isFinite(g.h) && g.h > 0)) return null;
  const h = Number.isFinite(g.h) && g.h > 0 ? Math.max(0.001, Math.min(0.2, g.h)) : HUMAN_CELL;
  return { v: 1, ...(base ?? {}), h, object: true };
}

/** The groom the brushes produce (groomTab's stored()) kept with its cell and marker on the entry. */
export function objectGroomStored(g, h = HUMAN_CELL) {
  return normalizeObjectGroom({ ...(g ?? { v: 1 }), h: g?.h ?? h });
}

/** The object's groom as drawn: the base (context), the stored regions and cells over it, a live doc while brushed. */
export function resolveObjectGroom(entry, pieces, mesh, stored = null, doc = null) {
  const ctx = objectGroomContext(entry, pieces, mesh);
  return resolveGroom('human', ctx, stored ?? entry?.groom ?? null, {}, doc);
}

/** A groom identity for caches: the stored groom and the base. */
export function objectGroomKey(entry, G) {
  const g = normalizeObjectGroom(entry?.groom ?? null);
  return JSON.stringify([G?.key ?? '', g?.regions ?? null, g?.cells ? g.cells.length + ':' + g.cells.slice(0, 24) : 0, g?.h ?? 0]);
}

/** The hair pieces' triangles by region: { faces (Map region → Set of triangle), triReg (per triangle region 0..2 or -1), count, regions }. */
export function objectHairFaces(entry, pieces, mesh) {
  const nt = Math.floor((mesh?.idx?.length ?? 0) / 3);
  const triReg = new Int8Array(nt).fill(-1);
  const faces = new Map();
  const H = hairPiecesOf(entry, pieces);
  let count = 0;
  for (const [region, info] of H) {
    const set = pieceFaces(mesh, info.piece);
    faces.set(region, set);
    count += set.size;
    for (const t of set) if (t >= 0 && t < nt && triReg[t] < 0) triReg[t] = RI[region];
  }
  return { faces, triReg, count, regions: [...H.keys()] };
}

/* ---------- the mesh's vertex normals (cached per arrays) ---------- */
const NORMALS = new WeakMap();
export function meshNormals(mesh) {
  const hit = NORMALS.get(mesh);
  if (hit && hit.pos === mesh.pos && hit.idx === mesh.idx && hit.len === mesh.idx.length) return hit.n;
  const P = mesh.pos, I = mesh.idx, n = P.length / 3;
  const N = new Float32Array(n * 3);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const q of [a, b, c]) {
      N[q] += nx;
      N[q + 1] += ny;
      N[q + 2] += nz;
    }
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
    if (l > 1e-12) {
      N[i * 3] /= l;
      N[i * 3 + 1] /= l;
      N[i * 3 + 2] /= l;
    } else N[i * 3 + 1] = 1;
  }
  NORMALS.set(mesh, { pos: P, idx: I, len: I.length, n: N });
  return N;
}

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
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function indexArray(idx, nv) {
  if (nv <= 65535) return new Uint16Array(idx);
  for (let i = idx.length - 1; i >= 0; --i) if (idx[i] >= 65535) return new Uint32Array(idx);
  return new Uint16Array(idx);
}

/** The hair piece's middle (x, z), for the comb to flow away from it at the crown. */
function hairCentre(mesh, triReg) {
  const P = mesh.pos, I = mesh.idx;
  let sx = 0, sz = 0, n = 0;
  for (let t = 0; t < triReg.length; t++) {
    if (triReg[t] < 0) continue;
    for (let q = 0; q < 3; q++) {
      const v = I[t * 3 + q] * 3;
      sx += P[v];
      sz += P[v + 2];
      n++;
    }
  }
  return n ? [sx / n, sz / n] : [0, 0];
}

/**
 * The growth direction at a hair vertex: the region's fall (beard and brows their way, the scalp
 * away from the piece's middle and down), laid on the surface, leaned by the brushes' comb, then
 * mixed out of the surface by the region's lie.
 */
function growthDir(region, p, n, f, centre) {
  let g;
  const dt = tangentOf([0, -1, 0], n);
  const dl = Math.hypot(...dt);
  if (region === 'brows') g = tangentOf([Math.sign(p[0]) || 1, 0.3, 0], n);
  else if (region === 'beard') g = tangentOf([0, -1, 0.2], n);
  else if (dl > 0.2) g = dt;
  else {
    const rad = [p[0] - centre[0], 0, p[2] - centre[1]];
    const rt = tangentOf(Math.hypot(...rad) > 1e-4 ? rad : [0, 0, 1], n);
    g = Math.hypot(...rt) > 1e-4 ? rt : dt;
  }
  let t = norm(g);
  const cl = Math.hypot(...f.comb);
  if (cl > 0.02) {
    const b = norm(t.map((x, k) => x * (1 - Math.min(1, cl)) + f.comb[k]));
    const bt = tangentOf(b, n);
    if (Math.hypot(...bt) > 1e-4) t = norm(bt);
  }
  const lie = Math.min(0.94, f.lie ?? 0.6);
  return norm([n[0] * (1 - lie) + t[0] * lie, n[1] * (1 - lie) + t[1] * lie, n[2] * (1 - lie) + t[2] * lie]);
}

/**
 * The shells' arrays (the short hair, to 3 cm, over the hair piece's triangles): attrs position,
 * normal, aHairA (length, density, clump, curl), aHairDir (growth + pattern), aRoot, aTip; no
 * skinning (the object is one rigid mesh). null when nothing grows.
 */
export function shellArrays(mesh, G, hf, { shellsMax = 0.03 } = {}) {
  const P = mesh.pos, I = mesh.idx;
  if (!P || !I || !G?.regions) return null;
  const { triReg } = hf ?? objectHairFaces({}, [], mesh);
  const N = meshNormals(mesh);
  const centre = hairCentre(mesh, triReg);
  const fbuf = {};
  const vmap = new Map(); // (region, vertex) → { region, v, f, dir, p, n }
  const idx = [];
  const out = [];
  const at = (ri, v) => {
    const key = ri * 1e7 + v;
    let o = vmap.get(key);
    if (o !== undefined) return o;
    const region = OBJECT_REGIONS[ri];
    const R = G.regions[region];
    const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
    const n = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]];
    let o2 = null;
    if (R && R.len > 0 && R.dens > 0) {
      const f = groomAt(G, R, p, fbuf);
      if (f.len >= 0.0008 && f.dens >= 0.02) {
        const dir = growthDir(region, p, n, f, centre);
        o2 = { region, v, p, n, f: { ...f, comb: f.comb.slice(), root: f.root, tip: f.tip }, dir };
      }
    }
    vmap.set(key, o2);
    return o2;
  };
  for (let t = 0; t < triReg.length; t++) {
    const ri = triReg[t];
    if (ri < 0) continue;
    const a = at(ri, I[t * 3]), b = at(ri, I[t * 3 + 1]), c = at(ri, I[t * 3 + 2]);
    if (!a || !b || !c) continue;
    for (const o of [a, b, c]) {
      if (o.out === undefined) {
        o.out = out.length;
        out.push(o);
      }
      idx.push(o.out);
    }
  }
  if (!out.length) return null;
  const nv = out.length;
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3);
  const A = new Float32Array(nv * 4), D = new Float32Array(nv * 4);
  const C0 = new Uint8Array(nv * 3), C1 = new Uint8Array(nv * 3);
  for (let j = 0; j < nv; j++) {
    const o = out[j], f = o.f;
    pos.set(o.p, j * 3);
    nrm.set(o.n, j * 3);
    A.set([Math.min(f.len, shellsMax), f.dens, f.clump, f.curl], j * 4);
    D.set([o.dir[0], o.dir[1], o.dir[2], f.pat ?? 0], j * 4);
    const root = f.root ?? [0.23, 0.16, 0.11], tip = f.tip ?? root;
    for (let c = 0; c < 3; c++) {
      C0[j * 3 + c] = Math.round(clamp(root[c]) * 255);
      C1[j * 3 + c] = Math.round(clamp(tip[c]) * 255);
    }
  }
  return {
    attrs: {
      position: [pos, 3, false],
      normal: [nrm, 3, false],
      aHairA: [A, 4, false],
      aHairDir: [D, 4, false],
      aRoot: [C0, 3, true],
      aTip: [C1, 3, true],
    },
    index: indexArray(idx, nv),
    userData: { verts: nv, tris: idx.length / 3, shells: true },
  };
}

/**
 * The cards' arrays (the long hair, past 5 cm): ribbon locks from roots on the hair piece,
 * hanging under gravity along the comb. attrs position, normal, aSide, aCard (t along the lock,
 * side 0/1, its number, its length), aRoot, aTip. null when none is long enough.
 */
export function cardArrays(mesh, G, hf, { full = 320, segs = 8, seed = 1 } = {}) {
  const P = mesh.pos, I = mesh.idx;
  if (!P || !I || !G?.regions) return null;
  const { triReg } = hf ?? objectHairFaces({}, [], mesh);
  const N = meshNormals(mesh);
  const centre = hairCentre(mesh, triReg);
  const fbuf = {};
  // (the triangles where the hair is long, by area)
  const tris = [];
  let total = 0;
  for (let t = 0; t < triReg.length; t++) {
    const ri = triReg[t];
    if (ri < 0) continue;
    const region = OBJECT_REGIONS[ri];
    const R = G.regions[region];
    if (!R || R.len <= 0.05) continue;
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const cp = [(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3];
    const f = groomAt(G, R, cp, fbuf);
    if (f.len <= 0.05 || f.dens <= 0.05) continue;
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const area = Math.hypot(...cross(e1, e2)) / 2;
    if (area <= 0) continue;
    total += area;
    tris.push({ t, region, area, cum: total });
  }
  if (!tris.length) return null;
  const rnd = lcg(seed >>> 0 || 1);
  const posArr = [], nrmArr = [], sideArr = [], cardArr = [];
  const c0Arr = [], c1Arr = [], idx = [];
  const pick = () => {
    const x = rnd() * total;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (tris[m].cum < x) lo = m + 1;
      else hi = m;
    }
    return tris[lo];
  };
  for (let k = 0; k < full; k++) {
    const { t, region } = pick();
    const R = G.regions[region];
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    let u = rnd(), v = rnd();
    if (u + v > 1) (u = 1 - u), (v = 1 - v);
    const w0 = 1 - u - v;
    const p0 = [0, 1, 2].map((i) => P[a * 3 + i] * w0 + P[b * 3 + i] * u + P[c * 3 + i] * v);
    const n0 = norm([0, 1, 2].map((i) => N[a * 3 + i] * w0 + N[b * 3 + i] * u + N[c * 3 + i] * v));
    const f = groomAt(G, R, p0, fbuf);
    if (f.len <= 0.05 || f.dens <= 0.05) continue;
    const gdir = growthDir(region, p0, n0, f, centre);
    const len = f.len * (0.8 + 0.4 * rnd());
    const ds = len / segs;
    const pts = [];
    let p = [p0[0] + n0[0] * 0.002, p0[1] + n0[1] * 0.002, p0[2] + n0[2] * 0.002];
    let d = norm(gdir);
    pts.push(p.slice());
    for (let s = 1; s <= segs; s++) {
      const grav = 0.2 + 0.35 * (s / segs);
      d = norm([d[0], d[1] - grav, d[2]]);
      p = [p[0] + d[0] * ds, p[1] + d[1] * ds, p[2] + d[2] * ds];
      pts.push(p.slice());
    }
    const phase = rnd() * Math.PI * 2;
    const width = 0.004 + 0.008 * f.clump;
    const base = posArr.length / 3;
    const rootC = f.root ?? [0.23, 0.16, 0.11], tipC = f.tip ?? rootC;
    for (let s = 0; s <= segs; s++) {
      const q = pts[s];
      const dd = norm(s < segs ? [pts[s + 1][0] - q[0], pts[s + 1][1] - q[1], pts[s + 1][2] - q[2]] : [q[0] - pts[s - 1][0], q[1] - pts[s - 1][1], q[2] - pts[s - 1][2]]);
      const outW = norm([q[0] - p0[0], q[1] - p0[1] + 0.02, q[2] - p0[2]]);
      let sd = cross(dd, outW);
      if (Math.hypot(...sd) < 1e-4) sd = cross(dd, [1, 0, 0]);
      sd = norm(sd);
      const fn = norm(cross(sd, dd));
      const tt = s / segs;
      const wv = f.curl * 0.01 * sstep(0.05, 0.3, tt);
      const ang = phase + tt * len * 45;
      const o = [0, 1, 2].map((i) => sd[i] * Math.cos(ang) * wv + fn[i] * Math.sin(ang) * wv * 0.6);
      for (let e = 0; e < 2; e++) {
        const vi = base + s * 2 + e;
        posArr.push(q[0] + o[0], q[1] + o[1], q[2] + o[2]);
        nrmArr.push(fn[0], fn[1], fn[2]);
        const w = width * (1 - 0.45 * tt);
        sideArr.push(sd[0] * w, sd[1] * w, sd[2] * w);
        cardArr.push(tt, e, k / full, len);
        for (let j = 0; j < 3; j++) {
          c0Arr.push(Math.round(clamp(rootC[j]) * 255));
          c1Arr.push(Math.round(clamp(tipC[j]) * 255));
        }
      }
      if (s < segs) {
        const v0 = base + s * 2;
        idx.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }
    }
  }
  if (!idx.length) return null;
  const nv = posArr.length / 3;
  const cards = idx.length / (segs * 6);
  return {
    attrs: {
      position: [new Float32Array(posArr), 3, false],
      normal: [new Float32Array(nrmArr), 3, false],
      aSide: [new Float32Array(sideArr), 3, false],
      aCard: [new Float32Array(cardArr), 4, false],
      aRoot: [new Uint8Array(c0Arr), 3, true],
      aTip: [new Uint8Array(c1Arr), 3, true],
    },
    index: indexArray(idx, nv),
    userData: { verts: nv, cards, perCard: segs * 6, cardsArr: true },
  };
}
