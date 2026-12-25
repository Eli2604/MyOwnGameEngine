/**
 * The film script's actions on a place's people, cars, helicopters and building (PLAN3 HE, FEAT-205 (b)): what were
 * the office raid's hooks, as generic actions whose numbers are the film's data (its scene file's `film`), registered
 * with cinema/filmScript.js (registerFilmActions). Each orders a world system and leaves the rest to it: the car's
 * driver (ai/carDriver.js), the helicopter's pilot and its fast-rope insert (ai/helicopter.js), the men on the ropes
 * (ai/rope.js, ai/windowEntry.js), the charge (sim/acts.js), the power and the cameras (sim/surveil.js), the laser mark
 * and the call (ai/laserMark.js), the flare (sim/signalFlares.js), the blocked way (ai/blockedWay.js), the gas
 * (sim/gas.js: let in at vents, carried by the air simulation; a man with a mask in his kit pulls it on).
 *
 * Actions (a: the action's data; points in the place's frame; who: one of the film's cast):
 *   drive     { car, all?, empty?, set?: {…}, brake?, engine?, after?: {…}, wipers? (true, false, auto, int, slow, fast, once), to?: [x, y|null, z|null], speed, direct, radius }
 *   car       { car, washer?: s, mark?: 'kind' (its wipers on or off), arrived?: 'kind' (where it stopped) }
 *   ground    { wet }                         the roads' surface wet through (sim/groundContact.js)
 *   surveil   {}                              the place's cameras and cabinets made (sim/surveil.js)
 *   adopt     { everyone: { car, driver, aboard, rest } } | { squad, order, as } | { guards: { not }, as, arms }
 *   stations  { posts: { id: [x, y, z] }, dies: { id: beat }, anim: { id: clip }, face: { id: point, '*': point } }
 *   embark    { who: [ids], vehicle }         into its seats in that order (sim/cars.js)
 *   disembark { who, vehicle, at: [x, y, z] (its frame), y, clip, dur }   out of it, standing beside it
 *   heli      { mission, from?, lz, spec, keep?, retask? }   the film's helicopter called in, or kept and retasked
 *   heliTeam  { as: [ids], at: [points], anim, or, heli }    its troops out of it (a jump past the insert)
 *   ropeEntry { … } (+ the beat's step)        down ropes from the roof through two windows (below)
 *   floorboard{ at, loose, age }               a loose board (it creaks: sim/boards.js)
 *   blocked   { squad: [call signs], by, at, kind, mark }   the way reported blocked
 *   shatter   { near, speed, side }            the window nearest a point broken
 *   laser     { who, at, squad, kind, describe, anim, mark } | { who, off } | { who, follow } (a step) | { reset }
 *   strafe    { from: { heli: [x, y, z] (its frame), or }, at, rounds, gap, spread, up, weapon, range, spare }
 *   power     { cabinet, off, cut?, by?, mark? }   a cabinet switched (its cable cut), the cameras dark
 *   charge    { who, at, n, kg, cover }        a charge set on a door (sim/acts.js c4Breach)
 *   charges   { clear }                        the charges not blown yet gone (a jump)
 *   unbusy    { who: [ids] }                   an act he was in ended (a jump)
 *   kit       { who, mask, maskIn? }           his mask to hand (or not), on in maskIn s
 *   set       { who: [ids], fields }           fields of his set (a jump: the masks off, no gas breathed)
 *   push      { kind, near: [x, z], r, force, at, dt }     a piece of furniture shoved
 *   knock     { near, r, vel, breakAfter }     the glass and screens on it knocked off (broken, cracked)
 *   smash     { from, to, r }                  a burst along a line: the glass it passes broken, screens cracked
 *   gas       { start } | { reset } | (a step) { vents, rate, dur, tint, sense: [{ at, over, mark, again? }], cast }
 *   flare     { who, yaw, kind, colour, squad, free, dir, mark }
 *   down      { who, for, clip }               knocked down and kept down
 *   handOver  { place, p, yaw, … }             the game begins there
 *   watch     (a step) { heli | car, near, within, notMode?, mark } | { camera, sees: { car, up }, mark }
 *   clock     { name, beat?, clear? }          the film's clock now (beat: s into the beat) kept by name; clear: forgotten
 *   weatherRamp (a step) { every, rate, fields: { name: { of: 'u' | 'k', add, mul, from, oneMinus, over, then, else } }, peak }
 *             the weather moved along the beat (u: how far through it, k: u × rate, at most 1), every s
 *   black     { clear } | { after, toEnd }      the beat's held blacks cleared, or one from s after now to s past its end
 *   drop      { who }                          a made person out of the film
 *   handOver  { place, p | from: Spot, toward?: Spot, drop?, yaw?, … }   the game begins there (facing toward, or yaw)
 * The place's magic and what is in it (FEAT-244: what were the spell hall's acts; any film may use them):
 *   adopt     { named: { id: name }, loose?: [ids], side? }   the cast taken from the world by their names (a man
 *                                              already the film's kept; another world: all taken again); loose: left
 *                                              to the zones of magic (director.magic); side: theirs from now on
 *   restore   {}                               the place put back as it was the first time a film did this (its weather,
 *                                              voxels, bodies, men, zones: cinema/hallReset.js; another world: taken anew)
 *   cast      { who, spell, at?: Spot, r?, self?, to?, power?, dir?, mark? }   he casts a spell (ai/magic.js castSpell):
 *                                              at a point (aimed at it), round himself, a way; I.casts keeps each
 *   grab      { who, spell, person | furniture, at?: Spot, aimUp?, mark? }   he takes hold of a man or a piece of
 *                                              furniture by telekinesis (ai/telekinesis.js), held aimUp m over where it was
 *   fling     { who, at: Spot, speed, mark? }  what he holds by telekinesis thrown at a point
 *   toss      { kinds: [furniture kinds], v, spread, drift, mark? }   those pieces thrown up at v m/s, spread apart
 *   shoot     { from: Spot, dir, weapon, range, mark? }   a round with no shooter (sim/wounds.js shoot; through a fluid wall too)
 *   throwStone{ from: Spot, v, mark? }          a stone thrown (sim/explosions.js: it lands with a knock)
 * Conditions: { place }, { jumped }, { rewound }, { alive }, { car, is: 'arrived' }, { world, min },
 *   { clock, over } (s of the film since), { clock, beat: true, at | over } (s into the beat: at its time + at, or more than over),
 *   { where: who, over: [x|null, y|null, z|null], standing }.
 * Spots: { spot: 'agent', unit, role, roped }, { spot: 'flare' } (the last signal flare), { spot: 'ground', x, z, y }
 *   (the ground's top there, y if none: a number or a Spot's), { spot: 'cast', of } (where one of the cast stands),
 *   { spot: 'floor', x, z, from, up } (the floor there: the lowest ground in a small cross round it, water too, looked
 *   for down from the height from; up m over it), { spot: 'furniture', of: kind } (a piece's body), { spot: 'middle',
 *   of: [ids] } (the middle of those of the cast).
 * Shots: { cctv: 'Car park', look, … } a security camera's picture (black while it has no power: sim/surveil.js).
 */
