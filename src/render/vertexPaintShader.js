/**
 * Vertex paint drawn (FEAT-367 stage 1, WP-MODKIT1; docs/engine/world/modular-kit.md): a placed copy's four layer
 * weights (objects/vertexPaint.js) as its mesh's `aPaint` attribute (RGBA bytes), and the material's patch `vpaint`
 * (render/shaderPatch.js) that blends the four layers over the base: each by its weight with its edge moved by a noise
 * height in the object's own frame (layerCover's formula), its colour (its grain between two colours; multiply or
 * normal), roughness and metalness. On the WebGPU path the same uniforms are read by render/tslVertexPaint.js.
 *
 *   withVertexPaint(material, looks, o)   the patch and its uniforms (userData.vpU) on a material → it; o { uniforms
 *                                         (another's, shared: a broken-off piece's), piece (its noise's frame from
 *                                         its `aVpO` attribute, not its position) }
 *   paintMeshes(meshes, root, pr, o)     render/statue.js: each mesh's weights from the copy's paint (pr.vpaint), its
 *                                         `aPaint` set, its material patched (not glass or other see-through ones)
 *
 * WP-MODKIT2: each layer has a relief (its height, m, and its grain's bumps: moss raised, damage chipped in) whose slope
 * bends the normal (the screen-space derivatives of its height: vpBump, as three's perturbNormalArb, after every layer
 * outside any branch), and its edge is moved by the base texture's own height too (the PBR set's pbr.h, by its
 * heightBlend: moss and dirt into the joints first, chips on the arrises). The rules' shade is a baked occlusion
 * (objects/vertexPaint.js occlusion), the world's voxels round the copy counted (voxelsAlong; its own skipped).
 */
import * as THREE from 'three';
import { patchShader } from './shaderPatch.js';
import { paintLooks, paintLayersOf, vertexWeights, weightsToBytes, normalizeVertexPaint, VP_RULES } from '../objects/vertexPaint.js';
import { MAT } from '../sim/materials.js';

/** The four layers' uniforms (vec4 × 4 each): A colour + opacity, B second colour + blend, C rough, metal, scale, contrast, D soft, grain, grain scale, E relief (m), relief grain (m), height blend. */
export function paintUniforms(looks) {
  const v4 = (f) => looks.map((L) => new THREE.Vector4(...f(L)));
  return {
    uVpA: { value: v4((L) => [...L.color, L.opacity]) },
    uVpB: { value: v4((L) => [...L.color2, L.blend]) },
    uVpC: { value: v4((L) => [L.rough, L.metal, L.scale, L.contrast]) },
    uVpD: { value: v4((L) => [L.soft, L.grain, L.grainScale, 0]) },
    uVpE: { value: v4((L) => [L.relief ?? 0, L.reliefGrain ?? 0, L.heightBlend ?? 0, 0]) },
  };
}

