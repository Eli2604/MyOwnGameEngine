/**
 * The 40 m ferry's people on its open decks (FEAT-250, WP-FERRY2; no three.js, no DOM): its deckhands and, of the riders
 * the service has aboard (service.js v.riders), a share out on its open decks (src/files/rules/ferryAboard.json people.*;
 * the rest in its saloons, behind their windows: not drawn). Each in its hull's frame on its deck nav (ferryPlan.js
 * deckNav), so they ride with it as it heaves, rolls and pitches:
 *  - a passenger sits on a bench (a seat of its own, facing its way), stands at a rail looking out, or strolls the deck
 *    (a few legs to points of it, a pause at each), each for a while (people.keep), then something else by the shares;
 *    up and down the stairs between the decks as the way goes; the deckhands walk their rounds under way and stand at
 *    the lines at a berth (plan.lines);
 *  - at a berth, as the service's riders change, people come out of the saloons' doors (plan.doors) and go back in;
 *    put aboard (the ferry put on this place's water) they are where they would be already;
 *  - their feet on its deck where it is (the float's pose: its keel amidships and its rotation), a stair's step on its
 *    stairs (ferryPlan.js levelAt); every point they walk to and every way between kept a body's margin clear of what
 *    stands on the deck and of its edges (the nav: freeAt, clearWay), so nobody walks off it or through a wall;
 *  - by distance (people.lod: the detail by distance rule): within lod.far m of the eye (the camera, w.eye, else you)
 *    the nearest lod.most of a ferry's are people of the world (world.enemies records, as the city's near crowd is:
 *    world/life/crowd.js; drawn by render/enemies.js, full figures near, the far crowd's stand-ins past its reach);
 *    within lod.tilt m their figures tilted with the deck (e.aboard, e.frame: render/enemies.js tiltAboard), all of
 *    its roll and pitch seated, a share of it on their feet (feel.*); farther, nobody drawn. What the world does to
 *    them (a round, a blow) is theirs: dead, they stay where they fell.
 *
 *   makeAboard(id, F?)                     → its people's state (A)
 *   stepAboard(sim, A, f, v, { docked, dt, eye })   each step: what they do, who is drawn, their records where they are
 *   dropAboard(w, A)                       their records off the world (the ferry off this place's water)
 *   personWorld(A, f, P)                   → { p: [x, y, z], yaw, frame } of a person where the ferry is now
 */
import BLANK from '../../../files/rules/blankPerson.json' with { type: 'json' };
import { rot } from '../../../sim/buoyancy.js';
import { ABOARD, deckNav, wayBetween, stairBetween, levelAt } from './ferryPlan.js';

const PEOPLE = ABOARD.people;
const KEEP = PEOPLE.keep;
const LOD = ABOARD.lod;
const FEEL = ABOARD.feel;
const KIT = { ...BLANK.everyday };

