/**
 * Photos into objects (the 📦 Objects module's Import › From a photo), nothing uploaded:
 *
 *   relief      one photo → a depth map → a heightfield, textured with the photo: a relief panel, or a
 *               closed slab with a back. The depth from a small model run in this browser (Depth
 *               Anything V2 Small, Apache-2.0, ONNX, by transformers.js, Apache-2.0: both fetched from
 *               their CDNs on first use, pinned, cached by the browser; the photo never leaves it); if
 *               the model cannot load (offline, no WebGPU / WASM), a luminance relief (bright = near).
 *   silhouette  the photo's subject cut from its background (its colour taken from the border, or a
 *               click on it; a tolerance), its outline traced (marching squares, simplified), then
 *               extruded to a depth or lathed round its upright axis (a vase, a bottle, a pot),
 *               textured from the photo (a lathe: each side shows the photo as seen from the front).
 *
 * The geometry is pure JS on pixel arrays ({ data: RGBA bytes, w, h }), so node tests it; reading an
 * image file into pixels (imagePixels) and the depth model need a browser.
 */
import * as THREE from 'three';
import { fromGeometry, defaultRegion } from './design.js';

/** The depth model and its runtime: exact versions (the CDN's file and the model's commit). */
export const DEPTH_MODEL = {
  lib: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2',
  model: 'onnx-community/depth-anything-v2-small',
  revision: '4472b7362082ad9968fee890ca0f1e5aca36b93d',
  licence: 'Apache-2.0 (Depth Anything V2 Small; transformers.js)',
};

/* ---------------- pixels ---------------- */

