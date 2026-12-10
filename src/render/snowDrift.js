import * as THREE from 'three';
import { cullDynamic } from './culling.js';

/**
 * Blowing snow (sim/snowDrift.js), near the camera only: a ground blizzard skimming low over the
 * snow where the wind moves it (the grains in saltation: a hand's breadth up, hopping downwind,
 * as many as the flux there has), and spindrift off what rises into the wind (a crest, a wall's top,
 * a drift's lip: the snow lifted into the air, a metre or two up, swirling and thinning). Soft
 * points, white, faint each; a dense haze where it is strong. At most `max` of them (the tier's,
 * render/quality.js snowDrift: none on the lowest).
 *
 *   const R = new SnowDriftRenderer(parent); R.setWorld(w); R.setQuality(P); R.update(dt, cam, light)
 */
const NEAR = 50; // m: drawn this near the camera

const VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying float vA;
void main() {
  vA = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aAlpha <= 0.001 ? 0.0 : clamp(aSize * uScale / -mv.z, 1.0, 96.0);
  gl_Position = projectionMatrix * mv;
}
`;
const FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r2 = dot(p, p) * 4.0;
  if (r2 > 1.0) discard;
  float a = vA * (exp(-r2 * 3.0) - exp(-3.0));
  gl_FragColor = vec4(uColor, a);
}
`;

