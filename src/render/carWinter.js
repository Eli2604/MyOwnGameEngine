import * as THREE from 'three';
import { PANES, SURFACES } from '../sim/carWinter.js';
import { carToWorld, carRot } from '../sim/carPhysics.js';

/**
 * How far the car's own voxels stand out past a sheet's plane (they are snapped to the grid): from
 * the sheet's middle out along its normal, while they are the car's. (m; 0 off the grid)
 */
function voxelProud(w, c, g) {
  if (!w?.mat || c.owner == null || c.owner < 0) return 0;
  const R = carRot(c.yaw, c.pitch ?? 0, c.roll ?? 0);
  const mid = carToWorld(c, [g.o[0] + (g.eu[0] + g.ev[0]) / 2, g.o[1] + (g.eu[1] + g.ev[1]) / 2, g.o[2] + (g.eu[2] + g.ev[2]) / 2], R);
  const n = [R[0] * g.n[0] + R[1] * g.n[1] + R[2] * g.n[2], R[3] * g.n[0] + R[4] * g.n[1] + R[5] * g.n[2], R[6] * g.n[0] + R[7] * g.n[1] + R[8] * g.n[2]];
  let out = 0;
  for (let k = 0; k <= 8; k++) {
    const d = (k * w.h) / 4;
    const i = w.voxelAt(mid[0] + n[0] * d, mid[1] + n[1] * d, mid[2] + n[2] * d);
    if (i >= 0 && w.mat[i] && w.owner[i] === c.owner) out = d + w.h / 4;
  }
  return out;
}

/**
 * The cars in winter, drawn (sim/carWinter.js, sim/exhaust.js):
 *
 *  - each pane's frost, glaze, snow and mist: a sheet just off the glass, its state a small
 *    texture of the pane's cells (frost, ice, snow, mist), the frost's pattern drawn in the
 *    shader: feathered crystals growing out of a noise of seeds (frostRes octaves of it: finer on
 *    a better GPU), thinner where it melts, the clear patches the scraper and the heater leave;
 *    the mist inside a milky veil. From inside the car it blinds you as it blinds an AI driver.
 *  - the snow on its roof, bonnet and boot: a cushion of snow (carSnowSeg cells a side: rounder
 *    on a better GPU), rounded at its edges, its depth a uniform; the rime on its paint the same
 *    sheet, thin;
 *  - the exhaust's plume: soft puffs off the tailpipe at the rate it gives off water, as white and
 *    as lasting as plumeMist says (thick in a frost, nothing on a mild dry day, lingering low in
 *    damp), grey to black with a diesel's soot, drifting with the air's wind and rising with
 *    their warmth; at most `plume` of them (the tier's).
 */