/** A seeded random (mulberry32) from a string. */
function rngOf(s) {
  let a = 2166136261;
  for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (R, [a, b]) => a + (b - a) * R();
const pick = (R, list) => list[Math.floor(R() * list.length) % list.length];

/** makeAboard: see the head of the file. */
export function makeAboard(id, label = '') {
  return { id, label, nav: deckNav(), R: rngOf(`ferry:${id}`), people: [], seq: 0, t: 0, lodT: 0, filled: false, seats: new Map(), spots: new Map() };
}

/* ------------------------------------------------------------------ who they are */

function newPerson(A, role) {
  const R = A.R;
  const n = ++A.seq;
  const crew = role === 'deckhand';
  const cloth = crew ? PEOPLE.crewCloth : pick(R, PEOPLE.cloth);
  return {
    id: `${A.id}:${n}`, n, role, act: null, deck: 'main', x: 0, z: 0, face: [1, 0], node: -1, back: -1, path: null, k: 0,
    speed: between(R, PEOPLE.speed), until: 0, legs: 0, seat: -1, spot: -1, leaving: false, gone: false, dead: false, rec: null,
    name: crew ? `Deckhand ${n}` : `Passenger ${n}`,
    looks: { skin: pick(R, PEOPLE.looks.skin), hair: pick(R, PEOPLE.looks.hair) },
    outfit: { id: (crew ? PEOPLE.crew.kind : PEOPLE.passengers.kind) ?? 'civilian', cloth, mix: 1 },
  };
}

/** The nav's points one can be put at or walk to in a part of the decks (comp), plain ones (not a seat's or a door's). */
function plainNodes(A, comp) {
  const N = A.nav;
  return N.nodes.filter((o) => !o.special && N.comp[o.i] === comp);
}

/** Where a person is now: at a nav point (the one he left from, or the nearest he can walk to). */
function nodeNear(A, P) {
  const N = A.nav;
  if (P.node >= 0) return P.node;
  // (at a seat: back by the point he came to it from)
  if (P.back >= 0) return P.back;
  let best = -1, bd = Infinity;
  for (const o of N.nodes) {
    if (o.deck !== P.deck || o.special) continue;
    const d = Math.hypot(o.x - P.x, o.z - P.z);
    if (d < bd) (bd = d), (best = o.i);
  }
  return best;
}

/** His way from where he is to node b (and on to a last point): waypoints { x, z, deck } along the nav, the stairs' steps. */
function setWay(A, P, b, last = null) {
  const N = A.nav;
  const a = nodeNear(A, P);
  const ids = a >= 0 ? wayBetween(N, a, b) : null;
  if (!ids) return false;
  const pts = [];
  // (back onto the nav from a seat or a spot off it)
  if (a >= 0 && Math.hypot(N.nodes[a].x - P.x, N.nodes[a].z - P.z) > 1e-6) pts.push({ x: N.nodes[a].x, z: N.nodes[a].z, deck: N.nodes[a].deck, node: a });
  for (let i = 1; i < ids.length; i++) {
    const s = stairBetween(N, ids[i - 1], ids[i]);
    if (s >= 0) {
      const S = N.stairs[s];
      const via = S.foot === ids[i - 1] ? S.via : [...S.via].reverse();
      for (const q of via) pts.push({ x: q.x, z: q.z, deck: q.deck, node: -1 });
    }
    const o = N.nodes[ids[i]];
    pts.push({ x: o.x, z: o.z, deck: o.deck, node: o.i });
  }
  if (last) pts.push({ x: last.x, z: last.z, deck: last.deck, node: -1, back: b });
  P.path = pts;
  P.k = 0;
  P.goal = b;
  return true;
}

function release(A, P) {
  if (P.seat >= 0 && A.seats.get(P.seat) === P) A.seats.delete(P.seat);
  if (P.spot >= 0 && A.spots.get(P.spot) === P) A.spots.delete(P.spot);
  P.seat = P.spot = -1;
}

/** A free seat (its index) in his part of the decks, or -1. */
function freeSeat(A, comp) {
  const N = A.nav;
  const free = N.seats.map((s, i) => i).filter((i) => !A.seats.has(i) && N.comp[N.seats[i].node] === comp);
  return free.length ? pick(A.R, free) : -1;
}
/** A free look-out point by a rail in his part, or -1. */
function freeRail(A, comp) {
  const free = plainNodes(A, comp).filter((o) => o.out && !A.spots.has(o.i));
  return free.length ? pick(A.R, free).i : -1;
}

/** What he does next (by the shares; a deckhand his rounds or the lines). now: the clock (s). */
function nextAct(A, P, now, docked, put = false) {
  const N = A.nav;
  const R = A.R;
  release(A, P);
  const comp = N.comp[nodeNear(A, P)];
  if (P.role === 'deckhand') {
    const lines = N.lines.filter((l) => N.comp[l.node] === comp);
    const mine = N.lines[(P.n - 1) % Math.max(1, N.lines.length)];
    const L = docked && lines.length ? (lines.includes(mine) ? mine : lines[(P.n - 1) % lines.length]) : null;
    if (L) return goTo(A, P, L.node, null, put, () => stay(P, 'idle', L.out, Infinity));
    P.act = 'round';
    const to = pick(R, plainNodes(A, comp));
    return to ? goTo(A, P, to.i, null, put, () => stay(P, 'idle', P.face, P.clock + between(R, KEEP.round))) : stay(P, 'idle', P.face, P.clock + 5);
  }
  const S = PEOPLE.passengers.acts;
  let u = R() * (S.sit + S.stand + S.walk);
  let act = u < S.sit ? 'sit' : (u -= S.sit) < S.stand ? 'stand' : 'walk';
  if (act === 'sit') {
    const s = freeSeat(A, comp);
    if (s >= 0) {
      const seat = N.seats[s];
      A.seats.set(s, P);
      P.seat = s;
      P.act = 'sit';
      return goTo(A, P, seat.node, { x: seat.x, z: seat.z, deck: seat.deck }, put, () => stay(P, 'sitChair', seat.face, P.clock + between(R, KEEP.sit)));
    }
    act = 'stand';
  }
  if (act === 'stand') {
    const r = freeRail(A, comp);
    if (r >= 0) {
      A.spots.set(r, P);
      P.spot = r;
      P.act = 'stand';
      return goTo(A, P, r, null, put, () => stay(P, 'idle', N.nodes[r].out, P.clock + between(R, KEEP.stand)));
    }
  }
  P.act = 'walk';
  P.legs = Math.max(1, Math.round(between(R, KEEP.walk)));
  const to = pick(R, plainNodes(A, comp));
  return to ? goTo(A, P, to.i, null, put, () => stay(P, 'idle', P.face, P.clock + between(R, KEEP.pause))) : stay(P, 'idle', P.face, P.clock + 5);
}

/** To node b (and a last point): walked there, or (put: being put aboard) there at once. then: what he does on arriving. */
function goTo(A, P, b, last, put, then) {
  P.then = then;
  if (put) {
    const o = A.nav.nodes[b];
    const at = last ?? o;
    P.x = at.x;
    P.z = at.z;
    P.deck = at.deck;
    P.node = last ? -1 : o.i;
    P.back = last ? b : -1;
    P.path = null;
    then();
    return true;
  }
  if (!setWay(A, P, b, last)) {
    P.path = null;
    stay(P, 'idle', P.face, P.clock + 2);
    return false;
  }
  P.anim = 'walk';
  return true;
}

function stay(P, anim, face, until) {
  P.anim = anim;
  if (face) P.face = [face[0], face[1]];
  P.until = until;
  P.path = null;
  P.then = null;
}

/** Along his way this step: dt s at his speed; arrived, what he does there. */
function walk(A, P, dt) {
  let left = P.speed * dt;
  while (left > 0 && P.path && P.k < P.path.length) {
    const q = P.path[P.k];
    const dx = q.x - P.x, dz = q.z - P.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-6) P.face = [dx / d, dz / d];
    if (d <= left) {
      P.x = q.x;
      P.z = q.z;
      P.deck = q.deck;
      P.node = q.node;
      P.back = q.back ?? -1;
      left -= d;
      P.k++;
    } else {
      P.x += (dx / d) * left;
      P.z += (dz / d) * left;
      P.node = -1;
      P.back = -1;
      left = 0;
    }
  }
  if (P.path && P.k >= P.path.length) {
    P.path = null;
    const then = P.then;
    P.then = null;
    if (then) then();
    else P.anim = 'idle';
  }
}

