/**
 * Garment fastenings and pockets as part of the cloth pattern (FEAT-409, WP-FASTEN; src/files/rules/fastenings.json;
 * docs/engine/people/clothes-and-kit.md#fastenings-and-pockets). Pure data, no three.js: what sim/clothPattern.js cuts a
 * template's panels by, and what operator/clothFasten.js draws on the drape.
 *
 * A garment's fields (saved in the look, sim/clothPattern.js encodeCloth): fasten (one of its template's fastens.kinds:
 * zip, buttons, snaps, drawstring), open (0 shut .. 1 open, from the top down) and pockets (patch, welt, flap or none, on
 * its template's pocket spots). A template's fastens: { kinds, line ('front': the bodice's front, 'fly': the trousers'
 * centre front, 'hood': the hood's face), count (buttons) }; its pockets: [spots] ({ host (a panel's name), u, v (the
 * opening's middle on it, m), w, h } or { part, at, y, w, h } placed directly), and pocketKind (what it has unless the
 * garment says).
 *
 *   FASTEN                         the rules (fastenings.json)
 *   openOf(T, kind, open)          open rounded (buttons by one, a zip by split.openStep), 0 where it has no closure
 *   fastenMade(made, T, state)     a template's made panels and seams cut for its fastening and pockets (names, labels)
 *   splitAtCentre(p, o)            a panel cut in two at u = 0, its closure edges (fz shut, fo open) up the middle
 *   splitEdgeByV(p, e, vs, lab)    an edge cut where its v crosses each of vs
 *   fastenItems(g, T)              what is drawn on the drape: [{ k, p (panel), u, v, du, dv, side, w, … }] (pattern m)
 *   pocketReach(g)                 each pocket's opening: [{ kind, p, u, v, w, depth, du, dv }] (where a hand goes in)
 *   libraryFasten(object, t, w, tags)  a library garment's own fastening as an outfit wears it (fastenings.json library)
 *   bandAt(g, T)                   a buckle's place on its band: { p, u, v, du, dv, w (the band's width across, m) } or null
 *
 * The closure's edges are labelled fz (sewn: the zip's or buttons' shut part) and fo (open, not sewn); a panel cut in two
 * is named its name + L (u > 0, his left) and + R, each marked half (sim/clothDrape.js placePanel: its row's width twice
 * its own from the middle, so it is placed as the whole was).
 */
import FASTEN_RULES from '../files/rules/fastenings.json' with { type: 'json' };

export const FASTEN = FASTEN_RULES;
export const FASTEN_KINDS = FASTEN_RULES.kinds;
export const POCKET_KINDS = FASTEN_RULES.pockets;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sm = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

/* ---------- the edges' quadratic curves (as sim/clothPattern.js: the control the chord's middle pushed out by b × 2 × its length, to its left) ---------- */
const ctrl = (a, c, b) => {
  const du = c[0] - a[0], dv = c[1] - a[1];
  return [(a[0] + c[0]) / 2 - dv * b * 2, (a[1] + c[1]) / 2 + du * b * 2];
};
const qAt = (a, m, c, t) => {
  const s = 1 - t;
  return [s * s * a[0] + 2 * s * t * m[0] + t * t * c[0], s * s * a[1] + 2 * s * t * m[1] + t * t * c[1]];
};
/** The control of the curve's piece from t1 to t2 (its blossom). */
const blossom = (a, m, c, t1, t2) => {
  const w0 = (1 - t1) * (1 - t2), w1 = (1 - t1) * t2 + t1 * (1 - t2), w2 = t1 * t2;
  return [w0 * a[0] + w1 * m[0] + w2 * c[0], w0 * a[1] + w1 * m[1] + w2 * c[1]];
};
/** An edge's bulge from its control (the part of it across the chord; exact where it is on the chord's bisector). */
export const bulgeOf = (a, m, c) => {
  const du = c[0] - a[0], dv = c[1] - a[1];
  const L2 = du * du + dv * dv;
  if (L2 < 1e-12) return 0;
  const mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2;
  return Math.round((((m[0] - mx) * -dv + (m[1] - my) * du) / (2 * L2)) * 1000) / 1000;
};
/** A panel's edges as curves: [{ a, m, c, lab }]. */
const edgesOf = (p) =>
  p.pts.map((q, i) => {
    const n = p.pts[(i + 1) % p.pts.length];
    const a = [q[0], q[1]], c = [n[0], n[1]];
    return { a, m: ctrl(a, c, q[2] ?? 0), c, lab: p.e[i] };
  });
