import * as THREE from 'three';
import { alwaysDrawn } from './culling.js';
import { PUDDLE } from '../sim/rainPuddles.js';

/**
 * The rain's ripples on the puddles as waves (PLAN3 DL): near the eye a wave field over the
 * puddles' water (a grid of a few centimetres, simulated on the GPU), so that a drop's ring runs
 * out at the speed of the short waves, reflects off the puddle's edge and dies out in the
 * shallows, as it does on real water; out of its reach the rings are drawn as before
 * (render/waterOptics.js wRainRings), fading out towards the edge.
 *
 *  - The waves (the linear wave equation, ∂²η/∂t² = c²∇²η − γ ∂η/∂t): a drop's ring is a
 *    capillary-gravity wave of a centimetre or two, c ≈ 0.23 m/s (its least speed), slower where the
 *    water is only millimetres deep (c·√(d/6 mm) under that: the bottom drags it).
 *  - The edge: past it there is no water (the puddle's depth under PUDDLE.min): the slope across
 *    it is nothing (the dry neighbour reads as this one), so a wave meets a wall and comes back.
 *  - The damping: the film's viscosity against the ground under it, γ = γ0 + ν_eff / d² (Stokes'
 *    boundary layer filling the whole film): a ring lasts a second in a centimetre of water, a
 *    tenth of that in the last millimetre or two at the edge (it dies out in the shallows).
 *  - The drops: each block of cells (BLOCK, 15 cm) gets one now and then by the rain's rate (the
 *    larger drops that make visible rings), a little dimple pushed into the water.
 *
 * Its size by the quality tier (render/quality.js puddleWaves: × WAVES.size; 0: none).
 */
export const WAVES = {
  size: 8, // m across the window round the eye (× LIVE.puddleWaves)
  cell: 0.025, // m: the grid's spacing
  c: 0.23, // m/s: a ripple's speed
  dSlow: 0.006, // m: under this depth slower (√(d / dSlow))
  g0: 2, // 1/s: the damping in deep water (the air, the surface film)
  nu: 2.5e-5, // m²/s: the effective viscosity (γ += nu / d²)
  rate: 60, // drops a m² a second that make rings, in the heaviest rain
  block: 6, // cells a side of a drop's block
  steps: 1, // steps a frame (at 60 frames a second)
  near: 14, // m: the eye at most this high over the ground for the waves to run
};

/** The ripple's speed (m/s) in water d m deep. */
export const rippleSpeed = (d) => WAVES.c * Math.min(1, Math.sqrt(Math.max(0, d) / WAVES.dSlow));
/** The damping (1/s) of the ripples in water d m deep. */
export const rippleDamping = (d) => WAVES.g0 + WAVES.nu / Math.max(PUDDLE.min, d) ** 2;

/**
 * One step of the waves on the CPU (the shader's rule, for the tests): eta, vel (n × n, row by row),
 * depth (per cell, m: under PUDDLE.min dry), dx (m), dt (s). In place.
 */
export function stepWaves(eta, vel, depth, n, dx, dt) {
  const wet = (k) => depth[k] >= PUDDLE.min;
  const next = new Float32Array(eta.length);
  for (let z = 0; z < n; z++)
    for (let x = 0; x < n; x++) {
      const k = x + n * z;
      if (!wet(k)) {
        vel[k] = 0;
        next[k] = 0;
        continue;
      }
      const e = eta[k];
      const nb = (xx, zz) => {
        if (xx < 0 || zz < 0 || xx >= n || zz >= n) return e;
        const j = xx + n * zz;
        return wet(j) ? eta[j] : e; // (the edge: a wall)
      };
      const lap = (nb(x - 1, z) + nb(x + 1, z) + nb(x, z - 1) + nb(x, z + 1) - 4 * e) / (dx * dx);
      const c = rippleSpeed(depth[k]);
      vel[k] += (c * c * lap - rippleDamping(depth[k]) * vel[k]) * dt;
      next[k] = e + vel[k] * dt;
    }
  eta.set(next);
}

