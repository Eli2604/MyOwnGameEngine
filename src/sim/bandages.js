/**
 * Bandages (FEAT-435, WP-BANDAGE; the user's request of 2026-12-30: "make bandages for fingers, head, body and also allow
 * this to be used for crowds, and through the editor"). Pure (no three.js): what a person wears (his looks' `bandages`),
 * what the crowd's rules give, what the simulation's treatment draws, the fit's and the mesh's arithmetic. Drawn by
 * operator/bandages.js; the numbers in src/files/rules/bandages.json (the crowd's in personLooks.json `bandages`).
 *
 * An entry (his looks.bandages: at most BANDAGES.max; kept compact for the saves):
 *   { kind,            one of BANDAGE_KINDS: plaster, finger, hand, wrist, forearm, upperArm, thigh, shin, torso, forehead,
 *                      eye, chin, pad, sling
 *     side,            'L' | 'R' (a sided kind; a finger's from its place)
 *     at,              a finger's place '<thumb|index|middle|ring|little><L|R><1..3>' (its segment); a limb's 0..1 along its
 *                      bone; the torso's height (m, bind pose); none: the kind's own (or from w)
 *     p, n,            a pad's place and its skin's normal (bind pose, m)
 *     w,               the wound under it (bind pose: the blood spreads from it; a limb's or the torso's place from it)
 *     width, turns,    m; how many turns (within the kind's ranges; none: its default)
 *     state,           clean | bloodied | dirty | wet (BANDAGE_STATES)
 *     blood,           0..1: how far the blood has spread (a bloodied one's)
 *     layer }          'skin' (none) | 'over' (wrapped over his clothes)
 *
 *   BANDAGES, BANDAGE_KINDS, BANDAGE_STATES, DIGITS          the rules; the kinds; the states; the fingers
 *   normalizeBandage(e) / normalizeBandages(list)           one entry made whole and valid (null: not one) / a list (null: none)
 *   withBandage(list, e) / withoutBandage(list, i)          one more (the oldest dropped past max) / one off ('all': none)
 *   bandageLabel(e)                                         a few words for it
 *   bandageSegs(e)                                          the anatomy's segments (sim/anatomy.js) it covers, side and all
 *   coversWound(list, r)                                    a bandage of the list over the wound r (sim/wounds.js anatomyRecord)
 *   simBandages(woundList, marks)                           the wounds the simulation bandaged (sim/physiology.js) as entries
 *   crowdBandages(seed, wounded, rules)                     a crowd person's (personLooks.json bandages: a preset or a share)
 *   hullRadii(pts, n, bear, fallback)                       a taut band's radius at each bearing round the points (2-D)
 *   fitBand(P, frame, o)                                    a band's radii ring by ring round his skin's points P
 *   bandArrays(frame, R, o)                                 the band's mesh: { pos, uv, idx, ring } (a tube with lips, its turns;
 *                                                           its faces out, WP-BANDAGE2)
 *   troughArrays(frame, R, o)                               a sling's cradle: a trough of cloth under the forearm, open on top
 *   ribbonArrays(Q, O, o)                                   a strap: a flat ribbon along a path, lying on the surface under it
 *   bloodTint(pos, w, o)                                    the blood's colour at each vertex (linear, over the cloth's colour)
 *   srgbLin(hex)                                            a #rrggbb as linear [r, g, b]
 */
import RULES from '../files/rules/bandages.json' with { type: 'json' };

export const BANDAGES = RULES;
export const BANDAGE_KINDS = Object.keys(RULES.kinds);
export const BANDAGE_STATES = Object.keys(RULES.states);
export const DIGITS = ['thumb', 'index', 'middle', 'ring', 'little'];
const FINGER_AT = /^(thumb|index|middle|ring|little)([LR])([123])$/;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const r4 = (x) => Math.round(x * 10000) / 10000;
const r3 = (x) => Math.round(x * 1000) / 1000;
const vec = (v) => (Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(+x)) ? v.map((x) => r4(+x)) : null);

