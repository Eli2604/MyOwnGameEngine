import { damageOf } from '../core/shipDamage.js';
import { startFire, SHIPFIRE } from './shipFire.js';
import { DECK_Y, halfBreadth, railY } from './frigateLayout.js';
import { spread, tearSail, sailNet, readTorn } from './sails.js';
import { blow, outcome } from '../../sim/injury.js';
import { shipPosts } from '../../ai/crewSkills.js';
import { LINE_KINDS, haulLine, pullLine, igniteNet, stepNetFire } from '../../sim/lines.js';

/**
 * A ship damaged piece by piece (PLAN3 DG), on top of src/vehicles/core/shipDamage.js (her hull's soundness,
 * the holes and the sea through them, a mast shot over the side, the sails torn) and
 * src/vehicles/water/shipFire.js (a fire on her deck, fought by her men): her rigging line by line, her masts
 * by the load on them, her sails by what is left of them, her rudder, her gear and load, the
 * wreckage alongside, her carpenter's party. Kept cheap: numbers on her ship and F, no new
 * simulation; what it changes, her ship's own step feels (src/vehicles/water/frigateSim.js: a sail's s.keep,
 * ship.rudderK, ship.partLoads).
 *
 *  - Lines (ship.parted: id → { by, t }): cut by a blade (cutLine), parted by a ball passing within
 *    PARTS.shotR of one (src/vehicles/core/shipDamage.js rigStruck → shotThroughLines), by an arrow within
 *    PARTS.arrowR (a chance), burnt through by a sail burning on them, or snapped by overload (its
 *    tension, src/vehicles/water/rigging.js, or its sail's pull: near the eye an engine line of its hemp
 *    (sim/lines.js LINE_KINDS.hemp_<kind>, haulLine) hauled by that load parts when it passes its
 *    breaking load, chafe and all; far off the estimate over that load for PARTS.overT s). What goes with it: a sheet or a tack parted, its sail flogs
 *    (it draws PARTS.flog of its pull, and a flogging sail in a breeze tears itself to rags); a
 *    brace, the yard swings and the sail draws less (PARTS.brace); a halyard or the jeers, the yard
 *    comes down on the cap and the sail cannot be set; a shroud, a backstay or a stay, its mast held
 *    the less (below).
 *  - Masts: each held in bending by its spar and its standing rigging (PARTS.mastM N·m about the
 *    deck, all of it up); the weather shrouds' and the stays' share left of it (support): the load
 *    on it the sails' pull × their height over the deck. Over what it holds for PARTS.overT s (too
 *    much sail in a gale, the weather shrouds shot away) it breaks: it goes over the side to
 *    leeward (ship.mastFall: its fall, drawn by render/shipWreckage.js), its sails and the lines up
 *    to it with it; three round shot in it do the same (shipDamage.js rigStruck). The sails over its
 *    cap (its topmast's) pull it about the cap (PARTS.topM): over that, they blow out of their
 *    bolt-ropes (shot away: tatters).
 *  - The wreckage alongside (F.wreckage): the fallen mast in the water, held by its rigging: its
 *    weight on that side (she lists to it) and its drag (she slows and her head swings to it),
 *    until her men cut it away (her carpenter's party with axes, PARTS.cutAway s × their skill).
 *  - Sails: holed or torn, a breeze over PARTS.split Pa splits them further; over PARTS.blowOut Pa
 *    for PARTS.overT s they blow out; burning (q.burn 0..1: a fire in her rigging, a fire arrow,
 *    the sail below): the canvas going at PARTS.burn (more in a wind), what is burnt drawing
 *    nothing; past PARTS.spreadUp the sail over it catches, past 0.5 burning scraps fall onto the
 *    deck under it (a fire there), past 0.8 its sheets and halyard burn through; burnt out it is
 *    gone (shot away, burnt: its tatters).
 *  - Her deck's fires (shipFire.js F.fires) spread: one over PARTS.fireSpread m across sets the
 *    planking downwind of it alight every PARTS.spreadT s; burning PARTS.throughT s on her upper
 *    deck it burns through to the gun deck under it; on her gun deck with a load that burns (rum,
 *    cloth, oil) it grows the faster.
 *  - Her rudder (D.rudder 1 → 0: shot at her stern under her counter, shipDamage.js): it goes over
 *    only that far (ship.rudderK), gone she cannot be steered.
 *  - Her gear and load (F.load: { cargo: { kind, kg }, powder, shot } kg; the standard her lines were
 *    drawn for, LOAD_STD, is in her hull's weight): more weighs her down, less lifts her; a cargo
 *    unsecured shifts to her low side heeled over PARTS.shiftAt (and stays there: she lists);
 *    each gun fired takes its charge and its ball; her magazine blows up only with powder in it,
 *    as hard as the powder in it (shipFire.js).
 *  - Her carpenter's party (F.damageControl, or a crew rated by skill: ai/crewSkills.js): every
 *    PARTS.plugT s (× their skill) a hole plugged, the lowest first; every PARTS.spliceT s a line
 *    spliced (sheets and halyards first); the wreckage cut away.
 *
 *   stepShipParts(sim, F, dt)       each step under way (src/vehicles/water/frigateWorld.js)
 *   cutLine(sim, F, id, by)         a line parted ('blade', 'shot', 'arrow', 'fire', 'overload')
 *   shotThroughLines(sim, F, a, b)  a ball's way a → b (her frame): the lines it parts
 *   igniteSail(sim, F, id, why)     a sail set burning
 *   dropMast(sim, F, id, why)       a mast broken and over the side
 *   arrowAboard(sim, F, p, g)       an arrow at p (world): a sail, a man, a line, her deck; true if it struck
 *   partsState(F)                   what is left of her, piece by piece (for a test, the inspector)
 */
