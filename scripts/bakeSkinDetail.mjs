#!/usr/bin/env node
/**
 * The skin's tiling micro-detail map (WP-SKINMAPS, FEAT-477): baked here, not fetched. A search (2026-12-31) found no
 * human skin set under plain CC0 (ShareTextures' "Human Skin" sets are under its own "custom CC0-based license" that
 * forbids redistribution "as part of collections" and automated downloads; Poly Haven and ambientCG have none), so the
 * repo's own map is made by this script from a model of the skin's surface, the project's own work (CC0 1.0):
 *
 *   - the furrows (sulci cutis): the polygonal network of shallow grooves round small plateaus, two sizes, the larger
 *     wavy (a warped domain), each groove of its own depth and width (some faint, some gone);
 *   - the pores: one a cell of a jittered grid (most cells), each a small elongated pit of its own size, depth and angle;
 *   - the fine grain and a faint large undulation.
 *
 *   node scripts/bakeSkinDetail.mjs [--size 1024] [--seed 7]
 *
 * Writes assets/textures/skinDetail/detail.png (RGB, linear data, tiles both ways; with its LICENSE):
 *   r  the height (0.5 the mean; pores and furrows below it)
 *   g  the cavity (how far a texel lies below its surroundings, 0..1: darkens the specular and a little the diffuse)
 *   b  the roughness's change (0.5 none; rougher in the cavities, a little breakup of the oil)
 * One tile is a few centimetres of skin (src/files/rules/skin.json detail: the tiles a metre by region); the pores are
 * `pores` cells across a tile, the plateaus `furrows` cells. Read by operator/skinA6.js (skinDetailMap).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? +process.argv[i + 1] : d;
};
/** The model's numbers (cells across a tile; strengths of each part in the height before it is stretched). */
export const DETAIL_MODEL = { size: 1024, seed: 7, pores: 32, poreKeep: 0.85, poreR: [0.1, 0.2], poreAspect: [1, 1.7], furrows: 20, furrowsFine: 44, furrowW: 0.055, warp: 0.5, grain: 64, kGroove: 0.55, kGrooveFine: 0.22, kPore: 1, kGrain: 0.22, kUndulate: 0.12, cavityR: 6 };

/** A hash of integer cell (i, j) and a channel → 0..1 (the same every run). */
function hash(i, j, k, seed) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647) + Math.imul(seed, 144665)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const wrap = (i, n) => ((i % n) + n) % n;

/** Periodic value noise at n cells across the tile (u, v in 0..1). */
function vnoise(u, v, n, k, seed) {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(wrap(i, n), wrap(j, n), k, seed), b = hash(wrap(i + 1, n), wrap(j, n), k, seed);
  const c = hash(wrap(i, n), wrap(j + 1, n), k, seed), d = hash(wrap(i + 1, n), wrap(j + 1, n), k, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
const fbm = (u, v, n, k, seed, oct = 4) => {
  let s = 0, a = 0.5, t = 0;
  for (let o = 0; o < oct; o++, n *= 2, a *= 0.5) (s += a * vnoise(u, v, n, k + o * 7, seed)), (t += a);
  return s / t;
};

/** Periodic cells: F2 − F1 (the distance to the nearest cell edge, in cell units) at n cells across. */
function edge(u, v, n, k, seed) {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y);
  let f1 = 9, f2 = 9;
  for (let dj = -1; dj <= 1; dj++)
    for (let di = -1; di <= 1; di++) {
      const ci = wrap(i + di, n), cj = wrap(j + dj, n);
      const px = i + di + 0.1 + 0.8 * hash(ci, cj, k, seed), py = j + dj + 0.1 + 0.8 * hash(ci, cj, k + 1, seed);
      const d = Math.hypot(px - x, py - y);
      if (d < f1) (f2 = f1), (f1 = d);
      else if (d < f2) f2 = d;
    }
  return f2 - f1;
}

/** The pores' pit at (u, v): the deepest of the 3×3 cells' pores round it (0 none .. 1 its full depth). */
function pore(u, v, M, seed) {
  const n = M.pores, x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y);
  let best = 0;
  for (let dj = -1; dj <= 1; dj++)
    for (let di = -1; di <= 1; di++) {
      const ci = wrap(i + di, n), cj = wrap(j + dj, n);
      if (hash(ci, cj, 20, seed) > M.poreKeep) continue;
      const px = i + di + 0.2 + 0.6 * hash(ci, cj, 21, seed), py = j + dj + 0.2 + 0.6 * hash(ci, cj, 22, seed);
      const r = M.poreR[0] + (M.poreR[1] - M.poreR[0]) * hash(ci, cj, 23, seed) ** 2;
      const asp = M.poreAspect[0] + (M.poreAspect[1] - M.poreAspect[0]) * hash(ci, cj, 24, seed), an = Math.PI * hash(ci, cj, 25, seed);
      const ex = x - px, ey = y - py, c = Math.cos(an), s = Math.sin(an);
      const a = (ex * c + ey * s) / asp, b = -ex * s + ey * c, d = Math.hypot(a, b) / r;
      if (d >= 1) continue;
      const depth = 0.55 + 0.45 * hash(ci, cj, 26, seed), t = 1 - d;
      best = Math.max(best, depth * t * t * (3 - 2 * t));
    }
  return best;
}