/** One entry made whole and valid, or null (no such kind). Only what differs from the kind's own is kept. */
export function normalizeBandage(e) {
  if (typeof e === 'string') e = { kind: e };
  if (!e || typeof e !== 'object') return null;
  const K = RULES.kinds[e.kind];
  if (!K) return null;
  const o = { kind: e.kind };
  if (K.on === 'finger') {
    const m = FINGER_AT.exec(String(e.at ?? K.at));
    o.at = m ? m[0] : K.at;
    o.side = FINGER_AT.exec(o.at)[2];
  } else if (K.sided) o.side = e.side === 'L' ? 'L' : 'R';
  if (K.on === 'limb' && Number.isFinite(+e.at) && e.at !== null && e.at !== '') o.at = r3(clamp(+e.at, 0, 1));
  if (K.on === 'torso' && Number.isFinite(+e.at) && e.at !== null && e.at !== '') o.at = r3(clamp(+e.at, K.range[0], K.range[1]));
  if (K.on === 'pad') {
    const p = vec(e.p);
    if (p) o.p = p;
    const n = vec(e.n);
    if (n) o.n = n;
  }
  const w = vec(e.w);
  if (w) o.w = w;
  if (Number.isFinite(+e.width) && e.width !== null && e.width !== '') {
    const v = r4(clamp(+e.width, K.width[0], K.width[1]));
    if (v !== K.width[2]) o.width = v;
  }
  if (Number.isFinite(+e.turns) && e.turns !== null && e.turns !== '') {
    const v = Math.round(clamp(+e.turns, K.turns[0], K.turns[1]));
    if (v !== K.turns[2]) o.turns = v;
  }
  if (RULES.states[e.state] && e.state !== 'clean') o.state = e.state;
  if (o.state === 'bloodied' && Number.isFinite(+e.blood) && e.blood !== null && e.blood !== '') o.blood = r3(clamp(+e.blood, 0, 1));
  if (e.layer === 'over') o.layer = 'over';
  return o;
}

/** A list of entries made valid (strings: a kind at its own place), at most BANDAGES.max (the last kept); null: none. */
export function normalizeBandages(list) {
  if (list == null) return null;
  const L = (Array.isArray(list) ? list : typeof list === 'string' ? list.split(/[ ,]+/).filter(Boolean) : [list]).map(normalizeBandage).filter(Boolean);
  return L.length ? L.slice(-RULES.max) : null;
}
/** One more (normalized; the oldest dropped past max). */
export const withBandage = (list, e) => normalizeBandages([...(normalizeBandages(list) ?? []), e]);
/** One off by its index ('all' or none given: all). */
export function withoutBandage(list, i = 'all') {
  if (i === 'all' || i == null) return null;
  const L = normalizeBandages(list) ?? [];
  return normalizeBandages(L.filter((_, k) => k !== +i));
}

/** The width, turns, state and blood an entry is drawn with (its own, else the kind's and the state's). */
export function bandageLook(e) {
  const K = RULES.kinds[e.kind];
  const state = e.state ?? 'clean';
  const S = RULES.states[state] ?? RULES.states.clean;
  return { K, width: e.width ?? K.width[2], turns: e.turns ?? K.turns[2], state, blood: state === 'bloodied' ? e.blood ?? S.blood ?? 0.5 : 0, S };
}

/** A few words: the kind, its side or finger, its state. */
export function bandageLabel(e) {
  const K = RULES.kinds[e?.kind];
  if (!K) return '?';
  const where = K.on === 'finger' ? ` (${e.at})` : e.side ? ` (${e.side === 'L' ? 'left' : 'right'})` : '';
  return `${K.label}${where}${e.state && e.state !== 'clean' ? `, ${e.state}` : ''}`;
}

