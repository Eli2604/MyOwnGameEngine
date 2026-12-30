/**
 * The maps of an island group's steps (FEAT-474, WP-GEOISLANDS): each step's picture drawn from above by one map camera
 * (a middle, metres a pixel, the frame's size), so the run's pictures join into a movie with or without a browser: the
 * place's bounds, the heights shaded, OSM's features, the made terrain's cover, the towns, the harbours, the routes, the
 * scene's places; a flight over it a window moving along the routes. Every picture carries the data's attribution
 * ("© OpenStreetMap contributors": ODbL). RGBA in a Uint8Array; text in a 5×7 bitmap font. Pure: no DOM, no node.
 *
 *   makeCanvas(W, H, colour)            → { W, H, px }
 *   viewOf(rect, W, H, margin)          the map camera that frames a rectangle: { cx, cz, mpp, W, H }
 *   drawGround(C, V, sample, o)         each pixel by sample(x, z) → { h, colour? } shaded from the sun
 *   drawLine, drawPoly, drawDisc, drawBox, drawText, drawCaption   on the canvas, in the region's metres (text in px)
 */

const hex = (s) => {
  const v = Number.parseInt(String(s).replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
export const rgb = (c) => (Array.isArray(c) ? c : hex(c));
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function makeCanvas(W, H, colour = '#1d4e6e') {
  const px = new Uint8Array(W * H * 4);
  const c = rgb(colour);
  for (let i = 0; i < W * H; i++) (px[i * 4] = c[0]), (px[i * 4 + 1] = c[1]), (px[i * 4 + 2] = c[2]), (px[i * 4 + 3] = 255);
  return { W, H, px };
}
/** The map camera framing a rectangle [x0, z0, x1, z1] (its longer way fills the frame less the margin share). */
export function viewOf(rect, W, H, margin = 0.06) {
  const w = Math.max(1, rect[2] - rect[0]), d = Math.max(1, rect[3] - rect[1]);
  const mpp = Math.max(w / (W * (1 - 2 * margin)), d / (H * (1 - 2 * margin)));
  return { cx: (rect[0] + rect[2]) / 2, cz: (rect[1] + rect[3]) / 2, mpp, W, H };
}
const toPx = (V, x, z) => [(x - V.cx) / V.mpp + V.W / 2, (z - V.cz) / V.mpp + V.H / 2];
const toXZ = (V, i, k) => [V.cx + (i + 0.5 - V.W / 2) * V.mpp, V.cz + (k + 0.5 - V.H / 2) * V.mpp];
function blend(C, i, k, c, a = 1) {
  if (i < 0 || k < 0 || i >= C.W || k >= C.H) return;
  const p = (Math.floor(k) * C.W + Math.floor(i)) * 4;
  C.px[p] = C.px[p] + (c[0] - C.px[p]) * a;
  C.px[p + 1] = C.px[p + 1] + (c[1] - C.px[p + 1]) * a;
  C.px[p + 2] = C.px[p + 2] + (c[2] - C.px[p + 2]) * a;
}

/**
 * The ground: each pixel's sample(x, z) → { h (m over the sea; NaN: nothing), colour ([r, g, b] or null: by height) },
 * shaded by its slope from the sun (o.sunAz, o.sunAlt), the sea by its depth (o.seaShallow, o.seaDeep), land by height
 * (o.landLow, o.landHigh up to o.top m) where no colour is given; o.grey: washed out (a base for features).
 */
export function drawGround(C, V, sample, o = {}) {
  const az = ((o.sunAz ?? 315) * Math.PI) / 180, alt = ((o.sunAlt ?? 40) * Math.PI) / 180;
  const L = [Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)];
  const sh = rgb(o.seaShallow ?? '#5fb0c8'), dp = rgb(o.seaDeep ?? '#1d4e6e'), lo = rgb(o.landLow ?? '#8fae5a'), hi = rgb(o.landHigh ?? '#e8e2d0');
  const top = o.top ?? 500;
  const row = new Float32Array(C.W + 1), prev = new Float32Array(C.W + 1);
  const cols = new Array(C.W);
  const e = V.mpp;
  for (let k = -1; k < C.H; k++) {
    for (let i = 0; i <= C.W; i++) {
      const [x, z] = toXZ(V, i, k);
      const s = sample(x, z);
      row[i] = s?.h ?? NaN;
      if (i < C.W) cols[i] = s?.colour ?? null;
    }
    if (k >= 0)
      for (let i = 0; i < C.W; i++) {
        const h = row[i];
        if (Number.isNaN(h)) continue;
        let c;
        if (h <= 0) c = mix(sh, dp, Math.min(1, -h / (o.seaFull ?? 40)));
        else {
          c = cols[i] ? rgb(cols[i]) : mix(lo, hi, Math.min(1, Math.sqrt(h / top)));
          const dx = ((Number.isNaN(row[i + 1]) ? h : row[i + 1]) - h) / e, dz = (h - (Number.isNaN(prev[i]) ? h : prev[i])) / e;
          const n = [-dx * (o.exaggerate ?? 1), 1, -dz * (o.exaggerate ?? 1)];
          const nl = Math.hypot(n[0], n[1], n[2]);
          const lit = Math.max(0.25, (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / nl);
          c = c.map((v) => v * (0.35 + 0.85 * lit));
        }
        if (o.grey) c = mix(c, [210, 210, 205], o.grey);
        blend(C, i, k, c);
      }
    prev.set(row);
  }
}

/** A thick line through points in metres (w px wide). */
export function drawLine(C, V, line, colour, w = 2, a = 1) {
  const c = rgb(colour);
  for (let j = 1; j < line.length; j++) {
    const [x0, y0] = toPx(V, line[j - 1][0], line[j - 1][1]), [x1, y1] = toPx(V, line[j][0], line[j][1]);
    if ((x0 < -w && x1 < -w) || (y0 < -w && y1 < -w) || (x0 > C.W + w && x1 > C.W + w) || (y0 > C.H + w && y1 > C.H + w)) continue;
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    const r = w / 2;
    for (let s = 0; s <= n; s++) {
      const x = x0 + ((x1 - x0) * s) / n, y = y0 + ((y1 - y0) * s) / n;
      for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) if (dx * dx + dy * dy <= r * r + 0.25) blend(C, x + dx, y + dy, c, a);
    }
  }
}
/** A filled polygon in metres. */
export function drawPoly(C, V, poly, colour, a = 1) {
  if (!poly || poly.length < 3) return;
  const c = rgb(colour);
  const P = poly.map(([x, z]) => toPx(V, x, z));
  let y0 = Infinity, y1 = -Infinity;
  for (const p of P) (y0 = Math.min(y0, p[1])), (y1 = Math.max(y1, p[1]));
  const xs = [];
  for (let y = Math.max(0, Math.ceil(y0)); y <= Math.min(C.H - 1, Math.floor(y1)); y++) {
    xs.length = 0;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y) xs.push(P[i][0] + ((y - P[i][1]) / (P[j][1] - P[i][1])) * (P[j][0] - P[i][0]));
    xs.sort((p, q) => p - q);
    for (let s = 0; s + 1 < xs.length; s += 2) for (let x = Math.max(0, Math.ceil(xs[s])); x <= Math.min(C.W - 1, Math.floor(xs[s + 1])); x++) blend(C, x, y, c, a);
  }
}
/** A disc (r px) at a point in metres. */
export function drawDisc(C, V, at, r, colour, a = 1) {
  const c = rgb(colour);
  const [x, y] = toPx(V, at[0], at[1]);
  for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) if (dx * dx + dy * dy <= r * r) blend(C, x + dx, y + dy, c, a);
}
/** A rectangle's outline [x0, z0, x1, z1] in metres. */
export function drawBox(C, V, rect, colour, w = 2, a = 1) {
  drawLine(C, V, [[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]], [rect[0], rect[1]]], colour, w, a);
}
/** An oriented box (a house's footprint): middle, width along its angle (deg about y), depth. */
export function drawOriented(C, V, cx, cz, w, d, angle, colour, a = 1) {
  const t = (-angle * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [cx + u * c - v * s, cz + u * s + v * c]);
  drawPoly(C, V, pts, colour, a);
}

