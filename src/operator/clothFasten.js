import * as THREE from 'three';
import { mat, matUnique } from '../render/materials.js';
import { FASTEN, fastenItems, pocketReach } from '../sim/clothFasten.js';
import { CLOTH_TEMPLATES } from '../sim/clothPattern.js';
import { HEM, hemNearness } from './clothFolds.js';
import { dqSkinMaterial, dqShadow } from './dqSkin.js';

/**
 * A garment's fastenings and pockets drawn on its drape (FEAT-409, WP-FASTEN; src/files/rules/fastenings.json; the
 * pattern's side sim/clothFasten.js; docs: docs/engine/people/clothes-and-kit.md#fastenings-and-pockets): a zip's teeth,
 * tape and slider, buttons with their holes and buttonholes, snaps and their sockets, a hood's cord ends, a belt's or a
 * strap's buckle (round 507; round 510 WP-FASTEN2: one closed rounded frame of round bar sized to its strap, a centre bar and
 * prong, the strap's tail through it under the far bar and a keeper, each point on the strap as drawn, in a lit metal of
 * the rules: buckleParts, buckleMaterial), a welt pocket's lips and a flap's button, each a small piece of geometry stood on the cloth where its pattern says (its panel, u, v),
 * turned with the cloth there, skinned as the cloth under it.
 *
 *   fastenRung(tier, dist, close)  'close' | 'mid' | null: what is drawn at dist m on a tier (fastenings.json rungs)
 *   locate(D, p, u, v, k)          a pattern place on a drape: { a, b, c (its triangle), w0, w1, w2, miss (m off it) }
 *   fastenHardware(D, g, rung)     → { anchors, n (vertices), lp, ln (their place and normal about their anchor), aid,
 *                                     col, idx, groups, parts } or null: what is drawn, in each piece's own frame
 *                                     (groups' materials: 0 the metal, 1 the rest, 2 a buckle's metal; parts: a buckle's
 *                                     frame, bar, prong, tail and keeper as [start, count] of idx)
 *   fastenMaterials(t)             the materials by group (with t, a template with a buckle: its buckle's metal third)
 *   buckleMaterial(t)              a buckle's metal by template (fastenings.json buckle.metal): the library's, lit, DQ-skinned
 *   placeHardware(H, D, P, N, pos, nrm)  its vertices put on the drape as it lies (P, N: its places and normals)
 *   fastenGeometry(H, D, skinIndex)  the skinned geometry in the drape's bind pose
 *   fastenFrame(rig, dist, tier)   each frame (operator/clothFigure.js ClothRig.update): each garment's pieces shown by
 *                                  the rung, on its baked mesh (skinned) or its live cloth (placed again each frame)
 *   fastenClear(rig)               taken off
 *   pocketPlaces(it)               a garment's pockets' openings on its drape (bind pose): where a hand goes in
 *
 * Detail by distance, no Graphics switch: every tooth, the buttons round with their thread holes and the buttonholes close
 * up; the zip's tape and slider, plain buttons, the welts mid way; nothing further (the cloth's own seam line). Their
 * shadows cast close and mid way (fastenings.json rungs.shadow).
 */
export const FASTEN_RULES = FASTEN;

/** What is drawn at dist m (his equivalent distance) on a tier: 'close', 'mid' or null (and null where close is false: not his near meshes). */
export function fastenRung(tier, dist = 0, close = true) {
  if (!close) return null;
  const R = FASTEN.rungs, s = R.tiers[tier] ?? 1;
  const d = Math.max(0, +dist || 0);
  return d <= R.close * s ? 'close' : d <= R.mid * s ? 'mid' : null;
}

/* ---------- where on the drape ---------- */
const TRIS = new WeakMap();
/** A drape's triangles by panel (its index as it is now). */
function trisOf(D) {
  let T = TRIS.get(D);
  if (T && T.idx === D.idx) return T.by;
  const by = new Map();
  for (let t = 0; t < D.idx.length; t += 3) {
    const p = D.panel[D.idx[t]];
    let L = by.get(p);
    if (!L) by.set(p, (L = []));
    L.push(t);
  }
  TRIS.set(D, { idx: D.idx, by });
  return by;
}
/**
 * A place of its pattern (panel p, u, v; k its ease: the drape's uv are u × k) on a drape: its triangle (a, b, c) and its
 * weights in it; where it is off the cloth (a tucked shirt's tail, cut at his waist), the nearest point of the nearest
 * triangle and miss, how far off (m). null where the panel has no triangles.
 */
export function locate(D, p, u, v, k = 1) {
  const L = trisOf(D).get(p);
  if (!L) return null;
  const U = D.uv, I = D.idx, x = u * k;
  let best = null, bd = Infinity;
  for (const t of L) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ax = U[a * 2], ay = U[a * 2 + 1], bx = U[b * 2], by = U[b * 2 + 1], cx = U[c * 2], cy = U[c * 2 + 1];
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(d) < 1e-14) continue;
    let w0 = ((by - cy) * (x - cx) + (cx - bx) * (v - cy)) / d;
    let w1 = ((cy - ay) * (x - cx) + (ax - cx) * (v - cy)) / d;
    let w2 = 1 - w0 - w1;
    if (w0 >= -1e-6 && w1 >= -1e-6 && w2 >= -1e-6) return { a, b, c, w0, w1, w2, miss: 0 };
    // (off it: its weights clamped, how far that point is)
    (w0 = Math.max(0, w0)), (w1 = Math.max(0, w1)), (w2 = Math.max(0, w2));
    const s = w0 + w1 + w2 || 1;
    (w0 /= s), (w1 /= s), (w2 /= s);
    const px = ax * w0 + bx * w1 + cx * w2, py = ay * w0 + by * w1 + cy * w2;
    const dd = Math.hypot(px - x, py - v);
    if (dd < bd) (bd = dd), (best = { a, b, c, w0, w1, w2, miss: dd });
  }
  return best;
}
/** (how far off the cloth a piece may be and still be drawn: on its edge, not under a tucked tail's cut) */
const MISS = 0.012;

