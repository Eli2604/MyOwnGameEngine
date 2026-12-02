import { SEA_SPECIES } from '../models/seaLife.js';
import { waterColumn } from './seaLife.js';
import { emitSound } from '../ai/perception.js';
import { loudestAt, splashNear } from './fear.js';
import { lodOf } from './animals.js';

/**
 * Dolphins and whales (models/seaLife.js SEA_SPECIES dolphin, whale), part of the sea life
 * (sim/seaLife.js stepSea steps them; render/cetaceans.js draws them). w.marine.pods, w.marine.whales.
 *
 *  - The water they swim in (seaAt): the world's (sim/seaLife.js waterColumn), and out past its edge
 *    the open sea where the edge is water (the bottom falling away at 1 in 4, to 30 m): a whale has
 *    room there that a stretch of coast has not.
 *  - A pod of bottlenose dolphins is one record (its centre, its velocity, its heading, its mood)
 *    when it is far from the eye; within 150 m its dolphins are there each in its own right
 *    (pod.members), each holding a slot in the pod loosely (a chevron 1–3 m apart, weaving side to
 *    side and up and down on its own beat, kept apart from the next), driven by its flukes: the beat
 *    f ≈ 1.25·U/L + 0.3 Hz (a Strouhal number ~0.25 for an amplitude a fifth of its length).
 *  - They cruise 1–3 m under (at 2.2 m/s); each comes up to breathe every 30–90 s: the blowhole
 *    breaks the surface, a puff of spray and the chuff of the blow, a short roll over (head up,
 *    the back arching over, down again).
 *  - A few times a minute a dolphin leaps: down a little, then up at 6–8 m/s at the angle that
 *    takes it 1–3 m up (sin θ = √(2 g h) / v), out of the water on the ballistic arc (gravity
 *    alone: its velocity's horizontal part unchanged), its pitch following its velocity (nose up
 *    out, nose down in), into the water head first. Some spin about their length in the air; some
 *    breach, coming down on the side (flat: a big splash).
 *  - At the exit and the re-entry a splash (splashAt): the crown of drops (render/cetaceans.js),
 *    foam, rings spreading on the surface (w.splashRings: render/waterOptics.js wSplashRings), the
 *    sound (w.plantEvents: audio/sound.js; a 'splash' noise that the fish and the sharks hear),
 *    all scaled by the speed and the size: S = v·L^¾ (× 2.5 falling flat).
 *  - A boat under way (world.floats moving > 1.5 m/s) within 50 m: they ride its bow wave, just
 *    ahead of the stem and to either side of it, leaping the more. A swimmer within 35 m: they come
 *    round him, 5–7 m off, slowly. A shot, a blast (fear.js loudestAt: over 95 dB where they are), a
 *    round into the water: off fast and deep for 25 s, no leaping.
 *  - A humpback whale (one record, ~14 m, 30 t): slow to speed up and to turn (τ ~4 s); cruising
 *    2–5 m under near its pod of dolphins (30–60 m from them); up every 2–4 minutes for 3–5 breaths
 *    12–20 s apart, each a tall bushy blow (3–4 m: a column of mist the wind carries off), then a
 *    deep dive arching over and lifting its fluke clear of the water. Now and then instead a breach
 *    (down to 10 m, up at 8 m/s steep, most of its body out, rolling onto its side or back in the
 *    air and crashing down: the biggest splash there is), pec slaps (on its side at the surface,
 *    its long pectoral fin up and down on the water) or tail slaps (head down, its fluke up and
 *    down on the water). It ignores a boat but keeps clear of it (away under it, deeper); nothing
 *    hunts it.
 *  - Far from the eye the pods and the whale think less often (sim/animals.js lodOf), but never in
 *    the air: a leap, a breach is stepped every step.
 */
const TAU = Math.PI * 2;
const G = 9.81;
const OPEN = 30; // m: the open sea's depth past the world's edge (it falls to it at 1 in 4)
const NEAR = 150; // m: a pod's dolphins are there in their own right within this of the eye
const FLEE_KINDS = new Set(['gunshot', 'enemy', 'explosion', 'grenade', 'blast', 'shotWater', 'shot', 'cannon']);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const wrap = (a) => {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
};

/* ────────────────────────────── the water ────────────────────────────── */

/**
 * The water at x, z for a dolphin or a whale: the world's water column (sim/seaLife.js), or past
 * the world's edge the open sea, where the edge nearest is water (else null: land goes on there).
 */
export function seaAt(w, x, z) {
  const [sx, , sz] = w.size;
  if (x >= 0 && z >= 0 && x < sx && z < sz) return waterColumn(w, x, z);
  const sea = w.sea && !w.vacuum && !w.sea.ship ? w.sea.level : null;
  if (sea == null) return null;
  const ex = clamp(x, w.h, sx - w.h), ez = clamp(z, w.h, sz - w.h);
  const e = waterColumn(w, ex, ez);
  if (!e || e.depth < 1.2) return null;
  const depth = Math.min(OPEN, e.depth + Math.hypot(x - ex, z - ez) * 0.25);
  return { surface: sea, bed: sea - depth, depth, mat: 0, i: -1, open: true };
}

/** The boats about (world.floats): [{ p, v (m/s, from where it was a quarter second ago), speed, fwd, len }]. */
export function boatsOf(w) {
  const out = [];
  const now = w.time ?? 0;
  for (const f of w.floats ?? []) {
    const b = f.body;
    const p = b && Number.isFinite(b.X) ? [b.X, b.Y, b.Z] : f.p;
    if (!p) continue;
    const K = (f._cet ??= { p: p.slice(), t: now, v: [0, 0, 0] });
    if (now - K.t >= 0.25) {
      const dt = now - K.t;
      K.v = [(p[0] - K.p[0]) / dt, 0, (p[2] - K.p[2]) / dt];
      K.p = p.slice();
      K.t = now;
    }
    const v = f.vel ?? K.v;
    const speed = Math.hypot(v[0], v[2]);
    const yaw = speed > 0.3 ? Math.atan2(v[0], v[2]) : b?.yaw ?? f.yaw ?? 0;
    out.push({ f, p, v, speed, fwd: [Math.sin(yaw), Math.cos(yaw)], len: f.length ?? f.len ?? 5 });
  }
  return out;
}

/* ────────────────────────────── splashes, blows, rings ────────────────────────────── */

const MAX_RINGS = 12;

/**
 * A body hitting the water (or leaving it) at p at speed v (m/s), size L (m): kind 'exit' |
 * 'entry' | 'slap' | 'breach'. Its strength S = v·L^¾ (× flat: 2.5 for a body coming down on its
 * side or back, 1 head first). Puts down the crown of drops (w.splashFx), the foam (w.splashFoam),
 * a ring (w.splashRings: its height, its wavelength ~ the body's size, spreading at the waves'
 * group speed), the sound (w.plantEvents) and the noise (what fish and sharks shy from).
 * Returns { S, ring, fx }.
 */
