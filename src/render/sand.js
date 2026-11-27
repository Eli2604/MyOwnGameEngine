import * as THREE from 'three';
import { SAND } from '../sim/sand.js';

/**
 * Wind-blown sand (sim/sand.js), near the camera only:
 *  - the grains in saltation: low streamers skimming downwind a hand's breadth over the dry sand,
 *    hopping, as many as the flux there has (none where it does not move), fading in and out;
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
    this.grains.frustumCulled = false;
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
    this.decals.frustumCulled = false;
    this.decals.renderOrder = 1;
    root.add(this.decals);
    this.p = []; // the grains in flight
    this.src = []; // the columns they rise from: [x, z, rate, ground]
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.s = new THREE.Vector3();
    this.v = new THREE.Vector3();
  }

  setWorld(world) {
    this.world = world;
    this.p.length = 0;
    this.src.length = 0;
    this.seen = -1;
    this.grains.count = 0;
    this.decals.count = 0;
    this.grains.visible = this.decals.visible = !!world;
  }

  /** dt (s), cam: the camera in the world's frame ([x, y, z]). */
  update(dt, cam) {
    const w = this.world;
    const F = w?.sand;
    if (!F || F.none || !cam) {
      this.grains.count = this.decals.count = 0;
      return;
    }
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
      al[n] = 0.55 * fade;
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
