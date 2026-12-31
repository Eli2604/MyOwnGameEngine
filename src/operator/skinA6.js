/**
 * Skin and eyes (FEAT-341, AAA A6), on the operator's one program (operator/shader.js) and MakeHuman's eyes
 * (operator/mhEyesTeeth.js): no new material, chunks spliced into the existing ones at named anchors (each checked:
 * a patch whose anchor is gone throws, test/skinA6.test.js). Its numbers: src/files/rules/skin.json; its switches by
 * tier: render/quality.js figureLadder (skinShade, eyeShade, sss), read at run time (a number, never a shader).
 *
 *  - pre-integrated diffuse (Penner): the light a curved patch of skin scatters back by N.L and the curvature, a small
 *    table made here from the skin's diffusion profile (preIntegratedTable); each vertex's curvature baked from the mesh
 *    (bakeCurvature: the ICT head's aCurv), a fallback where a mesh has none. Replaces the GJ wrap (kept at skinShade 0);
 *  - two specular lobes on skin (skinShade 2);
 *  - pores by region (forehead, cheeks, nose, chin) at the close rung (skinShade 3), procedural (the plan's D4);
 *  - the wrinkles' expression share per side (operator/faceWrinkles.js foldWeights: uWrk, three vec4s, his own; WP-FACEFOLDS);
 *  - the eye: the cornea's highlight and the limbal ring by the view's angle (eyeShade 1); the iris refracted through the
 *    cornea (a parallax by its depth), the lids' occlusion on the ball's reflections, a wet line on the lower lid (2);
 *  - the frame's skin pixels marked for the separable SSS (render/skinSSS.js, sss > 0: high and ultra), with their
 *    specular's share so the pass keeps the highlight out of the blur (WP-SKIN7);
 *  - the light through the thin parts (ears, nostrils) when backlit, by each vertex's baked thinness (WP-SKIN7);
 *  - the skin's micro-detail map under it all (WP-SKINMAPS, FEAT-494; skin.json detail): a tiling height, cavity and
 *    roughness map (assets/textures/skinDetail/detail.png, scripts/bakeSkinDetail.mjs) projected three ways on the skin at
 *    rest, its scale and depth by region, two octaves; in the procedural pores' place where it is on and loaded (uA6.w).
 *
 *   preIntegratedTable(R, G)          → Float32Array w × h × 3 (pure: the tests)
 *   preIntTexture()                   → the table as a DataTexture (made once)
 *   vertexCurvature(pos, nrm, idx)    → |mean curvature| a vertex (1/m)
 *   bakeCurvature(pos, nrm, idx)      → the same smoothed once over the neighbours and clamped to the table's
 *   bakeThin(pos, nrm, ids)           → each vertex's thinness 0..1 for the light through it (WP-SKIN7: ears, nostrils)
 *   bakeThinRay(pos, nrm, idx, ids)   → the same by rays on the triangles (WP-SKINTONE; finer on the ears' rims, the lids, the lips; too slow at load)
 *   bakeSkin(pos, nrm, idx, ids)      → aCurv: (curvature, thinness) a vertex (the ICT head, his own meshes: rig.js)
 *   skinTier(ladder, sssOn)           → [skinShade, eyeShade, mask on, the detail map's octaves] (uA6)
 *   skinDetailMap()                   → { texture, ready, promise, url }: the micro-detail map, loaded once (the displacement may reuse it)
 *   crepeAt(region, kA)               → (WP-AGEING) the map's crêpe octave's share in a region at his skin's age (0 young)
 *   a6Uniforms()                      → { uA6, uPreInt, uWrk } for a material (uA6, uPreInt shared)
 *   patchOperatorA6({ fn, frag, light }) → the operator's chunks with A6's spliced in
 *   A6_* GLSL                         the chunks
 */
import * as THREE from 'three';
import SKIN from '../files/rules/skin.json' with { type: 'json' };
import { LIVE } from '../render/quality.js';
import { eyeUniforms, EYE_UNIFORM_NAMES, EYE_VERT_DECL, EYE_FRAG_DECL, EYE_FRAG_FN, EYE_SPLICES, EYE_MH, EYE_KEY_GLSL } from './eyeShade.js';
import { notFar, farElse, notNear } from '../render/shaderPatch.js';
import { pigmentTexture, pigmentUniform, HB_MAP_ROWS, HB_MAP_N, PIGMENT, melStep, scatterProfile } from '../render/skinPigment.js';

export const SKIN_RULES = SKIN;

/* ---------- pre-integrated diffuse ---------- */

/**
 * The pre-integrated table: for curvature c (row y: c = y/(h-1) × cMax, 1/m) and N.L (column x: -1..1), the light a ring
 * of radius 1/c scatters to its point (Penner 2011: ∫ max(cos(θ+x), 0) R(2r sin(x/2)) dx / ∫ R(2r sin(x/2)) dx), per
 * channel. Each Gaussian of the profile is integrated alone and normalised (a narrow one sampled coarsely keeps its
 * weight), then mixed by its weights in red, green and blue. Row 0 (flat) is max(N.L, 0).
 */
export function preIntegratedTable(R = SKIN.preIntegrated, G = SKIN.profile.gaussians) {
  const W = R.width, H = R.height, N = R.steps, out = new Float32Array(W * H * 3);
  const vMax = Math.max(...G.map((g) => g.v));
  const xs = new Float64Array(N), gw = G.map(() => new Float64Array(N)), gs = new Float64Array(G.length);
  for (let y = 0; y < H; y++) {
    const c = (y / (H - 1)) * R.cMax;
    const r = c > 0 ? 1000 / c : Infinity; // (mm)
    if (Number.isFinite(r)) {
      // (the ring's arc within reach of the widest Gaussian, sampled at midpoints)
      const S = Math.min(Math.PI * r, 4 * Math.sqrt(vMax)), ds = (2 * S) / N;
      gs.fill(0);
      for (let j = 0; j < N; j++) {
        const s = -S + (j + 0.5) * ds, x = s / r, d = 2 * r * Math.sin(Math.abs(x) / 2);
        xs[j] = x;
        G.forEach((g, i) => {
          const v = Math.exp((-d * d) / (2 * g.v)) / (2 * Math.PI * g.v);
          gw[i][j] = v;
          gs[i] += v;
        });
      }
    }
    for (let x = 0; x < W; x++) {
      const nl = (x / (W - 1)) * 2 - 1, o = (y * W + x) * 3;
      if (!Number.isFinite(r)) {
        out[o] = out[o + 1] = out[o + 2] = Math.max(nl, 0);
        continue;
      }
      const th = Math.acos(nl);
      for (let i = 0; i < G.length; i++) {
        let a = 0;
        for (let j = 0; j < N; j++) a += gw[i][j] * Math.max(Math.cos(th + xs[j]), 0);
        a /= gs[i] || 1;
        for (let ch = 0; ch < 3; ch++) out[o + ch] += G[i].rgb[ch] * a;
      }
    }
  }
  return out;
}

