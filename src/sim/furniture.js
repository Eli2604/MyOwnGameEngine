import { Box, Compound, cylinderHull } from '../physics/shapes.js';
import { enableRigidBodies } from '../physics/simPhysics.js';
import { MATERIALS, MAT, cpAt } from './materials.js';
import { F_BURNING } from './world.js';
import { stand } from './acts.js';
import { spotsOf } from '../models/furniturePieces.js';
import { radiantSources } from './farRadiation.js';
import { cursor } from './events.js';
import { simRandom } from './rng.js';

/**
 * The furniture as rigid bodies (PLAN2 K): every piece a model gives (built.furniture, the
 * catalogue in models/furniturePieces.js: chairs, sofas, tables, lamps, bookshelves and their
 * books, vases, plants, a TV, beds, the kitchen's pots, plates and glasses) is a body of the
 * simulation's rigid-body world (physics/simPhysics.js: one world with the debris and the
 * vehicles), a compound of its parts' boxes (a round part an eight-sided hull: a vase rolls),
 * its mass from its parts' materials and volumes, its friction and bounce from the material it
 * stands on (physics/materials.js). render/furniture.js draws it.
 *
 *  - Asleep from the start, where it stands: it costs nothing until something touches it (a
 *    moving body, a blast, a car, a man walking into it, the floor under it burnt away). Then it
 *    falls, slides, tips over its centre of mass, stacks (books on the shelves, a vase on the
 *    table, the TV on its stand), and sleeps again when it is still.
 *  - People push it: a man walking into a piece shoves it (a force by how far he is into it and
 *    how fast, up to ~300 N for you or a man running, ~70 N for one walking calmly, at his hips' height or its top: a light tall thing tips, a heavy low
 *    one slides). He is not stopped by it (people walk the voxels).
 *  - Glass and china break: a hit whose speed change (the impulse over its mass, or the closing
 *    speed) is past its threshold (glass 2.6 m/s, china 3 m/s; twice that onto something soft:
 *    foam, fabric, a rug, leaves, soil) shatters it: the body goes, its shards fly (sim/windows.js
 *    w.shards: drawn, bouncing, heard), the glass-break sound. A blast near it breaks it too. A
 *    lamp's bulb breaks in a hard knock or when it falls over (its light goes out); a TV's screen
 *    cracks.
 *  - It burns, coupled to the fire through the air grid. Each combustible part keeps its own
 *    surface temperature, fuel and char. Where the part is now (the body's pose: it moves with
 *    it) it reads the air cell's gas temperature, flames and radiation, and heats by convection
 *    from it (a flame's gas at up to ~900 °C) and by the radiation arriving; at its material's
 *    ignition temperature it catches. Burning, it pyrolyses at its material's rate over its
 *    exposed surface, faster the hotter it is, and puts its heat into the air cell(s) where it
 *    is (heat, radiation, flames, its smoke and the oxygen it uses: the sources the voxel fire's
 *    air takes, as a burning chunk in flight does, physics/chunkFire.js), so the fire grows,
 *    spreads to the walls, the curtains and the next piece the way it would from voxels, and a
 *    burning chair kicked across the room carries its fire along. Its parts heat each other; it
 *    chars (darker, the char shown); a charred seat is not sat on. When most of its fuel is gone,
 *    or what holds it up has burnt through, it collapses: the body goes and its remains drop as
 *    embers into the grid where it stood (charcoal voxels, burning, hot: from there on the voxel
 *    fire's), what stood on it woken to fall.
 *  - Seats and beds come from the body's pose (world.seats, world.beds): their point and facing
 *    move with it, and a piece knocked over (its up axis more than ~30° off), burning or charred
 *    is not used (sim/acts.js seatNear passes it over; who sits on it when it goes over or is
 *    knocked away gets up: stand).
 *
 * The cost: asleep, a piece is a box in the broadphase (no contacts, no integration); its fire is
 * looked at four times a second by one air cell at its middle (warm air, flames or radiation near
 * it: then step by step). A house of ~150 bodies all asleep adds well under a millisecond a step
 * (test/furniture.test.js prints the table).
 *
 *   initFurniture(sim)                  the bodies of world.furniture (createSimulation does it)
 *   stepFurniture(sim, dt)              each step (sim/simulation.js, after the rigid bodies)
 *   pushPiece(sim, P, F, at, dt)        a force F (N) at the world point `at` for dt (s)
 *   igniteFurniture(sim, p, r, mats?)   set alight the combustible parts within r of p
 *   breakPiece(sim, P, why)             shatter a glass / china piece now
 *   furnitureSpot(w, p, what, r)        the nearest usable seat or bed: a resident's place
 *   pieceUp(P)                          how upright it stands (its up axis' y)
 */

export const FURNITURE_GROUP = 1 << 8;
export const BREAK = { glass: 2.6, china: 3.0 };
const SOFT = new Set(['foam', 'fabric', 'leaves', 'soil', 'grass', 'mud', 'snow', 'paper', 'pages', 'cotton', 'polyester', 'ash', 'water']);
const RAD_FRACTION = 0.3;
const UPRIGHT = 0.85; // a seat's up axis' y at least this (~30°)

/* ------------------------------------------------------------------ bodies */

function partShape(q) {
  return q.round ? cylinderHull(Math.max(0.005, q.s[0]), Math.max(0.003, q.s[1]), 8) : new Box(Math.max(0.003, q.s[0]), Math.max(0.003, q.s[1]), Math.max(0.003, q.s[2]));
}

/** The body of one piece (spec: { kind, def, p, yaw }), asleep where it stands. */
function makeBody(sim, P) {
  const parts = P.def.parts;
  const children = parts.map((q) => {
    const M = MATERIALS[MAT[q.material]] ?? { density: 500 };
    // (a part's own fill: a carcass of boards, a shade of thin fabric, a hollow pot)
    return { shape: partShape(q), pos: q.c, density: Math.max(5, M.density * (q.fill ?? 1)) };
  });
  const shape = new Compound(children);
  // its friction and bounce: of what it stands on (its lowest part)
  let low = parts[0];
  for (const q of parts) if (q.c[1] - q.s[1] < low.c[1] - low.s[1]) low = q;
  const half = P.yaw / 2;
  const body = sim.rigid.physics.createBody({
    shape, position: [P.p[0], P.p[1] + 0.002, P.p[2]], quaternion: [0, Math.sin(half), 0, Math.cos(half)],
    material: low.material, group: FURNITURE_GROUP, linearDamping: 0.05, angularDamping: 0.12, userData: { furniture: P },
  });
  // (light things bounce little: a book does not hop about a shelf)
  body.restitution = Math.min(body.restitution, 0.2);
  body.sleeping = true;
  body.sleepTime = 0;
  return body;
}

