/**
 * Hair accessories worn in the hair (FEAT-459, WP-HAIRACC): a diadem or tiara on the crown, a hairband, clips and pins, a
 * scrunchie or tie round a ponytail, a bun or a braid. Models of the jewellery library (src/files/rules/headJewellery.json:
 * kinds hairCrown, hairband, hairClip, hairTie; each model's `hair` says which of the three ways it sits), chosen and saved
 * as the rest of his jewellery (looks.jewellery), held by the hair's own groom:
 *  - a **band** (a tiara, a diadem, a hairband) round the head on a plane of the head's frame (rules bands): drawn bent to his
 *    own skull (operator/headJewels.js: each vertex's distance from the band's middle in its plane set to where the skull is
 *    there, bandFit, plus the hair pressed under it), and the hair under its line pressed in to the skull (pressOf → the
 *    hair's collide, operator/hairStrands.js strandArrays: its guides, cards and strands kept inside the band, never through);
 *  - a **patch** (a clip, pins) at a point on the hair (rules points): the hair under it pressed the same way, over its length
 *    and width;
 *  - a **tie** round the hair where the style ties it (a ponytail's tie, a bun's base, each braid's end: rules ties): the hair
 *    through it drawn in to its ring, and the tie riding the hair's own bones there (the head's, the chains', a lock's:
 *    operator/hairGroom.js HairRig places it by the hair's skin at that point). A style without a tie: not drawn.
 * Pure (no three.js). Its numbers: src/files/rules/hairAccessories.json.
 *
 *   HAIR_ACC                       the rules
 *   HAIR_POINTS                    a hair point's name (clipSideL, clipSideR, clipBack, pinTempleL, …) → { label, at, along }
 *   hairOf(id), isHairAcc(id)      a model's `hair` (or null), whether it is worn in the hair
 *   bandFrame(name)                → { at, x, y, z } a band's frame (head-local; x the way its middle is, z its plane's normal)
 *   patchFrame(point)              → { at, x, y, z } a hair point's frame on the default head (z out, y along the hair)
 *   pressOf(list)                  → the presses his jewellery puts on his hair ([{ type 'band' | 'tie', … }]) or null
 *   pressKey(press)                → a short key of them (the hair's cache and its groom's key)
 *   pressGroom(G, list)            → G with his jewellery's press on it (G.press, G.pressKey; its keys after its shape key)
 *   hairPress(press)               → { radial(h, sk), ring(h), setTies(places), ties, lenCap(h) } the press for the hair's
 *                                  collide (and the scalp's shells' length under a band)
 *   bandFit(F, skullAt, w)         → { R (the skull's distance from its middle in its plane, in rows across its width w, by
 *                                  bins round it), z, gap, at(θ, z) }
 *   conformBand(pos, R0, fit)      → a band's positions (its frame) bent to the skull: ρ − R0 + fit.at(θ) + gap
 *   tieScale(t, model)             → the scale across a tie's ring for a place's hair (its R over the model's own)
 */
import RULES from '../files/rules/hairAccessories.json' with { type: 'json' };
import { JEWEL_MODELS, jewelEntry, entryPoints } from './headJewellery.js';

export const HAIR_ACC = RULES;

const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const flipX = (v) => [-v[0], v[1], v[2]];
const DEG = Math.PI / 180;

/** The hair points by name: a mirrored one as <name>L (his left, as written) and <name>R (x negated). */
export const HAIR_POINTS = (() => {
  const out = {};
  for (const [k, P] of Object.entries(RULES.points)) {
    if (k === '_') continue;
    if (!P.mirror) {
      out[k] = P;
      continue;
    }
    out[k + 'L'] = { ...P, label: `${P.label}, his left` };
    out[k + 'R'] = { ...P, label: `${P.label}, his right`, at: flipX(P.at), along: flipX(P.along) };
  }
  return out;
})();

