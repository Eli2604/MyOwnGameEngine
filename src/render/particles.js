import * as THREE from 'three';
import { lod } from './lod.js';
import { requestLight } from './lightRig.js';
import { tiersOf } from './quality.js';
import { FLAME_SAT, FLAME_MAX_SIZE } from './flameLook.js';
import { cullDynamic } from './culling.js';
import { prevTime } from './velocity.js';

/**
 * One particle system (PLAN3 EB; docs/engine/engine-audit.md §5). Every effect that throws particles
 * (a fire's flames and embers, a gun's flash and sparks, smoke and steam puffs, dust, a splash's drops
 * and spray, chips, rain splashes, snow, blood) emits into the view's one system:
 *
 *   fx.emit('dust', { pos, vel, count: 6, size: 0.8, grow: 3, life: 3, color, spread: 0.3, jitter: 0.5 })
 *   fx.spawn(kind, x, y, z, vx, vy, vz, life, size, heat)        // the hot path (one particle, no options)
 *
 * The kinds are data (PARTICLE_KINDS): how each moves (drag, its own rise or fall, how much the wind
 * carries it), its colour (an emissive kind by its temperature: blackbody; the rest an albedo lit as a
 * matt thing), how big it starts and ends, its softness against the scene. The motion is worked out on
 * the GPU from the spawn (p0, v0, drag, acceleration, the air it was born in, the wind): the CPU writes
 * a particle once, when it is born, and never again.
 *
 * Two pools, one shader, one material: `glow` (the emissive kinds: added, each also covering a little of
 * what is behind it, a deep fire's many converging on FLAME_SAT × their colour: unsorted, a ring) and
 * `lit` (smoke, dust, steam, drops: blended over, sorted back to front each frame on the tiers that can).
 * Both are instanced quads, one draw call each. Soft against the scene where the frame has a depth texture
 * to read (the late overlay, the volume's pass); the hardware's depth test otherwise.
 *
 * Lit by the DY rule (render/flames.js sceneWhite, flameAdapt): an emissive particle's light × the
 * flames' gain against the scene's light (orange flames in the sun, as at night); a lit one as a matt
 * surface is (albedo × (sun · its round normal + sky) / π), forward scattering for the thin kinds, the
 * fire's own light, and the scene's fog.
 *
 * Budgets by tier (render/quality.js TIER_SECTIONS.particles): the pools' sizes, sorting, the distance
 * past which a burst thins out (fewer, bigger: count × size² kept).
 */

/**
 * The kinds. T: [start, end] °C for an emissive kind (its colour the blackbody's, its brightness the
 * flames' gain); color: albedo of a lit one; alpha; size [start, end] m; life [min, max] s; drag 1/s;
 * accel: its own rise (+) or fall (−) m/s²; wind: how much the scene's wind carries it; stretch: drawn
 * along its motion (sparks, drops); soft: m over which it fades into what is behind it; fadeIn: share of
 * its life to full; g: forward scattering (0 none, 1 strong); breakup: its edge broken by noise; jitter:
 * m/s of random velocity by default; spread: m of random start position by default.
 */
export const PARTICLE_KINDS = {
  flame: { pool: 'glow', T: [1450, 780], alpha: 0.4, size: [0.22, 0.1], life: [0.2, 0.45], drag: 0.4, accel: 2.5, wind: 0.6, soft: 0.12, fadeIn: 0.15, breakup: 0.15, jitter: 0.25 },
  fireball: { pool: 'glow', T: [1350, 700], alpha: 0.75, size: [1, 0.55], life: [0.5, 0.9], drag: 1.4, accel: 2.5, wind: 0.5, soft: 0.5, fadeIn: 0.08, breakup: 0.5, jitter: 0.6 },
  ember: { pool: 'glow', T: [1250, 900], alpha: 0.9, size: [0.03, 0.02], life: [1.2, 3], drag: 1.5, accel: -0.8, wind: 0.9, stretch: 0.5, soft: 0.02, fadeIn: 0, jitter: 0.8 },
  spark: { pool: 'glow', T: [1650, 950], alpha: 1, size: [0.022, 0.012], life: [0.2, 0.6], drag: 0.4, accel: -9.8, wind: 0.05, stretch: 1.5, soft: 0.02, fadeIn: 0, jitter: 3 },
  muzzle: { pool: 'glow', T: [1750, 1050], alpha: 0.9, size: [0.35, 0.65], life: [0.05, 0.09], drag: 9, accel: 0, wind: 0, soft: 0.1, fadeIn: 0, breakup: 0.45, jitter: 1 },
  smoke: { pool: 'lit', color: [0.3, 0.29, 0.28], alpha: 0.55, size: [0.8, 3], life: [3, 5], drag: 1.2, accel: 0.6, wind: 0.9, soft: 1, fadeIn: 0.08, g: 0.2, breakup: 0.55, jitter: 0.4 },
  steam: { pool: 'lit', color: [0.92, 0.93, 0.95], alpha: 0.35, size: [0.4, 2], life: [1.5, 3], drag: 1.5, accel: 0.8, wind: 1, soft: 0.6, fadeIn: 0.1, g: 0.6, breakup: 0.6, jitter: 0.3 },
  dust: { pool: 'lit', color: [0.62, 0.55, 0.45], alpha: 0.4, size: [0.6, 2.8], life: [2.5, 5], drag: 1.8, accel: -0.05, wind: 1, soft: 1, fadeIn: 0.06, g: 0.5, breakup: 0.6, jitter: 0.5 },
  splash: { pool: 'lit', color: [0.82, 0.88, 0.94], alpha: 0.7, size: [0.05, 0.035], life: [0.6, 1.2], drag: 0.2, accel: -9.8, wind: 0.1, stretch: 1, soft: 0.05, fadeIn: 0, g: 0.7, jitter: 1 },
  spray: { pool: 'lit', color: [0.95, 0.97, 0.98], alpha: 0.45, size: [0.5, 2.2], life: [1.2, 2], drag: 1.5, accel: -1.5, wind: 0.8, soft: 0.5, fadeIn: 0.05, g: 0.7, breakup: 0.5, jitter: 1 },
  debris: { pool: 'lit', color: [0.35, 0.3, 0.25], alpha: 1, size: [0.04, 0.04], life: [0.6, 1.2], drag: 0.1, accel: -9.8, wind: 0, stretch: 0.25, soft: 0.02, fadeIn: 0, g: 0, jitter: 2 },
  rainSplash: { pool: 'lit', color: [0.8, 0.85, 0.9], alpha: 0.6, size: [0.02, 0.05], life: [0.15, 0.3], drag: 0.5, accel: -9.8, wind: 0, soft: 0.02, fadeIn: 0, g: 0.6, jitter: 0.6 },
  snow: { pool: 'lit', color: [0.97, 0.98, 1], alpha: 0.9, size: [0.03, 0.03], life: [4, 8], drag: 3, accel: -1, wind: 1, soft: 0.02, fadeIn: 0.05, g: 0.3, jitter: 0.2 },
  blood: { pool: 'lit', color: [0.33, 0.02, 0.02], alpha: 0.9, size: [0.03, 0.02], life: [0.5, 1], drag: 0.2, accel: -9.8, wind: 0, stretch: 0.8, soft: 0.02, fadeIn: 0, g: 0.1, jitter: 1 },
};
export const PARTICLE_KIND_NAMES = Object.keys(PARTICLE_KINDS);

