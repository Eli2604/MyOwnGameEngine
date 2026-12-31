/**
 * The picture's pixels by what they are (FEAT-478, WP-GOWN3; the user, 2026-12-31: "the curly, long, blond hair isn't
 * modeled", "the dress is full black on picture and the model has green with black"): on a busy background (hedges, stone
 * stairs) the flood of pictureSubject.js backgroundCut kept the hedges, so her hair's and her top's colours were read from
 * them. MediaPipe's Image Segmenter with its selfie multiclass model (Apache-2.0; the same Tasks Vision runtime as the Pose
 * Landmarker, rig/videoMocapRun.js POSE_MODEL.lib, from their CDNs at exact versions, the first time only) says of each pixel
 * whether it is the background, hair, body skin, face skin, clothes or something else she wears; the person is cut out by
 * it and her hair and clothes read from their own classes (pictureSubject.js shapePerson, dressPerson, gownReading).
 *
 * The model sees 256 × 256: run on the whole picture, then on square tiles down the person (each at a selfie's scale),
 * each tile pasted over the whole but for a band at its edges. Pure but for segmentCanvas (a browser's); node tests the
 * rest. The numbers: src/files/rules/pictureSubject.json segment.
 *
 *   SEG_CLASS                       → { background: 0, hair: 1, bodySkin: 2, faceSkin: 3, clothes: 4, others: 5 }
 *   segTiles(box, w, h, R)          → the tiles down the person: [[x0, y0, x1, y1]] (px; box: hers, px)
 *   pasteTile(seg, tile, cls, tw, th, R) → the tile's classes written over seg's (its edge band left)
 *   personMask(seg, R)              → Uint8Array (1: the person: not background, its largest piece and those near its size)
 *   segmentCut(px, seg, R)          → { px (the person on white), cut, share, person } | null (too little person)
 *   classIn(seg, x0, y0, x1, y1)    → { n, counts: [per class], share: [per class] } in a box
 *   classColour(px, seg, classes, keep?) → the median colour of those classes' pixels (keep(i): which) | null
 *   hairPixels(seg, seeds, R)       → Uint8Array: the hair joined to the seeds' (pixel indices)
 *   segPicture(seg, R)              → { data, w, h }: each class in its colour (the segment step's picture)
 *   segPng / segOfPng               the classes as an 8-bit picture's pixels (kept in a run: segment-classes.png) and back
 *   segmentCanvas(canvas, o)        → { w, h, cls } (a browser: the model on the picture and its tiles)
 */
import RULES from '../files/rules/pictureSubject.json' with { type: 'json' };

export const SEG_RULES = RULES.segment;
export const SEG_CLASS = Object.fromEntries(RULES.segment.classes.map((k, i) => [k, i]));
const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * The tiles down the person (px): squares of the rules' tile share of her height (at least minTile px, at most the picture's
 * shorter side), centred on her middle, from above her top to below her bottom, overlapping by overlap. box: [x0, y0, x1, y1].
 * (box.person: her whole height, px, when the box is only part of her: tilesBox's)
 */
export function segTiles(box, w, h, R = RULES) {
  const G = R.segment;
  const bh = Math.max(1, box.person ?? box[3] - box[1]);
  const side = Math.round(Math.min(w, h, Math.max(G.minTile, G.tile * bh)));
  if (side >= Math.max(w, h) - 1) return [];
  const step = Math.max(1, Math.round(side * (1 - G.overlap)));
  const cx = (box[0] + box[2]) / 2;
  const x0 = Math.round(Math.min(Math.max(0, cx - side / 2), w - side));
  const out = [];
  for (let y = Math.max(0, Math.round(box[1] - 0.1 * side)); ; y += step) {
    const y0 = Math.min(y, h - side);
    out.push([x0, y0, x0 + side, y0 + side]);
    if (y0 + side >= Math.min(h, box[3] + 0.05 * side)) break;
  }
  return out;
}

/**
 * Where the tiles go (px: [x0, y0, x1, y1]): her landmarks' span across; from above her head (her nose less 1.6 × the way to
 * her shoulders) down tileTo of her height: her head, hair and upper body, the model's own scale (on a gown alone it sees
 * holes; the whole picture's classes are kept below).
 */
export function tilesBox(pose, w, h, R = RULES) {
  const xs = pose.lm.map((p) => p[0] * w), ys = pose.lm.map((p) => p[1] * h);
  const sy = ((pose.lm[11][1] + pose.lm[12][1]) / 2) * h, ny = pose.lm[0][1] * h;
  const top = Math.max(0, ny - 1.6 * Math.max(1, sy - ny)), bottom = Math.min(h, Math.max(...ys));
  const box = [Math.max(0, Math.min(...xs)), top, Math.min(w, Math.max(...xs)), top + R.segment.tileTo * (bottom - top)];
  box.person = bottom - top;
  return box;
}

/**
 * A tile's classes (cls: tw × th, the model's mask; resampled to the tile's size) written over seg's ({ w, h, cls }), but
 * for a band of edge (of its side) at each edge not on the picture's border: there the model saw her cut off.
 */
export function pasteTile(seg, tile, cls, tw, th, R = RULES) {
  const [x0, y0, x1, y1] = tile;
  const W = x1 - x0, H = y1 - y0, band = Math.round(R.segment.edge * Math.min(W, H));
  const bx0 = x0 > 0 ? band : 0, by0 = y0 > 0 ? band : 0, bx1 = x1 < seg.w ? band : 0, by1 = y1 < seg.h ? band : 0;
  for (let y = by0; y < H - by1; y++) {
    const ty = Math.min(th - 1, Math.floor((y * th) / H));
    for (let x = bx0; x < W - bx1; x++) seg.cls[(y0 + y) * seg.w + x0 + x] = cls[ty * tw + Math.min(tw - 1, Math.floor((x * tw) / W))];
  }
  return seg;
}

/** Pieces of a mask (8 neighbours): { id (Int32Array, -1 off), sizes }. */
function pieces(mask, w, h) {
  const N = w * h, id = new Int32Array(N).fill(-1), q = new Int32Array(N), sizes = [];
  for (let s = 0; s < N; s++) {
    if (!mask[s] || id[s] >= 0) continue;
    let qh = 0, qt = 0;
    const k = sizes.length;
    q[qt++] = s;
    id[s] = k;
    while (qh < qt) {
      const i = q[qh++], x = i % w, y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = yy * w + xx;
          if (mask[j] && id[j] < 0) (id[j] = k), (q[qt++] = j);
        }
    }
    sizes.push(qt);
  }
  return { id, sizes };
}

