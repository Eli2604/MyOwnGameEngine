/**
 * The ferry start (FEAT-475, WP-FALKLANDS2; docs/engine/world/movie-scene.md, the start aboard the ferry): a zone's
 * walk-in start that says `aboard` (walkStart: { p, yaw, aboard: { station?, secs? } }, sim/createSimulation.js
 * sim.spawn) has you walk in on the deck of a ferry as it arrives:
 *
 *  1. 'wait': once the world's service runs (service.js stepTransit), the station: the one named, else the ferry lines'
 *     station nearest the start within `near` m. A trip is made for one of its ferries that comes in there in about
 *     `secs` s (service.js arriveAt), from as far out as this world's water allows (`edge` m and the ferry's half
 *     length inside its edge: afloat there); its old float (lying at a berth) taken off (ferryAfloat.js dropFerry).
 *     Its line's own way in leaving this place's water within `minOut` m (a harbour near the world's edge): straight in
 *     instead, from the longest clear run of `headings` round the berth over water (`depth` m) inside the edge
 *     (approachFrom); none `minOut` m long: 'none'.
 *  2. 'sailing': the next step the ferry is put afloat on its last leg, its deck a walk body (ferryAfloat.js);
 *     then 'ready': the deck and the spot on it (the rig's deck.startX/Z, facing the bow).
 *  3. the walk takes it (player/trainRide.js boardStart, each frame): you stand on the deck there, riding with it
 *     ('done'); not walking within `boardWithin` s: 'missed' (you start where the walk-in is).
 *  No such line or station, or no float within `giveUpAfter` s: 'none', and why (the walk-in on the quay as before).
 *
 * The numbers: src/files/rules/ferryStart.json. Pure: no DOM, no three.js (test/ferryStart.test.js).
 *
 *   wantAboard(w, spawn)             the start asked for (from the zone's walk-in start): w.aboard = { state: 'wait', … }
 *   pickStation(svc, at, station?)   the station: { id, name, x, z, d } or null
 *   stepAboard(sim, T)               each step after the ferries (service.js stepTransit)
 *   approachFrom(w, st, want, m, toward?)  the straight way in: { from: [x, z], run } (the longest clear run) or null
 *   aboardSpot(A)                    where you stand on the deck: { p: [x, y, z], yaw (the walk's) } in the world, or null
 */
import RULES from '../../../files/rules/ferryStart.json' with { type: 'json' };
import { arriveAt, legRunInside } from './service.js';
import { isFerryLine, ferryAfloat, dropFerry, ferryDeck } from './ferryAfloat.js';
import { fromBody } from '../../../sim/walkBodies.js';
import { groundAt } from '../../../sim/ground.js';

export const FERRY_START = RULES;

/** The start asked for: the zone's walk-in start says aboard (true, or { station, secs }). → w.aboard or null. */
export function wantAboard(w, spawn, R = RULES) {
  const a = spawn?.aboard;
  if (!w || !a) return null;
  const o = typeof a === 'object' ? a : {};
  const p = spawn.p ?? [0, 0, 0];
  w.aboard = { state: 'wait', station: typeof o.station === 'string' ? o.station : null, secs: Number.isFinite(+o.secs) && +o.secs > 0 ? +o.secs : R.secs, at: [+p[0] || 0, +p[2] || 0], t0: w.time ?? 0 };
  return w.aboard;
}

/** The ferry lines' station: the one named (if a ferry line calls there), else the nearest to at within near m. */
export function pickStation(svc, at, station = null, R = RULES) {
  let best = null;
  for (const L of svc?.lines ?? []) {
    if (!isFerryLine(L.line) || svc.voyageLines?.has(L.line.id)) continue;
    for (const q of L.st) {
      const d = Math.hypot(q.x - at[0], q.z - at[1]);
      if (station ? q.id === station : d <= R.near && (!best || d < best.d)) best = { id: q.id, name: q.name, x: q.x, z: q.z, d };
      if (station && best) return best;
    }
  }
  return best;
}

const none = (A, why) => Object.assign(A, { state: 'none', why });

/** The ferry's line speed and the way its last leg comes in (a unit [x, z] toward the berth) to station id. */
function lineIn(svc, id) {
  for (const L of svc?.lines ?? []) {
    if (!isFerryLine(L.line) || svc.voyageLines?.has(L.line.id)) continue;
    const k = L.st.findIndex((q) => q.id === id);
    if (k < 0) continue;
    const a = L.st[k > 0 ? k - 1 : Math.min(1, L.st.length - 1)], b = L.st[k];
    const d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { speed: Math.max(0.5, L.line.vehicle?.speed ?? 5), toward: [(b.x - a.x) / d, (b.z - a.z) / d] };
  }
  return null;
}