/** A model's `hair` ({ band } | { patch: { len, w } } | { tie: { R0 } }), or null. */
export const hairOf = (id) => JEWEL_MODELS[id]?.hair ?? null;
export const isHairAcc = (id) => !!hairOf(id);

/** A band's frame (head-local): at its middle (c), z its plane's normal, x the way to its arc's middle (u made square), y = z × x. */
export function bandFrame(name) {
  const B = RULES.bands[name];
  if (!B) return null;
  const z = norm(B.n), u = B.u, x = norm(u.map((v, k) => v - dot(u, z) * z[k]));
  return { at: B.c.slice(), x, y: cross(z, x), z };
}
/**
 * A hair point's frame on the default head (head-local): at its place (on the hair), z out from the head's middle, y along
 * the hair there (along made square), x = y × z.
 */
export function patchFrame(point, at = null) {
  const P = HAIR_POINTS[point];
  if (!P) return null;
  const z = norm(P.at), a = P.along, y = norm(a.map((v, k) => v - dot(a, z) * z[k]));
  return { at: at ?? P.at.slice(), x: cross(y, z), y, z };
}

/* ---------- the presses on his hair ---------- */
/** (a band's press: its plane, the arc's half-angles and its width; a patch is one too, through the head's middle) */
function bandPress(F, arc, w, gap) {
  return { type: 'band', c: F.at, x: F.x, y: F.y, z: F.z, arc: [arc[0] * DEG, arc[1] * DEG], w, gap };
}
/**
 * The presses his jewellery (looks.jewellery) puts on his hair: each band's (its plane, arc, width), each clip's or pin's at
 * its points (a patch: a band through the head's middle along the hair, its length and width), a tie's (its ring's hair
 * radius: the places are the style's, hairStrands.js). → [press…] or null.
 */
export function pressOf(list) {
  const L = Array.isArray(list) ? list : typeof list === 'string' ? list.split(/[ ,]+/).filter(Boolean) : [];
  const out = [], P = RULES.press;
  for (const e of L) {
    const E = jewelEntry(e), Hr = hairOf(E.id);
    if (!Hr) continue;
    if (Hr.band) {
      const F = bandFrame(Hr.band), B = RULES.bands[Hr.band];
      if (F) out.push({ ...bandPress(F, B.arc, B.w, P.gap), id: E.id });
    } else if (Hr.patch) {
      for (const pn of entryPoints(E)) {
        const F = patchFrame(pn);
        if (!F) continue;
        // (through the head's middle: x the way out to it, y along the hair, its arc the patch's length over its radius)
        const r = Math.hypot(...F.at), half = (Hr.patch.len / 2 / r) / DEG;
        out.push({ ...bandPress({ at: [0, 0, 0], x: F.z, y: F.y, z: norm(cross(F.z, F.y)) }, [-half, half], Hr.patch.w, P.clipGap), id: E.id, point: pn });
      }
    } else if (Hr.tie) out.push({ type: 'tie', id: E.id, R0: Hr.tie.R0 });
  }
  return out.length ? out : null;
}
/** A short key of the presses (the hair's cache key and its groom's): their ids and points. */
export function pressKey(press) {
  if (!press?.length) return '';
  return press.map((p) => p.id + (p.point ? '@' + p.point : '')).sort().join(',');
}
/**
 * His hair accessories' press on his groom (sim/groom.js resolveGroom's; list his looks' jewellery): kept on it (G.press, read
 * by operator/hairStrands.js strandArrays' collide and operator/hairBuild.js shellArrays), its key after the groom's shape key
 * and so in its key (the shells', cards', strands' and kept builds' keys: made again when what he wears in his hair changes;
 * the strands' seed key not: the same guides grown). G.pressKey: '' none. → G.
 */