import { registerFilmActions, runActions, spotPoint } from './filmScript.js';
import { driveTo } from '../ai/carDriver.js';
import { setWiperMode, washer, glassInRain, wiperStatus } from '../sim/carWipers.js';
import { startEngine, carToWorld } from '../sim/carPhysics.js';
import { boardCar, leaveCar, placeAboard } from '../sim/cars.js';
import { exitSequence } from '../sim/occupants.js';
import { Helicopter, HeliAI } from '../ai/helicopter.js';
import { startRope } from '../ai/rope.js';
import { entryWindows } from '../ai/windowEntry.js';
import { breakPane, initWindows } from '../sim/windows.js';
import { switchCabinet, cutCable, cameraState, initSurveil, inCameraView } from '../sim/surveil.js';
import { c4Breach } from '../sim/acts.js';
import { markTarget } from '../ai/laserMark.js';
import { fireFlare } from '../sim/signalFlares.js';
import { reportBlocked } from '../ai/blockedWay.js';
import { ensureGas, gasAt } from '../sim/gas.js';
import { setBoard } from '../sim/boards.js';
import { breakPiece, pushPiece } from '../sim/furniture.js';
import { shoot } from '../sim/wounds.js';
import { marksOf } from '../sim/groundContact.js';
import { groundY } from './filmDirector.js';
import { groundAt } from '../sim/ground.js';
import { grab as tkGrab, grabPerson, release as tkRelease } from '../ai/telekinesis.js';
import { snapshotHall, restoreHall } from './hallReset.js';

const ids = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
const pt = (I, v) => (v && typeof v === 'object' && !Array.isArray(v) && v.spot ? spotPoint(I, v) : I.point ? I.point(v) : v?.slice?.() ?? null);
/** The cars of the running place a film names (params.film), the first or all. */
const carsNamed = (I, name) => (I.w.cars ?? []).filter((c) => c.params?.film === name);

// ------------------------------------------------------------------ cars

function drive(I, a) {
  for (const c of a.all ? carsNamed(I, a.car) : [I.car(a.car)]) {
    if (!c) continue;
    if (a.empty)
      for (const s of c.seats)
        if (s.who) {
          const m = s.who;
          leaveCar(c, m);
          if (m.inCar === c) m.inCar = null;
          m.alighting = null;
        }
    if (a.set) Object.assign(c, a.set);
    if (a.brake) c.input = { throttle: 0, brake: 1, steer: 0, handbrake: true };
    if (a.engine) startEngine(c);
    if (a.after) Object.assign(c, a.after);
    if (a.to) {
      const o = { speed: a.speed };
      if (a.direct) o.direct = true;
      if (a.radius != null) o.radius = a.radius;
      driveTo(c, [a.to[0] ?? c.x, a.to[1] ?? 0, a.to[2] ?? c.z], o);
    }
    if (a.wipers != null) setWiperMode(c, a.wipers); // (true: slow, false: off, or auto, int, slow, fast, once)
  }
}
function car(I, a) {
  const c = I.car(a.car);
  if (a.washer) washer(c, a.washer);
  if (a.mark) I.mark(a.mark, { on: !!c && wiperStatus(c).running });
  if (a.arrived) I.mark(a.arrived, { at: [c.x, c.z].map((v) => +v.toFixed(1)) });
  // (its glass's state made: the world's step wets it in the rain and runs the wipers, sim/carWipers.js)
  if (a.rainGlass && c) glassInRain(c);
}

// ------------------------------------------------------------------ the cast taken from the world

function adopt(I, a) {
  const w = I.w;
  if (a.everyone) {
    const c = I.car(a.everyone.car);
    w.enemies.forEach((e, k) => I.adopt(c.seats[0].who === e ? a.everyone.driver : c.seats.some((s) => s.who === e) ? a.everyone.aboard : `${a.everyone.rest}${k}`, e));
    return;
  }
  if (a.squad) {
    const sq = I.squad(a.squad);
    const ms = sq?.members?.() ?? w.enemies.filter((e) => e.unit === a.squad);
    ms.slice().sort((x, y) => a.order.indexOf(x.squad) - a.order.indexOf(y.squad)).forEach((m, k) => {
      if (k < a.as.length) I.adopt(a.as[k], m);
    });
    return;
  }
  if (a.guards) {
    const not = a.guards.not ?? [];
    const guards = w.enemies.filter((e) => !not.includes(e.unit) && !e.heliCrew && !e.civilian && e.side !== 'blue' && !/crew/.test(e.unit ?? ''));
    a.as.forEach((k, i) => {
      const e = guards[i];
      if (!e || I.person(k)) return;
      I.adopt(k, e);
      const arm = a.arms?.[k];
      if (arm === 'pistol') e.loadout = 'pistol';
      if (arm === 'unarmed') (e.loadout = 'unarmed'), (e.weapon = 'fists');
    });
  }
}
/** Each at his post as the beat finds him: those who die in a beat before it dead there, the others whole (a jump). */
function stations(I, a, hooks, B) {
  const k = I.beats.indexOf(B ?? I.beat);
  for (const [id, post] of Object.entries(a.posts)) {
    const c = I.person(id);
    if (!c) continue;
    const e = c.e;
    const diesIn = a.dies?.[id] ? I.beats.findIndex((x) => x.id === a.dies[id]) : Infinity;
    if (diesIn < k) {
      if (!e.dead) {
        I.put(id, post, { anim: 'die' });
        I.kill(id, 'before');
      }
      continue;
    }
    if (I.jumped || e.dead || e.thrown) {
      Object.assign(e, { dead: false, health: 100, thrown: null, knockedUntil: null, stunnedUntil: 0, gassed: false, gasDose: 0, animUntil: 0, meleeAt: null });
    }
    if (I.jumped || !c.placed) {
      I.put(id, post, { anim: a.anim?.[id] ?? 'idle', face: a.face?.[id] ?? a.face?.['*'] ?? null });
      c.placed = true;
    }
  }
}
/**
 * Into its seats in that order, seated as any man in a car is (sim/cars.js boardCar; m.inCar: drawn in his seat, the
 * driver's hands on the wheel, render/enemies.js carSeated). (Before, he had the seat's weight and clip but not
 * inCar: drawn as a squad's man standing where the seat was.)
 */