/** An image file (or an <img>, a canvas) as pixels, its longest side at most max px. In a browser. */
export async function imagePixels(src, max = 512) {
  let bmp = src;
  if (src instanceof Blob) bmp = await createImageBitmap(src);
  const w0 = bmp.width, h0 = bmp.height;
  const k = Math.min(1, max / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d');
  g.drawImage(bmp, 0, 0, w, h);
  return { data: g.getImageData(0, 0, w, h).data, w, h };
}

/** Pixels as an image file's bytes (the texture kept with the object): { name, mime, data }. In a browser. */
export async function pixelsToJpeg({ data, w, h }, name = 'photo.jpg', quality = 0.88) {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  const blob = c.convertToBlob ? await c.convertToBlob({ type: 'image/jpeg', quality }) : await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
  return { name, mime: 'image/jpeg', data: new Uint8Array(await blob.arrayBuffer()) };
}

/* ---------------- depth ---------------- */

/** A box blur of a w × h field, r px, in place (twice: near a gaussian). */
function blur(F, w, h, r) {
  if (r < 1) return F;
  const T = new Float32Array(F.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += F[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        T[y * w + x] = s / (2 * r + 1);
        s += F[y * w + Math.min(w - 1, x + r + 1)] - F[y * w + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += T[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        F[y * w + x] = s / (2 * r + 1);
        s += T[Math.min(h - 1, y + r + 1) * w + x] - T[Math.max(0, y - r) * w + x];
      }
    }
  }
  return F;
}

/** The fallback depth: luminance (bright = near), softened, 0..1. */
export function luminanceDepth({ data, w, h }, { soften = 1 } = {}) {
  const D = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) D[i] = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
  blur(D, w, h, Math.round(soften * Math.max(1, Math.min(w, h) / 160)));
  return normalize(D);
}

function normalize(D) {
  let lo = Infinity, hi = -Infinity;
  for (const v of D) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  const k = hi - lo > 1e-9 ? 1 / (hi - lo) : 0;
  for (let i = 0; i < D.length; i++) D[i] = (D[i] - lo) * k;
  return D;
}

let modelP = null;
/** The depth model (loaded once, on demand, from the pinned CDN; the browser caches it). */
export function loadDepthModel(onProgress = () => {}) {
  modelP ??= (async () => {
    const T = await import(/* @vite-ignore */ DEPTH_MODEL.lib);
    T.env.allowLocalModels = false;
    return T.pipeline('depth-estimation', DEPTH_MODEL.model, {
      revision: DEPTH_MODEL.revision,
      dtype: 'q8',
      progress_callback: (p) => p?.progress != null && onProgress(p.progress / 100, p.file ?? 'model'),
    });
  })();
  modelP.catch(() => (modelP = null));
  return modelP;
}

/**
 * A photo's depth (0 far .. 1 near), as big as its pixels: the model's, else (it could not load, or
 * useModel is false) the luminance relief. → { depth, w, h, source: 'model' | 'luminance', error? }.
 */
export async function estimateDepth(img, { useModel = true, onProgress = () => {} } = {}) {
  if (useModel && typeof window !== 'undefined') {
    try {
      const pipe = await loadDepthModel(onProgress);
      const T = await import(/* @vite-ignore */ DEPTH_MODEL.lib);
      const raw = new T.RawImage(new Uint8ClampedArray(img.data), img.w, img.h, 4);
      const out = await pipe(raw);
      const d = out.depth; // (a RawImage, one channel, its own size)
      const D = new Float32Array(img.w * img.h);
      for (let y = 0; y < img.h; y++)
        for (let x = 0; x < img.w; x++) {
          const sx = Math.min(d.width - 1, Math.floor((x / img.w) * d.width)), sy = Math.min(d.height - 1, Math.floor((y / img.h) * d.height));
          D[y * img.w + x] = d.data[(sy * d.width + sx) * (d.channels ?? 1)];
        }
      return { depth: normalize(D), w: img.w, h: img.h, source: 'model' };
    } catch (e) {
      return { depth: luminanceDepth(img), w: img.w, h: img.h, source: 'luminance', error: String(e?.message ?? e) };
    }
  }
  return { depth: luminanceDepth(img), w: img.w, h: img.h, source: 'luminance' };
}

/**
 * A depth map as a heightfield mesh, textured with the photo (uv over it): width (m) across, its height
 * by the photo's aspect, standing up (x across, y up), relief (m) out of it toward +z at the nearest.
 * slab: closed, with a flat back `back` (m) behind its lowest and walls round it. grid: the most
 * vertices along its longer side.
 */
export function reliefMesh(depth, w, h, { width = 1, relief = 0.15, slab = false, back = 0.02, grid = 160 } = {}) {
  const k = Math.min(1, grid / Math.max(w, h));
  const gw = Math.max(2, Math.round(w * k)), gh = Math.max(2, Math.round(h * k));
  const H = (width * h) / w;
  const P = [], U = [], I = [];
  const at = (x, y) => depth[Math.min(h - 1, Math.round((y / (gh - 1)) * (h - 1))) * w + Math.min(w - 1, Math.round((x / (gw - 1)) * (w - 1)))];
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      P.push((x / (gw - 1) - 0.5) * width, (1 - y / (gh - 1)) * H, at(x, y) * relief);
      U.push(x / (gw - 1), 1 - y / (gh - 1));
    }
  const v = (x, y) => y * gw + x;
  for (let y = 0; y < gh - 1; y++)
    for (let x = 0; x < gw - 1; x++) I.push(v(x, y), v(x, y + 1), v(x + 1, y), v(x + 1, y), v(x, y + 1), v(x + 1, y + 1));
  const reg = new Array(I.length / 3).fill(0);
  const regions = [{ ...defaultRegion(0), name: 'Relief', material: 'stone' }];
  if (slab) {
    // the back (a copy of the rim, pushed back) and the walls between: closed
    const z = -back;
    const rim = [];
    for (let x = 0; x < gw; x++) rim.push(v(x, 0));
    for (let y = 1; y < gh; y++) rim.push(v(gw - 1, y));
    for (let x = gw - 2; x >= 0; x--) rim.push(v(x, gh - 1));
    for (let y = gh - 2; y > 0; y--) rim.push(v(0, y));
    const b0 = P.length / 3;
    for (const r of rim) {
      P.push(P[r * 3], P[r * 3 + 1], z);
      U.push(U[r * 2], U[r * 2 + 1]);
    }
    const n = rim.length;
    for (let i = 0; i < n; i++) {
      const a = rim[i], b = rim[(i + 1) % n], c = b0 + i, d = b0 + ((i + 1) % n);
      I.push(a, b, c, b, d, c);
      reg.push(1, 1);
    }
    // the back face: a fan from its middle
    const mid = P.length / 3;
    P.push(0, H / 2, z);
    U.push(0.5, 0.5);
    for (let i = 0; i < n; i++) {
      I.push(mid, b0 + i, b0 + ((i + 1) % n));
      reg.push(1);
    }
    regions.push({ ...defaultRegion(1), name: 'Back', material: 'stone' });
  }
  return { pos: Float32Array.from(P), idx: Uint32Array.from(I), reg: Uint8Array.from(reg), regions, col: null, uv: Float32Array.from(U), texture: null };
}

/* ---------------- silhouettes ---------------- */

