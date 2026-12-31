import { sideOf } from './sides.js';
import { ROUND_MASS, roundImpulse, trailRecoil } from '../sim/reaction.js';
import { simRandom } from '../sim/rng.js';
import { tuned } from '../rig/rigTuning.js';
import { liveMunitions, flightSpec } from '../rig/munitions.js';

/**
 * The command's own artillery (PLAN1 §7): the guns of a command post (library/models/commandPost.json
 * `artillery`: mortars or howitzers, off the map behind it, `ammo` rounds with them). A fire mission on
 * a point is called from the post itself (callArtillery: the command's screen, a test, a story action)
 * or by one of its teams through the command (ai/fireSupport.js requestSupport 'artillery', picked when
 * the side has guns in range and no sniper or tank of its own near). Either way it is a mission of
 * ai/fireSupport.js: inbound for the guns' time of flight, danger close cleared (its men pulled out of
 * the radius), then the rounds fall: the existing ordnance (sim.fireRocket with its motor off: a ballistic
 * shell, its blast sim/explosions.js explode), plunging onto the point from up-range, spread round it.
 *
 *   ARTILLERY                          the guns: eta (s), danger (m), rounds a mission, gap (s between
 *                                      rounds), shell (its munition), spread (m), range (m), fall (s of flight)
 *   SHELLS                             their shells (munitions: mass, calibre, v0, charge; game.he their blast, J)
 *   shellOf(A)                         a battery's shell, flat (rig/munitions.js flightSpec: v0, he …)
 *   batteryOf(w, side, p?)             the side's command post with guns that can reach p (and rounds left)
 *   callArtillery(sim, side, p, opts)  a fire mission from the command post: the mission, or null
 *   artilleryRound(sim, M)             one round onto the mission's point (ai/fireSupport.js strike)
 */
// their numbers: public/examples/rigs/artillery.rig.json, rig artillery's tuning 'mortars.*', 'howitzers.*' (FEAT-243;
// live: the Rig workbench's Tuning); their shells its munitions (live: the Rig workbench's Munitions)
export const ARTILLERY = {
  mortars: tuned('artillery#artillery', {}, { group: 'mortars' }),
  howitzers: tuned('artillery#artillery', {}, { group: 'howitzers' }),
};
export const SHELLS = liveMunitions('artillery#artillery');
export const shellOf = (A) => flightSpec(SHELLS[A?.shell] ?? SHELLS.mortar);
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const gridRef = (p) => `${String(Math.max(0, Math.round(p[0]))).padStart(4, '0')} ${String(Math.max(0, Math.round(p[2]))).padStart(4, '0')}`;

/** The side's command post whose guns reach p (rounds left); null if none. */
export function batteryOf(w, side, p = null) {
  for (const cp of w.commandPosts ?? []) {
    const A = ARTILLERY[cp.artillery];
    if (!A || cp.side !== side || cp.destroyed || (cp.ammo ?? 0) <= 0) continue;
    if (p && d2(cp.p, p) > A.range) continue;
    return cp;
  }
  return null;
}

/**
 * The command as the caller of its own mission: what ai/fireSupport.js stepSupport reads of a team
 * (its side, its name on the net, its peers to pull back out of the danger radius, its radio).
 */
function commandCaller(sim, side) {
  const w = sim.world;
  return {
    unit: 'Command',
    side,
    command: true,
    time: w.time ?? 0,
    radioQueue: [],
    members: () => [],
    host: { side, peers: () => (sim.squads ?? []).filter((q) => sideOf(q.host ?? q) === side) },
    say: (m, text, kind) => (w.events ??= []).push({ type: 'commandRadio', time: w.time ?? 0, name: 'Command', side, text, kind }),
  };
}

/**
 * A fire mission from the command post on p: opts.rounds (default the guns'), opts.describe (what the
 * target is). Returns the mission (in w.fireMissions, run by ai/fireSupport.js stepSupport), or null
 * (no guns of that side, out of range, or no rounds left).
 */
