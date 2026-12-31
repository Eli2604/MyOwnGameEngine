/**
 * A test picture of a woman in a gown, drawn by code (FEAT-495, WP-GOWN2): no real person, a figure of the average
 * proportions (pictureSubject.json person.average) in a gown of a given style (sim/clothPattern.js gownStyle: its top,
 * silhouette, length, slit, train, bodice), on heels or sandals, her hair long and wavy, seen from the front, three
 * quarters or the side, on white or before a room (a background to cut out first: pictureSubject.js backgroundCut). Its
 * pose known as the Pose Landmarker would give it (its 33 landmarks), and what was drawn (truth) for the tests to read
 * back. Pure: no three.js, no canvas.
 *
 *   gownPicture(o) → { px: { data, w, h }, pose, truth }
 *   GOWN_VIEWS                        front | threeQuarter | side
 */
import RULES from '../files/rules/pictureSubject.json' with { type: 'json' };
import GARMENTS from '../files/rules/garments.json' with { type: 'json' };
import { gownStyle, gownProfile } from '../sim/clothPattern.js';
import { LM } from './pictureSubject.js';

export const GOWN_VIEWS = { front: 0, threeQuarter: Math.PI / 4, side: Math.PI / 2 };
const G = GARMENTS.gown;
const rgbOf = (h) => {
  const n = parseInt(String(h).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** The hem's height over the floor (m, her heels lifting it but for a gown to the floor). */
function hemH(st, heel) {
  const h = G.wrapTop - G.hemAt[st.length];
  return st.length === 'floor' ? 0.006 : h + heel;
}
/**
 * o: { view (GOWN_VIEWS), style (gownStyle's fields: top, silhouette, length, slit, train, bodice), shoes ('heels' |
 * 'sandals' | 'flat'), heel (m), hair ('longWavy' | 'long'), background (bool), size (px) }.
 */
export function gownPicture(o = {}, R = RULES) {
  const Mk = R.gownMock, A = R.person.average, J = A.joints, W = A.widths;
  const S = o.size ?? Mk.size;
  const view = GOWN_VIEWS[o.view] != null ? o.view : 'front';
  const yaw = GOWN_VIEWS[view], c = Math.cos(yaw), s = Math.sin(yaw);
  const st = gownStyle(o.style ?? Mk.style);
  const shoes = ['heels', 'sandals', 'flat'].includes(o.shoes) ? o.shoes : 'heels';
  const heel = shoes === 'flat' ? 0 : o.heel ?? (shoes === 'heels' ? Mk.heel : Mk.sandalHeel);
  const hair = o.hair === 'long' ? 'long' : 'longWavy';
  const Hs = A.stature + heel;
  const k = (S * (1 - 2 * Mk.margin)) / Hs, top = S * Mk.margin;
  const C = Object.fromEntries(Object.entries(Mk.colours).map(([n, h]) => [n, rgbOf(h)]));
  const data = new Uint8Array(S * S * 4).fill(255);
  // (her own x across, z forward, h up from the floor (her heels lifting all above the ankle): the picture's x, y)
  const lift = (h) => (h >= 0.035 ? h + heel : h);
  const X = (x, z = 0) => S / 2 + (x * c + z * s) * k, Y = (h) => top + (Hs - h) * k;
  const put = (x, y, col) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    const i = (y * S + x) * 4;
    (data[i] = col[0]), (data[i + 1] = col[1]), (data[i + 2] = col[2]), (data[i + 3] = 255);
  };
  const box = (P) => {
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
    return [Math.max(0, Math.floor(Math.min(...xs))), Math.max(0, Math.floor(Math.min(...ys))), Math.min(S - 1, Math.ceil(Math.max(...xs))), Math.min(S - 1, Math.ceil(Math.max(...ys)))];
  };
  /** A polygon of picture points. */
  const poly = (P, col, keep = null) => {
    const [x0, y0, x1, y1] = box(P);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        let inside = false;
        for (let i = 0, j = P.length - 1; i < P.length; j = i++)
          if (P[i][1] > y !== P[j][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) inside = !inside;
        if (inside && (!keep || keep(x, y))) put(x, y, col);
      }
  };
  /** A capsule between two picture points (r px). */
  const capsule = (p, q, r, col, keep = null) => {
    const [x0, y0, x1, y1] = box([[p[0] - r, p[1] - r], [q[0] + r, q[1] + r], [p[0] + r, p[1] + r], [q[0] - r, q[1] - r]]);
    const dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / L2));
        if (Math.hypot(x - p[0] - dx * t, y - p[1] - dy * t) <= r && (!keep || keep(x, y))) put(x, y, col);
      }
  };
  const ellipse = (cx, cy, rx, ry, col) => {
    const [x0, y0, x1, y1] = box([[cx - rx, cy - ry], [cx + rx, cy + ry]]);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) put(x, y, col);
  };
  // her joints in 3D (x across, z forward, h her own height before the heel lifts it)
  const Z = Mk.depthOf;
  const j3 = (n) => [J[n][0], Z[n.replace(/[LR]$/, '')] ?? 0, J[n][1]];
  const at = (n) => {
    const [x, z, h] = j3(n);
    let hh = lift(h);
    if (/^foot[LR]$/.test(n)) hh = h;
    return [X(x, z), Y(hh)];
  };
  // (a half width across and a half depth seen from the view, px)
  const wx = (hw, hd) => Math.hypot(hw * c, hd * s) * k;
  // a joint's projection, nearer or further: the side turned away drawn first
  const near = (side) => (side === 'L' ? -s : s) >= 0;

  /* the background: a room (a wall, a window, the floor), its colours none near white */
  if (o.background) {
    const wall = C.wall, wall2 = C.wall2, floor = C.floor;
    const fy = Y(0) - Mk.floorBand * k;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const t = y / S;
        const col = y > fy ? floor.map((v, i) => v - 12 * ((y - fy) / (S - fy))) : wall.map((v, i) => v + (wall2[i] - v) * t);
        put(x, y, col);
      }
    poly([[S * 0.06, S * 0.08], [S * 0.3, S * 0.08], [S * 0.3, S * 0.42], [S * 0.06, S * 0.42]], C.window);
  }

  /* her hair behind her: long, to below the shoulders, its edges in waves */
  const hairTo = Mk.hairTo, earH = lift(J.earL[1]);
  const wave = (h, side) => (hair === 'longWavy' ? Mk.hairAmp * Math.sin(((earH - h) / Mk.hairPeriod) * 2 * Math.PI + (side > 0 ? 0 : Math.PI / 2)) : 0);
  {
    const L = [], Rt = [];
    const hz = Mk.hairBack;
    for (let h = earH; h >= lift(hairTo) - 1e-9; h -= 0.01) {
      const fall = Math.min(1, (earH - h) / 0.12);
      const half = Mk.hairHalf + fall * Mk.hairFall;
      Rt.push([X(0, hz) - wx(half + wave(h, -1), Mk.hairDepth + wave(h, -1)), Y(h)]);
      L.push([X(0, hz) + wx(half + wave(h, 1), Mk.hairDepth + wave(h, 1)), Y(h)]);
    }
    poly([...L, ...Rt.reverse()], C.hair);
  }

  /* her legs (skin under the gown: they show below its hem and at its slit) and her feet */
  // (a leg through a slit, from three quarters or the side, stepped forward through it: fwd px)
  const legOf = (side, col, keep, fwd = 0) => {
    const f = (p) => [p[0] + fwd, p[1]];
    capsule(f(at('hip' + side)), f(at('knee' + side)), (W.thigh / 2) * k * 0.9, col, keep);
    capsule(f(at('knee' + side)), at('ankle' + side), (W.shin / 2) * k * 0.85, col, keep);
  };
  const footOf = (side) => {
    const a = at('ankle' + side), hl = at('heel' + side), t = at('foot' + side);
    const fw = 0.035 * k * (Math.abs(c) + 0.3);
    if (shoes === 'sandals') {
      poly([[a[0] - fw, a[1]], [a[0] + fw, a[1]], [t[0] + fw, t[1]], [t[0] - fw, t[1]], [hl[0], hl[1]]], C.skin);
      // (its straps: across the toes and round the ankle, a sole under it)
      capsule([t[0] - fw * 1.2, t[1] - 0.025 * k], [t[0] + fw * 1.2, t[1] - 0.025 * k], 0.006 * k, C.sandals);
      capsule([a[0] - fw, a[1] + 0.01 * k], [a[0] + fw, a[1] + 0.01 * k], 0.006 * k, C.sandals);
      capsule(hl, [hl[0], Y(0)], 0.006 * k, C.sandals);
    } else {
      poly([[a[0] - fw * 0.8, a[1] + 0.02 * k], [a[0] + fw * 0.8, a[1] + 0.02 * k], [t[0] + fw, t[1]], [t[0] - fw, Y(0)], [hl[0] - fw * 0.5, hl[1]]], C[shoes === 'heels' ? 'shoes' : 'shoes']);
      if (heel > 0) capsule(hl, [hl[0], Y(0) - 1], 0.008 * k, C.shoes);
    }
  };
  // (her legs seen only below the hem: the gown over them)
  const hemY = Y(hemH(st, heel));
  for (const side of ['L', 'R'].sort((a, b) => near(a) - near(b))) legOf(side, C.skin, (x, y) => y >= hemY - 1), footOf(side);

  /* the gown: its profile down from the armpits (half widths, front and depth), its top, its slit and its train */
  const P0 = gownProfile(st);
  const half = (v) => {
    const P = P0;
    for (let i = 1; i < P.length; i++) if (v <= P[i][0]) return P[i - 1][1] + ((P[i][1] - P[i - 1][1]) * (v - P[i - 1][0])) / (P[i][0] - P[i - 1][0]);
    return P[P.length - 1][1];
  };
  const vTop = P0[0][0], vHem = P0[P0.length - 1][0];
  const hOf = (v) => {
    const h = G.wrapTop - v;
    return st.length === 'floor' ? Math.max(0.006, h + (heel * (h - 0.006)) / G.wrapTop) : lift(h);
  };
  const ext = (v) => {
    const u = half(v);
    return Math.hypot(Mk.front * u * c, Mk.depth * u * s);
  };
  const outline = (v0, v1, sx = 0) => {
    const Lp = [], Rp = [];
    for (let v = v0; v <= v1 + 1e-9; v += 0.01) {
      const e = ext(Math.min(v, v1)) * k, y = Y(hOf(Math.min(v, v1)));
      Lp.push([X(0) + e, y]);
      Rp.push([X(0) - e, y]);
    }
    return [...Lp, ...Rp.reverse()];
  };
  // (a corset's own colour over its bodice, else the gown's all through)
  const body = st.bodice === 'corset' && Mk.corsetColour ? C.corset : C.gown;
  poly(outline(vTop, vHem), C.gown);
  if (body !== C.gown) poly(outline(vTop, G.hipsV), body);
  // (a train: behind her on the floor, out from her hem; from the front a wider hem spread on the floor)
  if (st.train > 0) {
    const hb = hOf(vHem), e = ext(vHem) * k;
    if (s > 0.2) poly([[X(0) - e * 0.6, Y(hb + 0.35)], [X(0) - e, Y(hb)], [X(0) - e - st.train * s * k, Y(0.004)], [X(0) - e - st.train * s * k * 0.7, Y(0.03)]], C.gown);
    else poly([[X(0) - e, Y(hb + 0.06)], [X(0) + e, Y(hb + 0.06)], [X(0) + e + Mk.trainFront * st.train * k, Y(0.004)], [X(0) - e - Mk.trainFront * st.train * k, Y(0.004)]], C.gown);
  }
  // (a slit: her leg on its side shows through it, from its top down)
  if (st.slit) {
    const hTop = lift(st.slit.height);
    legOf(st.slit.side, C.skin, (x, y) => y >= Y(hTop), s * Mk.slitStep * k);
  }
  // (straps: from the bodice's top up over the shoulders)
  const armpitH = hOf(vTop);
  if (st.top === 'straps')
    for (const sd of [1, -1]) capsule([X(sd * G.strap[0] * 1.15), Y(armpitH)], [X(sd * G.strap[0] * 1.15), Y(lift(J.shoulderL[1]) + 0.025)], 0.012 * k, body);

  /* her arms (skin, or the gown's sleeves), her neck and her head */
  for (const side of ['L', 'R'].sort((a, b) => near(a) - near(b))) {
    const sleeve = st.top === 'sleeves' ? body : C.skin;
    capsule(at('shoulder' + side), at('elbow' + side), (W.upperArm / 2) * k * 0.85, sleeve);
    capsule(at('elbow' + side), at('wrist' + side), (W.foreArm / 2) * k * 0.85, sleeve);
    capsule(at('wrist' + side), at('index' + side), 0.035 * k, C.skin);
  }
  // (her shoulders and chest over the bodice's top: skin, the bodice's top cut straight across at the armpits)
  if (st.top !== 'sleeves') {
    const sh = lift(J.shoulderL[1]);
    poly([[X(0) - wx(0.17, 0.1), Y(sh + 0.01)], [X(0) + wx(0.17, 0.1), Y(sh + 0.01)], [X(0) + wx(0.15, 0.11), Y(armpitH)], [X(0) - wx(0.15, 0.11), Y(armpitH)]], C.skin);
    if (st.top === 'straps') for (const sd of [1, -1]) capsule([X(sd * G.strap[0] * 1.15), Y(armpitH)], [X(sd * G.strap[0] * 1.15), Y(sh + 0.02)], 0.012 * k, body);
  } else {
    const sh = lift(J.shoulderL[1]);
    poly([[X(0) - wx(0.17, 0.1), Y(sh + 0.01)], [X(0) + wx(0.17, 0.1), Y(sh + 0.01)], [X(0) + wx(0.15, 0.11), Y(armpitH)], [X(0) - wx(0.15, 0.11), Y(armpitH)]], body);
  }
  const nw = wx(W.neck / 2, 0.055);
  poly([[X(0) - nw, Y(lift(1.6))], [X(0) + nw, Y(lift(1.6))], [X(0) + nw, Y(lift(1.44))], [X(0) - nw, Y(lift(1.44))]], C.skin);
  // (a halter: thin straps from the bodice's top up to her neck, round it behind: FEAT-495, WP-SCRIPTRUN2)
  if (st.top === 'halter') for (const sd of [1, -1]) capsule([X(sd * G.strap[0] * 1.15), Y(armpitH)], [X(0) + sd * (nw + 0.004 * k), Y(lift(1.57))], 0.006 * k, body);
  // (her head: from the side as deep as her face reaches forward, to her nose)
  const headH = lift(A.stature - 0.11), hx = X(0, (Z.head ?? 0) + s * 0.02), hr = Math.hypot((W.head / 2) * c, 0.1 * s);
  ellipse(hx, Y(headH), hr * k + 0.006 * k, 0.116 * k, C.hair);
  // (her face under the hair's line)
  const line = lift(1.7);
  for (let y = Math.ceil(Y(line)); y < Math.min(S, Y(headH - 0.12)); y++)
    for (let x = Math.floor(hx - W.head * k); x <= hx + W.head * k; x++) {
      const uu = (x - hx) / (hr * k), vv = (y - Y(headH)) / (0.11 * k);
      if (uu * uu + vv * vv <= 1) put(x, y, C.skin);
    }

  /* her pose: the 33 landmarks as the Pose Landmarker would place them */
  const lm = Array.from({ length: 33 }, () => [0.5, 0.5, 0]);
  for (const [n, i] of Object.entries(LM)) if (J[n]) {
    const [x, y] = at(n);
    lm[i] = [Math.round((x / S) * 1e6) / 1e6, Math.round((y / S) * 1e6) / 1e6, 1];
  }
  const truth = { view, style: st, shoes, heel, hair, background: !!o.background, colours: { ...Mk.colours }, height: Hs };
  return { px: { data, w: S, h: S }, pose: { lm, box: [0, 0, 1, 1], aspect: 1 }, truth };
}

