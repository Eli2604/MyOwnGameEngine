import { frigateLayout, DECK_Y, BREAKS, innerHalf, railY } from '../../vehicles/ship/frigateLayout.js';
import { onYard, braceFor } from '../../vehicles/ship/sails.js';
import { ventOf, muzzleOf, GUN } from '../../vehicles/ship/cannon.js';
import { CLIP, CREW_CLIPS, actsBetween, GUN_DRILL_ACTS, CAPSTAN_ACTS } from './crewClips.js';
import { gunPosts, postSkill, crewTimeK } from '../crewSkills.js';
import { operate, actHandlers } from '../machineOps.js';
import { shipMachine } from '../../vehicles/ship/machine.js';
import { mulberry32 } from '../../sim/rng.js';
import { idCounter } from '../../sim/ids.js';
import { ladderGrip } from '../../sim/handContacts.js';
import { findHold, idleGrip, IDLE_RULES } from '../../sim/handHolds.js';
import { stationAt, memberWorld } from '../stations.js';
import { mergeOrders, pickMembers, driveRate, whenHolds } from '../orders.js';
import { tuned } from '../../rig/rigTuning.js';
import '../../vehicles/ship/stations.js';

/**
 * The frigate's crew (src/vehicles/ship/frigateSim.js Frigate; drawn by render/frigateCrew.js): 40 to 60
 * seamen aboard, each a little state machine walking a plan of steps over precomputed paths, and
 * the orders that set them to work: the sails set and furled, the yards braced, the anchor let go
 * and weighed at the capstan, the guns cleared for action and fired. They drive the ship through
 * its controls only as fast as they work: a sail's set follows the gang hauling its sheets and
 * halyard (nothing moves while nobody hauls), the capstan turns as hard as the men at its bars
 * push against the cable's tension, a gun is sponged, loaded, rammed, primed and run out by its
 * crew's hands at the moments their clips do it (src/ai/crews/crewClips.js acts), and goes off only
 * when its captain holds the linstock's match to the vent.
 *
 *   const crew = new Crew(ship, { size: 50, seed: 1, pace: 1 });
 *   crew.order('setSail', 'mainTopsail')  'furl', id   'setAll'   'furlAll'
 *   crew.order('brace', angle)  'trim'  'tack'  'wear'
 *   crew.order('letGo', 'bower.starboard', { scope })   'weigh', 'bower.starboard'
 *   crew.order('beatToQuarters', 'starboard')   'fire', 'starboard' ({ mode: 'broadside' | 'ripple' | 'atWill', force })
 *   crew.order('secure')  (stand down from quarters)   crew.order('demo') (the scene's routine)
 *   crew.order('cancel')  (belay that: every task dropped, the men back to their duties)
 *   crew.step(dt)            before ship.step(dt): the men move, their work drives the ship
 *   crew.men[k].pose         what the drawing shows (ship frame): { clip, u, speed, kind, hips,
 *                            torso, lean, hands: { L, R }, feet: { L, R }, props, yaw, p }
 *
 * The ship's frame throughout (x forward, y up, z to port; metres). Their ways aboard (crewNav):
 * lanes along each deck (the gun deck between the guns' crews and the hatches, the waist, the
 * gangways, the quarterdeck and forecastle), the companion ladders and the ladders at the breaks
 * between them; next hops between all of them worked out once (Floyd–Warshall: ~130 nodes). Aloft
 * (aloftRoute): from the deck onto the rail, up the lower ratlines, out over the futtock shrouds
 * to the top's rim, up the topmast ratlines, onto the crosstrees and up the topgallant shrouds,
 * across to the yard's footrope and out along it to his place, braced and hoisted with the yard.
 *
 * pace: how quick a gun's crew is (1: a trained crew, ~90 s from one shot to the next; 2: twice
 * that quick). The men's hurts: one in a gun's recoil path when it goes off (forced; else the
 * captain waits for them to stand clear) is knocked down (m.hurt) and gets up again.
 */

// its numbers: public/examples/rigs/frigate.rig.json, rig frigate's tuning 'crew.*' (PLAN3 HH, FEAT-206; live: the Rig workbench's Tuning)
export const CREW = tuned('frigate#frigate', {}, { group: 'crew' });

/**
 * Her orders as data (PLAN3 GO, FEAT-191: ai/orders.js): whom each takes (claim: the roles it
 * wants first, how many, where), what it drives, how much it matters (priority: the fire party takes
 * men off the sheets after 3 s, off the guns after 10), the steps its task goes through. The task
 * classes below are its doers; a group's orders (behaviour.orders: src/ai/crews/crewGroups.js) are laid
 * over these field by field (crew.orders), and those with a `when` are given by themselves
 * (crew.standing: a carpenter's party when she leaks; a gun's crew to quarters at the start).
 */
export const CREW_ORDERS = mergeOrders({}, [
  { id: 'setSail', label: 'Make sail: the topmen aloft to loose it, the gang hauls the sheets home and the halyard up', priority: 40, claim: { role: ['topman', 'seaman'], n: 13, min: 3, near: 'mast' }, do: ['start', 'aloft', 'haul', 'belay'], drives: { control: 'sail.set', by: 'share', rate: 1 } },
  { id: 'furl', label: 'Furl a sail: the gang hauls it up to its yard, the topmen lay out and pass the gaskets', priority: 40, claim: { role: ['topman', 'seaman'], n: 13, min: 3, near: 'mast' }, do: ['start', 'haulUp', 'furlAloft', 'belay'], drives: { control: 'sail.set', by: 'share', rate: 1 } },
  { id: 'setAll', label: 'All plain sail, a few at a time', priority: 40, do: ['working'] },
  { id: 'furlAll', label: 'All sail in, a few at a time', priority: 40, do: ['working'] },
  { id: 'brace', label: 'Brace the yards round, mast by mast', priority: 45, claim: { role: ['seaman', 'topman'], n: 8, min: 2, near: 'braces' }, do: ['start', 'haul', 'belay', 'next'], drives: { control: 'yard.brace', by: 'share', rate: 1 }, preempt: [{ after: 0, below: 61 }] },
  { id: 'tack', label: 'Tack: the helm over, the yards braced round as she comes through the wind', priority: 45, do: ['turning', 'bracing'] },
  { id: 'wear', label: 'Wear: her stern through the wind, the yards braced round', priority: 45, do: ['turning', 'bracing'] },
  { id: 'letGo', label: 'Let go the anchor: the pawls out, the stopper knocked off', priority: 35, claim: { role: ['seaman'], n: 2, min: 2, near: 'stopper' }, do: ['start', 'pawls', 'running', 'stopper'] },
  { id: 'weigh', label: 'Weigh: the bars shipped, the capstan hove round, the anchor catted', priority: 35, claim: { role: ['seaman', 'topman'], n: 12, min: 4, near: 'capstan' }, do: ['start', 'ship', 'heave', 'unship'], drives: { control: 'capstan', by: 'man', ratePerMan: 650 } },
  { id: 'beatToQuarters', label: 'Beat to quarters: four to a gun, a powder boy to every four', priority: 60, claim: { role: ['gunner', 'seaman', 'topman'], n: 4, min: 3, near: 'guns' }, do: ['start', 'manned', 'securing'] },
  { id: 'fireParty', label: 'The fire party: buckets and wet swabs to a fire aboard', priority: 80, when: 'fire', claim: { role: ['seaman', 'topman', 'carpenter'], n: 4, near: 'fire' }, do: ['run', 'douse'], drives: { control: 'fire.douse', by: 'man', ratePerMan: 0.07 }, preempt: [{ after: 3, below: 60 }, { after: 10, below: 80 }] },
  { id: 'carpenter', label: "The carpenter's party: to the leak with plugs and mauls", priority: 70, when: 'leaks', claim: { role: ['carpenter', 'seaman'], n: 3, min: 1, near: 'leak' }, do: ['start', 'plug'], drives: { control: 'repair', by: 'man', ratePerMan: 1 } },
  { id: 'demo', label: "The scene's routine", priority: 0, do: ['running'] },
]);
/** Orders run elsewhere (their task made there, by crew.post): the fire party (src/vehicles/ship/fire.js). */
const POSTED = new Set(['fireParty']);

// ------------------------------------------------------------------ vectors (plain arrays)

const v = (x, y, z) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const madd = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hdist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const flat = (a) => norm([a[0], 0, a[2]]);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
const UP = [0, 1, 0];
const r3 = (x) => Math.round(x * 1000) / 1000;
/** Facing f (horizontal) as the figure's yaw (0: looking along +z). */
const yawOf = (f) => Math.atan2(f[0], f[2]);
/** His left, facing f. */
const leftOf = (f) => [f[2], 0, -f[0]];
/** A point in a man's own frame (x his left, y up, z forward) from his feet at p facing f. */
const local = (p, f, x, y, z) => {
  const l = leftOf(f);
  return [p[0] + l[0] * x + f[0] * z, p[1] + y, p[2] + l[2] * x + f[2] * z];
};

const rng = (seed) => mulberry32(seed >>> 0 || 1);

// ------------------------------------------------------------------ the ways aboard

/** Which deck a point (ship frame) stands on: 'gun', 'upper', 'quarterdeck', 'forecastle', 'gangway.port' / '.starboard'; 'aloft' above. */
export function deckOf(p) {
  const y = p[1];
  if (y < 2.6) return 'gun';
  if (y < 4.9) return 'upper';
  if (y > 7.2) return 'aloft';
  if (p[0] <= BREAKS.quarterdeck + 0.25) return 'quarterdeck';
  if (p[0] >= BREAKS.forecastle - 0.25) return 'forecastle';
  return p[2] > 0 ? 'gangway.port' : 'gangway.starboard';
}

let NAV = null;

/**
 * The ways along the decks (built once): { nodes: [{ p, deck }], next (n×n next hops), D (n×n
 * lengths), edgeKind(a, b), route(from, to) → segments [{ kind: 'walk' | 'ladder', a, b, len }] }.
 */
export function crewNav(L = frigateLayout()) {
  if (NAV) return NAV;
  const nodes = [];
  const kinds = new Map();
  const E = [];
  const node = (p, deck) => (nodes.push({ p: p.map(r3), deck }), nodes.length - 1);
  const link = (a, b, kind = 'walk') => {
    E.push([a, b]);
    kinds.set(a * 4096 + b, kind);
    kinds.set(b * 4096 + a, kind);
  };
  const xs = (a, b, step) => {
    const o = [];
    const n = Math.max(1, Math.round((b - a) / step));
    for (let k = 0; k <= n; k++) o.push(a + ((b - a) * k) / n);
    return o;
  };
  const lane = (deck, y, X, z) => {
    const ids = X.map((x) => node([x, y, typeof z === 'function' ? z(x) : z], deck));
    for (let k = 1; k < ids.length; k++) link(ids[k - 1], ids[k]);
    return ids;
  };
  const masts = L.masts.map((m) => m.x);
  const near = (x, list, r) => list.some((q) => Math.abs(x - q) < r);
  const g = DECK_Y.gun, u = DECK_Y.upper, q = DECK_Y.quarterdeck;
  // the gun deck: two lanes fore and aft inboard of the guns' crews, across between them clear of the masts and ladders
  const gX = xs(-20.5, 20.5, 2.05);
  const gP = lane('gun', g, gX, 1.1), gS = lane('gun', g, gX, -1.1);
  const ladderSpans = L.ladders.filter((l) => l.from === 'gun').map((l) => [Math.min(l.foot[0], l.top[0]) - 0.3, Math.max(l.foot[0], l.top[0]) + 0.3]);
  gX.forEach((x, k) => {
    if (!near(x, masts, 0.9) && !ladderSpans.some(([a, b]) => x > a && x < b)) link(gP[k], gS[k]);
  });
  // the upper deck's waist (open to the sky between the breaks), lanes either side of the hatches, the masts and the capstan
  const uX = xs(-10.4, 10.4, 2.08);
  const uP = lane('upper', u, uX, 2.3), uS = lane('upper', u, uX, -2.3);
  const blocked = (x) => near(x, masts, 0.9) || Math.abs(x - L.capstan.at[0]) < 0.9 || L.hatches.some((h) => h.deck === 'upper' && Math.abs(x - h.centre[0]) < h.size[0] / 2 + 0.3);
  uX.forEach((x, k) => {
    if (!blocked(x)) link(uP[k], uS[k]);
  });
  // the quarterdeck and forecastle, the gangways along the waist's sides at their height
  const qX = xs(-21.0, BREAKS.quarterdeck - 0.5, 1.9);
  const qP = lane('quarterdeck', q, qX, 1.7), qS = lane('quarterdeck', q, qX, -1.7);
  qX.forEach((x, k) => {
    if (!near(x, [...masts, L.wheel.at[0], -20.0], 0.9)) link(qP[k], qS[k]);
  });
  const fX = xs(BREAKS.forecastle + 0.5, 21.0, 1.9);
  const fP = lane('forecastle', q, fX, 1.7), fS = lane('forecastle', q, fX, -1.7);
  fX.forEach((x, k) => {
    if (!near(x, masts, 0.9)) link(fP[k], fS[k]);
  });
  const gwX = xs(BREAKS.quarterdeck + 0.4, BREAKS.forecastle - 0.4, 2.0);
  const gwP = lane('gangway.port', q, gwX, (x) => innerHalf(x, q) - 0.6);
  const gwS = lane('gangway.starboard', q, gwX, (x) => -(innerHalf(x, q) - 0.6));
  // (the gangways onto the quarterdeck's and the forecastle's sides)
  for (const [gw, s] of [[gwP, 1], [gwS, -1]]) {
    const qa = node([BREAKS.quarterdeck - 0.6, q, s * (innerHalf(BREAKS.quarterdeck - 0.6, q) - 0.7)], 'quarterdeck');
    link(qa, gw[0]);
    link(qa, s > 0 ? qP[qP.length - 1] : qS[qS.length - 1]);
    const fa = node([BREAKS.forecastle + 0.6, q, s * (innerHalf(BREAKS.forecastle + 0.6, q) - 0.7)], 'forecastle');
    link(fa, gw[gw.length - 1]);
    link(fa, s > 0 ? fP[0] : fS[0]);
  }
  // the ladders: each end to the nearest of its deck's ways
  const byDeck = (d) => nodes.map((n, i) => [n, i]).filter(([n]) => n.deck === d);
  const nearestOn = (d, p, k = 2) =>
    byDeck(d)
      .map(([n, i]) => [hdist(n.p, p), i])
      .sort((a, b) => a[0] - b[0])
      .slice(0, k)
      .map((x) => x[1]);
  for (const l of L.ladders) {
    const a = nearestOn(l.from, l.foot, 2);
    const b = nearestOn(l.to, l.top, 2);
    const f = node(l.foot, l.from);
    const t = node(l.top, l.to);
    for (const i of a) link(f, i);
    for (const i of b) link(t, i);
    link(f, t, 'ladder');
  }
  // next hops (Floyd–Warshall)
  const n = nodes.length;
  const D = new Float64Array(n * n).fill(Infinity);
  const next = new Int32Array(n * n).fill(-1);
  for (let i = 0; i < n; i++) {
    D[i * n + i] = 0;
    next[i * n + i] = i;
  }
  for (const [a, b] of E) {
    const w = dist(nodes[a].p, nodes[b].p) * (kinds.get(a * 4096 + b) === 'ladder' ? 1.6 : 1);
    if (w < D[a * n + b]) {
      D[a * n + b] = D[b * n + a] = w;
      next[a * n + b] = b;
      next[b * n + a] = a;
    }
  }
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++) {
      const dik = D[i * n + k];
      if (dik === Infinity) continue;
      for (let j = 0; j < n; j++) {
        const d = dik + D[k * n + j];
        if (d < D[i * n + j]) {
          D[i * n + j] = d;
          next[i * n + j] = next[i * n + k];
        }
      }
    }
  const nearest = (p, deck) => {
    let best = -1, bd = Infinity;
    for (let i = 0; i < n; i++) {
      if (nodes[i].deck !== deck) continue;
      const d = hdist(nodes[i].p, p) + Math.abs(nodes[i].p[1] - p[1]) * 3;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  };
  const route = (from, to) => {
    const da = deckOf(from), db = deckOf(to);
    const segs = [];
    const push = (a, b, kind = 'walk') => {
      const l = dist(a, b);
      if (l > 1e-3) segs.push({ kind, a: a.slice(), b: b.slice(), len: l });
    };
    // (on the same deck and near: straight there; the gangways are one lane)
    if (da === db && (hdist(from, to) < 3.2 || da.startsWith('gangway'))) {
      push(from, [to[0], from[1], to[2]]);
      return segs;
    }
    const a = nearest(from, da === 'aloft' ? 'upper' : da), b = nearest(to, db === 'aloft' ? 'upper' : db);
    if (a < 0 || b < 0 || next[a * n + b] < 0) {
      push(from, to);
      return segs;
    }
    const path = [a];
    for (let i = a; i !== b && path.length < n; ) {
      i = next[i * n + b];
      path.push(i);
    }
    let cur = from.slice();
    // (skip the first node when it lies back the way: the second is nearer the way on)
    if (path.length > 1 && nodes[path[0]].deck === nodes[path[1]].deck && dist(from, nodes[path[1]].p) < dist(nodes[path[0]].p, nodes[path[1]].p)) path.shift();
    for (let k = 0; k < path.length; k++) {
      const P = nodes[path[k]].p;
      const kind = k > 0 ? kinds.get(path[k - 1] * 4096 + path[k]) ?? 'walk' : 'walk';
      push(cur, P, kind);
      cur = P.slice();
    }
    push(cur, to);
    return segs;
  };
  NAV = { nodes, next, D, n, route, nearest, edgeKind: (a, b) => kinds.get(a * 4096 + b) };
  return NAV;
}

// ------------------------------------------------------------------ aloft