/** Curves back to a panel's points and labels. */
const fromEdges = (E) => ({ pts: E.map((x) => [x.a[0], x.a[1], bulgeOf(x.a, x.m, x.c)]), e: E.map((x) => x.lab) });
/** The curve's piece [t1, t2]. */
const piece = (x, t1, t2, lab = x.lab) => ({ a: qAt(x.a, x.m, x.c, t1), m: blossom(x.a, x.m, x.c, t1, t2), c: qAt(x.a, x.m, x.c, t2), lab });
/** Where on the curve (t) a coordinate (k: 0 u, 1 v) is val (bisection on a monotonic run; null if it does not cross). */
function tWhere(x, k, val) {
  let lo = 0, hi = 1;
  const f = (t) => qAt(x.a, x.m, x.c, t)[k] - val;
  const f0 = f(0), f1 = f(1);
  if (f0 * f1 > 0) return null;
  if (f0 === 0) return 0;
  if (f1 === 0) return 1;
  for (let i = 0; i < 40; i++) {
    const t = (lo + hi) / 2;
    if (f(t) * f0 > 0) lo = t;
    else hi = t;
  }
  return (lo + hi) / 2;
}

/** A closure's open rounded for its kind (buttons: whole buttons undone, count of the template's; a zip: split.openStep). */
export function openOf(T, kind, open) {
  const o = clamp(Number.isFinite(+open) ? +open : 0, 0, 1);
  if (!kind || FASTEN.fixed.includes(kind)) return 0;
  if (kind === 'buttons' || kind === 'snaps') {
    const n = Math.max(1, T?.fastens?.count ?? 5);
    return Math.round(Math.round(o * n) / n * 1000) / 1000;
  }
  const s = FASTEN.split.openStep;
  return Math.round(Math.round(o / s) * s * 1000) / 1000;
}

/**
 * An edge of a panel cut where its v crosses each of vs (sorted either way), each piece labelled lab(vTop, vBottom, i)
 * (its piece's v at its upper and lower end): → the panel with its new points and labels (pins by label, as made()).
 */
export function splitEdgeByV(p, e, vs, lab) {
  const E = edgesOf(p);
  const x = E[e];
  const ts = vs.map((v) => tWhere(x, 1, v)).filter((t) => t != null && t > 1e-4 && t < 1 - 1e-4).sort((a, b) => a - b);
  const cuts = [0, ...ts, 1];
  const parts = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const q = piece(x, cuts[i], cuts[i + 1]);
    q.lab = lab(Math.min(q.a[1], q.c[1]), Math.max(q.a[1], q.c[1]), i);
    parts.push(q);
  }
  E.splice(e, 1, ...parts);
  return { ...p, ...fromEdges(E) };
}

/**
 * A panel cut in two down u = 0 (a front, a collar's front): → [left (u > 0), right] or null where it does not cross the
 * middle twice. o: { vs (the v where its closure's open part ends: from the top crossing down to vs open, under it shut;
 * null: all shut), gapTop, gapBot (m the open part's top and, where it is open to the bottom, its bottom are cut back from
 * the middle) }. Each half's closure up the middle: fz (shut) and fo (open); its other edges and their labels as they were.
 */
