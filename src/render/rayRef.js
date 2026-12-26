/**
 * RayEngine's reference pictures beside the look bench's shots (FEAT-331; docs/engine/rendering/rayengine-reference.md):
 * the pure part, shared by scripts/rayRef.mjs (node), src/render/rayRefScene.js (the export, in the page) and the bench's
 * comparison page (tools/lookBench.js). The numbers: src/files/rules/rayRef.json.
 *
 *   cameraOf({ position, target, fov, aspect, near, far })   -> the shot's camera as the reference is told it
 *   targetFrom(position, quaternion, distance)                -> a point the camera looks at (its -Z)
 *   cameraArg(cam)                                            -> 'x,y,z,tx,ty,tz' (RayEngine's --camera)
 *   rayArgs(vars, rules)                                      -> the binary's arguments, the rules' template filled in
 *   refFiles(shot, tier)                                      -> the reference's file names in bench/<run>/ref/
 *   toneMap(rgb, w, h, { exposure, curve })                   -> RGBA bytes (sRGB) of a linear picture
 *   lumOf(rgba, w, h, { channels, srgb })                     -> linear luminance per pixel (Float32Array)
 *   gridStats(lum, w, h)  regionStats(lum, w, h, rect)        -> mean luminance, shade, sun and their ratio per cell
 *   compareStats(ours, ref)                                   -> each cell's ratios to the reference
 *   diffImage(ours, ref, w, h)                                -> RGBA bytes: log2(ours / ref) as blue..red
 *
 * Pure: no DOM, no node, no three.js.
 */
import RULES from '../files/rules/rayRef.json' with { type: 'json' };

export const RAYREF = RULES;

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const vec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

/** The camera the reference is rendered from: position and target (m, the world's frame), vertical fov (deg), aspect. */
export function cameraOf({ position, target, fov, aspect = null, near = null, far = null }) {
  if (!vec3(position) || !vec3(target)) throw new Error('cameraOf: position and target are [x, y, z]');
  if (!(fov > 0 && fov < 180)) throw new Error(`cameraOf: fov ${fov} (deg, 0..180)`);
  return { position: position.map(r4), target: target.map(r4), fov: r4(fov), aspect: aspect ? r4(aspect) : null, near, far };
}

/** A point `distance` m along the camera's view (its -Z turned by the quaternion [x, y, z, w]). */
export function targetFrom(position, quaternion, distance = 10) {
  const [x, y, z, w] = quaternion;
  // (-Z rotated by q: v' = q v q*, v = (0, 0, -1))
  const fx = -(2 * (x * z + w * y));
  const fy = -(2 * (y * z - w * x));
  const fz = -(1 - 2 * (x * x + y * y));
  return [position[0] + fx * distance, position[1] + fy * distance, position[2] + fz * distance];
}

/** RayEngine's --camera: 'x,y,z,tx,ty,tz'. */
export const cameraArg = (cam) => [...cam.position, ...cam.target].map((v) => String(r4(v))).join(',');

/**
 * The binary's arguments: the rules' template with {scene}, {camera}, {fov}, {width}, {height}, {frames}, {output}
 * filled in (an argument naming a value not given throws).
 */
export function rayArgs(vars, rules = RULES) {
  const V = { frames: rules.rayengine.frames, ...vars };
  if (V.camera && typeof V.camera === 'object') V.camera = cameraArg(V.camera);
  return rules.rayengine.args.map((a) =>
    a.replace(/\{(\w+)\}/g, (_, k) => {
      if (V[k] == null) throw new Error(`rayArgs: no value for {${k}}`);
      return String(V[k]);
    }));
}

