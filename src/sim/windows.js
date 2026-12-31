import { gravityAt } from './gravity.js';
import { timeRateAt } from './timeZones.js';
import { windowLayout, paneAt, insideOutline } from './windowShape.js';
import { MATERIALS, MAT } from './materials.js';
import { F_FALLING, F_LIQUID } from './world.js';
import { impact } from './impact.js';
const GV = [0, -9.81, 0]; // (a gravity zone's pull: sim/gravity.js)

/**
 * Windows (PLAN2 D, library/models/window.json): their panes, broken by the glass they are of.
 *
 *  - A pane breaks when its glass does (a blast, a round, a stone, the heat: the voxels of it
 *    knocked loose) or at its time (params.breakAt): all of that pane at once, as glass does.
 *  - float glass: long shards (a few cm to a quarter metre); tempered: it bursts into small cubes
 *    (~1 cm); stained: the pieces between the lead came; laminated: it crazes (a web of cracks)
 *    and stays in its frame, holding the air out still.
 *  - The shards fly from the side it was hit, fall (a big flat one sails a little), bounce and
 *    skitter and come to rest on what is under them: each landing an impact (sim/impact.js: its
 *    sound from the shard's size and speed and what it lands on: audio/physics.js).
 * w.windows: [{ params, owner, origin, across, out, layout, panes: [{ vox, broken, crazed }] }];
 * w.shards: [{ p, v, rot, spin, size, kind (shard | cube | piece), colour, rest }].
 */
export const SHARD_KINDS = {
  float: { kind: 'shard', perM2: 22, min: 6, max: 40, size: [0.04, 0.26], bounce: 0.15, speed: 1.6 },
  tempered: { kind: 'cube', perM2: 380, min: 40, max: 420, size: [0.007, 0.014], bounce: 0.3, speed: 2.4 },
  stained: { kind: 'piece', perM2: 90, min: 10, max: 140, size: [0.03, 0.08], bounce: 0.12, speed: 1.2 },
};
export const MAX_SHARDS = 4000;
const THICK = 0.005; // m of glass
const RHO = 2500;

/** The windows found in the world: their panes and the voxels of each (once, at the start). */
export function initWindows(w) {
  if (!w.windows?.length || w.windowsReady) return;
  w.windowsReady = true;
  w.windowVox = new Map();
  const byOwner = new Map(w.windows.map((W, k) => [W.owner, k]));
  for (const W of w.windows) {
    W.layout = windowLayout(W.params);
    W.panes = W.layout.panes.map((q) => ({ ...q, vox: [], broken: false, crazed: false }));
  }
  const { nx, ny, h, mat, owner } = w;
  if (w.listDirty) w.rebuildLists();
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    const wi = byOwner.get(owner[i]);
    if (wi == null || mat[i] !== MAT.glass) continue;
    const W = w.windows[wi];
    const x = ((i % nx) + 0.5) * h, y = ((Math.floor(i / nx) % ny) + 0.5) * h, z = (Math.floor(i / (nx * ny)) + 0.5) * h;
    const d = [x - W.origin[0], y - W.origin[1], z - W.origin[2]];
    const u = d[0] * W.across[0] + d[2] * W.across[2];
    let pk = paneAt(W.layout, W.params, u, d[1]);
    if (pk < 0) pk = nearestPane(W, u, d[1]);
    W.panes[pk].vox.push(i);
    w.windowVox.set(i, [wi, pk]);
  }
}

function nearestPane(W, u, v) {
  let best = 0, bd = Infinity;
  W.panes.forEach((q, k) => {
    const d = Math.hypot(u - (q.u0 + q.u1) / 2, v - (q.v0 + q.v1) / 2);
    if (d < bd) (bd = d), (best = k);
  });
  return best;
}

const rnd = (w) => ((w.shardSeed = ((w.shardSeed ?? 9) * 16807) % 2147483647) / 2147483647);

/** A point of the window in the world: u across, v up, s out of it. */
function at(W, u, v, s = 0) {
  return [W.origin[0] + W.across[0] * u + W.out[0] * s, W.origin[1] + v, W.origin[2] + W.across[2] * u + W.out[2] * s];
}

/**
 * Pane k of window wi breaks: hit from `side` (+1: from in front (its out side), -1 behind), with
 * the speed of what hit it. Its glass goes, its shards fly; laminated: it crazes and stays.
 */
