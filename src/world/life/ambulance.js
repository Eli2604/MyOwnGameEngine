import { buildingIn, entranceFor } from '../gen/city/indoor.js';
import { sendCar, removeCar } from '../transport/routes/traffic.js';
import { clockText, holdResident, releaseResident } from './life.js';
import { addAgent, removeAgent, moveAgent, face, act } from './crowd.js';
import ALARM_RULES from '../../files/rules/cityAlarm.json' with { type: 'json' };

/**
 * The ambulance takes the hurt away (WP-GROUPFLOW6, FEAT-449; no three.js). An ambulance called to a danger (life.js
 * alarm: someone hurt, a crash, a fall, a blast; its call to 'ambulance' sends one from the hospital, traffic.js
 * dispatch) no longer only waits at the kerb: there its crew (cityAlarm.json ambulance: crew, in their uniform's
 * colour) get out and run to the hurt, kneel and give first aid (treat s), lift him (lift s), carry him to its back
 * door (the lead in the fireman's carry, the hurt across his shoulders, the other at his side) and load him (putDown s);
 * then it drives to the hospital, lights and siren, where he stays (stay s) before he goes home. The danger's graph
 * told ('loaded': its stage 'taken', ai/groupFlowPresets.js alarmFlow). Nobody to carry (the player, a soldier of the
 * world, or the hurt already gone): they treat at the spot, back in, back to the hospital.
 *
 * The hurt: a resident held down where he fell (hurtResident: ctl 'hurt', the clip 'downed'; an assault's victim, ctl
 * 'victim', police.js), let up after hurtFor s when no ambulance comes.
 *
 * Detail by distance (the user's rule): near the focus (one of the crew or the hurt a person of the world, crowd.js
 * CROWD.nearR) the crew walk and run there by crowd.js moveAgent, with the clips (firstAid, liftCasualty / lifted,
 * fireCarry / carried, putDownCasualty / setDown); further off they are where they are going at once (the same
 * stages and times, nothing walked).
 *
 *   startAmbulance(city, I, car)   (life.js call, the ambulance dispatched to danger I)
 *   stepAmbulances(city, dtc)      (life.js advanceCity, each step)
 *   hurtResident(city, r, o)       r down where he is (o: { p, yaw, why })
 *
 * Events: 'ambulanceThere', 'ambulanceLoaded', 'hospital' (world.events and city.events). city.ambulances: the jobs
 * { id, I, car, crew, patient, state: 'drive' | 'toPatient' | 'treat' | 'lift' | 'carry' | 'load' | 'back' |
 * 'toHospital' | 'done', t }.
 */
// (its numbers in src/files/rules/cityAlarm.json alarm.ambulance; a copy: a test may change one)
export const AMBULANCE = JSON.parse(JSON.stringify(ALARM_RULES.alarm.ambulance));
const NAMES = ['Aerts', 'Janssens', 'Leclercq', 'Bakker', 'Meijer', 'Simon', 'Laurent', 'De Smet', 'Hermans', 'Pauwels'];
const hyp = Math.hypot;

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

/** The ambulance `car` sent to danger I: its job (its crew out there, the hurt carried and taken to the hospital). */
export function startAmbulance(city, I, car) {
  if (!car) return null;
  const J = { id: (city.ambN = (city.ambN ?? 0) + 1), I, car, crew: [], patient: null, state: 'drive', t0: city.t, t: city.t, spot: I.p.slice() };
  car.ambulance = J;
  car.siren = true;
  // (traffic.js: an emergency car there calls its onArrive; it would wait 900 s and go back: the crew's job instead)
  car.onArrive = () => arrive(city, J);
  (city.ambulances ??= []).push(J);
  return J;
}

/** There: the crew out beside it; whom they will carry (the hurt still lying there). */
function arrive(city, J) {
  if (J.state !== 'drive') return;
  const c = J.car, t = city.t;
  c.wait = Infinity;
  c.siren = false;
  const r = J.I.hurt;
  J.patient = r && !r.dead && (r.ctl === 'victim' || r.ctl === 'hurt') ? r : null;
  // (his the crew's now: not let up by the police's victims' list nor the hurt's)
  if (J.patient) J.patient.ctl = 'patient';
  const sx = Math.sin(c.yaw), sz = Math.cos(c.yaw);
  for (let k = 0; k < AMBULANCE.crew; k++) {
    const s = k % 2 ? -1 : 1;
    const a = addAgent(city, {
      role: 'paramedic', name: `${AMBULANCE.name} ${NAMES[(J.id * 3 + k) % NAMES.length]}`, unit: 'ambulance',
      p: [c.x + sz * AMBULANCE.side * s, city.S.y, c.z - sx * AMBULANCE.side * s], speed: AMBULANCE.walk,
      outfit: { id: 'civilian', cloth: AMBULANCE.cloth, mix: 1 }, cloth: AMBULANCE.cloth,
      extra: { ambulance: J },
    });
    J.crew.push(a);
  }
  J.state = 'toPatient';
  J.t = t;
  pushEvent(city, { type: 'ambulanceThere', pos: J.spot.slice(), danger: J.I.kind, hurt: J.patient?.name ?? null, name: `the ambulance at the ${J.I.kind === 'hurt' ? 'hurt' : J.I.kind}` });
}

