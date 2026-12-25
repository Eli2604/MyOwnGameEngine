import * as THREE from 'three';
import { uploadRange } from './uploadRange.js';
import { cullStatic } from './culling.js';

const VERT = /* glsl */ `
  attribute vec4 aColor;
  attribute float aWisp;
  uniform float uScale;
  uniform float uSize;
  uniform float uTime;
  varying vec4 vColor;
  varying vec3 vWisp;
  float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float vn3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h13(i), h13(i + vec3(1, 0, 0)), f.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), f.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  void main() {
    vColor = aColor;
    // steam: wisps, not a sheet. Its billboards thinned by a drifting noise over the world (a
    // strand here, a gap there), each a little smaller and stretched by its own random angle
    float wisp = 1.0;
    vWisp = vec3(0.0, 0.0, aWisp);
    if (aWisp > 0.0) {
      vec3 q = position * vec3(0.45, 0.28, 0.45) + vec3(0.0, -uTime * 0.35, uTime * 0.12);
      float n = vn3(q) * 0.65 + vn3(q * 2.3 + 7.0) * 0.35;
      wisp = mix(1.0, smoothstep(0.38, 0.72, n), aWisp);
      float ang = h13(position * 3.7) * 6.2832;
      vWisp.xy = vec2(cos(ang), sin(ang));
    }
    vColor.a *= wisp;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = vColor.a < 0.004 ? 0.0 : uSize * uScale / -mv.z * (1.0 - 0.25 * aWisp);
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  varying vec4 vColor;
  varying vec3 vWisp;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    // (a wisp: the round puff squashed along its own angle)
    if (vWisp.z > 0.0) { vec2 d = vWisp.xy; p = vec2(dot(p, d), dot(p, vec2(-d.y, d.x)) * mix(1.0, 2.2, vWisp.z)); }
    float r2 = dot(p, p) * 4.0;
    if (r2 > 1.0) discard;
    float a = vColor.a * exp(-r2 * 2.5) * (1.0 - r2);
    gl_FragColor = vec4(vColor.rgb, a);
  }
`;

// Mass extinction coefficients (m²/kg): soot is very opaque, water droplets less so per kg.
const K_SOOT = 8700;
const K_STEAM = 250;

/**
 * The optical depth of the condensed (visible) part of a cell's water vapour: steam kg of
 * vapour over the ambient's in vol m³ at T °C, the ambient's relative humidity rh, a path of
 * len metres. Hot vapour is invisible; it shows only beyond what the air can still take up (the
 * saturation at its temperature, less what the ambient already holds). Humid river air (rh near
 * 1) would make every trace of vapour show as a white sheet over the whole scene: the ambient is
 * counted as never above 88 %, and a little depth is taken off every cell (a thin trace has
 * evaporated into the air), so a plume shows as wisps that thin out as it spreads.
 */
export function steamDepth(steam, T, vol, rh, len) {
  if (!(steam > 0)) return 0;
  let cond = (95 - T) / 60;
  if (cond <= 0) return 0;
  if (cond > 1) cond = 1;
  const Tc = T < 60 ? T : 60;
  const sat = (611.2 * Math.exp((17.67 * Tc) / (Tc + 243.5))) / (461.5 * (Tc + 273.15)); // kg/m³ (Magnus)
  const v = steam / vol;
  const room = sat * (1 - Math.min(0.88, rh));
  if (v <= room) return 0;
  const tau = K_STEAM * (v - room) * cond * len;
  return tau > 0.05 ? tau - 0.05 : 0;
}

/**
 * Smoke and steam are drawn from the air grid: one soft billboard per air
 * cell, opacity from the optical depth of the particulate in that cell
 * (Beer–Lambert), colour from the material-dependent smoke colour, lit by
 * the sky and by flames below.
 */
export class SmokeRenderer {
  constructor(scene) {
    this.scene = scene;
    this.points = null;
    this.enabled = true;
    this.showSteam = true;
    this.light = 1; // (the scene's light on it: render/flames.js SMOKE_LIT, set by the view)
    this.glow = 1; // (the fire's light in it, as the flames' own: render/flames.js flameAdapt)
    this.density = 1;
  }