function embark(I, a) {
  const c = I.car(a.vehicle);
  ids(a.who).forEach((id, i) => {
    const m = I.man(id);
    if (m && boardCar(c, m, i) >= 0) m.inCar = c;
  });
  placeAboard(c);
}
/**
 * Out of it by his door (sim/occupants.js exitSequence: the door pushed open, his legs out, he ducks under the frame
 * and stands beside it, the door pushed shut; the car's getting-out clip, rig/rigParts.js car.getOut); the film's
 * walk for him waits till he is out (cinema/filmDirector.js busy). A car still moving, or a world that does not
 * step its people: put beside it at `at` (its frame), the clip played `dur` s.
 */
function disembark(I, a) {
  const c = I.car(a.vehicle);
  const m = I.man(a.who);
  if (!c || !m) return;
  if (!c.bk && Math.hypot(c.vx ?? 0, c.vz ?? 0) < 0.5 && exitSequence(c, m, { done: () => I.mark(`out:${a.who}`, { again: true }) })) {
    m.aboard = null;
    return;
  }
  leaveCar(c, m);
  m.aboard = null;
  m.inCar = null;
  I.put(a.who, carToWorld(c, a.at).map((v, j) => (j === 1 && a.y != null ? a.y : v)), { anim: a.clip ?? 'idle' });
  m.animT = I.w.time;
  m.animUntil = I.w.time + (a.dur ?? 1);
}

// ------------------------------------------------------------------ the helicopter

/** The film's helicopter: called in (mission insert: from far off to the landing zone; else circling over it). A jump: the one there made again. */
function callHeli(I, a) {
  const sim = I.sim();
  const w = sim.world;
  const mission = a.mission ?? 'insert';
  let s = (w.helis ??= []).find((h) => h.film);
  if (s && a.keep) {
    const h = s.ai;
    if (a.retask && h && h.mission === 'insert' && h.mode !== 'orbit') h.mission = a.retask;
    return s;
  }
  const team = a.team ?? [];
  if (s && (I.jumped || mission !== 'insert')) {
    // (a jump: the one there is taken away, its men too, and made again as the beat wants it)
    w.enemies = w.enemies.filter((e) => e.heliCrew !== s.ai?.id || I.person(team.find((id) => I.man(id) === e)));
    w.ropes = (w.ropes ?? []).filter((r) => r.owner !== s.ai?.id);
    w.helis.splice(w.helis.indexOf(s), 1);
    s = null;
    // (and the team of a helicopter before it, left standing by a jump that went on past this beat: a
    // jump back to the insert has only the new one's men, on its ropes)
    if (mission === 'insert') w.enemies = w.enemies.filter((e) => e.unit !== a.spec.callsign || e.aboard != null);
  }
  if (s) return s;
  const lz = a.lz;
  const from = mission === 'insert' ? a.from : [lz[0] - 50, 0, lz[2]];
  s = { film: true, p: from, lz: lz.slice(), side: a.spec.side, yaw: Math.atan2(lz[0] - from[0], lz[2] - from[2]), mission, soldiers: mission === 'insert' ? a.spec.soldiers : 2 };
  const { side, soldiers, ...rest } = a.spec;
  Object.assign(s, rest);
  w.helis.push(s);
  sim.heliAI ??= new HeliAI(sim);
  s.ai = new Helicopter(s, sim.heliAI.host());
  return s;
}
/** The helicopter's troops of the film's unit, out of it (role troop). */
const troopsOf = (I, unit) => I.w.enemies.filter((e) => e.unit === unit && e.role === 'troop');
/** A jump into a beat after the insert: the team made (a helicopter's troops, out of it) and put where the beat wants them. */
function heliTeam(I, a) {
  const team = a.as;
  if (team.every((id) => I.person(id))) {
    if (I.jumped) team.forEach((id, k) => a.at[k] && I.put(id, a.at[k], { anim: a.anim }));
    return;
  }
  const s = callHeli(I, { ...a.heli, mission: 'overwatch', team });
  // (its men made as its troops are, then out of it: the film's)
  const H = s.ai;
  const tmp = new Helicopter({ ...s, film: false, soldiers: 6, mission: 'overwatch', p: s.p.slice() }, { ...H.host, addCrew: (e) => I.w.enemies.push(e) });
  const troops = tmp.crew.filter((e) => e.role === 'troop');
  for (const e of tmp.crew) if (e.role !== 'troop') I.w.enemies.splice(I.w.enemies.indexOf(e), 1);
  troops.forEach((e, k) => {
    Object.assign(e, { aboard: null, guardCtl: false, seat: null, frame: null, seatYaw: null, eye: null });
    e.heliCrew = H.id;
    I.adopt(team[k], e);
    I.put(team[k], a.at[k] ?? a.or, { anim: a.anim });
  });
}

// ------------------------------------------------------------------ the windows and the rope work

/** Every pane of a window broken, struck from outside (side 1) or in (side -1). */
function shatterWindow(sim, wi, speed = 4, side = 1) {
  const W = sim.world.windows?.[wi];
  if (!W?.panes) return true;
  W.panes.forEach((Pn, k) => {
    if (!Pn.broken) breakPane(sim, wi, k, { side, speed });
  });
  return W.panes.every((Pn) => Pn.broken);
}
/** The window nearest p (its index). */
function windowNear(w, p) {
  let best = -1, bd = Infinity;
  (w.windows ?? []).forEach((W, i) => {
    if (!W.origin) return;
    const d = Math.hypot(W.origin[0] - p[0], W.origin[1] + 1 - p[1], W.origin[2] - p[2]);
    if (d < bd) (bd = d), (best = i);
  });
  return best;
}
/** A window-entry rope for one man over a window (ai/windowEntry.js's, made by the film): his to go down. */
function windowRope(I, id, pick) {
  const { E, n, g } = pick.ed;
  const rope = { id: `rope-film-${id}`, kind: 'rappel', top: E.slice(), bottom: [E[0] + n[0] * 0.08, g, E[2] + n[1] * 0.08], out: n.slice(), owner: I.man(id), rigged: true, lowered: true, anchor: { p: [E[0] - n[0] * 0.15, E[1], E[2] - n[1] * 0.15], kind: 'edge' }, quick: true, window: pick };
  const w = I.w;
  w.ropes = (w.ropes ?? []).filter((r) => r.id !== rope.id);
  w.ropes.push(rope);
  w.events.push({ type: 'ropeDown', pos: E.slice(), time: w.time, name: 'a rope over the edge' });
  return rope;
}
/**
 * The rope work ({ act: 'ropeEntry', … } as the beat's enter; the same as its step): the team's four come down the
 * helicopter's fast ropes onto the roof; two (ropers) to the wall's edge over a window each, two (cover) to the other
 * edges; the ropers anchor and go over, the first sets a glass breaker on his window, on "Go!" it fires and the
 * second swings in through his; the cover follow them down; each man in to his corner of the room, weapon up.
 * R: { team, unit, roof, wall: { x, out: [x, z] }, windows: [z, z], room: { y, x }, cover: [point, point],
 *      coverFace: [point, point], ropeFace: x, back, speed, lines: { edges, go }, inside: { … } }
 */
