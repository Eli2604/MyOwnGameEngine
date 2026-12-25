import * as THREE from 'three';
import { shakeView } from '../sim/shake.js';
import { WATER_UNIFORMS } from './waterSurface.js';

/**
 * What the shake field (sim/shake.js) looks like (PLAN3 CY):
 *
 *  - the grass and the trees: up to four of the strongest sources near the eye into SHAKE_U, read
 *    by the grass, the fur of blades and the trees' shaders (SHAKE_GLSL: shkLean, the push of a
 *    rotor's wash, a jet's wake, a blast's front, out from its middle and springing back; shkTrem,
 *    the ground's tremble, the leaves shivering, the grass blades quivering);
 *  - the water: the same sources' ripples on puddles, ponds and the sea (uWShake, render/waterOptics.js
 *    wShakeRipples), and the air blowing hard over it (sim/airOverWater.js: a wash, a gust; uWAir, uWAirD:
 *    wAirRipples, its ripples and cat's paws; its spray as a wash's);
 *  - once each, from w.shake.fx: the spray a rotor's wash blows off the water in a ring and a low
 *    jet's trail of it, the run-up of a blast's waves on the shore (drops and mist into the splash
 *    pool of render/cetaceans.js), an underwater blast's dome (the surface lifted, white, before it
 *    breaks) and its plume (a column of water thrown up after it).
 */
export const SHAKE_U = {
  uShk: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, // x, z, lean (0..1.2), reach (m)
  uShkT: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, // tremble (m), Hz, reach (m), 0
  uShkTime: { value: 0 },
};

export const SHAKE_GLSL = /* glsl */ `
uniform vec4 uShk[4];
uniform vec4 uShkT[4];
uniform float uShkTime;
// the push at xz (m/s-like, 0..~1.2): out from each source, gusting
vec2 shkLean(vec2 xz) {
  vec2 o = vec2(0.0);
  for (int k = 0; k < 4; k++) {
    vec4 S = uShk[k];
    if (S.w <= 0.0 || S.z == 0.0) continue;
    vec2 d = xz - S.xy;
    float l = length(d) + 1e-3;
    float f = 1.0 - smoothstep(0.3 * S.w, S.w, l);
    o += d / l * S.z * f * (1.0 + 0.3 * sin(uShkTime * 7.0 - l * 0.8));
  }
  return o;
}
// the tremble at xz (m of shiver)
float shkTrem(vec2 xz) {
  float t = 0.0;
  for (int k = 0; k < 4; k++) {
    vec4 T = uShkT[k];
    if (T.x <= 0.0) continue;
    float l = length(xz - uShk[k].xy);
    t += T.x * exp(-l / max(T.z, 1.0)) * (0.6 + 0.4 * sin(uShkTime * 6.2832 * T.y * 0.25 + l));
  }
  return t;
}
`;

const TAU = Math.PI * 2;

/** A rotor's wash on the water (f.R the ring's radius, f.U the outflow, f.S its strength): drops and mist blown out in a ring. A jet's trail (f.trail) or a surge on the shore (f.surge): a burst thrown up. */
export function spawnWash(pool, f, rnd = Math.random) {
  const [x, y, z] = f.p;
  if (f.trail || f.surge) {
    const n = Math.min(90, Math.round(10 + 40 * f.S));
    for (let k = 0; k < n; k++) {
      const a = rnd() * TAU, r = f.R * rnd();
      const up = f.surge ? 1 + f.U * (0.3 + 0.7 * rnd()) : f.U * (0.4 + 0.8 * rnd());
      const out = f.surge ? 0.6 : f.U * 0.3;
      const dx = f.dir ? f.dir[0] : Math.cos(a), dz = f.dir ? f.dir[1] : Math.sin(a);
      pool.add(x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r, dx * out * rnd() + Math.cos(a) * 0.5, up, dz * out * rnd() + Math.sin(a) * 0.5, 2.5, 0.04 * (0.5 + rnd()), 0, 0.3, 0, y - 0.05);
      if (rnd() < 0.5) pool.add(x + Math.cos(a) * r, y + 0.3, z + Math.sin(a) * r, dx * out * 0.5, up * 0.4, dz * out * 0.5, 2 + rnd() * 2, 0.4 + rnd() * 0.5, 1, 1.4, 0.8);
    }
    return;
  }
  const n = Math.min(80, Math.round(8 + 40 * f.S));
  for (let k = 0; k < n; k++) {
    const a = rnd() * TAU;
    const r = f.R * (0.75 + 0.5 * rnd());
    const vr = f.U * (0.4 + 0.6 * rnd());
    const vy = 0.5 + f.U * 0.15 * rnd();
    // (drops torn off the surface, flung out; and the mist they make, blown further)
    pool.add(x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r, Math.cos(a) * vr, vy, Math.sin(a) * vr, 1.6, 0.03 * (0.5 + rnd()), 0, 0.5, 0, y - 0.05);
    if (rnd() < 0.6) pool.add(x + Math.cos(a) * r, y + 0.2 + rnd() * 0.6, z + Math.sin(a) * r, Math.cos(a) * vr * 1.2, vy * 0.6, Math.sin(a) * vr * 1.2, 1.5 + rnd() * 1.5, 0.35 + rnd() * 0.6, 1, 0.9, 0.9);
  }
}

