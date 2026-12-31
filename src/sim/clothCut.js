import { strokeThroughLines, boxOf, setPin, unpin, sweepCut } from './lines.js';

import { PRIMARY } from '../ai/loadout.js';
import CLIP_OBJECTS from '../files/rules/clipObjects.json' with { type: 'json' };

/** The curtain clip's stand before the step through (FEAT-456: src/files/rules/clipObjects.json curtain). */
const CURTAIN = CLIP_OBJECTS.curtain;

/**
 * Cloth in the way of the fighting and the moving (PLAN3 EX; the cloth itself: sim/lines.js, the one
 * line simulation; what is hung in scenes: library/models/curtain.json, tent.json …: the cloth works). Pure logic, no three.js.
 *
 *  - A blade's stroke (bladeStroke): a sword's cut or thrust (ai/soldier.js swordFight →
 *    sim/simulation.js slash), a knife's stab (sim/closeCombat.js, the soldiers' knife), a shard's
 *    slash, your own (player/walk.js G): the surface its edge sweeps, from where he stands and faces,
 *    slits every cloth it passes through (sim/lines.js strokeThroughLines), and the clothes of a man
 *    it lands on (his clothCuts: strokes in his own frame, taken by operator/clothFigure.js into his
 *    garments' nets: sim/clothDrape.js LiveCloth.cut).
 *  - A man at a cloth in his way (clothAhead, asked by whatever moves him: ai/squad.js, ai/enemies.js,
 *    the walkers here; its answer the share of his pace he keeps): at a walk he draws a curtain aside
 *    with his left hand (an act: the hand a capsule the cloth yields to, world.lineCapsules; the
 *    clip operator/rig.js curtainAside; on a rail the rings run along it and the curtain stays
 *    gathered), hurried he barges through (his body parts it: sim/lines.js bodiesOf); a cloth that
 *    is a wall (a tent's: net.wall) he slits from head height to the ground with his blade
 *    (clothSlash), standing till it is through, then steps through the slit; without a blade he
 *    shoulders through it (it gives at its stakes or rips).
 *  - A grab and a pull (tugCloth: you, bare-handed): the cloth held where the hand closed, hauled
 *    back and down for half a second: off its rings past what they hold, or ripped.
 *  - Vehicles (world.cars): each an upright box the cloth is pushed by and lies over (world.lineBoxes),
 *    its wing mirrors snags (world.lineSnags): a car through a curtain or the wash carries it off
 *    its rings or rips it.
 *  - Walkers (models: enemies with clothWalk: { route: [[x, z], ...], pace, loop, blade, wait }):
 *    the showcase's men, walking their rounds through the stalls, the curtains and the tent.
 * stepClothWorld(sim, dt): once a step, before the lines (sim/simulation.js).
 */
export const CLOTH_ACT = {
  reach: 0.8, // m ahead: where a cloth in his way is noticed
  draw: { dur: 1.25, from: 0.18, to: 0.8, pace: 0.6, hand: 0.075, side: 0.62, grip: 35 }, // the hand's sweep (s into the act), his pace through it
  cut: { dur: 1.25, from: 0.32, to: 0.78, top: 1.9, foot: 0.12, pace: 0, blade: 0.3 }, // the slit: from head height to the ground
  barge: { pace: 0.75, wall: 0.3 },
  again: 2.5, // s: the same cloth is not his business again before
  tug: { dur: 0.5, back: 0.7, down: 0.6 }, // (a hard haul: past the slack of its pleats)
};
/** The blades by what he carries: its length (m), what it is to the cloth. */
const BLADES = { knife: 0.24, shard: 0.2, longsword: 0.95, katana: 0.72, sword: 0.85 };

/** What he would cut with, or null: his sword, a knife he holds or carries, a shard. */
export function bladeOf(m) {
  if (!m) return null;
  const sw = PRIMARY[m.kit?.primary]?.sword;
  if (sw) return sw;
  if (m.mirrorShard || m.blade === 'shard') return 'shard';
  if (m.ccHeld === 'knife' || m.blade === 'knife' || m.clothWalk?.blade) return 'knife';
  // (a soldier's kit has a knife on the thigh: operator/rig.js; not a civilian's, not a man put down unarmed)
  if (m.kit && m.kit.primary && m.kit.primary !== 'none' && m.loadout !== 'unarmed' && m.kit.knife !== false) return 'knife';
  return null;
}