export function pressGroom(G, list) {
  const P = pressOf(list);
  G.pressKey = pressKey(P);
  if (!P || !G) return G;
  const k = '|hp' + G.pressKey, sk = G.shapeKey ?? '';
  G.press = P;
  G.key = G.key?.startsWith(sk) ? sk + k + G.key.slice(sk.length) : (G.key ?? '') + k;
  if (G.shapeKey != null) G.shapeKey = sk + k;
  return G;
}

/** (a point's place round a band: its angle in the band's plane from its x, the distance across the plane, and its radius in the plane) */
function inBand(B, h) {
  const d = [h[0] - B.c[0], h[1] - B.c[1], h[2] - B.c[2]];
  const e = dot(d, B.z), px = dot(d, B.x), py = dot(d, B.y);
  return { e, th: Math.atan2(py, px), rho: Math.hypot(px, py) };
}
/**
 * The press for the hair's collide (hairStrands.js strandArrays), head-local:
 *  - radial(h, sk): the most a point's radius may be (head-local; sk the skull's there): under a band's line (within its
 *    half width of its plane, within its arc) the skull's plus the band's gap; out to soft past its edge rising by rise; a
 *    point farther out than the skull's by reach not held (hair hanging well away). Infinity: no band there.
 *  - ring(h): a point by a tie's ring (within its half width along its axis, ring.soft past it) drawn in to its hair radius,
 *    h moved in place → whether it moved.
 *  - setTies(places): the style's tie places (head-local: { c, z (along the hair), R }) the tie's ring sits at.
 */
export function hairPress(press) {
  const P = RULES.press, T = RULES.ties.ring;
  const bands = (press ?? []).filter((p) => p.type === 'band');
  const tie = (press ?? []).find((p) => p.type === 'tie') ?? null;
  const out = {
    bands,
    tie,
    ties: [],
    radial(h, sk) {
      let lim = Infinity;
      if (!bands.length) return lim;
      const r = Math.hypot(h[0], h[1], h[2]);
      if (r > sk + P.reach) return lim;
      for (const B of bands) {
        const { e, th } = inBand(B, h);
        // (how far past its edge: across its plane, and past its arc's ends round it)
        const past = Math.max(Math.abs(e) - B.w / 2, (th < B.arc[0] ? B.arc[0] - th : th > B.arc[1] ? th - B.arc[1] : 0) * sk, 0);
        if (past >= P.soft) continue;
        lim = Math.min(lim, sk + B.gap + P.rise * sstep(0, P.soft, past));
      }
      return lim;
    },
    ring(h) {
      let moved = false;
      for (const t of this.ties) {
        const d = [h[0] - t.c[0], h[1] - t.c[1], h[2] - t.c[2]], a = dot(d, t.z);
        const hw = T.w / 2;
        if (Math.abs(a) > hw + T.soft) continue;
        const q = [d[0] - a * t.z[0], d[1] - a * t.z[1], d[2] - a * t.z[2]], rq = Math.hypot(...q);
        const lim = t.R + T.rise * sstep(hw, hw + T.soft, Math.abs(a));
        if (rq <= lim || rq > t.R + T.reach || rq < 1e-6) continue;
        const k = lim / rq;
        for (let m = 0; m < 3; m++) h[m] = t.c[m] + a * t.z[m] + q[m] * k;
        moved = true;
      }
      return moved;
    },
    setTies(places) {
      this.ties = tie ? places ?? [] : [];
    },
    /** the longest the scalp's shells may grow at a skin point h (head-local) under a band or a clip: its gap there, rising out past its edges (Infinity: none) */
    lenCap(h) {
      let cap = Infinity;
      const r = Math.hypot(h[0], h[1], h[2]);
      for (const B of bands) {
        const { e, th } = inBand(B, h);
        const past = Math.max(Math.abs(e) - B.w / 2, (th < B.arc[0] ? B.arc[0] - th : th > B.arc[1] ? th - B.arc[1] : 0) * r, 0);
        if (past < P.soft) cap = Math.min(cap, B.gap + P.rise * sstep(0, P.soft, past));
      }
      return cap;
    },
  };
  return out;
}