export const PARTS = {
  // (each line's breaking load: its hemp's, the engine's: sim/lines.js RIG_HEMP)
  breakN: (kind) => LINE_KINDS[`hemp_${kind}`]?.breakN ?? 0,
  shotR: 0.35, arrowR: 0.1, arrowCut: 0.25,
  overT: 1.5, mastT: 4, // s over its strength: a line, a sail; a mast (a gust's peak and a wave's roll it rides out)
  flog: 0.15, brace: 0.6,
  mastM: { fore: 5.6e6, main: 6.0e6, mizzen: 2.2e6 },
  topM: { fore: 0.5e6, main: 0.7e6, mizzen: 0.25e6 },
  split: 160, blowOut: 650,
  burn: 0.012, burnWind: 0.0016, spreadUp: 0.35,
  fireSpread: 2.2, spreadT: 8, throughT: 50,
  cargoFire: { rum: 0.02, oil: 0.03, cloth: 0.012, timber: 0.006, grain: 0.004, none: 0 },
  shiftAt: 0.26, shiftMax: 2.2,
  cutAway: 45, plugT: 40, spliceT: 20,
  wreckW: 6e4, wreckCdA: 9, // N: the wreckage hanging on her chains (spars, yards, sails soaked, half afloat); m²: its drag
  arrowDeck: 0.4,
  blastR: 2.5, blastMast: 2e7, // m a megajoule's blast reaches into her rig; J that breaks a mast at its foot
};
/** The load her lines were drawn for (in her hull's weight already), kg. */
export const LOAD_STD = { cargo: 0, powder: 6000, shot: 30000 };
const G = 9.81;
const LINE_SAIL = /^(\w+?)\.(sheet|tack|halyard|throatHalyard|peakHalyard|outhaul|downhaul)/;

/** Her parts' state, made once (index of her lines by mast and side, her sails' sizes). */
function partsOf(F) {
  const s = F.ship;
  if (s._parts) return s._parts;
  const L = s.L;
  const byMast = {};
  for (const m of L.masts) byMast[m.id] = { port: [], starboard: [], stays: [], back: [], cap: m.parts[0].b[1], x: m.x, top: m.parts[m.parts.length - 1].b[1] };
  const yardMast = Object.fromEntries(Object.values(L.yards).map((Y) => [Y.id, Y.mast]));
  const lines = {};
  for (const r of L.rigging) {
    const pts = [r.from, ...(r.via ?? []), r.to];
    lines[r.id] = { r, pts, lo: pts.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.min(a[2], p[2])], [Infinity, Infinity, Infinity]), hi: pts.reduce((a, p) => [Math.max(a[0], p[0]), Math.max(a[1], p[1]), Math.max(a[2], p[2])], [-Infinity, -Infinity, -Infinity]) };
    const M = byMast[r.mast];
    if (!M) continue;
    if (r.kind === 'shroud' || r.kind === 'futtock') (r.side === 'starboard' ? M.starboard : M.port).push(r.id);
    if (r.kind === 'backstay') (r.side === 'starboard' ? M.starboard : M.port).push(r.id), M.back.push(r.id);
    if (r.kind === 'stay') M.stays.push(r.id);
  }
  // the sails each line works (its sheets, tacks, halyards, braces), and the mast each line goes up to
  const sailOf = {};
  for (const S of L.sails) for (const id of [S.halyard, S.peakHalyard, S.outhaul, S.downhaul, ...(S.sheets ?? []), ...(S.tacks ?? []), ...(S.braces ?? [])].filter(Boolean)) (sailOf[id] ??= []).push(S.id);
  const mastOf = (r) => r.mast ?? yardMast[r.id.split('.')[0]] ?? L.sails.find((S) => S.id === r.id.split('.')[0])?.mast ?? null;
  for (const [id, l] of Object.entries(lines)) l.mast = mastOf(l.r);
  const size = {};
  for (const S of L.sails) {
    const ps = Object.values(S.corners);
    const lo = ps.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.min(a[2], p[2])], [Infinity, Infinity, Infinity]);
    const hi = ps.reduce((a, p) => [Math.max(a[0], p[0]), Math.max(a[1], p[1]), Math.max(a[2], p[2])], [-Infinity, -Infinity, -Infinity]);
    size[S.id] = { lo, hi, area: S.area };
  }
  return (s._parts = { byMast, lines, sailOf, size });
}