const PANE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vView = cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const PANE_FRAG = /* glsl */ `
  uniform sampler2D uState;
  uniform vec2 uSize;     // the pane (m)
  uniform float uOct;     // the frost pattern's octaves (the tier)
  uniform float uLight;
  uniform float uSeed;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vView;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
  }
  // feathered frost: ridged noise, warped, sharper octave by octave
  float frostPattern(vec2 p) {
    float a = 0.0, w = 0.55, s = 1.0;
    vec2 q = p + vec2(vnoise(p * 0.7 + uSeed), vnoise(p * 0.7 - uSeed)) * 1.4;
    for (int k = 0; k < 5; k++) {
      if (float(k) >= uOct) break;
      float n = 1.0 - abs(vnoise(q * s) * 2.0 - 1.0);
      a += n * n * w;
      s *= 2.3;
      w *= 0.55;
      q = mat2(0.8, -0.6, 0.6, 0.8) * q;
    }
    return a;
  }
  void main() {
    vec4 st = texture2D(uState, vUv); // frost, ice, snow, mist
    vec2 p = vUv * uSize * 18.0;
    float pat = frostPattern(p);
    // the frost: white where it is thick, its crystals' feathering where thin (a patch melting out)
    float fr = clamp(st.r * 1.15, 0.0, 1.0);
    float frA = smoothstep(0.0, 1.0, fr * (0.55 + 0.9 * pat));
    float ice = clamp(st.g, 0.0, 1.0) * (0.35 + 0.25 * vnoise(p * 0.3));
    float sn = clamp(st.b, 0.0, 1.0);
    float mist = clamp(st.a, 0.0, 1.0) * (0.75 + 0.25 * vnoise(p * 0.15 + 3.0));
    // seen from inside the mist is nearer than the frost
    bool inside = dot(vN, vView) < 0.0;
    float a = 1.0 - (1.0 - frA * 0.97) * (1.0 - ice) * (1.0 - sn) * (1.0 - mist * 0.82);
    vec3 cFrost = vec3(0.86, 0.9, 0.95) + 0.08 * pat;
    vec3 cSnow = vec3(0.95, 0.96, 0.98);
    vec3 cMist = vec3(0.78, 0.8, 0.82);
    vec3 col = mix(cFrost, cSnow, sn);
    col = mix(col, cMist, inside ? mist * 0.7 : mist * 0.2);
    // (light from the side the frost faces: a little sparkle on the crystals)
    col += 0.12 * pow(pat, 4.0) * fr;
    gl_FragColor = vec4(col * uLight, a);
  }
`;

const SNOW_VERT = /* glsl */ `
  attribute float aProf;
  uniform float uDepth;
  uniform float uFrost;
  varying float vProf;
  varying vec3 vNw;
  varying vec2 vXZ;
  void main() {
    vProf = aProf;
    vXZ = position.xz;
    vec3 p = position;
    p.y += uDepth * aProf + 0.004;
    vNw = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
  }
`;
const SNOW_FRAG = /* glsl */ `
  uniform float uDepth;
  uniform float uFrost;
  uniform float uLight;
  uniform vec3 uSun;
  varying float vProf;
  varying vec3 vNw;
  varying vec2 vXZ;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  void main() {
    // the snow's cover: all of it where it is deep, thinning at its edges; the rime a thin sheet
    float cover = clamp(uDepth / 0.01, 0.0, 1.0) * smoothstep(0.0, 0.25, vProf);
    float rime = uFrost * 0.55 * (0.7 + 0.3 * h21(floor(vXZ * 90.0)));
    float a = max(cover, rime);
    if (a < 0.01) discard;
    float sparkle = step(0.995, h21(floor(vXZ * 260.0))) * 0.35;
    float lit = 0.72 + 0.28 * max(0.0, dot(normalize(vNw), normalize(uSun)));
    vec3 col = vec3(0.93, 0.95, 0.99) * lit + sparkle;
    gl_FragColor = vec4(col * uLight, a);
  }
`;

