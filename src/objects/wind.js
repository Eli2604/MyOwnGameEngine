/**
 * An object that moves in the wind (a palm, a bush, a flag pole's tree): its entry's `wind`
 * (objects/modelLibrary.js) says how, and render/statue.js sways it by the world's wind (the trees'
 * uniforms: render/trees.js windU). Two motions, one weight each per vertex:
 *
 *   bend    the whole object leans and rocks downwind, more the higher up (a trunk: its height²);
 *   leaves  what is leaves flutters on top of that (fast, small, out of step from place to place).
 *
 * Which vertices are leaves (wind.leaves):
 *   'colour'  by its texture's colour where it is (green to yellow-green, saturated): one mesh made
 *             from a photo (TRELLIS: a single textured part) has no parts to mark;
 *   'height'  everything above leafFrom of its height;
 *   'parts'   its parts as marked: a part's wind 'leaves' | 'trunk' (unmarked parts stand still).
 * In 'colour' and 'height', nothing under leafFrom of its height is leaves (the trunk's foot).
 *
 * Weights are per position, not per vertex: vertices at one place (a seam in its uv, the faces of a
 * non-indexed mesh) get the same, so the mesh does not tear apart as it moves.
 */

export const WIND_MODES = { none: 'Still', colour: 'Tree: leaves by colour (green)', height: 'Tree: leaves at the top', parts: 'Tree: leaves and trunk by part' };

/** An entry's wind, made whole (null: still). */
export function normalizeWind(w) {
  if (!w || typeof w !== 'object' || !WIND_MODES[w.leaves] || w.leaves === 'none') return null;
  const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  return { leaves: w.leaves, strength: num(w.strength, 0, 3, 1), leafFrom: num(w.leafFrom, 0, 0.95, 0.45) };
}

/** How much a colour (0–255) looks like leaves: green to yellow-green, not grey, not dark. 0–1. */
export function leafColour(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx < 25) return 0;
  const sat = (mx - mn) / mx;
  if (sat < 0.12) return 0;
  // hue in degrees
  let hue;
  if (mx === r) hue = 60 * (((g - b) / (mx - mn)) % 6);
  else if (mx === g) hue = 60 * ((b - r) / (mx - mn) + 2);
  else hue = 60 * ((r - g) / (mx - mn) + 4);
  if (hue < 0) hue += 360;
  // 65–170°: yellow-green to green-cyan, full; fading over 15° each side
  const inHue = hue >= 65 && hue <= 170 ? 1 : hue > 50 && hue < 65 ? (hue - 50) / 15 : hue > 170 && hue < 185 ? (185 - hue) / 15 : 0;
  return inHue * Math.min(1, (sat - 0.12) / 0.15);
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Per-vertex wind weights. pos: Float32Array of xyz (any frame with y up), y0/y1: its foot and top;
 * colour(k) → [r, g, b] (0–255) or null (no texture); part(k) → its part's wind ('trunk' | 'leaves' |
 * undefined, or { wind, give }: its physics, objects/partPhysics.js partWindOf, give 0–1 how much it bends).
 * → Float32Array of [bend, leaf] per vertex (strength in both).
 */