const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const STEP_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uState; // r: the height (m), g: its rate (m/s)
uniform sampler2D uDepth; // the puddles' depth per column (m)
uniform vec4 uDepthBox; // the depth map's box (m)
uniform vec2 uOrigin; // the window's low corner (m)
uniform vec2 uShift; // cells the window moved since the last step
uniform float uN, uCell, uDt, uRain, uStep, uC, uDSlow, uG0, uNu, uMin, uBlock;
// (a hash without sin: sin of a large argument loses its digits on a GPU, the noise in squares far out: PLAN3 DU)
float pwHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float depthAt(vec2 xz) {
  vec2 uv = (xz - uDepthBox.xy) / (uDepthBox.zw - uDepthBox.xy);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(uDepth, uv).r;
}
vec2 stateAt(vec2 cell) {
  vec2 uv = (cell + uShift + 0.5) / uN;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec2(0.0);
  return texture2D(uState, uv).rg;
}
void main() {
  vec2 cell = floor(vUv * uN);
  vec2 xz = uOrigin + (cell + 0.5) * uCell;
  float d = depthAt(xz);
  if (d < uMin) { gl_FragColor = vec4(0.0); return; }
  vec2 s = stateAt(cell);
  float e = s.r;
  // the neighbours; a dry one reads as this cell (the edge: the wave comes back off it)
  float sum = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 o = k == 0 ? vec2(-1.0, 0.0) : k == 1 ? vec2(1.0, 0.0) : k == 2 ? vec2(0.0, -1.0) : vec2(0.0, 1.0);
    float dn = depthAt(xz + o * uCell);
    sum += dn < uMin ? e : stateAt(cell + o).r;
  }
  float lap = (sum - 4.0 * e) / (uCell * uCell);
  float c = uC * min(1.0, sqrt(d / uDSlow));
  float gam = uG0 + uNu / max(uMin * uMin, d * d);
  float v = s.g + (c * c * lap - gam * s.g) * uDt;
  // the drops: one now and then in each block, a dimple pushed in
  float st = mod(uStep, 977.0);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 b = floor((xz / uCell) / uBlock) + vec2(float(i), float(j));
      if (pwHash(b + st * 0.6180339) > uRain) continue;
      vec2 at = (b + vec2(pwHash(b * 1.37 + st), pwHash(b * 0.71 - st))) * uBlock * uCell;
      vec2 r = (xz - at) / (1.4 * uCell);
      v -= 0.12 * exp(-dot(r, r));
    }
  float h = e + v * uDt;
  gl_FragColor = vec4(h, v, 0.0, 1.0);
}
`;

/** The wave field round the eye over the puddles (RainPuddleRenderer owns it). */
export class PuddleWaves {
  constructor() {
    this.on = false;
    this.uniforms = {
      uState: { value: null },
      uDepth: { value: null },
      uDepthBox: { value: new THREE.Vector4(0, 0, 1, 1) },
      uOrigin: { value: new THREE.Vector2() },
      uShift: { value: new THREE.Vector2() },
      uN: { value: 1 },
      uCell: { value: WAVES.cell },
      uDt: { value: 1 / 120 },
      uRain: { value: 0 },
      uStep: { value: 0 },
      uC: { value: WAVES.c },
      uDSlow: { value: WAVES.dSlow },
      uG0: { value: WAVES.g0 },
      uNu: { value: WAVES.nu },
      uMin: { value: PUDDLE.min },
      uBlock: { value: WAVES.block },
    };
    // what the puddles' shader reads: the field, its box, on (render/rainPuddles.js)
    this.out = { uPWTex: { value: null }, uPWBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uPWOn: { value: 0 } };
    this.step = 0;
  }

  /** The puddles' depth per column as a texture (again when the field changes). */
  setDepth(P) {
    const n = P.nx * P.nz;
    if (!this.depthData || this.depthData.length !== n) {
      this.depthTex?.dispose();
      this.depthData = new Uint16Array(n);
      this.depthTex = new THREE.DataTexture(this.depthData, P.nx, P.nz, THREE.RedFormat, THREE.HalfFloatType);
      // (filtered: the edge where the depth between the columns falls under PUDDLE.min, a smooth
      // line, not the columns' squares)
      this.depthTex.magFilter = this.depthTex.minFilter = THREE.LinearFilter;
      this.uniforms.uDepth.value = this.depthTex;
    }
    const H = THREE.DataUtils.toHalfFloat;
    for (let k = 0; k < n; k++) this.depthData[k] = H(P.depth[k]);
    this.depthTex.needsUpdate = true;
    this.uniforms.uDepthBox.value.set(0, 0, P.nx * P.h, P.nz * P.h);
    this.P = P;
  }

  /** Whether there is a puddle within the window round (x, z). */
  wetNear(x, z, half) {
    const P = this.P;
    if (!P) return false;
    const h = P.h;
    const x0 = Math.max(0, Math.floor((x - half) / h)), x1 = Math.min(P.nx - 1, Math.floor((x + half) / h));
    const z0 = Math.max(0, Math.floor((z - half) / h)), z1 = Math.min(P.nz - 1, Math.floor((z + half) / h));
    for (let cz = z0; cz <= z1; cz += 2) for (let cx = x0; cx <= x1; cx += 2) if (P.depth[cx + P.nx * cz] >= PUDDLE.min) return true;
    return false;
  }

  makeTargets(n) {
    this.rt?.forEach((r) => r.dispose());
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false };
    this.rt = [new THREE.WebGLRenderTarget(n, n, o), new THREE.WebGLRenderTarget(n, n, o)];
    this.n = n;
    this.cur = 0;
    this.fresh = true;
    if (!this.quad) {
      this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: STEP_FRAG, uniforms: this.uniforms, depthTest: false, depthWrite: false }));
      alwaysDrawn(this.quad, 'a full-screen pass (the field of the ripples)');
      this.scene = new THREE.Scene();
      this.scene.add(this.quad);
      this.cam = new THREE.Camera();
    }
  }

  /**
   * A frame: renderer (THREE.WebGLRenderer), eye ([x, y, z] in the world's frame), ground (its
   * height under the eye, m), rain (0..1: render/waterSurface.js uWRain), scale (LIVE.puddleWaves), dt.
   */
  update(renderer, eye, ground, rain, scale, dt) {
    const half = (WAVES.size * scale) / 2;
    const run = !!renderer && scale > 0 && eye && this.P && eye[1] - ground < WAVES.near && this.wetNear(eye[0], eye[2], half);
    if (!run) {
      this.on = false;
      this.out.uPWOn.value = 0;
      return;
    }
    const n = Math.min(1024, Math.round((2 * half) / WAVES.cell));
    if (this.n !== n || !this.rt) this.makeTargets(n);
    // the window: centred on the eye, moved in whole cells (the field shifted with it)
    const cell = WAVES.cell;
    const ox = Math.round((eye[0] - half) / cell), oz = Math.round((eye[2] - half) / cell);
    const U = this.uniforms;
    U.uShift.value.set(this.fresh || this.ox == null ? 1e4 : ox - this.ox, this.fresh || this.oz == null ? 1e4 : oz - this.oz);
    this.ox = ox;
    this.oz = oz;
    this.fresh = false;
    U.uOrigin.value.set(ox * cell, oz * cell);
    U.uN.value = n;
    // (drops per block a step: the rain's rate over the block's area)
    const steps = Math.max(1, Math.min(4, Math.round((dt * 60 * WAVES.steps) || WAVES.steps)));
    const sdt = Math.min(1 / 30, dt / steps || 1 / 120);
    U.uDt.value = sdt;
    U.uRain.value = Math.min(0.5, rain * WAVES.rate * (WAVES.block * cell) ** 2 * sdt);
    const prev = renderer.getRenderTarget();
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    for (let k = 0; k < steps; k++) {
      U.uState.value = this.rt[this.cur].texture;
      U.uStep.value = (this.step = (this.step + 1) % 100000);
      renderer.setRenderTarget(this.rt[1 - this.cur]);
      renderer.render(this.scene, this.cam);
      this.cur = 1 - this.cur;
      if (k === 0) U.uShift.value.set(0, 0);
    }
    renderer.setRenderTarget(prev);
    renderer.autoClear = ac;
    this.on = true;
    this.out.uPWTex.value = this.rt[this.cur].texture;
    this.out.uPWBox.value.set(ox * cell, oz * cell, ox * cell + n * cell, oz * cell + n * cell);
    this.out.uPWOn.value = 1;
  }

  dispose() {
    this.rt?.forEach((r) => r.dispose());
    this.depthTex?.dispose();
  }
}

/**
 * GLSL for the puddles' shader: pwSlope(xz) the slope (x, z) of the waves at xz, and how much of the
 * window covers it (z: 0 outside, fading in over its last half metre).
 */
export const PUDDLE_WAVES_GLSL = /* glsl */ `
uniform sampler2D uPWTex;
uniform vec4 uPWBox;
uniform float uPWOn;
vec3 pwSlope(vec2 xz) {
  if (uPWOn < 0.5) return vec3(0.0);
  vec2 size = uPWBox.zw - uPWBox.xy;
  vec2 uv = (xz - uPWBox.xy) / size;
  vec2 inside = min(uv, 1.0 - uv) * size;
  float k = smoothstep(0.0, 1.5, min(inside.x, inside.y));
  if (k <= 0.0) return vec3(0.0);
  vec2 e = 1.0 / vec2(textureSize(uPWTex, 0));
  float hx = texture2D(uPWTex, uv + vec2(e.x, 0.0)).r - texture2D(uPWTex, uv - vec2(e.x, 0.0)).r;
  float hz = texture2D(uPWTex, uv + vec2(0.0, e.y)).r - texture2D(uPWTex, uv - vec2(0.0, e.y)).r;
  return vec3(vec2(hx, hz) / (2.0 * e * size) * k, k);
}
`;