  setWorld(world) {
    // (the last two worlds' points kept: an area walked back into not laid out again, PLAN3 FU)
    if (this.points) {
      this.scene.remove(this.points);
      (this.kept ??= new Map()).set(this.world, { points: this.points, color: this.color, wisp: this.wisp, colAttr: this.colAttr, wispAttr: this.wispAttr, material: this.material });
      while (this.kept.size > 2) {
        const [w, k] = this.kept.entries().next().value;
        k.points.geometry.dispose();
        this.kept.delete(w);
      }
      this.points = null;
    }
    this.world = world;
    const K = this.kept?.get(world);
    if (K && K.color.length === world.NA * 4) {
      this.kept.delete(world);
      Object.assign(this, K);
      this.scene.add(this.points);
      return;
    }
    const { anx, any, anz, ah, NA } = world;
    const pos = new Float32Array(NA * 3);
    for (let az = 0; az < anz; az++)
      for (let ay = 0; ay < any; ay++)
        for (let ax = 0; ax < anx; ax++) {
          const a = ax + anx * (ay + any * az);
          pos[a * 3] = (ax + 0.2 + Math.random() * 0.6) * ah;
          pos[a * 3 + 1] = (ay + 0.2 + Math.random() * 0.6) * ah;
          pos[a * 3 + 2] = (az + 0.2 + Math.random() * 0.6) * ah;
        }
    this.color = new Float32Array(NA * 4);
    this.wisp = new Float32Array(NA);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.colAttr = new THREE.BufferAttribute(this.color, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aColor', this.colAttr);
    this.wispAttr = new THREE.BufferAttribute(this.wisp, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aWisp', this.wispAttr);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 800 }, uSize: { value: ah * 2.6 }, uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
    });
    // (the WebGPU path draws the points as sprites: render/tslFx.js pointsAsSprites)
    Object.defineProperty(this.material.userData, 'tsl', { value: 'smoke' });
    this.points = new THREE.Points(geo, this.material);
    cullStatic(this.points, ah * 2.6); // (a point per air cell, standing still: the grid's sphere, by a sprite's size)
    this.points.renderOrder = 2;
    this.scene.add(this.points);
  }

  update(uScale, ambientRH) {
    const w = this.world;
    if (!w || !this.points) return;
    this.points.visible = this.enabled;
    if (!this.enabled) return;
    this.material.uniforms.uScale.value = uScale;
    this.material.uniforms.uTime.value = performance.now() / 1000;
    const wisp = this.wisp;
    const { NA, ah, smoke, smokeR, smokeG, smokeB, steam, airT, flame } = w;
    const vol = ah * ah * ah;
    const col = this.color;
    const L = this.light;
    const Gl = this.glow;
    const dens = this.density;
    const showSteam = this.showSteam;
    // (the cells that show, first to last: only they are drawn and go up, render/uploadRange.js)
    let aMin = NA, aMax = -1;
    for (let a = 0; a < NA; a++) {
      const s = smoke[a];
      const st = showSteam ? steam[a] : 0;
      const o = a * 4;
      if (s < 1e-9 && st < 1e-9) {
        col[o + 3] = 0;
        continue;
      }
      // condensed (visible) part of the water vapour (steamDepth): a plume's or a hose's steam
      // shows, in wisps; the little the sea or one hot trunk gives off over a whole scene does not
      const T = airT[a];
      const tauS = (K_SOOT * s * ah) / vol;
      const tauW = steamDepth(st, T, vol, ambientRH, ah);
      const tau = (tauS + tauW) * dens;
      if (tau < 0.004) {
        col[o + 3] = 0;
        continue;
      }
      const alpha = 1 - Math.exp(-tau);
      // colour: mix of soot colour and white droplets, weighted by optical depth
      const ws = tauS / (tauS + tauW);
      wisp[a] = 1 - ws;
      let r = s > 0 ? smokeR[a] / s : 0.5;
      let g = s > 0 ? smokeG[a] / s : 0.5;
      let b = s > 0 ? smokeB[a] / s : 0.5;
      r = r * ws + 0.92 * (1 - ws);
      g = g * ws + 0.93 * (1 - ws);
      b = b * ws + 0.95 * (1 - ws);
      // lit by the sky, and from below by the fire
      const fl = flame[a];
      const hot = Math.max(0, Math.min(1, (T - 150) / 600));
      col[o] = r * L + (fl * 0.9 + hot * 0.4) * Gl;
      col[o + 1] = g * L + (fl * 0.35 + hot * 0.12) * Gl;
      col[o + 2] = b * L + fl * 0.05 * Gl;
      // (steam thinner than smoke: a cell of it never a solid white)
      col[o + 3] = Math.min(0.92 - 0.5 * (1 - ws), alpha * 0.85);
      if (a < aMin) aMin = a;
      aMax = a;
    }
    const n = aMax - aMin + 1;
    this.points.visible = n > 0;
    if (n <= 0) return;
    this.points.geometry.setDrawRange(aMin, n);
    uploadRange(this.colAttr, aMin, n);
    uploadRange(this.wispAttr, aMin, n);
  }
}
