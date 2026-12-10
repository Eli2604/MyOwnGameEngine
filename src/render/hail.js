import * as THREE from 'three';
import { MATERIALS } from '../sim/materials.js';
import { hailstone } from '../sim/ballistics.js';
import { patchShader } from './shaderPatch.js';
import { weatherWind } from '../sim/wind.js';
import { cullDynamic } from './culling.js';

/**
 * Hail falling round the eye (PLAN3 phases BQ, DM; sim/hail.js): white ice balls, their sizes
 * spread under the weather's (a storm's stones are mostly smaller than its biggest: D = hailSize ×
 * hailShare), each falling at its own terminal velocity (sim/ballistics.js hailstone: a 10 mm
 * pellet 14 m/s, a 50 mm golf ball 30 m/s), drifting with the wind, striking whatever is at the
 * top of its column (a roof, a car, a crown, the ground): off a hard face (concrete, tiles, a car's
 * steel and glass) a ball bounces back up with half its speed and skitters on; off turf and soil
 * it hardly bounces; in the leaves it is stopped. Then it lies: white balls on the ground, the
 * roofs and the cars, gathering while it hails, each melting by the air's warmth (its radius down
 * at HAIL_MELT a second per °C: a golf ball on a summer yard gone in about two minutes, a pellet
 * in seconds), what is left taken into the white layer the snow field draws (render/snow.js).
 * Milky white with a darker clear rim: hail is layered ice with air in it. One draw call
 * (instanced), at most `max` (the tier's `hail`, render/quality.js); what the stones did there (a
 * pane broken, a tile cracked, ice bursting) is the impact effects' (render/impactFx.js,
 * 'hailImpact' events).
 */
const R = 14; // m round the eye
const TOP = 14; // m over the ground they appear at
const HARD = new Set(['steel', 'metal', 'concrete', 'stone', 'brick', 'glass', 'tiles', 'ceramic', 'deckSteel', 'aluminium', 'basalt', 'bedrock', 'hillRock', 'ashlar', 'paving', 'asphalt', 'slate', 'wood', 'planks']);
const SOFT = new Set(['leaves', 'needles', 'twigs']);
/** A stone's size as a share of the storm's biggest (u uniform 0..1): mostly smaller, a few as big. */
export const hailShare = (u) => 0.25 + 0.75 * u ** 2.5;
// (the mean of share³: the stones' mean mass as a share of the biggest's, so their count keeps the hail's mass)
const MEAN3 = (() => {
  let s = 0;
  for (let k = 0; k < 200; k++) s += hailShare((k + 0.5) / 200) ** 3;
  return s / 200;
})();
export const HAIL_MELT = 1e-5; // m of radius a second per °C of the air over freezing (lying)
const LIE_MAX = 240; // s a lying stone is kept at most (then it is the layer's)

