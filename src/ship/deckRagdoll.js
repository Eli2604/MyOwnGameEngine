import { PhysicsWorld, Box } from '../physics/index.js';
import { createRagdoll } from '../physics/ragdoll.js';
import { BallJoint } from '../physics/joints.js';
import { BODY_SPEC, REST } from '../sim/bodyRagdoll.js';
import { DECK_Y, BREAKS, innerHalf, railY, stemX, sternX } from './frigateLayout.js';
import { fling, flungHit, holdBody, restoreBody, FLUNG } from '../sim/flung.js';
import { PART_MASS } from '../sim/injury.js';

/**
 * Men who go down aboard a ship fall as ragdolls (physics/ragdoll.js, the operator rig's body as
 * sim/bodyRagdoll.js throws a crash victim's: BODY_SPEC), not into the wounded pose:
 *
 *  - on her decks (struck by splinters or the ball, cut down or shot in a boarding, thrown down by
 *    a ram or the kraken's blows: src/ship/shipDamage.js, tactics.js, sim/kraken.js), each in a
 *    physics world of hers, in her own frame: her decks (the gun deck, the upper deck, the
 *    quarterdeck and forecastle, the gangways) and her bulwarks as boxes, gravity turned into her
 *    frame as she rolls and heels (a body slides to her low side). He falls from where he stood,
 *    pushed the way what struck him went (m.hurt.push, her frame), limp; at rest (or after
 *    DECK_RAG.maxAge s) he leaves the physics and lies as he came to rest. A man knocked down who
 *    gets up again (crew.js: his hurt over) leaves his body. A boarder who falls on the other ship's
 *    deck lies on hers (m.body.on: the ship whose frame his bones are in).
 *    Only near the eye (w.eye within DECK_RAG.near m of the ship; none: near): farther off he is
 *    laid down at once on his back where he fell, along the way he was pushed (`lyingBones`: no
 *    physics, the same data), a body's fall costing a few ms a step while it lasts.
 *  - snatched by the kraken (sim/kraken.js): a body in the world's frame, his chest held to the
 *    arm's tip (a ball joint to a kinematic point moved with it), his limbs swinging; let go, he
 *    falls into the sea (overboard, src/ship/tactics.js's swimmers, or drowned).
 *
 * What the rest see (plain data on the man): m.body = { bones: { bone: { p, q } } (in body.on's
 * frame: a frigate's, or the world's when on is null), on, still, t, frame: 'ship' | 'world' }.
 * The drawing (render/frigateCrew.js) poses his figure from it (operator/ragdoll.js applyBones).
 *
 * The ship's frame of sim/flung.js (PLAN3 EK): a man goes down through its fling (`on`: the deck
 * he falls on); each contact of his body with her decks and bulwarks is an impact by its one rule
 * (sim/flung.js flungHit: the part's injuries, the trunk's bruising; heard where it is in the world).
 *
 *   fallOnDeck(sim, F, m, { push, on, at })   a man down on a deck (on: the ship he is on; at: his place in its frame)
 *   stepDeckBodies(sim, F, dt)               her men who went down: their bodies made and stepped (frigateWorld)
 *   snatchMan(sim, m, tip)                   held by the kraken (tip(): its arm's tip, world, now)
 *   releaseMan(sim, m, v)                    let go (v: his velocity, world)
 *   stepSnatched(sim, dt)                    the bodies in the world's frame (sim/kraken.js)
 */
export const DECK_RAG = { max: 4, fixedDt: 1 / 30, restSpeed: 0.15, restTime: 0.5, maxAge: 5, push: 2.5, near: 150 };

const SHIPS = new WeakMap(); // F → { pw, list, acc }
const WORLDS = new WeakMap(); // world → { pw, list, acc } (the snatched)

const qYaw = (y) => [0, Math.sin(y / 2), 0, Math.cos(y / 2)];
const rotY = (y, v) => [Math.cos(y) * v[0] + Math.sin(y) * v[2], v[1], -Math.sin(y) * v[0] + Math.cos(y) * v[2]];

