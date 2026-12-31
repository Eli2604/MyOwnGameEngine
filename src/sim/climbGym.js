import { readRoute, startAIClimb, stepAIClimb, lowerOff } from '../ai/climbAI.js';
import { PLAN } from '../ai/climbPlan.js';
import { rockFrame } from '../ai/climb.js';
import { clearOut, standClear } from './climbers.js';
import { dressedAs } from '../ai/archetypes.js';
import { timeOf } from './clock.js';
import { LIVE } from '../render/quality.js';
import { newConversation, addLine } from '../story/dialogue.js';
import { LEAD_CLIPS } from './climbGymLayout.js';
import { simRandom, mulberryOn } from './rng.js';
import { touchBar, leanOn } from './handContacts.js';
import { search } from './navSearch.js';
import { toggleDoor } from './doors.js';
import { DOOR_WALK, doorOnWay, startDoorWalk, stepDoorWalk, pastDoor } from './doorWalk.js';
import { tuned } from '../rig/rigTuning.js';
import { exampleAgent } from '../ai/kitAgents.js';
import PEOPLE from '../files/rules/climbGym.json' with { type: 'json' };
import BLANK from '../files/rules/blankPerson.json' with { type: 'json' };

/**
 * The climbing gym's life (PLAN3 DR; library/models/climbGym.json `climbGyms`, its plan sim/climbGymLayout.js, drawn by render/climbGym.js and
 * the figures' renderer). Pure logic, no three.js.
 *
 * Its people are people of the world (w.enemies: civilians, nobody's enemy, their AI held off:
 * actTask 'gym'), each with his own looks (ai/archetypes.js dressedAs: street clothes, then the
 * climbing clothes and shoes he changes into, a chalk bag, a harness for the ropes), his level
 * (regular, veteran, elite: the routes he tries), his day here:
 *
 *  - members come along the street (from either end), in at the door, check in at the desk (the
 *    receptionist scans their card), change in the changing room (out of their street clothes),
 *    warm up (stretching on the warm-up mats, arm circles, a few easy moves), then a session:
 *      boulderers: a problem at a time on the bouldering walls (their route's colour only: the route
 *      planned at its foot, ai/climbPlan.js; climbed by the technique rules, ai/climbAI.js), chalking
 *      up first; the top hold matched, then a drop to the mats, or a fall onto them when pumped; a
 *      rest on the benches between, watching the others, chatting;
 *      roped pairs: tie in (a figure eight), check each other, one climbs, the other belays at the
 *      wall's foot (on the lead wall the rope clipped into the quickdraws as he goes: a fall is a lead
 *      fall, ai/topRope.js ropeCatch from the last clip), lowered off at the top, then they swap;
 *      on the auto-belays one climbs alone, clipped in, let down by it;
 *      some train: hangs on the hangboards, the campus board, the system board;
 *    then (most) the bar, then change again and leave by the door and along the street;
 *  - numbers by the time of day (busyAt: quiet mornings, a lunch bump, packed evenings; closed at
 *    night), at most `cap` people at once (× the quality's crowdNear): the gym full is bounded;
 *  - the bar: a bartender behind the counter. One queues, orders (a coffee, a beer, a soft drink from
 *    the fridge, a tea), pays (the card on the reader), waits at the pick-up end while he makes it
 *    (the coffee machine: grind, tamp, the shot, steamed milk; the tap; a bottle from the fridge,
 *    opened), takes it to a table, sits and drinks (talking with whoever sits there), leaves the
 *    empty on the table; he collects the empties when the queue is empty and washes them;
 *  - the receptionist at the desk; the desk and the bar open from GYM.open to GYM.close.
 *
 * G (world.climbGyms[k], in the world's frame: gymToWorld): its spots and ways; its state: people,
 * queue, drinks, taken routes and spots, stats. Events: 'gymArrive', 'gymLeave', 'matLand' (a drop
 * or a fall onto the mats), 'ropeClip', 'drinkOrder', 'cardPay', 'coffeeMachine', 'beerTap', 'glassWash'.
 */
// its numbers: public/examples/rigs/climb-gym.rig.json, rig climbGym's tuning 'gym.*' (PLAN3 HH, FEAT-206 WP-5; live:
// the Rig workbench's Tuning): cap, open, close, walk, arriveEvery, stay, checkin, change, warm, chalk, read, climbMax,
// rest, hang, campus, drinkFor, collectAt
export const GYM = tuned('climb-gym#climbGym', {}, { group: 'gym' });
// its people's rules (FEAT-306): src/files/rules/climbGym.json: agent, tries, ropeRest, lower, propPad, personal, belay
export const GYM_PEOPLE = Object.fromEntries(Object.entries(PEOPLE).filter(([k]) => !k.startsWith('_')));
/** The drinks of the bar: what it is, how long it takes, where he makes it, its price (the rig's tuning 'drinks.*'). */
export const DRINKS = tuned('climb-gym#climbGym', {}, { group: 'drinks' });
/** What they order ([drink, weight]: drinkMix) and how busy it is by the hour ([hour, 0 closed … 1 packed]: busy): 'day.*'. */
export const GYM_DAY = tuned('climb-gym#climbGym', {}, { group: 'day' });
export function busyAt(h) {
  h = ((h % 24) + 24) % 24;
  const BUSY = GYM_DAY.busy;
  for (let i = 1; i < BUSY.length; i++) if (h <= BUSY[i][0]) {
    const [a, va] = BUSY[i - 1], [b, vb] = BUSY[i];
    return va + ((vb - va) * (h - a)) / (b - a || 1);
  }
  return 0;
}
/** How many people at most (the quality's crowd scale: medium 22, high 33, ultra 44). */
export const gymCap = () => Math.round(GYM.cap * (LIVE.crowdNear ?? 1));

const NAMES_M = ['Tom', 'Jonas', 'Omar', 'Pieter', 'Lars', 'Kofi', 'Marco', 'Ben', 'Felix', 'Hugo', 'Sam', 'Yusuf', 'Ivan', 'Leo', 'Noah', 'David'];
const NAMES_W = ['Lena', 'Maya', 'Amira', 'Hana', 'Sofia', 'Julia', 'Nina', 'Iris', 'Clara', 'Zoe', 'Tara', 'Rosa', 'Grace', 'Emma', 'Lucy', 'Mia'];
const LEVELS = ['regular', 'veteran', 'elite'];
export const SKILLS = { regular: ['vault', 'mantle', 'climbJump', 'rockClimb'], veteran: ['vault', 'mantle', 'climbJump', 'rockClimb', 'crimping'], elite: ['vault', 'mantle', 'climbJump', 'rockClimb', 'crimping', 'overhangs', 'dyno'] };
/** The hardest route (difficulty 0 … 5, models/climbRock.js GYM_GRADES) each level tries. */
export const MAX_D = { regular: 2, veteran: 3, elite: 5 };
// (a climber's: the blank person's with his IFAK and water, FEAT-274 WP-REBASE stage 2: src/files/rules/blankPerson.json everyday)
const KIT = { ...BLANK.everyday };
const LINES = {
  boulder: ['That crimp on the blue is brutal.', 'Did you flash the yellow?', 'Try it with a heel hook.', 'So close! Again.', 'My skin is done for today.', 'The cave is all about the feet.', 'Allez!', 'Nice send!', 'Drop knee there, trust me.'],
  belay: ['On belay?', 'Belay on.', 'Climbing.', 'Climb on.', 'Take!', 'Got you.', 'Lowering.', 'Clip!', 'Slack, please.', 'Watch me here!'],
  bar: ['A flat white, please.', 'Just a lemonade.', 'A pint, please, I earned it.', 'Mint tea for me.', 'Water, please.'],
  barman: ['Coming right up.', 'Tap your card on the reader.', 'Here you go.', 'Anything else?', 'Good session?', 'Enjoy!'],
  desk: ['Morning! Card?', 'Have a good session.', 'Shoes are in the rental box if you need them.', 'Evening! The new set is on the comp wall.'],
  table: ['The new set on the comp wall is sick.', 'I finally sent the black in the cave.', 'Same time Thursday?', 'My forearms are toast.', 'You should try the lead wall.', 'That volume problem took me ages.'],
};
const pickOf = (L, k) => L[((k % L.length) + L.length) % L.length];
const hyp = Math.hypot;

/* ------------------------------------------------------------------ the gym into the world */

/** A gym spec of a model (sim/climbGymLayout.js gymLayout) into the world's frame (models/voxelizer.js). */
export function gymToWorld(g, toWorld, dirToWorld, owner) {
  const P = (q) => toWorld(q[0], q[1] ?? 0, q[2]);
  const S = (s) => {
    const p = P(s);
    const d = dirToWorld([s[3] ?? 0, 0, s[4] ?? 1]);
    return [p[0], p[1], p[2], d[0], d[2]];
  };
  const rect = (r) => {
    const a = P([r[0], 0, r[1]]), b = P([r[2], 0, r[3]]);
    return [Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2])];
  };
  const nodes = Object.fromEntries(Object.entries(g.nodes).map(([k, q]) => [k, P(q)]));
  return {
    owner,
    members: g.members ?? 1,
    origin: P([0, 0, 0]),
    floorY: P([0, 0, 0])[1],
    nodes,
    edges: g.edges.map((e) => e.slice()),
    door: P([g.door.x, 0, g.door.z]),
    desk: { staff: S(g.desk.staff), member: S(g.desk.member), via: g.desk.via },
    changing: Object.fromEntries(Object.entries(g.changing).map(([k, c]) => [k, { spots: c.spots.map(S), via: c.via }])),
    warm: g.warm.map((q) => ({ s: S(q.s), via: q.via })),
    benches: g.benches.map((q) => ({ s: S(q.s), via: q.via, watch: q.watch })),
    stand: (() => {
      const out = [];
      const step = 2.2;
      for (let bx = -g.W / 2 + 1; bx < g.W / 2 - 1; bx += step) {
        for (let bz = -g.D / 2 + 1; bz < g.D / 2 - 1; bz += step) {
          // skip mats (climbing areas): people stand on the floor between them
          let onMat = false;
          for (const M of g.mats ?? []) {
            const r = M.r;
            if (bx >= r[0] && bx <= r[2] && bz >= r[1] && bz <= r[3]) { onMat = true; break; }
          }
          if (onMat) continue;
          // (nor in a prop: a bench, a table, the counter)
          if ((g.props ?? []).some((q) => bx > q.r[0] - 0.5 && bx < q.r[2] + 0.5 && bz > q.r[1] - 0.5 && bz < q.r[3] + 0.5)) continue;
          const p = toWorld(bx, 0, bz);
          out.push({ s: [p[0], p[1], p[2], 0, 1], via: null });
        }
      }
      return out;
    })(),
    train: { hang: g.train.hang.map((q) => ({ s: S(q.s), bar: P(q.bar), via: q.via })), campus: { s: S(g.train.campus.s), via: g.train.campus.via } },
    mats: g.mats.map((M) => ({ r: rect(M.r), h: M.h })),
    // (what stands on the floor that no one walks through: their paths round them, aroundProps)
    props: (g.props ?? []).map((q) => ({ k: q.k, r: rect(q.r) })),
    floors: (g.floors ?? []).map((M) => ({ r: rect(M.r), h: M.h })),
    bar: {
      staff: S(g.bar.staff), order: S(g.bar.order), pickup: S(g.bar.pickup), queue: g.bar.queue.map(S),
      coffee: S(g.bar.coffee), tap: S(g.bar.tap), fridge: S(g.bar.fridge), sink: S(g.bar.sink), via: g.bar.via, staffVia: g.bar.staffVia,
      counterTop: P(g.bar.counter[0])[1],
    },
    tables: g.tables.map((T) => ({ c: P(T.c), seats: T.seats.map(S), via: T.via })),
    buckets: g.buckets.map(P),
    box: rect([-g.W / 2, -g.D / 2, g.W / 2, g.D / 2]),
  };
}

/* ------------------------------------------------------------------ ways */

