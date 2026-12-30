import * as THREE from 'three';
import { MUSHROOM_KINDS, GRASS_KINDS, FLOWER_KINDS } from '../sim/groundCover.js';
import { coverFigure, coverGeometry, coverFilesReady } from './coverFigures.js';
import { patchShader } from './shaderPatch.js';
import { mat, matUnique } from './materials.js';
import { cullDynamic } from './culling.js';
import { GRASS_TIERS, coverLod, itemHash, lodMatrix, midTuft, crossCard, meshLook } from './coverLod.js';
import { CornField } from './cornField.js';

/**
 * The ground cover drawn (PLAN3 BP; sim/groundCover.js places it): mushrooms, grass tufts and
 * wildflowers, each kind one instanced mesh (their shapes their files': render/coverFigures.js), so a forest's floor is
 * at most 17 draw calls however much grows on it (only the kinds that are near).
 *
 * Culled by distance: the items sit in 8 m cells; when the camera has moved ~1.5 m (or the
 * world's cover changed: a fire wilted or burnt some) the meshes are refilled with what is within
 * reach (mushrooms 30 m, flowers 45 m, the last 15% of it shrinking away so nothing pops). Each
 * item's matrix is made once. Grass and flowers move in the wind (the trees' wind: render/trees.js
 * windU); a wilted one droops and browns, a burnt one is gone.
 *
 * The grass by levels of detail (PLAN3 HG, render/coverLod.js; the tier's grassLod): every tuft in
 * full near the eye, a share of them a simpler tuft (seven blades, one mesh for every kind, tinted
 * by its kind) further, a smaller share a crossed card further still, so a meadow fades into its
 * turf instead of ending at a line; the flowers in full, fewer of them past the near band.
 *
 * A corn field (sim/crops.js w.crops, FEAT-473) is drawn here too, by the same rungs (render/cornField.js): the full
 * stalks near, card stalks further, canopy cards far; swaying in the same wind, broken where it was gone through.
 */