const PUFF_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec4 aCol;
  uniform float uScale;
  varying vec4 vC;
  varying float vSeed;
  void main() {
    vC = aCol;
    vSeed = fract(position.x * 3.7 + position.z * 1.3);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aCol.a <= 0.001 ? 0.0 : aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const PUFF_FRAG = /* glsl */ `
  varying vec4 vC;
  varying float vSeed;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r2 = dot(p, p) * 4.0;
    if (r2 > 1.0) discard;
    // a soft, lumpy puff
    float lump = 0.8 + 0.2 * sin(atan(p.y, p.x) * 5.0 + vSeed * 30.0);
    float a = vC.a * exp(-r2 * 2.4 / lump) * (1.0 - r2);
    gl_FragColor = vec4(vC.rgb, a);
  }
`;

/** The panes' and surfaces' sheets of one car. */
function buildCar(c, P, q, world) {
  const group = new THREE.Group();
  group.rotation.order = 'YZX';
  const W = c.winter;
  const panes = {};
  for (const id of PANES) {
    const S = W.panes[id];
    const g = P[id];
    const geo = new THREE.BufferGeometry();
    const o = g.o, eu = g.eu, ev = g.ev, n = g.n;
    const off = 0.012 + voxelProud(world, c, g);
    const pts = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => [o[0] + eu[0] * u + ev[0] * v + n[0] * off, o[1] + eu[1] * u + ev[1] * v + n[1] * off, o[2] + eu[2] * u + ev[2] * v + n[2] * off]);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute([...n, ...n, ...n, ...n], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const data = new Uint8Array(S.nu * S.nv * 4);
    const tex = new THREE.DataTexture(data, S.nu, S.nv, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    const mat = new THREE.ShaderMaterial({
      vertexShader: PANE_VERT, fragmentShader: PANE_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uState: { value: tex }, uSize: { value: new THREE.Vector2(g.w, g.h) }, uOct: { value: q.frostRes }, uLight: { value: 1 }, uSeed: { value: Math.random() * 10 } },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 3;
    group.add(mesh);
    panes[id] = { mesh, tex, data, seen: -1 };
  }
  const surfs = {};
  for (const id of SURFACES) {
    const g = P[id];
    const lift = voxelProud(world, c, g);
    const seg = q.carSnowSeg;
    const nu = seg, nv = Math.max(2, Math.round((seg * g.h) / Math.max(0.3, g.w)));
    const pos = [], prof = [], idx = [], nrm = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv;
        pos.push(g.o[0] + g.eu[0] * u + g.ev[0] * v, g.o[1] + lift, g.o[2] + g.eu[2] * u + g.ev[2] * v);
        // a cushion: full in the middle, rounded off to nothing at its edges, a little uneven
        const e = Math.min(u, 1 - u, v, 1 - v);
        const r = Math.min(1, e / 0.12);
        const bump = 1 + 0.12 * Math.sin(u * 17.3 + v * 5.1) * Math.sin(v * 13.7 - u * 3.3);
        prof.push(Math.sqrt(Math.max(0, r * (2 - r))) * bump);
        nrm.push(0, 1, 0);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = i + (nu + 1) * j, b = a + 1, d = a + nu + 1, e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('aProf', new THREE.Float32BufferAttribute(prof, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERT, fragmentShader: SNOW_FRAG, transparent: true, depthWrite: true,
      uniforms: { uDepth: { value: 0 }, uFrost: { value: 0 }, uLight: { value: 1 }, uSun: { value: new THREE.Vector3(0.3, 1, 0.2) } },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    group.add(mesh);
    surfs[id] = { mesh, mat };
  }
  return { group, panes, surfs, q };
}

export class CarWinterRenderer {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.items = new Map();
    this.q = { frostRes: 3, carSnowSeg: 16, plume: 1400 };
    this.light = 1;
    this.makePuffs(4000);
  }

  makePuffs(cap) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.s0 = new Float32Array(cap);
    this.a0 = new Float32Array(cap);
    this.rise = new Float32Array(cap);
    this.tint = new Float32Array(cap * 3);
    this.size = new Float32Array(cap);
    this.col = new Float32Array(cap * 4);
    this.n = 0;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aSize', this.sizeAttr);
    geo.setAttribute('aCol', this.colAttr);
    this.puffMat = new THREE.ShaderMaterial({ vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG, uniforms: { uScale: { value: 800 } }, transparent: true, depthWrite: false });
    this.points = new THREE.Points(geo, this.puffMat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    this.root.add(this.points);
  }

  /** The tier's detail (render/quality.js: frostRes, carSnowSeg, plume). */
  setQuality(P) {
    const q = { frostRes: P?.frostRes ?? 3, carSnowSeg: P?.carSnowSeg ?? 16, plume: Math.min(this.cap, P?.plume ?? 1400) };
    const rebuild = q.carSnowSeg !== this.q.carSnowSeg;
    this.q = q;
    for (const [c, m] of this.items) {
      for (const k in m.panes) m.panes[k].mesh.material.uniforms.uOct.value = q.frostRes;
      if (rebuild) this.drop(c);
    }
  }

  drop(c) {
    const m = this.items.get(c);
    if (!m) return;
    this.root.remove(m.group);
    m.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    for (const k in m.panes) m.panes[k].tex.dispose();
    this.items.delete(c);
  }

  clear() {
    for (const c of [...this.items.keys()]) this.drop(c);
    this.n = 0;
    this.col.fill(0);
  }

  /** air(p): { T, RH, wind } at a point (render/view.js updateBreath's). */
  update(dt, world, uScale, air, sun) {
    this.puffMat.uniforms.uScale.value = uScale;
    const live = new Set();
    for (const c of world?.cars ?? []) {
      const W = c.winter;
      if (W) live.add(c);
      if (W && this.showsWinter(W)) this.drawCar(c, W, sun, world);
      else if (this.items.has(c)) this.items.get(c).group.visible = false;
      if (c.exhaust?.on) this.emit(c, dt, air);
    }
    for (const c of [...this.items.keys()]) if (!live.has(c)) this.drop(c);
    this.stepPuffs(dt, air);
  }

  showsWinter(W) {
    if (W.bodyFrost > 0.02) return true;
    for (const id of SURFACES) if (W.surf[id].d > 0.002) return true;
    for (const id of PANES) {
      const P = W.panes[id];
      for (let i = 0; i < P.clear.length; i += 7) if (P.clear[i] < 0.97) return true;
    }
    return false;
  }

  drawCar(c, W, sun, world) {
    let m = this.items.get(c);
    if (!m) {
      m = buildCar(c, W.geo, this.q, world);
      this.root.add(m.group);
      this.items.set(c, m);
    }
    m.group.visible = true;
    m.group.position.set(c.x, c.y, c.z);
    // (as render/cars.js: the ground's slope, and the body on its springs)
    m.group.rotation.set((c.rollG ?? c.roll ?? 0) + (c.rollS ?? 0), c.yaw, (c.pitchG ?? c.pitch ?? 0) + (c.pitchS ?? 0));
    for (const id of PANES) {
      const S = W.panes[id], R = m.panes[id];
      R.mesh.material.uniforms.uLight.value = this.light;
      if (R.seen === S.version) continue;
      R.seen = S.version;
      const d = R.data;
      for (let i = 0; i < S.clear.length; i++) {
        d[i * 4] = Math.min(255, S.frost[i] * 255);
        d[i * 4 + 1] = Math.min(255, S.ice[i] * 255);
        d[i * 4 + 2] = Math.min(255, (S.snow[i] / 0.006) * 255);
        d[i * 4 + 3] = Math.min(255, S.mist[i] * 255);
      }
      R.tex.needsUpdate = true;
    }
    for (const id of SURFACES) {
      const U = m.surfs[id].mat.uniforms;
      U.uDepth.value = W.surf[id].d;
      U.uFrost.value = id === 'bonnet' && (c.engineT ?? -99) > 20 ? 0 : W.bodyFrost;
      U.uLight.value = this.light;
      if (sun) U.uSun.value.set(sun[0], sun[1], sun[2]);
    }
  }

  /** Puffs off a running car's tailpipe. */
  emit(c, dt, air) {
    const X = c.exhaust;
    const A = air?.(X.p);
    if (!A) return;
    const mist = X.mist;
    const sooty = Math.min(1, X.soot * 4e4);
    const show = Math.max(mist, sooty * 0.8);
    if (show < 0.03) return;
    // puffs a second: with the gas (an idle's ~10, a rev's burst)
    const rate = (8 + X.rate * 2.5e4 + X.puff * 60) * (0.5 + 0.5 * show);
    c._puffAcc = (c._puffAcc ?? 0) + rate * dt;
    const max = this.q.plume;
    const damp = Math.max(0, (A.RH ?? 0.6) - 0.7) / 0.3;
    while (c._puffAcc >= 1 && this.n < max) {
      c._puffAcc -= 1;
      const i = this.n++;
      const sp = 1.2 + 2.5 * X.load + 3 * X.puff;
      for (let k = 0; k < 3; k++) {
        this.pos[i * 3 + k] = X.p[k] + (Math.random() - 0.5) * 0.03;
        this.vel[i * 3 + k] = X.dir[k] * sp + (X.v?.[k] ?? 0) * 0.5 + (Math.random() - 0.5) * 0.25;
      }
      this.age[i] = 0;
      // (in a frost it hangs: seconds; in mild dry air it is gone at once; damp air holds it longer, low)
      this.life[i] = 0.8 + 5.5 * mist + 4 * damp * mist + sooty * 2 + Math.random() * 0.8;
      this.s0[i] = 0.1 + 0.06 * Math.random() + 0.06 * X.puff;
      this.a0[i] = Math.min(0.8, 0.15 + 0.55 * show);
      this.rise[i] = (0.25 + 0.35 * (1 - X.cold)) * (1 - 0.7 * damp);
      const g = 0.93 - 0.8 * sooty * X.dark;
      this.tint[i * 3] = g;
      this.tint[i * 3 + 1] = g + 0.01;
      this.tint[i * 3 + 2] = g + 0.03;
    }
    if (c._puffAcc > 1) c._puffAcc = 1;
  }

  stepPuffs(dt, air) {
    let j = 0;
    const L = this.light;
    for (let i = 0; i < this.n; i++) {
      const age = (this.age[i] += dt);
      if (age >= this.life[i]) continue;
      const k3 = i * 3;
      // with the wind (the air's at it: sampled every few puffs), slowing to it, rising with its warmth
      const A = (i & 7) === 0 || !this._wind ? air?.([this.pos[k3], this.pos[k3 + 1], this.pos[k3 + 2]]) : null;
      if (A?.wind) this._wind = A.wind;
      const wv = this._wind ?? [0, 0, 0];
      const damp = Math.exp(-dt * 1.8);
      for (let k = 0; k < 3; k++) {
        this.vel[k3 + k] = wv[k] + (this.vel[k3 + k] - wv[k]) * damp;
        this.pos[k3 + k] += this.vel[k3 + k] * dt;
      }
      this.pos[k3 + 1] += this.rise[i] * dt;
      if (this.pos[k3 + 1] < 0.05) this.pos[k3 + 1] = 0.05;
      const t = age / this.life[i];
      this.size[i] = this.s0[i] * (1 + 7 * Math.sqrt(t));
      const a = this.a0[i] * Math.min(1, t * 10) * (1 - t) ** 1.3;
      if (j !== i) this.copy(i, j);
      const o = j * 4;
      this.col[o] = this.tint[j * 3] * L;
      this.col[o + 1] = this.tint[j * 3 + 1] * L;
      this.col[o + 2] = this.tint[j * 3 + 2] * L;
      this.col[o + 3] = a;
      j++;
    }
    for (let i = j; i < this.n; i++) this.col[i * 4 + 3] = 0;
    this.n = j;
    this.posAttr.needsUpdate = this.sizeAttr.needsUpdate = this.colAttr.needsUpdate = true;
    this.points.geometry.setDrawRange(0, Math.max(1, this.n));
  }

  copy(i, j) {
    for (let k = 0; k < 3; k++) {
      this.pos[j * 3 + k] = this.pos[i * 3 + k];
      this.vel[j * 3 + k] = this.vel[i * 3 + k];
      this.tint[j * 3 + k] = this.tint[i * 3 + k];
    }
    this.age[j] = this.age[i];
    this.life[j] = this.life[i];
    this.s0[j] = this.s0[i];
    this.a0[j] = this.a0[i];
    this.rise[j] = this.rise[i];
    this.size[j] = this.size[i];
  }
}