/**
 * The straight way in to station st (x, z): of R.headings ways round it, the longest run out (to want m, R.step m a
 * test) that stays m inside the world's edge over R.depth m of water (no ground known: any); ties to the one nearest
 * its line's own way in (toward). → { from: [x, z], run } or null (none past its first step).
 */
export function approachFrom(w, st, want, m, toward = null, R = RULES) {
  const S = w?.size;
  if (!S) return null;
  const inside = (x, z) => x > m && z > m && x < S[0] - m && z < S[2] - m;
  const wet = (x, z) => {
    if (!w.mat) return true;
    const g = groundAt(w, x, z);
    return !g || (g.water ?? 0) >= R.depth;
  };
  let best = null;
  for (let i = 0; i < R.headings; i++) {
    const a = (i / R.headings) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
    let run = 0;
    for (let d = R.step; d <= want + 1e-6; d += R.step) {
      const x = st.x + ux * d, z = st.z + uz * d;
      if (!inside(x, z) || (d > R.berthClear && !wet(x, z))) break;
      run = d;
    }
    if (run <= 0) continue;
    const align = toward ? -(ux * toward[0] + uz * toward[1]) : 0;
    if (!best || run > best.run + 1e-6 || (Math.abs(run - best.run) < 1e-6 && align > best.align)) best = { from: [st.x + ux * run, st.z + uz * run], run, align };
  }
  return best && { from: best.from, run: best.run };
}

/** Each step after the ferries (see the head of the file). */
export function stepAboard(sim, T, R = RULES) {
  const w = sim.world;
  if (!w.aboard && sim.spawn?.aboard && !sim.aboardAsked) {
    sim.aboardAsked = true;
    wantAboard(w, sim.spawn, R);
  }
  const A = w.aboard;
  if (!A || !T?.svc) return A ?? null;
  const now = w.time ?? 0;
  if (A.state === 'wait') {
    const st = pickStation(T.svc, A.at, A.station, R);
    if (!st) return none(A, A.station ? `no ferry line calls at ${A.station}` : `no ferry station within ${R.near} m of the walk-in`);
    const F = ferryAfloat();
    const m = R.edge + F.length / 2;
    const S = w.size;
    const inside = (x, z) => !!S && x > m && z > m && x < S[0] - m && z < S[2] - m;
    // (its line's way in first; out of this place's water within minOut m: straight in over its water instead)
    const LI = lineIn(T.svc, st.id);
    let from = null;
    if (LI) {
      const want = A.secs * LI.speed;
      const viaLine = legRunInside(T.svc, st.id, want, inside, R.step);
      if (viaLine < Math.min(want, R.minOut)) {
        const ap = approachFrom(w, st, want, m, LI.toward, R);
        if (!ap || ap.run < Math.min(want, R.minOut)) return none(A, `no ferry can come in to ${st.name} on this place's water (${Math.round(Math.max(viaLine, ap?.run ?? 0))} m clear, ${R.minOut} m wanted)`);
        from = ap.from;
      }
    }
    const got = arriveAt(T.svc, st.id, { secs: A.secs, inside, from });
    if (!got) return none(A, `no ferry can come in to ${st.name} on this place's water`);
    if (from) A.straightIn = { from: from.map((v) => Math.round(v * 10) / 10), run: Math.round(got.len - got.s) };
    dropFerry(T, got.vehicle);
    Object.assign(A, { state: 'sailing', station: st.id, stationName: st.name, vehicle: got.vehicle, eta: got.secs, t1: now });
    return A;
  }
  if (A.state === 'sailing') {
    const deck = ferryDeck(T, A.vehicle);
    if (deck) Object.assign(A, { state: 'ready', body: deck, local: deck.start.slice(), t2: now, say: R.say.replace('{station}', A.stationName ?? A.station) });
    else if (now - A.t1 > R.giveUpAfter) none(A, 'the ferry was not put afloat (out of this place\'s water, or the clock running fast)');
    return A;
  }
  if (A.state === 'ready') {
    if (!w.walkBodies?.includes(A.body)) none(A, 'the ferry left this place\'s water');
    else if (now - A.t2 > R.boardWithin) Object.assign(A, { state: 'missed' });
  }
  return A;
}

/** Where you stand on its deck now, in the world, and the walk's yaw facing its bow (its forward is −z turned by yaw). */
export function aboardSpot(A) {
  const b = A?.body;
  if (!b || !A.local) return null;
  const p = fromBody(b, A.local[0], A.local[1], A.local[2]);
  return { p, yaw: (b.yaw ?? 0) - Math.PI / 2 };
}
