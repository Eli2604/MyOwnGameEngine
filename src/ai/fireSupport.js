import { sideOf } from './sides.js';
import { radioPeers } from './comms.js';
import { throwCanister } from '../sim/gas.js';
import { shoot } from '../sim/wounds.js';
import { vehicleSide } from './vehicleSides.js';
import { designate, stepLaserMarks, endMark } from './laserMark.js';
import { ARTILLERY, batteryOf, artilleryRound } from './artillery.js';
import { simRandom } from '../sim/rng.js';

/**
 * Closing in, cornering, and calling fire on it (either side). Over the squad AI (ai/squad.js),
 * the radio (ai/comms.js: who hears whom; sq.say on the net: render/subtitles show it), the
 * command (ai/intel.js) and the supporting units of the world.
 *
 *  - The report (stepCornered): a team with its enemy in sight, close (CORNER.close m) and either
 *    hemmed in (its ways out blocked: walls round it, CORNER.blocked of 8 directions, or friendly
 *    teams on its other sides) or outnumbered by them, reports it on the radio to all stations:
 *    "All stations, Alpha: enemy cornered, grid 0412 0386, two men, heading north-east, closing
 *    in" (its last words by how far off the team still is: closing). Once a contact (a man not
 *    reported yet calls it again, not within CORNER.again s of the last).
 *  - The cordon: the other teams of its side on the net and not in a fight of their own answer and
 *    move to cut off its ways out: each to a point on the far side of the enemy from the reporting
 *    team (spread round it), ai/squad.js applyOrder 'flank'.
 *  - Fire support (requestSupport): the leader calls it, either through the command (an air
 *    strike: a helicopter's gun run, rockets from where it is; or a jet's strike out of the sky,
 *    a flight tasked if the world has one: ai/flight.js order 'engage') or straight to a unit near
 *    (a sniper of its side: an aimed shot from where he lies; a tank crewed by its side: its gun
 *    laid on the mark and HE fired, ai/tankCrew.js fireMission). The target marked (smoke thrown
 *    at it within throwing range, else a laser held on it by the caller: ai/laserMark.js, the
 *    strike then follows the dot and is called off if the mark is lost; else a grid reference),
 *    the unit acknowledges with its ETA, and strikes when it is up.
 *  - Danger close: before it strikes, every man of the caller's side within its danger radius of
 *    the mark (SUPPORT[kind].danger) is pulled back out of it; it strikes only once they are clear
 *    (or it is called off: "check fire", the mission dropped).
 *
 *   stepCornered(sim, squads)            reports, cordons, and the leader's call for support
 *   requestSupport(sim, sq, p, kind)     a fire mission: 'heli' | 'jet' | 'sniper' | 'tank' | 'artillery'
 *                                        (the command's own guns: ai/artillery.js, also called from the post)
 *   stepSupport(sim, dt)                 the missions under way (ETA, danger close, the strike)
 */
export const CORNER = { close: 45, blocked: 5, probe: 6, far: 20, near: 8, again: 30 };
/**
 * What the team is doing about it, by how far off it still is (m): far off (over CORNER.far) the
 * distance and "moving up"; nearer "closing in"; on top of it (under CORNER.near) "going in".
 * ("closing in" with the team still 28 m out read as said too soon.)
 */
export const closing = (d) => (d > CORNER.far ? `${Math.round(d)} metres out, moving up` : d < CORNER.near ? 'going in' : 'closing in');
export const SUPPORT = {
  heli: { eta: 18, danger: 30, via: 'command', label: 'gun run' },
  jet: { eta: 25, danger: 70, via: 'command', label: 'air strike' },
  sniper: { eta: 4, danger: 2, via: 'direct', label: 'overwatch shot' },
  tank: { eta: 8, danger: 18, via: 'direct', label: 'fire mission' },
  // the command post's own guns (ai/artillery.js ARTILLERY: their eta and danger radius by mortars or howitzers)
  artillery: { eta: 22, danger: 50, via: 'command', label: 'fire mission' },
};
const BEARING = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const cen = (l) => l.reduce((c, q) => [c[0] + q.p[0] / l.length, c[1] + q.p[1] / l.length, c[2] + q.p[2] / l.length], [0, 0, 0]);
/** A grid reference (1 m: four figures each way, the world's x then its z north-up). */
export const gridRef = (p) => `${String(Math.max(0, Math.round(p[0]))).padStart(4, '0')} ${String(Math.max(0, Math.round(p[2]))).padStart(4, '0')}`;
const heading = (v) => (Math.hypot(v[0], v[2]) < 0.3 ? 'static' : `heading ${BEARING[((Math.round(Math.atan2(v[0], -v[2]) / (Math.PI / 4)) % 8) + 8) % 8]}`);