/* ---------- the pieces ---------- */
const hex = (h) => {
  const s = /^#[0-9a-f]{6}$/i.test(String(h ?? '')) ? String(h).slice(1) : '808080';
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
};
const times = (c, k) => c.map((x) => Math.max(0, Math.min(1, x * k)));

/** A builder of pieces in their anchors' frames (x along the item's way, y out of the cloth, z across): three groups, metal (0), the rest (1) and a buckle's metal (2). */
function builder() {
  const G = [0, 1, 2].map(() => ({ lp: [], ln: [], aid: [], col: [], idx: [] }));
  const parts = [];
  const vert = (g, aid, x, y, z, nx, ny, nz, c) => {
    const B = G[g];
    B.lp.push(x, y, z);
    B.ln.push(nx, ny, nz);
    B.aid.push(aid);
    B.col.push(c[0], c[1], c[2]);
    return B.aid.length - 1;
  };
  const quad = (g, a, b, c, d) => G[g].idx.push(a, b, c, a, c, d);
  return {
    G,
    parts,
    vert,
    quad,
    /** A named part of group g begins (its triangles to the next end()): → end(). */
    mark(g, name) {
      const P = { name, g, i0: G[g].idx.length, i1: G[g].idx.length };
      parts.push(P);
      return () => (P.i1 = G[g].idx.length);
    },
    /** A box centred at (cx, cy, cz), its sizes along x, y, z. */
    box(g, aid, cx, cy, cz, sx, sy, sz, c) {
      const h = [sx / 2, sy / 2, sz / 2];
      // (its six faces, each its own four corners and normal; the one against the cloth left off)
      for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [2, 1], [2, -1]]) {
        const n = [0, 0, 0];
        n[ax] = sg;
        const u = ax === 0 ? 2 : 0, w = ax === 1 ? 2 : 1;
        const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
          const p = [0, 0, 0];
          p[ax] = sg * h[ax];
          p[u] = a * h[u];
          p[w] = b * h[w];
          return vert(g, aid, cx + p[0], cy + p[1], cz + p[2], n[0], n[1], n[2], c);
        });
        // (wound so its front faces out along n)
        const cr = (u + 1) % 3 === w ? 1 : -1;
        if (cr * sg > 0) quad(g, P[0], P[1], P[2], P[3]);
        else quad(g, P[0], P[3], P[2], P[1]);
      }
    },
    /** A disc standing out of the cloth (axis y), r, h high from y0, sides round; its top and its rim. */
    disc(g, aid, cx, y0, cz, r, h, sides, c, top = c) {
      const t0 = vert(g, aid, cx, y0 + h, cz, 0, 1, 0, top);
      const ring = [], rim = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
        ring.push(vert(g, aid, cx + x * r, y0 + h, cz + z * r, 0, 1, 0, top));
        rim.push([vert(g, aid, cx + x * r, y0 + h, cz + z * r, x, 0, z, c), vert(g, aid, cx + x * r, y0, cz + z * r, x, 0, z, c)]);
      }
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        G[g].idx.push(t0, ring[j], ring[i]);
        quad(g, rim[i][0], rim[j][0], rim[j][1], rim[i][1]);
      }
    },
    /**
     * (FEAT-495, WP-SCRIPTRUN5) A round cord along anchors (each its own ring): r its radius, its middle y out of the cloth,
     * sides round; its two ends closed.
     */
    tube(g, aids, r, y, sides, c) {
      const rings = aids.map((a) =>
        Array.from({ length: sides }, (_, i) => {
          const t = (i / sides) * Math.PI * 2, cy = Math.cos(t), cz = Math.sin(t);
          return vert(g, a, 0, y + r * cy, r * cz, 0, cy, cz, c);
        }),
      );
      for (let k = 1; k < rings.length; k++)
        for (let i = 0; i < sides; i++) {
          const j = (i + 1) % sides;
          quad(g, rings[k - 1][i], rings[k - 1][j], rings[k][j], rings[k][i]);
        }
      // (its ends: a fan round its middle, facing back and on along it)
      for (const [k, sx] of [[0, -1], [rings.length - 1, 1]]) {
        const m = vert(g, aids[k], 0, y, 0, sx, 0, 0, c);
        for (let i = 0; i < sides; i++) {
          const j = (i + 1) % sides;
          if (sx > 0) G[g].idx.push(m, rings[k][i], rings[k][j]);
          else G[g].idx.push(m, rings[k][j], rings[k][i]);
        }
      }
    },
    /** A ribbon along anchors (each its own), w wide, y out. */
    ribbon(g, aids, w, y, c) {
      let prev = null;
      for (const a of aids) {
        const p = [vert(g, a, 0, y, -w / 2, 0, 1, 0, c), vert(g, a, 0, y, w / 2, 0, 1, 0, c)];
        if (prev) quad(g, prev[0], prev[1], p[1], p[0]);
        prev = p;
      }
    },
  };
}

