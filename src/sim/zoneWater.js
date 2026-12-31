import { MAT } from './materials.js';
import { gravityAt, footing } from './gravity.js';
import { timeRateAt } from './timeZones.js';
import { simRandom } from './rng.js';

/**
 * Water as drops and globes, for what the voxel water cannot do (sim/water.js keeps it in its
 * voxels, pulled down): it flies, it floats.
 *
 *  - Fountain jets (library/models/waterJet.json, w.waterJets): the water out of the nozzle as drops
 *    (w.waterDrops: { p, v, kg, age }), DROPS_PER_KG of them a kg, each on its own arc under the pull
 *    where it is (sim/gravity.js), at the time rate where it is (sim/timeZones.js: slow, the jet
 *    crawls; stasis, its drops hang). The pump takes what it throws out of the basin's water, down
 *    to BASIN_LOW full; below that the mains make up the rest, as a fountain's float valve does
 *    (a jet whose drops land outside its basin, in a sideways or a weightless zone, never runs
 *    dry). A drop back in the water gives it back; one that lands on anything else wets it
 *    (sim.addWater). Its speed out of the nozzle is for its height under the pull there (against
 *    the jet's way, at least JET_G_MIN: weightless it still leaves the nozzle, slowly); where it
 *    floats the air holds a drop back (DROP_DRAG): the stream slows and hangs over its basin.
 *  - A pond in a weightless or lifting zone (gravity.js footing 'float'): its top water lifts out as
 *    globes (w.globes: { p, v, r, kg }), up to GLOBE_RATE a second a zone, MAX_GLOBES in all: they
 *    drift slowly and wobble (they bump off what they meet), kept in their bay while they float
 *    (no higher than GLOBE_CEIL m over the water they rose from, turned back at the inner side of
 *    their zone's edge); where the pull comes back (a spell's zone ending) they fall again (into
 *    water: back in it; on the ground: they wet it, a splash).
 *
 * Drawn by render/zoneFx.js. Nothing is done with no jet, drop, globe or gravity zone.
 *
 *   stepZoneWater(sim, dt)
 */
export const DROPS_PER_KG = 12;
export const MAX_DROPS = 900;
export const GLOBE_RATE = 3;
export const MAX_GLOBES = 80;
/** The basin's fill the pump draws it down to (below it, the mains). */
export const BASIN_LOW = 0.8;
/** The least pull (m/s²) a jet's speed is reckoned for (weightless: it still leaves the nozzle). */
export const JET_G_MIN = 1.5;
/** The air holding a drop back where it floats (1/s). */
export const DROP_DRAG = 0.8;
/** How high over the water they rose from the globes drift at most (m). */
export const GLOBE_CEIL = 3;
const GV = [0, 0, 0];

function solidOrWater(w, p) {
  const i = w.voxelAt(p[0], p[1], p[2]);
  return i >= 0 && w.mat[i] ? i : -1;
}

/** Water back into the voxel water at i (its fill), or what is under it wetted. */
function giveBack(sim, i, kg) {
  const w = sim.world;
  const V = 1000 * w.h ** 3;
  if (w.mat[i] === MAT.water) {
    const room = Math.max(0, 1 - w.fuel[i]) * V;
    w.fuel[i] += Math.min(room, kg) / V;
    return;
  }
  sim.addWater?.(i, kg);
}

/** Take kg out of the basin's water (its top voxels), as the pump does: what it got. */
function draw(w, J, kg) {
  const V = 1000 * w.h ** 3;
  const B = J.basin;
  if (!B) return kg;
  J.cells ??= (() => {
    const out = [];
    const h = w.h;
    for (let x = B.c[0] - B.r; x <= B.c[0] + B.r; x += h)
      for (let z = B.c[2] - B.r; z <= B.c[2] + B.r; z += h)
        for (let y = B.c[1] + 0.3; y >= B.c[1] - 0.6; y -= h) {
          const i = w.voxelAt(x, y, z);
          if (i >= 0 && w.mat[i] === MAT.water) {
            out.push(i);
            break;
          }
        }
    return out;
  })();
  let got = 0;
  for (const i of J.cells) {
    if (got >= kg) break;
    if (w.mat[i] !== MAT.water) continue;
    const t = Math.min(kg - got, Math.max(0, w.fuel[i] - BASIN_LOW) * V);
    w.fuel[i] -= t / V;
    got += t;
  }
  return kg; // (what the basin could not give, the mains did)
}