export function windWeights(pos, { y0, y1, colour = () => null, part = () => undefined }, wind) {
  const W = normalizeWind(wind);
  const n = pos.length / 3;
  const out = new Float32Array(n * 2);
  if (!W) return out;
  const H = Math.max(1e-6, y1 - y0);
  // (by place: a key of its position, a millimetre of an object's height)
  const q = 1000 / H;
  const key = (k) => `${Math.round(pos[k * 3] * q)},${Math.round(pos[k * 3 + 1] * q)},${Math.round(pos[k * 3 + 2] * q)}`;
  const sum = new Map();
  const keys = new Array(n);
  for (let k = 0; k < n; k++) {
    const t = Math.min(1, Math.max(0, (pos[k * 3 + 1] - y0) / H));
    const q = part(k);
    const p = typeof q === 'string' ? q : q?.wind;
    const give = typeof q === 'object' && q && Number.isFinite(q.give) ? q.give : 1;
    let bend = t * t * give, leaf = 0;
    if (W.leaves === 'parts') {
      if (p === 'leaves') leaf = give;
      else if (p !== 'trunk') bend = 0;
    } else {
      const up = smooth(W.leafFrom - 0.08, W.leafFrom + 0.06, t);
      if (W.leaves === 'height') leaf = up;
      else {
        const c = colour(k);
        leaf = c ? up * leafColour(c[0], c[1], c[2]) : up;
      }
    }
    keys[k] = key(k);
    const s = sum.get(keys[k]) ?? [0, 0, 0];
    s[0] += bend;
    s[1] += leaf;
    s[2]++;
    sum.set(keys[k], s);
  }
  for (let k = 0; k < n; k++) {
    const s = sum.get(keys[k]);
    out[k * 2] = (s[0] / s[2]) * W.strength;
    out[k * 2 + 1] = (s[1] / s[2]) * W.strength;
  }
  return out;
}

/** How much of it is leaves, of what moves: { leaves (share of vertices with leaf ≥ 0.5), moving }. */
export function windSummary(weights) {
  const n = weights.length / 2;
  let leaves = 0, moving = 0;
  for (let k = 0; k < n; k++) {
    if (weights[k * 2 + 1] >= 0.5) leaves++;
    if (weights[k * 2] > 0 || weights[k * 2 + 1] > 0) moving++;
  }
  return { vertices: n, leaves: n ? leaves / n : 0, moving: n ? moving / n : 0 };
}

/**
 * The colour of a texture at uv (u, v: glTF's, flipY as three.js loads it), read once from its image
 * at most `size` px. In a browser; null without an image that can be drawn.
 */
export function textureSampler(map, size = 256) {
  const img = map?.image;
  if (!img || typeof document === 'undefined') return null;
  const w0 = img.width ?? img.naturalWidth, h0 = img.height ?? img.naturalHeight;
  if (!w0 || !h0) return null;
  const k = Math.min(1, size / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d', { willReadFrequently: true });
  try {
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const flip = map.flipY !== false;
    return (u, v) => {
      u -= Math.floor(u);
      v -= Math.floor(v);
      const x = Math.min(w - 1, Math.floor(u * w));
      const y = Math.min(h - 1, Math.floor((flip ? 1 - v : v) * h));
      const i = (y * w + x) * 4;
      return [d[i], d[i + 1], d[i + 2]];
    };
  } catch {
    return null; // (a texture from elsewhere, not to be read)
  }
}

/**
 * The weights for meshes as drawn: [{ wp (Float32Array xyz, one frame for all), uv, map, part }].
 * → an array of Float32Array weights, one per mesh, and their summary.
 */
export function meshesWind(list, wind) {
  let y0 = Infinity, y1 = -Infinity;
  for (const { wp } of list)
    for (let k = 1; k < wp.length; k += 3) {
      if (wp[k] < y0) y0 = wp[k];
      if (wp[k] > y1) y1 = wp[k];
    }
  const W = normalizeWind(wind);
  const weights = list.map(({ wp, uv, map, colors, tint, part }) => {
    // (its texture where it is, else its vertex colours, else its material's colour: tint, 0–255)
    const S = W?.leaves === 'colour' && uv ? textureSampler(map) : null;
    const colour = S ? (k) => S(uv.getX(k), uv.getY(k)) : colors ? (k) => [colors.getX(k) * 255, colors.getY(k) * 255, colors.getZ(k) * 255] : () => tint ?? null;
    return windWeights(wp, { y0, y1, colour, part: () => part }, wind);
  });
  const all = new Float32Array(weights.reduce((s, w) => s + w.length, 0));
  let o = 0;
  for (const w of weights) all.set(w, o), (o += w.length);
  return { weights, y0, y1, summary: windSummary(all) };
}
