import * as THREE from 'three';
import { alwaysDrawn } from './culling.js';
import { LIVE } from './quality.js';
import { snowShare } from '../sim/snow.js';
import { swirlPoint } from '../sim/stirrers.js';
import { windShelter } from '../sim/windShelter.js';
import { airAt } from '../sim/airAt.js';
import { softPoints } from './softPoints.js';
import { weatherWind } from '../sim/wind.js';

const SW = [0, 0];

/**
 * Falling rain streaks; count follows the rain intensity, drift follows the wind.
 * A drop ends at the first thing in its column (a roof, a tree crown, the ground):
 * it does not rain inside a house. Below freezing it snows: flakes drifting down slowly
 * (~1 m/s), fluttering, carried far by the wind (sleet: some of each).
 */
export class RainRenderer {
  constructor(scene, max = 6000) {
    this.max = max;
    this.pos = new Float32Array(max * 6);
    this.seed = new Float32Array(max * 3);
    const geo = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.attr);
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaab4c4, transparent: true, opacity: 0.45 }));
    alwaysDrawn(this.lines, 'the weather: falls round the camera');
    scene.add(this.lines);
    // snowflakes: soft white points
    this.fpos = new Float32Array(max * 3);
    const fg = new THREE.BufferGeometry();
    this.fattr = new THREE.BufferAttribute(this.fpos, 3).setUsage(THREE.DynamicDrawUsage);
    fg.setAttribute('position', this.fattr);
    // (round and soft, no bigger than ~14 px however near: a flake by the lens drew as a large square)
    this.flakes = new THREE.Points(fg, softPoints(new THREE.PointsMaterial({ color: 0xffffff, size: 0.04, transparent: true, opacity: 0.9, depthWrite: false }), { maxPx: 14, minPx: 1.5, soft: 2, key: 'flakes' }));
    alwaysDrawn(this.flakes, 'the weather: falls round the camera');
    this.flakes.visible = false;
    scene.add(this.flakes);
    for (let k = 0; k < max; k++) {
      this.seed[k * 3] = Math.random();
      this.seed[k * 3 + 1] = Math.random();
      this.seed[k * 3 + 2] = Math.random();
    }
    this.t = 0;
    // melt water dripping off the eaves (sim/snow.js: S.drips): short falling streaks
    this.dmax = 1500;
    this.dpos = new Float32Array(this.dmax * 6);
    this.dstate = []; // { x, y, z, vy, to }
    const dg = new THREE.BufferGeometry();
    this.dattr = new THREE.BufferAttribute(this.dpos, 3).setUsage(THREE.DynamicDrawUsage);
    dg.setAttribute('position', this.dattr);
    this.dripLines = new THREE.LineSegments(dg, new THREE.LineBasicMaterial({ color: 0xc8d6e6, transparent: true, opacity: 0.7 }));
    alwaysDrawn(this.dripLines, 'the weather: falls round the camera');
    scene.add(this.dripLines);
    this.dripAcc = new Map();
    // splashes where the drops land round you: a little crown of droplets thrown up off the
    // ground, a roof, a car (on water the rings: render/waterOptics.js)
    this.smax = 2400;
    this.spos = new Float32Array(this.smax * 3);
    this.sstate = []; // { x, y, z, vx, vy, vz, floor, life }
    const sg = new THREE.BufferGeometry();
    this.sattr = new THREE.BufferAttribute(this.spos, 3).setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute('position', this.sattr);
    this.splashes = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xd2dce8, size: 0.012, transparent: true, opacity: 0.75, depthWrite: false }));
    alwaysDrawn(this.splashes, 'the weather: falls round the camera');
    scene.add(this.splashes);
    this.sAcc = 0;
  }

  /**
   * The splashes within ~12 m of the eye: drops landing at the rain's rate (a drop ~ 30 mg,
   * thinned to what can be seen), each a crown of 4-6 droplets thrown 2-8 cm up and out.
   */
  updateSplashes(dt, world, weather, eye) {
    const list = this.sstate;
    const rain = weather.rain ?? 0;
    const RF = world?.rainField && world.weatherZones?.length ? world.rainField : null;
    let rainHere = rain;
    if (RF && eye) {
      const cx = Math.floor(eye[0] / world.h), cz = Math.floor(eye[2] / world.h);
      if (cx >= 0 && cz >= 0 && cx < world.nx && cz < world.nz) rainHere = RF[cx + world.nx * cz];
    }
    if (eye && rainHere > 0 && snowShare(weather.ambient) < 0.5) {
      const R = 12;
      // (crowns a second over the circle: 2 mm/h ~ a few hundred, a downpour thousands, capped)
      this.sAcc += Math.min(900, rainHere * 60) * dt;
      const { nx, nz, h, colTop } = world;
      const P = world.puddles;
      while (this.sAcc >= 1 && list.length < this.smax - 6) {
        this.sAcc -= 1;
        const a = Math.random() * Math.PI * 2, r = R * Math.sqrt(Math.random());
        const x = eye[0] + Math.cos(a) * r, z = eye[2] + Math.sin(a) * r;
        const cx = Math.floor(x / h), cz = Math.floor(z / h);
        if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) continue;
        let y = (colTop[cx + nx * cz] + 1) * h;
        if (P) {
          const c = cx + nx * cz;
          if (P.top[c] >= 0 && Math.abs(P.base[c] - y) < h * 0.6) y = Math.max(y, P.base[c] + P.depth[c]);
        }
        if (y > eye[1] + 6) continue;
        const k = 4 + Math.floor(Math.random() * 3);
        for (let j = 0; j < k; j++) {
          const b = Math.random() * Math.PI * 2, s = 0.25 + Math.random() * 0.35;
          list.push({ x, y: y + 0.005, z, vx: Math.cos(b) * s, vy: 0.6 + Math.random() * 0.7, vz: Math.sin(b) * s, floor: y, life: 0.35 });
        }
      }
    }
    let n = 0;
    for (let k = 0; k < list.length; k++) {
      const p = list[k];
      p.vy -= 9.81 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.life -= dt;
      if (p.y < p.floor || p.life <= 0) continue;
      list[n++] = p;
    }
    list.length = n;
    const S = this.spos;
    for (let k = 0; k < n; k++) {
      S[k * 3] = list[k].x;
      S[k * 3 + 1] = list[k].y;
      S[k * 3 + 2] = list[k].z;
    }
    this.splashes.geometry.setDrawRange(0, n);
    this.sattr.needsUpdate = true;
    this.splashes.visible = n > 0;
  }

  /**
   * Drops falling off the eaves where the snow on a roof melts: as many as the water running
   * off (a drop ~50 mg), from the roof's edge to the ground (or the snow) under it.
   */
  updateDrips(dt, world) {
    const S = world?.snow;
    const list = this.dstate;
    // (and the drops off what hangs from a cenote's rim, after rain: sim/cenote.js w.drips; as many in the air as the tier allows)
    const D = world?.drips;
    if (D?.length && LIVE.cenote > 0) {
      const cap = [0, 80, 200, 400][Math.min(3, LIVE.cenote)];
      for (const d of D) {
        const key = d.x * 1e4 + d.z;
        let a = (this.dripAcc.get(key) ?? Math.random()) + Math.min(6, d.rate / 5e-5) * dt;
        while (a >= 1 && list.length < cap) {
          a -= 1;
          list.push({ x: d.x + (Math.random() - 0.5) * 0.06, y: d.y - 0.02, z: d.z + (Math.random() - 0.5) * 0.06, vy: 0, to: d.to });
        }
        this.dripAcc.set(key, a % 1);
      }
    }
    if (S?.drips?.length) {
      // (no more than ~1500 drops in the air: the eaves share them)
      const per = Math.max(1, S.drips.length / 300);
      for (const d of S.drips) {
        const key = d.x * 1e4 + d.z;
        let a = (this.dripAcc.get(key) ?? Math.random()) + (Math.min(12, d.rate / 5e-5) * dt) / per;
        while (a >= 1 && list.length < this.dmax) {
          a -= 1;
          list.push({ x: d.x + (Math.random() - 0.5) * 0.15, y: d.y - 0.02, z: d.z + (Math.random() - 0.5) * 0.15, vy: 0, to: d.to });
        }
        this.dripAcc.set(key, a % 1);
      }
    }
    let n = 0;
    for (let k = 0; k < list.length; k++) {
      const p = list[k];
      p.vy -= 9.81 * dt;
      p.y += p.vy * dt;
      if (p.y <= p.to) continue;
      list[n++] = p;
    }
    list.length = n;
    const P = this.dpos;
    for (let k = 0; k < this.dmax; k++) {
      const o = k * 6;
      if (k >= n) {
        P[o + 1] = P[o + 4] = -1000;
        continue;
      }
      const p = list[k];
      const len = Math.min(0.25, 0.02 - p.vy * 0.025); // a streak as long as it is fast
      P[o] = P[o + 3] = p.x;
      P[o + 2] = P[o + 5] = p.z;
      P[o + 1] = p.y;
      P[o + 4] = p.y + len;
    }
    this.dattr.needsUpdate = true;
    this.dripLines.visible = n > 0;
  }

  update(dt, world, weather, eye = null) {
    // (a zone's own cold, sim/weatherZones.js: flakes there, drops elsewhere)
    const ZT = world?.zoneDT && world.weatherZones?.length ? world.zoneDT : null;
    this.zoneSnow = ZT ? (x, z) => {
      const cx = Math.floor(x / world.h), cz = Math.floor(z / world.h);
      return cx >= 0 && cz >= 0 && cx < world.nx && cz < world.nz ? snowShare(weather.ambient + ZT[cx + world.nx * cz]) : snowShare(weather.ambient);
    } : null;
    const snow = ZT ? Math.max(snowShare(weather.ambient), ZT.reduce((m, d) => Math.max(m, snowShare(weather.ambient + d)), 0) * 0.5) : snowShare(weather.ambient);
    // (snow: as many flakes as drops for the same water, they are bigger and slower)
    // (weather zones: as many as the heaviest shower needs, each drop kept where its column's rain is: sim/weatherZones.js)
    const RF = world?.rainField && world.weatherZones?.length ? world.rainField : null;
    const rMax = RF ? Math.max(weather.rain, world.rainMax ?? 0) : weather.rain;
    const all = Math.min(this.max, Math.round((rMax / 30) * this.max * (1 + 3 * snow)));
    const nf = Math.round(all * snow);
    const n = all - nf;
    this.lines.visible = n > 0;
    this.flakes.visible = nf > 0;
    if (!world) return;
    this.t += dt;
    this.updateDrips(dt, world);
    this.updateSplashes(dt, world, weather, eye);
    // the wind they fall through: the weather's, its gusts eased in over a second (its drift is the
    // integral of it: set at once, a gust moved every drop in the sky sideways in one frame)
    const wv = weatherWind(weather, (this._wv ??= [0, 0, 0]));
    const ew = Math.min(1, dt * 1.2);
    this.wx = (this.wx ?? wv[0]) + (wv[0] - (this.wx ?? 0)) * ew;
    this.wz = (this.wz ?? wv[2]) + (wv[2] - (this.wz ?? 0)) * ew;
    if (nf > 0) this.updateFlakes(nf, world, weather, dt);
    if (!n) return;
    let [sx, sy, sz] = world.size;
    // (the camera out at sea, off the place's grid: the rain falls round it, a box 90 m across, not over the far-off place)
    let ox = 0, oy = 0, oz = 0;
    if (eye && (eye[0] < -20 || eye[2] < -20 || eye[0] > sx + 20 || eye[2] > sz + 20)) {
      ox = eye[0] - 45;
      oz = eye[2] - 45;
      oy = Math.max(0, eye[1] - 12);
      sx = sz = 90;
      sy = 30;
    }
    const H = sy * 1.2;
    const speed = 7;
    const wx = this.wx, wz = this.wz;
    const wU = Math.hypot(wx, wz);
    // (the lee of what stands: the drops there fall straighter, sim/windShelter.js)
    const SH = wU > 0.5 && ox === 0 && oz === 0 ? windShelter(world, wx / wU, wz / wU) : null;
    // (a streak as long as a drop goes in a 1/50 s exposure, along its way: a gale slants it, it does not stretch it to metres)
    const vAll = Math.hypot(wx, speed, wz);
    const len = Math.min(0.5, sy * 0.04, (vAll / 50) * 1.1);
    const ux = (wx / vAll) * len, uy = (speed / vAll) * len, uz = (wz / vAll) * len;
    const swirl = world.stirrers?.some((s) => s.kind === 'hose');
    const { nx, nz, h, colTop } = world;
    for (let k = 0; k < n; k++) {
      const s0 = this.seed[k * 3];
      const s1 = this.seed[k * 3 + 1];
      const s2 = this.seed[k * 3 + 2];
      const fall = ((this.t * speed) / H + s2) % 1;
      const y = H * (1 - fall);
      const drift = (H - y) / speed;
      let x = ((((s0 * sx + wx * drift) % sx) + sx) % sx) + ox;
      let z = ((((s1 * sz + wz * drift) % sz) + sz) % sz) + oz;
      if (SH) {
        // (low down behind a wall: it fell its last metres out of the wind, so it stands back towards it)
        const c = Math.min(nx - 1, Math.floor(x / h)) + nx * Math.min(nz - 1, Math.floor(z / h));
        const f = SH[c] ?? 1;
        const Ht = world._shelter.lee[c] ?? 0;
        const above = y - (colTop ? (colTop[c] + 1) * h : 0);
        if (f < 0.95 && above < Ht * 1.3) {
          const back = ((1 - f) * Math.max(0, Ht * 1.3 - above)) / speed;
          x -= wx * back;
          z -= wz * back;
        }
      }
      // (a wind hose whirls it round: sim/stirrers.js)
      if (swirl) [x, z] = swirlPoint(world, x, y, z, drift, SW);
      const o = k * 6;
      // under a roof: this drop has already landed on it
      const cx = Math.min(nx - 1, Math.floor(x / h));
      const cz = Math.min(nz - 1, Math.floor(z / h));
      const off = cx < 0 || cz < 0 || x >= nx * h || z >= nz * h;
      const top = colTop && !off ? (colTop[cx + nx * cz] + 1) * h : -Infinity;
      if (y + oy < top || (RF && ((k * 0.618034) % 1) * rMax > RF[cx + nx * cz]) || (this.zoneSnow && this.zoneSnow(x, z) > 0.5)) {
        this.pos[o] = this.pos[o + 3] = x;
        this.pos[o + 1] = this.pos[o + 4] = -1000;
        this.pos[o + 2] = this.pos[o + 5] = z;
        continue;
      }
      this.pos[o] = x;
      this.pos[o + 1] = y + oy;
      this.pos[o + 2] = z;
      this.pos[o + 3] = x - ux;
      this.pos[o + 4] = y + oy + uy;
      this.pos[o + 5] = z - uz;
    }
    this.lines.geometry.setDrawRange(0, n * 2);
    this.attr.needsUpdate = true;
  }

  /**
   * The flakes: each carried by the air where it is, integrated frame by frame (its offset kept): the
   * weather's wind with its gusts eased in, slowed in the lee of what stands (sim/windShelter.js) and
   * curling there (the eddy behind a wall turns back on itself: flakes rising and wheeling in it), the
   * air's own where it is stirred (a hose, a rotor's downwash, a fire's draught: sim/airAt.js), a flutter
   * of their own. A new one at the top of its fall starts afresh.
   */
  updateFlakes(n, world, weather, dt = 1 / 60) {
    const [sx, sy, sz] = world.size;
    const H = sy * 1.2;
    const speed = 1.0;
    const wx = this.wx ?? 0, wz = this.wz ?? 0;
    const wU = Math.hypot(wx, wz);
    const { nx, nz, h, colTop } = world;
    const S = world.snow;
    const swirl = world.stirrers?.some((s) => s.kind === 'hose');
    const SH = wU > 0.5 ? windShelter(world, wx / wU, wz / wU) : null;
    const lee = SH ? world._shelter.lee : null;
    if (!this.fox || this.fox.length !== this.max) {
      this.fox = new Float32Array(this.max);
      this.foz = new Float32Array(this.max);
      this.fvy = new Float32Array(this.max);
      this.fph = new Float32Array(this.max).fill(-1);
    }
    const A = (this._air ??= {});
    const tick = (this._fk = ((this._fk ?? 0) + 1) & 7);
    const t = this.t;
    const step = Math.min(0.1, dt);
    for (let k = 0; k < n; k++) {
      // (the last flakes of the pool, so that sleet's drops and flakes are different ones)
      const q = this.max - 1 - k;
      const s0 = this.seed[q * 3];
      const s1 = this.seed[q * 3 + 1];
      const s2 = this.seed[q * 3 + 2];
      const fall = ((t * speed * (0.8 + 0.4 * s2)) / H + s2) % 1;
      // (a new fall: from the top again, its offset gone)
      if (fall < this.fph[q]) {
        this.fox[q] = this.foz[q] = this.fvy[q] = 0;
      }
      this.fph[q] = fall;
      const flutter = 0.25 * Math.sin(t * (1.3 + s0) + s1 * 40);
      let x0 = (((s0 * sx + this.fox[q]) % sx) + sx) % sx;
      let z0 = (((s1 * sz + this.foz[q]) % sz) + sz) % sz;
      let y = H * (1 - fall) + this.fvy[q];
      const cx = Math.min(nx - 1, Math.floor(x0 / h));
      const cz = Math.min(nz - 1, Math.floor(z0 / h));
      const c = cx + nx * cz;
      // the wind at it: the weather's, in a lee slowed and wheeling below the top of what shelters it
      let vx = wx, vz = wz, vy = 0;
      if (SH) {
        const f = SH[c], Ht = lee[c];
        const gy = colTop ? (colTop[c] + 1) * h : 0;
        if (f < 0.95 && y - gy < Ht * 1.3) {
          vx *= f;
          vz *= f;
          // (the eddy: back towards the wall near the ground, up along it, over with the wind on top)
          const e = (1 - f) * wU * 0.45;
          const r = Math.max(0.5, Ht);
          const a = ((y - gy) / r) * Math.PI + s2 * 6.28;
          vx -= (wx / wU) * e * Math.cos(a);
          vz -= (wz / wU) * e * Math.cos(a);
          vy = e * 0.8 * Math.sin(a + t * 0.7);
        }
      }
      // the air's own where it is stirred (sampled now and then: an eighth of the flakes a frame)
      if ((q & 7) === tick) {
        airAt(world, [x0, y, z0], A);
        this.fair ??= new Float32Array(this.max * 3);
        const stirred = A.inside && Math.hypot(A.vx, A.vz) > Math.hypot(vx, vz) + 1;
        this.fair[q * 3] = stirred ? A.vx : NaN;
        this.fair[q * 3 + 1] = stirred ? A.vy : 0;
        this.fair[q * 3 + 2] = stirred ? A.vz : 0;
      }
      if (this.fair && this.fair[q * 3] === this.fair[q * 3]) {
        vx = this.fair[q * 3];
        vz = this.fair[q * 3 + 2];
        vy += this.fair[q * 3 + 1];
      }
      this.fox[q] += vx * step;
      this.foz[q] += vz * step;
      this.fvy[q] = Math.max(-H, Math.min(H, this.fvy[q] + vy * step));
      let x = x0 + flutter, z = z0 + flutter * 0.7;
      if (swirl) [x, z] = swirlPoint(world, x, y, z, H * fall, SW);
      let top = colTop ? (colTop[cx + nx * cz] + 1) * h : 0;
      const st = S?.surfaceAt(x, z);
      if (st != null) top = Math.max(top, st);
      const o = q * 3;
      this.fpos[o] = x;
      this.fpos[o + 1] = y < top || (this.zoneSnow && this.zoneSnow(x, z) <= 0.5) || (world.rainField && world.zoneDT && world.rainField[cx + nx * cz] <= 0) ? -1000 : y;
      this.fpos[o + 2] = z;
    }
    this.flakes.geometry.setDrawRange(this.max - n, n);
    this.fattr.needsUpdate = true;
  }
}
