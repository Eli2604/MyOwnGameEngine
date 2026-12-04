import { friends, nationOf, NATIONS } from './nations.js';
import { damageOf, rigStruck, stepDamage, DAMAGE } from './shipDamage.js';
import { flightRange } from './guns.js';
import { Pilot, headToWind } from './frigatePilot.js';
import { chooseWhenBeaten, fleeCourse, abandonShip, stepAbandon, wantsToRam, ramCourse, intercept, lash, board, linksOf, ableMen, TACTICS, flee, fleeFrom, whereIs, wreckOn } from './tactics.js';
import { piratical } from './nations.js';
import { getUnderWay } from './frigateWorld.js';
import { simRandom } from '../sim/rng.js';

/**
 * Ships of different flags that meet fight (src/ship/frigateWorld.js steps it for every frigate).
 *
 * The lookout (every 2 s, a man at the masthead): another ship within sight (BATTLE.sight, less in
 * fog and rain: `visibility`), not sunk. Of her own flag (src/ship/nations.js): a friend, noted.
 * Of another: they go to quarters: the crew beats to quarters on the side the enemy is on
 * (`BATTLE.guns` guns manned, the rest of the men left for the sails), the guns cast loose, run out;
 * her sailing master (a Pilot: her voyage's, the demonstration's, or a new one) leaves his voyage
 * (its route kept, resumed when the fight is over) and the captain gives him his courses.
 *
 * The captain (every half second):
 *  - closing (over BATTLE.close m): for a point up wind of the enemy and across his bow (the weather
 *    gauge: the wind his, to choose when and how close; across the bow, to rake him), `P.goTo`;
 *  - engaged (within it): the course that puts the enemy square on the manned side's beam, turned
 *    towards him when farther than BATTLE.range, away when nearer than half of it (`P.steerFor`; the
 *    pilot keeps her 70° off the wind and wears her round to a course on the other tack);
 *  - the guns: laid for the range (`crew.laying`: the elevation whose first graze is the range,
 *    guns.js flightRange), fired when they bear (each ready gun whose bore points within BATTLE.bear
 *    of the enemy, within BATTLE.open: all of them together a broadside, by divisions as they bear);
 *    the drill reloads them (src/ship/crew.js);
 *  - what he aims at (`aimFor`): his hull, "between wind and water", or his rig (a dismasting shot:
 *    the guns laid BATTLE.rigAim m higher at the range): the rig when he runs (to stop him), when
 *    she is a pirate's (a prize is worth more whole) or French (their way: to disable, then
 *    choose), or ordered ('dismast');
 *  - waiting for the roll (`rollRight`, a sea running: her roll over BATTLE.rollMin): the guns fired as
 *    her engaged side comes down through level (at his hull: the shot low) or rising (at his rig:
 *    the shot high), not at the top of a roll; not longer than BATTLE.rollWait s;
 *  - at anchor (or at her berth: let go a bower and taken off her voxels first, getUnderWay): no
 *    pilot to steer her, so a spring on her cable (a hawser from her quarter to it, hove in at the
 *    capstan: `springTo`) turns her where she lies to bring him onto her broadside: a turning moment
 *    up to BATTLE.spring N·m, eased as she comes to the heading;
 *  - the enemy on the other side for BATTLE.shift s: the guns' crews shifted over (beat to quarters
 *    on that side);
 *  - broken (her hull under BATTLE.breakHull or her rig under BATTLE.breakRig, worse than his):
 *    she runs (before the wind, away from him);
 *  - beaten (her men down past BATTLE.strikeMen of them, her hull under BATTLE.strikeHull, the
 *    water aboard over BATTLE.strikeWater m³, or foundering): she strikes her colours: the flag
 *    comes down (F.struck; drawn: render/frigate.js), the guns secured, the sails let go; nobody
 *    fires at a ship that has struck. The other's fight is won: his guns secured, his voyage resumed.
 *
 *   stepBattle(sim, F, dt)   (src/ship/frigateWorld.js stepFrigates, after her ship's step)
 *   F.battle  { enemy, state: 'closing' | 'engaged' | 'flight' | 'won' | 'struck', side, t, broadsides, log }
 */