/** The floor's top at (x, z): the hall's floors as drawn (concrete, rubber, oak, the street's pavement), the mats' tops. */
export function floorAt(G, x, z) {
  let y = G.floorY;
  for (const L of [G.mats, G.floors ?? []]) for (const M of L) if (x >= M.r[0] && x <= M.r[2] && z >= M.r[1] && z <= M.r[3]) y = Math.max(y, G.floorY + M.h);
  return y;
}
function graphOf(G) {
  if (G.adj) return G.adj;
  const A = new Map(Object.keys(G.nodes).map((k) => [k, []]));
  for (const [a, b] of G.edges) {
    const d = hyp(G.nodes[a][0] - G.nodes[b][0], G.nodes[a][2] - G.nodes[b][2]);
    A.get(a)?.push([b, d]);
    A.get(b)?.push([a, d]);
  }
  return (G.adj = A);
}
/** The nearest way-point to p (its name). */
function nearestNode(G, p) {
  let best = null, bd = Infinity;
  // (on his side of the hall's front: from the changing room by the front wall the street's end was nearer, and he
  // walked into the wall to it)
  const out = G.box ? p[2] > G.box[3] : null;
  for (const [k, q] of Object.entries(G.nodes)) {
    if (out != null && q[2] > G.box[3] !== out) continue;
    const d = hyp(q[0] - p[0], q[2] - p[2]);
    if (d < bd) (bd = d), (best = k);
  }
  return best;
}
/** The way-points from a to b (names), the shortest. */
export function nodePath(G, a, b) {
  const A = graphOf(G);
  const R = search({ start: a, goal: b, next: (u, add) => {
    for (const [v, d] of A.get(u) ?? []) add(v, d);
  } });
  if (!R.found) return [a, b];
  return R.path(b);
}
/**
 * His way from where he is to a spot (by its way-point `via`), round the props (aroundProps). `approach` (m): a seat
 * or a bench is come to from a point that far along its facing (+: in front of it, a bench; −: behind it, a chair at a
 * table), not across its neighbours.
 */
function wayTo(G, p, spot, via, approach = 0) {
  const from = nearestNode(G, p);
  const pts = nodePath(G, from, via ?? nearestNode(G, spot)).map((k) => G.nodes[k]);
  // (the first way-point left out when the second is nearer to him than it is: no going back to it)
  if (pts.length > 1 && hyp(pts[1][0] - p[0], pts[1][2] - p[2]) < hyp(pts[1][0] - pts[0][0], pts[1][2] - pts[0][2])) pts.shift();
  const way = pts.map((q) => [q[0], q[2]]);
  if (approach && spot[3] != null) way.push([spot[0] + spot[3] * approach, spot[2] + spot[4] * approach]);
  way.push([spot[0], spot[2]]);
  return aroundProps(G, [p[0], p[2]], way);
}

/**
 * Does the segment a→b pass through the inside of the box r [x0, z0, x1, z1]? (Liang–Barsky: its clipped part longer
 * than nothing; along an edge or through a corner only: no.)
 */
export function segHitsRect(ax, az, bx, bz, r) {
  const dx = bx - ax, dz = bz - az;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, ax - r[0]], [dx, r[2] - ax], [-dz, az - r[1]], [dz, r[3] - az]]) {
    if (Math.abs(p) < 1e-12) {
      if (q <= 1e-9) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t1 - t0 <= 1e-9) return false;
  }
  return t1 - t0 > 1e-9;
}
const inRect = (x, z, r) => x > r[0] && x < r[2] && z > r[1] && z < r[3];
const padRect = (r, d) => [r[0] - d, r[1] - d, r[2] + d, r[3] + d];
/** The props' boxes kept off (G.props, padded by GYM_PEOPLE.propPad: his body's room). */
function propBoxes(G) {
  const pad = GYM_PEOPLE.propPad ?? 0.3;
  if (G.propBox?.pad === pad && G.propBox.n === (G.props?.length ?? 0)) return G.propBox.list;
  const list = (G.props ?? []).map((q) => padRect(q.r, pad));
  G.propBox = { pad, n: G.props?.length ?? 0, list };
  return list;
}
/**
 * A walk's points (from `from`, [x, z]) round the props (FEAT-306: they walked through the benches, the desk, the
 * counter): each leg that passes through a prop's padded box (one he starts in or goes to left out: his seat, his
 * table) goes round it by its corners, the shorter way that he can walk; the legs checked again, a few rounds at most.
 * Pure: G's props and walkable().
 */
export function aroundProps(G, from, way) {
  const boxes = propBoxes(G);
  if (!boxes.length || !way?.length) return way;
  const out = way.map((q) => q.slice());
  const eps = 0.03;
  // (out of a box he is in, a bench he sat on, by its nearest side; into the one he goes to by its nearest side to him)
  const side = (p, r) => {
    const d = [p[0] - r[0], r[2] - p[0], p[1] - r[1], r[3] - p[1]];
    const k = d.indexOf(Math.min(...d));
    return k === 0 ? [r[0] - eps, p[1]] : k === 1 ? [r[2] + eps, p[1]] : k === 2 ? [p[0], r[1] - eps] : [p[0], r[3] + eps];
  };
  const startIn = boxes.find((r) => inRect(from[0], from[1], r));
  if (startIn && !inRect(out[0][0], out[0][1], startIn)) out.unshift(side(from, startIn));
  const end = out[out.length - 1];
  const endIn = boxes.find((r) => inRect(end[0], end[1], r));
  const before = out.length > 1 ? out[out.length - 2] : from;
  if (endIn && endIn !== startIn && !inRect(before[0], before[1], endIn)) out.splice(out.length - 1, 0, side(end, endIn));
  let a = from;
  for (let i = 0, guard = 0; i < out.length && guard < 60; guard++) {
    const b = out[i];
    // (a way-point within a box's room but not in the prop, the changing room's door by the desk: the prop itself kept off)
    const raw = (G.props ?? []).map((q) => padRect(q.r, eps));
    const hit = boxes.map((r, k) => (inRect(a[0], a[1], r) || inRect(b[0], b[1], r) ? raw[k] : r)).find((r) => !inRect(a[0], a[1], r) && !inRect(b[0], b[1], r) && segHitsRect(a[0], a[1], b[0], b[1], r));
    if (!hit) {
      a = b;
      i++;
      continue;
    }
    // its corners (just outside it), in turn round it
    const C = [[hit[0] - eps, hit[1] - eps], [hit[2] + eps, hit[1] - eps], [hit[2] + eps, hit[3] + eps], [hit[0] - eps, hit[3] + eps]];
    const sees = (p, q) => !segHitsRect(p[0], p[1], q[0], q[1], hit);
    let best = null;
    for (let s = 0; s < 4; s++) {
      if (!sees(a, C[s])) continue;
      for (const dir of [1, 3]) {
        const path = [C[s]];
        let k = s, len = hyp(C[s][0] - a[0], C[s][1] - a[1]);
        for (let n = 0; n < 3 && !sees(path[path.length - 1], b); n++) {
          const k2 = (k + dir) % 4;
          len += hyp(C[k2][0] - C[k][0], C[k2][1] - C[k][1]);
          path.push(C[k2]);
          k = k2;
        }
        if (!sees(path[path.length - 1], b)) continue;
        if (!path.every((q) => walkable(G, q[0], q[1]))) continue;
        len += hyp(b[0] - path[path.length - 1][0], b[1] - path[path.length - 1][1]);
        if (!best || len < best.len) best = { len, path };
      }
    }
    if (!best) {
      a = b;
      i++;
      continue;
    }
    out.splice(i, 0, ...best.path);
  }
  return out;
}

/* ------------------------------------------------------------------ people */

const person = (name, p, look, o = {}) => ({
  p: p.slice(0, 3), yaw: 0, side: 'neutral', civilian: true, actTask: 'gym', guardCtl: true, anim: 'idle', moving: false, speed: 0,
  health: 100, name, looks: look.looks, outfit: look.outfit, kitGiven: true, kit: { ...KIT, gear: { headset: false, scarf: false, face: 'none' } }, loadout: 'unarmed', armour: false, helmet: false,
  mass: 70, kitKg: 0, careful: true, gym: true, sculpt: 'civilian', archetype: 'civilian', ...o,
});

function rngOf(G) {
  G.seed = (G.seed ??= 1234567) >>> 0;
  return () => mulberryOn(G); // (its state kept on the gym: saved with it)
}

/** A new member (not yet in): his name, his looks (street and climbing), his level, what he comes for. */
function newMember(G, R, o = {}) {
  const k = (G.made = (G.made ?? 0) + 1);
  const woman = R() < 0.42;
  const name = `${pickOf(woman ? NAMES_W : NAMES_M, Math.floor(R() * 64))} ${String.fromCharCode(65 + Math.floor(R() * 26))}.`;
  const level = o.level ?? LEVELS[R() < 0.45 ? 0 : R() < 0.7 ? 1 : 2];
  const kind = o.kind ?? (R() < 0.55 ? 'boulder' : R() < 0.72 ? 'rope' : 'train');
  const v = k * 7 + Math.floor(R() * 5);
  const street = dressedAs(G.cold ? 'winter' : 'home', v);
  const climb = dressedAs('climber', v);
  // (the same face, hair and skin in both: only the clothes change)
  const same = { hair: street.looks.hair, beard: street.looks.beard, hairColour: street.looks.hairColour, skin: street.looks.skin, age: street.looks.age, groom: street.looks.groom };
  // (the gym's climber agent's looks under his own: his clothes varied, his face, hair and skin his own)
  const X = exampleAgent(GYM_PEOPLE.agent ?? 'climber');
  const base = X?.looks ? JSON.parse(JSON.stringify(X.looks)) : {};
  delete base.jewellery;
  delete base.freckles;
  climb.looks = { ...base, ...climb.looks, ...same, ...(woman ? { beard: 'clean' } : {}) };
  street.looks = { ...street.looks, ...(woman ? { beard: 'clean' } : {}) };
  return {
    id: k, name, woman, level, kind, room: woman ? 'w' : 'm',
    street, climb,
    walk: GYM.walk[0] + R() * (GYM.walk[1] - GYM.walk[0]),
    stay: GYM.stay[0] + R() * (GYM.stay[1] - GYM.stay[0]),
    thirsty: R() < 0.72,
    drink: pickWeighted(GYM_DAY.drinkMix, R),
    climbs: 0, falls: 0, sends: 0,
  };
}
function pickWeighted(L, R) {
  const tot = L.reduce((s, [, w]) => s + w, 0);
  let r = R() * tot;
  for (const [k, w] of L) if ((r -= w) <= 0) return k;
  return L[0][0];
}

/** Into the world: his record, at p. */
function enter(w, G, P, p, look) {
  // (keep newcomers from being placed on top of someone already in the gym)
  let x = p[0], z = p[2];
  const outside0 = z > (G.box[3] ?? 0) + 0.5;
  for (let tries = 0; tries < 8; tries++) {
    let clash = false;
    for (const Q of G.people) {
      if (hyp(Q.e.p[0] - x, Q.e.p[2] - z) < 1.4) { clash = true; break; }
    }
    if (!clash) break;
    x += (Math.random() - 0.5) * 2.4;
    if (!outside0) z += (Math.random() - 0.5) * 2.4;
  }
  // (keep him off the walls and out of the solid parts: inside the hall, the door, or the street in front)
  const [mnX, mnZ, mxX, mxZ] = G.box;
  const outside = outside0;
  const doorX = Array.isArray(G.door) ? G.door[0] : (G.door?.x ?? (mnX + mxX) / 2);
  if (outside) {
    // on the street in front: keep him on the pavement, but do not pull street arrivals into the door strip
    z = Math.max(mxZ + 0.5, Math.min(mxZ + 8, z));
    x = Math.max(mnX - 4, Math.min(mxX + 4, x));
  } else {
    x = Math.max(mnX - 2, Math.min(mxX + 2, x));
    const inDoor = Math.abs(x - doorX) <= 2.2 / 2 + 0.3;
    if (inDoor) z = Math.max(mnZ + 0.6, Math.min(mxZ + 2.0, z));
    else z = Math.max(mnZ + 0.6, Math.min(mxZ - 0.6, z));
    x = Math.max(mnX + 0.6, Math.min(mxX - 0.6, x));
  }
  p = [x, p[1], z];
  // (a climber, not a soldier: ai/archetypes.js climber, FEAT-456; his tree the level's climbing)
  const e = person(P.name, p, look, { skills: SKILLS[P.level], gymId: P.id, gear: null, archetype: 'climber' });
  e.p[1] = floorAt(G, e.p[0], e.p[2]);
  w.enemies.push(e);
  P.e = e;
  G.people.push(P);
  return e;
}
function leaveWorld(w, G, P) {
  const i = w.enemies.indexOf(P.e);
  if (i >= 0) w.enemies.splice(i, 1);
  releaseAll(G, P);
  P.gone = true;
  G.people.splice(G.people.indexOf(P), 1);
}
function releaseAll(G, P) {
  for (const [k, v] of G.taken) if (v === P) G.taken.delete(k);
  const q = G.queue.indexOf(P);
  if (q >= 0) G.queue.splice(q, 1);
}
const take = (G, key, P) => (G.taken.has(key) && G.taken.get(key) !== P ? false : (G.taken.set(key, P), true));
const free = (G, key, P) => G.taken.get(key) === P && G.taken.delete(key);