/** The parts' state: temperature, fuel, char (each combustible part its own). */
function partState(P, Tamb) {
  return P.def.parts.map((q) => {
    const M = MATERIALS[MAT[q.material]] ?? MATERIALS[0];
    const V = 8 * q.s[0] * q.s[1] * q.s[2];
    const mass = Math.max(1e-4, M.density * (q.fill ?? 1) * V);
    const area = 8 * (q.s[0] * q.s[1] + q.s[1] * q.s[2] + q.s[0] * q.s[2]);
    // its thermal inertia: the heat capacity behind each m² of its surface, to the depth the heat
    // soaks in, √(α·t) (foam and fabric ~5 mm of a light stuff, wood ~3 mm of a dense one), or
    // half of a thin part (a lampshade, a plaid)
    const alpha = (M.conductivity ?? 0.1) / Math.max(1, M.density * M.specificHeat);
    const depth = Math.min(0.01, Math.max(5e-4, Math.sqrt(alpha * SOAK)));
    const cm = Math.min(M.density * depth, mass / Math.max(1e-6, 0.5 * area));
    return { M, mass, area, cm, T: Tamb, fuel: M.combustible ? 1 : 0, char: 0, burning: false, combustible: !!M.combustible };
  });
}

/** A piece's footprint and height in the world as placed: [x0, z0, x1, z1, top]. */
function footprint(P) {
  const c = Math.cos(P.yaw), s = Math.sin(P.yaw);
  const f = [Infinity, Infinity, -Infinity, -Infinity, 0];
  for (const q of P.def.parts) {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const x = q.c[0] + sx * q.s[0], z = q.c[2] + sz * q.s[2];
        const X = P.p[0] + c * x + s * z, Z = P.p[2] - s * x + c * z;
        f[0] = Math.min(f[0], X);
        f[1] = Math.min(f[1], Z);
        f[2] = Math.max(f[2], X);
        f[3] = Math.max(f[3], Z);
      }
    f[4] = Math.max(f[4], q.c[1] + q.s[1]);
  }
  return f;
}

/**
 * Each piece set down on what is under it: the voxels' top under its footprint (a rug, a step,
 * a floor a voxel higher than the model's), or the piece it was put on (lifted with it): it starts
 * at rest, not in them.
 */
function settle(w) {
  const h = w.h;
  const feet = w.furniture.map(footprint);
  const feet0 = feet.map((F) => F.slice());
  w.furniture.forEach((P, k) => {
    const F = feet[k];
    // (on or in another piece, one placed before it: a vase on a table, a book on a shelf: as
    // much as that one was moved)
    let on = null;
    for (let j = 0; j < k; j++) {
      const G = feet0[j], Q = w.furniture[j];
      const y0 = Q.p[1] - Q.lift0;
      if (P.p[1] > y0 + 0.01 && P.p[1] < y0 + G[4] + 0.03 && P.p[0] > G[0] && P.p[0] < G[2] && P.p[2] > G[1] && P.p[2] < G[3]) on = Q;
    }
    if (on) {
      P.lift0 = on.lift0;
      P.p = [P.p[0] + on.shift0[0], P.p[1] + on.lift0, P.p[2] + on.shift0[1]];
      // (and out of what it alone reaches: a TV on its stand in a curtain)
      const Fs = [F[0] + on.shift0[0], F[1] + on.shift0[1], F[2] + on.shift0[0], F[3] + on.shift0[1], F[4]];
      const own = outOfWalls(w, P, Fs);
      P.shift0 = [on.shift0[0] + own[0], on.shift0[1] + own[1]];
      P.p[0] += own[0];
      P.p[2] += own[1];
      return;
    }
    // out of a wall it was put into (a model's wall face half a voxel off where the grid has it)
    P.shift0 = outOfWalls(w, P, F);
    P.p = [P.p[0] + P.shift0[0], P.p[1], P.p[2] + P.shift0[1]];
    F[0] += P.shift0[0];
    F[2] += P.shift0[0];
    F[1] += P.shift0[1];
    F[3] += P.shift0[1];
    let top = -Infinity;
    for (let x = F[0] + h * 0.25; x < F[2]; x += h * 0.5)
      for (let z = F[1] + h * 0.25; z < F[3]; z += h * 0.5)
        for (let y = P.p[1] + 0.2; y > P.p[1] - h * 1.3; y -= h) {
          const i = w.voxelAt(x, y - h * 0.5, z);
          if (i >= 0 && w.mat[i]) {
            // (a surface: open above it; not a wall it stands against)
            const up = w.voxelAt(x, y + h * 0.5, z);
            if (up >= 0 && !w.mat[up]) top = Math.max(top, Math.floor((y - h * 0.5) / h) * h + h);
            break;
          }
        }
    // (up onto it, or down to it if it is a little lower: a worktop a voxel off the model's)
    const lift = top > -Infinity && Math.abs(top - P.p[1]) > 0.003 ? top - P.p[1] : 0;
    P.lift0 = lift;
    P.p = [P.p[0], P.p[1] + lift, P.p[2]];
  });
}

/**
 * How far to move a piece (footprint F) across the floor to be out of the walls round it: each
 * side of its footprint looked at, the cells of a wall standing in it (over its height, above the
 * floor) give the depth it is in; out by that (at most 35 cm: a curtain and a wall, and not when both sides are in).
 */
function outOfWalls(w, P, F) {
  const h = w.h;
  const y0 = P.p[1] + 0.06, y1 = P.p[1] + Math.max(0.1, Math.min(F[4], 1.6));
  // (the strip of the footprint from u to its edge e along axis a: any solid cell in it?)
  const solidAt = (a, u) => {
    // (across the strip, off its ends by most of a voxel: the wall along the other side is that side's)
    const m = Math.min(h * 0.6 + 0.02, (a === 0 ? F[3] - F[1] : F[2] - F[0]) * 0.3);
    const [lo, hi] = a === 0 ? [F[1] + m, F[3] - m] : [F[0] + m, F[2] - m];
    for (let y = y0; y < y1; y += h)
      for (let v = lo; v <= hi; v += h * 0.5) {
        const i = a === 0 ? w.voxelAt(u, y, v) : w.voxelAt(v, y, u);
        if (i >= 0 && w.mat[i]) return true;
      }
    return false;
  };
  const depth = (a, side) => {
    // from its edge inwards, cell by cell, while the cells are solid: how deep
    const e = side > 0 ? F[a === 0 ? 2 : 3] : F[a === 0 ? 0 : 1];
    let d = 0;
    for (let k = 0; k < 4; k++) {
      const u = e - side * (d + 1e-4);
      if (!solidAt(a, u)) break;
      const cell = Math.floor(u / h) * h;
      d = side > 0 ? e - cell : cell + h - e;
    }
    return d > 0.35 ? 0 : d;
  };
  const out = [0, 0];
  for (const a of [0, 1]) {
    const dp = depth(a, 1), dn = depth(a, -1);
    if (dp > 0 && dn > 0) continue;
    out[a] = dp > 0 ? -(dp + 0.004) : dn > 0 ? dn + 0.004 : 0;
  }
  return out;
}