/* ------------------------------------------------------------------ each step */

const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

/** How many passengers out on its decks for its riders. */
export const deckPassengers = (riders) => {
  const Q = PEOPLE.passengers;
  return Math.round(clampN((riders ?? 0) * Q.share, Q.least, Q.most));
};

function addPerson(A, role, now, docked, put) {
  const N = A.nav;
  const P = newPerson(A, role);
  P.clock = now;
  // (out of a saloon's door: a passenger's at random, a deckhand's the one by his lines (one at the bow's, one at the stern's))
  const doors = N.doors;
  if (!doors.length) return null;
  const L = role === 'deckhand' && N.lines.length ? N.lines[(P.n - 1) % N.lines.length] : null;
  const D = L ? doors.find((d) => N.comp[d.node] === N.comp[L.node]) ?? doors[0] : pick(A.R, doors);
  const o = N.nodes[D.node];
  P.x = o.x;
  P.z = o.z;
  P.deck = o.deck;
  P.node = o.i;
  A.people.push(P);
  nextAct(A, P, now, docked, put);
  return P;
}

/** One going back in: to the nearest door of his part of the decks, gone there. */
function sendIn(A, P) {
  const N = A.nav;
  release(A, P);
  P.leaving = true;
  const a = nodeNear(A, P);
  const doors = N.doors.filter((d) => N.comp[d.node] === N.comp[a]);
  if (!doors.length) return (P.gone = true);
  const D = doors.reduce((m, d) => (Math.hypot(N.nodes[d.node].x - P.x, N.nodes[d.node].z - P.z) < Math.hypot(N.nodes[m.node].x - P.x, N.nodes[m.node].z - P.z) ? d : m));
  P.then = () => (P.gone = true);
  if (!setWay(A, P, D.node)) P.gone = true;
  else P.anim = 'walk';
}