/** Her decks and bulwarks as static boxes (her frame). */
function shipWorld(F) {
  let S = SHIPS.get(F);
  if (S) return S;
  const pw = new PhysicsWorld({ substeps: 1, iterations: 6, fixedDt: DECK_RAG.fixedDt, minImpactSpeed: 1, seed: 5, timing: false, sleep: { linear: 0.1, angular: 0.18, time: 0.5 } });
  const box = (x0, x1, y, z0, z1, h = 0.1) => pw.createBody({ type: 'static', shape: new Box((x1 - x0) / 2, h / 2, (z1 - z0) / 2), position: [(x0 + x1) / 2, y - h / 2, (z0 + z1) / 2], material: 'oak' });
  const xs = sternX(DECK_Y.upper) + 0.6, xf = stemX(DECK_Y.upper) - 0.6;
  // the gun deck and the upper deck, the whole length of her (narrowed to her sides by the bulwarks)
  box(sternX(DECK_Y.gun) + 0.8, stemX(DECK_Y.gun) - 0.8, DECK_Y.gun, -5.6, 5.6);
  box(xs, xf, DECK_Y.upper, -5.6, 5.6);
  // the quarterdeck and forecastle, the gangways between them along her sides (the waist open)
  box(sternX(DECK_Y.quarterdeck) + 0.4, BREAKS.quarterdeck, DECK_Y.quarterdeck, -5.4, 5.4);
  box(BREAKS.forecastle, stemX(DECK_Y.forecastle) - 0.4, DECK_Y.forecastle, -5.4, 5.4);
  box(BREAKS.quarterdeck, BREAKS.forecastle, DECK_Y.gangway, 3.55, 5.4);
  box(BREAKS.quarterdeck, BREAKS.forecastle, DECK_Y.gangway, -5.4, -3.55);
  // her bulwarks: a wall each side in pieces along her, inside her planking up to her rail
  for (let x = xs; x < xf; x += 6) {
    const xm = x + 3, y0 = DECK_Y.gun, y1 = railY(xm) + 0.1;
    const zi = innerHalf(xm, DECK_Y.upper);
    for (const sg of [1, -1]) pw.createBody({ type: 'static', shape: new Box(3.05, (y1 - y0) / 2, 0.15), position: [xm, (y0 + y1) / 2, sg * (zi + 0.15)], material: 'oak' });
  }
  S = { pw, list: [], acc: 0, F, hits: [] };
  pw.onImpact((ev) => S.hits.push(ev));
  SHIPS.set(F, S);
  return S;
}

function worldWorld(w) {
  let S = WORLDS.get(w);
  if (S) return S;
  const pw = new PhysicsWorld({ substeps: 2, iterations: 8, fixedDt: DECK_RAG.fixedDt, minImpactSpeed: 1, seed: 7, timing: false, sleep: { linear: 0.05, angular: 0.1, time: 2 } });
  S = { pw, list: [], acc: 0 };
  WORLDS.set(w, S);
  return S;
}

/** His bones (plain arrays) from the ragdoll now. */
function bonesOf(rd) {
  const out = {};
  for (const [bone, f] of rd.bones(1)) out[bone] = { p: [f.position[0], f.position[1], f.position[2]], q: [f.quaternion[0], f.quaternion[1], f.quaternion[2], f.quaternion[3]] };
  return out;
}

/** A ragdoll standing where he stood (at, facing yaw: the rest pose turned), moving at v (each part; the chest more). */
function standing(pw, at, yaw, v, spin = 0) {
  const q = qYaw(yaw);
  const pose = (bone) => {
    const r = rotY(yaw, REST[bone] ?? [0, 1, 0]);
    return { position: [at[0] + r[0], at[1] + r[1], at[2] + r[2]], quaternion: q };
  };
  // (the push on his upper body: he goes over backwards from it, his feet stay)
  const vel = (bone) => {
    const h = (REST[bone]?.[1] ?? 1) / 1.5;
    return [v[0] * h + spin * 0.3 * h, v[1] * h, v[2] * h];
  };
  return createRagdoll(pw, BODY_SPEC, { pose, velocity: vel, mass: 75 });
}

