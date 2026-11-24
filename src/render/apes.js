import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sculpt, mergeSculpts } from './sculpt.js';
import { BONES, BI, BUILDS, buildOf, restOf, primsOf } from './apeAnatomy.js';
import { poseOf, blendPose, solvePose } from './apePose.js';

/**
 * The great apes drawn (sim/apes.js: w.apes; docs/TODO.md, Animals): sculpted, not put together
 * of tubes: each build's body one skin drawn round its anatomy (render/apeAnatomy.js: the masses
 * of its trunk, its muscles, its skull, its hands with their fingers; render/sculpt.js: melted
 * and meshed), over a skeleton of 29 bones posed by aims (render/apePose.js: the knuckles on the
 * ground, the hand to the mouth).
 *
 *  - Its coat: black hair in shells over the skin (longer on the arms, short on the crown, none
 *    on the face, the ears, the chest, the palms and the soles: bare black leathery skin with a
 *    sheen), a silverback's saddle of silver over his back and his haunches; each strand its own
 *    shade, dark at the root; the eyes wet and bright under the brow.
 *  - Quality scales with the hardware (APE_TIERS by the quality preset: render/quality.js): the
 *    sculpt's grid (a finer skin, fingers apart and a face that reads on a better GPU), how many
 *    shells of hair, from how far the detail is kept. Three levels of detail by the distance, each
 *    its own sculpt of the same anatomy (the coarsest a few thousand triangles and no shells).
 *    The fine one is sculpted when an ape first comes near (one a frame at most), so a scene with
 *    a troop far off starts at once.
 *  - One draw an ape (the skin and its shells instanced in it), one more for what it carries (a
 *    branch, a handful of stems, a stone, held in its right hand) and for each thing thrown.
 *
 *   new ApeRenderer(parent); update(world, time, dt, eye); setQuality(preset); stats
 *   apeTemplate(build, tier)   the sculpt of a build (the tests)
 */
export const APE_TIERS = {
  // cell: × the sculpt's grid; shells: of hair on the nearest; lod: m to the middle and the far level of detail; far: m, not drawn past it
  // near: how many apes at once get the finest level (the nearest ones; the rest of a troop close by the middle one)
  ultra: { cell: 1, shells: 14, lod: [10, 30], far: 240, near: 5 },
  high: { cell: 1.2, shells: 9, lod: [8, 24], far: 200, near: 3 },
  medium: { cell: 1.5, shells: 6, lod: [6, 19], far: 160, near: 2 },
  low: { cell: 1.9, shells: 4, lod: [4.5, 15], far: 120, near: 1 },
  lowest: { cell: 2.4, shells: 2, lod: [3.5, 11], far: 90, near: 1 },
};
/** The parts' grid at the finest (m), and each level of detail's coarsening. */
const CELL = { body: 0.014, head: 0.007, hand: 0.0055, foot: 0.007 };
const LOD_K = [1, 2.2, 4.2];
const SILVER = [0.42, 0.42, 0.45];
const SPECIES_SIZE = { gorilla: 1, chimpanzee: 0.92 };

/* ───────────────────────────── the sculpts ───────────────────────────── */

