import * as THREE from 'three';
import { MUSHROOM_KINDS, GRASS_KINDS, FLOWER_KINDS } from '../sim/groundCover.js';
import { MUSHROOM_MESHES, GRASS_MESHES, FLOWER_MESHES, FLOWER_REF_H } from './groundCoverMeshes.js';
import { patchShader } from './shaderPatch.js';
import { mat, matUnique } from './materials.js';
import { cullDynamic } from './culling.js';

/**
 * The ground cover drawn (PLAN3 BP; sim/groundCover.js places it): mushrooms, grass tufts and
 * wildflowers, each kind one instanced mesh (render/groundCoverMeshes.js), so a forest's floor is
 * at most 17 draw calls however much grows on it (only the kinds that are near).
 *
 * Culled by distance: the items sit in 8 m cells; when the camera has moved ~1.5 m (or the
 * world's cover changed: a fire wilted or burnt some) the meshes are refilled with what is within
 * reach (mushrooms 30 m, grass 40 m, flowers 45 m, the last 15% of it shrinking away so nothing
 * pops). Each item's matrix is made once. Grass and flowers move in the wind (the trees' wind:
 * render/trees.js windU); a wilted one droops and browns, a burnt one is gone.
 */
export const COVER_RANGE = { mushroom: 30, grass: 40, flower: 45 };
const CELL = 8;
const MAX = { mushroom: 6000, grass: 8000, flower: 8000 };

