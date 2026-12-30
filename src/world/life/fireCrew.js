import { sendCar, removeCar, carPose } from '../transport/routes/traffic.js';
import { addAgent, removeAgent, moveAgent, face, act, agentPos } from './crowd.js';
import { makeLine, addNet, removeNet } from '../../sim/lines.js';
import { RESCUE, local, carFace, engineSpot, crewSpot, hoseOutlet, addTrail, trailLength, waterTimes, hoseKind } from '../../sim/rescueGear.js';
import ALARM_RULES from '../../files/rules/cityAlarm.json' with { type: 'json' };

/**
 * The fire crew puts the fire out (FEAT-467, WP-RESCUEGEAR; no three.js). A fire engine called to a fire (life.js
 * alarm: a fire, a blast; its call to 'fire' sends one from the fire station, traffic.js dispatch, which stops it
 * beside the hydrant nearest the fire within streetKit.json hydrants.reach: c.hydrant) no longer only waits there:
 * its crew (rescueGear.json fireCrew) get out at its sides and back (fireCrew.getOut, in the engine's frame by its real
 * heading: sim/rescueGear.js carFace, crewSpot; FEAT-471 WP-FIRECREW) and take the gear off it (out s); the hoseman couples the hose to the
 * hydrant's side outlet (or, with no hydrant in reach, to the engine's own pump: its tank) (couple s, the clip
 * coupleHose), the man at the hydrant opens it, and the hoseman walks the hose to the fire (the clip hoseAdvance), laid
 * on the ground behind him, his backup a little behind him, until standOff m short of it; the hose fills (charge s) and
 * the water plays on the fire from the nozzle (the clips hoseNozzle, hoseBackup): the world's fire (sim.douse every
 * water.every s at the fire: its burning voxels cooled, wetted and out; its torches (a riot's car or bin) out once it
 * is knocked down, water.knockDown s). From a hydrant the water plays water.hydrant s; from the tank tank / flow s, a
 * shorter time (under knockDown: the fire not out, 'tankEmpty'). Then they drain and roll up the hose (makeUp s), get
 * back in and the engine drives back to its station.
 *
 * Detail by distance (the user's rule): near the focus (one of the crew a person of the world, crowd.js CROWD.nearR)
 * the crew walk by crowd.js moveAgent with the clips and the hose, from the moment it is charged, is a line of the
 * world's line simulation (sim/lines.js makeLine, world.lines: on the ground, pinned at the outlet and in the
 * hoseman's hands; render/ropes.js draws it), the water's drops drawn (render/rescueGear.js hoseSprays, render/spray.js);
 * further off they are where they are going at once (the same stages and times), the hose its plain path on the ground
 * (J.path; render/rescueGear.js) and no drops. The fire is put out the same either way.
 *
 *   startFireCrew(city, I, car)    (life.js call, the engine dispatched to danger I)
 *   stepFireCrews(city, dtc)       (life.js advanceCity, each step)
 *   hoseSpray(city, J)             the water as render/spray.js draws it: { agent: 'hose', nozzle, target } (the
 *                                  world's frame) while it plays, else null
 *
 * Events: 'fireCrewThere', 'hoseCoupled' (hydrant: its id or null: the tank), 'waterOn', 'fireOut', 'tankEmpty'
 * (world.events and city.events). city.fireCrews: the jobs { id, I, car, crew, hydrant, outlet ([x, y, z]), path
 * ([[x, y, z]]: the hose as laid), net (its line, near), state: 'drive' | 'out' | 'couple' | 'lay' | 'charge' | 'spray'
 * | 'makeUp' | 'back' | 'home' | 'done', t }.
 */
const F = RESCUE.fireCrew, HOSE = RESCUE.hose, W = RESCUE.water, PL = RESCUE.hose.places;
const DANGER_FOR = ALARM_RULES.alarm.dangerFor;
const NAMES = ['Peeters', 'Maes', 'Jacobs', 'Willems', 'Claes', 'Goossens', 'Wouters', 'Dubois', 'Lambert', 'Vermeulen'];
const hyp = Math.hypot;

function pushEvent(city, ev) {
  const w = city.sim?.world;
  const e = { time: w?.time ?? 0, clock: city.t, ...ev };
  w?.events?.push(e);
  city.events.push(e);
  return e;
}