const fwd = (yaw) => [Math.sin(yaw), Math.cos(yaw)];
/** A point in his frame (r to his right, u up from his feet, f ahead) in the world. */
function at(m, yaw, r, u, f) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return [m.p[0] + s * f - c * r, m.p[1] + u, m.p[2] + c * f + s * r];
}
/** A world point in his own frame (x to his left, y up, z ahead: the figure's bind frame, operator/rig.js). */
function toOwn(h, p) {
  const s = Math.sin(h.yaw ?? 0), c = Math.cos(h.yaw ?? 0);
  const dx = p[0] - h.p[0], dz = p[2] - h.p[2];
  return [dx * c - dz * s, p[1] - h.p[1], dx * s + dz * c];
}

/**
 * A blade's stroke from where m stands and faces (o.yaw: towards his target): move 'cut' (down
 * across from his right shoulder to his left hip), 'thrust' | 'stab' (the point driven in at chest
 * height, a short rip as it goes), 'slash' (straight down a cloth o.dist m ahead, from o.top to
 * o.foot: a way cut through). o: { blade (BLADES key), len, tool, target (a man the blow lands on:
 * his clothes are cut), top, foot, dist }. → { cut, nets, wear (garment strokes given) }.
 */
export function bladeStroke(sim, m, move = 'cut', o = {}) {
  const w = sim.world;
  const kind = o.blade ?? bladeOf(m) ?? 'knife';
  const len = o.len ?? BLADES[kind] ?? 0.3;
  const tool = o.tool ?? (kind === 'shard' ? 'shard' : 'blade');
  const h = o.target;
  const yaw = o.yaw ?? (h?.p ? Math.atan2(h.p[0] - m.p[0], h.p[2] - m.p[2]) : m.yaw ?? 0);
  let a0, b0, a1, b1;
  if (move === 'thrust' || move === 'stab') {
    a0 = at(m, yaw, 0.12, 1.32, 0.3);
    b0 = at(m, yaw, 0.1, 1.3, 0.3 + len);
    a1 = at(m, yaw, 0.06, 1.2, 0.75);
    b1 = at(m, yaw, 0.04, 1.14, 0.75 + len);
  } else if (move === 'slash') {
    const d = o.dist ?? 0.6;
    a0 = at(m, yaw, 0.05, o.top ?? 1.9, d - 0.22);
    b0 = at(m, yaw, 0.05, o.top ?? 1.9, d + 0.3);
    a1 = at(m, yaw, 0.05, o.foot ?? 0.15, d - 0.22);
    b1 = at(m, yaw, 0.05, o.foot ?? 0.15, d + 0.3);
  } else {
    a0 = at(m, yaw, 0.38, 1.78, 0.4);
    b0 = at(m, yaw, 0.42, 1.95, 0.4 + len);
    a1 = at(m, yaw, -0.3, 0.8, 0.45);
    b1 = at(m, yaw, -0.42, 0.62, 0.45 + len);
  }
  const out = w.lines?.length ? strokeThroughLines(w, a0, b0, a1, b1, tool, !!o.quiet) : { cut: 0, nets: [] };
  // (a ship's sails in its way: their nets in her own frame, src/vehicles/ship/sails.js; a slit there runs on in a gale: PLAN3 GD)
  out.sails = 0;
  for (const F of w.frigates ?? []) {
    const s = F.ship;
    if (!s?.sails || F.wreck || !s.toShip) continue;
    // (her rig is 46 m long and 45 m up: nowhere near it, nothing to ask)
    const X = s.body?.X ?? 0, Z = s.body?.Z ?? 0;
    if (Math.hypot(a0[0] - X, a0[2] - Z) > 40) continue;
    // (each sail's net, in her frame: the engine's sweep; her sail reads its torn from its net when it is next stepped)
    const q0 = s.toShip(a0), q1 = s.toShip(b0), q2 = s.toShip(a1), q3 = s.toShip(b1);
    for (const sl of Object.values(s.sails)) if (sl.net) out.sails += sweepCut(sl.net, q0, q1, q2, q3, tool);
  }
  out.cut += out.sails;
  out.wear = 0;
  // the clothes of the man it lands on (and of anyone else it passes through)
  if (o.wear !== false) {
    const lo = [Math.min(a0[0], b0[0], a1[0], b1[0]), Math.min(a0[2], b0[2], a1[2], b1[2])], hi = [Math.max(a0[0], b0[0], a1[0], b1[0]), Math.max(a0[2], b0[2], a1[2], b1[2])];
    const hitBy = (e) => e && e !== m && e.p && !(e.p[0] < lo[0] - 0.3 || e.p[0] > hi[0] + 0.3 || e.p[2] < lo[1] - 0.3 || e.p[2] > hi[1] + 0.3) && Math.abs(e.p[1] - m.p[1]) < 1.5;
    const give = (e) => {
      const cuts = (e.clothCuts ??= []);
      cuts.push({ a0: toOwn(e, a0), b0: toOwn(e, b0), a1: toOwn(e, a1), b1: toOwn(e, b1), time: w.time ?? 0, tool });
      if (cuts.length > 8) cuts.shift();
      e.clothCutN = (e.clothCutN ?? 0) + 1;
      out.wear++;
    };
    if (h && h !== m && h.p) give(h);
    else for (const e of w.enemies ?? []) if (hitBy(e)) give(e);
  }
  if (out.cut && !o.quiet) w.events?.push({ type: 'clothStroke', pos: [(a0[0] + b1[0]) / 2, (a0[1] + b1[1]) / 2, (a0[2] + b1[2]) / 2], cut: out.cut, blade: kind, time: w.time, by: m.name ?? null });
  return out;
}

