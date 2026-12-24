import { REST, FRAME_RAG, makeFrameWorld, standingRagdoll, frameBones, settleFrameBody, stepFrameWorld, snatchMan, releaseMan, stepSnatched, snatchedOf } from '../../sim/bodyRagdoll.js';
import { fling, flungHit, holdBody, restoreBody, FLUNG, frameFalls } from '../../sim/flung.js';
import { PART_MASS } from '../../sim/injury.js';

/**
 * The people aboard a moving vehicle (FEAT-245: was vehicles/core/deckRagdoll.js): a man who goes
 * down aboard falls as a ragdoll (physics/ragdoll.js, the operator rig's body as sim/bodyRagdoll.js
 * throws a crash victim's: BODY_SPEC), not into the wounded pose; flung, he lands on her decks.
 *
 *  - on her decks (a ship's: struck by splinters or the ball, cut down or shot in a boarding, thrown
 *    down by a ram or the kraken's blows: src/vehicles/ship/damage.js, tactics.js, sim/kraken.js),
 *    each in a physics world of hers, in her own frame: her decks and walls as boxes (the vehicle's
 *    own: `aboardFrame`, a ship's in src/vehicles/ship/aboard.js), gravity turned into her frame as
 *    she rolls and heels (a body slides to her low side). He falls from where he stood, pushed the
 *    way what struck him went (m.hurt.push, her frame), limp; at rest (or after DECK_RAG.maxAge s)
 *    he leaves the physics and lies as he came to rest. A man knocked down who gets up again
 *    (crew.js: his hurt over) leaves his body. A boarder who falls on the other ship's deck lies on
 *    hers (m.body.on: the vehicle whose frame his bones are in).
 *    Only near the eye (w.eye within DECK_RAG.near m of her; none: near): farther off he is laid
 *    down at once on his back where he fell, along the way he was pushed (`lyingBones`: no physics,
 *    the same data), a body's fall costing a few ms a step while it lasts.
 *  - snatched by the kraken (sim/kraken.js): a body in the world's frame, his chest held to the
 *    arm's tip (a ball joint to a kinematic point moved with it), his limbs swinging; let go, he
 *    falls into the sea (overboard, src/ai/commanders/naval.js's swimmers, or drowned).
 *
 * What the rest see (plain data on the man): m.body = { bones: { bone: { p, q } } (in body.on's
 * frame: a vehicle's, or the world's when on is null), on, still, t, frame: 'ship' | 'world' }.
 * The drawing (render/frigateCrew.js) poses his figure from it (operator/ragdoll.js applyBones).
 *
 * The vehicle's frame of sim/flung.js (PLAN3 EK): a man goes down through its fling (`on`: the deck
 * he falls on); each contact of his body with her decks and walls is an impact by its one rule
 * (sim/flung.js flungHit: the part's injuries, the trunk's bruising; heard where it is in the world).
 *
 *   aboardFrame(test, frame)                 a kind of vehicle's frame: test(V); frame { boxes(V), inside(out, at), R(V), toWorld(V, p) }
 *   fallOnDeck(sim, F, m, { push, on, at })   a man down on a deck (on: the vehicle he is on; at: his place in its frame)
 *   stepDeckBodies(sim, F, dt)               her men who went down: their bodies made and stepped (frigateWorld)
 *   snatchMan(sim, m, tip)                   held by the kraken (tip(): its arm's tip, world, now)
 *   releaseMan(sim, m, v)                    let go (v: his velocity, world)
 *   stepSnatched(sim, dt)                    the bodies in the world's frame (sim/kraken.js)
 */
export const DECK_RAG = { ...FRAME_RAG, max: 4, push: 2.5, near: 150 };

const FRAMES = []; // [{ test, boxes, inside, R, toWorld }]: the kinds of vehicle men fall aboard
/**
 * A kind of vehicle's frame for the men aboard her: test(V) says it is hers; boxes(V) her decks and
 * walls as static boxes (her frame: { half, at, material }); inside(out, at) moves a man laid down
 * (his bones, out) inside her walls; R(V) her rotation now (to the world); toWorld(V, p) a point of
 * her frame in the world (null: not placed).
 */
export function aboardFrame(test, frame) {
  if (!FRAMES.some((K) => K.test === test)) FRAMES.push({ test, ...frame });
}
const frameOf = (V) => FRAMES.find((K) => K.test(V)) ?? null;