/**
 * A garment's pieces at a rung on its drape D ('close' or 'mid'): → { anchors: [{ a, b, c, w0, w1, w2, du, dv }], n, lp,
 * ln (Float32: each vertex's place and normal in its anchor's frame), aid (Uint32), col (Uint8 rgb), idx, groups: [[start,
 * count, material]] } or null where it has none on the cloth.
 */
export function fastenHardware(D, g, rung = 'close') {
  if (!D || !g || g.shell || !D.uv || !D.panel) return null;
  const T = CLOTH_TEMPLATES[g.t];
  const items = fastenItems(g, T);
  if (!items.length) return null;
  const close = rung === 'close';
  const k = 1 + (g.ease ?? 0);
  const anchors = [];
  const anchor = (p, u, v, du, dv) => {
    const L = locate(D, p, u, v, k);
    if (!L || L.miss > MISS) return -1;
    anchors.push({ ...L, du, dv });
    return anchors.length - 1;
  };
  const B = builder();
  const cloth = hex(g.col);
  const Z = FASTEN.zip, Bt = FASTEN.buttons, Sn = FASTEN.snaps, Dr = FASTEN.drawstring, Pk = FASTEN.pocket;
  const metal = hex(Z.metal), snapMetal = hex(Sn.metal), tape = times(cloth, Z.tapeDark), dark = times(cloth, 0.3);
  const btn = hex(Bt.col[g.t] ?? Bt.col.default);
  for (const it of items) {
    if (!close && !it.far) continue;
    if (it.k === 'tube') {
      // (FEAT-495, WP-SCRIPTRUN5: a halter's cord, its knot and its ends: round cords along their lines on the pattern, the
      // panel's own cloth not drawn (sim/clothDrape.js finish: tubes); its middle r over his skin under the cloth's offset)
      const aids = [];
      for (let i = 0; i < it.pts.length; i++) {
        const q = it.pts[Math.min(i + 1, it.pts.length - 1)], r = it.pts[Math.max(i - 1, 0)];
        const du = q[0] - r[0], dv = q[1] - r[1], l = Math.hypot(du, dv) || 1;
        // (a point on another panel than the line's own: there, its way the line's on the panel it reaches)
        const a = anchor(it.pts[i][2] ?? it.p, it.pts[i][0], it.pts[i][1], du / l, dv / l);
        if (a >= 0) aids.push(a);
      }
      const TB = FASTEN.tube;
      if (aids.length > 1) B.tube(1, aids, it.r, it.r + TB.over - (D.off ?? 0), close ? TB.sides.close : TB.sides.mid, it.col ? hex(it.col) : cloth);
      continue;
    }
    if (it.k === 'strip') {
      const aids = [];
      for (let i = 0; i < it.pts.length; i++) {
        const q = it.pts[Math.min(i + 1, it.pts.length - 1)], r = it.pts[Math.max(i - 1, 0)];
        const du = q[0] - r[0], dv = q[1] - r[1], l = Math.hypot(du, dv) || 1;
        const a = anchor(it.p, it.pts[i][0], it.pts[i][1], du / l, dv / l);
        if (a >= 0) aids.push(a);
        else if (aids.length > 1) (B.ribbon(1, aids.splice(0), it.w, Z.lift * 0.5, tape));
        else aids.length = 0;
      }
      if (aids.length > 1) B.ribbon(1, aids, it.w, Z.lift * 0.5, tape);
      continue;
    }
    const a = anchor(it.p, it.u, it.v, it.du, it.dv);
    if (a < 0) continue;
    switch (it.k) {
      case 'tooth':
        B.box(0, a, 0, Z.lift + Z.tooth[1] / 2, 0, Z.tooth[0], Z.tooth[1], Z.tooth[2], metal);
        break;
      case 'slider': {
        const [l, w, h] = Z.slider, [pl, pw, ph] = Z.pull;
        B.box(0, a, 0, Z.lift + h / 2, 0, l, h, w, metal);
        // (its pull hanging down from it: the item's way points up)
        if (close) B.box(0, a, -l / 2 - pl / 2 + 0.002, Z.lift + h + ph / 2, 0, pl, ph, pw, metal);
        break;
      }
      case 'button': {
        const sides = close ? Bt.sides.close : Bt.sides.mid;
        B.disc(1, a, 0, 0.0004, 0, Bt.size, Bt.thick, sides, times(btn, 0.8), btn);
        if (close)
          for (let i = 0; i < Bt.holes; i++) {
            const ang = (i / Bt.holes) * Math.PI * 2 + Math.PI / 4, r = Bt.size * 0.32;
            B.box(1, a, Math.cos(ang) * r, 0.0004 + Bt.thick + 0.00008, Math.sin(ang) * r, Bt.size * 0.2, 0.00016, Bt.size * 0.2, times(btn, 0.25));
          }
        break;
      }
      case 'hole':
        B.box(1, a, 0, 0.00025, 0, Bt.hole[0], 0.0005, Bt.hole[1], dark);
        break;
      case 'snap':
        B.disc(0, a, 0, 0.0004, 0, Sn.size, Sn.thick, close ? 14 : 8, snapMetal);
        if (close) B.disc(0, a, 0, 0.0004 + Sn.thick, 0, Sn.size * 0.42, Sn.thick * 0.35, 10, times(snapMetal, 0.85));
        break;
      case 'socket':
        B.disc(0, a, 0, 0.0003, 0, Sn.size * 0.8, 0.0012, 12, times(snapMetal, 0.7));
        break;
      case 'cord': {
        // (hanging from the face's opening down his front: its way down the panel)
        const col = hex(Dr.col), ag = hex(Dr.agletCol);
        B.box(1, a, Dr.len / 2, Dr.thick, 0, Dr.len, Dr.thick, Dr.thick, col);
        B.box(1, a, Dr.len + Dr.aglet / 2, Dr.thick, 0, Dr.aglet, Dr.thick * 1.3, Dr.thick * 1.3, ag);
        break;
      }
      case 'buckle':
        // (WP-FASTEN2 round 510: the frame, its bars, the prong and the strap's tail, each point on the strap where it is)
        buckleParts(B, it, g, close, D, k, anchors, a);
        break;
      case 'welt': {
        // (two lips across the slit, the slit dark between them)
        const lip = times(cloth, 0.8);
        B.box(1, a, 0, Pk.weltLip / 2, Pk.welt / 4 + 0.0006, it.w, Pk.weltLip, Pk.welt / 2 - 0.0012, lip);
        B.box(1, a, 0, Pk.weltLip / 2, -Pk.welt / 4 - 0.0006, it.w, Pk.weltLip, Pk.welt / 2 - 0.0012, lip);
        if (close) B.box(1, a, 0, 0.0003, 0, it.w * 0.98, 0.0006, 0.0018, times(cloth, 0.12));
        break;
      }
    }
  }
  const n = B.G.reduce((t, G) => t + G.aid.length, 0);
  if (!n) return null;
  const lp = new Float32Array(n * 3), ln = new Float32Array(n * 3), aid = new Uint32Array(n), col = new Uint8Array(n * 3);
  const idx = [], groups = [], start = [];
  let o = 0;
  B.G.forEach((G, gi) => {
    start[gi] = idx.length;
    lp.set(G.lp, o * 3);
    ln.set(G.ln, o * 3);
    aid.set(G.aid, o);
    for (let i = 0; i < G.col.length; i++) col[o * 3 + i] = Math.round(G.col[i] * 255);
    const s = idx.length;
    for (const x of G.idx) idx.push(x + o);
    if (G.idx.length) groups.push([s, G.idx.length, gi]);
    o += G.aid.length;
  });
  const parts = {};
  for (const P of B.parts) if (P.i1 > P.i0) parts[P.name] = [start[P.g] + P.i0, P.i1 - P.i0];
  return { anchors, n, lp, ln, aid, col, idx: Uint32Array.from(idx), groups, parts, items: items.length };
}