/** The particles' tier budgets (render/quality.js TIER_SECTIONS.particles). */
export const PARTICLE_TIERS = tiersOf('particles');

// the blackbody ramp of render/colors.js (°C -> emission), normalised to its red: a flame's colour by
// its temperature, its brightness the flames' gain (the DY rule), not the T⁴ the ramp would give
const BB_GLSL = /* glsl */ `
  vec3 bbColor(float T) {
    vec3 c;
    if (T < 550.0) c = vec3(1.0, 0.03, 0.0);
    else if (T < 600.0) c = mix(vec3(1.0, 0.031, 0.0), vec3(1.0, 0.035, 0.0), (T - 550.0) / 50.0);
    else if (T < 700.0) c = mix(vec3(1.0, 0.035, 0.0), vec3(1.0, 0.064, 0.0), (T - 600.0) / 100.0);
    else if (T < 850.0) c = mix(vec3(1.0, 0.064, 0.0), vec3(1.0, 0.2, 0.02), (T - 700.0) / 150.0);
    else if (T < 1000.0) c = mix(vec3(1.0, 0.2, 0.02), vec3(1.0, 0.375, 0.083), (T - 850.0) / 150.0);
    else if (T < 1200.0) c = mix(vec3(1.0, 0.375, 0.083), vec3(1.0, 0.594, 0.25), (T - 1000.0) / 200.0);
    else if (T < 1500.0) c = mix(vec3(1.0, 0.594, 0.25), vec3(1.0, 0.8, 0.55), (T - 1200.0) / 300.0);
    else c = mix(vec3(1.0, 0.8, 0.55), vec3(1.0, 0.92, 0.8), clamp((T - 1500.0) / 500.0, 0.0, 1.0));
    return c;
  }
`;
/** The same normalised blackbody in JS (tests, the CPU's light colour of a fire source). */
const BBN = [
  [550, 1, 0.031, 0], [600, 1, 0.035, 0], [700, 1, 0.064, 0], [850, 1, 0.2, 0.02], [1000, 1, 0.375, 0.083],
  [1200, 1, 0.594, 0.25], [1500, 1, 0.8, 0.55], [2000, 1, 0.92, 0.8],
];
export function flameColor(T, out = [0, 0, 0]) {
  if (T <= BBN[0][0]) return ((out[0] = 1), (out[1] = 0.03), (out[2] = 0), out);
  for (let k = 1; k < BBN.length; k++) {
    if (T <= BBN[k][0] || k === BBN.length - 1) {
      const a = BBN[k - 1], b = BBN[k];
      const t = Math.min(1, (T - a[0]) / (b[0] - a[0]));
      for (let c = 0; c < 3; c++) out[c] = a[c + 1] + (b[c + 1] - a[c + 1]) * t;
      return out;
    }
  }
  return out;
}

