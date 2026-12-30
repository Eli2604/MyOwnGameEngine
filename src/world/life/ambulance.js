import { buildingIn, entranceFor } from '../gen/city/indoor.js';
import { sendCar, removeCar } from '../transport/routes/traffic.js';
import { clockText, holdResident, releaseResident } from './life.js';
import { addAgent, removeAgent, moveAgent, face, act, agentPos } from './crowd.js';
import { RESCUE, bedLow, bedHigh, carriersOf, followCarry, vanSpot, vanBack, carFace } from '../../sim/rescueGear.js';
import ALARM_RULES from '../../files/rules/cityAlarm.json' with { type: 'json' };

/**
 * The ambulance takes the hurt away (WP-GROUPFLOW6, FEAT-449; the stretcher FEAT-467 WP-RESCUEGEAR; no three.js). An
 * ambulance called to a danger (life.js alarm: someone hurt, a crash, a fall, a blast; its call to 'ambulance' sends
 * one from the hospital, traffic.js dispatch) no longer only waits at the kerb: there its crew (cityAlarm.json
 * ambulance: crew, in their uniform's colour) get out, slide the stretcher out of its back (rescueGear.json carry
 * slideOut s) and carry it to the hurt between them, put it down beside him (lower s), kneel and give first aid (treat
 * s), lift him across onto it (transfer s), step to its ends and lift it (lift s), carry it to the back door with the
 * load shared, the head end first (the clips stretcherHead / stretcherFoot), and slide it in onto the van's floor (load
 * s), where he lies on it; then it drives to the hospital, lights and siren, where he stays (stay s) before he goes
 * home. The danger's graph told ('loaded': its stage 'taken', ai/groupFlowPresets.js alarmFlow). No one named hurt at the
 * danger (a blast, a crash whose driver walked away): the crew take the nearest one down within findR m of it (a resident
 * hurt, an assault's victim; FEAT-471). Nobody to carry (a soldier of the world, the hurt already gone, you not badly
 * hurt): they treat at the spot and carry the empty stretcher back (the state 'back').
 *
 * You badly hurt (FEAT-471, WP-CITYRESCUE; the user's answer 862; hurtPlayer, cityAlarm.json ambulance.player): you lie
 * where you fell (city.playerHurt; the world's w.playerRescue: player/walk.js holds you there, lying, the view from where
 * you lie) until the crew come; they give first aid, lift you onto the stretcher and carry you to the ambulance's back,
 * put you down there and treat you on it (the state 'treatAt', player.treat s), and you get up (w.playerHealed: your
 * health at least player.heal); they slide the empty stretcher in and go: no hospital. Nobody comes in player.wait s: you
 * get up all the same.
 *
 * The stretcher (J.st): { p: [x, z] its centre, yaw (its +z its head end), h (its canvas' height above the ground),
 * carried, inVan } drawn by render/rescueGear.js (the library's props/rescue/stretcher; sim/rescueGear.js its
 * geometry). The hurt on it: his root at its centre, turned as he lay (his head to the end he lay toward), the clips
 * liftedOnto, onStretcherLow, stretcherRaised and onStretcher raising him to its canvas.
 *
 * The hurt: a resident held down where he fell (hurtResident: ctl 'hurt', the clip 'downed'; an assault's victim, ctl
 * 'victim', police.js), let up after hurtFor s when no ambulance comes.
 *
 * Detail by distance (the user's rule): near the focus (one of the crew or the hurt a person of the world, crowd.js
 * CROWD.nearR) the crew walk and run there by crowd.js moveAgent, with the clips; further off they are where they are
 * going at once (the same stages and times, nothing walked).
 *
 *   startAmbulance(city, I, car)   (life.js call, the ambulance dispatched to danger I)
 *   stepAmbulances(city, dtc)      (life.js advanceCity, each step)
 *   hurtResident(city, r, o)       r down where he is (o: { p, yaw, why })
 *   hurtPlayer(city, o)            you down where you are, badly hurt (o: { p (the city's frame), yaw, why })
 *
 * The van's frame: a car of the traffic heads (cos yaw, −sin yaw), a figure and the stretcher (sin yaw, cos yaw): the
 * van's way as theirs is carFace(car) (sim/rescueGear.js; FEAT-471: the stretcher in and out by its back doors).
 *
 * Events: 'ambulanceThere', 'ambulanceLoaded', 'hospital', 'playerHurt', 'playerTreated' (world.events and city.events).
 * city.ambulances: the jobs { id, I, car, crew, patient, player, st, state: 'drive' | 'fetch' | 'toPatient' | 'lower' |
 * 'toTreat' | 'treat' | 'transfer' | 'lift' | 'carry' | 'load' | 'setDown' | 'treatAt' | 'back' | 'toHospital' | 'done', t }.
 */
