import * as THREE from 'three';
import { WATER_UNIFORMS } from './waterSurface.js';
import { DRY_MAX, DRY_NX } from './waterOptics.js';
import { hullMask, wetLevel, MASK } from '../sim/hullMask.js';
import { framePose, waterAboard } from '../sim/buoyancy.js';
import { halfBreadth, railY, stemX, sternX, KEEL_Y } from '../vehicles/ship/frigateLayout.js';

/**
 * The water's own effects to the shaders (PLAN3 DD), every frame:
 *
 *  - The waves of bodies moving through the water (sim/waterWake.js w.wake): its rise η as a
 *    float texture (WATER_UNIFORMS.uWWake, uWWakeBox), read by every water's vertices (a real height:
 *    the ponds and rivers, render/waterSurface.js; the run-off's sheet, render/rainPuddles.js; the
 *    sea, render/ocean.js) and by their normals (wWakeSlope, in wSplashRings). Uploaded only when
 *    the field has stepped.
 *  - The blood in the water (sim/bloodWater.js w.bloodWater): its tiles laid into one texture
 *    BLOOD_N² cells of 0.5 m round the eye (64 m), a few times a second while there is any
 *    (uWBlood, uWBloodBox): the water reddened by it (waterOptics.js wBloodTint).
 *  - Where the eye looks (world.wakeFocus): the field follows it.
 *  - No sea inside an open hull (FEAT-320): the nearest hulls to the eye (MASK.max within MASK.range m:
 *    the floats' boats, the boats her crew took to, the frigates), each its mask from its own shape
 *    (sim/hullMask.js hullMask, made once a hull) and the world into its frame, the level under which
 *    the sea shows in it (the water let in: wetLevel); the water's shaders cut the sea there
 *    (render/waterOptics.js DRY_GLSL: WATER_UNIFORMS uWDry, uWDryBox, uWDryHalf, uWDryN).
 */
const BLOOD_N = 128;
const BLOOD_EVERY = 0.25;

export class WaterFxRenderer {
  constructor() {
    this.wakeTex = null;
    this.wakeData = null;
    this.wakeVersion = -1;
    this.bloodData = new Float32Array(BLOOD_N * BLOOD_N);
    this.bloodTex = new THREE.DataTexture(this.bloodData, BLOOD_N, BLOOD_N, THREE.RedFormat, THREE.FloatType);
    this.bloodTex.magFilter = this.bloodTex.minFilter = THREE.LinearFilter;
    this.bloodTex.wrapS = this.bloodTex.wrapT = THREE.ClampToEdgeWrapping;
    this.bloodT = 0;
    this.bloodVersion = -1;
    this.stats = { wake: 0, blood: 0 };
  }

  /** world: the simulation's; focus [x, z]: where the eye looks on the water; dt: s since the last frame. */
  update(world, focus, dt = 0) {
    const U = WATER_UNIFORMS;
    if (!world) {
      U.uWDryN.value = 0;
      U.uWWakeBox.value.w = 0;
      U.uWBloodBox.value.w = 0;
      return;
    }
    if (focus) world.wakeFocus = [focus[0], focus[1]];
    this.setDry(world, focus);
    // the waves
    const F = world.wake;
    if (F?.placed && F.live) {
      if (!this.wakeTex || this.wakeTex.image.width !== F.n) {
        this.wakeTex?.dispose();
        this.wakeData = new Float32Array(F.n * F.n);
        this.wakeTex = new THREE.DataTexture(this.wakeData, F.n, F.n, THREE.RedFormat, THREE.FloatType);
        this.wakeTex.magFilter = this.wakeTex.minFilter = THREE.LinearFilter;
        this.wakeTex.wrapS = this.wakeTex.wrapT = THREE.ClampToEdgeWrapping;
        this.wakeVersion = -1;
      }
      if (F.version !== this.wakeVersion) {
        this.wakeData.set(F.eta);
        this.wakeTex.needsUpdate = true;
        this.wakeVersion = F.version;
        this.stats.wake++;
      }
      U.uWWake.value = this.wakeTex;
      U.uWWakeBox.value.set(F.x0, F.z0, 1 / (F.n * F.cell), F.cell);
    } else U.uWWakeBox.value.w = 0;
    // the blood
    const B = world.bloodWater;
    if (!B?.tiles?.size) {
      U.uWBloodBox.value.w = 0;
      return;
    }
    // (a few times a second, when it has stepped; at once when it first shows)
    this.bloodT += dt;
    if (U.uWBloodBox.value.w > 0 && (this.bloodT < BLOOD_EVERY || B.version === this.bloodVersion)) return;
    this.bloodT = 0;
    this.bloodVersion = B.version;
    this.layBlood(B, focus ?? [0, 0]);
    U.uWBlood.value = this.bloodTex;
  }