/**
 * A man down on a deck: his body made in the physics of the ship he is on (o.on, else F), from his
 * place there (o.at, its frame; else m.p), pushed o.push (m/s, her frame; else m.hurt.push, else a
 * little backwards). Returns m.body.
 */
export function fallOnDeck(sim, F, m, o = {}) {
  const on = o.on ?? F;
  const at = o.at ?? m.p;
  const yaw = m.pose?.yaw ?? m.yaw ?? 0;
  let v = o.push ?? m.hurt?.push ?? null;
  if (!v) {
    // (no way known: back and a little to a side, as a man struck falls)
    const k = DECK_RAG.push * (0.5 + 0.5 * ((m.id ?? 1) * 0.618 % 1));
    v = [-Math.sin(yaw) * k, 0.4, -Math.cos(yaw) * k];
  }
  // (far from the eye: laid down at once, no physics)
  const eye = sim?.world?.eye;
  if (eye && on.ship) {
    const c = on.ship.toWorld([0, 0, 0]);
    if (Math.hypot(eye[0] - c[0], eye[1] - c[1], eye[2] - c[2]) > DECK_RAG.near) {
      holdBody(m);
      m.body = { bones: lyingBones(at, v), on, still: true, t: 0, frame: 'ship', at: at.slice(), laid: true, flung: true };
      return m.body;
    }
  }
  const S = shipWorld(on);
  // (too many already falling on her: the oldest laid to rest as they are)
  while (S.list.length >= DECK_RAG.max) settle(S, S.list[0], true);
  const rd = standing(S.pw, at, yaw, v, ((m.id ?? 0) % 3) - 1);
  for (const b of Object.values(rd.bodies)) b.userData.person = m;
  const E = { m, rd, t: 0, quiet: 0, heard: -Infinity };
  S.list.push(E);
  holdBody(m);
  m.body = { bones: bonesOf(rd), on: on, still: false, t: 0, frame: 'ship', at: at.slice(), flung: true };
  return m.body;
}

/**
 * A man laid on his back where he fell (no physics): the rest pose turned to lie along the way he
 * was pushed (his head the way it went), his hips a hand over the deck, a little way along it.
 */
export function lyingBones(at, v) {
  const h = Math.hypot(v[0], v[2]);
  // (his feet towards where it came from: facing it as he went over backwards)
  const yaw = h > 1e-3 ? Math.atan2(-v[0], -v[2]) : 0;
  const s = Math.SQRT1_2;
  const qx = [-s, 0, 0, s]; // (−90° about his left-right axis: on his back, head along −z of his own)
  const qy = qYaw(yaw);
  const q = qmul(qy, qx);
  const hips = REST.hips;
  const slide = Math.min(1.2, 0.35 * h);
  const o = [at[0] + (h ? (v[0] / h) * slide : 0), at[1] + 0.13, at[2] + (h ? (v[2] / h) * slide : 0)];
  const out = {};
  for (const [bone, r] of Object.entries(REST)) {
    // (about his hips: x, y, z → x, z, −y lying back, then turned)
    const d = [r[0] - hips[0], r[2] - hips[2], -(r[1] - hips[1])];
    const w = rotY(yaw, d);
    out[bone] = { p: [o[0] + w[0], o[1] + w[1], o[2] + w[2]], q: q.slice() };
  }
  // (inside her bulwarks: moved in from her side as far as any of him is over it)
  let over = 0;
  for (const b of Object.values(out)) over = Math.max(over, Math.abs(b.p[2]) - (innerHalf(b.p[0], Math.min(at[1], DECK_Y.upper)) - 0.2));
  if (over > 0) {
    const sg = o[2] >= 0 ? -1 : 1;
    for (const b of Object.values(out)) b.p[2] += sg * over;
  }
  return out;
}
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

/** A body at rest (or too old, or made room for): out of the physics, his bones kept. */
function settle(S, E, force = false) {
  if (!force && E.quiet < DECK_RAG.restTime && E.t < DECK_RAG.maxAge) return false;
  E.m.body.bones = bonesOf(E.rd);
  E.m.body.still = true;
  E.rd.remove();
  S.list.splice(S.list.indexOf(E), 1);
  return true;
}