const VP_VERT_PARS = 'attribute vec4 aPaint;\nvarying vec4 vPaint;\nvarying vec3 vVpO;';
export const VP_FRAG_PARS = `uniform vec4 uVpA[4];
uniform vec4 uVpB[4];
uniform vec4 uVpC[4];
uniform vec4 uVpD[4];
uniform vec4 uVpE[4];
varying vec4 vPaint;
varying vec3 vVpO;
float vpHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1) * 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vpNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vpHash(i), vpHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(vpHash(i + vec3(0.0, 1.0, 0.0)), vpHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(vpHash(i + vec3(0.0, 0.0, 1.0)), vpHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(vpHash(i + vec3(0.0, 1.0, 1.0)), vpHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float vpFbm(vec3 p) { return 0.5 * vpNoise(p) + 0.3 * vpNoise(p * 2.07 + 11.3) + 0.2 * vpNoise(p * 4.13 + 3.7); }
// one layer over what is there: its weight w, its edge moved by its noise height and the base's own height bh
// (objects/vertexPaint.js layerCover), its relief's height into rh (reliefHeight)
void vpLayer(float w, vec4 A, vec4 B, vec4 C, vec4 D, vec4 E, float salt, float bh, inout vec3 col, inout float ro, inout float me, inout float rh) {
  if (w < 0.004) return;
  float h = vpFbm(vVpO / max(C.z, 0.02) + salt);
  float k = 4.0 * w * (1.0 - w);
  float t = w + (h - 0.5) * C.w * k + (bh - 0.5) * E.z * k;
  float a = smoothstep(0.5 - D.x, 0.5 + D.x, t) * A.w;
  if (a < 0.002) return;
  float g = vpNoise(vVpO / max(D.z, 0.03) + salt * 3.1);
  float gk = clamp(0.5 + (g - 0.5) * 2.2 * D.y, 0.0, 1.0);
  vec3 lc = mix(A.rgb, B.rgb, gk);
  if (B.w > 0.5) lc *= col;
  col = mix(col, lc, a);
  ro = mix(ro, clamp(C.x + (gk - 0.5) * 0.2 * D.y, 0.02, 1.0), a);
  me = mix(me, C.y, a);
  rh = mix(rh, E.x + E.y * (g - 0.5) * 2.0, a);
}
// the relief's height h (m) as a slope on the screen bent into the view normal N (three's perturbNormalArb; tslSkin.js
// bumpNormal on WebGPU). Called outside any branch: derivatives.
vec3 vpBump(float h, vec3 N) {
  vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition);
  float hx = dFdx(h), hy = dFdy(h);
  vec3 R1 = cross(sY, N), R2 = cross(N, sX);
  float det = dot(sX, R1);
  vec3 g = (det < 0.0 ? -1.0 : 1.0) * (hx * R1 + hy * R2);
  vec3 b = abs(det) * N - g;
  return dot(b, b) > 1e-30 ? normalize(b) : N;
}`;
export const VP_FRAG = `// vertex paint (render/vertexPaintShader.js): the copy's four layers over the base
{
  vec3 vpCol = diffuseColor.rgb;
  float vpRo = roughnessFactor;
  float vpMe = metalnessFactor;
  float vpRh = 0.0;
  float vpBh = VP_BASE_H;
  vpLayer(vPaint.x, uVpA[0], uVpB[0], uVpC[0], uVpD[0], uVpE[0], 0.0, vpBh, vpCol, vpRo, vpMe, vpRh);
  vpLayer(vPaint.y, uVpA[1], uVpB[1], uVpC[1], uVpD[1], uVpE[1], 17.0, vpBh, vpCol, vpRo, vpMe, vpRh);
  vpLayer(vPaint.z, uVpA[2], uVpB[2], uVpC[2], uVpD[2], uVpE[2], 31.0, vpBh, vpCol, vpRo, vpMe, vpRh);
  vpLayer(vPaint.w, uVpA[3], uVpB[3], uVpC[3], uVpD[3], uVpE[3], 47.0, vpBh, vpCol, vpRo, vpMe, vpRh);
  diffuseColor.rgb = vpCol;
  roughnessFactor = vpRo;
  metalnessFactor = vpMe;
  // the layers' relief: moss raised, damage chipped in (WP-MODKIT2)
  normal = vpBump(vpRh, normal);
}`;

/**
 * The patch's text on a shader: its noise's frame the vertex's position, or (piece) its `aVpO` (a broken-off piece's
 * points are moved to its voxel's centre: its noise kept where it was on the whole). The base's own height: the PBR
 * patch's pbr.h where it ran first (render/pbr.js: `PbrS pbr` at the map's chunk), else ½ (no height: no shift).
 * (Which one is fixed by the material's patch list and own key, so a program is never shared across the two.)
 */