function ropeEntry(I, a) {
  if (I.stepDt != null) return ropeStep(I, a);
  const sim = I.sim();
  initWindows(sim.world);
  const picks = {};
  a.windows.forEach((z, k) => {
    const wins = entryWindows(sim, [a.wall.x, a.roof, z], a.wall.out, a.roof, [a.room.x, a.room.y, z]);
    picks[k] = wins[0] ?? null;
  });
  I.roof = { picks, phase: 'fastrope', t: 0 };
  if (I.clocks) delete I.clocks.inside;
  if (I.jumped) {
    for (const id of a.team) I.release(id);
    callHeli(I, { ...a.heli, mission: 'insert', team: a.team });
    // (straight over the roof, hovering)
    const h = I.heli();
    h.p = a.hover.slice();
    h.v = [0, 0, 0];
  }
}
function ropeStep(I, a) {
  const R = I.roof;
  const dt = I.stepDt;
  R.t += dt;
  const sim = I.sim();
  const [r1, r2, c1, c2] = a.team;
  // the team's men down on the roof: the film's
  for (const e of troopsOf(I, a.unit)) {
    if (e.filmId || e.rope || e.aboard != null || e.dead) continue;
    if (e.p[1] < a.roof - 0.5) continue;
    const id = a.team.find((k) => !I.person(k));
    if (!id) break;
    I.adopt(id, e);
    I.put(id, e.p, { anim: a.anim });
    I.mark('onRoof', { again: true, who: id });
  }
  if (troopsOf(I, a.unit).some((e) => (e.rope?.rope ?? e.rope)?.kind === 'fastrope')) I.mark('fastRope');
  const n = a.team.filter((id) => I.person(id)).length;
  const P0 = R.picks[0], P1 = R.picks[1];
  if (R.phase === 'fastrope' && n >= a.team.length) {
    R.phase = 'edges';
    R.t = 0;
    I.mark('toEdges');
    // two to the wall's edge over their windows, two to the other edges to cover
    const back = (pk) => [pk.ed.E[0] + a.back, a.roof, pk.ed.E[2]];
    I.walk(r1, [back(P0)], { speed: a.speed, anim: 'anchorRope', face: [a.ropeFace, a.roof, P0.ed.E[2]] });
    I.walk(r2, [back(P1)], { speed: a.speed, anim: 'anchorRope', face: [a.ropeFace, a.roof, P1.ed.E[2]] });
    I.walk(c1, [a.cover[0]], { speed: a.speed, anim: 'kneelAim', face: a.coverFace[0] });
    I.walk(c2, [a.cover[1]], { speed: a.speed, anim: 'kneelAim', face: a.coverFace[1] });
    I.line(a.lines.edges);
  }
  if (R.phase === 'edges' && a.team.every((id) => I.arrived(id)) && R.t > 2) {
    I.mark('atEdges');
    R.phase = 'ropes';
    R.t = 0;
    for (const id of [r1, r2]) I.play(id, 'anchorRope', 2.2);
  }
  if (R.phase === 'ropes' && R.t > 3.6) {
    R.phase = 'over';
    R.t = 0;
    R.ropes = { [r1]: windowRope(I, r1, P0), [r2]: windowRope(I, r2, P1) };
    for (const id of [r1, r2]) {
      const m = I.man(id);
      m.winEntry = { film: true };
      m.ropeQuick = true;
      if (startRope(sim, m, R.ropes[id])) I.mark('overTheEdge', { again: true, who: id });
    }
  }
  if (R.phase === 'over') {
    const m1 = I.man(r1), m2 = I.man(r2);
    if (m1.rope?.phase === 'hang' && !m1.rope.act && !R.placing) {
      R.placing = true;
      m1.rope.act = 'place';
      I.mark('placing');
    }
    if (m1.rope?.placed && !R.device) {
      const pk = P0, W = pk.W;
      R.device = { p: [W.origin[0] + W.out[0] * 0.02 + (W.across?.[0] ?? 0) * 0.18, pk.sill + Math.min(1.25, (W.params?.height ?? 1.4) * 0.6), W.origin[2] + W.out[2] * 0.02 + (W.across?.[2] ?? 0) * 0.18], out: [W.out[0], 0, W.out[2]], t0: I.w.time, fired: null, wi: pk.wi };
      (I.w.glassBreakers ??= []).push(R.device);
      I.w.events.push({ type: 'glassBreaker', pos: R.device.p.slice(), time: I.w.time, name: a.breakerName });
      I.mark('breakerSet');
    }
    if (R.device && m2.rope?.phase === 'hang' && !R.go) {
      R.go = I.t + a.goAfter;
      I.mark('goCalled');
      I.line(a.lines.go);
    }
    if (R.go && I.t >= R.go && !R.went) {
      R.went = true;
      I.w.events.push({ type: 'windowGo', pos: m1.p.slice(), time: I.w.time, name: 'Go!' });
      // the breaker fires: its pane shatters at once; the second swings out and comes in through his feet first
      R.device.fired = I.w.time;
      if (shatterWindow(sim, P0.wi, 3, 1)) I.mark('glass:breaker');
      m1.rope.act = 'enter';
      m2.rope.onPane = () => {
        const ok = shatterWindow(sim, P1.wi, 6.5, 1);
        if (ok) I.mark('glass:swing');
        return ok;
      };
      m2.rope.act = 'swing';
    }
    for (const id of [r1, r2]) if (I.man(id).cameIn) I.mark(`in:${id}`);
    // the two at the edges follow down the ropes once their men are in
    if (I.saw(`in:${r1}`) && I.saw(`in:${r2}`) && !R.follow) {
      R.follow = true;
      I.walk(c1, [[P0.ed.E[0] + 0.8, a.roof, P0.ed.E[2] + 0.5]], { speed: 2.6, anim: 'crouchAim' });
      I.walk(c2, [[P1.ed.E[0] + 0.8, a.roof, P1.ed.E[2] - 0.5]], { speed: 2.6, anim: 'crouchAim' });
    }
    if (R.follow) {
      for (const [id, rid] of [[c1, r1], [c2, r2]]) {
        const m = I.man(id);
        if (m.rope) {
          if (m.rope.phase === 'hang' && !m.rope.act) m.rope.act = 'enter';
          continue;
        }
        if (m.cameIn || !I.arrived(id) || m.p[1] < a.roof - 0.5) continue;
        m.winEntry = { film: true };
        startRope(sim, m, R.ropes[rid]);
      }
      for (const id of [c1, c2]) if (I.man(id).cameIn) I.mark(`in:${id}`);
    }
    if (a.team.every((id) => I.man(id).cameIn) && !R.inside) {
      R.inside = I.t;
      (I.clocks ??= {}).inside = I.t;
      I.mark('inside');
    }
  }
  // the inside: each man that came in to his corner of the room, weapon up
  const IN = a.inside;
  for (const id of a.team) {
    const c = I.person(id);
    const m = c?.e;
    if (!m?.cameIn || m.rope || c.inRoom) continue;
    c.inRoom = true;
    const north = m.p[2] < IN.split;
    I.put(id, m.p, { anim: a.anim });
    I.walk(id, [[m.p[0] + IN.step, a.room.y, north ? IN.z[id][0] : IN.z[id][1]]], { speed: 1.2, anim: a.anim, face: [IN.face[0], a.room.y + 1.2, north ? IN.face[1] : IN.face[2]], gait: 'aimWalk' });
  }
}