/** Make the bodies of world.furniture (the rigid bodies on: physics/simPhysics.js). */
export function initFurniture(sim) {
  const w = sim.world;
  if (!w.furniture?.length || w.furnitureReady) return;
  enableRigidBodies(sim);
  settle(w);
  const Tamb = w.ambient ?? 15;
  w.seats ??= [];
  w.beds ??= [];
  w.furniture.forEach((P, k) => {
    P.id = k;
    P.state = 'ok';
    P.body = makeBody(sim, P);
    P.parts = partState(P, Tamb);
    P.mass = P.body.mass;
    P.burning = false;
    P.warm = 0;
    // (its footprint's diameter: how tall its flame stands for its heat release)
    const fp = footprint(P);
    P.D = Math.sqrt((4 * Math.max(0.01, (fp[2] - fp[0]) * (fp[3] - fp[1]))) / Math.PI);
    P.maxT = Tamb;
    P.lit = !!P.def.light && P.on !== false;
    // (its seats and bed: made with the world, models/voxelizer.js; here if it was not)
    if (!P.seats) {
      const sp = spotsOf(P);
      P.seats = sp.seats;
      w.seats.push(...sp.seats);
      if (sp.bed) w.beds.push((P.bedSpot = sp.bed));
    }
    syncPose(P);
  });
  w.furnitureReady = true;
  w.furnitureStats = { pieces: w.furniture.length, broken: 0, collapsed: 0, burning: 0, hrr: 0, pushes: 0, awake: 0 };
  sim.rigid.physics.onImpact((e) => onImpact(sim, e));
}

/* ------------------------------------------------------------------ the pose: seats, beds, lights */

const _p = [0, 0, 0];
/** How upright a piece stands: its up axis' y (1 upright, 0 on its side, −1 upside down). */
export const pieceUp = (P) => P.body.R[4];

function syncPose(P) {
  const b = P.body;
  const R = b.R;
  const up = R[4];
  const hot = P.parts.some((q) => q.burning || q.char > 0.35);
  for (const s of P.seats) {
    b.shapeToWorld(s.local.p, s.p);
    const f = s.local.facing;
    s.facing[0] = R[0] * f[0] + R[1] * f[1] + R[2] * f[2];
    s.facing[1] = 0;
    s.facing[2] = R[6] * f[0] + R[7] * f[1] + R[8] * f[2];
    const l = Math.hypot(s.facing[0], s.facing[2]) || 1;
    s.facing[0] /= l;
    s.facing[2] /= l;
    s.usable = P.state === 'ok' && up > UPRIGHT && !hot;
  }
  if (P.bedSpot) {
    const B = P.def.bed;
    const head = b.shapeToWorld(B.head, [0, 0, 0]), foot = b.shapeToWorld(B.foot, [0, 0, 0]);
    const d = [foot[0] - head[0], foot[2] - head[2]];
    const L = Math.hypot(d[0], d[1]) || 1;
    // (the sleeper's root at his hips: ~0.95 m from the head of the bed, on the mattress; facing its foot)
    P.bedSpot.p = [head[0] + (d[0] / L) * 0.7, Math.max(head[1], foot[1]), head[2] + (d[1] / L) * 0.7];
    P.bedSpot.yaw = Math.atan2(d[0], d[1]);
    P.bedSpot.usable = P.state === 'ok' && up > UPRIGHT && !hot;
  }
  if (P.def.light) P.lightAt = b.shapeToWorld(P.def.light.p, P.lightAt ?? [0, 0, 0]);
}

/* ------------------------------------------------------------------ impacts: breaking */

function onImpact(sim, e) {
  for (const [B, other] of [[e.a, 0], [e.b, 1]]) {
    const P = B?.userData?.furniture;
    if (!P || P.state !== 'ok') continue;
    // (the other's material: e.materials is [a's, b's]; the world's cell when a is the grid)
    const om = e.materials?.[other === 0 ? 1 : 0] ?? 'concrete';
    const soft = SOFT.has(om) ? 2 : 1;
    const dv = Math.max(e.speed ?? 0, (e.impulse ?? 0) / Math.max(1e-3, P.body.mass));
    const brk = P.def.breaks;
    if (brk && dv > BREAK[brk] * soft) (P.toBreak ??= { why: 'impact', speed: dv, at: e.point });
    if (P.lit && dv > 2.5 * soft) P.bulbOut = 'knock';
    if (P.def.screen != null && !P.cracked && dv > 3.5 * soft) P.crack = true;
  }
}

/** Shatter a glass or china piece: the body gone, its shards flying, its sound. */
export function breakPiece(sim, P, why = 'impact') {
  const w = sim.world;
  if (P.state !== 'ok') return;
  const b = P.body;
  const glass = P.def.breaks === 'glass';
  const c = b.pos.slice();
  P.state = 'broken';
  P.brokenBy = why;
  P.lit = false;
  // the shards: from its china or glass parts, flying on with its velocity and spread out
  const S = (w.shards ??= []);
  const brittle = P.def.parts.filter((q) => q.material === 'ceramic' || q.material === 'glass');
  const size = brittle.reduce((a, q) => a + q.s[0] * q.s[1] * 8, 0);
  const n = Math.max(5, Math.min(26, Math.round(size * 900)));
  const rnd = sim.rigid.physics.rng;
  const col = brittle[0]?.color ?? [0.9, 0.9, 0.9];
  for (let k = 0; k < n; k++) {
    const sz = 0.01 + rnd() * (glass ? 0.05 : 0.04);
    S.push({
      p: [c[0] + (rnd() - 0.5) * 0.1, c[1] + rnd() * 0.08, c[2] + (rnd() - 0.5) * 0.1],
      v: [b.vel[0] * 0.5 + (rnd() - 0.5) * 2.2, Math.abs(b.vel[1]) * 0.2 + rnd() * 1.4, b.vel[2] * 0.5 + (rnd() - 0.5) * 2.2],
      rot: [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3], spin: [(rnd() - 0.5) * 20, (rnd() - 0.5) * 20, (rnd() - 0.5) * 20],
      size: sz, kind: glass ? 'shard' : 'piece', bounce: 0.15, colour: glass ? null : col, shape: Math.floor(rnd() * 4), rest: false, age: 0,
      mass: (glass ? 2500 : 2300) * sz * sz * 0.004,
    });
  }
  w.events.push(glass ? { type: 'glass', pos: c, time: w.time, name: `${P.def.label} shattered` } : { type: 'impact', kind: 'shatter', pos: c, time: w.time, energy: 40, mass: P.mass, speed: 5, materials: ['ceramic', 'ceramic'], size: 0.3, sizeA: 0.05, radius: 0.02, name: `${P.def.label} shattered` });
  w.noises?.push({ p: c, loud: 18, time: w.time, kind: 'glass' });
  // a pot's earth spills: a few voxels of soil where it lies
  if (P.def.parts.some((q) => q.material === 'soil')) spill(w, c, MAT.soil, 3);
  // glassware with a liquid in it (a lab's: models/furniturePieces.js flask, beaker, reagent): it splashes
  // and leaves a stain of its colour on the floor under it (a decal, render/blood.js draws it)
  if (P.def.liquid) spillLiquid(sim, c, b.vel, P.def.liquid);
  removePiece(sim, P);
  w.furnitureStats.broken++;
}