/**
 * A man's way aloft (segments, ship frame; a yard's points in its own rest frame: { yard }): from
 * the deck beside the mast's shrouds up to the height he wants, then across onto a yard's
 * footrope and out to his place on it (target: { yard (id), z (his place along it, rest frame) })
 * or to the mast's top (target: { top: true }) or crosstrees ({ crosstrees: true }). from: 'deck',
 * 'top' or 'crosstrees' (he is there already). Yards: the ship's (where they are hoisted now).
 */
export function aloftRoute(L, yards, mast, side, target, lane = 0.5, from = 'deck') {
  const s = side === 'port' ? 1 : -1;
  const R = L.ratlines.find((r) => r.id === `${mast}.ratlines.${side}`);
  const T = L.ratlines.find((r) => r.id === `${mast}.topmastRatlines.${side}`);
  const M = L.masts.find((m) => m.id === mast);
  const top = M.tops[0], ct = M.tops[1];
  const segs = [];
  const P = (p) => ({ p: p.map(r3) });
  const seg = (kind, a, b, extra = {}) => segs.push({ kind, a, b, ...extra });
  const bottom = ratlineAt(L, R, lane, R.y0);
  const deckFoot = [bottom[0], DECK_Y.quarterdeck, s * (innerHalf(bottom[0], DECK_Y.quarterdeck) - 0.45)];
  const topStand = [top.centre[0] - 0.35, top.y, s * 1.25];
  const ctStand = [ct.centre[0], ct.y, s * 0.85];
  const Y = target.yard ? yards[target.yard] : null;
  // the height he climbs to: his feet on the footrope (1.1 m under the yard, where it is now)
  const yT = Y ? Y.y - 1.1 : target.top ? top.y : ct.y;
  const stage = yT <= R.y1 + 0.3 && !target.top && !target.crosstrees ? 'lower' : yT <= T.y1 + 0.3 && !target.crosstrees ? 'topmast' : 'topgallant';
  let last = null;
  if (from === 'deck') {
    seg('mount', P(deckFoot), P(bottom), { mast, side });
    if (stage === 'lower') {
      seg('ratline', P(bottom), P(ratlineAt(L, R, lane, yT)), { quad: R.id, lane, y0: R.y0, y1: yT });
      last = ratlineAt(L, R, lane, yT);
    } else {
      const yF = top.y - 1.6;
      const at = ratlineAt(L, R, lane, yF);
      seg('ratline', P(bottom), P(at), { quad: R.id, lane, y0: R.y0, y1: yF });
      const rim = [top.centre[0] + (lane - 0.5) * 1.2, top.y + 0.12, s * (top.width / 2 - 0.25)];
      seg('futtock', P(at), P(rim));
      seg('onto', P(rim), P(topStand));
      last = topStand;
    }
  } else if (from === 'top') last = topStand;
  else last = ctStand;
  if ((from === 'deck' || from === 'top') && stage !== 'lower' && !target.top) {
    const tb = ratlineAt(L, T, lane, T.y0);
    seg('mount', P(last), P(tb));
    if (stage === 'topmast') {
      seg('ratline', P(tb), P(ratlineAt(L, T, lane, yT)), { quad: T.id, lane, y0: T.y0, y1: yT });
      last = ratlineAt(L, T, lane, yT);
    } else {
      const tt = ratlineAt(L, T, lane, T.y1);
      seg('ratline', P(tb), P(tt), { quad: T.id, lane, y0: T.y0, y1: T.y1 });
      seg('onto', P(tt), P(ctStand));
      last = ctStand;
    }
  }
  if (stage === 'topgallant' && Y) {
    const sh = [ct.centre[0], ct.y + 0.35, s * 1.25];
    seg('mount', P(last), P(sh));
    const up = [Y.def.x - 0.6, yT, s * 0.35];
    seg('shroud', P(sh), P(up));
    last = up;
  }
  if (Y) {
    const fr = Y.def.y - 1.1;
    const inner = { p: [r3(Y.def.x - 0.5), r3(fr), r3(s * 0.7)], yard: Y.id };
    const spot = { p: [r3(Y.def.x - 0.5), r3(fr), r3(target.z)], yard: Y.id };
    seg('step', P(last), inner);
    seg('yard', inner, spot);
  }
  return { segs, deckFoot, topStand, ctStand };
}

// ------------------------------------------------------------------ poses

/**
 * A foot's place over a path being walked (the stance planted, the swing lifted): the body s m
 * along it, the foot `off` (0 or 0.5) of a cycle of C m out of step with the other; at(s) the
 * path's point, side the foot's way across (m, + his left; across(s): his left there).
 */
function gaitFoot(at, across, s, C, off, side, lift = 0.11) {
  const q = s / C - off;
  const n = Math.floor(q);
  const f = q - n;
  const sc = (k) => (k + off + 0.3) * C;
  let p;
  if (f < 0.6) p = at(sc(n));
  else {
    const t = smooth((f - 0.6) / 0.4);
    p = lerp(at(sc(n)), at(sc(n + 1)), t);
    p[1] += lift * Math.sin(Math.PI * t);
  }
  const a = across(s);
  return [p[0] + a[0] * side, p[1] + 0.1, p[2] + a[2] * side];
}

/** A limb's place along a climb: snapped to rungs `sp` apart, moved two at a time, `off` out of step. */
function rungLimb(s, sp, off) {
  const C = 2 * sp;
  const q = s / C + off;
  const k = Math.floor(q);
  const f = q - k;
  return (k + smooth((f - 0.45) / 0.55) - off) * C;
}

/** A ratline set's shrouds (L.rigging), first to last: worked out once per layout. */
const RAT_SHROUDS = new WeakMap();
const shroudsOf = (L, R) => {
  let S = RAT_SHROUDS.get(R);
  if (!S) RAT_SHROUDS.set(R, (S = R.shrouds.map((id) => L.rigging.find((r) => r.id === id))));
  return S;
};
/** A shroud's point at height y (its low end up to its high end). */
const shroudAt = (r, y) => {
  const a = r.to[1] < r.from[1] ? r.to : r.from;
  const b = r.to[1] < r.from[1] ? r.from : r.to;
  return lerp(a, b, (y - a[1]) / (b[1] - a[1]));
};

/**
 * The point on the ratlines R at height y and `lane` across them (0 the first shroud, 1 the last) as they
 * are drawn (render/frigate.js: a straight rung between each pair of neighbouring shrouds), not the quad
 * through the first and last shroud only (FEAT-241: the middle shrouds stand out of its plane).
 */
export function ratlineAt(L, R, lane, y) {
  const P = shroudsOf(L, R).map((r) => shroudAt(r, y));
  const n = P.length - 1;
  const x = P[0][0] + (P[n][0] - P[0][0]) * clamp(lane, 0, 1);
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[i + 1];
    if ((x - a[0]) * (x - b[0]) <= 0 && a[0] !== b[0]) return lerp(a, b, (x - a[0]) / (b[0] - a[0]));
  }
  return (lane <= 0.5 ? P[0] : P[n]).slice();
}
/** The ratlines' width (m, first shroud to last) at height y. */
const ratlineWidth = (L, R, y) => {
  const S = shroudsOf(L, R);
  return Math.max(0.2, dist(shroudAt(S[0], y), shroudAt(S[S.length - 1], y)));
};

/**
 * A man on the ratlines R at p (on them, `lane` across), climbing up `up`, his back to `out`: his hands and
 * feet on the rungs (R.y0 and every R.spacing up from it, as drawn), moved two at a time, his left hand
 * on his left (he faces in: his left is out × up). Its numbers: CREW.climbLimbs (the frigate's rig file).
 */
function ratlinePose(m, L, R, lane, p, up, out) {
  const K = CREW.climbLimbs ?? {};
  const sp = R.spacing, y0 = R.y0, yTop = R.y0 + (R.rungs - 1) * R.spacing;
  const yNow = p[1];
  const left = norm(cross(out, up));
  // (lane grows toward the last shroud: which way that is for his left)
  const dir = Math.sign(dot(left, sub(R.corners[1], R.corners[0]))) || 1;
  // (over the top rung, up to the shrouds' end: his hands on the shroud nearest them)
  const yEnd = Math.min(...shroudsOf(L, R).map((r) => Math.max(r.from[1], r.to[1]))) - 0.2;
  const rungY = (off, n) => clamp(y0 + rungLimb(yNow - y0, sp, off) + n * sp, y0, yEnd);
  const on = (y, d, o, lift = 0) => {
    const l = clamp(lane + (dir * d) / ratlineWidth(L, R, y), 0, 1);
    let q = ratlineAt(L, R, l, y);
    if (y > yTop + 1e-6) {
      const x = q[0];
      q = shroudsOf(L, R).map((r) => shroudAt(r, y)).reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a));
    }
    q = madd(q, out, o);
    q[1] += lift;
    return q;
  };
  const reach = K.reach ?? 4, hand = K.hand ?? 0.24, foot = K.foot ?? 0.13;
  const hands = { L: on(rungY(0.5, reach), hand, K.handOut ?? 0.04), R: on(rungY(0, reach), -hand, K.handOut ?? 0.04) };
  const feet = { L: on(rungY(0, 0), foot, K.footOut ?? 0.06, K.ankle ?? 0.08), R: on(rungY(0.5, 0), -foot, K.footOut ?? 0.06, K.ankle ?? 0.08) };
  const hips = madd(madd(p, up, 0.88), out, 0.3);
  m.p = madd(p, out, 0.3);
  m.p[1] = p[1];
  m.yaw = yawOf(flat(mul(out, -1)));
  const torso = norm(madd(up, out, 0.12));
  return { kind: 'climb', clip: CLIP.climb, u: ((yNow - y0) / (2 * sp)) % 1, yaw: m.yaw, hips, torso, hands, feet, out, standIn: { climb: true } };
}

/** The standing pose (the clip's own: nothing laid over it). */
const standPose = (clip = 'idle', u = null) => ({ clip, u, kind: 'stand' });

// ------------------------------------------------------------------ the crew

const MAN_ID = idCounter('crewMan'); // (sim/ids.js: saved with a game)
const SHIRTS = [[0.92, 0.9, 0.84], [0.85, 0.82, 0.72], [0.62, 0.12, 0.1], [0.16, 0.22, 0.42], [0.9, 0.9, 0.88], [0.55, 0.5, 0.42]];
const STRIPES = [[0.12, 0.18, 0.42], [0.62, 0.1, 0.1], null, [0.12, 0.18, 0.42], null];
const BREECHES = [[0.86, 0.83, 0.74], [0.18, 0.22, 0.38], [0.42, 0.36, 0.28], [0.8, 0.78, 0.7], [0.25, 0.25, 0.27]];
const KERCHIEFS = [[0.7, 0.1, 0.1], [0.1, 0.12, 0.3], [0.9, 0.85, 0.7], [0.05, 0.05, 0.06], [0.75, 0.55, 0.15]];
// a pirate's (operator/rig.js outfit 'pirate'): what he took or bought, worn till it rots: shirts gone grey and yellow,
// faded red, a check; loose trousers to the calf, ragged; a bandana, a sash, perhaps a waistcoat, a baldric, an earring
const P_SHIRTS = [[0.78, 0.74, 0.62], [0.66, 0.6, 0.46], [0.55, 0.2, 0.14], [0.42, 0.36, 0.28], [0.36, 0.42, 0.5], [0.7, 0.66, 0.56], [0.3, 0.3, 0.27]];
const P_TROUSERS = [[0.36, 0.3, 0.22], [0.55, 0.5, 0.4], [0.22, 0.24, 0.3], [0.62, 0.58, 0.48], [0.3, 0.25, 0.2], [0.18, 0.18, 0.18]];
const P_BANDANAS = [[0.62, 0.08, 0.06], [0.08, 0.1, 0.1], [0.12, 0.2, 0.45], [0.78, 0.6, 0.18], [0.2, 0.38, 0.2], [0.85, 0.82, 0.72], [0.45, 0.12, 0.32]];
const P_SASHES = [[0.66, 0.1, 0.08], [0.72, 0.55, 0.12], [0.16, 0.32, 0.18], [0.12, 0.16, 0.4], [0.4, 0.1, 0.3], [0.1, 0.1, 0.1]];
const P_WAISTCOATS = [[0.28, 0.2, 0.12], [0.18, 0.14, 0.1], [0.4, 0.08, 0.06], [0.16, 0.22, 0.16], [0.5, 0.42, 0.3]];

/** A pirate's clothes (no two crews alike; never the navy's coat). */
export function pirateLook(R) {
  const pick = (a) => a[Math.floor(R() * a.length)];
  const hat = pick(['bandana', 'bandana', 'bandana', 'tricorne', 'knit', 'none', 'bandana']);
  return {
    outfit: 'pirate',
    shirt: pick(P_SHIRTS), stripe: R() < 0.15 ? pick([[0.2, 0.2, 0.25], [0.5, 0.12, 0.1]]) : null,
    breeches: pick(P_TROUSERS), trousers: true,
    bandana: hat === 'bandana' ? pick(P_BANDANAS) : null, hat,
    sash: pick(P_SASHES), waistcoat: R() < 0.45 ? pick(P_WAISTCOATS) : null, baldric: R() < 0.4, earring: R() < 0.5,
    kerchief: null, boots: R() < 0.35,
  };
}

export class Crew {
  constructor(ship, { size = CREW.size, seed = 7, pace = 1, pirate = false } = {}) {
    this.pirate = !!pirate;
    this.ship = ship;
    this.L = ship.L ?? frigateLayout();
    this.nav = crewNav(this.L);
    this.rand = rng(seed);
    this.pace = pace;
    this.t = 0;
    this.men = [];
    this.tasks = [];
    this.log = [];
    this.cost = { step: 0, avg: 0, max: 0 };
    this.idle = buildIdleSpots(this.L, this.rand);
    this.guns = {}; // gun id → its crew at quarters (GunCrew)
    this.quarters = null;
    this.fiddler = null;
    // her orders as data (CREW_ORDERS, a group's over them) and the standing ones (given by themselves when their `when` holds)
    this.orders = { ...CREW_ORDERS };
    this.standing = [];
    // the bars stowed until the men ship them
    ship.capstan.bars = false;
    for (let k = 0; k < size; k++) this.men.push(this.makeMan(k));
  }

  makeMan(k) {
    const R = this.rand;
    const pick = (a) => a[Math.floor(R() * a.length)];
    const spot = this.idle[k % this.idle.length];
    const m = {
      id: ++MAN_ID.n, k, name: `seaman ${k + 1}`,
      role: k < 4 ? 'boy' : 'seaman',
      look: {
        shirt: pick(SHIRTS), stripe: pick(STRIPES), breeches: pick(BREECHES), kerchief: pick(KERCHIEFS),
        hat: pick(['none', 'knit', 'tarred', 'none', 'knit']), skin: pick(['light', 'medium', 'tan', 'medium', 'dark']),
        hair: pick(['short', 'ponytail', 'short', 'beard', 'long']), hairColour: pick(['#2a1c12', '#3b2a1a', '#6b4a2a', '#1a1410', '#8a7058']),
        barefoot: R() < 0.6, height: k < 4 ? 0.85 : 0.94 + R() * 0.1,
      },
      p: spot.at.slice(), yaw: yawOf(spot.facing ?? [1, 0, 0]),
      task: null, plan: [], cur: null, duty: null, dutyT: 0,
      carry: [], hurt: null, aloft: null, at: null,
      // (his station aboard, a group's slot: ai/stations.js; where he stands by when no task has him)
      station: null,
      pose: standPose(),
    };
    m.firstSpot = spot;
    // (a pirate crew: their own rough clothes, src/ai/crews/crew.js pirateLook)
    if (this.pirate) {
      Object.assign(m.look, pirateLook(R));
      if (m.look.boots) m.look.barefoot = false;
      m.name = `pirate ${k + 1}`;
    }
    m.dutyT = 20 + R() * 60;
    return m;
  }

  // ---------------------------------------------------------------- orders

  /**
   * An order (see the header). Returns its task: { id, kind, state, done, ok, men }; refused
   * orders a task done at once with ok false and the reason.
   */
  order(kind, arg, o = {}) {
    const T = (() => {
      switch (kind) {
        case 'setSail': return new SailTask(this, arg, 'set', o);
        case 'furl': return new SailTask(this, arg, 'furl', o);
        case 'setAll': return new SailProgram(this, 'set', o);
        case 'furlAll': return new SailProgram(this, 'furl', o);
        case 'brace': return new BraceTask(this, arg, o);
        case 'trim': return new BraceTask(this, braceFor(this.ship.state.awaSigned ?? 0), o);
        case 'tack': case 'wear': return new TurnTask(this, kind, o);
        case 'letGo': return new LetGoTask(this, arg ?? 'bower.starboard', o);
        case 'weigh': return new WeighTask(this, arg ?? this.anchorDown() ?? 'bower.starboard', o);
        case 'beatToQuarters': return new QuartersTask(this, arg ?? 'starboard', o);
        case 'fire': return this.fireOrder(arg, o);
        case 'secure': return this.secure();
        case 'cancel': return this.cancel();
        case 'demo': return new DemoTask(this, o);
        case 'carpenter': return new CarpenterTask(this, arg, o);
        default: return refused(this, kind, `no such order: ${kind}`);
      }
    })();
    if (T && !this.tasks.includes(T) && !T.done) this.tasks.push(T);
    this.say(`${kind}${arg != null ? ` ${arg}` : ''}${T?.ok === false ? `: refused (${T.reason})` : ''}`);
    return T;
  }

  say(text) {
    this.log.push({ t: this.t, text });
    if (this.log.length > 60) this.log.shift();
  }

  anchorDown() {
    return Object.values(this.ship.anchors).find((a) => a.state !== 'stowed')?.id ?? null;
  }

  fireOrder(side, o = {}) {
    if (!this.quarters || this.quarters.done) return refused(this, 'fire', 'the guns are not manned: beat to quarters first');
    const crews = Object.values(this.guns).filter((gc) => !side || side === 'both' || gc.side === side || gc.gun === side);
    if (!crews.length) return refused(this, 'fire', `no guns manned on the ${side} side`);
    const mode = o.mode ?? 'broadside';
    crews.sort((a, b) => a.index - b.index);
    crews.forEach((gc, k) => {
      gc.orders++;
      gc.atWill = mode === 'atWill';
      gc.force = !!o.force;
      gc.delay = mode === 'ripple' ? k * (o.interval ?? 0.8) : 0;
    });
    return { id: 'fire', kind: 'fire', done: true, ok: true, crews: crews.map((c) => c.gun) };
  }