function injectVertexPaint(sh, U, piece) {
  Object.assign(sh.uniforms, U);
  const bh = sh.fragmentShader.includes('PbrS pbr = pbrMain') ? 'pbr.h' : '0.5';
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>\n${VP_VERT_PARS}${piece ? '\nattribute vec3 aVpO;' : ''}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvPaint = aPaint;\nvVpO = ${piece ? 'aVpO' : 'position'};`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\n${VP_FRAG_PARS}`)
    .replace('#include <lights_physical_fragment>', `${VP_FRAG.replace('VP_BASE_H', bh)}\n#include <lights_physical_fragment>`);
}
// (two patch functions of their own text: render/shaderPatch.js keys a program by its patches' sources)
function vpPatch(sh) {
  injectVertexPaint(sh, this.userData.vpU, false);
}
function vpPatchPiece(sh) {
  injectVertexPaint(sh, this.userData.vpU, true);
}

/** The patch and its uniforms on a lit standard material (its own: render/statue.js's clone). → the material */
export function withVertexPaint(m, looks, { uniforms = null, piece = false } = {}) {
  if (!m?.isMeshStandardMaterial) return m;
  const U = uniforms ?? paintUniforms(looks);
  m.userData.vpU = U;
  if (piece) m.userData.vpPiece = true;
  else delete m.userData.vpPiece;
  patchShader(m, 'vpaint', piece ? vpPatchPiece : vpPatch);
  return m;
}

const WATER = () => MAT.water ?? -1;
/**
 * Something else over a point of the world, from the world's voxels: the height (m) up to the first solid voxel over
 * p lifted out from its face by a voxel, up to reach (Infinity: none). (The object's own overhangs finer than a voxel are
 * its mesh's: objects/vertexPaint.js overhangs.)
 */
function voxelsAbove(world, reach) {
  const h = world.h, water = WATER();
  return (px, py, pz, nx, ny, nz) => {
    const x0 = px + nx * h, y0 = py + Math.max(0, ny) * h, z0 = pz + nz * h;
    const ix = Math.floor(x0 / h), iz = Math.floor(z0 / h);
    if (ix < 0 || iz < 0 || ix >= world.nx || iz >= world.nz) return Infinity;
    for (let t = h * 0.5; t <= reach; t += h * 0.5) {
      const iy = Math.floor((y0 + t) / h);
      if (iy < 0) continue;
      if (iy >= world.ny) return Infinity;
      const m = world.mat[world.idx(ix, iy, iz)];
      if (m && m !== water) return t;
    }
    return Infinity;
  };
}

/**
 * Something else along a way from a point, from the world's voxels (the baked occlusion, WP-MODKIT2): the distance (m)
 * to the first solid voxel not the object's own (skip: its voxel indices) from p lifted lift along its normal, along
 * d, up to reach (Infinity: none). → (px, py, pz, nx, ny, nz, dx, dy, dz) → m
 */
function voxelsAlong(world, reach, lift, skip) {
  const h = world.h, water = WATER();
  return (px, py, pz, nx, ny, nz, dx, dy, dz) => {
    const x0 = px + nx * lift, y0 = py + ny * lift, z0 = pz + nz * lift;
    for (let t = h * 0.5; t <= reach; t += h * 0.5) {
      const ix = Math.floor((x0 + dx * t) / h), iy = Math.floor((y0 + dy * t) / h), iz = Math.floor((z0 + dz * t) / h);
      if (ix < 0 || iz < 0 || ix >= world.nx || iz >= world.nz || iy >= world.ny) return Infinity;
      if (iy < 0) return t; // (below the world: the ground)
      const i = world.idx(ix, iy, iz);
      const m = world.mat[i];
      if (m && m !== water && !skip?.has(i)) return t;
    }
    return Infinity;
  };
}

/**
 * A copy's paint on its meshes (render/statue.js build, every level of detail): the weights from pr.vpaint over all its
 * meshes together (their points in the library object's frame: root is the loaded model as placed, scaled by pr.scale),
 * the world's voxels over them (o.world; o.toWorld: the inverse of the world's frame's matrix, the drawing's parent's;
 * o.own: the copy's own voxels, left out of its occlusion), each mesh's `aPaint` set and its material patched.
 * See-through materials (glass) are left as they are. → the meshes painted
 */
