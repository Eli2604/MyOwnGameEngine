import * as THREE from 'three';
import { TreeBatch } from './trees.js';

/**
 * Trees past a scene's edge (phase AV: the tank field's tree lines). A scene at metre voxels
 * (tankDuel: 360 × 80 m) cannot hold a tree: one is a few leaf voxels. Its edge ground (render/
 * edgeGround.js) carries its grass on past the box; these stand on it, out of the simulation's way:
 * the hedgerows and copses round a field, drawn as the great forest's trees are drawn
 * (render/trees.js: the library's bark, lit leaf cards, the wind, the season), never simulated.
 *
 *   edgeTreeSpots(size, opts) -> [{ x, z, yaw, s, kind }]: the spots along the box's long sides,
 *     outside it, in clumps with gaps (opts: { sides, spacing, depth, seed, share })
 *   const E = new EdgeTrees(trees)                      (the view's TreeRenderer: its wind, season)
 *   E.build(world, makeTemplate, opts)                  once per world: its spots planted
 *   E.dispose()
 *
 * Each kind is grown once in a small world of its own (makeTemplate(kind) -> { world, tree }: the
 * tree model voxelized at 0.25 m, render/trees.js's build for it) and its bark segments and leaf
 * cards copied to every spot (turned, scaled), all the spots of a kind one batch: two draws a kind
 * (four with the sun's shadow), whatever the count.
 */
export function edgeTreeSpots(size, { sides = ['n', 's'], spacing = 9, depth = 14, seed = 7, share = 1, kinds = ['oak', 'birch'] } = {}) {
  const [W, D] = size;
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out = [];
  for (const side of sides) {
    const alongX = side === 'n' || side === 's';
    const len = alongX ? W : D;
    for (let a = -20; a < len + 20; a += spacing * (0.6 + 0.8 * rnd())) {
      // (clumps and gaps: a hedgerow's trees, not a wall of them)
      if (Math.sin(a * 0.045 + seed) + 0.6 * Math.sin(a * 0.13 + seed * 2) < -0.55) continue;
      if (rnd() > share) continue;
      const off = 4 + rnd() * depth;
      const x = alongX ? a : side === 'w' ? -off : W + off;
      const z = alongX ? (side === 'n' ? -off : D + off) : a;
      out.push({ x, z, yaw: rnd() * Math.PI * 2, s: 0.75 + 0.5 * rnd(), kind: kinds[Math.floor(rnd() * kinds.length)] });
    }
  }
  return out;
}

const _m = new THREE.Matrix4(), _p = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _sc = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

/** A tree item (render/trees.js TreeRenderer.build's) copied to a spot: its instances moved, turned, scaled about its foot. */
export function placedItem(it, spot, y) {
  const [fx, fy, fz] = it.foot;
  _p.compose(_v.set(spot.x, y, spot.z), _q.setFromAxisAngle(_up, spot.yaw), _sc.setScalar(spot.s)).multiply(_m.makeTranslation(-fx, -fy, -fz));
  const copy = (src, n) => {
    const m = new THREE.InstancedMesh(src.geometry, src.material, Math.max(1, n));
    m.instanceColor = new THREE.InstancedBufferAttribute(src.instanceColor.array.slice(0, Math.max(1, n) * 3), 3);
    for (let k = 0; k < n; k++) {
      src.getMatrixAt(k, _m);
      m.setMatrixAt(k, _m.premultiply(_p));
    }
    m.count = n;
    return m;
  };
  const segMesh = copy(it.segMesh, it.segMesh.instanceMatrix.count);
  const leafMesh = copy(it.leafMesh, it.leafMesh.count);
  const TU = { ...it.TU, uHt: { value: it.TU.uHt.value * spot.s } };
  return { t: it.t, segMesh, leafMesh, foot: [spot.x, y, spot.z], TU, taper: it.taper, leafS: 1, dirty: true, geo: it.geo };
}

/**
 * A kind's tree grown in its own small world (trees: the view's TreeRenderer; w, t: that world and its
 * tree) and shaded against it: shaded against the scene's world, whose voxels at those places are other
 * things, every bark segment was found gone and set to no size (the tank field's crowns floated with
 * no trunks).
 */
export function growTemplate(trees, w, t) {
  const was = trees.world;
  trees.world = w;
  try {
    return trees.build(w, t);
  } finally {
    trees.world = was;
  }
}

export class EdgeTrees {
  constructor(trees) {
    this.trees = trees;
    this.batches = [];
    this.stats = { trees: 0, batches: 0 };
  }

  /**
   * Plant a world's edge trees. makeTemplate(kind) -> the tree item grown for that kind (or null);
   * yAt(x, z): the ground's height there (the edge ground's). opts: edgeTreeSpots's.
   */
  build(world, makeTemplate, yAt, opts = {}) {
    this.dispose();
    const spots = edgeTreeSpots([world.nx * world.h, world.nz * world.h], opts);
    const by = new Map();
    for (const sp of spots) {
      const tpl = makeTemplate(sp.kind);
      if (!tpl) continue;
      (by.get(sp.kind) ?? by.set(sp.kind, { tpl, list: [] }).get(sp.kind)).list.push(placedItem(tpl, sp, yAt(sp.x, sp.z)));
    }
    for (const { list } of by.values()) {
      const B = new TreeBatch(this.trees, list);
      B.pack();
      // (copied: the tree's own meshes are only the record the batch was packed from)
      for (const it of list) it.batch = null;
      this.batches.push(B);
    }
    this.stats.trees = spots.length;
    this.stats.batches = this.batches.length;
    return this.stats;
  }

  dispose() {
    for (const B of this.batches) {
      B.dispose(this.trees.group);
    }
    this.batches.length = 0;
  }
}