const TEMPLATES = new Map();
/** A build's sculpt at a tier: its rest, its levels of detail (each sculpted when first asked for). */
export function apeTemplate(build, tier = APE_TIERS.high) {
  const key = `${build}|${tier.cell}|${tier.shells}`;
  let T = TEMPLATES.get(key);
  if (T) return T;
  const B = BUILDS[build] ?? BUILDS.silverback;
  const rest = restOf(build);
  const prims = primsOf(build);
  T = { build, B, rest, prims, tier, lods: [null, null, null], data: [null, null, null], radius: 1.4 };
  T.sculptLod = (l) => {
    if (T.data[l]) return T.data[l];
    const k = tier.cell * LOD_K[l];
    const parts = [sculpt(prims.body, { cell: CELL.body * k }), sculpt(prims.head, { cell: CELL.head * k })];
    for (const h of prims.hands) parts.push(sculpt(h, { cell: Math.min(CELL.hand * k, 0.02) }));
    for (const f of prims.feet) parts.push(sculpt(f, { cell: Math.min(CELL.foot * k, 0.022) }));
    const M = mergeSculpts(parts);
    saddle(M, B, rest);
    return (T.data[l] = M);
  };
  T.geometry = (l) => {
    if (T.lods[l]) return T.lods[l];
    const M = T.sculptLod(l);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(M.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(M.normal, 3));
    g.setAttribute('color', new THREE.BufferAttribute(M.color, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(M.skinIndex, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(M.skinWeight, 4));
    const hair = new Float32Array(M.vertices * 2);
    for (let v = 0; v < M.vertices; v++) (hair[v * 2] = M.fur[v]), (hair[v * 2 + 1] = M.bare[v]);
    g.setAttribute('aHair', new THREE.BufferAttribute(hair, 2));
    g.setIndex(new THREE.BufferAttribute(M.index, 1));
    // (the skin, shell 0, and the shells of hair over it: fewer a level out, none at the far one)
    const n = l === 0 ? tier.shells : l === 1 ? Math.max(2, Math.ceil(tier.shells / 2)) : 0;
    g.setAttribute('aShell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n + 1 }, (_, i) => (n ? i / n : 0)), 1));
    g.instanceCount = n + 1;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.6);
    g.userData.triangles = M.triangles * (n + 1);
    g.userData.shells = n;
    return (T.lods[l] = g);
  };
  TEMPLATES.set(key, T);
  return T;
}

/** A silverback's saddle: silver over his back, his loins and the backs of his thighs, shorter hair there. */
function saddle(M, B, rest) {
  if (!(B.saddle > 0)) return;
  const y0 = rest[BI.pelvis][1] - 0.2, y1 = rest[BI.spine2][1] + 0.16;
  const ss = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let v = 0; v < M.vertices; v++) {
    if (M.bare[v] > 0.3) continue;
    const x = M.position[v * 3], y = M.position[v * 3 + 1], z = M.position[v * 3 + 2];
    // (on the trunk and the thighs' backs, not the arms; behind)
    const k = B.saddle * ss(0.02, -0.06, z) * ss(-0.1, 0.35, M.normal[v * 3 + 2] * -1) * ss(y0, y0 + 0.14, y) * ss(y1, y1 - 0.14, y) * ss(0.3, 0.2, Math.abs(x));
    if (k <= 0) continue;
    for (let c = 0; c < 3; c++) M.color[v * 3 + c] += (SILVER[c] - M.color[v * 3 + c]) * k;
    M.fur[v] *= 1 - 0.45 * k;
  }
}

/* ───────────────────────────── the coat ───────────────────────────── */

let COAT = null;
/** The coat: the skin and its shells of hair in one draw; bare skin leathery with a sheen; the eyes wet. */
function coatMaterial() {
  if (COAT) return COAT;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0 });
  const U = { uDensity: { value: 440 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShell;\nattribute vec2 aHair;\nvarying float vShell;\nvarying vec3 vFP;\nvarying vec2 vHair;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vShell = aShell;
vFP = position;
vHair = aHair;
// (the shells out along the normal, the hair lying down a little; none over bare skin)
float apeFur = aHair.x * (1.0 - smoothstep(0.3, 0.7, aHair.y));
transformed += normal * aShell * apeFur;
transformed.y -= aShell * aShell * apeFur * 0.4;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uDensity;
varying float vShell;
varying vec3 vFP;
varying vec2 vHair;
float apeH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float apeN(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(apeH(i), apeH(i + vec3(1, 0, 0)), f.x), mix(apeH(i + vec3(0, 1, 0)), apeH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(apeH(i + vec3(0, 0, 1)), apeH(i + vec3(1, 0, 1)), f.x), mix(apeH(i + vec3(0, 1, 1)), apeH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 apeBump(vec3 sp, vec3 sn, vec2 dH, float fd) {
  vec3 sx = dFdx(sp), sy = dFdy(sp);
  vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);
  return normalize(abs(det) * sn - g);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float bareK = clamp(vHair.y, 0.0, 1.0);
  // the hair in tufts: as fine as strands close to, and from further off each a lock of them (twice as
  // broad at each step, never finer than a pixel or two: the coat stays shaggy at its edge at any distance)
  float px = length(fwidth(vFP));
  float sc = exp2(max(0.0, ceil(log2(max(px * uDensity * 0.75, 1e-4)))));
  vec3 cp = vFP * (uDensity / sc);
  vec3 q = floor(cp);
  if (vShell > 0.001) {
    if (bareK > 0.5 || vHair.x < 0.002) discard;
    float len = 0.35 + 0.65 * apeH(q);
    // (each a thin cone, anywhere in its cell: thinner to its tip; the shorter ones end below the outer shells; the dark skin shows between them)
    vec3 f = fract(cp) - 0.5 - (vec3(apeH(q + 1.3), apeH(q + 5.1), apeH(q + 8.7)) - 0.5) * 0.45;
    if (len < vShell || dot(f, f) > 0.16 * (1.0 - 0.8 * vShell / len)) discard;
    // each its own shade, lighter to its tip (a black coat shows by its sheen)
    diffuseColor.rgb *= (0.7 + 0.6 * apeH(q + 3.7)) * (0.55 + 1.5 * vShell);
  } else if (vHair.y < 1.5) {
    // the skin: under the hair dark
    diffuseColor.rgb *= mix(0.5, 1.0, bareK);
  }
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
if (vShell < 0.001 && vHair.y > 0.3 && vHair.y < 1.5) {
  // bare skin: leathery, creased (finer than a pixel: left smooth)
  float fpx = length(fwidth(vFP));
  float h = 0.0005 * apeN(vFP * 140.0) * (1.0 - smoothstep(0.2, 0.6, fpx * 140.0)) + 0.0006 * abs(apeN(vFP * vec3(330.0, 660.0, 330.0)) - 0.5) * (1.0 - smoothstep(0.2, 0.6, fpx * 500.0));
  normal = apeBump(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)) * 14.0 * clamp(vHair.y, 0.0, 1.0), faceDirection);
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
// (an eye wet; bare skin with a sheen; hair matt but for its tips)
roughnessFactor = vHair.y > 1.5 ? 0.07 : mix(0.7 - 0.3 * vShell, 0.4, clamp(vHair.y, 0.0, 1.0));`,
      );
  };
  m.customProgramCacheKey = () => 'ape-coat-v3';
  m.userData.U = U;
  return (COAT = m);
}

/* ───────────────────────────── what it holds ───────────────────────────── */

let HELD = null;
/** A branch torn off (its twigs, its leaves), a handful of stems, a stone: each a small mesh, its colours by vertex. */
function heldGeometries() {
  if (HELD) return HELD;
  const paint = (g, c) => {
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set(c, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g.index ? g.toNonIndexed() : g;
  };
  const bark = [0.12, 0.075, 0.04], leaf = [0.07, 0.17, 0.035], stem = [0.16, 0.26, 0.07], stone = [0.2, 0.19, 0.18];
  const M4 = (p, r, s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
  const parts = [paint(new THREE.CylinderGeometry(0.012, 0.022, 0.95, 7, 4).applyMatrix4(M4([0, 0.3, 0], [0, 0, 0.08])), bark)];
  for (const [y, a, L] of [[0.35, 0.9, 0.4], [0.5, -0.8, 0.36], [0.62, 0.5, 0.3], [0.7, -0.4, 0.26]]) {
    parts.push(paint(new THREE.CylinderGeometry(0.005, 0.01, L, 5).applyMatrix4(M4([Math.sin(a) * L * 0.42, y + Math.cos(a) * L * 0.42, 0.02 * a], [0, a * 2, -a])), bark));
    for (let k = 0; k < 5; k++) {
      const u = 0.35 + 0.16 * k, s = k % 2 ? 1 : -1;
      parts.push(paint(new THREE.SphereGeometry(0.06, 5, 3).applyMatrix4(M4([Math.sin(a) * L * u + 0.03 * s, y + Math.cos(a) * L * u, 0.04 * s], [0.6 * s, k, a], [1, 0.12, 0.5])), leaf));
    }
  }
  const branch = mergeGeometries(parts);
  const sp = [];
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05, r = 0.012;
    sp.push(paint(new THREE.CylinderGeometry(0.004, 0.008, 0.5 + 0.06 * (k % 3), 5).applyMatrix4(M4([Math.cos(a) * r, 0.16, Math.sin(a) * r], [0.1 * Math.sin(a), 0, 0.1 * Math.cos(a)])), stem));
    sp.push(paint(new THREE.SphereGeometry(0.05, 5, 3).applyMatrix4(M4([Math.cos(a) * 0.04, 0.4 + 0.03 * (k % 3), Math.sin(a) * 0.04], [a, a * 2, 0.5], [1, 0.1, 0.4])), leaf));
  }
  const stems = mergeGeometries(sp);
  const rock = paint(new THREE.IcosahedronGeometry(0.085, 1), stone);
  const rp = rock.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const h = Math.sin(rp.getX(i) * 71 + rp.getY(i) * 37 + rp.getZ(i) * 53) * 0.5 + 0.5;
    rp.setXYZ(i, rp.getX(i) * (0.85 + 0.3 * h) * 1.2, rp.getY(i) * (0.8 + 0.3 * h) * 0.8, rp.getZ(i) * (0.85 + 0.3 * h));
  }
  rock.computeVertexNormals();
  return (HELD = { branch, stems, rock, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }) });
}

/* ───────────────────────────── one of them ───────────────────────────── */

/** One ape's figure: its bones (each set in the ape's own frame by the pose's solve), its skin, what it holds. */
function buildApe(m, tier) {
  const T = apeTemplate(buildOf(m.species, m.role), tier);
  const root = new THREE.Group();
  const bones = BONES.map(([n]) => {
    const o = new THREE.Bone();
    o.name = n;
    root.add(o);
    return o;
  });
  const inv = T.rest.map((p) => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
  const skeleton = new THREE.Skeleton(bones, inv);
  // (the coarsest first: there at once; the finer ones as it comes near)
  const mesh = new THREE.SkinnedMesh(T.geometry(2), coatMaterial());
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  root.add(mesh);
  const H = heldGeometries();
  const held = new THREE.Mesh(H.stems, H.mat);
  held.visible = false;
  held.castShadow = true;
  bones[BI.handR].add(held);
  return { root, bones, skeleton, mesh, T, lod: 2, held, heldKind: null, P: null, S: null, m };
}

const Q = new THREE.Quaternion();

export class ApeRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'apes';
    parent.add(this.group);
    this.figs = new Map();
    this.thrown = new Map();
    this.tier = APE_TIERS.high;
    this.world = null;
    this.stats = { apes: 0, drawn: 0, calls: 0, triangles: 0, ms: 0, sculptMs: 0 };
  }

  /** The quality tier (render/view.js setQuality): the sculpts and the shells of another tier (the figures made again). */
  setQuality(preset) {
    const t = APE_TIERS[preset?.name] ?? APE_TIERS.high;
    if (t === this.tier) return;
    this.tier = t;
    this.clear();
  }

  clear() {
    for (const F of this.figs.values()) {
      this.group.remove(F.root);
      F.skeleton.dispose();
    }
    this.figs.clear();
    for (const o of this.thrown.values()) this.group.remove(o);
    this.thrown.clear();
  }

  update(world, time, dt, eye) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    if (world !== this.world) {
      this.world = world;
      this.clear();
    }
    const list = world?.apes ?? [];
    const st = this.stats;
    st.apes = list.length;
    st.drawn = st.calls = st.triangles = 0;
    st.sculptMs = 0;
    if (!list.length && !this.figs.size && !world?.apeThrown?.length) return;
    const tier = this.tier;
    let sculpted = false;
    const live = new Set(list);
    for (const [m, F] of this.figs)
      if (!live.has(m)) {
        this.group.remove(F.root);
        F.skeleton.dispose();
        this.figs.delete(m);
      }
    const k = Math.min(1, Math.max(0, dt || 0.016) * 9);
    // (the finest level for the nearest few only: a troop all round the camera stays within the tier's means)
    const dist = (m) => (eye ? Math.hypot(eye.x - m.p[0], eye.y - m.p[1], eye.z - m.p[2]) : 0);
    let nearCut = Infinity;
    if (list.length > tier.near) {
      const ds = (this._ds ??= []);
      ds.length = 0;
      for (const m of list) ds.push(dist(m));
      ds.sort((a, b) => a - b);
      nearCut = ds[tier.near - 1];
    }
    for (const m of list) {
      const d = dist(m);
      let F = this.figs.get(m);
      if (m.hidden || d > tier.far) {
        if (F) F.root.visible = false;
        continue;
      }
      if (!F) {
        F = buildApe(m, tier);
        this.figs.set(m, F);
        this.group.add(F.root);
      }
      F.root.visible = true;
      // its level of detail by the distance (bigger: from further); a finer sculpt made one a frame at most
      const sz = (m.size ?? 1) * (SPECIES_SIZE[m.species] ?? 1);
      const want = d < tier.lod[0] * sz && d <= nearCut ? 0 : d < tier.lod[1] * sz ? 1 : 2;
      if (want !== F.lod) {
        let l = want;
        if (!F.T.lods[l] && sculpted) l = F.lod;
        if (l !== F.lod) {
          if (!F.T.lods[l]) {
            const s0 = typeof performance !== 'undefined' ? performance.now() : 0;
            F.T.geometry(l);
            sculpted = true;
            st.sculptMs += (typeof performance !== 'undefined' ? performance.now() : 0) - s0;
          }
          F.mesh.geometry = F.T.geometry(l);
          F.lod = l;
          F.mesh.castShadow = l < 2;
        }
      }
      // where it stands; its pose eased from the last to this one, solved, its bones set
      F.root.position.set(m.p[0], m.p[1], m.p[2]);
      F.root.rotation.set(0, m.yaw ?? 0, 0, 'YXZ');
      F.root.scale.setScalar(sz);
      const aim = poseOf(m, time);
      const cyclic = m.anim === 'walk' || m.anim === 'run' || m.anim === 'carry' || m.anim === 'climb';
      if (!F.P || F.anim === m.anim && cyclic) F.P = F.P && F.anim === m.anim ? blendPose(F.P, aim, Math.min(1, k * 3)) : aim;
      else blendPose(F.P, aim, k);
      F.anim = m.anim;
      F.S = solvePose(F.T.rest, F.P, F.S);
      if (F.P.rootRoll) F.root.rotation.z = F.P.rootRoll;
      for (let i = 0; i < F.bones.length; i++) {
        const b = F.bones[i], p = F.S.pos[i], q = F.S.quat[i];
        b.position.set(p[0], p[1], p[2]);
        b.quaternion.set(q[0], q[1], q[2], q[3]);
      }
      // what it holds, in its right hand
      const kind = m.carry?.kind ?? null;
      if (kind !== F.heldKind) {
        F.heldKind = kind;
        if (kind) {
          F.held.geometry = heldGeometries()[kind] ?? heldGeometries().stems;
          // (across the palm, its butt out of the fist)
          const r = F.T.rest;
          F.held.position.set(r[BI.fingAR][0] - r[BI.handR][0] + 0.02, r[BI.fingAR][1] - r[BI.handR][1], 0.0);
          F.held.rotation.set(Math.PI / 2 - 0.3, 0, 0.3);
        }
      }
      F.held.visible = !!kind && d < tier.lod[1] * 2;
      st.drawn++;
      st.calls += 1 + (F.held.visible ? 1 : 0);
      st.triangles += F.mesh.geometry.userData.triangles ?? 0;
    }
    // what was thrown: in the air, and where it lies
    const flying = world?.apeThrown ?? [];
    const seen = new Set(flying);
    for (const [T, o] of this.thrown)
      if (!seen.has(T)) {
        this.group.remove(o);
        this.thrown.delete(T);
      }
    for (const T of flying) {
      let o = this.thrown.get(T);
      if (!o) {
        const H = heldGeometries();
        o = new THREE.Mesh(H[T.kind] ?? H.branch, H.mat);
        o.castShadow = true;
        o.scale.setScalar(T.size ?? 1);
        this.thrown.set(T, o);
        this.group.add(o);
      }
      o.position.set(T.p[0], T.p[1], T.p[2]);
      o.rotation.set(T.rot[0], T.rot[1], T.landed ? Math.PI / 2 : T.rot[2]);
      st.calls++;
    }
    st.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    void Q;
  }

  dispose() {
    this.clear();
    this.parent.remove(this.group);
  }
}
