/**
 * Detail baked down the LOD ladder (FEAT-464; docs/engine/rendering/model-pipeline.md#detail-baked-into-the-lighter-rungs;
 * numbers: src/files/rules/lodBake.json). Plain JS, no three.js: the model pipeline (scripts/optimizeModels.mjs, through
 * objects/library.js saveLod) runs it offline in node, the Objects editor can in a page.
 *
 * A lighter rung (a decimated, remeshed or billboard level) loses what its triangles cannot carry: a brick's edge, a
 * board's grain, the chipped paint along an edge. Here the full mesh is projected onto the rung and written into maps
 * of the rung's own atlas, so a far rung still looks like the full object:
 *
 *   withAtlas(rung, { angle })        the rung with its own atlas as uv1 (objects/uv.js smart; its own uv, colours and
 *                                     regions kept): → the mesh, its uvScale (m a uv unit)
 *   bakeRung(high, rung, opts)        → { mesh (uv1 on it), size, uvScale, height, cutout, images: { normal, orh, color } }
 *     normal   the full mesh's normal in the rung's tangent space (x along u, y along v, z out: as objects/bake.js)
 *     orh      R occlusion of the full mesh (rays out over its hemisphere), G roughness where wear lies, B height (the
 *              full surface over the rung's along its normal, 0.5 on it, 0..1 over ±height m)
 *     color    the full mesh's colour (its region's, its vertex colours, its region's map where it can be read here) with
 *              the edge decals' wear over it; A the wear's cover (a billboard: whether the object is there at all)
 *   For each texel of the rung: a ray from the cage (cageOffset out along the rung's normal) in along it, up to
 *   rayDistance past the surface, sphere-traced against the full mesh (objects/meshQuery.js TriGrid: an unsigned
 *   distance, never stepping past a surface); missing, the nearest point within rayDistance. A billboard's card is
 *   seen along its own normal from outside the object (an impostor: the side of the object that card faces).
 *   The object's edge decals (FEAT-366, objects/edgeDecals.js: its regions' edge-decal layers, else its entry's parts'
 *   of the same name) are found at the full mesh's point and laid over: the atlas's colour by its alpha and the layer's
 *   tint and opacity, its roughness, its relief bending the normal. Live decals (blood, bullet marks) are never here.
 *   rungLook(k, n, method)            how rung k (1-based) of n is drawn: { mode: 'pom' | 'normal' | 'baked', steps }
 *   bakedFiles(file, B)               its maps as PNG files ({ name, data }) and the level's `bake` record (objects/lod.js
 *                                     normalizeBake): <rung>.normal.png, <rung>.orh.png, <rung>.color.png beside it
 */
import RULES from '../files/rules/lodBake.json' with { type: 'json' };
import { TriGrid, cornerNormals, weldNearby, boundsOf, faceNormals } from './meshQuery.js';
import { unwrap } from './uv.js';
import { dilate, sample } from './bake.js';
import { edgeAtlas, edgeStrips, edgeLayersOf, mergeStrips } from './edgeDecals.js';

export const LOD_BAKE = RULES;

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const hexLin = (h) => {
  const v = parseInt(String(h ?? '#9a9a9a').replace('#', ''), 16);
  const x = Number.isFinite(v) ? v : 0x9a9a9a;
  return [lin(((x >> 16) & 255) / 255), lin(((x >> 8) & 255) / 255), lin((x & 255) / 255)];
};

/** How rung k (1 the first lighter one) of a ladder of n is drawn: { mode, steps } (the farthest: look.last; a billboard: baked). */
export function rungLook(k, n, method = null, R = RULES) {
  const L = R.look;
  if (method === 'billboard' || k >= n) return { mode: method === 'billboard' ? 'baked' : L.last, steps: 0 };
  const r = L.rungs[Math.max(0, Math.min(L.rungs.length - 1, k - 1))] ?? { mode: 'normal' };
  return { mode: r.mode, steps: r.mode === 'pom' ? Math.max(0, Math.min(L.pom.maxSteps, r.steps | 0)) : 0 };
}
/** The bake's texture size for rung k (1-based). */
export const rungSize = (k, method = null, R = RULES) => (method === 'billboard' ? R.bake.billboard : R.bake.size[Math.max(0, Math.min(R.bake.size.length - 1, k - 1))]);