/** The engine `car` sent to fire I: its job (the crew out, the hose laid, the fire put out). */
export function startFireCrew(city, I, car) {
  if (!car) return null;
  const J = { id: (city.fireN = (city.fireN ?? 0) + 1), I, car, crew: [], hydrant: null, outlet: null, path: [], net: null, state: 'drive', t0: city.t, t: city.t, played: 0, douseT: 0 };
  car.fireCrew = J;
  car.siren = true;
  // (traffic.js: an emergency car there calls its onArrive; it would wait 900 s and go back: the crew's job instead)
  car.onArrive = () => arrive(city, J);
  (city.fireCrews ??= []).push(J);
  return J;
}

/** There: the crew out beside it; the hydrant it stopped by (or none: the tank). */
function arrive(city, J) {
  if (J.state !== 'drive') return;
  const c = J.car, t = city.t;
  c.wait = Infinity;
  c.siren = false;
  // (its pose where it stands now: traffic.js arrived pulls it to the kerb, aside, after its last pose; FEAT-471
  // WP-FIRECREW: the crew and the outlet were worked out from where it was in its lane, ~2 m out)
  if (!c.phys) carPose(city, c);
  J.hydrant = c.hydrant != null ? (city.S.hydrants ?? []).find((H) => H.id === c.hydrant) ?? null : null;
  J.outlet = hoseOutlet(J.hydrant, c, city.S.y);
  for (let k = 0; k < F.crew; k++) {
    const q = crewSpot(c, k);
    const a = addAgent(city, {
      role: 'firefighter', name: `${F.name} ${NAMES[(J.id * 3 + k) % NAMES.length]}`, unit: 'fire',
      p: [q[0], city.S.y, q[1]], speed: F.walk,
      outfit: { id: 'civilian', cloth: F.cloth, mix: 1 }, cloth: F.cloth,
      extra: { fireCrew: J },
    });
    J.crew.push(a);
  }
  // (the nozzle's place: standOff m short of the fire, on the way from the outlet)
  const f = J.I.p;
  const dx = f[0] - J.outlet[0], dz = f[2] - J.outlet[2];
  const d = hyp(dx, dz) || 1;
  const k = Math.max(0, d - HOSE.standOff) / d;
  J.nozzleAt = [J.outlet[0] + dx * k, J.outlet[2] + dz * k];
  J.water = waterTimes(!!J.hydrant);
  J.state = 'out';
  J.t = t;
  pushEvent(city, { type: 'fireCrewThere', pos: [c.x, city.S.y, c.z], hydrant: J.hydrant?.id ?? null, name: `the fire engine at the ${J.I.kind}${J.hydrant ? ' by a hydrant' : ''}` });
}

/** Near the focus: walked (crowd.js moveAgent, the clips), the hose simulated; far: there at once, the hose its path. */
const nearOf = (J) => J.crew.some((a) => a.near);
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

/** Where the hose meets the nozzle in the hoseman's hands ([x, y, z], the city's frame). */
function holdAt(city, a) {
  const q = local([a.p[0], a.p[2]], a.yaw, HOSE.hold);
  return [q[0], city.S.y + q[1], q[2]];
}
/** The nozzle's tip ([x, y, z], the city's frame). */
function nozzleAt(city, a) {
  const q = local([a.p[0], a.p[2]], a.yaw, HOSE.nozzle);
  return [q[0], city.S.y + q[1], q[2]];
}
/** The hose as laid ([[x, y, z]], the city's frame): the outlet, the way walked on the ground, the hoseman's hands. */
function hosePath(city, J) {
  const y = city.S.y + HOSE.groundY;
  const pts = [J.outlet.slice(), ...J.trail.map((q) => [q[0], y, q[1]])];
  const a = J.crew[0];
  if (a) pts.push(holdAt(city, a));
  return pts;
}

/** The hose a line of the world's line simulation (near): along its path, pinned at the outlet and in his hands. */
function makeNet(city, J) {
  const w = city.sim?.world;
  if (!w || J.net || city.view) return;
  const pts = hosePath(city, J).map((p) => agentPos(city, p));
  if (pts.length < 2) return;
  const a = J.crew[0];
  J.net = makeLine({
    kind: hoseKind(), points: pts, name: 'fire hose', owner: `fireCrew ${J.id}`, touch: true,
    pins: [{ s: 0, at: pts[0].slice() }, { s: 'end', at: () => agentPos(city, holdAt(city, a)) }],
  });
  addNet(w, J.net);
}
function dropNet(city, J) {
  if (!J.net) return;
  const w = city.sim?.world;
  if (w) removeNet(w, J.net);
  J.net = null;
}