// (its numbers in src/files/rules/cityAlarm.json alarm.ambulance; a copy: a test may change one)
export const AMBULANCE = JSON.parse(JSON.stringify(ALARM_RULES.alarm.ambulance));
// (the stretcher's and the carry's: src/files/rules/rescueGear.json carry)
const CARRY = RESCUE.carry;
/** You badly hurt (cityAlarm.json ambulance.player, FEAT-471). */
const PLAYER = AMBULANCE.player;
const NAMES = ['Aerts', 'Janssens', 'Leclercq', 'Bakker', 'Meijer', 'Simon', 'Laurent', 'De Smet', 'Hermans', 'Pauwels'];
const hyp = Math.hypot;
const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const angTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

function pushEvent(city, ev) {
  const w = city.sim?.world;
  const e = { time: w?.time ?? 0, clock: city.t, ...ev };
  w?.events?.push(e);
  city.events.push(e);
  return e;
}

/** Resident r down where he is (or at o.p), hurt (ctl 'hurt', the clip 'downed'): let up after hurtFor s if nobody takes him. */
export function hurtResident(city, r, o = {}) {
  if (!r || r.dead) return null;
  const pl = holdResident(city, r, 'hurt', 'downed');
  if (o.p) {
    pl.p[0] = o.p[0];
    pl.p[2] = o.p[2];
  }
  if (o.yaw != null) pl.yaw = o.yaw;
  (city.hurt ??= []).push({ r, until: city.t + AMBULANCE.hurtFor });
  r.log.push(`${clockText(city.t)} hurt (${o.why ?? 'hurt'})`);
  return pl;
}

/**
 * You badly hurt (FEAT-471): down where you are (o.p, the city's frame; o.yaw your lying yaw), held there (player/walk.js
 * reads the world's w.playerRescue) until the ambulance's crew have treated you, or PLAYER.wait s when none comes.
 */
export function hurtPlayer(city, o = {}) {
  if (city.playerHurt) return city.playerHurt;
  const t = city.t;
  const p = o.p ? o.p.slice() : [0, city.S.y, 0];
  city.playerHurt = { p, yaw: o.yaw ?? 0, anim: 'downed', h: 0, phase: 'down', since: t, until: t + PLAYER.wait, job: null, why: o.why ?? 'hurt' };
  pushEvent(city, { type: 'playerHurt', pos: p.slice(), why: city.playerHurt.why, name: 'You are badly hurt: you lie still till the ambulance comes' });
  mirrorPlayer(city);
  return city.playerHurt;
}

/** You up again (treated: your health at least PLAYER.heal, the world's w.playerHealed; or nobody came). */
function freePlayer(city, treated) {
  const H = city.playerHurt;
  if (!H) return;
  city.playerHurt = null;
  const w = city.sim?.world;
  if (w) {
    w.playerRescue = null;
    if (treated) w.playerHealed = { health: PLAYER.heal, time: w.time ?? 0 };
  }
  if (treated) pushEvent(city, { type: 'playerTreated', pos: H.p.slice(), name: 'The paramedics have patched you up: you get up' });
}

/** Where you lie, for player/walk.js (the world's frame): w.playerRescue { p, yaw, anim, phase, h }, while you are down. */
function mirrorPlayer(city) {
  const w = city.sim?.world;
  const H = city.playerHurt;
  if (!w) return;
  if (!H) {
    if (w.playerRescue?.city) w.playerRescue = null;
    return;
  }
  const q = agentPos(city, [H.p[0], city.S.y, H.p[2]]);
  w.playerRescue = { city: true, p: [q[0], q[1] + (H.h ?? 0), q[2]], yaw: H.yaw + (city.view?.yaw ?? 0), anim: H.anim, phase: H.phase, h: H.h ?? 0 };
}

