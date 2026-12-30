import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cullDynamic } from './culling.js';
import { mat } from './materials.js';
import { barkGeometry, barkMaterial, treeMossVec } from './trees.js';
import { barkKey, setBarkMoss } from './barkLook.js';
import CLOSE from '../files/rules/treeClose.json' with { type: 'json' };
import { coverGeometry } from './coverFigures.js';
import { TREE_DETAIL_SWITCH, TREE_DETAIL_TIERS, treeGrowth, deadWoodGrowth, trunkLine, closeSet, climberSeason, litterSeason, onTrunk, growthLife } from '../sim/treeDetail.js';

/**
 * What grows on a tree, drawn close up (PLAN3 FJ): the close rung of a tree's ladder
 * (sim/treeDetail.js; render/quality.js TIER_SECTIONS.treeDetail). Only the nearest `trees` trees and
 * pieces of dead wood within `close` m of the eye have any of it; past that nothing here is drawn or
 * even made. What a tree carries is its own (treeGrowth, by its seed); here it becomes instances in a
 * few pools shared by every tree in reach, so a whole wood close up is a dozen draws:
 *
 *   roots      the trunk's own bark (render/trees.js barkMaterial, batched: the same shader, the same
 *              look, moss and wet as the stem), a tapering flange from the bole into the ground; one
 *              pool a bark kind in reach
 *   brackets   shelf fungi in banded tiers, a birch's pale hoof, a conifer's red-belted conk
 *   mushrooms  honey fungus round the foot (its file's: render/coverFigures.js, nature/plants/mushrooms' honey)
 *   stems      a climber's stems on the bark
 *   leaves     its leaves (ivy's lobed leaf; a creeper's the same, crimson in autumn, none in
 *              winter), and the fallen leaves at a broadleaf's foot (by the season)
 *   pads       moss cushions; lichen rosettes (grey-green, yellow)
 *   mistletoe  balls in the crown (evergreen, their white berries in winter)
 *   resin      drops and runs of amber on a conifer; nest: a wasp's paper nest
 *
 * No step to see: a tree coming into reach grows its things in over the outer quarter of `close`
 * (their size × its `fade`, in eighths), and the pools are filled again only when the set of trees,
 * a fade, the season or a tree's state changes (a few times a second while you walk; never while you
 * stand). With the tree (AAA-12): each growth goes as the part of the bark under it chars (its segment's
 * char, growthLife: the soft things shrivel, the fungi blacken, all gone by charGone); a tree burnt away has
 * none; a felled one's growths above the cut go with its trunk (swung about the cut by its fall, render/trees.js
 * fall): while it topples each frame by how far over it is (its fallK: WP-TREES3, filled again every frame
 * until it lies), then lying with it; those below stay on its stump, its roots, mushrooms and fallen leaves on
 * the ground. The roots run into the ground where it is (on a slope), the fallen leaves lie along its slope; the
 * moss cushions grow and shrink with the tree's own moss over the days (its shade and side: sim/mossLife.js
 * t.moss; the world's where it has none) and brown as it dries, the roots' bark takes its moss as the stem's.
 * The fire's own voxels are not touched: this is drawing only.
 *
 * Culling: every pool by cullDynamic (render/culling.js): its sphere round what it holds now, an
 * empty pool drawn by no pass. Shadows: only the roots, the brackets and the mistletoe cast, on the
 * tiers that say so (`shadows`).
 *
 *   const R = new TreeDetailRenderer(root)
 *   R.setTier(name); R.setWorld(world)
 *   R.update(world, treesR, time, eye, { season })     each frame (render/view.js, after the trees')
 *   R.stats                                            { trees, roots, brackets, leaves, … , fills }
 */

const CAP = { roots: 256, brackets: 384, mushrooms: 256, stems: 6000, leaves: 14000, pads: 600, lichen: 600, mistletoe: 48, resin: 160, nest: 8 };

// ---------------------------------------------------------------- the shapes