/** Of 8 ways out of p, how many are blocked within CORNER.probe m (host.solid at chest height). */
export function waysBlocked(solid, p) {
  let n = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    for (let s = 0.75; s <= CORNER.probe; s += 0.75)
      if (solid(p[0] + Math.cos(a) * s, (p[1] ?? 0) + 1.2, p[2] + Math.sin(a) * s)) {
        n++;
        break;
      }
  }
  return n;
}

export function stepCornered(sim, squads) {
  const w = sim.world;
  for (const sq of squads ?? []) {
    const seen = (sq.seen ?? []).filter((h) => !h.dead && h.p);
    const al = sq.members().filter((m) => !m.dead && !m.down);
    if (!seen.length || !al.length) continue;
    const c = cen(al), E = cen(seen);
    if (d2(c, E) > CORNER.close) continue;
    const solid = sq.host.solid ?? (() => false);
    const blocked = waysBlocked(solid, E);
    const friends = (sq.host.peers?.() ?? []).filter((p) => p !== sq && sideOf(p) === sideOf(sq) && p.members().some((m) => !m.dead && d2(m.p, E) < CORNER.close));
    const cornered = blocked >= CORNER.blocked || friends.length > 0;
    const outnumbering = al.length >= 2 * seen.length;
    if (!cornered && !outnumbering) continue;
    // (once a contact: again only for a man not reported yet, not when one of them drops out of
    // sight and comes back into it, which made a new list of names each time and the call again)
    const names = seen.map((h, k) => h.name ?? h.unit ?? `enemy ${k}`);
    const told = (sq.cornerTold ??= new Set());
    if (names.every((n) => told.has(n))) continue;
    if ((w.time ?? 0) - (sq.cornerT ?? -Infinity) < CORNER.again && told.size) {
      names.forEach((n) => told.add(n));
      continue;
    }
    names.forEach((n) => told.add(n));
    sq.cornerT = w.time ?? 0;
    sq.cornerReported = names.join('|');
    const v = seen[0].vel ?? (seen[0].lastP ? [seen[0].p[0] - seen[0].lastP[0], 0, seen[0].p[2] - seen[0].lastP[2]] : [0, 0, 0]);
    const text = `All stations, ${sq.unit}: enemy ${cornered ? 'cornered' : 'outnumbered'}, grid ${gridRef(E)}, ${NUM[seen.length] ?? seen.length} ${seen.length > 1 ? 'men' : 'man'}, ${heading(v)}, ${closing(d2(c, E))}`;
    const lead = sq.radioMan?.() ?? al[0];
    sq.say?.(lead, text, 'contact');
    (w.events ??= []).push({ type: 'cornered', pos: E.slice(), time: w.time ?? 0, name: sq.unit, text, cornered, blocked });
    sq.lastCornerText = text;
    cordon(sim, sq, E, c);
    // the leader's call for support: the best unit at hand (direct first, then the command's air)
    const kind = sq.host.supportWanted ?? pickSupport(sim, sq, E);
    if (kind) requestSupport(sim, sq, E, kind);
  }
}

/** The other teams of its side on the net, not in a fight: to the enemy's far side, round it. */
function cordon(sim, sq, E, from) {
  const peers = (radioPeers(sq) ?? []).filter((p) => p !== sq && sideOf(p) === sideOf(sq) && !p.threat && p.members().some((m) => !m.dead));
  const ax = E[0] - from[0], az = E[2] - from[2], L = Math.hypot(ax, az) || 1;
  peers.forEach((p, i) => {
    // (behind it, and either side of behind it: its ways out)
    const a = Math.atan2(az, ax) + (i - (peers.length - 1) / 2) * 0.9;
    const r = 18;
    const to = [E[0] + Math.cos(a) * r, E[1], E[2] + Math.sin(a) * r];
    const at = sq.time + 0.4 + i * 3;
    (p.radioQueue ??= []).push({ at: (p.time ?? 0) + 3 + i * 3, text: `${sq.unit}, ${p.unit}, moving to cut off, ${BEARING[((Math.round(Math.atan2(to[0] - E[0], -(to[2] - E[2])) / (Math.PI / 4)) % 8) + 8) % 8]} of the enemy`, kind: 'reply', order: { kind: 'flank', to } });
    p.cordon = { to, E: E.slice(), t: at };
  });
  void L;
}