/** The one the crew take when none was named at danger I: the nearest resident down within findR m (hurt, a victim). */
function hurtNear(city, I) {
  let best = null, bd = AMBULANCE.findR;
  const taken = new Set((city.ambulances ?? []).map((J) => J.patient).filter(Boolean));
  for (const r of city.residents) {
    if (r.dead || !(r.ctl === 'hurt' || r.ctl === 'victim') || taken.has(r)) continue;
    const p = r.cur?.place?.p;
    if (!p) continue;
    const d = hyp(p[0] - I.p[0], p[2] - I.p[2]);
    if (d < bd) {
      bd = d;
      best = r;
    }
  }
  return best;
}

/** The ambulance `car` sent to danger I: its job (its crew out there, the hurt carried and taken to the hospital). */
export function startAmbulance(city, I, car) {
  if (!car) return null;
  const J = { id: (city.ambN = (city.ambN ?? 0) + 1), I, car, crew: [], patient: null, st: null, state: 'drive', t0: city.t, t: city.t, spot: I.p.slice() };
  car.ambulance = J;
  car.siren = true;
  // (traffic.js: an emergency car there calls its onArrive; it would wait 900 s and go back: the crew's job instead)
  car.onArrive = () => arrive(city, J);
  (city.ambulances ??= []).push(J);
  return J;
}

/** There: the crew out beside it; whom they will carry (the hurt still lying there); the stretcher in its back. */
function arrive(city, J) {
  if (J.state !== 'drive') return;
  const c = J.car, t = city.t;
  c.wait = Infinity;
  c.siren = false;
  const r = J.I.hurt;
  // (you, badly hurt and still down: carried on the stretcher and treated at the van, FEAT-471)
  const H = city.playerHurt;
  if (r === 'player' && H && !H.job) {
    J.player = true;
    J.pp = H;
    H.job = J.id;
    J.spot = H.p.slice();
  }
  J.patient = r && r !== 'player' && !r.dead && (r.ctl === 'victim' || r.ctl === 'hurt') ? r : null;
  // (nobody named: the nearest one down round it, FEAT-471)
  if (!J.patient && !J.player) J.patient = hurtNear(city, J.I);
  // (his the crew's now: not let up by the police's victims' list nor the hurt's)
  if (J.patient) J.patient.ctl = 'patient';
  // (its right side: a car of the traffic heads (cos yaw, −sin yaw))
  const sx = Math.sin(c.yaw), sz = Math.cos(c.yaw);
  for (let k = 0; k < AMBULANCE.crew; k++) {
    const s = k % 2 ? -1 : 1;
    const a = addAgent(city, {
      role: 'paramedic', name: `${AMBULANCE.name} ${NAMES[(J.id * 3 + k) % NAMES.length]}`, unit: 'ambulance',
      p: [c.x + sx * AMBULANCE.side * s, city.S.y, c.z + sz * AMBULANCE.side * s], speed: AMBULANCE.walk,
      outfit: { id: 'civilian', cloth: AMBULANCE.cloth, mix: 1 }, cloth: AMBULANCE.cloth,
      extra: { ambulance: J },
    });
    J.crew.push(a);
  }
  J.st = { p: vanSpot(c), yaw: carFace(c), h: CARRY.floorY, carried: false, inVan: true };
  J.state = 'fetch';
  J.t = t;
  pushEvent(city, { type: 'ambulanceThere', pos: J.spot.slice(), danger: J.I.kind, hurt: J.player ? 'player' : J.patient?.name ?? null, name: `the ambulance at the ${J.I.kind === 'hurt' ? 'hurt' : J.I.kind}` });
}