function painted(g, col, smooth = false) {
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  // (smooth: its vertices welded first, so the normals round it off; else each face flat: a leaf, a twig)
  if (smooth) {
    g = mergeVertices(g.index ? g.toNonIndexed() : g, 1e-5);
    g.computeVertexNormals();
    g = g.toNonIndexed();
  } else {
    g = g.index ? g.toNonIndexed() : g;
    g.computeVertexNormals();
  }
  const P = g.attributes.position;
  const c = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) c.set(col(P.getX(i), P.getY(i), P.getZ(i)), i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * A bracket: a half disc growing out of the wood along +z (unit: 1 wide each way, its back at z 0),
 * its rim waved, its top banded from the wood out, pale pores under.
 * shelf: thin, banded brown, grey and cream; hoof: thick and round, pale tan; conk: thick, dark with a red belt.
 */
function bracketGeometry(kind) {
  const g = new THREE.SphereGeometry(1, 22, 10, 0, Math.PI);
  const thick = kind === 'shelf' ? 0.26 : kind === 'hoof' ? 0.55 : 0.46;
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const a = Math.atan2(z, x);
    const rr = Math.hypot(x, z);
    const wave = kind === 'shelf' ? 1 + 0.07 * Math.sin(a * 7) * rr + 0.04 * Math.sin(a * 13 + 1) * rr : 1;
    x *= wave;
    z *= wave * (kind === 'shelf' ? 0.85 : 0.75);
    // (the top a low dome sloping to the rim, the underside flat or a little hollow: a hoof's is level)
    y = y > 0 ? y * thick * (kind === 'shelf' ? 0.6 + 0.4 * (1 - rr) : 1) : y * thick * (kind === 'shelf' ? 0.5 : 0.25);
    if (kind === 'shelf') y += 0.03 * Math.sin(rr * 16) * rr;
    P.setXYZ(i, x, y, z);
  }
  const bands = { shelf: [[0.2, 0.12, 0.07], [0.42, 0.3, 0.17], [0.16, 0.13, 0.11], [0.5, 0.4, 0.26], [0.3, 0.2, 0.12], [0.62, 0.52, 0.36]] };
  return painted(g, (x, y, z) => {
    const rr = Math.min(1, Math.hypot(x, z / 0.8));
    if (y < -0.004) return kind === 'conk' ? [0.5, 0.44, 0.3] : kind === 'hoof' ? [0.62, 0.56, 0.44] : [0.56, 0.5, 0.36];
    if (kind === 'shelf') return rr > 0.93 ? [0.7, 0.64, 0.48] : bands.shelf[Math.floor(rr * 9) % 6];
    if (kind === 'hoof') return lerp3([0.5, 0.4, 0.28], [0.74, 0.66, 0.52], Math.min(1, rr * 1.1));
    // the red-belted conk: grey-black by the wood, a red-orange belt, a cream rim
    return rr < 0.55 ? [0.09, 0.08, 0.075] : rr < 0.86 ? lerp3([0.3, 0.07, 0.03], [0.62, 0.22, 0.05], (rr - 0.55) / 0.31) : [0.86, 0.8, 0.62];
  }, true);
}

/** An ivy leaf, flat in x-z, its stalk at the origin, its tip at +z 1: five lobes, folded a little along its midrib, the veins paler. */
function leafGeometry() {
  // (the outline, one half; mirrored)
  const half = [[0, 0], [0.16, -0.1], [0.44, -0.04], [0.5, 0.16], [0.34, 0.3], [0.46, 0.5], [0.26, 0.56], [0.2, 0.74], [0, 1]];
  const pos = [], col = [];
  const mid = (z) => [0, 0.0, z];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (const side of [1, -1]) {
    for (let k = 0; k < half.length - 1; k++) {
      const A = half[k], B = half[k + 1];
      const a = [A[0] * side, -0.1 * A[0] * A[0] + 0.07 * A[0], A[1]];
      const b = [B[0] * side, -0.1 * B[0] * B[0] + 0.07 * B[0], B[1]];
      const m0 = mid(Math.max(0, A[1])), m1 = mid(Math.max(0, B[1]));
      if (side > 0) (tri(m0, a, b), tri(m0, b, m1));
      else (tri(m0, b, a), tri(m0, m1, b));
      // (paler along the midrib, darker to the edge)
      for (const q of side > 0 ? [0, 1, 1, 0, 1, 0] : [0, 1, 1, 0, 0, 1]) col.push(q ? 0.86 : 1.12, q ? 0.9 : 1.12, q ? 0.86 : 1.0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** A moss cushion: a low lumpy dome on the x-z plane (its top +y), greens. */
function padGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const lump = 1 + 0.16 * Math.sin(x * 7.1 + z * 3.3) * Math.cos(z * 6.3 - x * 2.1) + 0.08 * Math.sin(x * 15 + y * 9 + z * 12);
    P.setXYZ(i, x * lump, Math.max(-0.05, y) * 0.5 * lump, z * lump);
  }
  return painted(g, (x, y, z) => {
    const t = 0.5 + 0.5 * Math.sin(x * 23 + z * 17 + y * 31);
    const k = 0.5 + 0.8 * Math.max(0, y);
    return [(0.05 + 0.06 * t) * k, (0.095 + 0.08 * t) * k, (0.015 + 0.02 * t) * k];
  }, true);
}

/** A lichen rosette: a thin ruffled disc on the x-z plane, lobed at its rim, paler to the edge (tinted by its instance). */
function lichenGeometry() {
  const s = new THREE.Shape();
  const N = 40;
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI * 2;
    const r = 0.72 + 0.2 * Math.sin(a * 7) + 0.08 * Math.sin(a * 17 + 1);
    if (k === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ShapeGeometry(s, 1);
  g.rotateX(-Math.PI / 2);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), z = P.getZ(i);
    const r = Math.hypot(x, z);
    P.setY(i, 0.05 * r * Math.sin(Math.atan2(z, x) * 9) + 0.04 * (1 - r));
  }
  return painted(g, (x, y, z) => {
    const r = Math.hypot(x, z);
    const k = 0.7 + 0.45 * r;
    return [k, k, k];
  });
}

/** A ball of mistletoe (radius 1 about the origin, hanging from the bough above): forking green twigs, paired leaves, white berries. */
function mistletoeGeometry() {
  const parts = [];
  let s = 12345;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const green = [0.3, 0.42, 0.1], twig = [0.34, 0.4, 0.12];
  const leaf = (p, d) => {
    // (a narrow oval, two triangles each way, along d from p)
    const L = 0.2 + r() * 0.1, W = 0.045;
    const up = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(d, up).normalize().multiplyScalar(W);
    const a = p.clone(), m = p.clone().addScaledVector(d, L * 0.55), b = p.clone().addScaledVector(d, L);
    const g = new THREE.BufferGeometry();
    const v = [a, m.clone().add(side), b, a, b, m.clone().sub(side)];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v.flatMap((q) => [q.x, q.y, q.z]), 3));
    parts.push(painted(g, () => lerp3(green, [0.4, 0.5, 0.14], r())));
  };
  const grow = (p, d, len, depth) => {
    const q = p.clone().addScaledVector(d, len);
    const cyl = new THREE.CylinderGeometry(0.012, 0.016, len, 4, 1, true);
    cyl.translate(0, len / 2, 0);
    cyl.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d));
    cyl.translate(p.x, p.y, p.z);
    parts.push(painted(cyl, () => twig));
    if (depth >= 3) {
      // (a pair of leaves at the tip, a berry between them now and then)
      const side = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).cross(d).normalize();
      leaf(q, d.clone().addScaledVector(side, 0.55).normalize());
      leaf(q, d.clone().addScaledVector(side, -0.55).normalize());
      if (r() < 0.5) {
        const b = new THREE.IcosahedronGeometry(0.03, 0);
        b.translate(q.x, q.y, q.z);
        parts.push(painted(b, () => [0.9, 0.9, 0.8]));
      }
      return;
    }
    // (it forks in two, again and again: its way of growing)
    const side = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).cross(d).normalize();
    for (const k of [-1, 1]) grow(q, d.clone().addScaledVector(side, k * (0.5 + r() * 0.3)).normalize(), len * (0.72 + r() * 0.15), depth + 1);
  };
  for (let k = 0; k < 9; k++) {
    const d = new THREE.Vector3(r() - 0.5, r() * 1.2 - 0.75, r() - 0.5).normalize();
    grow(new THREE.Vector3(0, 0, 0), d, 0.3 + r() * 0.1, 0);
  }
  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
}