/** A liquid spilt at c (a broken flask): drops thrown on with its velocity, a stain on the floor below it. */
function spillLiquid(sim, c, vel, colour) {
  const w = sim.world;
  const rnd = sim.rigid?.physics?.rng ?? simRandom;
  (w.drops ??= []);
  for (let k = 0; k < 8; k++) w.drops.push({ p: c.slice(), v: [vel[0] * 0.4 + (rnd() - 0.5) * 1.6, 0.5 + rnd() * 1.2, vel[2] * 0.4 + (rnd() - 0.5) * 1.6], life: 1.5, colour });
  // the floor under it: the first solid voxel down
  let y = c[1];
  for (; y > 0; y -= w.h) {
    const i = w.voxelAt(c[0], y - w.h * 0.5, c[2]);
    if (i >= 0 && w.mat[i]) break;
  }
  const p = [c[0] + vel[0] * 0.08, Math.floor(y / w.h) * w.h + 0.002, c[2] + vel[2] * 0.08];
  const r = 0.12 + rnd() * 0.12;
  (w.decals ??= []).push({ p, n: [0, 1, 0], r, kind: 'hole', t: w.time, seed: rnd(), tone: colour.map((v) => v * 0.7), spill: true });
  w.decalVersion = (w.decalVersion ?? 0) + 1;
  (w.spills ??= []).push({ p, r, colour, t: w.time });
  w.events.push({ type: 'spill', pos: p.slice(), time: w.time, name: 'a chemical spilt' });
}

function spill(w, c, m, n) {
  const h = w.h;
  for (let k = 0; k < n; k++) {
    const x = c[0] + ((k % 3) - 1) * h, z = c[2] + (Math.floor(k / 3) - 0.5) * h;
    for (let y = c[1] + h; y > 0; y -= h) {
      const i = w.voxelAt(x, y - h, z);
      if (i >= 0 && w.mat[i]) {
        const j = w.voxelAt(x, y, z);
        if (j >= 0 && !w.mat[j]) w.setVoxel(j, m, { density: 0.6 });
        break;
      }
    }
  }
  w.derivedDirty = true;
}

/** The body out of the world (broken, collapsed): what stood on it woken, its seats gone. */
function removePiece(sim, P) {
  const b = P.body;
  const bb = b.aabb.slice();
  sim.rigid.physics.removeBody(b);
  for (const s of P.seats) {
    s.usable = false;
    if (s.by) unseat(sim, s);
  }
  if (P.bedSpot) P.bedSpot.usable = false;
  wakeAround(sim.world, bb);
}

function wakeAround(w, bb) {
  for (const Q of w.furniture) {
    if (Q.state !== 'ok') continue;
    const a = Q.body.aabb;
    if (a[0] < bb[3] + 0.05 && a[3] > bb[0] - 0.05 && a[2] < bb[5] + 0.05 && a[5] > bb[2] - 0.05 && a[1] < bb[4] + 0.1 && a[4] > bb[1] - 0.05) Q.body.wake();
  }
}

function unseat(sim, s) {
  const e = s.by;
  if (e?.seated === s) stand(sim, e);
  else if (e?.act?.kind === 'sit') {
    // (on his way to it: he gives it up)
    e.act = null;
    e.actTask = null;
    e.anim = 'idle';
  }
  s.by = null;
  s.at = null;
}

/* ------------------------------------------------------------------ people pushing */

const PERSON_R = 0.28;
/** A force F (N, world) on piece P at world point `at` for dt s (an impulse now: it wakes). */
export function pushPiece(sim, P, F, at, dt) {
  if (P.state !== 'ok') return;
  P.body.applyImpulse([F[0] * dt, F[1] * dt, F[2] * dt], at);
}

function people(sim) {
  const w = sim.world;
  const out = [];
  for (const e of w.enemies ?? []) if (e?.p && !e.dead && !e.seated && !e.aboard) out.push(e);
  const pl = sim.ai?.player;
  if (pl?.p && !pl.dead && !pl.inCar) out.push(pl);
  return out;
}

function pushByPeople(sim, dt) {
  const w = sim.world;
  const prev = (w._furnPeople ??= new WeakMap());
  for (const e of people(sim)) {
    const was = prev.get(e);
    const p = e.p;
    prev.set(e, [p[0], p[1], p[2]]);
    if (!was || !(dt > 0)) continue;
    const vx = (p[0] - was[0]) / dt, vz = (p[2] - was[2]) / dt;
    const sp = Math.hypot(vx, vz);
    // (a man standing still does not shove; one teleported far is not walking into anything)
    if (sp < 0.2 || sp > 12) continue;
    for (const P of w.furniture) {
      // (not the chair he is going to sit on: he goes round it to its front)
      // (nor one who walks round things with care: a voyage's crew in a tavern, its locals: src/world/transport/sea/ashore.js)
      if (P.state !== 'ok' || e.careful || (e.act?.kind === 'sit' && P.seats.some((s) => s.by === e))) continue;
      const a = P.body.aabb;
      if (p[1] + 1.7 < a[1] || p[1] + 0.05 > a[4]) continue;
      // the nearest point of its box to him (across the floor)
      const cx = Math.min(a[3], Math.max(a[0], p[0])), cz = Math.min(a[5], Math.max(a[2], p[2]));
      const dx = cx - p[0], dz = cz - p[2];
      const d = Math.hypot(dx, dz);
      if (d >= PERSON_R) continue;
      // (into it: from him to it; inside its box: the way he walks)
      const nx = d > 1e-4 ? dx / d : vx / sp, nz = d > 1e-4 ? dz / d : vz / sp;
      const into = vx * nx + vz * nz;
      if (into <= 0) continue;
      // (you, or a man running, barge into it; one walking calmly about the house only brushes
      // what stands on the floor: ~70 N, a chair slides a little, a table stays, and what is on
      // the table is left alone: the people walk through things, not round them)
      const barge = e.player || sp > 2.5;
      if (!barge && a[1] > p[1] + 0.15) continue;
      let F = Math.min(barge ? 300 : 70, 1800 * (PERSON_R - d) + 120 * into);
      // (no faster than he goes: a light thing is carried along, not flung)
      const vn = P.body.vel[0] * nx + P.body.vel[2] * nz;
      F = Math.min(F, (P.mass * Math.max(0, into * 1.1 - vn)) / dt);
      if (F <= 0) continue;
      const y = Math.min(a[4] - 0.02, Math.max(a[1] + 0.02, p[1] + 0.9));
      pushPiece(sim, P, [nx * F, 0, nz * F], [cx, y, cz], dt);
      w.furnitureStats.pushes++;
    }
  }
}

/* ------------------------------------------------------------------ fire */

const airAt = (w, x, y, z) => {
  const ax = Math.floor(x / w.ah), ay = Math.floor(y / w.ah), az = Math.floor(z / w.ah);
  return ax >= 0 && ay >= 0 && az >= 0 && ax < w.anx && ay < w.any && az < w.anz ? w.airIdx(ax, ay, az) : -1;
};