/** The anatomy's segments (sim/anatomy.js: 'foreArmL', 'chest', 'head') a bandage covers. */
export function bandageSegs(e) {
  const segs = RULES.covers[e?.kind] ?? [];
  const side = e?.side ?? (FINGER_AT.exec(e?.at ?? '')?.[2] ?? '');
  const sided = new Set(['hand', 'foreArm', 'upperArm', 'thigh', 'shin', 'foot']);
  return segs.map((s) => (sided.has(s) ? s + side : s));
}
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/**
 * A bandage of the list over the wound r (its seg, its place `at` as he stood: sim/wounds.js anatomyRecord): its kind's
 * segments; a pad (or any bandage given its wound) within padReach of the wound's place.
 */
export function coversWound(list, r) {
  if (!r) return false;
  for (const e of normalizeBandages(list) ?? []) {
    const near = (q) => q && Array.isArray(r.at) && d3(q, r.at) < RULES.padReach;
    if (near(e.p) || near(e.w)) return true;
    if (r.seg && bandageSegs(e).includes(r.seg)) return true;
  }
  return false;
}

/**
 * The wounds the simulation bandaged (sim/physiology.js: a medic's or his own treatment set r.ph.bandaged) as entries: the
 * kind its segment is drawn as (rules fromSeg), its side, over the wound (its hit mark's bind-pose place where one was made
 * at its time, sim/hitMarks.js; else where it went in), bloodied by how hard it bled, over his clothes. → a list or null.
 */
export function simBandages(woundList, marks = null) {
  const out = [];
  for (const r of woundList ?? []) {
    if (!r?.ph?.bandaged) continue;
    const base = String(r.seg ?? '').replace(/[LR]$/, '');
    const kind = RULES.fromSeg[base];
    if (!kind) continue;
    const side = /[LR]$/.exec(String(r.seg))?.[0] ?? 'R';
    // (its hit mark: the one made with it, at its time; the nearest of those)
    let w = null, best = Infinity;
    for (const m of marks ?? []) {
      if (m?.t !== r.t || !m.p) continue;
      const d = Array.isArray(r.at) ? d3(m.p, r.at) : 0;
      if (d < best) (best = d), (w = m.p);
    }
    w ??= Array.isArray(r.at) ? r.at : null;
    const S = RULES.sim;
    const bleed = clamp((r.bleed ?? r.ph.flesh ?? 0.3) / S.bleedFull, 0, 1);
    const e = { kind, side, state: S.state, blood: S.blood[0] + (S.blood[1] - S.blood[0]) * bleed, layer: S.layer };
    if (w) e.w = w;
    if (kind === 'pad' && w) e.p = w;
    const n = normalizeBandage(e);
    if (n) out.push(n);
  }
  return out.length ? out.slice(-RULES.max) : null;
}

/** mulberry32 (as sim/personLooks.js's), a stream of the crowd's bandages of its own. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hashOf = (s) => {
  let h = 2166136261;
  for (const ch of String(s ?? '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
};
const pickW = (R, table) => {
  const E = Object.entries(table ?? {}).filter(([, w]) => w > 0);
  let t = R() * E.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of E) if ((t -= w) <= 0) return k;
  return E.at(-1)?.[0] ?? null;
};
/**
 * A crowd person's bandages (personLooks.json `bandages`): wounded a preset's name ('everyday', 'battle', 'fieldHospital')
 * or a share (0..1: the rules' default preset's where and how much at that share); none: the rules' default preset. By his
 * seed, a stream of its own: whether he is one of the share, how many (count), each one's kind by where's weights (a sided
 * kind's side even, a finger's finger and segment by chance), its state by states' weights, a bloodied one's blood within
 * blood, worn over his clothes by over's chance. → a list or null.
 */
