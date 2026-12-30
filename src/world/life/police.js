import { rng } from '../gen/city/layout.js';
import { buildingIn, entranceFor } from '../gen/city/indoor.js';
import { pedNear, freeSlot } from '../gen/city/streets.js';
import { carOnRoad, patrolLoop, sendCar, lanePointNear, removeCar, driveCar } from '../transport/routes/traffic.js';
import { hourOfDay as hourOf } from '../../sim/clock.js';
import { posNow, clockText, sendResident, runFrom, releaseResident, holdResident, homeSpotOf, shopNear, alarm } from './life.js';
import { addAgent, removeAgent, moveAgent, face, act, OUTFITS, cityFrame } from './crowd.js';
import { resolveMelee, applyMelee } from '../../ai/melee.js';
import { toggleDoor } from '../../sim/doors.js';
import { startPursuit, stepPursuits, startPlayerPursuit, PLAYER_STOP } from '../../ai/commanders/pursuit.js';
import { cursor } from '../../sim/events.js';
import { flowGate, flowTell, flowChoose } from '../../ai/groupFlow.js';
import { machineRun } from '../../ai/groupFlowPresets.js';
import POLICE_RULES from '../../files/rules/police.json' with { type: 'json' };

/**
 * The city's police and its crime (no three.js): patrols, felonies, the calls, the officers' work.
 *
 *   initPolice(city)                (src/world/life/life.js cityLife: with its station, unless opts.police false)
 *   stepPolice(city, sim, dtc, dt)  (each city step; dtc clock seconds)
 *   policeCall(city, { crime, at, by, suspect })    a call: the nearest free patrol car goes
 *   commitCrime(city, r, kind)      a felony by resident r now ('burglary' | 'carTheft' | 'robbery' | 'assault')
 *
 * Patrols: police cars (white, a blue band, a light bar on the roof: render/cityLife.js) out of the
 * police station, two officers in each, round a loop of the roads of their beat (one of six
 * sectors of the city round its middle: a few junctions of it, src/world/transport/routes/traffic.js patrolLoop),
 * part of the traffic (on their lanes far off; the world's car dynamics near the player). More of
 * them at night (POLICE.patrols); at each shift change (06:00, 14:00, 22:00) they come back to the
 * station and go out again with a new crew ('shiftChange').
 *
 * Crime: a few of the residents (POLICE.felons of the adults) now and then (POLICE.crimeOdds an
 * hour) commit a felony suited to the hour:
 *  - a burglary (by day while a flat's people are all out, at night while they sleep): he walks
 *    there, forces its door (the world's door, when it is there: opened, `forced`), takes what
 *    he can, and the unit is marked `burgled` ('burglary'). A neighbour out in the street may see
 *    it; else its people find it when they come home, and call;
 *  - a car stolen (at night, a parked car not his): he drives it off to a bay across the city; a
 *    passer-by may see it, else its owner finds the bay empty;
 *  - a robbery or an assault: he goes out to a busy pavement and waits there for someone to pass;
 *    the victim calls a minute later (a witness at once), the robber runs off along the pavements.
 * The player's crimes are reported the same way: shooting in the street (the residents hear it:
 * life.js), a car taken that is not his, a door broken, a blow at a resident or an officer.
 *
 * A call ({ type: 'call', service: 'police', crime, at, suspect } and 'callPolice' in world.events):
 * dispatch sends the nearest free patrol car (none out: one from the station), with lights and
 * siren, fast and through red lights, the cars ahead pulling over (traffic.js `siren`). There the
 * officers get out: one questions the caller (who stands for it), the other searches round the
 * scene (the pavements within ~30 m); one who sees the suspect (within POLICE.sight, out of
 * doors) gives chase on foot, both run him down (he runs along the pavements: a resident's run;
 * they are quicker), and arrest him: he gives up (POLICE.surrender), or resists (a throw:
 * ai/melee.js, when they are people of the world; else a struggle) and is cuffed ('arrest'), walked
 * to the car and driven to the station (the cells, POLICE.custody, then let go). No one found:
 * they write their report ('report') and go back on patrol. The player as the suspect: chased
 * while in sight; caught, he is under arrest ('arrest', suspect 'player').
 *
 * The officers on foot are agents of src/world/life/crowd.js (people of the world near the player, in
 * the police's uniform); in their car they ride in it.
 *
 * A speeder (WP-GROUPFLOW3; police.json speeder): now and then (speeder.every s) a private car on the road drives too
 * fast (speeder.vf × its road's limit, speeder.for s). A patrol car on its beat that sees one within speeder.sight m
 * going over speeder.over × the limit goes after it (a crime 'speeding', 'speeder' in world.events): the car chase of
 * src/ai/commanders/pursuit.js (he flees, speeder.flee of them; the others pull over within speeder.pullOver m);
 * stopped, the officers write the ticket at the car (the report), and he drives on to where he was going.
 * You speeding (FEAT-471, WP-CITYRESCUE; the user's answer 845: caught as anyone; police.json speeder.player): a patrol
 * on its beat that sees your car over speeder.over × the limit of your road (stepPlayerSpeeding) lights you up, the same
 * graph's 'speeder' choice (playerSpeederSeen; ai/commanders/pursuit.js startPlayerPursuit). Pulled over, an officer
 * walks to your window and writes the ticket (the task 'ticket', police.report s): the fine ('fine' in world.events,
 * world.playerFines). Not pulled over in time, or off again while they are at it (driveOff m/s): you flee, the chase as
 * for any (the roadblock, the PIT; after you again once they are back in, C.chaseAgain), the larger fine when stopped;
 * on foot more than walkOff m from where you stopped: the chase on foot and the arrest. Not stopped again within
 * speeder.player.again s of a ticket.
 * Someone hurt (an assault's victim) is a danger of kind 'hurt' (life.js alarm): those near call an ambulance.
 *
 * Who decides (WP-GROUPFLOW3): police.json `driver` 'graph' (each crime runs the Groups editor's police graph,
 * ai/groupFlowPresets.js policeFlow, or a group's copy set to drive the city's police: C.flow; its stage the crime's
 * stage) or 'code'. crimeTo: the choices (called in, a car sent, the car chase, the chase on foot, a speeder seen) are
 * taken only when the graph takes the link for them; the outcomes (there, stopped, lost on foot or in the car, caught,
 * the report) are told to it. The same as the code with the preset's graph. city.opts.policeDriver overrides the file's.
 * WP-GROUPFLOW6: the car chase's roadblock and PIT are choices within its pursuit stage (crimeChoice: the graph's rules
 * block and pit, an order each; a copy without them: no roadblock, no PIT).
 */
// (its numbers in src/files/rules/police.json, WP-GROUPFLOW2: the Groups editor's police graph reads them there too, ai/groupFlowPresets.js)
export const POLICE = JSON.parse(JSON.stringify(POLICE_RULES.police));
/** A speeder's numbers (police.json speeder, WP-GROUPFLOW3). */
export const SPEEDER = { ...POLICE_RULES.speeder };
/** The police graph's stage of each of the crime's states (police.json stages). */
const STAGE_OF = new Map(POLICE_RULES.stages.flatMap((s) => s.states.map((q) => [q, s.id])));
const policeDriver = (city) => city.opts?.policeDriver ?? POLICE_RULES.driver;
const NAMES = ['Jansen', 'Peeters', 'Maes', 'Claes', 'Willems', 'Wouters', 'Smit', 'Visser', 'De Vries', 'Mertens', 'Dubois', 'Lambert', 'Hendrickx', 'Bos', 'Vos', 'Mulder', 'Goossens', 'Jacobs'];
const LOOT = ['a laptop', 'jewellery', 'cash', 'a television', 'a camera', 'a games console', 'watches', 'a bicycle'];
const hyp = Math.hypot;

/* ------------------------------------------------------------------ setting up */