/** Set alight the combustible parts of the pieces within r of p (a match, a torch, a burning brand). */
export function igniteFurniture(sim, p, r, materials = null) {
  const w = sim.world;
  let n = 0;
  for (const P of w.furniture ?? []) {
    if (P.state !== 'ok' || !P.parts) continue;
    P.def.parts.forEach((q, k) => {
      const S = P.parts[k];
      if (!S.combustible || S.fuel <= 0) return;
      if (materials && !materials.includes(MAT[q.material]) && !materials.includes(q.material)) return;
      // (how far p is from the part's box: in the piece's own frame)
      const l = P.body.toLocal(p, _p);
      const off = P.body.shapeOffset;
      let d2 = 0;
      for (let a = 0; a < 3; a++) {
        const e = Math.abs(l[a] - off[a] - q.c[a]) - q.s[a];
        if (e > 0) d2 += e * e;
      }
      if (d2 > r * r) return;
      S.T = Math.max(S.T, S.M.ignitionTemp + 100);
      S.burning = true;
      S.front = Math.max(S.front ?? 0, 0.05);
      P.maxT = Math.max(P.maxT ?? 0, S.T);
      n++;
    });
    if (P.parts.some((S) => S.burning)) (P.burning = true), (P.warm = 2);
  }
  return n;
}

/* ------------------------------------------------------------------ the heat a piece takes in */

const SIGMA = 5.67e-8;
const H_CONV = 12; // W/(m²·K): the gas round a part to its surface (natural convection, a slow plume)
const R_MIN = 0.6; // m: nearer than this a flame is no point (its own size: the near field has it)
const SMOKE_K = 1000; // m²/kg: what a kg of smoke (its soot) in the way absorbs of the heat radiation
const GAS_K = 0.1; // 1/m: hot combustion gas' own absorption (its CO₂ and water vapour)
const SOAK = 60; // s: the heat of a surface soaks in √(α·t) deep over this (its thermal penetration)
const WARM_FLUX = 1000; // W/m² arriving at a piece: below it nothing it is made of is near catching
const BASE = 0.35; // share of a part's flame's heat put where it burns; the rest up its flame

/**
 * A flame's irradiance (W/m²) at d m from it as a point source: χr·Q / (4π d²), of heat release
 * Q W of which the share χr is radiated (0.3: sooty flames, as the voxel fire's). Nearer than
 * R_MIN the flame is not a point; there it is the near field's (sim/air.js's blurred radiation).
 */
export function pointSourceFlux(Q, d, chi = RAD_FRACTION) {
  const r = Math.max(R_MIN, d);
  return (chi * Q) / (4 * Math.PI * r * r);
}

/**
 * What the hot layer under a ceiling radiates down onto a surface at (x, y, z) (W/m², net of the
 * room's ambient): the air column over it marched up cell by cell to the ceiling, each cell giving
 * εσ(T⁴ − Ta⁴) through what is below it, its emissivity from its smoke (its soot: SMOKE_K per kg)
 * and the hot gas' own; at the ceiling, its surface through all of it. A 1D slab: the layer is
 * wide and the surface sees all of it (its slant paths ~1.5 times the vertical).
 */
export function layerFlux(w, x, y, z) {
  const { ah, anx, any, anz } = w;
  const ax = Math.floor(x / ah), az = Math.floor(z / ah);
  if (ax < 0 || az < 0 || ax >= anx || az >= anz) return 0;
  const Ta = w.ambient ?? 15;
  const TaK4 = (Ta + 273.15) ** 4;
  const V = ah * ah * ah;
  let tau = 1, E = 0;
  for (let ay = Math.max(0, Math.floor(y / ah)); ay < any; ay++) {
    const a = w.airIdx(ax, ay, az);
    // the ceiling: the first solid voxel over it (a floor of thin boards too: the air grid's
    // occupancy is low there, but nothing radiates through it); its surface through all below
    let ceil = -1;
    for (let vy = ay * ah + w.h * 0.5; vy < (ay + 1) * ah && ceil < 0; vy += w.h) {
      if (vy < y) continue;
      const i = w.voxelAt(x, vy, z);
      if (i >= 0 && w.mat[i]) ceil = i;
    }
    if (ceil >= 0) {
      E += tau * 0.9 * SIGMA * ((w.temp[ceil] + 273.15) ** 4 - TaK4);
      break;
    }
    const T = w.airT[a];
    if (T < Ta + 20 && !(w.smoke[a] > 1e-6)) continue; // (fresh air: neither gives nor takes)
    const k = (SMOKE_K * w.smoke[a]) / V + (T > Ta + 50 ? GAS_K : 0);
    const em = 1 - Math.exp(-k * ah * 1.5);
    E += tau * em * SIGMA * ((T + 273.15) ** 4 - TaK4);
    tau *= 1 - em;
    if (tau < 0.01) break;
  }
  return E > 0 ? E : 0;
}

/**
 * Whether the way from p to the flame s (d m) is clear of solid voxels (a wall, a pane, a floor
 * of boards): marched in voxel steps, the first 10 cm (what it stands on, against) and the last
 * 30 cm (the flame's own surface: what burns) not counted.
 */
function clearPath(w, p, s, d) {
  const h = w.h;
  const n = Math.floor((d - 0.4) / h);
  if (n < 1) return true;
  const ux = (s.x - p[0]) / d, uy = (s.y - p[1]) / d, uz = (s.z - p[2]) / d;
  for (let k = 0; k <= n; k++) {
    const t = 0.1 + k * h;
    const i = w.voxelAt(p[0] + ux * t, p[1] + uy * t, p[2] + uz * t);
    if (i >= 0 && w.mat[i]) return false;
  }
  return true;
}

const _faces = new Float64Array(6);
/**
 * The radiation arriving at the most exposed face of a box at p, its axes R's columns (a body's
 * rotation), its top at height top (W/m²): each flame of the fire (sim/farRadiation.js's sources:
 * the voxel fire's and the burning furniture's, blocks of ~1.2 m) a point source on each face by
 * its cosine, shaded by what is solid in the way (a wall: the next room gets none of it); the hot
 * layer over it on its upward faces.
 */
export function irradiance(w, p, R, top) {
  const F = _faces.fill(0);
  for (const s of radiantSources(w)) {
    const dx = s.x - p[0], dy = s.y - p[1], dz = s.z - p[2];
    const d = Math.hypot(dx, dy, dz) || 1e-6;
    let e = pointSourceFlux(s.P, d, 1);
    if (e < 50) continue;
    if (!clearPath(w, p, s, d)) continue;
    if (!(e > 0)) continue;
    const ux = dx / d, uy = dy / d, uz = dz / d;
    for (let k = 0; k < 3; k++) {
      const c = ux * R[k] + uy * R[3 + k] + uz * R[6 + k];
      if (c > 0) F[2 * k] += e * c;
      else F[2 * k + 1] -= e * c;
    }
  }
  const L = layerFlux(w, p[0], top, p[2]);
  if (L > 0)
    for (let k = 0; k < 3; k++) {
      const c = R[3 + k];
      if (c > 0) F[2 * k] += L * c;
      else F[2 * k + 1] -= L * c;
    }
  let E = 0;
  for (let k = 0; k < 6; k++) if (F[k] > E) E = F[k];
  return E;
}