/** The water on the world's fire: a douse at the fire every water.every s (where the world has its fire). */
function douse(city, J, dt) {
  J.played += dt;
  J.douseT += dt;
  const sim = city.sim;
  if (J.douseT < W.every) return;
  const litres = W.flow * J.douseT;
  J.douseT = 0;
  if (!sim?.douse || !sim.world?.airT || city.view) return;
  try {
    sim.douse(agentPos(city, J.I.p), W.radius, litres);
  } catch {
    /* (out of the world) */
  }
}

/** The fire knocked down: its torches (a riot's burning car or bin) out, the danger over. */
function fireOut(city, J) {
  const w = city.sim?.world;
  const q = agentPos(city, J.I.p);
  if (w?.heaters && !city.view) {
    for (const ht of w.heaters) {
      if (!ht.temporary || !ht.pos) continue;
      if (hyp(ht.pos[0] - q[0], ht.pos[2] - q[2]) < W.radius + (ht.radius ?? 0)) ht.until = Math.min(ht.until ?? Infinity, w.time ?? 0);
    }
  }
  J.I.out = city.t;
  // (the danger over: its residents back to their plans, its graph quiet)
  J.I.t = Math.min(J.I.t, city.t - DANGER_FOR);
  J.out = true;
  pushEvent(city, { type: 'fireOut', pos: J.I.p.slice(), name: `the fire at ${J.I.p[0].toFixed(0)}, ${J.I.p[2].toFixed(0)} put out`, hydrant: J.hydrant?.id ?? null });
}

export function stepFireCrews(city, dtc) {
  if (!city.fireCrews?.length || !(dtc > 0)) return;
  // (in chunks of at most a second of the clock, as the ambulances)
  const n = Math.max(1, Math.ceil(dtc / 1));
  for (let k = 0; k < n; k++) for (const J of city.fireCrews) stepJob(city, J, dtc / n);
  city.fireCrews = city.fireCrews.filter((J) => J.state !== 'done');
}