function windy(mat, U, amp) {
  patchShader(mat, 'groundCover:21', (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uWindStr = U.uWindStr;
    sh.uniforms.uWindDir = U.uWindDir;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWindStr;\nuniform vec2 uWindDir;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec4 ip = instanceMatrix[3];
          float ph = ip.x * 0.71 + ip.z * 0.93;
          float hh = max(position.y, 0.0) / ${amp.toFixed(3)};
          float gust = 0.55 + 0.45 * sin(uTime * 1.3 + ph * 0.35);
          float sway = (uWindStr * gust + 0.05) * (0.6 + 0.4 * sin(uTime * 2.7 + ph)) * hh * hh * ${(amp * 0.25).toFixed(3)};
          // (the wind in the world's frame, into the instance's: its inverse yaw)
          vec3 ax = normalize(instanceMatrix[0].xyz), az = normalize(instanceMatrix[2].xyz);
          vec3 wd = vec3(uWindDir.x, 0.0, uWindDir.y);
          transformed.x += dot(wd, ax) * sway;
          transformed.z += dot(wd, az) * sway;
          transformed.y -= sway * sway * 0.5 / max(0.05, ${amp.toFixed(3)});
        }`,
      );
  });
  mat.customProgramCacheKey = () => 'cover-wind-' + amp;
  return mat;
}

export class GroundCoverRenderer {
  constructor(parent, windU = null) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'groundCover';
    parent.add(this.group);
    this.windU = windU ?? { uTime: { value: 0 }, uWindStr: { value: 0.2 }, uWindDir: { value: new THREE.Vector2(1, 0) } };
    this.pools = null;
    this.world = null;
    this.last = null;
    this.version = -1;
    this.stats = { drawCalls: 0, instances: 0, refillMs: 0 };
  }

  /** The meshes (made once, the first time a world has any ground cover). */
  makePools() {
    const P = [];
    const add = (group, name, geo, mat, max) => {
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.count = 0;
      cullDynamic(m, { pad: 0.6 }); // (those in range placed every frame; the wind's sway is the shader's)
      m.receiveShadow = true;
      m.castShadow = false;
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
      m.name = 'cover-' + name;
      m.visible = false;
      this.group.add(m);
      P.push({ group, name, mesh: m, items: [] });
    };
    const shroomMat = mat('organic', { color: 0xffffff, vertexColors: true, rough: 0.55 });
    for (const k of MUSHROOM_KINDS) add('mushroom', k, MUSHROOM_MESHES[k](), shroomMat, MAX.mushroom);
    for (const k of GRASS_KINDS) add('grass', k, GRASS_MESHES[k](), windy(matUnique('foliage', { color: 0xffffff, vertexColors: true, rough: 0.85, side: THREE.DoubleSide }), this.windU, 0.5), MAX.grass);
    const fm = windy(matUnique('foliage', { color: 0xffffff, vertexColors: true, rough: 0.7, side: THREE.DoubleSide }), this.windU, 0.4);
    for (const k of FLOWER_KINDS) add('flower', k, FLOWER_MESHES[k](), fm, MAX.flower);
    this.pools = P;
  }

  setWorld(world) {
    this.world = world;
    this.last = null;
    this.version = -1;
    this.cells = null;
    const any = !!(world?.mushrooms?.length || world?.grassTufts?.length || world?.flowers?.some((f) => f.k != null));
    if (!any) {
      if (this.pools) for (const p of this.pools) p.mesh.visible = false;
      return;
    }
    if (!this.pools) this.makePools();
    this.index(world);
  }

  /** Each item's matrix, and the cells (8 m) they are in. */
  index(world) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const cells = new Map();
    const pools = this.pools;
    const poolOf = (group, k) => pools.find((x) => x.group === group && x.name === k);
    const put = (pool, o, mat) => {
      const key = Math.floor(o.p[0] / CELL) + ',' + Math.floor(o.p[2] / CELL);
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { x: Math.floor(o.p[0] / CELL), z: Math.floor(o.p[2] / CELL), items: [] }));
      c.items.push({ pool, o, m: mat });
    };
    const make = (o, scale, droop = 0) => {
      const w = o.wilt ?? 0;
      e.set((o.lean?.[0] ?? 0) + w * droop, o.yaw ?? 0, (o.lean?.[1] ?? 0) + w * droop * 0.6, 'YXZ');
      q.setFromEuler(e);
      p.set(o.p[0], o.p[1], o.p[2]);
      s.set(scale, scale * (1 - 0.35 * w), scale);
      return Float32Array.from(m4.compose(p, q, s).elements);
    };
    for (const o of world.mushrooms ?? []) put(pools[o.k], o, make(o, o.s, 0.9));
    const ng = MUSHROOM_KINDS.length;
    for (const o of world.grassTufts ?? []) put(pools[ng + o.k], o, make(o, o.s, 0.7));
    const nf = ng + GRASS_KINDS.length;
    for (const o of world.flowers ?? []) {
      if (o.k == null) continue;
      const kind = FLOWER_KINDS[o.k];
      put(pools[nf + o.k], o, make(o, o.s / FLOWER_REF_H[kind], 1.2));
    }
    void poolOf;
    this.cells = cells;
    this.version = world.groundCoverVersion ?? 0;
  }

  /** Every frame: the camera (world-local [x, y, z]); refills when it has moved or the cover changed. */
  update(cam) {
    const w = this.world;
    if (!w || !this.cells || !cam) return;
    if ((w.groundCoverVersion ?? 0) !== this.version) {
      this.index(w);
      this.last = null;
    }
    // (and every few seconds while the snow lying changes: what it buries is not drawn)
    const S = w.snow, now = performance.now();
    const snowed = S && S.version !== this.snowV && now - (this.snowT ?? -1e9) > 3000;
    if (!snowed && this.last && Math.hypot(cam[0] - this.last[0], cam[1] - this.last[1], cam[2] - this.last[2]) < 1.5) return;
    if (S) (this.snowV = S.version), (this.snowT = now);
    this.last = [cam[0], cam[1], cam[2]];
    this.refill(cam);
  }

  refill(cam) {
    const t0 = performance.now();
    for (const p of this.pools) p.n = 0;
    const snow = this.world?.snow;
    const R = Math.max(COVER_RANGE.mushroom, COVER_RANGE.grass, COVER_RANGE.flower);
    const cx0 = Math.floor((cam[0] - R) / CELL), cx1 = Math.floor((cam[0] + R) / CELL);
    const cz0 = Math.floor((cam[2] - R) / CELL), cz1 = Math.floor((cam[2] + R) / CELL);
    for (let cz = cz0; cz <= cz1; cz++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = this.cells.get(cx + ',' + cz);
        if (!c) continue;
        for (const it of c.items) {
          const o = it.o;
          if (o.gone) continue;
          // (under the snow lying: render/snow.js; a few through it where it is thin, PLAN3 DK)
          if (snow && snow.depthAt(o.p[0], o.p[2]) > 0.04 + 0.08 * ((((o.p[0] * 7.31 + o.p[2] * 3.17) % 1) + 1) % 1)) continue;
          const pool = it.pool;
          const range = COVER_RANGE[pool.group];
          const d = Math.hypot(o.p[0] - cam[0], (o.p[1] - cam[1]) * 0.5, o.p[2] - cam[2]);
          if (d > range || pool.n >= MAX[pool.group]) continue;
          const A = pool.mesh.instanceMatrix.array;
          const off = pool.n * 16;
          A.set(it.m, off);
          // (the last 15% of the range: shrinking away)
          const f = Math.min(1, (range - d) / (range * 0.15));
          if (f < 1) for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) A[off + k] *= f;
          const wlt = o.wilt ?? 0;
          const C = pool.mesh.instanceColor.array;
          // (wilted: browner, darker)
          C[pool.n * 3] = 1 - 0.35 * wlt;
          C[pool.n * 3 + 1] = 1 - 0.55 * wlt;
          C[pool.n * 3 + 2] = 1 - 0.65 * wlt;
          pool.n++;
        }
      }
    let dc = 0, inst = 0;
    for (const p of this.pools) {
      p.mesh.count = p.n;
      p.mesh.visible = p.n > 0;
      if (p.n) {
        p.mesh.instanceMatrix.needsUpdate = true;
        p.mesh.instanceColor.needsUpdate = true;
        dc++;
        inst += p.n;
      }
    }
    this.stats = { drawCalls: dc, instances: inst, refillMs: performance.now() - t0 };
  }
}