export function breakPane(sim, wi, k, { side = 1, speed = 4, at: hitAt = null } = {}) {
  const w = sim.world;
  const W = w.windows[wi];
  const P = W.panes[k];
  if (!P || P.broken) return null;
  const type = W.params.glass;
  const mid = P.sector ? [0, W.params.height / 2] : [(P.u0 + P.u1) / 2, (P.v0 + P.v1) / 2];
  const centre = at(W, mid[0], mid[1]);
  const area = Math.max(0.02, P.vox.length * w.h * w.h || (P.u1 - P.u0) * (P.v1 - P.v0));
  const noise = { pos: centre, mass: Math.min(20, area * THICK * RHO), velocity: [-W.out[0] * side * speed, 0, -W.out[2] * side * speed], materials: ['glass', 'glass'], kind: 'shatter', name: `window (${type})`, radius: 0.05, size: Math.sqrt(area), effects: { crush: false, damage: false, knock: false, shockwave: false } };
  if (type === 'laminated') {
    // (the interlayer holds it: a web of cracks round where it was struck; it stays, and keeps the air out)
    if (P.crazed) return null;
    P.crazed = { u: hitAt?.[0] ?? mid[0], v: hitAt?.[1] ?? mid[1], seed: Math.floor(rnd(w) * 1e6) };
    for (const i of P.vox) w.flags[i] &= ~F_FALLING;
    impact(sim, { ...noise, mass: noise.mass * 0.4 });
    W.version = (W.version ?? 0) + 1;
    return { crazed: true };
  }
  P.broken = true;
  for (const i of P.vox) {
    w.windowVox.delete(i);
    if (w.mat[i] === MAT.glass) w.clearVoxel(i);
  }
  impact(sim, noise);
  const K = SHARD_KINDS[type] ?? SHARD_KINDS.float;
  const n = Math.round(Math.min(K.max, Math.max(K.min, area * K.perM2)));
  const S = (w.shards ??= []);
  for (let j = 0; j < n; j++) {
    // a point of the pane (inside its outline)
    let u = 0, v = 0;
    for (let t = 0; t < 12; t++) {
      u = P.sector ? (rnd(w) - 0.5) * W.params.width : P.u0 + rnd(w) * (P.u1 - P.u0);
      v = P.sector ? rnd(w) * W.params.height : P.v0 + rnd(w) * (P.v1 - P.v0);
      if (insideOutline(W.params, u, v) && (!P.sector || paneAt(W.layout, W.params, u, v) === k)) break;
    }
    const size = K.size[0] + (K.size[1] - K.size[0]) * rnd(w) ** 1.6;
    // away from the blow (most), some back towards it; down
    const out = -side * (0.3 + rnd(w)) * K.speed * Math.min(2, speed / 4);
    const lat = (rnd(w) - 0.5) * K.speed;
    if (S.length >= MAX_SHARDS) {
      const r = S.findIndex((q) => q.rest);
      S.splice(r >= 0 ? r : 0, 1);
    }
    S.push({
      p: at(W, u, v, -side * 0.01),
      v: [W.out[0] * out + W.across[0] * lat, (rnd(w) - 0.3) * 1.2, W.out[2] * out + W.across[2] * lat],
      rot: [rnd(w) * 6.3, rnd(w) * 6.3, rnd(w) * 6.3],
      spin: [(rnd(w) - 0.5) * 20, (rnd(w) - 0.5) * 20, (rnd(w) - 0.5) * 20],
      size, kind: K.kind, bounce: K.bounce, colour: P.colour ?? null, shape: Math.floor(rnd(w) * 4), rest: false, age: 0,
      mass: K.kind === 'cube' ? RHO * size ** 3 : RHO * size * size * 0.5 * THICK,
    });
  }
  W.version = (W.version ?? 0) + 1;
  w.windowsVersion = (w.windowsVersion ?? 0) + 1;
  return { shards: n };
}

/** The window glass among voxels knocked loose: its panes break (the rest of the list goes on). */
export function catchWindowGlass(sim, loose) {
  const w = sim.world;
  if (!w.windowVox?.size) return loose;
  const out = [];
  for (const i of loose) {
    const hit = w.windowVox.get(i);
    if (!hit) {
      if (w.mat[i]) out.push(i);
      continue;
    }
    breakPane(sim, hit[0], hit[1], { side: 1, speed: 5 });
  }
  return out.filter((i) => w.mat[i]);
}

/** A voxel's material and whether a shard rests on it (not the windows' own glass, not liquid). */
function solidAt(w, x, y, z) {
  const h = w.h;
  const ix = Math.floor(x / h), iy = Math.floor(y / h), iz = Math.floor(z / h);
  if (ix < 0 || iz < 0 || ix >= w.nx || iz >= w.nz || iy >= w.ny) return 0;
  if (iy < 0) return MAT.soil;
  const i = ix + w.nx * (iy + w.ny * iz);
  const m = w.mat[i];
  if (!m || w.flags[i] & F_LIQUID || m === MAT.leaves || m === MAT.needles || m === MAT.grass) return 0;
  return m;
}

/** The lying shards by cell (0.5 m), rebuilt when they change. */
export function lyingGrid(w) {
  const v = w.windowsVersion ?? 0;
  if (w.shardGrid && w.shardGridV === v && w.shardGridN === w.shards.length) return w.shardGrid;
  const G = new Map();
  for (const q of w.shards) {
    if (!q.rest) continue;
    const k = Math.floor(q.p[0] * 2) + ',' + Math.floor(q.p[2] * 2);
    let L = G.get(k);
    if (!L) G.set(k, (L = []));
    L.push(q);
  }
  w.shardGrid = G;
  w.shardGridV = v;
  w.shardGridN = w.shards.length;
  return G;
}
export function lyingNear(G, p, r) {
  const out = [];
  for (let a = Math.floor((p[0] - r) * 2); a <= Math.floor((p[0] + r) * 2); a++)
    for (let b = Math.floor((p[2] - r) * 2); b <= Math.floor((p[2] + r) * 2); b++)
      for (const q of G.get(a + ',' + b) ?? []) if (Math.hypot(q.p[0] - p[0], q.p[2] - p[2]) < r + q.size / 2 && Math.abs(q.p[1] - p[1]) < 0.25) out.push(q);
  return out;
}