/** The rung with its own atlas as uv1 (its own uv, colours and regions kept): { ...mesh, uv1, uvScale }. */
export function withAtlas(mesh, { angle = RULES.bake.uvAngle } = {}) {
  const nv = mesh.pos.length / 3;
  // (each vertex tagged with its number in its colour, which the unwrap carries to its twins)
  const tag = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++) tag[v * 3] = v;
  const U = unwrap({ pos: mesh.pos, idx: mesh.idx, reg: mesh.reg, regions: mesh.regions, col: tag, uv: null }, 'smart', { angle });
  const n = U.pos.length / 3;
  const from = new Int32Array(n);
  for (let j = 0; j < n; j++) from[j] = Math.round(U.col[j * 3]);
  const pick = (A, c) => {
    if (!A) return null;
    const out = new Float32Array(n * c);
    for (let j = 0; j < n; j++) for (let q = 0; q < c; q++) out[j * c + q] = A[from[j] * c + q];
    return out;
  };
  // (m a uv unit: the charts are laid flat at one scale, so the 3D edges over the uv's)
  let L3 = 0, L2 = 0;
  for (let t = 0; t < U.idx.length / 3; t++)
    for (let k = 0; k < 3; k++) {
      const a = U.idx[t * 3 + k], b = U.idx[t * 3 + ((k + 1) % 3)];
      L3 += Math.hypot(U.pos[a * 3] - U.pos[b * 3], U.pos[a * 3 + 1] - U.pos[b * 3 + 1], U.pos[a * 3 + 2] - U.pos[b * 3 + 2]);
      L2 += Math.hypot(U.uv[a * 2] - U.uv[b * 2], U.uv[a * 2 + 1] - U.uv[b * 2 + 1]);
    }
  const out = { ...mesh, pos: U.pos, idx: U.idx, reg: U.reg, regions: mesh.regions, uv: pick(mesh.uv, 2), col: pick(mesh.col, 3), uv1: U.uv, uvScale: L2 > 0 ? L3 / L2 : 1 };
  delete out.base;
  delete out.nrm;
  return out;
}

/**
 * Along a ray (unit d) from o, the first point of the mesh within tmax: sphere-traced by the nearest distance (never past
 * a surface; accept(t): only the triangles it passes, when given). → the distance (hit filled as TriGrid.closest's), or -1.
 */
export function traceRay(G, ox, oy, oz, dx, dy, dz, tmax, eps, maxSteps, hit, accept = null) {
  let t = 0;
  for (let s = 0; s < maxSteps && t <= tmax; s++) {
    if (!G.closest(ox + dx * t, oy + dy * t, oz + dz * t, tmax - t + eps, hit, accept)) return -1;
    const d = Math.sqrt(hit.d2);
    if (d <= eps) return t;
    t += d;
  }
  return -1;
}

/** The fixed cosine-weighted directions over a hemisphere (z up): n of them (a golden-angle spiral). */
function hemisphere(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt((i + 0.5) / n), a = i * 2.399963229728653;
    out.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(Math.max(0, 1 - r * r))]);
  }
  return out;
}
const hash2 = (x, y) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** The full mesh's edge decals as strips (its regions' layers, else its parts' of the same name): null none. */
export function highDecals(high, parts = null) {
  const byName = new Map((parts ?? []).map((p) => [String(p?.name ?? '').replace(/^object \/ /, ''), p]));
  const list = [];
  (high.regions ?? []).forEach((r, k) => {
    const own = edgeLayersOf(r);
    const L = own.length ? own : edgeLayersOf(byName.get(String(r?.name ?? '').replace(/^object \/ /, '')));
    for (const l of L) list.push(edgeStrips(high, l.edge, { region: k, strokes: l.mask?.strokes ?? null, tint: l.color, opacity: l.opacity ?? 1 }));
  });
  return mergeStrips(list);
}

/**
 * The full mesh (high) baked into a lighter rung (see the top of this file). opts: { size, method (the rung's: a
 * billboard is seen along its cards), parts (the entry's parts: their edge-decal layers), images (the full mesh's
 * decoded maps, objects/remesh.js decodeImages: [{ slot: 'map', region, w, h, data }]), rules, onProgress }.
 */