/* ---------- WP-FASTEN2 (round 510): the buckle ---------- */
const lin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
/** The drape's point at a locate's weights. */
const pointOf = (D, L) => [0, 1, 2].map((q) => D.pos[L.a * 3 + q] * L.w0 + D.pos[L.b * 3 + q] * L.w1 + D.pos[L.c * 3 + q] * L.w2);
/** How far out the cloth is drawn at a locate (m): its hem's lip there (operator/clothFolds.js, the cloth's vertex stage: aHem² × the lift; the quality's share taken whole). */
export function drawnLift(D, g, L) {
  const hem = (D.hemNear ??= hemNearness(D, HEM.reach));
  const lip = HEM.lift + ((g.thick ?? 1) / 1000) * HEM.liftK;
  return lip * (L.w0 * hem[L.a] ** 2 + L.w1 * hem[L.b] ** 2 + L.w2 * hem[L.c] ** 2);
}
/** A rounded rectangle's middle line (half sizes hx, hz, corners' radius rc): [[x, z]], closed, cs segments a corner, segs a straight side. */
function roundRect(hx, hz, rc, cs, segs) {
  const C = [[hx - rc, hz - rc], [-hx + rc, hz - rc], [-hx + rc, -hz + rc], [hx - rc, -hz + rc]];
  const out = [];
  for (let q = 0; q < 4; q++) {
    for (let i = 0; i <= cs; i++) {
      const t = ((q + i / cs) * Math.PI) / 2;
      out.push([C[q][0] + rc * Math.cos(t), C[q][1] + rc * Math.sin(t)]);
    }
    // (the straight side to the next corner's arc)
    const e = out[out.length - 1], n = C[(q + 1) % 4], t1 = ((q + 1) * Math.PI) / 2;
    const f = [n[0] + rc * Math.cos(t1), n[1] + rc * Math.sin(t1)];
    for (let j = 1; j < segs; j++) out.push([e[0] + ((f[0] - e[0]) * j) / segs, e[1] + ((f[1] - e[1]) * j) / segs]);
  }
  return out;
}
/**
 * A buckle on its band (fastenings.json buckle; the item: sim/clothFasten.js bandAt, w the band's width): in group 2 one
 * closed frame (a rounded rectangle of round bar, its inside the band's width + margin each side), a centre bar across its
 * middle and (close up) the prong to the far bar; in group 1 the strap's tail coming up through it under the far bar, to a
 * point past it, and a keeper across it. Each point of it its own anchor on the cloth (it follows the strap's curve; one
 * past the strap's edge from the nearest point on it), stood on the strap as drawn (drawnLift) + clear.
 */
