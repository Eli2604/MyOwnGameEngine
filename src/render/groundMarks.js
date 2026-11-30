import * as THREE from 'three';
import { F_HIDDEN } from '../sim/world.js';
import { softPoints } from './softPoints.js';

/**
 * What wheels and keels leave on the ground and the water (sim/groundContact.js):
 *  - ruts and furrows: a decal per 10 cm cell over the voxels' top, darker and wetter-looking the
 *    deeper it is (pressed, glossy mud), the berms beside them lighter, water standing in them a
 *    glossy blue-grey; not where snow lies (the snow field draws its own tracks: render/snow.js);
 *  - the spray thrown off spinning wheels (mud, sand, gravel, snow, torn turf) and the splashes
 *    of puddles: points, each its material's colour;
 *  - a boat's wake: foam patches on the water spreading from its bow's shoulders and its stern,
 *    fading.
 */
const WAKE_VERT = /* glsl */ `
attribute float aAlpha;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;
const WAKE_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  // a ring of foam, broken up
  float ring = smoothstep(0.35, 0.8, r) * (1.0 - smoothstep(0.85, 1.0, r));
  float n = hash(floor(vUv * 18.0));
  float a = vAlpha * (0.35 * (1.0 - r) + ring) * (0.55 + 0.45 * n);
  gl_FragColor = vec4(0.93, 0.96, 0.97, a);
}
`;