// ------------------------------------------------------------------ the building's systems

function blocked(I, a) {
  let sq = null;
  for (const u of ids(a.squad)) if ((sq = I.squad(u))) break;
  const m = I.man(a.by);
  const B = sq ? reportBlocked(sq, m, a.at, a.kind ?? 'obstacle') : null;
  if (a.mark) I.mark(a.mark, { by: a.by, marked: !!B });
}
function shatter(I, a) {
  const wi = windowNear(I.w, a.near);
  if (wi >= 0) shatterWindow(I.sim(), wi, a.speed ?? 4, a.side ?? 1);
}
function laser(I, a) {
  if (a.reset) return void (I.lasers = {});
  const L = (I.lasers ??= {});
  if (a.off) {
    const D = L[a.who];
    if (D) D.on = false;
    return;
  }
  if (a.follow) {
    const D = L[a.who];
    if (D?.film && D.on) {
      const m = I.man(a.who), g = I.man(D.filmAt);
      D.from = [m.p[0], m.p[1] + 1.5, m.p[2]];
      D.to = D.aim = [g.p[0], g.p[1] + 1.2, g.p[2]];
      D.p = g.p.slice();
    }
    return;
  }
  const sim = I.sim();
  const sq = I.squad(a.squad);
  const m = I.man(a.who);
  const g = I.man(a.at);
  m.yaw = Math.atan2(g.p[0] - m.p[0], g.p[2] - m.p[2]);
  m.anim = a.anim ?? 'kneelAim';
  let D = null;
  try {
    D = sq ? markTarget(sim, sq, m, g, { kind: a.kind, describe: a.describe }) : null;
  } catch {
    D = null;
  }
  if (!D) {
    // (no line of sight the designator accepts through the frame: the film holds the dot on him itself)
    D = { by: m, sq, target: g, p: g.p.slice(), from: [m.p[0], m.p[1] + 1.5, m.p[2]], to: [g.p[0], g.p[1] + 1.3, g.p[2]], aim: [g.p[0], g.p[1] + 1.3, g.p[2]], on: true, t0: I.w.time, until: I.w.time + 20, film: true };
    (I.w.laserMarks ??= []).push(D);
    (I.w.lasers ??= []).push(D);
    I.w.events.push({ type: 'laserOn', pos: D.to.slice(), time: I.w.time, name: a.squad });
  }
  D.filmAt = a.at;
  L[a.who] = D;
  if (a.mark) I.mark(a.mark, { mission: !!D.mission });
}
function strafe(I, a) {
  const h = I.heli();
  const g = I.man(a.at);
  if (!g || g.dead) return;
  const from = h && a.from.heli ? h.toWorld(a.from.heli) : a.from.or;
  const sp = a.spread ?? 0.6;
  for (let k = 0; k < a.rounds; k++)
    I.later(k * a.gap, () => {
      const to = [g.p[0] + (Math.random() - 0.5) * sp, g.p[1] + (a.up ?? 1) + (Math.random() - 0.5) * sp, g.p[2]];
      shoot(I.sim(), from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]], { shooter: null, weapon: a.weapon ?? 'mg', range: a.range ?? 160, ignore: (o) => o.side === a.spare });
    });
}
function power(I, a) {
  const sim = I.sim();
  const C = (I.w.cabinets ?? []).find((q) => q.name === a.cabinet);
  const m = a.by ? I.man(a.by) : undefined;
  if (C) {
    if (m) switchCabinet(sim, C, !a.off, m);
    else switchCabinet(sim, C, !a.off);
    if (a.cut) cutCable(sim, [C.main?.a?.[0] ?? C.p[0], C.main?.a?.[1] ?? 0.2, C.main?.a?.[2] ?? C.p[2]], a.cut, m);
  }
  if (a.mark) I.mark(a.mark, { cameras: (I.w.cctvs ?? []).filter((c) => !cameraState(c).up).length });
}
function charge(I, a) {
  const m = I.man(a.who);
  c4Breach(I.sim(), m, a.at, a.n, { kg: a.kg, cover: a.cover });
}
function push(I, a) {
  const d = (I.w.furniture ?? []).find((Pc) => Pc.kind === a.kind && Math.hypot(Pc.body.pos[0] - a.near[0], Pc.body.pos[2] - a.near[1]) < a.r);
  if (d) pushPiece(I.sim(), d, a.force, a.at, a.dt);
}
/** Things on the floor round p: the furniture pieces within r (bodies). */
function piecesNear(w, p, r, f = () => true) {
  return (w.furniture ?? []).filter((Pc) => Pc.state === 'ok' && Pc.body && Math.hypot(Pc.body.pos[0] - p[0], Pc.body.pos[2] - p[2]) < r && Math.abs(Pc.body.pos[1] - p[1]) < 2 && f(Pc));
}
function knock(I, a) {
  for (const Pc of piecesNear(I.w, a.near, a.r, (q) => q.def.breaks === 'glass' || q.def.screen != null)) {
    Pc.body.vel = a.vel.slice();
    if (Pc.def.breaks === 'glass') I.later(a.breakAfter ?? 0.3, () => breakPiece(I.sim(), Pc, 'knocked'));
    else Pc.crack = true;
  }
}
/** A burst along a line: what glass it passes breaks, screens crack (the rounds' own path: sim/wounds.js). */
function smash(I, a) {
  const w = I.w;
  const from = pt(I, a.from), to = pt(I, a.to);
  const r = a.r ?? 0.35;
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const L = Math.hypot(...d) || 1;
  let n = 0;
  for (const Pc of w.furniture ?? []) {
    if (Pc.state !== 'ok' || !Pc.body) continue;
    const q = Pc.body.pos;
    const t = Math.max(0, Math.min(1, ((q[0] - from[0]) * d[0] + (q[1] - from[1]) * d[1] + (q[2] - from[2]) * d[2]) / (L * L)));
    const c = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
    if (Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) > r) continue;
    if (Pc.def.breaks === 'glass') {
      Pc.body.vel = [d[0] / L * 3, 1, d[2] / L * 3];
      breakPiece(I.sim(), Pc, 'shot');
      n++;
    } else if (Pc.def.screen != null && !Pc.cracked) {
      Pc.crack = true;
      n++;
    }
  }
  if (n) I.mark('labSmashed', { again: true, n });
  return n;
}