export class HailRenderer {
  constructor(parent, max = 3000) {
    this.cap = 6000;
    this.max = Math.min(this.cap, max);
    // (a lumpy ball: big hail is never quite round)
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const P = geo.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const f = 1 + 0.07 * Math.sin(x * 5.1 + y * 3.3) * Math.cos(z * 4.7 - y * 2.1);
      P.setXYZ(i, x * f, y * f * 0.94, z * f);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xf2f6fa, roughness: 0.22, metalness: 0 });
    // (milky white ice, lit through: a clear, darker rim seen edge on)
    patchShader(mat, 'hail:51', (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{
  float hRim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0);
  outgoingLight = mix(outgoingLight, outgoingLight * 0.72 + vec3(0.05, 0.06, 0.07), hRim * 0.6);
  outgoingLight += diffuseColor.rgb * 0.18 * (1.0 - hRim);
}
#include <opaque_fragment>`,
      );
    });
    mat.customProgramCacheKey = () => 'hailstone-v2';
    this.mesh = new THREE.InstancedMesh(geo, mat, this.cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cullDynamic(this.mesh, { pad: 0.1 });
    this.mesh.count = 0;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    parent.add(this.mesh);
    this.s = []; // { p, v, r, bounces, rest, rot }
    this.acc = 0;
    this.lyingN = 0;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.sc = new THREE.Vector3();
    this.pv = new THREE.Vector3();
    this.ms = 0;
  }

  /** The tier's (render/quality.js hail): how many stones at most, falling and lying. */
  setQuality(P) {
    this.max = Math.min(this.cap, P?.hail ?? this.max);
  }

  /** The column's top surface at (x, z) and what it is (the snow's layer on it counted). */
  surface(w, x, z) {
    const h = w.h;
    const cx = Math.floor(x / h), cz = Math.floor(z / h);
    if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return [w.sea ? w.sea.level : 0, null];
    const y = w.colTop?.[cx + w.nx * cz] ?? -1;
    if (y < 0) return [0, null];
    const name = MATERIALS[w.mat[w.idx(cx, y, cz)]]?.name ?? null;
    // (in a sward the stones lie between the blades, low on the soil: as the sim's stone goes past them)
    if (name === 'grass' && y > 0) {
      const below = MATERIALS[w.mat[w.idx(cx, y - 1, cz)]]?.name;
      if (below && below !== 'grass') return [(y + 0.35) * h, 'grass'];
    }
    return [(y + 1) * h, name];
  }

  update(dt, w, weather, eye) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const H = w?.hailNow;
    const rate = H ? Math.max(H.rate, H.max ?? 0) : 0;
    dt = Math.min(dt, 0.05);
    if (!w || !eye || (!rate && !this.s.length)) {
      this.mesh.count = 0;
      this.mesh.visible = false;
      return;
    }
    const Dmax = H?.size ?? 0.01;
    const big = hailstone(Dmax);
    // how many to make: the mass flux over the disc round the eye, in stones of the storm's spread
    // of sizes (their mean mass MEAN3 of the biggest's)
    if (rate > 0) {
      const flux = rate / 3600 / (big.m * MEAN3); // stones/m²/s
      this.acc += flux * Math.PI * R * R * dt;
      const wv = weatherWind(weather, (this._wv ??= [0, 0, 0])), ws = 0.6;
      // (room kept for the falling: the oldest lying make way)
      const room = Math.floor(this.max * 0.85);
      if (this.s.length > room && this.acc >= 1) {
        const drop = Math.min(this.s.length - room, Math.ceil(this.acc));
        let k = 0;
        this.s = this.s.filter((s) => !(s.rest > 0 && k < drop && ++k));
      }
      while (this.acc >= 1 && this.s.length < this.max) {
        this.acc -= 1;
        const a = Math.random() * Math.PI * 2, d = R * Math.sqrt(Math.random());
        const x = eye[0] + Math.cos(a) * d, z = eye[2] + Math.sin(a) * d;
        const [g] = this.surface(w, x, z);
        const D = Dmax * hailShare(Math.random());
        const st = hailstone(D);
        this.s.push({ p: [x, Math.max(g, eye[1] - 2) + TOP * (0.3 + 0.7 * Math.random()), z], v: [wv[0] * ws, -st.v * (0.92 + 0.16 * Math.random()), wv[2] * ws], r: D / 2, bounces: 0, rest: 0, rot: [Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3] });
      }
      if (this.acc > 1) this.acc = 1;
    }
    const melt = HAIL_MELT * Math.max(0.2, (weather?.ambient ?? 10) + 2 * (weather?.sunshine ?? 0));
    const keep = [];
    let lying = 0;
    for (const s of this.s) {
      if (s.rest > 0) {
        // lying: rolling to a stop, melting away
        s.rest -= dt;
        s.r -= melt * dt;
        if (s.v[0] || s.v[2]) {
          s.v[0] *= Math.exp(-5 * dt);
          s.v[2] *= Math.exp(-5 * dt);
          s.p[0] += s.v[0] * dt;
          s.p[2] += s.v[2] * dt;
          if (Math.abs(s.v[0]) + Math.abs(s.v[2]) < 0.01) s.v[0] = s.v[2] = 0;
        }
        if (s.rest > 0 && s.r > 0.0008 && Math.hypot(s.p[0] - eye[0], s.p[2] - eye[2]) < R * 1.6) {
          keep.push(s);
          lying++;
        }
        continue;
      }
      s.v[1] -= 9.81 * dt * (s.bounces ? 1 : 0); // (falling at its terminal velocity until it first strikes)
      s.p[0] += s.v[0] * dt;
      s.p[1] += s.v[1] * dt;
      s.p[2] += s.v[2] * dt;
      s.rot[0] += dt * 3;
      const [g, name] = this.surface(w, s.p[0], s.p[2]);
      if (s.p[1] - s.r <= g) {
        s.p[1] = g + s.r * 0.85;
        const hard = HARD.has(name);
        const e = SOFT.has(name) ? 0.08 : hard ? 0.5 : name === 'water' ? 0 : 0.15;
        if (name === 'water' || s.bounces >= 3 || Math.abs(s.v[1]) * e < 0.5) {
          s.rest = name === 'water' ? 0 : LIE_MAX * (0.7 + 0.3 * Math.random());
          s.v[1] = 0;
          const sk = hard ? 1.6 : 0.4; // (on a hard face it skitters on)
          s.v[0] = s.v[0] * 0.3 + (Math.random() - 0.5) * sk;
          s.v[2] = s.v[2] * 0.3 + (Math.random() - 0.5) * sk;
          if (s.rest > 0) {
            keep.push(s);
            lying++;
          }
          continue;
        }
        const sp = Math.abs(s.v[1]) * e;
        s.v[1] = sp;
        s.v[0] = s.v[0] * 0.5 + (Math.random() - 0.5) * sp * 0.9;
        s.v[2] = s.v[2] * 0.5 + (Math.random() - 0.5) * sp * 0.9;
        s.bounces++;
      }
      if (s.p[1] > -5 && Math.hypot(s.p[0] - eye[0], s.p[2] - eye[2]) < R * 1.3) keep.push(s);
    }
    this.s = keep;
    this.lyingN = lying;
    const n = Math.min(this.max, keep.length);
    const A = this.mesh.instanceMatrix.array;
    this.frame = (this.frame ?? 0) + 1;
    for (let k = 0; k < n; k++) {
      const s = keep[k];
      // (one lying still: its matrix kept, laid anew as it melts, a few times a second; copied in)
      if (s.rest > 0 && s.m && !s.v[0] && !s.v[2] && (this.frame + k) % 16) {
        A.set(s.m, k * 16);
        continue;
      }
      // (a falling stone a little drawn out by its speed, the eye's blur: a ball, not a streak)
      const stretch = s.rest > 0 ? 1 : 1 + Math.min(0.6, Math.abs(s.v[1]) * 0.015);
      this.sc.set(s.r, s.r * stretch, s.r);
      this.pv.set(s.p[0], s.p[1], s.p[2]);
      this.q.setFromEuler(this.e.set(s.rest > 0 ? s.rot[0] : 0, s.rot[1], s.rest > 0 ? s.rot[2] : 0));
      this.m.compose(this.pv, this.q, this.sc);
      if (s.rest > 0) (s.m ??= new Float32Array(16)).set(this.m.elements);
      this.m.toArray(A, k * 16);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceMatrix.clearUpdateRanges?.();
    this.mesh.instanceMatrix.addUpdateRange?.(0, n * 16);
    this.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  }
}
