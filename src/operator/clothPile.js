import * as THREE from 'three';
import KINDS from '../files/rules/clothKinds.json' with { type: 'json' };
import { shellMaterial } from './hairGroom.js';
import { rootShade } from './hairZones.js';
import { furShadow, furShellDepth, furDepthAlpha } from '../render/furShadow.js';

/**
 * The cloths beyond the weaves by quality tier and distance (FEAT-408, WP-CLOTHMAT; src/files/rules/clothKinds.json; docs:
 * docs/engine/people/clothes-and-kit.md#cloths-beyond-the-weaves-by-tier-and-distance):
 *
 *   kindDetail(tier, dist, fig)   → { glitter, dust, shells, near }: the sequins' share that glints, the glitter dust's
 *                                   gain, the pile's shells (0: none) for a garment at dist m on a tier (render/quality.js
 *                                   LIVE.name); pure
 *   pileOf(mat)                   → the pile's shell rules of a cloth (faux fur, mohair, angora), or null
 *   pileGeometry(geo, P, col, seed) → an InstancedBufferGeometry over a garment's drape (its position, normal, skin and
 *                                   index shared) with the groom shells' fields (aHairA, aHairDir, aRoot, aTip)
 *   clothKindsFrame(rig, dist)    each frame (operator/clothFigure.js ClothRig.update): the glitter's uGlt2 and the piles'
 *                                   shells on, off and counted by the tier and the distance
 *   clothKindsClear(rig)          the piles' meshes taken off
 *   pileDepth(H)                  the pile's shadow depth material (WP-PILELOOK; H its shell material's uniforms)
 *   pileCastShells(drawn)         how many of the drawn shells cast (the tests; the shader's)
 *   pileCastAlpha(shell, P)       a pile shell's opacity in the shadow (the tests; the shader's)
 *
 * The pile is the people's and animals' fur shells (operator/hairGroom.js shellMaterial: the same program as his scalp and
 * body hair, and its WebGPU port tsl:shells): the garment's own triangles drawn again further out, a few times, at the close
 * rung only; the comb runs down the garment and the root is darkened as the fur brush's zones do (hairZones.js rootShade).
 *
 * Its shadow (WP-PILELOOK, the user's answer 900; clothKinds.json pileShadow): the fur shells' own depth material
 * (render/furShadow.js furShellDepth, its switch: the tiers whose cards cast, high and ultra) with the pile's offset (the
 * colour pass's, without the trace map's frizz) and its strands' share (dens) on the opacity, a few of the drawn shells
 * only (pileShadow.shells); on WebGPU the same in its port (render/tslGroom.js pileCast). Only where the shells are drawn: a
 * pile hidden casts nothing.
 */
export const CLOTH_KINDS = KINDS;
const RAMP = (x) => Math.max(0, Math.min(1, x));

/** The pile's shell rules of a cloth, or null where it has none. */
export const pileOf = (mat) => KINDS.pile[mat] ?? null;

/** A tier's rules (medium where none is set: node, before the first setQuality). */
export const kindTier = (name) => KINDS.tiers[name] ?? KINDS.tiers.medium;

/**
 * What a garment of the new kinds draws on this tier at dist m (his equivalent distance): glitter, the share of its sequins
 * that glint (fading out from rungs.glitterNear to glitterFar); dust, the glitter dust's gain and shells, the pile's shells
 * (both only within the tier's near, faded over its last rungs.fade, and only where close is true: his close meshes).
 */
export function kindDetail(tier, dist = 0, close = true) {
  const T = kindTier(tier), R = KINDS.rungs;
  const d = Math.max(0, +dist || 0);
  const glitter = T.glitter * (1 - RAMP((d - R.glitterNear) / Math.max(1e-6, R.glitterFar - R.glitterNear)));
  const f = close && T.near > 0 ? RAMP((T.near - d) / Math.max(1e-6, T.near * R.fade)) : 0;
  const shells = T.shells > 0 && f > 0 ? Math.max(2, Math.round(T.shells * f)) : 0;
  return { glitter, dust: T.dust * f, shells, near: T.near };
}

/** (WP-PILELOOK) How many of a pile's drawn shells (instances) cast: every ceil(drawn / pileShadow.shells)-th from the innermost. */
export const pileCastShells = (drawn) => {
  if (!(drawn > 0)) return 0;
  const k = Math.ceil(drawn / KINDS.pileShadow.shells);
  return Math.ceil(drawn / k);
};
/** (WP-PILELOOK) A pile shell's opacity in the shadow map: the fur's (furShadow.js furDepthAlpha) × the cloth's dens. */
export const pileCastAlpha = (shell, P) => furDepthAlpha(shell, P?.dens ?? 1);