const PRE_TEX = new Map();
/**
 * The table as a texture (RGBA8, linear, clamped). WP-SKINTONE: one per melanin step (render/skinPigment.js melStep, scatterProfile:
 * a darker skin's profile scatters its red less far; skin.json pigment.scatter), each made once and shared by the figures of that
 * step (his own uPreInt: operator/rig.js setLooks); mel undefined: the profile as written (skin.json profile).
 */
export function preIntTexture(mel) {
  const st = Number.isFinite(mel) ? melStep(mel) : null, key = st ? st.k : -1;
  if (PRE_TEX.has(key)) return PRE_TEX.get(key);
  const R = SKIN.preIntegrated, T = preIntegratedTable(R, st ? scatterProfile(st.mel) : SKIN.profile.gaussians), d = new Uint8Array(R.width * R.height * 4);
  for (let i = 0; i < R.width * R.height; i++) {
    for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.round(Math.min(1, Math.max(0, T[i * 3 + c])) * 255);
    d[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, R.width, R.height, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  t.name = 'skin:preIntegrated' + (st ? ':' + st.k : '');
  t.needsUpdate = true;
  PRE_TEX.set(key, t);
  return t;
}

/* ---------- curvature from the mesh ---------- */

/**
 * Each vertex's |mean curvature| (1/m): over its triangles' edges (a, b) the normal curvature along each,
 * (n_b − n_a)·(p_b − p_a) / |p_b − p_a|², averaged; a vertex without an edge 0.
 */
export function vertexCurvature(pos, nrm, idx, out = new Float32Array(pos.length / 3)) {
  const n = pos.length / 3, sum = new Float64Array(n), cnt = new Uint32Array(n);
  const edge = (a, b) => {
    const dx = pos[b * 3] - pos[a * 3], dy = pos[b * 3 + 1] - pos[a * 3 + 1], dz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const l2 = dx * dx + dy * dy + dz * dz;
    if (l2 < 1e-18) return;
    const k = ((nrm[b * 3] - nrm[a * 3]) * dx + (nrm[b * 3 + 1] - nrm[a * 3 + 1]) * dy + (nrm[b * 3 + 2] - nrm[a * 3 + 2]) * dz) / l2;
    sum[a] += k;
    sum[b] += k;
    cnt[a]++;
    cnt[b]++;
  };
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    edge(a, b);
    edge(b, c);
    edge(c, a);
  }
  for (let i = 0; i < n; i++) out[i] = cnt[i] ? Math.abs(sum[i] / cnt[i]) : 0;
  return out;
}

/** The curvature baked for the shader (aCurv, 1/m): vertexCurvature smoothed once over each vertex's neighbours, within 0.5..cMax (0 is "not baked"). */
export function bakeCurvature(pos, nrm, idx, R = SKIN.preIntegrated) {
  const n = pos.length / 3, k = vertexCurvature(pos, nrm, idx), s = new Float64Array(n), c = new Uint32Array(n);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]];
    for (const a of v) for (const b of v) if (a !== b) (s[a] += k[b]), c[a]++;
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.min(R.cMax, Math.max(0.5, (k[i] + (c[i] ? s[i] / c[i] : k[i])) / 2));
  return out;
}

/**
 * Each vertex's thinness for the light through it (WP-SKIN7; skin.json transmission): its thickness the distance to the
 * nearest vertex behind it (against its normal, within a cone) whose normal faces the other way (the ear's back, the
 * nostril's inside), of the same part (ids: the eyes, lashes and teeth behind the lids and lips do not count), at most thin[1] m; → 1 at thin[0] or less, 0 at thin[1] or more (nothing found: 0). A grid of
 * cells thin[1] wide, 27 looked at a vertex.
 */
export function bakeThin(pos, nrm, ids = null, T = SKIN.transmission, idx = null) {
  if (idx) return bakeThinRay(pos, nrm, idx, ids, T);
  const n = pos.length / 3, h = T.thin[1], out = new Float32Array(n);
  const key = (x, y, z) => (x & 1023) | ((y & 1023) << 10) | ((z & 1023) << 20);
  const cells = new Map();
  for (let i = 0; i < n; i++) {
    const k = key(Math.floor(pos[i * 3] / h), Math.floor(pos[i * 3 + 1] / h), Math.floor(pos[i * 3 + 2] / h));
    let c = cells.get(k);
    if (!c) cells.set(k, (c = []));
    c.push(i);
  }
  const c2 = T.cone * T.cone, r2 = h * h, [t0, t1] = T.thin, near = [];
  // (cell by cell: its 27 cells' vertices gathered once for all of its own)
  for (const own of cells.values()) {
    const i0 = own[0], cx = Math.floor(pos[i0 * 3] / h), cy = Math.floor(pos[i0 * 3 + 1] / h), cz = Math.floor(pos[i0 * 3 + 2] / h);
    near.length = 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const c = cells.get(key(cx + dx, cy + dy, cz + dz));
          if (c) for (let q = 0; q < c.length; q++) near.push(c[q]);
        }
    for (const i of own) {
      const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2], nx = nrm[i * 3], ny = nrm[i * 3 + 1], nz = nrm[i * 3 + 2];
      let best = r2;
      const part = ids ? Math.round(ids[i]) : 0;
      for (let q = 0; q < near.length; q++) {
        const j = near[q];
        if ((ids && Math.round(ids[j]) !== part) || nx * nrm[j * 3] + ny * nrm[j * 3 + 1] + nz * nrm[j * 3 + 2] > T.facing) continue;
        const ex = pos[j * 3] - px, ey = pos[j * 3 + 1] - py, ez = pos[j * 3 + 2] - pz, d2 = ex * ex + ey * ey + ez * ez;
        const al = -(ex * nx + ey * ny + ez * nz);
        if (al <= 0 || d2 >= best || d2 - al * al > c2 * al * al) continue;
        best = d2;
      }
      out[i] = best >= r2 ? 0 : 1 - Math.min(1, Math.max(0, (Math.sqrt(best) - t0) / (t1 - t0)));
    }
  }
  return out;
}