export function splitAtCentre(p, o = {}) {
  const E0 = edgesOf(p);
  const E = [];
  for (const x of E0) {
    const t = tWhere(x, 0, 0);
    const crosses = t != null && t > 1e-6 && t < 1 - 1e-6 && Math.sign(x.a[0]) !== Math.sign(x.c[0]) && x.a[0] !== 0 && x.c[0] !== 0;
    if (crosses) E.push(piece(x, 0, t), piece(x, t, 1));
    else E.push(x);
  }
  // the crossings: the points on u = 0 where the outline goes from one side to the other
  const side = (x) => Math.sign(qAt(x.a, x.m, x.c, 0.5)[0]);
  const n = E.length;
  const starts = [];
  for (let i = 0; i < n; i++) if (side(E[i]) !== side(E[(i + n - 1) % n]) && side(E[i]) !== 0) starts.push(i);
  if (starts.length !== 2) return null;
  const run = (i0) => {
    const R = [];
    for (let i = i0; R.length < n; i = (i + 1) % n) {
      if (R.length && starts.includes(i)) break;
      R.push({ ...E[i], a: E[i].a.slice(), c: E[i].c.slice(), m: E[i].m.slice() });
    }
    return R;
  };
  const A = run(starts[0]), B = run(starts[1]);
  const [L, R] = side(A[0]) > 0 ? [A, B] : [B, A];
  const half = (H, sg) => {
    // its run from one crossing to the other; closed up the middle from its end back to its start
    const P0 = H[0].a, P1 = H[H.length - 1].c;
    const top = P0[1] <= P1[1] ? 'start' : 'end';
    const vTop = Math.min(P0[1], P1[1]), vBot = Math.max(P0[1], P1[1]);
    const vs = o.vs == null ? vTop : clamp(o.vs, vTop, vBot);
    const openAll = vs >= vBot - 1e-6, shutAll = vs <= vTop + 1e-6;
    // (cut back where open: the top crossing by gapTop, the bottom by gapBot where it is open to it)
    const gT = shutAll ? 0 : sg * (o.gapTop ?? 0), gB = openAll ? sg * (o.gapBot ?? 0) : 0;
    const tp = top === 'start' ? H[0].a : H[H.length - 1].c, bt = top === 'start' ? H[H.length - 1].c : H[0].a;
    tp[0] += gT;
    bt[0] += gB;
    // the middle from the run's end to its start: through vs where it is partly open
    const from = P1, to = P0;
    const pts = [from];
    const mid = [0, vs];
    if (!openAll && !shutAll) pts.push(mid);
    pts.push(to);
    const C = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i].slice(), c = pts[i + 1].slice();
      const lo = Math.max(a[1], c[1]);
      const lab = shutAll ? 'fz' : openAll ? 'fo' : lo > vs + 1e-6 ? 'fz' : 'fo';
      C.push({ a, m: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], c, lab });
    }
    const all = [...H, ...C];
    // (each edge's start its previous edge's end: the moved crossings carried round)
    for (let i = 0; i < all.length; i++) all[i].a = all[(i + all.length - 1) % all.length].c.slice();
    return { ...p, ...fromEdges(all), half: 1 };
  };
  const l = half(L, 1), r = half(R, -1);
  const keepPin = (h) => (p.pin ?? []).filter((x) => typeof x === 'string' && h.e.includes(x));
  return [
    { ...l, n: p.n + 'L', pin: keepPin(l) },
    { ...r, n: p.n + 'R', pin: keepPin(r) },
  ];
}

/** The seams of a made pattern with some panels cut in two (by name: their halves), its closures' shut parts sewn. */
function seamsForHalves(seams, panels, cut) {
  const byName = new Map(panels.map((p) => [p.n, p]));
  const has = (n, l) => !!byName.get(n)?.e.includes(l);
  const out = [];
  for (const [a, ea, b, eb] of seams) {
    const ca = cut.has(a), cb = cut.has(b);
    if (!ca && !cb) {
      out.push([a, ea, b, eb]);
      continue;
    }
    const As = ca ? [a + 'L', a + 'R'] : [a], Bs = cb ? [b + 'L', b + 'R'] : [b];
    for (const x of As)
      for (const y of Bs) {
        if (!has(x, ea) || !has(y, eb)) continue;
        // (two halves sewn to each other: left to left, right to right)
        if (ca && cb && x.slice(-1) !== y.slice(-1)) continue;
        out.push([x, ea, y, eb]);
      }
  }
  for (const n of cut) if (has(n + 'L', 'fz') && has(n + 'R', 'fz')) out.push([n + 'L', 'fz', n + 'R', 'fz']);
  return out;
}

/** Where a closure's open part ends (v) for its kind and open, on a line from vTop to vBot; null: all shut. */
function openTo(T, kind, open, vTop, vBot) {
  const o = openOf(T, kind, open);
  if (o <= 0) return null;
  const S = FASTEN.split;
  if (kind === 'buttons' || kind === 'snaps') {
    const B = buttonVs(T, vTop, vBot);
    const k = Math.round(o * B.length);
    if (k <= 0) return null;
    if (k >= B.length) return vBot;
    return (B[k - 1] + B[k]) / 2;
  }
  let vs = vTop + o * (vBot - vTop);
  if (vs - vTop < S.minOpen) return null;
  if (vBot - vs < S.minClosed) vs = vBot;
  return vs;
}
/** The buttons' places down a closure from vTop to vBot (the template's count). */
export function buttonVs(T, vTop, vBot) {
  const n = Math.max(1, T?.fastens?.count ?? 5), B = FASTEN.buttons;
  const a = vTop + Math.min(B.first, (vBot - vTop) * 0.2), b = vBot - Math.min(B.last, (vBot - vTop) * 0.3);
  return Array.from({ length: n }, (_, i) => (n === 1 ? (a + b) / 2 : a + ((b - a) * i) / (n - 1)));
}

/**
 * A template's made pattern ({ panels, seams } by names, pins by labels) cut for a garment's fastening and pockets
 * (state: { fasten, open, pockets }); the made pattern itself where it asks for none.
 */