/**
 * (WP-PILELOOK) The pile's shadow depth material: render/furShadow.js furShellDepth with the shells' offset as
 * operator/hairGroom.js shellMaterial draws it (hs by the instance, the length shortened and the strand dropped when wet, the
 * droop, the sway; no trace map), its dens the cover, the shells past pileShadow.shells left out. H: the shell material's
 * uniforms (the same objects: clothKindsFrame's uShells, wet and sway follow).
 */
export function pileDepth(H) {
  return furShellDepth({
    key: 'pile',
    decl: 'uniform float uShells;\nuniform vec3 uFlow;\nuniform vec2 uFurWx;\nattribute vec4 aHairA;\nattribute vec4 aHairDir;',
    vertex: `float pileHs = (float(gl_InstanceID) + 1.0) / max(1.0, uShells);
float pileWet = clamp(uFurWx.x, 0.0, 1.0);
float pileL = aHairA.x * (1.0 - 0.25 * pileWet);
vec3 pileDir = normalize(aHairDir.xyz + normal * (0.05 * (1.0 - pileWet)) - vec3(0.0, 0.6 * pileWet, 0.0) * step(0.02, pileL));
transformed += pileDir * pileHs * pileL + normal * 0.0003;
transformed.y -= pileHs * pileHs * pileL * (0.15 + 0.4 * pileWet);
transformed += uFlow * pileHs * pileHs * pileL * 1.5;`,
    uniforms: { uShells: H.uShells, uFlow: H.uFlow, uFurWx: H.uFurWx },
    shell: 'pileHs',
    cover: 'aHairA.y',
    keep: `mod(float(gl_InstanceID), ceil(uShells / ${KINDS.pileShadow.shells.toFixed(1)})) < 0.5`,
  });
}

/** How many shells a cloth's pile draws of the tier's count (its own share, at least two where any). */
export const pileShells = (P, n) => (n > 0 && P ? Math.max(2, Math.round(n * (P.shells ?? 1))) : 0);

const hexRGB = (h) => {
  const s = /^#[0-9a-f]{6}$/i.test(String(h ?? '')) ? String(h).slice(1) : '808080';
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
};
const hash = (i, s) => {
  const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * The pile's shells over a garment's drape geometry (figure space, skinned): its position, normal, skin and index shared,
 * the groom shells' fields made: aHairA (length, density, clump, curl), aHairDir (the strand's way: out along the normal,
 * leaned by lie along the comb, which runs down the garment and wanders a little per vertex; w the pattern, none), aRoot,
 * aTip (the garment's colour darkened at the root, lighter at the tip). null where the geometry has no index or normals.
 */
export function pileGeometry(geo, P, col, seed = 1) {
  const pos = geo?.attributes?.position, nrm = geo?.attributes?.normal;
  if (!pos || !nrm || !geo.index || !P) return null;
  const n = pos.count, N = nrm.array;
  const A = new Float32Array(n * 4), D = new Float32Array(n * 4), C0 = new Uint8Array(n * 3), C1 = new Uint8Array(n * 3);
  const c = hexRGB(col), root = rootShade(c, P.rootDark) ?? c, tip = c.map((x) => Math.min(1, x * P.tipLight));
  // (the root: the fur brush's root darkness when it is darker than the colour (rootShade), else the colour × rootDark)
  const r0 = root.map((x, k) => Math.min(x, c[k] * P.rootDark));
  for (let i = 0; i < n; i++) {
    const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
    // the comb: down the garment (gravity's way on its surface), else forward where the cloth lies flat
    let tx = 0 - nx * -ny, ty = -1 - ny * -ny, tz = 0 - nz * -ny;
    let tl = Math.hypot(tx, ty, tz);
    if (tl < 0.2) (tx = -nx * nz), (ty = -ny * nz), (tz = 1 - nz * nz), (tl = Math.hypot(tx, ty, tz) || 1);
    tx /= tl, ty /= tl, tz /= tl;
    // (a little its own way: turned about the normal)
    const a = (hash(i, seed) - 0.5) * 2 * P.wander, ca = Math.cos(a), sa = Math.sin(a);
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    const ux = tx * ca + bx * sa, uy = ty * ca + by * sa, uz = tz * ca + bz * sa;
    const L = P.lie;
    let dx = nx * (1 - L) + ux * L, dy = ny * (1 - L) + uy * L, dz = nz * (1 - L) + uz * L;
    const dl = Math.hypot(dx, dy, dz) || 1;
    D.set([dx / dl, dy / dl, dz / dl, 0], i * 4);
    A.set([P.len * (0.85 + 0.3 * hash(i, seed + 7)), P.dens, P.clump, P.curl], i * 4);
    for (let k = 0; k < 3; k++) (C0[i * 3 + k] = Math.round(r0[k] * 255)), (C1[i * 3 + k] = Math.round(tip[k] * 255));
  }
  const g = new THREE.InstancedBufferGeometry();
  for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) if (geo.attributes[k]) g.setAttribute(k, geo.attributes[k]);
  g.setAttribute('aHairA', new THREE.BufferAttribute(A, 4));
  g.setAttribute('aHairDir', new THREE.BufferAttribute(D, 4));
  g.setAttribute('aRoot', new THREE.BufferAttribute(C0, 3, true));
  g.setAttribute('aTip', new THREE.BufferAttribute(C1, 3, true));
  g.setIndex(geo.index);
  g.userData.shared = ['position', 'normal', 'skinIndex', 'skinWeight'];
  g.userData.pileOf = pos;
  g.boundingSphere = geo.boundingSphere ?? new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.4);
  g.instanceCount = 2;
  return g;
}