/** The person: every class but the background, its largest piece kept and any piece at least keepShare of it. */
export function personMask(seg, R = RULES) {
  const N = seg.w * seg.h, on = new Uint8Array(N);
  for (let i = 0; i < N; i++) on[i] = seg.cls[i] !== SEG_CLASS.background ? 1 : 0;
  const { id, sizes } = pieces(on, seg.w, seg.h);
  if (!sizes.length) return on;
  const big = Math.max(...sizes), keep = sizes.map((s) => s >= R.segment.keepShare * big);
  for (let i = 0; i < N; i++) on[i] = id[i] >= 0 && keep[id[i]] ? 1 : 0;
  return on;
}

/**
 * The person cut out onto white by the classes (px and seg the same size): the background, and whatever is not her
 * (personMask), made pure white. → { px, cut: true, share (of the picture taken away), person (her share) } | null when she is
 * under minPerson of the picture (the model found no one: the flood's cut instead).
 */
export function segmentCut(px, seg, R = RULES) {
  if (!seg || seg.w !== px.w || seg.h !== px.h) return null;
  const on = personMask(seg, R), N = px.w * px.h;
  let n = 0;
  for (let i = 0; i < N; i++) n += on[i];
  if (n < R.segment.minPerson * N) return null;
  const out = new Uint8Array(px.data);
  for (let i = 0; i < N; i++) if (!on[i]) out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = out[i * 4 + 3] = 255;
  return { px: { data: out, w: px.w, h: px.h, seg }, cut: true, share: r3(1 - n / N), person: r3(n / N) };
}

/** The classes in a box (px, clamped): { n, counts, share }. */
export function classIn(seg, x0, y0, x1, y1) {
  const counts = new Array(SEG_RULES.classes.length).fill(0);
  const a = Math.max(0, Math.floor(Math.min(x0, x1))), b = Math.min(seg.w, Math.ceil(Math.max(x0, x1)));
  const c = Math.max(0, Math.floor(Math.min(y0, y1))), d = Math.min(seg.h, Math.ceil(Math.max(y0, y1)));
  let n = 0;
  for (let y = c; y < d; y++) for (let x = a; x < b; x++) counts[seg.cls[y * seg.w + x]]++, n++;
  return { n, counts, share: counts.map((v) => (n ? r3(v / n) : 0)) };
}

/**
 * The median colour of the pixels of these classes (keep(i), a pixel's index: which of them count). lum: [from, to], only
 * the pixels within that share of them by brightness (hair's own colour: its lit strands, not its shadows nor its glints).
 * → [r, g, b] | null.
 */
export function classColour(px, seg, classes, keep = null, lum = null) {
  const want = new Set(classes), all = [];
  const N = seg.w * seg.h, stride = Math.max(1, Math.floor(N / 400000));
  for (let i = 0; i < N; i += stride) {
    if (!want.has(seg.cls[i]) || (keep && !keep(i))) continue;
    all.push([px.data[i * 4], px.data[i * 4 + 1], px.data[i * 4 + 2]]);
  }
  if (!all.length) return null;
  let use = all;
  if (lum) {
    const L = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    all.sort((p, q) => L(p) - L(q));
    use = all.slice(Math.floor(lum[0] * all.length), Math.max(Math.floor(lum[0] * all.length) + 1, Math.ceil(lum[1] * all.length)));
  }
  return [0, 1, 2].map((k) => {
    const v = use.map((c) => c[k]).sort((p, q) => p - q);
    return v[v.length >> 1];
  });
}