/** The reference's files in bench/<run>/ref/: the scene, its notes, the render, the picture, the stats, the difference. */
export function refFiles(shot, tier) {
  const b = `${shot}-${tier}`;
  return { gltf: `${b}.gltf`, meta: `${b}.ref.json`, pfm: `${b}.pfm`, png: `${b}.png`, stats: `${b}.stats.json`, diff: `${b}-diff.png` };
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const linearToSrgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
export const srgbToLinear = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

/** One linear value through the tone curve (the rules' toneMap): 0..1. */
export function toneCurve(v, curve = RULES.toneMap.curve, rules = RULES) {
  if (!(v > 0)) return 0;
  if (curve === 'linear') return clamp01(v);
  if (curve === 'reinhard') return v / (1 + v);
  if (curve === 'aces') {
    const { a, b, c, d, e } = rules.toneMap.aces;
    return clamp01((v * (a * v + b)) / (v * (c * v + d) + e));
  }
  throw new Error(`toneCurve: no curve "${curve}" (aces, reinhard, linear)`);
}

/** A linear RGB picture (Float32Array, 3 per pixel, top row first) → RGBA bytes in sRGB after the tone curve. */
export function toneMap(rgb, w, h, { exposure = RULES.toneMap.exposure, curve = RULES.toneMap.curve } = {}, rules = RULES) {
  const out = new Uint8Array(w * h * 4);
  for (let i = 0, n = w * h; i < n; i++) {
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(255 * linearToSrgb(toneCurve(rgb[i * 3 + c] * exposure, curve, rules)));
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** A picture's bytes (RGBA or RGB, sRGB unless srgb false) → linear luminance per pixel (the rules' luma weights). */
export function lumOf(px, w, h, { channels = 4, srgb = true } = {}, rules = RULES) {
  const [kr, kg, kb] = rules.stats.luma;
  const lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) lut[i] = srgb ? srgbToLinear(i / 255) : i / 255;
  const out = new Float32Array(w * h);
  for (let i = 0, n = w * h; i < n; i++) {
    const o = i * channels;
    out[i] = kr * lut[px[o]] + kg * lut[px[o + 1]] + kb * lut[px[o + 2]];
  }
  return out;
}

/** A luminance picture resampled (box) to W × H, when the reference was rendered at another size. */
export function resampleLum(lum, w, h, W, H) {
  if (w === W && h === H) return lum;
  const out = new Float32Array(W * H);
  for (let Y = 0; Y < H; Y++) {
    const y0 = Math.floor((Y * h) / H), y1 = Math.max(y0 + 1, Math.floor(((Y + 1) * h) / H));
    for (let X = 0; X < W; X++) {
      const x0 = Math.floor((X * w) / W), x1 = Math.max(x0 + 1, Math.floor(((X + 1) * w) / W));
      let s = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) (s += lum[y * w + x]), n++;
      out[Y * W + X] = s / n;
    }
  }
  return out;
}

/**
 * One rectangle's numbers: { mean (linear luminance), shade (the mean below the shade quantile), sun (above the sun
 * quantile), shadow (shade / sun: how dark the shade is beside the lit part; 1 where all is one light), n }.
 * rect: [x0, y0, x1, y1] in pixels (x1, y1 excluded).
 */
export function rectStats(lum, w, [x0, y0, x1, y1], rules = RULES) {
  const v = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) v.push(lum[y * w + x]);
  const n = v.length;
  if (!n) return { mean: 0, shade: 0, sun: 0, shadow: 1, n: 0 };
  v.sort((a, b) => a - b);
  const mean = v.reduce((s, x) => s + x, 0) / n;
  const avg = (a, b) => {
    let s = 0;
    for (let i = a; i < b; i++) s += v[i];
    return b > a ? s / (b - a) : 0;
  };
  const kq = Math.max(1, Math.floor(n * rules.stats.shadeQuantile));
  const ks = Math.min(n - 1, Math.floor(n * rules.stats.sunQuantile));
  const shade = avg(0, kq), sun = avg(ks, n);
  return { mean: r4(mean), shade: r4(shade), sun: r4(sun), shadow: sun > 0 ? r4(shade / sun) : 1, n };
}

