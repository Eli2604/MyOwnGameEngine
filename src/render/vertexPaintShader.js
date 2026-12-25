/**
 * Vertex paint drawn (FEAT-367 stage 1, WP-MODKIT1; docs/engine/world/modular-kit.md): a placed copy's four layer
 * weights (objects/vertexPaint.js) as its mesh's `aPaint` attribute (RGBA bytes), and the material's patch `vpaint`
 * (render/shaderPatch.js) that blends the four layers over the base: each by its weight with its edge moved by a noise
 * height in the object's own frame (layerCover's formula), its colour (its grain between two colours; multiply or
 * normal), roughness and metalness. On the WebGPU path the same uniforms are read by render/tslVertexPaint.js.
 *
 *   withVertexPaint(material, looks)      the patch and its uniforms (userData.vpU) on a material → it
 *   paintMeshes(meshes, root, pr, o)     render/statue.js: each mesh's weights from the copy's paint (pr.vpaint), its
 *                                         `aPaint` set, its material patched (not glass or other see-through ones)
 */
import * as THREE from 'three';
import { patchShader } from './shaderPatch.js';
import { paintLooks, paintLayersOf, vertexWeights, weightsToBytes, normalizeVertexPaint, VP_RULES } from '../objects/vertexPaint.js';
import { MAT } from '../sim/materials.js';

/** The four layers' uniforms (vec4 × 4 each): A colour + opacity, B second colour + blend, C rough, metal, scale, contrast, D soft, grain, grain scale. */
export function paintUniforms(looks) {
  const v4 = (f) => looks.map((L) => new THREE.Vector4(...f(L)));
  return {
    uVpA: { value: v4((L) => [...L.color, L.opacity]) },
    uVpB: { value: v4((L) => [...L.color2, L.blend]) },
    uVpC: { value: v4((L) => [L.rough, L.metal, L.scale, L.contrast]) },
    uVpD: { value: v4((L) => [L.soft, L.grain, L.grainScale, 0]) },
  };
}

const VP_VERT_PARS = 'attribute vec4 aPaint;\nvarying vec4 vPaint;\nvarying vec3 vVpO;';
export const VP_FRAG_PARS = `uniform vec4 uVpA[4];
uniform vec4 uVpB[4];
uniform vec4 uVpC[4];
uniform vec4 uVpD[4];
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
// one layer over what is there: its weight w, its edge moved by its noise height (objects/vertexPaint.js layerCover)
void vpLayer(float w, vec4 A, vec4 B, vec4 C, vec4 D, float salt, inout vec3 col, inout float ro, inout float me) {
  if (w < 0.004) return;
  float h = vpFbm(vVpO / max(C.z, 0.02) + salt);
  float t = w + (h - 0.5) * C.w * 4.0 * w * (1.0 - w);
  float a = smoothstep(0.5 - D.x, 0.5 + D.x, t) * A.w;
  if (a < 0.002) return;
  float g = vpNoise(vVpO / max(D.z, 0.03) + salt * 3.1);
  float gk = clamp(0.5 + (g - 0.5) * 2.2 * D.y, 0.0, 1.0);
  vec3 lc = mix(A.rgb, B.rgb, gk);
  if (B.w > 0.5) lc *= col;
  col = mix(col, lc, a);
  ro = mix(ro, clamp(C.x + (gk - 0.5) * 0.2 * D.y, 0.02, 1.0), a);
  me = mix(me, C.y, a);
}`;
export const VP_FRAG = `// vertex paint (render/vertexPaintShader.js): the copy's four layers over the base
{
  vec3 vpCol = diffuseColor.rgb;
  float vpRo = roughnessFactor;
  float vpMe = metalnessFactor;
  vpLayer(vPaint.x, uVpA[0], uVpB[0], uVpC[0], uVpD[0], 0.0, vpCol, vpRo, vpMe);
  vpLayer(vPaint.y, uVpA[1], uVpB[1], uVpC[1], uVpD[1], 17.0, vpCol, vpRo, vpMe);
  vpLayer(vPaint.z, uVpA[2], uVpB[2], uVpC[2], uVpD[2], 31.0, vpCol, vpRo, vpMe);
  vpLayer(vPaint.w, uVpA[3], uVpB[3], uVpC[3], uVpD[3], 47.0, vpCol, vpRo, vpMe);
  diffuseColor.rgb = vpCol;
  roughnessFactor = vpRo;
  metalnessFactor = vpMe;
}`;

/** The patch and its uniforms on a lit standard material (its own: render/statue.js's clone). → the material */
export function withVertexPaint(m, looks) {
  if (!m?.isMeshStandardMaterial) return m;
  const U = paintUniforms(looks);
  m.userData.vpU = U;
  patchShader(m, 'vpaint', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VP_VERT_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = aPaint;\nvVpO = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${VP_FRAG_PARS}`)
      .replace('#include <lights_physical_fragment>', `${VP_FRAG}\n#include <lights_physical_fragment>`);
  });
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
 * A copy's paint on its meshes (render/statue.js build, every level of detail): the weights from pr.vpaint over all its
 * meshes together (their points in the library object's frame: root is the loaded model as placed, scaled by pr.scale),
 * the world's voxels over them (o.world; o.toWorld: the inverse of the world's frame's matrix, the drawing's parent's), each mesh's `aPaint` set and its material patched.
 * See-through materials (glass) are left as they are. → the meshes painted
 */
export function paintMeshes(meshes, root, pr, { world = null, toWorld: frame = null } = {}) {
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
  const W = vertexWeights({ pos, nrm, idx: Uint32Array.from(tri) }, vp, {
    scale: pr.scale ?? 1,
    heading: pr.heading ?? 0,
    at: [pr.p?.[0] ?? 0, pr.p?.[2] ?? 0],
    ...(above ? { aboveAt: (i) => above(wpos[i * 3], wpos[i * 3 + 1], wpos[i * 3 + 2], wnrm[i * 3], wnrm[i * 3 + 1], wnrm[i * 3 + 2]) } : {}),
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