/* ---------- a band bent to his skull ---------- */
/**
 * Where the skull is round a band (F its frame, head-local; w its width across its plane): in rows across it (fit.rows from
 * −w/2 to w/2 along its normal; one row, its plane, for a thin band) at each of fit.bins angles round its middle, the distance
 * out to the skull's surface in that row (skullAt by direction from the head's middle; found by halving between fit.t), and
 * the gap over it (press.gap + press.clear: the hair pressed under it and the band's inner side over that; the same over
 * bare skin, where a fringe may lie under it). → { R (rows × bins), z (the rows' offsets), gap, at(θ, z) → [R there (read
 * between bins and rows), gap] }.
 */
export function bandFit(F, skullAt, w = 0) {
  const FR = RULES.fit, P = RULES.press, n = FR.bins, gap = P.gap + P.clear;
  const nz = w > 0 ? Math.max(2, FR.rows) : 1, Z = Array.from({ length: nz }, (_, j) => (nz > 1 ? -w / 2 + (w * j) / (nz - 1) : 0));
  const R = new Float32Array(nz * n);
  for (let j = 0; j < nz; j++) {
    const o = [F.at[0] + F.z[0] * Z[j], F.at[1] + F.z[1] * Z[j], F.at[2] + F.z[2] * Z[j]];
    for (let i = 0; i < n; i++) {
      const th = (2 * Math.PI * i) / n, c = Math.cos(th), s = Math.sin(th);
      const d = [F.x[0] * c + F.y[0] * s, F.x[1] * c + F.y[1] * s, F.x[2] * c + F.y[2] * s];
      const f = (t) => {
        const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
        return Math.hypot(...p) - skullAt(p);
      };
      let lo = FR.t[0], hi = FR.t[1];
      for (let k = 0; k < FR.iters; k++) {
        const m = (lo + hi) / 2;
        if (f(m) < 0) lo = m;
        else hi = m;
      }
      R[j * n + i] = (lo + hi) / 2;
    }
  }
  const row = (j, th) => {
    const x = ((((th / (2 * Math.PI)) % 1) + 1) % 1) * n, i = Math.floor(x) % n, k = (i + 1) % n, t = x - Math.floor(x);
    return R[j * n + i] + (R[j * n + k] - R[j * n + i]) * t;
  };
  const at = (th, z = 0) => {
    if (nz === 1) return [row(0, th), gap];
    const u = clamp((z - Z[0]) / (Z[nz - 1] - Z[0])) * (nz - 1), j = Math.min(nz - 2, Math.floor(u)), t = u - j;
    return [row(j, th) * (1 - t) + row(j + 1, th) * t, gap];
  };
  return { R, z: Z, gap, at };
}
/**
 * A band's positions (flat [x, y, z…] in its frame, made round its middle with its inner side at R0) bent to the skull: each
 * vertex's distance from the middle in its plane ρ → ρ − R0 + the skull's distance there (its angle, its row across) + the
 * gap there (bandFit). → a new array.
 */
export function conformBand(pos, R0, fit) {
  const out = new Float32Array(pos.length);
  for (let i = 0; i + 2 < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], rho = Math.hypot(x, y);
    if (rho < 1e-6) {
      out.set([x, y, pos[i + 2]], i);
      continue;
    }
    const th = Math.atan2(y, x), [R, G] = fit.at(th, pos[i + 2]), k = (rho - R0 + R + G) / rho;
    out[i] = x * k;
    out[i + 1] = y * k;
    out[i + 2] = pos[i + 2];
  }
  return out;
}
/** A tie's ring scaled across for a place's hair: its hair radius plus the press's clear over the model's own inner radius. */
export const tieScale = (t, Hr) => (t.R + RULES.press.clear) / Math.max(1e-4, Hr?.tie?.R0 ?? t.R);