/** A garment's pile mesh made (or made again for its geometry now), skinned as its garment. */
function pileMesh(rig, it, P) {
  const geo = it.mesh.geometry;
  if (it.pile && it.pile.geometry.userData.pileOf === geo.attributes.position) {
    // (a blade's cut: the garment's index changed, the pile's follows)
    if (it.pile.geometry.index !== geo.index) it.pile.geometry.setIndex(geo.index);
    return it.pile;
  }
  pileDrop(it);
  const g = pileGeometry(geo, P, it.g.col, it.i + 1);
  if (!g) return null;
  const mat = shellMaterial();
  mat.userData.hair.uFurKK.value.set(...P.kk);
  // (WP-PILELOOK: its WebGPU port casts the pile's shadow too, render/tslGroom.js pileCast; the hair's shells none)
  mat.userData.pileShadow = true;
  const m = new THREE.SkinnedMesh(g, mat);
  m.frustumCulled = false;
  m.receiveShadow = true;
  // (WP-PILELOOK: its shadow as drawn on the tiers whose cards cast, its castShadow by that switch: render/furShadow.js)
  furShadow(m, pileDepth(mat.userData.hair), { own: true });
  m.userData.cloth = it.g.t;
  m.userData.pile = it.g.mat;
  m.name = 'clothPile:' + it.g.t;
  m.visible = false;
  it.mesh.parent?.add(m);
  m.bind(rig.fig.skel, it.mesh.bindMatrix);
  it.pile = m;
  return m;
}
function pileDrop(it) {
  const m = it.pile;
  if (!m) return;
  m.parent?.remove(m);
  // (its garment's attributes and index stay the garment's: taken off before the pile's own are freed, as hairGroom.js dropShared)
  const g = m.geometry;
  for (const k of g.userData.shared) g.deleteAttribute(k);
  g.setIndex(null);
  g.dispose();
  m.material.dispose();
  m.userData.furDepth?.dispose();
  it.pile = null;
}

/**
 * Each frame, after his cloth's mode is set: the glitter's sequins and dust by the tier and his distance (uGlt2), each pile
 * cloth's shells shown over its garment while that is drawn (its baked mesh: not while it is simulated, nor painted far
 * off), counted by the tier and the distance, wet as it is, swaying with his hair's spring.
 */
export function clothKindsFrame(rig, dist, tier) {
  const fig = rig.fig;
  const K = kindDetail(tier, dist, !!fig.detail && rig.on);
  const flow = fig.hair?.shellMat?.userData?.hair?.uFlow?.value ?? null;
  for (const it of rig.items) {
    const C = it.mat.userData.cloth;
    if (C?.uGlt2 && C.uGlt.value.x > 0) C.uGlt2.value.set(K.glitter, K.dust, KINDS.glitter.dustSize, KINDS.glitter.dustShare);
    const P = pileOf(it.g.mat);
    if (!P) continue;
    const n = pileShells(P, K.shells);
    const want = n > 0 && it.mesh.visible && !!it.mesh.parent;
    if (!want) {
      if (it.pile) it.pile.visible = false;
      continue;
    }
    const m = pileMesh(rig, it, P);
    if (!m) continue;
    if (m.parent !== it.mesh.parent) it.mesh.parent.add(m);
    m.visible = true;
    m.geometry.instanceCount = Math.max(1, n - 1);
    const H = m.material.userData.hair;
    H.uShells.value = Math.max(1, n - 1);
    H.uFurWx.value.x = it.wet ?? 0;
    if (flow) H.uFlow.value.copy(flow).multiplyScalar(P.flow);
  }
}

/** His garments' piles taken off (the rig cleared, a garment gone). */
export function clothKindsClear(rig) {
  for (const it of rig.items) pileDrop(it);
}
