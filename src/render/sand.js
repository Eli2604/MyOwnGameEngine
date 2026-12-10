import * as THREE from 'three';
import { SAND } from '../sim/sand.js';
import { LIVE } from './quality.js';
import { WATER_UNIFORMS } from './waterSurface.js';
import { cullDynamic, cullStatic } from './culling.js';

/**
 * Wind-blown sand (sim/sand.js), near the camera only:
 *  - the grains in saltation: low streamers skimming downwind a hand's breadth over the dry sand,
 *    hopping, as many as the flux there has (none where it does not move), fading in and out; in a
 *    strong wind they give way to the haze (SandHaze): a sheet of sand streaming over the ground,
 *    streamers off the crests, a low sand fog in a storm;
 *  - the ripples on the dry sand, their crests across the wind that made them (a decal over each
 *    column: a ridge every ~10 cm, steep on its lee side); the fresh drifts paler; sand soaked by
 *    the rain darker (the strand is dark in its own voxels).
 */
const MAX_GRAINS = 3000;
const MAX_DECALS = 12000;
const NEAR = 45; // m: grains drawn this near the camera
const NEAR_RIPPLES = 30;

const GRAIN_VERT = /* glsl */ `
attribute float aAlpha;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;
const GRAIN_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
uniform vec3 uColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  // a wisp: thin across, its head dense, a tail of grains strung out behind it
  float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
  float along = smoothstep(0.0, 0.7, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));
  float grains = 0.55 + 0.45 * hash(floor(vUv * vec2(40.0, 6.0)));
  float a = vAlpha * across * across * along * grains;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
}
`;
const DECAL_VERT = /* glsl */ `
attribute vec3 aInfo; // ripples' strength, wet, drift
varying vec3 vInfo;
varying vec2 vW;
void main() {
  vInfo = aInfo;
  vec4 p = instanceMatrix * vec4(position, 1.0);
  vW = p.xz;
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;
const DECAL_FRAG = /* glsl */ `
varying vec3 vInfo;
varying vec2 vW;
uniform vec2 uDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  // the ripples: crests across the wind, ~10 cm apart, wandering a little; the lee face shaded
  vec2 n = vec2(-uDir.y, uDir.x);
  float along = dot(vW, uDir) + 0.05 * noise(vW * 2.5) + 0.03 * sin(dot(vW, n) * 3.0);
  float ph = fract(along / 0.1);
  float shade = smoothstep(0.0, 0.75, ph) - smoothstep(0.75, 1.0, ph); // the gentle stoss, the steep lee
  float rip = vInfo.x * (0.12 + 0.28 * (1.0 - shade));
  vec3 col = vec3(0.45, 0.39, 0.28);
  float a = rip;
  // fresh sand drifted in: paler
  float dr = clamp(vInfo.z / 0.05, 0.0, 1.0);
  col = mix(col, vec3(0.92, 0.86, 0.7), dr * 0.6);
  a = max(a, dr * 0.35);
  // soaked by the rain: darker
  col = mix(col, vec3(0.32, 0.27, 0.19), vInfo.y);
  a = mix(a, 0.45, vInfo.y);
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
}
`;

export class SandRenderer {
  constructor(root) {
    this.root = root;
    // a wisp: two quads crossed along its length (seen from the side and from above)
    const a = new THREE.PlaneGeometry(1, 1);
    a.rotateX(-Math.PI / 2);
    const b = new THREE.PlaneGeometry(1, 1);
    const geo = mergePlanes(a, b);
    this.aAlpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_GRAINS), 1);
    geo.setAttribute('aAlpha', this.aAlpha);
    this.grains = new THREE.InstancedMesh(
      geo,
      new THREE.ShaderMaterial({ vertexShader: GRAIN_VERT, fragmentShader: GRAIN_FRAG, uniforms: { uColor: { value: new THREE.Color(0.86, 0.79, 0.63) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      MAX_GRAINS,
    );
    this.grains.count = 0;
    cullDynamic(this.grains, { pad: 0.1 });
    this.grains.renderOrder = 3;
    root.add(this.grains);
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.rotateX(-Math.PI / 2);
    this.aInfo = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DECALS * 3), 3);
    quad.setAttribute('aInfo', this.aInfo);
    this.decals = new THREE.InstancedMesh(
      quad,
      new THREE.ShaderMaterial({ vertexShader: DECAL_VERT, fragmentShader: DECAL_FRAG, uniforms: { uDir: { value: new THREE.Vector2(1, 0) } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      MAX_DECALS,
    );
    this.decals.count = 0;
    cullDynamic(this.decals, { pad: 0.1 });
    this.decals.renderOrder = 1;
    root.add(this.decals);
    this.p = []; // the grains in flight
    this.src = []; // the columns they rise from: [x, z, rate, ground]
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.s = new THREE.Vector3();
    this.v = new THREE.Vector3();
    this.haze = new SandHaze(root); // (the haze of blowing sand in a strong wind)
    this.light = new THREE.Color();
    this._sun = new THREE.Color();
  }

  setWorld(world) {
    this.world = world;
    this.p.length = 0;
    this.src.length = 0;
    this.seen = -1;
    this.grains.count = 0;
    this.decals.count = 0;
    this.grains.visible = this.decals.visible = !!world;
    this.haze.setWorld(world);
  }

  /** dt (s), cam: the camera in the world's frame ([x, y, z]). */
  update(dt, cam) {
    const w = this.world;
    const F = w?.sand;
    if (!F || F.none || !cam) {
      this.grains.count = this.decals.count = 0;
      this.haze.update(dt, null, 0);
      return;
    }
    // (the haze lit by the sun and the sky: the water's shared light, render/waterSurface.js)
    const U = WATER_UNIFORMS;
    this.light.copy(U.uWSky.value).multiplyScalar(0.38).add(this._sun.copy(U.uWSunCol.value).multiplyScalar(0.5 * Math.min(1.2, U.uWSun.value)));
    this.haze.update(dt, this.light, LIVE.sandHaze ?? 0);
    const h = w.h;
    // the sources and the decals, again when the sand changed or the camera moved
    this.t = (this.t ?? 0) + dt;
    const moved = !this.at || Math.hypot(cam[0] - this.at[0], cam[2] - this.at[2]) > 3;
    if ((F.version !== this.seen || moved) && this.t > 0.4) {
      this.t = 0;
      this.seen = F.version;
      this.at = [cam[0], cam[2]];
      this.rebuild(w, F, cam);
    }
    this.fly(dt, w, F);
  }

  rebuild(w, F, cam) {
    const { nx, h } = w;
    const src = (this.src = []);
    const ad = this.aInfo.array;
    const m = this.m;
    let n = 0;
    const [dx, dz] = F.dir;
    this.decals.material.uniforms.uDir.value.set(F.ripDir?.[0] ?? dx, F.ripDir?.[1] ?? dz);
    // (the sand columns, and the skin blown onto a road or a path beside them: sim/sand.js F.skin)
    const cols = F.skin?.size ? [...F.cols, ...F.skin] : F.cols;
    for (let k = 0; k < cols.length; k++) {
      const c = cols[k];
      const x = ((c % nx) + 0.5) * h, z = (((c / nx) | 0) + 0.5) * h;
      const d = Math.hypot(x - cam[0], z - cam[2], F.y[c] - cam[1]);
      if (d > NEAR) continue;
      const ground = F.y[c] + Math.max(0, F.drift[c]);
      // (wisps a second over the column: ~2 a m² in a fresh wind, ~12 in a gale; fewer further off)
      if (F.q[c] > 0) src.push([x, z, Math.min(12, F.q[c] * 250) * h * h * (1 - d / NEAR) ** 2, ground, F.q[c]]);
      if (d > NEAR_RIPPLES || n >= MAX_DECALS || F.strand[c]) continue;
      const wet = F.moist[c] >= SAND.wetStop ? Math.min(1, F.moist[c]) : 0;
      const rip = (F.rip?.[c] ?? 0.6) * (1 - wet);
      const drift = Math.max(0, F.drift[c]);
      if (rip < 0.02 && wet < 0.02 && drift < 0.002) continue;
      m.makeScale(h, 1, h).setPosition(x, ground + 0.004, z);
      this.decals.setMatrixAt(n, m);
      ad[n * 3] = rip;
      ad[n * 3 + 1] = wet;
      ad[n * 3 + 2] = drift;
      n++;
    }
    this.decals.count = n;
    this.decals.instanceMatrix.needsUpdate = true;
    this.aInfo.needsUpdate = true;
    this.rate = src.reduce((s, r) => s + r[2], 0);
  }

  /** The grains: new ones rising where it moves, the rest hopping downwind, then gone. */
  fly(dt, w, F) {
    const P = this.p;
    const src = this.src;
    const h = w.h;
    // new ones (as many a second as the columns' flux gives: rate)
    if (src.length && this.rate > 0) {
      let want = this.rate * dt;
      while (want > 0 && P.length < MAX_GRAINS) {
        if (want < 1 && Math.random() > want) break;
        want -= 1;
        // a column picked by its rate
        let r = Math.random() * this.rate, s = src[0];
        for (const e of src) if ((r -= e[2]) <= 0) {
          s = e;
          break;
        }
        const u = Math.max(1.5, 0.45 * F.u);
        P.push({
          x: s[0] + (Math.random() - 0.5) * h,
          z: s[1] + (Math.random() - 0.5) * h,
          g: s[3],
          vx: F.dir[0] * u * (0.8 + 0.4 * Math.random()),
          vz: F.dir[1] * u * (0.8 + 0.4 * Math.random()),
          age: 0,
          life: 0.6 + Math.random() * 0.9,
          hop: 0.25 + Math.random() * 0.35, // s per hop
          hgt: 0.03 + Math.random() * 0.07 + Math.min(0.08, s[4] * 2),
          len: 0.3 + Math.random() * 0.5,
        });
      }
    }
    const { nx, nz } = w;
    const m = this.m, q = this.q, e = this.e, sc = this.s, v = this.v;
    const al = this.aAlpha.array;
    this.wispK = (LIVE.sandHaze ?? 0) > 0 ? 1 - 0.85 * Math.min(1, Math.max(0, (F.u - 9) / 5)) : 1;
    let n = 0;
    for (let k = P.length - 1; k >= 0; k--) {
      const g = P[k];
      g.age += dt;
      g.x += g.vx * dt;
      g.z += g.vz * dt;
      const cx = Math.floor(g.x / h), cz = Math.floor(g.z / h);
      let dead = g.age >= g.life || cx < 0 || cz < 0 || cx >= nx || cz >= nz;
      if (!dead) {
        const c = cx + nx * cz;
        const y = F.y[c] + Math.max(0, F.drift[c]);
        // (into something standing up, into the water: gone; on down a step: it follows the ground)
        if (y > g.g + 0.3 || F.liquid[c] || F.top[c] < 0 || (!F.sand[c] && !(F.drift[c] > 0) && y > g.g + 0.05)) dead = true;
        else g.g = y;
      }
      if (dead) {
        P[k] = P[P.length - 1];
        P.pop();
        continue;
      }
      const ph = (g.age / g.hop) % 1;
      const y = g.g + 0.01 + g.hgt * 4 * ph * (1 - ph);
      e.set(0, Math.atan2(-g.vz, g.vx), 0);
      q.setFromEuler(e);
      sc.set(g.len, g.hgt * 0.6 + 0.02, 0.05);
      m.compose(v.set(g.x, y, g.z), q, sc);
      this.grains.setMatrixAt(n, m);
      const fade = Math.min(1, g.age / 0.15, (g.life - g.age) / 0.25);
      // (in a strong wind the haze is the blowing sand: the wisps fade into it)
      al[n] = 0.55 * fade * this.wispK;
      n++;
    }
    this.grains.count = n;
    if (n) {
      this.grains.instanceMatrix.needsUpdate = true;
      this.aAlpha.needsUpdate = true;
    }
  }
}

/**
 * The two quads of a wisp in one geometry: the flat one (x along it, z across), the upright one
 * (x along it, y up: scaled by the instance's z it would vanish, so it is laid in the x–y plane
 * and the instance's y scales its height).
 */
function mergePlanes(a, b) {
  const pos = [...a.attributes.position.array, ...b.attributes.position.array];
  const uv = [...a.attributes.uv.array, ...b.attributes.uv.array];
  const off = a.attributes.position.count;
  const idx = [...a.index.array, ...[...b.index.array].map((i) => i + off)];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/* ------------------------------------------------------------------ the haze of blowing sand */

/**
 * The blowing sand as a haze over the ground (PLAN3 DL): in a strong wind the grains in saltation
 * are a sheet skimming the sand a hand high, thickening into a low sand fog in a storm, not wisps.
 *
 *  - Its density per column (hazeField, a few times a second): what the flux there lifts (sim/sand.js
 *    q, kg/m/s: sandHazeOf), carried on downwind over the columns in the wind's order and thinning
 *    out over a few metres as the grains fall back (further in a storm: the finer ones stay up),
 *    so it streams on past where it was lifted.
 *  - Off a crest (the ground falling away downwind faster than the grains drop) the sheet goes on
 *    at its height: streamers peeling off the crest over the slip face, coming down further on.
 *  - Drawn as layers over the ground (render/quality.js sandHaze: their number) up to its top (a
 *    hand's breadth in a fresh wind, a metre and more in a storm), the density falling off with the
 *    height (saltation's e-folding a few cm; a storm's suspended dust higher), streaked along the
 *    wind and running with it at about half its speed, lit by the sun and the sky.
 */
export const HAZE = {
  q0: 0.03, // kg/m/s: the flux at which the sheet is about half as dense as it gets
  fall: 1.6, // m: how far downwind it thins to 1/e (a fresh wind; × 1 + (u − 8) / 6 over 8 m/s)
  drop: 0.12, // m it comes down a metre downwind off a crest
  top: [0.22, 1.8], // m: the haze's top in a fresh wind .. a storm
  hs: [0.05, 0.45], // m: the density's fall-off with height, fresh .. storm
  storm: [12, 22], // m/s: from a strong wind to a sandstorm
  hz: 5,
};
const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** The haze's density (0..1) over a column whose flux is q (kg/m/s) in a wind of u m/s (2 m up). */
export function sandHazeOf(q, u) {
  if (!(q > 0)) return 0;
  return (1 - Math.exp(-q / HAZE.q0)) * (0.35 + 0.65 * smooth01((u - 6) / 10));
}
/** How stormy the wind is for the haze (0: a strong wind, its sheet low; 1: a sandstorm). */
export const hazeStorm = (u) => smooth01((u - HAZE.storm[0]) / (HAZE.storm[1] - HAZE.storm[0]));

/**
 * The haze's field over the world's columns (step s columns a cell): F (sim/sand.js w.sand), its
 * ground (m per cell). out: { d (density 0..1), lift (m over the ground: off a crest), order } kept
 * between calls (order: the cells in the wind's order, again when it turns). Returns out.
 */
export function hazeField(w, F, ground, s, out = {}) {
  const { nx, nz, h } = w;
  const cx = Math.ceil(nx / s), cz = Math.ceil(nz / s), n = cx * cz;
  const cell = h * s;
  if (!out.d || out.d.length !== n) {
    out.d = new Float32Array(n);
    out.lift = new Float32Array(n);
    out.src = new Float32Array(n);
    out.order = null;
  }
  const { d, lift, src } = out;
  src.fill(0);
  const u = F.u ?? 0;
  const cols = F.skin?.size ? [...F.cols, ...F.skin] : F.cols;
  for (let k = 0; k < cols.length; k++) {
    const c = cols[k];
    const v = sandHazeOf(F.q[c], u);
    if (v <= 0) continue;
    const j = Math.floor((c % nx) / s) + cx * Math.floor(((c / nx) | 0) / s);
    if (v > src[j]) src[j] = v;
  }
  const [dx, dz] = F.dir;
  const key = `${Math.round(Math.atan2(dz, dx) * 40)}|${n}`;
  if (out.key !== key || !out.order) {
    out.key = key;
    const o = new Uint32Array(n);
    for (let j = 0; j < n; j++) o[j] = j;
    const proj = new Float32Array(n);
    for (let j = 0; j < n; j++) proj[j] = (j % cx) * dx + ((j / cx) | 0) * dz;
    out.order = o.sort((a, b) => proj[a] - proj[b]);
  }
  const L = HAZE.fall * (1 + Math.max(0, u - 8) / 6);
  const keep = Math.exp(-cell / L);
  const drop = HAZE.drop * cell;
  // (one sweep downwind: each cell takes what comes from its upwind neighbours, by the wind's share along each axis)
  const ax = Math.abs(dx), az = Math.abs(dz), sx = dx > 0 ? -1 : 1, sz = dz > 0 ? -1 : 1;
  const wsum = ax + az || 1;
  for (const j of out.order) {
    const x = j % cx, z = (j / cx) | 0;
    let carried = 0, top = -Infinity;
    const xs = x + sx, zs = z + sz;
    if (ax > 0.01 && xs >= 0 && xs < cx) {
      const k = xs + cx * z;
      carried += (ax / wsum) * d[k];
      top = Math.max(top, ground[k] + lift[k]);
    }
    if (az > 0.01 && zs >= 0 && zs < cz) {
      const k = x + cx * zs;
      carried += (az / wsum) * d[k];
      top = Math.max(top, ground[k] + lift[k]);
    }
    carried *= keep;
    const g = ground[j];
    if (src[j] >= carried) {
      d[j] = src[j];
      lift[j] = 0;
    } else {
      d[j] = carried;
      // (off a crest: on at the height it came at, coming down a little a cell)
      lift[j] = top > -Infinity ? Math.max(0, Math.min(1.5, top - drop - g)) : 0;
    }
  }
  return out;
}

const HAZE_VERT = /* glsl */ `
uniform sampler2D uHazeTex;
uniform vec4 uHazeBox; // x0, z0, x1, z1 (m)
uniform float uHazeTop, uHazeN;
attribute float aLayer;
varying vec3 vHW;
varying float vHD, vHH;
void main() {
  vec2 xz = position.xz;
  vec2 uv = (xz - uHazeBox.xy) / (uHazeBox.zw - uHazeBox.xy);
  vec4 t = texture2D(uHazeTex, uv);
  // (the layers closer together near the ground, where the sheet is dense)
  float hh = uHazeTop * pow((aLayer + 0.5) / uHazeN, 1.6);
  vHH = hh;
  vHD = t.r;
  vec3 p = vec3(xz.x, t.b + t.g + hh, xz.y);
  vHW = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;
const HAZE_FRAG = /* glsl */ `
uniform vec2 uHazeDir;
uniform float uHazeTime, uHazeU, uHazeHs, uHazeTop, uHazeN, uHazeStorm;
uniform vec3 uHazeLight, uHazeColor;
varying vec3 vHW;
varying float vHD, vHH;
float hHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hHash(i), hHash(i + vec2(1, 0)), u.x), mix(hHash(i + vec2(0, 1)), hHash(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  if (vHD < 0.004) discard;
  vec2 dir = uHazeDir, side = vec2(-dir.y, dir.x);
  // along and across the wind, running with it (the sheet at about half its speed, higher up faster)
  float along = dot(vHW.xz, dir) - uHazeTime * uHazeU * (0.35 + 0.4 * min(1.0, vHH / 0.3));
  float across = dot(vHW.xz, side);
  // streaks: long along the wind, narrow across, braiding as they go
  float st = hNoise(vec2(along * 0.35, across * 2.2 + 0.3 * sin(along * 0.2))) * 0.55 + hNoise(vec2(along * 1.1, across * 6.0)) * 0.3 + hNoise(vec2(along * 3.0, across * 15.0)) * 0.15;
  float streak = mix(smoothstep(0.32, 0.8, st), smoothstep(0.1, 0.9, st), uHazeStorm);
  // gusts: patches of denser sand running downwind
  float gust = 0.6 + 0.8 * hNoise(vec2(along * 0.06, across * 0.1));
  float rho = vHD * exp(-vHH / uHazeHs) * streak * gust;
  // (each layer the slab of air round its height: thicker apart higher up)
  float slab = uHazeTop / uHazeN * (1.0 + 0.6 * vHH / max(uHazeTop, 0.01));
  float a = 1.0 - exp(-rho * slab * mix(18.0, 12.0, uHazeStorm));
  // (fading out far off, and close round the eye: no sheet cut across the view)
  float dist = distance(cameraPosition, vHW);
  a *= smoothstep(0.4, 2.0, dist) * (1.0 - smoothstep(45.0, 70.0, dist));
  if (a < 0.003) discard;
  gl_FragColor = vec4(uHazeColor * uHazeLight, min(a, 0.85));
}
`;

/** The haze's layers over the sand (render/quality.js LIVE.sandHaze). */
export class SandHaze {
  constructor(root) {
    this.root = root;
    this.uniforms = {
      uHazeTex: { value: null },
      uHazeBox: { value: new THREE.Vector4(0, 0, 1, 1) },
      uHazeTop: { value: HAZE.top[0] },
      uHazeN: { value: 4 },
      uHazeDir: { value: new THREE.Vector2(1, 0) },
      uHazeTime: { value: 0 },
      uHazeU: { value: 0 },
      uHazeHs: { value: HAZE.hs[0] },
      uHazeStorm: { value: 0 },
      uHazeLight: { value: new THREE.Color(1, 1, 1) },
      uHazeColor: { value: new THREE.Color(0.8, 0.7, 0.52) },
    };
    this.material = new THREE.ShaderMaterial({ vertexShader: HAZE_VERT, fragmentShader: HAZE_FRAG, uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.mesh = null;
    this.t = 0;
    this.time = 0;
    this.layers = 0;
  }

  setWorld(world) {
    this.world = world;
    this.clear();
  }

  clear() {
    if (this.mesh) {
      this.root.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh = null;
    }
    this.tex?.dispose();
    this.tex = null;
    this.field = null;
  }

  /** The layers' mesh over the sand's box (a vertex ~every 0.5 m, at most 192 a side). */
  build(w, F, layers) {
    const { nx, h } = w;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const c of F.cols) {
      const x = (c % nx) * h, z = ((c / nx) | 0) * h;
      x0 = Math.min(x0, x);
      z0 = Math.min(z0, z);
      x1 = Math.max(x1, x + h);
      z1 = Math.max(z1, z + h);
    }
    if (!(x1 > x0)) return false;
    // (a margin downwind: the haze streams on off the sand)
    x0 = Math.max(0, x0 - 4);
    z0 = Math.max(0, z0 - 4);
    x1 = Math.min(w.size[0], x1 + 4);
    z1 = Math.min(w.size[2], z1 + 4);
    const sx = Math.min(192, Math.ceil((x1 - x0) / 0.5)), sz = Math.min(192, Math.ceil((z1 - z0) / 0.5));
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, sx, sz);
    g.rotateX(-Math.PI / 2);
    g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const ig = new THREE.InstancedBufferGeometry();
    ig.index = g.index;
    ig.setAttribute('position', g.getAttribute('position'));
    ig.setAttribute('aLayer', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: layers }, (_, k) => k)), 1));
    ig.instanceCount = layers;
    this.mesh = new THREE.Mesh(ig, this.material);
    cullStatic(this.mesh, w.size[1] + HAZE.top[1]); // (a sheet over the sand, lifted to the ground's height and the haze's top by the shader)
    this.mesh.renderOrder = 4;
    this.root.add(this.mesh);
    this.layers = layers;
    this.box = [x0, z0, x1, z1];
    // (the field's cells: a column each, coarser over a big world)
    this.s = Math.max(1, Math.ceil(Math.max(w.nx, w.nz) / 384));
    const cx = Math.ceil(w.nx / this.s), cz = Math.ceil(w.nz / this.s);
    this.cx = cx;
    this.cz = cz;
    this.data = new Uint16Array(cx * cz * 4);
    this.tex = new THREE.DataTexture(this.data, cx, cz, THREE.RGBAFormat, THREE.HalfFloatType);
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
    this.uniforms.uHazeTex.value = this.tex;
    this.uniforms.uHazeBox.value.set(0, 0, cx * this.s * h, cz * this.s * h);
    // the ground per cell (its highest column: the haze lies over what stands there)
    const ground = (this.ground = new Float32Array(cx * cz).fill(-Infinity));
    for (let c = 0; c < w.nx * w.nz; c++) {
      const y = ((w.colTop?.[c] ?? -1) + 1) * h;
      const j = Math.floor((c % nx) / this.s) + cx * Math.floor(((c / nx) | 0) / this.s);
      if (y > ground[j]) ground[j] = y;
    }
    for (const c of F.cols) {
      const j = Math.floor((c % nx) / this.s) + cx * Math.floor(((c / nx) | 0) / this.s);
      ground[j] = Math.max(ground[j], F.y[c] + Math.max(0, F.drift[c]));
    }
    let g0 = Infinity, g1 = -Infinity;
    for (const g of ground) if (Number.isFinite(g)) (g0 = Math.min(g0, g)), (g1 = Math.max(g1, g));
    this.yRange = Number.isFinite(g0) ? [g0 - 0.5, g1 + 0.5] : null;
    this.geom = w.geomVersion;
    return true;
  }

  /** dt (s); light: the light on it (THREE.Color); layers: LIVE.sandHaze. */
  update(dt, light, layers) {
    const w = this.world;
    const F = w?.sand;
    this.time += dt;
    const u = F?.u ?? 0;
    const on = !!F && !F.none && layers > 0 && F.moving > 0 && u > 7;
    if (!on) {
      this.on = false;
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    if (!this.mesh || this.layers !== layers || this.geom !== w.geomVersion) {
      this.clear();
      if (!this.build(w, F, layers)) return;
    }
    this.on = true;
    // (drawn by the one media pass where the post-processing is on: render/media.js; its layers otherwise)
    this.mesh.visible = !this.viaMedia;
    const U = this.uniforms;
    const storm = hazeStorm(u);
    U.uHazeTime.value = this.time;
    U.uHazeU.value = u;
    U.uHazeDir.value.set(F.dir[0], F.dir[1]);
    U.uHazeTop.value = HAZE.top[0] + (HAZE.top[1] - HAZE.top[0]) * storm;
    U.uHazeHs.value = HAZE.hs[0] + (HAZE.hs[1] - HAZE.hs[0]) * storm;
    U.uHazeStorm.value = storm;
    U.uHazeN.value = layers;
    if (light) U.uHazeLight.value.copy(light);
    this.t += dt;
    if (this.t < 1 / HAZE.hz && this.field) return;
    this.t = 0;
    this.field = hazeField(w, F, this.ground, this.s, this.field ?? {});
    const H = THREE.DataUtils.toHalfFloat, D = this.data, { d, lift } = this.field, G = this.ground;
    for (let j = 0; j < d.length; j++) {
      D[j * 4] = H(d[j]);
      D[j * 4 + 1] = H(lift[j]);
      D[j * 4 + 2] = H(Number.isFinite(G[j]) ? G[j] : 0);
      D[j * 4 + 3] = H(1);
    }
    this.tex.needsUpdate = true;
  }

  dispose() {
    this.clear();
    this.material.dispose();
  }
}
