import * as THREE from 'three';
import { F_BURNING } from '../sim/world.js';
import { MATERIALS } from '../sim/materials.js';
import { lod } from './lod.js';
import { uploadRange } from './uploadRange.js';
import { gravityAt } from '../sim/gravity.js';

/** Flames thin out beyond `near` m (as it counts on the screen: render/lod.js), to `min` of the particles. */
export const FLAME_LOD = { near: 12, min: 0.2 };
/** How bright a deep fire's flames get at most: × their colour (where many overlap). */
export const FLAME_SAT = 4;
const FLAME_SAT_GLSL = FLAME_SAT.toFixed(1);
/**
 * A flame particle no wider than this (m): on a coarse air grid (the spell hall's 0.5 m cells) a
 * cell's particle was a metre across, a burning dummy's flames a 3 m ball with no tongue in it; past
 * it, more and smaller particles (their count × size² kept: as much flame, as bright).
 */
export const FLAME_MAX_SIZE = 0.4;
/** A flame's base size for its cell (ah, its flame fl) and how many times the particles it takes. */
export function flameSize(ah, fl) {
  const s = ah * (1.0 + fl * 1.1);
  if (s <= FLAME_MAX_SIZE) return [s, 1];
  return [FLAME_MAX_SIZE, (s / FLAME_MAX_SIZE) ** 2];
}

/**
 * The scene's light and what self-lit things look like against it (the eye's adaptation). The
 * view keeps its exposure at 1 by day and opens it by night (render/nightLight.js), but a flame's
 * own light is the same at noon as at midnight: a fire's HDR value, right against the night, sat
 * a few times over a sunlit white wall by day and every flame of it came out white, its glow over
 * the frame (the spell hall's burning dummy: a white ball). And the smoke and mist were lit at a
 * fixed 1 (as white as a lamp's shade), brighter than any white thing in the sun: a ward's wall of
 * mist an overexposed white mass. Now:
 *   sceneWhite(sun, hemi)        the radiance of a white wall in the scene's light (sun + sky, /π)
 *   flameAdapt(white, exposure)  the flames' gain: 1 where the scene is as dark as a night (the look
 *                                as it was), less the brighter the scene (by day ~0.4: orange flames)
 *   SMOKE_LIT                    smoke and mist lit as a matt thing is: this × sceneWhite (a mist in the
 *                                sun a light grey, at night as dark as the night, but for the fire's glow)
 */
export const FLAME_ADAPT = 0.42;
export const SMOKE_LIT = 0.58;
export const sceneWhite = (sunI, hemiI) => (Math.max(0, sunI) + Math.max(0, hemiI)) / Math.PI;
export const flameAdapt = (white, exposure = 1) => Math.min(1, FLAME_ADAPT / Math.max(1e-3, white * exposure));

const GZ = [0, 0, 0], PZ = [0, 0, 0];
/**
 * In a gravity zone (sim/gravity.js): out the way a flame rises there and how hard (× Earth's:
 * against the pull, as the √ of its strength; nothing weightless), as the air's buoyancy is
 * (sim/timeZones.js buildZoneAir). A spark falls the other way, as the pull over Earth's.
 */
function liftAt(w, x, y, z, out, spark) {
  PZ[0] = x;
  PZ[1] = y;
  PZ[2] = z;
  gravityAt(w, PZ, GZ);
  const G = Math.hypot(GZ[0], GZ[1], GZ[2]);
  const s = spark ? 1 / 9.81 : G > 1e-6 ? -Math.sqrt(G / 9.81) / G : 0;
  out[0] = GZ[0] * s;
  out[1] = GZ[1] * s;
  out[2] = GZ[2] * s;
  return out;
}

const VERT = /* glsl */ `
  attribute float aSize;
  attribute vec4 aColor;
  uniform float uScale;
  varying vec4 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aColor.a <= 0.001 ? 0.0 : aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  uniform sampler2D uDepth;
  uniform float uUseDepth;
  uniform vec2 uRes;
  varying vec4 vColor;
  void main() {
    // drawn after the volumetric pass: hide behind opaque geometry using the scene depth
    if (uUseDepth > 0.5 && gl_FragCoord.z > texture2D(uDepth, gl_FragCoord.xy / uRes).r + 1e-6) discard;
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    float a = vColor.a * pow(1.0 - r, 1.6);
    // added (premultiplied), each also covering a little of what is behind it: a few flames add up
    // as before, a deep fire's many converge on FLAME_SAT × their colour (orange to yellow) instead
    // of summing without end into a white cloud
    gl_FragColor = vec4(vColor.rgb * a, a / ${FLAME_SAT_GLSL});
  }
`;

