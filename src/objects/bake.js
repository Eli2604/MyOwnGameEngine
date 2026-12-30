/**
 * Detail baked from one mesh onto another's uv (FEAT-144, PLAN3 GQ): a remeshed object's normal map from the
 * original's surface, and the original's own maps (base colour, roughness + metalness, occlusion, emissive)
 * carried into the new uv. Plain JS, nothing imported bare (the remesh worker loads it).
 *
 *   bakeFrom(lo, src, { size, normal, images, crease, maxDist, onProgress })
 *     lo      the new mesh, unwrapped (uv: one atlas over all its regions)
 *     src     the original (its own uv where it has maps)
 *     images  [{ slot, region (src's region index, or -1 for all), w, h, data (RGBA bytes, rows from the top) }]
 *   → { size, normal: RGBA | null, slots: { map: RGBA, rough: RGBA, … }, cover: Uint8Array }
 *
 * Each texel of each new triangle (its uv rasterised, rows from the top: v = 1 at row 0, as objects/materialLayers.js
 * bakes) is a point on the new surface; the nearest point of the original (objects/meshQuery.js TriGrid) gives its
 * normal (the original's corner normals, interpolated) and its uv (the maps sampled there). The normal is written in
 * the new surface's tangent space as three.js reads a normal map without tangents (its uv's directions, dP/du and
 * dP/dv, made upright to the interpolated normal: x along u, y along v, z out). Texels no triangle covers take
 * their neighbours' (a few rings: the filter and the mip levels read the island's own), then a flat normal.
 */
import { TriGrid, cornerNormals, weldNearby, boundsOf } from './meshQuery.js';

const SLOT_NEUTRAL = { map: null, rough: [255, 204, 0, 255], metal: [0, 0, 0, 255], ao: [255, 255, 255, 255], emissive: [0, 0, 0, 255] };

/** Bilinear RGBA of an image at uv (rows from the top: v = 1 at row 0; wrapped). (objects/lodBake.js reads with it too) */
export function sample(img, u, v, o) {
  const { w, h, data } = img;
  const fx = (u - Math.floor(u)) * w - 0.5, fy = (1 - (v - Math.floor(v))) * h - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const ax = fx - x0, ay = fy - y0;
  const X0 = ((x0 % w) + w) % w, X1 = (X0 + 1) % w, Y0 = ((y0 % h) + h) % h, Y1 = (Y0 + 1) % h;
  for (let c = 0; c < 4; c++) {
    const a = data[(Y0 * w + X0) * 4 + c], b = data[(Y0 * w + X1) * 4 + c], d = data[(Y1 * w + X0) * 4 + c], e = data[(Y1 * w + X1) * 4 + c];
    o[c] = (a * (1 - ax) + b * ax) * (1 - ay) + (d * (1 - ax) + e * ax) * ay;
  }
  return o;
}

/** Empty texels take the mean of their covered neighbours, `rings` times. */
export function dilate(W, H, cover, images, rings = 4) {
  let cov = cover.slice();
  for (let r = 0; r < rings; r++) {
    const next = cov.slice();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (cov[i]) continue;
        let n = 0;
        const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
        for (const j of nb) if (j >= 0 && cov[j]) n++;
        if (!n) continue;
        for (const im of images) {
          if (!im) continue;
          for (let c = 0; c < 4; c++) {
            let s = 0;
            for (const j of nb) if (j >= 0 && cov[j]) s += im[j * 4 + c];
            im[i * 4 + c] = s / n;
          }
        }
        next[i] = 1;
      }
    cov = next;
  }
  return cov;
}