export class SnowDriftRenderer {
  constructor(parent, cap = 5000) {
    this.cap = cap;
    this.max = 1500;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.hgt = new Float32Array(cap); // its height over the snow (m)
    this.kind = new Uint8Array(cap); // 0 a skimming grain cloud, 1 spindrift
    this.size = new Float32Array(cap);
    this.alpha = new Float32Array(cap);
    this.n = 0;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aSize', this.sizeAttr);
    geo.setAttribute('aAlpha', this.alphaAttr);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uScale: { value: 600 }, uColor: { value: new THREE.Color(0.92, 0.94, 0.98) } }, transparent: true, depthWrite: false });
    this.points = new THREE.Points(geo, this.mat);
    cullDynamic(this.points, { pad: 2.5 });
    this.points.renderOrder = 3;
    this.points.visible = false;
    parent.add(this.points);
    this.src = [];
    this.rate = 0;
  }

  setWorld(w) {
    this.world = w;
    this.n = 0;
    this.src = [];
    this.seen = -1;
    this.points.visible = false;
  }

  /** The tier's (render/quality.js snowDrift: puffs at most). */
  setQuality(P) {
    this.max = Math.min(this.cap, P?.snowDrift ?? 1500);
    if (this.n > this.max) this.n = this.max;
  }

  /** dt (s); cam: the camera in the world's frame; light: the scene's light (0..1); scale: the points' (px a metre at 1 m). */
  update(dt, cam, light = 1, scale = 600) {
    const w = this.world;
    const S = w?.snow, F = S?.drift;
    if (!F || !cam || !this.max || (!F.moving && !this.n)) {
      this.points.visible = false;
      this.n = 0;
      return;
    }
    this.points.visible = true;
    this.mat.uniforms.uScale.value = scale;
    this.mat.uniforms.uColor.value.setRGB(0.92 * light, 0.94 * light, 0.98 * light);
    // the cells it rises from near the camera, again when the field changed (≤ 2 a second)
    this.t = (this.t ?? 0) + dt;
    if (F.version !== this.seen && this.t > 0.5) {
      this.t = 0;
      this.seen = F.version;
      const src = (this.src = []);
      let rate = 0;
      const A = F.active;
      // (a big field: every k-th moving cell stands for k)
      const step = Math.max(1, Math.floor(A.length / 6000));
      for (let n = 0; n < A.length; n += step) {
        const j = A[n];
        const x = ((j % S.sx) + 0.5) * S.sh, z = (((j / S.sx) | 0) + 0.5) * S.sh;
        const y = S.base[j] + S.depth[j];
        const d = Math.hypot(x - cam[0], z - cam[2], y - cam[1]);
        if (d > NEAR) continue;
        // (puffs a second over the cell: by its flux, fewer further off)
        const r = Math.min(30, F.q[j] * 400) * S.sh * S.sh * step * (1 - d / NEAR) ** 1.5;
        src.push([x, z, r, F.q[j], F.expo[j] ?? 1]);
        rate += r;
      }
      this.rate = rate;
    }
    this.emit(dt, S, F);
    this.step(dt, S, F);
  }

  emit(dt, S, F) {
    const src = this.src;
    if (!src.length || !(this.rate > 0)) return;
    let want = this.rate * dt;
    const U = F.U;
    while (want > 0 && this.n < this.max) {
      if (want < 1 && Math.random() > want) break;
      want -= 1;
      let r = Math.random() * this.rate, s = src[0];
      for (const e of src)
        if ((r -= e[2]) <= 0) {
          s = e;
          break;
        }
      const i = this.n++;
      // spindrift off a crest (or a strong wind's suspension), else the grains skimming
      const spin = s[4] > 1.15 || Math.random() < Math.min(0.35, s[3] * 1.5) ? 1 : 0;
      this.kind[i] = spin;
      this.pos[i * 3] = s[0] + (Math.random() - 0.5) * S.sh * 2;
      this.pos[i * 3 + 2] = s[1] + (Math.random() - 0.5) * S.sh * 2;
      const sp = U * (spin ? 0.6 + 0.3 * Math.random() : 0.35 + 0.25 * Math.random());
      this.vel[i * 3] = F.ux * sp;
      this.vel[i * 3 + 1] = spin ? 0.3 + 0.8 * Math.random() : 0;
      this.vel[i * 3 + 2] = F.uz * sp;
      this.hgt[i] = spin ? 0.05 : 0.02 + 0.08 * Math.random();
      this.age[i] = 0;
      this.life[i] = spin ? 1.2 + 2 * Math.random() : 0.5 + 0.8 * Math.random();
      this.pos[i * 3 + 1] = 0;
    }
  }

  step(dt, S, F) {
    let j = 0;
    const T = (this.time = (this.time ?? 0) + dt);
    for (let i = 0; i < this.n; i++) {
      const age = (this.age[i] += dt);
      if (age >= this.life[i]) continue;
      const k3 = i * 3;
      const spin = this.kind[i];
      // (turbulence: eddies a metre or so, faster up in the air)
      const ph = i * 1.37;
      const tx = Math.sin(T * 2.1 + ph + this.pos[k3 + 2] * 1.3) * (spin ? 0.9 : 0.25);
      const tz = Math.cos(T * 1.7 + ph * 1.9 + this.pos[k3] * 1.1) * (spin ? 0.9 : 0.25);
      this.pos[k3] += (this.vel[k3] + tx) * dt;
      this.pos[k3 + 2] += (this.vel[k3 + 2] + tz) * dt;
      if (spin) {
        // lifted, then settling (it falls at ~0.5 m/s once the gust that lifted it slackens)
        this.vel[k3 + 1] += (-0.5 - this.vel[k3 + 1]) * Math.min(1, dt * 0.8);
        this.hgt[i] = Math.max(0.03, this.hgt[i] + this.vel[k3 + 1] * dt);
      }
      const c = S.cell(this.pos[k3], this.pos[k3 + 2]);
      if (c < 0 || !S.cover[c]) continue;
      const ground = S.base[c] + S.depth[c];
      // (hopping: the grains' cloud rises and falls a little as it goes)
      const hop = spin ? 0 : 0.04 * Math.abs(Math.sin(age * 9 + ph));
      this.pos[k3 + 1] = ground + this.hgt[i] + hop;
      const t = age / this.life[i];
      const fade = Math.min(1, t * 6) * (1 - t) ** 1.3;
      if (j !== i) this.copy(i, j);
      this.size[j] = spin ? 0.35 + 1.6 * t : 0.25 + 0.25 * t;
      this.alpha[j] = (spin ? 0.16 : 0.24) * fade;
      j++;
    }
    for (let i = j; i < this.n; i++) this.alpha[i] = 0;
    this.n = j;
    this.posAttr.needsUpdate = this.sizeAttr.needsUpdate = this.alphaAttr.needsUpdate = true;
    this.points.geometry.setDrawRange(0, Math.max(1, j));
  }

  copy(i, j) {
    for (let k = 0; k < 3; k++) {
      this.pos[j * 3 + k] = this.pos[i * 3 + k];
      this.vel[j * 3 + k] = this.vel[i * 3 + k];
    }
    this.age[j] = this.age[i];
    this.life[j] = this.life[i];
    this.hgt[j] = this.hgt[i];
    this.kind[j] = this.kind[i];
  }
}