export const COVER_RANGE = { mushroom: 30, grass: 40, flower: 45 };
const CELL = 8;
const MAX = { mushroom: 6000, grass: 8000, flower: 8000, grassMid: 8000, grassFar: 8000 };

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
  constructor(parent, windU = null, preset = null) {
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
    // (the corn: render/cornField.js; camDir: the eye's way, render/view.js, for what is in front of it)
    this.corn = new CornField(this.group, this.windU);
    this.camDir = null;
    this.setQuality(preset);
  }

  /** The quality tier (render/view.js setQuality): the grass's bands (render/quality.js grassLod). */
  setQuality(preset) {
    this.tier = GRASS_TIERS[preset?.name] ?? GRASS_TIERS.medium;
    this.last = null;
    this.corn?.setQuality(preset);
  }

  /** The corn's meshes let go (render/view.js on a renderer's teardown); made again when a world has a field. */
  dispose() {
    this.corn?.dispose();
  }

  /** The files its shapes are (render/coverFigures.js): read, or given up on (main.js waits on it). */
  filesReady(world) {
    return coverFilesReady(world);
  }

  /** The meshes (made once, the first time a world has any ground cover, its files read). */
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
    for (const k of MUSHROOM_KINDS) add('mushroom', k, coverGeometry('mushrooms', k), shroomMat, MAX.mushroom);
    this.looks = [];
    for (const k of GRASS_KINDS) {
      const g = coverGeometry('grass', k);
      this.looks.push(meshLook(g));
      add('grass', k, g, windy(matUnique('foliage', { color: 0xffffff, vertexColors: true, rough: 0.85, side: THREE.DoubleSide }), this.windU, 0.5), MAX.grass);
    }
    // (the grass's stand-ins: one mesh each for every kind, 1 m tall, its kind's height, spread and tint per instance)
    const sm = windy(matUnique('foliage', { color: 0xffffff, vertexColors: true, rough: 0.9, side: THREE.DoubleSide }), this.windU, 1);
    add('grassMid', 'mid', midTuft(), sm, MAX.grassMid);
    add('grassFar', 'far', crossCard(), sm, MAX.grassFar);
    const fm = windy(matUnique('foliage', { color: 0xffffff, vertexColors: true, rough: 0.7, side: THREE.DoubleSide }), this.windU, 0.4);
    for (const k of FLOWER_KINDS) add('flower', k, coverGeometry('flowers', k), fm, MAX.flower);
    this.refH = coverFigure('flowers').data.refH;
    this.pools = P;
    this.midPool = P.find((p) => p.group === 'grassMid');
    this.farPool = P.find((p) => p.group === 'grassFar');
  }

  setWorld(world) {
    this.world = world;
    this.last = null;
    this.version = -1;
    this.cells = null;
    this.corn.setWorld(world);
    const any = !!(world?.mushrooms?.length || world?.grassTufts?.length || world?.flowers?.some((f) => f.k != null));
    if (!any) {
      if (this.pools) for (const p of this.pools) p.mesh.visible = false;
      return;
    }
    // (its shapes' files not read yet: made when they are, update)
    if (!this.pools && !['mushrooms', 'grass', 'flowers'].every((k) => coverFigure(k))) return void (this.pending = world);
    this.pending = null;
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
      const it = { pool, o, m: mat, h: itemHash(o.p[0], o.p[2], o.k ?? 0) };
      c.items.push(it);
      return it;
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
    for (const o of world.grassTufts ?? []) {
      put(pools[ng + o.k], o, make(o, o.s, 0.7)).look = this.looks[o.k];
    }
    const nf = pools.findIndex((x) => x.group === 'flower');
    for (const o of world.flowers ?? []) {
      if (o.k == null) continue;
      const kind = FLOWER_KINDS[o.k];
      put(pools[nf + o.k], o, make(o, o.s / this.refH[kind], 1.2));
    }
    void poolOf;
    this.cells = cells;
    this.version = world.groundCoverVersion ?? 0;
  }

  /** Every frame: the camera (world-local [x, y, z]); refills when it has moved or the cover changed. */
  update(cam) {
    if (this.pending && this.pending === this.world) this.setWorld(this.pending);
    const w = this.world;
    this.corn.update(cam, this.camDir);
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
    const T = this.tier;
    const R = Math.max(COVER_RANGE.mushroom, T.far, COVER_RANGE.flower);
    const cx0 = Math.floor((cam[0] - R) / CELL), cx1 = Math.floor((cam[0] + R) / CELL);
    const cz0 = Math.floor((cam[2] - R) / CELL), cz1 = Math.floor((cam[2] + R) / CELL);
    const FAR = { band: 0, scale: 1, widen: 1, low: 1 };
    for (let cz = cz0; cz <= cz1; cz++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = this.cells.get(cx + ',' + cz);
        if (!c) continue;
        // (a whole cell past every reach: skipped)
        const dc = Math.hypot(Math.max(0, Math.abs(cam[0] - (cx + 0.5) * CELL) - CELL / 2), Math.max(0, Math.abs(cam[2] - (cz + 0.5) * CELL) - CELL / 2));
        if (dc > R) continue;
        for (const it of c.items) {
          const o = it.o;
          if (o.gone) continue;
          const d = Math.hypot(o.p[0] - cam[0], (o.p[1] - cam[1]) * 0.5, o.p[2] - cam[2]);
          let pool = it.pool, L;
          if (pool.group === 'grass') {
            // (its band: the full tuft, the simpler one, the card; or none)
            L = coverLod(d, it.h, T);
            if (!L) continue;
            if (L.band === 1) pool = this.midPool;
            else if (L.band === 2) pool = this.farPool;
          } else {
            // (the flowers: fewer past the near band; the mushrooms all, to their reach)
            const range = pool.group === 'flower' && it.h >= T.midFrac ? Math.min(COVER_RANGE.flower, T.near * 1.5) : COVER_RANGE[pool.group];
            if (d > range) continue;
            FAR.scale = Math.min(1, (range - d) / (range * 0.15));
            FAR.widen = FAR.low = 1;
            L = FAR;
          }
          if (pool.n >= MAX[pool.group]) continue;
          // (under the snow lying: render/snow.js; a few through it where it is thin, PLAN3 DK)
          if (snow && snow.depthAt(o.p[0], o.p[2]) > 0.04 + 0.08 * ((((o.p[0] * 7.31 + o.p[2] * 3.17) % 1) + 1) % 1)) continue;
          const A = pool.mesh.instanceMatrix.array;
          const off = pool.n * 16;
          A.set(it.m, off);
          const wlt = o.wilt ?? 0;
          const C = pool.mesh.instanceColor.array;
          // (wilted: browner, darker)
          let r = 1 - 0.35 * wlt, g = 1 - 0.55 * wlt, bl = 1 - 0.65 * wlt;
          if (pool !== it.pool) {
            // (a stand-in, 1 m tall: its kind's height and spread, its tint)
            const K = it.look;
            const sy = K.h, sx = K.r * 1.6;
            for (const k of [0, 1, 2, 8, 9, 10]) A[off + k] *= sx;
            for (const k of [4, 5, 6]) A[off + k] *= sy;
            r *= K.tint[0];
            g *= K.tint[1];
            bl *= K.tint[2];
          }
          lodMatrix(A, off, L);
          C[pool.n * 3] = r;
          C[pool.n * 3 + 1] = g;
          C[pool.n * 3 + 2] = bl;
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
    this.stats = { drawCalls: dc, instances: inst, refillMs: performance.now() - t0, near: this.pools.filter((p) => p.group === 'grass').reduce((n, p) => n + p.n, 0), mid: this.midPool.n, far: this.farPool.n };
  }
}