export function crowdBandages(seed, wounded = undefined, rules = null) {
  if (!rules) return null;
  // (a share alone: that share with shareFrom's where and how much; nothing given: the default preset)
  const num = typeof wounded === 'number' && Number.isFinite(wounded);
  const P = typeof wounded === 'string' ? rules.presets?.[wounded] : rules.presets?.[num ? (rules.shareFrom ?? rules.default) : rules.default];
  if (!P) return null;
  let share = P.share ?? 0;
  if (num) share = clamp(wounded, 0, 1);
  if (!(share > 0)) return null;
  const R = rng(hashOf(seed) * 2654435761 + 7919);
  if (!(R() < share)) return null;
  const [c0, c1] = P.count ?? [1, 1];
  const n = c0 + Math.floor(R() * (c1 - c0 + 1));
  const out = [];
  for (let i = 0; i < n; i++) {
    const kind = pickW(R, P.where);
    const K = RULES.kinds[kind];
    if (!K) continue;
    const side = R() < 0.5 ? 'L' : 'R';
    const e = { kind, side, state: pickW(R, P.states) ?? 'clean' };
    if (K.on === 'finger') e.at = `${DIGITS[1 + Math.floor(R() * 4)]}${side}${1 + Math.floor(R() * 2)}`;
    if (e.state === 'bloodied' && P.blood) e.blood = P.blood[0] + (P.blood[1] - P.blood[0]) * R();
    if (R() < (P.over ?? 0)) e.layer = 'over';
    out.push(e);
  }
  // (one of a kind at a place: the last given wins)
  const seen = new Map();
  for (const e of out) seen.set(`${e.kind}|${e.side}|${e.at ?? ''}`, e);
  return normalizeBandages([...seen.values()]);
}

/* ---------- the fit: a taut band round his skin ---------- */

/** The convex hull of 2-D points (flat [u, v, …]): its corners counter-clockwise as [[u, v], …] (Andrew's monotone chain). */
function hull2(pts) {
  const P = [];
  for (let i = 0; i < pts.length; i += 2) P.push([pts[i], pts[i + 1]]);
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (P.length < 3) return P;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of P) {
    while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop();
    lo.push(p);
  }
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    while (up.length >= 2 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop();
    up.push(p);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}
/**
 * A taut band's radius at each of `bear` bearings round 2-D points (flat [u, v, …] about its axis): the farthest point a
 * bearing's bin (so few points stay few), their hull, each bearing's ray to it. Fewer than three: fallback all round.
 */
export function hullRadii(pts, n = pts.length / 2, bear = 24, fallback = 0.05) {
  const out = new Float32Array(bear).fill(fallback);
  if (n < 3) return out;
  const far = new Float32Array(bear * 2), fr = new Float32Array(bear).fill(-1);
  for (let i = 0; i < n; i++) {
    const u = pts[i * 2], v = pts[i * 2 + 1], r = Math.hypot(u, v);
    let b = Math.floor(((Math.atan2(v, u) / (2 * Math.PI)) + 1) * bear) % bear;
    if (r > fr[b]) (fr[b] = r), (far[b * 2] = u), (far[b * 2 + 1] = v);
  }
  const kept = [];
  for (let b = 0; b < bear; b++) if (fr[b] > 0) kept.push(far[b * 2], far[b * 2 + 1]);
  const H = hull2(kept);
  if (H.length < 3) return out;
  for (let j = 0; j < bear; j++) {
    const th = (j / bear) * 2 * Math.PI, dx = Math.cos(th), dy = Math.sin(th);
    let best = 0;
    for (let k = 0; k < H.length; k++) {
      const a = H[k], b = H[(k + 1) % H.length];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = (a[0] * ey - a[1] * ex) / den, s = (a[0] * dy - a[1] * dx) / den;
      if (t > best && s >= -1e-6 && s <= 1 + 1e-6) best = t;
    }
    out[j] = best > 0 ? best : fallback;
  }
  return out;
}

/**
 * A band's radii round his skin: frame { c (its middle), ax (its axis), u, v (across: bearing 0 and a quarter turn) },
 * P his skin's points (flat xyz, bind pose; o.n of them), o { half (half its width), rings, bear, slab, cap, fallback, smooth,
 * extra: [{ P, n, add }] (his clothes' surface under an 'over' one: its half thickness added) }. Each ring at its place along
 * the axis takes the points within slab of it and within cap of the axis; its hull's radius at each bearing. Smoothed along
 * and round. → Float32Array(rings × bear).
 */