/** What support there is for sq near E: a sniper or a tank of its side first, else the air. */
export function pickSupport(sim, sq, E) {
  if (findSniper(sim, sq, E)) return 'sniper';
  if (findTank(sim, sq, E)) return 'tank';
  const w = sim.world;
  if ((w.helis ?? []).some((h) => h.ai && !h.ai.crashed && sideOf(h.ai) === sideOf(sq))) return 'heli';
  if (batteryOf(w, sideOf(sq), E)) return 'artillery';
  if (sq.host.airSupport !== false && w.commandPost !== undefined) return 'jet';
  return null;
}
function findSniper(sim, sq, E) {
  const side = sideOf(sq);
  return (sim.world.enemies ?? []).find((m) => !m.dead && !m.down && sideOf(m) === side && (m.primary === 'marksman' || m.kit?.primary === 'marksman' || m.sniper) && d2(m.p, E) < 300 && d2(m.p, E) > 10) ?? null;
}
function findTank(sim, sq, E) {
  const side = sideOf(sq);
  return (sim.world.cars ?? []).find((c) => c.td && !c.dead && !c.armsWreck && vehicleSide(c) === side && c.seats.some((s) => s.drive && s.who) && d2([c.x, 0, c.z], E) < 1500 && d2([c.x, 0, c.z], E) > 20) ?? null;
}

/**
 * opts (ai/laserMark.js markTarget): laser (a mark already held on the target: the mission follows
 * it), by (the man calling), describe (what the target is, said after its grid).
 */
export function requestSupport(sim, sq, p, kind, opts = {}) {
  const w = sim.world;
  const S = SUPPORT[kind];
  if (!S) return null;
  const al = sq.members().filter((m) => !m.dead);
  const lead = opts.by ?? sq.radioMan?.() ?? al[0];
  const unit = kind === 'sniper' ? findSniper(sim, sq, p) : kind === 'tank' ? findTank(sim, sq, p) : null;
  if ((kind === 'sniper' || kind === 'tank') && !unit) return null;
  const battery = kind === 'artillery' ? batteryOf(w, sideOf(sq), p) : null;
  if (kind === 'artillery' && !battery) return null;
  const A = battery ? ARTILLERY[battery.artillery] : null;
  // the mark: smoke at it within a throw, else a laser on it, else its grid
  const near = lead && d2(lead.p, p) < 30;
  let mark = opts.laser ? 'laser' : near ? 'smoke' : lead?.kit?.laser !== false && lead ? 'laser' : 'grid';
  if (mark === 'smoke') throwCanister(w, 'smoke', [p[0], p[1] + 0.3, p[2]], [0, 0, 0], lead, { fuse: 0, color: [0.85, 0.2, 0.15] });
  // a laser held on it (ai/laserMark.js): on the enemy nearest the point, so the dot goes with him;
  // no line of sight to it from where the caller is: its grid only
  let laser = opts.laser ?? null;
  if (mark === 'laser' && !laser) {
    const side = sideOf(sq);
    const tgt = (w.enemies ?? []).filter((h) => !h.dead && h.p && sideOf(h) !== side && d2(h.p, p) < 6).sort((a, b) => d2(a.p, p) - d2(b.p, p))[0];
    laser = designate(sim, sq, lead, tgt ?? p.slice());
    if (!laser) mark = 'grid';
  }
  const callsign = A ? A.callsign : kind === 'heli' ? 'Viper' : kind === 'jet' ? 'Hammer' : kind === 'tank' ? 'Steel' : 'Hawk';
  const how = (opts.describe ? opts.describe + ', ' : '') + (mark === 'smoke' ? 'marked by red smoke' : mark === 'laser' ? 'laser on' : 'grid');
  const call = S.via === 'command'
    ? `Command, ${sq.unit}: request ${S.label}, grid ${gridRef(p)}, ${how}, danger close ${A?.danger ?? S.danger} metres`
    : `${callsign}, ${sq.unit}: ${S.label}, grid ${gridRef(p)}, ${how}`;
  sq.say?.(lead, call, 'order');
  const M = { kind, sq, p: p.slice(), mark, unit, callsign, t0: w.time ?? 0, eta: (w.time ?? 0) + (sq.host.supportEta?.[kind] ?? A?.eta ?? S.eta), phase: 'inbound', shots: 0, laser, ...(A ? { battery, guns: battery.artillery, rounds: Math.min(battery.ammo, A.rounds), danger: A.danger } : {}) };
  if (laser) {
    laser.mission = M;
    laser.until = Math.max(laser.until, M.eta + 40);
  }
  (w.fireMissions ??= []).push(M);
  const ack = S.via === 'command' ? `${sq.unit}, Command: ${S.label} approved, ${callsign} inbound, ETA ${Math.round(M.eta - M.t0)} seconds` : `${sq.unit}, ${callsign}: copy, ${S.label}, ETA ${Math.round(M.eta - M.t0)} seconds`;
  (sq.radioQueue ??= []).push({ at: (sq.time ?? 0) + 2.5, text: ack, kind: 'reply' });
  (w.events ??= []).push({ type: 'supportRequested', pos: p.slice(), time: w.time ?? 0, name: sq.unit, kind, mark, call, ack });
  // a real unit tasked with it where there is one
  if (kind === 'tank') (unit.td.fireMission = { p: p.slice(), rounds: 2, due: M.eta, mission: M });
  if (kind === 'jet') for (const F of w.flights ?? []) if (F.ai?.order && sideOf(F.ai) === sideOf(sq)) F.ai.order('engage', { target: p.slice() });
  return M;
}