/** The background's colour: the mean of the image's border. */
export function borderColor({ data, w, h }) {
  const s = [0, 0, 0];
  let n = 0;
  const add = (x, y) => {
    const o = (y * w + x) * 4;
    s[0] += data[o];
    s[1] += data[o + 1];
    s[2] += data[o + 2];
    n++;
  };
  for (let x = 0; x < w; x++) add(x, 0), add(x, h - 1);
  for (let y = 1; y < h - 1; y++) add(0, y), add(w - 1, y);
  return s.map((v) => v / n);
}

/**
 * The subject: pixels whose colour is further than tol (0..1 of the colour cube's diagonal) from the
 * background's (bg: [r, g, b] 0..255, or the border's), or transparent ones out. → Uint8Array (1: it).
 * Only the biggest piece is kept, its holes filled.
 */
export function maskFromImage(img, { bg = null, tol = 0.2 } = {}) {
  const { data, w, h } = img;
  const B = bg ?? borderColor(img);
  const lim = (tol * 441.7) ** 2;
  const M = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (data[o + 3] < 128) continue;
    const d = (data[o] - B[0]) ** 2 + (data[o + 1] - B[1]) ** 2 + (data[o + 2] - B[2]) ** 2;
    if (d > lim) M[i] = 1;
  }
  return keepBiggest(M, w, h);
}

/**
 * The photo with the subject's colours bled out over its background, px pixels past the mask M (each
 * background pixel near it the colour of the subject's pixel it was reached from), and the subject's
 * own outermost ring too (its soft edge, half background): the texture of a silhouette, so that the
 * texture's filtering and mipmaps take none of the background in at its edge. → new pixels.
 */
export function bleedSubject(img, M, px = 12) {
  const { w, h } = img;
  const data = new Uint8ClampedArray(img.data);
  const reached = new Uint8Array(w * h);
  let front = [];
  // (the seeds: subject pixels not on its edge; its edge ring is bled over as the background is)
  for (let i = 0; i < w * h; i++) {
    if (!M[i]) continue;
    const x = i % w, y = (i - x) / w;
    const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || !M[i - 1] || !M[i + 1] || !M[i - w] || !M[i + w];
    if (!edge) (reached[i] = 1), front.push(i);
  }
  if (!front.length) for (let i = 0; i < w * h; i++) if (M[i]) (reached[i] = 1), front.push(i);
  for (let step = 0; step <= px && front.length; step++) {
    const next = [];
    for (const q of front) {
      const x = q % w, y = (q - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = Y * w + X;
        if (reached[j]) continue;
        reached[j] = 1;
        data.copyWithin(j * 4, q * 4, q * 4 + 3);
        data[j * 4 + 3] = 255;
        next.push(j);
      }
    }
    front = next;
  }
  return { data, w, h };
}

function keepBiggest(M, w, h) {
  const lab = new Int32Array(w * h);
  let best = 0, bestN = 0, next = 0;
  const st = [];
  for (let i = 0; i < w * h; i++) {
    if (!M[i] || lab[i]) continue;
    next++;
    let n = 0;
    st.push(i);
    lab[i] = next;
    while (st.length) {
      const q = st.pop();
      n++;
      const x = q % w, y = (q - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = Y * w + X;
        if (M[j] && !lab[j]) (lab[j] = next), st.push(j);
      }
    }
    if (n > bestN) (bestN = n), (best = next);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = lab[i] === best && best ? 1 : 0;
  // its holes filled: what the outside cannot reach
  const outside = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = (i - x) / w;
    if ((x === 0 || y === 0 || x === w - 1 || y === h - 1) && !out[i]) (outside[i] = 1), st.push(i);
  }
  while (st.length) {
    const q = st.pop();
    const x = q % w, y = (q - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X;
      if (!out[j] && !outside[j]) (outside[j] = 1), st.push(j);
    }
  }
  for (let i = 0; i < w * h; i++) if (!outside[i]) out[i] = 1;
  return out;
}

/**
 * The mask's outline by marching squares (corners on the pixel centres' grid, edges' middles): the
 * longest closed loop, in pixel coordinates [[x, y]], counter-clockwise as the image is seen (y down).
 */