function rnd(F) {
  let s = (F._ps ??= 99991 + Math.floor((F.pr?.params?.seed ?? 1) * 7121)) >>> 0;
  s = (s + 0x6d2b79f5) >>> 0;
  F._ps = s;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const note = (sim, F, name, extra = {}) => sim?.world?.events?.push({ type: 'shipPart', time: sim.world.time ?? 0, name, ...extra });

/* ------------------------------------------------------------------ lines */

/** A line parted (see the top). Returns true if it was standing. */
export function cutLine(sim, F, id, by = 'blade') {
  const s = F.ship;
  const P = partsOf(F);
  const l = P.lines[id];
  if (!l || s.parted?.[id]) return false;
  (s.parted ??= {})[id] = { by, t: sim?.world?.time ?? s.t ?? 0 };
  const D = damageOf(F);
  // (a ball's: counted by shipDamage.js rigStruck already)
  if (by !== 'shot') D.lines = (D.lines ?? 0) + 1;
  note(sim, F, `the ${id} parts (${by})`, { part: 'line', id, by, kind: l.r.kind });
  sailKeep(F);
  return true;
}

/** Each sail's draw from the lines it still has (s.keep), and whether it can be set. */
function sailKeep(F) {
  const s = F.ship, P = partsOf(F);
  for (const q of Object.values(s.sails)) {
    const d = q.def;
    const gone = (id) => !!(id && s.parted?.[id]);
    let k = 1;
    // (a sheet or a tack gone: the clew flies, the sail flogs)
    if ((d.sheets ?? []).some(gone) || (d.tacks ?? []).some(gone)) k = Math.min(k, PARTS.flog);
    if ((d.braces ?? []).some(gone)) k = Math.min(k, PARTS.brace);
    // (its halyard or jeers: the yard down on the cap, it cannot be set)
    q.halyardGone = gone(d.halyard) || gone(d.peakHalyard);
    if (q.halyardGone) k = 0;
    q.flogging = k <= PARTS.flog && k > 0;
    // (burning: what is burnt draws nothing)
    k *= 1 - Math.min(1, q.burn ?? 0);
    q.keep = k;
  }
  void P;
}

/** Distance between segments p0p1 and q0q1 (squared). */
function segSeg2(p0, p1, q0, q1) {
  const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const v = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]];
  const w = [p0[0] - q0[0], p0[1] - q0[1], p0[2] - q0[2]];
  const a = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], b = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], c = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  const d = u[0] * w[0] + u[1] * w[1] + u[2] * w[2], e = v[0] * w[0] + v[1] * w[1] + v[2] * w[2];
  const D = a * c - b * b;
  let sc, tc;
  if (D < 1e-9) (sc = 0), (tc = c > 1e-12 ? e / c : 0);
  else (sc = (b * e - c * d) / D), (tc = (a * e - b * d) / D);
  sc = Math.max(0, Math.min(1, sc));
  tc = Math.max(0, Math.min(1, c > 1e-12 ? (b * sc + e) / c : 0));
  sc = Math.max(0, Math.min(1, a > 1e-12 ? (b * tc - d) / a : 0));
  const dx = w[0] + sc * u[0] - tc * v[0], dy = w[1] + sc * u[1] - tc * v[1], dz = w[2] + sc * u[2] - tc * v[2];
  return dx * dx + dy * dy + dz * dz;
}

/** The lines within r of the way a → b (her frame). */
function linesNear(F, a, b, r) {
  const P = partsOf(F), s = F.ship;
  const lo = [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r];
  const hi = [Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r];
  const out = [];
  for (const [id, l] of Object.entries(P.lines)) {
    if (s.parted?.[id]) continue;
    if (l.hi[0] < lo[0] || l.lo[0] > hi[0] || l.hi[1] < lo[1] || l.lo[1] > hi[1] || l.hi[2] < lo[2] || l.lo[2] > hi[2]) continue;
    // (a line up to a lost mast went with it)
    if (l.mast && s.mastLost?.[l.mast]) continue;
    for (let k = 1; k < l.pts.length; k++)
      if (segSeg2(a, b, l.pts[k - 1], l.pts[k]) < r * r) {
        out.push(id);
        break;
      }
  }
  return out;
}

/** A ball's way a → b (her frame): the lines it passes within PARTS.shotR of, parted. */
export function shotThroughLines(sim, F, a, b) {
  const ids = linesNear(F, a, b, PARTS.shotR);
  for (const id of ids) cutLine(sim, F, id, 'shot');
  return ids;
}

/* ------------------------------------------------------------------ masts */

/** A mast broken and over the side to leeward (side: +1 port, −1 starboard), its sails and lines with it. */
export function dropMast(sim, F, id, why = 'broken') {
  const s = F.ship;
  if (s.mastLost?.[id]) return false;
  (s.mastLost ??= {})[id] = true;
  for (const q of Object.values(s.sails)) if (q.def.mast === id) (q.lost = true), (q.torn = 1), (q.burn = 0);
  const D = damageOf(F);
  D.masts[id] = Math.max(D.masts[id] ?? 0, 3);
  // (leeward: the way the wind's pull on her sails goes; a mast with its weather shrouds cut, to the other side)
  // (her low side as she heels to the wind's pull; upright, the way the sails pull, or either)
  const fz = Object.values(s.sails).reduce((a, q) => a + (q.F?.[2] ?? 0), 0);
  const low = lowSide(s);
  const side = low.heel > 0.01 ? low.z : fz === 0 ? (rnd(F) < 0.5 ? 1 : -1) : Math.sign(fz);
  const P = partsOf(F);
  (s.mastFall ??= {})[id] = { t: 0, dur: 3.2, side, why, x: P.byMast[id].x, cap: P.byMast[id].cap, top: P.byMast[id].top, at: sim?.world?.time ?? s.t ?? 0 };
  (F.wreckage ??= []).push({ mast: id, side, t: 0, attached: true, cut: 0 });
  sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: `the ${id} mast goes over the side (${why})` });
  note(sim, F, `the ${id} mast breaks (${why})`, { part: 'mast', id, by: why });
  return true;
}