export function fitBand(P, frame, o = {}) {
  const rings = Math.max(2, o.rings ?? 4), bear = o.bear ?? 24, half = o.half ?? 0.03, cap = o.cap ?? 0.15, fb = o.fallback ?? 0.04;
  const slab = Math.max(o.slab ?? 0.01, half / (rings - 1));
  const { c, ax, u, v } = frame;
  const R = new Float32Array(rings * bear);
  const sets = [{ P, n: o.n ?? P.length / 3, add: 0 }, ...(o.extra ?? [])];
  const buf = [];
  for (let i = 0; i < rings; i++) {
    const s = -half + (2 * half * i) / (rings - 1);
    buf.length = 0;
    let addMax = 0;
    for (const S of sets) {
      const Q = S.P;
      for (let k = 0; k < S.n; k++) {
        const dx = Q[k * 3] - c[0], dy = Q[k * 3 + 1] - c[1], dz = Q[k * 3 + 2] - c[2];
        const a = dx * ax[0] + dy * ax[1] + dz * ax[2];
        if (Math.abs(a - s) > slab) continue;
        const pu = dx * u[0] + dy * u[1] + dz * u[2], pv = dx * v[0] + dy * v[1] + dz * v[2];
        if (pu * pu + pv * pv > cap * cap) continue;
        buf.push(pu, pv);
        if (S.add > addMax) addMax = S.add;
      }
    }
    const H = hullRadii(buf, buf.length / 2, bear, fb);
    for (let j = 0; j < bear; j++) R[i * bear + j] = H[j] + addMax;
  }
  // (smoothed: round each ring and along the band, so a stray vertex does not kink it)
  for (let pass = 0; pass < (o.smooth ?? 1); pass++) {
    const T = R.slice();
    for (let i = 0; i < rings; i++)
      for (let j = 0; j < bear; j++) {
        const a = T[i * bear + ((j + bear - 1) % bear)], b = T[i * bear + j], d = T[i * bear + ((j + 1) % bear)];
        const p = T[Math.max(0, i - 1) * bear + j], q = T[Math.min(rings - 1, i + 1) * bear + j];
        R[i * bear + j] = Math.max(b, (a + 2 * b + d) / 4 * 0.5 + (p + 2 * b + q) / 4 * 0.5);
      }
  }
  return R;
}

/**
 * The band's mesh: frame (fitBand's), R its radii (rings × bear, at its rings along [-half, half]), o { half, bear, thick,
 * turns, detail (true: the turns' edges, the ends' lips), ridge, lip, tile (the weave's repeat, m), sub (rings drawn between
 * two fitted, close up) }. The surface out at R + thick; close up each turn's edge where it laps over the one before (a
 * sawtooth along the spiral: ridge × thick) and a lip at each end down to his skin. → { pos, uv, idx, verts } (flat arrays;
 * the normals made by the caller).
 */