export function splashAt(w, p, v, L, { kind = 'entry', flat = 1, source = null, dir = null } = {}) {
  const now = w.time ?? 0;
  const S = Math.abs(v) * Math.pow(L, 0.75) * flat;
  const sea = p[1];
  // the crown: drops thrown up and out (render/cetaceans.js), the more and the higher the harder
  const fx = { kind: 'crown', p: [p[0], sea, p[2]], v: Math.abs(v), L, S, flat, t: now, dir, id: (w.splashSeq = (w.splashSeq ?? 0) + 1) };
  (w.splashFx ??= []).push(fx);
  // a ring: λ ~ the body's size (0.8 m a dolphin's, 3 m a whale's); deep-water speed c = √(gλ/2π)
  const lam = clamp(0.45 * Math.pow(L, 0.8), 0.6, 4);
  const ring = { p: [p[0], sea, p[2]], amp: Math.min(0.5, 0.0022 * S), lam, c: Math.sqrt((G * lam) / TAU), t: now, life: 4 + 1.6 * Math.sqrt(S) };
  const R = (w.splashRings ??= []);
  R.push(ring);
  if (R.length > MAX_RINGS) R.shift();
  // foam: white water spreading round it, fading
  (w.splashFoam ??= []).push({ x: p[0], z: p[2], r0: 0.25 * L ** 0.8 * Math.sqrt(flat), grow: 0.25 + 0.04 * S ** 0.7, s: Math.min(1, 0.25 + S / 25), t0: now, dur: 3 + 0.6 * Math.sqrt(S) });
  // the sound and the noise
  const dB = 62 + 20 * Math.log10(1 + S);
  (w.plantEvents ??= []).push({ kind: kind === 'breach' || S > 60 ? 'whump' : 'splash', pos: [p[0], sea, p[2]], time: now, gain: Math.min(1.6, 0.15 + S / 40), speed: Math.abs(v), size: L, S, range: 40 + 2 * S });
  emitSound(w, { pos: [p[0], sea, p[2]], loudness_dB: dB, kind: 'splash', source });
  (w.events ??= []).push({ type: 'cetaceanSplash', kind, pos: [p[0], sea, p[2]], time: now, S });
  return { S, ring, fx };
}

/** A blow: the breath out through the blowhole at p (on the surface): its mist column h m high (the wind carries it), the chuff. */
export function blowAt(w, p, h, L, source = null) {
  const now = w.time ?? 0;
  const fx = { kind: 'blow', p: p.slice(), h, L, t: now, id: (w.splashSeq = (w.splashSeq ?? 0) + 1) };
  (w.splashFx ??= []).push(fx);
  const R = (w.splashRings ??= []);
  R.push({ p: p.slice(), amp: 0.004 * Math.sqrt(L), lam: clamp(0.3 * L, 0.5, 3), c: Math.sqrt((G * clamp(0.3 * L, 0.5, 3)) / TAU), t: now, life: 3 });
  if (R.length > MAX_RINGS) R.shift();
  (w.plantEvents ??= []).push({ kind: 'blow', pos: p.slice(), time: now, gain: Math.min(1.4, 0.25 + 0.08 * L), size: L, h, range: 30 + 6 * L });
  emitSound(w, { pos: p.slice(), loudness_dB: 55 + 2.5 * L, kind: 'blow', source });
  return fx;
}

/** The splash records past their time gone (the drops, the foam, the rings). */
function tidyFx(w) {
  const now = w.time ?? 0;
  if (w.splashFx?.length && now - w.splashFx[0].t > 2) w.splashFx = w.splashFx.filter((f) => now - f.t <= 2);
  if (w.splashFoam?.length && now - w.splashFoam[0].t0 > 4) w.splashFoam = w.splashFoam.filter((f) => now - f.t0 <= f.dur);
  if (w.splashRings?.length && now - w.splashRings[0].t > w.splashRings[0].life) w.splashRings = w.splashRings.filter((r) => now - r.t <= r.life);
}

/* ────────────────────────────── the layout ────────────────────────────── */

/**
 * The pods and the whales of an area (sim/seaLife.js layoutArea): cells, its water at every metre;
 * R its random numbers. A pod in water at least 3 m deep (else out in the open sea past the edge),
 * a whale further out (the deepest water, and on out the way it gets deeper).
 */
export function layoutCetaceans(w, M, sp, cells, R) {
  M.pods ??= [];
  M.whales ??= [];
  const roam = sp.roam ?? 40;
  const [x0, z0, x1, z1] = sp.box;
  const box = [x0 - roam, z0 - roam, x1 + roam, z1 + roam];
  const D = SEA_SPECIES.dolphin;
  const deep = cells.filter((q) => q.c.depth >= 3.2);
  const deepest = cells.length ? cells.reduce((a, b) => (b.c.depth > a.c.depth ? b : a)) : null;
  // which way the water gets deeper (from the area's middle to its deepest)
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  let ox = deepest ? deepest.x - mx : 0, oz = deepest ? deepest.z - mz : 1;
  const oL = Math.hypot(ox, oz) || 1;
  ox /= oL;
  oz /= oL;
  const out = (x, z, r) => {
    for (let k = 0; k <= 8; k++) {
      const gx = x + ox * r * (1 - k / 8), gz = z + oz * r * (1 - k / 8);
      const c = seaAt(w, gx, gz);
      if (c && c.depth >= 3.2) return { x: gx, z: gz, c };
    }
    return null;
  };
  // (where it is put: inside the box it roams, the water there deep enough; else null)
  const within = (q, b, minDepth) => {
    if (!q || (q.x >= b[0] && q.x <= b[2] && q.z >= b[1] && q.z <= b[3])) return q;
    const x = clamp(q.x, b[0], b[2]), z = clamp(q.z, b[1], b[3]);
    const c = seaAt(w, x, z);
    return c && c.depth >= minDepth ? { x, z, c } : null;
  };
  const podBox = inWorld(w, box, 3);
  for (let k = 0; k < (sp.dolphins ?? 0); k++) {
    let q = deep.length ? deep[Math.floor(R() * deep.length)] : null;
    if (!q && deepest) q = within(out(deepest.x, deepest.z, roam * 0.5), podBox, 3.2);
    if (!q) break;
    const n = sp.podSize > 0 ? sp.podSize : D.pod[0] + Math.floor(R() * (D.pod[1] - D.pod[0] + 1));
    M.pods.push(makePod(n, [q.x, q.c.surface - 1.8, q.z], podBox, R));
  }
  const Wh = SEA_SPECIES.whale;
  for (let k = 0; k < (sp.whales ?? 0); k++) {
    if (!deepest) break;
    const q0 = out(deepest.x, deepest.z, roam * (0.7 + 0.3 * R()));
    const L = Wh.length * (0.92 + 0.14 * R());
    // its roam box: the area's and twice its roam round it, inside the world by ~0.6 of its length
    // (past the world's edge there is no bottom drawn: in ?scenario=reef it swam off to x ≈ −25)
    const wb = inWorld(w, [box[0] - roam, box[1] - roam, box[2] + roam, box[3] + roam], 0.6 * L);
    const q = within(q0, wb, Wh.minDepth) ?? (deepest.c.depth >= Wh.minDepth ? deepest : null);
    if (!q) break;
    const y = q.c.surface - Math.min(4, q.c.depth * 0.4);
    M.whales.push({
      kind: 'whale', species: 'whale', p: [q.x, y, q.z], home: [q.x, y, q.z], vel: [0, 0, 0], yaw: R() * TAU, pitch: 0, roll: 0, len: L, kg: Wh.kg * (L / Wh.length) ** 3,
      box: wb, mode: 'cruise', depth: 3, nextUp: 20 + R() * 60, blows: [], breaches: 0, seed: R(), ph: R() * TAU, amp: 1, arch: 0, pec: 0, pecSide: 1, radius: L * 0.12,
    });
  }
}

/** A roam box [x0, z0, x1, z1] cut to the world less a margin m round its edge (its middle, if the world is narrower). */
export function inWorld(w, b, m) {
  const [sx, , sz] = w.size;
  const ax = Math.min(m, sx / 2), az = Math.min(m, sz / 2);
  const x0 = Math.max(b[0], ax), x1 = Math.min(b[2], sx - ax), z0 = Math.max(b[1], az), z1 = Math.min(b[3], sz - az);
  return [x0 <= x1 ? x0 : sx / 2, z0 <= z1 ? z0 : sz / 2, x0 <= x1 ? x1 : sx / 2, z0 <= z1 ? z1 : sz / 2];
}

