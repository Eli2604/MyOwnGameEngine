import * as THREE from 'three';
import { DUST } from '../sim/groundDust.js';
import { tiersOf } from './quality.js';
import { alwaysDrawn } from './culling.js';

/**
 * The dust raised off the ground drawn as a volume (sim/groundDust.js, PLAN3 DT): its box's density
 * and colour in a 3D texture, the sunlight that reaches each cell through the dust between it and
 * the sun worked out on the CPU (its self-shadow: a plume's sunlit side bright, its far side and its
 * underside dull), drawn as slices across the view (each depth-tested against the scene: a bike in
 * the cloud is in it, not under it) over the box's live part only. Per pixel: the density eroded by
 * a noise drifting with the wind (wisps finer than the cells), the light scattered forward (a plume
 * against the sun glows), the sky's light, the extinction over the slice's thickness.
 *
 *   DUST_DRAW[level]: slices, steps of the sun's march per cell, uploads a second.
 */
export const DUST_DRAW = tiersOf('dustDraw'); // (render/quality.js: the presets' `dustDraw`)

/** A tiling 3D value noise (32³, two octaves baked): the wisps sampled from it, not hashed per pixel. */
function noiseTexture() {
  const N = 32, d = new Uint8Array(N * N * N);
  const h = (x, y, z) => {
    let s = ((x & 31) * 73856093) ^ ((y & 31) * 19349663) ^ ((z & 31) * 83492791);
    s = (s ^ (s >>> 13)) * 1274126177;
    return ((s ^ (s >>> 16)) >>> 0) / 4294967296;
  };
  const vn = (x, y, z, f) => {
    const X = x * f, Y = y * f, Z = z * f;
    const xi = Math.floor(X), yi = Math.floor(Y), zi = Math.floor(Z);
    const sm = (t) => t * t * (3 - 2 * t);
    const fx = sm(X - xi), fy = sm(Y - yi), fz = sm(Z - zi);
    const m = Math.round(32 * f); // (the lattice's cells across the texture: periodic over it)
    const md = (v) => ((v % m) + m) % m;
    const g = (a, b, c) => h(md(xi + a) + 7 * m, md(yi + b), md(zi + c));
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(g(0, 0, 0), g(1, 0, 0), fx), l(g(0, 1, 0), g(1, 1, 0), fx), fy), l(l(g(0, 0, 1), g(1, 0, 1), fx), l(g(0, 1, 1), g(1, 1, 1), fx), fy), fz);
  };
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[x + N * (y + N * z)] = Math.round(255 * (0.65 * vn(x, y, z, 1 / 8) + 0.35 * vn(x, y, z, 1 / 4)));
  const t = new THREE.Data3DTexture(d, N, N, N);
  t.format = THREE.RedFormat;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
const RHO_MAX = 0.004; // kg/m³ at the top of the texture's range (τ ~ 2.4 a metre)