/** A drop of resin: a bead hanging down the bark (its back at z 0, out +z; stretched down by its instance). */
function resinGeometry() {
  const g = new THREE.SphereGeometry(1, 10, 8);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i);
    // (a teardrop: narrow above, round below)
    const k = y > 0 ? 1 - 0.75 * y * y : 1;
    P.setXYZ(i, P.getX(i) * k, y, Math.max(-0.2, P.getZ(i) * k * 0.7));
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

/** A wasp nest: a paper teardrop hanging (its top at y 0, 1.5 long, radius 1), in scalloped bands of grey and tan, its hole at the bottom. */
function nestGeometry() {
  const pts = [];
  for (let k = 0; k <= 16; k++) {
    const t = k / 16;
    // (an egg hanging by its narrow top, fullest below its middle, closing to the hole at the bottom; its paper in overlapping shells)
    const rad = 0.6 * Math.pow(Math.sin(Math.PI * (0.06 + 0.9 * Math.pow(t, 0.85))), 0.75) + 0.018 * Math.sin(t * 44);
    pts.push(new THREE.Vector2(Math.max(0.03, rad), -t * 1.5));
  }
  // (bottom up: a lathe's faces look out when its points climb)
  const g = new THREE.LatheGeometry(pts.reverse(), 20);
  return painted(g, (x, y, z) => {
    const a = Math.atan2(z, x);
    const band = Math.sin(y * 26 + Math.sin(a * 5) * 1.6 + Math.sin(a * 2 + y * 3));
    if (y < -1.46) return [0.04, 0.035, 0.03];
    return band > 0.35 ? [0.42, 0.39, 0.33] : band > -0.3 ? [0.3, 0.285, 0.25] : [0.36, 0.31, 0.23];
  }, true);
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _c = new THREE.Color();
const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3();
// (a felled tree's fall: the matrix its growths above the cut lie by, AAA-12)
const _fm = new THREE.Matrix4(), _fr = new THREE.Matrix4(), _ft = new THREE.Matrix4(), _fp = new THREE.Vector3(), _fa = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _mv = [0, 0, 0, 0];

/**
 * How far over a felled tree's growths are drawn (0 standing .. 1 lying): toppling (state 3), as far as the drawn
 * tree is (render/trees.js fall: its fallK); else lying.
 */
export function fallMatrixK(state, it) {
  return state === 3 ? Math.min(1, Math.max(0, it?.fallK ?? 0)) : 1;
}

/** A matrix whose +y is the unit n (out of the bark), turned `roll` about it, at p, scaled s (sy its height). */
function onSurface(p, n, roll, sx, sy, sz) {
  _y.set(n[0], n[1], n[2]);
  _q.setFromUnitVectors(UP, _y);
  if (roll) _q.multiply(_q2.setFromAxisAngle(UP, roll));
  return _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(sx, sy, sz));
}
/** A matrix whose +z is the unit n (out of the bark) and whose +y is up (a bracket, a drop on a stem). */
function outOf(p, n, sx, sy, sz) {
  _z.set(n[0], n[1], n[2]);
  if (Math.abs(_z.y) > 0.95) _x.set(1, 0, 0);
  else _x.crossVectors(UP, _z).normalize();
  _y.crossVectors(_z, _x).normalize();
  _m.makeBasis(_x, _y, _z);
  _m.scale(_s.set(sx, sy, sz));
  return _m.setPosition(p[0], p[1], p[2]);
}