/** Where the hurt lies (or the danger's spot: nobody to carry). */
const spotOf = (J) => J.patient?.cur?.place?.p ?? J.spot;
/** The place of the one they carry: a resident's (r.cur.place), or yours (city.playerHurt, FEAT-471); null: nobody. */
const placeOf = (J) => J.patient?.cur?.place ?? (J.player ? J.pp : null);
/** Near the focus: walked (crowd.js moveAgent, the clips); far: there at once. You are the focus. */
const nearOf = (J) => J.crew.some((a) => a.near) || !!J.patient?.near || !!J.player;
function go(a, g, speed, reach, dt, near) {
  a.goal = g;
  a.speed = speed;
  a.reach = reach;
  if (near) return moveAgent(a, dt);
  a.p[0] = g[0];
  a.p[2] = g[1];
  a.goal = null;
  if (!a.act) a.anim = 'idle';
  return true;
}
/** An agent put at [x, z] by the code (the foot man after the head man), walking at `pace` m/s when he moved. */
function put(a, q, yaw, dt) {
  const d = hyp(q[0] - a.p[0], q[1] - a.p[2]);
  a.p[0] = q[0];
  a.p[2] = q[1];
  a.yaw = yaw;
  a.pace = dt > 0 && d > 1e-4 ? d / dt : 0;
}

/** The stretcher's centre drawn out of the van's back: the foot man behind its foot end, backStop m clear of the van. */
function outOfVan(c) {
  const d = CARRY.rear + CARRY.backStop + CARRY.footReach + RESCUE.stretcher.len / 2;
  return [c.x - Math.cos(c.yaw) * d, c.z + Math.sin(c.yaw) * d];
}

/**
 * Carrying the stretcher: the head man (crew[0]) on to g [x, z], the foot man (crew[1]) after him, the stretcher between
 * them at the carry's height, the hurt on it; the others beside. True when the head man is there.
 */
function carryTo(city, J, g, dt, near) {
  const [head, foot, ...others] = J.crew;
  const st = J.st;
  const x0 = head.p[0], z0 = head.p[2];
  const there = go(head, g, CARRY.walk, 0.4, dt, near);
  head.anim = 'stretcherHead';
  head.pace = dt > 0 ? hyp(head.p[0] - x0, head.p[2] - z0) / dt : 0;
  if (foot) {
    const F = followCarry([head.p[0], head.p[2]], [foot.p[0], foot.p[2]]);
    put(foot, F.foot, F.yaw, dt);
    foot.anim = 'stretcherFoot';
    st.p = F.p;
    st.yaw = F.yaw;
    if (!near || head.pace < 1e-3) head.yaw = F.yaw;
  } else {
    st.p = [head.p[0] - Math.sin(head.yaw) * (RESCUE.stretcher.len / 2 + CARRY.headReach), head.p[2] - Math.cos(head.yaw) * (RESCUE.stretcher.len / 2 + CARRY.headReach)];
    st.yaw = head.yaw;
  }
  st.h = bedHigh();
  st.carried = true;
  st.inVan = false;
  onStretcher(J, 'onStretcher');
  others.forEach((a, k) => go(a, [head.p[0] + Math.cos(head.yaw) * AMBULANCE.beside * (k % 2 ? -1 : 1), head.p[2] - Math.sin(head.yaw) * AMBULANCE.beside * (k % 2 ? -1 : 1)], CARRY.walk, 0.3, dt, near));
  return there;
}

/** The hurt lying on the stretcher (his root at its centre, turned as he lay on it), in clip `anim`. */
function onStretcher(J, anim) {
  const pl = placeOf(J);
  if (!pl || !J.onSt) return;
  pl.p[0] = J.st.p[0];
  pl.p[2] = J.st.p[1];
  pl.yaw = J.st.yaw + J.pRel;
  if (anim) pl.anim = anim;
  // (you: as high as its canvas, for player/walk.js)
  if (pl === J.pp) {
    pl.h = J.st.h;
    pl.phase = 'stretcher';
  }
}

/** Sliding the stretcher (its centre from a to b, its yaw from y0 to y1, its height h0 to h1) at u of the way. */
function slide(st, a, b, y0, y1, h0, h1, u) {
  const e = sm(u);
  st.p = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
  st.yaw = y0 + angTo(y0, y1) * e;
  st.h = h0 + (h1 - h0) * e;
}