export const BATTLE = {
  sight: 3000, // m: a lookout aloft sees a ship's topsails this far in clear weather
  monster: 1500, // m: a monster in the sea is made out this far (its back, its arms, the white water)
  lookEvery: 2, // s
  guns: 9, // guns manned on the engaged side (four men each, and boys): ~16 men left for the sails
  close: 700, // m: closing farther off, engaging nearer
  range: 320, // m: the range she keeps engaged
  open: 900, // m: the guns open fire within it
  bear: 0.14, // rad: a gun bears within this of the enemy (her handspikes train it a little)
  shift: 90, // s on the other side before the guns' crews are shifted over
  breakHull: 0.45, breakRig: 0.35,
  strikeMen: 0.45, strikeHull: 0.22, strikeWater: 330,
  escape: 120, // s with a running enemy out of range before the chase is given up
  rigAim: 16, // m: aiming at his rig, the shot this much higher at the range
  rollMin: 0.015, // rad: her roll more than this, the guns wait for it
  rollWait: 4, // s at most
  spring: 2.5e6, // N·m: her spring's turning moment at most (a hawser hove in at the capstan, from her quarter to the cable)
  springAfter: 12, // s with nothing bearing before a ship at her berth lets go and rides to a spring
  boardNear: 140, // m: boarding, nearer than this she ranges up alongside; farther, the intercept
  fighting: ['foreTopsail', 'mainTopsail', 'mizzenTopsail', 'jib', 'foreTopmastStaysail', 'spanker'], // fighting sail
};

/** What she aims at: 'hull' or 'rig' (a dismasting shot). */
export function aimFor(F, G, B = F.battle) {
  if (B?.forced === 'dismast') return 'rig';
  if (G.battle?.state === 'flight' || G.fleeing) return 'rig';
  if (piratical(F) || nationOf(F) === 'france') return 'rig';
  return 'hull';
}

/**
 * Her roll as it bears on the side engaged (sg: +1 port, -1 starboard): { up (rad: that side's rise
 * now), rate (rad/s) }; and whether to fire now for what she aims at (the hull: that side coming
 * down through level; the rig: rising), or the sea too smooth to wait for.
 */
export function rollRight(F, sg, aim, B = F.battle) {
  const R = F.ship.body.R;
  const up = Math.asin(Math.max(-1, Math.min(1, R[5] * sg)));
  const t = F.ship.t ?? 0;
  const last = B?._roll;
  const rate = last && t > last.t ? (up - last.up) / (t - last.t) : 0;
  if (B) B._roll = { up, t };
  const amp = Math.max(Math.abs(up), Math.abs(rate) * 1.5);
  if (amp < BATTLE.rollMin) return { up, rate, ok: true };
  const ok = aim === 'rig' ? rate > 0 && up > -0.01 : rate <= 0 && up < 0.02 && up > -0.03;
  return { up, rate, ok };
}

