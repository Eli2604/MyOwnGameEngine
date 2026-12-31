/**
 * Pictures that follow change (FEAT-495, WP-GOWN3; the user, 2026-12-31: "too many pictures from same moment, and missing on
 * the best (where actually something changed)"): a frame is kept only when it differs enough from the last one kept, the
 * movie holds each kept picture for as long as nothing changed (an FFmpeg concat list of durations, not copies), a step is
 * shown as the change itself (its before dissolving into its after), and each step has a summary picture of its before and
 * its after (the most changed moment). Pure: node runs it on the pictures' pixels (scripts/personFromPicture.mjs; the
 * editor's walk, scripts/pictureRunWalk.mjs). The numbers: src/files/rules/personFromPicture.json movie.change.
 *
 *   signature(px, C)            → { w, h, v (Float32Array: each cell's mean brightness) }: a picture made small
 *   changeOf(a, b, C)           → { share (of its cells changed by more than cellTol), mean (|difference|, 0..255) }
 *   keepChanged(sigs, C)        → [{ i, kept, share, of (the kept frame it stays as) }]: kept when changed from the last kept
 *   mostChanged(sigs, from)     → the index whose picture differs most from sigs[from]
 *   movieList(items, R)         → the movie: [{ from | blend: [a, b, t], to, sec }] (kept stills and frames, dissolves)
 *   concatList(list)            → FFmpeg's concat demuxer's file (movie/movie.txt)
 *   blendPixels(a, b, t)        → a picture between two (RGBA, the same size)
 */
import RULES from '../files/rules/personFromPicture.json' with { type: 'json' };

export const CHANGE_RULES = RULES.movie.change;
const r4 = (v) => Math.round(v * 1e4) / 1e4;

/** A picture ({ data: RGBA, w, h }) made C.w × C.h cells of its mean brightness (0..255); a smaller picture its own pixels. */
export function signature(px, C = CHANGE_RULES) {
  const W = Math.min(C.w, px.w), H = Math.min(C.h, px.h), v = new Float32Array(W * H), n = new Uint32Array(W * H);
  const sx = Math.max(1, Math.floor(px.w / (W * 4))), sy = Math.max(1, Math.floor(px.h / (H * 4)));
  for (let y = 0; y < px.h; y += sy) {
    const cy = Math.min(H - 1, Math.floor((y * H) / px.h));
    for (let x = 0; x < px.w; x += sx) {
      const i = (y * px.w + x) * 4, c = cy * W + Math.min(W - 1, Math.floor((x * W) / px.w));
      v[c] += 0.299 * px.data[i] + 0.587 * px.data[i + 1] + 0.114 * px.data[i + 2];
      n[c]++;
    }
  }
  for (let c = 0; c < v.length; c++) v[c] /= Math.max(1, n[c]);
  return { w: W, h: H, v };
}

/** How much two signatures differ: { share (of the cells changed by more than cellTol), mean |difference| }. */
export function changeOf(a, b, C = CHANGE_RULES) {
  if (!a || !b || a.v.length !== b.v.length) return { share: 1, mean: 255 };
  let n = 0, s = 0;
  for (let c = 0; c < a.v.length; c++) {
    const d = Math.abs(a.v[c] - b.v[c]);
    s += d;
    if (d > C.cellTol) n++;
  }
  return { share: r4(n / a.v.length), mean: r4(s / a.v.length) };
}

/**
 * Which of a run of pictures to keep: the first, then each that changed from the last kept by at least C.keep of its cells
 * (C.cellTol each). → [{ i, kept, share (its change from the last kept), of (the index of the kept picture it shows as) }].
 */
export function keepChanged(sigs, C = CHANGE_RULES) {
  const out = [];
  let last = -1;
  sigs.forEach((s, i) => {
    const ch = last < 0 ? { share: 1 } : changeOf(sigs[last], s, C);
    const kept = last < 0 || ch.share >= C.keep;
    if (kept) last = i;
    out.push({ i, kept, share: ch.share, of: last });
  });
  return out;
}

/** The picture that differs most from sigs[from] (the best moment of a run: the walk's stride against the rest). */
export function mostChanged(sigs, from = 0, C = CHANGE_RULES) {
  let best = from, bs = -1;
  sigs.forEach((s, i) => {
    const d = changeOf(sigs[from], s, C).mean;
    if (d > bs) (bs = d), (best = i);
  });
  return best;
}

/**
 * The movie from what was kept. items: [{ file, sec, kind: 'still' | 'frame', kept }] in order (a still a step's picture,
 * held R.movie.holdSec; a frame the animation's, its own sec: how long nothing changed after it). A dropped item (kept
 * false: no change from the one before) lengthens the one before it. Between two kept stills R.movie.dissolve pictures blend
 * the one into the next (the change itself). → [{ from | blend: [a, b, t], to, sec }], to: movie/frame-NNNNN.png.
 */
export function movieList(items, R = RULES) {
  const M = R.movie, out = [];
  const to = () => `movie/frame-${String(out.length + 1).padStart(M.digits, '0')}.png`;
  let prev = null;
  for (const it of items) {
    if (!it.kept) {
      if (out.length) out[out.length - 1].sec = r4(out[out.length - 1].sec + (it.sec ?? 0));
      continue;
    }
    if (prev?.kind === 'still' && it.kind === 'still' && M.dissolve > 0)
      for (let k = 1; k <= M.dissolve; k++) out.push({ blend: [prev.file, it.file, r4(k / (M.dissolve + 1))], to: to(), sec: r4(M.dissolveSec / M.dissolve) });
    out.push({ from: it.file, to: to(), sec: r4(it.sec ?? M.holdSec) });
    prev = it;
  }
  return out;
}

/** FFmpeg's concat demuxer's list for the movie (in movie/: each kept picture and how long it shows; the last named twice). */
export function concatList(list) {
  const L = ['ffconcat version 1.0'];
  for (const m of list) L.push(`file '${m.to.replace(/^movie\//, '')}'`, `duration ${m.sec}`);
  if (list.length) L.push(`file '${list.at(-1).to.replace(/^movie\//, '')}'`);
  return L.join('\n') + '\n';
}

/** A picture between a and b (RGBA, the same size) at t (0: a, 1: b). */
export function blendPixels(a, b, t) {
  const out = new Uint8Array(a.data.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(a.data[i] + (b.data[i] - a.data[i]) * t);
  return { data: out, w: a.w, h: a.h };
}