const VERT = /* glsl */ `
  attribute vec4 a0; // p0.xyz, t0
  attribute vec4 a1; // v0.xyz, life
  attribute vec4 a2; // size0, size1, drag, accel (along uUp)
  attribute vec4 a3; // albedo rgb (or an emissive's tint), alpha
  attribute vec4 a4; // the air it was born in (m/s), × the scene's wind
  attribute vec4 a5; // T0, T1 (°C; T0 <= 0: lit), stretch, fadeIn
  attribute vec4 a6; // soft (m), g, seed, breakup
  uniform float uTime;
  uniform float uTimePrev; // (the velocity: render/velocity.js prevTime)
  uniform vec3 uWind;
  varying vec2 vUv;
  varying vec4 vCol;     // rgb albedo or tint, a alpha (envelope in)
  varying vec4 vLook;    // T (°C, 0 lit), g, breakup, seed
  varying vec3 vView;    // view-space position
  varying float vSoft;
  varying vec3 vNrmX;    // the quad's x axis in view space (for its round normal)
  varying vec3 vNrmY;
  void main() {
    float t = uTime - a0.w;
    float life = a1.w;
    if (t < 0.0 || t >= life || a3.a <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    float u = t / life;
    float k = a2.z;
    vec3 acc = vec3(0.0, a2.w, 0.0);
    vec3 drift = a4.xyz + uWind * a4.w;
    vec3 p, v;
    if (k < 1e-3) {
      p = a0.xyz + (a1.xyz + drift) * t + 0.5 * acc * t * t;
      v = a1.xyz + drift + acc * t;
    } else {
      vec3 vT = drift + acc / k;
      float e = exp(-k * t);
      p = a0.xyz + vT * t + (a1.xyz - vT) * (1.0 - e) / k;
      v = vT + (a1.xyz - vT) * e;
    }
#ifdef VEL_ON
    // (the velocity target, FEAT-339: where it was at the last frame's time, by the same motion)
    vec3 velPp;
    {
      float tp = max(0.0, t - (uTime - uTimePrev));
      if (k < 1e-3) velPp = a0.xyz + (a1.xyz + drift) * tp + 0.5 * acc * tp * tp;
      else {
        vec3 vT = drift + acc / k;
        velPp = a0.xyz + vT * tp + (a1.xyz - vT) * (1.0 - exp(-k * tp)) / k;
      }
    }
#endif
    float g = 1.0 - (1.0 - u) * (1.0 - u);
    float size = mix(a2.x, a2.y, g);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    // the quad: round, turned by its seed; a streak along its motion on the screen
    float ang = a6.z * 6.2832 + t * (a6.z - 0.5) * 0.6;
    vec2 ax = vec2(cos(ang), sin(ang));
    vec2 ext = vec2(size);
    if (a5.z > 0.0) {
      vec3 vv = (modelViewMatrix * vec4(v, 0.0)).xyz;
      float sp = length(vv.xy);
      if (sp > 1e-3) { ax = vv.xy / sp; ext.x = size + a5.z * sp * 0.035; }
    }
    vec2 c = position.xy;
    vec2 off = ax * c.x * ext.x + vec2(-ax.y, ax.x) * c.y * ext.y;
    mv.xy += off;
    vNrmX = vec3(ax, 0.0);
    vNrmY = vec3(-ax.y, ax.x, 0.0);
    vUv = c * 2.0;
    float fi = a5.w;
    float env = fi > 0.0 && u < fi ? u / fi : 1.0 - (u - fi) / max(1e-3, 1.0 - fi);
    vCol = vec4(a3.rgb, a3.a * clamp(env, 0.0, 1.0));
    vLook = vec4(a5.x > 0.0 ? mix(a5.x, a5.y, u) : 0.0, a6.y, a6.w, a6.z);
    vSoft = a6.x;
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
#ifdef VEL_ON
    vVelCur = gl_Position;
    vec4 velMv = modelViewMatrix * vec4(velPp, 1.0);
    velMv.xy += off;
    vVelPrev = projectionMatrix * velMv;
#endif
  }
`;

const FRAG = /* glsl */ `
  #include <packing>
  uniform sampler2D uDepth;
  uniform float uUseDepth;
  uniform vec2 uRes;
  uniform float uNear;
  uniform float uFar;
  uniform float uGain;      // the flames' gain (render/flames.js flameAdapt × the view's intensity)
  uniform vec3 uSunV;       // to the sun, view space
  uniform vec3 uSun;        // the sun's irradiance (colour × intensity)
  uniform vec3 uSky;        // the sky's (hemisphere's)
  uniform vec3 uFireV;      // the fire's light, view space; its colour × intensity in uFire
  uniform vec3 uFire;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform sampler2D uNoise;
  uniform float uTime;
  varying vec2 vUv;
  varying vec4 vCol;
  varying vec4 vLook;
  varying vec3 vView;
  varying float vSoft;
  varying vec3 vNrmX;
  varying vec3 vNrmY;
  ${BB_GLSL}
  void main() {
    float r2 = dot(vUv, vUv);
    if (r2 > 1.0) discard;
    float a = vCol.a * (exp(-r2 * 2.6) - 0.0743) / 0.9257;
    // its edge broken by a drifting noise (a puff, not a disc)
    if (vLook.z > 0.0) {
      // (a few lobes across it, the texture's coarse octave: billows, not speckle)
      float n = texture2D(uNoise, vUv * 0.09 + vec2(vLook.w * 7.3, vLook.w * 3.1 + uTime * 0.02)).r;
      a *= mix(1.0, smoothstep(0.15, 0.75, n + 0.45 * (1.0 - r2)), vLook.z);
    }
    float viewDist = -vView.z;
    if (uUseDepth > 0.5) {
      float d = texture2D(uDepth, gl_FragCoord.xy / uRes).r;
      if (gl_FragCoord.z > d + 1e-6) discard;
      float sceneZ = -perspectiveDepthToViewZ(d, uNear, uFar);
      a *= clamp((sceneZ - viewDist) / max(0.01, vSoft), 0.0, 1.0);
    }
    if (a < 0.002) discard;
    float fog = uFogDensity > 0.0 ? 1.0 - exp(-uFogDensity * uFogDensity * viewDist * viewDist) : 0.0;
    vec3 col;
    float outA;
    if (vLook.x > 0.0) {
      // emissive: the blackbody's colour by its temperature, as bright as the flames' gain
      col = bbColor(vLook.x) * vCol.rgb * uGain * (1.0 - fog);
      outA = a / ${FLAME_SAT.toFixed(1)};
    } else {
      // lit as a matt thing: its round normal against the sun, the sky, the fire's light; forward
      // scattering for the thin kinds (the sun behind a plume)
      vec3 nrm = normalize(vNrmX * vUv.x + vNrmY * vUv.y + vec3(0.0, 0.0, sqrt(max(0.0, 1.0 - r2))));
      float lam = 0.35 + 0.65 * max(0.0, dot(nrm, uSunV));
      float cosT = -uSunV.z;
      float fwd = 1.0 + 3.0 * vLook.y * pow(max(0.0, cosT), 6.0);
      vec3 toF = uFireV - vView;
      float fd2 = dot(toF, toF);
      vec3 fire = uFire * (0.5 + 0.5 * max(0.0, dot(nrm, toF * inversesqrt(max(1e-4, fd2))))) / (1.0 + fd2);
      // (the sky's light from all round: half its colour, a hemisphere light's blue on its own turned a
      // white plume cyan at dawn)
      vec3 sky = mix(vec3(dot(uSky, vec3(0.3, 0.59, 0.11))), uSky, 0.5);
      col = vCol.rgb * (uSun * lam * fwd + sky + fire) / 3.14159;
      col = mix(col, uFogColor, fog);
      outA = a;
    }
    gl_FragColor = vec4(col * a, outA);
  }
`;