/** Her masts' loads and what holds them: { id: { M, cap, support, topM, topCap } } (N·m). */
export function mastLoads(F) {
  const s = F.ship, P = partsOf(F);
  const out = {};
  const fz = Object.values(s.sails).reduce((a, q) => a + (q.F?.[2] ?? 0), 0);
  const fx = Object.values(s.sails).reduce((a, q) => a + (q.F?.[0] ?? 0), 0);
  const weather = fz > 0 ? 'starboard' : 'port';
  for (const [id, B] of Object.entries(P.byMast)) {
    if (s.mastLost?.[id]) continue;
    let M = 0, Mt = 0;
    for (const q of Object.values(s.sails)) {
      if (q.def.mast !== id || q.lost) continue;
      const f = Math.hypot(q.F[0], q.F[2]);
      M += f * Math.max(0, q.ce[1] - DECK_Y.upper);
      if (q.ce[1] > B.cap) Mt += f * (q.ce[1] - B.cap);
    }
    const share = (ids) => (ids.length ? ids.filter((x) => !s.parted?.[x]).length / ids.length : 1);
    // (the weather shrouds and backstays across, the stays or the backstays fore and aft as the pull goes)
    const across = share(B[weather]);
    const fore = fx >= 0 ? share(B.back) : share(B.stays);
    const support = 0.75 * across + 0.25 * fore;
    // (its rigging gone, the spar alone holds little: a lower mast is stayed, not a cantilever)
    out[id] = { M, cap: PARTS.mastM[id] * (0.05 + 0.95 * support ** 1.5), support, topM: Mt, topCap: PARTS.topM[id] * (0.4 + 0.6 * support) };
  }
  return out;
}

/* ------------------------------------------------------------------ sails */

/** A sail set burning (why: what set it). */
export function igniteSail(sim, F, id, why = 'fire') {
  const q = F.ship.sails[id];
  if (!q || q.lost || (q.burn ?? 0) > 0) return false;
  q.burn = 0.02;
  q.burnWhy = why;
  // (the engine's cloth fire on its net, lit at the middle of its foot: sim/lines.js igniteNet)
  const net = sailNet(q, F.ship.rig);
  if (net) igniteNet(net, net.n - Math.ceil(net.cols / 2));
  sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: `the ${id} is alight (${why})` });
  note(sim, F, `the ${id} catches fire (${why})`, { part: 'sail', id, by: why });
  sailKeep(F);
  return true;
}

function stepSails(sim, F, dt) {
  const s = F.ship, P = partsOf(F);
  const U = Math.hypot(...(s.trueWind?.(12) ?? [0, 0, 0]));
  let changed = false;
  for (const q of Object.values(s.sails)) {
    if (q.lost) continue;
    // (cannot be set: its halyard gone)
    if (q.halyardGone) q.setTarget = 0;
    const area = Math.max(1, P.size[q.def.id]?.area ?? q.def.area ?? 50);
    const p = Math.hypot(q.F?.[0] ?? 0, q.F?.[2] ?? 0) / (area * Math.max(0.05, spread(q)));
    const on = spread(q) > 0.03;
    // a holed sail in a breeze splits further (its cloth stepped near the eye: its own tears run, src/vehicles/water/sails.js,
    // PLAN3 GD; torn across by them it has blown out); a flogging one tears itself apart
    const netTears = q.net && q.lod === 'sim';
    if (q.blownOut && !q._blownNoted) {
      q._blownNoted = true;
      sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: `the ${q.id} splits right across and blows out` });
      note(sim, F, `the ${q.id} splits right across and blows out`, { part: 'sail', id: q.id, by: 'tear' });
    } else if (!q.blownOut) q._blownNoted = false;
    // (far off: its coarse net torn by as much, sails.js tearSail: its torn read from the cloth)
    if (on && !netTears && (q.torn ?? 0) > 0.05 && p > PARTS.split) tearSail(q, 0.002 * ((p - PARTS.split) / 100) * dt, 'load', s.rig);
    if (on && q.flogging && U > 6) tearSail(q, 0.004 * (U / 10) ** 2 * dt, 'load', s.rig);
    // too much sail in a gale: blown out of its bolt-ropes
    if (on && p > PARTS.blowOut) {
      q._over = (q._over ?? 0) + dt;
      if (q._over > PARTS.overT) {
        q.lost = q.shotAway = true;
        q.torn = 1;
        sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: `the ${q.id} blows out` });
        note(sim, F, `the ${q.id} blows out (${p.toFixed(0)} Pa)`, { part: 'sail', id: q.id, by: 'gale' });
        changed = true;
        continue;
      }
    } else q._over = 0;
    // burning
    if ((q.burn ?? 0) > 0) {
      // (the engine's fire on its net: sim/lines.js stepNetFire, the canvas burning through, up it faster;
      // what is burnt of it its q.burn, its torn read from the cloth; burning scraps falling off it)
      const net = q.net?.flame ? q.net : null;
      const rate = PARTS.burn + PARTS.burnWind * U;
      if (net) {
        const r = stepNetFire(net, dt, { rate });
        q.burn = Math.max(q.burn, Math.min(1, r.burnt / 0.95));
        readTorn(q);
      } else q.burn = Math.min(1, q.burn + rate * dt);
      changed = true;
      if (q.burn > PARTS.spreadUp && !q._spreadUp) {
        q._spreadUp = true;
        // (the fire goes up: the sail over it on its mast)
        const up = Object.values(s.sails).filter((o) => o !== q && o.def.mast === q.def.mast && !o.lost && o.ce[1] > q.ce[1]).sort((a, b) => a.ce[1] - b.ce[1])[0];
        if (up) igniteSail(sim, F, up.id, `the ${q.id} burning under it`);
      }
      const scrap = net?.events.some((e) => e.type === 'burningScrap');
      if (net) net.events.length = 0;
      if ((scrap || (!net && q.burn > 0.5)) && !q._scraps && sim) {
        q._scraps = true;
        // (burning scraps down onto her deck under it)
        const x = q.ce[0], z = Math.max(-4, Math.min(4, q.ce[2] * 0.3));
        startFire(sim, F, [x, deckAt(x) + 0.2, z], `burning canvas from the ${q.id}`);
      }
      if (q.burn > 0.8 && !q._lines) {
        q._lines = true;
        for (const id of [q.def.halyard, ...(q.def.sheets ?? [])].filter(Boolean)) cutLine(sim, F, id, 'fire');
      }
      if (q.burn >= 1) {
        q.lost = q.shotAway = q.burnt = true;
        q.torn = 1;
        q.burn = 0;
        sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: `the ${q.id} burns away` });
        note(sim, F, `the ${q.id} burns away`, { part: 'sail', id: q.id, by: 'fire' });
      }
    }
  }
  if (changed) sailKeep(F);
}