/**
 * (WP-SKINTONE) Each vertex's thinness from the mesh's triangles: its thickness the nearest hit of a ray from it straight in (against its
 * normal) on a triangle of the same part (ids) whose vertices' normals face the other way (skin.json transmission facing), within
 * thin[1] m; → the weight as bakeThin's (1 at thin[0] or less, 0 at thin[1] or more, nothing hit 0). The rays see the ear's back and the
 * nostril's and lid's other face between the vertices, where the vertex search (bakeThin without idx) found the nearest vertex in a
 * cone, a little thicker or nothing on the ear's rim, the lids' and the lips' edges. A grid of cells thin[1] wide by the triangles'
 * middles, 27 looked at a vertex; the triangles about it skipped. only: the vertices to cast from (> 0: bakeSkin's, those the vertex
 * search found thin, the rest 0; one whose ray hits nothing keeps only's value): the rays on the whole head took ~3 s here (the vertex
 * search ~0.9 s), on the vertices the vertex search finds thin ~2 s more (most of the head's are, the eyes and mouth behind it):
 * not used at load (bakeSkin), for an offline bake.
 */
export function bakeThinRay(pos, nrm, idx, ids = null, T = SKIN.transmission, only = null) {
  const n = pos.length / 3, h = T.thin[1], [t0, t1] = T.thin, out = new Float32Array(n), nt = (idx.length / 3) | 0;
  const key = (x, y, z) => (x & 1023) | ((y & 1023) << 10) | ((z & 1023) << 20);
  const cells = new Map(), fn = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    let x = nrm[a * 3] + nrm[b * 3] + nrm[c * 3], y = nrm[a * 3 + 1] + nrm[b * 3 + 1] + nrm[c * 3 + 1], z = nrm[a * 3 + 2] + nrm[b * 3 + 2] + nrm[c * 3 + 2];
    const l = Math.hypot(x, y, z) || 1;
    (fn[t * 3] = x / l), (fn[t * 3 + 1] = y / l), (fn[t * 3 + 2] = z / l);
    const k = key(Math.floor((pos[a * 3] + pos[b * 3] + pos[c * 3]) / (3 * h)), Math.floor((pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / (3 * h)), Math.floor((pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2]) / (3 * h)));
    let L = cells.get(k);
    if (!L) cells.set(k, (L = []));
    L.push(t);
  }
  // (vertex by vertex within its cell: the 27 cells' triangles gathered once a cell; a triangle's plane passed or too far skipped
  // before the full test)
  const vc = new Map();
  for (let i = 0; i < n; i++) {
    if (only && !(only[i] > 0)) continue;
    const k = key(Math.floor(pos[i * 3] / h), Math.floor(pos[i * 3 + 1] / h), Math.floor(pos[i * 3 + 2] / h));
    let L = vc.get(k);
    if (!L) vc.set(k, (L = []));
    L.push(i);
  }
  const near = [];
  for (const own of vc.values()) {
    const i0 = own[0], cx = Math.floor(pos[i0 * 3] / h), cy = Math.floor(pos[i0 * 3 + 1] / h), cz = Math.floor(pos[i0 * 3 + 2] / h);
    near.length = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const L = cells.get(key(cx + a, cy + b, cz + c));
      if (L) for (let q = 0; q < L.length; q++) near.push(L[q]);
    }
  for (const i of own) {
    const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2], dx = -nrm[i * 3], dy = -nrm[i * 3 + 1], dz = -nrm[i * 3 + 2];
    const part = ids ? Math.round(ids[i]) : 0;
    let best = h;
    for (let q = 0; q < near.length; q++) {
      const t = near[q], A = idx[t * 3];
      const fd = -(dx * fn[t * 3] + dy * fn[t * 3 + 1] + dz * fn[t * 3 + 2]);
      if (fd > T.facing) continue;
      // (the plane through A along the triangle's normal: behind the vertex or past the best, skipped)
      const pl = ((pos[A * 3] - px) * fn[t * 3] + (pos[A * 3 + 1] - py) * fn[t * 3 + 1] + (pos[A * 3 + 2] - pz) * fn[t * 3 + 2]) / -fd;
      if (!(pl > 0 && pl < best * 1.5)) continue;
      const B = idx[t * 3 + 1], C = idx[t * 3 + 2];
      if (A === i || B === i || C === i || (ids && Math.round(ids[A]) !== part)) continue;
      // (Möller and Trumbore 1997: the ray o + s d against the triangle A B C)
      const ax = pos[A * 3], ay = pos[A * 3 + 1], az = pos[A * 3 + 2];
      const e1x = pos[B * 3] - ax, e1y = pos[B * 3 + 1] - ay, e1z = pos[B * 3 + 2] - az, e2x = pos[C * 3] - ax, e2y = pos[C * 3 + 1] - ay, e2z = pos[C * 3 + 2] - az;
      const qx = dy * e2z - dz * e2y, qy = dz * e2x - dx * e2z, qz = dx * e2y - dy * e2x, det = e1x * qx + e1y * qy + e1z * qz;
      if (Math.abs(det) < 1e-14) continue;
      const inv = 1 / det, sx = px - ax, sy = py - ay, sz = pz - az, u = (sx * qx + sy * qy + sz * qz) * inv;
      if (u < 0 || u > 1) continue;
      const rx = sy * e1z - sz * e1y, ry = sz * e1x - sx * e1z, rz = sx * e1y - sy * e1x, v = (dx * rx + dy * ry + dz * rz) * inv;
      if (v < 0 || u + v > 1) continue;
      const s = (e2x * rx + e2y * ry + e2z * rz) * inv;
      if (s > 1e-5 && s < best) best = s;
    }
    out[i] = best >= h ? (only ? only[i] : 0) : 1 - Math.min(1, Math.max(0, (best - t0) / (t1 - t0)));
  }
  }
  return out;
}

/**
 * The skin's per-vertex attribute (aCurv, 2 a vertex): the baked curvature (bakeCurvature) and thinness (bakeThin; ids each vertex's
 * part). (WP-SKINTONE: bakeThinRay measures it by rays on the triangles, but on the ICT head at load it cost ~2-3 s more on the lead's
 * laptop, the vertex search ~1 s: not cheap enough for every head built; left for an offline bake.)
 */
export function bakeSkin(pos, nrm, idx, ids = null) {
  const c = bakeCurvature(pos, nrm, idx), t = bakeThin(pos, nrm, ids), n = c.length, out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) (out[i * 2] = c[i]), (out[i * 2 + 1] = t[i]);
  return out;
}

/* ---------- the micro-detail map (WP-SKINMAPS) ---------- */