function buckleParts(B, it, g, close, D, k, anchors, c0) {
  const Bk = FASTEN.buckle, rung = close ? 'close' : 'mid';
  const T = Bk.tail, r = Bk.bar / 2, tt = T.thick;
  // (the pattern's way across that lands on the frame's +z, b = t × n: by where a step across lies on the drape)
  const px = -it.dv, py = it.du;
  const F0 = frame(anchors[c0], D, D.pos, D.nrm, k, { p: [0, 0, 0], n: [0, 0, 0], t: [0, 0, 0], b: [0, 0, 0] });
  const L1 = locate(D, it.p, it.u + px * 0.01, it.v + py * 0.01, k);
  let sg = 1;
  if (L1) {
    const q = pointOf(D, L1);
    if ((q[0] - F0.p[0]) * F0.b[0] + (q[1] - F0.p[1]) * F0.b[1] + (q[2] - F0.p[2]) * F0.b[2] < 0) sg = -1;
  }
  const lift0 = drawnLift(D, g, anchors[c0]) + Bk.clear;
  /** A point (x along, z across, m from the buckle's middle) on the cloth: its anchor, what is left of the way from it, its lift. */
  const at = (x, z) => {
    const u = it.u + it.du * x + sg * px * z, v = it.v + it.dv * x + sg * py * z;
    const L = locate(D, it.p, u, v, k);
    if (!L || L.miss > MISS) return { a: c0, x, z, y: lift0 };
    anchors.push({ ...L, du: it.du, dv: it.dv });
    let rx = 0, rz = 0;
    if (L.miss > 0) {
      const U = D.uv;
      const cu = (U[L.a * 2] * L.w0 + U[L.b * 2] * L.w1 + U[L.c * 2] * L.w2) / k, cv = U[L.a * 2 + 1] * L.w0 + U[L.b * 2 + 1] * L.w1 + U[L.c * 2 + 1] * L.w2;
      const eu = u - cu, ev = v - cv;
      rx = eu * it.du + ev * it.dv;
      rz = sg * (eu * px + ev * py);
    }
    return { a: anchors.length - 1, x: rx, z: rz, y: drawnLift(D, g, L) + Bk.clear };
  };
  const metal = hex((Bk.metal[g.t] ?? Bk.metal.default).col);
  const sides = Bk.sides[rung];
  /** A round bar along pts ([x, z, h]: h its middle's height over the cloth), closed or open, radius rr. */
  const tube = (pts, closed, rr) => {
    const n = pts.length;
    const rings = pts.map(([x, z, h], j) => {
      const P = at(x, z);
      const q = pts[closed ? (j + 1) % n : Math.min(j + 1, n - 1)], o = pts[closed ? (j - 1 + n) % n : Math.max(j - 1, 0)];
      let tx = q[0] - o[0], tz = q[1] - o[1];
      const l = Math.hypot(tx, tz) || 1;
      (tx /= l), (tz /= l);
      const ring = [];
      for (let i = 0; i < sides; i++) {
        const th = (i / sides) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        const ex = c * tz, ey = s, ez = -c * tx;
        ring.push(B.vert(2, P.a, P.x + ex * rr, P.y + h + ey * rr, P.z + ez * rr, ex, ey, ez, metal));
      }
      return ring;
    });
    for (let j = 0; j < (closed ? n : n - 1); j++) {
      const R0 = rings[j], R1 = rings[(j + 1) % n];
      for (let i = 0; i < sides; i++) B.quad(2, R0[i], R0[(i + 1) % sides], R1[(i + 1) % sides], R1[i]);
    }
  };
  // the frame's size: its inside the band's width and margin each side, its length aspect × its outside width
  const w = it.w ?? 0.04;
  const hz = w / 2 + Bk.margin + r;
  const hx = Math.max(r * 3, (Bk.aspect * (w + 2 * Bk.margin + 4 * r)) / 2 - r);
  const rc = Math.min(Bk.corner, hx - r, hz - r);
  const h = tt + r;
  let end = B.mark(2, 'frame');
  tube(roundRect(hx, hz, rc, Bk.corners[rung], Bk.segs[rung]).map(([x, z]) => [x, z, h]), true, r);
  end();
  end = B.mark(2, 'bar');
  const sg2 = Bk.segs[rung];
  tube(Array.from({ length: sg2 + 1 }, (_, j) => [0, -hz + (2 * hz * j) / sg2, h]), false, r * 0.85);
  end();
  if (close) {
    end = B.mark(2, 'prong');
    const pr = Bk.prong / 2;
    tube([[-r * 0.5, 0, h], [hx * 0.5, 0, tt + pr], [hx, 0, h - r * 0.3]], false, pr);
    end();
  }
  // the strap's tail (its leather, as the strap is drawn: the vertex colour linear) from under the centre bar, under the far
  // bar, to a point past it; and its keeper across it
  const leather = hex(g.col).map((x) => lin(x));
  /** A sheet of the leather: rows [x, half width] (its middle z = 0), top t over the cloth, cols across, its four sides walled. */
  const sheet = (rows, t, cols, under = 0) => {
    const G = rows.map(([x, hw]) =>
      Array.from({ length: cols }, (_, j) => {
        const z = -hw + (2 * hw * j) / (cols - 1);
        return { x, z, P: at(x, z) };
      }),
    );
    const top = G.map((R) => R.map((p) => B.vert(1, p.P.a, p.P.x, p.P.y + t, p.P.z, 0, 1, 0, leather)));
    for (let i = 0; i + 1 < G.length; i++) for (let j = 0; j + 1 < cols; j++) B.quad(1, top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j]);
    // (its edges walled down to the cloth, each facing out)
    const loop = [...G.map((R) => R[0]), ...G[G.length - 1].slice(1), ...G.map((R) => R[cols - 1]).reverse().slice(1), ...G[0].slice(1, -1).reverse()];
    const cx = loop.reduce((t, p) => t + p.x, 0) / loop.length, cz = loop.reduce((t, p) => t + p.z, 0) / loop.length;
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i], q = loop[(i + 1) % loop.length];
      const ex = q.x - p.x, ez = q.z - p.z, l = Math.hypot(ex, ez);
      if (l < 1e-6) continue;
      let nx = ez / l, nz = -ex / l;
      if (nx * ((p.x + q.x) / 2 - cx) + nz * ((p.z + q.z) / 2 - cz) < 0) (nx = -nx), (nz = -nz);
      const v = (P, y) => B.vert(1, P.P.a, P.P.x, P.P.y + y, P.P.z, nx, 0, nz, leather);
      const a0 = v(p, under), b0 = v(q, under), b1 = v(q, t), a1 = v(p, t);
      // (wound so it faces along its normal: (b - a) × up has the normal's sign)
      if (-ez * nx + ex * nz > 0) B.quad(1, a0, b0, b1, a1);
      else B.quad(1, a0, a1, b1, b0);
    }
  };
  end = B.mark(1, 'tail');
  const hw = Math.max(0.004, w / 2 - T.inset), xe = hx + r + T.len, x0 = -r * 2;
  const step = close ? 0.01 : 0.02, rows = [];
  for (let x = x0; x < xe - T.tip - 1e-6; x += step) rows.push([x, hw]);
  rows.push([xe - T.tip, hw], [xe - T.tip / 2, hw * 0.55], [xe, 0.0008]);
  sheet(rows, tt, close ? 3 : 2);
  end();
  end = B.mark(1, 'keeper');
  const kx = hx + r + T.keeper[0];
  sheet([[kx - T.keeper[1] / 2, w / 2 + 0.0012], [kx + T.keeper[1] / 2, w / 2 + 0.0012]], tt * 2, close ? 5 : 3, -0.0006);
  end();
}