/** The cloth nets of the world that bodies touch (not the clothes on the people), once a step. */
function clothNets(w) {
  if (w._clothAt === w._lineTick && w._cloths) return w._cloths;
  w._clothAt = w._lineTick;
  return (w._cloths = (w.lines ?? []).filter((N) => N.type === 'cloth' && !N.mesh && N.touch));
}

/** The cloth in his way: { N, k (its nearest point), d (m ahead) } within reach along where he faces, or null. */
export function clothInWay(w, m, yaw = m.yaw ?? 0, reach = CLOTH_ACT.reach) {
  const nets = clothNets(w);
  if (!nets.length) return null;
  const [fx, fz] = fwd(yaw);
  const px = m.p[0], py = m.p[1], pz = m.p[2];
  let best = null;
  for (const N of nets) {
    if (N.lod === 'still') continue;
    const B = boxOf(N);
    // (his probe: from his feet to reach m ahead, his shoulders' width)
    const qx = px + fx * reach, qz = pz + fz * reach;
    if (Math.max(px, qx) < B[0] - 0.35 || Math.min(px, qx) > B[3] + 0.35 || Math.max(pz, qz) < B[2] - 0.35 || Math.min(pz, qz) > B[5] + 0.35 || py + 1.7 < B[1] || py + 0.4 > B[4]) continue;
    const x = N.x;
    for (let k = 0; k < N.n; k++) {
      if (!(N.w0[k] > 0)) continue;
      const y = x[k * 3 + 1] - py;
      if (y < 0.5 || y > 1.5) continue;
      const dx = x[k * 3] - px, dz = x[k * 3 + 2] - pz;
      const along = dx * fx + dz * fz;
      if (along < 0.05 || along > reach) continue;
      const side = Math.abs(dx * fz - dz * fx);
      if (side > 0.3) continue;
      if (!best || along < best.d) best = { N, k, d: along };
    }
  }
  return best;
}
/** Is the cloth already open where he would go through (cut or torn there: a slit to step through)? */
function openAt(N, k) {
  const c = N.cols, i = k % c, j = (k - i) / c;
  for (let dj = -3; dj <= 3; dj++)
    for (let di = -2; di <= 1; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || ii >= c - 1 || jj < 0 || jj >= N.rows) continue;
      const h = ii + jj * (c - 1);
      if (N.broken[h] && N.why[h]) return true;
    }
  return false;
}

/**
 * A man moving (m: { p, yaw }, speed m/s as he would go) at the cloth ahead of him: what he does
 * about it (m.clothAct: { kind: 'draw' | 'cut', t0, N, ... } while he does it, his clip set) and
 * the share of his pace he keeps this step (1: nothing in his way). o: { speed, hands (false: his
 * hands are full or bound: he barges), blade (false: he does not cut) }.
 */