export class TreeDetailRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'treeDetail';
    parent.add(this.group);
    this.tier = TREE_DETAIL_TIERS.medium;
    this.tierName = 'medium';
    this.pools = null;
    this.rootPools = new Map();
    this.held = new Set();
    this.sig = '';
    this.nextT = -1;
    this.season = 'summer';
    this.stats = { trees: 0, roots: 0, brackets: 0, mushrooms: 0, stems: 0, leaves: 0, pads: 0, lichen: 0, mistletoe: 0, resin: 0, nest: 0, fills: 0, fillMs: 0 };
  }

  setTier(name) {
    this.tierName = TREE_DETAIL_TIERS[name] ? name : 'medium';
    this.tier = TREE_DETAIL_TIERS[this.tierName];
    this.sig = '';
    this.nextT = -1;
  }

  setWorld(w) {
    this.world = w;
    this.cands = null;
    this.held.clear();
    this.sig = '';
    this.nextT = -1;
    this.clear();
    for (const P of this.rootPools.values()) {
      this.group.remove(P.mesh);
      P.mesh.geometry.dispose();
      P.mesh.material.dispose();
    }
    this.rootPools.clear();
  }

  build() {
    const pool = (geo, material, cap, { color = true, shadow = false } = {}) => {
      const m = new THREE.InstancedMesh(geo, material, cap);
      if (color) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      m.count = 0;
      m.castShadow = false;
      m.receiveShadow = true;
      m.userData.shadowCaster = shadow;
      m.matrixAutoUpdate = false;
      cullDynamic(m, { pad: 0.05 });
      this.group.add(m);
      return m;
    };
    const fungus = mat('organic', { color: 0xffffff, vertexColors: true, rough: 0.8, vary: 0.3 });
    const leafM = mat('foliage', { color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, rough: 0.45, vary: 0.25 });
    const honey = coverGeometry('mushrooms', 'honey');
    this.pools = {
      shelf: pool(bracketGeometry('shelf'), fungus, CAP.brackets, { shadow: true }),
      hoof: pool(bracketGeometry('hoof'), fungus, 96, { shadow: true }),
      conk: pool(bracketGeometry('conk'), fungus, 96, { shadow: true }),
      mushrooms: pool(honey, fungus, CAP.mushrooms),
      stems: pool(new THREE.CylinderGeometry(0.8, 1, 1, 5, 1, true).translate(0, 0.5, 0), mat('woodDark', { color: 0x4a3626, rough: 0.9 }), CAP.stems, { color: false }),
      leaves: pool(leafGeometry(), leafM, CAP.leaves),
      pads: pool(padGeometry(), mat('foliage', { color: 0xffffff, vertexColors: true, rough: 0.98, vary: 0.4 }), CAP.pads),
      lichen: pool(lichenGeometry(), mat('organic', { color: 0xffffff, vertexColors: true, rough: 0.95, side: THREE.DoubleSide, vary: 0.3 }), CAP.lichen),
      mistletoe: pool(mistletoeGeometry(), mat('foliage', { color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, rough: 0.6 }), CAP.mistletoe, { color: false, shadow: true }),
      resin: pool(resinGeometry(), mat('organic', { color: 0xc8771c, rough: 0.12, vary: 0.2, emissive: 0x3a1c04, emissiveIntensity: 0.35 }), CAP.resin, { color: false }),
      nest: pool(nestGeometry(), mat('paper', { color: 0xffffff, vertexColors: true, rough: 0.95 }), CAP.nest, { color: false, shadow: true }),
    };
  }

  clear() {
    if (this.pools) for (const m of Object.values(this.pools)) m.count = 0;
    for (const P of this.rootPools.values()) P.mesh.count = 0;
    for (const k in this.stats) if (k !== 'fills' && k !== 'fillMs') this.stats[k] = 0;
  }

  /** The roots' pool for a bark kind: the trees' own batched bark material, each instance its tree's foot and height. */
  rootPool(treesR, t) {
    const key = `${t.species}|${barkKey(t.species, t.kind)}`;
    let P = this.rootPools.get(key);
    if (P) return P;
    const g = barkGeometry(8).clone();
    g.setAttribute('aTree', new THREE.InstancedBufferAttribute(new Float32Array(CAP.roots * 4), 4));
    g.setAttribute('aLeafS', new THREE.InstancedBufferAttribute(new Float32Array(CAP.roots).fill(0.25), 1));
    g.setAttribute('aMoss', new THREE.InstancedBufferAttribute(new Float32Array(CAP.roots * 4), 4));
    const mesh = new THREE.InstancedMesh(g, barkMaterial(t.species, { ...treesR.windU }, true, t.kind), CAP.roots);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP.roots * 3).fill(1), 3);
    mesh.count = 0;
    mesh.receiveShadow = true;
    mesh.userData.shadowCaster = true;
    mesh.matrixAutoUpdate = false;
    cullDynamic(mesh, { pad: 0.1 });
    this.group.add(mesh);
    this.rootPools.set(key, (P = { mesh, n: 0 }));
    return P;
  }

  /** What could get the close rung: every tree with a trunk, every piece of dead wood (made once a world). */
  candidates(world, treesR) {
    if (this.cands && this.itemsRef === treesR?.items && this.candN === (world.trees?.length ?? 0) + (world.deadWood?.length ?? 0)) return this.cands;
    this.itemsRef = treesR?.items;
    const itemOf = new Map();
    for (const it of treesR?.items ?? []) if (it.t) itemOf.set(it.t, it);
    const out = [];
    // (a tree's growths are made when it first comes into reach, treeGrowth: a forest's thousands are never all made)
    for (const t of world.trees ?? []) {
      const T = trunkLine(t);
      if (T && t.kind !== 'bamboo') out.push({ p: T.foot, G: null, t, it: itemOf.get(t) ?? null });
    }
    for (const d of world.deadWood ?? []) out.push({ p: d.p, G: null, d });
    this.candN = (world.trees?.length ?? 0) + (world.deadWood?.length ?? 0);
    return (this.cands = out);
  }

  /** How charred a tree's bole is (0..1, as render/trees.js shades its first segment); 2: burnt or gone; 3: felled and still toppling. */
  state(c) {
    if (c.d) return 0;
    const t = c.t;
    if (t.burnt) return 2;
    const it = c.it;
    if (t.fall) return (it?.fallK ?? 0) < 1 ? 3 : this.segChar(c, 0) >= 1 ? 2 : Math.max(0, this.segChar(c, 0));
    if (!it?.segMesh) return 0;
    if (it.segShown && it.segShown[0] === 0) return 2;
    return this.segChar(c, 0);
  }
  /** A segment's char (0..1, as render/trees.js shades it); 1: gone (burnt away); 0 with no drawn tree. */
  segChar(c, si) {
    const it = c.it;
    if (!it?.segMesh || !(si >= 0)) return 0;
    if (it.segShown && it.segShown[si] === 0 && !it.stumpOnly?.has(si) && !it.cutSeg?.has(si) && !it.t?.fall) return 1;
    const b = it.segMesh.instanceColor.array[si * 3 + 2];
    return b === undefined ? 0 : Math.min(1, Math.max(0, (1 - b) / 0.85));
  }

  /** Each frame: the nearest trees' growths, filled again only when something changed. eye: [x, y, z] in the world's frame. */
  update(world, treesR, time, eye, o = {}) {
    const T = this.tier;
    if (!world || !eye || !(T.close > 0) || !TREE_DETAIL_SWITCH.on || (!world.trees?.length && !world.deadWood?.length)) {
      if (this.stats.trees) this.clear();
      this.sig = '';
      return;
    }
    const season = o.season ?? 'summer';
    // (the moss's cover and water over the days, sim/mossLife.js: the bark's moss and the cushions)
    const moss = world.moss;
    setBarkMoss(moss);
    const mossSig = moss ? `${Math.round(moss.cover * 20)}:${Math.round(moss.water * 10)}` : '';
    this.moss = moss;
    // (looked at five times a second; at once on a new tier, world or season; every frame while a tree in reach topples)
    if (!this.toppling && time < this.nextT && time > this.nextT - 1 && season === this.season && this.sig) return;
    this.nextT = time + 0.2;
    this.season = season;
    const S = closeSet(this.candidates(world, treesR), eye, T, this.held);
    let sig = `${this.tierName}|${season}|${mossSig}`;
    let toppling = false;
    for (const e of S) {
      e.char = this.state(e.item);
      // (toppling: how far over, each frame; the tree's own moss in twentieths)
      if (e.char === 3) toppling = true;
      const tm = e.item.t?.moss;
      if (tm) sig += `~${Math.round(tm.cover * 20)}:${Math.round(tm.water * 10)}`;
      if (e.char === 3) sig += `^${(e.item.it?.fallK ?? 0).toFixed(4)}`;
      // (each growth's own segment: the sum of the drawn chars in sixths tells a change up the tree)
      let up = 0;
      const it = e.item.it;
      if (it?.segMesh && e.char < 2) {
        const C = it.segMesh.instanceColor.array;
        for (let k = 2; k < C.length; k += 3) up += Math.round((1 - C[k]) * 6);
        if (it.segShown) for (let k = 0; k < it.segShown.length; k++) up += it.segShown[k] === 0 ? 7 : 0;
      }
      sig += `|${e.item.t?.owner ?? 'd' + e.item.d.owner}:${e.fade}:${e.char >= 3 ? 'f' : e.char >= 2 ? 'x' : Math.round(e.char * 6)}:${up}`;
    }
    this.toppling = toppling;
    if (sig === this.sig) return;
    this.sig = sig;
    this.held = new Set(S.map((e) => e.item));
    this.fill(S, treesR, season, o.shadows ?? T.shadows);
  }

  fill(S, treesR, season, shadows) {
    const t0 = performance.now();
    // (made once the mushrooms' file is read: render/coverFigures.js; the scene waits on it)
    if (!this.pools && !coverGeometry('mushrooms', 'honey')) return;
    if (!this.pools) this.build();
    const P = this.pools, T = this.tier, st = this.stats;
    const n = { shelf: 0, hoof: 0, conk: 0, mushrooms: 0, stems: 0, leaves: 0, pads: 0, lichen: 0, mistletoe: 0, resin: 0, nest: 0 };
    for (const R of this.rootPools.values()) R.n = 0;
    let roots = 0, trees = 0;
    const put = (key, cap = P[key].instanceMatrix.count) => (n[key] < cap ? (P[key].setMatrixAt(n[key], _m), n[key]++) : -1);
    const tint = (key, i, r, g, b) => i >= 0 && P[key].setColorAt(i, _c.setRGB(r, g, b));
    const LS = litterSeason(season);
    for (const e of S) {
      const c = e.item;
      const G = (c.G ??= c.t ? treeGrowth(c.t, this.world) : deadWoodGrowth(c.d));
      if (e.char === 2 || !G) continue;
      trees++;
      // (charring: the soft things shrivel and go, the fungi blacken: each by its own segment's char, AAA-12)
      const segC = (si) => (c.t ? this.segChar(c, si) : 0);
      const lifeOf = (si) => growthLife(segC(si));
      const darkOf = (si) => 1 - CLOSE.growths.darken * Math.min(1, segC(si) / CLOSE.growths.charGone);
      const f = e.fade;
      // (felled: what was on it above the cut goes with the trunk, swung by its fall: toppling, as far over as the
      // drawn tree is now, render/trees.js fallK; down, lying with it. WP-TREES3: before, none while it toppled)
      const fall = c.t?.fall ?? null;
      let FM = null;
      if (fall) {
        const k = fallMatrixK(e.char, c.it);
        _fp.set(fall.pivot[0], fall.pivot[1], fall.pivot[2]);
        FM = _fm.makeTranslation(_fp.x, _fp.y, _fp.z).multiply(_fr.makeRotationAxis(_fa.set(fall.axis[0], fall.axis[1], fall.axis[2]), fall.angle * k)).multiply(_ft.makeTranslation(-_fp.x, -_fp.y, -_fp.z));
      }
      // (a growth at p on the tree: _m moved with the falling or fallen trunk if it was above the cut)
      const onTree = (p) => {
        if (!fall || p[1] <= fall.cutY) return true;
        _m.premultiply(FM);
        return true;
      };
      // --- the roots: the bole's own bark
      if (c.t && G.roots.length) {
        const R = this.rootPool(treesR, c.t);
        const A = R.mesh.geometry.attributes.aTree.array, Sx = R.mesh.geometry.attributes.aLeafS.array, C = R.mesh.instanceColor.array;
        const MA = R.mesh.geometry.attributes.aMoss.array;
        const mv = treeMossVec(c.t, _mv);
        const ht = c.it?.TU?.uHt.value ?? G.H;
        const col = c.it?.segMesh?.instanceColor.array;
        for (const r of G.roots) {
          if (R.n >= CAP.roots) break;
          const nx = Math.cos(r.a), nz = Math.sin(r.a);
          // (from inside the bole, a little up it, out and down into the ground)
          const a = _p.set(G.foot[0] + nx * G.R * 0.35, G.base + r.h * f, G.foot[2] + nz * G.R * 0.35);
          // (its end into the ground where the ground is: a slope's, AAA-12)
          const b = _x.set(G.foot[0] + nx * (G.R + r.len * f), (r.gy ?? G.base) - CLOSE.ground.rootSink, G.foot[2] + nz * (G.R + r.len * f));
          _y.subVectors(b, a);
          const L = _y.length();
          _y.divideScalar(L);
          _z.set(-nz, 0, nx); // (across it, level)
          const xv = _t.crossVectors(_z, _y).normalize(); // (its tall way, in the root's own plane)
          const m = R.mesh.instanceMatrix.array, o = R.n * 16;
          const wT = r.w * f, wV = r.w * 1.9 * f;
          m[o] = _z.x * wT; m[o + 1] = _z.y * wT; m[o + 2] = _z.z * wT; m[o + 3] = 0;
          m[o + 4] = _y.x * L; m[o + 5] = _y.y * L; m[o + 6] = _y.z * L; m[o + 7] = 0;
          m[o + 8] = xv.x * wV; m[o + 9] = xv.y * wV; m[o + 10] = xv.z * wV; m[o + 11] = 0;
          m[o + 12] = a.x; m[o + 13] = a.y; m[o + 14] = a.z; m[o + 15] = 1;
          A[R.n * 4] = G.foot[0]; A[R.n * 4 + 1] = G.base; A[R.n * 4 + 2] = G.foot[2]; A[R.n * 4 + 3] = ht;
          Sx[R.n] = 0.82 * 0.22;
          C[R.n * 3] = col?.[0] ?? 1; C[R.n * 3 + 1] = col?.[1] ?? 1; C[R.n * 3 + 2] = col?.[2] ?? 1;
          MA[R.n * 4] = mv[0]; MA[R.n * 4 + 1] = mv[1]; MA[R.n * 4 + 2] = mv[2]; MA[R.n * 4 + 3] = mv[3];
          R.n++;
          roots++;
        }
      }
      // --- bracket fungi
      for (const b of G.brackets) {
        let q = b;
        if (b.p === undefined) q = onTrunk(G.T, b.y, b.a, -0.012, {});
        const live = lifeOf(b.si);
        if (segC(b.si) >= 1) continue;
        const s = b.s * f * (0.4 + 0.6 * live);
        const key = b.kind === 'hoof' ? 'hoof' : b.kind === 'conk' ? 'conk' : 'shelf';
        outOf(q.p, q.n, s, s, s);
        if (!onTree(q.p)) continue;
        const i = put(key);
        const k = (0.75 + 0.35 * b.v) * darkOf(b.si);
        tint(key, i, k, k * (0.92 + 0.12 * b.v), k * 0.95);
      }
      const live = lifeOf(0);
      // (the tree's own moss, its shade's: sim/mossLife.js t.moss; dead wood and a tree with none: the world's)
      const MO = c.t?.moss ?? this.moss;
      const mossK = Math.max(0.2, MO?.cover ?? 1);
      const mossDry = MO ? Math.min(1, Math.max(0, (0.45 - MO.water) / 0.4)) : 0;
      {
        // --- honey fungus round the foot: out in autumn, a few in a damp summer, none in winter
        const mush = season === 'autumn' ? 1 : season === 'summer' ? 0.35 : season === 'spring' ? 0.15 : 0;
        G.mushrooms.forEach((u, k) => {
          if (k >= G.mushrooms.length * mush) return;
          if (live <= 0.1) return;
          const s = u.s * f * live;
          _q.setFromEuler(new THREE.Euler(u.lean[1] * 0.8, u.yaw, -u.lean[0] * 0.8));
          _m.compose(_p.set(u.p[0], u.p[1], u.p[2]), _q, _s.set(s, s, s));
          tint('mushrooms', put('mushrooms'), 1, 1, 1);
        });
        // --- the climber: its stems, then its leaves (as many as the tier and the season give)
        const cl = G.climber;
        if (cl) {
          for (const stem of cl.stems) {
            if (lifeOf(stem.si) <= 0.1) continue;
            const pts = stem.pts;
            // (every other point: a stem piece some 18 cm long)
            for (let k = 0; k + 2 < pts.length && n.stems < CAP.stems; k += 2) {
              const A = pts[k], B = pts[k + 2];
              _y.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
              const L = _y.length();
              _q.setFromUnitVectors(UP, _y.divideScalar(L || 1));
              const rr = stem.r * (1 - 0.6 * (k / pts.length)) * (0.5 + 0.5 * f);
              _m.compose(_p.set(A[0], A[1], A[2]), _q, _s.set(rr, L * 1.04, rr));
              if (lifeOf(A[5] ?? stem.si) <= 0.1 || !onTree(A)) continue;
              put('stems', CAP.stems);
            }
          }
          const CS = climberSeason(cl.kind, season);
          const cnt = Math.min(Math.floor(cl.leaves.length * CS.share), T.ivy);
          for (let k = 0; k < cnt && n.leaves < CAP.leaves; k++) {
            const l = cl.leaves[k];
            // (each by its own part's char: a burning tree's ivy goes from the flames up)
            if (l.v > lifeOf(l.si) * 1.0001) continue;
            // (its stalk on the bark, the blade out and hanging: tilted off the stem, rolled about the normal)
            _z.set(l.n[0], l.n[1], l.n[2]);
            if (Math.abs(_z.y) > 0.95) _x.set(1, 0, 0);
            else _x.crossVectors(UP, _z).normalize();
            // (the blade's way in the bark's plane: down the stem, rolled to a side; then tipped out from the bark)
            _d.set(_x.x * Math.sin(l.roll), -Math.cos(l.roll), _x.z * Math.sin(l.roll));
            const ct = Math.cos(l.tilt), sn = Math.sin(l.tilt);
            _t.set(_d.x * ct + _z.x * sn, _d.y * ct + _z.y * sn, _d.z * ct + _z.z * sn);
            _n.set(_z.x * ct - _d.x * sn, _z.y * ct - _d.y * sn, _z.z * ct - _d.z * sn);
            _y.crossVectors(_n, _t);
            const s = l.s * (0.4 + 0.6 * f);
            _m.makeBasis(_y, _n, _t).scale(_s.set(s, s, s)).setPosition(l.p[0], l.p[1], l.p[2]);
            onTree(l.p);
            const i = put('leaves', CAP.leaves);
            const v = (l.v - 0.5) * 2 * CS.vary;
            tint('leaves', i, CS.color[0] * (1 + v), CS.color[1] * (1 + v * 0.6), CS.color[2] * (1 + v));
          }
        }
        // --- the fallen leaves at the foot
        const lit = Math.min(Math.floor(G.litter.length * LS.share), T.litter);
        for (let k = 0; k < lit && n.leaves < CAP.leaves; k++) {
          const l = G.litter[k];
          // (along the ground's slope there, AAA-12: its own tilt on that)
          _q.setFromEuler(new THREE.Euler(l.tilt, l.yaw, l.tilt * 0.6));
          if (l.n) _q.premultiply(_q2.setFromUnitVectors(UP, _y.set(l.n[0], l.n[1], l.n[2])));
          const s = l.s * 1.6 * f;
          _m.compose(_p.set(l.x, (l.y ?? G.base) + CLOSE.ground.litterLift + 0.01 * l.v, l.z), _q, _s.set(s, s, s));
          const i = put('leaves', CAP.leaves);
          const col = lerp3(LS.a, LS.b, l.v);
          tint('leaves', i, col[0], col[1], col[2]);
        }
        // --- moss cushions, lichen
        // (the cushions by the moss's cover over the days, browner as it dries: sim/mossLife.js)
        for (const u of G.pads) {
          const lv = lifeOf(u.si);
          if (lv <= 0.1) continue;
          const s = u.s * f * Math.min(1.4, Math.sqrt(mossK)) * (0.5 + 0.5 * lv);
          if (u.v > mossK * 1.2) continue;
          onSurface(u.p, u.n, u.v * 6.28, s, s * (0.6 + 0.6 * u.v), s * (0.8 + 0.4 * u.v));
          if (!onTree(u.p)) continue;
          const k = (0.8 + 0.5 * u.v) * lv;
          tint('pads', put('pads'), k * (1 + 1.6 * mossDry), k * (1 + 0.5 * mossDry), k * 0.9 * (1 + 0.4 * mossDry));
        }
        for (const u of G.lichen) {
          if (lifeOf(u.si) <= 0.1) continue;
          const s = u.s * f;
          onSurface(u.p, u.n, u.roll, s, s, s);
          if (!onTree(u.p)) continue;
          const i = put('lichen');
          if (u.yellow) tint('lichen', i, 0.4, 0.32, 0.07);
          else tint('lichen', i, 0.24 + 0.08 * u.v, 0.29 + 0.07 * u.v, 0.22);
        }
        // --- mistletoe, resin, the wasp nest
        for (const u of G.mistletoe) {
          if (lifeOf(u.si) <= 0.1) continue;
          const s = u.s * f;
          _q.setFromAxisAngle(UP, u.yaw);
          _m.compose(_p.set(u.p[0], u.p[1] - 0.02, u.p[2]), _q, _s.set(s, s, s));
          if (onTree(u.p)) put('mistletoe');
        }
        for (const u of G.resin) {
          if (lifeOf(u.si) <= 0.1) continue;
          const s = u.s * f;
          outOf(u.p, u.n, s, s * u.run, s);
          if (onTree(u.p)) put('resin');
        }
        if (G.nest && lifeOf(G.nest.si) > 0.1) {
          const s = G.nest.s * f;
          // (against the bark, its back in the bark: its top where it hangs)
          _m.compose(_p.set(G.nest.p[0] - G.nest.n[0] * 0.035, G.nest.p[1], G.nest.p[2] - G.nest.n[2] * 0.035), _q.identity(), _s.set(s, s, s));
          if (onTree(G.nest.p)) put('nest');
        }
      }
    }
    for (const [key, m] of Object.entries(P)) {
      const was = m.count;
      m.count = n[key];
      if (n[key] || was) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
      m.castShadow = !!shadows && !!m.userData.shadowCaster;
    }
    for (const R of this.rootPools.values()) {
      const was = R.mesh.count;
      R.mesh.count = R.n;
      if (R.n || was) {
        R.mesh.instanceMatrix.needsUpdate = true;
        R.mesh.instanceColor.needsUpdate = true;
        R.mesh.geometry.attributes.aTree.needsUpdate = true;
        R.mesh.geometry.attributes.aLeafS.needsUpdate = true;
        R.mesh.geometry.attributes.aMoss.needsUpdate = true;
      }
      R.mesh.castShadow = !!shadows;
    }
    Object.assign(st, { trees, roots, brackets: n.shelf + n.hoof + n.conk, mushrooms: n.mushrooms, stems: n.stems, leaves: n.leaves, pads: n.pads, lichen: n.lichen, mistletoe: n.mistletoe, resin: n.resin, nest: n.nest });
    st.fills++;
    st.fillMs = performance.now() - t0;
  }

  dispose() {
    this.setWorld(null);
    if (this.pools)
      for (const m of Object.values(this.pools)) {
        this.group.remove(m);
        m.geometry.dispose();
      }
    this.pools = null;
  }
}