const VERT = /* glsl */ `
uniform mat4 uProjInv, uCamWorld, uRootInv;
uniform float uNear, uFar, uN;
uniform vec4 uRect;
attribute float aSlice;
varying vec3 vL;
varying vec3 vRay;
void main() {
  // (the far slices first: drawn back to front)
  float d = uFar - (aSlice + 0.5) / uN * (uFar - uNear);
  vec2 ndc = mix(uRect.xy, uRect.zw, position.xy + 0.5);
  vec4 r = uProjInv * vec4(ndc, 1.0, 1.0);
  vec3 dir = r.xyz / r.w;
  dir /= -dir.z;
  vec4 wp = uCamWorld * vec4(dir * d, 1.0);
  vL = (uRootInv * wp).xyz;
  vRay = normalize((uRootInv * vec4(mat3(uCamWorld) * normalize(dir), 0.0)).xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const FRAG = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uDen;
uniform sampler3D uSunT;
uniform sampler3D uNoise;
uniform vec3 uBoxMin, uBoxSize, uSunDir, uSunCol, uSkyCol;
uniform float uRhoMax, uK, uDz, uTime;
uniform vec2 uWind;
varying vec3 vL;
varying vec3 vRay;
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1, 0, 0)), f.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), f.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  // (each pixel's sample jittered through its slab: no slices to be seen, a fine grain instead)
  float j = (h13(vec3(gl_FragCoord.xy, uTime * 60.0)) - 0.5) * 1.6;
  vec3 p = vL + vRay * j * uDz;
  vec3 uvw = (p - uBoxMin) / uBoxSize;
  if (any(lessThan(uvw, vec3(0.0))) || any(greaterThan(uvw, vec3(1.0)))) discard;
  vec4 a = texture(uDen, uvw);
  float rho = a.a * a.a * uRhoMax;
  if (rho < 2e-6) discard;
  // wisps: the cells' density eroded by a noise drifting with the wind, boiling up slowly
  vec3 q = p * 1.6 - vec3(uWind.x, 0.0, uWind.y) * uTime * 0.9 - vec3(0.0, uTime * 0.25, 0.0);
  // (the noise texture tiles every 32 of its texels: 6.4 m at this scale)
  float n = texture(uNoise, q * 0.15625).r * 0.7 + texture(uNoise, q * 0.47 + 0.31).r * 0.3;
  rho *= mix(0.35, 1.45, smoothstep(0.2, 0.8, n));
  float alpha = 1.0 - exp(-uK * rho * uDz);
  // (faded out towards the box's walls: no edge where the box ends; a slice never a sheet)
  vec3 e3 = min(uvw, 1.0 - uvw) * uBoxSize;
  alpha *= smoothstep(0.0, 3.0, min(min(e3.x, e3.z), e3.y + 3.0));
  alpha = min(alpha, 0.3);
  if (alpha < 0.002) discard;
  float Ts = texture(uSunT, uvw).r;
  // forward scattering (Henyey–Greenstein, g 0.6): against the sun a plume glows
  float mu = dot(vRay, uSunDir);
  float g = 0.6;
  float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
  vec3 col = a.rgb * (uSunCol * Ts * (0.22 + 0.12 * min(hg, 5.0)) + uSkyCol * 0.75);
  gl_FragColor = vec4(col, alpha);
}
`;

export class GroundDustRenderer {
  constructor(root) {
    this.root = root;
    this.draw = DUST_DRAW.medium;
    this.mesh = null;
    this.size = null;
    this.t = Infinity; // (the first upload at once)
    this.time = 0;
    this.v = -1;
    this.sunDir = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
    this.sunCol = new THREE.Color(2, 1.9, 1.7);
    this.skyCol = new THREE.Color(0.5, 0.55, 0.6);
    this.stats = { slices: 0, ms: 0, cells: 0 };
    this.viaMedia = false; // (drawn by the one media pass, render/media.js: its slices not drawn; its textures its)
    this.uniforms = {
      uDen: { value: null }, uSunT: { value: null }, uNoise: { value: noiseTexture() },
      uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uRootInv: { value: new THREE.Matrix4() },
      uNear: { value: 1 }, uFar: { value: 10 }, uN: { value: 32 }, uRect: { value: new THREE.Vector4(-1, -1, 1, 1) },
      uBoxMin: { value: new THREE.Vector3() }, uBoxSize: { value: new THREE.Vector3(1, 1, 1) },
      uSunDir: { value: this.sunDir }, uSunCol: { value: this.sunCol }, uSkyCol: { value: this.skyCol },
      uRhoMax: { value: RHO_MAX }, uK: { value: DUST.K }, uDz: { value: 0.5 }, uTime: { value: 0 }, uWind: { value: new THREE.Vector2() },
    };
    this.material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  }

  setTier(level) {
    this.draw = DUST_DRAW[level] ?? DUST_DRAW.medium;
    this.slicesBuilt = 0;
  }