const deckAt = (x) => (x < -9 || x > 13 ? DECK_Y.quarterdeck : DECK_Y.upper);

/* ------------------------------------------------------------------ overloads */

function stepLoads(sim, F, dt) {
  const s = F.ship, P = partsOf(F);
  // lines: their tension (near the camera: src/vehicles/water/rigging.js) or their sail's pull
  for (const [id, l] of Object.entries(P.lines)) {
    if (s.parted?.[id]) continue;
    const lim = PARTS.breakN(l.r.kind);
    if (!lim) continue;
    let T = s.near ? s.tension?.[id] ?? 0 : 0;
    const sl = P.sailOf[id];
    if (sl && (l.r.kind === 'sheet' || l.r.kind === 'tack')) for (const sid of sl) {
      const q = s.sails[sid];
      if (q && !q.lost) T = Math.max(T, 0.32 * Math.hypot(q.F?.[0] ?? 0, q.F?.[2] ?? 0));
    }
    // near the eye: the line itself, an engine line of its hemp hauled by the load (sim/lines.js
    // haulLine: the one solver's tension; it parts past its breaking load, its chafe l.wear the
    // weaker), while the load is a good part of what it holds; far off: the estimate, over its
    // breaking load (chafe and all) for PARTS.overT s
    if (s.near && T > 0.3 * lim * (1 - (l.wear ?? 0))) {
      l.len ??= l.pts.reduce((a, p, k) => (k ? a + Math.hypot(p[0] - l.pts[k - 1][0], p[1] - l.pts[k - 1][1], p[2] - l.pts[k - 1][2]) : 0), 0);
      l.net ??= haulLine({ kind: `hemp_${l.r.kind}`, length: Math.min(12, Math.max(2, l.len || 4)) });
      l.over = 0;
      if (pullLine(l.net, T, dt, l.wear ?? 0)) {
        l.net = null;
        cutLine(sim, F, id, 'overload');
      }
      continue;
    }
    if (l.net && T < 0.15 * lim) l.net = null;
    if (T > lim * (1 - (l.wear ?? 0))) {
      l.over = (l.over ?? 0) + dt;
      if (l.over > PARTS.overT) cutLine(sim, F, id, 'overload');
    } else l.over = 0;
  }
  // masts
  const ML = mastLoads(F);
  for (const [id, m] of Object.entries(ML)) {
    const B = P.byMast[id];
    if (m.M > m.cap) {
      B.over = (B.over ?? 0) + dt;
      if (B.over > PARTS.mastT) dropMast(sim, F, id, m.support < 0.6 ? 'its rigging shot away, it could not hold' : 'too much sail for the wind');
    } else B.over = 0;
    // (the topmast's sails: blown out first)
    if (m.topM > m.topCap) {
      B.topOver = (B.topOver ?? 0) + dt;
      if (B.topOver > PARTS.overT) {
        B.topOver = 0;
        const hi = Object.values(s.sails).filter((q) => q.def.mast === id && !q.lost && q.ce[1] > B.cap && spread(q) > 0.03).sort((a, b) => b.ce[1] - a.ce[1])[0];
        if (hi) {
          hi.lost = hi.shotAway = true;
          hi.torn = 1;
          sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: `the ${hi.id} blows out of its bolt-ropes` });
          note(sim, F, `the ${hi.id} blows out (the ${id} topmast over-pressed)`, { part: 'sail', id: hi.id, by: 'gale' });
        }
      }
    } else B.topOver = 0;
  }
}

/* ------------------------------------------------------------------ fire, load, wreckage */