export function clothAhead(sim, m, dt, o = {}) {
  const w = sim.world;
  if (!w.lines?.length || !m?.p) return 1;
  const now = w.time ?? 0;
  const A = m.clothAct;
  if (A) return stepAct(sim, m, A, now);
  if ((m.clothLook ?? 0) > now) return m.clothPace ?? 1;
  m.clothLook = now + 0.1;
  m.clothPace = 1;
  if (o.yaw != null && m.yaw == null) m.yaw = o.yaw;
  const hit = clothInWay(w, m, o.yaw ?? m.yaw ?? 0);
  if (!hit) return 1;
  const { N, k, d } = hit;
  if (m.clothDone && m.clothDone.until > now && (m.clothDone.N === N || (N.owner != null && m.clothDone.owner === N.owner)) && (!m.clothDone.at || Math.hypot(m.p[0] - m.clothDone.at[0], m.p[2] - m.clothDone.at[2]) < 1.4)) return (m.clothPace = N.wall && !openAt(N, k) ? CLOTH_ACT.barge.wall : CLOTH_ACT.barge.pace);
  const speed = o.speed ?? m.speed ?? 1.4;
  const blade = o.blade === false ? null : bladeOf(m);
  if (N.wall && !openAt(N, k)) {
    if (!blade) return (m.clothPace = CLOTH_ACT.barge.wall); // (he shoulders through: the stakes give, or it rips)
    m.clothAct = { kind: 'cut', N, t0: now, dist: Math.max(0.45, d), blade, y: CLOTH_ACT.cut.top, yaw: o.yaw ?? m.yaw ?? 0 };
    setClip(m, 'clothSlash', CLOTH_ACT.cut.dur, now);
    w.events?.push({ type: 'clothAct', kind: 'cut', pos: m.p.slice(), time: now, name: `${m.name ?? 'He'} cuts his way through ${N.name}` });
    return 0;
  }
  if (N.draw !== false && !N.wall && speed < 2.3 && o.hands !== false && !m.crawling) {
    m.clothAct = { kind: 'draw', N, t0: now, cap: { a: [0, 0, 0], b: [0, 0, 0], r: CLOTH_ACT.draw.hand, m: 25, v: [0, 0, 0], src: m } };
    setClip(m, 'curtainAside', CLOTH_ACT.draw.dur, now);
    w.events?.push({ type: 'clothAct', kind: 'draw', pos: m.p.slice(), time: now, name: `${m.name ?? 'He'} draws ${N.name} aside` });
    return CURTAIN.standPace;
  }
  m.clothDone = { N, until: now + CLOTH_ACT.again };
  return (m.clothPace = CLOTH_ACT.barge.pace);
}
function setClip(m, clip, dur, now) {
  if (m.isPlayer) return;
  m.clothClip = { clip, t0: now, dur };
}
const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** His act under way: the hand's sweep, the blade's way down; over, he goes on. → his pace's share. */
function stepAct(sim, m, A, now) {
  const w = sim.world;
  const t = now - A.t0;
  if (A.kind === 'draw') {
    const D = CLOTH_ACT.draw;
    if (t >= D.dur || m.dead) {
      letGo(A);
      m.clothAct = null;
      m.clothDone = { N: A.N, owner: A.N.owner, until: now + CLOTH_ACT.again }; // (and the other curtain of its pair)
      return 1;
    }
    // the hand: out ahead of him, then swept to his left (his forearm upright behind it: the cloth gathered on it)
    const u = sm((t - D.from) / (D.to - D.from));
    const out = sm(t / D.from) * (1 - sm((t - D.to - 0.1) / (D.dur - D.to - 0.1)));
    const yaw = m.yaw ?? 0;
    const hand = at(m, yaw, -0.08 - D.side * u, 1.38, 0.3 + 0.32 * out - 0.1 * u);
    const C = A.cap;
    const dtv = Math.max(1e-3, now - (A.tl ?? now - 1 / 60));
    if (A.tl != null) for (let q = 0; q < 3; q++) C.v[q] = (hand[q] - C.a[q]) / dtv;
    A.tl = now;
    C.a[0] = hand[0];
    C.a[1] = hand[1];
    C.a[2] = hand[2];
    C.b[0] = hand[0];
    C.b[1] = hand[1] - 0.5;
    C.b[2] = hand[2];
    A.on = out > 0.2;
    // the hand closes on the cloth where it meets it (its edge, a fold) and carries it aside; open again behind him
    if (!A.hold && !A.let && t >= D.from * 0.7) grip(w, A, hand, [Math.cos(yaw), -Math.sin(yaw)]);
    if (A.hold) {
      // (drawn to the hand, not snatched: at most a few centimetres a step)
      for (const H of A.hold) {
        const to = [hand[0], hand[1] + H.dy, hand[2]];
        for (let q = 0; q < 3; q++) H.p[q] += Math.max(-0.05, Math.min(0.05, to[q] - H.p[q]));
      }
      if (t >= D.to + 0.14) letGo(A);
    }
    // (FEAT-456 WP-SKILLDOOR: he stands while his hand draws it aside, then steps through, as the clip's legs do:
    // src/files/rules/clipObjects.json curtain.stepFrom; the clip had walked him on the spot the whole time)
    return t < CURTAIN.stepFrom ? CURTAIN.standPace : D.pace;
  }
  // cutting his way through: the blade in at head height, drawn down to the ground
  const K = CLOTH_ACT.cut;
  if (t >= K.dur || m.dead) {
    m.clothAct = null;
    m.clothDone = { N: A.N, until: now + CLOTH_ACT.again + 2, at: m.p.slice() }; // (this slit: the same tent's other wall is another matter)
    if (A.cutN) w.events?.push({ type: 'clothSlit', pos: at(m, A.yaw, 0, 1, A.dist), n: A.cutN, tool: 'blade', time: now, name: `${A.N.name} slit from head height to the ground` });
    return CLOTH_ACT.barge.pace;
  }
  const u = sm((t - K.from) / (K.to - K.from));
  const y = K.top + (K.foot - K.top) * u;
  if (y < A.y - 0.02) {
    const r = bladeStroke(sim, m, 'slash', { blade: A.blade, len: Math.max(K.blade, BLADES[A.blade] ?? K.blade), dist: A.dist, top: A.y, foot: y, yaw: A.yaw, wear: false, quiet: true });
    A.cutN = (A.cutN ?? 0) + r.cut;
    A.y = y;
  }
  return K.pace;
}

