import { friends, nationOf, NATIONS } from './nations.js';
import { damageOf, rigStruck, stepDamage } from './shipDamage.js';
import { flightRange } from './guns.js';
import { Pilot, headToWind } from './frigatePilot.js';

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
 *  - the enemy on the other side for BATTLE.shift s: the guns' crews shifted over (beat to quarters
 *    on that side);
 *  - broken (her hull under BATTLE.breakHull or her rig under BATTLE.breakRig, worse than his):
 *    she runs (before the wind, away from him);
 *  - beaten (her men down past BATTLE.strikeMen of them, her hull under BATTLE.strikeHull, the
 *    water aboard over BATTLE.strikeWater m³, or foundering): she strikes her colours: the flag
 *    comes down (F.struck; drawn: render/frigate.js), the guns secured, the sails let go; nobody
 *    fires at a ship that has struck. The other's fight is won: his guns secured, his voyage resumed.
 *
 *  - a monster (src/sim/kraken.js: w.krakens): the lookout sights it when it shows on the surface
 *    within BATTLE.monster m (less in fog and rain): a contact F.monster { kind: 'monster', kraken,
 *    p, range, seen }; the captain bears away from it (the pilot steered straight from it, the
 *    battle's courses left) until it has been out of sight for BATTLE.monsterLost s, then back on
 *    her route. Not a ship it has in its arms (F.seizedBy), nor one told not to (F.ignoreMonsters).
 *
 *   stepBattle(sim, F, dt)   (src/ship/frigateWorld.js stepFrigates, after her ship's step)
 *   F.battle  { enemy, state: 'closing' | 'engaged' | 'flight' | 'won' | 'struck', side, t, broadsides, log }
 */
export const BATTLE = {
  sight: 3000, // m: a lookout aloft sees a ship's topsails this far in clear weather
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
  monster: 1200, // m: a monster on the surface is seen this far
  monsterLost: 40, // s out of sight before she is back on her course
};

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
  }
}

/** A monster on the surface within sight (w.krakens): the contact F.monster, sighted, kept, lost. */
function monsters(sim, F) {
  const w = sim.world;
  const now = w.time ?? 0;
  const vis = Math.min(BATTLE.monster, visibility(sim.weather));
  const p = F.ship.toWorld([0, 0, 0]);
  let best = null, bd = vis;
  for (const K of w.krakens ?? []) {
    if (!K.visible) continue;
    const d = Math.hypot(K.p[0] - p[0], K.p[2] - p[2]);
    if (d < bd) (bd = d), (best = K);
  }
  const M = F.monster;
  if (best) {
    if (!M) {
      F.monster = { kind: 'monster', kraken: best, p: best.p.slice(), range: bd, first: now, seen: now, fleeing: false, tick: 0 };
      w.events?.push({ type: 'seaBattle', time: now, pos: best.p.slice(), name: `${NATIONS[nationOf(F)]?.adjective ?? ''} frigate: a monster sighted at ${bd.toFixed(0)} m` });
    } else Object.assign(M, { kraken: best, p: best.p.slice(), range: bd, seen: now });
  } else if (M && now - M.seen > BATTLE.monsterLost) {
    // gone: back on her course
    if (M.fleeing && M.pilot && M.saved) {
      const rest = M.saved.route.slice(M.saved.mark);
      if (rest.length) M.pilot.goTo(rest, { anchorAt: M.saved.anchorAt ?? undefined });
      w.events?.push({ type: 'seaBattle', time: now, name: `${NATIONS[nationOf(F)]?.adjective ?? ''} frigate: the monster is gone, back on her course` });
    }
    F.monster = null;
  }
}