export function bandArrays(frame, R, o = {}) {
  const bear = o.bear ?? 24, rings = R.length / bear, half = o.half ?? 0.03, thick = o.thick ?? 0.002, turns = Math.max(1, o.turns ?? 1);
  const detail = !!o.detail, sub = detail ? Math.max(1, o.sub ?? 2) : 1, tile = o.tile ?? 0.01;
  const { c, ax, u, v } = frame;
  const rows = (rings - 1) * sub + 1;
  // (each row's place along and its radii: the fitted rings, sub rows between two)
  const rowS = [], rowR = [];
  for (let k = 0; k < rows; k++) {
    const f = k / sub, i = Math.min(rings - 2, Math.floor(f)), t = f - i;
    rowS.push(-half + (2 * half * k) / (rows - 1));
    const rr = new Float32Array(bear);
    for (let j = 0; j < bear; j++) rr[j] = R[i * bear + j] * (1 - t) + R[(i + 1) * bear + j] * t;
    rowR.push(rr);
  }
  // (the lips: a row at each end back down to his skin, close up)
  const lipIn = detail ? [{ s: rowS[0], r: rowR[0], k: 0 }] : [];
  const lipOut = detail ? [{ s: rowS[rows - 1], r: rowR[rows - 1], k: 0 }] : [];
  const all = [...lipIn.map((L) => ({ ...L, lip: true })), ...rowS.map((s, k) => ({ s, r: rowR[k], k: 1 })), ...lipOut.map((L) => ({ ...L, lip: true }))];
  const cols = bear + 1;
  const pos = new Float32Array(all.length * cols * 3), uv = new Float32Array(all.length * cols * 2);
  const ridge = detail ? (o.ridge ?? 0.6) : 0, lip = o.lip ?? 0.5;
  let circ = 0;
  for (let j = 0; j < bear; j++) circ += rowR[rows >> 1][j] * ((2 * Math.PI) / bear);
  for (let a = 0; a < all.length; a++) {
    const A = all[a];
    for (let j = 0; j <= bear; j++) {
      const jj = j % bear, th = (j / bear) * 2 * Math.PI;
      const cu = Math.cos(th), cv = Math.sin(th);
      let off = thick;
      if (A.lip) off = thick * (1 - lip);
      else if (ridge > 0) {
        // (the spiral: a turn's edge laps the one before; its layer a little higher just past the edge)
        const ph = ((A.s + half) / (2 * half)) * turns + j / bear;
        const fr = ph - Math.floor(ph);
        off = thick * (1 + ridge * (1 - fr) * (1 - fr));
      }
      const r = A.r[jj] + off;
      const x = c[0] + ax[0] * A.s + (u[0] * cu + v[0] * cv) * r;
      const y = c[1] + ax[1] * A.s + (u[1] * cu + v[1] * cv) * r;
      const z = c[2] + ax[2] * A.s + (u[2] * cu + v[2] * cv) * r;
      const q = (a * cols + j) * 3;
      pos[q] = x;
      pos[q + 1] = y;
      pos[q + 2] = z;
      uv[(a * cols + j) * 2] = ((j / bear) * circ) / tile;
      uv[(a * cols + j) * 2 + 1] = (A.s + half) / tile;
    }
  }
  const idx = [];
  for (let a = 0; a < all.length - 1; a++)
    for (let j = 0; j < bear; j++) {
      const p0 = a * cols + j, p1 = p0 + 1, q0 = p0 + cols, q1 = q0 + 1;
      // (WP-BANDAGE2: wound so its faces look out, away from the axis ((p1 − p0) round × (q0 − p0) along = +out): the
      // other way the library's one-sided cloth showed only the far half's inside, hidden behind the finger or head it wraps)
      idx.push(p0, p1, q0, p1, q1, q0);
    }
  return { pos, uv, idx, verts: all.length * cols, rows: all.length, cols };
}

/**
 * A sling's cradle (WP-BANDAGE2): a trough of cloth under the forearm, open on top. frame (fitBand's: ax along the forearm),
 * R its radii (rings × bear round it, his sleeve's or skin's hull), o { half, bear, down (the bearing, radians from u
 * towards v, the cradle's bottom faces), arc (radians of a turn it wraps, its middle at down), loose (× the hull), thick,
 * sag (m: the cloth hanging lower at the middle of its length and bottom), sub (rows between two rings), tile (the weave's
 * repeat, m) }. Its outer and inner faces (each with its own vertices, so its normals are its own: the inside is seen
 * from above) and the rims between them. → { pos, uv, idx, outer (the outer face's vertex count) }.
 */