export function initPolice(city) {
  const L = city.layout, S = city.S;
  const bi = L.buildings.findIndex((b) => b.kind === 'police');
  const P = {
    rand: rng(city.seed * 131 + 7), units: [], crimes: [], felons: [], n: 0, crimeN: 0, lastLaunch: -1e9,
    shift: shiftOf(city.t), custody: [], log: [], station: null, beats: [],
  };
  city.police = P;
  if (bi >= 0) {
    const b = L.buildings[bi];
    const B = buildingIn(city, bi);
    const E = entranceFor(B);
    const ent = b.entrances?.[0];
    P.station = { bi, door: [E.p[0], E.p[1]], at: lanePointNear(S, E.p[0], E.p[1], ent?.road ?? null), y: B.y0 };
  }
  // the beats: six sectors round the city's middle, a few junctions of each (far, middle, near)
  const N = S.nodes.filter((n) => n.deg >= 2);
  if (N.length >= 4) {
    const cx = N.reduce((a, n) => a + n.x, 0) / N.length, cz = N.reduce((a, n) => a + n.z, 0) / N.length;
    const K = 6;
    for (let k = 0; k < K; k++) {
      const sec = N.filter((n) => Math.floor((((Math.atan2(n.z - cz, n.x - cx) / (2 * Math.PI) + 1) % 1) * K)) === k).sort((a, b) => hyp(b.x - cx, b.z - cz) - hyp(a.x - cx, a.z - cz));
      if (!sec.length) continue;
      const pick = [sec[0], sec[Math.floor(sec.length / 2)], sec.at(-1)].filter((n, i, a) => a.indexOf(n) === i).map((n) => n.i);
      P.beats.push(pick);
    }
    if (!P.beats.length) P.beats.push(N.slice(0, 3).map((n) => n.i));
  }
  // the felons: a few of the adults
  const adults = city.residents.filter((r) => r.age === 'adult');
  for (const r of adults) if (P.rand() < POLICE.felons) P.felons.push(r);
  if (!P.felons.length && adults.length >= 20) P.felons.push(adults[Math.floor(P.rand() * adults.length)]);
  for (const r of P.felons) {
    r.felon = true;
    r.nextCrime = city.t + P.rand() * 3600;
  }
  return P;
}

const shiftOf = (t) => {
  const h = hourOf(t);
  return h >= 22 || h < 6 ? 2 : h >= 14 ? 1 : 0;
};
const night = (t) => {
  const h = hourOf(t);
  return h >= 20 || h < 6;
};
const officerName = (P) => `Officer ${NAMES[Math.floor(P.rand() * NAMES.length)]}`;
const logP = (city, s) => {
  const P = city.police;
  P.log.push(`${clockText(city.t)} ${s}`);
  if (P.log.length > 200) P.log.splice(0, 50);
};
function pushEvent(city, ev) {
  const w = city.sim?.world;
  const e = { time: w?.time ?? 0, clock: city.t, ...ev };
  w?.events?.push(e);
  city.events.push(e);
  return e;
}

/**
 * Crime C on to the code's state `state` at its moment `type` (WP-GROUPFLOW3). Driven by its graph (C.flow): a choice
 * (`choice` true) is taken only when the graph is, or once told goes, in that state's stage (ai/groupFlow.js flowGate):
 * false, and the code does not take it; an outcome is told to the graph (flowTell) and taken all the same. The code's:
 * at once. Returns whether it was taken.
 */
export function crimeTo(city, C, state, type, choice = true) {
  const F = C.flow;
  if (!F) {
    C.state = state;
    return true;
  }
  const to = STAGE_OF.get(state) ?? 'crime';
  const ctx = { name: 'police', members: () => [], centre: C.at?.slice(), threat: C.at ? [C.at[0], C.at[2]] : null };
  if (choice) {
    if (!flowGate(F, city.t, type, to, ctx, { crime: C.kind })) return false;
  } else if (F.stage !== to) flowTell(F, city.t, type, ctx, { crime: C.kind });
  C.state = state;
  return true;
}

/**
 * A choice that keeps crime C in its stage (WP-GROUPFLOW6: the chase's 'roadblock' and 'pit'): driven by its graph, taken
 * only when told the moment `type` a rule of its stage fires the order `order` (ai/groupFlow.js flowChoose); the code's:
 * always. Returns whether it is taken.
 */
export function crimeChoice(city, C, type, order = type) {
  const F = C.flow;
  if (!F) return true;
  const ctx = { name: 'police', members: () => [], centre: C.at?.slice(), threat: C.at ? [C.at[0], C.at[2]] : null };
  return flowChoose(F, city.t, type, order, ctx, { crime: C.kind });
}

/* ------------------------------------------------------------------ the patrol units */

/** A patrol car out of the station with its crew (n officers; gear 'riot': the riot police). */
export function launchUnit(city, o = {}) {
  const P = city.police;
  if (!P?.station) return null;
  const kind = o.kind ?? 'patrol';
  const car = carOnRoad(city, P.station.at, { kind: kind === 'riot' ? 'van' : 'police', color: kind === 'riot' ? '#1d2a44' : '#f4f4f4' });
  const u = { id: ++P.n, kind, car, crew: [], state: 'patrol', crime: null, beat: null, shift: shiftOf(city.t), t0: city.t, prisoner: null };
  car.patrol = u;
  car.police = true;
  car.log.push(`unit ${u.id} out`);
  for (let k = 0; k < (o.crew ?? 2); k++) {
    const a = addAgent(city, {
      role: kind === 'riot' ? 'riot' : 'officer', name: officerName(P), unit: 'police', p: [car.x, city.S.y, car.z], speed: POLICE.walk,
      outfit: kind === 'riot' ? OUTFITS.riot : OUTFITS.police, cloth: (kind === 'riot' ? OUTFITS.riot : OUTFITS.police).cloth,
      // (the blank person with an officer's kit, FEAT-274 WP-REBASE stage 2: his IFAK and water as a rifleman's base had left in
      // it; the riot police's helmet and armour their outfit's own pieces. WP-KITPIC, FEAT-436: his pistol in the black polymer
      // duty holster, kit.json holsters.duty; the duty belt with its cuffs, radio and torch his outfit's, kit/outfits/police)
      kit: { base: 'person', primary: 'none', sidearm: kind === 'riot' ? 'none' : 'pistol', armour: kind === 'riot' ? 'plate' : 'none', helmet: kind === 'riot', pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false, medkit: 'ifak', water: 1, ...(kind === 'riot' ? {} : { gear: { holster: 'duty' } }) },
      extra: { inCar: u, police: u, shield: kind === 'riot' },
    });
    u.crew.push(a);
  }
  P.units.push(u);
  P.lastLaunch = city.t;
  if (kind === 'patrol') {
    // (round its beat: the beats taken in turn; one that has no way round, the next)
    const nb = P.beats.length;
    for (let k = 0; k < Math.max(1, nb); k++) {
      const beat = P.beats[(u.id + k) % nb];
      if (beat && patrolLoop(city, car, beat)) {
        u.beat = beat;
        break;
      }
    }
    logP(city, `unit ${u.id} out on patrol`);
  }
  return u;
}

/** Back on its beat (round its loop again, its lights off). */
function resumePatrol(city, u) {
  const c = u.car;
  c.siren = c.emergency = false;
  u.state = 'patrol';
  u.crime = null;
  if (!u.beat || !patrolLoop(city, c, u.beat)) {
    for (const beat of city.police.beats) if (patrolLoop(city, c, beat)) {
      u.beat = beat;
      break;
    }
  }
  if (!c.loop) toStation(city, u);
}

/** Back to the station (its shift over, a prisoner aboard, not wanted out). */
export function toStation(city, u) {
  const P = city.police;
  u.state = 'toStation';
  u.car.siren = u.car.emergency = false;
  sendCar(city, u.car, P.station.at, { onArrive: () => atStation(city, u) });
}

function atStation(city, u) {
  const P = city.police, t = city.t;
  // a prisoner: into the cells
  if (u.prisoner) {
    const r = u.prisoner;
    u.prisoner = null;
    if (r.resident) {
      const R = r.resident;
      R.ctl = 'custody';
      R.cur = { kind: 'custody', place: { kind: 'in', bi: P.station.bi, p: [P.station.door[0], P.station.y, P.station.door[1]], yaw: 0, anim: 'idle' }, from: t, to: Infinity };
      P.custody.push({ r: R, until: t + POLICE.custody });
      logP(city, `${R.name} in the cells`);
    } else if (r.agent) removeAgent(city, r.agent);
    pushEvent(city, { type: 'custody', name: r.resident?.name ?? r.agent?.name ?? 'a prisoner', unit: u.id });
  }
  const wantOut = !u.retire && u.kind === 'patrol';
  if (u.change) {
    // the shift change: the crew in, the next out
    u.change = false;
    for (const a of u.crew) {
      a.name = officerName(P);
      if (a.rec) a.rec.name = a.name;
    }
    u.shift = shiftOf(t);
    pushEvent(city, { type: 'shiftChange', unit: u.id, shift: ['early', 'late', 'night'][u.shift] });
    logP(city, `unit ${u.id}: shift change`);
  }
  if (wantOut) return resumePatrol(city, u);
  // (in for the night, or a van back from a riot: off the road)
  for (const a of u.crew) removeAgent(city, a);
  removeCar(city, u.car);
  P.units.splice(P.units.indexOf(u), 1);
  logP(city, `unit ${u.id} in`);
}