export function traceOutline(M, w, h) {
  const v = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : M[y * w + x]);
  // segments between edge middles, each cell of 2×2 pixels (padded by one round)
  const segs = new Map(); // start key → end point
  const key = (x, y) => `${x},${y}`;
  const add = (a, b) => segs.set(key(...a), b);
  for (let y = -1; y < h; y++)
    for (let x = -1; x < w; x++) {
      const tl = v(x, y), tr = v(x + 1, y), br = v(x + 1, y + 1), bl = v(x, y + 1);
      const c = tl * 8 + tr * 4 + br * 2 + bl;
      if (c === 0 || c === 15) continue;
      const T = [x + 0.5, y], R = [x + 1, y + 0.5], B = [x + 0.5, y + 1], L = [x, y + 0.5];
      // (the inside on the left of each segment's way)
      switch (c) {
        case 1: add(B, L); break;
        case 2: add(R, B); break;
        case 3: add(R, L); break;
        case 4: add(T, R); break;
        case 5: add(T, L); add(B, R); break;
        case 6: add(T, B); break;
        case 7: add(T, L); break;
        case 8: add(L, T); break;
        case 9: add(B, T); break;
        case 10: add(L, B); add(R, T); break;
        case 11: add(R, T); break;
        case 12: add(L, R); break;
        case 13: add(B, R); break;
        case 14: add(L, B); break;
      }
    }
  let best = [];
  const used = new Set();
  for (const k0 of segs.keys()) {
    if (used.has(k0)) continue;
    const loop = [];
    let k = k0;
    while (!used.has(k) && segs.has(k)) {
      used.add(k);
      const [x, y] = k.split(',').map(Number);
      loop.push([x, y]);
      const nxt = segs.get(k);
      k = key(...nxt);
    }
    if (loop.length > best.length) best = loop;
  }
  return best;
}

/** A closed loop simplified (Ramer–Douglas–Peucker), eps px. */
export function simplifyLoop(pts, eps = 1) {
  if (pts.length < 8) return pts.slice();
  // (split at the two furthest apart points: two open runs)
  let far = 0, fd = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2;
    if (d > fd) (fd = d), (far = i);
  }
  const run = (a) => {
    if (a.length < 3) return a;
    const [p, q] = [a[0], a[a.length - 1]];
    const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1;
    let mi = 0, md = -1;
    for (let i = 1; i < a.length - 1; i++) {
      const d = Math.abs((a[i][0] - p[0]) * dy - (a[i][1] - p[1]) * dx) / L;
      if (d > md) (md = d), (mi = i);
    }
    if (md <= eps) return [p, q];
    const l = run(a.slice(0, mi + 1)), r = run(a.slice(mi));
    return [...l.slice(0, -1), ...r];
  };
  const A = run(pts.slice(0, far + 1)), B = run([...pts.slice(far), pts[0]]);
  return [...A.slice(0, -1), ...B.slice(0, -1)];
}

/** The outline extruded depth (m) thick, its height `height` (m), textured from the photo (projected from the front). */
export function extrudeOutline(loop, w, h, { height = 1, depth = 0.1 } = {}) {
  let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (const [x, y] of loop) (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y)), (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x));
  const k = height / Math.max(1e-6, y1 - y0);
  const cx = (x0 + x1) / 2;
  const shape = new THREE.Shape(loop.map(([x, y]) => new THREE.Vector2((x - cx) * k, (y1 - y) * k)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1, curveSegments: 1 });
  g.translate(0, 0, -depth / 2);
  // (uv: the photo as seen from the front, on every face)
  const P = g.getAttribute('position');
  const uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) {
    uv[i * 2] = (P.getX(i) / k + cx) / w;
    uv[i * 2 + 1] = 1 - (y1 - P.getY(i) / k) / h;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const m = fromGeometry(g, { weld: false });
  g.dispose();
  m.regions = [{ ...defaultRegion(0), name: 'Cut-out', material: 'wood' }];
  return m;
}

/**
 * The mask lathed round its upright axis (its middle column, or `axis` px): each row's half width
 * its radius, height (m) tall, closed (a disc at the foot and the top), textured from the photo (a
 * side seen from the front shows the photo there). rows: the profile's points; segments round.
 */