/** The missions under way: inbound (ETA), danger close cleared, the strike. */
export function stepSupport(sim, dt) {
  const w = sim.world;
  // the laser marks: the dot on its target, the missions' aim with it; a mark lost calls its mission off
  stepLaserMarks(sim, dt);
  if (!w.fireMissions?.length) return;
  const now = w.time ?? 0;
  const keep = [];
  for (const M of w.fireMissions) {
    const S = SUPPORT[M.kind];
    if (M.off) {
      M.done = true; // (its mark went off: ai/laserMark.js endMark has called it off)
      continue;
    }
    const side = sideOf(M.sq);
    // danger close: his side's men within its radius pulled back out of it
    const danger = M.danger ?? S.danger;
    const close = (w.enemies ?? []).filter((m) => !m.dead && sideOf(m) === side && d2(m.p, M.p) < danger && !(M.kind === 'tank' && M.unit?.seats?.some((s) => s.who === m)));
    for (const m of close) {
      if (m.dangerClose === M) continue;
      m.dangerClose = M;
      const v = [m.p[0] - M.p[0], 0, m.p[2] - M.p[2]];
      const L = Math.hypot(v[0], v[2]) || 1;
      const to = [M.p[0] + (v[0] / L) * (danger + 6), m.p[1], M.p[2] + (v[2] / L) * (danger + 6)];
      const sq = (M.sq.host.peers?.() ?? [M.sq]).find((q) => q.members().includes(m)) ?? M.sq;
      if (sq.follow && sq.route) sq.follow(m, sq.route(m.p, to, m, { links: true }), 'run', (q) => (q.arrived = true));
      else m.p = to; // (no squad to move him: put out of it)
    }
    if (close.length && M.phase === 'inbound' && !M.warned) {
      M.warned = true;
      M.sq.say?.(M.sq.radioMan?.() ?? M.sq.members()[0], `${M.sq.unit}: danger close, pulling back`, 'order');
    }
    if (now < M.eta) {
      keep.push(M);
      continue;
    }
    if (close.length) {
      // not clear yet: it waits (30 s at most, then it is called off)
      if (now - M.eta > 30) {
        M.sq.say?.(M.sq.radioMan?.() ?? M.sq.members()[0], `${M.callsign}, ${M.sq.unit}: check fire, check fire`, 'order');
        (w.events ??= []).push({ type: 'supportAborted', pos: M.p.slice(), time: now, name: M.sq.unit, kind: M.kind, why: 'danger close' });
        M.done = true;
        if (M.laser) endMark(sim, M.laser, 'struck');
        continue;
      }
      keep.push(M);
      continue;
    }
    if (strike(sim, M, dt)) keep.push(M);
    else M.done = true;
  }
  w.fireMissions = keep;
}