/* ------------------------------------------------------------------ calls and dispatch */

/**
 * A call to the police: a crime of `crime` kind at `at` (the city's frame), `by` the resident who
 * calls (or null: a passer-by), `suspect` (a resident, 'player', or null). The same crime called
 * in again (the same kind within 30 m in 10 min) is the one already known. Returns the crime.
 */
export function policeCall(city, { crime = 'disturbance', at, by = null, suspect = null, why = null, record = null } = {}) {
  const P = city.police;
  const t = city.t;
  let C = record ?? P?.crimes.find((q) => q.kind === crime && t - q.t < 600 && hyp(q.at[0] - at[0], q.at[2] - at[2]) < 30 && !q.closed);
  if (!C) {
    C = newCrime(city, crime, at, { suspect });
    C.state = 'committed';
  }
  if (C.called) return C;
  // (the graph's choice: no link to its call, and nobody calls)
  if (!crimeTo(city, C, 'reported', 'callPolice')) return C;
  C.called = t;
  C.caller = by;
  const sus = C.suspect === 'player' ? 'player' : C.suspect?.id ?? null;
  const name = `${by?.name ?? 'A passer-by'} calls the police: ${CRIME_WORDS[crime] ?? crime} near ${at[0].toFixed(0)}, ${at[2].toFixed(0)}`;
  pushEvent(city, { type: 'call', service: 'police', crime, at: at.slice(), pos: at.slice(), suspect: sus, by: by?.id ?? null, name });
  pushEvent(city, { type: 'callPolice', crime, at: at.slice(), pos: at.slice(), suspect: sus, by: by?.id ?? null, name });
  by?.log?.push(`${clockText(t)} called the police (${crime})`);
  if (P) {
    logP(city, name);
    if (crime !== 'riot' && city.opts.dispatch !== false) C.waiting = true;
  }
  return C;
}
export const CRIME_WORDS = { burglary: 'a break-in', carTheft: 'a car stolen', robbery: 'a robbery', assault: 'an assault', shooting: 'shots fired', explosion: 'an explosion', riot: 'a riot', breakIn: 'a door broken in', disturbance: 'a disturbance' };

function newCrime(city, kind, at, o = {}) {
  const P = city.police;
  const C = { id: ++P.crimeN, kind, at: at.slice(), t: city.t, state: 'planned', suspect: o.suspect ?? null, victim: o.victim ?? null, caller: null, unit: null, closed: false, log: [] };
  // (its graph: police.json driver 'graph', WP-GROUPFLOW3)
  if (policeDriver(city) === 'graph') C.flow = machineRun('police', C.id, city.t);
  P.crimes.push(C);
  if (P.crimes.length > 80) P.crimes.splice(0, P.crimes.findIndex((q) => !q.closed) > 0 ? 20 : 0);
  return C;
}

/** The nearest free patrol to a crime (out on patrol, or going in without a prisoner). */
function freeUnit(city, at) {
  let best = null, bd = Infinity;
  for (const u of city.police.units) {
    if (u.kind !== 'patrol' || u.prisoner || !(u.state === 'patrol' || u.state === 'toStation')) continue;
    const d = hyp(u.car.x - at[0], u.car.z - at[2]);
    if (d < bd) {
      bd = d;
      best = u;
    }
  }
  return best;
}

/** Unit u sent to crime C now (a test, a story): to its scene, or after the stolen car. */
export const dispatchTo = (city, u, C) => dispatchUnit(city, u, C);
function dispatchUnit(city, u, C) {
  // (a car theft whose thief is still at the wheel: after the car itself, src/ai/commanders/pursuit.js; the graph's choice)
  if (C.kind === 'carTheft' && C.drivingCar?.thief && C.drivingCar.state !== 'parked' && crimeTo(city, C, 'pursuit', 'pursuit')) return startPursuit(city, u, C, hooks(city));
  // (a car sent: the graph's choice; not taken, the call waits)
  if (!crimeTo(city, C, 'assigned', 'dispatch')) return null;
  const c = u.car;
  u.state = 'toCall';
  u.crime = C;
  u.retire = false;
  C.unit = u;
  C.waiting = false;
  c.siren = c.emergency = true;
  const to = lanePointNear(city.S, C.at[0], C.at[2]);
  sendCar(city, c, to, { onArrive: () => onScene(city, u) });
  logP(city, `unit ${u.id} to the ${C.kind} (${hyp(c.x - C.at[0], c.z - C.at[2]).toFixed(0)} m off), lights and siren`);
  pushEvent(city, { type: 'dispatch', service: 'police', crime: C.kind, pos: C.at.slice(), unit: u.id, car: c.id });
}

/* ------------------------------------------------------------------ on the scene */

function getOut(city, u) {
  const c = u.car;
  const sx = Math.sin(c.yaw), sz = Math.cos(c.yaw); // (its side: right of its heading)
  u.crew.forEach((a, k) => {
    a.inCar = null;
    const s = k % 2 ? -1 : 1;
    a.p[0] = c.x + sx * 1.3 * s - Math.cos(c.yaw) * (k > 1 ? 1.2 : 0);
    a.p[2] = c.z + sz * 1.3 * s + Math.sin(c.yaw) * (k > 1 ? 1.2 : 0);
    a.p[1] = city.S.y;
    a.yaw = c.yaw + Math.PI / 2;
    a.goal = null;
    a.task = null;
  });
}

function onScene(city, u) {
  const C = u.crime;
  u.state = 'onScene';
  u.sceneT = city.t;
  getOut(city, u);
  u.car.siren = false; // (the lights on, the siren off: render/cityLife.js)
  crimeTo(city, C, 'onScene', 'policeOnScene', false);
  logP(city, `unit ${u.id} on the scene of the ${C.kind}`);
  pushEvent(city, { type: 'policeOnScene', crime: C.kind, pos: C.at.slice(), unit: u.id });
  const [q, s] = u.crew;
  // (you stopped for speeding: one at your window, the other by their car, FEAT-471)
  if (C.kind === 'speeding' && C.suspect === 'player') {
    for (const a of u.crew) a.task = 'ticket';
    return;
  }
  // (a speeder stopped: both at his car, the ticket written: the report)
  if (C.kind === 'speeding') {
    for (const a of u.crew) a.task = 'report';
    return;
  }
  q.task = C.caller ? 'question' : 'search';
  if (s) s.task = 'search';
}

/** Where the suspect is (city frame), and whether he can be seen out there: { p, out, player }. */
function suspectNow(city, sim, C) {
  if (C.suspect === 'player') {
    const pl = sim?.ai?.player?.p;
    if (!pl) return null;
    const p = cityFrame(city, pl);
    // (in a car of the world's: not out on foot, FEAT-471)
    return { p, out: !city.view && !sim.ai.player.inCar && !playerCarNow(city, sim), player: true };
  }
  const r = C.suspect;
  if (!r || r.dead) return null;
  if (r.ctl && r.ctl !== 'chased') return null;
  const p = posNow(city, r, city.t);
  return { p, out: !r.inside, r };
}

function stepUnit(city, sim, u, dt) {
  const t = city.t, P = city.police;
  // in the car: the crew where it is
  for (const a of u.crew) if (a.inCar) {
    a.p[0] = u.car.x;
    a.p[2] = u.car.z;
    a.yaw = u.car.yaw;
  }
  if (u.prisoner?.resident && u.prisoner.inCar) {
    const pl = u.prisoner.resident.cur.place;
    pl.p[0] = u.car.x;
    pl.p[2] = u.car.z;
  }
  if (u.kind === 'riot') return; // (the riot police: src/world/life/riot.js)
  if (u.state === 'patrol') {
    // the shift's end, or not wanted out: in to the station
    if (u.shift !== shiftOf(t)) {
      u.change = true;
      toStation(city, u);
    } else if (u.retire) toStation(city, u);
    return;
  }
  if (u.state !== 'onScene') return;
  const C = u.crime;
  const sus = suspectNow(city, sim, C);
  for (const a of u.crew) {
    if (a.inCar) continue;
    if (a.downed) continue;
    // anyone who sees the suspect gives chase (both of them)
    // (you stopped for speeding, out of your car: chased only once you walk off, FEAT-471)
    const walkedOff = !(C.kind === 'speeding' && sus?.player) || hyp(sus.p[0] - C.at[0], sus.p[2] - C.at[2]) > PLAYER_STOP.walkOff;
    if (sus?.out && walkedOff && !C.caught && a.task !== 'chase' && a.task !== 'escort' && a.task !== 'board' && hyp(sus.p[0] - a.p[0], sus.p[2] - a.p[2]) < POLICE.sight) {
      // (the chase on foot: the graph's choice)
      const was = C.state;
      if (was === 'chase' || crimeTo(city, C, 'chase', 'policeChase')) {
        for (const b of u.crew) if (!b.inCar) b.task = 'chase';
        if (was !== 'chase') {
          logP(city, `unit ${u.id}: the suspect seen, a chase on foot`);
          pushEvent(city, { type: 'policeChase', crime: C.kind, pos: sus.p.slice(), unit: u.id, suspect: sus.player ? 'player' : sus.r.id });
        }
      }
    }
    officerTask(city, sim, u, a, C, sus, dt);
  }
  // you drove off from the stop: all aboard, after you again (FEAT-471; the graph's link from the scene to the chase)
  if (C.chaseAgain && u.crew.every((a) => a.inCar)) {
    C.chaseAgain = false;
    if (playerCarNow(city, sim) && crimeTo(city, C, 'pursuit', 'pursuit')) {
      const P2 = startPlayerPursuit(city, sim, u, C, hooks(city));
      P2.fled = true;
      C.fled = true;
      return;
    }
  }
  // all aboard: off (to the station with a prisoner; else on patrol)
  if (u.crew.every((a) => a.inCar)) {
    if (u.prisoner) {
      u.state = 'transport';
      toStation(city, u);
    } else resumePatrol(city, u);
  }
}