  secure() {
    if (this.quarters) this.quarters.secure();
    return { id: 'secure', kind: 'secure', done: true, ok: true };
  }

  /** Belay that: every task dropped (the guns secured as they are), the men back to their duties (those aloft down first). */
  cancel() {
    for (const T of this.tasks) if (!T.done) T.finish ? T.finish(false, 'belayed') : (T.done = true);
    for (const id of Object.keys(this.guns)) delete this.guns[id];
    this.quarters = null;
    for (const m of this.men) {
      m.task = null;
      m.plan = m.aloft ? [{ k: 'down' }] : [];
      m.cur = null;
      m.carry = [];
      m.dutyT = 0;
    }
    this.tasks = [];
    return { id: 'cancel', kind: 'cancel', done: true, ok: true };
  }

  /** Men free for work: not hurt, in no task; the nearest to `near` first. */
  free(n, near = null, filter = null) {
    const list = this.men.filter((m) => !m.task && !m.hurt && !m.aloft && !m.dead && (!filter || filter(m)));
    if (near) list.sort((a, b) => dist(a.p, near) - dist(b.p, near));
    return list.slice(0, n);
  }

  /**
   * Men for a task by its order's claim (ai/orders.js pickMembers; spec over it: n, near, role,
   * filter): the free first (by the roles it wants, then the nearest), then, as its preempt rules
   * allow by now, men at lower orders. Not claimed yet: crew.claim(task, men) takes them off theirs.
   */
  pick(task, spec = {}) {
    const C = task?.order?.claim ?? {};
    return pickMembers(
      this.men,
      // (the roles it wants only in a crew that has them, a group's: an unrated crew's hands come as they are, the nearest)
      { n: spec.n ?? C.n ?? 1, role: spec.role ?? (this.group ? C.role : null), strict: spec.strict ?? C.strict, near: spec.near ?? null, filter: spec.filter },
      { able: spec.able ?? ((m) => !m.hurt && !m.aloft && !m.dead), taskOf: (m) => m.task ?? null, distance: (m, q) => dist(m.p, q), order: spec.preempt === false ? null : task?.order, t: task?.t ?? 0, self: task },
    );
  }

  /** A man taken off his task for a higher order: its onPreempt (the line let go, his place on the bar left), out of its men. */
  preempt(m, by = null) {
    const T = m.task;
    if (!T || T === by) return;
    T.onPreempt?.(m, by);
    if (Array.isArray(T.men)) T.men = T.men.filter((x) => x !== m);
    m.task = null;
    m.hauling = false;
    m.pushing = false;
    this.say(`${m.name} called off ${T.kind}${T.what != null ? ` ${T.what}` : ''}${by ? ` to ${by.kind}` : ''}`);
  }

  /** A task made elsewhere for one of her orders (the fire party, src/vehicles/ship/fire.js): { kind, order, priority, men, t, done }. */
  post(kind, extra = {}) {
    const order = this.orders[kind] ?? null;
    return { id: kind, kind, order, priority: order?.priority ?? 50, men: [], t: 0, done: false, ...extra };
  }

  claim(task, men) {
    for (const m of men) {
      if (m.task && m.task !== task) this.preempt(m, task);
      m.task = task;
      m.plan = [];
      m.cur = null;
      m.duty = null;
      m.carry = [];
    }
    task.men.push(...men);
    return men;
  }

  release(task, men = task.men.slice()) {
    for (const m of men) {
      if (m.task !== task) continue;
      m.task = null;
      m.carry = [];
      // aloft: down first, then back to his duties
      m.plan = m.aloft ? [{ k: 'down' }] : [];
      m.cur = null;
      m.dutyT = 0;
    }
    task.men = task.men.filter((m) => !men.includes(m));
  }

  // ---------------------------------------------------------------- the step

  step(dt) {
    if (!(dt > 0)) return this;
    const t0 = now();
    this.t += dt;
    if (this.standing.length && (this._standT = (this._standT ?? 0) - dt) <= 0) {
      this._standT = 1;
      this.standingOrders();
    }
    for (const T of this.tasks) if (!T.done) T.tick(dt);
    this.tasks = this.tasks.filter((T) => !T.done);
    for (const m of this.men) {
      if (!m.task && !m.hurt) this.idleDuty(m, dt);
      runMan(this, m, dt);
    }
    const c = now() - t0;
    this.cost.step = c;
    this.cost.avg += (c - this.cost.avg) * 0.05;
    this.cost.max = Math.max(this.cost.max * 0.999, c);
    return this;
  }

  /** A man with no task: about his duties (coiling down, swabbing, at the rail, yarning), changing now and then. */
  idleDuty(m, dt) {
    m.dutyT -= dt;
    if (m.cur || m.plan.length || m.aloft) return;
    const R = this.rand;
    let spot = m.firstSpot;
    m.firstSpot = null;
    // (a man with a station aboard stands by at it: a gun's crew at their gun, the braces' men at the pins; PLAN3 GO)
    const S = m.station ? stationAt(this.ship, m.station) : null;
    if (S && !S.aloft) {
      spot = this.stationSpot(S);
      m.dutyT = 1e9;
    } else if (!spot) {
      // (a free spot: nobody else at it)
      const taken = new Set(this.men.filter((q) => q !== m && q.duty).map((q) => q.duty));
      for (let k = 0; k < 8 && !spot; k++) {
        const s = this.idle[Math.floor(R() * this.idle.length)];
        if (!taken.has(s)) spot = s;
      }
      spot ??= this.idle[m.k % this.idle.length];
      m.dutyT = 30 + R() * 70;
    }
    m.duty = spot;
    const clip = { coil: CLIP.coil, swab: CLIP.swab, rail: CLIP.rail, yarn: CLIP.stand, station: CLIP.stand }[spot.kind];
    m.plan = [
      { k: 'go', to: spot.at },
      { k: 'act', clip, loop: true, idle: true, face: spot.facing, until: () => m.dutyT <= 0 || !!m.task, pose: IDLE_POSE[spot.kind](spot, this) },
    ];
    m.cur = null;
  }

  /**
   * The standing orders (a group's with a `when`: ai/orders.js whenHolds): each given when its
   * condition holds and none of its kind is at work ('start': once).
   */
  standingOrders() {
    const ship = this.ship;
    const ctx = (this._when ??= {
      start: () => true,
      underWay: () => (ship.state.speed ?? 0) > 0.5 && !this.anchorDown(),
      atAnchor: () => !!this.anchorDown(),
      fire: () => !!this.owner?.fires?.length,
      leaks: () => !!ship.damage?.leaks?.length,
      quarters: () => !!this.quarters && !this.quarters.done,
    });
    for (const o of this.standing) {
      if (POSTED.has(o.id) || (o.when === 'start' && o.given)) continue;
      if (!whenHolds(o, ctx)) continue;
      const kind = o.order ?? o.id;
      if (this.tasks.some((T) => !T.done && (T.kind === kind || T.standing === o))) continue;
      o.given = true;
      const T = this.order(kind, o.arg ?? null, { ...(o.o ?? {}) });
      if (T && !T.done) T.standing = o;
    }
  }

  /** A station as an idle spot (made once a station). */
  stationSpot(S) {
    const C = (this._spots ??= new Map());
    if (!C.has(S.id)) C.set(S.id, { kind: 'station', at: S.at.slice(), facing: S.facing.slice(), station: S.id });
    return C.get(S.id);
  }

  /** Where a man of hers is in the world now (his place in her frame through hers: she heels, he heels with her). */
  worldOf(m) {
    return memberWorld(m, this.ship);
  }

  /** What the crew is doing, for the screen: tasks, men at work, aloft, hurt. */
  summary() {
    const busy = this.men.filter((m) => m.task).length;
    return {
      men: this.men.length, busy, aloft: this.men.filter((m) => m.aloft).length, hurt: this.men.filter((m) => m.hurt).length,
      tasks: this.tasks.map((T) => `${T.kind}${T.what ? ` ${T.what}` : ''}: ${T.state}`),
      guns: Object.values(this.guns).map((gc) => `${gc.gun} ${gc.state}`),
    };
  }
}