/** A pod: one record (its centre, velocity, heading, mood) and its dolphins' slots, sizes and breathing. */
function makePod(n, c, box, R) {
  const D = SEA_SPECIES.dolphin;
  const slots = [], lens = [], nextBreath = [];
  for (let i = 0; i < n; i++) {
    // a loose chevron: the lead ahead, the rest back to either side, a little up and down
    const row = Math.floor((i + 1) / 2), sd = i === 0 ? 0 : i % 2 ? 1 : -1;
    slots.push([sd * (1.1 + 0.9 * row) + (R() - 0.5) * 0.6, (R() - 0.5) * 0.9, 1.6 - 1.7 * row + (R() - 0.5) * 0.7]);
    lens.push(D.length * (0.88 + 0.24 * R()));
    nextBreath.push(D.breathe[0] * R() + 4);
  }
  const cc = c.slice(); // (its centre: p as well, for steer)
  return { kind: 'pod', species: 'dolphin', n, c: cc, p: cc, home: c.slice(), vel: [0, 0, 0], yaw: R() * TAU, box, mode: 'cruise', depth: 1.8, members: null, slots, lens, nextBreath, nextLeap: 6 + 14 * R(), leaps: 0, breaths: 0, seed: R(), spread: 1 };
}

/* ────────────────────────────── each step ────────────────────────────── */

/** Every step (sim/seaLife.js stepSea): the pods and their dolphins, the whales; the splashes' records tidied. */
export function stepCetaceans(sim, dt, M, men, eyes) {
  const w = sim.world;
  if (!M.pods?.length && !M.whales?.length) return tidyFx(w);
  const dist = (p) => {
    let d = Infinity;
    for (const e of eyes) d = Math.min(d, Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]));
    return eyes.length ? d : 0;
  };
  for (const pod of M.pods ?? []) {
    const d = dist(pod.c);
    // its dolphins there in their own right only near the eye (and kept while one is in the air)
    if (!pod.members && d < NEAR) spawnMembers(w, pod);
    else if (pod.members && d > NEAR * 1.15 && !pod.members.some((m) => m.mode !== 'swim')) dropMembers(pod);
    if (pod.members) podStep(sim, pod, dt, men, M);
    else {
      // far: the pod alone, on its turn
      pod.lodDt = (pod.lodDt ?? 0) + dt;
      pod.lodN = (pod.lodN ?? 0) + 1;
      if (pod.lodN >= lodOf(d)) {
        const s = Math.min(pod.lodDt, 0.5);
        pod.lodDt = pod.lodN = 0;
        podStep(sim, pod, s, men, M);
      }
    }
  }
  for (const wh of M.whales ?? []) {
    const d = dist(wh.p);
    wh.eyeD = d;
    const busy = wh.mode === 'air' || wh.mode === 'breach' || wh.mode === 'sound' || wh.mode === 'pecslap' || wh.mode === 'lobtail' || wh.mode === 'breathe';
    wh.lodDt = (wh.lodDt ?? 0) + dt;
    wh.lodN = (wh.lodN ?? 0) + 1;
    if (busy || wh.lodN >= lodOf(Math.max(0, d - 60))) {
      const s = Math.min(wh.lodDt, 0.5);
      wh.lodDt = wh.lodN = 0;
      const x0 = wh.p[0], z0 = wh.p[2];
      whaleStep(sim, wh, s, men, M);
      // (its acts, a dive, a breach, carry it on a little past its box; no further than a third of
      // its length: on past that it does not go, nor out of the world)
      const B = wh.box, m = wh.len / 3;
      if (B) {
        const [sx, , sz] = w.size;
        const lo0 = Math.max(B[0] - m, 1), hi0 = Math.min(B[2] + m, sx - 1), lo2 = Math.max(B[1] - m, 1), hi2 = Math.min(B[3] + m, sz - 1);
        if ((wh.p[0] < lo0 && wh.p[0] < x0) || (wh.p[0] > hi0 && wh.p[0] > x0)) (wh.p[0] = x0), (wh.vel[0] = 0);
        if ((wh.p[2] < lo2 && wh.p[2] < z0) || (wh.p[2] > hi2 && wh.p[2] > z0)) (wh.p[2] = z0), (wh.vel[2] = 0);
      }
    }
  }
  tidyFx(w);
}

/* ────────────────────────────── the pod ────────────────────────────── */

/** Steer a body towards goal at speed (k: how quickly its velocity turns to it), in water at least minDepth deep (else round to the side), clear of the bed. */
function steer(w, a, goal, speed, dt, k, minDepth, look = 4) {
  let dx = goal[0] - a.p[0], dz = goal[2] - a.p[2];
  const dh = Math.hypot(dx, dz) || 1e-6;
  let ux = dx / dh, uz = dz / dh;
  const ok = (vx, vz) => {
    const c = seaAt(w, a.p[0] + vx * look, a.p[2] + vz * look);
    return c && c.depth >= minDepth;
  };
  if (!ok(ux, uz)) {
    a.side ??= (a.seed ?? 0.5) > 0.5 ? 1 : -1;
    for (const t of [0.5, -0.5, 1.1, -1.1, 1.7, -1.7, 2.4, -2.4, Math.PI]) {
      const g = Math.atan2(ux, uz) + t * a.side;
      if (ok(Math.sin(g), Math.cos(g))) {
        ux = Math.sin(g);
        uz = Math.cos(g);
        if (t < 0) a.side = -a.side;
        break;
      }
    }
  }
  const hs = speed * Math.min(1, dh / 2 + 0.3);
  const vy = clamp((goal[1] - a.p[1]) * 0.8, -1.5, 1.5);
  const f = Math.min(1, k * dt);
  a.vel[0] += (ux * hs - a.vel[0]) * f;
  a.vel[1] += (vy - a.vel[1]) * f;
  a.vel[2] += (uz * hs - a.vel[2]) * f;
  const nx = a.p[0] + a.vel[0] * dt, nz = a.p[2] + a.vel[2] * dt;
  const c = seaAt(w, nx, nz);
  if (c && c.depth >= Math.min(minDepth, 1.2)) {
    a.p[0] = nx;
    a.p[2] = nz;
    a.p[1] = clamp(a.p[1] + a.vel[1] * dt, c.bed + 0.6, c.surface - 0.3);
  } else {
    a.vel[0] *= -0.3;
    a.vel[2] *= -0.3;
  }
  const vh = Math.hypot(a.vel[0], a.vel[2]);
  if (vh > 0.1) a.yaw = Math.atan2(a.vel[0], a.vel[2]);
  a.speed = Math.hypot(vh, a.vel[1]);
  return c;
}

/** What frightens a pod now: { from, kind } or null (a shot, a blast, a round into the water: not their own splashes, not the whale's). */
function podFright(w, p, self) {
  const L = loudestAt(w, p, self, 0.6);
  if (L && FLEE_KINDS.has(L.kind) && L.level > 95) return { from: L.p.slice(), kind: L.kind };
  const sp = splashNear(w, p, 40);
  if (sp && sp.kind === 'shotWater') return { from: sp.p.slice(), kind: 'shot' };
  return null;
}

/**
 * The pod's step: its mood (flee, bow-ride, curious, cruise), its centre steered by it, then its
 * dolphins (when there) each to its slot, breathing, leaping.
 */