/**
 * The flame's height over a burning piece (m): Heskestad's L = 0.235·Q^(2/5) − 1.02·D (Q its heat
 * release in kW, D its footprint's diameter), at least a cell.
 */
export const flameHeight = (Q, D, ah = 0.2) => Math.max(ah, 0.235 * Math.max(0, Q / 1e3) ** 0.4 - 1.02 * D);

/** Whether anything round the piece heats it: warm gas, flames or radiation at its middle; radiation from a flame or the hot layer onto it. */
function warmth(w, P) {
  const b = P.body;
  const a = airAt(w, b.pos[0], b.pos[1], b.pos[2]);
  if (a < 0) return false;
  const Ta = w.ambient ?? 15;
  if (w.airT[a] > Ta + 25 || w.flame[a] > 0.01 || (w.radField?.[a] ?? 0) > 1500) return true;
  P.qr = irradiance(w, b.pos, b.R, b.aabb[4]);
  return P.qr > WARM_FLUX;
}

/** One cell's share q (W) of a piece's flame: its heat, radiation, flame and smoke into the air. */
function deposit(sim, a, q, M, dt) {
  const w = sim.world;
  // what its flame radiates (the blurred near field from here; and further out, as one of the
  // fire's radiant sources: sim/farRadiation.js); the rest is the hot gas of its flame and plume
  // (its surface at its burning temperature, what its flame gives back to it goes out with them)
  w.airQ[a] += q * (1 - RAD_FRACTION);
  w.radSrc[a] += q * RAD_FRACTION;
  w.flameAcc[a] += q;
  const share = sim.airShare ?? 1;
  const sm = (q * (dt) * (M.smokeYield ?? 0.01)) / (M.heatOfCombustion || 1) / share;
  if (sm > 0) {
    const sc = M.smokeColor ?? [0.3, 0.3, 0.3];
    w.smoke[a] += sm;
    w.smokeR[a] += sm * sc[0];
    w.smokeG[a] += sm * sc[1];
    w.smokeB[a] += sm * sc[2];
  }
}

/**
 * q W into the open cells round air cell c across (±r cells in x and z, at its height): a flame
 * is as wide as what burns, not one cell (all of it in one would only be clipped at the air's
 * hottest, sim/air.js MAX_AIR_T, and lost).
 */
function spread(sim, c, q, M, dt, r) {
  const w = sim.world;
  const { anx, any, anz, occ } = w;
  const ax = c % anx, az = Math.floor(c / (anx * any));
  const S = anx * any;
  const ring = _ring;
  ring.length = 0;
  for (let dz = -r; dz <= r; dz++)
    for (let dx = -r; dx <= r; dx++) {
      const x = ax + dx, z = az + dz;
      if (x < 0 || z < 0 || x >= anx || z >= anz) continue;
      const b = c + dx + dz * S;
      if (occ[b] < 0.5) ring.push(b);
    }
  if (!ring.length) ring.push(c);
  const per = q / ring.length;
  for (const b of ring) deposit(sim, b, per, M, dt);
}
const _ring = [];

/** Whether air cell a holds any solid voxel (a floor of thin boards: little occupancy, still a ceiling). */
function solidIn(w, a) {
  const { anx, any, nx, ny, nz, mat } = w;
  const ax = a % anx, ay = Math.floor(a / anx) % any, az = Math.floor(a / (anx * any));
  for (let z = 2 * az; z < Math.min(nz, 2 * az + 2); z++)
    for (let y = 2 * ay; y < Math.min(ny, 2 * ay + 2); y++)
      for (let x = 2 * ax; x < Math.min(nx, 2 * ax + 2); x++) if (mat[x + nx * (y + ny * z)]) return true;
  return false;
}

/**
 * A part's flame of q W (this step's share) from air cell a: BASE of it where it burns, the rest
 * spread up the n cells of its flame over it (each level 3 cells across); stopped by a ceiling,
 * what is left spreads along under it (the flame turned along the ceiling, 5 cells across).
 */
function flameUp(sim, a, q, n, M, dt) {
  const w = sim.world;
  const { anx, any, occ } = w;
  if (n < 1) return spread(sim, a, q, M, dt, 1);
  spread(sim, a, q * BASE, M, dt, 1);
  const up = (q * (1 - BASE)) / n;
  let c = a;
  for (let j = 0; j < n; j++) {
    const ay = Math.floor(c / anx) % any;
    const nxt = ay + 1 < any ? c + anx : -1;
    if (nxt < 0 || occ[nxt] > 0.5 || solidIn(w, nxt)) return spread(sim, c, up * (n - j), M, dt, 2);
    c = nxt;
    spread(sim, c, up, M, dt, 1);
  }
}