const DT = SKIN.detail;
let DETAIL = null;
/**
 * The skin's micro-detail map (skin.json detail.url under assets/textures/: r the height, g the cavity, b the roughness's
 * change; linear, tiling, mipmapped), loaded once on first ask in a browser; elsewhere (node) a grey texel, never ready.
 * → { texture, ready (loaded: uA6.w turns on), promise, url }. The same texture for every figure; a later displacement
 * pass may sample its r.
 */
export function skinDetailMap() {
  if (DETAIL) return DETAIL;
  let url = null;
  try {
    url = new URL('../../assets/textures/' + DT.url, import.meta.url).href;
  } catch {}
  const grey = () => {
    const t = new THREE.DataTexture(new Uint8Array([128, 0, 128, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  };
  DETAIL = { texture: null, ready: false, promise: Promise.resolve(null), url };
  // (a browser's page only: a stand-in document (the tests') gets the grey texel)
  if (url && typeof document !== 'undefined' && typeof document.createElementNS === 'function') {
    let done;
    DETAIL.promise = new Promise((r) => (done = r));
    try {
      DETAIL.texture = new THREE.TextureLoader().load(
        url,
        (t) => {
          DETAIL.ready = true;
          done(t);
        },
        undefined,
        () => done(null),
      );
    } catch {
      done(null);
    }
  }
  DETAIL.texture ??= grey();
  const t = DETAIL.texture;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  t.name = 'skin:detail';
  return DETAIL;
}

/**
 * (WP-AGEING, FEAT-500) The crêpe octave's share of the detail map in a region (skin.json detail.regions: forehead, cheeks, nose,
 * chin, base, body) at his skin's age kA (uSkL.z: sim/ageLook.js skinAgeOf): the region's q × smoothstep(crepe.age); 0 young
 * (a6Map's e, as the shader works it out).
 */
export function crepeAt(region, kA, D = DT) {
  const A = D.crepe?.age ?? [1, 2], t = Math.min(1, Math.max(0, (kA - A[0]) / (A[1] - A[0])));
  return (D.regions[region]?.q ?? 0) * t * t * (3 - 2 * t);
}

/* ---------- the tier ---------- */

/**
 * The A6 switches (uA6): x skinShade (0 the GJ wrap, 1 pre-integrated, 2 + two lobes, 3 + pores by region), y eyeShade (0..2), z
 * the SSS mask written (the pass on), w the micro-detail map's octaves (WP-SKINMAPS: 0 off, the pores procedural; at skinShade 3
 * with the map loaded (mapOn) 1, 2 on a tier with the SSS pass: high, ultra).
 */
export function skinTier(L = LIVE.figureLadder, sssOn = false, o = new THREE.Vector4(), mapOn = false) {
  const sh = L?.skinShade ?? 0;
  return o.set(sh, L?.eyeShade ?? 0, sssOn && (L?.sss ?? 0) > 0 ? 1 : 0, mapOn && sh > 2.5 ? ((L?.sss ?? 0) > 0 ? 2 : 1) : 0);
}
/**
 * Whether render/skinSSS.js's pass is in the chain and on (it sets this each frame it runs); WP-SKINTONE: the nearest figure's melanin
 * (operator/rig.js updateFace: near, nearD its distance), the screen kernel's strength by it (render/skinPigment.js deepRatio).
 */
export const SSS_STATE = { active: false, melanin: null, near: null, nearD: Infinity };
const A6V = new THREE.Vector4();
let a6L, a6S, a6M;
/** uA6, shared by every operator material: read from the tier (LIVE.figureLadder) and the pass when three uploads it. */
export const A6_UNIFORM = {
  get value() {
    const m = !!DETAIL?.ready;
    if (LIVE.figureLadder !== a6L || SSS_STATE.active !== a6S || m !== a6M) skinTier((a6L = LIVE.figureLadder), (a6S = SSS_STATE.active), A6V, (a6M = m));
    return A6V;
  },
  set value(v) {}, // (three's clone writes it: ignored, the tier decides)
};
const DETAIL_UNIFORM = { value: null }, PIG_UNIFORM = { value: null }, HBM_UNIFORM = { value: HB_MAP_ROWS };
/**
 * The A6 uniforms of one material: uA6, the detail map, the pigment table (uPig) and the blood's map (uHbM) shared; uWrk its own (the
 * wrinkles' expression per side, faceWrinkles.js foldWeights: rig.js updateFace writes it); WP-SKINTONE: his pigments (uHb: five vec4,
 * render/skinPigment.js pigmentUniform; medium until his looks say, rig.js setLooks; the states rig.js updateFace) and his
 * pre-integrated table (uPreInt: his melanin's step), his own (his ICT head's material shares them: shader.js makeOperatorHeadMaterial).
 */
export function a6Uniforms() {
  DETAIL_UNIFORM.value ??= skinDetailMap().texture;
  PIG_UNIFORM.value ??= pigmentTexture();
  // (FEAT-348: the eyes' own, operator/eyeShade.js: uEyA, uEyP the figure's, uEyeEnv shared)
  return { uA6: A6_UNIFORM, uPreInt: { value: preIntTexture(PIGMENT.tones.medium.mel) }, uSkD: DETAIL_UNIFORM, uWrk: { value: new Float32Array(12) }, uPig: PIG_UNIFORM, uHbM: HBM_UNIFORM, uHb: { value: pigmentUniform('medium') }, ...eyeUniforms() };
}
export const A6_UNIFORM_NAMES = ['uA6', 'uPreInt', 'uSkD', 'uWrk', 'uPig', 'uHbM', 'uHb', ...EYE_UNIFORM_NAMES];

/* ---------- GLSL ---------- */

// (short literals, WP-AGESKIN2: no leading 0, no trailing zeros, '1.' not '1.0': the figure's program at its size budget, test/bodyFix.test.js)
const f = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '').replace(/^(-?)0\./, '$1.');
  return s === '.' || s === '-.' ? '0.' : s;
};
const P = SKIN.preIntegrated, TR = SKIN.transmission, SP = SKIN.specular, PO = SKIN.pores, E = SKIN.eye, SS = SKIN.sss;
const RG = PO.regions, DR = DT.regions, CP = DT.crepe;
const v2 = (a) => `vec2(${f(a[0])},${f(a[1])})`;

/**
 * (vertex) the baked curvature (aCurv.x, 1/m; 0 on a mesh without it) and thinness (aCurv.y, 0..1: bakeSkin). WP-GPUNECKHAIR:
 * vCurv.x the pre-integrated table's row for it, worked out here (a6CurvRow, smooth across a triangle: the bake is within
 * 0.5..cMax already) and not again in each light's a6PreInt; A6_CURV0 the fallback's row (a mesh without it).
 */
export const a6CurvRow = (c, floor = '0.') => `clamp(max(${c}>0.?${c}:${f(P.fallback)},${floor})/${f(P.cMax)},0.,1.)*${f((P.height - 1) / P.height)}+${f(0.5 / P.height)}`;
export const A6_CURV0 = f(Math.min(1, Math.max(0, P.fallback / P.cMax)) * ((P.height - 1) / P.height) + 0.5 / P.height);
// (WP-SKINMAPS: vNr the normal at rest, the bind pose's: the detail map's three projections blended by it)
// (WP-SKINTONE: vCurv's yzw the light through tinted by his pigments; vPig his skin's albedo from them; uHb his pigments, uHbM the
// blood's map, uPig the pigment table (render/skinPigment.js); uA6 for the curvature's floor without the SSS pass, uSkL his skin's age)
const PG = PIGMENT, PT = PG.table, GLB = PG.global;
export const A6_VERT_DECL = `attribute vec2 aCurv;varying vec4 vCurv;varying vec3 vNr;varying vec3 vPig;uniform vec4 uA6;uniform vec4 uSkL;uniform vec4 uHb[5];uniform vec4 uHbM[${HB_MAP_N * 3}];uniform sampler2D uPig;` + EYE_VERT_DECL;
/**
 * (WP-SKINTONE, vertex) his skin's albedo from his pigments (render/skinPigment.js hbAt, albedoAt in JS): his blood (uHb[0].y) and the
 * map's by region (head-local, |x| mirrored; uHbM: at rest, × blushing uFE.x, × the states uHb[2] (exert, cold, anger, fear), × his
 * skin's age uSkL.z), × the states' whole-skin factors, the oxygenated block's share (uHb[0].z: down in the cold's regions, by fear and
 * the cold; up by a flush's blood: arterial); the table read at his melanin's place (uHb[0].x) in both blocks, mixed, × the carotene's
 * tint (uHb[1]). The light through (skin.json transmission path): the baked weight × his norm (uHb[4]) × exp(−his sigma (uHb[3]) × the
 * thickness past thin[0], mm). The curvature at least preIntegrated.noSss without the SSS pass (uA6.z 0).
 */
const PIG_VERT = `vec3 hq=vObj-HO,hp=vec3(dot(hq,HX),dot(hq,HY),dot(hq,HZ));vec4 hS=uHb[2];float hb=uHb[0].y,hx=uHb[0].z,hf=0.;
for(int i=0;i<${HB_MAP_N * 3};i+=3){vec4 A=uHbM[i],B=uHbM[i+1],C=uHbM[i+2];vec2 hd=(vec2(abs(hp.x),hp.y)-A.xy)/A.zw;float e=exp(-dot(hd,hd))*step(B.x,hp.z),fl=e*(B.z*uFE.x+B.w*hS.x+C.y*hS.z);hb+=e*(B.y+C.x*hS.y+C.z*uSkL.z)+fl;hf+=fl;hx-=e*C.w*hS.y;}
hb*=(1.+${f(GLB.exert)}*hS.x+${f(GLB.anger)}*hS.z)*(1.-${f(GLB.cold)}*hS.y)*(1.-${f(GLB.fear)}*hS.w);hx+=(1.-hx)*${f(GLB.flushOxy)}*min(1.,hf/${f(GLB.flushRef)});hx=clamp(hx-${f(GLB.fearDeox)}*hS.w-${f(GLB.coldDeox)}*hS.y,0.,1.);
float hv=clamp((hb-${f(PT.hb[0])})/${f(PT.hb[1] - PT.hb[0])},0.,1.)*${f((PT.h - 1) / (2 * PT.h))}+${f(0.5 / (2 * PT.h))};
vPig=mix(textureLod(uPig,vec2(uHb[0].x,hv+.5),0.).rgb,textureLod(uPig,vec2(uHb[0].x,hv),0.).rgb,hx)*uHb[1].rgb;`;
export const A6_VERT = `${PIG_VERT}vCurv=vec4(${a6CurvRow('aCurv.x', `uA6.z>.5?0.:${f(P.noSss ?? 0)}`)},aCurv.y*uHb[4].rgb*exp(-uHb[3].rgb*(1.-aCurv.y)*${f((TR.thin[1] - TR.thin[0]) * 1000)}));vNr=normal;`;

/** (fragment, the common section) its uniforms and globals: a6N the view normal (set in main before surf), sSpO the reflections' occlusion. */
export const A6_FRAG_DECL = 'uniform vec4 uA6;uniform vec4 uWrk[3];uniform sampler2D uPreInt;uniform sampler2D uSkD;varying vec4 vCurv;varying vec3 vNr;varying vec3 vPig;vec3 a6N=vec3(0.,0.,1.);float sSpO=1.;' + EYE_FRAG_DECL;

/** (fragment, before the garment's functions: vn, h31, aF, uOpN, sc, sr, sh in scope) the A6 functions. */
export const A6_FRAG_FN = `
// (A6) the pre-integrated table at N.L (red: the normal before the relief, nl0; green, blue: after it, nl) and the baked curvature
// (WP-FIGCOMPILE: read at its one level (it has no mips: the same texels), so no gradient operation sits in the lights'
// loops behind an if: on D3D (ANGLE) that failed the figure's first compile and had it compiled all over again)
// (WP-GPUNECKHAIR: vCurv.x the table's row, from the vertex stage: A6_VERT)
vec3 a6PreInt(float nl0,float nl){float k=${f((P.width - 1) / P.width)},o=${f(0.5 / P.width)};
 return vec3(textureLod(uPreInt,vec2(clamp(nl0*.5+.5,0.,1.)*k+o,vCurv.x),0.).r,textureLod(uPreInt,vec2(clamp(nl*.5+.5,0.,1.)*k+o,vCurv.x),0.).gb);}
// (A6, WP-SKIN7) the light through the thin parts from behind (skin.json transmission; WP-SKINTONE: vCurv.yzw the baked thinness's
// weight tinted by his blood and melanin through that thickness, from the vertex stage: A6_VERT)
vec3 a6Tr(vec3 L,vec3 N,vec3 V){return vCurv.yzw*pow(clamp(dot(V,-normalize(L+N*${f(TR.distortion)})),0.,1.),${f(TR.power)});}
${notFar(`
// (A6) a 3D cell pattern: the distance to the nearest of the jittered points of the 2x2x2 cells round p (0..~1)
vec3 a6H3(vec3 p){return vec3(h31(p),h31(p+17.13),h31(p+31.71));}
float a6Cell(vec3 p){vec3 i=floor(p),q=fract(p),o=step(.5,q)-1.;float d=8.;
 for(int k=0;k<uOpN*2;k++){vec3 c=o+vec3(float(k&1),float((k>>1)&1),float(k>>2));vec3 r=c+.15+.7*a6H3(i+c)-q;d=min(d,dot(r,r));}
 return sqrt(d);}
float a6E(vec2 d){return exp(-dot(d,d));}
// (A6) the face's regions: the forehead, the cheeks, the nose, the chin (h head-local, ax |h.x|; skin.json pores regions)
vec4 a6Rw(vec3 h,float ax){return vec4(a6E((h.xy-${v2(RG.forehead.c)})/${v2(RG.forehead.r)})*step(${f(RG.forehead.z)},h.z),
 a6E((vec2(ax,h.y)-${v2(RG.cheeks.c)})/${v2(RG.cheeks.r)})*step(${f(RG.cheeks.z)},h.z),
 a6E((h.xy-${v2(RG.nose.c)})/${v2(RG.nose.r)})*step(${f(RG.nose.z)},h.z),
 a6E((h.xy-${v2(RG.chin.c)})/${v2(RG.chin.r)})*step(${f(RG.chin.z)},h.z));}
// (A6) pores by region at the close rung (skin.json pores)
void a6Pores(vec3 h,float ax,float lip){
 vec4 W=a6Rw(h,ax);float wF=W.x,wC=W.y,wN=W.z,wH=W.w;
 float tw=wF+wC+wN+wH;if(tw<.02)return;float n=1./max(1.,tw);
 float fW=(wF*${f(RG.forehead.fine)}+wC*${f(RG.cheeks.fine)}+wN*${f(RG.nose.fine)}+wH*${f(RG.chin.fine)})*n;
 float cW=(wF*${f(RG.forehead.coarse)}+wC*${f(RG.cheeks.coarse)}+wN*${f(RG.nose.coarse)}+wH*${f(RG.chin.coarse)})*n;
 float dp=(wF*${f(RG.forehead.depth)}+wC*${f(RG.cheeks.depth)}+wN*${f(RG.nose.depth)}+wH*${f(RG.chin.depth)})*n;
 float af=aF(${f(PO.fine)}),ac=aF(${f(PO.coarse)});float po=0.;
 if(af>0.)po+=fW*af*(1.-smoothstep(${f(PO.size * 0.45)},${f(PO.size)},a6Cell(h*${f(PO.fine)})));
 if(ac>0.)po+=cW*ac*(1.-smoothstep(${f(PO.size * 0.5)},${f(PO.size * 1.1)},a6Cell(h*${f(PO.coarse)}+5.3)));
 po=min(po,1.)*(1.-lip);
 sh-=dp*po;sr+=${f(PO.rough)}*po;sc*=1.-${f(PO.dark)}*po;}
// (WP-SKINMAPS) the micro-detail map (uSkD: r height, g cavity, b roughness) three ways on the skin at rest at s tiles a metre (q
// offset), blended by the rest normal (w); read by vObj's derivatives (gOx, gOy, taken before surf's branches: no gradient
// operation in a branch, WP-FIGCOMPILE)
vec3 a6Tri(vec3 w,vec3 s,float o){vec3 q=vObj*s+o,x=gOx*s,y=gOy*s;
 return textureGrad(uSkD,q.yz,x.yz,y.yz).rgb*w.x+textureGrad(uSkD,q.zx,x.zx,y.zx).rgb*w.y+textureGrad(uSkD,q.xy,x.xy,y.xy).rgb*w.z;}
// (WP-SKINMAPS) the map at s tiles a metre, k m of height a unit, c the second (larger) octave's share (uA6.w 2); faded where its
// pores are finer than the pixel; the cavity darkens a little and lessens the specular (sOil); (WP-AGEING) e the crêpe's share, × his
// skin's age (skin.json detail.crepe): a third read, finer across than along, added where it is not 0
void a6Map(float s,float k,float c,float e){float a=aF(s*${f(DT.fade)});if(a<=0.)return;
 vec3 w=pow(abs(normalize(vNr)),vec3(4.));w/=w.x+w.y+w.z+1e-5;vec3 S=vec3(s),d=a6Tri(w,S,0.);
 if(uA6.w>1.5)d=mix(d,a6Tri(w,S*${f(DT.octave[0])},${f(DT.octave[1])}),c);
 e*=smoothstep(${f(CP.age[0])},${f(CP.age[1])},uSkL.z);if(e>0.)d+=e*(a6Tri(w,S*vec3(${f(CP.stretch[0])},${f(CP.stretch[1])},${f(CP.stretch[0])}),${f(CP.o)})-vec3(.5,0.,.5));
 sh+=k*a*(d.r-.5);sr+=${f(DT.rough)}*a*(d.b-.5);sc*=1.-${f(DT.cavity[0])}*a*d.g;sOil*=1.-${f(DT.cavity[1])}*a*d.g;}
// (WP-SKINMAPS) the face's: each region's scale, depth and octave share (the rest of the head the base's), off the lips
void a6Face(vec3 h,float ax,float lip){vec4 W=a6Rw(h,ax);float t=W.x+W.y+W.z+W.w,n=1./max(1.,t),b=max(0.,1.-t);
 a6Map(dot(W,vec4(${f(DR.forehead.s)},${f(DR.cheeks.s)},${f(DR.nose.s)},${f(DR.chin.s)}))*n+b*${f(DR.base.s)},(dot(W,vec4(${f(DR.forehead.k)},${f(DR.cheeks.k)},${f(DR.nose.k)},${f(DR.chin.k)}))*n+b*${f(DR.base.k)})*(1.-lip),dot(W,vec4(${f(DR.forehead.c)},${f(DR.cheeks.c)},${f(DR.nose.c)},${f(DR.chin.c)}))*n+b*${f(DR.base.c)},dot(W,vec4(${f(DR.forehead.q)},${f(DR.cheeks.q)},${f(DR.nose.q)},${f(DR.chin.q)}))*n+b*${f(DR.base.q)});}
// (A6) the iris seen through the cornea: the eye's uv moved by the refracted view (its depth under the cornea most at the
// middle, none past the iris's edge), mapped to uv by the surface's own derivatives (no tangents needed; uv is vUV: its
// derivatives and the view position's taken in surf() before its branches, gUx, gUy, gPx, gPy (WP-FIGCOMPILE: a gradient
// operation in the eye's branch made D3D flatten the surface's chain of branches))
vec2 a6EyeUV(vec2 uv){
 if(uA6.y<1.5)return uv;
 float r=length(uv)/${f(E.iris)};float m=1.-smoothstep(1.,1.12,r);if(m<=0.)return uv;
 vec3 V=normalize(vViewPosition),N=a6N;
 vec3 dp1=gPx,dp2=gPy;vec2 du1=gUx,du2=gUy;
 vec3 dp2p=cross(dp2,N),dp1p=cross(N,dp1);float det=dot(dp1,dp2p);if(abs(det)<1e-20)return uv;
 vec3 Tu=dp2p*du1.x+dp1p*du2.x,Tv=dp2p*du1.y+dp1p*du2.y;
 eyT=(Tu*uv.x+Tv*uv.y)/det; // (WP-EYES2: the iris's outward way here, for the key light's caustic: eyeShade.js eyKeyL)
 vec3 R=refract(-V,N,${f(1 / E.ior)});float hg=${f(E.depth)}*max(0.,1.-r*r);
 vec3 off=R*(hg/max(-dot(R,N),.25));
 vec2 d=vec2(dot(Tu,off),dot(Tv,off))/det;
 return uv+clamp(d,-.25,.25)*m;}
`)}// (A6) after the eyeball's surface (er the refracted uv's radius): the cornea's sharp highlight over the iris, the sclera's
// broader; the limbal ring darker towards the eye's edge as seen
void a6EyeAfter(float er){
 if(uA6.y<.5)return;
 float nv=clamp(dot(a6N,normalize(vViewPosition)),0.,1.);
 float lr=(er-${f(E.iris)})/${f(E.limbalWidth)},ring=exp(-lr*lr);
 sc*=1.-${f(E.limbal)}*ring*(.55+.45*(1.-nv));
 sr=mix(${f(E.scleraRough)},${f(E.corneaRough)},1.-smoothstep(${f(E.iris)},${f(E.iris * 1.15)},er));}
${EYE_FRAG_FN}`;

/** (the light: in place of the GJ wrap's line in shader.js SKIN_LIGHT) the pre-integrated diffuse at skinShade ≥ 1. */
const WRAP_LINE = 'sIrr=mix(irradiance,clamp((vec3(sl0,sl,sl)+sw)/(1.+sw),0.,1.)*directLight.color,sSSS);';
const WRAP_A6 = 'sIrr=mix(irradiance,(uA6.x>.5?a6PreInt(sl0,sl)+a6Tr(directLight.direction,geometryNormal,geometryViewDir):clamp((vec3(sl0,sl,sl)+sw)/(1.+sw),0.,1.))*directLight.color,sSSS);';
/**
 * (three's RE_Direct_Physical) two lobes on skin at skinShade ≥ 2: the skin's roughness × each lobe's scale, mixed. (WP-FIGCOMPILE:
 * the first lobe and the single lobe one call, its roughness chosen; the second lobe's only where two: two copies of BRDF_GGX
 * in each light's inlined copy, not three. The same numbers.)
 */
const SPEC_LINE = 'vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );';
const SPEC_A6 = `bool a6Two=sSSS>.5&&uA6.x>1.5;PhysicalMaterial a6m=material;
	if(a6Two)a6m.roughness=clamp(material.roughness*${f(SP.lobe0)},.045,1.);
	vec3 specularBRDF=BRDF_GGX(directLight.direction,geometryViewDir,geometryNormal,a6m);
	if(a6Two){a6m.roughness=clamp(material.roughness*${f(SP.lobe1)},.045,1.);specularBRDF=mix(specularBRDF,BRDF_GGX(directLight.direction,geometryViewDir,geometryNormal,a6m),${f(SP.mix)});}specularBRDF*=sOil;`;

/**
 * (after three's opaque_fragment) the skin's pixels marked in the alpha for the SSS pass (render/skinSSS.js) while it is on:
 * minus the specular's share of the colour (by luminance, specMin..1; a NaN specMin), so the pass blurs the colour less it
 * and adds it back sharp (WP-SKIN7: the highlight kept out of the blur, no second target).
 */
export const A6_MASK = `if(uA6.z>.5&&sSSS>.5&&uClay<.5){vec3 a6W=vec3(.2126,.7152,.0722);float a6F=dot(totalSpecular,a6W)/max(dot(gl_FragColor.rgb,a6W),1e-4);gl_FragColor.a=a6F>=0.?-clamp(a6F,${f(SS.specMin)},1.):-${f(SS.specMin)};}`;

const WR = SKIN.eye.wetLine;
/** The splices: [anchor, replacement] per chunk; each anchor must be found exactly once. */
export const A6_SPLICES = {
  fn: [
    // the iris through the cornea; the cornea's highlight and the limbal ring
    // (WP-OPCOMPILE: on the far program (OP_FAR) the iris unmoved: its shift a fraction of a pixel there)
    ['void eyeSurf(){\n float er=length(vUV),an=atan(vUV.y,vUV.x);', 'void eyeSurf(){' + farElse(' vec2 eUV=a6EyeUV(vUV);', ' vec2 eUV=vUV;') + ' float er=length(eUV),an=atan(eUV.y,eUV.x);'],
    [' sr=.06;sm=0.;sSheen=vec3(0.);sEm=vec3(0.);sh=0.;\n}', ' sr=.06;sm=0.;sSheen=vec3(0.);sEm=vec3(0.);sh=0.;\n a6EyeAfter(er);\n}'],
    // the pores by region, after the face's own fine relief
    // (WP-SKINMAPS: the detail map in the pores' place where it is on: uA6.w > 0 only at skinShade 3 with the map loaded)
    ['sh+=.00001*vA(h,2400.)*(1.-lip);', 'sh+=.00001*vA(h,2400.)*(1.-lip);' + notFar(' if(cr>0.&&uA6.x>2.5){if(uA6.w>.5)a6Face(h,ax,lip);else a6Pores(h,ax,lip);}')],
    // (WP-SKINMAPS: skinSurf's own procedural pores, the body's and the nose's and cheeks' larger ones, left out where the map is on: not doubled)
    ['float po=pa>0.?smoothstep(.62,.84,', 'float po=pa>0.&&uA6.w<.5?smoothstep(.62,.84,'],
    ['if(pz*pa>0.){float po=smoothstep(.64,.84,', 'if(pz*pa>0.&&uA6.w<.5){float po=smoothstep(.64,.84,'],
  ],
  frag: [
    // (WP-SKINMAPS) the body's bare skin (not the face's: a6Face) at the close rung: the detail map
    // (WP-MAINMERGE: not on the far program, a6Map is not declared there (notFar, as a6Pores); nor on the near one (notNear): uSkM.z is 1 or 2 there)
    [' if(gSkin)skinSurf(p,gFace);', ' if(gSkin)skinSurf(p,gFace);' + notFar(notNear(`if(id==1&&!gFace&&uA6.w>.5&&(uSkM.z<.5||uSkM.z>2.5))a6Map(${f(DR.body.s)},${f(DR.body.k)},${f(DR.body.c)},${f(DR.body.q)});`))],
    // the eyeball: a wet line along the lower lid's edge, the lids' occlusion at eyeShade 2 too (not only the close eye's),
    // and on the ball's reflections (sSpO: the aomap step)
    ['if(uFG.w>1.5){float oc=', `if(uA6.y>1.5){float wl=exp(-sq((ph-lo-${f(WR.at)})/${f(WR.width)}))*smoothstep(0.,.3,k);sr=mix(sr,${f(WR.rough)},wl);sc*=1.+${f(WR.bright)}*wl;}\n   if(uFG.w>1.5||uA6.y>1.5){float oc=`],
    ['sr=mix(.35,sr,oc*oc);', `sr=mix(.35,sr,oc*oc);sSpO=mix(1.,oc*oc,${f(E.specOcclusion)}*step(1.5,uA6.y));`],
  ],
  light: [
    [WRAP_LINE, WRAP_A6],
    [SPEC_LINE, SPEC_A6],
  ],
};

/** s with each [anchor, replacement] applied once; an anchor not found exactly once throws (what it patches has changed). */
export function splice(s, list, what = 'chunk') {
  for (const [a, b] of list) {
    const i = s.indexOf(a);
    if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error(`skinA6: the ${what}'s anchor ${i < 0 ? 'not found' : 'found twice'}: ${a.slice(0, 60)}`);
    s = s.slice(0, i) + b + s.slice(i + a.length);
  }
  return s;
}
/** The operator's chunks with A6's spliced in: { fn: GARMENT_FRAG_FN, frag: the surface's garment part, light: SKIN_LIGHT }. */
export function patchOperatorA6({ fn, frag, light }) {
  // (then the eyes' own, FEAT-348: operator/eyeShade.js)
  fn = splice(splice(fn, A6_SPLICES.fn, 'garment functions'), EYE_SPLICES.fn, 'garment functions (eyes)');
  frag = splice(splice(frag, A6_SPLICES.frag, 'garment surface'), EYE_SPLICES.frag, 'garment surface (eyes)');
  return { fn, frag, light: splice(light, A6_SPLICES.light, 'skin light') };
}

/* ---------- MakeHuman's eyes (operator/mhEyesTeeth.js) ---------- */

const ME = SKIN.mhEye;
/**
 * MakeHuman's eye material patched (its own material, the library's: no new one): the cornea shell's patch left out (a
 * clear shell drawn opaque hid the iris), the iris refracted as the head's own eyes' (its uv scaled to theirs), the
 * cornea's roughness over the iris and the limbal ring by the view's angle. → the patch's function (patchShader's).
 * (WP-EYES2, FEAT-494) the key light on it as on the head's own eyes (eyeShade.js eyKeyL: the white's scattering, the iris's
 * caustic), its uniforms (uEyK, uEyC) the figure's when operator/mhEyesTeeth.js hands them in (else off).
 */
export function mhEyeShader(sh) {
  sh.uniforms.uA6 = A6_UNIFORM;
  const k = E.iris / ME.irisR;
  sh.fragmentShader = splice(
    sh.fragmentShader,
    [
      [
        '#include <common>',
        `#include <common>
uniform vec4 uA6;${EYE_MH.decl}uniform vec4 uEyK;uniform vec4 uEyC;vec3 a6T=vec3(0.);${EYE_KEY_GLSL}
// (A6) which of the texture's irises (uv middle), the uv about it in the head's own eyes' units (the iris's edge at ${f(E.iris)})
vec2 a6Mid(vec2 uv){vec2 a=${v2(ME.irises[0])},b=${v2(ME.irises[1])};return dot(uv-a,uv-a)<dot(uv-b,uv-b)?a:b;}`,
      ],
      [
        '#include <map_fragment>',
        `if(length(vMapUv-${v2(ME.cornea)})<${f(ME.corneaR)})discard;
vec2 a6Uv=vMapUv;float a6Er=9.;vec3 a6Nv=normalize(vNormal);
{vec2 mid=a6Mid(vMapUv);vec2 q=(vMapUv-mid)*${f(k)};a6Er=length(q)/${f(E.iris)};
 if(uA6.y>1.5&&a6Er<1.12){vec3 Pv=-vViewPosition,V=normalize(vViewPosition);vec3 dp1=dFdx(Pv),dp2=dFdy(Pv);vec2 du1=dFdx(vMapUv),du2=dFdy(vMapUv);
  vec3 dp2p=cross(dp2,a6Nv),dp1p=cross(a6Nv,dp1);float det=dot(dp1,dp2p);
  if(abs(det)>1e-20){vec3 Tu=dp2p*du1.x+dp1p*du2.x,Tv=dp2p*du1.y+dp1p*du2.y;a6T=(Tu*(vMapUv-mid).x+Tv*(vMapUv-mid).y)/det;vec3 R=refract(-V,a6Nv,${f(1 / E.ior)});
   vec3 off=R*(${f(E.depth)}*max(0.,1.-a6Er*a6Er)/max(-dot(R,a6Nv),.25));a6Uv+=clamp(vec2(dot(Tu,off),dot(Tv,off))/det,-.05,.05)*(1.-smoothstep(1.,1.12,a6Er));}}
 ${EYE_MH.uv}}
vec4 sampledDiffuseColor=texture2D(map,a6Uv);
diffuseColor*=sampledDiffuseColor;
${EYE_MH.red}
if(uA6.y>.5){float nv=clamp(dot(a6Nv,normalize(vViewPosition)),0.,1.);float lr=(a6Er-1.)/${f(E.limbalWidth / E.iris)};diffuseColor.rgb*=1.-${f(E.limbal)}*exp(-lr*lr)*(.55+.45*(1.-nv));}
vec4 a6K=uA6.y>1.5?eyKeyL(a6Nv,a6T,a6Er,.5):vec4(0.);vec3 a6KE=diffuseColor.rgb*a6K.rgb;diffuseColor.rgb*=1.-a6K.a;`,
      ],
      ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=a6KE;'],
      ['#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nif(uA6.y>.5)roughnessFactor=mix(${f(E.scleraRough)},${f(E.corneaRough)},1.-smoothstep(1.,1.15,a6Er));`],
    ],
    'MakeHuman eye',
  );
}