export function callArtillery(sim, side, p, opts = {}) {
  const w = sim.world;
  const cp = batteryOf(w, side, p);
  if (!cp) return null;
  const A = ARTILLERY[cp.artillery];
  const sq = opts.by ?? commandCaller(sim, side);
  const rounds = Math.max(1, Math.min(cp.ammo, opts.rounds ?? A.rounds));
  const now = w.time ?? 0;
  const M = { kind: 'artillery', sq, p: p.slice(), mark: 'grid', unit: cp, battery: cp, guns: cp.artillery, callsign: A.callsign, t0: now, eta: now + (opts.eta ?? A.eta), phase: 'inbound', shots: 0, rounds, danger: A.danger, laser: null };
  (w.fireMissions ??= []).push(M);
  const call = `${A.callsign}, Command: fire mission, grid ${gridRef(p)}${opts.describe ? ', ' + opts.describe : ''}, ${rounds} rounds HE, danger close ${A.danger} metres`;
  const ack = `Command, ${A.callsign}: ${rounds} rounds HE, shot over, splash in ${Math.round(M.eta - now)} seconds`;
  sq.say?.(null, call, 'order');
  (w.events ??= []).push({ type: 'supportRequested', pos: p.slice(), time: now, name: sq.unit, kind: 'artillery', mark: 'grid', call, ack });
  (w.events ??= []).push({ type: 'commandRadio', time: now + 2, name: A.callsign, side, text: ack, kind: 'reply' });
  return M;
}

/**
 * One round onto the mission's point (true while there are more to come): every A.gap s, from up-range
 * of the point (the post's side of it) high over the world, falling for A.fall s onto a spot spread
 * round it. A round out of the guns' ammunition.
 */
export function artilleryRound(sim, M) {
  const w = sim.world;
  const now = w.time ?? 0;
  const A = ARTILLERY[M.guns] ?? ARTILLERY.mortars;
  const cp = M.battery;
  if (M.shots >= M.rounds || (cp && cp.ammo <= 0)) return false;
  if (now - (M.lastShot ?? -99) < A.gap) return true;
  const rnd = M.rand ?? simRandom;
  const ang = rnd() * Math.PI * 2, r = A.spread * Math.sqrt(rnd());
  const aim = [M.p[0] + Math.cos(ang) * r, M.p[1], M.p[2] + Math.sin(ang) * r];
  // (up-range: from the point towards the post, on beyond it; plunging, ~60° down)
  const back = cp?.p ? [cp.p[0] - M.p[0], cp.p[2] - M.p[2]] : [-1, 0];
  const L = Math.hypot(back[0], back[1]) || 1;
  const T = A.fall, G = 9.81;
  const src = [aim[0] + (back[0] / L) * 260, aim[1] + 420, aim[2] + (back[1] / L) * 260];
  const vel = [(aim[0] - src[0]) / T, (aim[1] - src[1] + 0.5 * G * T * T) / T, (aim[2] - src[2]) / T];
  sim.fireRocket?.(src, vel, shellOf(A).he);
  const g = w.projectiles?.[w.projectiles.length - 1];
  if (g) (g.burn = 0), (g.support = 'artillery'), (g.shell = true); // (no motor: a shell, ballistic)
  M.shots++;
  M.lastShot = now;
  if (cp) cp.ammo--;
  // the gun's reaction (sim/reaction.js trailRecoil: the round's momentum back; the barrel runs
  // back on its recoil system, the piece slides on its trail by what its spade does not hold)
  if (cp) {
    const RM = ROUND_MASS[M.guns] ?? ROUND_MASS.mortars;
    const piece = (cp.gunPiece ??= M.guns === 'howitzers' ? { mass: 6900, recoilMass: 2600, stroke: 1.3, spadeGrip: 3.5e5, trail: 4.5, trunnionH: 1.4 } : { mass: 300, recoilMass: 150, stroke: 0.15, spadeGrip: 4e5, trail: 0.6, trunnionH: 0.4 });
    cp.gunKick = { ...trailRecoil(piece, roundImpulse(RM)), t: now };
  }
  (w.events ??= []).push({ type: 'supportShot', pos: aim, time: now, name: M.callsign, kind: 'artillery' });
  return M.shots < M.rounds;
}