/** Her men who went down this step: their bodies made; the bodies stepped (gravity in her frame as she lies now); up again: gone. */
export function stepDeckBodies(sim, F, dt) {
  const men = F.crew?.men;
  if (!men) return;
  for (const m of men) {
    const down = m.dead || !!m.hurt;
    if (m.body && m.body.frame === 'ship') {
      // (got up again: his hurt over; or gone over the side, into a boat, taken off as a prisoner)
      if (!down || m.overboard || m.inBoat) dropBody(m);
      continue;
    }
    if (!down || m.body || m.aloft || m.overboard || m.inBoat || m.snatched || m.taken) continue;
    // (a boarder: on the deck he fights on, in its frame)
    const B = m.board;
    if (B?.on && B.on !== F && B.f) fling(sim, m, { on: B.on, ship: F, at: B.f.p, cause: 'deck' });
    else fling(sim, m, { on: F, ship: F, cause: 'deck' });
  }
  stepShip(sim, F, dt);
  // (a boarder's body on the other ship: her physics stepped there too)
  for (const m of men) if (m.body?.on && m.body.on !== F && !m.body.still) stepShip(sim, m.body.on, dt);
}

const stepped = new WeakMap(); // (a ship's physics stepped once a simulation step)
function stepShip(sim, F, dt) {
  const S = SHIPS.get(F);
  if (!S || !S.list.length || !(dt > 0)) return;
  const tw = sim.world.time ?? 0;
  if (stepped.get(F) === tw) return;
  stepped.set(F, tw);
  // gravity in her frame (she rolls, heels and pitches: what lies on her deck slides)
  const R = F.ship.body.R;
  S.pw.gravity[0] = -9.81 * R[3];
  S.pw.gravity[1] = -9.81 * R[4];
  S.pw.gravity[2] = -9.81 * R[5];
  // (she rolled more than a little since they settled: they wake and slide)
  const gs = S.g0 ? Math.hypot(S.pw.gravity[0] - S.g0[0], S.pw.gravity[2] - S.g0[2]) : 9;
  if (gs > 0.6) {
    S.g0 = S.pw.gravity.slice();
    for (const E of S.list) for (const b of Object.values(E.rd.bodies)) b.wake?.();
  }
  S.acc += dt;
  let n = 0;
  while (S.acc >= DECK_RAG.fixedDt - 1e-9 && n++ < 6) {
    S.acc -= DECK_RAG.fixedDt;
    S.pw.stepFixed();
  }
  if (S.acc > DECK_RAG.fixedDt) S.acc = 0;
  deckHits(sim, S);
  for (const E of S.list.slice()) {
    E.t += dt;
    E.m.body.t = E.t;
    E.m.body.bones = bonesOf(E.rd);
    E.quiet = E.rd.maxSpeed() < DECK_RAG.restSpeed ? E.quiet + dt : 0;
    settle(S, E);
  }
}

/** Her bodies' contacts with her decks and bulwarks this step: each an impact on the part (sim/flung.js flungHit), heard where it is in the world. */
function deckHits(sim, S) {
  const now = sim.world.time ?? 0;
  for (const ev of S.hits.splice(0)) {
    for (const [mine, other] of [[ev.a, ev.b], [ev.b, ev.a]]) {
      const part = mine?.userData?.part, m = mine?.userData?.person;
      if (!part || !m || other?.userData?.person === m) continue;
      const E = S.list.find((q) => q.m === m);
      if (!E) continue;
      const trunk = part === 'torso' || part === 'pelvis' || part === 'head';
      const heard = ev.speed >= FLUNG.eventSpeed && now - E.heard >= FLUNG.eventGap;
      if (heard) E.heard = now;
      const floorish = Math.abs(ev.normal?.[1] ?? 1) > 0.6;
      const at = S.F?.ship?.toWorld ? S.F.ship.toWorld(ev.point) : ev.point;
      flungHit(sim, m, { part, v: ev.speed, J: ev.impulse, surface: 'wood', at, normal: ev.normal, kind: floorish ? 'fall' : 'throw', mass: PART_MASS[part.replace(/[LR]$/, '')] ?? 5, contact: 0.12, bruise: trunk, event: heard, name: floorish ? 'a man thrown down on the deck' : 'a man thrown against the bulwark' });
    }
  }
}