export function troughArrays(frame, R, o = {}) {
  const bear = o.bear ?? 24, rings = R.length / bear, half = o.half ?? 0.1, thick = o.thick ?? 0.002, loose = o.loose ?? 1;
  const arc = Math.min(2 * Math.PI, o.arc ?? Math.PI * 1.2), down = o.down ?? Math.PI, sag = o.sag ?? 0, sub = Math.max(1, o.sub ?? 1), tile = o.tile ?? 0.01;
  const cols = Math.max(4, Math.round((arc / (2 * Math.PI)) * bear * 2));
  const rows = (rings - 1) * sub + 1;
  const { c, ax, u, v } = frame;
  // (each row's place along and its radius at a bearing: the fitted rings between, bearings between two read in between)
  const radAt = (k, th) => {
    const f = k / sub, i = Math.min(rings - 2, Math.max(0, Math.floor(f))), t = rings > 1 ? f - i : 0;
    let b = ((th / (2 * Math.PI)) % 1 + 1) % 1 * bear;
    const j0 = Math.floor(b) % bear, j1 = (j0 + 1) % bear, w = b - Math.floor(b);
    const ring = (q) => R[q * bear + j0] * (1 - w) + R[q * bear + j1] * w;
    return rings > 1 ? ring(i) * (1 - t) + ring(i + 1) * t : ring(0);
  };
  const n = rows * (cols + 1);
  const pos = new Float32Array(n * 2 * 3), uv = new Float32Array(n * 2 * 2);
  let circ = 0;
  for (let q = 0; q < cols; q++) circ += radAt(rows >> 1, down) * loose * (arc / cols);
  for (let face = 0; face < 2; face++)
    for (let k = 0; k < rows; k++) {
      const s = -half + (2 * half * k) / Math.max(1, rows - 1), along = (s + half) / (2 * half);
      for (let q = 0; q <= cols; q++) {
        const th = down - arc / 2 + (arc * q) / cols;
        const cu = Math.cos(th), cv = Math.sin(th);
        // (the cloth's sag: most at the middle of its length, at its bottom)
        const low = Math.max(0, Math.cos(th - down));
        const r = radAt(k, th) * loose + thick * (face ? 0 : 1) + sag * Math.sin(Math.PI * along) * low * low;
        const i = face * n + k * (cols + 1) + q;
        for (let d = 0; d < 3; d++) pos[i * 3 + d] = c[d] + ax[d] * s + (u[d] * cu + v[d] * cv) * r;
        uv[i * 2] = ((q / cols) * circ) / tile;
        uv[i * 2 + 1] = (s + half) / tile;
      }
    }
  const idx = [];
  for (let face = 0; face < 2; face++)
    for (let k = 0; k < rows - 1; k++)
      for (let q = 0; q < cols; q++) {
        const p0 = face * n + k * (cols + 1) + q, p1 = p0 + 1, q0 = p0 + cols + 1, q1 = q0 + 1;
        // (the outer face out (along, then round: (b − a) × (c − a) away from the axis), the inner one in: its winding turned)
        if (face) idx.push(p0, q0, p1, p1, q0, q1);
        else idx.push(p0, p1, q0, p1, q1, q0);
      }
  // (the rims: along each open edge and across each end, outer to inner, each facing away from the trough)
  const rim = (a0, a1, b0, b1) => idx.push(a0, b0, a1, a1, b0, b1);
  for (let k = 0; k < rows - 1; k++) {
    for (const q of [0, cols]) {
      const a = k * (cols + 1) + q, b = a + cols + 1;
      if (q === 0) rim(b, a, n + b, n + a);
      else rim(a, b, n + a, n + b);
    }
  }
  for (let q = 0; q < cols; q++) {
    for (const k of [0, rows - 1]) {
      const a = k * (cols + 1) + q, b = a + 1;
      if (k === 0) rim(a, b, n + a, n + b);
      else rim(b, a, n + b, n + a);
    }
  }
  return { pos, uv, idx, outer: n };
}

/**
 * A strap (WP-BANDAGE2: the sling's round his neck): a flat ribbon of cloth along a path Q (flat xyz, m points), lying on
 * the surface under it: O (flat xyz) the way out of that surface at each point. o { width, thick, tile }. Its outer and inner
 * faces each with their own vertices (their normals out and in, not cancelling), its edges between. → { pos, uv, idx }.
 */
