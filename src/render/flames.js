import { F_BURNING } from '../sim/world.js';
import { MATERIALS } from '../sim/materials.js';
import { lod } from './lod.js';
import { gravityAt } from '../sim/gravity.js';

export { FLAME_LOD, FLAME_SAT, FLAME_MAX_SIZE, flameSize, FLAME_ADAPT, SMOKE_LIT, sceneWhite, flameAdapt } from './flameLook.js';
import { FLAME_LOD, flameSize } from './flameLook.js';
import { ParticleSystem, particlesFor } from './particles.js';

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

/**
 * Flames are drawn as short-lived additive particles spawned from the
 * simulation's flame field (burning gas in the air grid), so they appear
 * exactly where the model has flames, lean with the wind and grow with
 * the heat release. Burning wood and charcoal also throw sparks.
 */
export class FlameRenderer {
  /**
   * scene: where it draws (the view's overlay, a detail patch's group, an editor stage); max: how many
   * of its particles live at once at most. Its particles are the view's one system's (render/particles.js:
   * 'flame' and 'ember' kinds) where scene is in the view's scene, else a system of its own on scene.
   */
  constructor(scene, max = 16000, { particles = null } = {}) {
    this.max = max;
    this.scene = scene;
    this.fx = particles ?? particlesFor(scene);
    this.own = !this.fx;
    if (this.own) this.fx = new ParticleSystem(scene, { cap: { glow: Math.max(256, max), lit: 64 } });
    this._lift = null;
    this._air = null;
    this.enabled = true;
    this.intensity = 1;
    this.skip = []; // boxes [x0, y0, z0, x1, y1, z1] whose flames are drawn by another (a detail patch's)
    this.offset = [0, 0, 0]; // (its scene's place in the world, where it draws into the view's system)
    this.spawned = 0;
  }

  /** Let go (a system of its own disposed; the view's is the view's). */
  dispose() {
    if (this.own) this.fx.dispose();
  }

  /** The material its particles draw with (the overlay's depth test: render/view.js overlayDepth). */
  get material() {
    return this.fx.material;
  }

  /** How many of its particles are alive (about: the pool's live glow). */
  get alive() {
    return this.fx.stats().glow;
  }

  setWorld(world) {
    this.world = world;
    if (this.own) this.fx.clear();
  }

  /**
   * One flame (kind 0) or spark (kind 1) at x, y, z (its scene's coordinates) going vx, vy, vz, for
   * life s, size m, heat 0–1 (a flame's temperature: hotter, yellower). A flame rises (1.5 m/s²; in a
   * gravity zone against its pull), a spark is carried by the air it was born in and falls slowly.
   */
  spawn(x, y, z, vx, vy, vz, life, size, kind, heat) {
    const fx = this.fx, U = this._lift, o = this.offset;
    this.spawned++;
    if (kind === 1) {
      const A = this._air ?? [0, 0, 0];
      const g = U ? U : SPARK_DOWN;
      // (drag 2.5 /s towards the air; its fall 2 m/s² folded into where the air takes it)
      const air = (this._airV ??= [0, 0, 0]);
      air[0] = A[0] + g[0] * 0.8;
      air[1] = A[1] + g[1] * 0.8;
      air[2] = A[2] + g[2] * 0.8;
      const sl = fx.spawn('ember', x + o[0], y + o[1], z + o[2], vx, vy, vz, life, size, heat, size, air);
      if (sl >= 0) fx.tweak('ember', sl, { accel: 0, drag: 2.5 });
      return sl;
    }
    if (U && (U[0] || U[2] || U[1] !== 1)) {
      // a gravity zone's lift: drawn as drift along it, as hard as 1.5 m/s² over its life
      const air = (this._airV ??= [0, 0, 0]);
      air[0] = U[0] * 0.75 * life;
      air[1] = U[1] * 0.75 * life;
      air[2] = U[2] * 0.75 * life;
      const sl = fx.spawn('flame', x + o[0], y + o[1], z + o[2], vx, vy, vz, life, size, heat, size * 0.45, air);
      if (sl >= 0) fx.tweak('flame', sl, { accel: 0, alpha: flameAlpha(heat) });
      return sl;
    }
    const sl = fx.spawn('flame', x + o[0], y + o[1], z + o[2], vx, vy, vz, life, size, heat, size * 0.45);
    if (sl >= 0) fx.tweak('flame', sl, { alpha: flameAlpha(heat) });
    return sl;
  }

  skipped(x, y, z) {
    for (const b of this.skip) if (x > b[0] && y > b[1] && z > b[2] && x < b[3] && y < b[4] && z < b[5]) return true;
    return false;
  }

  update(dt, uScale) {
    const w = this.world;
    void uScale;
    if (this.own) {
      this.fx.enabled = this.enabled;
      this.fx.intensity = this.intensity;
    } else {
      // (into the view's system, in the world: its scene's place there)
      const e = this.scene.matrixWorld?.elements;
      if (e) ((this.offset[0] = e[12]), (this.offset[1] = e[13]), (this.offset[2] = e[14]));
    }
    if (!w || !this.enabled) {
      if (this.own) this.fx.update(dt);
      return;
    }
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
    const targetAlive = Math.min(this.max, this.fx.pools.glow.budget * 0.7);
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
      const AIR = (this._airS ??= [0, 0, 0]);
      AIR[0] = vx[a];
      AIR[1] = vy[a];
      AIR[2] = vz[a];
      this._air = AIR;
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
    this._air = null;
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

    // (the motion and the colour are the GPU's: render/particles.js; its own system moved on here)
    if (this.own) this.fx.update(dt);
  }
}

const SPARK_DOWN = [0, -1, 0];
/** A flame particle's alpha by its heat (as it was: 0.18 + 0.22 × heat). */
const flameAlpha = (heat) => 0.18 + 0.22 * heat;