function refused(crew, kind, reason) {
  return { id: kind, kind, done: true, ok: false, reason, men: [] };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// ------------------------------------------------------------------ idle duties

/**
 * Her hand holds (sim/handHolds.js, her frame; WP-REACH): her rail along each side at her rail's height (railY), idle.ship.inboard
 * in from her side's inner face at the quarterdeck's height, cut in pieces of idle.ship.piece m from idle.ship.x0 to x1 (the
 * side's line bends: each piece straight), its out side inboard; her ladders (L.ladders: foot, top, width), held at their
 * sides. What a man of hers finds where he stands (findHold): leaning at her rail; what climbing the shrouds or holding on in
 * a heavy sea could use next (docs/engine/editor/animation-editor.md#hand-holds-and-idle-reach).
 */
export function frigateHolds(L = frigateLayout(), R = IDLE_RULES) {
  const S = R.ship, q = DECK_Y.quarterdeck;
  const out = [];
  const at = (x, s) => [x, railY ? railY(x) : q + 1.0, s * (innerHalf(x, q) - S.inboard)];
  for (const s of [1, -1])
    for (let x = S.x0; x < S.x1 - 1e-6; x += S.piece) {
      const x2 = Math.min(S.x1, x + S.piece);
      out.push({ kind: 'rail', side: s, a: at(x, s), b: at(x2, s), n: [0, 1, 0], out: [0, 0, -s] });
    }
  for (const l of L.ladders ?? []) out.push({ kind: 'ladder', id: l.id, a: l.foot.slice(), b: l.top.slice(), width: l.width });
  return out;
}

function buildIdleSpots(L, R) {
  const spots = [];
  const q = DECK_Y.quarterdeck, u = DECK_Y.upper, g = DECK_Y.gun;
  // at the rail: along the gangways, the forecastle and the quarterdeck, looking out
  for (let x = -9; x <= 9; x += 3) for (const s of [1, -1]) spots.push({ kind: 'rail', at: [x, q, s * (innerHalf(x, q) - 0.45)], facing: [0, 0, s], rail: [x, railY ? railY(x) : q + 1.0, s * (innerHalf(x, q) - 0.12)] });
  for (const x of [13, 17.5, 20, -13, -16, -19]) for (const s of [1, -1]) spots.push({ kind: 'rail', at: [x, q, s * (innerHalf(x, q) - 0.45)], facing: [0, 0, s], rail: [x, railY ? railY(x) : q + 1.0, s * (innerHalf(x, q) - 0.12)] });
  // coiling down the lines at the pin rails
  const pins = L.pins.filter((p, k) => k % 9 === 0 && p.at[1] > q);
  for (const p of pins.slice(0, 14)) {
    const s = Math.sign(p.at[2]) || 1;
    const at = [p.at[0], q, p.at[2] - s * 0.65];
    if (deckOf(at) === 'aloft') continue;
    spots.push({ kind: 'coil', at, facing: [0, 0, s], pin: p.at });
  }
  // swabbing: the waist, the quarterdeck, the gun deck
  for (const [x, y, z] of [[-3, u, 1.4], [2.5, u, -1.4], [7, u, 1.6], [-16, q, 0.6], [17.5, q, -0.8], [-10, g, 0.2], [9, g, -0.2], [-15, g, 0.4]]) spots.push({ kind: 'swab', at: [x, y, z], facing: [1, 0, 0], run: 3.5 });
  // yarning in the waist and on the gun deck
  for (const [x, y, z, fx, fz] of [[2.2, u, 1.4, -1, 0], [2.2, u, -1.4, -1, 0], [0.2, u, 1.6, 1, 0], [-3, g, 1.4, 0, -1], [-3, g, -1.4, 0, 1], [12, g, 0.8, 0, -1], [12, g, -0.8, 0, 1], [-4.5, q, 4.1, 1, 0], [5, q, -4.6, -1, 0]]) spots.push({ kind: 'yarn', at: [x, y, z], facing: [fx, 0, fz] });
  // (shuffled, so the first men aboard spread out)
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  return spots;
}

export const IDLE_POSE = {
  // (leaning at her rail, looking out: her rail found where he stands (frigateHolds, findHold), his hands on it through the
  // contact hook (pose.touch: operator/handReach.js, within his arms' ranges, held while his body sways with his breath;
  // WP-REACH); her rail not found (a crew with no ship's layout): his hands put on the spot's rail by the IK pose as before)
  rail: (spot, crew = null) => {
    const S = IDLE_RULES.ship;
    const f = spot.facing;
    const yaw = Math.atan2(f[0], f[2]);
    if (crew && spot.hold === undefined) spot.hold = findHold((crew.holds ??= frigateHolds(crew.L)), { p: spot.at, yaw }, ['rail'])?.H ?? null;
    return (m, u) => {
      const b = Math.sin(u * Math.PI * 2) * S.sway;
      const touch = spot.hold ? idleGrip(spot.hold, 'railLean', m.p, yaw, m.look?.height ?? 1) : null;
      if (touch) return { kind: 'work', lean: S.lean + b, touch, standIn: { lean: 0.3 }, look: madd(m.p, f, 30) };
      const rail = spot.rail;
      return { kind: 'work', lean: S.lean + b, hands: { L: [rail[0] + 0.22, rail[1] + 0.02, rail[2]], R: [rail[0] - 0.2, rail[1] + 0.02, rail[2]] }, standIn: { lean: 0.3 }, look: madd(m.p, f, 30) };
    };
  },
  coil: (spot) => (m, u) => {
    const f = spot.facing;
    const a = u * Math.PI * 2;
    const c = local(m.p, f, 0, 0.55, 0.45);
    return {
      kind: 'work',
      hips: local(m.p, f, 0, 0.62, -0.18),
      torso: norm([f[0] * 0.75, 0.66, f[2] * 0.75]),
      hands: { R: [c[0] + Math.cos(a) * 0.18 * f[2], c[1] + Math.sin(a) * 0.14, c[2] - Math.cos(a) * 0.18 * f[0]], L: local(m.p, f, 0.18, 0.5, 0.42) },
      feet: { L: local(m.p, f, 0.16, 0.1, 0.12), R: local(m.p, f, -0.16, 0.1, -0.05) },
      props: [{ kind: 'coil', at: local(m.p, f, 0, 0.02, 0.5) }],
      standIn: { lean: 0.6 },
    };
  },
  swab: (spot) => (m, u, t) => {
    // back and forth along his stretch of deck, the swab swung side to side before him
    const f = spot.facing;
    const run = spot.run;
    const ph = (t / 14) % 1;
    const x = (ph < 0.5 ? ph * 2 : 2 - ph * 2) * run;
    const p = madd(spot.at, f, x);
    m.p = p;
    const sw = Math.sin(u * Math.PI * 2);
    const head = local(p, f, sw * 0.55, 0.02, 0.95);
    const hR = local(p, f, -0.05, 1.0, 0.3), hL = local(p, f, 0.02, 0.8, 0.45);
    return { kind: 'work', lean: 0.3, hands: { R: hR, L: hL }, props: [{ kind: 'swab', a: hR, b: head }], standIn: { lean: 0.3, speed: 0.25 } };
  },
  yarn: (spot) => (m, u) => ({ kind: 'stand', clip: 'idle', look: madd(m.p, spot.facing, 2) }),
  // (at his station, standing by: looking the way it faces)
  station: (spot) => (m, u) => ({ kind: 'stand', clip: 'idle', look: madd(m.p, spot.facing, 3) }),
};

// ------------------------------------------------------------------ a man's plan

function startStep(crew, m, st) {
  st.t = 0;
  if (st.k === 'go') {
    st.segs = crew.nav.route(m.p, st.to);
    st.i = 0;
    st.s = 0;
  } else if (st.k === 'path') {
    st.i = 0;
    st.s = 0;
    if (st.build && !st.segs) {
      // (on from where he is aloft: the way so far kept, so he can come down it again)
      const prev = m.aloft ? m.aloft.segs.slice(0, m.aloft.i + 1) : [];
      st.segs = prev.concat(st.build(m));
      st.i = prev.length;
    }
  } else if (st.k === 'down') {
    // back down the way he went up, reversed, then to the deck by the shrouds
    const A = m.aloft;
    st.k = 'path';
    st.segs = A ? A.segs.slice(0, A.i + 1).reverse().map((sg, k) => reverseSeg(sg, k === 0 ? A.s : null)) : [];
    st.i = 0;
    st.s = A && st.segs.length ? Math.max(0, segLen(crew, st.segs[0]) - A.s) : 0;
    st.down = true;
  } else if (st.k === 'act') {
    st.u = 0;
    if (st.at) m.p = st.at.slice();
    if (st.face) m.yaw = yawOf(st.face);
  }
}

/** A climbing segment the other way (the part of it he had climbed when he turned back: s m of it). */
function reverseSeg(sg, s = null) {
  const r = { ...sg, a: sg.b, b: sg.a, rev: true };
  if (sg.kind === 'ratline') {
    r.y0 = sg.y1;
    r.y1 = sg.y0;
  }
  if (s != null) r.cut = s;
  return r;
}

function runMan(crew, m, dt) {
  if (m.hurt) {
    m.hurt.t += dt;
    m.pose = { kind: 'down', clip: 'woundedDown', u: Math.min(1, m.hurt.t / 2), standIn: { down: true } };
    // (badly hurt or killed, src/vehicles/ship/damage.js: he stays down)
    if (m.hurt.lasting) return;
    if (m.hurt.t < CREW.hurtFor) return;
    m.hurt = null;
  }
  for (let guard = 0; guard < 6; guard++) {
    if (!m.cur) {
      m.cur = m.plan.shift() ?? null;
      if (!m.cur) break;
      startStep(crew, m, m.cur);
    }
    const done = tickStep(crew, m, m.cur, dt);
    if (!done) return;
    m.cur = null;
    dt = 0;
  }
  if (!m.cur) m.pose = m.aloft ? aloftIdlePose(crew, m) : standPose(m.carry.length ? 'idle' : 'idle');
  if (m.carry.length) m.pose.props = [...(m.pose.props ?? []), ...m.carry];
}

function tickStep(crew, m, st, dt) {
  switch (st.k) {
    case 'do':
      st.fn(m);
      return true;
    case 'go':
    case 'path':
      return moveAlong(crew, m, st, dt);
    case 'act': {
      st.t += dt;
      const C = CREW_CLIPS[st.clip];
      const L = (C?.length ?? 1) / (st.speed ?? 1);
      const dur = st.dur ?? L;
      const u0 = st.u;
      let u, done;
      if (st.loop) {
        u = (st.t / L) % 1;
        done = st.until ? !!st.until(m, st) : st.t >= dur;
      } else {
        u = Math.min(1, st.t / dur);
        done = st.t >= dur && (!st.until || st.until(m, st));
      }
      st.u = u;
      // its acts (the clip's events) as the phase passes them
      if (st.on) {
        const passed = st.loop ? (u >= u0 ? actsBetween(st.clip, u0, u) : [...actsBetween(st.clip, u0, 1), ...actsBetween(st.clip, -1, u)]) : actsBetween(st.clip, u0, u);
        for (const a of passed) st.on[a.act]?.(m, st);
      }
      const P = st.pose ? st.pose(m, u, st.t, st) : {};
      m.pose = { kind: 'work', clip: st.clip, u, ...P };
      if (P.yaw != null) m.yaw = P.yaw;
      else if (st.face) m.yaw = yawOf(st.face);
      m.pose.yaw = m.yaw;
      return done;
    }
    case 'wait': {
      st.t += dt;
      const P = st.pose ? st.pose(m, (st.t / 3) % 1, st.t, st) : standPose(CLIP.stand, (st.t / 3) % 1);
      m.pose = { kind: 'stand', clip: CLIP.stand, u: (st.t / 3) % 1, ...P };
      if (P.yaw != null) m.yaw = P.yaw;
      else if (st.face) m.yaw = yawOf(st.face);
      m.pose.yaw = m.yaw;
      return !!st.until(m, st);
    }
    default:
      return true;
  }
}

/** Where a segment's point is now (a yard's point: where the yard is braced and hoisted). */
function segPoint(crew, q) {
  if (!q.yard) return q.p;
  return onYard(crew.ship.yards[q.yard], q.p);
}

function segLen(crew, sg) {
  if (sg.len != null && !sg.a.yard && !sg.b?.yard) return sg.len;
  const a = sg.a.p ? segPoint(crew, sg.a) : sg.a;
  const b = sg.b.p ? segPoint(crew, sg.b) : sg.b;
  return dist(a, b);
}

function moveAlong(crew, m, st, dt) {
  const segs = st.segs;
  if (!segs || st.i >= segs.length) return true;
  const climbing = st.k === 'path';
  let left = dt;
  let sg = segs[st.i];
  for (let guard = 0; guard < 8; guard++) {
    sg = segs[st.i];
    const L = segLen(crew, sg);
    const sp = climbing ? CREW.climb[sg.kind] ?? 0.6 : sg.kind === 'ladder' ? CREW.ladder : st.run ? CREW.run : CREW.walk;
    const need = (L - st.s) / sp;
    if (need > left || st.i === segs.length - 1) {
      st.s = Math.min(L, st.s + left * sp);
      left = 0;
      if (st.s >= L - 1e-6 && st.i === segs.length - 1) {
        placeOnSeg(crew, m, st, sg, L, L);
        st.i++;
        return finishMove(crew, m, st);
      }
      break;
    }
    left -= need;
    st.i++;
    st.s = 0;
    if (st.i >= segs.length) {
      placeOnSeg(crew, m, st, sg, L, L);
      return finishMove(crew, m, st);
    }
  }
  sg = segs[st.i];
  placeOnSeg(crew, m, st, sg, segLen(crew, sg), st.s);
  return false;
}

function finishMove(crew, m, st) {
  if (st.k === 'path') {
    if (st.down) {
      m.aloft = null;
      return true;
    }
    // aloft: where he is on his way, so he can come down again
    m.aloft = { segs: st.segs, i: st.segs.length - 1, s: segLen(crew, st.segs[st.segs.length - 1]) };
  }
  if (st.face) m.yaw = yawOf(st.face);
  return true;
}

/** Him on a segment, s m along it (of L): his place and his pose (walking, on a ladder, climbing). */
function placeOnSeg(crew, m, st, sg, L, s) {
  const t = L > 1e-6 ? clamp(s / L, 0, 1) : 1;
  if (st.k === 'go') {
    const p = lerp(sg.a, sg.b, t);
    const d = sub(sg.b, sg.a);
    m.p = p;
    if (Math.hypot(d[0], d[2]) > 1e-4) m.yaw = Math.atan2(d[0], d[2]);
    const speed = sg.kind === 'ladder' ? CREW.ladder : st.run ? CREW.run : CREW.walk;
    m.pose = { kind: 'walk', clip: sg.kind === 'ladder' ? (d[1] > 0 ? 'stairsUp' : 'stairsDown') : st.run ? 'run' : 'walk', speed, yaw: m.yaw, standIn: { speed } };
    // (on a ladder: his hands on its hand ropes (a companion ladder) or its rungs (a steep one), her frame: the drawing
    // reaches them, render/frigateCrew.js, operator/handReach.js; AAA-23 stage 3)
    if (sg.kind === 'ladder') {
      const up = sg.b[1] >= sg.a[1];
      m.pose.touch = ladderGrip({ foot: up ? sg.a : sg.b, top: up ? sg.b : sg.a }, p, [Math.sin(m.yaw), Math.cos(m.yaw)]);
    }
    return;
  }
  // aloft
  m.aloft = { segs: st.segs, i: st.i, s };
  m.pose = climbPose(crew, m, sg, t, s);
}

/** Climbing (ratlines, futtocks, shrouds), clambering, sidling along a footrope. */
function climbPose(crew, m, sg, t, s) {
  const ship = crew.ship;
  if (sg.kind === 'step' || sg.kind === 'yard') {
    const a = segPoint(crew, sg.a), b = segPoint(crew, sg.b);
    const Y = ship.yards[sg.b.yard ?? sg.a.yard];
    const p = lerp(a, b, t);
    return yardPose(crew, m, Y, p, sg.kind === 'yard' ? s : 0, null);
  }
  const L = crew.L;
  let p, up, across, out;
  const side = Math.sign((sg.a.p ?? sg.a)[2] + (sg.b.p ?? sg.b)[2]) || 1;
  if (sg.kind === 'ratline') {
    const R = L.ratlines.find((r) => r.id === sg.quad);
    const y = sg.y0 + (sg.y1 - sg.y0) * t;
    p = ratlineAt(L, R, sg.lane, y);
    up = norm(sub(ratlineAt(L, R, sg.lane, y + 1), p));
    across = norm(sub(R.corners[1], R.corners[0]));
    out = norm(cross(across, up));
    if (out[2] * side < 0) out = mul(out, -1);
    return ratlinePose(m, L, R, sg.lane, p, up, out);
  } else {
    const a = sg.a.p, b = sg.b.p;
    p = lerp(a, b, t);
    up = norm(sub(sg.rev ? a : b, sg.rev ? b : a));
    if (up[1] < 0) up = mul(up, -1);
    across = [1, 0, 0];
    out = norm(cross(across, up));
    if (sg.kind === 'futtock') {
      if (out[1] > 0) out = mul(out, -1);
    } else if (out[2] * side < 0) out = mul(out, -1);
    if (Math.abs(up[1]) < 0.45) {
      // (across the top, onto the crosstrees: clambering, near enough a walk)
      const d = flat(sub(sg.b.p, sg.a.p));
      m.p = p;
      m.yaw = yawOf(d);
      return { kind: 'walk', clip: 'walk', speed: 0.6, yaw: m.yaw, standIn: { speed: 0.6 } };
    }
  }
  // his climb so far along the way up (the rungs as he passes them)
  const yNow = p[1];
  const sp = 0.38;
  const along = (d) => madd(p, up, d - 0);
  const limb = (off, base) => rungLimb(yNow, sp, off) - yNow + base;
  // (his left: he faces in, against `out`; FEAT-241: was the line's own across, his right on one side)
  const left = norm(cross(out, up));
  const hands = { L: madd(madd(along(limb(0.5, 1.5)), left, 0.24), out, 0.04), R: madd(madd(along(limb(0, 1.5)), left, -0.24), out, 0.04) };
  const feet = { L: madd(madd(along(limb(0, 0)), left, 0.13), out, 0.06), R: madd(madd(along(limb(0.5, 0)), left, -0.13), out, 0.06) };
  const hips = madd(madd(p, up, 0.88), out, 0.3);
  m.p = madd(p, out, 0.3);
  m.p[1] = p[1];
  m.yaw = yawOf(flat(mul(out, -1)));
  const torso = norm(madd(up, out, 0.12));
  return { kind: 'climb', clip: CLIP.climb, u: (yNow / (2 * sp)) % 1, yaw: m.yaw, hips, torso, hands, feet, out, standIn: { climb: true } };
}

/**
 * On a footrope at p (ship frame), the yard Y over it: standing on the rope, his belly over the
 * yard, his hands on it (work: (m, u) → the hands' places along and over the yard, or null).
 */
function yardPose(crew, m, Y, p, s, work) {
  const b = Y.brace;
  const fwd = [Math.cos(b), 0, -Math.sin(b)];
  const along = [Math.sin(b), 0, Math.cos(b)];
  const yardY = Y.y;
  m.p = p.slice();
  m.yaw = yawOf(fwd);
  const sp = 0.25;
  const fL = rungLimb(s, sp, 0) - s, fR = rungLimb(s, sp, 0.5) - s;
  const feet = { L: madd(madd(p, along, 0.2 + fL), UP, 0.1), R: madd(madd(p, along, -0.2 + fR), UP, 0.1) };
  // (the yard's top before him: his hands on it)
  const yardAt = (d) => {
    const q = madd(p, along, d);
    return [q[0] + fwd[0] * 0.5, yardY + 0.12, q[2] + fwd[2] * 0.5];
  };
  const hands = work ?? { L: yardAt(0.32), R: yardAt(-0.32) };
  return {
    kind: 'aloft', clip: CLIP.layOut, u: (s / 1.2) % 1, yaw: m.yaw,
    hips: [p[0] - fwd[0] * 0.08, p[1] + 0.92, p[2] - fwd[2] * 0.08],
    torso: norm([fwd[0] * 0.75, 0.66, fwd[2] * 0.75]),
    hands, feet, standIn: { lean: 0.8 },
  };
}

/** Aloft with nothing to do: where his way up left him (on the yard, in the top). */
function aloftIdlePose(crew, m) {
  const A = m.aloft;
  const sg = A.segs[A.i];
  if (sg.kind === 'yard' || sg.kind === 'step') {
    const Y = crew.ship.yards[sg.b.yard];
    // (a step onto the crosstrees, no yard there: standing on them)
    if (!Y) return standPose('idle');
    return yardPose(crew, m, Y, segPoint(crew, sg.b), 0, null);
  }
  if (sg.kind === 'onto') return standPose('idle');
  const L = segLen(crew, sg);
  return climbPose(crew, m, sg, 1, L);
}

// ------------------------------------------------------------------ hauling a line

/**
 * Hauling: facing the lead (where the line comes down to the deck from aloft), the line through
 * his hands at his chest, hand over hand, leaning back.
 */
function haulPose(lead, face, extra = {}) {
  return (m, u) => {
    const f = face ?? flat(sub(lead, m.p));
    const chest = local(m.p, f, 0, 1.1, 0.42);
    const dir = norm(sub(lead, chest));
    const hand = (ph) => {
      const g = ph < 0.5 ? smooth(ph * 2) : 1 - smooth((ph - 0.5) * 2);
      return madd(chest, dir, -0.08 + g * 0.5);
    };
    const leanB = 0.34 + 0.07 * Math.sin(u * Math.PI * 2);
    return {
      kind: 'work', yaw: yawOf(f),
      hips: local(m.p, f, 0, 0.86, -0.16),
      torso: norm([-f[0] * Math.sin(leanB), Math.cos(leanB), -f[2] * Math.sin(leanB)]),
      hands: { R: hand(u), L: hand((u + 0.5) % 1) },
      feet: { L: local(m.p, f, 0.15, 0.1, 0.3), R: local(m.p, f, -0.15, 0.1, -0.25) },
      line: { from: lead, through: chest, dir },
      standIn: { lean: -0.3 },
      ...extra,
    };
  };
}

/** Belaying: the line's turns round the pin, figure eights. */
function belayPose(pin) {
  return (m, u) => {
    const f = flat(sub(pin, m.p));
    const a = u * Math.PI * 4;
    const l = leftOf(f);
    const R = [pin[0] + l[0] * Math.sin(a) * 0.12, pin[1] + 0.05 + Math.sin(a * 2) * 0.08, pin[2] + l[2] * Math.sin(a) * 0.12];
    return { kind: 'work', yaw: yawOf(f), lean: 0.25, hands: { R, L: local(m.p, f, 0.2, 0.95, 0.35) }, standIn: { lean: 0.2 } };
  };
}

// ------------------------------------------------------------------ tasks

const TASK_ID = idCounter('crewTask');

class Task {
  constructor(crew, kind, what = null) {
    this.crew = crew;
    this.ship = crew.ship;
    this.id = ++TASK_ID.n;
    this.kind = kind;
    this.what = what;
    this.men = [];
    this.state = 'start';
    this.t = 0;
    this.st = 0; // s in this state
    this.done = false;
    this.ok = true;
    this.history = [];
    // (its order's data: whom it takes, what it drives, its priority: CREW_ORDERS, a group's over them)
    this.order = crew.orders?.[kind] ?? null;
    this.priority = this.order?.priority ?? 50;
  }
  go(state) {
    if (this.state === state) return;
    this.history.push({ state, t: this.crew.t });
    this.state = state;
    this.st = 0;
  }
  tick(dt) {
    this.t += dt;
    this.st += dt;
    this.update(dt);
  }
  finish(ok = true, reason = null) {
    this.done = true;
    this.ok = ok;
    if (reason) this.reason = reason;
    this.crew.release(this);
    this.onDone?.();
  }
  /** Every man of a list where his plan has brought him (no step left). */
  allThere(list = this.men) {
    return list.length > 0 && list.every((m) => !m.cur && !m.plan.length);
  }
}

// ---------------------------------------------------------------- the sails

/**
 * A sail set or furled. Square: the topmen up the ratlines and out along the yard's footrope (to
 * set: casting off the gaskets, then in off the yard; the deck gang then hauls the sheets home
 * and the halyard up, the set rising only while they haul; belayed). To furl: the gang hauls the
 * clewlines and buntlines (the yard lowered on its halyard), the topmen waiting in the top; once
 * it is up they lay out, gather it on the yard and pass the gaskets. Fore-and-aft (jibs,
 * staysails, the spanker): no topmen: the halyard hauled up, or the downhaul and brails.
 */
class SailTask extends Task {
  constructor(crew, sailId, mode, o = {}) {
    super(crew, mode === 'set' ? 'setSail' : 'furl', sailId);
    this.mode = mode;
    this.sailId = sailId;
    const s = this.ship.sails[sailId];
    if (!s) {
      this.finish(false, `no such sail: ${sailId}`);
      return;
    }
    this.s = s;
    this.square = s.kind === 'square';
    this.hauling = false;
    this.haulT = 0;
    this.rates = [];
    this.o = o;
    const done = mode === 'set' ? s.set >= 0.999 && s.hoist >= 0.999 : s.set <= 0.001 && (!s.hoists || s.hoist <= 0.001);
    if (done && !o.again) this.finish(true);
  }

  stations() {
    const L = this.crew.L;
    const st = L.crewStations.sails.filter((q) => q.sail === this.sailId);
    const deck = [];
    const pickLines = (pred, per) => st.filter(pred).forEach((q) => deck.push({ q, n: Math.min(per(q), q.at.length) }));
    if (this.mode === 'set') {
      if (this.s.hoists) pickLines((q) => q.task === 'hoist', () => 4);
      pickLines((q) => q.kind === 'sheet', () => (this.square ? 2 : 1));
      if (!this.square) deck.splice(this.s.hoists ? 2 : 1); // a fore-and-aft sail: the halyard and one sheet
    } else {
      pickLines((q) => q.kind === 'clewline', () => 2);
      pickLines((q) => q.kind === 'buntline' && /\.0$/.test(q.line), () => 1);
      pickLines((q) => q.kind === 'downhaul' || q.kind === 'brail', () => 2);
      if (!deck.length || (this.s.hoists && this.square)) pickLines((q) => q.task === 'hoist', () => 1);
    }
    let left = 9;
    for (const d of deck) {
      d.n = Math.min(d.n, left);
      left -= d.n;
    }
    return deck.filter((d) => d.n > 0);
  }

  update() {
    const crew = this.crew;
    const ship = this.ship;
    const s = this.s;
    if (this.state === 'start') {
      // the men: the gang on deck at the lines, the topmen (a square sail) at the ratlines
      const deck = this.stations();
      const need = deck.reduce((a, d) => a + d.n, 0);
      const Y = this.square ? ship.yards[s.yard] : null;
      const spots = [];
      if (Y) {
        const half = Y.def.length / 2 - 0.7;
        const k = clamp(Math.round(Y.def.length / 3.6), 2, 6);
        const per = Math.ceil(k / 2);
        for (let i = 0; i < per; i++) for (const sd of [1, -1]) spots.push(sd * (1.1 + ((half - 1.1) * (i + 0.5)) / per));
      }
      // (a crew with topmen, a group's: they go aloft, the seamen tail on the lines; else the nearest hands, as they come)
      let avail, topmen = null;
      if (Y && spots.length && crew.men.some((m) => m.role === 'topman')) {
        const mast = crew.L.masts.find((q) => q.id === Y.def.mast);
        topmen = crew.pick(this, { n: spots.length, near: [mast.x, 6, 4], role: ['topman', 'seaman'] });
        avail = topmen.concat(crew.pick(this, { n: need, near: this.leadPoint(deck), role: ['seaman', 'gunner', 'topman'], filter: (m) => !topmen.includes(m) }));
      } else avail = crew.pick(this, { n: need + spots.length, near: this.leadPoint(deck), role: 'any' });
      if (avail.length < Math.min(need + spots.length, 3 + spots.length)) {
        if (this.st > 120) this.finish(false, 'not enough hands');
        return; // (wait for hands)
      }
      this.claim(avail, deck, spots, Y, topmen);
      this.go(this.mode === 'set' && this.square ? 'aloft' : this.mode === 'set' ? 'haul' : 'haulUp');
      return;
    }
    const want = this.mode === 'set' ? 1 : 0;
    if (this.state === 'aloft') {
      // set: the topmen out on the yard cast off the gaskets; then they lay in, the gang hauls
      this.freeze();
      // (and in off the yard before it is hoisted under them)
      const onYard = (m) => m.aloft && ['yard', 'step'].includes(m.aloft.segs[m.aloft.i]?.kind);
      if (this.topmen.every((m) => m.loosed && !onYard(m))) this.go('haul');
      return;
    }
    if (this.state === 'haul' || this.state === 'haulUp') {
      // the gang at its lines: the set (and the yard on its halyard) moving at the rate they haul
      // (a place left by a man called away, the fire party's: filled again from the free hands)
      if (this.vacant?.length) this.refill();
      const at = this.gang.filter((m) => m.hauling);
      const k = this.gang.length ? at.length / this.gang.length : 0;
      this.hauling = at.length > 0;
      if (this.hauling) {
        // (as quick as her topmen and gangs are: ship.sailK, ai/crewSkills.js shipPosts; 1 unrated)
        // (what the gang drives: its order's drives, the share of it hauling: ai/orders.js driveRate)
        const q = driveRate(this.order?.drives ?? { by: 'share', rate: 1 }, at.length, this.gang.length) * (ship.sailK ?? 1);
        ship.setFraction(this.sailId, want, CREW.setRate * q);
        if (s.hoists) ship.hoist(this.sailId, want, CREW.hoistRate * q);
      } else this.freeze();
      const there = this.mode === 'set' ? s.set >= 0.999 && (!s.hoists || s.hoist >= 0.999) : s.set <= 0.001 && (!s.hoists || s.hoist <= 0.001);
      if (there) {
        // (home: the last of it taken up)
        ship.setFraction(this.sailId, want, CREW.setRate);
        if (s.hoists) ship.hoist(this.sailId, want, CREW.hoistRate);
        this.hauling = false;
        for (const m of this.gang) m.hauled = true;
        this.go(this.mode === 'furl' && this.square ? 'furlAloft' : 'belay');
      }
      return;
    }
    if (this.state === 'furlAloft') {
      // the topmen out on the yard: the sail gathered up and the gaskets passed
      if (!this.topmen.length || this.topmen.every((m) => m.furled)) this.go('belay');
      return;
    }
    if (this.state === 'belay') {
      if (this.gang.every((m) => m.belayed) && this.topmen.every((m) => m.loosed || m.furled || this.mode === 'set')) this.finish(true);
    }
  }

  leadPoint(deck) {
    return deck[0]?.q.at[0] ?? [0, DECK_Y.upper, 0];
  }

  /** Belayed short of home (countermanded, cancelled): the lines let go of, the sail stays where it is. */
  finish(ok = true, reason = null) {
    if (!ok && this.s) this.freeze();
    super.finish(ok, reason);
  }

  /** Nothing hauled: the sail and its yard stay where they are. */
  freeze() {
    const s = this.s;
    this.ship.setFraction(this.sailId, s.set, 0);
    if (s.hoists) this.ship.hoist(this.sailId, s.hoist, 0);
  }

  claim(avail, deck, spots, Y, topmen = null) {
    const crew = this.crew;
    const L = crew.L;
    this.topmen = [];
    this.gang = [];
    let pool = avail.slice();
    // the topmen: the nearest to the mast's shrouds (a group's topmen, picked for it)
    if (Y && spots.length) {
      const mast = L.masts.find((q) => q.id === Y.def.mast);
      const men = topmen ? topmen.slice(0, spots.length) : pool.sort((a, b) => dist(a.p, [mast.x, 6, 4]) - dist(b.p, [mast.x, 6, 4])).splice(0, spots.length);
      if (topmen) pool = pool.filter((m) => !men.includes(m));
      crew.claim(this, men);
      men.forEach((m, k) => {
        const z = spots[k];
        const side = z > 0 ? 'port' : 'starboard';
        const lane = 0.25 + ((k >> 1) % 3) * 0.25;
        m.yardZ = z;
        m.loosed = false;
        m.furled = false;
        this.topmen.push(m);
        const R = aloftRoute(L, this.ship.yards, Y.def.mast, side, this.mode === 'set' ? { yard: Y.id, z } : { top: true }, lane);
        m.plan = [{ k: 'go', to: R.deckFoot, run: true }, { k: 'path', segs: R.segs }];
        if (this.mode === 'set') {
          m.plan.push({
            k: 'act', clip: CLIP.gasket, dur: 5 + crew.rand() * 2,
            pose: gasketPose(crew, Y, 'loose'),
            on: { gasketsOff: (mm) => (mm.loosed = true) },
          });
          // (in off the yard and down while the gang hauls)
          m.plan.push({ k: 'down' }, { k: 'do', fn: (mm) => crew.release(this, [mm]) });
        } else {
          // (in the top until the sail is hauled up, then out on the yard)
          m.plan.push({ k: 'wait', until: () => this.state === 'furlAloft' });
          m.plan.push({ k: 'path', segsFn: true, build: (mm) => aloftRoute(L, this.ship.yards, Y.def.mast, side, { yard: Y.id, z }, lane, 'top').segs });
          m.plan.push({
            k: 'act', clip: CLIP.furlSail, dur: 7 + crew.rand() * 2,
            pose: gasketPose(crew, Y, 'furl'),
            on: { gasketsPassed: (mm) => (mm.furled = true) },
          });
          m.plan.push({ k: 'down' }, { k: 'do', fn: (mm) => crew.release(this, [mm]) });
        }
      });
    }
    // the gang at the lines
    for (const d of deck) {
      const men = pool.splice(0, d.n);
      crew.claim(this, men);
      men.forEach((m, k) => this.gangPlan(m, d, k));
    }
  }

  /** A hand on line d at its k-th place: to it, waiting for the word, hauling while the sail comes; the first of the line belays it. */
  gangPlan(m, d, k) {
    const crew = this.crew;
    const L = crew.L;
    const lineById = (this.lines ??= Object.fromEntries(L.rigging.map((r) => [r.id, r])));
    const R = lineById[d.q.line];
    const pin = L.pins.find((p) => p.id === d.q.pin)?.at ?? d.q.at[0];
    // (the line comes down to the deck at the pin's lead block: from aloft, or along the deck)
    const lead = R?.via?.length ? R.via[R.via.length - 1] : pin;
    const leadDeck = [pin[0], pin[1] + 0.2, pin[2]];
    const at = d.q.at[Math.min(k, d.q.at.length - 1)];
    m.hauling = false;
    m.hauled = false;
    m.belayed = false;
    m.gangAt = { d, k };
    this.gang.push(m);
    const face = flat(sub(leadDeck, at));
    const stop = () => m.hauled || this.done;
    m.plan = [
      { k: 'go', to: at, run: true },
      { k: 'wait', face, until: () => (this.state === 'haul' || this.state === 'haulUp'), pose: (mm) => ({ yaw: yawOf(face), hands: { R: local(mm.p, face, -0.05, 1.05, 0.4), L: local(mm.p, face, 0.05, 1.08, 0.6) } }) },
      { k: 'do', fn: (mm) => (mm.hauling = true) },
      { k: 'act', clip: CLIP.haul, loop: true, until: stop, pose: haulPose(leadDeck, face, { lead }) },
      { k: 'do', fn: (mm) => (mm.hauling = false) },
    ];
    // the first of each line belays it at its pin
    if (k === 0) m.plan.push({ k: 'go', to: [pin[0] - Math.sign(pin[2] || 1) * 0, pin[1] - 0.85, pin[2] - Math.sign(pin[2] || 1) * 0.55] }, { k: 'act', clip: CLIP.belay, pose: belayPose(pin) });
    m.plan.push({ k: 'do', fn: (mm) => ((mm.belayed = true), crew.release(this, [mm])) });
  }

  /** A man called off (a higher order: the fire party): his line let go of, his place left for another. */
  onPreempt(m) {
    if (this.gang?.includes(m)) {
      this.gang = this.gang.filter((x) => x !== m);
      if (m.gangAt) (this.vacant ??= []).push(m.gangAt);
    }
    if (this.topmen?.includes(m)) this.topmen = this.topmen.filter((x) => x !== m);
    m.hauling = false;
    m.gangAt = null;
  }

  /** The places on the lines left by men called away, filled again from the free hands (nobody taken off other work for it). */
  refill() {
    for (const v of this.vacant.slice()) {
      const at = v.d.q.at[Math.min(v.k, v.d.q.at.length - 1)];
      const [m] = this.crew.pick(this, { n: 1, near: at, role: 'any', preempt: false });
      if (!m) return;
      this.crew.claim(this, [m]);
      this.vacant.splice(this.vacant.indexOf(v), 1);
      this.gangPlan(m, v.d, v.k);
    }
  }
}

/** Out on the yard, working the sail: casting off the gaskets (loose) or gathering it up and passing them (furl). */
function gasketPose(crew, Y, mode) {
  return (m, u) => {
    const b = Y.brace;
    const fwd = [Math.cos(b), 0, -Math.sin(b)];
    const along = [Math.sin(b), 0, Math.cos(b)];
    const p = m.p;
    const top = (d, h = 0.12, f = 0.5) => {
      const q = madd(p, along, d);
      return [q[0] + fwd[0] * f, Y.y + h, q[2] + fwd[2] * f];
    };
    let hands;
    const a = u * Math.PI * 2;
    if (mode === 'loose') {
      // the gaskets' turns cast off round the yard: the hands round it, one then the other
      hands = { L: top(0.3 + 0.05 * Math.sin(a * 3), 0.1 + 0.18 * Math.sin(a * 3), 0.5 + 0.2 * Math.cos(a * 3)), R: top(-0.3, 0.1 + 0.18 * Math.sin(a * 3 + 2), 0.5 + 0.2 * Math.cos(a * 3 + 2)) };
    } else {
      // the sail gathered up the yard's fore side in armfuls, then the gaskets passed round
      const reach = u < 0.6 ? 0.5 * (0.5 + 0.5 * Math.sin(a * 4)) : 0.05;
      hands = { L: top(0.28, 0.05 - reach, 0.65), R: top(-0.28, 0.05 - reach, 0.65) };
      if (u >= 0.6) hands = { L: top(0.3, 0.1 + 0.15 * Math.sin(a * 5), 0.5 + 0.15 * Math.cos(a * 5)), R: top(-0.3, 0.1 + 0.15 * Math.sin(a * 5 + 1.5), 0.5 + 0.15 * Math.cos(a * 5 + 1.5)) };
    }
    const P = yardPose(crew, m, Y, m.p, 0, hands);
    P.clip = mode === 'loose' ? CLIP.gasket : CLIP.furlSail;
    P.torso = norm([fwd[0] * (0.8 + 0.15 * Math.sin(a)), 0.6, fwd[2] * (0.8 + 0.15 * Math.sin(a))]);
    return P;
  };
}

/** All sail set (or furled): one sail after another, as many at once as there are hands for. */
const SET_ORDER = ['foreTopsail', 'mainTopsail', 'mizzenTopsail', 'jib', 'foreTopmastStaysail', 'foreCourse', 'mainCourse', 'spanker', 'foreTopgallant', 'mainTopgallant', 'mainStaysail', 'mainTopmastStaysail', 'mizzenStaysail', 'flyingJib'];
const FURL_ORDER = ['flyingJib', 'mainTopgallant', 'foreTopgallant', 'mizzenStaysail', 'mainTopmastStaysail', 'mainStaysail', 'spanker', 'mainCourse', 'foreCourse', 'jib', 'foreTopmastStaysail', 'mizzenTopsail', 'mainTopsail', 'foreTopsail'];

class SailProgram extends Task {
  constructor(crew, mode, o = {}) {
    super(crew, mode === 'set' ? 'setAll' : 'furlAll');
    this.mode = mode;
    const order = mode === 'set' ? SET_ORDER : FURL_ORDER;
    this.queue = order.filter((id) => crew.ship.sails[id] && (o.only ? o.only.includes(id) : true));
    this.running = [];
    this.max = o.concurrent ?? 3;
    this.state = 'working';
  }
  update() {
    this.running = this.running.filter((T) => !T.done);
    while (this.queue.length && this.running.length < this.max) {
      const id = this.queue.shift();
      const T = new SailTask(this.crew, id, this.mode);
      if (!T.done) {
        this.crew.tasks.push(T);
        this.running.push(T);
      }
    }
    if (!this.queue.length && !this.running.length) this.finish(true);
  }
}

// ---------------------------------------------------------------- the braces

/** The yards braced round (angle, rad: + the port yardarms forward): men on the braces of each mast's yards, one mast after another. */
class BraceTask extends Task {
  constructor(crew, angle, o = {}) {
    super(crew, 'brace', angle?.toFixed?.(2));
    this.angle = angle;
    this.masts = ['main', 'fore', 'mizzen'];
    this.state = 'start';
    this.o = o;
  }
  /** Belayed short (countermanded, cancelled): the yards stay where they are. */
  finish(ok = true, reason = null) {
    if (!ok) for (const Y of this.yards ?? []) this.ship.brace(Y.id, Y.brace, 0);
    super.finish(ok, reason);
  }
  update() {
    const crew = this.crew;
    const ship = this.ship;
    if (this.state === 'start' || this.state === 'next') {
      const mast = this.masts.shift();
      if (!mast) return this.finish(true);
      this.mast = mast;
      this.yards = Object.values(ship.yards).filter((Y) => Y.def.mast === mast);
      if (this.yards.every((Y) => Math.abs(Y.brace - clamp(this.angle, -1.2, 1.2)) < 0.01)) return this.go('next');
      // the braces to haul: the side the yardarms come aft on (+ angle: the starboard arms aft)
      const side = this.angle > (this.yards[0]?.brace ?? 0) ? 'starboard' : 'port';
      const st = crew.L.crewStations.sails.filter((q) => q.kind === 'brace' && this.yards.some((Y) => q.line.startsWith(`${Y.id}.brace.${side}`)));
      const want = Math.min(this.order?.claim?.n ?? 8, st.length * 2);
      const men = crew.pick(this, { n: want, near: st[0]?.at[0] });
      if (men.length < Math.min(this.order?.claim?.min ?? 2, want)) {
        if (this.st > 120) this.finish(false, 'not enough hands');
        return;
      }
      crew.claim(this, men);
      this.gang = men;
      men.forEach((m, k) => {
        const q = st[k % st.length];
        const at = q.at[Math.min(Math.floor(k / st.length), q.at.length - 1)];
        const pin = crew.L.pins.find((p) => p.id === q.pin)?.at ?? at;
        const lead = [pin[0], pin[1] + 0.2, pin[2]];
        const face = flat(sub(lead, at));
        m.hauling = false;
        m.plan = [
          { k: 'go', to: at, run: true },
          { k: 'do', fn: (mm) => (mm.hauling = true) },
          { k: 'act', clip: CLIP.haul, loop: true, until: () => this.state !== 'haul', pose: haulPose(lead, face) },
          { k: 'do', fn: (mm) => ((mm.hauling = false), crew.release(this, [mm])) },
        ];
      });
      this.go('haul');
      return;
    }
    if (this.state === 'haul') {
      // (what the men on the braces drive: the share of them hauling, ai/orders.js driveRate)
      const k = driveRate(this.order?.drives ?? { by: 'share', rate: 1 }, this.gang.filter((m) => m.hauling && m.cur?.k === 'act').length, Math.max(1, this.gang.length));
      for (const Y of this.yards) ship.brace(Y.id, k > 0 ? this.angle : Y.brace, CREW.braceRate * k);
      if (k > 0 && this.yards.every((Y) => Math.abs(Y.brace - Y.braceTarget) < 0.005)) {
        this.go('belay');
      }
      return;
    }
    if (this.state === 'belay') {
      if (!this.men.length) this.go('next');
    }
  }
  /** A man called off: the others haul on. */
  onPreempt(m) {
    if (this.gang) this.gang = this.gang.filter((x) => x !== m);
  }
}

/** Tacking (her bow through the wind) or wearing (her stern): the helm put over, the yards braced round as the wind comes over the other side. */
class TurnTask extends Task {
  constructor(crew, kind, o = {}) {
    super(crew, kind);
    const S = crew.ship.state;
    const twa = S.twaSigned ?? 0;
    const h = crew.ship.body.yaw;
    this.from = Math.sign(twa) || 1;
    this.to = kind === 'tack' ? h + 2 * twa : h - this.from * (2 * Math.PI - 2 * Math.abs(twa));
    crew.ship.steer(this.to);
    this.state = 'turning';
  }
  update() {
    const S = this.ship.state;
    if (this.state === 'turning' && Math.sign(S.awaSigned ?? 0) === -this.from) {
      this.brace = new BraceTask(this.crew, braceFor(S.awaSigned));
      this.crew.tasks.push(this.brace);
      this.go('bracing');
    }
    if (this.state === 'bracing' && this.brace.done) this.finish(true);
    if (this.t > 300) this.finish(false, 'she would not come round');
  }
}

// ---------------------------------------------------------------- the anchor

/** The capstan's centre and a bar's way out at its angle φ (as the drawing turns it: + angle swings x towards −z). */
const barDir = (phi) => [Math.cos(phi), 0, -Math.sin(phi)];
const barTangent = (phi) => [-Math.sin(phi), 0, -Math.cos(phi)];

/**
 * Letting go: a man knocks the capstan's pawls out with a maul, another the stopper off at the
 * cathead: the anchor falls, the cable runs out through the hawse, the capstan spins backwards;
 * everyone stands clear of it. Then the cable is stoppered at its scope.
 */
class LetGoTask extends Task {
  constructor(crew, anchorId, o = {}) {
    super(crew, 'letGo', anchorId);
    this.a = crew.ship.anchors[anchorId];
    this.scope = o.scope ?? null;
    if (!this.a) return this.finish(false, 'no such anchor');
    if (this.a.state !== 'stowed') return this.finish(false, `the anchor is ${this.a.state}`);
  }
  update() {
    const crew = this.crew, ship = this.ship, L = crew.L;
    const C = L.capstan;
    if (this.state === 'start') {
      const A = this.a.def;
      const stopAt = L.crewStations.anchors.find((q) => q.anchor === A.id && q.task === 'stopper');
      const men = crew.pick(this, { n: 2, near: stopAt.at });
      if (men.length < 2) return;
      crew.claim(this, men);
      const [pawlMan, stopMan] = men;
      this.pawlMan = pawlMan;
      this.stopMan = stopMan;
      const pawl = C.pawls[0].at;
      const pd = flat(sub(pawl, C.at));
      const pAt = [pawl[0] + pd[0] * 0.7, C.at[1], pawl[2] + pd[2] * 0.7];
      pawlMan.plan = [
        { k: 'go', to: pAt, run: true },
        // (the maul's strike knocks the pawls out: its act on her machine, crewClips.js CAPSTAN_ACTS)
        { k: 'act', clip: CLIP.maul, dur: 1.6, face: mul(pd, -1), pose: maulPose(pawl), on: actHandlers(shipMachine(ship), [CAPSTAN_ACTS.pawls], { strike: () => (this.pawlsOut = true) }) },
        { k: 'act', clip: CLIP.maul, dur: 1.6, pose: maulPose(C.pawls[1].at) },
        // (well clear of the bars' sweep while it spins)
        { k: 'go', to: [C.at[0] - 4.2, C.at[1], 2.6] },
        { k: 'wait', until: () => this.state === 'stopper' || this.done },
      ];
      const sf = stopAt.facing;
      stopMan.plan = [
        { k: 'go', to: stopAt.at, run: true },
        { k: 'wait', face: sf, until: () => this.pawlsOut },
        { k: 'act', clip: CLIP.maul, dur: 1.6, face: sf, pose: maulPose(A.stopper), on: actHandlers(shipMachine(ship), [], { strike: () => this.letGo() }) },
        { k: 'wait', face: sf, until: () => this.state === 'stopper' || this.done },
        { k: 'act', clip: CLIP.belay, pose: belayPose(A.stopper) },
        { k: 'do', fn: () => this.finish(true) },
      ];
      this.go('pawls');
      return;
    }
    if (this.state === 'running') {
      // (the cable veered to its scope: stoppered)
      const a = this.a;
      if (a.state === 'bottom' && a.payRate === 0 && a.out > 0 && this.st > 3) this.go('stopper');
    }
  }
  /** A hand called off: let go and veering, the anchor is down (done); before, it is belayed. */
  onPreempt() {
    if (this.done) return;
    if (this.state === 'running' || this.state === 'stopper') this.finish(true);
    else this.finish(false, 'the hands called away');
  }
  letGo() {
    const r = this.ship.letGo(this.a.id, this.scope != null ? { scope: this.scope } : {});
    if (!r.ok) return this.finish(false, r.reason);
    this.go('running');
  }
}

/** A maul swung down on a point (the pawl, the stopper's toggle). */
function maulPose(at) {
  return (m, u) => {
    const f = flat(sub(at, m.p));
    const up = u < 0.5 ? smooth(u * 2) : 1 - smooth((u - 0.5) / 0.15);
    const head = lerp([at[0], at[1] + 0.05, at[2]], local(m.p, f, -0.1, 2.1, -0.1), clamp(up, 0, 1));
    const grip = lerp(local(m.p, f, -0.05, 1.0, 0.35), local(m.p, f, -0.05, 1.75, 0.05), clamp(up, 0, 1));
    return { kind: 'work', yaw: yawOf(f), lean: 0.15 + (1 - up) * 0.25, hands: { R: grip, L: madd(grip, norm(sub(head, grip)), -0.25) }, props: [{ kind: 'maul', a: grip, b: head }], standIn: { lean: 0.2 } };
  };
}

/**
 * Weighing: the men ship the bars in the capstan's head and heave it round, walking in a circle,
 * leaning into the bars; how hard they push (CREW.pushF each at no speed, nothing at CREW.pushV)
 * against the torque the cable's tension asks sets how fast it turns: slower as she comes up to
 * her anchor and it breaks out. The pawls click. The anchor up to the cathead: catted and fished.
 */
class WeighTask extends Task {
  constructor(crew, anchorId, o = {}) {
    super(crew, 'weigh', anchorId);
    this.a = crew.ship.anchors[anchorId];
    if (!this.a) return this.finish(false, 'no such anchor');
    if (this.a.state === 'stowed') return this.finish(false, 'the anchor is at the cathead already');
    this.n = clamp(o.men ?? 12, 2, 20);
    this.rate = 0;
    this.pushing = 0;
    this.o = o;
  }
  update() {
    const crew = this.crew, ship = this.ship, L = crew.L;
    const C = L.capstan;
    const cap = ship.capstan;
    if (this.state === 'start') {
      const men = crew.pick(this, { n: this.n, near: C.at });
      if (men.length < Math.min(this.n, this.order?.claim?.min ?? 4)) return;
      crew.claim(this, men);
      this.bars = men.map((m, k) => {
        // the outer place on each bar first, then the inner
        const bar = k % C.bars;
        const r = CREW.barR[k < C.bars ? 0 : 1];
        return { m, bar, r };
      });
      for (const B of this.bars) {
        const m = B.m;
        m.shipped = false;
        m.pushing = false;
        const phi = this.phi(B);
        const at = this.place(B, phi);
        m.plan = [
          { k: 'go', to: at, run: true },
          { k: 'act', clip: CLIP.shipBar, dur: 3, face: barTangent(phi), pose: (mm, u) => this.shipBarPose(B, u), on: actHandlers(shipMachine(ship), [CAPSTAN_ACTS.bar], { barShipped: (mm) => (mm.shipped = true) }) },
          { k: 'wait', face: barTangent(phi), until: () => this.state === 'heave' || this.done, pose: () => this.pushPose(B, 0, true) },
          { k: 'do', fn: (mm) => (mm.pushing = true) },
          { k: 'act', clip: CLIP.push, loop: true, until: () => this.state !== 'heave', pose: (mm, u) => this.pushPose(B, u) },
          { k: 'do', fn: (mm) => (mm.pushing = false) },
          { k: 'wait', until: () => this.state === 'unship' || this.done, pose: () => this.pushPose(B, 0, true) },
        ];
      }
      // the fiddler on the capstan's head, playing the chanty (a man left over)
      const fid = crew.free(1, C.at)[0];
      if (fid && crew.men.length > this.n + 20) {
        crew.claim(this, [fid]);
        this.fiddler = fid;
        fid.plan = [{ k: 'go', to: [C.at[0] - 1.0, C.at[1], 0.6] }, { k: 'act', clip: CLIP.fiddle, loop: true, until: () => this.state === 'unship' || this.done, pose: (mm, u) => this.fiddlePose(mm, u) }];
      }
      this.angle0 = cap.angle;
      this.go('ship');
      return;
    }
    if (this.state === 'ship') {
      ship.weigh(this.a.id, 0);
      ship.capstan.bars = this.bars.some((B) => B.m.shipped);
      if (this.bars.every((B) => B.m.shipped)) this.go('heave');
      return;
    }
    if (this.state === 'heave') {
      // the torque the men give at the rate it turns; the rate where it meets what the cable asks
      const at = this.bars.filter((B) => B.m.pushing && !B.m.hurt);
      this.pushing = at.length;
      const a = this.a;
      const need = a.tension * (C.drum.radius + 0.085) + 300;
      // (each man's push at the bar: its order's drives, ratePerMan N; ai/orders.js)
      const F = this.order?.drives?.ratePerMan ?? CREW.pushF;
      let T0 = 0, Tk = 0;
      for (const B of at) {
        T0 += F * B.r;
        Tk += (F * B.r * B.r) / CREW.pushV;
      }
      this.rate = at.length && T0 > need ? (T0 - need) / Tk : 0;
      this.torque = T0;
      this.need = need;
      ship.weigh(a.id, this.rate, at.length ? T0 : 0);
      ship.capstan.bars = true;
      if (!at.length) ship.weigh(a.id, 0);
      if (a.state === 'stowed') {
        ship.weigh(a.id, 0);
        this.go('unship');
        this.catted = this.t;
      }
      return;
    }
    if (this.state === 'unship') {
      // the bars out, two men to the cathead to cat and fish her
      if (!this.catters) {
        const A = this.a.def;
        const st = L.crewStations.anchors.find((q) => q.anchor === A.id && q.task === 'cat');
        this.catters = this.bars.slice(0, 2).map((B) => B.m);
        for (const B of this.bars) {
          const m = B.m;
          m.plan = [{ k: 'act', clip: CLIP.shipBar, dur: 2.5, pose: (mm, u) => this.shipBarPose(B, 1 - u) }];
          if (this.catters.includes(m)) {
            const lead = A.cathead.end;
            m.plan.push({ k: 'go', to: st.at, run: true }, { k: 'act', clip: CLIP.haul, dur: 8, loop: true, until: (mm, s) => s.t > 8, pose: haulPose(lead, flat(sub(lead, st.at))) });
          }
          m.plan.push({ k: 'do', fn: (mm) => this.crew.release(this, [mm]) });
        }
        if (this.fiddler) this.crew.release(this, [this.fiddler]);
      }
      if (this.st > 2.5) ship.capstan.bars = false;
      if (!this.men.length) this.finish(true);
    }
  }
  /** A man called off his bar: the bar one man short (the rest heave on). */
  onPreempt(m) {
    if (this.bars) this.bars = this.bars.filter((B) => B.m !== m);
    if (this.catters) this.catters = this.catters.filter((x) => x !== m);
    if (this.fiddler === m) this.fiddler = null;
  }
  /** Bar B's angle now (the capstan's turn, his place on it: a stride behind the bar he pushes). */
  phi(B, back = 0.55) {
    return (B.bar / this.crew.L.capstan.bars) * Math.PI * 2 + this.ship.capstan.angle - back / B.r;
  }
  place(B, phi) {
    const C = this.crew.L.capstan;
    const d = barDir(phi);
    return [C.at[0] + d[0] * B.r, C.at[1], C.at[2] + d[2] * B.r];
  }
  pushPose(B, u, still = false) {
    const crew = this.crew;
    const C = crew.L.capstan;
    const m = B.m;
    const phi = this.phi(B);
    const p = this.place(B, phi);
    const t = barTangent(phi);
    m.p = p;
    m.yaw = yawOf(t);
    const barPhi = this.phi(B, 0);
    const bd = barDir(barPhi);
    const barAt = (r) => [C.at[0] + bd[0] * r, C.head.barY, C.at[2] + bd[2] * r];
    // (his steps round the circle: planted on the deck as he drives)
    const s = B.r * (this.ship.capstan.angle - this.angle0);
    const at = (ss) => this.place(B, this.phi(B) + (ss - s) / B.r);
    const across = () => barDir(phi);
    const lean = still ? 0.3 : 0.55;
    return {
      kind: 'work', clip: CLIP.push, u, yaw: m.yaw, speed: Math.abs(this.ship.capstan.rate * B.r),
      hips: madd([p[0], p[1] + 0.86, p[2]], t, -0.12),
      torso: norm([t[0] * Math.sin(lean), Math.cos(lean), t[2] * Math.sin(lean)]),
      hands: { L: barAt(B.r + 0.22), R: barAt(B.r - 0.22) },
      feet: still ? null : { L: gaitFoot(at, across, s, 1.3, 0, 0.13), R: gaitFoot(at, across, s, 1.3, 0.5, -0.13) },
      standIn: { lean: 0.5, speed: still ? 0 : Math.abs(this.ship.capstan.rate * B.r) },
    };
  }
  shipBarPose(B, u) {
    const C = this.crew.L.capstan;
    const m = B.m;
    const phi = this.phi(B, 0);
    const bd = barDir(phi);
    const t = barTangent(phi);
    m.yaw = yawOf(t);
    // the bar carried in and its end pushed home into its socket in the head
    const inn = 1 - smooth(u / 0.7);
    const end = [C.at[0] + bd[0] * (C.head.radius + inn * 1.2), C.head.barY + 0.15 * inn, C.at[2] + bd[2] * (C.head.radius + inn * 1.2)];
    const out = madd(end, bd, C.barLength);
    const hands = { L: lerp(end, out, (B.r + 0.2 - C.head.radius) / C.barLength), R: lerp(end, out, (B.r - 0.25 - C.head.radius) / C.barLength) };
    return { kind: 'work', yaw: m.yaw, lean: 0.25, hands, props: u < 0.7 ? [{ kind: 'bar', a: end, b: out }] : [], standIn: { lean: 0.2 } };
  }
  fiddlePose(m, u) {
    const f = flat(sub(this.crew.L.capstan.at, m.p));
    const a = Math.sin(u * Math.PI * 2);
    const chin = local(m.p, f, 0.12, 1.42, 0.12);
    const bowHand = local(m.p, f, -0.2 + a * 0.18, 1.32, 0.35);
    return { kind: 'work', yaw: yawOf(f), lean: 0.05, hands: { L: local(m.p, f, 0.35, 1.38, 0.32), R: bowHand }, props: [{ kind: 'fiddle', a: chin, b: local(m.p, f, 0.36, 1.38, 0.3) }, { kind: 'bow', a: bowHand, b: madd(bowHand, leftOf(f), 0.55) }], standIn: {} };
  }
}

// ---------------------------------------------------------------- the carpenter

/**
 * The carpenter's party (its order: CREW_ORDERS.carpenter, given by itself in a group's crew when
 * she leaks): its men to the deck over the hole (the lowest first, as src/vehicles/ship/parts.js plugs
 * them), plugging it with mauls; what they drive (repair: the men at it) kept on the ship
 * (ship.repairHands) for her repairs to read. Done when that hole is plugged (the next, a new order).
 */
class CarpenterTask extends Task {
  constructor(crew, what = null, o = {}) {
    super(crew, 'carpenter', what);
    this.o = o;
    this.state = 'start';
  }
  leak() {
    const L = this.ship.damage?.leaks;
    return L?.length ? L.reduce((a, b) => (b.q[1] < a.q[1] ? b : a)) : null;
  }
  update() {
    const crew = this.crew;
    const lk = this.leak();
    if (!lk || (this.lk && lk !== this.lk)) return this.finish(true);
    if (this.state === 'start') {
      // (the deck over it: the gun deck, inboard of her side)
      const at = [clamp(lk.q[0], -17, 17), DECK_Y.gun, clamp(lk.q[2], -3.2, 3.2)];
      const men = crew.pick(this, { n: this.order?.claim?.n ?? 3, near: at });
      if (men.length < (this.order?.claim?.min ?? 1)) {
        if (this.st > 120) this.finish(false, 'no hands for it');
        return;
      }
      crew.claim(this, men);
      this.lk = lk;
      this.at = at;
      men.forEach((m, k) => {
        const spot = [at[0] + (k - (men.length - 1) / 2) * 0.8, at[1], at[2] - Math.sign(at[2] || 1) * 0.6];
        m.plan = [
          { k: 'go', to: spot, run: true },
          { k: 'act', clip: CLIP.maul, loop: true, face: flat(sub(at, spot)), until: () => this.done || this.leak() !== lk, pose: maulPose([at[0], at[1] + 0.1, at[2]]) },
          { k: 'do', fn: (mm) => crew.release(this, [mm]) },
        ];
      });
      this.go('plug');
      return;
    }
    if (this.state === 'plug') {
      const working = this.men.filter((m) => m.cur?.k === 'act').length;
      this.working = working;
      this.ship.repairHands = driveRate(this.order?.drives ?? { by: 'man', ratePerMan: 1 }, working, this.men.length);
    }
  }
  finish(ok = true, reason = null) {
    if (this.ship.repairHands != null) this.ship.repairHands = 0;
    super.finish(ok, reason);
  }
}

// ---------------------------------------------------------------- the guns

/**
 * Beat to quarters (one side): each gun of the side manned by four (its captain, the sponger who
 * rams too, the loader, a tackle man who trains it with the handspike), as many guns as there are
 * men (the gun deck's first, from amidships), a powder boy to every four guns running cartridges
 * up from the magazine. Each crew goes through the drill (GunCrew) and waits, run out and primed,
 * for the order to fire.
 */
class QuartersTask extends Task {
  constructor(crew, side, o = {}) {
    super(crew, 'beatToQuarters', side);
    this.side = side;
    this.o = o;
    if (crew.quarters && !crew.quarters.done) crew.quarters.secure();
    crew.quarters = this;
    this.crews = [];
    this.boys = [];
  }
  tick(dt) {
    this.dtNow = dt;
    super.tick(dt);
  }
  update() {
    const crew = this.crew, L = crew.L;
    if (this.state === 'start') {
      const guns = L.guns.filter((g) => g.side === this.side && (!this.o.only || this.o.only.includes(g.id))).sort((a, b) => (a.deck === b.deck ? Math.abs(a.at[0] + 2) - Math.abs(b.at[0] + 2) : a.deck === 'gun' ? -1 : 1));
      const free = crew.pick(this, { n: crew.men.length, role: 'any' });
      const maxGuns = this.o.guns ?? guns.length;
      // (four to a gun; too few for one, as few as its order's claim.min: a man down, the others doubling)
      let per = this.order?.claim?.n ?? 4;
      let n = Math.min(maxGuns, guns.length);
      while (n > 0 && n * per + Math.ceil(n / 4) > free.length) n--;
      if (n === 0 && guns.length && maxGuns > 0) {
        per = Math.max(1, Math.min(per, this.order?.claim?.min ?? 3, free.length - 1));
        if (free.length >= per + 1) n = 1;
      }
      if (n === 0) return this.finish(false, 'not enough hands to man a gun');
      const chosen = guns.slice(0, n);
      const nb = Math.ceil(n / 4);
      // (the boys: the youngest first)
      const boys = free.filter((m) => m.role === 'boy').slice(0, nb);
      for (const m of free) if (boys.length < nb && !boys.includes(m)) boys.push(m);
      let rest = free.filter((m) => !boys.includes(m));
      crew.claim(this, boys);
      for (const G of chosen) {
        const near = G.crewSpots[0].at;
        rest.sort((a, b) => dist(a.p, near) - dist(b.p, near));
        const men = rest.splice(0, per);
        crew.claim(this, men);
        const gc = new GunCrew(this, G, men);
        crew.guns[G.id] = gc;
        this.crews.push(gc);
      }
      boys.forEach((b, k) => {
        const list = this.crews.filter((_, i) => i % nb === k);
        this.boys.push(new PowderBoy(this, b, list));
      });
      this.go('manned');
      return;
    }
    if (this.state === 'manned' || this.state === 'securing') {
      // (a man called away from his gun to another task (the braces, the fire party) back to it when that is done)
      if (this.state === 'manned' && this.lent?.size)
        for (const [m, at] of this.lent) {
          if (m.task && m.task !== this) at.away = true;
          if (!at.away || m.task || m.hurt || m.dead || m.aloft || m.body) continue;
          this.lent.delete(m);
          const gc = at.gc;
          if (at.boy) {
            // (a powder boy: his guns his again, taken back from the boy who stood in)
            const mine = at.boy.filter((g) => this.crews.includes(g) && !g.securing);
            if (!mine.length) continue;
            for (const o of this.boys) o.crews = o.crews.filter((g) => !mine.includes(g));
            for (const g of mine) g.noBoy = false;
            crew.claim(this, [m]);
            this.boys.push(new PowderBoy(this, m, mine));
            continue;
          }
          if (!this.crews.includes(gc) || gc.securing) continue;
          crew.claim(this, [m]);
          gc.manUp(m);
        }
      for (const gc of this.crews) gc.tick(this.dtNow ?? 1 / 30);
      for (const b of this.boys) b.tick();
      if (this.state === 'securing' && this.crews.every((gc) => gc.state === 'secured')) {
        for (const gc of this.crews) delete this.crew.guns[gc.gun];
        if (this.crew.quarters === this) this.crew.quarters = null;
        this.finish(true);
      }
    }
  }
  /** A man called off (the fire party, after a while): his gun's crew doubles up without him; a powder boy's guns go to another boy. */
  onPreempt(m) {
    for (const gc of this.crews)
      if (gc.has(m)) {
        gc.manDown(m);
        (this.lent ??= new Map()).set(m, { gc, away: false });
      }
    const b = this.boys.find((x) => x.m === m);
    if (b) {
      this.boys = this.boys.filter((x) => x !== b);
      (this.lent ??= new Map()).set(m, { boy: b.crews.slice(), away: false });
      if (this.boys.length) this.boys[0].crews.push(...b.crews);
      else for (const gc of b.crews) gc.noBoy = true;
    }
  }
  /** Stand down: each crew finishes what is in its hands, the guns left as they are. */
  secure() {
    if (this.state === 'start') {
      if (this.crew.quarters === this) this.crew.quarters = null;
      return this.finish(true);
    }
    this.go('securing');
    for (const gc of this.crews) gc.securing = true;
  }
  /** Is anyone (of the whole crew) in this gun's recoil path now? */
  inPath(G) {
    return this.crew.men.filter((m) => !m.aloft && inRecoilPath(G, this.ship.guns[G.id], m.p));
  }
}

/** The box a gun's carriage runs back through when it fires (ship frame), a man's body (0.25 m) in it. */
export function inRecoilPath(G, g, p, body = 0.25) {
  if (Math.abs(p[1] - G.at[1]) > 0.8) return false;
  const s = G.axis[2];
  const half = G.carriage.width / 2 + body;
  if (Math.abs(p[0] - G.at[0]) > half) return false;
  // from the carriage's front run out, in to its rear run in, and a hand's breadth
  const zOut = G.carriage.front[2];
  const zIn = G.carriage.rear[2] - s * (G.recoil + 0.1);
  const a = Math.min(zOut, zIn) - body, b = Math.max(zOut, zIn) + body;
  return p[2] > a && p[2] < b;
}

const DRILL = ['port', 'runIn', 'sponge', 'cartridge', 'wad', 'shot', 'ram', 'prime', 'runOut', 'aim', 'ready'];
/** Each step's time for a trained crew (s): a shot to the next ~90 s with the walking. */
const DRILL_T = { port: 4, runIn: 6, sponge: 13, cartridge: 8, wad: 7, shot: 12, ram: 11, prime: 9, runOut: 10, aim: 13, ready: 4 };

/** One gun's crew at quarters: the drill, step by step, each man's clip doing it at its moment. */
class GunCrew {
  constructor(Q, G, men) {
    this.Q = Q;
    this.crew = Q.crew;
    this.ship = Q.ship;
    this.G = G;
    this.gun = G.id;
    this.side = G.side;
    this.index = G.index + (G.deck === 'gun' ? 0 : 100);
    this.g = this.ship.guns[G.id];
    this.setPosts(men);
    this.state = 'muster';
    this.orders = 0;
    this.fired = 0;
    this.cartridge = false; // a cartridge brought up and handed to the loader
    this.wantCart = false;
    this.log = [];
    this.linstockLit = false;
    this.delay = 0;
    this.securing = false;
    this.spot = Object.fromEntries(['captain', 'loader', 'sponger', 'tackle', 'handspike', 'powder'].map((r) => [r, G.crewSpots.find((q) => q.role === r)]));
    this.muster();
  }
  say(text) {
    this.log.push({ t: this.crew.t, state: this.state, text });
  }
  /**
   * Its men at their posts: by their skills, if they have any (the best gunlayer the captain, the best
   * loader the loader: ai/crewSkills.js gunPosts); fewer than four, the posts doubled (the sponger
   * works the tackle, then the loader sponges too; one man alone does it all).
   */
  setPosts(men) {
    const P = gunPosts(men);
    let [captain, sponger, loader, tackle] = P;
    captain ??= men.find((x) => x !== sponger && x !== loader && x !== tackle) ?? men[0];
    loader ??= sponger ?? captain;
    sponger ??= loader ?? captain;
    tackle ??= sponger ?? loader ?? captain;
    this.m = { captain, sponger, loader, tackle };
    this.hands = [...new Set([captain, sponger, loader, tackle])];
    // (how quick they are at the drill: the loader's and the captain's skill; unrated men 1×)
    // (and how many they are: a man down, the others doubling, slower: ai/crewSkills.js crewTimeK)
    const sk = [postSkill(loader, 'loader'), postSkill(captain, 'gunner')].filter((x) => x != null);
    this.k = crewTimeK(sk.length ? sk.reduce((x, y) => x + y, 0) / sk.length : null, this.hands.length, 4);
    for (const [role, m] of Object.entries(this.m)) m.gunRole = role;
  }
  has(m) {
    return this.hands.includes(m);
  }
  /** A man of hers down or called away: the others take his post as well; the step in hand begun again by them (nobody left: the gun stands). */
  manDown(m) {
    const left = this.hands.filter((x) => x !== m);
    if (m.gunRole) m.gunRole = null;
    if (!left.length) {
      this.hands = [];
      this.go('secured');
      return;
    }
    this.setPosts(left);
    this.say(`a man down: ${left.length} at the gun`);
    if (this.state === 'secured' || this.state === 'recoil') return;
    for (const x of left) {
      x.plan = [];
      x.cur = null;
    }
    if (this.state === 'muster') this.muster();
    else this.begin();
  }
  /** A man of hers back (called away, the braces hauled): at his post again, the step in hand begun again with him. */
  manUp(m) {
    if (this.hands.includes(m)) return;
    this.setPosts([...this.hands, m]);
    this.say(`a man back: ${this.hands.length} at the gun`);
    if (this.state === 'recoil') return;
    if (this.state === 'secured') {
      // (the gun stood, nobody at it: mustered again)
      this.state = 'muster';
      this.muster();
      return;
    }
    for (const x of this.hands) {
      x.plan = [];
      x.cur = null;
    }
    if (this.state === 'muster') this.muster();
    else this.begin();
  }
  get s() {
    return this.G.axis[2];
  }
  /** A point beside the gun: x along the ship from its centre, z (m) inboard from the side's inner face at the port. */
  at(dx, inboard) {
    const G = this.G;
    return [G.at[0] + dx, G.at[1], G.carriage.front[2] - this.s * inboard];
  }
  T(step) {
    return (DRILL_T[step] / this.crew.pace) * (this.k ?? 1) * (this.noBoy && step === 'cartridge' ? 2 : 1);
  }
  muster() {
    const { captain } = this.m;
    const G = this.G;
    const tub = G.tub;
    // the captain lights his linstock's match at the tub's slow match, then to the breech
    // (a man at two posts: to the first of them)
    captain.plan = [
      { k: 'go', to: [tub.at[0] + 0.5, tub.at[1], tub.at[2]], run: true },
      { k: 'act', clip: CLIP.pick, dur: 1.5, pose: pickPose(tub.linstock), on: { take: (m) => ((this.linstockLit = true), (m.carry = [{ kind: 'linstock', hand: 'R', lit: true }])) } },
      { k: 'go', to: this.spot.captain.at, run: true },
      { k: 'do', fn: () => (captain.mustered = true) },
    ];
    const done = new Set([captain]);
    for (const r of ['sponger', 'loader', 'tackle']) {
      const m = this.m[r];
      if (done.has(m)) continue;
      done.add(m);
      m.plan = [{ k: 'go', to: this.spot[r].at, run: true }, { k: 'do', fn: () => (m.mustered = true) }];
    }
  }
  /** Each man ready at his place (no step left). */
  idle(...roles) {
    return roles.every((r) => !this.m[r].cur && !this.m[r].plan.length);
  }
  go(state) {
    this.state = state;
    this.t0 = this.crew.t;
    this.say(state);
  }
  tick(dt) {
    const g = this.g, G = this.G, M = this.m;
    this.dt = dt;
    // (the moment it goes off: whoever is in its recoil's way is struck)
    if (this.state === 'fire' && (g.v > 0 || g.fired > this.fired) && !this.recoilChecked) {
      this.recoilChecked = true;
      this.recoiled();
    }
    switch (this.state) {
      case 'muster':
        if (Object.values(M).every((m) => m.mustered) && this.idle('captain', 'sponger', 'loader', 'tackle')) this.go(g.lid >= 0.9 ? (g.x >= G.recoil * 0.85 ? 'sponge' : 'runIn') : 'port');
        else return;
        this.begin();
        return;
      case 'secured':
        return;
      default:
        if (this.busy()) return;
        this.next();
    }
  }
  /** Anyone still at this step's work. */
  busy() {
    if (this.state === 'ready') return false;
    if (this.state === 'recoil') return this.g.firing || this.g.v !== 0;
    return !this.idle('captain', 'sponger', 'loader', 'tackle');
  }
  next() {
    const g = this.g;
    if (this.securing && (this.state === 'ready' || this.state === 'recoil' || this.state === 'runOut' || this.state === 'aim')) {
      this.go('secured');
      for (const m of Object.values(this.m)) m.plan = [{ k: 'do', fn: () => this.crew.release(this.Q, [m]) }];
      return;
    }
    const order = { port: g.x >= this.G.recoil * 0.85 ? 'sponge' : 'runIn', runIn: 'sponge', sponge: 'cartridge', cartridge: 'wad', wad: 'shot', shot: 'ram', ram: 'prime', prime: 'runOut', runOut: 'aim', aim: 'ready', fire: 'recoil', recoil: 'sponge' };
    if (this.state === 'ready') {
      // the order to fire (a broadside: now; a ripple: its turn; at will: as soon as ready)
      if (!(this.orders > 0 || this.atWill) || !this.atFire) return;
      if (this.delay > 0) {
        this.delay -= this.dt ?? 1 / 30;
        if (this.delay > 0) return;
      }
      // stand clear: nobody in the recoil path (unless forced)
      const inPath = this.Q.inPath(this.G);
      if (inPath.length && !this.force) {
        this.say(`stand clear: ${inPath.length} in the way`);
        for (const m of inPath)
          if ((!m.task || m.task === this.Q) && !m.clearing) {
            m.clearing = true;
            m.plan = [{ k: 'go', to: this.at(m.gunRole === 'loader' ? 1.2 : -1.2, 2.2) }, { k: 'do', fn: (mm) => (mm.clearing = false) }];
            m.cur = null;
          }
        return;
      }
      this.go('fire');
      this.recoilChecked = false;
      this.begin();
      return;
    }
    if (this.state === 'fire') {
      if (this.g.fired > this.fired) {
        this.fired = this.g.fired;
        if (this.orders > 0) this.orders--;
        this.go('recoil');
      } else {
        // (the match did not take: the reason said; back to ready)
        this.go('ready');
        this.begin();
      }
      return;
    }
    const nx = order[this.state];
    if (nx === 'cartridge' && !this.cartridge) {
      // (no powder boy left: the loader takes a cartridge from the gun's own, slower)
      if (this.noBoy) this.cartridge = true;
      else {
        this.wantCart = true;
        return; // (waiting for the powder boy)
      }
    }
    this.go(nx);
    this.begin();
  }
  /** The gun has fired: everyone in its recoil path is hurt (they should have stood clear). */
  recoiled() {
    const hurt = this.Q.inPath(this.G);
    for (const m of hurt) {
      m.hurt = { t: 0, by: this.gun };
      m.cur = null;
      this.crew.say(`${m.name} struck by the recoil of ${this.gun}`);
    }
    this.hurt = (this.hurt ?? 0) + hurt.length;
  }
  begin() {
    // (each post's plan: a man at two posts does the one, then the other; ai/orders.js FEAT-191)
    const plans = new Map();
    const post = (role) => {
      const m = this.m[role];
      return {
        get p() { return m.p; },
        get carry() { return m.carry; },
        set carry(v) { m.carry = v; },
        set plan(v) { if (plans.has(m)) plans.get(m).push(...v); else plans.set(m, v.slice()); },
      };
    };
    const captain = post('captain'), sponger = post('sponger'), loader = post('loader'), tackle = post('tackle');
    const G = this.G, g = this.g, ship = this.ship, id = this.gun, s = this.s;
    const crew = this.crew;
    const muzzle = () => muzzleOf(g).p;
    const out = [0, 0, s];
    const ring = (dx) => [G.at[0] + dx, G.at[1] + 0.45, G.carriage.front[2] + s * 0.25];
    const tackleHaul = (m, dx, lead, until) => ({ k: 'act', clip: CLIP.haul, loop: true, until, face: out, pose: haulPose(lead, flat(sub(lead, m.p))) });
    const stand = (m, role) => [{ k: 'go', to: this.spot[role].at }];
    const T = (k) => this.T(k);
    switch (this.state) {
      case 'port':
        // the tackle man hauls the port lid up by its tackle
        tackle.plan = [{ k: 'go', to: this.at(0.9, 1.2) }, { k: 'act', clip: CLIP.haul, dur: T('port'), loop: true, until: (m, st) => st.t >= T('port'), pose: haulPose(G.port.lid.hinge, null), on: {} }];
        this.act('openPort', 1 / T('port'));
        this.portT = 0;
        break;
      case 'runIn': {
        this.act('runIn', G.recoil / T('runIn'));
        // (the train tackle: from the carriage's rear in to a ring bolt in the deck; they haul it in towards them)
        const lead = [G.at[0], G.at[1] + 0.4, G.carriage.rear[2] - s * G.recoil * 0.5];
        for (const [m, dx] of [[tackle, 0.3], [loader, -0.3]]) m.plan = [{ k: 'go', to: [G.at[0] + dx, G.at[1], G.carriage.rear[2] - s * (G.recoil + 1.0)] }, tackleHaul(m, dx, lead, () => g.runTarget == null)];
        break;
      }
      case 'sponge':
        sponger.plan = [...stand(sponger, 'sponger'), { k: 'act', clip: CLIP.sponge, dur: T('sponge'), face: [Math.sign(G.at[0] - sponger.p[0]) || 1, 0, 0], pose: staffPose(g, 'sponge', 2.35), on: this.acts('sponge') }];
        break;
      case 'cartridge':
        loader.carry = [{ kind: 'cartridge', hand: 'R' }];
        this.cartridge = false;
        loader.plan = [...stand(loader, 'loader'), { k: 'act', clip: CLIP.load, dur: T('cartridge'), face: [Math.sign(G.at[0] - this.spot.loader.at[0]) || -1, 0, 0], pose: loadPose(g, 'cartridge'), on: this.acts('cartridge', (m) => (m.carry = [])) }];
        break;
      case 'wad':
        loader.plan = [{ k: 'act', clip: CLIP.load, dur: T('wad'), pose: loadPose(g, 'wad'), on: this.acts('wad') }];
        break;
      case 'shot': {
        const rack = G.rack.at;
        loader.plan = [
          { k: 'go', to: [rack[0] + 0.25, rack[1], rack[2] - s * 0.55] },
          { k: 'act', clip: CLIP.pick, dur: 1.5, pose: pickPose([rack[0], rack[1] + 0.15, rack[2]]), on: { take: (m) => (m.carry = [{ kind: 'ball', hand: 'both', r: G.rack.ball }]) } },
          ...stand(loader, 'loader'),
          { k: 'act', clip: CLIP.load, dur: Math.max(2, T('shot') - 5), face: [Math.sign(G.at[0] - this.spot.loader.at[0]) || -1, 0, 0], pose: loadPose(g, 'ball'), on: this.acts('shot', (m) => (m.carry = [])) },
        ];
        break;
      }
      case 'ram':
        sponger.plan = [{ k: 'act', clip: CLIP.ram, dur: T('ram'), pose: staffPose(g, 'rammer', 2.05, true), on: this.acts('ram') }];
        break;
      case 'prime': {
        const v = ventOf(g);
        captain.plan = [{ k: 'go', to: [v[0] - 0.55, G.at[1], v[2] - s * 0.35] }, { k: 'act', clip: CLIP.prime, dur: T('prime'), pose: primePose(g), on: this.acts('prime') }];
        break;
      }
      case 'runOut':
        this.act('runOut', G.recoil / T('runOut'));
        tackle.plan = [{ k: 'go', to: this.at(0.95, 1.5) }, tackleHaul(tackle, 0.95, ring(0.75), () => g.runTarget == null)];
        loader.plan = [{ k: 'go', to: this.at(-0.95, 1.5) }, tackleHaul(loader, -0.95, ring(-0.75), () => g.runTarget == null)];
        sponger.plan = [{ k: 'go', to: this.at(-0.95, 2.2) }, tackleHaul(sponger, -0.95, ring(-0.75), () => g.runTarget == null)];
        captain.plan = [{ k: 'go', to: this.spot.captain.at }];
        break;
      case 'aim': {
        const rear = G.carriage.rear;
        tackle.carry = [];
        tackle.plan = [
          { k: 'go', to: [rear[0] + 0.25, rear[1], rear[2] - s * 0.75] },
          { k: 'act', clip: CLIP.handspike, dur: T('aim') * 0.5, face: out, pose: handspikePose(G, g) },
          { k: 'go', to: this.at(1.05, 2.0) },
        ];
        captain.plan = [
          { k: 'go', to: [G.breech[0] + 0.15, G.at[1], G.breech[2] - s * 0.95] },
          { k: 'act', clip: CLIP.sight, dur: T('aim') * 0.5, face: out, pose: sightPose(G, g), on: this.acts('aim', null, () => [this.elevation()]) },
        ];
        // (the others stand clear of the recoil, beside the gun)
        loader.plan = [{ k: 'go', to: this.at(1.15, 1.0) }];
        sponger.plan = [{ k: 'go', to: this.at(-1.15, 1.0) }];
        break;
      }
      case 'ready': {
        // the captain beside the breech, out of the recoil's way, the linstock in his hand, blowing on the match
        const v = ventOf(g);
        this.atFire = false;
        captain.plan = [{ k: 'go', to: [v[0] - 0.95, G.at[1], v[2] - s * 0.65] }, { k: 'do', fn: () => (this.atFire = true) }, { k: 'wait', face: out, until: () => this.state !== 'ready', pose: (m) => linstockPose(g, m, 0, false) }];
        break;
      }
      case 'fire': {
        captain.plan = [{
          k: 'act', clip: CLIP.touch, dur: 1.4, face: out, pose: (m, u) => linstockPose(g, m, u, true),
          // (the match at the vent: its act fires her gun, with the linstock's tip where the clip has it)
          on: this.acts(
            'fire',
            (m, st, r) => {
              if (!r?.ok) this.say(`would not fire: ${r?.reason}`);
              else this.firedAt = crew.t;
            },
            (m) => [{ lit: this.linstockLit, at: linstockPose(g, m, 0.55, true).tip, by: m.id }],
          ),
        }, { k: 'wait', face: out, until: () => !g.firing && g.v === 0 && this.crew.t - (this.firedAt ?? 0) > 0.3, pose: (m) => linstockPose(g, m, 1, false) }];
        break;
      }
      case 'recoil':
        break;
    }
    for (const [m, steps] of plans) m.plan = steps;
  }
  /** The quoin: level with the sea (her heel taken out), a touch up. */
  elevation() {
    const heel = this.ship.state.heel ?? 0;
    // (laid for the range the captain gives, src/ai/commanders/battle.js; else level with the sea)
    return (this.crew.laying ?? 0.015) + heel * this.s;
  }
  /**
   * A drill step's acts (crewClips.js GUN_DRILL_ACTS: the act of the clip its man plays works its
   * control on her machine, src/vehicles/ship/machine.js, ai/machineOps.js), then extra(m, st, result);
   * args(m, st): the control's arguments beyond the gun.
   */
  acts(step, extra = null, args = null) {
    const B = GUN_DRILL_ACTS[step];
    const M = (this.machine ??= shipMachine(this.ship));
    return actHandlers(M, [{ act: B.act, control: B.control, args: [this.gun], ...(args ? { with: args } : {}) }], {
      [B.act]: (m, st, r) => {
        this.logAct(B.control, r, m, st);
        extra?.(m, st, r);
      },
    });
  }
  logAct(name, r, m = null, st = null) {
    this.log.push({ t: this.crew.t, act: name, ok: r?.ok !== false, reason: r?.reason, ...(m ? { by: m.id, role: m.gunRole, clip: st?.clip, u: st?.u } : {}) });
    if (r?.ok === false && name !== 'fire') this.crew.say(`${this.gun}: ${name} refused: ${r.reason}`);
  }
  /** A control of her gun worked directly (not by a clip's act). */
  act(name, ...args) {
    const r = operate((this.machine ??= shipMachine(this.ship)), { control: name, args: [this.gun] }, ...args);
    this.logAct(name, r);
    return r;
  }
}

/** A powder boy running cartridges up from the magazine scuttle to his guns, the nearest wanting one first. */
class PowderBoy {
  constructor(Q, m, crews) {
    this.Q = Q;
    this.m = m;
    this.crews = crews;
    this.state = 'idle';
    m.gunRole = 'powder';
  }
  tick() {
    const m = this.m;
    if (m.cur || m.plan.length || m.hurt) return;
    const L = this.Q.crew.L;
    const want = this.crews.filter((gc) => !gc.cartridge && !gc.securing && gc.state !== 'secured' && gc.state !== 'cartridge');
    if (!want.length) {
      m.carry = [];
      return;
    }
    const gc = want.sort((a, b) => (b.wantCart ? 1 : 0) - (a.wantCart ? 1 : 0))[0];
    const sc = L.magazine.scuttle;
    const G = gc.G;
    const give = gc.spot.powder.at;
    m.plan = [
      { k: 'go', to: [sc[0] + 0.6, sc[1], sc[2]], run: true },
      { k: 'act', clip: CLIP.pick, dur: 1.6, pose: pickPose([sc[0], sc[1] + 0.05, sc[2]]), on: { take: (mm) => (mm.carry = [{ kind: 'cartridge', hand: 'R' }]) } },
      { k: 'go', to: give, run: true },
      { k: 'act', clip: CLIP.pick, dur: 1.0, face: G.axis, pose: (mm, u) => ({ kind: 'work', lean: 0.2, hands: { R: local(mm.p, G.axis, -0.1, 1.05, 0.45) } }), on: { take: (mm) => ((mm.carry = []), (gc.cartridge = true), (gc.wantCart = false)) } },
    ];
  }
}

// -------------------------------------------------------------- the drill's poses

/** Stooping to pick something up (the linstock from its tub, a ball from the rack, a cartridge). */
function pickPose(at) {
  return (m, u) => {
    const f = flat(sub(at, m.p));
    const d = Math.sin(Math.min(1, u) * Math.PI);
    const hand = lerp(local(m.p, f, -0.15, 0.95, 0.35), at, d);
    return { kind: 'work', yaw: yawOf(f), hips: local(m.p, f, 0, 0.92 - 0.3 * d, -0.1 * d), torso: norm([f[0] * 0.9 * d, 1 - 0.55 * d, f[2] * 0.9 * d]), hands: { R: hand, L: madd(hand, leftOf(f), 0.18) }, feet: { L: local(m.p, f, 0.15, 0.1, 0.1), R: local(m.p, f, -0.15, 0.1, -0.1) }, standIn: { lean: 0.6 * d } };
  };
}

/**
 * The sponge (or the rammer) on its staff along the bore: its head `depth` m down it from the
 * muzzle and back (twice for the rammer), the staff out through the port, his hands on it beside
 * the muzzle. The staff: a world prop (a: the head, b: the staff's end).
 */
function staffPose(g, kind, depth, twice = false) {
  return (m, u) => {
    const M = muzzleOf(g);
    const inb = mul(M.dir, -1);
    let d;
    if (twice) {
      const w = u < 0.5 ? u * 2 : (u - 0.5) * 2;
      d = depth * (w < 0.4 ? smooth(w / 0.4) : w < 0.6 ? 1 : 1 - smooth((w - 0.6) / 0.4));
      if (u >= 0.5) d = Math.max(d, 0);
    } else d = depth * (u < 0.3 ? smooth(u / 0.3) : u < 0.65 ? 1 : 1 - smooth((u - 0.65) / 0.35));
    const head = madd(M.p, inb, d);
    const end = madd(head, M.dir, 3.3);
    const face = [Math.sign(M.p[0] - m.p[0]) || 1, 0, 0];
    // his hands on the staff just outboard of the muzzle (it slides through them as he pushes)
    const grip = (k) => madd(M.p, M.dir, 0.15 + k);
    const twist = u > 0.3 && u < 0.65 && !twice ? Math.sin(u * 40) * 0.03 : 0;
    return {
      kind: 'work', yaw: yawOf(face), lean: 0.3 + 0.15 * (d / depth),
      hands: { R: add(grip(0.0), [0, twist, 0]), L: add(grip(0.45), [0, -twist, 0]) },
      props: [{ kind, a: head, b: end }],
      standIn: { lean: 0.35 },
    };
  };
}

/** At the muzzle with something to put in it (a cartridge, a wad, a ball): in, and the hands back. */
function loadPose(g, what) {
  return (m, u) => {
    const M = muzzleOf(g);
    const face = [Math.sign(M.p[0] - m.p[0]) || 1, 0, 0];
    const into = madd(M.p, M.dir, -Math.max(0, (u - 0.35) / 0.3) * 0.4);
    const from = local(m.p, face, 0, 1.05, 0.35);
    const t = smooth(u / 0.6);
    const at = u < 0.6 ? lerp(from, madd(M.p, M.dir, 0.12), t) : lerp(madd(M.p, M.dir, 0.12), from, smooth((u - 0.6) / 0.4));
    const props = u < 0.6 ? [{ kind: what, at: u < 0.45 ? at : into, r: g.def.calibre * 0.48 }] : [];
    return { kind: 'work', yaw: yawOf(face), lean: 0.2 + 0.25 * Math.sin(Math.min(1, u) * Math.PI), hands: { R: at, L: madd(at, M.dir, -0.12) }, props, standIn: { lean: 0.3 } };
  };
}

/** The captain priming: the pricker down the vent, then the fine powder from his horn. */
function primePose(g) {
  return (m, u) => {
    const v = ventOf(g);
    const f = flat(sub(v, m.p));
    const R = u < 0.5 ? [v[0], v[1] + 0.05 + 0.08 * Math.abs(Math.sin(u * 20)), v[2]] : [v[0] + 0.05, v[1] + 0.12, v[2]];
    const L = u < 0.5 ? local(m.p, f, 0.25, 1.0, 0.25) : [v[0] - 0.1, v[1] + 0.2, v[2]];
    return { kind: 'work', yaw: yawOf(f), lean: 0.45, hands: { R, L }, props: [u < 0.5 ? { kind: 'pricker', a: R, b: [v[0], v[1] - 0.05, v[2]] } : { kind: 'horn', at: L }], standIn: { lean: 0.4 } };
  };
}

/**
 * The handspike under the carriage's rear, levered to train it. (He leans a little towards it and out
 * from the gun, his side of it: leaning well over towards the muzzle, his chest went into the breech
 * and from behind only his striped middle showed under the barrel: browser check round 5.)
 */
function handspikePose(G, g) {
  return (m, u) => {
    const rear = G.carriage.rear;
    const s = G.axis[2];
    const foot = [rear[0] + 0.1, rear[1] + 0.12, rear[2] + s * (0.1 - g.x)];
    const lift = Math.sin(u * Math.PI * 3) * 0.12;
    const top = [foot[0] + 0.25, foot[1] + 1.0 + lift, foot[2] - s * 0.95];
    return { kind: 'work', yaw: yawOf(G.axis), hips: local(m.p, G.axis, 0, 0.78, -0.15), torso: norm([G.axis[0] * 0.32 + 0.14, 0.92, G.axis[2] * 0.32]), hands: { R: lerp(foot, top, 0.85), L: lerp(foot, top, 0.65) }, feet: { L: local(m.p, G.axis, 0.18, 0.1, 0.15), R: local(m.p, G.axis, -0.18, 0.1, -0.2) }, props: [{ kind: 'handspike', a: foot, b: top }], standIn: { lean: 0.5 } };
  };
}

/** The captain crouched behind the breech, sighting along the gun, his hand on the quoin. */
function sightPose(G, g) {
  return (m, u) => {
    const f = G.axis;
    const b = [G.breech[0], G.breech[1], G.breech[2] - f[2] * g.x];
    return { kind: 'work', yaw: yawOf(f), hips: local(m.p, f, 0, 0.62, -0.2), torso: norm([f[0] * 0.55, 0.85, f[2] * 0.55]), hands: { R: [b[0] - 0.1, b[1] - 0.25, b[2] - f[2] * 0.15], L: [b[0] + 0.15, b[1] + 0.05, b[2]] }, feet: { L: local(m.p, f, 0.2, 0.1, 0.2), R: local(m.p, f, -0.2, 0.1, -0.15) }, look: madd(b, f, 30), standIn: { lean: 0.6 } };
  };
}

/**
 * The linstock: its forked head with the lit match (tip), held by its butt in his right hand. At
 * rest held up beside him; touching off (u: 0.3..0.6 down to the vent), the match at the vent
 * (a few cm over the touch-hole), then away as the gun goes off.
 */
function linstockPose(g, m, u, touching) {
  const v = ventOf(g);
  const f = g.def.axis;
  const restTip = local(m.p, f, -0.35, 1.9, 0.25);
  const at = [v[0], v[1] + 0.03, v[2]];
  const w = touching ? (u < 0.3 ? smooth(u / 0.3) : u < 0.7 ? 1 : 1 - smooth((u - 0.7) / 0.3)) : 0;
  const tip = lerp(restTip, at, w);
  const shoulder = local(m.p, f, -0.2, 1.4, 0);
  const hand = madd(tip, norm(sub(shoulder, tip)), 0.95);
  return { kind: 'work', yaw: yawOf(f), lean: -0.1 + 0.25 * w, hands: { R: hand, L: local(m.p, f, 0.25, 1.05, 0.15) }, props: [{ kind: 'linstock', a: hand, b: tip, lit: true }], tip, standIn: { lean: 0.1 } };
}

// ---------------------------------------------------------------- the scene's routine

/**
 * The demo (the frigate's scene): she comes to her anchorage, furls her sails, lets go the anchor;
 * later beats to quarters and fires a salute broadside to seaward, secures the guns, weighs and
 * makes sail; and round again.
 */
class DemoTask extends Task {
  constructor(crew, o = {}) {
    super(crew, 'demo');
    this.o = o;
    this.steps = [
      ['setAll', { only: ['foreTopsail', 'mainTopsail', 'mizzenTopsail', 'jib', 'foreCourse', 'mainCourse'] }],
      ['wait', 40],
      ['furlAll'],
      ['letGo', this.anchor()],
      ['wait', 60],
      ['beatToQuarters', this.seaward()],
      ['fire', this.seaward()],
      ['wait', 20],
      ['secure'],
      ['wait', 30],
      ['weigh', this.anchor()],
      ['wait', 20],
    ];
    this.k = 0;
    this.cur = null;
    this.state = 'running';
  }
  anchor() {
    return this.o.anchor ?? 'bower.starboard';
  }
  seaward() {
    return this.o.seaward ?? 'port';
  }
  update() {
    const crew = this.crew;
    // (someone else has her: the sailing master, src/ai/commanders/sailingMaster.js)
    if (this.o.paused?.()) {
      // (what the routine had them at dropped: the master gives his own orders; once he is done, round again)
      if (!this.paused) {
        this.paused = true;
        for (const T of crew.tasks) if (T !== this && !T.done) T.finish ? T.finish(false, 'the master has her') : (T.done = true);
        this.cur = null;
      }
      return;
    }
    this.paused = false;
    if (this.cur) {
      const [kind, arg] = this.steps[this.k];
      const T = this.cur;
      const ready = kind === 'wait' ? this.st >= arg
        : kind === 'fire' ? this.firedAll(arg) || this.st > 600
        : kind === 'beatToQuarters' ? this.ready(arg) || this.st > 600
        : T.done;
      if (!ready) return;
      this.cur = null;
      this.k = (this.k + 1) % this.steps.length;
    }
    const [kind, arg] = this.steps[this.k];
    this.st = 0;
    this.go(`${kind}${arg != null && typeof arg !== 'object' ? ` ${arg}` : ''}`);
    if (kind === 'wait') this.cur = { done: false };
    else if (kind === 'letGo' && crew.ship.anchors[arg]?.state !== 'stowed') this.cur = { done: true };
    else if (kind === 'weigh' && crew.ship.anchors[arg]?.state === 'stowed') this.cur = { done: true };
    else this.cur = crew.order(kind, typeof arg === 'object' ? null : arg, typeof arg === 'object' ? arg : {});
    this.fireT = crew.t;
  }
  ready(side) {
    const crews = Object.values(this.crew.guns).filter((gc) => gc.side === side);
    return crews.length > 0 && crews.every((gc) => gc.state === 'ready');
  }
  firedAll(side) {
    const crews = Object.values(this.crew.guns).filter((gc) => gc.side === side);
    return crews.length > 0 && crews.every((gc) => gc.fired > 0 && gc.state !== 'fire');
  }
}