/** A spring on her cable (at anchor): her head brought to `want` (rad) where she lies, for dt s. */
export function springTo(F, want, dt) {
  const s = F.ship, b = s.body;
  const e = wrap(want - b.yaw);
  const M = Math.max(-BATTLE.spring, Math.min(BATTLE.spring, 6e6 * e - 4e7 * (b.wy ?? 0)));
  if (Math.abs(M) < 1e3) return e;
  // (a couple: her bow and quarter pushed across opposite ways)
  const L = 18;
  const f = (M * dt) / (2 * L);
  const bow = s.toWorld([L, 0, 0]), stern = s.toWorld([-L, 0, 0]);
  const zW = [b.R[2], 0, b.R[8]];
  s.impulse(bow, [-zW[0] * f, 0, -zW[2] * f]);
  s.impulse(stern, [zW[0] * f, 0, zW[2] * f]);
  return e;
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** How far a lookout sees in this weather (m): clear, the sight; fog and rain shorten it. */
export function visibility(weather = {}) {
  const fog = Math.max(0, Math.min(1, weather.fog ?? 0)), rain = Math.max(0, Math.min(1, weather.rain ?? 0));
  return Math.max(150, BATTLE.sight * (1 - fog) ** 2 * (1 - 0.6 * rain));
}

/** Which of her sides another ship is on: 'port' (+z of her frame) or 'starboard'. */
export function sideOf(F, G) {
  const q = F.ship.toShip(G.ship.toWorld([0, 0, 0]));
  return q[2] >= 0 ? 'port' : 'starboard';
}

/** The elevation (rad) whose shot first grazes the sea at range R (a gun on the gun deck, ~2.6 m up): a table, made once. */
let LAY = null;
export function layFor(R) {
  if (!LAY) {
    LAY = [];
    for (let e = -0.03; e <= 0.14 + 1e-9; e += 0.005) LAY.push([e, flightRange({ elevation: e, y0: 2.6, dt: 0.01 }).range]);
  }
  if (R <= LAY[0][1]) return LAY[0][0];
  for (let k = 1; k < LAY.length; k++) {
    const [e1, r1] = LAY[k], [e0, r0] = LAY[k - 1];
    if (R <= r1) return e0 + ((e1 - e0) * (R - r0)) / Math.max(1e-6, r1 - r0);
  }
  return LAY[LAY.length - 1][0];
}

/** The ship's pilot for the fight: her voyage's, the demonstration's, or a new one (null at anchor or at her berth). */
function pilotOf(F) {
  if (F.mode === 'berth' || Object.values(F.ship.anchors).some((a) => a.state === 'bottom')) return null;
  return F.voyage ?? F.demo?.pilot ?? (F.voyage = new Pilot(F.ship, { route: [[F.ship.state.position?.[0] ?? 0, F.ship.state.position?.[2] ?? 0]], anchorAt: null, crew: F.crew, phase: 'sail' }));
}

function say(sim, F, text) {
  const B = F.battle;
  B?.log.push([+(B.t ?? 0).toFixed(1), text]);
  sim.world.events?.push({ type: 'seaBattle', time: sim.world.time ?? 0, name: `${NATIONS[nationOf(F)]?.adjective ?? ''} frigate: ${text}` });
}

/** Man the guns of a side (and shift the crews there). */
function manSide(F, side) {
  const C = F.crew;
  if (!C) return;
  C.order('beatToQuarters', side, { guns: BATTLE.guns });
  F.battle.side = side;
  F.battle.sideT = 0;
}

function engage(sim, F, G) {
  const P = pilotOf(F);
  F.battle = { enemy: G, state: 'closing', t: 0, side: null, sideT: 0, broadsides: 0, shots: 0, tick: 0, log: [], pilot: P, saved: P ? { route: P.route.map((m) => m.slice()), mark: P.mark, anchorAt: P.anchorAt } : null };
  say(sim, F, `sails sighted: the ${NATIONS[nationOf(G)]?.adjective ?? 'enemy'} flag, beat to quarters`);
  // (the scene's routine stands its men down first: crew.js DemoTask)
  if (F.crewDemo && !F.crewDemo.done) F.crewDemo.update();
  manSide(F, sideOf(F, G));
}

function lookout(sim, F) {
  const w = sim.world;
  const vis = visibility(sim.weather);
  const p = F.ship.toWorld([0, 0, 0]);
  // a monster in the sea (world.seaMonsters: { p | position, kind: 'monster' }, the kraken's contacts):
  // any fight broken off, she flees it
  for (const M of w.seaMonsters ?? []) {
    const q = whereIs(M);
    if (!q || M.gone || F.fleeing?.from === M) continue;
    if (Math.hypot(q[0] - p[0], q[2] - p[2]) < Math.min(vis, BATTLE.monster)) {
      flee(sim, F, M);
      return;
    }
  }
  for (const G of w.frigates ?? []) {
    if (G === F || G.damage?.sunk) continue;
    const q = G.ship.toWorld([0, 0, 0]);
    const d = Math.hypot(q[0] - p[0], q[2] - p[2]);
    if (d > vis) continue;
    if (friends(F, G)) {
      if (!(F.friendsSeen ??= new Set()).has(G)) {
        F.friendsSeen.add(G);
        w.events?.push({ type: 'seaBattle', time: w.time ?? 0, name: `a friend sighted (the ${NATIONS[nationOf(G)]?.adjective} flag): no action` });
      }
      continue;
    }
    if (!F.battle && !F.struck && !G.struck) engage(sim, F, G);
    // (an enemy abandoned within sight: her men in the water and her boats taken up)
    else if (G.abandoned && !F.battle && !F.rescue && !F.struck && !F.rescued?.has(G)) {
      const P = F.voyage ?? F.demo?.pilot;
      (F.rescued ??= new Set()).add(G);
      if (P) F.rescue = { from: G, t: 0, saved: { route: P.route.map((m) => m.slice()), mark: P.mark, anchorAt: P.anchorAt } };
    }
  }
}

/** The battle's step for one ship (after her ship's and her crew's). */
export function stepBattle(sim, F, dt) {
  F._look = (F._look ?? simRandom() * BATTLE.lookEvery) - dt;
  if (F._look <= 0) {
    F._look = BATTLE.lookEvery;
    if (!F.struck) lookout(sim, F);
  }
  if (F.damage) stepDamage(sim, F, dt);
  // (sinking under her, in a fight or not: the water gaining on the pumps fast, or foundering: abandon her)
  const D = F.damage;
  if (D && !F.abandoned && !F.battle && (D.sunk || (D.water > DAMAGE.founder * 0.6 && (D.inflow ?? 0) > DAMAGE.pump * 2))) {
    sim.world.events?.push({ type: 'seaBattle', time: sim.world.time ?? 0, name: `${NATIONS[nationOf(F)]?.adjective ?? ''} frigate: sinking, abandon ship` });
    abandonShip(sim, F);
    F.voyage = null;
    F.ship.steer(null);
  }
  if (F.fleeing) fleeing(sim, F, dt);
  else if (F.battle) captain(sim, F, dt);
  if (F.abandoned) stepAbandon(sim, F, dt);
  if (F.rescue) rescue(sim, F, dt);
}

/** Running from a threat (src/ship/tactics.js flee): away from it, until far enough or long enough. */
function fleeing(sim, F, dt) {
  const R = F.fleeing;
  R.t += dt;
  const at = whereIs(R.from);
  const p = F.ship.toWorld([0, 0, 0]);
  const d = at ? Math.hypot(at[0] - p[0], at[2] - p[2]) : Infinity;
  if (!at || d > R.beyond || R.t > R.dur || F.struck || F.aground) {
    F.fleeing = null;
    sim.world.events?.push({ type: 'seaBattle', time: sim.world.time ?? 0, name: 'clear of it: she resumes her course' });
    if (F.battle && F.battle.enemy === R.from) endBattle(sim, F, 'she got away');
    return;
  }
  const P = F.voyage ?? F.demo?.pilot ?? F.battle?.pilot;
  if (P && (R.tick = (R.tick ?? 0) - dt) <= 0) {
    R.tick = 1;
    P.steerFor(fleeFrom(sim, F, at));
  }
  // (still at the guns if the enemy is in reach: they fire as they bear)
  if (F.battle) F.battle.state = 'flight';
}

/**
 * A director's order to her captain (a movie stages the fight): 'flee' (from arg: a ship, a monster, a
 * point; else her enemy), 'board' (arg: the ship; she closes, lashes and boards whatever the odds),
 * 'ram' (arg: the ship; she bears down whatever the odds, not given up), 'abandon', 'strike',
 * 'wreck' (arg: [x, z], a rock or a shore she is steered onto), 'engage' (arg: a ship).
 */
export function captainOrder(sim, F, kind, arg = null) {
  const enemy = arg?.ship ? arg : F.battle?.enemy ?? null;
  const fight = (G) => {
    if (!F.battle && G) engage(sim, F, G);
    return F.battle;
  };
  switch (kind) {
    case 'flee':
      return flee(sim, F, arg ?? enemy ?? F.ship.toWorld([0, 0, 0]));
    case 'engage':
      return fight(enemy);
    case 'board': {
      const B = fight(enemy);
      if (B) (B.state = 'board'), (B.forced = 'board');
      return B;
    }
    case 'ram': {
      const B = fight(enemy);
      if (B) (B.state = 'ram'), (B.ramT = 0), (B.forced = 'ram');
      return B;
    }
    case 'dismast': {
      // (at his rig: chain and bar on the up-roll, to bring his masts down)
      const B = fight(enemy);
      if (B) B.forced = 'dismast';
      return B;
    }
    case 'abandon':
      if (F.battle) F.battle.state = 'abandoned';
      return abandonShip(sim, F);
    case 'strike':
      if (!F.battle && enemy) engage(sim, F, enemy);
      return F.battle ? strike(sim, F) : ((F.struck = true), null);
    case 'wreck':
      return wreckOn(sim, F, arg);
    default:
      throw new Error(`captain: no such order: ${kind}`);
  }
}

/** After a fight won against a ship abandoned: her men in the water and the boats taken up (for a while, then on her way). */
function rescue(sim, F, dt) {
  const R = F.rescue;
  R.t += dt;
  const A = R.from.abandoned;
  const P = F.voyage ?? F.demo?.pilot;
  const p = F.ship.toWorld([0, 0, 0]);
  let best = null, bd = Infinity;
  for (const m of A?.swimmers ?? []) {
    if (m.dead || m.prisoner || m.inBoat) continue;
    const d = Math.hypot(m.overboard.p[0] - p[0], m.overboard.p[2] - p[2]);
    if (d < bd) (bd = d), (best = m.overboard.p);
  }
  // (and her boats: alongside them, the men taken up: src/ship/tactics.js stepAbandon)
  for (const Bt of A?.boats ?? []) {
    if (!Bt.afloat || Bt.taken || !Bt.men.length) continue;
    const d = Math.hypot(Bt.p[0] - p[0], Bt.p[2] - p[2]);
    if (d < bd) (bd = d), (best = Bt.p);
  }
  // (her boats not yet in the water: stand by the wreck)
  if (!best && A && R.t < 90 && !R.from.wreck) {
    const e = R.from.ship.toWorld([0, 0, 0]);
    if (P && (R.tick = (R.tick ?? 0) - dt) <= 0) (R.tick = 2), P.goTo([[e[0], e[2]]]);
    return;
  }
  if (!best || R.t > 420 || !P) {
    F.rescue = null;
    if (P && R.saved) P.goTo(R.saved.route.slice(R.saved.mark), { anchorAt: R.saved.anchorAt ?? undefined });
    return;
  }
  if ((R.tick = (R.tick ?? 0) - dt) <= 0) {
    R.tick = 2;
    P.goTo([[best[0], best[2]]]);
  }
}

/** Her shot through other ships' rigs this step (a ball's way since the last step: src/ship/shipDamage.js rigStruck). */
export function shotThroughRigs(sim, F) {
  const w = sim.world;
  for (const b of F.ship.balls) {
    const a = b._pp ?? b.p;
    for (const G of w.frigates ?? []) {
      if (G === F || G.damage?.sunk) continue;
      const o = G.ship.body;
      if (Math.hypot(b.p[0] - o.X, b.p[2] - o.Z) > 45 && Math.hypot(a[0] - o.X, a[2] - o.Z) > 45) continue;
      const r = rigStruck(sim, G, G.ship.toShip(a), G.ship.toShip(b.p));
      if (r) b._rigHit = (b._rigHit ?? 0) + 1;
    }
    b._pp = b.p.slice();
  }
}

/** The men she has standing, of all she had. */
function ableShare(F) {
  const C = F.crew;
  if (!C) return 1;
  return C.men.filter((m) => !m.dead && !m.hurt?.lasting).length / Math.max(1, C.men.length);
}

function strike(sim, F) {
  const B = F.battle;
  F.struck = true;
  B.state = 'struck';
  const C = F.crew;
  // the guns secured where they are, the men stand down; the sails let go (furled), the helm left
  C?.order('cancel');
  C?.order('furlAll');
  if (B.pilot) {
    B.pilot.route = [];
    F.ship.steer(null);
    F.ship.helm(0);
    if (F.voyage === B.pilot) F.voyage = null;
  }
  say(sim, F, 'strikes her colours');
}

function endBattle(sim, F, why) {
  const B = F.battle;
  F.crew?.order('secure');
  // (her enemy abandoned: his men in the water taken up first)
  if (B.enemy?.abandoned && B.pilot) {
    F.rescue = { from: B.enemy, t: 0, saved: B.saved };
    (F.rescued ??= new Set()).add(B.enemy);
    F.lastBattle = { ...B };
    F.battle = null;
    say(sim, F, why);
    return;
  }
  if (B.pilot && B.saved) {
    const rest = B.saved.route.slice(B.saved.mark);
    if (rest.length) B.pilot.goTo(rest, { anchorAt: B.saved.anchorAt ?? undefined });
  }
  say(sim, F, why);
  F.lastBattle = { ...B, state: B.state === 'struck' ? 'struck' : B.state };
  F.battle = null;
}

function captain(sim, F, dt) {
  const B = F.battle;
  B.t += dt;
  if (B.state === 'struck' || B.state === 'abandoned') return;
  const G = B.enemy;
  const s = F.ship;
  const p = s.toWorld([0, 0, 0]);
  const e = G.ship.toWorld([0, 0, 0]);
  const dx = e[0] - p[0], dz = e[2] - p[2];
  const d = Math.hypot(dx, dz);
  B.range = d;
  // (out of sight, or the enemy beaten: the fight is over)
  if (G.struck || G.damage?.sunk) {
    B.state = 'won';
    return endBattle(sim, F, G.damage?.sunk ? 'the enemy founders: the fight is won' : 'the enemy has struck: the fight is won');
  }
  if (d > visibility(sim.weather) * 1.3) return endBattle(sim, F, 'the enemy lost from sight');
  // (one of them running and the range opening past the guns' for two minutes: he got away, or we did)
  if ((B.state === 'flight' || G.battle?.state === 'flight') && d > BATTLE.open * 1.2) {
    B.escT = (B.escT ?? 0) + dt;
    if (B.escT > BATTLE.escape) return endBattle(sim, F, B.state === 'flight' ? 'she gets away' : 'the enemy gets away');
  } else B.escT = 0;
  // (boarded, or boarding: the fight is on the decks, src/ship/tactics.js)
  if ((sim.world.boardings ?? []).some((b) => b.att === F || b.def === F)) return;
  // beaten: run, abandon her or strike (a weighted choice: src/ship/tactics.js chooseWhenBeaten); broken: run
  const D = damageOf(F);
  const able = ableShare(F);
  const beaten = D.sunk || able < 1 - BATTLE.strikeMen || D.hull < BATTLE.strikeHull || D.water > BATTLE.strikeWater;
  // (running, badly hurt, and overhauled: she cannot get away)
  const caught = B.state === 'flight' && d < BATTLE.range * 0.9 && D.hull < BATTLE.breakHull * 0.8;
  if (beaten || caught) {
    const c = chooseWhenBeaten(sim, F, G);
    if (caught || !B.pilot || F.lashedTo) c.w.flee = 0;
    const choice = Object.entries(c.w).sort((a, b) => b[1] - a[1])[0][0];
    B.choice = { choice, w: c.w };
    if (choice === 'abandon') {
      B.state = 'abandoned';
      say(sim, F, `abandons her (sinking: ${D.water.toFixed(0)} m³ aboard)`);
      abandonShip(sim, F);
      if (B.pilot) (B.pilot.route = []), F.ship.steer(null);
      return;
    }
    if (choice === 'strike') return strike(sim, F);
    if (B.state !== 'flight') {
      B.state = 'flight';
      say(sim, F, 'beaten: she runs for it');
      B.pilot?.hands.set(['foreTopsail', 'mainTopsail', 'mizzenTopsail', 'foreCourse', 'mainCourse', 'foreTopgallant', 'mainTopgallant', 'jib', 'flyingJib', 'foreTopmastStaysail', 'spanker']);
    }
  }
  const DG = damageOf(G);
  if (B.state !== 'flight' && B.pilot && !F.lashedTo && (D.hull < BATTLE.breakHull || D.rig < BATTLE.breakRig) && D.hull + D.rig < DG.hull + DG.rig) {
    B.state = 'flight';
    say(sim, F, 'badly cut up: she breaks off');
    // (cracking on: every sail she can carry)
    B.pilot.hands.set(['foreTopsail', 'mainTopsail', 'mizzenTopsail', 'foreCourse', 'mainCourse', 'foreTopgallant', 'mainTopgallant', 'jib', 'foreTopmastStaysail', 'spanker']);
  }
  // fouled or lashed to him: grapnels, then boarders if she has the men (src/ship/tactics.js)
  if (F.lashedTo === G) {
    B.state = 'grappled';
    const gap = Math.min(...linksOf(sim.world, F).map((L) => (L.kind === 'fouled' ? 0 : (L.len ?? 99) - L.rest)));
    // (the men to do it: more than his, or as many and him the worse hurt)
    const ratio = ableMen(F).length / Math.max(1, ableMen(G).length) * (piratical(F) ? 1.4 : 1) * (B.forced === 'board' ? 10 : 1);
    const DGs = damageOf(G), DFs = damageOf(F);
    if (gap < TACTICS.touch && (ratio > 1.1 || (ratio > 0.85 && DGs.hull + DGs.rig < DFs.hull + DFs.rig))) {
      say(sim, F, 'boarders away');
      board(sim, F, G);
    }
    return;
  }
  // (the lines just cut: a minute before she can throw them again, src/ship/tactics.js cut)
  const cleared = (F.clearOf?.G === G && F.clearOf.until > (sim.world.time ?? 0)) || (G.clearOf?.G === F && G.clearOf.until > (sim.world.time ?? 0));
  if (d < TACTICS.grapnel && !G.lashedTo && B.state === 'board' && !cleared) {
    lash(sim, F, G);
    return;
  }
  // at anchor, or at her berth: a spring on her cable turns her to bring him onto her broadside
  if (!B.pilot && B.state !== 'flight') {
    const ms = B.side ?? sideOf(F, G);
    const want = ms === 'port' ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
    if (F.mode === 'berth') {
      // (nothing bearing for a while: a bower let go, and off her voxels onto it)
      B.berthT = (B.berthT ?? 0) + dt;
      if (B.berthT > BATTLE.springAfter && d < BATTLE.open * 1.3 && Math.abs(wrap(want - s.body.yaw)) > 0.25) {
        const down = Object.values(s.anchors).some((a) => a.state === 'bottom');
        if (!down && !B.letGo) {
          B.letGo = true;
          F.crew?.order('letGo', 'bower.starboard');
          say(sim, F, 'a bower let go: she will ride to a spring on her cable');
        }
        if (down && getUnderWay(sim, F)) say(sim, F, 'off her berth: a spring on her cable');
      }
    } else if (Object.values(s.anchors).some((a) => a.state === 'bottom')) {
      B.spring = { want, e: springTo(F, want, dt) };
    }
  }
  B.tick -= dt;
  if (B.tick > 0) return;
  B.tick = 0.5;
  const C = F.crew;
  // the side the enemy is on: the guns' crews shifted over if he stays on the other
  const side = sideOf(F, G);
  if (C && B.side && side !== B.side) {
    B.sideT += 0.5;
    if (B.sideT > BATTLE.shift && d < BATTLE.open * 1.3) {
      say(sim, F, `the guns' crews over to the ${side} side`);
      manSide(F, side);
    }
  } else B.sideT = 0;
  // the course
  const P = B.pilot;
  // her canvas: engaged, "fighting sail" (the courses clewed up out of the guns' fire and smoke, the
  // topgallants and staysails in: topsails, jib and spanker, handy to manoeuvre); to close him, chase
  // him, board or ram him, every sail she has (BATTLE.fighting)
  if (P && B.state !== 'flight') {
    const crowd = B.forced === 'board' || B.forced === 'ram' || ['board', 'ram', 'chase', 'closing'].includes(B.state);
    const plan = crowd ? 'all' : B.state === 'engaged' ? 'fighting' : B.sails;
    if (plan && plan !== B.sails) {
      if (plan === 'all') P.hands.set(Object.keys(s.sails));
      else P.hands.furl(Object.keys(s.sails).filter((id) => !BATTLE.fighting.includes(id)));
      if (plan === 'all') say(sim, F, B.state === 'ram' || B.forced === 'ram' ? 'all sail: she bears down on him' : B.state === 'board' ? 'all sail: she runs down on him to board' : 'all sail: after him');
      else if (plan === 'fighting') say(sim, F, 'down to fighting sail');
      B.sails = plan;
    }
  }
  if (P && ['sail', 'home', 'roundUp'].includes(P.phase)) {
    const wind = headToWind(sim.weather?.windDir ?? 0); // her heading head to wind
    const up = [Math.cos(wind), -Math.sin(wind)]; // (the way up wind, x and z)
    if (B.state === 'flight') {
      // away from him: for the shore near, else broad off before the wind (src/ship/tactics.js fleeCourse)
      P.steerFor(fleeCourse(sim, F, G));
    } else if (B.state === 'ram' || (B.state !== 'board' && (B.ramCheck = (B.ramCheck ?? 0) - 0.5) <= 0 && wantsToRam(F, G, d))) {
      // ramming: for where he will be, all sail (given up after a while or out of reach)
      if (B.state !== 'ram') {
        B.state = 'ram';
        B.ramT = 0;
        say(sim, F, 'she bears down to ram him');
      }
      B.ramT += 0.5;
      if (B.forced !== 'ram' && (B.ramT > TACTICS.ram.give || d > TACTICS.ram.range * 1.3)) {
        B.state = 'engaged';
        B.ramCheck = 60;
      } else P.steerFor(ramCourse(F, G));
    } else if (B.state === 'board' || (d < 400 && ableMen(F).length > 1.3 * ableMen(G).length && damageOf(G).hull < 0.7) || (piratical(F) && d < 900 && ableMen(F).length > 0.9 * ableMen(G).length)) {
      // to board him: far off, for where she meets his beam on his track (an intercept: not a stern
      // chase after where he is); close, alongside (his beam, 13 m off), a little ahead on his heading
      if (B.state !== 'board') say(sim, F, 'she closes to board him');
      B.state = 'board';
      const gy = G.ship.body.yaw;
      const q = G.ship.toShip(p);
      const sd = q[2] >= 0 ? 1 : -1;
      if (d > BATTLE.boardNear) {
        const { at } = intercept(F, G, { off: [0, 0, sd * 13] });
        P.steerFor(Math.atan2(-(at[1] - p[2]), at[0] - p[0]));
      } else {
        const at = G.ship.toWorld([6, 0, sd * 13]);
        P.goTo([[at[0] + Math.cos(gy) * 40, at[2] - Math.sin(gy) * 40]]);
      }
    } else if (G.battle?.state === 'flight' && d > BATTLE.range * 0.8) {
      // the chase: for a point a little ahead of him (to come up on his quarter and range alongside)
      B.state = 'chase';
      const gy = G.ship.body.yaw;
      P.goTo([[e[0] + Math.cos(gy) * 120, e[2] - Math.sin(gy) * 120]]);
    } else if (d > BATTLE.close) {
      B.state = 'closing';
      const gy = G.ship.body.yaw;
      const ahead = [Math.cos(gy), -Math.sin(gy)];
      P.goTo([[e[0] + up[0] * 180 + ahead[0] * 140, e[2] + up[1] * 180 + ahead[1] * 140]]);
    } else {
      B.state = 'engaged';
      // the heading that puts him square on the manned side's beam (port: her +z towards him)
      const ms = B.side ?? side;
      let h = ms === 'port' ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
      // range: towards him when far, away when too close (her heading's + turns her bow to starboard)
      const sgn = ms === 'port' ? 1 : -1;
      // (him running down on her to board or ram: she holds him square on her beam to rake him as he
      // comes, not turning away: she could not outrun him on the course he forces, only show him her stern)
      const coming = G.battle?.state === 'board' || G.battle?.state === 'ram';
      if (d > BATTLE.range * 1.3) h -= sgn * 0.35;
      else if (d < BATTLE.range * 0.5 && !coming) h += sgn * 0.35;
      P.steerFor(wrap(h));
    }
  } else if (B.state === 'closing' && d < BATTLE.close) B.state = 'engaged';
  // the guns: laid for the range, fired as they bear
  if (!C || d > BATTLE.open) return;
  // ("between wind and water": the first graze just past him, the ball still low as it reaches him; or at his rig)
  B.aim = aimFor(F, G, B);
  C.laying = layFor(d + 30) + (B.aim === 'rig' ? Math.atan2(BATTLE.rigAim, d) : 0);
  const R = s.body.R;
  const crews = Object.values(C.guns ?? {});
  const bearing = [];
  for (const gc of crews) {
    // (ready, the match lit, not ordered already)
    if (gc.state !== 'ready' || !gc.atFire || gc.orders > 0) continue;
    const G0 = gc.G;
    // the bore's way in the world, level; the enemy's way from the gun
    const ax = G0.axis;
    const wx = R[0] * ax[0] + R[1] * ax[1] + R[2] * ax[2], wz = R[6] * ax[0] + R[7] * ax[1] + R[8] * ax[2];
    const m = s.toWorld(G0.muzzle);
    const tx = e[0] - m[0], tz = e[2] - m[2];
    const ang = Math.abs(wrap(Math.atan2(tz, tx) - Math.atan2(wz, wx)));
    // (her length: a gun bears if its line passes within her half length of her middle)
    const tol = Math.max(BATTLE.bear, Math.atan2(18, d));
    if (ang < tol) bearing.push(gc);
  }
  if (!bearing.length) return;
  // (a sea running: waiting for the roll, her side coming down for his hull, rising for his rig)
  const roll = rollRight(F, (B.side ?? side) === 'port' ? 1 : -1, B.aim, B);
  if (!roll.ok && (B.rollT = (B.rollT ?? 0) + 0.5) < BATTLE.rollWait) {
    B.waits = (B.waits ?? 0) + (B.rollT === 0.5 ? 1 : 0);
    return;
  }
  B.rollT = 0;
  B.onRoll = (B.onRoll ?? 0) + (roll.ok ? 1 : 0);
  const heel = s.state.heel ?? 0;
  for (const gc of bearing) {
    s.elevate(gc.gun, C.laying + heel * gc.s);
    C.order('fire', gc.gun);
  }
  B.shots += bearing.length;
  if (bearing.length >= Math.max(3, crews.length * 0.6)) B.broadsides++;
  say(sim, F, bearing.length >= Math.max(3, crews.length * 0.6) ? `a broadside (${bearing.length} guns) at ${d.toFixed(0)} m` : `${bearing.length} gun${bearing.length > 1 ? 's' : ''} fired as they bear at ${d.toFixed(0)} m`);
}
