import * as THREE from 'three';
import { MATERIALS } from '../sim/materials.js';
import { particlesFor } from './particles.js';
import { cullDynamic } from './culling.js';

/**
 * What a bullet throws out of what it strikes (PLAN3 phase BN; sim/ballistics.js impactFx: the
 * counts on each 'bulletImpact' event): sparks off steel (short-lived hot streaks under gravity,
 * yellow-white cooling to orange as they fly), a bright spot where it struck metal; dust, chips
 * and a few small sparks off concrete and stone; splinters off wood; a spurt of dirt off earth
 * and sand; a column of water; glass glittering down.
 *
 * Batched: one pool of particles, drawn in two draw calls (the hot ones added, the rest blended),
 * each particle a quad its vertex shader stretches along its motion (a streak) or turns to the
 * eye (a puff, a chip). The CPU steps the particles (gravity, drag, age) and writes their two
 * ends; nothing else per particle.
 *
 *   const fx = new ImpactFx(parent);   fx.event(e)  (a 'bulletImpact' event)   fx.update(dt)
 *   fx.live, fx.count('spark'): for the tests and the stats
 */
const CAP = 3000; // particles at once (each mesh)
const G = 9.81;
// shapes: 0 a streak (along its motion), 1 a soft round puff, 2 a hard chip (turned square)
const STREAK = 0, PUFF = 1, CHIP = 2;

const VERT = /* glsl */ `
attribute vec2 aCorner;
attribute vec3 aP;
attribute vec3 aT;
attribute vec4 aCol;
attribute vec2 aSz; // size, shape
varying vec4 vCol;
varying vec2 vUv;
varying float vShape;
varying float vDim;
uniform float uHot;
void main() {
  vec4 hv = modelViewMatrix * vec4(aP, 1.0);
  vec4 tv = modelViewMatrix * vec4(aT, 1.0);
  vec2 ax = hv.xy - tv.xy;
  float L = length(ax);
  float sh = aSz.y;
  vec2 dir = L > 1e-5 ? ax / L : vec2(1.0, 0.0);
  if (sh > 1.5) { float a = aCol.a * 37.0; dir = vec2(cos(a), sin(a)); }
  vec2 side = vec2(-dir.y, dir.x);
  vec4 c = mix(tv, hv, aCorner.x * 0.5 + 0.5);
  // (a hot streak never thinner than ~1.5 px: a spark a centimetre across, metres off, was under a
  // pixel and never seen; its brightness spread over the wider line, the same light)
  float wpx = 3.4 * max(0.1, -hv.z) / (projectionMatrix[1][1] * 700.0);
  float w = uHot > 0.5 && sh < 0.5 ? max(aSz.x, wpx) : aSz.x;
  vDim = w > aSz.x ? aSz.x / w : 1.0;
  c.xy += dir * aCorner.x * w + side * aCorner.y * w * (sh < 0.5 ? 0.6 : 1.0);
  gl_Position = projectionMatrix * c;
  vCol = aCol;
  vUv = aCorner;
  vShape = sh;
}`;
const FRAG = /* glsl */ `
uniform float uLight;
uniform float uHot;
varying vec4 vCol;
varying vec2 vUv;
varying float vShape;
varying float vDim;
void main() {
  float a;
  if (vShape < 0.5) a = 1.0 - smoothstep(0.35, 1.0, abs(vUv.y));
  else if (vShape < 1.5) { float r2 = dot(vUv, vUv); if (r2 > 1.0) discard; a = pow(1.0 - r2, 1.5); }
  else a = 1.0;
  float alpha = fract(vCol.a) > 0.0 ? fract(vCol.a) : 1.0;
  vec3 col = vCol.rgb * mix(uLight, 1.0, uHot) * mix(1.0, max(vDim, 0.35), uHot);
  gl_FragColor = vec4(col, a * alpha);
}`;