const _f = { p: [0, 0, 0], n: [0, 0, 0], t: [0, 0, 0], b: [0, 0, 0] };
/** An anchor's frame on the cloth as it lies (P, N its places and normals; D.uv its pattern): its place, normal, way along and across. */
function frame(A, D, P, N, k, F = _f) {
  const { a, b, c, w0, w1, w2 } = A;
  for (let q = 0; q < 3; q++) {
    F.p[q] = P[a * 3 + q] * w0 + P[b * 3 + q] * w1 + P[c * 3 + q] * w2;
    F.n[q] = N[a * 3 + q] * w0 + N[b * 3 + q] * w1 + N[c * 3 + q] * w2;
  }
  let l = Math.hypot(F.n[0], F.n[1], F.n[2]) || 1;
  for (let q = 0; q < 3; q++) F.n[q] /= l;
  // the way along: the pattern's (du, dv) through the triangle's map from its uv to its place
  const U = D.uv;
  const s1 = U[b * 2] - U[a * 2], t1 = U[b * 2 + 1] - U[a * 2 + 1], s2 = U[c * 2] - U[a * 2], t2 = U[c * 2 + 1] - U[a * 2 + 1];
  const det = s1 * t2 - s2 * t1 || 1e-12;
  const du = A.du * k, dv = A.dv;
  for (let q = 0; q < 3; q++) {
    const e1 = P[b * 3 + q] - P[a * 3 + q], e2 = P[c * 3 + q] - P[a * 3 + q];
    const dPu = (e1 * t2 - e2 * t1) / det, dPv = (e2 * s1 - e1 * s2) / det;
    F.t[q] = dPu * du + dPv * dv;
  }
  const tn = F.t[0] * F.n[0] + F.t[1] * F.n[1] + F.t[2] * F.n[2];
  for (let q = 0; q < 3; q++) F.t[q] -= F.n[q] * tn;
  l = Math.hypot(F.t[0], F.t[1], F.t[2]);
  if (l < 1e-9) {
    // (no way on a squashed triangle: any across the normal)
    const ax = Math.abs(F.n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    F.t[0] = ax[1] * F.n[2] - ax[2] * F.n[1];
    F.t[1] = ax[2] * F.n[0] - ax[0] * F.n[2];
    F.t[2] = ax[0] * F.n[1] - ax[1] * F.n[0];
    l = Math.hypot(F.t[0], F.t[1], F.t[2]) || 1;
  }
  for (let q = 0; q < 3; q++) F.t[q] /= l;
  // (across: t × n, so along, out and across are a right-handed frame and the pieces' faces stay wound outward)
  F.b[0] = F.t[1] * F.n[2] - F.t[2] * F.n[1];
  F.b[1] = F.t[2] * F.n[0] - F.t[0] * F.n[2];
  F.b[2] = F.t[0] * F.n[1] - F.t[1] * F.n[0];
  return F;
}
/** Its vertices put on the drape as it lies: pos, nrm (n × 3) from P, N (the drape's places and normals: bind or live). */
export function placeHardware(H, D, P, N, pos, nrm, k = 1) {
  const fr = H.anchors.map((A) => {
    const F = frame(A, D, P, N, k, { p: [0, 0, 0], n: [0, 0, 0], t: [0, 0, 0], b: [0, 0, 0] });
    return F;
  });
  const { lp, ln, aid } = H;
  for (let i = 0; i < H.n; i++) {
    const F = fr[aid[i]];
    const x = lp[i * 3], y = lp[i * 3 + 1], z = lp[i * 3 + 2], nx = ln[i * 3], ny = ln[i * 3 + 1], nz = ln[i * 3 + 2];
    for (let q = 0; q < 3; q++) {
      pos[i * 3 + q] = F.p[q] + F.t[q] * x + F.n[q] * y + F.b[q] * z;
      nrm[i * 3 + q] = F.t[q] * nx + F.n[q] * ny + F.b[q] * nz;
    }
  }
}
/** Its geometry (position, normal, color, its groups): placed on the drape's bind pose; skinned as the cloth under each piece where skinIndex (the drape geometry's, mapped to his bones) is given. */
export function fastenGeometry(H, D, skinIndex = null, k = 1) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(H.n * 3), nrm = new Float32Array(H.n * 3);
  placeHardware(H, D, D.pos, D.nrm, pos, nrm, k);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.BufferAttribute(H.col, 3, true));
  if (skinIndex) {
    // (each piece skinned as the cloth at its anchor: its triangle's bones by its weights, the four most)
    const SI = new Uint16Array(H.n * 4), SW = new Float32Array(H.n * 4);
    const per = H.anchors.map((A) => {
      const acc = new Map();
      for (const [v, w] of [[A.a, A.w0], [A.b, A.w1], [A.c, A.w2]])
        for (let q = 0; q < 4; q++) {
          const ww = D.sw[v * 4 + q] * w;
          if (ww > 0) acc.set(skinIndex[v * 4 + q], (acc.get(skinIndex[v * 4 + q]) ?? 0) + ww);
        }
      const top = [...acc].sort((x, y) => y[1] - x[1]).slice(0, 4);
      const s = top.reduce((t, [, w]) => t + w, 0) || 1;
      return top.map(([bi, w]) => [bi, w / s]);
    });
    for (let i = 0; i < H.n; i++) per[H.aid[i]].forEach(([bi, w], q) => ((SI[i * 4 + q] = bi), (SW[i * 4 + q] = w)));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
  }
  g.setIndex(new THREE.BufferAttribute(H.idx, 1));
  for (const [s, c, m] of H.groups) g.addGroup(s, c, m);
  g.computeBoundingSphere();
  return g;
}

