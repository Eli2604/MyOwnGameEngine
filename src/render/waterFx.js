import * as THREE from 'three';
import { WATER_UNIFORMS } from './waterSurface.js';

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
      U.uWWakeBox.value.w = 0;
      U.uWBloodBox.value.w = 0;
      return;
    }
    if (focus) world.wakeFocus = [focus[0], focus[1]];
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