class Batch {
  constructor(parent, additive) {
    const g = new THREE.BufferGeometry();
    const corner = new Float32Array(CAP * 8);
    const idx = new Uint32Array(CAP * 6);
    for (let k = 0; k < CAP; k++) {
      corner.set([-1, -1, 1, -1, 1, 1, -1, 1], k * 8);
      idx.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3], k * 6);
    }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
    this.P = new THREE.BufferAttribute(new Float32Array(CAP * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.T = new THREE.BufferAttribute(new Float32Array(CAP * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.C = new THREE.BufferAttribute(new Float32Array(CAP * 16), 4).setUsage(THREE.DynamicDrawUsage);
    this.S = new THREE.BufferAttribute(new Float32Array(CAP * 8), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aP', this.P);
    g.setAttribute('aT', this.T);
    g.setAttribute('aCol', this.C);
    g.setAttribute('aSz', this.S);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uLight: { value: 1 }, uHot: { value: additive ? 1 : 0 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    cullDynamic(this.mesh, { attr: 'aP', quads: true }); // (each a quad from its tail to its head: the sphere round the heads, by the longest tail and the widest: write())
    this.mesh.renderOrder = 5;
    this.geo = g;
    parent.add(this.mesh);
  }
}

/** A material's colour by name (cached). */
const colorCache = new Map();
function matColor(name) {
  let c = colorCache.get(name);
  if (!c) {
    const M = MATERIALS.find((m) => m.name === name);
    c = M?.color ? M.color.slice(0, 3) : [0.6, 0.6, 0.6];
    colorCache.set(name, c);
  }
  return c;
}

export class ImpactFx {
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.name = 'impactFx';
    parent?.add(this.root);
    this.hot = new Batch(this.root, true);
    this.cold = new Batch(this.root, false);
    // the particles: struct of arrays, the live ones packed at the front of each pool
    const pool = () => ({ n: 0, p: new Float32Array(CAP * 3), v: new Float32Array(CAP * 3), age: new Float32Array(CAP), life: new Float32Array(CAP), size: new Float32Array(CAP), grow: new Float32Array(CAP), shape: new Uint8Array(CAP), col: new Float32Array(CAP * 3), drag: new Float32Array(CAP), grav: new Float32Array(CAP), stretch: new Float32Array(CAP), kind: new Uint8Array(CAP), spin: new Float32Array(CAP) });
    this.hp = pool();
    this.cp = pool();
    this.light = 1;
    this.spawned = { spark: 0, flash: 0, dust: 0, chip: 0, splinter: 0, dirt: 0, drop: 0, shard: 0 };
    this.rand = Math.random;
  }

  get live() {
    return this.hp.n + this.cp.n;
  }

  /** How many of a kind are flying now (0 spark, 1 flash, 2 dust, 3 chip, 4 splinter, 5 dirt, 6 drop, 7 shard). */
  count(kind) {
    const k = KIND[kind];
    let n = 0;
    for (const P of [this.hp, this.cp]) for (let i = 0; i < P.n; i++) if (P.kind[i] === k) n++;
    return n;
  }

  add(P, kind, p, v, life, size, shape, col, { drag = 0, grav = 1, stretch = 0, grow = 0 } = {}) {
    if (P.n >= CAP) return;
    const i = P.n++;
    P.p.set(p, i * 3);
    P.v.set(v, i * 3);
    P.age[i] = 0;
    P.life[i] = life;
    P.size[i] = size;
    P.grow[i] = grow;
    P.shape[i] = shape;
    P.col.set(col, i * 3);
    P.drag[i] = drag;
    P.grav[i] = grav;
    P.stretch[i] = stretch;
    P.kind[i] = kind;
    P.spin[i] = this.rand();
    this.spawned[KIND_NAME[kind]]++;
  }

  /** A velocity about unit axis a, spread (rad, roughly a cone), speed s. */
  vel(a, spread, s) {
    const r = this.rand;
    const v = [a[0] + (r() - 0.5) * 2 * spread, a[1] + (r() - 0.5) * 2 * spread, a[2] + (r() - 0.5) * 2 * spread];
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [(v[0] / l) * s, (v[1] / l) * s, (v[2] / l) * s];
  }

  /** A 'bulletImpact' event (sim/wounds.js bulletHole): what flies out of the face. */
  event(e) {
    const fx = e.fx;
    if (!fx || !e.pos) return;
    const r = this.rand;
    const n = e.n ?? [0, 1, 0];
    const d = e.dir ?? [-n[0], -n[1], -n[2]];
    const dn = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
    // (the mirror of the way it came: where a strike's spray goes, mixed with the face's normal)
    const refl = [d[0] - 2 * dn * n[0], d[1] - 2 * dn * n[1], d[2] - 2 * dn * n[2]];
    const p = [e.pos[0] + n[0] * 0.01, e.pos[1] + n[1] * 0.01, e.pos[2] + n[2] * 0.01];
    const k = Math.sqrt(Math.max(0.05, (e.energy ?? 1750) / 1750));
    const mc = matColor(e.material);
    const up = [0, 1, 0];
    // sparks: hot streaks (along the ricochet's way, or sprayed off the face)
    for (let s = 0; s < (fx.sparks ?? 0); s++) {
      const ax = e.out && e.outcome === 'ricochet' ? e.out : [refl[0] * 0.5 + n[0] * 0.7, refl[1] * 0.5 + n[1] * 0.7, refl[2] * 0.5 + n[2] * 0.7];
      const v = this.vel(ax, e.outcome === 'ricochet' ? 0.35 : 0.8, (5 + r() * 20) * Math.min(1.5, k));
      this.add(this.hp, 0, p, v, 0.12 + r() * 0.4, 0.006 + r() * 0.006, STREAK, [1, 0.85, 0.5], { drag: 1.5, grav: 1, stretch: 0.03 });
    }
    // the bright spot where steel was struck
    if (fx.flash) {
      this.add(this.hp, 1, p, [0, 0, 0], 0.07, 0.05 + 0.06 * fx.flash, PUFF, [1, 0.92, 0.7], { grav: 0, grow: 1.5 });
      this.add(this.hp, 1, p, [0, 0, 0], 0.16, 0.025 + 0.02 * fx.flash, PUFF, [1, 0.6, 0.25], { grav: 0 });
    }
    // dust: a puff of the stuff, pale, growing, drifting
    const pale = [Math.min(1, 0.35 + mc[0] * 0.75), Math.min(1, 0.33 + mc[1] * 0.75), Math.min(1, 0.3 + mc[2] * 0.75)];
    // (the view's one particle system's 'dust' where there is one: lit as a matt thing, soft against the
    // wall it came off, carried by the wind; PLAN3 EB. Its own puffs off the view: the tests, a stage)
    const shared = (fx.dust ?? 0) > 0 ? particlesFor(this.root) : null;
    for (let s = 0; s < (fx.dust ?? 0); s++) {
      const v = this.vel([n[0] + refl[0] * 0.3, n[1] + refl[1] * 0.3, n[2] + refl[2] * 0.3], 0.6, 0.6 + r() * 2.2);
      if (shared) {
        shared.emit('dust', { pos: p, vel: v, size: 0.05 + r() * 0.05, grow: 5 + r() * 2, life: 0.9 + r() * 1.1, color: pale, alpha: 1.3, drag: 3.5, accel: 0.3, soft: 0.15, jitter: 0, lod: false });
        this.spawned.dust++;
      } else this.add(this.cp, 2, p, v, 0.9 + r() * 1.1, 0.03 + r() * 0.04, PUFF, pale, { drag: 3.5, grav: -0.03, grow: 0.35 + r() * 0.3 });
    }
    // chips and fragments of masonry, thrown off the face
    const dark = [mc[0] * 0.45, mc[1] * 0.45, mc[2] * 0.45];
    const mid = [mc[0] * 0.7, mc[1] * 0.7, mc[2] * 0.7];
    for (let s = 0; s < (fx.chips ?? 0); s++) {
      const v = this.vel([n[0] + refl[0] * 0.4, n[1] + refl[1] * 0.4 + 0.2, n[2] + refl[2] * 0.4], 0.7, (2 + r() * 7) * Math.min(1.4, k));
      this.add(this.cp, 3, p, v, 0.7 + r() * 0.8, 0.004 + r() * 0.008, CHIP, r() < 0.5 ? dark : mid, { drag: 0.3, grav: 1 });
    }
    // splinters of wood: long pale slivers
    const wood = [Math.min(1, mc[0] * 1.35 + 0.15), Math.min(1, mc[1] * 1.3 + 0.1), Math.min(1, mc[2] * 1.2 + 0.05)];
    for (let s = 0; s < (fx.splinters ?? 0); s++) {
      const ax = e.outcome === 'exit' ? d : [n[0] + refl[0] * 0.3, n[1] + refl[1] * 0.3 + 0.15, n[2] + refl[2] * 0.3];
      const v = this.vel(ax, 0.6, 2 + r() * 6);
      this.add(this.cp, 4, p, v, 0.6 + r() * 0.7, 0.004 + r() * 0.004, STREAK, wood, { drag: 0.6, grav: 1, stretch: 0.012 + r() * 0.01 });
    }
    // dirt: a spurt of earth up out of the ground (and its dust)
    const soil = [mc[0] * 0.8, mc[1] * 0.75, mc[2] * 0.7];
    for (let s = 0; s < (fx.dirt ?? 0); s++) {
      const v = this.vel([n[0] * 0.6 + up[0] + refl[0] * 0.3, n[1] * 0.6 + up[1] + refl[1] * 0.3, n[2] * 0.6 + up[2] + refl[2] * 0.3], 0.35, 2 + r() * 5);
      this.add(this.cp, 5, p, v, 0.6 + r() * 0.6, 0.008 + r() * 0.012, r() < 0.5 ? CHIP : PUFF, soil, { drag: 0.8, grav: 1 });
    }
    // water: a column of drops and its mist
    for (let s = 0; s < (fx.splash ?? 0); s++) {
      const v = this.vel([up[0] + (e.out ? e.out[0] * 0.5 : 0), 1, up[2] + (e.out ? e.out[2] * 0.5 : 0)], 0.18, 2.5 + r() * 5.5);
      this.add(this.cp, 6, p, v, 0.7 + r() * 0.6, 0.006 + r() * 0.01, s % 4 === 0 ? PUFF : STREAK, [0.82, 0.88, 0.92], { drag: 0.4, grav: 1, stretch: 0.02, grow: s % 4 === 0 ? 0.25 : 0 });
    }
    // glass: glittering bits falling
    for (let s = 0; s < (fx.shards ?? 0); s++) {
      const v = this.vel([d[0] * 0.6 + n[0] * 0.2, d[1] * 0.6, d[2] * 0.6 + n[2] * 0.2], 0.7, 1 + r() * 3);
      this.add(this.hp, 7, p, v, 0.6 + r() * 0.6, 0.008 + r() * 0.008, CHIP, [0.5, 0.6, 0.65], { drag: 0.3, grav: 1 });
    }
  }

  /** The particles on by dt; their quads written. */
  update(dt, light = this.light) {
    dt = Math.min(dt, 0.05);
    this.hot.mat.uniforms.uLight.value = this.cold.mat.uniforms.uLight.value = light;
    this.step(this.hp, dt);
    this.step(this.cp, dt);
    this.write(this.hp, this.hot);
    this.write(this.cp, this.cold);
  }

  step(P, dt) {
    let n = P.n;
    for (let i = 0; i < n; i++) {
      P.age[i] += dt;
      if (P.age[i] >= P.life[i]) {
        // (the last one into its place)
        n--;
        if (i !== n) move(P, n, i);
        i--;
        continue;
      }
      const j = i * 3;
      const k = Math.exp(-P.drag[i] * dt);
      P.v[j] *= k;
      P.v[j + 1] = P.v[j + 1] * k - G * P.grav[i] * dt;
      P.v[j + 2] *= k;
      P.p[j] += P.v[j] * dt;
      P.p[j + 1] += P.v[j + 1] * dt;
      P.p[j + 2] += P.v[j + 2] * dt;
    }
    P.n = n;
  }

  write(P, B) {
    const pa = B.P.array, ta = B.T.array, ca = B.C.array, sa = B.S.array;
    let reach = 0;
    for (let i = 0; i < P.n; i++) {
      const j = i * 3;
      const u = P.age[i] / P.life[i];
      const st = P.stretch[i];
      const x = P.p[j], y = P.p[j + 1], z = P.p[j + 2];
      const tx = x - P.v[j] * st, ty = y - P.v[j + 1] * st, tz = z - P.v[j + 2] * st;
      let r = P.col[j], g = P.col[j + 1], b = P.col[j + 2];
      let a;
      const kind = P.kind[i];
      if (kind === 0) {
        // a spark: white-yellow cooling to a dull orange, dimming
        const c = 1 - u;
        r = 1;
        g = 0.35 + 0.6 * c;
        b = 0.08 + 0.5 * c * c;
        const s = 2.2 * c * c + 0.15;
        r *= s;
        g *= s;
        b *= s;
        a = 0.999;
      } else if (kind === 1) {
        const s = (1 - u) * (1 - u) * 2.5;
        r *= s;
        g *= s;
        b *= s;
        a = 0.999;
      } else if (kind === 7) {
        // glass: glinting now and then
        const gl = 0.6 + 0.8 * Math.max(0, Math.sin(P.age[i] * 40 + P.spin[i] * 20));
        r *= gl;
        g *= gl;
        b *= gl;
        a = 0.999;
      } else if (P.shape[i] === PUFF) a = Math.max(0.001, 0.55 * (1 - u) * (1 - u));
      else a = Math.max(0.001, Math.min(0.999, 3 * (1 - u)));
      // (a chip's turn rides in the alpha's whole part: the shader turns it; the fraction is the alpha)
      const alpha = P.shape[i] === CHIP ? Math.floor(P.spin[i] * 100 + P.age[i] * 12) + Math.min(0.999, a) : Math.min(0.999, a);
      const size = P.size[i] * (1 + P.grow[i] * P.age[i] * 6);
      const rr = Math.hypot(x - tx, y - ty, z - tz) + size * 1.5;
      if (rr > reach) reach = rr;
      for (let c = 0; c < 4; c++) {
        const q = (i * 4 + c) * 3;
        pa[q] = x;
        pa[q + 1] = y;
        pa[q + 2] = z;
        ta[q] = tx;
        ta[q + 1] = ty;
        ta[q + 2] = tz;
        const qc = (i * 4 + c) * 4;
        ca[qc] = r;
        ca[qc + 1] = g;
        ca[qc + 2] = b;
        ca[qc + 3] = alpha;
        const qs = (i * 4 + c) * 2;
        sa[qs] = size;
        sa[qs + 1] = P.shape[i];
      }
    }
    for (const A of [B.P, B.T, B.C, B.S]) {
      A.needsUpdate = true;
      A.clearUpdateRanges?.();
      A.addUpdateRange?.(0, P.n * 4 * A.itemSize);
    }
    B.geo.setDrawRange(0, P.n * 6);
    // (the bounds' pad: the longest streak and the widest quad; a hot streak is kept ~1.5 px wide: 0.3 m does for that)
    if (B.mesh.userData.cullDyn) B.mesh.userData.cullDyn.pad = Math.ceil(reach * 4) / 4 + 0.3;
    B.mesh.visible = P.n > 0;
  }

  dispose() {
    for (const B of [this.hot, this.cold]) {
      B.geo.dispose();
      B.mat.dispose();
    }
    this.root.removeFromParent();
  }
}

const KIND = { spark: 0, flash: 1, dust: 2, chip: 3, splinter: 4, dirt: 5, drop: 6, shard: 7 };
const KIND_NAME = Object.keys(KIND);

function move(P, from, to) {
  P.p.copyWithin(to * 3, from * 3, from * 3 + 3);
  P.v.copyWithin(to * 3, from * 3, from * 3 + 3);
  P.col.copyWithin(to * 3, from * 3, from * 3 + 3);
  P.age[to] = P.age[from];
  P.life[to] = P.life[from];
  P.size[to] = P.size[from];
  P.grow[to] = P.grow[from];
  P.shape[to] = P.shape[from];
  P.drag[to] = P.drag[from];
  P.grav[to] = P.grav[from];
  P.stretch[to] = P.stretch[from];
  P.kind[to] = P.kind[from];
  P.spin[to] = P.spin[from];
}