export function stepAmbulances(city, dtc) {
  const t = city.t;
  // the hurt nobody came for: up again; the hospital's let go home
  if (city.hurt?.length) {
    city.hurt = city.hurt.filter((q) => {
      if (q.r.ctl !== 'hurt') return false;
      if (t < q.until) return true;
      releaseResident(city, q.r);
      return false;
    });
  }
  if (city.hospital?.length) {
    city.hospital = city.hospital.filter((q) => {
      if (q.r.ctl !== 'hospital') return false;
      if (t < q.until) return true;
      releaseResident(city, q.r);
      return false;
    });
  }
  // (you, badly hurt: up again when no ambulance came for you in time, FEAT-471)
  if (city.playerHurt && !city.playerHurt.job && t > city.playerHurt.until) freePlayer(city, false);
  if (city.ambulances?.length && dtc > 0) {
    // (in chunks of at most a second of the clock, as the police's units)
    const n = Math.max(1, Math.ceil(dtc / 1));
    for (let k = 0; k < n; k++) for (const J of city.ambulances) stepJob(city, J, dtc / n);
    city.ambulances = city.ambulances.filter((J) => J.state !== 'done');
  }
  mirrorPlayer(city);
}

function stepJob(city, J, dt) {
  const t = city.t, c = J.car, A = AMBULANCE;
  if (J.state === 'done') return;
  // (taken off the road meanwhile: its job over)
  if (!city.cars.includes(c)) return finish(city, J);
  const near = nearOf(J);
  const P = J.patient;
  const pl = placeOf(J);
  const face0 = carFace(c);
  const [head, foot] = J.crew;
  for (const a of J.crew) a.pace = 0;
  switch (J.state) {
    case 'drive':
      if (t - J.t0 > A.giveUp) finish(city, J);
      return;
    case 'fetch': {
      // to the back; the foot man draws the stretcher out (its foot end first), the head man takes its far end
      const out = outOfVan(c);
      const yaw = face0 + Math.PI;
      const C2 = carriersOf({ p: out, yaw });
      if (!J.slideT) {
        let all = true;
        if (head && !go(head, C2.head, A.walk, 0.3, dt, near)) all = false;
        if (foot && !go(foot, C2.foot, A.walk, 0.3, dt, near)) all = false;
        if (all || t - J.t > A.stuck) {
          J.slideT = t;
          if (foot) face(foot, c.x, c.z);
          if (head) head.yaw = yaw;
        }
        return;
      }
      const u = (t - J.slideT) / CARRY.slideOut;
      slide(J.st, vanSpot(c), out, face0, face0, CARRY.floorY, bedHigh(), u);
      if (u < 1) return;
      J.st.yaw = yaw;
      J.st.inVan = false;
      J.st.carried = true;
      J.slideT = null;
      // (the hurt's end: the stretcher put down beside him, along him, its head end the nearer to the way they came)
      const p = spotOf(J);
      const ly = pl?.yaw ?? face0;
      const side = [Math.cos(ly), -Math.sin(ly)];
      const at = [p[0] + side[0] * CARRY.beside, p[2] + side[1] * CARRY.beside];
      const come = Math.atan2(at[0] - out[0], at[1] - out[1]);
      // (his head to its +z: lying, his head is to his own −z)
      const yHead = ly + Math.PI;
      const sy = Math.abs(angTo(come, yHead)) <= Math.PI / 2 ? yHead : ly;
      J.down = { p: at, yaw: sy };
      J.pRel = pl ? angTo(sy, ly) : Math.PI;
      J.state = 'toPatient';
      J.t = t;
      return;
    }
    case 'toPatient': {
      const D = J.down;
      const there = carryTo(city, J, carriersOf(D).head, dt, near);
      if (there || t - J.t > A.stuck) {
        // (put down where it goes: the two at its ends)
        J.st.p = D.p.slice();
        J.st.yaw = D.yaw;
        const C2 = carriersOf(D);
        if (head) put(head, C2.head, D.yaw, 0);
        if (foot) put(foot, C2.foot, D.yaw, 0);
        J.state = 'lower';
        J.t = t;
        if (head) act(head, 'stretcherLowerHead', t, CARRY.lower);
        if (foot) act(foot, 'stretcherLowerFoot', t, CARRY.lower);
      }
      return;
    }
    case 'lower': {
      J.st.h = bedHigh() + (bedLow() - bedHigh()) * sm((t - J.t) / CARRY.lower);
      if (t - J.t < CARRY.lower) return;
      J.st.h = bedLow();
      J.st.carried = false;
      // (by the hurt: kneeling on his other side, facing him and the stretcher beyond)
      const p = spotOf(J);
      J.state = 'toTreat';
      J.t = t;
      J.kneel = kneelSpots(J, p);
      return;
    }
    case 'toTreat': {
      let all = true;
      J.crew.forEach((a, k) => {
        if (!go(a, J.kneel[k % J.kneel.length], A.walk, 0.3, dt, near)) all = false;
      });
      if (all || t - J.t > A.stuck) {
        J.state = 'treat';
        J.t = t;
        J.treatFor = A.treat[0] + city.rand() * A.treat[1];
        for (const a of J.crew) {
          face(a, J.st.p[0], J.st.p[1]);
          act(a, 'firstAid', t, J.treatFor);
        }
      }
      return;
    }
    case 'treat': {
      if (t - J.t < J.treatFor) return;
      J.t = t;
      // (still there to carry: a resident theirs, or you still down)
      if (J.player ? city.playerHurt !== J.pp : !P || P.ctl !== 'patient') {
        J.patient = null;
        J.player = false;
        J.state = 'back';
        J.st.carried = true;
        J.st.h = bedHigh();
        return;
      }
      J.state = 'transfer';
      J.from = [pl.p[0], pl.p[2]];
      for (const a of J.crew) act(a, 'stretcherTransfer', t, CARRY.transfer);
      if (pl) pl.anim = 'liftedOnto';
      return;
    }
    case 'transfer': {
      // (his root across onto it in the middle of the lift: rescueGear.json clips.slide; his height the clip's)
      const [s0, s1] = RESCUE.clips.slide;
      const u = sm(((t - J.t) / CARRY.transfer - s0) / (s1 - s0));
      if (pl) {
        pl.p[0] = J.from[0] + (J.st.p[0] - J.from[0]) * u;
        pl.p[2] = J.from[1] + (J.st.p[1] - J.from[1]) * u;
      }
      if (t - J.t < CARRY.transfer) return;
      J.onSt = true;
      onStretcher(J, 'onStretcherLow');
      J.state = 'lift';
      J.t = t;
      J.liftT = null;
      return;
    }
    case 'lift': {
      // to its ends, then up both together
      const C2 = carriersOf(J.st);
      if (J.liftT == null) {
        let all = true;
        if (head && !go(head, C2.head, A.walk, 0.3, dt, near)) all = false;
        if (foot && !go(foot, C2.foot, A.walk, 0.3, dt, near)) all = false;
        if (all || t - J.t > CARRY.ends) {
          J.liftT = t;
          if (head) put(head, C2.head, J.st.yaw, 0);
          if (foot) put(foot, C2.foot, J.st.yaw, 0);
          if (head) act(head, 'stretcherLiftHead', t, CARRY.lift);
          if (foot) act(foot, 'stretcherLiftFoot', t, CARRY.lift);
          onStretcher(J, 'stretcherRaised');
        }
        return;
      }
      J.st.h = bedLow() + (bedHigh() - bedLow()) * sm((t - J.liftT) / CARRY.lift);
      if (t - J.liftT < CARRY.lift) return;
      J.st.h = bedHigh();
      J.st.carried = true;
      onStretcher(J, 'onStretcher');
      J.state = 'carry';
      J.t = t;
      return;
    }
    case 'carry': {
      if (carryTo(city, J, vanBack(c), dt, near) || t - J.t > A.stuck) {
        J.t = t;
        if (J.player) {
          // (you: put down at its back and treated there, on it: FEAT-471)
          J.state = 'setDown';
          if (head) act(head, 'stretcherLowerHead', t, CARRY.lower);
          if (foot) act(foot, 'stretcherLowerFoot', t, CARRY.lower);
          if (pl) pl.anim = 'onStretcherLow';
          return;
        }
        J.state = 'load';
        J.loadFrom = { p: J.st.p.slice(), yaw: J.st.yaw };
        if (pl) pl.anim = 'onStretcher';
      }
      return;
    }
    case 'setDown': {
      J.st.h = bedHigh() + (bedLow() - bedHigh()) * sm((t - J.t) / CARRY.lower);
      onStretcher(J, null);
      if (t - J.t < CARRY.lower) return;
      J.st.h = bedLow();
      J.st.carried = false;
      onStretcher(J, 'onStretcherLow');
      J.state = 'treatAt';
      J.t = t;
      J.kneel = besideStretcher(J.st);
      J.treatFor = PLAYER.treat[0] + city.rand() * PLAYER.treat[1];
      J.kneelT = null;
      if (J.pp) J.pp.phase = 'treat';
      return;
    }
    case 'treatAt': {
      // (beside the stretcher, kneeling at your chest and hips: first aid until you are fit to get up)
      if (J.kneelT == null) {
        let all = true;
        J.crew.forEach((a, k) => {
          if (!go(a, J.kneel[k % J.kneel.length], A.walk, 0.3, dt, near)) all = false;
        });
        if (all || t - J.t > A.stuck) {
          J.kneelT = t;
          for (const a of J.crew) {
            face(a, J.st.p[0], J.st.p[1]);
            act(a, 'firstAid', t, J.treatFor);
          }
        }
        return;
      }
      if (t - J.kneelT < J.treatFor) return;
      // (up you get; the empty stretcher in, and off without you)
      J.onSt = false;
      if (city.playerHurt === J.pp) freePlayer(city, true);
      J.player = false;
      J.pp = null;
      J.st.carried = true;
      J.st.h = bedHigh();
      J.state = 'back';
      J.t = t;
      J.loadFrom = null;
      return;
    }
    case 'load': {
      loadStep(city, J, dt, near, J.t);
      if (t - J.t < CARRY.load) return;
      J.st.inVan = true;
      J.st.carried = false;
      onStretcher(J, 'onStretcher');
      board(city, J);
      J.I.flowEvents ??= [];
      if (J.I.flow) J.I.flowEvents.push({ type: 'loaded' });
      J.I.taken = P;
      pushEvent(city, { type: 'ambulanceLoaded', pos: [c.x, city.S.y, c.z], hurt: P?.name ?? null, name: `${P?.name ?? 'the hurt'} into the ambulance` });
      return;
    }
    case 'back': {
      // (nobody to carry: the empty stretcher back to its van and in)
      if (!J.loadFrom) {
        if (carryTo(city, J, vanBack(c), dt, near) || t - J.t > A.stuck) {
          J.loadFrom = { p: J.st.p.slice(), yaw: J.st.yaw };
          J.loadT = t;
        }
        return;
      }
      loadStep(city, J, dt, near, J.loadT);
      if (t - J.loadT < CARRY.load) return;
      J.st.inVan = true;
      J.st.carried = false;
      board(city, J);
      return;
    }
    case 'toHospital':
      for (const a of J.crew) {
        a.p[0] = c.x;
        a.p[2] = c.z;
        a.yaw = face0;
      }
      // (the stretcher on its floor, he on it)
      if (J.st) {
        J.st.p = vanSpot(c);
        J.st.yaw = face0;
      }
      onStretcher(J, null);
      if (t - J.t > A.giveUp) atHospital(city, J);
  }
}