/** The captain with a monster in sight: away from it (every half second the course straight from it). */
function fleeMonster(sim, F, dt) {
  const M = F.monster;
  if (!M || F.ignoreMonsters || F.seizedBy || F.struck || F.damage?.sunk) return;
  M.tick -= dt;
  if (M.tick > 0) return;
  M.tick = 0.5;
  const P = M.pilot ?? pilotOf(F);
  if (!P || !['sail', 'home', 'roundUp'].includes(P.phase)) return;
  if (!M.fleeing) {
    M.fleeing = true;
    M.pilot = P;
    // (her route kept: the battle's own saved one if she is in one)
    M.saved = F.battle?.saved ?? { route: P.route.map((m) => m.slice()), mark: P.mark, anchorAt: P.anchorAt };
    sim.world.events?.push({ type: 'seaBattle', time: sim.world.time ?? 0, name: `${NATIONS[nationOf(F)]?.adjective ?? ''} frigate: she bears away from the monster` });
  }
  const p = F.ship.toWorld([0, 0, 0]);
  P.steerFor(Math.atan2(M.p[2] - p[2], -(M.p[0] - p[0])));
}

/** The battle's step for one ship (after her ship's and her crew's). */
export function stepBattle(sim, F, dt) {
  F._look = (F._look ?? Math.random() * BATTLE.lookEvery) - dt;
  if (F._look <= 0) {
    F._look = BATTLE.lookEvery;
    if (!F.struck) lookout(sim, F);
    if (sim.world.krakens?.length || F.monster) monsters(sim, F);
  }
  if (F.monster) fleeMonster(sim, F, dt);
  if (F.damage) stepDamage(sim, F, dt);
  if (F.battle) captain(sim, F, dt);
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
  if (B.state === 'struck') return;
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
  // beaten: strike; broken: run
  const D = damageOf(F);
  const able = ableShare(F);
  if (D.sunk || able < 1 - BATTLE.strikeMen || D.hull < BATTLE.strikeHull || D.water > BATTLE.strikeWater) return strike(sim, F);
  // (running, badly hurt, and overhauled: she cannot get away)
  if (B.state === 'flight' && d < BATTLE.range * 0.9 && D.hull < BATTLE.breakHull * 0.8) return strike(sim, F);
  const DG = damageOf(G);
  if (B.state !== 'flight' && B.pilot && (D.hull < BATTLE.breakHull || D.rig < BATTLE.breakRig) && D.hull + D.rig < DG.hull + DG.rig) {
    B.state = 'flight';
    say(sim, F, 'badly cut up: she breaks off');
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
  if (P && F.monster?.fleeing) {
    // (a monster in sight: her course is away from it, fleeMonster)
  } else if (P && ['sail', 'home', 'roundUp'].includes(P.phase)) {
    const wind = headToWind(sim.weather?.windDir ?? 0); // her heading head to wind
    const up = [Math.cos(wind), -Math.sin(wind)]; // (the way up wind, x and z)
    if (B.state === 'flight') {
      // away from him, off the wind
      P.steerFor(Math.atan2(dz, -dx));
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
      if (d > BATTLE.range * 1.3) h -= sgn * 0.35;
      else if (d < BATTLE.range * 0.5) h += sgn * 0.35;
      P.steerFor(wrap(h));
    }
  } else if (B.state === 'closing' && d < BATTLE.close) B.state = 'engaged';
  // the guns: laid for the range, fired as they bear
  if (!C || d > BATTLE.open) return;
  // ("between wind and water": the first graze just past him, the ball still low as it reaches him)
  C.laying = layFor(d + 30);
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
  const heel = s.state.heel ?? 0;
  for (const gc of bearing) {
    s.elevate(gc.gun, C.laying + heel * gc.s);
    C.order('fire', gc.gun);
  }
  B.shots += bearing.length;
  if (bearing.length >= Math.max(3, crews.length * 0.6)) B.broadsides++;
  say(sim, F, bearing.length >= Math.max(3, crews.length * 0.6) ? `a broadside (${bearing.length} guns) at ${d.toFixed(0)} m` : `${bearing.length} gun${bearing.length > 1 ? 's' : ''} fired as they bear at ${d.toFixed(0)} m`);
}