function podStep(sim, pod, dt, men, M) {
  const w = sim.world;
  const now = w.time ?? 0;
  const D = SEA_SPECIES.dolphin;
  if (now - (pod.lookT ?? -9) > 0.2) {
    pod.lookT = now;
    const f = podFright(w, pod.c, pod);
    if (f) {
      if (pod.mode !== 'flee') (w.events ??= []).push({ type: 'animalScared', pos: pod.c.slice(), time: now, name: 'dolphins', by: f.kind, run: true });
      pod.mode = 'flee';
      pod.flee = { from: f.from, until: now + 25 };
      pod.boat = pod.man = null;
    }
    if (pod.mode === 'flee' && now > pod.flee.until) pod.mode = 'cruise';
    if (pod.mode !== 'flee') {
      // a boat under way near: its bow wave
      let best = null;
      for (const b of boatsOf(w)) {
        const d = Math.hypot(b.p[0] - pod.c[0], b.p[2] - pod.c[2]);
        const keep = pod.mode === 'bow' && pod.boat?.f === b.f;
        if (b.speed > (keep ? 1 : 1.5) && d < (keep ? 70 : 50) && (!best || d < best.d)) best = { ...b, d };
      }
      if (best) (pod.mode = 'bow'), (pod.boat = best);
      else if (pod.mode === 'bow') (pod.mode = 'cruise'), (pod.boat = null);
      // a swimmer: they come to look at him
      if (pod.mode !== 'bow') {
        let man = null;
        for (const q of men) {
          if (!q.swim) continue;
          const d = Math.hypot(q.m.p[0] - pod.c[0], q.m.p[2] - pod.c[2]);
          if (d < 35 && (!man || d < man.d)) man = { m: q.m, d };
        }
        if (man) (pod.mode = 'curious'), (pod.man = man.m);
        else if (pod.mode === 'curious') (pod.mode = 'cruise'), (pod.man = null);
      }
    }
  }
  const col = seaAt(w, pod.c[0], pod.c[2]);
  const surf = col?.surface ?? pod.c[1] + 2;
  const under = (dd) => (col ? Math.max(col.bed + 0.8, surf - dd) : pod.c[1]);
  let goal, speed, k = 1.2;
  pod.spread = 1;
  switch (pod.mode) {
    case 'flee': {
      const fx = pod.c[0] - pod.flee.from[0], fz = pod.c[2] - pod.flee.from[2], fd = Math.hypot(fx, fz) || 1;
      goal = [pod.c[0] + (fx / fd) * 12, under(3), pod.c[2] + (fz / fd) * 12];
      speed = 6;
      k = 2.5;
      pod.spread = 0.8;
      break;
    }
    case 'bow': {
      // just ahead of the stem, in the wave it pushes up: its speed and a little more to hold there
      const B = pod.boat;
      const ahead = B.len / 2 + 1.8;
      goal = [B.p[0] + B.fwd[0] * ahead, under(0.8), B.p[2] + B.fwd[1] * ahead];
      const d = Math.hypot(goal[0] - pod.c[0], goal[2] - pod.c[2]);
      speed = Math.min(D.sprint + 2, B.speed * 1.05 + d * 0.6);
      k = 3;
      pod.spread = 0.45;
      break;
    }
    case 'curious': {
      // round him, 6 m off, slowly
      const m = pod.man;
      const ang = Math.atan2(pod.c[0] - m.p[0], pod.c[2] - m.p[2]) + 0.35;
      goal = [m.p[0] + Math.sin(ang) * 6, under(1.4), m.p[2] + Math.cos(ang) * 6];
      speed = 1.6;
      pod.spread = 0.8;
      break;
    }
    default: {
      if (!pod.goal || Math.hypot(pod.goal[0] - pod.c[0], pod.goal[2] - pod.c[2]) < 4 || now > (pod.goalT ?? 0)) {
        const [x0, z0, x1, z1] = pod.box;
        pod.goal = null;
        for (let t = 0; t < 12 && !pod.goal; t++) {
          const gx = lerp(x0, x1, Math.random()), gz = lerp(z0, z1, Math.random());
          const c = seaAt(w, gx, gz);
          if (c && c.depth >= 3.5) pod.goal = [gx, c.surface - lerp(D.depth[0], D.depth[1], Math.random()), gz];
        }
        pod.goal ??= pod.home.slice();
        pod.goalT = now + 30 + 30 * Math.random();
      }
      goal = pod.goal;
      speed = D.cruise;
    }
  }
  steer(w, pod, goal, speed, dt, k, D.minDepth, 5);
  pod.depth = surf - pod.c[1];
  if (!pod.members) return;
  // the leaps: a few a minute (the more riding a bow), none while fleeing
  if (now > pod.nextLeap) {
    pod.nextLeap = now + (pod.mode === 'bow' ? 5 + 8 * Math.random() : 10 + 18 * Math.random());
    if (pod.mode !== 'flee') {
      // (one with open water ahead: a leap runs on 10–15 m, and come down in the shallows or past
      // the beach it would have to find its way back)
      const deep = (m, r) => (seaAt(w, m.p[0] + Math.sin(m.yaw) * r, m.p[2] + Math.cos(m.yaw) * r)?.depth ?? 0) >= 1.5;
      // (and going the pod's way: one still turning with it leapt the old way, and came down 16 m off it)
      const free = pod.members.filter((m) => m.mode === 'swim' && Math.abs(wrap(m.yaw - pod.yaw)) < 0.6 && deep(m, 6) && deep(m, 12));
      if (free.length) startLeap(free[Math.floor(Math.random() * free.length)], pod);
    }
  }
  const c = Math.cos(pod.yaw), s = Math.sin(pod.yaw);
  for (const d of pod.members) dolphinStep(sim, pod, d, dt, c, s);
}

function spawnMembers(w, pod) {
  const c = Math.cos(pod.yaw), s = Math.sin(pod.yaw);
  pod.members = pod.slots.map((sl, i) => {
    const x = pod.c[0] + sl[0] * c + sl[2] * s, z = pod.c[2] - sl[0] * s + sl[2] * c;
    const col = seaAt(w, x, z);
    const y = col ? clamp(pod.c[1] + sl[1], col.bed + 0.6, col.surface - 0.4) : pod.c[1];
    return { kind: 'dolphin', i, p: [x, y, z], vel: pod.vel.slice(), yaw: pod.yaw, pitch: 0, roll: 0, len: pod.lens[i], mode: 'swim', ph: Math.random() * TAU, amp: 1, weave: Math.random() * TAU, wf: 0.25 + 0.2 * Math.random(), radius: pod.lens[i] * 0.1, seed: Math.random() };
  });
}
function dropMembers(pod) {
  pod.members = null;
}

/** A leap begun: what kind (a plain leap, a spin, a breach on the side), how fast out and how high. */
function startLeap(d, pod, kind = null) {
  const D = SEA_SPECIES.dolphin;
  const r = Math.random();
  kind ??= r < 0.7 ? 'leap' : r < 0.85 ? 'spin' : 'breach';
  const v0 = lerp(D.leapV[0], D.leapV[1], Math.random());
  const h = kind === 'breach' ? lerp(1.5, 2.5, Math.random()) : lerp(D.leapH[0], D.leapH[1], Math.random());
  const sinT = Math.min(0.97, Math.sqrt(2 * G * h) / v0);
  d.leap = { kind, v0, h, sinT, cosT: Math.sqrt(1 - sinT * sinT), t0: null, side: Math.random() < 0.5 ? -1 : 1, turns: kind === 'spin' ? 2 + Math.floor(Math.random() * 2) : 0 };
  d.mode = 'charge';
  d.modeT = 0;
}

/** Start a leap now (for tests and the showcase): pod's dolphin i, or the first free one. */
export function leapNow(pod, i = null, kind = null) {
  const d = pod.members?.[i ?? pod.members.findIndex((m) => m.mode === 'swim')];
  if (!d) return null;
  startLeap(d, pod, kind);
  return d;
}

/**
 * A dolphin's step: to its slot in the pod (weaving), up to breathe, or a leap: charge (down and
 * up to speed), rise (straight for the surface at the exit's angle), air (ballistic), enter.
 */