/** The hand closes on the cloth nearest it (the curtain in his way, or the other of its pair): three points down its fold held to the hand. */
function grip(w, A, hand, left) {
  let best = null, bd = 0.38 * 0.38;
  // (first the cloth that hangs to the side he sweeps it to: of a pair of curtains the one on his left; else whatever is in reach)
  for (const side of [true, false]) {
    for (const N of clothNets(w)) {
      if (N.draw === false || (N !== A.N && (N.owner == null || N.owner !== A.N.owner))) continue;
      if (side) {
        const B = boxOf(N);
        if (((B[0] + B[3]) / 2 - hand[0]) * left[0] + ((B[2] + B[5]) / 2 - hand[2]) * left[1] < -0.05) continue;
      }
      const x = N.x;
      for (let k = 0; k < N.n; k++) {
        if (!(N.w0[k] > 0) || N.pins.has(k)) continue;
        const dx = x[k * 3] - hand[0], dy = x[k * 3 + 1] - hand[1], dz = x[k * 3 + 2] - hand[2];
        const d2 = dx * dx + dy * dy * 0.25 + dz * dz;
        if (d2 < bd) (bd = d2), (best = { N, k });
      }
    }
    if (best) break;
  }
  A.let = true; // (one try: nothing in reach, the forearm alone pushes it)
  if (!best) return;
  const { N, k } = best;
  A.hold = [];
  for (const dj of [-2, 0, 2]) {
    const q = k + dj * N.cols;
    if (q < 0 || q >= N.n || !(N.w0[q] > 0) || N.pins.has(q)) continue;
    const H = { N, k: q, p: [N.x[q * 3], N.x[q * 3 + 1], N.x[q * 3 + 2]], dy: N.x[q * 3 + 1] - hand[1] };
    setPin(N, q, H, { kind: 'hand', strength: CLOTH_ACT.draw.grip }); // (it slips from his fingers before it rips or comes off its pegs)
    A.hold.push(H);
  }
  N.stir = Math.max(N.stir ?? 0, 240);
}
function letGo(A) {
  for (const H of A.hold ?? []) if (H.N.pins.get(H.k)?.at === H) unpin(H.N, H.k);
  A.hold = null;
}