/** The lying shards within r of p (on the ground, at its height): the one grid, for whoever steps or rolls on them (sim/glassHurt.js, sim/tyres.js). */
export function shardsNear(w, p, r) {
  if (!w.shards?.length) return [];
  const G = lyingGrid(w);
  return G.size ? lyingNear(G, p, r) : [];
}

/** Every step: the windows' timers, the shards flying, landing, lying. */
export function stepWindows(sim, dt) {
  const w = sim.world;
  if (!w.windows?.length && !w.shards?.length) return;
  initWindows(w);
  const t = w.time ?? 0;
  // (a pane that breaks by itself at its time: one pane after another, as a crack runs)
  w.windows?.forEach((W, wi) => {
    const T = W.params.breakAt;
    if (!(T >= 0) || t < T) return;
    const k = W.panes.findIndex((q) => !q.broken && !q.crazed);
    if (k < 0) return;
    if (t >= T + k * 0.12) breakPane(sim, wi, k, { side: -1, speed: 6 }); // (struck from inside: it falls out)
  });
  const S = w.shards;
  if (!S?.length) return;
  const h = w.h;
  let budget = (w.shardSoundBudget = Math.min(30, (w.shardSoundBudget ?? 30) + dt * 60));
  const steps = Math.max(1, Math.ceil(dt / 0.02));
  const ddt0 = dt / steps;
  for (const q of S) {
    if (q.rest) continue;
    // (in a time zone: its own step, sim/timeZones.js; hung in stasis)
    const ddt = w.timeZones ? ddt0 * timeRateAt(w, q.p) : ddt0;
    q.age += ddt * steps;
    for (let s = 0; s < steps && !q.rest; s++) {
      if (w.gravityZones) {
        gravityAt(w, q.p, GV);
        for (let e = 0; e < 3; e++) q.v[e] += GV[e] * ddt;
      } else q.v[1] -= 9.81 * ddt;
      // (a big flat shard sails: the air holds it back more)
      const drag = q.kind === 'cube' ? 0.05 : Math.min(2.5, 0.2 + q.size * 6);
      for (let e = 0; e < 3; e++) q.v[e] *= 1 - Math.min(0.5, drag * ddt);
      const nx0 = q.p[0] + q.v[0] * ddt, ny0 = q.p[1] + q.v[1] * ddt, nz0 = q.p[2] + q.v[2] * ddt;
      // into a wall: bounce off it sideways
      if (solidAt(w, nx0, q.p[1], q.p[2])) q.v[0] *= -0.3;
      if (solidAt(w, q.p[0], q.p[1], nz0)) q.v[2] *= -0.3;
      const m = solidAt(w, q.p[0] + q.v[0] * ddt, ny0, q.p[2] + q.v[2] * ddt);
      if (m && q.v[1] < 0) {
        // landing on the top of what is under it
        const top = (Math.floor(ny0 / h) + 1) * h;
        const vy = -q.v[1];
        if (vy > 0.6 && budget >= 1) {
          budget -= 1;
          impact(sim, { pos: [q.p[0], top, q.p[2]], mass: q.mass, velocity: q.v.slice(), materials: ['glass', MATERIALS[m].name], kind: 'shard', name: 'glass shard', radius: q.size / 2, size: q.size, sizeA: q.size, effects: { crush: false, damage: false, knock: false, shockwave: false } });
        }
        q.p[1] = top + 0.002;
        q.v[1] = vy * q.bounce;
        q.v[0] *= 0.45;
        q.v[2] *= 0.45;
        q.spin = q.spin.map((x) => x * 0.4);
        if (Math.hypot(q.v[0], q.v[1], q.v[2]) < 0.35) {
          q.rest = true;
          q.v = [0, 0, 0];
          // (it lies flat, on whichever face)
          q.rot[0] = (q.rot[0] % 0.2) - 0.1;
          q.rot[2] = (q.rot[2] % 0.2) - 0.1;
          w.windowsVersion = (w.windowsVersion ?? 0) + 1;
        }
        continue;
      }
      q.p[0] = nx0;
      q.p[1] = ny0;
      q.p[2] = nz0;
      for (let e = 0; e < 3; e++) q.rot[e] += q.spin[e] * ddt;
      if (q.p[1] < -5) q.rest = true;
    }
    // (out of the world: gone)
    if (q.p[0] < 0 || q.p[2] < 0 || q.p[0] > w.size[0] || q.p[2] > w.size[2] || q.p[1] > w.size[1] + 5) q.gone = true;
  }
  if (S.some((q) => q.gone)) w.shards = S.filter((q) => !q.gone);
  w.shardSoundBudget = budget;
}