export function ribbonArrays(Q, O, o = {}) {
  const m = Q.length / 3, w = o.width ?? 0.035, th = o.thick ?? 0.002, tile = o.tile ?? 0.01;
  const pos = new Float32Array(m * 4 * 3), uv = new Float32Array(m * 4 * 2);
  const P = (k) => [Q[k * 3], Q[k * 3 + 1], Q[k * 3 + 2]];
  const nr = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let len = 0, prevSide = null;
  for (let k = 0; k < m; k++) {
    const a = P(Math.max(0, k - 1)), b = P(Math.min(m - 1, k + 1));
    const T = nr([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    if (k) len += Math.hypot(...P(k).map((x, d) => x - P(k - 1)[d]));
    let side = cr(T, [O[k * 3], O[k * 3 + 1], O[k * 3 + 2]]);
    if (Math.hypot(...side) < 1e-6) side = prevSide ?? cr(T, Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    side = nr(side);
    // (kept turning one way along it: no twist where the way out flips)
    if (prevSide && side[0] * prevSide[0] + side[1] * prevSide[1] + side[2] * prevSide[2] < 0) side = side.map((x) => -x);
    prevSide = side;
    const out = nr(cr(side, T));
    const p = P(k);
    for (let f = 0; f < 2; f++)
      for (let s = 0; s < 2; s++) {
        const i = f * m * 2 + k * 2 + s, lift = f ? -th / 2 : th / 2, ww = (s - 0.5) * w;
        for (let d = 0; d < 3; d++) pos[i * 3 + d] = p[d] + side[d] * ww + out[d] * lift;
        uv[i * 2] = (s * w) / tile;
        uv[i * 2 + 1] = len / tile;
      }
  }
  const idx = [];
  for (let k = 0; k < m - 1; k++) {
    const a0 = k * 2, a1 = a0 + 1, b0 = a0 + 2, b1 = a0 + 3;
    idx.push(a0, a1, b0, a1, b1, b0);
    const c0 = m * 2 + a0, c1 = c0 + 1, d0 = c0 + 2, d1 = c0 + 3;
    idx.push(c0, d0, c1, c1, d0, d1);
    // (its edges: outer to inner along each side)
    idx.push(a0, b0, c0, c0, b0, d0, a1, c1, b1, b1, c1, d1);
  }
  return { pos, uv, idx };
}

/** A #rrggbb as linear [r, g, b]. */
export function srgbLin(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? ''));
  const v = m ? parseInt(m[1], 16) : 0xffffff;
  const f = (c) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [f((v >> 16) & 255), f((v >> 8) & 255), f(v & 255)];
}
/** A small hash of a place (0..1), for the stain's ragged edge. */
const hash3 = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/**
 * The blood's colour at each vertex (pos flat xyz, bind pose), as the vertex colour over the cloth's colour (linear: the
 * stain's colour over the cloth's, 1 where clean): w the wound under it, o { amount 0..1, base (the cloth's #rrggbb) }.
 * Fresh at the wound, dried darker towards its edge (rules blood: radius at 1, a ragged edge by noise). → Float32Array.
 */
export function bloodTint(pos, w, o = {}) {
  const B = RULES.blood, n = pos.length / 3, out = new Float32Array(n * 3).fill(1);
  const amt = clamp(o.amount ?? 0, 0, 1);
  if (!w || amt <= 0) return out;
  const base = srgbLin(o.base ?? RULES.colours.gauze), fresh = srgbLin(B.fresh), dry = srgbLin(B.dry);
  const rad = B.radius * Math.sqrt(amt);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const d = Math.hypot(x - w[0], y - w[1], z - w[2]);
    const edge = rad * (1 + B.noise * (hash3(Math.round(x * 300), Math.round(y * 300), Math.round(z * 300)) - 0.5));
    const t = 1 - d / edge;
    if (t <= 0) continue;
    const soak = clamp(t / B.edge, 0, 1);
    const dr = clamp((1 - t) / (1 - B.dryAt), 0, 1);
    for (let k = 0; k < 3; k++) {
      const col = fresh[k] * (1 - dr) + dry[k] * dr;
      const mix = base[k] * (1 - soak) + col * soak;
      out[i * 3 + k] = clamp(mix / Math.max(1e-4, base[k]), 0, 1);
    }
  }
  return out;
}