/**
 * His kit, as the gym's climber agent (GYM_PEOPLE.agent: public/examples/agents/climber.agent.json, WP-KITS) carries it: none of
 * the soldier's (no headset, no scarf, no boots: his climbing shoes, the 📦 kit/garments/climbing-shoes; a chalk bag; a
 * harness when he is on the ropes, the rope at his belt when he leads); in his street clothes his own shoes and nothing.
 * FEAT-306: they climbed in the soldier's body, his boots and his shemagh (the kit without its gear: all of it on).
 */
export function gymKit(P, climbing) {
  if (!climbing) return { ...KIT, gear: { headset: false, scarf: false, face: 'none' } };
  const X = exampleAgent(GYM_PEOPLE.agent ?? 'climber');
  const gear = JSON.parse(JSON.stringify(X?.kit?.gear ?? {}));
  const rope = P.kind === 'rope';
  gear.acc = [...new Set([...(gear.acc ?? []), 'chalkBag', 'harness'])].filter((a) => a !== 'harness' || rope);
  gear.tools = rope && P.lead ? (gear.tools ?? []).filter((t) => t.id === 'rope') : [];
  Object.assign(gear, { feet: 'climbing', headset: false, scarf: false });
  if (!gear.face || gear.face === 'auto') gear.face = 'none';
  return { ...KIT, ...(X?.kit ?? {}), primary: 'none', sidearm: 'none', gear };
}
/** His clothes: the street's or the climbing ones (his gear with them: shoes, a chalk bag, a harness for the ropes). */
function dress(P, climbing) {
  const L = climbing ? P.climb : P.street;
  P.e.looks = L.looks;
  P.e.outfit = L.outfit;
  P.e.kit = gymKit(P, climbing);
  P.e.gear = climbing ? { shoes: true, chalkBag: true, harness: P.kind === 'rope', chalk: 0 } : null;
  P.dressed = climbing;
}

/* ------------------------------------------------------------------ the tasks */

/**
 * His plan from the door: a list of tasks, each { do, ... }, done in turn (stepPerson). After the
 * session's tasks, more are added as he goes (another climb, a rest) until his stay is up.
 */
function arrivalPlan(P) {
  return [{ do: 'walk', to: 'desk' }, { do: 'checkin' }, { do: 'walk', to: 'change' }, { do: 'change', climbing: true }, { do: 'walk', to: 'warm' }, { do: 'warm' }, { do: 'session' }];
}
function leavingPlan(P) {
  return [...(P.thirsty && !P.hadDrink ? [{ do: 'bar' }] : []), { do: 'walk', to: 'change' }, { do: 'change', climbing: false }, { do: 'walk', to: 'out' }, { do: 'gone' }];
}

function say(w, G, e, text, chat = null) {
  e.said = { text, until: (w.time ?? 0) + 3.5 };
  if (!chat) return;
  const n = addLine(chat.conv, { id: `${chat.id}-${chat.conv.nodes.length}`, who: 'agent', text });
  n.speaker = e.name;
  const prev = chat.conv.nodes[chat.conv.nodes.length - 2];
  if (prev) prev.next = n.id;
  chat.lines.push({ who: e.name, name: e.name, text });
  chat.i = chat.lines.length - 1;
  chat.p = e.p.slice();
  chat.t = w.time ?? 0;
}
/** A talk between people here (story/dialogue.js), kept on w.voyageChats for the dialogue box (src/story/yardTalk.js chatNear). */
function openTalk(w, title, p) {
  const id = `gym-${(w.chatSeq = (w.chatSeq ?? 0) + 1)}`;
  const conv = newConversation(title, '*', { id, text: '…' });
  conv.nodes = [];
  conv.start = null;
  const C = { id, conv, lines: [], i: -1, p: p.slice(), t: w.time ?? 0, title };
  const L = (w.voyageChats ??= []);
  L.push(C);
  if (L.length > 8) L.shift();
  return C;
}

/** Walk on along his way (P.way: [x, z] points). True when he is there. */
function walkOn(G, P, dt) {
  const e = P.e;
  while (P.way?.length) {
    const q = P.way[0];
    const dx = q[0] - e.p[0], dz = q[1] - e.p[2];
    const d = hyp(dx, dz);
    const s = P.walk * dt;
    if (d <= s + 1e-6) {
      e.p[0] = q[0];
      e.p[2] = q[1];
      P.way.shift();
      dt -= d / P.walk;
      if (dt <= 0) break;
      continue;
    }
    const nx = e.p[0] + (dx / d) * s;
    const nz = e.p[2] + (dz / d) * s;
    // (do not walk through walls: only the floor and the front door)
    if (!walkable(G, nx, nz)) {
      e.anim = 'idle';
      e.moving = false;
      e.speed = 0;
      // (blocked a while: his way found again from where he is, by the nearest way-point, round the props)
      P.blocked = (P.blocked ?? 0) + dt;
      if (P.blocked > 1.5) {
        P.blocked = 0;
        const end = P.way[P.way.length - 1];
        const q = [end[0], e.p[1], end[1]];
        const from = nearestNode(G, e.p);
        const pts = nodePath(G, from, nearestNode(G, q)).map((k) => [G.nodes[k][0], G.nodes[k][2]]);
        P.way = aroundProps(G, [e.p[0], e.p[2]], [...pts, [end[0], end[1]]]);
      }
      return false;
    }
    P.blocked = 0;
    e.p[0] = nx;
    e.p[2] = nz;
    e.yaw = Math.atan2(dx, dz);
    e.p[1] = floorAt(G, e.p[0], e.p[2]);
    e.anim = 'walk';
    e.moving = true;
    e.speed = P.walk;
    return false;
  }
  e.p[1] = floorAt(G, e.p[0], e.p[2]);
  e.moving = false;
  e.speed = 0;
  return true;
}
const face = (e, s) => (e.yaw = Math.atan2(s[3], s[4]));
/** Is (x, z) a walkable spot (inside the hall, or through the front door)? */
function walkable(G, x, z) {
  const [mnX, mnZ, mxX, mxZ] = G.box;
  // the street in front of the hall (outside): walkable along the whole front
  if (z > mxZ) return x >= mnX - 4 && x <= mxX + 4 && z <= mxZ + 3.0;
  // the front door corridor: may step outside a little
  const doorX = Array.isArray(G.door) ? G.door[0] : (G.door?.x ?? (mnX + mxX) / 2);
  const inDoor = Math.abs(x - doorX) <= 2.2 / 2 + 0.3;
  if (inDoor) return z >= mnZ + 0.4 && z <= mxZ + 3.0;
  // inside the hall
  if (x < mnX + 0.4 || x > mxX - 0.4) return false;
  return z >= mnZ + 0.4 && z <= mxZ - 0.4;
}
const at = (e, s) => {
  e.p[0] = s[0];
  e.p[2] = s[2];
};

/** A free spot of a list (each { s, via } or a bare spot), taken for him: its index, or -1. */
function freeSpot(G, list, key, P, R, near = null) {
  const idx = list.map((_, i) => i).filter((i) => !G.taken.has(`${key}:${i}`) || G.taken.get(`${key}:${i}`) === P);
  if (!idx.length) return -1;
  if (near) idx.sort((a, b) => hyp(sOf(list[a])[0] - near[0], sOf(list[a])[2] - near[2]) - hyp(sOf(list[b])[0] - near[0], sOf(list[b])[2] - near[2]));
  const i = near ? idx[0] : idx[Math.floor(R() * idx.length)];
  take(G, `${key}:${i}`, P);
  return i;
}
const sOf = (q) => q.s ?? q;

/** The walls (their records in world.climbRocks) of this gym, by use: 'boulder', 'rope', 'board'. */
function wallsOf(w, G) {
  if (G.walls && G.walls.n === (w.climbRocks?.length ?? 0)) return G.walls;
  const [x0, z0, x1, z1] = G.box;
  const list = (w.climbRocks ?? []).filter((r) => r.spec.surface === 'gym' && r.origin[0] > x0 - 1 && r.origin[0] < x1 + 1 && r.origin[2] > z0 - 1 && r.origin[2] < z1 + 1);
  const out = { n: w.climbRocks?.length ?? 0, all: list, boulder: [], rope: [], board: [] };
  for (const r of list) {
    const use = r.spec.belay && r.spec.belay !== 'none' ? 'rope' : r.origin[2] > z0 + 6 ? 'board' : 'boulder';
    out[use].push(r);
  }
  return (G.walls = out);
}
/** A route for him on walls of a use: [rec, route] free and not too hard for him (null: none). */
function routeFor(G, P, recs, R) {
  const opts = [];
  for (const rec of recs) for (const rt of rec.spec.routes ?? []) {
    if (rt.d > MAX_D[P.level] || G.taken.has(`route:${recs.indexOf(rec)}:${rec.origin.join()}:${rt.id}`)) continue;
    // (two side by side on a narrow wall: not when the next route is being climbed)
    opts.push([rec, rt]);
  }
  if (!opts.length) return null;
  // (his project: a route he has tried before, more likely)
  const [rec, rt] = opts[Math.floor(R() * opts.length)];
  return { rec, rt, key: `route:${recs.indexOf(rec)}:${rec.origin.join()}:${rt.id}` };
}
/** The foot of a route (where he stands to read it, on the mats or the floor): world point and facing. */
function routeFoot(rec, rt, side = 0) {
  const F = rockFrame(rec);
  const b = F.toWorld([rt.u + side, 0, Math.max(0.75, clearOut(rec.spec, 0)) + (side ? 0.6 : 0)]);
  const out = F.dirToWorld([0, 0, 1]);
  return [b[0], b[1], b[2], -out[0], -out[2]];
}

/* ------------------------------------------------------------------ the session */

/** What he does next in his session: another climb, a rest, training; or, his stay up, the way out. */
function nextInSession(w, G, P, R) {
  const t = w.time ?? 0;
  if (t - P.since > P.stay && !P.partner?.climbing) return leavingPlan(P);
  const W = wallsOf(w, G);
  if (P.kind === 'rope' && P.partner && !P.partner.gone) {
    // a pair: the leader of the two picks the route; the other comes along to belay
    if (P.lead) return [{ do: 'ropePair' }, { do: 'rest' }];
    return [{ do: 'follow' }];
  }
  if (P.kind === 'rope') return [{ do: 'autoBelay' }, { do: 'rest' }];
  if (P.kind === 'train') {
    const k = P.climbs % 3;
    return k === 0 ? [{ do: 'hang' }, { do: 'rest', short: true }] : k === 1 ? [{ do: 'campus' }, { do: 'rest', short: true }] : [{ do: 'climb', on: W.board.length ? 'board' : 'boulder' }, { do: 'rest' }];
  }
  return [{ do: 'climb', on: 'boulder' }, ...(R() < 0.75 ? [{ do: 'rest' }] : [])];
}