export function latheMask(M, w, h, { height = 1, axis = null, rows = 96, segments = 64 } = {}) {
  // the rows with the subject, its span in each
  let top = -1, bot = -1, sx = 0, sn = 0;
  const span = [];
  for (let y = 0; y < h; y++) {
    let l = -1, r = -1;
    for (let x = 0; x < w; x++) if (M[y * w + x]) (l < 0 && (l = x)), (r = x);
    span.push(l < 0 ? null : [l, r]);
    if (l >= 0) {
      if (top < 0) top = y;
      bot = y;
      sx += (l + r + 1) / 2;
      sn++;
    }
  }
  if (top < 0) throw new Error('Nothing to lathe: the subject was not found');
  const ax = axis ?? sx / sn;
  const k = height / Math.max(1, bot - top + 1);
  // each row's half width and middle (px), smoothed down the rows: a mask's edge steps a whole pixel
  // at a time, and lathed as it was those steps were rings of ridges round the pot. (A row with no
  // subject in a gap takes the last one's.)
  const H = bot - top + 1;
  const half = new Float32Array(H), mid = new Float32Array(H), lo = new Float32Array(H), hi = new Float32Array(H);
  for (let j = 0, last = [ax - 0.5, ax - 0.5]; j < H; j++) {
    const s = span[top + j] ?? last;
    last = s;
    half[j] = Math.max(0.5, (s[1] + 1 - s[0]) / 2);
    mid[j] = (s[0] + s[1] + 1) / 2;
    lo[j] = s[0];
    hi[j] = s[1] + 1;
  }
  const sm = Math.max(1, Math.round(H / Math.max(1, rows) / 1.5));
  const smooth = (F) => {
    // (a box twice: near a gaussian; the ends held, so the foot and the lip keep their widths)
    for (let pass = 0; pass < 2; pass++) {
      const T = F.slice();
      for (let j = 0; j < H; j++) {
        let a = 0, n = 0;
        for (let d = -sm; d <= sm; d++) {
          const q = j + d;
          if (q >= 0 && q < H) (a += T[q]), n++;
        }
        F[j] = a / n;
      }
    }
    return F;
  };
  smooth(half);
  const at = (F, t) => {
    const j = Math.max(0, Math.min(H - 1, t)), j0 = Math.floor(j), j1 = Math.min(H - 1, j0 + 1);
    return F[j0] + (F[j1] - F[j0]) * (j - j0);
  };
  const prof = [];
  const n = Math.min(rows, H);
  for (let i = 0; i <= n; i++) {
    const t = ((H - 1) * i) / n; // (a row, fractional: from the top)
    const r = at(half, t);
    // (the texture read inside the subject: the middle of its rows there (as they are, not smoothed), and
    // a pixel and a half in from their edges, where the photo's background and the soft edge between them
    // begin; with the colours bled past the edge (bleedSubject), filtering and mipmaps take no background
    // in along the seam)
    const j0 = Math.floor(t), j1 = Math.min(H - 1, Math.ceil(t));
    const c = axis ?? (mid[j0] + mid[j1]) / 2;
    const reach = Math.max(0, Math.min(c - Math.max(lo[j0], lo[j1]), Math.min(hi[j0], hi[j1]) - c) - 1.5);
    prof.push([r * k, i === 0 ? height : i === n ? 0 : (H - 0.5 - t) * k, top + t, c, reach]);
  }
  prof.reverse(); // (from the foot up)
  const P = [], U = [], I = [];
  const S = segments;
  for (const [r, y, row, c, reach] of prof) {
    for (let s = 0; s <= S; s++) {
      const th = (s / S) * Math.PI * 2;
      P.push(r * Math.sin(th), y, r * Math.cos(th));
      U.push(Math.min(1, Math.max(0, (c + reach * Math.sin(th)) / w)), 1 - (row + 0.5) / h);
    }
  }
  const ring = (j, s) => j * (S + 1) + s;
  for (let j = 0; j < prof.length - 1; j++)
    for (let s = 0; s < S; s++) I.push(ring(j, s), ring(j, s + 1), ring(j + 1, s), ring(j, s + 1), ring(j + 1, s + 1), ring(j + 1, s));
  // the foot and the top: discs
  const foot = P.length / 3;
  P.push(0, prof[0][1], 0);
  U.push(prof[0][3] / w, 1 - (prof[0][2] + 0.5) / h);
  for (let s = 0; s < S; s++) I.push(foot, ring(0, s + 1), ring(0, s));
  const last = prof.length - 1;
  const cap = P.length / 3;
  P.push(0, prof[last][1], 0);
  U.push(prof[last][3] / w, 1 - (prof[last][2] + 0.5) / h);
  for (let s = 0; s < S; s++) I.push(cap, ring(last, s), ring(last, s + 1));
  return { pos: Float32Array.from(P), idx: Uint32Array.from(I), reg: new Uint8Array(I.length / 3), regions: [{ ...defaultRegion(0), name: 'Body', material: 'ceramic' }], col: null, uv: Float32Array.from(U), texture: null, profile: prof.map(([r, y]) => [r, y]) };
}