/** Where the crew kneel by the hurt at p: on his side away from the stretcher, by his chest and his hips. */
function kneelSpots(J, p) {
  const sx = J.st.p[0] - p[0], sz = J.st.p[1] - p[2];
  const d = hyp(sx, sz) || 1;
  const ux = sx / d, uz = sz / d;
  const ax = Math.sin(J.st.yaw), az = Math.cos(J.st.yaw);
  const k = RESCUE.carry.kneel;
  return RESCUE.carry.kneelAt.map((s) => [p[0] - ux * k + ax * s, p[2] - uz * k + az * s]);
}

/** Where the crew kneel by the stretcher st (someone on it): on its right side, by his chest and his hips. */
function besideStretcher(st) {
  const ax = Math.sin(st.yaw), az = Math.cos(st.yaw);
  const k = RESCUE.carry.kneel + RESCUE.stretcher.halfW;
  return RESCUE.carry.kneelAt.map((s) => [st.p[0] + az * k + ax * s, st.p[1] - ax * k + az * s]);
}

/** Into the van: the head man aside, the stretcher slid in onto its floor (its head end first), the foot man pushing it. */
function loadStep(city, J, dt, near, t0) {
  const c = J.car, t = city.t;
  const [head, foot] = J.crew;
  const u = (t - t0) / CARRY.load;
  const F = J.loadFrom;
  const fc = carFace(c);
  slide(J.st, F.p, vanSpot(c), F.yaw, fc, bedHigh(), CARRY.floorY, u);
  onStretcher(J, null);
  if (head) {
    const b = vanBack(c);
    // (aside: to its right; a car of the traffic heads (cos yaw, −sin yaw))
    const s = [Math.sin(c.yaw), Math.cos(c.yaw)];
    go(head, [b[0] + s[0] * CARRY.aside, b[1] + s[1] * CARRY.aside], AMBULANCE.walk, 0.3, dt, near);
    if (!head.goal) face(head, J.st.p[0], J.st.p[1]);
  }
  if (foot) {
    // (behind its foot end until it reaches the back door)
    const C2 = carriersOf(J.st);
    const back = CARRY.rear + CARRY.footReach + CARRY.backStop;
    const lim = [c.x - Math.cos(c.yaw) * back, c.z + Math.sin(c.yaw) * back];
    const along = (q) => (q[0] - c.x) * Math.cos(c.yaw) - (q[1] - c.z) * Math.sin(c.yaw);
    const q = along(C2.foot) > along(lim) ? lim : C2.foot;
    put(foot, q, fc, dt);
    foot.anim = 'stretcherFoot';
    if (!(foot.pace > 0)) foot.anim = 'idle';
  }
}