function stepJob(city, J, dt) {
  const t = city.t, c = J.car;
  if (J.state === 'done') return;
  if (!city.cars.includes(c)) return finish(city, J);
  const near = nearOf(J);
  const [hose, backup, plug, ...rest] = J.crew;
  // (the hose simulated near, its plain path far: from the moment it is charged)
  if (J.net && !near) dropNet(city, J);
  else if (!J.net && near && (J.state === 'charge' || J.state === 'spray')) makeNet(city, J);
  if (J.trail) J.path = hosePath(city, J);
  switch (J.state) {
    case 'drive':
      if (t - J.t0 > F.giveUp) finish(city, J);
      return;
    case 'out': {
      // (the gear off the engine: by its side)
      if (t - J.t < F.out) return;
      J.state = 'couple';
      J.t = t;
      J.coupleT = null;
      return;
    }
    case 'couple': {
      // the hoseman to the outlet, the man at the hydrant (or the pump) by it, the backup beside the hoseman
      const o = [J.outlet[0], J.outlet[2]];
      const Hy = J.hydrant;
      const xz = (q) => [q[0], q[2]];
      const at = xz(Hy ? local([Hy.x, Hy.z], Hy.yaw ?? 0, PL.couple) : engineSpot(c, PL.pump));
      if (J.coupleT == null) {
        const by = xz(Hy ? local([Hy.x, Hy.z], Hy.yaw ?? 0, PL.plug) : engineSpot(c, PL.pumpMan));
        const there = go(hose, at, F.run, 0.3, dt, near);
        if (plug) go(plug, by, F.run, 0.3, dt, near);
        if (backup) go(backup, xz(local(at, hose.yaw, [PL.backupSide, 0, -HOSE.back])), F.walk, 0.5, dt, near);
        for (const a of rest) go(a, xz(engineSpot(c, PL.standBy)), F.walk, 0.5, dt, near);
        if (there || t - J.t > F.stuck) {
          J.coupleT = t;
          face(hose, o[0], o[1]);
          act(hose, 'coupleHose', t, HOSE.couple);
          if (plug) {
            face(plug, Hy ? Hy.x : c.x, Hy ? Hy.z : c.z);
            act(plug, 'coupleHose', t, HOSE.couple);
          }
        }
        return;
      }
      if (t - J.coupleT < HOSE.couple) return;
      J.trail = [];
      pushEvent(city, { type: 'hoseCoupled', pos: J.outlet.slice(), hydrant: J.hydrant?.id ?? null, name: J.hydrant ? 'the hose coupled to the hydrant' : 'the hose on the engine\'s tank' });
      J.state = 'lay';
      J.t = t;
      return;
    }
    case 'lay': {
      // the hoseman walks it to the fire, laid behind him; his backup after him
      const there = go(hose, J.nozzleAt, F.walk, 0.4, dt, near);
      if (!hose.act) hose.anim = there ? 'hoseNozzle' : 'hoseAdvance';
      // (the hose on the ground behind his heels)
      const b = local([hose.p[0], hose.p[2]], hose.yaw, [0, 0, -PL.heel]);
      // (far: one point, the hose laid straight from the outlet to him)
      addTrail(J.trail, [b[0], b[2]], near ? PL.trail : Infinity);
      if (backup) {
        const q = local([hose.p[0], hose.p[2]], hose.yaw, [PL.backupSide, 0, -HOSE.back]);
        go(backup, [q[0], q[2]], F.walk, 0.3, dt, near);
        if (!backup.act) backup.anim = 'hoseAdvance';
      }
      if (there || t - J.t > F.stuck) {
        face(hose, J.I.p[0], J.I.p[2]);
        if (backup) face(backup, J.I.p[0], J.I.p[2]);
        J.layLen = trailLength([[J.outlet[0], J.outlet[2]], ...J.trail]);
        J.state = 'charge';
        J.t = t;
        J.path = hosePath(city, J);
        if (near) makeNet(city, J);
      }
      return;
    }
    case 'charge': {
      hose.anim = 'hoseNozzle';
      if (backup) backup.anim = 'hoseBackup';
      if (t - J.t < HOSE.charge) return;
      J.state = 'spray';
      J.t = t;
      J.played = 0;
      J.douseT = 0;
      pushEvent(city, { type: 'waterOn', pos: J.I.p.slice(), hydrant: J.hydrant?.id ?? null, name: `water on the fire (${J.hydrant ? 'the hydrant' : 'the engine\'s tank'})` });
      return;
    }
    case 'spray': {
      hose.anim = 'hoseNozzle';
      if (backup) backup.anim = 'hoseBackup';
      douse(city, J, dt);
      if (!J.out && J.water.out && J.played >= J.water.knockDown) fireOut(city, J);
      if (J.played < J.water.play) return;
      if (!J.out) pushEvent(city, { type: 'tankEmpty', pos: J.I.p.slice(), name: 'the engine\'s tank empty: the fire still burns' });
      J.state = 'makeUp';
      J.t = t;
      for (const a of J.crew) a.anim = 'idle';
      return;
    }
    case 'makeUp': {
      if (t - J.t < HOSE.makeUp) return;
      dropNet(city, J);
      J.trail = null;
      J.path = [];
      J.state = 'back';
      J.t = t;
      return;
    }
    case 'back': {
      let all = true;
      // (each back to where he got out: the engine's sides and back)
      J.crew.forEach((a, k) => {
        if (!go(a, crewSpot(c, k), F.walk, 0.5, dt, near)) all = false;
      });
      if (all || t - J.t > F.stuck) board(city, J);
      return;
    }
    case 'home':
      for (const a of J.crew) {
        a.p[0] = c.x;
        a.p[2] = c.z;
        a.yaw = carFace(c);
      }
      if (t - J.t > F.giveUp) finish(city, J);
  }
}

/** All aboard: back to the station (no siren). */
function board(city, J) {
  const c = J.car;
  for (const a of J.crew) {
    a.inCar = J;
    a.goal = null;
    a.act = null;
  }
  J.state = 'home';
  J.t = city.t;
  c.siren = false;
  if (c.home) sendCar(city, c, c.home, { onArrive: () => finish(city, J) });
  else finish(city, J);
}

function finish(city, J) {
  dropNet(city, J);
  for (const a of J.crew) removeAgent(city, a);
  J.crew = [];
  J.path = [];
  if (city.cars.includes(J.car)) removeCar(city, J.car);
  J.state = 'done';
}

/** The water as render/spray.js draws it (the world's frame) while it plays: from the nozzle to the fire, within its reach. */
export function hoseSpray(city, J) {
  if (J.state !== 'spray' || !J.crew[0]) return null;
  const a = J.crew[0];
  const n = nozzleAt(city, a);
  const f = J.I.p;
  const dx = f[0] - n[0], dz = f[2] - n[2];
  const d = hyp(dx, dz) || 1;
  const k = Math.min(1, W.reach / d);
  const fy = f[1] ?? city.S.y;
  const tgt = [n[0] + dx * k, n[1] + (fy - n[1]) * k, n[2] + dz * k];
  return { agent: 'hose', nozzle: agentPos(city, n), target: agentPos(city, tgt), tank: { remaining: 1 } };
}