// ------------------------------------------------------------------ the gas

function gas(I, a) {
  const G = (I.gas ??= { t: null });
  if (a.reset) return void (I.gas = { t: null });
  if (a.start) return void (G.t = I.t);
  if (I.stepDt == null) return;
  const dt = I.stepDt;
  if (G.t != null && I.t - G.t < a.dur) ventGas(I, a, dt);
  if (G.t == null) return;
  const sim = I.sim();
  // how far it has spread
  const got = (a.sense ?? []).map((S) => gasAt(sim, S.at));
  (a.sense ?? []).forEach((S, k) => {
    if (got[k] > S.over) I.mark(S.mark, S.s ? { mg: +got[k].toFixed(S.digits ?? 0), s: +(I.t - G.t).toFixed(1) } : { mg: +got[k].toFixed(S.digits ?? 0) });
  });
  // masks on (their kit: sim/gas.js), the men without choke
  for (const id of a.cast) {
    const c = I.person(id);
    const m = c?.e;
    if (!m || m.dead) continue;
    if (m.maskAt != null && !m.maskOn && !c.masking) {
      c.masking = true;
      m.anim = 'gearUp';
      m.animT = I.w.time;
      m.animUntil = I.w.time + 2.2;
    }
    if (m.maskOn) I.mark('maskOn', { again: !I.log.some((e) => e.kind === 'maskOn' && e.who === id), who: id });
    if ((m.gasDose ?? 0) > 2 && !m.maskOn && (c.coughT ?? 0) <= I.t) {
      c.coughT = I.t + 1.6;
      I.mark('choking', { again: !I.log.some((e) => e.kind === 'choking' && e.who === id), who: id });
      if (!m.thrown && !(m.animUntil > I.w.time)) {
        m.anim = m.gassed ? 'woundedDown' : 'hit';
        m.animT = I.w.time;
        m.animUntil = I.w.time + (m.gassed ? 6 : 1.2);
        c.anim = m.gassed ? 'woundedDown' : c.anim;
      }
    }
  }
}
/** The gas let in at the vents this step (and a little smoke tinted with it: what shows of it). */
function ventGas(I, a, dt) {
  const sim = I.sim();
  const w = sim.world;
  const g = ensureGas(w);
  const m = a.rate * dt;
  for (const v of a.vents) {
    const c = sim.airCellAt(v[0], v[1], v[2]);
    if (c < 0) continue;
    g[c] += m;
    const sm = m * 0.3;
    w.smoke[c] += sm;
    w.smokeR[c] += sm * a.tint[0];
    w.smokeG[c] += sm * a.tint[1];
    w.smokeB[c] += sm * a.tint[2];
  }
}

// ------------------------------------------------------------------ the rest

/** The weather moved along the beat (a step): every `every` s, each field by u (how far through it) or k (u × rate, at most 1). */
function weatherRamp(I, a) {
  I.weatherT -= I.stepDt;
  if (I.weatherT > 0) return;
  I.weatherT = a.every;
  const u = I.stepU;
  const k = Math.min(1, u * a.rate);
  const patch = {};
  for (const [name, f] of Object.entries(a.fields)) {
    const x = f.of === 'u' ? u : k;
    if (f.over != null) patch[name] = x > f.over ? f.then : f.else ?? 0;
    else if (f.from != null) patch[name] = Math.max(0, (x - f.from) / (1 - f.from)) * f.mul;
    else if (f.oneMinus) patch[name] = f.mul * (1 - x);
    else patch[name] = f.add != null ? f.add + f.mul * x : f.mul * x;
  }
  I.weather(patch);
  if (k >= 1 && a.peak) I.mark(a.peak);
}

function flare(I, a) {
  const m = I.man(a.who);
  if (a.yaw != null) m.yaw = a.yaw;
  const F = fireFlare(I.sim(), m, { kind: a.kind ?? 'signal', colour: a.colour ?? 'red', sq: a.squad ? I.squad(a.squad) : null, free: !!a.free, dir: a.dir });
  if (a.mark) I.mark(a.mark, { ok: !!F });
}
function down(I, a) {
  const e = I.man(a.who), c = I.person(a.who);
  const clip = a.clip ?? 'woundedDown';
  Object.assign(e, { knockedUntil: I.w.time + a.for, stunnedUntil: I.w.time + a.for, anim: clip, animUntil: 0 });
  c.anim = clip;
}
function watch(I, a) {
  if (a.camera) {
    const cam = (I.w.cctvs ?? []).find((q) => q.name === a.camera);
    const c = I.car(a.sees.car);
    if (cam && c && inCameraView(cam, [c.x, c.y + (a.sees.up ?? 1), c.z])) I.mark(a.mark, { camera: cam.name });
    return;
  }
  if (a.heli) {
    const h = I.heli();
    if (!h) return;
    const d = Math.hypot(h.p[0] - a.near[0], h.p[2] - a.near[2]);
    if (d < a.within && (!a.notMode || h.mode !== a.notMode)) I.mark(a.mark, a.notMode ? { mode: h.mode } : { d: +d.toFixed(0) });
    return;
  }
  if (a.speedOver != null) {
    const c = I.car(a.car);
    if (c && Math.abs(c.u) > a.speedOver) I.mark(a.mark, { speed: +Math.abs(c.u).toFixed(1) });
    return;
  }
  if (a.spray != null) {
    const sp = I.w.groundMarks?.spray?.length ?? 0;
    if (sp > a.spray) I.mark(a.mark, { n: sp });
  }
}