function stepPerson(sim, G, P, dt, R) {
  const w = sim.world;
  const e = P.e;
  if (e.dead) return;
  e.actTask = 'gym';
  const T = P.tasks[0];
  if (!T) {
    P.tasks.push(...nextInSession(w, G, P, R));
    return;
  }
  const done = () => {
    P.tasks.shift();
    P.t = 0;
    P.way = null;
    e.lookAt = null;
  };
  P.t = (P.t ?? 0) + dt;
  switch (T.do) {
    case 'walk': {
      if (!P.way) {
        const spot = spotFor(G, P, T.to, R);
        if (!spot) {
          // (nowhere free: wait a moment)
          e.anim = 'idle';
          if (P.t > 4) done();
          return;
        }
        T.spot = spot.s;
        P.way = wayTo(G, e.p, spot.s, spot.via);
      }
      if (walkOn(G, P, dt)) {
        if (T.spot[3] != null) face(e, T.spot);
        e.anim = 'idle';
        done();
      }
      return;
    }
    case 'checkin': {
      // the card scanned at the desk, a word with the receptionist
      e.anim = 'talk';
      if (P.t < dt * 1.5) {
        say(w, G, e, pickOf(['Hi!', 'Evening!', 'Hello again.'], P.id));
        const rec = G.staff.desk?.e;
        if (rec) say(w, G, rec, pickOf(LINES.desk, P.id + (w.time | 0)));
        w.events.push({ type: 'cardPay', pos: e.p.slice(), time: w.time, what: 'checkin' });
      }
      if (P.t > GYM.checkin) {
        G.stats.checkins++;
        done();
      }
      return;
    }
    case 'change': {
      // on the bench by his locker: out of one set of clothes, into the other (tying the shoes)
      e.anim = P.t < GYM.change * 0.6 ? 'kneelWork' : 'idle';
      if (P.t > GYM.change * 0.45 && P.dressed !== T.climbing) dress(P, T.climbing);
      if (P.t > GYM.change) {
        free(G, `${P.room}:${P.spotI}`, P);
        done();
      }
      return;
    }
    case 'warm': {
      T.dur ??= GYM.warm[0] + R() * (GYM.warm[1] - GYM.warm[0]);
      e.anim = P.t < T.dur * 0.7 ? 'stretch' : 'chalkUp';
      if (P.t > T.dur) {
        free(G, `warm:${P.spotI}`, P);
        P.since = w.time ?? 0;
        done();
      }
      return;
    }
    case 'session':
      done();
      P.tasks.unshift(...nextInSession(w, G, P, R));
      return;
    case 'climb':
      return stepClimb(sim, G, P, T, dt, R, done);
    case 'ropePair':
      return stepRopePair(sim, G, P, T, dt, R, done);
    case 'follow': {
      // (his partner leads the pair: he goes where the partner says, belays, climbs his turn; while
      // the partner rests, he rests too)
      const Q = P.partner;
      if (Q && !Q.gone && Q.tasks[0]?.do === 'ropePair') return;
      if (!Q || Q.gone || Q.tasks[0]?.do === 'change' || Q.tasks[0]?.to === 'change' || Q.tasks[0]?.do === 'bar') {
        P.kind = 'boulder';
        P.partner = null;
        if (Q) Q.partner = null;
        return done();
      }
      e.anim = 'idle';
      if (P.t > 2) {
        done();
        if (Q.tasks[0]?.do === 'rest') P.tasks.unshift({ do: 'rest', short: true });
      }
      return;
    }
    case 'autoBelay':
      return stepAutoBelay(sim, G, P, T, dt, R, done);
    case 'hang':
    case 'campus':
      return stepTrain(sim, G, P, T, dt, R, done);
    case 'rest':
      return stepRest(sim, G, P, T, dt, R, done);
    case 'bar':
      return stepBar(sim, G, P, T, dt, R, done);
    case 'gone':
      G.stats.left++;
      w.events.push({ type: 'gymLeave', pos: e.p.slice(), name: P.name, time: w.time });
      leaveWorld(w, G, P);
      return;
    default:
      done();
  }
}

/** The spot for a walk: the desk, the changing room (a free bench spot), a warm-up spot, out. */
function spotFor(G, P, to, R) {
  if (to === 'desk') return { s: G.desk.member, via: G.desk.via };
  if (to === 'change') {
    const C = G.changing[P.room];
    const i = freeSpot(G, C.spots, P.room, P, R);
    if (i < 0) return null;
    P.spotI = i;
    return { s: C.spots[i], via: C.via };
  }
  if (to === 'warm') {
    const i = freeSpot(G, G.warm, 'warm', P, R);
    if (i < 0) return null; // (no free warm spot: wait, do not clump at spot 0)
    P.spotI = i;
    return G.warm[i];
  }
  if (to === 'out') {
    const end = P.from === 'outR' ? 'outL' : 'outR';
    const q = G.nodes[P.leaveBy ?? end];
    return { s: [q[0], q[1], q[2]], via: P.leaveBy ?? end };
  }
  return null;
}

/* ------------------------------------------------------------------ climbing */

// (what the climbing costs, kept on the gym being stepped: the moves (ai/climbAI.js) and the routes
// read (ai/climbPlan.js: in a worker in the browser, here in node at once))
let CUR = null;
const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);
function timed(key, f) {
  const a = now();
  const r = f();
  if (CUR) {
    const ms = now() - a;
    CUR.stats[key] += ms;
    CUR.times?.[key]?.push(ms);
  }
  return r;
}
/**
 * A climber's step, by his level of detail (stepClimbGyms climbLod): near the focus every step; further
 * every 2nd or 3rd, the time gone by in one (his moves keep their pace; his drawn pose updates less
 * often far off). A fall, a catch, a lowering: every step.
 */
function climbStep(e, dt) {
  const k = e.onRock?.fall ? 1 : e.gymEvery ?? 1;
  e.gymAcc = (e.gymAcc ?? 0) + dt;
  e.gymTick = (e.gymTick ?? 0) + 1;
  if (k > 1 && dt > 0 && e.gymTick % k) return e.onRock ? 'climbing' : 'up';
  const d = e.gymAcc;
  e.gymAcc = 0;
  return timed('climbMs', () => stepAIClimb(e, d));
}
const climbStart = (...a) => timed('planMs', () => startAIClimb(...a));
const planStep = (R) => timed('planMs', () => R.step(PLAN.budget));

/**
 * A problem on the bouldering walls (or the system board): a free route not too hard for him; to its
 * foot, chalk up, read it (planned at the foot: ai/climbPlan.js, his route's colour only), climb it;
 * at the top hold: matched a moment, then down to the mats (a drop); off it pumped: a fall onto them.
 */
function stepClimb(sim, G, P, T, dt, R, done) {
  const w = sim.world;
  const e = P.e;
  if (!T.state) {
    const W = wallsOf(w, G);
    const pick = routeFor(G, P, W[T.on] ?? W.boulder, R);
    if (!pick) {
      // (every route taken: rest a while instead)
      done();
      P.tasks.unshift({ do: 'rest' });
      return;
    }
    take(G, pick.key, P);
    Object.assign(T, pick, { state: 'go' });
    const s = routeFoot(pick.rec, pick.rt);
    P.way = wayTo(G, e.p, s, nearestNode(G, s));
    T.foot = s;
  }
  if (T.state === 'go') {
    if (!walkOn(G, P, dt)) return;
    face(e, T.foot);
    T.state = 'chalk';
    P.t = 0;
  }
  if (T.state === 'chalk') {
    e.anim = 'chalkUp';
    if (P.t < GYM.chalk) return;
    if (e.gear) e.gear.chalk = 1;
    T.state = 'read';
    P.t = 0;
    e.route = T.rt.id;
    T.lane = { x: T.rt.u, ok: true };
  }
  if (T.state === 'read') {
    // reading the route from its foot: looking up it, hands miming the moves
    e.anim = 'idle';
    const F = rockFrame(T.rec);
    e.lookAt = F.toWorld([T.rt.u, Math.min(T.rec.spec.h, 1.5 + P.t * 0.5), 0]);
    T.read ??= readRoute(e, T.rec, T.lane);
    if (T.read && !T.read.done) planStep(T.read);
    if ((T.read?.done || P.t > GYM.read) && P.t > 1.5) {
      e.lookAt = null;
      if (climbStart(e, T.rec, T.lane, w.time ?? 0, T.read?.done ? T.read.result : null)) {
        T.state = 'on';
        P.t = 0;
        P.climbs++;
        G.stats.climbs++;
      } else return endClimb(G, P, T, done);
    }
    return;
  }
  if (T.state === 'on') {
    maybeFall(P, T, e, R);
    const r = climbStep(e, dt);
    if (r === 'topHold') {
      // the top hold matched: a moment there, then let go to the mats
      T.state = 'top';
      P.t = 0;
      P.sends++;
      G.stats.sends++;
      if (R() < 0.4) say(w, G, e, pickOf(['Yes!', 'Got it!', 'Finally.'], P.sends));
      return;
    }
    if (r === 'fell') {
      P.falls++;
      G.stats.falls++;
      // (where he lands: out of the wall's foot, on the mats' top)
      standClear(wallsOf(w, G).all, e.p);
      e.p[1] = Math.max(e.p[1], floorAt(G, e.p[0], e.p[2]));
      w.events.push({ type: 'matLand', pos: e.p.slice(), h: e.climbFall?.from ?? 1, time: w.time });
    }
    if (r === 'up' || r === 'dead') return endClimb(G, P, T, done);
    // (too long on it: he lets go and drops to the mats from where he is, not put on the floor; FEAT-306)
    if (P.t > GYM.climbMax && e.onRock && !e.onRock.fall && !e.onRock.topOut) {
      T.state = 'top';
      P.t = 0.9;
      return;
    }
    if (P.t > GYM.climbMax * 1.5) return endClimb(G, P, T, done);
    return;
  }
  if (T.state === 'top') {
    // hanging the top hold, his weight on his arms; then he lets go and drops, knees bent, onto the mats
    if (P.t < 0.9) return climbStep(e, 0) && undefined;
    const C = e.onRock;
    e.onRock = null;
    e.climbPlan = null;
    T.drop = { v: 0, y: e.p[1], floor: floorAt(G, e.p[0], e.p[2]), from: e.p[1] - floorAt(G, e.p[0], e.p[2]) };
    // (away from the wall a little as he lets go)
    const out = C ? C.frame.dirToWorld([0, 0, 1]) : [0, 0, 1];
    T.drop.out = [out[0] * 0.5, out[2] * 0.5];
    T.state = 'drop';
    P.t = 0;
  }
  if (T.state === 'drop') {
    const D = T.drop;
    D.v -= 9.81 * dt;
    e.p[1] += D.v * dt;
    e.p[0] += D.out[0] * dt;
    e.p[2] += D.out[1] * dt;
    e.anim = 'jump';
    // (down past the wall's foot: off a slab he would drop into it; kept out of it, along its face, FEAT-267)
    standClear(wallsOf(w, G).all, e.p);
    if (e.p[1] <= floorAt(G, e.p[0], e.p[2])) {
      e.p[1] = floorAt(G, e.p[0], e.p[2]);
      w.events.push({ type: 'matLand', pos: e.p.slice(), h: D.from, time: w.time });
      T.state = 'landed';
      P.t = 0;
    }
    return;
  }
  if (T.state === 'landed') {
    e.anim = 'crouch';
    if (P.t > 0.7) return endClimb(G, P, T, done);
  }
}
/**
 * Projecting: on a route near his limit he comes off now and then (a foot slips, a hold he cannot
 * hold, a move he does not stick), more often the nearer it is to his hardest: the fall is the
 * climb's own (ai/climbAI.js: onto the mats, or caught by the rope).
 */