/** A grab and a pull at the cloth ahead of m (bare hands): held where the hand closes, hauled back and down. → the net, or null. */
export function tugCloth(sim, m, yaw = m.yaw ?? 0) {
  const w = sim.world;
  const hit = clothInWay(w, m, yaw, 1.0);
  if (!hit) return null;
  const { N, k } = hit;
  if (N.pins.has(k)) return null;
  const from = [N.x[k * 3], N.x[k * 3 + 1], N.x[k * 3 + 2]];
  const [fx, fz] = fwd(yaw);
  const T = CLOTH_ACT.tug;
  const G = { N, k, from, to: [from[0] - fx * T.back, from[1] - T.down, from[2] - fz * T.back], t0: w.time ?? 0, p: from.slice() };
  (w.clothGrabs ??= []).push(G);
  setPin(N, k, G, { kind: 'hand', strength: 0 });
  N.stir = Math.max(N.stir ?? 0, 240);
  w.events?.push({ type: 'clothAct', kind: 'tug', pos: from.slice(), time: w.time, name: `${m.name ?? 'You'} haul at ${N.name}` });
  return N;
}

/** The walkers' rounds (clothWalk): from point to point of their route, at their pace, the cloth in their way theirs to deal with. */
function stepWalkers(sim, dt) {
  const w = sim.world, now = w.time ?? 0;
  for (const m of w.enemies ?? []) {
    const R = m.clothWalk;
    if (!R || m.dead) continue;
    if (R.i == null) (R.i = 0), (R.until = now + (R.wait ?? 0));
    m.moving = false;
    if (R.done) continue; // (his round walked once: he stays)
    if (m.knockedUntil != null && m.knockedUntil > now) continue;
    if (now < R.until) {
      if (!m.clothAct) m.anim = 'idle';
      continue;
    }
    const to = R.route[R.i];
    const dx = to[0] - m.p[0], dz = to[1] - m.p[2], d = Math.hypot(dx, dz);
    if (d < 0.15) {
      R.i++;
      if (R.i >= R.route.length) {
        if (R.loop === false) {
          R.done = true;
          m.anim = 'idle';
          continue;
        }
        R.i = 0;
      }
      R.until = now + (to[2] ?? 0); // (a third number at a point: he stands there that long)
      continue;
    }
    const pace = R.pace ?? 1.35;
    // (he turns to where he goes, then goes)
    const want = Math.atan2(dx, dz);
    let dy = want - (m.yaw ?? want);
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    m.yaw = (m.yaw ?? want) + Math.max(-5 * dt, Math.min(5 * dt, dy));
    const k = clothAhead(sim, m, dt, { speed: pace });
    const sp = pace * k * Math.max(0, Math.cos(dy));
    const s = Math.min(d, sp * dt);
    const x = m.p[0] + Math.sin(m.yaw) * s, z = m.p[2] + Math.cos(m.yaw) * s;
    // (on the floor under him: a step up or down, not onto what he walks under)
    const fy = sim.ai?.floorAt?.(x, z, m.p[1] + 0.5);
    m.p = [x, fy != null && Math.abs(fy - m.p[1]) < 0.45 ? fy : m.p[1], z];
    m.speed = sp;
    m.moving = sp > 0.05;
    const C = m.clothClip;
    if (C && now < C.t0 + C.dur) {
      m.anim = C.clip;
      m.animT = C.t0;
      m.animDur = C.dur;
      m.animUntil = C.t0 + C.dur;
    } else m.anim = sp > 2.2 ? 'run' : sp > 0.05 ? 'walk' : 'idle';
  }
}

/**
 * Once a step, before the lines: the hands at work as capsules, the vehicles as boxes and their
 * mirrors as snags (for sim/lines.js envOf), the grabs under way, the walkers' rounds, you at a
 * curtain (your hand draws it aside as a man's does when you walk).
 */