  /**
   * The hulls the sea is cut out of (FEAT-320): every hull near the eye by its own shape, the nearest
   * first. Each a { mask, inv (world → its frame), wetY }.
   */
  setDry(world, focus) {
    const U = WATER_UNIFORMS;
    const list = [];
    const fx = focus?.[0] ?? 0, fz = focus?.[1] ?? 0;
    const near = (x, z) => Math.hypot(x - fx, z - fz) < MASK.range;
    const masks = (this.masks ??= new WeakMap());
    const maskOf = (hull) => masks.get(hull) ?? masks.set(hull, hullMask(hull)).get(hull);
    // a floating body's hull (sim/buoyancy.js): its frame from framePose, the water let in from wetLevel
    const body = (b) => {
      if (!b?.hull?.half || !Number.isFinite(b.X) || !near(b.X, b.Z)) return;
      const P = framePose(b);
      const wetY = wetLevel(b, P, waterAboard);
      if (wetY === Infinity) return;
      list.push({ d: Math.hypot(b.X - fx, b.Z - fz), mask: maskOf(b.hull), R: P.R, p: P.p, dy: 0, wetY });
    };
    for (const f of world.floats ?? []) body(f.body);
    for (const F of world.frigates ?? []) {
      for (const Bt of F.abandoned?.boats ?? []) body(Bt.body);
      const s = F.ship;
      if (!s?.pose || F.damage?.sunk) continue;
      const P = s.pose();
      if (!near(P.p[0], P.p[2])) continue;
      list.push({ d: Math.hypot(P.p[0] - fx, P.p[2] - fz), mask: maskOf((this.frigateHull ??= frigateHull())), R: P.R, p: P.p, dy: KEEL_Y, wetY: -Infinity });
    }
    list.sort((a, b) => a.d - b.d);
    const n = Math.min(DRY_MAX, list.length);
    const H = U.uWDryHalf.value;
    for (let k = 0; k < n; k++) {
      const { mask: M, R, p, dy, wetY } = list[k];
      // (world → its frame: Rᵀ (P − p), then down by its keel's height in that frame)
      U.uWDry.value[k].set(R[0], R[3], R[6], -(R[0] * p[0] + R[3] * p[1] + R[6] * p[2]), R[1], R[4], R[7], -(R[1] * p[0] + R[4] * p[1] + R[7] * p[2]) - dy, R[2], R[5], R[8], -(R[2] * p[0] + R[5] * p[1] + R[8] * p[2]), 0, 0, 0, 1);
      U.uWDryBox.value[k].set(M.x0, M.x1, M.D, Number.isFinite(wetY) ? wetY : -1e4);
      H.set(M.half, k * DRY_NX * 4);
    }
    U.uWDryN.value = n;
    this.stats.dry = n;
  }

  /** The blood's tiles into the texture round the focus. */
  layBlood(B, focus) {
    const cs = 0.5, T = 16;
    const gi0 = Math.floor(focus[0] / cs) - BLOOD_N / 2, gj0 = Math.floor(focus[1] / cs) - BLOOD_N / 2;
    const D = this.bloodData;
    D.fill(0);
    let n = 0;
    for (const t of B.tiles.values()) {
      const bi = t.ti * T - gi0, bj = t.tj * T - gj0;
      if (bi + T <= 0 || bj + T <= 0 || bi >= BLOOD_N || bj >= BLOOD_N) continue;
      for (let j = 0; j < T; j++) {
        const y = bj + j;
        if (y < 0 || y >= BLOOD_N) continue;
        for (let i = 0; i < T; i++) {
          const x = bi + i;
          if (x < 0 || x >= BLOOD_N) continue;
          D[x + BLOOD_N * y] = t.c[i + T * j];
        }
      }
      n++;
    }
    this.bloodTex.needsUpdate = true;
    this.stats.blood = n;
    WATER_UNIFORMS.uWBloodBox.value.set(gi0 * cs, gj0 * cs, 1 / (BLOOD_N * cs), n ? 1 : 0);
  }

  dispose() {
    this.wakeTex?.dispose();
    this.bloodTex.dispose();
  }
}

/** The frigate's hull as a floating hull's shape (its frame: x along, y up from her keel's top, z across; her lines: frigateLayout). */
function frigateHull() {
  let x0 = Infinity, x1 = -Infinity, D = 0;
  for (let y = KEEL_Y; y < 8; y += 0.5) {
    x0 = Math.min(x0, sternX(y));
    x1 = Math.max(x1, stemX(y));
  }
  for (let x = x0; x <= x1; x += 2) D = Math.max(D, railY(x) - KEEL_Y);
  return { x0, x1, D, sheer: (x) => railY(x) - KEEL_Y, half: (x, y) => halfBreadth(x, y + KEEL_Y) };
}