/** The hair joined (8 neighbours) to the seeds (pixel indices of hair: by her head): a mask. */
export function hairPixels(seg, seeds) {
  const N = seg.w * seg.h, H = SEG_CLASS.hair, on = new Uint8Array(N), q = new Int32Array(N);
  let qh = 0, qt = 0;
  for (const s of seeds) if (seg.cls[s] === H && !on[s]) (on[s] = 1), (q[qt++] = s);
  while (qh < qt) {
    const i = q[qh++], x = i % seg.w, y = (i - x) / seg.w;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= seg.w || yy >= seg.h) continue;
        const j = yy * seg.w + xx;
        if (!on[j] && seg.cls[j] === H) (on[j] = 1), (q[qt++] = j);
      }
  }
  return on;
}

const rgbOf = (h) => {
  const n = parseInt(String(h).replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** Each class in its colour (rules segment.colours): the segment step's picture. → { data (RGBA), w, h }. */
export function segPicture(seg, R = RULES) {
  const C = R.segment.classes.map((k) => rgbOf(R.segment.colours[k] ?? '#808080'));
  const data = new Uint8Array(seg.w * seg.h * 4);
  for (let i = 0; i < seg.w * seg.h; i++) {
    const c = C[seg.cls[i]] ?? C[0];
    data[i * 4] = c[0];
    data[i * 4 + 1] = c[1];
    data[i * 4 + 2] = c[2];
    data[i * 4 + 3] = 255;
  }
  return { data, w: seg.w, h: seg.h };
}
/** The classes as a picture's RGBA pixels (its red the class: kept losslessly as a PNG, segment-classes.png). */
export function segPng(seg) {
  const data = new Uint8Array(seg.w * seg.h * 4);
  for (let i = 0; i < seg.w * seg.h; i++) (data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = seg.cls[i]), (data[i * 4 + 3] = 255);
  return { data, w: seg.w, h: seg.h };
}
/** segPng's pixels read back: { w, h, cls }. */
export function segOfPng(px) {
  const cls = new Uint8Array(px.w * px.h);
  for (let i = 0; i < cls.length; i++) cls[i] = Math.min(SEG_RULES.classes.length - 1, px.data[i * 4]);
  return { w: px.w, h: px.h, cls };
}
/** The classes from base64 (the page's answer) → { w, h, cls }. */
export function segOfBase64({ w, h, b64 }) {
  const bin = typeof Buffer !== 'undefined' ? Buffer.from(b64, 'base64') : Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return { w, h, cls: new Uint8Array(bin.buffer ?? bin, bin.byteOffset ?? 0, w * h).slice() };
}

let segmenter = null;
/** The Image Segmenter (the rules' model, its category mask), made once. In a browser. */
async function imageSegmenter(R) {
  if (segmenter) return segmenter;
  segmenter = (async () => {
    const { POSE_MODEL } = await import('../rig/videoMocapRun.js');
    const { FilesetResolver, ImageSegmenter } = await import(/* @vite-ignore */ `${POSE_MODEL.lib}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${POSE_MODEL.lib}/wasm`);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: R.segment.model, delegate }, runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false });
    try {
      return await ImageSegmenter.createFromOptions(files, opts('GPU'));
    } catch (e) {
      console.warn('photo segment: the GPU delegate failed, the CPU instead', e);
      return ImageSegmenter.createFromOptions(files, opts('CPU'));
    }
  })();
  segmenter.catch(() => (segmenter = null));
  return segmenter;
}

/**
 * The classes of a picture (a canvas): the model on the whole of it, then on each tile ([x0, y0, x1, y1] px, segTiles'),
 * pasted over it. In a browser. → { w, h, cls (Uint8Array), tiles (how many) }.
 */
export async function segmentCanvas(canvas, { tiles = [], R = RULES } = {}) {
  const S = await imageSegmenter(R);
  const w = canvas.width, h = canvas.height;
  const seg = { w, h, cls: new Uint8Array(w * h) };
  const run = (src, tile) => {
    const r = S.segment(src);
    const m = r.categoryMask;
    if (m) pasteTile(seg, tile, m.getAsUint8Array(), m.width, m.height, tile[0] === 0 && tile[1] === 0 && tile[2] === w && tile[3] === h ? { segment: { ...R.segment, edge: 0 } } : R);
    r.close?.();
  };
  run(canvas, [0, 0, w, h]);
  for (const t of tiles) {
    const c = Object.assign(document.createElement('canvas'), { width: t[2] - t[0], height: t[3] - t[1] });
    c.getContext('2d').drawImage(canvas, t[0], t[1], c.width, c.height, 0, 0, c.width, c.height);
    run(c, t);
  }
  return { ...seg, tiles: tiles.length };
}