/* ---------------- text: a 5×7 font (capitals, figures, a few signs) ---------------- */
const FONT = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 17, 10, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [31, 2, 4, 2, 1, 17, 14], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
  ' ': [0, 0, 0, 0, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], ':': [0, 12, 12, 0, 12, 12, 0], '-': [0, 0, 0, 31, 0, 0, 0], '–': [0, 0, 0, 31, 0, 0, 0], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8], '/': [0, 1, 2, 4, 8, 16, 0], '©': [14, 17, 23, 21, 23, 17, 14], ';': [0, 12, 12, 0, 12, 4, 8], "'": [4, 4, 8, 0, 0, 0, 0], '’': [4, 4, 8, 0, 0, 0, 0],
  '%': [24, 25, 2, 4, 8, 19, 3], '°': [12, 18, 12, 0, 0, 0, 0], '+': [0, 4, 4, 31, 4, 4, 0], '&': [12, 18, 20, 8, 21, 18, 13], '×': [0, 17, 10, 4, 10, 17, 0], '·': [0, 0, 0, 12, 12, 0, 0], '=': [0, 0, 31, 0, 31, 0, 0], '?': [14, 17, 1, 2, 4, 0, 4], '!': [4, 4, 4, 4, 4, 0, 4], '>': [8, 4, 2, 1, 2, 4, 8], '<': [2, 4, 8, 16, 8, 4, 2], '_': [0, 0, 0, 0, 0, 0, 31], '"': [10, 10, 0, 0, 0, 0, 0],
};
/** The text's width (px) at a scale. */
export const textWidth = (s, k = 2) => String(s).length * 6 * k;
/** Text at (x, y) px (its top left), capitals (accents dropped), scale k. */
export function drawText(C, x, y, s, colour = '#ffffff', k = 2, shadow = true) {
  const t = String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const c = rgb(colour);
  const put = (ox, oy, col) => {
    let cx = x + ox;
    for (const ch of t) {
      const g = FONT[ch] ?? FONT['?'];
      for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (g[r] & (16 >> b)) for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) blend(C, cx + b * k + dx, y + oy + r * k + dy, col);
      cx += 6 * k;
    }
  };
  if (shadow) put(k, k, [0, 0, 0]);
  put(0, 0, c);
}
/** The step's caption at the top and the attribution along the bottom (on a dark band). */
export function drawCaption(C, title, sub, attribution) {
  const band = (y0, y1) => {
    for (let y = y0; y < y1; y++) for (let x = 0; x < C.W; x++) blend(C, x, y, [12, 16, 20], 0.55);
  };
  band(0, 58);
  drawText(C, 16, 10, title, '#ffffff', 3);
  if (sub) drawText(C, 16, 38, sub, '#d8e4ea', 2, false);
  const lines = attribution ?? [];
  band(C.H - 12 - 12 * lines.length, C.H);
  lines.forEach((L, i) => drawText(C, 12, C.H - 6 - 12 * (lines.length - i), L, '#e8e8e8', 1, false));
}
/** A legend: [[colour, label], …] down the right side. */
export function drawLegend(C, items) {
  const x = C.W - 230;
  let y = 72;
  for (const [col, label] of items) {
    for (let dy = 0; dy < 12; dy++) for (let dx = 0; dx < 18; dx++) blend(C, x + dx, y + dy, rgb(col));
    drawText(C, x + 26, y + 1, label, '#ffffff', 1);
    y += 18;
  }
}