export function bakeFrom(lo, src, { size = 1024, normal = true, images = [], crease = 35, maxDist = null, onProgress = () => {} } = {}) {
  if (!lo.uv) throw new Error('bakeFrom: the new mesh has no uv');
  const W = size, H = size, N = W * H;
  const { mn, mx } = boundsOf(src.pos);
  const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
  const reach = maxDist ?? diag * 0.08;
  const G = new TriGrid(src.pos, src.idx);
  const SN = cornerNormals(src.pos, src.idx, weldNearby(src.pos, diag * 1e-6), crease);
  const LN = cornerNormals(lo.pos, lo.idx, weldNearby(lo.pos, diag * 1e-6), crease);
  const nrm = normal ? new Uint8ClampedArray(N * 4) : null;
  // the slots asked for: an image a slot (src's regions' images looked up by the nearest face's region)
  const slots = {};
  const bySlot = new Map();
  for (const im of images) {
    if (!im?.data || !im.w || !im.h) continue;
    if (!bySlot.has(im.slot)) bySlot.set(im.slot, new Map());
    bySlot.get(im.slot).set(im.region ?? -1, im);
  }
  for (const s of bySlot.keys()) slots[s] = new Uint8ClampedArray(N * 4);
  const fallback = (slot, region) => {
    if (slot === 'map') {
      const c = String(src.regions?.[region]?.color ?? '#9a9a9a');
      return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 255];
    }
    return SLOT_NEUTRAL[slot] ?? [128, 128, 128, 255];
  };
  const cover = new Uint8Array(N);
  const P = lo.pos, I = lo.idx, U = lo.uv;
  const nt = I.length / 3;
  const hit = {};
  const px = [0, 0, 0, 0];
  for (let t = 0; t < nt; t++) {
    if (t % 2000 === 0) onProgress(t / nt, 'baking');
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    // uv in texels (x right, y down)
    const ax = U[a * 2] * W, ay = (1 - U[a * 2 + 1]) * H, bx = U[b * 2] * W, by = (1 - U[b * 2 + 1]) * H, cx = U[c * 2] * W, cy = (1 - U[c * 2 + 1]) * H;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-12) continue;
    // the tangent frame: dP/du, dP/dv
    const du1 = U[b * 2] - U[a * 2], dv1 = U[b * 2 + 1] - U[a * 2 + 1], du2 = U[c * 2] - U[a * 2], dv2 = U[c * 2 + 1] - U[a * 2 + 1];
    const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]];
    const e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    const r = du1 * dv2 - du2 * dv1;
    if (Math.abs(r) < 1e-20) continue;
    const Tu = [0, 1, 2].map((k) => (e1[k] * dv2 - e2[k] * dv1) / r);
    const Tv = [0, 1, 2].map((k) => (e2[k] * du1 - e1[k] * du2) / r);
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const qx = x + 0.5, qy = y + 0.5;
        let wa = ((by - cy) * (qx - cx) + (cx - bx) * (qy - cy)) / den;
        let wb = ((cy - ay) * (qx - cx) + (ax - cx) * (qy - cy)) / den;
        let wc = 1 - wa - wb;
        // (a little past the rim: the texels its edges half cover)
        const tol = -0.5 / Math.max(1, Math.sqrt(Math.abs(den)));
        if (wa < tol || wb < tol || wc < tol) continue;
        const i = y * W + x;
        if (cover[i] === 2) continue;
        const inside = wa >= 0 && wb >= 0 && wc >= 0;
        if (!inside && cover[i]) continue;
        wa = Math.max(0, wa);
        wb = Math.max(0, wb);
        wc = Math.max(0, wc);
        const s = wa + wb + wc;
        (wa /= s), (wb /= s), (wc /= s);
        const X = P[a * 3] * wa + P[b * 3] * wb + P[c * 3] * wc;
        const Y = P[a * 3 + 1] * wa + P[b * 3 + 1] * wb + P[c * 3 + 1] * wc;
        const Z = P[a * 3 + 2] * wa + P[b * 3 + 2] * wb + P[c * 3 + 2] * wc;
        if (!G.closest(X, Y, Z, reach, hit)) continue;
        cover[i] = inside ? 2 : 1;
        const st = hit.t;
        if (nrm) {
          // the original's normal there, in the new surface's frame
          let sx = 0, sy = 0, sz = 0;
          const B = [hit.b0, hit.b1, hit.b2];
          for (let k = 0; k < 3; k++) (sx += SN[st * 9 + k * 3] * B[k]), (sy += SN[st * 9 + k * 3 + 1] * B[k]), (sz += SN[st * 9 + k * 3 + 2] * B[k]);
          let nx = LN[t * 9] * wa + LN[t * 9 + 3] * wb + LN[t * 9 + 6] * wc;
          let ny = LN[t * 9 + 1] * wa + LN[t * 9 + 4] * wb + LN[t * 9 + 7] * wc;
          let nz = LN[t * 9 + 2] * wa + LN[t * 9 + 5] * wb + LN[t * 9 + 8] * wc;
          const nl = Math.hypot(nx, ny, nz) || 1;
          (nx /= nl), (ny /= nl), (nz /= nl);
          // (three.js's frame without tangents: dP/du and dP/dv upright to n, scaled by the longer)
          const du = Tu[0] * nx + Tu[1] * ny + Tu[2] * nz, dv = Tv[0] * nx + Tv[1] * ny + Tv[2] * nz;
          const tx = Tu[0] - nx * du, ty = Tu[1] - ny * du, tz = Tu[2] - nz * du;
          const bx2 = Tv[0] - nx * dv, by2 = Tv[1] - ny * dv, bz2 = Tv[2] - nz * dv;
          const sc = 1 / Math.sqrt(Math.max(tx * tx + ty * ty + tz * tz, bx2 * bx2 + by2 * by2 + bz2 * bz2, 1e-30));
          // solve [T B N] (x y z) = s
          const m00 = tx * sc, m10 = ty * sc, m20 = tz * sc, m01 = bx2 * sc, m11 = by2 * sc, m21 = bz2 * sc, m02 = nx, m12 = ny, m22 = nz;
          const det = m00 * (m11 * m22 - m12 * m21) - m01 * (m10 * m22 - m12 * m20) + m02 * (m10 * m21 - m11 * m20);
          let ox = 0, oy = 0, oz = 1;
          if (Math.abs(det) > 1e-12) {
            ox = (sx * (m11 * m22 - m12 * m21) - m01 * (sy * m22 - m12 * sz) + m02 * (sy * m21 - m11 * sz)) / det;
            oy = (m00 * (sy * m22 - m12 * sz) - sx * (m10 * m22 - m12 * m20) + m02 * (m10 * sz - sy * m20)) / det;
            oz = (m00 * (m11 * sz - sy * m21) - m01 * (m10 * sz - sy * m20) + sx * (m10 * m21 - m11 * m20)) / det;
          }
          if (oz < 0.05) oz = 0.05;
          const ol = Math.hypot(ox, oy, oz) || 1;
          nrm[i * 4] = Math.round(((ox / ol) * 0.5 + 0.5) * 255);
          nrm[i * 4 + 1] = Math.round(((oy / ol) * 0.5 + 0.5) * 255);
          nrm[i * 4 + 2] = Math.round(((oz / ol) * 0.5 + 0.5) * 255);
          nrm[i * 4 + 3] = 255;
        }
        if (bySlot.size) {
          const sr = src.reg?.[st] ?? 0;
          const sa = src.idx[st * 3], sb = src.idx[st * 3 + 1], sc2 = src.idx[st * 3 + 2];
          const su = src.uv ? src.uv[sa * 2] * hit.b0 + src.uv[sb * 2] * hit.b1 + src.uv[sc2 * 2] * hit.b2 : 0;
          const sv = src.uv ? src.uv[sa * 2 + 1] * hit.b0 + src.uv[sb * 2 + 1] * hit.b1 + src.uv[sc2 * 2 + 1] * hit.b2 : 0;
          for (const [slot, M] of bySlot) {
            const im = M.get(sr) ?? M.get(-1);
            const o = slots[slot];
            if (im && src.uv) sample(im, su, sv, px);
            else {
              const f = fallback(slot, sr);
              (px[0] = f[0]), (px[1] = f[1]), (px[2] = f[2]), (px[3] = f[3]);
            }
            o[i * 4] = px[0];
            o[i * 4 + 1] = px[1];
            o[i * 4 + 2] = px[2];
            o[i * 4 + 3] = 255;
          }
        }
      }
  }
  onProgress(0.97, 'padding');
  const pad = Math.max(2, Math.round(size / 128));
  const all = [nrm, ...Object.values(slots)];
  const cov = dilate(W, H, Uint8Array.from(cover, (c) => (c ? 1 : 0)), all, pad);
  // (what no island reached: a flat normal, the slot's neutral)
  for (let i = 0; i < N; i++) {
    if (cov[i]) continue;
    if (nrm) (nrm[i * 4] = 128), (nrm[i * 4 + 1] = 128), (nrm[i * 4 + 2] = 255), (nrm[i * 4 + 3] = 255);
    for (const [slot, o] of Object.entries(slots)) {
      const f = fallback(slot, 0);
      o.set(f, i * 4);
    }
  }
  return { size, normal: nrm, slots, cover };
}