/** One step of a piece's fire: each part's heat, burning, char; what it gives the air. */
function stepPieceFire(sim, P, dt, look) {
  const w = sim.world;
  const b = P.body;
  const R = b.R;
  const share = sim.airShare ?? 1;
  const Ta = w.ambient ?? 15;
  const TaK4 = (Ta + 273.15) ** 4;
  const parts = P.def.parts;
  // its flame's height (by its heat release last step): the cells its flame's heat goes up
  const nUp = P.burning ? Math.round(flameHeight(P.hrr ?? 0, P.D ?? 0.5, w.ah) / w.ah) : 0;
  let burning = 0, Q = 0, qr = 0;
  for (let k = 0; k < parts.length; k++) {
    const q = parts[k], S = P.parts[k];
    if (!S.combustible) continue;
    const M = S.M;
    // where it is: up to three points along its longest side (a sofa's base over several cells)
    const ax = q.s[0] >= q.s[2] ? 0 : 2;
    const n = Math.min(3, Math.max(1, Math.round((2 * q.s[ax]) / (w.ah * 1.5))));
    let Tg = 0, rad = 0;
    const cells = [];
    for (let j = 0; j < n; j++) {
      const off = n === 1 ? 0 : ((j / (n - 1)) * 2 - 1) * q.s[ax] * 0.6;
      const l = [q.c[0] + (ax === 0 ? off : 0), q.c[1], q.c[2] + (ax === 2 ? off : 0)];
      const c = b.shapeToWorld(l, _p);
      let a = airAt(w, c[0], c[1], c[2]);
      // (a cell half floor: what the air model has there is partly the room under it, through
      // a floor of thin boards; the one over it is this room's)
      if (a >= 0 && w.occ[a] >= 0.5 && a + w.anx < w.NA && w.occ[a + w.anx] < 0.5) a += w.anx;
      cells.push(a);
      if (a < 0) {
        Tg += Ta;
        continue;
      }
      // (in a flame its gas is the flame's: up to ~900 °C where the cell is all flame)
      Tg += Math.max(w.airT[a], 900 * Math.min(1, w.flame[a] * 1.5));
      rad += w.radField?.[a] ?? 0;
    }
    Tg /= n;
    rad /= n;
    // the radiation onto its most exposed face: the flames' and the hot layer's (looked at four
    // times a second: the sources change once a second), at least the near field's (half of it
    // on a face: it comes from all round)
    if (look || S.Ef === undefined) {
      const c = b.shapeToWorld(q.c, [0, 0, 0]);
      const top = c[1] + Math.abs(R[3]) * q.s[0] + Math.abs(R[4]) * q.s[1] + Math.abs(R[5]) * q.s[2];
      S.Ef = irradiance(w, c, R, top);
    }
    const E = Math.max(S.Ef, 0.5 * rad);
    if (E > qr) qr = E;
    // its surface's heat capacity per m² (to its penetration depth, or half a thin part)
    const Cs = Math.max(1e-3, S.cm * cpAt(MAT[q.material], S.T) * S.area);
    // its surface's heat balance (W/m²): the gas round it, the radiation it takes in, what it
    // radiates away (a material's piloted ignition: where these balance at its ignition
    // temperature is its critical heat flux, ~9 kW/m² for wood, ~8 for foam)
    const eps = M.emissivity ?? 0.9;
    let qin = S.area * (H_CONV * (Tg - S.T) + eps * E - eps * SIGMA * ((S.T + 273.15) ** 4 - TaK4));
    if (S.burning) {
      const res = M.residue ?? 0;
      const fuel0 = S.mass * (1 - res);
      // (the oxygen it draws: the best of the air round it, its cells and the one over it: a
      // flame on a piece pulls its air in from round it)
      let o2 = 0;
      for (const a of cells) if (a >= 0) o2 = Math.max(o2, w.o2[a], w.o2[Math.min(w.NA - 1, a + w.anx)] ?? 0);
      if (o2 < 0.1 || S.fuel <= 0) S.burning = false;
      else {
        // the flame spreads over it from where it caught (upholstery ~3 cm/s, wood ~1 cm/s)
        const v = M.burnRate > 0.01 ? 0.03 : 0.01;
        S.front = Math.min(1, (S.front ?? 0.05) + (v * dt) / Math.sqrt(Math.max(0.01, S.area / 2)));
        let tf = 0.6 + (S.T - M.ignitionTemp) / 500;
        tf = Math.min(1.2, Math.max(0.3, tf)) * Math.min(1, (o2 - 0.1) / 0.06) * S.front;
        // (the surface burning at a time: a quarter of its box's, the flame front over a piece:
        // a three-seat foam sofa peaks at ~1–3 MW, as furniture calorimeter tests give)
        const Ab = S.area * 0.25;
        let dm = M.burnTime > 0 ? (fuel0 / M.burnTime) * tf * dt : M.burnRate * Ab * tf * dt;
        dm = Math.min(dm, S.fuel * fuel0);
        S.fuel -= dm / Math.max(1e-9, fuel0);
        const qw = (dm * M.heatOfCombustion) / Math.max(dt, 1e-6);
        Q += qw;
        burning++;
        // its own flame keeps its surface burning-hot
        S.T = Math.min(M.maxBurnTemp ?? 900, Math.max(S.T, M.ignitionTemp + 100) + (qw * (M.selfHeating ?? 0.3) * dt) / Cs * 0.05);
        qin = 0;
        const per = (qw * share) / cells.length;
        for (const a of cells) if (a >= 0) flameUp(sim, a, per, nUp, M, dt);
        for (const a of cells) if (a >= 0) sim.consumeO2Near?.(a, per, dt);
        S.char = Math.max(S.char, 0.5 + 0.5 * (1 - S.fuel)); // (its burning surface black)
        // the parts next to it heat up (and catch)
        for (let j = 0; j < parts.length; j++) {
          if (j === k || !P.parts[j].combustible || P.parts[j].burning) continue;
          const o = parts[j];
          const gap = Math.max(Math.abs(o.c[0] - q.c[0]) - o.s[0] - q.s[0], Math.abs(o.c[1] - q.c[1]) - o.s[1] - q.s[1], Math.abs(o.c[2] - q.c[2]) - o.s[2] - q.s[2]);
          if (gap > 0.05) continue;
          const T2 = P.parts[j];
          const C2 = Math.max(1e-3, T2.cm * T2.area * cpAt(MAT[o.material], T2.T));
          T2.T = Math.min(T2.M.maxBurnTemp ?? 900, T2.T + (qw * 0.04 * dt) / C2);
        }
      }
    }
    if (!S.burning) {
      // heating (or cooling) by what it takes in
      const dT = (qin * dt) / Cs;
      S.T += Math.abs(dT) > Math.abs(Tg - S.T) + 50 ? Math.sign(dT) * (Math.abs(Tg - S.T) + 50) : dT;
      if (S.T > 160 && M.combustible) S.char = Math.max(S.char, Math.min(0.3, (S.T - 160) / 400)); // (scorched)
      // piloted: at its ignition temperature it catches (the flames and the burning brands of a
      // room on fire light the gases it gives off)
      if (S.fuel > 0 && S.T >= M.ignitionTemp) {
        S.burning = true;
        S.front = Math.max(S.front ?? 0, 0.05);
      }
    }
  }
  if (burning > 0 && P.ignitedAt == null) P.ignitedAt = w.time;
  P.burning = burning > 0;
  P.hrr = Q;
  P.qr = qr;
  P.maxT = P.parts.reduce((m, S) => (S.combustible && S.T > m ? S.T : m), -Infinity);
  // burnt through: most of its fuel gone, or what holds it up (its lowest combustible parts)
  let f0 = 0, f1 = 0, feet = false;
  for (let k = 0; k < parts.length; k++) {
    const S = P.parts[k];
    if (!S.combustible) continue;
    f0 += S.mass;
    f1 += S.mass * S.fuel;
    if (parts[k].c[1] - parts[k].s[1] < 0.05 && S.fuel < 0.25 && S.char > 0.8) feet = true;
  }
  if (f0 > 0 && (f1 / f0 < 0.3 || feet)) collapse(sim, P);
}

/** Burnt through: the body gone, its remains dropped into the grid as embers where it stood. */
function collapse(sim, P) {
  const w = sim.world, h = w.h;
  const b = P.body;
  const placed = [];
  P.def.parts.forEach((q, k) => {
    const S = P.parts[k];
    // what is left of it: the char of what burnt, the rest as it is (a steel frame, a china foot)
    const V = 8 * q.s[0] * q.s[1] * q.s[2] * (q.fill ?? 1);
    const left = S.combustible ? V * Math.max(0.05, S.fuel * 0.6 + (S.M.residue ?? 0.05)) : V;
    let n = Math.min(60, Math.round(left / h ** 3));
    if (n < 1) n = S.combustible || V > h ** 3 * 0.3 ? 1 : 0;
    const m = S.combustible ? MAT.charcoal : MAT[q.material] ?? MAT.charcoal;
    const c = b.shapeToWorld(q.c, [0, 0, 0]);
    // its footprint (its box as it lies now, across the floor)
    const r = Math.max(h * 0.5, Math.min(1.2, Math.max(q.s[0], q.s[2])));
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n;
      const ang = t * 7.3 + k;
      const x = c[0] + Math.cos(ang) * r * Math.sqrt(t), z = c[2] + Math.sin(ang) * r * Math.sqrt(t);
      const i = dropCell(w, x, c[1] + h, z);
      if (i < 0) continue;
      w.setVoxel(i, m, { temp: S.burning ? 650 : Math.max(w.ambient ?? 15, S.T), density: 0.8, color: S.combustible ? [0.12, 0.1, 0.08] : q.color });
      if (S.combustible && (S.burning || S.T > 300)) {
        w.flags[i] |= F_BURNING;
        w.skin[i] = 700;
      }
      w.char[i] = S.combustible ? 1 : 0;
      placed.push(i);
    }
  });
  P.state = 'collapsed';
  P.burning = false;
  P.lit = false;
  w.derivedDirty = true;
  w.events.push({ type: 'collapse', pos: b.pos.slice(), time: w.time, name: `${P.def.label} burnt through and collapsed` });
  removePiece(sim, P);
  w.furnitureStats.collapsed++;
  return placed;
}