function dolphinStep(sim, pod, d, dt, c, s) {
  const w = sim.world;
  const now = w.time ?? 0;
  const D = SEA_SPECIES.dolphin;
  const col = seaAt(w, d.p[0], d.p[2]);
  const surf = col?.surface ?? pod.c[1] + 2;
  const fwdX = Math.sin(d.yaw), fwdZ = Math.cos(d.yaw);
  d.modeT = (d.modeT ?? 0) + dt;
  const L = d.len;
  // its fluke beat (render/cetaceans.js: the wave down its body): f ≈ 1.25·U/L + 0.3
  const sp = Math.hypot(...d.vel);
  d.beat = d.mode === 'air' ? 0.6 : 1.25 * (sp / L) + 0.3;
  d.amp += ((d.mode === 'air' ? 0.15 : d.mode === 'charge' || d.mode === 'rise' ? 1.4 : 0.6 + 0.25 * sp) - d.amp) * Math.min(1, dt * 3);
  d.ph = (d.ph + TAU * d.beat * dt) % TAU;
  switch (d.mode) {
    case 'air': {
      // ballistic: gravity alone (the air's drag on a 200 kg body at 7 m/s: a few hundredths of g)
      d.vel[1] -= G * dt;
      for (let k = 0; k < 3; k++) d.p[k] += d.vel[k] * dt;
      const vh = Math.hypot(d.vel[0], d.vel[2]);
      const lp = d.leap;
      const follow = -Math.atan2(d.vel[1], vh); // (+: nose down)
      if (lp.kind === 'breach') {
        // over onto its side as it comes down: flatter, its roll to a quarter turn
        const u = clamp((now - lp.t0) / lp.air, 0, 1);
        d.pitch = follow * (1 - smooth((u - 0.35) / 0.5) * 0.85);
        d.roll = lp.side * (Math.PI / 2) * smooth((u - 0.2) / 0.6);
      } else {
        d.pitch = follow;
        d.roll = lp.turns ? lp.side * TAU * lp.turns * clamp((now - lp.t0) / lp.air, 0, 1) : d.roll * Math.exp(-dt * 4);
      }
      lp.top = Math.max(lp.top ?? -Infinity, d.p[1]);
      lp.track?.push([now, d.p[0], d.p[1], d.p[2], d.pitch]);
      if (d.p[1] < surf && d.vel[1] < 0) {
        // in again: head first (or flat on its side: a breach)
        const v = Math.hypot(...d.vel);
        const flat = lp.kind === 'breach' ? 2.5 : 1;
        lp.entry = { pitch: d.pitch, roll: d.roll, v, t: now, p: d.p.slice() };
        lp.entrySplash = splashAt(w, [d.p[0] + fwdX * L * 0.2 * (flat > 1 ? 0 : 1), surf, d.p[2] + fwdZ * L * 0.2 * (flat > 1 ? 0 : 1)], v, L, { kind: lp.kind === 'breach' ? 'breach' : 'entry', flat, source: pod, dir: [fwdX, fwdZ] });
        d.lastLeap = lp;
        d.mode = 'enter';
        d.modeT = 0;
      }
      return;
    }
    case 'charge': {
      // down a little ahead and up to speed
      const Lp = d.leap;
      const goalY = Math.max((col?.bed ?? surf - 4) + 0.7, surf - 2.0);
      const want = [fwdX * Lp.v0 * Lp.cosT, clamp((goalY - d.p[1]) * 1.5, -2, 1), fwdZ * Lp.v0 * Lp.cosT];
      // (along with the pod: at where its slot will be in a few seconds, so it comes down among them)
      const sl = pod.slots[d.i];
      const ax = pod.c[0] + sl[0] * c + sl[2] * s + pod.vel[0] * 4 - d.p[0], az = pod.c[2] - sl[0] * s + sl[2] * c + pod.vel[2] * 4 - d.p[2];
      // (the pod turned about as it charged, its slot well behind it: no leap, it turns with them)
      if (Math.hypot(ax, az) > 3 && Math.abs(wrap(Math.atan2(ax, az) - d.yaw)) > 1.2) {
        d.mode = 'swim';
        d.modeT = 0;
        d.leap = null;
        return;
      }
      const yawW = Math.hypot(ax, az) > 1 ? d.yaw + clamp(wrap(Math.atan2(ax, az) - d.yaw), -1, 1) * Math.min(1, dt * 3) : d.yaw;
      want[0] = Math.sin(yawW) * Lp.v0 * Lp.cosT;
      want[2] = Math.cos(yawW) * Lp.v0 * Lp.cosT;
      for (let k = 0; k < 3; k++) d.vel[k] += (want[k] - d.vel[k]) * Math.min(1, dt * 2.5);
      moveUnder(w, d, dt, col);
      d.pitch = -Math.atan2(d.vel[1], Math.max(0.3, Math.hypot(d.vel[0], d.vel[2])));
      d.roll *= Math.exp(-dt * 3);
      if ((surf - d.p[1] >= 1.6 && d.modeT > 0.6) || d.modeT > 2.5) {
        d.mode = 'rise';
        d.modeT = 0;
      }
      return;
    }
    case 'rise': {
      // straight for the surface at the angle of the leap, at its speed
      const L0 = d.leap;
      const want = [fwdX * L0.v0 * L0.cosT, L0.v0 * L0.sinT, fwdZ * L0.v0 * L0.cosT];
      for (let k = 0; k < 3; k++) d.vel[k] += (want[k] - d.vel[k]) * Math.min(1, dt * 6);
      for (let k = 0; k < 3; k++) d.p[k] += d.vel[k] * dt;
      if (col) d.p[1] = Math.max(d.p[1], col.bed + 0.4);
      d.pitch = -Math.atan2(d.vel[1], Math.hypot(d.vel[0], d.vel[2]));
      if (d.p[1] >= surf) {
        // out: the exact exit velocity (the leap's), the splash of it
        d.vel = want.slice();
        d.p[1] = surf;
        L0.t0 = now;
        L0.air = (2 * L0.v0 * L0.sinT) / G;
        L0.exit = { v: L0.v0, t: now, p: d.p.slice(), pitch: d.pitch };
        L0.track = [];
        L0.exitSplash = splashAt(w, [d.p[0], surf, d.p[2]], L0.v0 * 0.6, L, { kind: 'exit', source: pod, dir: [fwdX, fwdZ] });
        pod.leaps++;
        d.leaps = (d.leaps ?? 0) + 1;
        d.mode = 'air';
        d.modeT = 0;
      } else if (d.modeT > 3) (d.mode = 'swim'), (d.leap = null);
      return;
    }
    case 'enter': {
      // under again, the water slowing it (its momentum carrying it down and on), back level
      const k = Math.exp(-dt * 1.8);
      d.vel[0] *= k;
      d.vel[2] *= k;
      d.vel[1] = d.vel[1] * Math.exp(-dt * 3) + 1.2 * dt;
      moveUnder(w, d, dt, col);
      d.pitch = -Math.atan2(d.vel[1], Math.max(0.3, Math.hypot(d.vel[0], d.vel[2])));
      d.roll *= Math.exp(-dt * 2.5);
      if (d.modeT > 1.2) (d.mode = 'swim'), (d.modeT = 0);
      return;
    }
    case 'breathe': {
      // up till the blowhole (a fifth of its length behind the beak, on top) breaks the surface
      const top = surf - 0.06 * L;
      d.vel[1] += (clamp((top - d.p[1]) * 2, -1, 1.2) - d.vel[1]) * Math.min(1, dt * 3);
      slot(w, pod, d, dt, c, s, col, 0.6);
      d.p[1] = Math.min(d.p[1], top + 0.02);
      d.pitch = -Math.atan2(d.vel[1], Math.max(0.5, Math.hypot(d.vel[0], d.vel[2]))) * 0.6;
      if (Math.abs(d.p[1] - top) < 0.06 || d.modeT > 5) {
        // the blow: a puff of spray and the chuff; a short roll over and down
        const bp = [d.p[0] + fwdX * L * 0.22, surf, d.p[2] + fwdZ * L * 0.22];
        d.lastBlow = { t: now, p: bp, y: d.p[1] };
        blowAt(w, bp, 0.5 + 0.15 * L, L, pod);
        (d.blows ??= []).push(now);
        pod.breaths++;
        d.mode = 'roll';
        d.modeT = 0;
        d.rollY = d.p[1];
      }
      return;
    }
    case 'roll': {
      // the roll: head up and over, the back arching through the surface, the fluke last, down
      const u = d.modeT / 1.3;
      slot(w, pod, d, dt, c, s, col, 0.6);
      d.p[1] = d.rollY + 0.1 * L * Math.sin(Math.PI * Math.min(1, u)) - 0.25 * Math.max(0, u - 0.6);
      d.pitch = lerp(-0.25, 0.45, smooth(u));
      if (u >= 1) {
        d.mode = 'swim';
        d.modeT = 0;
        pod.nextBreath[d.i] = now + lerp(D.breathe[0], D.breathe[1], Math.random());
      }
      return;
    }
    default: {
      if (now > pod.nextBreath[d.i] && pod.mode !== 'flee') {
        d.mode = 'breathe';
        d.modeT = 0;
        return;
      }
      if (now > pod.nextBreath[d.i] + 20) pod.nextBreath[d.i] = now + 5; // (fleeing: it holds its breath a little longer)
      slot(w, pod, d, dt, c, s, col, 1);
      const vh = Math.hypot(d.vel[0], d.vel[2]);
      d.pitch = clamp(-Math.atan2(d.vel[1], Math.max(0.4, vh)), -0.6, 0.6);
    }
  }
}