export function fastenMade(made, T, state = {}) {
  let { panels, seams } = made;
  const F = T?.fastens;
  const kind = F?.kinds?.includes(state.fasten) ? state.fasten : null;
  if (kind && F.line === 'front') {
    const cut = new Set();
    const front = panels.find((p) => p.n === 'front');
    if (front) {
      const vTop = Math.min(...edgesOf(front).filter((x) => tWhere(x, 0, 0) != null).map((x) => qAt(x.a, x.m, x.c, tWhere(x, 0, 0))[1]));
      const vBot = Math.max(...edgesOf(front).filter((x) => tWhere(x, 0, 0) != null).map((x) => qAt(x.a, x.m, x.c, tWhere(x, 0, 0))[1]));
      const vs = openTo(T, kind, state.open, vTop, vBot);
      const S = FASTEN.split;
      const openLen = vs == null ? 0 : vs - vTop;
      const gapTop = S.part.top * sm(openLen / S.part.reach);
      const halves = splitAtCentre(front, { vs, gapTop, gapBot: S.part.hem });
      if (halves) {
        panels = panels.flatMap((p) => (p === front ? halves : [p]));
        cut.add('front');
        // (its collar's front parted with it where the top is open)
        const cf = panels.find((p) => p.n === 'collarF');
        const ch = cf && splitAtCentre(cf, { vs: vs == null ? null : Infinity, gapTop, gapBot: gapTop });
        if (ch) {
          panels = panels.flatMap((p) => (p === cf ? ch : [p]));
          cut.add('collarF');
        }
      }
    }
    if (cut.size) seams = seamsForHalves(seams, panels, cut);
  } else if (kind && F.line === 'fly') {
    const L = FASTEN.fly.len;
    const vs = openTo(T, kind, state.open, 0, L);
    panels = panels.map((p) => {
      if (!/^front[LR]$/.test(p.n)) return p;
      const e = p.e.indexOf('cf');
      if (e < 0) return p;
      // (the centre front's top fly len: shut under vs, open over it; the crotch's curve under it as it was)
      const cuts = vs == null ? [L] : vs >= L ? [L] : [vs, L];
      return splitEdgeByV(p, e, cuts, (top, bot) => (top >= L - 1e-4 ? 'cf' : vs != null && bot <= vs + 1e-4 ? 'fo' : 'fz'));
    });
    if (panels.some((p) => p.n === 'frontL' && p.e.includes('fz')) && panels.some((p) => p.n === 'frontR' && p.e.includes('fz'))) seams = [...seams, ['frontL', 'fz', 'frontR', 'fz']];
  }
  const pk = POCKET_KINDS.includes(state.pockets) ? state.pockets : null;
  if (pk && T?.pockets?.length) {
    // (the template's own pocket panels, the cargo's pinned side panels, taken off for the pockets asked for)
    panels = panels.filter((p) => !/^pocket[LR]$/.test(p.n));
    if (pk !== 'none') panels = [...panels, ...pocketPanels(T.pockets, panels, pk)];
  }
  return { panels, seams };
}