/** The map: { size, data: Uint8Array RGB } (pure: the tests may call it small). */
export function bakeSkinDetail(M = DETAIL_MODEL) {
  const W = M.size, seed = M.seed, H = new Float32Array(W * W);
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const u = x / W, v = y / W;
      // (a warped domain for the furrows, periodic: the warp's noise tiles too)
      const wu = u + M.warp / M.furrows * (vnoise(u, v, 8, 40, seed) - 0.5), wv = v + M.warp / M.furrows * (vnoise(u, v, 8, 41, seed) - 0.5);
      const g1 = Math.exp(-((edge(wu, wv, M.furrows, 1, seed) / (M.furrowW * (0.6 + 0.8 * vnoise(u, v, 24, 42, seed)))) ** 2)) * (0.35 + 0.65 * vnoise(u, v, 16, 43, seed));
      const g2 = Math.exp(-((edge(wu, wv, M.furrowsFine, 5, seed) / (M.furrowW * 1.2)) ** 2)) * Math.max(0, vnoise(u, v, 12, 44, seed) * 1.6 - 0.4);
      const p = pore(u, v, M, seed);
      const gr = fbm(u, v, M.grain, 60, seed, 3) - 0.5, un = vnoise(u, v, 4, 70, seed) - 0.5;
      H[y * W + x] = -M.kGroove * g1 - M.kGrooveFine * g2 - M.kPore * p + M.kGrain * gr + M.kUndulate * un;
    }
  // the height stretched round its mean: 0.5 the mean, 4 standard deviations either side
  let m = 0, s = 0;
  for (const h of H) m += h;
  m /= H.length;
  for (const h of H) s += (h - m) ** 2;
  s = Math.sqrt(s / H.length) || 1;
  // the cavity: a box blur (periodic, two passes) less the height, stretched to its 99th percentile
  const R = M.cavityR, tmp = new Float32Array(W * W), B = new Float32Array(W * W);
  for (let y = 0; y < W; y++) {
    let a = 0;
    for (let k = -R; k <= R; k++) a += H[y * W + wrap(k, W)];
    for (let x = 0; x < W; x++) (tmp[y * W + x] = a / (2 * R + 1)), (a += H[y * W + wrap(x + R + 1, W)] - H[y * W + wrap(x - R, W)]);
  }
  for (let x = 0; x < W; x++) {
    let a = 0;
    for (let k = -R; k <= R; k++) a += tmp[wrap(k, W) * W + x];
    for (let y = 0; y < W; y++) (B[y * W + x] = a / (2 * R + 1)), (a += tmp[wrap(y + R + 1, W) * W + x] - tmp[wrap(y - R, W) * W + x]);
  }
  const C = new Float32Array(W * W);
  for (let i = 0; i < C.length; i++) C[i] = Math.max(0, B[i] - H[i]);
  const sorted = Float32Array.from(C).sort(), c99 = sorted[Math.floor(sorted.length * 0.99)] || 1;
  const data = new Uint8Array(W * W * 3), q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, cav = Math.min(1, C[i] / c99), oil = fbm(x / W, y / W, 6, 80, seed, 3) - 0.5;
      data[i * 3] = q(0.5 + (H[i] - m) / (8 * s));
      data[i * 3 + 1] = q(cav);
      data[i * 3 + 2] = q(0.5 + 0.5 * Math.max(-1, Math.min(1, 0.75 * cav + 0.6 * oil)));
    }
  return { size: W, data };
}

/** A PNG file of an RGB picture (8 bits; each row filtered by the Paeth predictor: the noise packs better). */
export function encodePngRGB(w, h, rgb) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type, 'ascii'), data]), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const S = w * 3, raw = Buffer.alloc(h * (S + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (S + 1)] = 4;
    for (let x = 0; x < S; x++) {
      const a = x >= 3 ? rgb[y * S + x - 3] : 0, b = y > 0 ? rgb[(y - 1) * S + x] : 0, c = x >= 3 && y > 0 ? rgb[(y - 1) * S + x - 3] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      raw[y * (S + 1) + 1 + x] = (rgb[y * S + x] - pr) & 255;
    }
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const M = { ...DETAIL_MODEL, size: arg('size', DETAIL_MODEL.size), seed: arg('seed', DETAIL_MODEL.seed) };
  const t0 = Date.now(), { size, data } = bakeSkinDetail(M), png = encodePngRGB(size, size, data);
  const dir = resolve(root, 'assets/textures/skinDetail');
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, 'detail.png'), png);
  // (its licence beside it: scripts/credits.mjs lists it in assets/CREDITS.md; no manifest: the credits' sets are the fetched ones)
  writeFileSync(resolve(dir, 'LICENSE'), 'The skin detail map in this folder is made by this project (node scripts/bakeSkinDetail.mjs, from a model of the skin\'s surface; no scan or\nfetched picture in it) and released under CC0 1.0 Universal (public domain dedication):\nhttps://creativecommons.org/publicdomain/zero/1.0/\n');
  console.log(`skin detail ${size}² → assets/textures/skinDetail/detail.png, ${(png.length / 1024).toFixed(0)} KB, ${Date.now() - t0} ms`);
}