  setWorld(world) {
    this.world = world;
    this.v = -1;
    if (this.mesh) this.mesh.visible = false;
  }

  /** The textures at the box's size. */
  ensure(D) {
    const key = `${D.nx}x${D.ny}x${D.nz}`;
    if (this.size === key) return;
    this.size = key;
    this.den?.dispose();
    this.sunT?.dispose();
    this.denData = new Uint8Array(D.nx * D.ny * D.nz * 4);
    this.sunData = new Uint8Array(D.nx * D.ny * D.nz);
    this.den = new THREE.Data3DTexture(this.denData, D.nx, D.ny, D.nz);
    this.den.format = THREE.RGBAFormat;
    this.sunT = new THREE.Data3DTexture(this.sunData, D.nx, D.ny, D.nz);
    this.sunT.format = THREE.RedFormat;
    for (const t of [this.den, this.sunT]) {
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
      t.unpackAlignment = 1;
      t.needsUpdate = true;
    }
    this.uniforms.uDen.value = this.den;
    this.uniforms.uSunT.value = this.sunT;
  }

  /** The slices' mesh (an instanced quad, one a slice). */
  slices(n) {
    if (this.mesh && this.slicesBuilt === n) return;
    if (this.mesh) {
      this.root.remove(this.mesh);
      this.mesh.geometry.dispose();
    }
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute('position', q.getAttribute('position'));
    g.setAttribute('aSlice', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, k) => k), 1));
    g.instanceCount = n;
    this.mesh = new THREE.Mesh(g, this.material);
    alwaysDrawn(this.mesh, "slices through the eye's view, laid out by the shader from the camera");
    this.mesh.renderOrder = 5;
    this.root.add(this.mesh);
    this.slicesBuilt = n;
    this.uniforms.uN.value = n;
  }

  /** The box's cells into the textures: density and colour, the sunlight reaching each (marched towards the sun over the dust). */
  upload(D) {
    const { nx, ny, nz, rho, cr, cg, cb } = D;
    const B = D.bounds;
    const den = this.denData, sun = this.sunData;
    den.fill(0);
    sun.fill(255);
    if (D.empty || B[0] > B[1]) {
      this.den.needsUpdate = true;
      this.sunT.needsUpdate = true;
      return 0;
    }
    let cells = 0;
    for (let z = B[4]; z <= B[5]; z++)
      for (let y = B[2]; y <= B[3]; y++)
        for (let x = B[0]; x <= B[1]; x++) {
          const i = x + nx * (y + ny * z);
          const r = rho[i];
          if (!(r > 1e-7)) continue;
          cells++;
          const o = i * 4;
          den[o] = Math.min(255, (cr[i] / r) * 255);
          den[o + 1] = Math.min(255, (cg[i] / r) * 255);
          den[o + 2] = Math.min(255, (cb[i] / r) * 255);
          den[o + 3] = Math.min(255, Math.sqrt(r / RHO_MAX) * 255);
        }
    // the sun through the dust: from each live cell towards the sun, the dust it passes summed
    const L = this.sunDir;
    const steps = this.draw.sunSteps;
    const k = DUST.K * D.cell;
    for (let z = B[4]; z <= B[5]; z++)
      for (let y = B[2]; y <= B[3]; y++)
        for (let x = B[0]; x <= B[1]; x++) {
          const i = x + nx * (y + ny * z);
          if (!(rho[i] > 1e-7)) continue;
          let s = 0;
          let px = x + 0.5, py = y + 0.5, pz = z + 0.5;
          for (let t = 0; t < steps; t++) {
            px += L.x;
            py += L.y;
            pz += L.z;
            const X = px | 0, Y = py | 0, Z = pz | 0;
            if (X < B[0] || Y < B[2] || Z < B[4] || X > B[1] || Y > B[3] || Z > B[5]) break;
            s += rho[X + nx * (Y + ny * Z)];
          }
          sun[i] = Math.round(255 * Math.exp(-k * s));
        }
    this.den.needsUpdate = true;
    this.sunT.needsUpdate = true;
    return cells;
  }

  /**
   * Each frame: cam (THREE camera), dt (s); light: { sunDir (root coordinates, towards the sun),
   * sun (THREE.Color × intensity), sky (THREE.Color × intensity), wind [x, z] m/s }.
   */
  update(camera, dt, light = {}) {
    const w = this.world;
    const D = w?.groundDust;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    this.time += dt;
    if (!D?.rho || D.empty || !camera) {
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    this.ensure(D);
    this.slices(this.draw.slices);
    if (light.sunDir) this.sunDir.copy(light.sunDir).normalize();
    if (light.sun) this.sunCol.copy(light.sun);
    if (light.sky) this.skyCol.copy(light.sky);
    // (the sun under the horizon: the sky's light only)
    if (this.sunDir.y < 0) this.sunCol.multiplyScalar(Math.max(0, 1 + this.sunDir.y * 8));
    if (light.wind) this.uniforms.uWind.value.set(light.wind[0], light.wind[1]);
    this.t += dt;
    if (this.v !== D.version && this.t >= 1 / this.draw.hz) {
      this.t = 0;
      this.v = D.version;
      this.stats.cells = this.upload(D);
    }
    const U = this.uniforms;
    const c = D.cell, B = D.bounds;
    U.uBoxMin.value.set(D.ox, D.oy, D.oz);
    U.uBoxSize.value.set(D.nx * c, D.ny * c, D.nz * c);
    U.uTime.value = this.time;
    camera.updateMatrixWorld();
    this.root.updateMatrixWorld();
    U.uProjInv.value.copy(camera.projectionMatrixInverse);
    U.uCamWorld.value.copy(camera.matrixWorld);
    U.uRootInv.value.copy(this.root.matrixWorld).invert();
    // the live part's corners in the view: the slices' depth range and the screen's rect it covers
    const view = (this._view ??= new THREE.Matrix4()).copy(camera.matrixWorldInverse).multiply(this.root.matrixWorld);
    const v = (this._v ??= new THREE.Vector3());
    let near = Infinity, far = 0, x0 = 1, y0 = 1, x1 = -1, y1 = -1, behind = false;
    for (let q = 0; q < 8; q++) {
      v.set(D.ox + (q & 1 ? B[1] + 1 : B[0]) * c, D.oy + (q & 2 ? B[3] + 1 : B[2]) * c, D.oz + (q & 4 ? B[5] + 1 : B[4]) * c).applyMatrix4(view);
      const d = -v.z;
      far = Math.max(far, d);
      near = Math.min(near, d);
      if (d < camera.near) {
        behind = true;
        continue;
      }
      v.applyMatrix4(camera.projectionMatrix);
      x0 = Math.min(x0, v.x);
      y0 = Math.min(y0, v.y);
      x1 = Math.max(x1, v.x);
      y1 = Math.max(y1, v.y);
    }
    if (far <= camera.near) {
      this.mesh.visible = false;
      return;
    }
    if (behind) (x0 = -1), (y0 = -1), (x1 = 1), (y1 = 1);
    near = Math.max(camera.near * 1.5, near);
    U.uNear.value = near;
    U.uFar.value = far;
    U.uRect.value.set(Math.max(-1, x0), Math.max(-1, y0), Math.min(1, x1), Math.min(1, y1));
    U.uDz.value = (far - near) / this.draw.slices;
    this.mesh.visible = x1 > x0 && y1 > y0 && !this.viaMedia;
    this.stats.slices = this.viaMedia ? 0 : this.draw.slices;
    if (t0) this.stats.ms = this.stats.ms * 0.9 + (performance.now() - t0) * 0.1;
  }

  dispose() {
    if (this.mesh) {
      this.root.remove(this.mesh);
      this.mesh.geometry.dispose();
    }
    this.material.dispose();
    this.den?.dispose();
    this.sunT?.dispose();
  }
}