const SHIPS = new WeakMap(); // V → { pw, list, acc }

const qYaw = (y) => [0, Math.sin(y / 2), 0, Math.cos(y / 2)];
const rotY = (y, v) => [Math.cos(y) * v[0] + Math.sin(y) * v[2], v[1], -Math.sin(y) * v[0] + Math.cos(y) * v[2]];

/** Her decks and walls as static boxes (her frame): the engine's frame world, sim/bodyRagdoll.js. */
function vehicleWorld(F, K) {
  let S = SHIPS.get(F);
  if (S) return S;
  S = makeFrameWorld({ boxes: K.boxes(F), seed: 5 });
  S.F = F;
  S.K = K;
  SHIPS.set(F, S);
  return S;
}


const bonesOf = frameBones;

const standing = standingRagdoll;

/**
 * A man down on a deck: his body made in the physics of the vehicle he is on (o.on, else F), from
 * his place there (o.at, its frame; else m.p), pushed o.push (m/s, her frame; else m.hurt.push, else
 * a little backwards). Returns m.body.
 */
export function fallOnDeck(sim, F, m, o = {}) {
  const on = o.on ?? F;
  const at = o.at ?? m.p;
  const K = frameOf(on);
  const yaw = m.pose?.yaw ?? m.yaw ?? 0;
  let v = o.push ?? m.hurt?.push ?? null;
  if (!v) {
    // (no way known: back and a little to a side, as a man struck falls)
    const k = DECK_RAG.push * (0.5 + 0.5 * ((m.id ?? 1) * 0.618 % 1));
    v = [-Math.sin(yaw) * k, 0.4, -Math.cos(yaw) * k];
  }
  // (far from the eye, or aboard a vehicle with no frame of hers: laid down at once, no physics)
  const eye = sim?.world?.eye;
  const c = eye && K ? K.toWorld(on, [0, 0, 0]) : null;
  if (!K || (c && Math.hypot(eye[0] - c[0], eye[1] - c[1], eye[2] - c[2]) > DECK_RAG.near)) {
    holdBody(m);
    m.body = { bones: lyingBones(at, v, K?.inside), on, still: true, t: 0, frame: 'ship', at: at.slice(), laid: true, flung: true };
    return m.body;
  }
  const S = vehicleWorld(on, K);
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
 * was pushed (his head the way it went), his hips a hand over the deck, a little way along it;
 * inside(out, at): her frame's, moving him inside her walls.
 */
export function lyingBones(at, v, inside = null) {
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
  inside?.(out, at, o);
  return out;
}
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

const settle = settleFrameBody;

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
  stepVehicle(sim, F, dt);
  // (a boarder's body on the other ship: her physics stepped there too)
  for (const m of men) if (m.body?.on && m.body.on !== F && !m.body.still) stepVehicle(sim, m.body.on, dt);
}

const stepped = new WeakMap(); // (a vehicle's physics stepped once a simulation step)
function stepVehicle(sim, F, dt) {
  const S = SHIPS.get(F);
  if (!S || !S.list.length || !(dt > 0)) return;
  const tw = sim.world.time ?? 0;
  if (stepped.get(F) === tw) return;
  stepped.set(F, tw);
  // (the engine's step of a frame's bodies: gravity in her frame as she rolls, heels and pitches;
  // her decks' and walls' hits once it has stepped: each an impact on the part, sim/flung.js flungHit)
  stepFrameWorld(S, dt, S.K.R(F), () => deckHits(sim, S));
}

/** Her bodies' contacts with her decks and walls this step: each an impact on the part (sim/flung.js flungHit), heard where it is in the world. */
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
      const at = (S.F && S.K.toWorld(S.F, ev.point)) ?? ev.point;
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

/** For the tests: the bodies falling on a vehicle now. */
export const deckBodiesOf = (F) => SHIPS.get(F)?.list ?? [];

// ------------------------------------------------------------------ snatched

// (held to the kraken's arm and let go: the engine's, sim/bodyRagdoll.js; here as they were)
export { snatchMan, releaseMan, stepSnatched, snatchedOf };

// (the men's falls on a vehicle's decks, for sim/flung.js: it knows no vehicle)
frameFalls(fallOnDeck, stepDeckBodies);