/** A security camera's picture ({ cctv: 'Car park', look, at, … }): from where it is, its grade (grey, grain, the lens's barrel), dead without power. */
const CCTV_LENS = { grade: 'Black & white', grain: 0.55, distortion: 0.32, vignette: 0.55, letterbox: '16:9', chromatic: 0.2, bloom: 0.2, dof: false, fstop: 8, exposure: 0.4 };
const cctvNamed = (I, name) => (I.w.cctvs ?? []).find((q) => q.name === name);
function cctvShot(S) {
  const { cctv: name, ...rest } = S;
  return {
    cam: 'static', name: `cctv:${name}`, lens: CCTV_LENS,
    pos: (I) => {
      const c = cctvNamed(I, name);
      return c ? [c.p[0] + c.face[0] * 0.25, c.p[1] - 0.12, c.p[2] + c.face[2] * 0.25] : null;
    },
    look: rest.look,
    feed: (I) => {
      const c = cctvNamed(I, name);
      if (!c) return false;
      if (!I.w.surveilReady) initSurveil(I.sim());
      return cameraState(c).up;
    },
    ...rest,
  };
}

// ------------------------------------------------------------------ the place's magic (FEAT-244)

/**
 * The floor at x, z: down from the height from to the first solid (water too), the lowest of a few spots round it
 * (a step aside: not up a dummy's post), up m over it.
 */
export function floorAt(w, x, z, from, up = 0) {
  const o = { from, through: 'none', liquid: true, sea: false, ice: false, bodies: false };
  const col = (px, pz) => groundAt(w, px, pz, o)?.y ?? 0;
  let lo = col(x, z);
  for (const [dx, dz] of FLOOR_CROSS) lo = Math.min(lo, col(x + dx, z + dz));
  return lo + up;
}
/** Where floorAt looks round a point (m). */
const FLOOR_CROSS = [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]];

/** The middle of points (each coordinate's share added in order), up m over it; null for none. */
export function middleOf(points, up = 0) {
  if (points.length === 0) {
    return null;
  }

  const c = [0, 0, 0];
  for (const p of points) {
    c[0] += p[0] / points.length;
    c[1] += p[1] / points.length;
    c[2] += p[2] / points.length;
  }
  c[1] += up;

  return c;
}

/** A piece of the place's furniture by its kind: its rigid body. */
export function furnitureBody(I, kind) {
  const f = (I.w.furniture ?? []).find((x) => x.kind === kind);
  return f?.body ?? (I.sim().rigid?.physics?.bodies ?? []).find((b) => b.userData?.furniture?.kind === kind) ?? null;
}

/** The cast taken from the world by their names (another world than the one they were taken from: all taken again). */
function adoptNamed(I, a) {
  const w = I.w;
  if (I.namedWorld !== w) {
    for (const id of [...I.cast.keys()]) I.release(id);
    I.namedWorld = w;
  }
  for (const [id, name] of Object.entries(a.named)) {
    if (I.cast.get(id)?.e) continue;
    const e = (w.enemies ?? []).find((x) => x.name === name);
    if (!e) continue;
    const c = I.adopt(id, e);
    c.loose = (a.loose ?? []).includes(id);
    if (a.side) e.side = a.side;
  }
}
/** The place as it was the first time a film did this (its snapshot then; another world: a new one). */
function restore(I) {
  const sim = I.sim();
  if (I.restoreWorld !== I.w) {
    I.restoreSnap = null;
    I.restoreWorld = I.w;
  }
  if (!I.restoreSnap) I.restoreSnap = snapshotHall(sim, sim.magicHost?.().weather?.() ?? sim.weather);
  restoreHall(sim, I.restoreSnap, { weather: (patch) => I.weather(patch) });
}
/** He turns to a point (his aim with it). */
function aimAt(I, who, m, p) {
  const d = [p[0] - m.p[0], p[1] - (m.p[1] + 1.5), p[2] - m.p[2]];
  const L = Math.hypot(...d) || 1;
  for (let k = 0; k < 3; k++) d[k] /= L;
  m.yaw = Math.atan2(d[0], d[2]);
  m.aimDir = d;
  const c = I.cast.get(who);
  if (c) c.face = null;
  return d;
}
/** What came of a cast: kept on I.casts, marked. */
function castDone(I, spell, res, mark) {
  (I.casts ??= []).push({ spell, beat: I.beat?.id ?? null, t: +I.t.toFixed(2), ok: !!res?.ok, why: res?.why ?? '' });
  if (mark) I.mark(mark, { again: true, ok: !!res?.ok, why: res?.why ?? '' });
  if (!res?.ok) console.warn(`film: ${spell} not cast: ${res?.why}`);
  return res;
}
/** He casts a spell (ai/magic.js castSpell through the sim): at a point, round himself, a way. */
function cast(I, a) {
  const m = I.man(a.who);
  const sim = I.sim();
  if (!m || !sim) return { ok: false, why: 'no caster' };
  m.focus = FULL_FOCUS;
  const o = {};
  if (a.self) o.self = true;
  if (a.to) o.to = a.to;
  if (a.power) o.power = a.power;
  if (a.dir) o.dir = a.dir.slice();
  const p = a.at ? pt(I, a.at) : null;
  if (p) {
    o.at = p;
    if (a.r) o.r = a.r;
    aimAt(I, a.who, m, p);
  } else if (o.dir) m.yaw = Math.atan2(o.dir[0], o.dir[2]);
  const res = sim.castSpell ? sim.castSpell(m, a.spell, o) : { ok: false, why: 'no castSpell' };
  return castDone(I, a.spell, res, a.mark);
}
/** A caster's focus as a film has him cast (he never runs short). */
const FULL_FOCUS = 100;
/** How long his casting pose lasts (s): taking hold, throwing. */
const CAST_POSE = { grab: 0.8, fling: 0.6 };
/** He takes hold of a man or a piece of furniture by telekinesis (ai/telekinesis.js). */
function grab(I, a) {
  const m = I.man(a.who);
  if (!m || !I.sim()) return { ok: false, why: 'no caster' };
  m.focus = FULL_FOCUS;
  const now = I.w.time ?? 0;
  const p = a.at ? pt(I, a.at) : null;
  if (p) aimAt(I, a.who, m, p);
  const res = a.person ? grabPerson(m, I.man(a.person), { now }) : tkGrab(m, furnitureBody(I, a.furniture));
  if (res.ok) {
    // (a thing held up in front of him, over the heads; a man held where he is aimed at)
    if (p && !a.person && a.aimUp) aimAt(I, a.who, m, [p[0], p[1] + a.aimUp, p[2]]);
    m.anim = 'castSpell';
    m.casting = { spell: a.spell, t0: now, dur: CAST_POSE.grab, dir: m.aimDir.slice() };
    (I.w.events ??= []).push({ type: 'spell', name: a.spell, pos: [m.p[0], m.p[1] + 1.5, m.p[2]], time: now, by: m.name });
  }
  return castDone(I, a.spell, res, a.mark);
}
/** What he holds by telekinesis thrown at a point. */
function fling(I, a) {
  const m = I.man(a.who);
  if (!m?.tk) return null;
  const p = a.at ? pt(I, a.at) : null;
  if (p) aimAt(I, a.who, m, p);
  m.anim = 'castSpell';
  m.casting = { spell: 'telekinesis', t0: I.w.time ?? 0, dur: CAST_POSE.fling, dir: m.aimDir.slice() };
  const out = tkRelease(m, { throw: a.speed });
  if (a.mark) I.mark(a.mark, { again: true });
  return out;
}
/** Pieces of furniture thrown up at v m/s, spread apart along x, drifting along z. */
function toss(I, a) {
  a.kinds.forEach((k, j) => {
    const b = furnitureBody(I, k);
    if (!b) return;
    b.wake?.();
    b.applyImpulse([(j - 1) * (a.spread ?? 0) * b.mass, a.v * b.mass, (a.drift ?? 0) * b.mass]);
  });
  if (a.mark) I.mark(a.mark, { again: true });
}