/** The strike itself (true while it goes on). */
function strike(sim, M, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  if (M.phase === 'inbound') {
    M.phase = 'striking';
    M.at = now;
    (w.events ??= []).push({ type: 'supportStrike', pos: M.p.slice(), time: now, name: M.callsign, kind: M.kind });
    M.sq.say?.(M.sq.radioMan?.() ?? M.sq.members()[0], `${M.sq.unit}, ${M.callsign}: ${M.kind === 'sniper' ? 'on target, sending' : M.kind === 'tank' ? 'on the way' : M.kind === 'artillery' ? 'shot, over' : 'in hot'}`, 'reply');
  }
  if (M.kind === 'sniper') {
    const m = M.unit;
    const tgt = (w.enemies ?? []).filter((h) => !h.dead && sideOf(h) !== sideOf(M.sq) && d2(h.p, M.p) < 6).sort((a, b) => d2(a.p, M.p) - d2(b.p, M.p))[0];
    if (m && tgt && !m.dead && M.shots < 2 && now - (M.lastShot ?? -9) > 1.5) {
      const from = [m.p[0], m.p[1] + 1.4, m.p[2]], at = [tgt.p[0], tgt.p[1] + 1.3, tgt.p[2]];
      m.yaw = Math.atan2(at[0] - from[0], at[2] - from[2]);
      shoot(sim, from, [at[0] - from[0], at[1] - from[1], at[2] - from[2]], { shooter: m, range: 400, weapon: 'marksman' });
      M.shots++;
      M.lastShot = now;
      (w.events ??= []).push({ type: 'supportShot', pos: at, time: now, name: M.callsign, kind: 'sniper' });
    }
    return M.shots < 2 && !!tgt && now - M.at < 6;
  }
  // the command's guns (ai/artillery.js): a round every few seconds, plunging onto the point
  if (M.kind === 'artillery') return artilleryRound(sim, M);
  if (M.kind === 'tank') {
    // its crew lay and fire (ai/tankCrew.js fireMission): done once its rounds are out
    const fm = M.unit?.td?.fireMission;
    return !!fm && fm.mission === M && now - M.at < 30;
  }
  // the air: rockets in a ripple onto the mark (the heli from where it is; the jet out of the sky)
  const n = M.kind === 'jet' ? 4 : 6;
  if (M.shots >= n) return false;
  if (now - (M.lastShot ?? -9) < (M.kind === 'jet' ? 0.25 : 0.18)) return true;
  const heli = M.kind === 'heli' ? (w.helis ?? []).find((h) => h.ai && !h.ai.crashed && sideOf(h.ai) === sideOf(M.sq)) : null;
  const src = heli?.ai?.p ?? (M.kind === 'jet' ? [M.p[0] - 260, M.p[1] + 160, M.p[2] - 90] : [M.p[0] - 140, M.p[1] + 60, M.p[2]]);
  const spread = 2.5;
  const aim = [M.p[0] + (simRandom() - 0.5) * spread, M.p[1], M.p[2] + (simRandom() - 0.5) * spread];
  const v = [aim[0] - src[0], aim[1] - src[1], aim[2] - src[2]];
  const L = Math.hypot(...v) || 1;
  const speed = 160;
  // (the rocket's flight: straight at it; its motor makes up what gravity takes over the run)
  const t = L / speed;
  const vel = [(v[0] / L) * speed, (v[1] / L) * speed + 0.5 * 9.81 * t, (v[2] / L) * speed];
  sim.fireRocket?.(src, vel, M.kind === 'jet' ? 4e6 : 1.5e6);
  const g = w.projectiles?.[w.projectiles.length - 1];
  if (g) (g.burn = 0), (g.support = M.kind); // (no motor: a ballistic run, sim/explosions.js)
  M.shots++;
  M.lastShot = now;
  return true;
}