/** A panel's width at row v (twice its reach from the middle where it is a half). */
function rowWidth(p, v) {
  let lo = Infinity, hi = -Infinity;
  for (const x of edgesOf(p))
    for (let i = 0; i < 12; i++) {
      const a = qAt(x.a, x.m, x.c, i / 12), b = qAt(x.a, x.m, x.c, (i + 1) / 12);
      if ((a[1] - v) * (b[1] - v) > 0) continue;
      const f = Math.abs(b[1] - a[1]) < 1e-9 ? 0 : (v - a[1]) / (b[1] - a[1]);
      const u = a[0] + (b[0] - a[0]) * f;
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
  if (!(hi > lo)) return 0;
  return p.half ? 2 * Math.max(Math.abs(lo), Math.abs(hi)) : hi - lo;
}
const SPAN = { torso: Math.PI, neck: Math.PI, head: Math.PI, armL: Math.PI * 2, armR: Math.PI * 2, legL: Math.PI, legR: Math.PI };
/** A spot's host panel: by name, or the half of a cut one on its side. */
function hostOf(panels, s) {
  return panels.find((p) => p.n === s.host) ?? panels.find((p) => p.n === s.host + (s.u >= 0 ? 'L' : 'R')) ?? null;
}
/**
 * The pockets' panels on their spots (kind patch or flap; a welt is no panel): a patch sewn on three sides, its top the
 * opening, lifted over the cloth under it; a flap over the opening, sewn along its top. Placed on the host as it is
 * placed (its angle round the part from the host's u by the host's width at that row and its span).
 */
function pocketPanels(spots, panels, kind) {
  const P = FASTEN.pocket;
  const out = [];
  spots.forEach((s, i) => {
    let part, at, y, k;
    if (s.host) {
      const h = hostOf(panels, s);
      if (!h) return;
      const span = h.span ?? SPAN[h.part] ?? Math.PI;
      const W = rowWidth(h, s.v + s.h / 2) || s.w * 4;
      k = span / W;
      part = h.part;
      at = h.at + s.u * k;
      y = h.y + s.v;
    } else {
      part = s.part;
      at = s.at;
      y = s.y;
      k = null;
    }
    const w = s.w, hh = Math.max(s.h, P.reach * 0.9);
    const spanOf = (ww) => (k ? Math.max(0.2, ww * k) : null);
    if (kind === 'patch' || kind === 'flap')
      out.push({ n: 'pk' + i, part, at, y, span: spanOf(w), pts: [[-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, hh, 0], [-w / 2, hh, 0]], e: ['opening', 'r', 'bottom', 'l'], pin: ['r', 'bottom', 'l'], live: 0, lift: P.lift });
    if (kind === 'flap') {
      const fw = w / 2 + 0.004;
      out.push({ n: 'pf' + i, part, at, y: y - P.flapGap, span: spanOf(fw * 2), pts: [[-fw, 0, 0], [fw, 0, 0], [fw, P.flapH, 0], [-fw, P.flapH, 0]], e: ['top', 'r', 'edge', 'l'], pin: ['top'], live: 0, lift: P.flapLift });
    }
  });
  return out;
}

/* ---------- what is drawn on the drape ---------- */
const edgeLen = (x) => {
  let l = 0, p = x.a;
  for (let i = 1; i <= 16; i++) {
    const q = qAt(x.a, x.m, x.c, i / 16);
    l += Math.hypot(q[0] - p[0], q[1] - p[1]);
    p = q;
  }
  return l;
};
/** Points along a curve every step m: [[u, v, du, dv]] (its way of going, unit). */
function along(x, step, from = 0) {
  const L = edgeLen(x), out = [];
  for (let s = from; s <= L + 1e-9; s += step) {
    const t = L > 0 ? s / L : 0;
    const p = qAt(x.a, x.m, x.c, t), q = qAt(x.a, x.m, x.c, Math.min(1, t + 0.01)), r = qAt(x.a, x.m, x.c, Math.max(0, t - 0.01));
    const du = q[0] - r[0], dv = q[1] - r[1], l = Math.hypot(du, dv) || 1;
    out.push([p[0], p[1], du / l, dv / l]);
  }
  return out;
}
/** Which way is in from a panel's edge (its outline's turn: +1 left of the edge's way, −1 right). */
function inward(p) {
  let a = 0;
  for (let i = 0; i < p.pts.length; i++) {
    const q = p.pts[i], r = p.pts[(i + 1) % p.pts.length];
    a += q[0] * r[1] - r[0] * q[1];
  }
  // (a positive area in (u, v) runs counter-clockwise taken as x, y: its inside on the left of each edge, (-dv, du))
  return a > 0 ? 1 : -1;
}
/** The point of a panel's closure (its fz and fo edges) at v, its edge's way (pointing up) and in. */
function closureAt(p, v) {
  const E = edgesOf(p);
  for (const x of E) {
    if (x.lab !== 'fz' && x.lab !== 'fo') continue;
    const t = tWhere(x, 1, v);
    if (t == null) continue;
    const q = qAt(x.a, x.m, x.c, t), r = qAt(x.a, x.m, x.c, Math.min(1, t + 0.01)), s = qAt(x.a, x.m, x.c, Math.max(0, t - 0.01));
    let du = r[0] - s[0], dv = r[1] - s[1];
    const l = Math.hypot(du, dv) || 1;
    (du /= l), (dv /= l);
    // (in: to the left of the edge's way as it runs round the outline, turned by the outline's sense)
    const sg = inward(p);
    const iu = -dv * sg, iv = du * sg;
    if (dv > 0) (du = -du), (dv = -dv);
    return { u: q[0], v: q[1], du, dv, iu, iv, open: x.lab === 'fo' };
  }
  return null;
}
/** A closure's v range on a panel (its fz and fo edges). */
function closureRange(p) {
  let lo = Infinity, hi = -Infinity;
  for (const x of edgesOf(p)) if (x.lab === 'fz' || x.lab === 'fo') (lo = Math.min(lo, x.a[1], x.c[1])), (hi = Math.max(hi, x.a[1], x.c[1]));
  return hi > lo ? [lo, hi] : null;
}

/**
 * What a garment's fastening and pockets draw on its drape, in its pattern's metres: [{ k (tooth, strip, slider, button,
 * hole, snap, socket, cord, welt), p (its panel's index), u, v, du, dv (its way on the pattern: a zip's along its
 * closure pointing up, a welt's across), iu, iv (in from the edge), side (a tooth's: ±1 across), pts (a strip's [[u, v]]),
 * w (a welt's, a strip's width), open (on an open part), far (also drawn mid way: not a tooth, a hole, a socket) }]. T: its
 * template.
 */
export function fastenItems(g, T) {
  const out = [];
  if (!g?.panels) return out;
  const kind = g.fasten && T?.fastens?.kinds?.includes(g.fasten) ? g.fasten : null;
  const idx = (n) => g.panels.findIndex((p) => p.n === n);
  // (FEAT-495, WP-SCRIPTRUN5: a panel drawn as round cords along its lines (a halter's cord, its knot and ends: its tube), each
  // line's points step m apart; whatever its fastening. A point may be on another panel (its third: that panel's name: the
  // knot's ends from the cord): its own panel's place, joined straight to the one before)
  g.panels.forEach((p, i) => {
    for (const L of p.tube ?? []) {
      const pts = [], at = (q) => (q[2] != null && idx(q[2]) >= 0 ? idx(q[2]) : i);
      for (let k = 0; k < L.pts.length; k++) {
        const [u1, v1] = L.pts[k], p1 = at(L.pts[k]);
        if (!k) {
          pts.push([u1, v1, p1]);
          continue;
        }
        const [u0, v0] = L.pts[k - 1], p0 = at(L.pts[k - 1]);
        const n = p0 !== p1 ? 1 : Math.max(1, Math.ceil(Math.hypot(u1 - u0, v1 - v0) / FASTEN.tube.step));
        for (let j = 1; j <= n; j++) pts.push([u0 + ((u1 - u0) * j) / n, v0 + ((v1 - v0) * j) / n, j === n ? p1 : p0]);
      }
      if (pts.length > 1) out.push({ k: 'tube', p: i, pts, r: L.r, far: 1 });
    }
  });
  if (kind === 'buckle') {
    // (WP-FASTEN round 507: a belt's or a strap's buckle on its band, nothing cut)
    const b = bandAt(g, T);
    if (b) out.push({ k: 'buckle', ...b, far: 1 });
  } else if (kind === 'drawstring') {
    // (the cord's two ends from the bottom of the hood's face)
    g.panels.forEach((p, i) => {
      const e = p.e.indexOf('face');
      if (e < 0) return;
      const E = edgesOf(p)[e];
      const q = E.a[1] > E.c[1] ? E.a : E.c;
      out.push({ k: 'cord', p: i, u: q[0], v: q[1] - 0.01, du: 0, dv: 1, far: 1 });
    });
  } else if (kind) {
    const Z = FASTEN.zip, B = FASTEN.buttons;
    // each closure: its two halves (name + L, + R), the shut part on the left's edge, the open part on each side's
    for (const p of g.panels) {
      if (!/L$/.test(p.n) || !closureRange(p)) continue;
      // (a collar's front: the zip's teeth carried up it, no slider of its own; no buttons on it)
      const collar = /^collar/.test(p.n);
      if (collar && kind !== 'zip') continue;
      const li = g.panels.indexOf(p), ri = idx(p.n.slice(0, -1) + 'R');
      const R = ri >= 0 ? g.panels[ri] : null;
      const [vTop, vBot] = closureRange(p);
      if (kind === 'zip') {
        const sides = [[li, p]];
        if (R && closureRange(R)) sides.push([ri, R]);
        let slider = null;
        for (const [pi, P] of sides) {
          const sideSg = pi === li ? 1 : -1;
          for (const x of edgesOf(P)) {
            if (x.lab !== 'fz' && x.lab !== 'fo') continue;
            // (shut: the teeth of both sides interleaved down the seam, drawn once with the left; open: each side its own)
            if (x.lab === 'fz' && pi !== li) continue;
            const pts = along(x, Z.pitch / (x.lab === 'fz' ? 2 : 1), Z.pitch * 0.25);
            const sg = inward(P);
            pts.forEach(([u, v, du, dv], j) => {
              // (in from the edge: where shut each side's teeth a little to its own side of the seam, where open on its edge)
              const iu = -dv * sg, iv = du * sg;
              const side = x.lab === 'fz' ? (j % 2 ? 1 : -1) : 1;
              const o = x.lab === 'fz' ? side * Z.tooth[2] * 0.3 : Z.tooth[2] * 0.5;
              if (dv > 0) (du = -du), (dv = -dv);
              out.push({ k: 'tooth', p: pi, u: u + iu * o, v: v + iv * o, du, dv, side: side * sideSg, open: x.lab === 'fo' ? 1 : 0 });
            });
            // the tape: a strip in from the edge (both sides' tapes on a shut part, in from its middle)
            const iu = (x.c[1] - x.a[1]) * -sg, iv = (x.c[0] - x.a[0]) * sg;
            const il = Math.hypot(iu, iv) || 1;
            const S = along(x, 0.02).map(([u, v]) => [u, v]);
            const off = Z.tape / 2;
            if (x.lab === 'fz') out.push({ k: 'strip', p: pi, pts: S, w: Z.tape * 2, far: 1 });
            else out.push({ k: 'strip', p: pi, pts: S.map(([u, v]) => [u + (iu / il) * off, v + (iv / il) * off]), w: Z.tape, far: 1 });
          }
        }
        // the slider: where the shut part meets the open (at the top where all shut; at the bottom where all open)
        const s = closureAt(p, vTop + 1e-4), Lr = R ? closureRange(R) : null;
        const fz = edgesOf(p).find((x) => x.lab === 'fz'), fo = edgesOf(p).find((x) => x.lab === 'fo');
        if (fz && fo) {
          const j = fz.a[1] < fz.c[1] ? fz.a : fz.c;
          slider = { k: 'slider', p: li, u: j[0], v: j[1], du: 0, dv: -1, far: 1 };
        } else if (fz && s) slider = { k: 'slider', p: li, u: s.u, v: vTop + Z.slider[0] / 2, du: 0, dv: -1, far: 1 };
        else if (R && Lr) {
          const q = closureAt(R, Lr[1] - 1e-4);
          if (q) slider = { k: 'slider', p: ri, u: q.u + q.iu * Z.tape * 0.5, v: Lr[1] - Z.slider[0] / 2, du: 0, dv: -1, far: 1, open: 1 };
        }
        if (slider && !collar) out.push(slider);
      } else {
        // buttons (or snaps): down the closure, each on the seam where shut, where open on the right half in from its edge
        // and its hole (socket) on the left's
        const vs = buttonVs(T, vTop, vBot);
        for (const v of vs) {
          const a = closureAt(p, v);
          if (!a) continue;
          if (!a.open) {
            out.push({ k: kind === 'snaps' ? 'snap' : 'button', p: li, u: a.u, v: a.v, du: a.du, dv: a.dv, far: 1 });
            continue;
          }
          const b = R ? closureAt(R, v) : null;
          if (b) out.push({ k: kind === 'snaps' ? 'snap' : 'button', p: ri, u: b.u + b.iu * B.inset, v: b.v + b.iv * B.inset, du: b.du, dv: b.dv, open: 1, far: 1 });
          out.push({ k: kind === 'snaps' ? 'socket' : 'hole', p: li, u: a.u + a.iu * B.inset, v: a.v + a.iv * B.inset, du: a.du, dv: a.dv, open: 1 });
        }
      }
    }
  }
  // the pockets: a welt's lips on its host, a flap's button
  for (const r of pocketReach(g, T)) {
    if (r.kind === 'welt') out.push({ k: 'welt', p: r.p, u: r.u, v: r.v, du: 1, dv: 0, w: r.w, far: 1 });
    if (r.kind === 'flap' && FASTEN.pocket.button) {
      const fi = idx('pf' + r.i);
      if (fi >= 0) out.push({ k: 'button', p: fi, u: 0, v: FASTEN.pocket.flapH - 0.014, du: 0, dv: -1, far: 1 });
    }
  }
  return out;
}

/**
 * Each pocket's opening (where a hand goes in): [{ kind, i (its spot), p (the panel it is on: its pocket's, or the
 * host's for a welt), u, v (the opening's middle), w, depth, du, dv (across it) }]. The cargo trousers' old pinned
 * panels are no pocket (none).
 */
export function pocketReach(g, T) {
  const out = [];
  const kind = POCKET_KINDS.includes(g?.pockets) ? g.pockets : null;
  if (!kind || kind === 'none' || !g.panels || !T?.pockets) return out;
  const P = FASTEN.pocket;
  T.pockets.forEach((s, i) => {
    const depth = Math.max(s.h, P.reach * 0.9);
    if (kind === 'welt') {
      if (!s.host) return;
      const h = hostOf(g.panels, s);
      if (!h) return;
      out.push({ kind, i, p: g.panels.indexOf(h), u: s.u, v: s.v, w: s.w, depth, du: 1, dv: 0 });
      return;
    }
    const pi = g.panels.findIndex((p) => p.n === 'pk' + i);
    if (pi >= 0) out.push({ kind, i, p: pi, u: 0, v: 0.004, w: s.w, depth, du: 1, dv: 0 });
  });
  return out;
}

/* ---------- WP-FASTEN round 507: a buckle on its band; the library's garments' own fastenings ---------- */
/** A panel's reach across at row v: [lo, hi] (u), or null where the row misses it. */
function rowSpan(p, v) {
  let lo = Infinity, hi = -Infinity;
  for (const x of edgesOf(p))
    for (let i = 0; i < 12; i++) {
      const a = qAt(x.a, x.m, x.c, i / 12), b = qAt(x.a, x.m, x.c, (i + 1) / 12);
      if ((a[1] - v) * (b[1] - v) > 0 || Math.abs(b[1] - a[1]) < 1e-9) continue;
      const u = a[0] + ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]);
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
  return hi > lo ? [lo, hi] : null;
}
/** Is the pattern point (u, v) on panel p (inside its outline, by its row's reach)? */
function onPanel(p, u, v) {
  const s = rowSpan(p, v);
  return !!s && u >= s[0] - 1e-9 && u <= s[1] + 1e-9;
}
/** How far from (u, v) along (x, y) the panel goes on (m, to 1 mm by halving; at most max). */
function reachTo(p, u, v, x, y, max = 0.5) {
  const st = 0.004;
  let a = 0;
  while (a < max && onPanel(p, u + x * (a + st), v + y * (a + st))) a += st;
  let lo = a, hi = a + st;
  for (let i = 0; i < 10; i++) {
    const m = (lo + hi) / 2;
    if (onPanel(p, u + x * m, v + y * m)) lo = m;
    else hi = m;
  }
  return lo;
}
/**
 * A buckle's place on its garment's band (its template's fastens: { line: 'band', panel (its name, 'band' if none), at: [u, v],
 * way: 'strap' (its way along the strap there: the row's middle a little above to a little below) or across the band (u) }):
 * → { p (the panel's index), u, v, du, dv, w } or null. w (WP-FASTEN2 round 510): the band's width across its way there
 * (pattern m, square to (du, dv)), and (u, v) moved to its middle across, so the buckle's frame is sized to the strap it is on
 * (fastenings.json buckle.margin), not a size of its own (the baldric's had been 40 % wider than the strap).
 */