export function paintMeshes(meshes, root, pr, { world = null, toWorld: frame = null, own = null } = {}) {
  const vp = normalizeVertexPaint(pr?.vpaint);
  if (!vp || !meshes.length) return [];
  const take = meshes.filter((m) => m.material?.isMeshStandardMaterial && !m.material.transparent && m.geometry?.getAttribute('position'));
  if (!take.length) return [];
  root.updateMatrixWorld(true);
  const toLib = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const toWorld = frame ?? new THREE.Matrix4();
  const counts = take.map((m) => m.geometry.getAttribute('position').count);
  const n = counts.reduce((a, b) => a + b, 0);
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), wpos = new Float32Array(n * 3), wnrm = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  let o = 0;
  for (const m of take) {
    const g = m.geometry;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const P = g.getAttribute('position'), N = g.getAttribute('normal');
    const M = new THREE.Matrix4().multiplyMatrices(toLib, m.matrixWorld);
    const NM = new THREE.Matrix3().getNormalMatrix(M);
    const MW = new THREE.Matrix4().multiplyMatrices(toWorld, m.matrixWorld);
    const NW = new THREE.Matrix3().getNormalMatrix(MW);
    for (let k = 0; k < P.count; k++, o++) {
      v.fromBufferAttribute(P, k).applyMatrix4(M);
      pos.set([v.x, v.y, v.z], o * 3);
      v.fromBufferAttribute(P, k).applyMatrix4(MW);
      wpos.set([v.x, v.y, v.z], o * 3);
      v.fromBufferAttribute(N, k).applyMatrix3(NM).normalize();
      nrm.set([v.x, v.y, v.z], o * 3);
      v.fromBufferAttribute(N, k).applyMatrix3(NW).normalize();
      wnrm.set([v.x, v.y, v.z], o * 3);
    }
  }
  // (the triangles: each mesh's own, its points counted from where it starts)
  const tri = [];
  o = 0;
  take.forEach((m, j) => {
    const I = m.geometry.index;
    if (I) for (let k = 0; k < I.count; k++) tri.push(o + I.getX(k));
    else for (let k = 0; k < counts[j]; k++) tri.push(o + k);
    o += counts[j];
  });
  const above = world?.mat ? voxelsAbove(world, VP_RULES.rules.soot.reach) : null;
  // (the baked occlusion's rays through the world's voxels: a way in the library's frame turned to the world's; the
  // distances in placed metres, as the rules' points)
  const OC = VP_RULES.rules.occlusion;
  let along = null;
  if (world?.mat && OC?.voxels && OC.rays > 0) {
    const go = voxelsAlong(world, OC.reach, OC.lift, own ? new Set(own) : null);
    const R = new THREE.Matrix3().getNormalMatrix(new THREE.Matrix4().multiplyMatrices(toWorld, root.matrixWorld));
    const d = new THREE.Vector3();
    along = (i, dx, dy, dz) => {
      d.set(dx, dy, dz).applyMatrix3(R).normalize();
      return go(wpos[i * 3], wpos[i * 3 + 1], wpos[i * 3 + 2], wnrm[i * 3], wnrm[i * 3 + 1], wnrm[i * 3 + 2], d.x, d.y, d.z);
    };
  }
  const W = vertexWeights({ pos, nrm, idx: Uint32Array.from(tri) }, vp, {
    scale: pr.scale ?? 1,
    heading: pr.heading ?? 0,
    at: [pr.p?.[0] ?? 0, pr.p?.[2] ?? 0],
    ...(above ? { aboveAt: (i) => above(wpos[i * 3], wpos[i * 3 + 1], wpos[i * 3 + 2], wnrm[i * 3], wnrm[i * 3 + 1], wnrm[i * 3 + 2]) } : {}),
    ...(along ? { occludedAt: along } : {}),
  });
  const B = weightsToBytes(W);
  const looks = paintLooks(paintLayersOf(vp));
  o = 0;
  take.forEach((m, j) => {
    m.geometry.setAttribute('aPaint', new THREE.BufferAttribute(B.slice(o * 4, (o + counts[j]) * 4), 4, true));
    o += counts[j];
    withVertexPaint(m.material, looks);
  });
  return take;
}