/** Move under the water (its bed and its surface kept). */
function moveUnder(w, d, dt, col) {
  // (where it is too shallow already, or dry, or caught a second in a pool of the shallows: come
  // down there from a leap over them. Then any way through water will do, and off the dry any way
  // at all, round the flats where its way is barred; or it lay stranded for good as the pod swam on)
  const here = col?.depth ?? -1;
  const loose = here <= 0.7 || (d.stuck ?? 0) > 1;
  const ok = (q) => (q?.depth ?? -1) > 0.7 || (loose && (q?.depth ?? -1) > 0.15) || here < 0;
  let nx = d.p[0] + d.vel[0] * dt, nz = d.p[2] + d.vel[2] * dt;
  let cn = seaAt(w, nx, nz);
  let moved = ok(cn) ? 'on' : null;
  if (!moved && loose) {
    // (the way it wants turned a little at a time to its own side: the first it can go, along the edge)
    const sp = Math.max(Math.hypot(d.vel[0], d.vel[2]), 0.8);
    const a0 = Math.atan2(d.vel[0], d.vel[2]);
    d.side ??= (d.seed ?? 0.5) < 0.5 ? -1 : 1;
    for (const t of [0.6, 1.2, 1.8, 2.5, -0.6, -1.2, -1.8, -2.5]) {
      const g = a0 + t * d.side;
      const qx = d.p[0] + Math.sin(g) * sp * dt, qz = d.p[2] + Math.cos(g) * sp * dt;
      const q = seaAt(w, qx, qz);
      if (!ok(q)) continue;
      (nx = qx), (nz = qz), (cn = q), (moved = 'round');
      d.vel[0] = Math.sin(g) * sp;
      d.vel[2] = Math.cos(g) * sp;
      break;
    }
  }
  const c = cn ?? col;
  if (moved) {
    d.p[0] = nx;
    d.p[2] = nz;
    if (moved === 'on') d.stuck = 0;
  } else (d.vel[0] *= -0.3), (d.vel[2] *= -0.3), (d.stuck = (d.stuck ?? 0) + dt);
  if (c) d.p[1] = clamp(d.p[1] + d.vel[1] * dt, c.bed + 0.4, c.surface - 0.2);
  const vh = Math.hypot(d.vel[0], d.vel[2]);
  if (vh > 0.2) {
    const y0 = d.yaw;
    d.yaw = Math.atan2(d.vel[0], d.vel[2]);
    d.turnRate = wrap(d.yaw - y0) / Math.max(dt, 1e-3);
  }
}

/** To its slot in the pod: the pod's velocity and a spring to the slot (weaving on its own beat), kept apart from the others. */
function slot(w, pod, d, dt, c, s, col, yk) {
  const sl = pod.slots[d.i];
  const k = pod.spread;
  d.weave += dt * TAU * d.wf;
  const wx = Math.sin(d.weave) * 0.9, wy = Math.sin(d.weave * 0.7 + 1.3) * 0.35;
  const lx = sl[0] * k + wx, lz = sl[2] * k;
  let tx = pod.c[0] + lx * c + lz * s, tz = pod.c[2] - lx * s + lz * c;
  // (its slot over the shallows, or it is caught on them: to the pod's middle, the way the pod came)
  if ((d.stuck ?? 0) > 0.3 || (seaAt(w, tx, tz)?.depth ?? 0) < 1.5) (tx = pod.c[0]), (tz = pod.c[2]);
  const ty = pod.c[1] + sl[1] * k + wy;
  let ax = pod.vel[0] + (tx - d.p[0]) * 0.9, ay = pod.vel[1] + (ty - d.p[1]) * 0.8 * yk, az = pod.vel[2] + (tz - d.p[2]) * 0.9;
  // apart from the next (1.3 m)
  for (const o of pod.members) {
    if (o === d) continue;
    const ox = d.p[0] - o.p[0], oy = d.p[1] - o.p[1], oz = d.p[2] - o.p[2];
    const r = Math.hypot(ox, oy, oz);
    if (r < 1.3 && r > 1e-3) {
      const f = (1.3 - r) * 3 / r;
      ax += ox * f;
      ay += oy * f * 0.5;
      az += oz * f;
    }
  }
  const sp = Math.hypot(ax, ay, az), cap = SEA_SPECIES.dolphin.sprint + 2;
  if (sp > cap) (ax *= cap / sp), (ay *= cap / sp), (az *= cap / sp);
  const f = Math.min(1, dt * 2.2);
  d.vel[0] += (ax - d.vel[0]) * f;
  if (yk >= 1) d.vel[1] += (ay - d.vel[1]) * f;
  d.vel[2] += (az - d.vel[2]) * f;
  const y0 = d.yaw;
  moveUnder(w, d, dt, col);
  // (banking into its turns)
  d.roll += (clamp(-(d.turnRate ?? 0) * 0.35, -0.7, 0.7) - d.roll) * Math.min(1, dt * 3);
  void y0;
}

/* ────────────────────────────── the whale ────────────────────────────── */

/** Start a whale's act now (tests, the showcase): 'surface', 'breach', 'pecslap', 'lobtail', 'sound'. */
export function whaleDo(wh, act, now) {
  wh.modeT = 0;
  if (act === 'surface') (wh.mode = 'rise'), (wh.nextUp = now);
  else if (act === 'breach') (wh.mode = 'breach'), (wh.breach = null);
  else if (act === 'pecslap') (wh.mode = 'pecslap'), (wh.slaps = 0);
  else if (act === 'lobtail') (wh.mode = 'lobtail'), (wh.slaps = 0);
  else if (act === 'sound') (wh.mode = 'sound');
}

/**
 * The whale: cruise (2–5 m under, near the dolphins), up to the surface every few minutes for its
 * breaths, then sound (the deep dive, fluke up), or a breach, pec slaps, tail slaps. Slow to speed
 * up and to turn (its mass: τ ~4 s). Clear of the boats.
 */