function stepDeckFires(sim, F, dt) {
  const L = F.fires;
  if (!L?.length) return;
  const s = F.ship;
  const tw = s.trueWind?.(4) ?? [0, 0, 0];
  const R = s.body.R;
  // (the wind in her frame: downwind along her deck)
  const wx = R[0] * tw[0] + R[6] * tw[2], wz = R[2] * tw[0] + R[8] * tw[2];
  const wl = Math.hypot(wx, wz) || 1;
  const cargo = F.load?.cargo;
  const kc = PARTS.cargoFire[cargo?.kind ?? 'none'] ?? 0;
  for (const f of L.slice()) {
    // (a load that burns under her gun deck: the fire there grows the faster)
    if (kc > 0 && f.q[1] < DECK_Y.upper - 0.5 && (cargo.kg ?? 0) > 0) {
      f.size = Math.min(SHIPFIRE.maxSize, f.size + kc * f.size * dt);
      cargo.kg = Math.max(0, cargo.kg - 2 * f.size * dt);
    }
    if (f.size > PARTS.fireSpread && L.length < SHIPFIRE.max) {
      f._spread = (f._spread ?? 0) + dt;
      if (f._spread > PARTS.spreadT) {
        f._spread = 0;
        const d = 1.2 + f.size * 0.6;
        const x = Math.max(-20, Math.min(21, f.q[0] + (wx / wl) * d)), y = f.q[1];
        const hb = halfBreadth(x, y + 0.2) - 0.6;
        const z = Math.max(-hb, Math.min(hb, f.q[2] + (wz / wl) * d));
        if (!L.some((g) => Math.hypot(g.q[0] - x, g.q[2] - z) < 1.2 && Math.abs(g.q[1] - y) < 1)) {
          const g = startFire(sim, F, [x, y, z], 'the fire spreading along her deck');
          if (g) note(sim, F, 'the fire spreads along her deck', { part: 'deck', at: [x, y, z] });
        }
      }
    }
    // (burning long on her upper deck: through to the gun deck)
    if (!f.through && f.q[1] > DECK_Y.upper - 0.3 && f.q[1] < DECK_Y.quarterdeck - 0.5 && f.t > PARTS.throughT && f.size > 2.5) {
      f.through = true;
      const g = startFire(sim, F, [f.q[0], DECK_Y.gun + 0.2, f.q[2] * 0.8], 'burnt through to her gun deck');
      if (g) note(sim, F, 'the fire burns through to her gun deck', { part: 'deck', at: f.q.slice() });
      (F.deckHoles ??= []).push({ q: f.q.slice(), r: Math.min(1.5, 0.3 * f.size) });
    }
    // (in her rigging: the sail over it set burning, not only torn)
    if (f.inRig && !f._sail) {
      f._sail = true;
      let best = null, bd = 12;
      for (const q of Object.values(s.sails)) {
        if (q.lost) continue;
        const dd = Math.abs(q.ce[0] - f.q[0]) + 0.1 * q.ce[1];
        if (dd < bd) (bd = dd), (best = q);
      }
      if (best) igniteSail(sim, F, best.id, 'the fire on her deck up the rigging');
    }
  }
}

/** Her low side now: z (+1 port, −1 starboard) and how far she heels (rad). */
export function lowSide(s) {
  const a = s.toWorld([0, 0, 5]), b = s.toWorld([0, 0, -5]);
  const d = a[1] - b[1];
  return { z: d < 0 ? 1 : -1, heel: Math.abs(Math.asin(Math.max(-1, Math.min(1, d / 10)))) };
}

/** Her gear and load: what she carries over what she was built for, a cargo shifted; the wreckage alongside. */
function stepLoad(sim, F, dt) {
  const s = F.ship;
  const out = [];
  const Ld = F.load;
  if (Ld) {
    // (each gun fired: its charge and its ball, an 18-pounder's: src/weapons/cannon.js)
    for (const e of s.fx) {
      if (e.id <= (F._loadSeen ?? 0)) continue;
      if (e.kind === 'muzzle') (Ld.powder = Math.max(0, (Ld.powder ?? 0) - 2.7)), (Ld.shot = Math.max(0, (Ld.shot ?? 0) - 8.2));
    }
    F._loadSeen = s.fxId;
    const kg = (Ld.cargo?.kg ?? 0) + (Ld.powder ?? LOAD_STD.powder) + (Ld.shot ?? LOAD_STD.shot) - LOAD_STD.powder - LOAD_STD.shot - LOAD_STD.cargo;
    // (an unsecured cargo heeled hard over: it shifts to her low side, and stays there)
    const low = lowSide(s);
    if (Ld.cargo && !Ld.cargo.secured && low.heel > PARTS.shiftAt) Ld.cargo.shift = Math.max(-PARTS.shiftMax, Math.min(PARTS.shiftMax, (Ld.cargo.shift ?? 0) + low.z * 0.4 * dt));
    if (Math.abs(kg) > 1) out.push({ at: [-2, -3.4, 0], F: [0, -kg * G, 0] });
    // (the shifted cargo's weight off her centreline: a couple, its weight moved across)
    const sh = Ld.cargo?.shift ?? 0, ck = Ld.cargo?.kg ?? 0;
    if (sh && ck) out.push({ at: [-2, -3.0, sh], F: [0, -ck * G, 0] }, { at: [-2, -3.0, 0], F: [0, ck * G, 0] });
  }
  // the wreckage alongside on its rigging: its weight on her side, its drag in the water
  for (const W of F.wreckage ?? []) {
    W.t += dt;
    if (!W.attached) continue;
    const P = partsOf(F).byMast[W.mast];
    const b = s.body;
    out.push({ at: [P.x, railY(P.x) - 0.5, W.side * (halfBreadth(P.x, 4) + 0.3)], F: [0, -PARTS.wreckW, 0] });
    const v = Math.hypot(b.vx, b.vz);
    if (v > 0.05) {
      const f = 0.5 * 1025 * PARTS.wreckCdA * v * v;
      // (its drag at her side, against her way through the water: in her frame it is the world's)
      const p = [P.x - 6, 0, W.side * (halfBreadth(P.x, 0) + 2)];
      out.push({ at: p, F: [(-b.vx / v) * f, 0, (-b.vz / v) * f] });
    }
  }
  s.partLoads = out;
}