/** All aboard: off to the hospital (lights and siren with the hurt in the back). */
function board(city, J) {
  const c = J.car;
  for (const a of J.crew) {
    a.inCar = J;
    a.goal = null;
    a.act = null;
    a.pace = 0;
  }
  J.state = 'toHospital';
  J.t = city.t;
  c.siren = !!J.patient;
  c.emergency = true;
  if (c.home) sendCar(city, c, c.home, { onArrive: () => atHospital(city, J) });
  else atHospital(city, J);
}

/** At the hospital: the hurt in (stay s); the crew and the ambulance off the road. */
function atHospital(city, J) {
  if (J.state === 'done') return;
  const P = J.patient, t = city.t;
  if (P && P.ctl === 'patient') {
    const bi = city.layout.buildings.findIndex((b) => b.kind === 'hospital');
    if (bi >= 0) {
      const B = buildingIn(city, bi);
      const E = entranceFor(B);
      P.ctl = 'hospital';
      P.cur = { kind: 'hospital', place: { kind: 'in', bi, p: [E.p[0], B.y0, E.p[1]], yaw: 0, anim: 'sleep' }, from: t, to: Infinity };
      (city.hospital ??= []).push({ r: P, until: t + AMBULANCE.stay });
      P.log.push(`${clockText(t)} in the hospital`);
      pushEvent(city, { type: 'hospital', name: `${P.name} in the hospital`, hurt: P.name, id: P.id });
    } else releaseResident(city, P);
  }
  finish(city, J);
}

function finish(city, J) {
  if (J.patient && J.patient.ctl === 'patient') releaseResident(city, J.patient);
  // (you: up again, untreated, if the job ends with you still down)
  if (J.player && city.playerHurt === J.pp) freePlayer(city, false);
  for (const a of J.crew) removeAgent(city, a);
  J.crew = [];
  if (city.cars.includes(J.car)) removeCar(city, J.car);
  J.state = 'done';
  J.st = null;
}