/** His body gone (he got up, went over the side): out of the physics if it was still in it. */
export function dropBody(m) {
  const b = m.body;
  if (!b) return;
  for (const S of [b.on ? SHIPS.get(b.on) : null]) {
    if (!S) continue;
    const E = S.list.find((q) => q.m === m);
    if (E) {
      E.rd.remove();
      S.list.splice(S.list.indexOf(E), 1);
    }
  }
  m.body = null;
  restoreBody(m);
}

/** For the tests: the bodies falling on a ship now. */
export const deckBodiesOf = (F) => SHIPS.get(F)?.list ?? [];

// ------------------------------------------------------------------ snatched

/**
 * Held by the kraken: his body in the world's physics, his chest held to tip() (the arm's tip, world,
 * read each step) by a ball joint to a kinematic point; from his place now (p world, yaw).
 */
export function snatchMan(sim, m, p, yaw, tip) {
  const S = worldWorld(sim.world);
  const rd = standing(S.pw, [p[0], p[1], p[2]], yaw, [0, 3, 0]);
  const t0 = tip();
  const anchor = S.pw.createBody({ type: 'kinematic', shape: new Box(0.05, 0.05, 0.05), position: t0.slice(), material: 'flesh', group: 0, mask: 0 });
  const chest = rd.bodies.torso;
  const joint = new BallJoint(anchor, chest, chest.pos.slice(), {});
  S.pw.addJoint(joint);
  const E = { m, rd, anchor, joint, tip, t: 0, held: true };
  S.list.push(E);
  m.body = { bones: bonesOf(rd), on: null, still: false, t: 0, frame: 'world' };
  m.snatched = E;
  return m.body;
}

/** Let go (v: a fling, world m/s): he falls free. */
export function releaseMan(sim, m, v = null) {
  const S = WORLDS.get(sim.world);
  const E = S?.list.find((q) => q.m === m);
  if (!E || !E.held) return false;
  E.held = false;
  S.pw.removeJoint(E.joint);
  S.pw.removeBody(E.anchor);
  if (v) for (const b of Object.values(E.rd.bodies)) b.vel = [b.vel[0] + v[0], b.vel[1] + v[1], b.vel[2] + v[2]];
  return true;
}

/**
 * The bodies in the world's frame: held ones' anchors moved to their tips, the physics stepped;
 * one let go that reaches the sea (level) is in the water: out of the physics, his body gone, onWater(m, p) told.
 */
export function stepSnatched(sim, dt, level = 0, onWater = null) {
  const S = WORLDS.get(sim.world);
  if (!S || !S.list.length || !(dt > 0)) return;
  for (const E of S.list) if (E.held) {
    const p = E.tip();
    E.anchor.setKinematicTarget(p, [0, 0, 0, 1], Math.max(dt, DECK_RAG.fixedDt));
    for (const b of Object.values(E.rd.bodies)) b.wake?.();
  }
  S.acc += dt;
  let n = 0;
  while (S.acc >= DECK_RAG.fixedDt - 1e-9 && n++ < 6) {
    S.acc -= DECK_RAG.fixedDt;
    S.pw.stepFixed();
  }
  if (S.acc > DECK_RAG.fixedDt) S.acc = 0;
  for (const E of S.list.slice()) {
    E.t += dt;
    E.m.body.t = E.t;
    E.m.body.bones = bonesOf(E.rd);
    const pel = E.rd.bodies.pelvis.pos;
    E.m.body.p = pel.slice();
    if (!E.held && pel[1] < level - 0.5) {
      E.rd.remove();
      S.list.splice(S.list.indexOf(E), 1);
      E.m.body = null;
      E.m.snatched = null;
      onWater?.(E.m, pel.slice());
    }
  }
}

/** For the tests: the snatched bodies. */
export const snatchedOf = (w) => WORLDS.get(w)?.list ?? [];