function maybeFall(P, T, e, R) {
  if (T.fallAt == null) {
    const gap = MAX_D[P.level] - T.rt.d;
    const p = gap <= 0 ? 0.55 : gap === 1 ? 0.32 : gap === 2 ? 0.14 : 0.05;
    T.fallAt = R() < p ? 3 + R() * 30 : Infinity;
  }
  const C = e.onRock;
  if (P.t > T.fallAt && C?.cl && !C.fall && !C.topOut && !C.from) {
    C.cl.falling = true;
    T.fallAt = Infinity;
  }
}
function endClimb(G, P, T, done) {
  const e = P.e;
  free(G, T.key, P);
  e.route = null;
  e.onRock = null;
  e.climbPlan = null;
  e.limp = null;
  e.anim = 'idle';
  e.p[1] = floorAt(G, e.p[0], e.p[2]);
  done();
}

/** The clips of a lead route (local: the rock's frame) below height y; the top anchor's over all. */
export function clipsOf(rec, rt) {
  const S = rec.spec;
  const out = [];
  for (let v = LEAD_CLIPS.first; v < S.h - 0.6; v += LEAD_CLIPS.every) out.push([rt.u + (out.length % 2 ? 0.12 : -0.12), v, v * Math.tan(S.lean) + 0.05]);
  return out;
}

/**
 * A roped pair on the top-rope or the lead wall: the leader picks a route; both to its foot; they
 * tie in (a figure eight: tieIn), check each other; one climbs, the other belays at the wall's foot
 * (on the lead wall clipping the quickdraws as he goes, ai/topRope.js the fall from the last clip);
 * lowered off at the top (or after a fall); then they swap.
 */
function stepRopePair(sim, G, P, T, dt, R, done) {
  const w = sim.world;
  const A = P, B = P.partner;
  if (!B || B.gone) {
    P.kind = 'boulder';
    return done();
  }
  if (!T.state && B.tasks[0]?.do !== 'follow') {
    // (his partner not ready: changing, warming up, at the bar; a while, then he goes bouldering)
    P.e.anim = 'idle';
    if (P.t > 25) {
      P.kind = 'boulder';
      P.partner = null;
      B.partner = null;
      done();
    }
    return;
  }
  if (!T.state) {
    const W = wallsOf(w, G);
    const recs = W.rope.filter((r) => r.spec.belay !== 'auto-belay');
    const pick = routeFor(G, P, recs, R);
    if (!pick) {
      done();
      P.tasks.unshift({ do: 'rest' });
      return;
    }
    take(G, pick.key, P);
    Object.assign(T, pick, { state: 'go', turn: 0 });
    T.foot = routeFoot(pick.rec, pick.rt);
    T.belay = routeFoot(pick.rec, pick.rt, 0.75);
    T.chat = openTalk(w, `${A.name} and ${B.name} on the ${pick.rt.colour}`, T.foot);
    A.way = wayTo(G, A.e.p, T.foot, nearestNode(G, T.foot));
    B.way = wayTo(G, B.e.p, T.belay, nearestNode(G, T.belay));
    B.belaying = false;
  }
  const climber = T.turn % 2 ? B : A, belayer = T.turn % 2 ? A : B;
  if (T.state === 'go') {
    const a = walkOn(G, A, dt), b = walkOn(G, B, dt);
    if (!a || !b) return;
    T.state = 'tie';
    P.t = 0;
    face(climber.e, T.foot);
    face(belayer.e, T.belay);
    climber.e.p = [T.foot[0], floorAt(G, T.foot[0], T.foot[2]), T.foot[2]];
    belayer.e.p = [T.belay[0], floorAt(G, T.belay[0], T.belay[2]), T.belay[2]];
  }
  const ce = climber.e, be = belayer.e;
  if (T.state === 'tie') {
    // tying in, the belayer threading his device; then the partner check
    ce.anim = 'tieIn';
    be.anim = P.t < 3 ? 'tieIn' : 'belay';
    if (P.t > 0.2 && !T.saidOn) {
      T.saidOn = true;
      say(w, G, ce, 'On belay?', T.chat);
    }
    if (P.t > 4.2 && !T.saidBelay) {
      T.saidBelay = true;
      say(w, G, be, 'Belay on.', T.chat);
    }
    if (P.t < 5.5) return;
    if (ce.gear) ce.gear.tied = true;
    T.state = 'read';
    P.t = 0;
    ce.route = T.rt.id;
    T.lane = { x: T.rt.u, ok: true };
    T.read = readRoute(ce, T.rec, T.lane);
    say(w, G, ce, 'Climbing.', T.chat);
  }
  if (T.state === 'read') {
    ce.anim = 'chalkUp';
    be.anim = 'belay';
    if (T.read && !T.read.done) planStep(T.read);
    if ((T.read?.done || P.t > GYM.read) && P.t > 2) {
      if (climbStart(ce, T.rec, T.lane, w.time ?? 0, T.read?.done ? T.read.result : null)) {
        T.state = 'on';
        P.t = 0;
        climber.climbs++;
        G.stats.climbs++;
        climber.climbing = true;
        say(w, G, be, 'Climb on.', T.chat);
        if (T.rec.spec.belay === 'lead') T.clips = clipsOf(T.rec, T.rt);
        T.clipped = 0;
      } else T.state = 'swap';
    }
    return;
  }
  if (T.state === 'on') {
    be.anim = 'belay';
    be.belaying = ce;
    lookUp(be, ce);
    const C = ce.onRock;
    if (C?.rope && T.clips) leadRope(w, T, C, ce, be);
    if (C) C.lowerV = GYM_PEOPLE.lower;
    belayOn(T, ce, be, dt);
    maybeFall(climber, T, ce, R);
    const r = climbStep(ce, dt);
    if (r === 'topHold') {
      say(w, G, ce, 'Take!', T.chat);
      climber.sends++;
      G.stats.sends++;
      if (C?.rope) C.rope.anchor = C.rope.top ?? C.rope.anchor;
      if (!lowerOff(ce)) return endRope(G, T, A, B, done);
      T.state = 'lower';
      P.t = 0;
      say(w, G, be, 'Got you. Lowering.', T.chat);
      return;
    }
    if (r === 'caught') {
      climber.falls++;
      G.stats.falls++;
      G.stats.catches++;
      say(w, G, be, 'Got you!', T.chat);
      ropeTry(w, G, T, ce, R, be);
    }
    if (r === 'up' || r === 'dead') T.state = 'swap';
    else if (r === 'lowering') {
      T.state = 'lower';
      P.t = 0;
    } else if (P.t > GYM.climbMax * 1.6 && takeOff(ce)) {
      // (too long on it: "Take!", lowered off where he is; never put on the floor at once, FEAT-306)
      say(w, G, ce, 'Take!', T.chat);
      T.state = 'lower';
      P.t = 0;
    } else if (P.t > GYM.climbMax * 1.6) T.state = 'swap';
    return;
  }
  if (T.state === 'lower') {
    be.anim = 'belay';
    lookUp(be, ce);
    belayOn(T, ce, be, dt);
    const r = climbStep(ce, dt);
    // (down at the lowering's pace, the time it takes: a stuck one only after far longer than that, FEAT-306)
    if (r === 'up' || !ce.onRock || P.t > T.rec.spec.h / Math.max(0.1, GYM_PEOPLE.lower) + 60) T.state = 'swap';
    return;
  }
  if (T.state === 'swap') {
    ce.onRock = null;
    ce.climbPlan = null;
    ce.limp = null;
    ce.route = null;
    if (ce.gear) ce.gear.tied = false;
    climber.climbing = false;
    be.belaying = null;
    be.belayHands = null;
    ce.p[1] = floorAt(G, ce.p[0], ce.p[2]);
    T.turn++;
    T.tries = 0;
    if (T.turn >= 2) return endRope(G, T, A, B, done);
    // the other climbs: they swap places at the wall's foot, walking (not put there)
    T.state = 'go';
    P.t = 0;
    T.saidOn = T.saidBelay = false;
    belayer.way = [[T.foot[0], T.foot[2]]];
    climber.way = [[T.belay[0], T.belay[2]]];
  }
}
/** Off the rope where he is ("Take!"): lowered, if he is on one and not on his way down already. */
function takeOff(ce) {
  const C = ce.onRock;
  if (!C?.rope) return false;
  if (C.fall?.lowering) return true;
  if (C.fall) return (C.giveUp = true);
  return lowerOff(ce);
}
/**
 * Caught on the rope: a try spent (FEAT-306). He hangs and rests a while (GYM_PEOPLE.ropeRest), then tries again where he
 * hangs; after GYM_PEOPLE.tries he gives up on it ("Take!") and is lowered (ai/climbAI.js stepRope: C.giveUp, at C.lowerV).
 */
function ropeTry(w, G, T, ce, R, be = null) {
  const C = ce.onRock;
  if (!C?.fall) return;
  T.tries = (T.tries ?? 0) + 1;
  C.lowerV = GYM_PEOPLE.lower;
  const [a, b] = GYM_PEOPLE.ropeRest ?? [4, 9];
  C.fall.restT = a + R() * (b - a);
  if (T.tries >= (GYM_PEOPLE.tries ?? 3)) {
    C.giveUp = true;
    say(w, G, ce, 'Take! I\'m done with it.', T.chat);
    if (be) say(w, G, be, 'Got you. Lowering.', T.chat);
  } else if (T.tries > 1) say(w, G, ce, pickOf(['One more go.', 'Again!', 'Watch me!'], T.tries), T.chat);
}
function endRope(G, T, A, B, done) {
  free(G, T.key, A);
  for (const Q of [A, B]) {
    Q.e.onRock = null;
    Q.e.climbPlan = null;
    Q.e.route = null;
    Q.e.anim = 'idle';
    Q.e.belayHands = null;
    Q.climbing = false;
    Q.belaying = false;
  }
  done();
}

/**
 * The belayer's hands on the rope (FEAT-306: the rope did not go through them): the belay device on his belay loop
 * (GYM_PEOPLE.belay.device: forward of his hips, their height), the climber's strand from it up to the anchor (on lead the
 * lowest clip), his guide hand (left) on that strand, his brake hand (right) on the slack strand below the device, the
 * slack from it to a pile by his right foot. Taking in, his hands pull the rope through a stroke (GYM_PEOPLE.belay.stroke of
 * rope: the guide hand down the strand to the device, the brake hand down and away), then slide back; paying out,
 * the other way. `phase` (strokes, rope through / stroke) → { device, guide, brake, tail, L, R } (world). Pure.
 */