function officerTask(city, sim, u, a, C, sus, dt) {
  const t = city.t, P = city.police;
  const c = u.car;
  switch (a.task) {
    case 'question': {
      // to the caller (out of doors: he waits for them; indoors: at his building's door)
      const r = C.caller;
      let p = C.at;
      if (r && !r.dead) {
        const q = posNow(city, r, t);
        if (hyp(q[0] - C.at[0], q[2] - C.at[2]) < 80) p = r.inside ? doorOf(city, r) ?? q : q;
      }
      a.speed = POLICE.walk;
      a.goal = [p[0], p[2]];
      a.reach = 1.2;
      if (moveAgent(a, dt)) {
        if (!a.qT) {
          a.qT = t;
          if (r && !r.inside && !r.ctl && !r.dead) {
            const pl = holdResident(city, r, 'questioned', 'idle');
            pl.yaw = Math.atan2(a.p[0] - pl.p[0], a.p[2] - pl.p[2]);
            a.questioning = r;
          }
          logP(city, `${a.name} questions ${r?.name ?? 'the caller'}`);
        }
        face(a, p[0], p[2]);
        a.anim = 'idle';
        if (t - a.qT > POLICE.question) {
          if (a.questioning) {
            releaseResident(city, a.questioning);
            a.questioning = null;
          }
          C.statement = true;
          a.qT = 0;
          a.task = 'search';
        }
      }
      break;
    }
    case 'search': {
      // round the pavements near the scene, a look about at each
      if (t - (u.sceneT ?? t) > POLICE.search) {
        a.task = 'report';
        break;
      }
      if (!a.goal && t >= (a.lookUntil ?? 0)) {
        // (where: round the scene; once the caller has said which way he went (a robbery, an
        // assault: he was seen), that way, give or take)
        let c0 = C.at, rr = 30;
        if (C.statement && C.suspect && C.suspect !== 'player' && (C.kind === 'robbery' || C.kind === 'assault') && !C.suspect.inside) {
          const q = posNow(city, C.suspect, t);
          if (hyp(q[0] - C.at[0], q[2] - C.at[2]) < 140) {
            c0 = [q[0] + (P.rand() - 0.5) * 20, 0, q[2] + (P.rand() - 0.5) * 20];
            rr = 20;
          }
        }
        const pts = pedNear(city.S, c0[0], c0[2], rr);
        const k = pts.length ? pts[Math.floor(P.rand() * pts.length)][0] : -1;
        a.goal = k >= 0 ? [city.S.ped.x[k], city.S.ped.z[k]] : [c0[0] + (P.rand() - 0.5) * rr, c0[2] + (P.rand() - 0.5) * rr];
        a.reach = 0.6;
      }
      a.speed = POLICE.walk;
      if (a.goal && moveAgent(a, dt)) a.lookUntil = t + 3 + P.rand() * 4;
      break;
    }
    case 'chase': {
      if (!sus || C.caught) {
        a.task = C.caught ? 'board' : 'search';
        break;
      }
      a.speed = POLICE.run;
      a.goal = [sus.p[0], sus.p[2]];
      a.reach = POLICE.catchD * 0.8;
      // he runs (a resident: along the pavements, away from them)
      if (sus.r && !sus.r.trip?.flee && !sus.r.ctl) runFrom(city, sus.r, a.p, 70);
      const d = hyp(sus.p[0] - a.p[0], sus.p[2] - a.p[2]);
      if (d > 60 || !sus.out) {
        a.lostT ??= t;
        if (t - a.lostT > POLICE.lose) {
          a.lostT = null;
          a.task = 'search';
          if (C.state === 'chase') {
            crimeTo(city, C, 'lost', 'lostOnFoot', false);
            logP(city, `unit ${u.id}: lost him`);
          }
          break;
        }
      } else a.lostT = null;
      moveAgent(a, dt);
      if (d < POLICE.catchD) collar(city, sim, u, a, C, sus);
      break;
    }
    case 'struggle': {
      a.anim = 'clinch';
      if (t >= a.struggleUntil) {
        if (P.rand() < 0.9) arrest(city, u, a, C, true);
        else {
          // (he breaks free and runs again)
          a.task = 'chase';
          releaseResident(city, C.suspect);
          runFrom(city, C.suspect, a.p, 70);
          logP(city, `${C.suspect.name} breaks free`);
        }
      }
      break;
    }
    case 'escort':
    case 'board': {
      // back to the car (the prisoner with him, his hands bound), and in
      const sd = (u.crew.indexOf(a) % 2 ? -1 : 1) * 1.3;
      const door = [c.x + Math.sin(c.yaw) * sd, c.z + Math.cos(c.yaw) * sd];
      a.speed = POLICE.walk;
      a.goal = door;
      a.reach = 0.5;
      const there = moveAgent(a, dt);
      const pr = u.prisoner;
      if (pr?.resident && pr.escort === a && !pr.inCar) {
        const pl = pr.resident.cur.place;
        pl.p[0] = a.p[0] - Math.sin(a.yaw) * 0.8;
        pl.p[2] = a.p[2] - Math.cos(a.yaw) * 0.8;
        pl.yaw = a.yaw;
        pl.anim = a.goal ? 'boundWalk' : 'boundIdle';
        if (there) {
          pr.inCar = true;
          pl.kind = 'in'; // (in the back seat: out of sight)
          pl.bi = -1;
        }
      }
      if (there) a.inCar = u;
      break;
    }
    case 'report': {
      // the report: by the car, on the radio a while
      const door = [c.x + Math.sin(c.yaw) * 1.4, c.z + Math.cos(c.yaw) * 1.4];
      a.speed = POLICE.walk;
      a.goal ??= door;
      a.reach = 0.6;
      if (moveAgent(a, dt)) {
        if (!a.repT) {
          a.repT = t;
          act(a, 'radio', t, POLICE.report);
        }
        if (t - a.repT > POLICE.report) {
          a.repT = 0;
          if (!C.closed) {
            C.closed = true;
            crimeTo(city, C, C.caught ? 'arrested' : 'report', 'report', false);
            pushEvent(city, { type: 'report', crime: C.kind, pos: C.at.slice(), unit: u.id, found: !!C.caught });
            logP(city, `unit ${u.id}: ${C.kind === 'speeding' ? 'the ticket' : 'report'} written (${C.kind}${C.caught ? ', arrested' : C.kind === 'speeding' ? '' : ', no one found'})`);
            if (C.kind === 'speeding') speederOn(city, C);
            if (C.kind === 'speeding' && C.suspect === 'player') finePlayer(city, sim, C, u);
          }
          a.task = 'board';
        }
      }
      break;
    }
    case 'ticket': {
      // (you stopped for speeding, FEAT-471: the first at your window, the ticket written; the other by their car)
      const V = PLAYER_STOP;
      const me = playerCarNow(city, sim);
      if (!C.closed && me && me.v > V.driveOff) {
        // (off again while they are at it: you flee; all back in, after you)
        if (!C.chaseAgain) {
          C.chaseAgain = true;
          logP(city, `unit ${u.id}: you drive off from the stop`);
          pushEvent(city, { type: 'playerFlees', crime: C.kind, car: 'player', unit: u.id, pos: [me.x, city.S.y, me.z], name: 'you drive off from the police' });
        }
        for (const b of u.crew) if (!b.inCar) b.task = 'board';
        break;
      }
      const writer = a === u.crew.find((b) => !b.inCar && !b.downed);
      let p = null;
      if (writer && me) {
        // (by your door: its left, the driver's (its left of the way it heads (fx, fz): (fz, −fx)), a little ahead of its middle)
        const out = me.w / 2 + V.window[0];
        p = [me.x + me.fwd[1] * out + me.fwd[0] * V.window[1], me.z - me.fwd[0] * out + me.fwd[1] * V.window[1]];
      } else if (writer && sus) p = [sus.p[0], sus.p[2]];
      else p = [c.x + Math.sin(c.yaw) * 1.4, c.z + Math.cos(c.yaw) * 1.4];
      a.speed = POLICE.walk;
      a.goal = p;
      a.reach = 0.6;
      if (moveAgent(a, dt)) {
        if (!a.repT) {
          a.repT = t;
          act(a, 'radio', t, POLICE.report);
        }
        if (writer && me) face(a, me.x, me.z);
        if (writer && t - a.repT > POLICE.report && !C.closed) {
          C.closed = true;
          crimeTo(city, C, 'report', 'report', false);
          pushEvent(city, { type: 'report', crime: C.kind, pos: C.at.slice(), unit: u.id, found: false });
          logP(city, `unit ${u.id}: your ticket written`);
          finePlayer(city, sim, C, u);
        }
      }
      if (C.closed) {
        a.repT = 0;
        a.task = 'board';
      }
      break;
    }
    default:
      a.task = 'search';
  }
}