/**
 * Flames are drawn as short-lived additive particles spawned from the
 * simulation's flame field (burning gas in the air grid), so they appear
 * exactly where the model has flames, lean with the wind and grow with
 * the heat release. Burning wood and charcoal also throw sparks.
 */
export class FlameRenderer {
  constructor(scene, max = 16000) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.kind = new Uint8Array(max); // 0 flame, 1 spark
    this.heat = new Float32Array(max);
    // (each one's push: a flame's rise (Earth: 0, 1, 0), a spark's fall (0, -1, 0); turned in a gravity zone)
    this.lift = new Float32Array(max * 3);
    this._lift = null;
    this.alive = 0;
    this.color = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.color, 4).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aColor', this.colAttr);
    geo.setAttribute('aSize', this.sizeAttr);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 800 }, uDepth: { value: null }, uUseDepth: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);
    this.enabled = true;
    this.intensity = 1;
    this.skip = []; // boxes [x0, y0, z0, x1, y1, z1] whose flames are drawn by another (a detail patch's)
  }

  setWorld(world) {
    this.world = world;
    this.alive = 0;
  }

  spawn(x, y, z, vx, vy, vz, life, size, kind, heat) {
    if (this.alive >= this.max) return;
    const k = this.alive++;
    this.pos[k * 3] = x;
    this.pos[k * 3 + 1] = y;
    this.pos[k * 3 + 2] = z;
    this.vel[k * 3] = vx;
    this.vel[k * 3 + 1] = vy;
    this.vel[k * 3 + 2] = vz;
    this.age[k] = 0;
    this.life[k] = life;
    this.size0[k] = size;
    this.kind[k] = kind;
    this.heat[k] = heat;
    const U = this._lift;
    this.lift[k * 3] = U ? U[0] : 0;
    this.lift[k * 3 + 1] = U ? U[1] : kind === 1 ? -1 : 1;
    this.lift[k * 3 + 2] = U ? U[2] : 0;
  }

  skipped(x, y, z) {
    for (const b of this.skip) if (x > b[0] && y > b[1] && z > b[2] && x < b[3] && y < b[4] && z < b[5]) return true;
    return false;
  }

  update(dt, uScale) {
    const w = this.world;
    this.material.uniforms.uScale.value = uScale;
    this.points.visible = this.enabled;
    if (!w || !this.enabled) return;
    dt = Math.min(dt, 0.05);
    const { anx, any, anz, ah, flame, vx, vy, vz, airT } = w;
    const h = w.h;

    // --- spawn flame particles from the flame field
    // level of detail (render/lod.js): a flame far off on the screen gets fewer, bigger particles
    // (the same area covered, as bright: count x size² kept), so the pool goes to the near ones
    const cam = lod.cam;
    const sc = lod.scale();
    const thin = (x, y, z) => {
      if (!cam) return 1;
      const d = Math.hypot(x - cam[0], y - cam[1], z - cam[2]) / sc;
      return d < FLAME_LOD.near ? 1 : Math.max(FLAME_LOD.min, FLAME_LOD.near / d);
    };
    const sxy0 = anx * any;
    const zoned = !!w.gravityZones?.length;
    const LIFT = (this._liftV ??= [0, 0, 1]);
    let total = 0;
    for (let a = 0; a < w.NA; a++) {
      if (flame[a] <= 0.04) continue;
      const ax = a % anx, ay = ((a - ax) / anx) % any, az = (a - ax - ay * anx) / sxy0;
      total += flame[a] * thin((ax + 0.5) * ah, (ay + 0.5) * ah, (az + 0.5) * ah) * flameSize(ah, flame[a])[1];
    }
    // particles per second per unit of flame, limited by the pool size
    const lifeBase = 0.22 + 0.12 * Math.sqrt(ah / 0.1);
    const targetAlive = this.max * 0.85;
    const perUnit = total > 0 ? Math.min(90, targetAlive / (total * lifeBase)) : 0;
    const rate = perUnit * dt;
    if (total > 0) {
      const sxy = anx * any;
      for (let a = 0; a < w.NA; a++) {
        const fl = flame[a];
        if (fl <= 0.04) continue;
        const ax = a % anx;
        const ay = ((a - ax) / anx) % any;
        const az = (a - ax - ay * anx) / sxy;
        const lf = thin((ax + 0.5) * ah, (ay + 0.5) * ah, (az + 0.5) * ah);
        const grow = 1 / Math.sqrt(lf);
        const [fs, fk] = flameSize(ah, fl);
        let n = fl * rate * lf * fk;
        if (this.skip.length && this.skipped((ax + 0.5) * ah, (ay + 0.5) * ah, (az + 0.5) * ah)) continue;
        while (n > 0) {
          if (n < 1 && Math.random() > n) break;
          n -= 1;
          const px = (ax + Math.random()) * ah;
          const py = (ay + Math.random()) * ah;
          const pz = (az + Math.random()) * ah;
          const up = 0.4 + Math.sqrt(Math.max(0, airT[a] - 20) / 1000) * 1.2;
          if (zoned) {
            // (in a gravity zone: it rises against the pull there, as hard as the buoyancy; weightless
            // it only spreads, all round, with the air: the flame a ball)
            const U = (this._lift = liftAt(w, px, py, pz, LIFT, false));
            const k = (0.7 + Math.random() * 0.5) * up;
            const j = 0.35 * (1 - Math.min(1, Math.hypot(U[0], U[1], U[2])));
            this.spawn(px, py, pz, vx[a] * 0.6 + U[0] * k + (Math.random() - 0.5) * (0.2 + j), vy[a] * 0.6 + U[1] * k + (Math.random() - 0.5) * (0.2 + j), vz[a] * 0.6 + U[2] * k + (Math.random() - 0.5) * (0.2 + j), lifeBase * (0.5 + Math.random() * 0.8), fs * grow, 0, fl);
            continue;
          }
          this.spawn(
            px, py, pz,
            vx[a] * 0.8 + (Math.random() - 0.5) * 0.2, Math.max(vy[a] * 0.6, up) * (0.7 + Math.random() * 0.5), vz[a] * 0.8 + (Math.random() - 0.5) * 0.2,
            lifeBase * (0.5 + Math.random() * 0.8),
            fs * grow,
            0,
            fl,
          );
        }
      }
      void anz;
    }

    // --- sparks / embers from burning woody fuels
    const { solids, flags, mat, hrr } = w;
    const sparkChance = dt * 0.02;
    for (let k = 0; k < w.solidCount; k++) {
      const i = solids[k];
      if (!(flags[i] & F_BURNING)) continue;
      const M = MATERIALS[mat[i]];
      if (M.name !== 'wood' && M.name !== 'charcoal' && M.name !== 'bark' && M.name !== 'twigs' && M.name !== 'needles') continue;
      if (Math.random() > sparkChance * Math.min(3, hrr[i] / (h * h * 2e5))) continue;
      const [x, y, z] = w.coords(i);
      if (this.skip.length && this.skipped((x + 0.5) * h, (y + 0.5) * h, (z + 0.5) * h)) continue;
      const a = w.airIndexOfVoxel(x, Math.min(w.ny - 1, y + 1), z);
      if (zoned) this._lift = liftAt(w, (x + 0.5) * h, (y + 1) * h, (z + 0.5) * h, LIFT, true);
      this.spawn(
        (x + Math.random()) * h, (y + 1) * h, (z + Math.random()) * h,
        vx[a] + (Math.random() - 0.5) * 0.8, 1.2 + vy[a] * 0.8 + Math.random() * 1.5, vz[a] + (Math.random() - 0.5) * 0.8,
        1.2 + Math.random() * 1.8,
        Math.max(0.006, h * 0.18),
        1,
        1,
      );
    }

    this._lift = null;
    // --- flames on burning chunks in flight (world.rigidChunks: physics/chunkFire.js burns them
    // where they are): from their burning voxels at the body's pose, trailing behind as it flies
    for (const c of w.rigidChunks ?? []) {
      if (!c.burning) continue;
      const ip = c.body.interpolated(w.rigid?.physics.alpha ?? 1);
      const q = ip.quaternion;
      const bv = c.body.vel;
      const S = c.B.s, L = c.B.local;
      const per = Math.min(4, (60 * dt) / Math.max(1, Math.sqrt(c.burning)));
      for (let v = 0; v < c.B.n; v++) {
        if (!(S.flags[v] & F_BURNING) || !S.mat[v]) continue;
        if (Math.random() > per) continue;
        // (body frame → world: q·l)
        const lx = L[3 * v], ly = L[3 * v + 1], lz = L[3 * v + 2];
        const ix = q[3] * lx + q[1] * lz - q[2] * ly, iy = q[3] * ly + q[2] * lx - q[0] * lz, iz = q[3] * lz + q[0] * ly - q[1] * lx, iw = -q[0] * lx - q[1] * ly - q[2] * lz;
        const px = ip.position[0] + ix * q[3] + iw * -q[0] + iy * -q[2] - iz * -q[1];
        const py = ip.position[1] + iy * q[3] + iw * -q[1] + iz * -q[0] - ix * -q[2];
        const pz = ip.position[2] + iz * q[3] + iw * -q[2] + ix * -q[1] - iy * -q[0];
        if (this.skip.length && this.skipped(px, py, pz)) continue;
        this.spawn(
          px + (Math.random() - 0.5) * h, py + (Math.random() - 0.5) * h, pz + (Math.random() - 0.5) * h,
          bv[0] * 0.35 + (Math.random() - 0.5) * 0.3, bv[1] * 0.35 + 0.6 + Math.random() * 0.4, bv[2] * 0.35 + (Math.random() - 0.5) * 0.3,
          lifeBase * (0.4 + Math.random() * 0.6),
          h * (2 + Math.random() * 1.5),
          0,
          0.8,
        );
      }
    }

    // --- integrate & write attributes
    const pos = this.pos;
    const vel = this.vel;
    const col = this.color;
    const size = this.size;
    let k = 0;
    while (k < this.alive) {
      this.age[k] += dt;
      const t = this.age[k] / this.life[k];
      if (t >= 1) {
        // swap-remove
        const last = --this.alive;
        if (k !== last) {
          for (let c = 0; c < 3; c++) {
            pos[k * 3 + c] = pos[last * 3 + c];
            vel[k * 3 + c] = vel[last * 3 + c];
          }
          this.age[k] = this.age[last];
          this.life[k] = this.life[last];
          this.size0[k] = this.size0[last];
          this.kind[k] = this.kind[last];
          this.heat[k] = this.heat[last];
          for (let c = 0; c < 3; c++) this.lift[k * 3 + c] = this.lift[last * 3 + c];
        }
        continue;
      }
      if (this.kind[k] === 1) {
        // sparks: drag towards the air flow, gravity
        const ax = Math.min(anx - 1, Math.max(0, Math.floor(pos[k * 3] / ah)));
        const ay = Math.min(any - 1, Math.max(0, Math.floor(pos[k * 3 + 1] / ah)));
        const az = Math.min(anz - 1, Math.max(0, Math.floor(pos[k * 3 + 2] / ah)));
        const a = ax + anx * (ay + any * az);
        const drag = Math.min(1, dt * 2.5);
        vel[k * 3] += (vx[a] - vel[k * 3]) * drag;
        const U = this.lift;
        vel[k * 3] += U[k * 3] * 2.0 * dt;
        vel[k * 3 + 1] += (vy[a] - vel[k * 3 + 1]) * drag + U[k * 3 + 1] * 2.0 * dt;
        vel[k * 3 + 2] += (vz[a] - vel[k * 3 + 2]) * drag + U[k * 3 + 2] * 2.0 * dt;
      } else {
        // flames accelerate upwards (in a gravity zone: against its pull, none weightless)
        const U = this.lift;
        vel[k * 3] += U[k * 3] * 1.5 * dt;
        vel[k * 3 + 1] += U[k * 3 + 1] * 1.5 * dt;
        vel[k * 3 + 2] += U[k * 3 + 2] * 1.5 * dt;
      }
      pos[k * 3] += vel[k * 3] * dt;
      pos[k * 3 + 1] += vel[k * 3 + 1] * dt;
      pos[k * 3 + 2] += vel[k * 3 + 2] * dt;
      const o = k * 4;
      if (this.kind[k] === 1) {
        const f = 1 - t;
        col[o] = 1.0 * this.intensity;
        col[o + 1] = (0.45 + 0.3 * f) * this.intensity;
        col[o + 2] = 0.1 * f;
        col[o + 3] = f * 0.9;
        size[k] = this.size0[k];
      } else {
        // yellow-white core -> orange -> deep red, fading out
        const hgt = this.heat[k];
        const r = 1.0;
        const g = Math.max(0.12, 0.85 - t * 0.75) * (0.75 + 0.25 * hgt);
        const b = Math.max(0.02, 0.45 - t * 1.2) * hgt;
        const a = (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85) * (0.18 + 0.22 * hgt);
        col[o] = r * this.intensity;
        col[o + 1] = g * this.intensity;
        col[o + 2] = b * this.intensity;
        col[o + 3] = a;
        size[k] = this.size0[k] * (1 - 0.55 * t);
      }
      k++;
    }
    this.points.geometry.setDrawRange(0, this.alive);
    // (only the live particles go up: render/uploadRange.js)
    for (const a of [this.posAttr, this.colAttr, this.sizeAttr]) uploadRange(a, 0, this.alive);
  }
}