export function belayHands(p, yaw, up, phase = 0, B = GYM_PEOPLE.belay) {
  const f = [Math.sin(yaw), 0, Math.cos(yaw)], left = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const [fw, hy] = B?.device ?? [0.17, 0.95];
  const device = [p[0] + f[0] * fw, p[1] + hy, p[2] + f[2] * fw];
  let u = [up[0] - device[0], up[1] - device[1], up[2] - device[2]];
  const n = hyp(...u) || 1;
  u = u.map((v) => v / n);
  // (a stroke: pulled through for 0.8 of it, slid back in the last 0.2)
  const k = ((phase % 1) + 1) % 1;
  const s = k < 0.8 ? k / 0.8 : 1 - (k - 0.8) / 0.2;
  const [g0, g1] = B?.guide ?? [0.22, 0.42], [b0, b1] = B?.brake ?? [0.08, 0.2];
  const gd = g1 - (g1 - g0) * s, bd = b0 + (b1 - b0) * s;
  const side = B?.side ?? 0.07;
  const guide = device.map((v, i) => v + u[i] * gd);
  // (the brake strand: down from the device, a little to his right and forward)
  const bdir = [-left[0] * 0.6 + f[0] * 0.1, -1, -left[2] * 0.6 + f[2] * 0.1];
  const bn = hyp(...bdir);
  const brake = device.map((v, i) => v + (bdir[i] / bn) * bd - left[i] * side);
  const tail = [p[0] - left[0] * 0.35 + f[0] * 0.25, p[1] + 0.03, p[2] - left[2] * 0.35 + f[2] * 0.25];
  return { device, guide, brake, tail, L: guide, R: brake };
}
/** The belayer at work: his hands on the rope as it is taken in or paid out (belayHands), the rope through them. */
function belayOn(T, ce, be, dt) {
  const C = ce.onRock;
  if (!C?.rope || C.rope.auto) {
    be.belayHands = null;
    return;
  }
  const hips = C.pose?.hips ?? [ce.p[0], ce.p[1] + 0.97, ce.p[2]];
  const via = C.rope.via?.length ? C.rope.via[0] : C.rope.anchor;
  const up = C.frame.toWorld(via);
  const A = C.frame.toWorld(C.rope.anchor);
  // (the rope out: from the anchor to his harness; taken in as he climbs, paid out as he is lowered)
  const out = hyp(A[0] - hips[0], A[1] - hips[1], A[2] - hips[2]);
  const d = T.ropeOut == null ? 0 : out - T.ropeOut;
  T.ropeOut = out;
  // (taken in: the strokes forward; paid out: back; a fall's jerk is no stroke)
  if (Math.abs(d) < 0.5) T.belayPhase = (T.belayPhase ?? 0) - d / Math.max(0.05, GYM_PEOPLE.belay?.stroke ?? 0.4);
  const H = belayHands(be.p, be.yaw, up, T.belayPhase ?? 0);
  C.rope.belayer = H.device;
  C.rope.hands = H;
  be.belayHands = { L: H.L, R: H.R, w: 1 };
}
/** On lead: the rope through the quickdraws he has clipped (each as his hands pass it), its anchor the last one. */
function leadRope(w, T, C, ce, be) {
  const F = C.frame;
  const hands = C.pose?.hands;
  const hy = hands ? Math.max(F.toLocal(hands.L ?? ce.p)[1], F.toLocal(hands.R ?? ce.p)[1]) : F.toLocal(ce.p)[1] + 1.9;
  C.rope.top ??= C.rope.anchor;
  let n = T.clipped;
  while (n < T.clips.length && T.clips[n][1] < hy - 0.25) n++;
  if (n > T.clipped) {
    T.clipped = n;
    w.events.push({ type: 'ropeClip', pos: F.toWorld(T.clips[n - 1]), time: w.time });
    if (n % 3 === 1) say(w, null, ce, 'Clip!');
  }
  // (unclipped yet: the belayer's spot catches him, as on a ground fall; else the last clip)
  C.rope.anchor = n ? T.clips[n - 1] : [T.clips[0][0], 0.9, 0.3];
  C.rope.via = T.clips.slice(0, n);
  C.rope.lead = true;
}
function lookUp(be, ce) {
  be.lookAt = ce.onRock?.pose?.hips ? ce.onRock.pose.hips.slice() : [ce.p[0], ce.p[1] + 1.2, ce.p[2]];
}

/** On an auto-belay: alone, clipped in to its strap; up a route; at the top it lets him down slowly. */
function stepAutoBelay(sim, G, P, T, dt, R, done) {
  const w = sim.world;
  const e = P.e;
  if (!T.state) {
    const W = wallsOf(w, G);
    const pick = routeFor(G, P, W.rope.filter((r) => r.spec.belay === 'auto-belay'), R);
    if (!pick) {
      done();
      P.tasks.unshift({ do: 'climb', on: 'boulder' });
      return;
    }
    take(G, pick.key, P);
    Object.assign(T, pick, { state: 'go' });
    T.foot = routeFoot(pick.rec, pick.rt);
    P.way = wayTo(G, e.p, T.foot, nearestNode(G, T.foot));
  }
  if (T.state === 'go') {
    if (!walkOn(G, P, dt)) return;
    face(e, T.foot);
    T.state = 'clip';
    P.t = 0;
  }
  if (T.state === 'clip') {
    e.anim = P.t < 2.5 ? 'tieIn' : 'chalkUp';
    if (P.t < 4) return;
    e.route = T.rt.id;
    T.lane = { x: T.rt.u, ok: true };
    T.read ??= readRoute(e, T.rec, T.lane);
    if (T.read && !T.read.done) planStep(T.read);
    if (!T.read?.done && P.t < 4 + GYM.read) return;
    if (!climbStart(e, T.rec, T.lane, w.time ?? 0, T.read?.done ? T.read.result : null)) return endClimb(G, P, T, done);
    e.onRock.rope && (e.onRock.rope.auto = true);
    T.state = 'on';
    P.t = 0;
    P.climbs++;
    G.stats.climbs++;
  }
  if (T.state === 'on' || T.state === 'lower') {
    if (e.onRock) e.onRock.lowerV = GYM_PEOPLE.lower;
    const r = climbStep(e, dt);
    if (r === 'topHold' && T.state === 'on') {
      P.sends++;
      G.stats.sends++;
      if (!lowerOff(e)) return endClimb(G, P, T, done);
      T.state = 'lower';
      P.t = 0;
      return;
    }
    if (r === 'caught') {
      P.falls++;
      G.stats.falls++;
      G.stats.catches++;
      ropeTry(w, G, T, e, R);
    }
    if (r === 'lowering' && T.state === 'on') {
      T.state = 'lower';
      P.t = 0;
    }
    if (r === 'up' || r === 'dead') return endClimb(G, P, T, done);
    // (too long on it: let down by the auto-belay where he is, not put on the floor; FEAT-306)
    if (T.state === 'on' && P.t > GYM.climbMax * 1.6) {
      if (!takeOff(e)) return endClimb(G, P, T, done);
      T.state = 'lower';
      P.t = 0;
    }
    if (T.state === 'lower' && P.t > T.rec.spec.h / Math.max(0.1, GYM_PEOPLE.lower) + 60) return endClimb(G, P, T, done);
  }
}

/** Training: hangs on a hangboard (seven seconds on, rest, again), or ladders up the campus board. */
function stepTrain(sim, G, P, T, dt, R, done) {
  const e = P.e;
  if (!T.state) {
    let spot;
    if (T.do === 'hang') {
      const i = freeSpot(G, G.train.hang, 'hang', P, R);
      if (i < 0) return done();
      T.key = `hang:${i}`;
      spot = G.train.hang[i];
    } else {
      if (!take(G, 'campus', P)) return done();
      T.key = 'campus';
      spot = G.train.campus;
    }
    T.spot = spot.s;
    T.sets = T.do === 'hang' ? 3 + Math.floor(R() * 3) : 3;
    T.state = 'go';
    P.way = wayTo(G, e.p, spot.s, spot.via);
  }
  if (T.state === 'go') {
    if (!walkOn(G, P, dt)) return;
    face(e, T.spot);
    T.state = 'chalk';
    P.t = 0;
  }
  if (T.state === 'chalk') {
    e.anim = 'chalkUp';
    if (P.t > GYM.chalk) {
      T.state = 'on';
      P.t = 0;
    }
    return;
  }
  const on = T.do === 'hang' ? GYM.hang[0] : GYM.campus;
  const off = T.do === 'hang' ? GYM.hang[1] : 9;
  const k = Math.floor(P.t / (on + off));
  if (k >= T.sets) {
    e.anim = 'idle';
    e.p[1] = floorAt(G, e.p[0], e.p[2]);
    free(G, T.key, P);
    P.climbs++;
    return done();
  }
  const inSet = P.t - k * (on + off) < on;
  e.anim = inSet ? (T.do === 'hang' ? 'hang' : 'campus') : k % 2 ? 'shakeOut' : 'idle';
  // (hanging: his feet off the floor)
  e.p[1] = floorAt(G, e.p[0], e.p[2]) + (inSet ? (T.do === 'hang' ? 0.32 : 0.28) : 0);
}

/** A rest: on a bench (watching the walls; chatting with whoever sits by him), or standing by the mats. */
function stepRest(sim, G, P, T, dt, R, done) {
  const w = sim.world;
  const e = P.e;
  if (!T.state) {
    T.dur = (T.short ? 0.5 : 1) * (GYM.rest[0] + R() * (GYM.rest[1] - GYM.rest[0]));
    const want = P.kind === 'rope' ? 'rope' : 'boulder';
    const list = G.benches.map((b, i) => [b, i]).filter(([b]) => b.watch === want);
    let pick = list.filter(([, i]) => !G.taken.has(`bench:${i}`));
    if (!pick.length) {
      // (no bench of the right kind: take any free bench)
      const any = G.benches.map((b, i) => [b, i]).filter(([, i]) => !G.taken.has(`bench:${i}`));
      if (any.length) pick = any;
    }
    if (pick.length) {
      const [b, i] = pick[Math.floor(R() * pick.length)];
      take(G, `bench:${i}`, P);
      T.key = `bench:${i}`;
      T.spot = b.s;
      P.way = wayTo(G, e.p, b.s, b.via, 0.6);
    } else {
      // (no bench free: take a standing spot on the floor so he is not on top of anyone)
      const si = freeSpot(G, G.stand, 'stand', P, R);
      if (si >= 0) {
        T.key = `stand:${si}`;
        T.spot = G.stand[si].s;
        P.way = wayTo(G, e.p, T.spot, null);
      } else T.spot = null;
    }
    T.state = 'go';
  }
  if (T.state === 'go') {
    if (T.spot && !walkOn(G, P, dt)) return;
    if (T.spot) {
      face(e, T.spot);
      if (String(T.key).startsWith('stand')) e.p[1] = floorAt(G, e.p[0], e.p[2]);
      else e.p[1] = T.spot[1] - 0.45 + 0.0;
    }
    T.state = 'sit';
    P.t = 0;
  }
  const standing = T.key && String(T.key).startsWith('stand');
  e.anim = T.spot ? (standing ? 'idle' : (T.talk && T.talk.until > (w.time ?? 0) ? 'talkSit' : 'sitChair')) : 'idle';
  if (T.spot) {
    if (String(T.key).startsWith('stand')) e.p[1] = floorAt(G, e.p[0], e.p[2]);
    else e.p[1] = T.spot[1] - 0.45;
    // (standing: a hand on the wall or the railing beside him, if there is one: sim/handContacts.js leanOn, AAA-23)
    if (standing) leanOn(w, e);
    // watching someone on the walls before him
    const c = climberNear(w, e.p, 9);
    e.lookAt = c ? (c.onRock?.pose?.hips ?? c.p).slice() : null;
    // a word with the one next to him now and then
    if (!T.talk && P.t > 3 && R() < dt * 0.15) {
      const nb = G.people.find((Q) => Q !== P && Q.tasks[0]?.do === 'rest' && Q.tasks[0].spot && hyp(Q.e.p[0] - e.p[0], Q.e.p[2] - e.p[2]) < 1.6);
      if (nb) {
        const C = openTalk(w, `${P.name} and ${nb.name} on the bench`, e.p);
        say(w, G, e, pickOf(LINES.boulder, P.id + P.climbs), C);
        T.talk = { until: (w.time ?? 0) + 4, with: nb, C };
        nb.tasks[0].talk = { until: (w.time ?? 0) + 8, with: P, C, replyAt: (w.time ?? 0) + 3.6 };
      }
    }
    if (T.talk?.replyAt && (w.time ?? 0) >= T.talk.replyAt) {
      T.talk.replyAt = null;
      say(w, G, e, pickOf(LINES.boulder, P.id * 3 + 1), T.talk.C);
    }
  } else e.p[1] = floorAt(G, e.p[0], e.p[2]);
  if (P.t > T.dur) {
    if (T.key) free(G, T.key, P);
    e.lookAt = null;
    e.p[1] = floorAt(G, e.p[0], e.p[2]);
    done();
  }
}
function climberNear(w, p, r) {
  let best = null, bd = r;
  for (const q of w.enemies) {
    if (!q.gym || !q.onRock) continue;
    const d = hyp(q.p[0] - p[0], q.p[2] - p[2]);
    if (d < bd) (bd = d), (best = q);
  }
  return best;
}

/* ------------------------------------------------------------------ the bar */

/**
 * At the bar: into the queue; at its head, to the counter: his order, then pay (the card on the
 * reader); to the pick-up end while the bartender makes it; his drink; to a table, sit and drink
 * it (talking with whoever sits there), the empty left on the table.
 */