/** Caught up with him: he gives up, or he resists (a throw, near the player; a struggle, far). */
function collar(city, sim, u, a, C, sus) {
  const P = city.police, t = city.t;
  if (sus.player) {
    C.caught = true;
    pushEvent(city, { type: 'arrest', suspect: 'player', name: 'You are under arrest', crime: C.kind, pos: sus.p.slice(), unit: u.id, by: a.name });
    logP(city, `${a.name} arrests you (${C.kind})`);
    if (sim?.ai?.player) sim.ai.player.arrestedAt = sim.world?.time ?? 0;
    crimeTo(city, C, 'arrested', 'arrest', false);
    for (const b of u.crew) if (!b.inCar) b.task = 'report';
    return;
  }
  const r = sus.r;
  if (P.rand() < POLICE.surrender) return arrest(city, u, a, C, false);
  // he resists
  holdResident(city, r, 'resisting', 'fistsUp');
  if (r.rec && a.rec && sim?.world) {
    const now = sim.world.time ?? 0;
    const res = resolveMelee(a.rec, r.rec, 'hipThrow', 0.6, { now });
    applyMelee(r.rec, res, now, a.rec);
  }
  a.task = 'struggle';
  a.struggleUntil = t + 3 + P.rand() * 4;
  logP(city, `${r.name} resists`);
}

function arrest(city, u, a, C, resisted) {
  const r = C.suspect;
  C.caught = true;
  crimeTo(city, C, 'arrested', 'arrest', false);
  const pl = holdResident(city, r, 'arrested', 'boundIdle');
  u.prisoner = { resident: r, escort: a, inCar: false };
  for (const b of u.crew) if (!b.inCar) b.task = b === a ? 'escort' : 'report';
  pushEvent(city, { type: 'arrest', suspect: r.name, id: r.id, crime: C.kind, pos: pl.p.slice(), unit: u.id, by: a.name, resisted });
  logP(city, `${a.name} arrests ${r.name} (${C.kind}${resisted ? ', resisted' : ''})`);
}

function doorOf(city, r) {
  const pl = r.cur?.place ?? r.trip?.to?.place;
  if (!pl || pl.kind !== 'in' || pl.bi < 0) return null;
  const B = buildingIn(city, pl.bi);
  const E = entranceFor(B, pl.unit);
  return [E.p[0] + E.n[0] * 1.2, city.S.y, E.p[1] + E.n[1] * 1.2];
}

/* ------------------------------------------------------------------ crimes by the residents */

/**
 * Resident r commits a felony of `kind` now (a test, a story; else his chance comes on its own:
 * stepFelons). He goes to do it: returns the crime (state 'planned'), or null (nothing to do it to).
 */