/** Her carpenter's party at sea: holes plugged, lines spliced, wreckage cut away. */
function stepRepairs(sim, F, dt) {
  if (!(F.damageControl || F.crew?.rated) || F.abandoned) return;
  const C = F.crew;
  const able = C ? C.men.filter((m) => !m.dead && !m.hurt?.lasting && !m.overboard).length : 0;
  if (able < 4) return;
  const k = F.crewK?.repair ?? 1;
  const R = (F._rep ??= { plug: 0, splice: 0 });
  const D = damageOf(F);
  const s = F.ship;
  // the wreckage first (it drags her round and down), then the sea coming in, then the lines
  const W = (F.wreckage ?? []).find((x) => x.attached);
  if (W) {
    W.cut += dt;
    if (W.cut > PARTS.cutAway * k) {
      W.attached = false;
      note(sim, F, `the wreckage of the ${W.mast} mast cut away`, { part: 'wreckage', id: W.mast });
      sim?.world?.events?.push({ type: 'frigate', time: sim.world.time ?? 0, name: `the ${W.mast} mast's wreckage cut away` });
    }
    return;
  }
  if (D.leaks?.length) {
    R.plug += dt;
    if (R.plug > PARTS.plugT * k) {
      R.plug = 0;
      D.leaks.sort((a, b) => a.q[1] - b.q[1]);
      const L = D.leaks.shift();
      note(sim, F, 'a shot hole plugged', { part: 'hull', at: L.q });
    }
    return;
  }
  const parted = Object.keys(s.parted ?? {}).filter((id) => {
    const l = partsOf(F).lines[id];
    return l && !(l.mast && s.mastLost?.[l.mast]);
  });
  if (parted.length) {
    R.splice += dt;
    if (R.splice > PARTS.spliceT * k) {
      R.splice = 0;
      const pri = (id) => (/sheet|tack|halyard|jeers/.test(partsOf(F).lines[id].r.kind) ? 0 : /shroud|stay/.test(partsOf(F).lines[id].r.kind) ? 1 : 2);
      parted.sort((a, b) => pri(a) - pri(b));
      delete s.parted[parted[0]];
      D.lines = Math.max(0, (D.lines ?? 0) - 1);
      sailKeep(F);
      note(sim, F, `the ${parted[0]} spliced`, { part: 'line', id: parted[0], by: 'splice' });
    }
  }
}

/** Each step under way (src/vehicles/water/frigateWorld.js, after her fires). */
export function stepShipParts(sim, F, dt) {
  if (F.wreck) return;
  const s = F.ship;
  const t0 = performance.now();
  partsOf(F);
  // her rudder as sound as it is
  const D = F.damage;
  if (D?.rudder != null) s.rudderK = Math.max(0, D.rudder);
  // her posts by her men's skills (a crew rated: ai/crewSkills.js), looked at again as men fall
  if (F.crew?.rated && (F._postsT = (F._postsT ?? 0) - dt) <= 0) {
    F._postsT = 5;
    shipPosts(F);
  }
  stepLoads(sim, F, dt);
  sailKeep(F);
  stepSails(sim, F, dt);
  stepDeckFires(sim, F, dt);
  stepLoad(sim, F, dt);
  stepRepairs(sim, F, dt);
  for (const f of Object.values(s.mastFall ?? {})) f.t += dt;
  const c = (F.partsCost ??= { step: 0, avg: 0, max: 0 });
  c.step = performance.now() - t0;
  c.avg = c.avg * 0.95 + c.step * 0.05;
  c.max = Math.max(c.max, c.step);
}

/* ------------------------------------------------------------------ a blast */

/**
 * A burst at c (world) of E J near her (a shell, a grenade, a mine alongside: src/vehicles/water/frigateWorld.js
 * shipBlast): within r = PARTS.blastR·∛(E / 1 MJ) of it her lines parted, her sails torn (and set
 * burning, a heavy one), a mast within r/2 of its foot or partners struck: a heavy blast
 * (> PARTS.blastMast J) breaks it. Returns what it did.
 */
export function blastAboard(sim, F, c, E) {
  const s = F.ship;
  const b = s.body;
  if (Math.abs(c[0] - b.X) > 60 || Math.abs(c[2] - b.Z) > 60) return null;
  const q = s.toShip(c);
  const r = PARTS.blastR * Math.cbrt(Math.max(0, E) / 1e6);
  if (q[0] < -26 - r || q[0] > 30 + r || Math.abs(q[2]) > 12 + r || q[1] < -2 - r || q[1] > 46 + r) return null;
  const out = { lines: [], sails: [], mast: null };
  // (the lines through the ball of it: a short way through c both ways)
  for (const id of linesNear(F, [q[0] - 0.01, q[1], q[2]], [q[0] + 0.01, q[1], q[2]], r)) if (cutLine(sim, F, id, 'blast')) out.lines.push(id);
  for (const S of Object.values(s.sails)) {
    if (S.lost) continue;
    const d = Math.hypot(S.ce[0] - q[0], S.ce[1] - q[1], S.ce[2] - q[2]);
    if (d > r * 1.5) continue;
    tearSail(S, 0.3 * (1 - d / (r * 1.5)), 'cut', s.rig);
    if (E > PARTS.blastMast / 4 && d < r) igniteSail(sim, F, S.id, 'a blast');
    out.sails.push(S.id);
  }
  const P = partsOf(F);
  for (const [id, B] of Object.entries(P.byMast)) {
    if (s.mastLost?.[id]) continue;
    const dx = Math.hypot(q[0] - B.x, q[2]);
    if (dx < r / 2 && q[1] > DECK_Y.gun - 1 && q[1] < B.cap) {
      const D = damageOf(F);
      D.masts[id] = (D.masts[id] ?? 0) + 1;
      if (E > PARTS.blastMast || D.masts[id] >= 3) dropMast(sim, F, id, 'a blast at its foot');
      out.mast = id;
    }
  }
  if (out.lines.length || out.sails.length || out.mast) note(sim, F, `a blast in her rig (${out.lines.length} lines, ${out.sails.length} sails${out.mast ? `, the ${out.mast} mast` : ''})`, { part: 'blast' });
  return out;
}