/** The jet's speed out of the nozzle × this for the pull at it (it was made for its height under 9.81). */
function jetScale(w, J) {
  gravityAt(w, J.p, GV);
  const s = Math.hypot(J.v[0], J.v[1], J.v[2]) || 1;
  const against = -(GV[0] * J.v[0] + GV[1] * J.v[1] + GV[2] * J.v[2]) / s;
  return Math.sqrt(Math.max(JET_G_MIN, against) / 9.81);
}

/** Is p inside zone Z (a box or a sphere) by at least m? */
function insideBy(Z, p, m) {
  const P = Z.params;
  const dx = p[0] - Z.c[0], dy = p[1] - Z.c[1], dz = p[2] - Z.c[2];
  if (P.shape === 'sphere') return Math.hypot(dx, dy, dz) < P.width / 2 - m;
  const u = dx * Z.across[0] + dz * Z.across[2], v = -dx * Z.across[2] + dz * Z.across[0];
  return Math.abs(u) < P.width / 2 - m && Math.abs(dy) < P.height / 2 - m && Math.abs(v) < P.depth / 2 - m;
}

export function stepZoneWater(sim, dt) {
  const w = sim.world;
  const GZ = !!w.gravityZones?.length, TZ = !!w.timeZones?.length;
  const drops = (w.waterDrops ??= []);
  // the jets
  for (const J of w.waterJets ?? []) {
    if (J.on === false) continue;
    const r = TZ ? timeRateAt(w, J.p) : 1;
    const js = GZ ? jetScale(w, J) : 1;
    J.acc += J.rate * dt * r;
    const per = 1 / DROPS_PER_KG;
    while (J.acc >= per && drops.length < MAX_DROPS) {
      J.acc -= per;
      const kg = draw(w, J, per);
      if (kg <= 0) break;
      const s = 0.06 * Math.hypot(...J.v) * js;
      const v = [J.v[0] * js + (simRandom() - 0.5) * s, J.v[1] * js + (simRandom() - 0.5) * s, J.v[2] * js + (simRandom() - 0.5) * s];
      const k = simRandom() * dt * r; // (spread over the step)
      drops.push({ p: [J.p[0] + v[0] * k, J.p[1] + v[1] * k, J.p[2] + v[2] * k], v, kg, age: 0 });
    }
    if (J.acc > 1) J.acc = 1;
  }
  // the ponds in a weightless zone: globes lifting out
  if (GZ) liftGlobes(sim, dt);
  // the drops in flight
  if (drops.length) {
    let n = 0;
    for (const d of drops) {
      const ddt = TZ ? dt * timeRateAt(w, d.p) : dt;
      d.age += ddt;
      if (GZ) {
        gravityAt(w, d.p, GV);
        // (where it floats the air holds it back: the stream slows and hangs)
        const drag = Math.hypot(GV[0], GV[1], GV[2]) < JET_G_MIN ? Math.exp(-DROP_DRAG * ddt) : 1;
        for (let a = 0; a < 3; a++) d.v[a] = (d.v[a] + GV[a] * ddt) * drag;
      } else d.v[1] -= 9.81 * ddt;
      for (let a = 0; a < 3; a++) d.p[a] += d.v[a] * ddt;
      // (clear of its own nozzle first)
      const i = d.age > 0.1 ? solidOrWater(w, d.p) : -1;
      if (i >= 0 || d.p[1] < 0) {
        if (i >= 0) giveBack(sim, i, d.kg);
        continue;
      }
      if (d.age > 30 || d.p[0] < -5 || d.p[2] < -5 || d.p[0] > w.size[0] + 5 || d.p[2] > w.size[2] + 5 || d.p[1] > w.size[1] + 30) continue;
      drops[n++] = d;
    }
    drops.length = n;
  }
  // the globes drifting
  const G = w.globes;
  if (G?.length) {
    let n = 0;
    for (const g of G) {
      const ddt = TZ ? dt * timeRateAt(w, g.p) : dt;
      g.age = (g.age ?? 0) + ddt;
      gravityAt(w, g.p, GV);
      for (let a = 0; a < 3; a++) g.v[a] += GV[a] * ddt - g.v[a] * 0.05 * ddt;
      // kept in its bay while it floats: no higher than GLOBE_CEIL over its water, turned back at
      // the inner side of its zone's edge
      if (g.zone && footing(GV).kind === 'float') {
        if (g.p[1] > (g.y0 ?? g.p[1]) + GLOBE_CEIL && g.v[1] > 0) g.v[1] *= -0.5;
        const ahead = [g.p[0] + g.v[0] * 0.5, g.p[1], g.p[2] + g.v[2] * 0.5];
        if (w.gravityZones?.includes(g.zone) && !insideBy(g.zone, ahead, Math.max(0.3, g.zone.params.edge))) {
          if (g.v[0] * (g.p[0] - g.zone.c[0]) > 0) g.v[0] *= -0.5;
          if (g.v[2] * (g.p[2] - g.zone.c[2]) > 0) g.v[2] *= -0.5;
        }
      }
      const q = [g.p[0] + g.v[0] * ddt, g.p[1] + g.v[1] * ddt, g.p[2] + g.v[2] * ddt];
      const i = solidOrWater(w, q);
      if (i >= 0 || q[1] < 0) {
        const falling = footing(GV).kind !== 'float';
        if (falling || (i >= 0 && w.mat[i] === MAT.water && g.age > 3)) {
          if (i >= 0) giveBack(sim, i, g.kg);
          (w.events ??= []).push({ type: 'splash', pos: q, time: w.time ?? 0, size: g.r, name: 'a globe of water coming down' });
          continue;
        }
        for (let a = 0; a < 3; a++) g.v[a] *= -0.3;
      } else g.p = q;
      if (g.p[1] > w.size[1] + 40) continue;
      G[n++] = g;
    }
    G.length = n;
  }
}