/** Dust puffs: soft round sprites, each its size (m), colour, opacity. */
const DUST_VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // (faded out by the lens and held under ~180 px: a cloud a metre off filled a quarter of the view)
  vAlpha = aAlpha * smoothstep(1.0, 4.0, -mv.z);
  gl_PointSize = min(180.0, aSize * 900.0 / max(0.5, -mv.z));
  gl_Position = projectionMatrix * mv;
}
`;
const DUST_FRAG = /* glsl */ `
uniform float uLight;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  // (lit as the scene is: unlit, a dust cloud glowed as large white blobs over a track at night)
  gl_FragColor = vec4(vColor * uLight, vAlpha * (1.0 - r * r) * (1.0 - r * 0.3));
}
`;
const MAX_DUST = 600;
const MAX_MARKS = 40000;
const MAX_SPRAY = 1500;
const MAX_WAKE = 600;
const MAX_TRAIL = 20000;
const MAX_PRINTS = 1500;

/** A boot print pressed into mud: the sole's outline with its lugs, darker where pressed deepest. */
function printTexture() {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 32, 64);
  g.fillStyle = 'rgba(40,28,18,0.9)';
  g.beginPath();
  g.ellipse(16, 20, 11, 17, 0, 0, Math.PI * 2); // the ball of the foot
  g.fill();
  g.beginPath();
  g.ellipse(16, 50, 9, 11, 0, 0, Math.PI * 2); // the heel
  g.fill();
  g.fillStyle = 'rgba(20,12,6,0.95)';
  for (let y = 8; y < 60; y += 7) for (const x of [10, 16, 22]) if (y < 36 || y > 41) g.fillRect(x - 2, y, 4, 3); // the lugs
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Blades lying over, along v (the way they were trodden): pale streaks with darker gaps between. */
function trailTexture() {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  let s = 7;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let k = 0; k < 70; k++) {
    const x = r() * 64, y = r() * 64, L = 10 + r() * 22;
    const l = 150 + r() * 70;
    g.strokeStyle = `rgba(${l | 0},${(l + 15) | 0},${(l * 0.62) | 0},${0.55 + r() * 0.4})`;
    g.lineWidth = 1 + r() * 1.6;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + (r() - 0.5) * 4, y + L * 0.5, x + (r() - 0.5) * 6, y + L);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A soft round spot (an alpha map: 1 in its middle, to nothing at its rim). */
function softSpot() {
  const N = 32, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const r = Math.hypot((x + 0.5) / N - 0.5, (y + 0.5) / N - 0.5) * 2;
      const t = Math.max(0, Math.min(1, (1 - r) / 0.55));
      const v = Math.round(255 * t * t * (3 - 2 * t));
      d.set([v, v, v, 255], (x + N * y) * 4);
    }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Colour of a rut by its ground (pressed and wet: darker than the ground round it). */
const RUT_COLOR = {
  mud: [0.17, 0.12, 0.08], soil: [0.26, 0.2, 0.13], soilWet: [0.2, 0.15, 0.1], grass: [0.24, 0.22, 0.12], grassWet: [0.2, 0.18, 0.1],
  sand: [0.62, 0.55, 0.4], sandWet: [0.48, 0.42, 0.3], gravel: [0.38, 0.37, 0.35], tephra: [0.15, 0.14, 0.13], snow: [0.7, 0.74, 0.8],
};

/**
 * The drawn ground's height at column (cx, cz) (m): its top laid on the ramp of its terrace, as
 * render/mesher.js rampTop and sim/snow.js groundRamps do it (from the next column a voxel lower
 * along x or z to the next a voxel higher); flat ground, a ridge, a cliff its own top. t(cx, cz): the
 * column's top in voxels (or -1e6).
 */
export function rampAt(t, nx, nz, h, cx, cz, R = 24) {
  const tc = t(cx, cz);
  if (tc < -1e5) return -1;
  let sw = 0, sf = 0;
  for (let ax = 0; ax < 2; ax++) {
    let up = 0, dn = 0, flat = 0;
    for (const sg of [-1, 1]) {
      let d = 1;
      for (; d <= R; d++) {
        const X = ax ? cx : cx + sg * d, Z = ax ? cz + sg * d : cz;
        const u = X < 0 || Z < 0 || X >= nx || Z >= nz ? -1e6 : t(X, Z);
        if (u === tc) continue;
        if (u === tc + 1 && !up) up = d;
        else if (u === tc - 1 && !dn) dn = d;
        else d = -1;
        break;
      }
      if (d > R) flat++;
      if (d < 0) up = dn = -1;
    }
    if (up > 0 && dn > 0 && flat === 0) {
      sw += 1 / (up + dn - 1);
      sf += (dn - 0.5) / (up + dn - 1) / (up + dn - 1);
    } else if (up > 0 && dn === 0 && flat === 1) {
      const span = up + R;
      sw += 1 / span;
      sf += (R + 0.5) / span / span;
    } else if (dn > 0 && up === 0 && flat === 1) {
      const span = dn + R;
      sw += 1 / span;
      sf += (dn - 0.5) / span / span;
    }
  }
  return (sw > 0 ? tc + sf / sw - 0.5 : tc) * h + h;
}

export class GroundMarksRenderer {
  constructor(root) {
    this.root = root;
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.rotateX(-Math.PI / 2);
    this.marks = new THREE.InstancedMesh(
      quad,
      // (each cell's decal a soft round spot, drawn wider than its cell: they run together into a band with
      // soft edges; square cells along a diagonal track drew a stair-stepped strip)
      new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0, transparent: true, opacity: 0.8, alphaMap: softSpot(), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      MAX_MARKS,
    );
    this.marks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_MARKS * 3), 3);
    this.marks.count = 0;
    this.marks.frustumCulled = false;
    this.marks.renderOrder = 1;
    this.marks.receiveShadow = true;
    root.add(this.marks);
    // spray
    const g = new THREE.BufferGeometry();
    this.sprayPos = new Float32Array(MAX_SPRAY * 3);
    this.sprayCol = new Float32Array(MAX_SPRAY * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.sprayPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.sprayCol, 3).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    // (round, soft-edged clods and grains, held to ~22 px near the camera: they drew as hard square pixels)
    this.spray = new THREE.Points(g, softPoints(new THREE.PointsMaterial({ size: 0.08, vertexColors: true, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false }), { maxPx: 22, minPx: 1.5, soft: 1.6, key: 'spray' }));
    this.spray.frustumCulled = false;
    root.add(this.spray);
    // dust (sim/groundContact.js emitDust)
    const dg = new THREE.BufferGeometry();
    this.dustPos = new Float32Array(MAX_DUST * 3);
    this.dustCol = new Float32Array(MAX_DUST * 3);
    this.dustSize = new Float32Array(MAX_DUST);
    this.dustAlpha = new Float32Array(MAX_DUST);
    dg.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3).setUsage(THREE.DynamicDrawUsage));
    dg.setAttribute('aColor', new THREE.BufferAttribute(this.dustCol, 3).setUsage(THREE.DynamicDrawUsage));
    dg.setAttribute('aSize', new THREE.BufferAttribute(this.dustSize, 1).setUsage(THREE.DynamicDrawUsage));
    dg.setAttribute('aAlpha', new THREE.BufferAttribute(this.dustAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    dg.setDrawRange(0, 0);
    this.dust = new THREE.Points(dg, new THREE.ShaderMaterial({ vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, uniforms: { uLight: { value: 1 } }, transparent: true, depthWrite: false }));
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 4;
    root.add(this.dust);
    // the wake
    const wq = new THREE.PlaneGeometry(1, 1);
    wq.rotateX(-Math.PI / 2);
    this.wakeAlpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_WAKE), 1).setUsage(THREE.DynamicDrawUsage);
    wq.setAttribute('aAlpha', this.wakeAlpha);
    this.wake = new THREE.InstancedMesh(wq, new THREE.ShaderMaterial({ vertexShader: WAKE_VERT, fragmentShader: WAKE_FRAG, transparent: true, depthWrite: false }), MAX_WAKE);
    this.wake.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wake.count = 0;
    this.wake.frustumCulled = false;
    this.wake.renderOrder = 3;
    root.add(this.wake);
    // trails trodden in the grass (sim/trails.js): the blades laid over the way walked, paler
    const tq = new THREE.PlaneGeometry(1, 1);
    tq.rotateX(-Math.PI / 2);
    this.trail = new THREE.InstancedMesh(tq, new THREE.MeshStandardMaterial({ map: trailTexture(), color: 0xffffff, roughness: 0.9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), MAX_TRAIL);
    this.trail.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TRAIL * 3), 3);
    this.trail.count = 0;
    this.trail.frustumCulled = false;
    this.trail.receiveShadow = true;
    this.trail.renderOrder = 1;
    root.add(this.trail);
    this.trailVersion = -1;
    this.trailBuilt = -Infinity;
    // footprints in the mud (sim/mud.js w.footprints)
    const pq = new THREE.PlaneGeometry(0.13, 0.3);
    pq.rotateX(-Math.PI / 2);
    this.prints = new THREE.InstancedMesh(pq, new THREE.MeshStandardMaterial({ map: printTexture(), color: 0xffffff, roughness: 0.3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MAX_PRINTS);
    this.prints.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PRINTS * 3), 3);
    this.prints.count = 0;
    this.prints.frustumCulled = false;
    this.prints.receiveShadow = true;
    this.prints.renderOrder = 2;
    root.add(this.prints);
    this.printsV = -1;
    this.m = new THREE.Matrix4();
    this.version = -1;
    this.lastBuild = -Infinity;
    this.world = null;
  }

  setWorld(world) {
    this.world = world;
    this.version = -1;
    this.trailVersion = -1;
    this.trail.count = 0;
    this.printsV = -1;
    this.prints.count = 0;
    this.marks.count = 0;
    this.wake.count = 0;
    this.spray.geometry.setDrawRange(0, 0);
  }

  /**
   * The drawn ground under (x, z) near height y0 (its step's top): [y, dy/dx, dy/dz], bilinear over
   * the columns' ramps (rampAt); its step's top where the ground there is not ramped ground.
   */
  groundAt(w, x, z, y0) {
    const { nx, nz, h, colTop } = w;
    if (!colTop || !h) return [y0, 0, 0];
    if (this._rampGeom !== w.geomVersion || this._rampW !== w) (this._ramp = new Map()), (this._rampGeom = w.geomVersion), (this._rampW = w);
    const ref = Math.round(y0 / h) - 1;
    const t = (X, Z) => {
      const v = colTop[X + nx * Z];
      return v < 0 || Math.abs(v - ref) > 2 ? -1e6 : v;
    };
    const col = (X, Z) => {
      X = Math.max(0, Math.min(nx - 1, X));
      Z = Math.max(0, Math.min(nz - 1, Z));
      const k = X + nx * Z;
      let v = this._ramp.get(k);
      if (v === undefined) this._ramp.set(k, (v = rampAt(t, nx, nz, h, X, Z)));
      return v;
    };
    const px = x / h - 0.5, pz = z / h - 0.5;
    const x0 = Math.floor(px), z0 = Math.floor(pz);
    const fx = px - x0, fz = pz - z0;
    const q = [col(x0, z0), col(x0 + 1, z0), col(x0, z0 + 1), col(x0 + 1, z0 + 1)];
    // (not all ramped ground round it, or a step more than half a voxel off its own: its own top)
    if (q.some((v) => v < 0 || Math.abs(v - y0) > h * 0.75)) return [y0, 0, 0];
    const y = (q[0] * (1 - fx) + q[1] * fx) * (1 - fz) + (q[2] * (1 - fx) + q[3] * fx) * fz;
    const gx = ((q[1] - q[0]) * (1 - fz) + (q[3] - q[2]) * fz) / h;
    const gz = ((q[2] - q[0]) * (1 - fx) + (q[3] - q[1]) * fx) / h;
    return [y, gx, gz];
  }

  /** The marks' decals again (when they have changed, at most ~4 times a second). */
  buildMarks(M, w) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (M.version === this.version || now - this.lastBuild < 250) return;
    this.version = M.version;
    this.lastBuild = now;
    const S = w.snow;
    const col = this.marks.instanceColor.array;
    const cell = M.cell;
    let n = 0;
    for (const r of M.cells.values()) {
      if (n >= MAX_MARKS) break;
      if (r.d < 0.004 && r.berm < 0.006) continue;
      const x = (r.cx + 0.5) * cell, z = (r.cz + 0.5) * cell;
      if (S && S.depthAt(x, z) > 0.02) continue; // (the snow draws its own tracks)
      const base = RUT_COLOR[r.kind] ?? [0.3, 0.25, 0.18];
      let c;
      if (r.water > 0.004) c = [0.3, 0.34, 0.36];
      else if (r.d >= 0.004) {
        const k = Math.min(1, r.d / 0.15);
        c = base.map((v) => v * (0.85 - 0.35 * k));
      } else c = base.map((v) => Math.min(1, v * 1.25 + 0.03)); // (the berm: drier, lighter)
      // (on the drawn ground: its voxel steps laid onto ramps, the mark tilted with it; on its step's
      // top it was a stair-stepped strip, sunk into the ramp in places, floating in others)
      const g = r.g && r.gv === w.geomVersion ? r.g : ((r.gv = w.geomVersion), (r.g = this.groundAt(w, x, z, r.y0)));
      const lift = 0.004 + (r.d < 0.004 ? 0.002 : 0);
      const s = cell * 1.9;
      this.m.set(s, 0, 0, x, g[1] * s, 1, g[2] * s, g[0] + lift, 0, 0, s, z, 0, 0, 0, 1);
      this.marks.setMatrixAt(n, this.m);
      col[n * 3] = c[0];
      col[n * 3 + 1] = c[1];
      col[n * 3 + 2] = c[2];
      n++;
    }
    this.marks.count = n;
    this.marks.instanceMatrix.needsUpdate = true;
    this.marks.instanceColor.needsUpdate = true;
  }

  /** The trodden grass (sim/trails.js): a decal per pressed cell on the turf, turned the way walked. */
  buildTrails(w) {
    const T = w?.trails;
    if (!T?.active.size) {
      this.trail.count = 0;
      return;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (T.version === this.trailVersion || now - this.trailBuilt < 250) return;
    this.trailVersion = T.version;
    this.trailBuilt = now;
    const h = w.h, col = this.trail.instanceColor.array;
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
    let n = 0;
    for (const j of T.active) {
      if (n >= MAX_TRAIL) break;
      const pr = T.press[j];
      if (pr < 0.04) continue;
      const ix = j % w.nx, iz = (j - ix) / w.nx;
      // (on the turf: the top voxel that is drawn, the blades over it are not)
      let y = -1;
      for (let k = w.ny - 1; k >= 0; k--) {
        const i = ix + w.nx * (k + w.ny * iz);
        if (w.mat[i] && !(w.flags[i] & F_HIDDEN)) {
          y = (k + 1) * h;
          break;
        }
      }
      if (y < 0) continue;
      q.setFromAxisAngle(up, T.dir[j]);
      p.set((ix + 0.5) * h, y + 0.006, (iz + 0.5) * h);
      s.set(h * 1.25, 1, h * 1.25);
      this.m.compose(p, q, s);
      this.trail.setMatrixAt(n, this.m);
      // (the deeper trodden, the paler and the more of it shows)
      const a = Math.min(1, 0.35 + 0.75 * pr);
      col[n * 3] = 0.55 + 0.45 * a;
      col[n * 3 + 1] = 0.6 + 0.4 * a;
      col[n * 3 + 2] = 0.45 + 0.3 * a;
      n++;
    }
    this.trail.count = n;
    this.trail.material.opacity = 0.85;
    this.trail.instanceMatrix.needsUpdate = true;
    this.trail.instanceColor.needsUpdate = true;
  }

  /** The footprints in the mud: each on the ground's top, turned the way he walked, fading as it dries. */
  buildPrints(w) {
    const F = w?.footprints;
    if (!F?.length) {
      this.prints.count = 0;
      return;
    }
    const v = (w.footprintsV ?? 0) + Math.floor((w.time ?? 0) / 30);
    if (v === this.printsV) return;
    this.printsV = v;
    const h = w.h, col = this.prints.instanceColor.array;
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    let n = 0;
    for (const f of F) {
      if (n >= MAX_PRINTS) break;
      const ix = Math.floor(f.p[0] / h), iz = Math.floor(f.p[2] / h);
      if (ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz) continue;
      let y = -1;
      for (let k = w.ny - 1; k >= 0; k--) {
        const i = ix + w.nx * (k + w.ny * iz);
        if (w.mat[i] && !(w.flags[i] & F_HIDDEN)) {
          y = (k + 1) * h;
          break;
        }
      }
      if (y < 0) continue;
      q.setFromAxisAngle(up, f.yaw);
      p.set(f.p[0], y + 0.008, f.p[2]);
      this.m.compose(p, q, s.set(f.crawl ? 2 : 1, 1, f.crawl ? 1.4 : 1));
      this.prints.setMatrixAt(n, this.m);
      // (older, drier: fainter)
      const fade = Math.max(0.15, 1 - ((w.time ?? 0) - f.t) / 1800) * (0.5 + 0.5 * Math.min(1, f.depth));
      const c = 1 + 1.6 * (1 - fade); // (the dark print lightens towards the dried ground)
      col[n * 3] = c;
      col[n * 3 + 1] = c;
      col[n * 3 + 2] = c;
      n++;
    }
    this.prints.count = n;
    this.prints.material.opacity = 0.9;
    this.prints.instanceMatrix.needsUpdate = true;
    this.prints.instanceColor.needsUpdate = true;
  }

  update() {
    const w = this.world;
    // (the dust and the spray are unlit points: drawn as bright as the scene's light, render/view.js light)
    const L = Math.max(0.03, Math.min(1, this.light ?? 1));
    this.dust.material.uniforms.uLight.value = L;
    this.spray.material.color.setScalar(L);
    this.buildTrails(w);
    this.buildPrints(w);
    const M = w?.groundMarks;
    if (!M) {
      this.marks.count = 0;
      this.wake.count = 0;
      this.spray.geometry.setDrawRange(0, 0);
      return;
    }
    this.buildMarks(M, w);
    // spray
    const sp = M.spray;
    const n = Math.min(MAX_SPRAY, sp.length);
    for (let k = 0; k < n; k++) {
      const s = sp[k];
      this.sprayPos[k * 3] = s.p[0];
      this.sprayPos[k * 3 + 1] = s.p[1];
      this.sprayPos[k * 3 + 2] = s.p[2];
      this.sprayCol[k * 3] = s.color[0];
      this.sprayCol[k * 3 + 1] = s.color[1];
      this.sprayCol[k * 3 + 2] = s.color[2];
    }
    const g = this.spray.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.setDrawRange(0, n);
    // dust: thinning as it ages
    const du = M.dust ?? [];
    const nd = Math.min(MAX_DUST, du.length);
    for (let k = 0; k < nd; k++) {
      const d = du[k];
      this.dustPos.set(d.p, k * 3);
      // (its middle up off the ground by most of its size: half sunk, a cloud was cut flat along the ground)
      this.dustPos[k * 3 + 1] += d.r * 0.8;
      this.dustCol.set(d.color, k * 3);
      this.dustSize[k] = d.r * 2;
      const t = d.age / d.life;
      this.dustAlpha[k] = d.alpha * Math.min(1, t * 6) * (1 - t) * (1 - t);
    }
    const dg = this.dust.geometry;
    for (const a of ['position', 'aColor', 'aSize', 'aAlpha']) dg.attributes[a].needsUpdate = true;
    dg.setDrawRange(0, nd);
    // the wake
    const wk = M.wake;
    const m = Math.min(MAX_WAKE, wk.length);
    for (let k = 0; k < m; k++) {
      const p = wk[k];
      const d = 2 * p.r;
      this.m.makeScale(d, 1, d);
      this.m.setPosition(p.x, p.y, p.z);
      this.wake.setMatrixAt(k, this.m);
      this.wakeAlpha.array[k] = p.k * Math.max(0, 1 - p.age / p.life) * 0.8;
    }
    this.wake.count = m;
    this.wake.instanceMatrix.needsUpdate = true;
    this.wakeAlpha.needsUpdate = true;
  }
}