/** The empty cell lowest on the heap at (x, z) from y down: on the first solid below. */
function dropCell(w, x, y, z) {
  const h = w.h;
  if (x < 0 || z < 0 || x >= w.size[0] || z >= w.size[2]) return -1;
  for (let yy = Math.min(y, w.size[1] - h); yy > 0; yy -= h) {
    const i = w.voxelAt(x, yy, z);
    const j = w.voxelAt(x, yy - h, z);
    if (i >= 0 && !w.mat[i] && (j < 0 || w.mat[j])) return i;
  }
  return -1;
}

/* ------------------------------------------------------------------ the step */

/** Each step: breaks, people's shoves, the poses (seats, beds, lights), the fire, the support. */
export function stepFurniture(sim, dt) {
  const w = sim.world;
  if (!w.furniture?.length) return;
  if (!w.furnitureReady) initFurniture(sim);
  const st = w.furnitureStats;
  // a blast near glass or china breaks it (its push on the bodies: physics/simPhysics.js explosion)
  for (const e of cursor(w, 'furniture', { from: 'now' }).read()) {
    if (e.type !== 'explosion') continue;
    const R = Math.max(2, (e.radius ?? 1) * 1.5);
    for (const P of w.furniture) {
      if (P.state !== 'ok') continue;
      const d = Math.hypot(P.body.pos[0] - e.pos[0], P.body.pos[1] - e.pos[1], P.body.pos[2] - e.pos[2]);
      if (d > R) continue;
      if (P.def.breaks) P.toBreak ??= { why: 'blast' };
      if (P.lit) P.bulbOut = 'blast';
      if (P.def.screen != null) P.crack = true;
    }
  }
  pushByPeople(sim, dt);
  st.awake = 0;
  st.burning = 0;
  st.hrr = 0;
  w.furnitureHot = [];
  const look = (w._furnLook = (w._furnLook ?? 0) + dt) >= 0.25;
  if (look) w._furnLook = 0;
  for (const P of w.furniture) {
    if (P.state !== 'ok') continue;
    if (P.toBreak) {
      breakPiece(sim, P, P.toBreak.why);
      continue;
    }
    const b = P.body;
    if (!b.sleeping) {
      st.awake++;
      syncPose(P);
      // a seat knocked away under the one sitting on it (or over): he gets up
      for (const s of P.seats) if (s.by && (!s.usable || (s.at && Math.hypot(s.p[0] - s.at[0], s.p[2] - s.at[2]) > 0.25))) unseat(sim, s);
      // a lamp that falls over: its bulb breaks
      if (P.lit && b.R[4] < 0.3) P.bulbOut = 'fall';
    }
    if (P.bulbOut && P.lit) {
      P.lit = false;
      w.events.push({ type: 'glass', pos: (P.lightAt ?? b.pos).slice(), time: w.time, name: 'a light bulb broken' });
    }
    P.bulbOut = null;
    if (P.crack && !P.cracked) {
      P.cracked = true;
      w.events.push({ type: 'glass', pos: b.pos.slice(), time: w.time, name: `${P.def.label}: its screen cracked` });
    }
    // fire: a look round it now and then; step by step while anything is hot
    if (look && !P.burning) P.warm = warmth(w, P) ? 2 : Math.max(0, P.warm - 0.25);
    if (P.burning || P.warm > 0 || P.maxT > (w.ambient ?? 15) + 40) {
      stepPieceFire(sim, P, dt, look);
      if (P.state !== 'ok') continue;
      if (P.burning) {
        st.burning++;
        st.hrr += P.hrr ?? 0;
        // (the air round it and up its flame awake: sim/activity.js)
        w.furnitureHot.push({ p: b.pos.slice(), r: Math.max(0.5, b.aabb[4] - b.aabb[1], flameHeight(P.hrr ?? 0, P.D ?? 0.5, w.ah)) + w.ah });
        if (b.sleeping) {
          // (its seats: not to be sat on while it burns; who sits there gets up)
          syncPose(P);
          for (const s of P.seats) if (s.by && !s.usable) unseat(sim, s);
        }
      }
    }
  }
  // the floor under a sleeping piece burnt or blown away: it wakes (and falls) — looked at when
  // the grid has changed, at most once a second
  if (w.geomVersion !== w._furnGeom && w.time - (w._furnSupportT ?? -9) > 1) {
    w._furnGeom = w.geomVersion;
    w._furnSupportT = w.time;
    checkSupport(sim);
  }
}

function checkSupport(sim) {
  const w = sim.world, h = w.h;
  for (const P of w.furniture) {
    if (P.state !== 'ok' || !P.body.sleeping) continue;
    const a = P.body.aabb;
    // (on another piece: held up by it, which is looked at itself)
    if (a[1] > h * 1.5 && w.furniture.some((Q) => Q !== P && Q.state === 'ok' && Q.body.aabb[4] > a[1] - 0.03 && Q.body.aabb[1] < a[1] && Q.body.aabb[0] < a[3] && Q.body.aabb[3] > a[0] && Q.body.aabb[2] < a[5] && Q.body.aabb[5] > a[2])) continue;
    let held = false;
    for (let x = a[0] + 0.01; x <= a[3] && !held; x += h)
      for (let z = a[2] + 0.01; z <= a[5] && !held; z += h) {
        const i = w.voxelAt(x, a[1] - h * 0.5, z);
        if (i < 0 || w.mat[i]) held = true;
      }
    if (!held) P.body.wake();
  }
}

/* ------------------------------------------------------------------ residents */

/**
 * The nearest usable seat (what: 'sit') or bed ('sleep') to p within r (across the floor; on its
 * floor: within 1.2 m up or down) that nobody else has: { p, facing?, yaw?, usable, by } or null.
 */
export function furnitureSpot(w, p, what, r = 3, who = null) {
  const list = what === 'sleep' ? w.beds : w.seats;
  let best = null, bd = r;
  for (const s of list ?? []) {
    if (!s.piece || !s.usable || (s.by && s.by !== who)) continue;
    if (Math.abs(s.p[1] - p[1] - (what === 'sleep' ? 0.6 : 0.47)) > 1.2) continue;
    const d = Math.hypot(s.p[0] - p[0], s.p[2] - p[2]);
    if (d < bd) (bd = d), (best = s);
  }
  return best;
}