/** Ponds under a weightless (or lifting) zone: their top water up as globes. */
function liftGlobes(sim, dt) {
  const w = sim.world;
  const G = (w.globes ??= []);
  const V = 1000 * w.h ** 3;
  const h = w.h;
  for (const Z of w.gravityZones) {
    if (G.length >= MAX_GLOBES) return;
    const P = Z.params;
    Z._globeAcc = (Z._globeAcc ?? 0) + GLOBE_RATE * dt * (Z.fade ?? 1);
    if (Z._globeAcc < 1) continue;
    Z._globeAcc -= 1;
    // a spot in it at random: its water's top there (the pull there lifts)
    const half = P.shape === 'sphere' ? P.width / 2 : Math.min(P.width, P.depth) / 2;
    for (let tries = 0; tries < 6; tries++) {
      const x = Z.c[0] + (simRandom() * 2 - 1) * half * 0.9;
      const z = Z.c[2] + (simRandom() * 2 - 1) * half * 0.9;
      const top = Z.c[1] + (P.shape === 'sphere' ? half : P.height / 2);
      const bot = Math.max(0, Z.c[1] - (P.shape === 'sphere' ? half : P.height / 2));
      let found = -1, fy = 0;
      for (let y = top; y >= bot; y -= h) {
        const i = w.voxelAt(x, y, z);
        if (i < 0 || !w.mat[i]) continue;
        if (w.mat[i] === MAT.water) (found = i), (fy = y);
        break;
      }
      if (found < 0) continue;
      const p = [x, fy + h, z];
      if (footing(gravityAt(w, p, GV)).kind !== 'float') continue;
      const kg = Math.min(w.fuel[found] * V, 0.5 + simRandom() * 3);
      if (kg <= 0.05) continue;
      w.fuel[found] -= kg / V;
      if (w.fuel[found] < 0.05) w.clearVoxel(found);
      // (lifting off slowly, a few cm a second: a drift, not a launch)
      G.push({ p, v: [(simRandom() - 0.5) * 0.2, 0.08 + simRandom() * 0.15 + GV[1] * 0.05, (simRandom() - 0.5) * 0.2], kg, r: Math.cbrt((3 * kg) / 1000 / (4 * Math.PI)), age: 0, y0: fy, zone: Z });
      break;
    }
  }
}