/** An underwater blast's plume: a column f.H high of radius f.R: drops thrown up (falling back), mist off its top and round its foot (the base surge). */
export function spawnPlume(pool, f, rnd = Math.random) {
  const [x, y, z] = f.p;
  const v0 = Math.sqrt(2 * 9.81 * f.H);
  const n = Math.min(1400, Math.round(200 + 60 * f.H));
  for (let k = 0; k < n; k++) {
    const a = rnd() * TAU, r = f.R * Math.sqrt(rnd());
    const up = v0 * (0.45 + 0.6 * Math.sqrt(rnd()));
    const out = (r / Math.max(0.1, f.R)) * (0.6 + 0.12 * v0) * (0.5 + rnd());
    pool.add(x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r, Math.cos(a) * out, up, Math.sin(a) * out, 2 * up / 9.81 + 1, (0.06 + 0.03 * f.R) * (0.5 + rnd()), 0, 0.12, 0, y - 0.05);
  }
  // (the puffs off its top fewer and smaller than they were: 320 of up to 10 m piled into one white
  // cloud over the column; the column's drops and the base surge read now)
  const nm = Math.min(160, Math.round(20 + 5 * f.H));
  for (let k = 0; k < nm; k++) {
    const a = rnd() * TAU;
    const top = rnd() < 0.45;
    const r = top ? f.R * rnd() : f.R * (1 + 2 * rnd());
    pool.add(x + Math.cos(a) * r, y + (top ? f.H * (0.3 + 0.6 * rnd()) : 0.4), z + Math.sin(a) * r, Math.cos(a) * (top ? 1 : 3 + 0.2 * f.H), top ? v0 * 0.25 : 0.6, Math.sin(a) * (top ? 1 : 3 + 0.2 * f.H), 4 + 3 * rnd(), (top ? 0.5 + 0.06 * f.H : 0.6 + 0.05 * f.H) * (0.6 + rnd()), 1, top ? 0.8 : 0.6, top ? 0.6 : 0.3);
  }
}

/**
 * The dome's spray (a texture over the hemisphere: u round it, v up it): streaks running up its
 * sides, broken, whiter toward the top, the foot darker (the sea showing through the thinning spray).
 */
export function domeStreaks(W = 128, H = 32, rnd = Math.random) {
  const data = new Uint8Array(W * H * 4);
  const col = Array.from({ length: W }, () => 0.75 + 0.25 * rnd());
  for (let i = 0; i < W; i++) col[i] = (col[i] + col[(i + 1) % W] + col[(i + W - 1) % W]) / 3;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const v = j / (H - 1);
      const s = col[i] * (0.62 + 0.38 * Math.sqrt(v)) * (0.92 + 0.08 * rnd());
      const k = (i + W * j) * 4;
      data[k] = Math.round(255 * Math.min(1, s * 0.93));
      data[k + 1] = Math.round(255 * Math.min(1, s * 0.97));
      data[k + 2] = Math.round(255 * Math.min(1, s));
      data[k + 3] = 255;
    }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The dome: the surface over the blast lifted, white with spray, for a fraction of a second. */
export function domeShape(f, now) {
  const a = (now - f.t) / f.life;
  if (a < 0 || a > 1.6) return null;
  // up fast, held, then torn by the plume coming through and sinking back
  const h = f.H * (a < 0.6 ? Math.sin((a / 0.6) * Math.PI * 0.5) : Math.max(0, 1 - (a - 0.6) / 1.0));
  const r = f.R * (0.6 + 0.4 * Math.min(1, a / 0.4)) * (1 + 0.15 * Math.max(0, a - 0.6));
  return { h, r, alpha: a < 1 ? 0.95 : Math.max(0, 1 - (a - 1) / 0.6) * 0.95 };
}