/** stepAboard: see the head of the file. */
export function stepAboard(sim, A, f, v, { docked = false, dt = 0.05, eye = null } = {}) {
  const w = sim.world;
  A.t += dt;
  const now = A.t;
  const want = deckPassengers(v?.riders?.length ?? 0);
  // (put aboard: everyone where they would be, the deckhands too)
  if (!A.filled) {
    A.filled = true;
    for (let k = 0; k < (PEOPLE.crew.n ?? 0); k++) addPerson(A, 'deckhand', now, docked, true);
    for (let k = 0; k < want; k++) addPerson(A, 'passenger', now, docked, true);
  } else if (docked) {
    // (at a berth: out of the doors and back in as its riders change, one a step)
    const pass = A.people.filter((P) => P.role === 'passenger' && !P.leaving && !P.gone);
    if (pass.length < want) addPerson(A, 'passenger', now, docked, false);
    else if (pass.length > want) {
      // (one not on his way somewhere: a stroller first, then one at a rail, else anyone)
      const idle = pass.filter((q) => !q.path);
      const P = idle.find((q) => q.act === 'walk') ?? idle.find((q) => q.act === 'stand') ?? idle[idle.length - 1];
      if (P) sendIn(A, P);
    }
  }
  for (const P of A.people) {
    if (P.gone) continue;
    P.clock = now;
    if (P.rec?.dead) P.dead = true;
    if (P.dead) continue;
    // (the deckhands to the lines as it comes alongside, to their rounds as it leaves: once at a point of the nav)
    P.wasDocked ??= docked;
    if (P.role === 'deckhand' && !P.path && P.wasDocked !== docked) {
      P.wasDocked = docked;
      nextAct(A, P, now, docked);
    }
    if (P.path) walk(A, P, dt);
    else if (now >= P.until && !P.leaving) {
      if (P.act === 'walk' && --P.legs > 0) {
        const to = pick(A.R, plainNodes(A, A.nav.comp[nodeNear(A, P)]));
        if (to) goTo(A, P, to.i, null, false, () => stay(P, 'idle', P.face, P.clock + between(A.R, KEEP.pause)));
        else stay(P, 'idle', P.face, now + 5);
      } else nextAct(A, P, now, docked);
    }
  }
  // (gone back in: off the deck, their records off the world)
  for (const P of A.people) if (P.gone && P.rec) dropRec(w, P);
  A.people = A.people.filter((P) => !P.gone);
  // (who is drawn: by the eye's distance)
  A.lodT -= dt;
  if (A.lodT <= 0) {
    A.lodT = LOD.every;
    lod(w, A, f, eye);
  }
  for (const P of A.people) if (P.rec) poseRec(A, f, P, eye);
}