export function commitCrime(city, r, kind, o = {}) {
  const P = city.police, t = city.t, S = city.S;
  if (!P || r.dead || r.ctl) return null;
  const here = posNow(city, r, t).slice();
  if (kind === 'burglary') {
    const home = o.home ?? burglaryTarget(city, r, here);
    if (!home) return null;
    const b = city.layout.buildings[home.bi];
    const B = buildingIn(city, home.bi);
    const E = entranceFor(B, home.unit);
    const C = newCrime(city, 'burglary', [E.p[0], S.y, E.p[1]], { suspect: r });
    C.home = home;
    C.unitRef = b.units.find((q) => q.id === home.unit);
    C.household = city.residents.filter((q) => q.home.bi === home.bi && q.home.unit === home.unit);
    const pl = C.household[0] ? homeSpotOf(city, C.household[0], 'tv') : null;
    if (!pl) return null;
    C.act = sendResident(city, r, pl, 'burgle', 420, { crime: C });
    logP(city, `${r.name} sets off to burgle ${b.id} ${home.unit}`);
    return C;
  }
  if (kind === 'carTheft') {
    let best = null, bd = 400;
    for (const c of city.cars) {
      if (c.state !== 'parked' || c.owner === r || c.kind !== 'car' && c.kind !== 'suv' || c.stolen) continue;
      const d = hyp(c.x - here[0], c.z - here[2]);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    if (!best) return null;
    const C = newCrime(city, 'carTheft', [best.x, S.y, best.z], { suspect: r });
    C.car = best;
    C.owner = best.owner;
    C.act = sendResident(city, r, { kind: 'out', p: [best.x + 1.2, S.y, best.z], yaw: 0, anim: 'idle' }, 'steal', 30, { crime: C });
    logP(city, `${r.name} goes to steal car ${best.id}`);
    return C;
  }
  if (kind === 'robbery' || kind === 'assault') {
    // out to a busy pavement (by a shop), to wait there for someone to pass
    const shop = shopNear(city, here);
    const at = shop ? doorOf(city, { cur: { place: shop } }) : null;
    const p = at ?? here;
    const C = newCrime(city, kind, p, { suspect: r });
    C.act = sendResident(city, r, { kind: 'out', p: [p[0] + (P.rand() - 0.5) * 4, S.y, p[2] + (P.rand() - 0.5) * 4], yaw: 0, anim: 'idle' }, 'prowl', 1800, { crime: C });
    C.state = 'prowl';
    logP(city, `${r.name} goes out (${kind})`);
    return C;
  }
  return null;
}

/** A flat whose people are all out (by day) or all asleep (at night): not his own, within ~400 m. */
function burglaryTarget(city, r, here) {
  const P = city.police;
  const homes = city.homes.filter((h) => !(h.bi === r.home.bi && h.unit === r.home.unit));
  for (let k = 0; k < 30 && homes.length; k++) {
    const h = homes[Math.floor(P.rand() * homes.length)];
    const b = city.layout.buildings[h.bi];
    if (hyp(b.x + city.S.O[0] - here[0], b.z + city.S.O[2] - here[2]) > 400) continue;
    const people = city.residents.filter((q) => q.home.bi === h.bi && q.home.unit === h.unit && !q.dead);
    if (!people.length) continue;
    const unit = b.units?.find((u) => u.id === h.unit);
    if (unit?.burgled) continue;
    const ok = people.every((q) => q.cur?.kind === 'sleep' || q.trip || q.cur?.place?.bi !== h.bi || q.cur?.place?.unit !== h.unit);
    if (ok) return h;
  }
  return null;
}

/** The felons' chances: one look an hour each (POLICE.crimeOdds), a felony suited to the hour. */
function stepFelons(city) {
  const P = city.police, t = city.t;
  for (const r of P.felons) {
    if (t < r.nextCrime) continue;
    r.nextCrime = t + 3600 * (0.7 + P.rand() * 0.6);
    if (r.dead || r.ctl || r.trip || r.age !== 'adult') continue;
    if (P.rand() > POLICE.crimeOdds * (night(t) ? 1.5 : 1)) continue;
    const h = hourOf(t);
    const kinds = (h >= 10 && h < 16) || (h >= 1 && h < 4) ? ['burglary', 'burglary', 'robbery'] : h >= 22 || h < 5 ? ['carTheft', 'robbery', 'assault'] : ['robbery', 'assault'];
    commitCrime(city, r, kinds[Math.floor(P.rand() * kinds.length)]);
  }
}

/** A witness: a resident out of doors within r of p (not the felon, not the victim), with odds k. */
function witness(city, p, rr, k, not = []) {
  const P = city.police;
  for (const q of city.residents) {
    if (q.dead || q.ctl || q.inside || not.includes(q)) continue;
    const s = posNow(city, q, city.t);
    if (hyp(s[0] - p[0], s[2] - p[2]) < rr && P.rand() < k) return q;
  }
  return null;
}

function stepCrimes(city, sim, dtc) {
  const P = city.police, t = city.t, S = city.S, w = sim?.world;
  for (const C of P.crimes) {
    if (C.closed) continue;
    const r = C.suspect && C.suspect !== 'player' ? C.suspect : null;
    if (C.state === 'planned' || C.state === 'prowl') {
      if (!r || r.dead || r.ctl) {
        C.closed = true;
        continue;
      }
      // (his plan moved him on before he got there: given up)
      if (r.cur !== C.act && !r.trip) {
        C.closed = true;
        continue;
      }
      if (r.trip || r.cur !== C.act) continue;
      if (C.kind === 'burglary') doBurglary(city, sim, C);
      else if (C.kind === 'carTheft') doCarTheft(city, C);
      else {
        // waiting on the pavement for someone to pass (a look every few seconds)
        C.lookT = (C.lookT ?? 0) + dtc;
        if (C.lookT < 2) continue;
        C.lookT = 0;
        const here = posNow(city, r, t);
        for (const v of city.residents) {
          if (v === r || v.dead || v.ctl || v.inside || v.age === 'child') continue;
          const q = posNow(city, v, t);
          if (hyp(q[0] - here[0], q[2] - here[2]) < 6) {
            doStreetCrime(city, C, v);
            break;
          }
        }
      }
      continue;
    }
    if (C.state !== 'committed') continue;
    // the call: a witness's (at once), the victim's (a minute on), the household's coming home
    if (C.callAt != null && t >= C.callAt) {
      policeCall(city, { crime: C.kind, at: C.at, by: C.callBy ?? null, suspect: C.suspect, record: C });
      continue;
    }
    if (C.kind === 'burglary') {
      const home = C.household?.find((q) => !q.dead && !q.trip && !q.ctl && q.cur?.place?.bi === C.home.bi && q.cur?.place?.unit === C.home.unit && q.cur.kind !== 'sleep');
      if (home && t - C.t > 60) {
        logP(city, `${home.name} comes home to a burgled flat`);
        home.log.push(`${clockText(t)} found the flat broken into`);
        policeCall(city, { crime: 'burglary', at: C.at, by: home, suspect: C.suspect, record: C });
      }
    } else if (C.kind === 'carTheft' && C.owner && !C.owner.dead && !C.owner.inside) {
      const q = posNow(city, C.owner, t);
      if (hyp(q[0] - C.at[0], q[2] - C.at[2]) < 25) policeCall(city, { crime: 'carTheft', at: C.at, by: C.owner, suspect: C.suspect, record: C });
    }
  }
}

function doBurglary(city, sim, C) {
  const t = city.t, r = C.suspect, w = sim?.world;
  C.state = 'committed';
  C.t = t;
  C.items = [LOOT[Math.floor(city.police.rand() * LOOT.length)], LOOT[Math.floor(city.police.rand() * LOOT.length)]].filter((v, i, a) => a.indexOf(v) === i);
  if (C.unitRef) C.unitRef.burgled = { t, by: r.id, items: C.items };
  // the door forced (the world's, if it is there)
  if (w?.doors?.length && !city.view) {
    let k = -1, bd = 2.5;
    w.doors.forEach((d, i) => {
      const c = d.center;
      if (c && hyp(c[0] - C.at[0], c[2] - C.at[2]) < bd) {
        bd = hyp(c[0] - C.at[0], c[2] - C.at[2]);
        k = i;
      }
    });
    if (k >= 0) {
      w.doors[k].forced = true;
      w.doors[k].locked = false;
      if (!w.doors[k].open) toggleDoor(sim, k, true);
      C.door = k;
    }
  }
  const b = city.layout.buildings[C.home.bi];
  pushEvent(city, { type: 'burglary', pos: C.at.slice(), building: b.id, unit: C.home.unit, items: C.items, suspect: r.name, name: `${b.id} ${C.home.unit} broken into` });
  logP(city, `${r.name} breaks into ${b.id} ${C.home.unit}: ${C.items.join(', ')}`);
  r.log.push(`${clockText(t)} burgled ${b.id} ${C.home.unit}`);
  const wit = witness(city, C.at, 15, 0.25, [r]);
  if (wit) {
    C.callAt = t + 5;
    C.callBy = wit;
  }
}

function doCarTheft(city, C) {
  const P = city.police, t = city.t, r = C.suspect, c = C.car;
  if (c.state !== 'parked') {
    C.closed = true;
    return;
  }
  C.state = 'committed';
  C.t = t;
  c.stolen = C;
  C.at = [c.x, city.S.y, c.z];
  // off with it to a bay across the city, he at its wheel (seen there: thiefAtWheel), then on his way from it on foot
  const far = [c.x + (P.rand() - 0.5) * 500, c.z + (P.rand() - 0.5) * 500];
  const q = freeSlot(city.S, far[0], far[1], 80);
  holdResident(city, r, 'driving', 'carDrive');
  if (q) {
    c.owner = null;
    c.thief = r;
    r.drivingCar = c;
    driveCar(city, c, q, {
      onArrive: () => {
        if (c.thief === r) c.thief = null;
        r.drivingCar = null;
        if (r.ctl === 'driving') leaveAt(city, r, [c.x, city.S.y, c.z]);
      },
    });
    C.drivingCar = c;
    thiefAtWheel(city, r);
  } else releaseResident(city, r);
  pushEvent(city, { type: 'carTheft', pos: C.at.slice(), car: c.id, suspect: r.name });
  logP(city, `${r.name} steals car ${c.id}`);
  const wit = witness(city, C.at, 25, 0.4, [r]);
  if (wit) {
    C.callAt = t + 10;
    C.callBy = wit;
  }
}

function doStreetCrime(city, C, v) {
  const P = city.police, t = city.t, r = C.suspect;
  C.state = 'committed';
  C.t = t;
  C.victim = v;
  const p = posNow(city, v, t).slice();
  C.at = p.slice();
  // the victim: knocked down (an assault) or robbed; stands there, shaken, and calls a minute on
  const pl = holdResident(city, v, 'victim', C.kind === 'assault' ? 'downed' : 'idle');
  pl.yaw = v.yaw;
  if (C.kind === 'assault' && v.rec) v.rec.health = Math.max(20, (v.rec.health ?? 100) - 25);
  v.victimUntil = t + 900;
  P.victims = [...(P.victims ?? []), v];
  if (C.kind === 'robbery') C.items = [['a wallet', 'a phone', 'a handbag', 'a watch'][Math.floor(P.rand() * 4)]];
  pushEvent(city, { type: C.kind, pos: p, victim: v.name, suspect: r.name, items: C.items ?? [] });
  logP(city, `${r.name} ${C.kind === 'robbery' ? 'robs' : 'attacks'} ${v.name}`);
  // he runs for it
  r.cur = { kind: 'walking', place: { kind: 'out', p: posNow(city, r, t).slice(), yaw: r.yaw, anim: 'idle' }, from: t, to: t };
  runFrom(city, r, p, 60);
  const wit = witness(city, p, 25, 0.5, [r, v]);
  C.callAt = t + (wit ? 8 : 40 + P.rand() * 50);
  C.callBy = wit ?? v;
  // (someone hurt: a danger of its own, those near call an ambulance and some stop and watch: life.js alarm, WP-GROUPFLOW3)
  // (WP-GROUPFLOW6: the victim the one the ambulance's crew carries away: world/life/ambulance.js)
  if (C.kind === 'assault') alarm(city, 'hurt', p, { why: `${v.name} hurt (an assault)`, hurt: v });
}

/* ------------------------------------------------------------------ the player's crimes */

/** The player's doing in the city: a car taken, a door broken, a blow at someone (reported). */
function playerCrimes(city, sim) {
  const P = city.police, w = sim?.world, t = city.t;
  if (!w || city.view) return;
  const pl = sim.ai?.player;
  // the world's events: a door blown or forced
  for (const ev of cursor(P, 'crimes', { from: 'now' }).read(w)) {
    if (!ev?.pos || ev.clock != null) continue;
    if (ev.type === 'breach' || ev.type === 'doorBroken' || ev.type === 'doorForced') reportPlayer(city, 'breakIn', cityFrame(city, ev.pos));
  }
  // a car he drives that is not his (a city car, or anyone's)
  for (const c of w.cars ?? []) {
    if (!c.player || c.playerReported || c.owner === 'player') continue;
    c.playerReported = true;
    reportPlayer(city, 'carTheft', cityFrame(city, [c.x, c.y ?? city.S.y, c.z]));
  }
  // a blow at a resident or an officer (their records hurt with him close by)
  if (pl?.p) {
    const pp = pl.p;
    const look = (e) => {
      if (!e) return;
      const h = e.health ?? 100;
      if (e._h != null && h < e._h - 0.5 && hyp(e.p[0] - pp[0], e.p[2] - pp[2]) < 3) reportPlayer(city, e.unit === 'police' ? 'assaultOfficer' : 'assault', cityFrame(city, e.p), e.unit === 'police' ? 0 : 15);
      e._h = h;
    };
    for (const r of city.residents) if (r.rec) look(r.rec);
    for (const a of city.agents ?? []) if (a.rec && !a.rioter) look(a.rec);
  }
}

/** The player's crime of `kind` at p: called in by someone who saw it (after `delay` s). */
export function reportPlayer(city, kind, p, delay = 20) {
  const P = city.police;
  if (!P) return null;
  const C = newCrime(city, kind === 'assaultOfficer' ? 'assault' : kind, p, { suspect: 'player' });
  C.state = 'committed';
  C.callAt = city.t + delay;
  C.callBy = witness(city, p, 40, 1, []) ?? null;
  logP(city, `you: ${kind}`);
  return C;
}

/* ------------------------------------------------------------------ the step */

/**
 * A car thief at the wheel of the car he took: where it is, its heading, in its driver's seat;
 * a person of the world near you while it is under the world's dynamics (the car's own drawing,
 * he seated in it: src/world/transport/routes/traffic.js makes him its driver), out of sight in it further off (its
 * instanced box).
 */
function thiefAtWheel(city, r) {
  const c = r.drivingCar;
  if (!c || r.ctl !== 'driving') return;
  const pl = r.cur.place;
  pl.p[0] = c.x;
  pl.p[1] = city.S.y;
  pl.p[2] = c.z;
  pl.yaw = c.yaw + Math.PI / 2;
  pl.anim = 'carDrive';
  pl.kind = c.phys ? 'out' : 'in';
  pl.bi = -1;
}
/** Out of the stolen car where he left it, and on his way (to what his day has him doing now). */
function leaveAt(city, r, p) {
  releaseResident(city, r);
  r.trip = null;
  r.cur = { kind: 'loiter', place: { kind: 'out', p: p.slice(), yaw: r.yaw, anim: 'idle' }, from: city.t, to: city.t };
  r.log.push(`${clockText(city.t)} out of the stolen car`);
}

/* ------------------------------------------------------------------ speeders (WP-GROUPFLOW3) */

/** A car of the residents' that may speed: a private car on its way somewhere, nobody else's business. */
const mayspeed = (c) => c.state === 'drive' && (c.kind === 'car' || c.kind === 'suv') && c.dest && !c.emergency && !c.siren && !c.flee && !c.thief && !c.stolen && !c.pursuing && !c.patrol && !c.police && !c.player && !c.phys && !c.speeding && !c.chased;

/** Car c drives too fast from now (SPEEDER.vf × its road's limit, SPEEDER.for s): a test's, a story's; else stepSpeeders'. */
export function startSpeeding(city, c) {
  c.vf0 ??= c.vf;
  c.vf = SPEEDER.vf;
  c.speeding = { until: city.t + SPEEDER.for };
  c.log?.push('speeding');
  return c;
}
function stopSpeeding(c) {
  if (c.vf0 != null) c.vf = c.vf0;
  c.vf0 = null;
  c.speeding = null;
}

/** The speeders' own random numbers (made when first wanted: a snapshot drops the function, so made again). */
function speedRand(city) {
  const P = city.police;
  if (typeof P.speedRand !== 'function') P.speedRand = rng(city.seed * 977 + 13);
  return P.speedRand();
}

/**
 * The speeders: one now and then (SPEEDER.every s, its own random numbers: the rest of the city's unchanged), slowing
 * again in time; a patrol car on its beat (its crew aboard) seeing one within SPEEDER.sight m over SPEEDER.over × the
 * limit goes after it (speederSeen).
 */
function stepSpeeders(city) {
  const P = city.police, t = city.t, S = city.S;
  if (city.opts.speeders === false) return;
    P.nextSpeeder ??= t + SPEEDER.every * (0.5 + speedRand(city));
  if (t >= P.nextSpeeder) {
    P.nextSpeeder = t + SPEEDER.every * (0.5 + speedRand(city));
    const can = city.cars.filter(mayspeed);
    if (can.length) startSpeeding(city, can[Math.floor(speedRand(city) * can.length)]);
  }
  for (const c of city.cars) {
    if (!c.speeding) continue;
    if (c.chased) continue;
    if (t > c.speeding.until || c.state !== 'drive') {
      stopSpeeding(c);
      continue;
    }
    if (c.speedingSeen != null) continue; // (seen, and let go: the graph took no chase)
    const E = S.edges[c.e];
    if (!E || c.v <= E.speed * SPEEDER.over) continue;
    for (const u of P.units) {
      if (u.kind !== 'patrol' || u.state !== 'patrol' || !u.crew.every((a) => a.inCar)) continue;
      if (hyp(u.car.x - c.x, u.car.z - c.z) > SPEEDER.sight) continue;
      speederSeen(city, u, c);
      break;
    }
  }
}

/**
 * Patrol u has seen speeder c: a crime 'speeding' (no one called: the patrol saw it), the car chase if the graph takes
 * it ('speeder': its link from the crime to the chase); he flees (SPEEDER.flee) or pulls over. Returns the crime, or
 * null (the graph took no chase: the patrol lets him go).
 */
export function speederSeen(city, u, c) {
  const P = city.police, S = city.S;
  const C = newCrime(city, 'speeding', [c.x, S.y, c.z], { suspect: null });
  C.state = 'committed';
  C.drivingCar = c;
  C.called = city.t;
  if (!crimeTo(city, C, 'pursuit', 'speeder')) {
    C.closed = true;
    c.speedingSeen = city.t;
    return null;
  }
  const E = S.edges[c.e];
  pushEvent(city, { type: 'speeder', crime: 'speeding', car: c.id, unit: u.id, pos: [c.x, S.y, c.z], v: +c.v.toFixed(1), limit: E?.speed ?? null, name: `a car at ${(c.v * 3.6).toFixed(0)} km/h seen by a patrol car` });
  logP(city, `unit ${u.id} sees car ${c.id} at ${(c.v * 3.6).toFixed(0)} km/h`);
  // (where he was going: on his way there again after the ticket)
  C.resume = { dest: c.dest, onArrive: c.onArrive };
  startPursuit(city, u, C, hooks(city));
  if (speedRand(city) >= SPEEDER.flee) {
    // he pulls over: to the kerb a little ahead, and stops
    c.flee = false;
    stopSpeeding(c);
    c.pulledOver = true;
    const L = E?.laneLen ?? 0;
    let to = null;
    if (L - 2 > Math.max(0, c.s) + 4) to = { e: c.e, dir: c.dir, s: Math.min(L - 2, Math.max(0, c.s) + SPEEDER.pullOver) };
    else if (c.route?.[c.ri + 1]) {
      const [e2, d2] = c.route[c.ri + 1];
      to = { e: e2, dir: d2, s: Math.min(SPEEDER.pullOver, Math.max(2, S.edges[e2].laneLen - 2)) };
    }
    if (to) driveCar(city, c, to);
  }
  return C;
}

/* ------------------------------------------------------------------ you speeding (FEAT-471, WP-CITYRESCUE) */

/**
 * Your car (a car of the world's with you at its wheel, sim/cars.js c.player) in the city's frame: { x, z, fwd: [x, z]
 * the way it heads (a car's (cos yaw, −sin yaw)), v (m/s), len, w, car }, or null (you are not driving one; indoors).
 */
export function playerCarNow(city, sim) {
  const w = sim?.world;
  if (!w || city.view) return null;
  const c = (w.cars ?? []).find((q) => q?.player && !q.dead);
  if (!c) return null;
  const p = cityFrame(city, [c.x, c.y ?? city.S.y, c.z]);
  const v = Math.abs(Number.isFinite(c.u) ? c.u : hyp(c.vx ?? 0, c.vz ?? 0));
  return { x: p[0], z: p[2], fwd: [Math.cos(c.yaw ?? 0), -Math.sin(c.yaw ?? 0)], v, len: c.length ?? c.len ?? 4.4, w: c.width ?? c.w ?? 1.8, car: c };
}

/** Is a stop of yours going on (a patrol after you, or at your car)? */
const playerStopOn = (P) => {
  const C = P.playerStop;
  return !!C && !C.closed && C.unit?.crime === C;
};

/**
 * You speeding: a patrol on its beat (its crew aboard) within SPEEDER.sight m of your car going over SPEEDER.over × the
 * limit of the road you are on (within PLAYER_STOP.offRoad m of it) lights you up (playerSpeederSeen). None while a stop
 * of yours goes on, nor PLAYER_STOP.again s after one. city.opts.playerSpeeding false: never.
 */
function stepPlayerSpeeding(city, sim) {
  const P = city.police, t = city.t, V = PLAYER_STOP;
  if (city.opts.playerSpeeding === false || playerStopOn(P)) return;
  if (P.playerFreeAt != null && t < P.playerFreeAt) return;
  const me = playerCarNow(city, sim);
  if (!me || !(me.v > 0)) return;
  let u0 = null;
  for (const u of P.units) {
    if (u.kind !== 'patrol' || u.state !== 'patrol' || !u.crew.every((a) => a.inCar)) continue;
    if (hyp(u.car.x - me.x, u.car.z - me.z) > SPEEDER.sight) continue;
    u0 = u;
    break;
  }
  if (!u0) return;
  const f = lanePointNear(city.S, me.x, me.z);
  const E = city.S.edges[f.e];
  if (!E || hyp(f.x - me.x, f.z - me.z) > V.offRoad || me.v <= E.speed * SPEEDER.over) return;
  playerSpeederSeen(city, sim, u0, me, E);
}

/**
 * Patrol u has seen you speeding (your car me, on road E): a crime 'speeding' with you its suspect; the graph's
 * 'speeder' link to the chase (as for any speeder); lights and siren behind you (pursuit.js startPlayerPursuit). Null:
 * the graph took no chase (you are let go, not seen again for PLAYER_STOP.again s).
 */
export function playerSpeederSeen(city, sim, u, me, E = null) {
  const P = city.police, S = city.S;
  const C = newCrime(city, 'speeding', [me.x, S.y, me.z], { suspect: 'player' });
  C.state = 'committed';
  C.called = city.t;
  if (!crimeTo(city, C, 'pursuit', 'speeder')) {
    C.closed = true;
    P.playerFreeAt = city.t + PLAYER_STOP.again;
    return null;
  }
  P.playerStop = C;
  pushEvent(city, { type: 'speeder', crime: 'speeding', car: 'player', unit: u.id, pos: [me.x, S.y, me.z], v: +me.v.toFixed(1), limit: E?.speed ?? null, name: `you at ${(me.v * 3.6).toFixed(0)} km/h seen by a patrol car` });
  logP(city, `unit ${u.id} sees you at ${(me.v * 3.6).toFixed(0)} km/h`);
  startPlayerPursuit(city, sim, u, C, hooks(city));
  return C;
}

/** Your ticket: the fine (PLAYER_STOP.fine; fineFled after a chase) in world.events ('fine') and world.playerFines. */
function finePlayer(city, sim, C, u) {
  const P = city.police;
  if (C.fined) return;
  C.fined = true;
  const amount = C.fled ? PLAYER_STOP.fineFled : PLAYER_STOP.fine;
  P.fines = (P.fines ?? 0) + amount;
  const w = sim?.world;
  if (w) w.playerFines = (w.playerFines ?? 0) + amount;
  P.playerFreeAt = city.t + PLAYER_STOP.again;
  pushEvent(city, { type: 'fine', crime: 'speeding', amount, fled: !!C.fled, unit: u?.id ?? null, pos: C.at.slice(), name: `You are fined €${amount} for speeding${C.fled ? ' and fleeing the police' : ''}` });
  logP(city, `you are fined €${amount}`);
}

/** The ticket written: the speeder back to his normal pace and on his way to where he was going. */
function speederOn(city, C) {
  const c = C.drivingCar;
  if (!c || !city.cars.includes(c)) return;
  stopSpeeding(c);
  c.pulledOver = false;
  c.towAt = null;
  const D = C.resume?.dest;
  if (c.state === 'stop' && D) {
    c.wait = 0;
    driveCar(city, c, D.slot ?? { e: D.e, dir: D.dir, s: D.s }, { onArrive: C.resume.onArrive });
  }
  logP(city, `car ${c.id} on its way again`);
}

export function stepPolice(city, sim, dtc, dt) {
  const P = city.police;
  if (!P) return;
  const t = city.t;
  for (const c of city.cars) if (c.thief) thiefAtWheel(city, c.thief);
  city.sirenN = 0;
  for (const c of city.cars) if (c.siren) city.sirenN++;
  if (!(dtc > 0)) return;
  // the roster: how many cars out (more at night); the shifts
  if (P.station && city.opts.patrols !== false) {
    const want = (night(t) ? city.opts.patrols?.night ?? POLICE.patrols.night : city.opts.patrols?.day ?? POLICE.patrols.day);
    const out = P.units.filter((u) => u.kind === 'patrol' && !u.retire);
    if (out.length < want && t - P.lastLaunch > 20) launchUnit(city);
    else if (out.length > want) {
      const u = out.find((q) => q.state === 'patrol');
      if (u) u.retire = true;
    }
  }
  const si = shiftOf(t);
  if (si !== P.shift) {
    P.shift = si;
    logP(city, `the ${['early', 'late', 'night'][si]} shift`);
  }
  stepFelons(city);
  stepCrimes(city, sim, dtc);
  playerCrimes(city, sim);
  // the calls waiting for a car
  for (const C of P.crimes) {
    if (!C.waiting || C.closed) continue;
    const u = freeUnit(city, C.at);
    if (u) dispatchUnit(city, u, C);
    else if (P.station && !P.units.some((q) => q.kind === 'patrol' && (q.state === 'patrol' || q.state === 'toStation')) && t - P.lastLaunch > 5) {
      const n = launchUnit(city);
      if (n) dispatchUnit(city, n, C);
    }
  }
  // the units (in chunks of at most a second of the clock: a chase is quick)
  const n = Math.max(1, Math.ceil(dtc / 1));
  for (let k = 0; k < n; k++) for (const u of P.units.slice()) stepUnit(city, sim, u, dtc / n);
  // a speeder now and then; seen by a patrol on its beat, chased (WP-GROUPFLOW3); you too (FEAT-471)
  stepSpeeders(city);
  stepPlayerSpeeding(city, sim);
  // a stolen car (a speeder) chased on the road (src/ai/commanders/pursuit.js)
  stepPursuits(city, sim, dtc, hooks(city));
  // the victims let go (a quarter of an hour), the cells emptied in time
  if (P.victims?.length) {
    P.victims = P.victims.filter((v) => {
      if (v.ctl !== 'victim') return false;
      if (t < v.victimUntil) return true;
      releaseResident(city, v);
      return false;
    });
  }
  if (P.custody.length) {
    P.custody = P.custody.filter((q) => {
      if (t < q.until) return true;
      if (q.r.ctl === 'custody') releaseResident(city, q.r);
      return false;
    });
  }
}

/** What src/ai/commanders/pursuit.js needs of the police's own (the units, the scene, the thief out of the car). */
// (kept off the city: a saved game leaves out what is not pure, sim/snapshot.js)
const HOOKS = new WeakMap();
function hooks(city) {
  let H = HOOKS.get(city);
  if (!H) HOOKS.set(city, (H = {
    onScene: (cy, u) => onScene(cy, u),
    resumePatrol: (cy, u) => resumePatrol(cy, u),
    freeUnit: (cy, at) => freeUnit(cy, at),
    leaveAt: (cy, r, p) => leaveAt(cy, r, p),
    remove: (cy, c) => removeCar(cy, c),
    log: (s) => logP(city, s),
    event: (ev) => pushEvent(city, ev),
    crimeTo: (cy, C, state, type, choice) => crimeTo(cy, C, state, type, choice),
    choose: (cy, C, type, order) => crimeChoice(cy, C, type, order),
    // (you speeding, FEAT-471: your car; where you are on foot)
    me: (cy, sm) => playerCarNow(cy, sm),
    playerAt: (cy, sm) => (sm?.ai?.player?.p ? cityFrame(cy, sm.ai.player.p).slice() : null),
  }));
  return H;
}

/** The police cars out now, and what they are doing (an inspector, a test's message). */
export function policeReport(city) {
  const P = city.police;
  if (!P) return 'no police';
  return P.units.map((u) => `unit ${u.id} (${u.kind}): ${u.state}${u.crime ? ` ${u.crime.kind}` : ''} @ ${u.car.x.toFixed(0)}, ${u.car.z.toFixed(0)} ${u.car.state}`).join('\n');
}