/** The two materials: the metal (teeth, sliders, snaps) and the rest (tape, buttons, holes, lips, cords), coloured by vertex (the material library's, shared); with t (a template with a buckle), its buckle's metal third. */
let MATS = null;
const WITH = new Map();
export function fastenMaterials(t = null) {
  MATS ??= [mat('steel', { color: '#ffffff', vertexColors: true, rough: 0.32 }), mat('plastic', { color: '#ffffff', vertexColors: true, rough: 0.55 })];
  if (t == null) return MATS;
  let M = WITH.get(t);
  if (!M) WITH.set(t, (M = [...MATS, buckleMaterial(t)]));
  return M;
}
/**
 * A buckle's metal by template (fastenings.json buckle.metal, default otherwise; WP-FASTEN2 round 510: it had been the
 * zip's vertex-coloured steel, its sRGB colour read as linear and every bar a flat box face: flat pale bars): the material
 * library's kind in its colour, roughness and metalness (lit by the scene and its environment as the kit's other metal,
 * no vertex colour, no texture on so small a piece), skinned as the cloth is (operator/dqSkin.js). One per kind.
 */
const BUCKLE_MATS = new Map();
export function buckleMaterial(t) {
  const M = FASTEN.buckle.metal[t] ?? FASTEN.buckle.metal.default;
  const key = JSON.stringify(M);
  let m = BUCKLE_MATS.get(key);
  if (!m) {
    m = matUnique(M.kind, { color: M.col, rough: M.rough, metal: M.metalness, maps: false });
    dqSkinMaterial(m);
    m.name = 'clothFasten:buckle:' + M.kind;
    BUCKLE_MATS.set(key, m);
  }
  return m;
}
/** The materials a hardware's groups draw with. */
const matsFor = (H, t) => (H.groups.some((x) => x[2] === 2) ? fastenMaterials(t) : fastenMaterials());