export function stepClothWorld(sim, dt) {
  const w = sim.world;
  const cloths = clothNets(w);
  if (!cloths.length) {
    if (w.lineCapsules?.length) w.lineCapsules.length = 0;
    return;
  }
  const now = w.time ?? 0;
  // the walkers; you
  stepWalkers(sim, dt);
  const pl = sim.ai?.player;
  if (pl?.p && pl.faceYaw != null && !pl.inCar && !pl.noBody) {
    const me = (w.clothPlayer ??= { isPlayer: true, name: 'You' });
    me.p = pl.p;
    me.yaw = pl.faceYaw;
    // (at a walk your hand draws a curtain aside; running you barge through; your blade is yours to use: G)
    if (pl.moving || me.clothAct) clothAhead(sim, me, dt, { speed: Math.hypot(pl.v?.[0] ?? 0, pl.v?.[1] ?? 0) || 1.4, blade: false, hands: !pl.crouch });
  } else if (w.clothPlayer) w.clothPlayer.clothAct = null;
  // the hands drawing cloth aside
  const caps = (w.lineCapsules ??= []);
  caps.length = 0;
  for (const e of w.enemies ?? []) if (e.clothAct?.kind === 'draw' && e.clothAct.on && !e.dead) caps.push(e.clothAct.cap);
  if (w.clothPlayer?.clothAct?.kind === 'draw' && w.clothPlayer.clothAct.on) caps.push(w.clothPlayer.clothAct.cap);
  // (the men the squads move: their acts are stepped by whoever asks clothAhead; one left behind by a man who stopped being moved ends)
  for (const e of w.enemies ?? []) if (e.clothAct && now - e.clothAct.t0 > 3) letGo(e.clothAct), (e.clothAct = null);
  // vehicles: boxes, and their mirrors as snags
  const boxes = (w.lineBoxes ??= []), snags = (w.lineSnags ??= []);
  boxes.length = 0;
  snags.length = 0;
  for (const c of w.cars ?? []) {
    const S = c.spec;
    if (!S || c.x == null) continue;
    const sp = Math.hypot(c.vx ?? 0, c.vz ?? 0);
    const cy = Math.cos(c.yaw ?? 0), sy = Math.sin(c.yaw ?? 0);
    // (only one that is near a cloth: its box against theirs)
    const R = Math.hypot(S.L, S.W) / 2 + 0.6;
    let near = false;
    for (const N of cloths) {
      const B = boxOf(N);
      if (c.x > B[0] - R && c.x < B[3] + R && c.z > B[2] - R && c.z < B[5] + R) {
        near = true;
        break;
      }
    }
    if (!near) continue;
    const H = S.H ?? 1.5;
    boxes.push({ c: [c.x, (c.y ?? 0) + H / 2 + 0.12, c.z], yaw: Math.PI / 2 - (c.yaw ?? 0), half: [S.L / 2, H / 2 - 0.1, S.W / 2], v: [c.vx ?? 0, c.vz ?? 0], m: S.mass ?? 1400, src: c });
    if (sp > 0.5 && S.mirrors !== false)
      for (const sd of [-1, 1]) {
        const lx = S.L * 0.18, lz = sd * (S.W / 2 + 0.09);
        const key = sd < 0 ? '_snagL' : '_snagR';
        const G = (c[key] ??= { p: [0, 0, 0], v: [0, 0, 0], r: 0.07, name: "a car's mirror", minV: 1.5 });
        G.p[0] = c.x + lx * cy - lz * sy;
        G.p[1] = (c.y ?? 0) + Math.min(H * 0.68, 1.05);
        G.p[2] = c.z + lx * sy + lz * cy;
        G.v[0] = c.vx ?? 0;
        G.v[2] = c.vz ?? 0;
        snags.push(G);
      }
  }
  // the grabs: hauled along their way, let go at its end
  const grabs = w.clothGrabs;
  if (grabs?.length) {
    const T = CLOTH_ACT.tug;
    for (let q = grabs.length - 1; q >= 0; q--) {
      const G = grabs[q];
      const u = (now - G.t0) / T.dur;
      if (u >= 1 || !G.N.pins.has(G.k) || G.N.pins.get(G.k).at !== G) {
        if (G.N.pins.get(G.k)?.at === G) unpin(G.N, G.k);
        grabs.splice(q, 1);
        continue;
      }
      const s = sm(u);
      for (let k = 0; k < 3; k++) G.p[k] = G.from[k] + (G.to[k] - G.from[k]) * s;
    }
  }
}