function stepBar(sim, G, P, T, dt, R, done) {
  const w = sim.world;
  const e = P.e;
  if (!T.state) {
    if (!G.staff.bar || G.closed) return done();
    G.queue.push(P);
    T.state = 'queue';
    T.qi = -1;
  }
  if (T.state === 'queue') {
    const i = G.queue.indexOf(P);
    if (i < 0) return done();
    if (i !== T.qi) {
      T.qi = i;
      const s = i === 0 ? G.bar.order : G.bar.queue[Math.min(i - 1, G.bar.queue.length - 1)];
      T.spot = s;
      P.way = T.queued ? aroundProps(G, [e.p[0], e.p[2]], [[s[0], s[2]]]) : wayTo(G, e.p, s, G.bar.via);
      T.queued = true;
    }
    if (walkOn(G, P, dt)) {
      face(e, T.spot);
      e.anim = 'idle';
      if (i === 0 && !T.ordered && (G.staff.bar.state === 'idle' || G.staff.bar.state === 'wipe')) {
        T.ordered = true;
        T.state = 'order';
        P.t = 0;
        const D = { id: (G.drinkSeq = (G.drinkSeq ?? 0) + 1), kind: P.drink, for: P, state: 'ordered', p: null };
        G.drinks.push(D);
        T.D = D;
        G.staff.bar.order = { P, D, t: 0 };
        say(w, G, e, pickOf(LINES.bar, ['coffee', 'soda', 'beer', 'tea', 'water'].indexOf(P.drink)));
        w.events.push({ type: 'drinkOrder', pos: e.p.slice(), kind: P.drink, time: w.time });
        G.stats.orders++;
      }
    }
    return;
  }
  if (T.state === 'order') {
    e.anim = P.t < 2.6 ? 'talk' : 'payCard';
    if (P.t > 2.6 && !T.paid) {
      T.paid = true;
      G.stats.takings += DRINKS[P.drink].price;
      w.events.push({ type: 'cardPay', pos: e.p.slice(), time: w.time, amount: DRINKS[P.drink].price });
    }
    if (P.t > 4.2) {
      // paid: out of the queue to the pick-up end
      G.queue.splice(G.queue.indexOf(P), 1);
      T.state = 'wait';
      P.way = aroundProps(G, [e.p[0], e.p[2]], [[G.bar.pickup[0] - 0.8 * simRandom(), G.bar.pickup[2] + 0.3]]);
    }
    return;
  }
  if (T.state === 'wait') {
    // (a drink that never comes: he gives up on it)
    if (P.t > 150 && T.D.state !== 'ready') {
      T.D.state = 'clean';
      return done();
    }
    if (walkOn(G, P, dt)) {
      face(e, G.bar.pickup);
      e.anim = 'idle';
    }
    if (T.D.state === 'ready') {
      T.D.state = 'held';
      T.D.by = e;
      e.carry = T.D.kind;
      P.hadDrink = true;
      // a table: a free seat (by someone he could talk to, more likely)
      const seats = [];
      G.tables.forEach((Tb, ti) => Tb.seats.forEach((s, si) => !G.taken.has(`seat:${ti}:${si}`) && seats.push([ti, si])));
      if (!seats.length) {
        T.state = 'stand';
        P.t = 0;
        return;
      }
      const busy = seats.filter(([ti]) => G.tables[ti].seats.some((_, si) => G.taken.has(`seat:${ti}:${si}`)));
      const from = busy.length && R() < 0.6 ? busy : seats;
      const [ti, si] = from[Math.floor(R() * from.length)];
      take(G, `seat:${ti}:${si}`, P);
      T.seat = { ti, si, s: G.tables[ti].seats[si] };
      P.way = wayTo(G, e.p, T.seat.s, G.tables[ti].via, -0.75);
      T.state = 'carry';
    }
    return;
  }
  if (T.state === 'carry' || T.state === 'stand') {
    if (T.state === 'carry' && !walkOn(G, P, dt)) {
      e.anim = 'carryDrink';
      return;
    }
    if (T.state === 'carry') {
      face(e, T.seat.s);
      e.p = [T.seat.s[0], T.seat.s[1] - 0.47, T.seat.s[2]];
      // the drink on the table before him
      const c = G.tables[T.seat.ti].c;
      T.D.state = 'table';
      T.D.p = [T.seat.s[0] + (c[0] - T.seat.s[0]) * 0.55, c[1] + 0.01, T.seat.s[2] + (c[2] - T.seat.s[2]) * 0.55];
      T.D.by = null;
      e.carry = null;
      T.state = 'drink';
      P.t = 0;
      T.dur = GYM.drinkFor[0] + R() * (GYM.drinkFor[1] - GYM.drinkFor[0]);
    } else {
      e.anim = 'drinkBar';
      // (his left forearm on the counter: his hand reaches it, sim/handContacts.js, AAA-23)
      touchBar(w, e, G.bar.counterTop);
      if (P.t > 30) {
        T.D.state = 'empty';
        T.D.p = [G.bar.order[0], G.bar.counterTop + 0.01, G.bar.order[2] - 0.3];
        e.carry = null;
        return done();
      }
      return;
    }
  }
  if (T.state === 'drink') {
    // drinking, talking with those at the table
    const mates = G.people.filter((Q) => Q !== P && Q.tasks[0]?.do === 'bar' && Q.tasks[0].seat?.ti === T.seat.ti && Q.tasks[0].state === 'drink');
    const talking = mates.length && Math.floor((P.t + P.id * 2.3) / 7) % 2 === 0;
    e.anim = talking ? 'talkSit' : 'drinkSit';
    if (talking && !T.talked) {
      T.talked = true;
      const C = openTalk(w, `At a table in the café: ${P.name}, ${mates[0].name}`, e.p);
      say(w, G, e, pickOf(LINES.table, P.id + mates[0].id), C);
    }
    T.D.level = Math.max(0, 1 - P.t / T.dur);
    if (P.t > T.dur) {
      T.D.state = 'empty';
      free(G, `seat:${T.seat.ti}:${T.seat.si}`, P);
      e.p = [T.seat.s[0] + T.seat.s[3] * -0.55, floorAt(G, T.seat.s[0], T.seat.s[2]), T.seat.s[2] + T.seat.s[4] * -0.55];
      done();
    }
  }
}

/**
 * The bartender: wiping the counter till someone is at it; their order (a word), the card, then the
 * drink made where it is made (the coffee machine: grind, tamp, the shot, the milk steamed; the tap;
 * the fridge, the bottle opened), set down at the pick-up end; the empties collected from the tables
 * when there are a few and no one waits, washed at the sink.
 */
function stepBarman(sim, G, dt) {
  const w = sim.world;
  const B = G.staff.bar;
  if (!B) return;
  const e = B.e;
  B.t = (B.t ?? 0) + dt;
  const walkTo = (s, via = null) => {
    if (!B.way) B.way = via ? wayTo(G, e.p, s, via) : aroundProps(G, [e.p[0], e.p[2]], [[s[0], s[2]]]);
    const P = { e, walk: 1.2, way: B.way };
    const ok = walkOn(G, P, dt);
    if (ok) {
      B.way = null;
      if (s[3] != null) face(e, s);
    }
    return ok;
  };
  switch (B.state) {
    case 'idle':
    case 'wipe': {
      if (!walkTo(G.bar.staff)) return;
      e.anim = 'wipeBar';
      B.state = 'wipe';
      if (B.order) {
        B.state = 'take';
        B.t = 0;
        face(e, G.bar.order.map((v, i) => (i === 3 || i === 4 ? -v : v)));
        e.yaw = Math.atan2(-G.bar.order[3], -G.bar.order[4]);
        say(w, G, e, pickOf(LINES.barman, B.order.D.id));
        return;
      }
      const empties = G.drinks.filter((D) => D.state === 'empty');
      if (empties.length >= GYM.collectAt && !G.queue.length) {
        B.state = 'collect';
        B.tray = [];
        B.t = 0;
      }
      return;
    }
    case 'take':
      e.anim = B.t < 2.6 ? 'talk' : 'idle';
      if (B.t > 4.2) {
        B.state = 'make';
        B.t = 0;
        B.order.D.state = 'making';
        B.way = null;
      }
      return;
    case 'make': {
      const D = B.order.D;
      const spec = DRINKS[D.kind];
      const st = G.bar[spec.at];
      if (!B.atStation) {
        if (!walkTo(st)) return;
        B.atStation = true;
        B.t = 0;
        w.events.push({ type: spec.at === 'coffee' ? 'coffeeMachine' : spec.at === 'tap' ? 'beerTap' : 'fridge', pos: st.slice(0, 3), dur: spec.make, kind: D.kind, time: w.time });
      }
      e.anim = spec.at === 'tap' ? 'pourWine' : spec.at === 'fridge' ? (B.t < 1.5 ? 'pickup' : 'wipeBar') : 'makeCoffee';
      D.p = [st[0] + st[3] * 0.45, G.bar.counterTop - 0.1, st[2] + st[4] * 0.45];
      if (B.t < spec.make) return;
      // done: carry it to the pick-up end
      B.state = 'serve';
      B.atStation = false;
      D.state = 'carried';
      D.by = e;
      e.carry = D.kind;
      return;
    }
    case 'serve': {
      const D = B.order.D;
      e.anim = 'carryDrink';
      const s = [G.bar.pickup[0], 0, G.bar.pickup[2] - 1.5, 0, 1];
      if (!walkTo(s)) return;
      e.carry = null;
      D.state = 'ready';
      D.by = null;
      D.p = [G.bar.pickup[0], G.bar.counterTop + 0.01, G.bar.pickup[2] - 0.75];
      say(w, G, e, 'Here you go.');
      G.stats.served++;
      B.order = null;
      B.state = 'idle';
      B.t = 0;
      return;
    }
    case 'collect': {
      // round the end of the counter to the tables, the empties onto his tray
      const next = G.drinks.find((D) => D.state === 'empty');
      if (!next || B.tray.length >= 6 || (G.queue.length && B.tray.length)) {
        B.state = 'back';
        B.way = null;
        return;
      }
      e.anim = 'carryDrink';
      if (!walkTo([next.p[0], 0, next.p[2] + (next.p[2] > G.tables[0].c[2] - 1 ? 0.6 : 0)], 'tE')) return;
      next.state = 'tray';
      next.by = e;
      B.tray.push(next);
      e.carry = 'tray';
      w.events.push({ type: 'glassClink', pos: next.p.slice(), time: w.time });
      return;
    }
    case 'back': {
      if (!walkTo(G.bar.sink, G.bar.staffVia)) {
        e.anim = 'carryDrink';
        return;
      }
      B.state = 'wash';
      B.t = 0;
      e.carry = null;
      w.events.push({ type: 'glassWash', pos: e.p.slice(), n: B.tray.length, time: w.time });
      return;
    }
    case 'wash':
      e.anim = 'wipeBar';
      if (B.t > 2 + 1.5 * B.tray.length) {
        for (const D of B.tray) D.state = 'clean';
        G.stats.washed += B.tray.length;
        B.tray = [];
        G.drinks = G.drinks.filter((D) => D.state !== 'clean');
        B.state = 'idle';
      }
      return;
    default:
      B.state = 'idle';
  }
}

/* ------------------------------------------------------------------ the day */

function staffUp(w, G) {
  if (G.staff.bar && G.staff.desk) return;
  const bar = dressedAs('home', 3);
  bar.looks = { ...bar.looks, hair: 'short', beard: 'full' };
  const be = person('Jules (bartender)', G.bar.staff, bar, { staff: 'bar' });
  be.p[1] = floorAt(G, be.p[0], be.p[2]);
  face(be, G.bar.staff);
  be.apron = true;
  w.enemies.push(be);
  G.staff.bar = { e: be, state: 'idle', t: 0 };
  const desk = dressedAs('home', 8);
  const de = person('Noor (reception)', G.desk.staff, desk, { staff: 'desk' });
  de.p[1] = floorAt(G, de.p[0], de.p[2]);
  face(de, G.desk.staff);
  w.enemies.push(de);
  G.staff.desk = { e: de, state: 'idle' };
}