/* ------------------------------------------------------------------ arrows */

/**
 * An arrow (sim/explosions.js, a step of its flight) at p (world) over her: it strikes a sail set
 * (a burning arrow sets it alight, PARTS: most often), a man on her deck (a blow; burning, a fire
 * at his feet), a line (PARTS.arrowCut: cut), her deck (a burning one: a fire, PARTS.arrowDeck, less
 * on a wet deck). True if it struck (it stops there).
 */
export function arrowAboard(sim, F, p, g = null) {
  const s = F.ship;
  const b = s.body;
  if (Math.abs(p[0] - b.X) > 40 || Math.abs(p[2] - b.Z) > 40) return false;
  const q = s.toShip(p);
  if (q[0] < -26 || q[0] > 30 || Math.abs(q[2]) > 12 || q[1] < DECK_Y.upper - 0.6 || q[1] > 46) return false;
  const P = partsOf(F);
  const w = sim?.world;
  const burning = !!g?.burning || (g?.burnLeft ?? 25) > 0;
  const r = rnd(F);
  // a sail set in its way: its cloth about its centre of effort (the plane across her)
  for (const S of Object.values(s.sails)) {
    if (S.lost || spread(S) < 0.05) continue;
    const z = P.size[S.def.id];
    if (!z || Math.abs(q[0] - S.ce[0]) > 0.9) continue;
    const hy = (z.hi[1] - z.lo[1]) / 2 * spread(S), hz = (z.hi[2] - z.lo[2]) / 2;
    if (Math.abs(q[1] - S.ce[1]) > hy || Math.abs(q[2] - S.ce[2]) > hz) continue;
    if (g) g.hitPos = p.slice();
    if (burning && r < 0.75) igniteSail(sim, F, S.id, 'a fire arrow');
    else tearSail(S, 0.01, 'cut', s.rig);
    w?.events?.push({ type: 'frigateHit', pos: p.slice(), time: w.time ?? 0, name: `${burning ? 'a burning arrow' : 'an arrow'} into the ${S.id}` });
    return true;
  }
  // a line (an arrow seldom cuts one)
  const ln = linesNear(F, q, [q[0] + 0.01, q[1] - 0.3, q[2]], PARTS.arrowR);
  if (ln.length && r < PARTS.arrowCut) {
    cutLine(sim, F, ln[0], 'arrow');
    if (g) g.hitPos = p.slice();
    return true;
  }
  // over her deck: a man, else the planking
  const deck = deckAt(q[0]);
  if (q[1] > deck + 2.1 || Math.abs(q[2]) > halfBreadth(q[0], deck + 0.5)) return false;
  if (g) g.hitPos = p.slice();
  for (const m of F.crew?.men ?? []) {
    if (m.dead || m.aloft || m.overboard) continue;
    if (Math.hypot(m.p[0] - q[0], m.p[2] - q[2]) > 0.45 || q[1] < m.p[1] - 0.1 || q[1] > m.p[1] + 1.9) continue;
    const zone = q[1] > m.p[1] + 1.5 ? 'head' : 'chest';
    blow(m, zone, { v: 9, surface: 'arrow', t: w?.time ?? 0 });
    const o = outcome(m);
    m.hurt = { t: 0, by: burning ? 'a fire arrow' : 'an arrow', lasting: o.state !== 'minor' && o.state !== 'unhurt', push: [0, 0.3, 0] };
    if (o.state === 'dead') m.dead = true;
    if (burning) (m.burning = { t: 0, by: 'a fire arrow' }), startFire(sim, F, [m.p[0], m.p[1] + 0.2, m.p[2]], 'a fire arrow in a man');
    w?.events?.push({ type: 'frigateHit', pos: p.slice(), time: w.time ?? 0, name: `${burning ? 'a fire arrow' : 'an arrow'} strikes one of her men` });
    return true;
  }
  if (q[1] > deck + 0.4) return false;
  const wet = (sim?.weather?.rain ?? 0) > 0.2 ? 0.35 : 1;
  if (burning && r < PARTS.arrowDeck * wet) startFire(sim, F, [q[0], deck + 0.2, q[2]], 'a fire arrow in her deck');
  w?.events?.push({ type: 'frigateHit', pos: p.slice(), time: w.time ?? 0, name: `${burning ? 'a burning arrow' : 'an arrow'} into her deck` });
  return true;
}

/** What is left of her, piece by piece. */
export function partsState(F) {
  const s = F.ship, D = damageOf(F);
  const sails = {};
  for (const q of Object.values(s.sails)) sails[q.id] = { torn: +(q.torn ?? 0).toFixed(3), burn: +(q.burn ?? 0).toFixed(3), keep: +(q.keep ?? 1).toFixed(3), lost: !!q.lost, burnt: !!q.burnt, flogging: !!q.flogging };
  return {
    parted: Object.keys(s.parted ?? {}),
    masts: Object.fromEntries(Object.keys(D.masts).map((id) => [id, s.mastLost?.[id] ? 'gone' : 'standing'])),
    falling: Object.keys(s.mastFall ?? {}),
    wreckage: (F.wreckage ?? []).map((W) => ({ mast: W.mast, attached: W.attached })),
    sails,
    rudder: D.rudder ?? 1,
    water: D.water,
    leaks: D.leaks.length,
    fires: (F.fires ?? []).length,
    load: F.load ? JSON.parse(JSON.stringify(F.load)) : null,
  };
}