/** A named region's numbers: rect [x0, y0, x1, y1] as 0..1 of the picture (from the top left). */
export function regionStats(lum, w, h, rect, rules = RULES) {
  const px = [Math.round(rect[0] * w), Math.round(rect[1] * h), Math.round(rect[2] * w), Math.round(rect[3] * h)];
  return rectStats(lum, w, px, rules);
}

/**
 * The grid's numbers (the rules' stats.grid: cols × rows): { cols, rows, all (the whole picture), cells: [{ col, row,
 * mean, shade, sun, shadow }] row by row from the top left, regions: { name: … } (the shot's named regions) }.
 */
export function gridStats(lum, w, h, { grid = RULES.stats.grid, regions = null } = {}, rules = RULES) {
  const [cols, rows] = grid;
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = Math.round((c * w) / cols), x1 = Math.round(((c + 1) * w) / cols);
      const y0 = Math.round((r * h) / rows), y1 = Math.round(((r + 1) * h) / rows);
      cells.push({ col: c, row: r, ...rectStats(lum, w, [x0, y0, x1, y1], rules) });
    }
  }
  const out = { cols, rows, all: rectStats(lum, w, [0, 0, w, h], rules), cells };
  if (regions) out.regions = Object.fromEntries(Object.entries(regions).map(([k, rc]) => [k, regionStats(lum, w, h, rc, rules)]));
  return out;
}

const ratio = (a, b) => (b > 0 ? r4(a / b) : null);

/**
 * Ours beside the reference (both gridStats of the same grid): per cell and for the whole picture and each region,
 * { lum: our mean / the reference's, rel: the same with each picture's own mean divided out first (where the light
 * falls, whatever the two exposures), shadow: our shade-to-sun ratio / the reference's, ok: within the rules'
 * tolerance }. A ratio under 1: ours darker (or our shade darker) than the reference.
 */
export function compareStats(ours, ref, rules = RULES) {
  if (ours.cols !== ref.cols || ours.rows !== ref.rows) throw new Error('compareStats: not the same grid');
  const T = rules.stats.tolerance;
  const one = (o, r) => {
    const lum = ratio(o.mean, r.mean);
    const rel = o.mean > 0 && r.mean > 0 && ours.all.mean > 0 && ref.all.mean > 0 ? r4(o.mean / ours.all.mean / (r.mean / ref.all.mean)) : null;
    const shadow = ratio(o.shadow, r.shadow);
    const ok = rel != null && shadow != null && Math.abs(rel - 1) <= T.lum && Math.abs(shadow - 1) <= T.shadow;
    return { lum, rel, shadow, ok };
  };
  const cells = ours.cells.map((c, i) => ({ col: c.col, row: c.row, ...one(c, ref.cells[i]) }));
  const out = { cols: ours.cols, rows: ours.rows, all: one(ours.all, ref.all), cells, matched: cells.filter((c) => c.ok).length };
  if (ours.regions && ref.regions) out.regions = Object.fromEntries(Object.keys(ours.regions).filter((k) => ref.regions[k]).map((k) => [k, one(ours.regions[k], ref.regions[k])]));
  return out;
}

/** The difference picture: log2(ours / ref) per pixel clamped to ±range stops, blue darker, grey equal, red brighter. */
export function diffImage(ours, ref, w, h, { range = RULES.diff.range } = {}) {
  const out = new Uint8Array(w * h * 4);
  const eps = 1e-4;
  for (let i = 0, n = w * h; i < n; i++) {
    const d = Math.max(-1, Math.min(1, Math.log2((ours[i] + eps) / (ref[i] + eps)) / range));
    const g = Math.round(128 * (1 - Math.abs(d)));
    out[i * 4] = d > 0 ? Math.round(128 + 127 * d) : g;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = d < 0 ? Math.round(128 - 127 * d) : g;
    out[i * 4 + 3] = 255;
  }
  return out;
}