/** personWorld: see the head of the file. */
export function personWorld(A, f, P, tilt = true) {
  const pose = f.body.pose;
  const R = pose.R, p = pose.p;
  const y = levelAt(A.nav.plan, P.deck, P.x, P.z);
  const q = [p[0] + R[0] * P.x + R[1] * y + R[2] * P.z, p[1] + R[3] * P.x + R[4] * y + R[5] * P.z, p[2] + R[6] * P.x + R[7] * y + R[8] * P.z];
  const [fx, fz] = P.face;
  const dx = R[0] * fx + R[2] * fz, dz = R[6] * fx + R[8] * fz;
  let frame = null;
  if (tilt) {
    const k = P.anim === 'sitChair' ? FEEL.sit : FEEL.stand;
    const T = rot(pose.yaw, pose.roll * k, pose.pitch * k);
    frame = { f: [T[0], T[3], T[6]], u: [T[1], T[4], T[7]], r: [T[2], T[5], T[8]], seatYaw: Math.atan2(-fz, fx) };
  }
  return { p: q, yaw: Math.atan2(dx, dz), frame, y };
}

function lod(w, A, f, eye) {
  const pose = f.body?.pose;
  const far = !eye || !pose || Math.hypot(pose.p[0] - eye[0], pose.p[2] - eye[2]) > LOD.far;
  const near = [];
  if (!far) {
    for (const P of A.people) {
      if (P.gone) continue;
      const q = personWorld(A, f, P, false).p;
      near.push([Math.hypot(q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]), P]);
    }
    near.sort((a, b) => a[0] - b[0]);
  }
  const want = new Set(near.slice(0, LOD.most).map((q) => q[1]));
  for (const P of A.people) {
    if (P.rec && !want.has(P) && !P.dead) dropRec(w, P);
    else if (!P.rec && want.has(P)) makeRec(w, A, P);
  }
}

function makeRec(w, A, P) {
  P.rec = {
    p: [0, 0, 0], yaw: 0, side: 'neutral', civilian: true, actTask: 'ferry', guardCtl: true, anim: P.anim ?? 'idle', moving: false, speed: 0,
    health: 100, name: P.name, unit: A.label, looks: P.looks, outfit: P.outfit, kitGiven: true, kit: KIT,
    loadout: 'unarmed', mass: 72, kitKg: 0, ferry: A.id, ferryRole: P.role,
  };
  (w.enemies ??= []).push(P.rec);
}

function dropRec(w, P) {
  const e = P.rec;
  P.rec = null;
  if (!e || !w?.enemies) return;
  const i = w.enemies.indexOf(e);
  if (i >= 0) w.enemies.splice(i, 1);
}

function poseRec(A, f, P, eye) {
  const e = P.rec;
  // (dead: where he fell, carried with the deck)
  if (e.dead) {
    e.p = personWorld(A, f, P, false).p;
    return;
  }
  const near = !!eye && Math.hypot(f.body.pose.p[0] - eye[0], f.body.pose.p[2] - eye[2]) < LOD.tilt;
  const W = personWorld(A, f, P, near);
  e.p = W.p;
  e.yaw = W.yaw;
  e.anim = P.anim ?? 'idle';
  e.moving = !!P.path;
  e.speed = e.moving ? P.speed : 0;
  e.state = 'calm';
  if (W.frame) {
    e.aboard = `ferry:${A.id}`;
    e.frame = { f: W.frame.f, u: W.frame.u, r: W.frame.r };
    e.seatYaw = W.frame.seatYaw;
  } else if (e.aboard != null) {
    e.aboard = null;
    e.frame = null;
  }
}

/** dropAboard: see the head of the file. */
export function dropAboard(w, A) {
  for (const P of A?.people ?? []) dropRec(w, P);
}