export function bandAt(g, T) {
  const F = T?.fastens;
  if (F?.line !== 'band' || !g?.panels) return null;
  const pi = g.panels.findIndex((p) => p.n === (F.panel ?? 'band'));
  if (pi < 0) return null;
  const P = g.panels[pi];
  let [u, v] = F.at ?? [0, 0];
  let du = 1, dv = 0;
  if (F.way === 'strap') {
    const a = rowSpan(P, v - 0.02), b = rowSpan(P, v + 0.02), m = rowSpan(P, v);
    if (!a || !b || !m) (du = 0), (dv = 1);
    else {
      const x = (b[0] + b[1] - a[0] - a[1]) / 2, l = Math.hypot(x, 0.04);
      (du = x / l), (dv = 0.04 / l), (u = (m[0] + m[1]) / 2);
    }
  }
  // (its width across: the way square to (du, dv), each side to the panel's edge; the place moved to its middle)
  const px = -dv, py = du;
  const r1 = reachTo(P, u, v, px, py), r2 = reachTo(P, u, v, -px, -py);
  const o = (r1 - r2) / 2;
  if (o) (u += px * o), (v += py * o);
  return { p: pi, u, v, du, dv, w: r1 + r2 };
}
/**
 * The fastening a library garment has of its own (fastenings.json library: by its object, then its template), as an outfit
 * wears it (w: its wear's fields; tags: the outfit's entry's): { fasten } shut, or null where it has one of its own, is
 * tucked (skipTucked), or the outfit is not of the default's tags (a kind its template has not is dropped as the garment is cleaned).
 */
export function libraryFasten(object, t, w = {}, tags = []) {
  const L = FASTEN.library;
  if (!L || !object || !t || w.fasten != null) return null;
  if (L.skipTucked && w.tuck) return null;
  const d = L.objects?.[object]?.[t];
  if (!d?.fasten) return null;
  const want = d.tags ?? L.tags ?? [];
  if (want.length && !want.some((x) => (tags ?? []).includes(x))) return null;
  return { fasten: d.fasten };
}