const ATTRS = ['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6'];
const NA = ATTRS.length;

let noiseTex = null;
/** A tiling value noise (64², two octaves) for the puffs' broken edges. */
function noise() {
  if (noiseTex) return noiseTex;
  const N = 64, d = new Uint8Array(N * N * 4);
  // (a lattice of period f a side, wrapped: the texture tiles)
  const h = (x, y, f) => {
    const s = Math.sin((((x % f) + f) % f) * 127.1 + (((y % f) + f) % f) * 311.7 + f * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const vn = (x, y, f) => {
    const X = x * f, Y = y * f, ix = Math.floor(X), iy = Math.floor(Y), fx = X - ix, fy = Y - iy;
    const a = h(ix, iy, f), b = h(ix + 1, iy, f), c = h(ix, iy + 1, f), e = h(ix + 1, iy + 1, f);
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + e) * sx * sy;
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const v = 0.55 * vn(x / N, y / N, 8) + 0.3 * vn(x / N, y / N, 16) + 0.15 * vn(x / N, y / N, 32);
      const o = (y * N + x) * 4;
      d[o] = d[o + 1] = d[o + 2] = Math.round(v * 255);
      d[o + 3] = 255;
    }
  noiseTex = new THREE.DataTexture(d, N, N);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = noiseTex.minFilter = THREE.LinearFilter;
  noiseTex.needsUpdate = true;
  noiseTex.userData.keepGpu = true;
  return noiseTex;
}

/** One pool: instanced quads, its particles' spawn data in 7 vec4 attributes. */
class Pool {
  constructor(sys, name, cap, sorted) {
    this.sys = sys;
    this.name = name;
    this.cap = cap;
    this.sorted = sorted;
    this.budget = cap;
    this.n = 0; // drawn: [0, n)
    this.cursor = 0; // the ring's next slot (glow)
    this.end = 0; // the time the last of them dies
    this.data = ATTRS.map(() => new Float32Array(cap * 4));
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.attrs = ATTRS.map((k, i) => {
      const a = new THREE.InstancedBufferAttribute(this.data[i], 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(k, a);
      return a;
    });
    g.instanceCount = 0;
    this.geo = g;
    this.mesh = new THREE.Mesh(g, sys.material);
    // (moved in the vertex shader from where each began: the sphere round those places, grown by how far
    // the farthest of them gets in its life, `reach`: render/culling.js)
    cullDynamic(this.mesh, { attr: 'a0' });
    this.rA = 0; // m: the farthest one of them gets from where it began, in still air (and its size)
    this.rB = 0; // m per m/s of wind
    this.rAt = 0;
    this.mesh.renderOrder = sorted ? 2 : 3;
    this.mesh.visible = false;
    this.mesh.name = 'particles:' + name;
    this.dirty0 = Infinity; // the slots written this frame: [dirty0, dirty1)
    this.dirty1 = -1;
    this.all = false;
  }

  /** A slot for a new particle (-1: the pool is full: a lit one is dropped, a glow ring overwrites its oldest). */
  slot() {
    if (this.sorted) {
      if (this.n >= this.budget) return -1;
      return this.n++;
    }
    const s = this.cursor;
    this.cursor = (this.cursor + 1) % this.budget;
    if (this.n < this.budget) this.n = Math.max(this.n, s + 1);
    return s;
  }

  /**
   * A slot's reach noted, its data written: how far it gets from where it began in its life (the shader's
   * motion: its velocity and the air's, its acceleration, held back by its drag), and its quad's size.
   */
  reach(s) {
    const D = this.data, o = s * 4;
    const life = D[1][o + 3];
    const size = Math.max(D[2][o], D[2][o + 1]);
    if (!(life < 1e8)) {
      // (placed by its owner every frame: it does not move)
      if (size > this.rA) this.rA = size;
      return;
    }
    const v = Math.hypot(D[1][o], D[1][o + 1], D[1][o + 2]), air = Math.hypot(D[4][o], D[4][o + 1], D[4][o + 2]);
    const k = D[2][o + 2], acc = Math.abs(D[2][o + 3]), w = Math.abs(D[4][o + 3]), st = Math.max(0, D[5][o + 2]) * 0.035;
    let A, B;
    if (k > 1e-3) {
      const tk = Math.min(life, 1 / k), vT = air + acc / k;
      A = vT * life + (v + vT) * tk + size + st * (v + vT);
      B = w * (life + tk + st);
    } else {
      A = (v + air) * life + 0.5 * acc * life * life + size + st * (v + air + acc * life);
      B = w * (life + st);
    }
    if (A > this.rA) this.rA = A;
    if (B > this.rB) this.rB = B;
  }

  mark(s) {
    if (s < this.dirty0) this.dirty0 = s;
    if (s + 1 > this.dirty1) this.dirty1 = s + 1;
  }

  clear() {
    this.n = this.cursor = 0;
    this.rA = this.rB = 0;
    this.end = 0;
    this.data[3].fill(0, 0, this.cap * 4);
    this.all = true;
  }

  /** The live ones kept, the dead dropped (sorted: back to front from the eye). */
  compact(time, eye, sort) {
    const D = this.data;
    const A0 = D[0], A1 = D[1];
    let w = 0;
    const n = this.n;
    const keep = (this._keep ??= new Int32Array(this.cap));
    for (let i = 0; i < n; i++) if (time - A0[i * 4 + 3] < A1[i * 4 + 3]) keep[w++] = i;
    if (sort && eye && w > 1) {
      const key = (this._key ??= new Float32Array(this.cap));
      const ord = (this._ord ??= new Array(this.cap));
      const A2 = D[2], A4 = D[4], wind = this.sys.wind;
      for (let j = 0; j < w; j++) {
        const i = keep[j];
        const t = time - A0[i * 4 + 3], k = A2[i * 4 + 2];
        // (where it is now, roughly: its start and the way it drifts)
        const f = k > 1e-3 ? (1 - Math.exp(-k * t)) / k : t;
        const tw = A4[i * 4 + 3] * t;
        const x = A0[i * 4] + A1[i * 4] * f + (A4[i * 4] * t + wind[0] * tw) - eye[0];
        const y = A0[i * 4 + 1] + A1[i * 4 + 1] * f + A4[i * 4 + 1] * t - eye[1];
        const z = A0[i * 4 + 2] + A1[i * 4 + 2] * f + (A4[i * 4 + 2] * t + wind[2] * tw) - eye[2];
        key[i] = x * x + y * y + z * z;
      }
      ord.length = w;
      for (let j = 0; j < w; j++) ord[j] = keep[j];
      ord.sort((a, b) => key[b] - key[a]);
      for (let j = 0; j < w; j++) keep[j] = ord[j];
    }
    let moved = w !== n;
    for (let j = 0; j < w && !moved; j++) if (keep[j] !== j) moved = true;
    if (moved) {
      const tmp = (this._tmp ??= new Float32Array(this.cap * 4));
      for (const arr of D) {
        for (let j = 0; j < w; j++) {
          const s = keep[j] * 4, o = j * 4;
          tmp[o] = arr[s];
          tmp[o + 1] = arr[s + 1];
          tmp[o + 2] = arr[s + 2];
          tmp[o + 3] = arr[s + 3];
        }
        arr.set(tmp.subarray(0, w * 4));
      }
      this.all = true;
    }
    this.n = w;
    // (some died: the reach of those left)
    if (moved) this.reachAll();
  }

  reachAll() {
    this.rA = this.rB = 0;
    for (let j = 0; j < this.n; j++) this.reach(j);
    this.rAt = 0;
  }

  /** The frame's upload: what was written (or all that is drawn after a compaction). */
  upload(time) {
    if (this.sorted) this.compact(time, this.sys.eye, this.sys.tier.sort);
    else if (!this.stream && time > this.end && this.n) {
      // every one dead: the ring starts again from its first slot, nothing drawn
      this.n = this.cursor = 0;
      this.rA = this.rB = 0;
    } else if (!this.sorted && !this.stream && ++this.rAt > 120) this.reachAll(); // (a ring never empty: the fast ones long dead forgotten now and then)
    const C = this.mesh.userData.cullDyn;
    if (C) {
      const wd = this.sys.wind;
      C.pad = Math.ceil((this.rA + this.rB * Math.hypot(wd[0], wd[1], wd[2])) * 2) / 2;
    }
    const first = this.all ? 0 : this.dirty0, last = this.all ? this.n : this.dirty1;
    if (last > first) {
      for (const a of this.attrs) {
        a.clearUpdateRanges?.();
        a.addUpdateRange?.(first * 4, (last - first) * 4);
        a.needsUpdate = true;
      }
    }
    this.all = false;
    this.dirty0 = Infinity;
    this.dirty1 = -1;
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0 && this.sys.enabled;
  }
}

/**
 * A stream: particles whose motion is their owner's (a car's exhaust curling in the air it samples, a
 * wind hose's dust turning round its axis): the owner writes where each is every frame, the system
 * draws them with its one shader, lit, soft and fogged as every other particle of their kind.
 *
 *   const S = fx.stream('exhaust', 'steam', 4000);
 *   S.begin(); S.add(x, y, z, size, r, g, b, a); …; S.end();
 */
class Stream {
  constructor(sys, name, kind, cap) {
    this.sys = sys;
    this.kind = kind;
    this.K = PARTICLE_KINDS[kind];
    this.pool = new Pool(sys, name, cap, false);
    this.pool.stream = true;
    this.pool.mesh.renderOrder = 2;
    this.n = 0;
  }
  get cap() {
    return this.pool.cap;
  }
  begin() {
    this.n = 0;
  }
  /** One particle where it is now: size m across, its albedo (or an emissive's tint) and alpha; T °C (an emissive kind's, else its own). */
  add(x, y, z, size, r = 1, g = 1, b = 1, a = 1, T = 0) {
    if (this.n >= this.pool.cap) return false;
    const i = this.n++, o = i * 4, D = this.pool.data, K = this.K;
    D[0][o] = x;
    D[0][o + 1] = y;
    D[0][o + 2] = z;
    D[0][o + 3] = this.sys.time;
    D[1][o] = D[1][o + 1] = D[1][o + 2] = 0;
    D[1][o + 3] = 1e9;
    D[2][o] = D[2][o + 1] = size;
    D[2][o + 2] = D[2][o + 3] = 0;
    D[3][o] = r;
    D[3][o + 1] = g;
    D[3][o + 2] = b;
    D[3][o + 3] = a;
    D[4][o] = D[4][o + 1] = D[4][o + 2] = D[4][o + 3] = 0;
    D[5][o] = K.T ? T || K.T[0] : 0;
    D[5][o + 1] = K.T ? T || K.T[0] : 0;
    D[5][o + 2] = D[5][o + 3] = 0;
    D[6][o] = K.soft ?? 0.1;
    D[6][o + 1] = K.g ?? 0;
    D[6][o + 2] = (i * 0.618034) % 1;
    D[6][o + 3] = K.breakup ?? 0;
    return true;
  }
  end() {
    this.pool.n = this.n;
    this.pool.all = true;
    // (where its owner put them: their sizes only)
    const S = this.pool.data[2];
    let m = 0;
    for (let i = 0, e = this.n * 4; i < e; i += 4) if (S[i] > m) m = S[i];
    this.pool.rA = m;
    this.pool.rB = 0;
  }
  dispose() {
    this.pool.mesh.parent?.remove(this.pool.mesh);
    this.pool.geo.dispose();
    this.sys.streams.delete(this);
  }
}

const _v = new THREE.Vector3(), _m = new THREE.Matrix4();
const NO_V = [0, 0, 0];

/**
 * The particle system: its two pools under `parent` (the view's overlay scene, in world coordinates).
 */
export class ParticleSystem {
  constructor(parent, { level = 'high', cap = null } = {}) {
    this.parent = parent;
    this.tier = PARTICLE_TIERS[level] ?? PARTICLE_TIERS.high;
    this.time = 0;
    this.enabled = true;
    this.intensity = 1; // × the emissive kinds' light (the flames' gain: the view sets it)
    this.wind = [0, 0, 0];
    this.eye = null;
    this.dropped = 0;
    this.emitted = 0;
    this.uniforms = {
      uTime: { value: 0 },
      uTimePrev: null, // (the velocity's: prevTime(uTime), below)
      uWind: { value: new THREE.Vector3() },
      uDepth: { value: null },
      uUseDepth: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uNear: { value: 0.1 },
      uFar: { value: 1000 },
      uGain: { value: 1 },
      uSunV: { value: new THREE.Vector3(0, 1, 0) },
      uSun: { value: new THREE.Color(2.4, 2.3, 2.1) },
      uSky: { value: new THREE.Color(0.6, 0.65, 0.7) },
      uFireV: { value: new THREE.Vector3(0, -1e4, 0) },
      uFire: { value: new THREE.Color(0, 0, 0) },
      uFogColor: { value: new THREE.Color(0.7, 0.75, 0.8) },
      uFogDensity: { value: 0 },
      uNoise: { value: noise() },
    };
    this.uniforms.uTimePrev = prevTime(this.uniforms.uTime);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    // (the WebGPU path draws it with its TSL port: render/tslFx.js particleMaterial; not enumerable, nothing else sees it)
    Object.defineProperty(this.material.userData, 'tsl', { value: 'particles' });
    const top = PARTICLE_TIERS.ultra;
    this.pools = {
      lit: new Pool(this, 'lit', cap?.lit ?? top.lit, true),
      glow: new Pool(this, 'glow', cap?.glow ?? top.glow, false),
    };
    for (const p of Object.values(this.pools)) parent?.add(p.mesh);
    this.streams = new Set();
    this.setTier(this.tier);
  }

  /** A stream of particles its owner moves (see Stream): drawn by this system, one draw call. */
  stream(name, kind, cap = 2000) {
    const S = new Stream(this, name, kind, cap);
    this.parent?.add(S.pool.mesh);
    this.streams.add(S);
    return S;
  }

  setTier(T) {
    this.tier = T;
    for (const [k, p] of Object.entries(this.pools)) {
      p.budget = Math.max(1, Math.min(p.cap, T[k] ?? p.cap));
      if (p.n > p.budget) p.n = p.budget;
      if (p.cursor >= p.budget) p.cursor = 0;
    }
  }

  /** The tier (render/quality.js preset; its `particles` section). */
  setQuality(P) {
    this.setTier(P?.particles ?? PARTICLE_TIERS[P?.name] ?? this.tier);
  }

  /** The material the overlay's depth test sets (render/view.js overlayDepth). */
  get materials() {
    return [this.material];
  }

  /**
   * One particle (the hot path: a fire's thousands a second). kind a PARTICLE_KINDS name; heat 0–1 for
   * an emissive kind (its start temperature: hotter, yellower), else its alpha × the kind's.
   */
  spawn(kind, x, y, z, vx, vy, vz, life, size, heat = 1, size1 = null, air = NO_V) {
    const K = PARTICLE_KINDS[kind];
    const P = this.pools[K.pool];
    const s = P.slot();
    if (s < 0) {
      this.dropped++;
      return -1;
    }
    this.emitted++;
    const D = P.data, o = s * 4, t0 = this.time;
    D[0][o] = x;
    D[0][o + 1] = y;
    D[0][o + 2] = z;
    D[0][o + 3] = t0;
    D[1][o] = vx;
    D[1][o + 1] = vy;
    D[1][o + 2] = vz;
    D[1][o + 3] = life;
    D[2][o] = size;
    D[2][o + 1] = size1 ?? (size * K.size[1]) / K.size[0];
    D[2][o + 2] = K.drag;
    D[2][o + 3] = K.accel;
    const c = K.color ?? [1, 1, 1];
    D[3][o] = c[0];
    D[3][o + 1] = c[1];
    D[3][o + 2] = c[2];
    D[3][o + 3] = K.alpha * (K.T ? 1 : heat);
    D[4][o] = air[0];
    D[4][o + 1] = air[1];
    D[4][o + 2] = air[2];
    D[4][o + 3] = K.wind;
    if (K.T) {
      const T0 = K.T[1] + (K.T[0] - K.T[1]) * (0.55 + 0.45 * heat);
      D[5][o] = T0;
      D[5][o + 1] = K.T[1];
    } else D[5][o] = D[5][o + 1] = 0;
    D[5][o + 2] = K.stretch ?? 0;
    D[5][o + 3] = K.fadeIn ?? 0;
    D[6][o] = K.soft ?? 0.1;
    D[6][o + 1] = K.g ?? 0;
    D[6][o + 2] = Math.random();
    D[6][o + 3] = K.breakup ?? 0;
    if (t0 + life > P.end) P.end = t0 + life;
    P.mark(s);
    P.reach(s);
    return s;
  }

  /** Override a fresh particle's look (slot from spawn): colour (albedo or tint), alpha, temperatures, drag, accel. */
  tweak(kind, s, { color, alpha, T, drag, accel, wind, soft, stretch } = {}) {
    if (s < 0) return;
    const P = this.pools[PARTICLE_KINDS[kind].pool], D = P.data, o = s * 4;
    if (color) {
      const c = color.isColor ? [color.r, color.g, color.b] : typeof color === 'number' || typeof color === 'string' ? new THREE.Color(color).toArray() : color;
      D[3][o] = c[0];
      D[3][o + 1] = c[1];
      D[3][o + 2] = c[2];
    }
    if (alpha != null) D[3][o + 3] = alpha;
    if (T) {
      D[5][o] = T[0];
      D[5][o + 1] = T[1];
    }
    if (drag != null) D[2][o + 2] = drag;
    if (accel != null) D[2][o + 3] = accel;
    if (wind != null) D[4][o + 3] = wind;
    if (soft != null) D[6][o] = soft;
    if (stretch != null) D[5][o + 2] = stretch;
    if (drag != null || accel != null || wind != null || stretch != null) P.reach(s);
  }

  /**
   * A burst: count particles of a kind at pos (an array or a Vector3), each its velocity vel plus a
   * random `jitter` m/s, its start `spread` m round pos; size m (its end × grow, else the kind's);
   * life s (else the kind's range); color (an albedo, or an emissive's tint); alpha × the kind's;
   * heat (an emissive's temperature 0–1); air: the air's velocity there (it drifts with it);
   * T [start, end] °C; light: a flash for the light rig ({ color, intensity, range, ttl }).
   * Thinned with distance (the tier's near: fewer, bigger), an emissive one wider than FLAME_MAX_SIZE
   * split (as the air grid's flames are). Returns how many were made.
   */
  emit(kind, o = {}) {
    const K = PARTICLE_KINDS[kind];
    if (!K) throw new Error('particles: no kind ' + kind);
    const p = o.pos ?? NO_V, v = o.vel ?? NO_V;
    const px = p.x ?? p[0], py = p.y ?? p[1], pz = p.z ?? p[2];
    const vx = v.x ?? v[0], vy = v.y ?? v[1], vz = v.z ?? v[2];
    let count = o.count ?? 1;
    let size = o.size ?? K.size[0];
    let grow = o.grow ?? K.size[1] / K.size[0];
    let spread = o.spread ?? 0;
    // thinned past the tier's near (as it counts on the screen: render/lod.js), the same area covered
    const cam = lod.cam;
    if (cam && o.lod !== false) {
      const d = Math.hypot(px - cam[0], py - cam[1], pz - cam[2]) / Math.max(1e-3, lod.scale());
      const near = this.tier.near ?? 25;
      if (d > near) {
        const share = Math.max(0.15, near / d);
        count *= share;
        if (K.pool === 'lit' || !K.stretch) size /= Math.sqrt(share);
      }
    }
    // an emissive puff wider than a flame may be: more, smaller ones over its area (at most 16 a puff)
    if (K.T && !K.stretch && size > FLAME_MAX_SIZE * 1.5 && o.split !== false) {
      const k = Math.min(16, (size / FLAME_MAX_SIZE) ** 2);
      count *= k;
      spread = Math.max(spread, size * 0.35);
      size /= Math.sqrt(k);
    }
    const jit = o.jitter ?? K.jitter ?? 0;
    const L = o.life, air = o.air ?? NO_V;
    let n = Math.floor(count);
    if (Math.random() < count - n) n++;
    let made = 0;
    for (let i = 0; i < n; i++) {
      const life = L == null ? K.life[0] + Math.random() * (K.life[1] - K.life[0]) : Array.isArray(L) ? L[0] + Math.random() * (L[1] - L[0]) : L * (0.8 + Math.random() * 0.4);
      const sz = size * (0.8 + Math.random() * 0.4);
      const s = this.spawn(
        kind,
        px + (Math.random() - 0.5) * 2 * spread, py + (Math.random() - 0.5) * 2 * spread, pz + (Math.random() - 0.5) * 2 * spread,
        vx + (Math.random() - 0.5) * 2 * jit, vy + (Math.random() - 0.5) * 2 * jit, vz + (Math.random() - 0.5) * 2 * jit,
        life, sz, o.heat ?? 1, sz * grow, air,
      );
      if (s < 0) break;
      made++;
      if (o.color || o.alpha != null || o.T || o.drag != null || o.accel != null || o.wind != null || o.soft != null || o.stretch != null)
        this.tweak(kind, s, { color: o.color, alpha: o.alpha != null ? K.alpha * o.alpha : null, T: o.T, drag: o.drag, accel: o.accel, wind: o.wind, soft: o.soft, stretch: o.stretch });
    }
    if (o.light) requestLight({ pos: [px, py, pz], kind: 'point', fade: true, ttl: 0.08, ...o.light });
    return made;
  }

  /**
   * Once a frame: time on, the light and the eye (the view: { camera, sunDir (world, to the sun), sun,
   * sky (THREE.Color × intensity), fire: { pos, color } , fog, gain, wind }); the pools sorted, uploaded.
   */
  update(dt, env = {}) {
    this.time += Math.min(0.1, Math.max(0, dt ?? 0));
    const U = this.uniforms;
    U.uTime.value = this.time;
    if (env.wind) {
      this.wind[0] = env.wind[0];
      this.wind[1] = env.wind[1] ?? 0;
      this.wind[2] = env.wind[2];
      U.uWind.value.set(this.wind[0], this.wind[1], this.wind[2]);
    }
    U.uGain.value = (env.gain ?? 1) * this.intensity;
    const cam = env.camera;
    if (cam) {
      this.eye = [cam.position.x, cam.position.y, cam.position.z];
      if (cam.parent) {
        cam.getWorldPosition(_v);
        this.eye = [_v.x, _v.y, _v.z];
      }
      U.uNear.value = cam.near;
      U.uFar.value = cam.far;
      _m.copy(cam.matrixWorldInverse);
      if (env.sunDir) U.uSunV.value.copy(env.sunDir).transformDirection(_m);
      if (env.fire?.pos) U.uFireV.value.copy(env.fire.pos).applyMatrix4(_m);
    }
    if (env.sun) U.uSun.value.copy(env.sun);
    if (env.sky) U.uSky.value.copy(env.sky);
    if (env.fire) U.uFire.value.copy(env.fire.color ?? new THREE.Color(0, 0, 0));
    if (env.fog) {
      U.uFogColor.value.copy(env.fog.color);
      U.uFogDensity.value = env.fog.density ?? 0;
    } else if (env.fog === null) U.uFogDensity.value = 0;
    for (const p of Object.values(this.pools)) p.upload(this.time);
    for (const S of this.streams) S.pool.upload(this.time);
  }

  /** The depth texture to be soft against (null: the hardware's test). */
  setDepth(tex, res) {
    this.uniforms.uUseDepth.value = tex ? 1 : 0;
    this.uniforms.uDepth.value = tex;
    if (res) this.uniforms.uRes.value.copy(res);
  }

  /** Everything gone (a scene change). */
  clear() {
    for (const p of Object.values(this.pools)) p.clear();
    for (const S of this.streams) (S.n = 0), (S.pool.n = 0);
  }

  setWorld() {
    this.clear();
  }

  /** How many live, drawn, dropped: { lit, glow, dropped, emitted, draws }. */
  stats() {
    const live = (P) => {
      let n = 0;
      const A0 = P.data[0], A1 = P.data[1];
      for (let i = 0; i < P.n; i++) if (this.time - A0[i * 4 + 3] < A1[i * 4 + 3] && P.data[3][i * 4 + 3] > 0) n++;
      return n;
    };
    const streamed = [...this.streams].reduce((n, S) => n + S.n, 0);
    return { lit: live(this.pools.lit), glow: live(this.pools.glow), streamed, streams: this.streams.size, drawn: { lit: this.pools.lit.n, glow: this.pools.glow.n }, dropped: this.dropped, emitted: this.emitted, draws: Object.values(this.pools).filter((p) => p.mesh.visible).length + [...this.streams].filter((S) => S.pool.mesh.visible).length };
  }

  dispose() {
    for (const S of [...this.streams]) S.dispose();
    for (const p of Object.values(this.pools)) {
      p.mesh.parent?.remove(p.mesh);
      p.geo.dispose();
    }
    this.material.dispose();
  }
}

// --- the view's one system, for the emitters that have no handle on it
let shared = null;
/** The view's particle system (null in node, in the editor's stages: they make their own). */
export const particles = () => shared;
export function setSharedParticles(s) {
  shared = s;
}

/**
 * A particle system for an emitter under `parent`: the view's own where parent is in the view's
 * scene (it draws in world coordinates), else one of its own on that parent (the editor's stages).
 */
export function particlesFor(parent) {
  if (shared && parent) {
    let o = parent;
    while (o.parent) o = o.parent;
    if (o === shared.scene || o === shared.parent) return shared;
  }
  return null;
}