/** Where the hurt lies (or the danger's spot: nobody to carry). */
const spotOf = (J) => J.patient?.cur?.place?.p ?? J.spot;
/** Near the focus: walked (crowd.js moveAgent, the clips); far: there at once. */
const nearOf = (J) => J.crew.some((a) => a.near) || !!J.patient?.near;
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
/** The ambulance's back door (where they load): backDoor m behind its middle. */
function backDoor(c) {
  return [c.x - Math.sin(c.yaw) * AMBULANCE.backDoor, c.z - Math.cos(c.yaw) * AMBULANCE.backDoor];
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
  if (!city.ambulances?.length || !(dtc > 0)) return;
  // (in chunks of at most a second of the clock, as the police's units)
  const n = Math.max(1, Math.ceil(dtc / 1));
  for (let k = 0; k < n; k++) for (const J of city.ambulances) stepJob(city, J, dtc / n);
  city.ambulances = city.ambulances.filter((J) => J.state !== 'done');
}

function stepJob(city, J, dt) {
  const t = city.t, c = J.car, A = AMBULANCE;
  if (J.state === 'done') return;
  // (taken off the road meanwhile: its job over)
  if (!city.cars.includes(c)) return finish(city, J);
  const near = nearOf(J);
  const P = J.patient;
  const pl = P?.cur?.place;
  switch (J.state) {
    case 'drive':
      if (t - J.t0 > A.giveUp) finish(city, J);
      return;
    case 'toPatient': {
      const p = spotOf(J);
      let all = true;
      J.crew.forEach((a, k) => {
        const s = k % 2 ? -1 : 1;
        if (!go(a, [p[0] + s * A.reach, p[2] + (k > 1 ? A.reach : 0)], A.run, 0.3, dt, near)) all = false;
      });
      if (all || t - J.t > A.stuck) {
        J.state = 'treat';
        J.t = t;
        J.treatFor = A.treat[0] + city.rand() * A.treat[1];
        for (const a of J.crew) {
          face(a, p[0], p[2]);
          act(a, 'firstAid', t, J.treatFor);
        }
      }
      return;
    }
    case 'treat': {
      if (t - J.t < J.treatFor) return;
      J.t = t;
      if (!P || P.ctl !== 'patient') {
        J.patient = null;
        J.state = 'back';
        return;
      }
      J.state = 'lift';
      act(J.crew[0], 'liftCasualty', t, A.lift);
      if (pl) pl.anim = 'lifted';
      return;
    }
    case 'lift':
      if (t - J.t < A.lift) return;
      J.state = 'carry';
      J.t = t;
      return;
    case 'carry': {
      const [lead, ...others] = J.crew;
      const there = go(lead, backDoor(c), A.walk, 0.5, dt, near);
      lead.anim = 'fireCarry';
      // (the hurt across his shoulders: his root rides on the carrier's, turned across, as ai/retreat.js's)
      if (pl) {
        pl.p[0] = lead.p[0];
        pl.p[2] = lead.p[2];
        pl.yaw = lead.yaw + Math.PI / 2;
        pl.anim = 'carried';
      }
      others.forEach((a, k) => go(a, [lead.p[0] + Math.cos(lead.yaw) * A.beside * (k % 2 ? -1 : 1), lead.p[2] - Math.sin(lead.yaw) * A.beside * (k % 2 ? -1 : 1)], A.walk, 0.3, dt, near));
      if (there || t - J.t > A.stuck) {
        J.state = 'load';
        J.t = t;
        face(lead, c.x, c.z);
        act(lead, 'putDownCasualty', t, A.putDown);
        if (pl) pl.anim = 'setDown';
      }
      return;
    }
    case 'load': {
      if (t - J.t < A.putDown) return;
      // (in the back: out of sight)
      if (pl) {
        pl.kind = 'in';
        pl.bi = -1;
        pl.anim = 'idle';
      }
      board(city, J);
      J.I.flowEvents ??= [];
      if (J.I.flow) J.I.flowEvents.push({ type: 'loaded' });
      J.I.taken = P;
      pushEvent(city, { type: 'ambulanceLoaded', pos: [c.x, city.S.y, c.z], hurt: P?.name ?? null, name: `${P?.name ?? 'the hurt'} into the ambulance` });
      return;
    }
    case 'back': {
      const sd = A.side;
      let all = true;
      J.crew.forEach((a, k) => {
        const s = k % 2 ? -1 : 1;
        if (!go(a, [c.x + Math.cos(c.yaw) * sd * s, c.z - Math.sin(c.yaw) * sd * s], A.walk, 0.5, dt, near)) all = false;
      });
      if (all || t - J.t > A.stuck) board(city, J);
      return;
    }
    case 'toHospital':
      for (const a of J.crew) {
        a.p[0] = c.x;
        a.p[2] = c.z;
        a.yaw = c.yaw;
      }
      if (pl) {
        pl.p[0] = c.x;
        pl.p[2] = c.z;
      }
      if (t - J.t > A.giveUp) atHospital(city, J);
  }
}

/** All aboard: off to the hospital (lights and siren with the hurt in the back). */
function board(city, J) {
  const c = J.car;
  for (const a of J.crew) {
    a.inCar = J;
    a.goal = null;
    a.act = null;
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
  for (const a of J.crew) removeAgent(city, a);
  J.crew = [];
  if (city.cars.includes(J.car)) removeCar(city, J.car);
  J.state = 'done';
}