function whaleStep(sim, wh, dt, men, M) {
  const w = sim.world;
  const now = w.time ?? 0;
  const Wh = SEA_SPECIES.whale;
  const L = wh.len;
  wh.modeT = (wh.modeT ?? 0) + dt;
  const col = seaAt(w, wh.p[0], wh.p[2]);
  const surf = col?.surface ?? wh.p[1] + 3;
  const fwdX = Math.sin(wh.yaw), fwdZ = Math.cos(wh.yaw);
  const sp = Math.hypot(...wh.vel);
  wh.beat = 0.9 * (sp / L) + 0.12;
  wh.ph = (wh.ph + TAU * wh.beat * dt) % TAU;
  // a boat near: keep clear (it does not mind it; it does not want to hit it)
  let boat = null;
  if (now - (wh.boatT ?? -9) > 0.3) {
    wh.boatT = now;
    wh.boat = null;
    for (const b of boatsOf(w)) {
      const d = Math.hypot(b.p[0] - wh.p[0], b.p[2] - wh.p[2]);
      if (d < L + b.len + 12 && (!wh.boat || d < wh.boat.d)) wh.boat = { ...b, d };
    }
  }
  boat = wh.boat;
  const calm = !boat || boat.d > L * 0.7 + boat.len;
  const surfaceBusy = wh.mode === 'breathe' || wh.mode === 'pecslap' || wh.mode === 'lobtail' || wh.mode === 'rise';
  if (boat && !calm && surfaceBusy) {
    // (down and away under it: back up when it has gone)
    wh.mode = 'cruise';
    wh.depth = Math.min(8, (col?.depth ?? 10) - L * 0.15);
    wh.nextUp = Math.max(wh.nextUp ?? 0, now + 25);
    wh.dodges = (wh.dodges ?? 0) + 1;
  }
  const away = (g) => {
    if (!boat) return g;
    const dx = wh.p[0] - boat.p[0], dz = wh.p[2] - boat.p[2], d = Math.hypot(dx, dz) || 1;
    const k = clamp((L + boat.len + 10 - d) / 10, 0, 1.5) * 15;
    return [g[0] + (dx / d) * k, g[1], g[2] + (dz / d) * k];
  };
  const swimTo = (g, speed, kk = 0.25, minD = Wh.minDepth) => {
    // (wherever it goes, away from a boat too, inside its roam box: the world's water)
    const a = away(g), B = wh.box;
    steer(w, wh, [clamp(a[0], B[0], B[2]), a[1], clamp(a[2], B[1], B[3])], speed, dt, kk, minD, L * 0.6);
    const vh = Math.hypot(wh.vel[0], wh.vel[2]);
    wh.pitch += (clamp(-Math.atan2(wh.vel[1], Math.max(0.6, vh)), -0.35, 0.35) - wh.pitch) * Math.min(1, dt);
  };
  const wander = () => {
    // near its dolphins (30–60 m off them), else about its home water
    const pod = M.pods?.length ? M.pods.reduce((a, b) => (Math.hypot(b.c[0] - wh.p[0], b.c[2] - wh.p[2]) < Math.hypot(a.c[0] - wh.p[0], a.c[2] - wh.p[2]) ? b : a)) : null;
    if (!wh.goal || Math.hypot(wh.goal[0] - wh.p[0], wh.goal[2] - wh.p[2]) < L || now > (wh.goalT ?? 0)) {
      const [x0, z0, x1, z1] = wh.box;
      wh.goal = null;
      for (let t = 0; t < 16 && !wh.goal; t++) {
        const ctr = pod?.c ?? wh.home;
        const ang = Math.random() * TAU, r = pod ? 30 + 30 * Math.random() : 40 * Math.random();
        const gx = clamp(ctr[0] + Math.sin(ang) * r, x0, x1), gz = clamp(ctr[2] + Math.cos(ang) * r, z0, z1);
        const c = seaAt(w, gx, gz);
        if (c && c.depth >= Wh.minDepth + 1) wh.goal = [gx, 0, gz];
      }
      wh.goal ??= wh.home.slice();
      wh.goalT = now + 40 + 40 * Math.random();
    }
    return wh.goal;
  };
  wh.arch += ((wh.mode === 'sound' ? 1 : 0) - wh.arch) * Math.min(1, dt * 0.8);
  if (wh.mode !== 'pecslap') wh.pec += (0 - wh.pec) * Math.min(1, dt * 2);
  switch (wh.mode) {
    case 'air': {
      const B = wh.breach;
      wh.vel[1] -= G * dt;
      for (let k = 0; k < 3; k++) wh.p[k] += wh.vel[k] * dt;
      const u = clamp((now - B.t0) / B.air, 0, 1);
      // rolling over onto its side or back as it falls, the head coming over
      wh.roll = B.side * B.rollTo * smooth(u * 1.1);
      wh.pitch = lerp(B.pitch0, 0.15, smooth(u));
      B.top = Math.max(B.top, wh.p[1]);
      B.track.push([now, wh.p[1], wh.vel[1]]);
      if (wh.p[1] < surf && wh.vel[1] < 0) {
        const v = Math.hypot(...wh.vel);
        B.entry = { v, roll: wh.roll, pitch: wh.pitch, t: now };
        B.splash = splashAt(w, [wh.p[0], surf, wh.p[2]], v, L, { kind: 'breach', flat: 2.5, source: wh, dir: [fwdX, fwdZ] });
        // the rest of it coming down after: a second crash along its length
        splashAt(w, [wh.p[0] - fwdX * L * 0.3, surf, wh.p[2] - fwdZ * L * 0.3], v * 0.6, L * 0.6, { kind: 'slap', flat: 2, source: wh });
        wh.lastBreach = B;
        wh.breaches++;
        wh.mode = 'down';
        wh.modeT = 0;
      }
      return;
    }
    case 'down': {
      // under after the crash, slowing, righting itself
      const k = Math.exp(-dt * 1.2);
      wh.vel[0] *= k;
      wh.vel[2] *= k;
      wh.vel[1] = wh.vel[1] * Math.exp(-dt * 1.5) + 0.8 * dt;
      moveUnder(w, wh, dt, col);
      wh.roll *= Math.exp(-dt * 0.8);
      wh.pitch *= Math.exp(-dt * 1);
      if (wh.modeT > 6) (wh.mode = 'cruise'), (wh.nextUp = now + 30 + 60 * Math.random()), (wh.roll = wh.roll % TAU);
      return;
    }
    case 'breach': {
      // down to 10 m (what there is), then up steep, its flukes driving it to 8 m/s
      const B = (wh.breach ??= { phase: 'down', side: Math.random() < 0.5 ? -1 : 1, rollTo: Math.random() < 0.5 ? Math.PI / 2 : Math.PI * 0.9, v0: Wh.breachV * (0.92 + 0.12 * Math.random()), ang: lerp(1.1, 1.25, Math.random()) });
      if (boat && boat.d < L + boat.len + 8) return void (wh.mode = 'cruise'); // (not by a boat)
      const deep = Math.min(10, (col?.depth ?? 12) - 1.5);
      if (B.phase === 'down') {
        swimTo([wh.p[0] + fwdX * 10, surf - deep, wh.p[2] + fwdZ * 10], 2.5, 0.4, 4);
        if (surf - wh.p[1] >= deep - 0.8 || wh.modeT > 25) (B.phase = 'up'), (wh.modeT = 0);
        return;
      }
      const want = [fwdX * B.v0 * Math.cos(B.ang), B.v0 * Math.sin(B.ang), fwdZ * B.v0 * Math.cos(B.ang)];
      for (let k = 0; k < 3; k++) wh.vel[k] += (want[k] - wh.vel[k]) * Math.min(1, dt * 1.2);
      for (let k = 0; k < 3; k++) wh.p[k] += wh.vel[k] * dt;
      wh.pitch = -Math.atan2(wh.vel[1], Math.max(0.3, Math.hypot(wh.vel[0], wh.vel[2])));
      if (wh.p[1] >= surf) {
        B.t0 = now;
        B.exitV = Math.hypot(...wh.vel);
        B.air = (2 * wh.vel[1]) / G;
        B.pitch0 = wh.pitch;
        B.top = wh.p[1];
        B.track = [];
        splashAt(w, [wh.p[0], surf, wh.p[2]], B.exitV * 0.5, L, { kind: 'exit', source: wh, dir: [fwdX, fwdZ] });
        wh.mode = 'air';
        wh.modeT = 0;
      }
      return;
    }
    case 'rise': {
      // up till its back is awash
      swimTo([wh.p[0] + fwdX * 12, surf - 0.55, wh.p[2] + fwdZ * 12], Wh.cruise, 0.3, Wh.minDepth - 1);
      if (Math.abs(wh.p[1] - (surf - 0.55)) < 0.3 || wh.modeT > 30) {
        wh.mode = 'breathe';
        wh.modeT = 0;
        wh.breathsLeft = Wh.breaths[0] + Math.floor(Math.random() * (Wh.breaths[1] - Wh.breaths[0] + 1));
        wh.nextBlow = now + 0.5;
        wh.bout = { t: now, blows: [] };
      }
      return;
    }
    case 'breathe': {
      // at the surface, its back rolling up for each breath, a little under between
      const toNext = (wh.nextBlow ?? now) - now;
      const y = surf - 0.5 - 0.8 * smooth(clamp(toNext / 6, 0, 1)) * (wh.blewOnce ? 1 : 0);
      swimTo([wh.p[0] + fwdX * 12, y, wh.p[2] + fwdZ * 12], Wh.cruise * 0.8, 0.25, Wh.minDepth - 1);
      wh.p[1] += (y - wh.p[1]) * Math.min(1, dt * 1.5);
      if (now >= wh.nextBlow) {
        const h = lerp(Wh.blowH[0], Wh.blowH[1], Math.random()) * (L / Wh.length);
        const bp = [wh.p[0] + fwdX * L * 0.27, surf, wh.p[2] + fwdZ * L * 0.27];
        blowAt(w, bp, h, L, wh);
        wh.blows.push({ t: now, h, p: bp });
        if (wh.blows.length > 40) wh.blows.shift();
        wh.bout.blows.push(now);
        wh.blewOnce = true;
        wh.breathsLeft--;
        wh.nextBlow = now + lerp(Wh.blowEvery[0], Wh.blowEvery[1], Math.random());
        if (wh.breathsLeft <= 0) {
          // then: sound (mostly), or a breach, pec slaps, tail slaps first
          const r = Math.random();
          wh.blewOnce = false;
          wh.mode = r < 0.6 ? 'sound' : r < 0.78 ? 'breach' : r < 0.9 ? 'pecslap' : 'lobtail';
          wh.breach = null;
          wh.slaps = 0;
          wh.modeT = 0;
        }
      }
      return;
    }
    case 'sound': {
      // the deep dive: the head down, the back arching over, the tail stock up and the fluke clear of the water
      const u = clamp(wh.modeT / 7, 0, 1);
      wh.pitch = lerp(0.05, 1.05, smooth(u));
      const v = 1.6;
      wh.vel[0] += (fwdX * v * Math.cos(wh.pitch) - wh.vel[0]) * Math.min(1, dt);
      wh.vel[2] += (fwdZ * v * Math.cos(wh.pitch) - wh.vel[2]) * Math.min(1, dt);
      wh.vel[1] = -v * Math.sin(wh.pitch) * smooth(u * 1.5);
      // (its tail end pivoting up about a point a third back: the centre goes down as it tips)
      const pivotY = surf - 0.6;
      const yC = pivotY - Math.sin(wh.pitch) * L * 0.18 - Math.max(0, wh.modeT - 4) * 0.9;
      wh.p[0] += wh.vel[0] * dt;
      wh.p[2] += wh.vel[2] * dt;
      wh.p[1] = Math.max((col?.bed ?? -99) + 1.5, yC);
      const tail = flukeTip(wh);
      wh.flukeTop = Math.max(wh.flukeTop ?? -Infinity, tail[1] - surf);
      if (tail[1] > surf && !wh.flukeOut) (wh.flukeOut = now), (wh.flukeUps = (wh.flukeUps ?? 0) + 1);
      if (tail[1] < surf - 0.2 && wh.flukeOut && !wh.flukeIn) {
        wh.flukeIn = now;
        splashAt(w, [tail[0], surf, tail[2]], 1.5, L * 0.3, { kind: 'slap', source: wh });
      }
      if (wh.modeT > 11) {
        wh.mode = 'deep';
        wh.modeT = 0;
        wh.flukeOut = wh.flukeIn = null;
        wh.downFor = lerp(Wh.dive[0], Wh.dive[1], Math.random());
      }
      return;
    }
    case 'pecslap': {
      // on its side at the surface, the long fin up and slapped down, again and again
      wh.roll += (wh.pecSide * (Math.PI / 2) * 0.95 - wh.roll) * Math.min(1, dt * 0.8);
      swimTo([wh.p[0] + fwdX * 10, surf - 0.9, wh.p[2] + fwdZ * 10], 0.6, 0.3, Wh.minDepth - 1);
      wh.p[1] += (surf - 0.9 - wh.p[1]) * Math.min(1, dt);
      const per = 2.2;
      const ph = (wh.modeT % per) / per;
      const lifted = Math.abs(wh.roll) > 1.2;
      wh.pec = lifted ? (ph < 0.6 ? smooth(ph / 0.6) : 1 - smooth((ph - 0.6) / 0.12)) : 0;
      if (lifted && ph >= 0.72 && (wh.slapPh ?? 0) < 0.72) {
        const tip = pecTip(wh);
        splashAt(w, [tip[0], surf, tip[2]], 5, L * 0.3, { kind: 'slap', flat: 1.8, source: wh });
        wh.slaps++;
      }
      wh.slapPh = ph;
      if (wh.slaps >= 6 || wh.modeT > 30) (wh.mode = 'sound'), (wh.modeT = 0), (wh.pecSide = -wh.pecSide);
      return;
    }
    case 'lobtail': {
      // head down, the tail up and down on the water
      const per = 3;
      const ph = (wh.modeT % per) / per;
      wh.p[1] += (surf - 4 - wh.p[1]) * Math.min(1, dt * 0.6);
      wh.vel[0] *= Math.exp(-dt);
      wh.vel[2] *= Math.exp(-dt);
      wh.pitch += (0.75 - wh.pitch) * Math.min(1, dt * 0.8);
      wh.arch = ph < 0.65 ? smooth(ph / 0.65) * 1.2 : 1.2 * (1 - smooth((ph - 0.65) / 0.12));
      if (wh.modeT > 3 && ph >= 0.77 && (wh.slapPh ?? 0) < 0.77) {
        const tip = flukeTip(wh);
        splashAt(w, [tip[0], surf, tip[2]], 7, L * 0.3, { kind: 'slap', flat: 2, source: wh });
        wh.slaps++;
      }
      wh.slapPh = ph;
      if (wh.slaps >= 4 || wh.modeT > 25) (wh.mode = 'deep'), (wh.modeT = 0), (wh.downFor = 60 + 60 * Math.random());
      return;
    }
    case 'deep': {
      const g = wander();
      const deep = Math.min(14, (col?.depth ?? 10) - L * 0.12 - 1);
      swimTo([g[0], surf - Math.max(Wh.depth[1], deep), g[2]], Wh.cruise, 0.25, Wh.minDepth);
      if (wh.modeT > (wh.downFor ?? 150)) (wh.mode = 'rise'), (wh.modeT = 0);
      return;
    }
    default: {
      // cruising 2–5 m under, near the dolphins
      const g = wander();
      swimTo([g[0], surf - (wh.depth ?? 3), g[2]], Wh.cruise, 0.25, Wh.minDepth);
      wh.roll *= Math.exp(-dt * 0.5);
      if (now >= (wh.nextUp ?? 0) && calm) (wh.mode = 'rise'), (wh.modeT = 0), (wh.depth = lerp(Wh.depth[0], Wh.depth[1], Math.random()));
    }
  }
}

/** The fluke's tip (the tail end) in the world: L/2 back along its body, pitched (and the arch lifting it). */
export function flukeTip(wh) {
  const L = wh.len;
  const cp = Math.cos(wh.pitch), sp = Math.sin(wh.pitch);
  const back = L * 0.5;
  // (+pitch: nose down, so the tail goes up); the arch bends the tail stock up a further ~10°
  const lift = (wh.arch ?? 0) * L * 0.08;
  return [wh.p[0] - Math.sin(wh.yaw) * back * cp, wh.p[1] + back * sp + lift, wh.p[2] - Math.cos(wh.yaw) * back * cp];
}
/** The tip of the pectoral fin on its upper side (on its side at the surface): a third of its length out. */
function pecTip(wh) {
  const L = wh.len;
  const sx = Math.cos(wh.yaw), sz = -Math.sin(wh.yaw);
  const out = L * 0.3 * -Math.sign(wh.roll || 1);
  return [wh.p[0] + Math.sin(wh.yaw) * L * 0.15 + sx * out * 0.4, wh.p[1] + L * 0.3, wh.p[2] + Math.cos(wh.yaw) * L * 0.15 + sz * out * 0.4];
}