export function bakeRung(high, rung, { size = 256, method = null, parts = null, images = [], rules = RULES, onProgress = () => {} } = {}) {
  const B = rules.bake;
  const lo = rung.uv1 ? rung : withAtlas(rung, { angle: B.uvAngle });
  const W = size, H = size, N = W * H;
  const { mn, mx } = boundsOf(high.pos);
  const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
  const card = method === 'billboard';
  const cage = B.cageOffset * diag, reach = B.rayDistance * diag, eps = diag * 2e-4;
  const aoD = B.ao.distance * diag, aoS = B.ao.start * diag, dirs = hemisphere(Math.max(0, B.ao.samples | 0));
  const G = new TriGrid(high.pos, high.idx);
  // (only the full mesh's faces turned towards the rung's normal are its surface there: at a texel on an edge of the
  // rung, its point on the full mesh's edge too, the face round the corner is as near and must not be taken)
  const FN = faceNormals(high.pos, high.idx);
  let fx = 0, fy = 0, fz = 1;
  const facing = (t) => FN[t * 3] * fx + FN[t * 3 + 1] * fy + FN[t * 3 + 2] * fz > 1e-3;
  const SN = cornerNormals(high.pos, high.idx, weldNearby(high.pos, diag * 1e-6), 35);
  const LN = cornerNormals(lo.pos, lo.idx, weldNearby(lo.pos, diag * 1e-6), 35);
  // the edge decals: their strips (a grid to find them), the atlas they draw
  const S = highDecals(high, parts);
  const SG = S ? new TriGrid(S.pos, S.idx) : null;
  const A = S ? edgeAtlas() : null;
  const maps = new Map((images ?? []).filter((im) => im?.slot === 'map' && im.data).map((im) => [im.region ?? -1, im]));
  const regionLin = (high.regions ?? []).map((r) => hexLin(r?.color));
  const nrm = new Uint8ClampedArray(N * 4), orh = new Uint8ClampedArray(N * 4), col = new Uint8ClampedArray(N * 4);
  const cover = new Uint8Array(N);
  const P = lo.pos, I = lo.idx, U = lo.uv1;
  const nt = I.length / 3;
  const hit = {}, h2 = {}, sh = {};
  const px = [0, 0, 0, 0];
  for (let t = 0; t < nt; t++) {
    if (t % 500 === 0) onProgress(t / nt, 'baking');
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    const ax = U[a * 2] * W, ay = (1 - U[a * 2 + 1]) * H, bx = U[b * 2] * W, by = (1 - U[b * 2 + 1]) * H, cx = U[c * 2] * W, cy = (1 - U[c * 2 + 1]) * H;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-12) continue;
    const du1 = U[b * 2] - U[a * 2], dv1 = U[b * 2 + 1] - U[a * 2 + 1], du2 = U[c * 2] - U[a * 2], dv2 = U[c * 2 + 1] - U[a * 2 + 1];
    const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]];
    const e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    const r = du1 * dv2 - du2 * dv1;
    if (Math.abs(r) < 1e-20) continue;
    const Tu = [0, 1, 2].map((k) => (e1[k] * dv2 - e2[k] * dv1) / r);
    const Tv = [0, 1, 2].map((k) => (e2[k] * du1 - e1[k] * du2) / r);
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    const tol = -0.5 / Math.max(1, Math.sqrt(Math.abs(den)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const qx = x + 0.5, qy = y + 0.5;
        let wa = ((by - cy) * (qx - cx) + (cx - bx) * (qy - cy)) / den;
        let wb = ((cy - ay) * (qx - cx) + (ax - cx) * (qy - cy)) / den;
        let wc = 1 - wa - wb;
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
        let nx = LN[t * 9] * wa + LN[t * 9 + 3] * wb + LN[t * 9 + 6] * wc;
        let ny = LN[t * 9 + 1] * wa + LN[t * 9 + 4] * wb + LN[t * 9 + 7] * wc;
        let nz = LN[t * 9 + 2] * wa + LN[t * 9 + 5] * wb + LN[t * 9 + 8] * wc;
        const nl = Math.hypot(nx, ny, nz) || 1;
        (nx /= nl), (ny /= nl), (nz /= nl);
        // the full mesh there: in from the cage along the rung's normal (a card: from outside the object)
        const far = card ? diag : cage;
        (fx = nx), (fy = ny), (fz = nz);
        let d = traceRay(G, X + nx * far, Y + ny * far, Z + nz * far, -nx, -ny, -nz, far + (card ? diag : reach), eps, B.maxSteps, hit, facing);
        let HX, HY, HZ;
        if (d >= 0) (HX = X + nx * (far - d)), (HY = Y + ny * (far - d)), (HZ = Z + nz * (far - d));
        else if (!card && (G.closest(X, Y, Z, reach, hit, facing) || G.closest(X, Y, Z, reach, hit))) (HX = hit.x), (HY = hit.y), (HZ = hit.z);
        else {
          // (nothing there: a card's empty texel stays clear, a rung's is grown over by its neighbours)
          if (card && inside) {
            cover[i] = 2;
            nrm.set([128, 128, 255, 255], i * 4);
            orh.set([255, 255, 128, 255], i * 4);
            col.set([0, 0, 0, 0], i * 4);
          }
          continue;
        }
        cover[i] = inside ? 2 : 1;
        const st = hit.t;
        // the full mesh's normal there
        let sx = 0, sy = 0, sz = 0;
        const Bc = [hit.b0, hit.b1, hit.b2];
        for (let k = 0; k < 3; k++) (sx += SN[st * 9 + k * 3] * Bc[k]), (sy += SN[st * 9 + k * 3 + 1] * Bc[k]), (sz += SN[st * 9 + k * 3 + 2] * Bc[k]);
        let sl = Math.hypot(sx, sy, sz) || 1;
        (sx /= sl), (sy /= sl), (sz /= sl);
        // its colour: the region's, its vertex colours, its map where read here (linear)
        const sr = high.reg?.[st] ?? 0;
        let cr = regionLin[sr]?.[0] ?? 0.3, cg = regionLin[sr]?.[1] ?? 0.3, cb = regionLin[sr]?.[2] ?? 0.3;
        const ia = high.idx[st * 3], ib = high.idx[st * 3 + 1], ic = high.idx[st * 3 + 2];
        if (high.col) {
          cr *= high.col[ia * 3] * Bc[0] + high.col[ib * 3] * Bc[1] + high.col[ic * 3] * Bc[2];
          cg *= high.col[ia * 3 + 1] * Bc[0] + high.col[ib * 3 + 1] * Bc[1] + high.col[ic * 3 + 1] * Bc[2];
          cb *= high.col[ia * 3 + 2] * Bc[0] + high.col[ib * 3 + 2] * Bc[1] + high.col[ic * 3 + 2] * Bc[2];
        }
        const im = high.uv ? maps.get(sr) ?? maps.get(-1) : null;
        if (im) {
          const T = high.regions?.[sr]?.tex;
          const rp = T?.repeat ?? [1, 1], of = T?.offset ?? [0, 0];
          const su = (high.uv[ia * 2] * Bc[0] + high.uv[ib * 2] * Bc[1] + high.uv[ic * 2] * Bc[2]) * rp[0] + of[0];
          const sv = (high.uv[ia * 2 + 1] * Bc[0] + high.uv[ib * 2 + 1] * Bc[1] + high.uv[ic * 2 + 1] * Bc[2]) * rp[1] + of[1];
          sample(im, su, sv, px);
          (cr *= lin(px[0] / 255)), (cg *= lin(px[1] / 255)), (cb *= lin(px[2] / 255));
        }
        // the edge decals at that point: the atlas's colour, roughness and relief by its alpha × the layer's
        let wear = 0, rough = 1;
        if (SG && SG.closest(HX, HY, HZ, rules.bake.decals.reach, sh)) {
          const q = sh.t, qa = S.idx[q * 3], qb = S.idx[q * 3 + 1], qc = S.idx[q * 3 + 2];
          const Q = [sh.b0, sh.b1, sh.b2];
          const u = S.uv[qa * 2] * Q[0] + S.uv[qb * 2] * Q[1] + S.uv[qc * 2] * Q[2];
          const v = S.uv[qa * 2 + 1] * Q[0] + S.uv[qb * 2 + 1] * Q[1] + S.uv[qc * 2 + 1] * Q[2];
          const tint = [0, 1, 2, 3].map((k) => S.col[qa * 4 + k] * Q[0] + S.col[qb * 4 + k] * Q[1] + S.col[qc * 4 + k] * Q[2]);
          // (the atlas: rows from the top, v 0 the first; tiling along u, clamped across)
          const ix = ((Math.floor(u * A.w) % A.w) + A.w) % A.w, iy = Math.max(0, Math.min(A.h - 1, Math.floor(v * A.h)));
          const j = (iy * A.w + ix) * 4;
          wear = (A.color[j + 3] / 255) * tint[3];
          if (wear > 0.002) {
            cr += (lin(A.color[j] / 255) * tint[0] - cr) * wear;
            cg += (lin(A.color[j + 1] / 255) * tint[1] - cg) * wear;
            cb += (lin(A.color[j + 2] / 255) * tint[2] - cb) * wear;
            rough = A.packed[j + 1] / 255;
            // its relief: the atlas's normal in the strip's frame (u along the edge, v across), bent into the full mesh's
            const ex = A.normal[j] / 127.5 - 1, ey = A.normal[j + 1] / 127.5 - 1;
            const SP = S.pos;
            const f1 = [SP[qb * 3] - SP[qa * 3], SP[qb * 3 + 1] - SP[qa * 3 + 1], SP[qb * 3 + 2] - SP[qa * 3 + 2]];
            const f2 = [SP[qc * 3] - SP[qa * 3], SP[qc * 3 + 1] - SP[qa * 3 + 1], SP[qc * 3 + 2] - SP[qa * 3 + 2]];
            const g1u = S.uv[qb * 2] - S.uv[qa * 2], g1v = S.uv[qb * 2 + 1] - S.uv[qa * 2 + 1], g2u = S.uv[qc * 2] - S.uv[qa * 2], g2v = S.uv[qc * 2 + 1] - S.uv[qa * 2 + 1];
            const rr = g1u * g2v - g2u * g1v;
            if (Math.abs(rr) > 1e-20) {
              const tu = [0, 1, 2].map((k) => (f1[k] * g2v - f2[k] * g1v) / rr), tv = [0, 1, 2].map((k) => (f2[k] * g1u - f1[k] * g2u) / rr);
              const lu = Math.hypot(...tu) || 1, lv = Math.hypot(...tv) || 1;
              sx += (tu[0] / lu) * ex * wear + (tv[0] / lv) * ey * wear;
              sy += (tu[1] / lu) * ex * wear + (tv[1] / lv) * ey * wear;
              sz += (tu[2] / lu) * ex * wear + (tv[2] / lv) * ey * wear;
              sl = Math.hypot(sx, sy, sz) || 1;
              (sx /= sl), (sy /= sl), (sz /= sl);
            }
          } else wear = 0;
        }
        // the full mesh's normal in the rung's tangent frame (three.js's without tangents: dP/du, dP/dv upright to n)
        const du = Tu[0] * nx + Tu[1] * ny + Tu[2] * nz, dv = Tv[0] * nx + Tv[1] * ny + Tv[2] * nz;
        const tx = Tu[0] - nx * du, ty = Tu[1] - ny * du, tz = Tu[2] - nz * du;
        const bx2 = Tv[0] - nx * dv, by2 = Tv[1] - ny * dv, bz2 = Tv[2] - nz * dv;
        const sc = 1 / Math.sqrt(Math.max(tx * tx + ty * ty + tz * tz, bx2 * bx2 + by2 * by2 + bz2 * bz2, 1e-30));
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
        // the occlusion: rays out over the full mesh's hemisphere there (a fixed pattern, turned by the texel)
        let ao = 1;
        if (dirs.length) {
          const up = Math.abs(sy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
          let t1 = [up[1] * sz - up[2] * sy, up[2] * sx - up[0] * sz, up[0] * sy - up[1] * sx];
          const tl = Math.hypot(...t1) || 1;
          t1 = t1.map((v) => v / tl);
          const t2 = [sy * t1[2] - sz * t1[1], sz * t1[0] - sx * t1[2], sx * t1[1] - sy * t1[0]];
          const rot = hash2(x, y) * Math.PI * 2, cr2 = Math.cos(rot), sr2 = Math.sin(rot);
          const ox0 = HX + sx * aoS, oy0 = HY + sy * aoS, oz0 = HZ + sz * aoS;
          let shut = 0;
          for (const [lx, ly, lz] of dirs) {
            const rx = lx * cr2 - ly * sr2, ry = lx * sr2 + ly * cr2;
            const Dx = t1[0] * rx + t2[0] * ry + sx * lz, Dy = t1[1] * rx + t2[1] * ry + sy * lz, Dz = t1[2] * rx + t2[2] * ry + sz * lz;
            if (traceRay(G, ox0, oy0, oz0, Dx, Dy, Dz, aoD, eps, B.maxSteps >> 1, h2) >= 0) shut++;
          }
          ao = 1 - B.ao.strength * (shut / dirs.length);
        }
        // the height: the full surface over the rung's along its normal, ±cage over 0..1 (a card: flat)
        const hgt = card ? 0 : Math.max(-cage, Math.min(cage, (HX - X) * nx + (HY - Y) * ny + (HZ - Z) * nz));
        orh[i * 4] = Math.round(ao * 255);
        orh[i * 4 + 1] = Math.round(rough * 255);
        orh[i * 4 + 2] = Math.round((0.5 + (cage > 0 ? hgt / (2 * cage) : 0)) * 255);
        orh[i * 4 + 3] = 255;
        col[i * 4] = Math.round(srgb(Math.min(1, cr)) * 255);
        col[i * 4 + 1] = Math.round(srgb(Math.min(1, cg)) * 255);
        col[i * 4 + 2] = Math.round(srgb(Math.min(1, cb)) * 255);
        // (A: the wear's cover; a card's: the object there)
        col[i * 4 + 3] = card ? 255 : Math.round(wear * 255);
      }
  }
  onProgress(0.97, 'padding');
  // (a card's clear texels are kept clear: only what the object covers is grown)
  const grown = Uint8Array.from(cover, (c, i) => (c && !(card && col[i * 4 + 3] === 0) ? 1 : 0));
  const cov = dilate(W, H, grown, card ? [nrm, orh] : [nrm, orh, col], B.padding);
  for (let i = 0; i < N; i++) {
    if (cov[i]) continue;
    nrm.set([128, 128, 255, 255], i * 4);
    orh.set([255, 255, 128, 255], i * 4);
    if (!card || !cover[i]) col.set(card ? [0, 0, 0, 0] : [154, 154, 154, 0], i * 4);
  }
  if (card) for (let i = 0; i < N; i++) if (!cover[i] || col[i * 4 + 3] === 0) col.set([col[i * 4], col[i * 4 + 1], col[i * 4 + 2], 0], i * 4);
  onProgress(1, 'done');
  return { mesh: lo, size, uvScale: lo.uvScale ?? 1, height: cage, cutout: card, images: { normal: nrm, orh, color: col } };
}

/** A baked rung's maps as PNG files beside its .glb, and its level's bake record. → { files: [{ name, data }], bake }. */
export async function bakedFiles(file, B) {
  // (the encoder when it is wanted: a page that only draws the rungs, render/lodDetail.js, does not load it)
  const { encodePng } = await import('./materialLayers.js');
  const base = String(file).replace(/\.glb$/i, '');
  const names = { normal: `${base}.normal.png`, orh: `${base}.orh.png`, color: `${base}.color.png` };
  const files = [
    { name: names.normal, data: await encodePng(B.images.normal, B.size, B.size) },
    { name: names.orh, data: await encodePng(B.images.orh, B.size, B.size) },
    { name: names.color, data: await encodePng(B.images.color, B.size, B.size, { alpha: true }) },
  ];
  const r4 = (v) => Math.round(v * 1e5) / 1e5;
  return { files, bake: { size: B.size, ...names, uvScale: r4(B.uvScale), height: r4(B.height), ...(B.cutout ? { cutout: true } : {}) } };
}

/** The bake files of a ladder (their names: <rung>.normal.png, .orh.png, .color.png). */
export const isBakeFile = (name) => /^lod\d+\.(normal|orh|color)\.png$/i.test(String(name));