/* ---------- on his garments, each frame ---------- */
function hideAll(F) {
  for (const R of Object.values(F.R)) {
    if (R?.skinned) R.skinned.visible = false;
    if (R?.live) R.live.visible = false;
  }
}
function fastenDrop(it) {
  const F = it.fasten;
  if (!F) return;
  for (const R of Object.values(F.R))
    for (const m of [R?.skinned, R?.live]) {
      if (!m) continue;
      m.parent?.remove(m);
      m.geometry.dispose();
    }
  it.fasten = null;
}
/** A rung's meshes of a garment: its skinned mesh over the baked drape (null where it has nothing at that rung). */
function rungMeshes(rig, it, F, rung) {
  const H = fastenHardware(it.D, it.g, rung);
  if (!H) return { H: null };
  const k = 1 + (it.g.ease ?? 0);
  const geo = fastenGeometry(H, it.D, it.mesh.geometry.attributes.skinIndex?.array ?? null, k);
  const m = new THREE.SkinnedMesh(geo, matsFor(H, it.g.t));
  m.frustumCulled = false;
  // (WP-FASTEN2: its shadow skinned as the cloth's is, operator/dqSkin.js)
  dqShadow(m);
  // (WP-FASTEN round 507: shadows close and mid way, fastenings.json rungs.shadow)
  m.castShadow = FASTEN.rungs.shadow?.includes(rung) ?? false;
  m.receiveShadow = true;
  m.name = 'clothFasten:' + it.g.t;
  m.userData.cloth = it.g.t;
  m.userData.fasten = rung;
  m.visible = false;
  it.mesh.parent?.add(m);
  m.bind(rig.fig.skel, it.mesh.bindMatrix);
  return { H, k, skinned: m, live: null, rung };
}
/** A rung's pieces on the live cloth (its mesh's places and normals, in its parent's space), placed again this frame. */
function liveOn(it, R) {
  const lm = it.liveMesh;
  if (!R.live) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(R.H.n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(R.H.n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(R.H.col, 3, true));
    g.setIndex(new THREE.BufferAttribute(R.H.idx, 1));
    for (const [s, c, m] of R.H.groups) g.addGroup(s, c, m);
    const m = new THREE.Mesh(g, matsFor(R.H, it.g.t));
    m.frustumCulled = false;
    m.castShadow = FASTEN.rungs.shadow?.includes(R.rung) ?? false;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.name = 'clothFastenLive:' + it.g.t;
    R.live = m;
  }
  if (R.live.parent !== lm.parent) lm.parent.add(R.live);
  const g = R.live.geometry;
  // (WP-CLOTHCOST: placed again only when the live cloth moved: its places' version, bumped by each step it is written)
  const ver = lm.geometry.attributes.position.version;
  R.live.matrix.copy(lm.matrix);
  R.live.matrixWorldNeedsUpdate = true;
  R.live.visible = true;
  if (R.placed === ver && R.placedOn === lm.geometry) return;
  R.placed = ver;
  R.placedOn = lm.geometry;
  placeHardware(R.H, it.D, lm.geometry.attributes.position.array, lm.geometry.attributes.normal.array, g.attributes.position.array, g.attributes.normal.array, R.k);
  g.attributes.position.needsUpdate = true;
  g.attributes.normal.needsUpdate = true;
}
/**
 * (WP-CLOTHCOST) Whether a garment has any fastening or pocket in its pattern (sim/clothFasten.js fastenItems): one without has
 * no fastening work a frame. Kept by garment, looked at again when its pattern, kind, fastening or pockets change (refasten).
 */
const HAS = new WeakMap();
export function hasFasten(g) {
  if (!g) return false;
  let h = HAS.get(g);
  if (!h || h.panels !== g.panels || h.t !== g.t || h.fasten !== g.fasten || h.pockets !== g.pockets || h.shell !== g.shell)
    HAS.set(g, (h = { panels: g.panels, t: g.t, fasten: g.fasten, pockets: g.pockets, shell: g.shell, on: !g.shell && fastenItems(g, CLOTH_TEMPLATES[g.t]).length > 0 }));
  return h.on;
}

/**
 * Each frame, after his cloth's mode is set: each garment's fastenings and pockets by the rung for his distance, over its
 * baked mesh (skinned, made once a rung and drape) or its live cloth (placed on it again each frame); none far off, nor
 * while it is not drawn, nor on his far meshes.
 */
export function fastenFrame(rig, dist, tier) {
  const fig = rig.fig;
  const rung = fastenRung(tier, dist, !!fig.detail && rig.on);
  for (const it of rig.items) {
    // (WP-CLOTHCOST: a garment without fastenings or pockets: nothing, nor anything to hide)
    if (!it.fasten && !hasFasten(it.g)) continue;
    const live = !!it.liveMesh?.visible;
    const baked = !!it.mesh.visible && !!it.mesh.parent;
    let F = it.fasten;
    if (!rung || (!live && !baked) || it.g.shell) {
      if (F) hideAll(F);
      continue;
    }
    if (!F || F.D !== it.D || F.g !== it.g || F.geo !== it.mesh.geometry) {
      fastenDrop(it);
      F = it.fasten = { D: it.D, g: it.g, geo: it.mesh.geometry, R: {} };
    }
    const R = (F.R[rung] ??= rungMeshes(rig, it, F, rung));
    for (const [k, o] of Object.entries(F.R)) if (k !== rung && o) (o.skinned && (o.skinned.visible = false), o.live && (o.live.visible = false));
    if (!R.H) continue;
    if (live) {
      R.skinned.visible = false;
      liveOn(it, R);
    } else {
      if (R.live) R.live.visible = false;
      if (R.skinned.parent !== it.mesh.parent) it.mesh.parent.add(R.skinned);
      R.skinned.visible = true;
    }
  }
}
/** His garments' fastenings taken off (the rig cleared). */
export function fastenClear(rig) {
  for (const it of rig.items) fastenDrop(it);
}

/**
 * A garment's pockets' openings on its drape (bind pose, his figure's space; FEAT-409 "the hand's reach in one"): [{ kind,
 * pos: [x, y, z], nrm (out of the cloth), across ([x, y, z]: along the opening), w, depth }]: where his hand goes in.
 */
export function pocketPlaces(it) {
  const D = it?.D, g = it?.g;
  if (!D?.uv || !g?.panels) return [];
  const k = 1 + (g.ease ?? 0);
  const out = [];
  for (const r of pocketReach(g, CLOTH_TEMPLATES[g.t])) {
    const L = locate(D, r.p, r.u, r.v, k);
    if (!L || L.miss > MISS) continue;
    const F = frame({ ...L, du: r.du, dv: r.dv }, D, D.pos, D.nrm, k, { p: [0, 0, 0], n: [0, 0, 0], t: [0, 0, 0], b: [0, 0, 0] });
    out.push({ kind: r.kind, pos: F.p.slice(), nrm: F.n.slice(), across: F.t.slice(), w: r.w, depth: r.depth });
  }
  return out;
}