export class ShakeFxRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'shake-fx';
    parent.add(this.group);
    this.view = { push: [], trem: [], ripple: [] };
    this.seen = 0;
    this.pending = [];
    this.domeGeo = new THREE.SphereGeometry(1, 40, 12, 0, TAU, 0, Math.PI / 2);
    // (the shattered surface: spray streaking up its sides, greyer and thinner down at its foot where
    // the sea's colour shows through; a smooth white cap of 0.91 albedo bloomed into a glowing blob)
    this.domeMat = new THREE.MeshStandardMaterial({ color: 0xc9d3d6, map: domeStreaks(), roughness: 0.85, transparent: true, opacity: 0.95, depthWrite: false });
    this.domes = [];
    this.stats = { sources: 0, ms: 0 };
  }

  setWorld(world) {
    this.world = world;
    this.seen = world?.shake?.seq ?? 0;
    this.pending.length = 0;
    for (const d of this.domes) d.mesh.visible = false;
  }

  /** One frame: the uniforms from the field, the new spray, plumes and domes (pool: render/cetaceans.js's). */
  update(world, eye, pool) {
    const t0 = performance.now();
    const U = SHAKE_U, W = WATER_UNIFORMS.uWShake?.value;
    const now = world?.time ?? 0;
    U.uShkTime.value = now % 600; // (the shaders' sines precise: a small number)
    const v = world?.shake ? shakeView(world, eye, 4, this.view) : null;
    const n = v ? v.push.length : 0;
    for (let k = 0; k < 4; k++) {
      if (k < n) {
        const P = v.push[k], T = v.trem[k], R = v.ripple[k];
        U.uShk.value[k].set(P[0], P[1], P[2], P[3]);
        U.uShkT.value[k].set(T[0], T[1], T[2], 0);
        W?.[k].set(R[0], R[1], R[2], R[3]);
      } else {
        U.uShk.value[k].set(0, 0, 0, 0);
        U.uShkT.value[k].set(0, 0, 0, 0);
        W?.[k].set(0, 0, 0, 0);
      }
    }
    this.stats.sources = n;
    this.setAir(world);
    const S = world?.shake;
    if (S && pool) {
      for (const f of S.fx) {
        if (f.id <= this.seen) continue;
        this.seen = f.id;
        if (eye && Math.hypot(f.p[0] - eye[0], f.p[2] - eye[2]) > 800) continue;
        if (f.kind === 'wash') spawnWash(pool, f);
        else if (f.kind === 'plume') this.pending.push(f);
        else if (f.kind === 'dome') this.addDome(f);
      }
      for (let i = this.pending.length - 1; i >= 0; i--) {
        const f = this.pending[i];
        if (now >= f.t + (f.delay ?? 0)) {
          spawnPlume(pool, f);
          this.pending.splice(i, 1);
        }
      }
    }
    for (const d of this.domes) {
      if (!d.f) continue;
      const s = domeShape(d.f, now);
      if (!s) {
        d.f = null;
        d.mesh.visible = false;
        continue;
      }
      d.mesh.visible = true;
      d.mesh.position.set(d.f.p[0], d.f.p[1] - 0.02, d.f.p[2]);
      d.mesh.scale.set(s.r, Math.max(0.01, s.h), s.r);
      d.mesh.material.opacity = s.alpha;
    }
    this.stats.ms = performance.now() - t0;
  }

  /** The air blowing hard over the water (sim/airOverWater.js w.airWater, FEAT-364) into uWAir, uWAirD. */
  setAir(world) {
    const A = WATER_UNIFORMS.uWAir?.value, D = WATER_UNIFORMS.uWAirD?.value;
    if (!A) return;
    const P = world?.airWater?.patches ?? [];
    for (let k = 0; k < 4; k++) {
      const q = P[k];
      if (q) {
        A[k].set(q.x, q.z, q.R, q.amp);
        D[k].set(q.dx, q.dz, q.U, q.radial ? 1 : 0);
      } else {
        A[k].set(0, 0, 0, 0);
        D[k].set(0, 0, 0, 0);
      }
    }
    this.stats.air = P.length;
  }

  addDome(f) {
    let d = this.domes.find((x) => !x.f);
    if (!d) {
      if (this.domes.length >= 4) d = this.domes[0];
      else {
        const mesh = new THREE.Mesh(this.domeGeo, this.domeMat.clone());
        mesh.renderOrder = 3;
        this.group.add(mesh);
        d = { mesh, f: null };
        this.domes.push(d);
      }
    }
    d.f = f;
  }

  dispose() {
    this.parent.remove(this.group);
    this.domeGeo.dispose();
    for (const d of this.domes) d.mesh.material.dispose();
    this.domeMat.map?.dispose();
    this.domeMat.dispose();
  }
}