/** A member in from the street (or, the first time, already in: somewhere in his session). */
function arrive(w, G, R, already = false) {
  const P = newMember(G, R);
  const from = R() < 0.5 ? 'outL' : 'outR';
  P.from = from;
  P.since = w.time ?? 0;
  if (!already) {
    enter(w, G, P, G.nodes[from], P.street);
    dress(P, false);
    P.tasks = arrivalPlan(P);
    G.stats.arrived++;
    w.events.push({ type: 'gymArrive', pos: P.e.p.slice(), name: P.name, time: w.time });
    // (some come in pairs: a roped pair arrives together)
    if (P.kind === 'rope' && R() < 0.75) {
      const Q = newMember(G, R, { kind: 'rope', level: P.level });
      Q.from = from;
      Q.since = P.since;
      Q.stay = P.stay;
      enter(w, G, Q, [G.nodes[from][0] + 0.7, 0, G.nodes[from][2] + 0.4], Q.street);
      dress(Q, false);
      Q.tasks = arrivalPlan(Q);
      P.partner = Q;
      Q.partner = P;
      P.lead = true;
      G.stats.arrived++;
    }
    return P;
  }
  // already in, mid-session: dressed to climb, spread across the hall (not all on the mats)
  let sx, sz;
  if (G.stand && G.stand.length && R() < 0.7) {
    const st = G.stand[Math.floor(R() * G.stand.length)].s;
    sx = st[0] + (R() - 0.5) * 1.6;
    sz = st[2] + (R() - 0.5) * 1.6;
  } else {
    const spot = G.warm[Math.floor(R() * G.warm.length)].s;
    sx = spot[0] + (R() - 0.5) * 3;
    sz = spot[2] + (R() - 0.5) * 2;
  }
  enter(w, G, P, [sx, 0, sz], P.climb);
  dress(P, true);
  P.since = (w.time ?? 0) - R() * P.stay * 0.7;
  const k = R();
  P.tasks = k < 0.15 && P.thirsty ? [{ do: 'bar' }, { do: 'session' }] : [{ do: 'session' }];
  if (P.kind === 'rope') {
    const Q = newMember(G, R, { kind: 'rope', level: P.level });
    Q.since = P.since;
    Q.stay = P.stay;
    enter(w, G, Q, [P.e.p[0] + 2.0, 0, P.e.p[2] + (R() - 0.5) * 2], Q.climb);
    dress(Q, true);
    Q.tasks = [{ do: 'session' }];
    P.partner = Q;
    Q.partner = P;
    P.lead = true;
  }
  return P;
}

/** Standing still where he is (off the walls, not seated, not walking): one who steps aside for another. */
const STANDS = new Set(['idle', 'chalkUp', 'tieIn', 'belay', 'stretch', 'talk', 'crouch', 'shakeOut', 'payCard']);
/**
 * Room between those standing (FEAT-306: knots of people at the rope walls' feet): two standing nearer than
 * GYM_PEOPLE.personal each step half the shortfall apart (one at his place for a task, a belayer or one tying in at the
 * route's foot, the other one steps), a little a step, onto walkable floor only, out of the props. → how many moved.
 */
export function spreadOut(G, dt) {
  const room = GYM_PEOPLE.personal ?? 0.75;
  if (!(room > 0)) return 0;
  const S = G.people.filter((P) => !P.e.onRock && !P.e.dead && !P.e.moving && STANDS.has(P.e.anim) && !(P.way?.length) && P.tasks[0]?.do !== 'walk');
  let moved = 0;
  const fixed = (P) => P.e.anim === 'belay' || P.e.anim === 'tieIn' || P.tasks[0]?.do === 'checkin' || P.tasks[0]?.state === 'queue' || P.tasks[0]?.state === 'order';
  for (let i = 0; i < S.length; i++)
    for (let j = i + 1; j < S.length; j++) {
      const a = S[i].e, b = S[j].e;
      const dx = b.p[0] - a.p[0], dz = b.p[2] - a.p[2];
      const d = hyp(dx, dz);
      if (d >= room) continue;
      const [ux, uz] = d > 1e-4 ? [dx / d, dz / d] : [Math.cos(S[j].id ?? j), Math.sin(S[j].id ?? j)];
      const fa = fixed(S[i]), fb = fixed(S[j]);
      if (fa && fb) continue;
      const push = Math.min(room - d, 1.2 * dt);
      const ka = fa ? 0 : fb ? 1 : 0.5, kb = 1 - ka;
      const step = (e, k, sgn) => {
        const nx = e.p[0] + sgn * ux * push * k, nz = e.p[2] + sgn * uz * push * k;
        // (not through the hall's front: the street's side and the hall's are kept)
        if (!k || !walkable(G, nx, nz) || nz > G.box[3] !== e.p[2] > G.box[3] || propBoxes(G).some((r) => inRect(nx, nz, r))) return;
        e.p[0] = nx;
        e.p[2] = nz;
        e.p[1] = floorAt(G, nx, nz);
        moved++;
      };
      step(a, ka, -1);
      step(b, kb, 1);
    }
  return moved;
}

/** The climbers' detail: near the focus (the player, else the camera: render/climbGym.js sets G.focus) the nearest few every step, the rest every 2nd or 3rd. */
export const CLIMB_LOD = { full: 3, near: 14, mid: 26 };
function climbLod(sim, G) {
  const F = sim.ai?.player?.p ?? G.focus ?? null;
  const on = G.people.filter((P) => P.e.onRock).map((P) => [F ? hyp(P.e.p[0] - F[0], P.e.p[1] - F[1], P.e.p[2] - F[2]) : 99, P.e]);
  on.sort((a, b) => a[0] - b[0]);
  const full = Math.round(CLIMB_LOD.full * (LIVE.crowdNear ?? 1));
  on.forEach(([d, e], i) => (e.gymEvery = i < full && d < CLIMB_LOD.near ? 1 : d < CLIMB_LOD.mid ? 2 : 3));
}

/** Each step (sim/simulation.js): the gyms' people, their arrivals and leaving by the hour, the bar. */
/**
 * Through the front door on his way in or out (FEAT-456 WP-SKILLDOOR, sim/doorWalk.js): up to it, his hand on its handle,
 * pushed or pulled by the side he comes from, walked through, closed behind him or left to its closer (doorWalk.json
 * closer s). The way's points still behind him dropped once he is through. → whether it had him this step.
 */
function gymDoor(sim, G, P, dt, R) {
  const w = sim.world, e = P.e;
  if (e.doorWalk) {
    const r = stepDoorWalk(sim, e, dt);
    e.p[1] = floorAt(G, e.p[0], e.p[2]);
    if (!r.done) return true;
    if (P.way?.length && P.doorPlan) P.way.splice(0, pastDoor(w, P.doorPlan, P.way));
    if (r.left && P.doorPlan) G.doorsOpened = [{ k: P.doorPlan.k, until: (w.time ?? 0) + DOOR_WALK.closer }];
    P.doorPlan = null;
    return false;
  }
  if (!P.way?.length || e.onRock || e.dead) return false;
  const k = (w.doors ?? []).findIndex((d) => d.name === 'gym door');
  if (k < 0 || doorOnWay(w, e.p, P.way, { only: k }) !== k) return false;
  P.doorPlan = startDoorWalk(sim, e, k, { rand: R });
  return !!P.doorPlan;
}

export function stepClimbGyms(sim, dt) {
  const w = sim.world;
  for (const G of w.climbGyms ?? []) {
    G.people ??= [];
    G.queue ??= [];
    G.drinks ??= [];
    G.taken ??= new Map();
    G.staff ??= {};
    G.stats ??= { arrived: 0, left: 0, checkins: 0, climbs: 0, sends: 0, falls: 0, catches: 0, orders: 0, served: 0, washed: 0, takings: 0, stepMs: 0, climbMs: 0, planMs: 0 };
    G.cold ??= (sim.weather?.ambient ?? 15) < 12;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const R = rngOf(G);
    CUR = G;
    const h = timeOf(sim).hour;
    G.hour = h;
    G.closed = h < GYM.open || h >= GYM.close;
    staffUp(w, G);
    const cap = gymCap();
    G.target = Math.min(cap, Math.round(cap * busyAt(h) * (G.members ?? 1)));
    // the first step: as busy as the hour makes it, already (people mid-session)
    if (!G.started) {
      G.started = true;
      for (let n = 0; n < Math.round(G.target * 0.85) && G.people.length < G.target; ) {
        const P = arrive(w, G, R, true);
        n += P.partner ? 2 : 1;
      }
      G.nextArrive = 2;
    }
    G.nextArrive = (G.nextArrive ?? 0) - dt;
    if (!G.closed && G.nextArrive <= 0 && G.people.length < G.target) {
      arrive(w, G, R);
      const room = Math.max(0.15, 1 - G.people.length / Math.max(1, G.target));
      G.nextArrive = (GYM.arriveEvery * (0.6 + R() * 0.8)) / Math.max(0.15, busyAt(h)) / room;
    }
    // (closing: everyone's stay is up)
    if (G.closed) for (const P of G.people) P.stay = 0;
    climbLod(sim, G);
    for (const P of G.people.slice()) if (!gymDoor(sim, G, P, dt, R)) stepPerson(sim, G, P, dt, R);
    spreadOut(G, dt);
    // (no one off the walls stands in one: off the foot of a slab he dropped from, under an overhang, after a fall or a
    // lowering: out along its face's normal, onto the floor there; FEAT-267)
    const walls = wallsOf(w, G).all;
    for (const P of G.people) {
      const e = P.e;
      // (one who fell and lies where he landed: on the floor's top there, the mats' or the rubber's, not the wall's foot)
      if (e.onRock?.fall?.landed) e.p[1] = Math.max(e.p[1], floorAt(G, e.p[0], e.p[2]));
      if (e.onRock) continue;
      standClear(walls, e.p);
      e.p[1] = Math.max(e.p[1], floorAt(G, e.p[0], e.p[2]));
    }
    stepBarman(sim, G, dt);
    // the front door: opens when someone (a member or the player) is near, closes again behind them
    G.doorsOpened ??= [];
    const di = (w.doors ?? []).findIndex((d) => d.name === 'gym door');
    if (di >= 0) {
      const d = w.doors[di];
      // open only when someone is at the door (at the handle), not just nearby; the members open it by its handle
      // themselves (gymDoor, FEAT-456): this for the player and anyone come to it some other way
      let near = G.people.some((P) => !P.e.doorWalk && hyp(P.e.p[0] - d.center[0], P.e.p[2] - d.center[2]) < 0.9);
      const pp = sim.ai?.player?.p;
      if (pp) near = near || hyp(pp[0] - d.center[0], pp[2] - d.center[2]) < 0.9;
      if (near && !d.open && !d.locked) {
        toggleDoor(sim, di, true);
        G.doorsOpened = [{ k: di, until: (w.time ?? 0) + 4 }];
      }
      G.doorsOpened = G.doorsOpened.filter((q) => {
        if ((w.time ?? 0) < q.until) return true;
        const dd = w.doors[q.k];
        const c = dd?.center;
        if (c && G.people.some((P) => hyp(P.e.p[0] - c[0], P.e.p[2] - c[2]) < 1.2)) { q.until = (w.time ?? 0) + 1.5; return true; }
        if (pp && c && hyp(pp[0] - c[0], pp[2] - c[2]) < 1.2) { q.until = (w.time ?? 0) + 1.5; return true; }
        if (dd?.open) toggleDoor(sim, q.k, false);
        return false;
      });
    }
    const de = G.staff.desk?.e;
    if (de) {
      const busy = G.people.some((P) => P.tasks[0]?.do === 'checkin');
      de.anim = busy ? 'talk' : 'idle';
    }
    G.stats.present = G.people.length;
    G.stats.climbing = G.people.filter((P) => P.e.onRock).length;
    if (t0) {
      const ms = performance.now() - t0;
      G.stats.stepMs = G.stats.stepMs * 0.95 + ms * 0.05;
      G.stats.stepMax = Math.max(G.stats.stepMax ?? 0, ms);
    }
  }
  CUR = null; // (not the last gym held on to past its world)
}