registerFilmActions(
  {
    drive,
    car,
    ground: (I, a) => void (a.wet != null && (marksOf(I.w).rainWet = a.wet)),
    surveil: (I) => initSurveil(I.sim()),
    adopt: (I, a) => (a.named ? adoptNamed(I, a) : adopt(I, a)),
    restore,
    cast,
    grab,
    fling,
    toss,
    shoot: (I, a) => {
      const sim = I.sim();
      if (!sim) return null;
      const out = shoot(sim, pt(I, a.from), a.dir, { weapon: a.weapon, range: a.range });
      if (a.mark) I.mark(a.mark, { again: true, through: !!out?.through });
      return out;
    },
    throwStone: (I, a) => {
      (I.w.projectiles ??= []).push({ type: 'stone', p: pt(I, a.from), v: a.v.slice(), age: 0 });
      if (a.mark) I.mark(a.mark, { again: true });
    },
    stations,
    embark,
    disembark,
    heli: (I, a) => void callHeli(I, a),
    heliTeam,
    ropeEntry,
    floorboard: (I, a) => setBoard(I.w, a.at, { loose: a.loose, age: a.age }),
    blocked,
    shatter,
    laser,
    strafe,
    power,
    charge: (I, a) => {
      const m = I.man(a.who);
      m.pack = false; // (his charges in his vest: no pack to put down)
      charge(I, a);
    },
    charges: (I, a) => void (a.clear && I.w.charges?.length && (I.w.charges.length = 0)),
    unbusy: (I, a) => {
      for (const id of ids(a.who)) {
        const m = I.man(id);
        if (m?.act) (m.act = null), (m.actTask = 'film');
      }
    },
    kit: (I, a) => {
      const m = I.man(a.who);
      m.kit = { ...(m.kit ?? {}), mask: !!a.mask };
      if (a.maskIn != null) m.maskAt = I.w.time + a.maskIn;
    },
    set: (I, a) => {
      // (a copy of its fields each time: a {} of the data never shared with the man)
      for (const id of ids(a.who)) {
        const m = I.man(id);
        if (m) Object.assign(m, structuredClone(a.fields));
      }
    },
    push,
    knock,
    smash,
    gas,
    flare,
    down,
    watch,
    clock: (I, a) => {
      const C = (I.clocks ??= {});
      if (a.clear) delete C[a.name];
      else C[a.name] = a.beat ? I.bt : I.t;
    },
    weatherRamp,
    black: (I, a, hooks, B) => {
      const beat = B ?? I.beat;
      if (a.clear) beat.black.length = 0;
      else beat.black.push([I.bt + a.after, I.beat.dur + a.toEnd]);
    },
    drop: (I, a) => I.drop?.(a.who),
    handOver: (I, a) => {
      const { act, from, toward, drop, ...h } = a;
      if (from) {
        const p = pt(I, from);
        h.p = [p[0], p[1], p[2]];
        if (toward) {
          const to = pt(I, toward);
          h.yaw = Math.atan2(to[0] - p[0], to[2] - p[2]);
        }
      }
      if (drop) I.drop?.(drop);
      I.stage.handOver?.({ place: h.place, ...h });
    },
  },
  {
    place: (I, c) => I.beat?.place === c.place,
    jumped: (I, c) => !!I.jumped === (c.jumped ?? true),
    rewound: (I, c) => !!I.rewound === (c.rewound ?? true),
    alive: (I, c) => {
      const e = I.man(c.alive);
      return !!e && !e.dead;
    },
    car: (I, c) => {
      const car = I.car(c.car);
      return c.is === 'arrived' ? !!car?.drive?.done : false;
    },
    world: (I, c) => (I.w[c.world]?.length ?? 0) >= (c.min ?? 1),
    clock: (I, c) => {
      const t0 = I.clocks?.[c.clock];
      if (t0 == null) return false;
      if (!c.beat) return I.t - t0 > (c.over ?? 0);
      // (at: that long after it, or later; over: more than that; summed in order, as the code summed it)
      const by = c.at ?? c.over ?? 0;
      let due = t0;
      for (const v of Array.isArray(by) ? by : [by]) due += v;
      return c.at == null && c.over != null ? I.bt > due : I.bt >= due;
    },
    where: (I, c) => {
      const e = I.man(c.where);
      if (!e || (c.standing && e.thrown)) return false;
      return c.over.every((v, k) => v == null || e.p[k] > v);
    },
  },
  {
    agent: (I, s) => {
      const ms = I.w.enemies.filter((e) => e.unit === s.unit && (!s.role || e.role === s.role));
      const e = (s.roped ? ms.find((m) => m.rope) : null) ?? ms[0];
      return e ? e.p.slice() : null;
    },
    flare: (I) => {
      const F = I.w.signalFlares?.at(-1);
      return F ? F.p.slice() : null;
    },
    ground: (I, s) => {
      const y = typeof s.y === 'number' ? s.y : pt(I, s.y)?.[1] ?? 0;
      return [s.x, groundY(I.w, s.x, s.z, y), s.z];
    },
    floor: (I, s) => [s.x, floorAt(I.w, s.x, s.z, s.from, s.up ?? 0), s.z],
    furniture: (I, s) => furnitureBody(I, s.of)?.pos.slice() ?? null,
    middle: (I, s) => middleOf(s.of.map((id) => I.man(id)).filter(Boolean).map((e) => e.p)),
    cast: (I, s) => {
      const c = I.cast.get(s.of);
      if (!c) return null;
      // (live: where his figure is now; else, for one the film made, where it last put him)
      return !s.live && c.made && c.at?.f === 'w' ? c.at.q.slice() : c.e.p.slice();
    },
  },
  { cctv: cctvShot },
);

export { runActions };
