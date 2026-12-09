/**
 * The office movie's script (played by src/office/officeMovie.js OfficeDirector; its world:
 * src/office/officeScene.js). Each beat, as the intro's (src/intro/introScript.js):
 *
 *   id, title, place, dur (s), fadeIn / fadeOut, weather, holdPlace (the place's heat and air held:
 *   cheap; off where the air must move: the gas), look (the picture's, models/camera.js),
 *   enter(I)    its setup (it stands on its own: a beat can be jumped to; setup() below puts the cast
 *               at their marks first, the guards killed before it dead where they fell),
 *   cues        [{ at (s, or a function of the director), do(I) }]: orders, lines, captions,
 *   step(I, dt) each step, until(I) an early end, shots [{ at, cam, … }] (OfficeDirector.frame): a
 *               shot cut on an event of the film's has on (the kind it marks) and off (s after it):
 *               it waits for it, however long the world takes (a rope, a charge); key: its name for
 *               a jump (fire.intro.jump('roof', 'breaker'): the beat played on till that shot is on).
 *
 * The cast: b1…b4 the van's team (squad Bravo: b1 its leader, b2 the gunner with the charge, b3, b4),
 * a1…a4 the helicopter's (Hawk), the guards by their posts (OFFICE.posts: monitors, hallUp, roomN,
 * roomS, labHall, lab, labOffice, gunner, hood). Points are the office place's frame (y the floor's).
 */
import { MOTORWAY_PLACE, OFFICE_PLACE, RAIN_WEATHER, MOTORWAY, OFFICE, GUARDS, GUARD_ARMS } from './officeScene.js';
import { OFFICE_BLOCK } from '../models/officeBlock.js';
import { driveTo } from '../ai/carDriver.js';
import { setWipers, washer, glassInRain } from '../sim/carWinter.js';
import { startEngine, carToWorld } from '../sim/carPhysics.js';
import { boardCar, leaveCar, placeAboard } from '../sim/cars.js';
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
import { hydrateFilm } from '../cinema/filmScript.js';
import OFFICE_FILE from '../../public/examples/officeMovie/officeMovie.scene.json' with { type: 'json' };

const G = OFFICE.floors[0], U = OFFICE.floors[1], ROOF = OFFICE.roof;
const P = OFFICE.posts;
/** A post's point (its floor's height). */
const post = (k) => [P[k][0], OFFICE.floors[P[k][1]], P[k][2]];
const BRAVO = ['b1', 'b2', 'b3', 'b4'];
const HAWK = ['a1', 'a2', 'a3', 'a4'];
/** The beat each guard dies in (the ones not here live through it: knocked down, gassed). */
const DIES = { hallUp: 'upstairs', roomN: 'upstairs', roomS: 'upstairs', gunner: 'carPark', monitors: 'lab', labHall: 'lab', lab: 'lab' };
/** The van's stop and its yaw, the team's spot beside it (south of it, out of the building's sight). */
const VAN = { stop: [OFFICE.vanStop[0], G - 0.25, OFFICE.vanStop[1]], beside: (k) => [25.6 + k * 1.3, OFFICE.ground, 38.6] };
/** The roof: where the helicopter puts them, the windows they go in by (west wall, upper floor), the edges they cover. */
const ROOFP = { lz: [25, ROOF, 18], west: 16.0, north: [24, ROOF, 10.9], south: [31, ROOF, 23.1], winN: 13, winS: 21 };
/** The lab's door (outside), its charge's point, the stack each side of it. */
const LABDOOR = { out: [40.6, G - 0.25, 17], face: [40.02, G + 1.1, 17], n: [1, 0, 0], stackN: [40.8, OFFICE.ground, 14.6], stackS: [40.8, OFFICE.ground, 19.6], cabinet: [41.0, OFFICE.ground, 20.2] };
/** The lab's vents (place frame, under the ceiling). */
const VENTS = OFFICE_BLOCK.vents.map(([x, z]) => OFFICE.at(x, OFFICE_BLOCK.ceilings[0] - 0.45, z));
/** The gas let in at the vents: kg/s each, how long. */
export const GAS = { rate: 3e-3, dur: 26, tint: [0.62, 0.66, 0.48] };

// ------------------------------------------------------------------ the cast at their marks

/** The office place's people taken into the film: Bravo's men, the guards (by their posts), Hawk's men if they are down. */
function castOffice(I) {
  const w = I.w;
  const sq = I.squad('Bravo');
  const ms = sq?.members?.() ?? w.enemies.filter((e) => e.unit === 'Bravo');
  const order = ['CMD', 'MG', 'R1', 'R2'];
  ms.slice().sort((a, b) => order.indexOf(a.squad) - order.indexOf(b.squad)).forEach((m, k) => {
    if (k < 4) I.adopt(BRAVO[k], m);
  });
  // (b4 the man whose mask is not to hand when the gas comes)
  const guards = w.enemies.filter((e) => e.unit !== 'Bravo' && e.unit !== 'Hawk' && !e.heliCrew && !e.civilian && e.side !== 'blue' && !/crew/.test(e.unit ?? ''));
  GUARDS.forEach((k, i) => {
    const e = guards[i];
    if (!e) return;
    if (!I.person(k)) {
      I.adopt(k, e);
      const arm = GUARD_ARMS[k];
      if (arm === 'pistol') e.loadout = 'pistol';
      if (arm === 'unarmed') (e.loadout = 'unarmed'), (e.weapon = 'fists');
    }
  });
}
/** Every guard at his post as the beat finds him: those who die in a beat before it dead there, the others whole. */
function guardsAt(I, B) {
  const k = I.beats.indexOf(B);
  for (const id of GUARDS) {
    const c = I.person(id);
    if (!c) continue;
    const e = c.e;
    const diesIn = DIES[id] ? I.beats.findIndex((x) => x.id === DIES[id]) : Infinity;
    if (diesIn < k) {
      if (!e.dead) {
        I.put(id, post(id), { anim: 'die' });
        I.kill(id, 'before');
      }
      continue;
    }
    if (I.jumped || e.dead || e.thrown) {
      Object.assign(e, { dead: false, health: 100, thrown: null, knockedUntil: null, stunnedUntil: 0, gassed: false, gasDose: 0, animUntil: 0, meleeAt: null });
    }
    if (I.jumped || !c.placed) {
      I.put(id, post(id), { anim: id === 'monitors' ? 'deskSit' : 'idle', face: id === 'gunner' ? [36, U + 1.4, 30] : id === 'hood' ? [37.2, G + 1.2, 10] : id === 'monitors' ? [27, G + 1.4, 18] : [28, G + 1.4, 17] });
      c.placed = true;
    }
  }
}

/** The helicopter of the film: called in from the west to the roof (insert), or (later beats) circling over it. */
function callHeli(I, mission = 'insert') {
  const sim = I.sim();
  const w = sim.world;
  let s = (w.helis ??= []).find((h) => h.film);
  if (s && (I.jumped || mission !== 'insert')) {
    // (a jump: the one there is taken away, its men too, and made again as the beat wants it)
    w.enemies = w.enemies.filter((e) => e.heliCrew !== s.ai?.id || I.person(HAWK.find((id) => I.man(id) === e)));
    w.ropes = (w.ropes ?? []).filter((r) => r.owner !== s.ai?.id);
    w.helis.splice(w.helis.indexOf(s), 1);
    s = null;
    // (and Hawk's men of a helicopter before it, left standing by a jump that went on past this beat: a
    // jump back to the insert has only the new one's men, on its ropes)
    if (mission === 'insert') w.enemies = w.enemies.filter((e) => e.unit !== 'Hawk' || e.aboard != null);
  }
  if (s) return s;
  const from = mission === 'insert' ? [-300, 0, -60] : [ROOFP.lz[0] - 50, 0, ROOFP.lz[2]];
  s = {
    film: true, p: from, lz: ROOFP.lz.slice(), side: 'friendly', yaw: Math.atan2(ROOFP.lz[0] - from[0], ROOFP.lz[2] - from[2]),
    mission, soldiers: mission === 'insert' ? 6 : 2, doorGuns: 'both', airborne: true, altitude: 32, cruise: 38, hoverAlt: 11, ropeLength: 14,
    orbitRadius: 55, callsign: 'Hawk', color: '#3b4136', seed: 4, troopSkill: 'elite', pilotSkill: 'elite',
  };
  w.helis.push(s);
  sim.heliAI ??= new HeliAI(sim);
  s.ai = new Helicopter(s, sim.heliAI.host());
  return s;
}
/** Hawk's men: from the helicopter's troops once they are down on the roof; made at their marks if a beat is jumped to. */
function hawkMen(I) {
  const w = I.w;
  return w.enemies.filter((e) => e.unit === 'Hawk' && e.role === 'troop');
}
function adoptLanded(I) {
  for (const e of hawkMen(I)) {
    if (e.filmId || e.rope || e.aboard != null || e.dead) continue;
    if (e.p[1] < ROOF - 0.5) continue;
    const id = HAWK.find((k) => !I.person(k));
    if (!id) return;
    I.adopt(id, e);
    I.put(id, e.p, { anim: 'crouchAim' });
    I.mark('onRoof', { again: true, who: id });
  }
}
/** A jump into a beat after the insert: Hawk's men made (a helicopter's troops, out of it) and put where the beat wants them. */
function hawkAt(I, spots) {
  if (HAWK.every((id) => I.person(id))) {
    if (I.jumped) HAWK.forEach((id, k) => spots[k] && I.put(id, spots[k], { anim: 'crouchAim' }));
    return;
  }
  const s = callHeli(I, 'overwatch');
  // (four men made as its troops are, then out of it: the film's)
  const H = s.ai;
  const tmp = new Helicopter({ ...s, film: false, soldiers: 6, mission: 'overwatch', p: s.p.slice() }, { ...H.host, addCrew: (e) => I.w.enemies.push(e) });
  const troops = tmp.crew.filter((e) => e.role === 'troop');
  for (const e of tmp.crew) if (e.role !== 'troop') I.w.enemies.splice(I.w.enemies.indexOf(e), 1);
  troops.forEach((e, k) => {
    unboard(e);
    e.heliCrew = H.id;
    I.adopt(HAWK[k], e);
    I.put(HAWK[k], spots[k] ?? [20, U, 17], { anim: 'crouchAim' });
  });
}
function unboard(e) {
  e.aboard = null;
  e.guardCtl = false;
  e.seat = null;
  e.frame = null;
  e.seatYaw = null;
  e.eye = null;
}

/** The van: its team aboard it (b4 drives), at its start, or (beats after the arrival) parked at its stop, empty. */
function vanAt(I, where) {
  const c = I.car('van');
  if (!c) return null;
  for (const s of c.seats) if (s.who) leaveCar(c, s.who);
  const [x, , z] = where === 'stop' ? VAN.stop : [OFFICE.vanStart[0], 0, OFFICE.vanStart[1]];
  Object.assign(c, { x, z, yaw: where === 'stop' ? OFFICE.vanStopYaw : 0, vx: 0, vz: 0, u: 0, v: 0, r: 0, drive: null });
  c.input = { throttle: 0, brake: 1, steer: 0, handbrake: true };
  return c;
}

// ------------------------------------------------------------------ the world's effects the film orders

/** Every pane of a window broken, struck from outside (side 1) or in (side -1). */
function shatter(sim, wi, speed = 4, side = 1) {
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
/** A window-entry rope for man id over window `pick` (ai/windowEntry.js's, made by the film): his to go down. */
function windowRope(I, id, pick) {
  const { E, n, g } = pick.ed;
  const rope = { id: `rope-film-${id}`, kind: 'rappel', top: E.slice(), bottom: [E[0] + n[0] * 0.08, g, E[2] + n[1] * 0.08], out: n.slice(), owner: I.man(id), rigged: true, lowered: true, anchor: { p: [E[0] - n[0] * 0.15, E[1], E[2] - n[1] * 0.15], kind: 'edge' }, quick: true, window: pick };
  const w = I.w;
  w.ropes = (w.ropes ?? []).filter((r) => r.id !== rope.id);
  w.ropes.push(rope);
  w.events.push({ type: 'ropeDown', pos: E.slice(), time: w.time, name: 'a rope over the edge' });
  return rope;
}
/** The two windows of the west facade upstairs (the rappel's), as ai/windowEntry.js picks them. */
function westPicks(I) {
  const sim = I.sim();
  initWindows(sim.world);
  const out = {};
  for (const [key, z] of [['N', ROOFP.winN], ['S', ROOFP.winS]]) {
    const wins = entryWindows(sim, [ROOFP.west, ROOF, z], [-1, 0], ROOF, [19.5, U, z]);
    out[key] = wins[0] ?? null;
  }
  return out;
}
/** Things on the floor round p: the furniture pieces within r (bodies). */
function piecesNear(w, p, r, f = () => true) {
  return (w.furniture ?? []).filter((Pc) => Pc.state === 'ok' && Pc.body && Math.hypot(Pc.body.pos[0] - p[0], Pc.body.pos[2] - p[2]) < r && Math.abs(Pc.body.pos[1] - p[1]) < 2 && f(Pc));
}
/** A burst through the lab: what glass it passes breaks, screens crack (the rounds' own path: sim/wounds.js). */
function smashAlong(I, from, to, r = 0.35) {
  const w = I.w;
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
/** The gas let in at the lab's vents this step (and a little yellow-green smoke with it: what shows of it). */
function ventGas(I, dt) {
  const sim = I.sim();
  const w = sim.world;
  const gas = ensureGas(w);
  const m = GAS.rate * dt;
  for (const v of VENTS) {
    const a = sim.airCellAt(v[0], v[1], v[2]);
    if (a < 0) continue;
    gas[a] += m;
    const sm = m * 0.3;
    w.smoke[a] += sm;
    w.smokeR[a] += sm * GAS.tint[0];
    w.smokeG[a] += sm * GAS.tint[1];
    w.smokeB[a] += sm * GAS.tint[2];
  }
}

// ------------------------------------------------------------------ the shots' helpers

/** A security camera's picture: from where it is, its grade (grey, grain, the lens's barrel), dead without power. */
function cctvShot(I, name) {
  const c = (I.w.cctvs ?? []).find((q) => q.name === name);
  return c;
}
const CCTV_LENS = { grade: 'Black & white', grain: 0.55, distortion: 0.32, vignette: 0.55, letterbox: '16:9', chromatic: 0.2, bloom: 0.2, dof: false, fstop: 8, exposure: 0.4 };
function cctvCam(name, look, extra = {}) {
  return {
    cam: 'static', name: `cctv:${name}`, lens: CCTV_LENS,
    pos: (I) => {
      const c = cctvShot(I, name);
      return c ? [c.p[0] + c.face[0] * 0.25, c.p[1] - 0.12, c.p[2] + c.face[2] * 0.25] : null;
    },
    look,
    feed: (I) => {
      const c = cctvShot(I, name);
      if (!c) return false;
      if (!I.w.surveilReady) initSurveil(I.sim());
      return cameraState(c).up;
    },
    ...extra,
  };
}

// ------------------------------------------------------------------ the script: the scene file's

/**
 * The film's script is data (PLAN3 DO): public/examples/officeMovie/officeMovie.scene.json's `film` (its beats, their cues and
 * shots, the lines, the captions; edited in the editor's 🎬 film pane and its Movie timeline, played
 * through cinema/filmScript.js hydrateFilm). That file is its source: scripts/scenes.mjs export keeps
 * its film. What stays here is the film's code: the hooks its beats, cues and shots name by key
 * ({ hook: 'roof.step' }, { act: 'hook', name: 'roof.cue3' }).
 */
export const OFFICE_HOOKS = {
  'motorway.enter': function (I) {
    const c = I.car('van');
    if (!c) return;
    // (a jump back: at its start again)
    Object.assign(c, { x: MOTORWAY.start[0], z: MOTORWAY.start[1], yaw: 0, u: 0, vx: 0, vz: 0 });
    startEngine(c);
    // already at speed when the film finds it
    c.u = 21;
    c.vx = 21;
    driveTo(c, [MOTORWAY.end[0], 0, MOTORWAY.end[1]], { speed: 23, direct: true, radius: 6 });
    setWipers(c, true);
    // (it has rained for hours: the road's surface wet through, sim/groundContact.js)
    marksOf(I.w).rainWet = 1;
    // (the men in the cars: the film's, held in their seats; the van's two speak)
    I.w.enemies.forEach((e, k) => I.adopt(c.seats[0].who === e ? 'driver' : c.seats.some((s) => s.who === e) ? 'mate' : `civ${k}`, e));
    for (const o of I.w.cars.filter((q) => q.params?.film === 'oncoming')) {
      startEngine(o);
      o.u = 18;
      o.vx = -18;
      driveTo(o, [5, 0, o.z], { speed: 20, direct: true });
    }
  },
  'motorway.cue2': (I) => I.mark('wipers', { on: !!I.car('van')?.winter?.wipers }),
  'motorway.cue3': (I) => washer(I.car('van'), 1.2),
  'motorway.step': function (I, dt) {
    const c = I.car('van');
    if (!c) return;
    // (the rain on its glass and the wipers: the place's heat held, the film steps them, sim/carWinter.js)
    glassInRain(c, dt, I.sim().weather.rain ?? 0);
    if (Math.abs(c.u) > 15) I.mark('vanAtSpeed', { speed: +Math.abs(c.u).toFixed(1) });
    const sp = I.w.groundMarks?.spray?.length ?? 0;
    if (sp > 20) I.mark('spray', { n: sp });
  },
  'motorway.shot0.from': (I) => [I.car('van').x + 70, 9, 30],
  'motorway.shot0.to': (I) => [I.car('van').x + 40, 5, 27],
  'arrival.enter': function (I) {
    const sim = I.sim();
    initSurveil(sim);
    marksOf(I.w).rainWet = 1;
    const c = vanAt(I, 'start');
    startEngine(c);
    setWipers(c, true);
    // the team aboard: b4 drives, b1 beside him, b2 and b3 in the back
    [3, 0, 1, 2].forEach((k, i) => boardCar(c, I.man(BRAVO[k]), i));
    placeAboard(c);
    driveTo(c, VAN.stop, { speed: 3.5, radius: 1.2 });
    I.arrival = { stopped: null, out: 0 };
  },
  'arrival.cue2.at': (I) => I.car('van')?.drive?.done || I.bt > 20,
  'arrival.cue2': (I) => {
    const c = I.car('van');
    c.input = { throttle: 0, brake: 1, steer: 0, handbrake: true };
    I.mark('vanArrived', { at: [c.x, c.z].map((v) => +v.toFixed(1)) });
    const order = [0, 1, 2, 3];
    order.forEach((k, i) =>
      I.later(0.6 + i * 0.9, () => {
        const id = BRAVO[k];
        const m = I.man(id);
        leaveCar(c, m);
        m.aboard = null;
        m.inCar = null;
        I.put(id, carToWorld(c, [0.4 - i * 0.6, -0.2, 1.55]).map((v, j) => (j === 1 ? OFFICE.ground : v)), { anim: 'carExit' });
        m.animT = I.w.time;
        m.animUntil = I.w.time + 1.0;
        I.walk(id, [VAN.beside(i)], { speed: 1.6, anim: 'crouchAim', face: [28, 2, 17], delay: 0.9 });
        if (i === 3) I.mark('dismounted');
      }),
    );
  },
  'arrival.step': function (I, dt) {
    const van = I.car('van');
    if (van) glassInRain(van, dt, I.sim().weather.rain ?? 0);
    // the cameras watching: the car park's sees the van (sim/surveil.js)
    const cam = cctvShot(I, 'Car park');
    const c = I.car('van');
    if (cam && c && inCameraView(cam, [c.x, c.y + 1, c.z])) I.mark('watched', { camera: cam.name });
  },
  'arrival.shot0.look': (I) => { const c = I.car('van'); return c ? [c.x, 1.2, c.z] : [28, 1, 36]; },
  'arrival.shot3.look': (I) => { const c = I.car('van'); return c ? [c.x, 1.3, c.z + 1.2] : [27, 1.3, 37]; },
  'heliCall.enter': function (I) {
    if (I.jumped) {
      vanAt(I, 'stop');
      BRAVO.forEach((id, k) => I.put(id, VAN.beside(k), { anim: 'crouchAim', face: [28, 2, 17] }));
    }
    I.put('b1', [27.4, OFFICE.ground, 38.7], { anim: 'idle', face: [20, 30, -40] });
  },
  'heliCall.cue0': (I) => {
    const m = I.man('b1');
    m.anim = 'radio';
    m.animT = I.w.time;
    m.animUntil = I.w.time + 3.5;
    I.line({ who: 'b1', name: 'Bravo one', text: 'Hawk, Bravo. We’re in position. You’re cleared in: the roof, two ropes, over.' });
    I.mark('radioed');
    callHeli(I, 'insert');
  },
  'heliCall.step': function (I) {
    const h = I.heli();
    if (!h) return;
    const d = Math.hypot(h.p[0] - ROOFP.lz[0], h.p[2] - ROOFP.lz[2]);
    if (d < 150) I.mark('heliSeen', { d: +d.toFixed(0) });
    if (d < 6 && h.mode !== 'transit') I.mark('heliOverRoof', { mode: h.mode });
  },
  'heliCall.shot1.lookTo': (I) => I.point('heli') ?? [0, 30, -40],
  'roof.enter': function (I) {
    I.roof = { picks: westPicks(I), phase: 'fastrope', t: 0 };
    if (I.jumped) {
      for (const id of HAWK) I.release(id);
      callHeli(I, 'insert');
      // (straight over the roof, hovering)
      const h = I.heli();
      h.p = [ROOFP.lz[0] - 4, ROOF + 11, ROOFP.lz[2]];
      h.v = [0, 0, 0];
    }
  },
  'roof.step': function (I, dt) {
    const R = I.roof;
    R.t += dt;
    const sim = I.sim();
    adoptLanded(I);
    if (hawkMen(I).some((e) => (e.rope?.rope ?? e.rope)?.kind === 'fastrope')) I.mark('fastRope');
    const n = HAWK.filter((id) => I.person(id)).length;
    if (R.phase === 'fastrope' && n >= 4) {
      R.phase = 'edges';
      R.t = 0;
      I.mark('toEdges');
      const { N, S } = R.picks;
      // two to the west edge over their windows, two to the north and south edges to cover
      const back = (pk) => [pk.ed.E[0] + 0.85, ROOF, pk.ed.E[2]];
      I.walk('a1', [back(N)], { speed: 2.4, anim: 'anchorRope', face: [10, ROOF, N.ed.E[2]] });
      I.walk('a2', [back(S)], { speed: 2.4, anim: 'anchorRope', face: [10, ROOF, S.ed.E[2]] });
      I.walk('a3', [ROOFP.north], { speed: 2.4, anim: 'kneelAim', face: [ROOFP.north[0], ROOF, 0] });
      I.walk('a4', [ROOFP.south], { speed: 2.4, anim: 'kneelAim', face: [ROOFP.south[0], ROOF, 40] });
      I.line({ who: 'a1', name: 'Hawk one', text: 'On the roof. Ropes over the west side, two windows. Three, four, the edges.' });
    }
    if (R.phase === 'edges' && ['a1', 'a2', 'a3', 'a4'].every((id) => I.arrived(id)) && R.t > 2) {
      I.mark('atEdges');
      R.phase = 'ropes';
      R.t = 0;
      for (const id of ['a1', 'a2']) {
        const m = I.man(id);
        m.anim = 'anchorRope';
        m.animT = I.w.time;
        m.animUntil = I.w.time + 2.2;
      }
    }
    if (R.phase === 'ropes' && R.t > 3.6) {
      R.phase = 'over';
      R.t = 0;
      R.ropes = { a1: windowRope(I, 'a1', R.picks.N), a2: windowRope(I, 'a2', R.picks.S) };
      for (const id of ['a1', 'a2']) {
        const m = I.man(id);
        m.winEntry = { film: true };
        m.ropeQuick = true;
        if (startRope(sim, m, R.ropes[id])) I.mark('overTheEdge', { again: true, who: id });
      }
    }
    if (R.phase === 'over') {
      const a1 = I.man('a1'), a2 = I.man('a2');
      if (a1.rope?.phase === 'hang' && !a1.rope.act && !R.placing) {
        R.placing = true;
        a1.rope.act = 'place';
        I.mark('placing');
      }
      if (a1.rope?.placed && !R.device) {
        const pk = R.picks.N, W = pk.W;
        R.device = { p: [W.origin[0] + W.out[0] * 0.02 + (W.across?.[0] ?? 0) * 0.18, pk.sill + Math.min(1.25, (W.params?.height ?? 1.4) * 0.6), W.origin[2] + W.out[2] * 0.02 + (W.across?.[2] ?? 0) * 0.18], out: [W.out[0], 0, W.out[2]], t0: I.w.time, fired: null, wi: pk.wi };
        (I.w.glassBreakers ??= []).push(R.device);
        I.w.events.push({ type: 'glassBreaker', pos: R.device.p.slice(), time: I.w.time, name: 'Hawk one sets a glass breaker' });
        I.mark('breakerSet');
      }
      if (R.device && a2.rope?.phase === 'hang' && !R.go) {
        R.go = I.t + 1.6;
        I.mark('goCalled');
        I.line({ who: 'a1', name: 'Hawk one', text: 'Set. Two, on me… Go!' });
      }
      if (R.go && I.t >= R.go && !R.went) {
        R.went = true;
        I.w.events.push({ type: 'windowGo', pos: a1.p.slice(), time: I.w.time, name: 'Go!' });
        // the breaker fires: its pane shatters at once; two swings out and comes in through his feet first
        R.device.fired = I.w.time;
        if (shatter(sim, R.picks.N.wi, 3, 1)) I.mark('glass:breaker');
        a1.rope.act = 'enter';
        a2.rope.onPane = () => {
          const ok = shatter(sim, R.picks.S.wi, 6.5, 1);
          if (ok) I.mark('glass:swing');
          return ok;
        };
        a2.rope.act = 'swing';
      }
      for (const id of ['a1', 'a2']) if (I.man(id).cameIn) I.mark(`in:${id}`);
      // the two at the edges follow down the ropes once their men are in
      if (I.saw('in:a1') && I.saw('in:a2') && !R.follow) {
        R.follow = true;
        I.walk('a3', [[R.picks.N.ed.E[0] + 0.8, ROOF, R.picks.N.ed.E[2] + 0.5]], { speed: 2.6, anim: 'crouchAim' });
        I.walk('a4', [[R.picks.S.ed.E[0] + 0.8, ROOF, R.picks.S.ed.E[2] - 0.5]], { speed: 2.6, anim: 'crouchAim' });
      }
      if (R.follow) {
        for (const [id, rid] of [['a3', 'a1'], ['a4', 'a2']]) {
          const m = I.man(id);
          if (m.rope) {
            if (m.rope.phase === 'hang' && !m.rope.act) m.rope.act = 'enter';
            continue;
          }
          if (m.cameIn || !I.arrived(id) || m.p[1] < ROOF - 0.5) continue;
          m.winEntry = { film: true };
          startRope(sim, m, R.ropes[rid]);
        }
        for (const id of ['a3', 'a4']) if (I.man(id).cameIn) I.mark(`in:${id}`);
      }
      if (HAWK.every((id) => I.man(id).cameIn) && !R.inside) {
        R.inside = I.t;
        I.mark('inside');
      }
    }
    // the inside: each man that came in to his corner of the room, weapon up
    for (const id of HAWK) {
      const c = I.person(id);
      const m = c?.e;
      if (!m?.cameIn || m.rope || c.inRoom) continue;
      c.inRoom = true;
      const north = m.p[2] < 17;
      I.put(id, m.p, { anim: 'crouchAim' });
      I.walk(id, [[m.p[0] + 1.6, U, north ? (id === 'a1' ? 11.6 : 14.6) : id === 'a2' ? 22.4 : 19.4]], { speed: 1.2, anim: 'crouchAim', face: [24, U + 1.2, north ? 13 : 21], gait: 'aimWalk' });
    }
    // the helicopter, its men down, climbs away and circles (its own mission)
  },
  'roof.until': (I) => I.roof?.inside != null && I.t - I.roof.inside > 3,
  'roof.shot0.look': (I) => I.point('heli') ?? ROOFP.lz,
  'roof.shot1.look': (I) => { const e = hawkMen(I).find((m) => m.rope) ?? hawkMen(I)[0]; return e ? [e.p[0], e.p[1] + 1.2, e.p[2]] : ROOFP.lz; },
  'roof.shot3.look': (I) => I.point('a1') ?? [16, 6, 13],
  'upstairs.enter': function (I) {
    hawkAt(I, [[18.4, U, 12.0], [18.4, U, 22.3], [17.6, U, 14.4], [17.6, U, 19.6]]);
    // a loose board in the corridor, by the north office's door (it creaks every time)
    setBoard(I.w, [23.0, U, 17.0], { loose: 0.95, age: 0.9 });
    // the guard in the corridor comes for the noise of the glass
    I.walk('hallUp', [[22.6, U, 17.1]], { speed: 1.0, anim: 'aim', face: [19, U + 1.2, 17], gait: 'aimWalk' });
    I.up = {};
  },
  'upstairs.cue0': (I) => (I.walk('a1', [[19.4, U, 14.6], [19.9, U, 15.6]], { speed: 1.1, anim: 'crouchAim', face: [22, U + 1.2, 17], gait: 'aimWalk' }), I.walk('a2', [[19.4, U, 19.4], [19.9, U, 18.4]], { speed: 1.1, anim: 'crouchAim', face: [22, U + 1.2, 17], gait: 'aimWalk' })),
  'upstairs.cue1': (I) => I.fire('hallUp', 'a1', { rounds: 6, gap: 0.11, miss: true }),
  'upstairs.cue2': (I) => I.fire('a1', 'hallUp', { rounds: 3, gap: 0.1 }),
  'upstairs.cue3': (I) => I.fire('a2', 'hallUp', { rounds: 2, gap: 0.1 }),
  'upstairs.cue4': (I) => I.kill('hallUp'),
  'upstairs.cue6': (I) => (I.walk('a1', [[20.6, U, 16.7], [23.0, U, 17.0], [26.2, U, 16.9]], { speed: 1.0, anim: 'crouchAim', face: [30, U + 1.2, 17], gait: 'aimWalk' }), I.walk('a2', [[20.6, U, 17.4], [22.8, U, 17.5]], { speed: 1.0, anim: 'crouchAim', face: [30, U + 1.2, 17.6], gait: 'aimWalk' })),
  'upstairs.cue7': (I) => (I.walk('a3', [[19.6, U, 14.8], [20.2, U, 16.4]], { speed: 1.2, anim: 'crouchAim', face: [16, U + 1.2, 17] }), I.walk('a4', [[19.6, U, 19.2], [20.2, U, 17.8]], { speed: 1.2, anim: 'crouchAim', face: [16, U + 1.2, 17] })),
  'upstairs.cue8.at': (I) => !!I.saw('creak') && I.bt > 9,
  'upstairs.cue8': (I) => (I.mark('creakHeard'), I.walk('roomN', [[27.8, U, 15.0]], { speed: 1.6, anim: 'guard', face: 'a1' })),
  'upstairs.cue9': (I) => (I.put('roomN', [27.0, U, 16.4], { anim: 'guard', face: 'a1' }), I.strike('roomN', 'a1', 'cross', { damage: false })),
  'upstairs.cue10': (I) => I.strike('a1', 'roomN', 'hook'),
  'upstairs.cue11': (I) => I.strike('a1', 'roomN', 'shoulderThrow', { power: 1.0 }),
  'upstairs.cue12': (I) => (I.fire('a2', 'roomN', { rounds: 2, gap: 0.12 }), I.later(0.3, () => I.kill('roomN'))),
  'upstairs.cue13.at': (I) => !!I.saw('down:roomN') && I.since('down:roomN') > 2,
  'upstairs.cue13': (I) => I.walk('a2', [[30.5, U, 17.4], [34.8, U, 17.2]], { speed: 1.2, anim: 'crouchAim', face: [40, U + 1.2, 17], gait: 'aimWalk' }),
  'upstairs.cue14.at': (I) => I.saw('down:roomN') && I.arrived('a2') && I.since('down:roomN') > 4,
  'upstairs.cue14': (I) => {
    const sq = I.squad('Hawk') ?? I.squad('Bravo');
    const m = I.man('a2');
    const B = sq ? reportBlocked(sq, m, [37.2, U, 17], 'obstacle') : null;
    m.anim = 'radio';
    m.animT = I.w.time;
    m.animUntil = I.w.time + 2.5;
    I.mark('blocked', { by: 'a2', marked: !!B });
    I.line({ who: 'a2', name: 'Hawk two', text: 'Corridor’s barricaded at the east end. No way through. Going round by the rooms.' });
  },
  'upstairs.cue15': (I) => (I.walk('a3', [[26.5, U, 17.6], [27.4, U, 18.1]], { speed: 1.3, anim: 'crouchAim', face: [29, U + 1.2, 20], gait: 'aimWalk' }), I.walk('a4', [[25.8, U, 17.2], [26.6, U, 17.9]], { speed: 1.3, anim: 'crouchAim', face: [29, U + 1.2, 20], gait: 'aimWalk' })),
  'upstairs.cue16': (I) => (I.walk('a3', [[28.1, U, 18.9]], { speed: 1.6, anim: 'aim', face: 'roomS', gait: 'aimWalk' }), I.fire('roomS', 'a3', { rounds: 3, gap: 0.3, miss: true })),
  'upstairs.cue17': (I) => (I.fire('a3', 'roomS', { rounds: 3, gap: 0.1 }), I.later(0.35, () => I.kill('roomS'))),
  'upstairs.cue18.at': (I) => !!I.saw('down:roomS') && I.since('down:roomS') > 1.5,
  'upstairs.shot0.look': (I) => I.point('hallUp') ?? [22, U + 1.4, 17],
  'upstairs.shot2.look': (I) => I.point('a1') ?? [22, U + 1, 17],
  'upstairs.shot3.look': (I) => { const a = I.point('a1'), b = I.point('roomN'); return a && b ? [(a[0] + b[0]) / 2, U + 1.0, (a[2] + b[2]) / 2] : [26.6, U + 1.0, 16.6]; },
  'upstairs.shot5.look': (I) => I.point('a3') ?? [28, U + 1.4, 19],
  'carPark.enter': function (I) {
    if (I.jumped) {
      vanAt(I, 'stop');
      // (a charge of a jump before, not blown yet: gone; what it blew stays blown)
      if (I.w.charges?.length) I.w.charges.length = 0;
      for (const id of BRAVO) { const m = I.man(id); if (m?.act) (m.act = null), (m.actTask = 'film'); }
    }
    BRAVO.forEach((id, k) => I.put(id, VAN.beside(k), { anim: 'crouchAim', face: [34, 2, 26] }));
    hawkAt(I, [[22, U, 16.8], [23, U, 17.6], [26, U, 17.0], [27.2, U, 18.4]]);
    // (the helicopter overhead: circling the building with its doors open)
    const h = I.heli() ?? callHeli(I, 'overwatch').ai;
    if (h && h.mission === 'insert' && h.mode !== 'orbit') h.mission = 'overwatch';
    I.cp = {};
  },
  'carPark.cue0': (I) => BRAVO.forEach((id, k) => I.walk(id, [[31 - k * 0.9, OFFICE.ground, 35.5 - k * 0.2], [34.8 - k * 1.2, OFFICE.ground, 34.6]], { speed: 2.2, anim: 'crouchAim', face: [36, U + 1, 23], delay: k * 0.4, gait: 'aimWalk' })),
  'carPark.cue1': (I) => {
    const sim = I.sim();
    const wi = windowNear(I.w, [36, U + 1, 23.9]);
    if (wi >= 0) shatter(sim, wi, 3, -1);
    I.fire('gunner', 'b2', { rounds: 8, gap: 0.12, miss: true });
    I.mark('underFire');
  },
  'carPark.cue2': (I) => (BRAVO.forEach((id, k) => I.walk(id, [[33.4 + k * 1.1, OFFICE.ground, 34.4]], { speed: 3.0, anim: 'crouch', face: [36, U + 1, 23] })), I.line({ who: 'b2', name: 'Bravo two', text: 'Contact! Window, second floor, east end!' })),
  'carPark.cue3': (I) => I.fire('gunner', 'b3', { rounds: 6, gap: 0.14, miss: true }),
  'carPark.cue4': (I) => {
    const sim = I.sim();
    const sq = I.squad('Bravo');
    const m = I.man('b1');
    const g = I.man('gunner');
    m.yaw = Math.atan2(g.p[0] - m.p[0], g.p[2] - m.p[2]);
    m.anim = 'kneelAim';
    let D = null;
    try {
      D = sq ? markTarget(sim, sq, m, g, { kind: 'heli', describe: 'one man in a window, second floor, east end' }) : null;
    } catch {
      D = null;
    }
    if (!D) {
      // (no line of sight the designator accepts through the frame: the film holds the dot on him itself)
      D = { by: m, sq, target: g, p: g.p.slice(), from: [m.p[0], m.p[1] + 1.5, m.p[2]], to: [g.p[0], g.p[1] + 1.3, g.p[2]], aim: [g.p[0], g.p[1] + 1.3, g.p[2]], on: true, t0: I.w.time, until: I.w.time + 20, film: true };
      (I.w.laserMarks ??= []).push(D);
      (I.w.lasers ??= []).push(D);
      I.w.events.push({ type: 'laserOn', pos: D.to.slice(), time: I.w.time, name: 'Bravo' });
    }
    I.cp.laser = D;
    I.mark('laserMarked', { mission: !!D.mission });
    I.line({ who: 'b1', name: 'Bravo one', text: 'Hawk, Bravo. Laser on target: one man, window, second floor, east end. Clear to engage, over.' });
  },
  'carPark.cue6': (I) => {
    const h = I.heli();
    const g = I.man('gunner');
    if (!g || g.dead) return;
    const from = h ? h.toWorld([0.5, 0.8, 1.4]) : [36, 30, 50];
    for (let k = 0; k < 14; k++)
      I.later(k * 0.07, () => {
        const to = [g.p[0] + (Math.random() - 0.5) * 0.6, g.p[1] + 1 + (Math.random() - 0.5) * 0.6, g.p[2]];
        shoot(I.sim(), from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]], { shooter: null, weapon: 'mg', range: 160, ignore: (o) => o.side === 'blue' });
      });
    I.later(0.5, () => I.kill('gunner', 'gun run'));
    I.mark('gunRun');
  },
  'carPark.cue7': (I) => { const D = I.cp.laser; if (D) D.on = false; I.line({ who: 'b1', name: 'Bravo one', text: 'Good hits. Move.' }); },
  'carPark.cue8': (I) => (I.line(null), BRAVO.forEach((id, k) => I.walk(id, [[38.5, OFFICE.ground, 28 - k * 0.5], k === 2 ? LABDOOR.cabinet : k === 1 ? [41.2, OFFICE.ground, 18.6] : k === 0 ? LABDOOR.stackS : [40.9, OFFICE.ground, 20.6]], { speed: 2.8, anim: 'crouchAim', face: k === 2 ? [40, 1, 20.2] : [40, 1, 17], delay: k * 0.35, gait: 'aimWalk' }))),
  'carPark.cue9.at': (I) => I.bt > 27 && I.arrived('b3'),
  'carPark.cue9': (I) => {
    const sim = I.sim();
    const m = I.man('b3');
    m.anim = 'laserCut';
    m.animT = I.w.time;
    m.animUntil = I.w.time + 2.4;
    I.later(2.0, () => {
      const C = (I.w.cabinets ?? []).find((q) => q.name === 'Cabinet A');
      if (C) {
        switchCabinet(sim, C, false, m);
        cutCable(sim, [C.main?.a?.[0] ?? C.p[0], C.main?.a?.[1] ?? 0.2, C.main?.a?.[2] ?? C.p[2]], 0.6, m);
      }
      const dark = (I.w.cctvs ?? []).filter((c) => !cameraState(c).up).length;
      I.mark('powerCut', { cameras: dark });
      I.line({ who: 'b3', name: 'Bravo three', text: 'Power’s off. Cameras are down.' });
    });
  },
  'carPark.cue10': (I) => {
    const m = I.man('b2');
    m.pack = false; // (his charges in his vest: no pack to put down)
    I.put('b2', [41.2, OFFICE.ground, 17.6], { anim: 'crouch' });
    c4Breach(I.sim(), m, LABDOOR.face, LABDOOR.n, { kg: 0.05, cover: [41.1, OFFICE.ground, 23.4] });
    I.line({ who: 'b2', name: 'Bravo two', text: 'Charge on the door. Stand by.' });
    I.walk('b1', [[40.9, OFFICE.ground, 22.6]], { speed: 1.2, anim: 'crouchAim', face: [40, 1, 17] });
    I.walk('b4', [[41.0, OFFICE.ground, 24.1]], { speed: 1.2, anim: 'crouchAim', face: [40, 1, 17] });
    I.walk('b3', [[41.4, OFFICE.ground, 24.8]], { speed: 1.6, anim: 'crouchAim', face: [40, 1, 17] });
  },
  'carPark.cue11.at': (I) => I.w.charges?.length > 0 && !I.saw('chargeSet'),
  'carPark.cue12': (I) => {
    I.line({ who: 'b1', name: 'Bravo one', text: 'Go, go, go!' });
    BRAVO.forEach((id, k) => I.walk(id, [[41.0, OFFICE.ground, 17.4 - (k % 2) * 0.6], [39.0, G, 17 + (k % 2 ? 0.5 : -0.5)], [37.6 - k * 0.7, G, 17 + (k % 2 ? 0.5 : -0.5)]], { speed: 2.4, anim: 'crouchAim', face: [30, G + 1.2, 17], delay: k * 0.5, gait: 'aimWalk' }));
    I.later(3, () => I.mark('entered'));
  },
  'carPark.step': function (I) {
    const D = I.cp?.laser;
    if (D?.film && D.on) {
      const m = I.man('b1'), g = I.man('gunner');
      D.from = [m.p[0], m.p[1] + 1.5, m.p[2]];
      D.to = D.aim = [g.p[0], g.p[1] + 1.2, g.p[2]];
      D.p = g.p.slice();
    }
  },
  'carPark.shot0.look': (I) => I.point('b1'),
  'carPark.shot2.look': (I) => [I.man('b1').p[0], 1.2, I.man('b1').p[2]],
  'carPark.shot4.look': (I) => I.point('b3') ?? [40, 1, 20],
  'carPark.shot5.look': (I) => I.point('b3') ?? LABDOOR.cabinet,
  'carPark.shot6.when': (I) => !!I.saw('powerCut'),
  'lab.enter': function (I) {
    if (I.jumped) {
      BRAVO.forEach((id, k) => I.put(id, [37.6 - k * 0.7, G, 17 + (k % 2 ? 0.5 : -0.5)], { anim: 'crouchAim', face: [30, G + 1.2, 17] }));
      const C = (I.w.cabinets ?? []).find((q) => q.name === 'Cabinet A');
      if (C) switchCabinet(I.sim(), C, false);
    }
    hawkAt(I, [[22, G, 16.8], [21, G, 17.4], [20, G, 16.6], [19, G, 17.4]]);
    // (b4: his mask not to hand)
    I.man('b4').kit = { ...(I.man('b4').kit ?? {}), mask: false };
    for (const id of BRAVO) Object.assign(I.man(id), { maskOn: false, maskAt: null, gasDose: 0 });
    I.lab = { gasT: null };
  },
  'lab.cue0': (I) => I.fire('labHall', 'b1', { rounds: 4, gap: 0.13, miss: true }),
  'lab.cue1': (I) => (I.fire('b1', 'labHall', { rounds: 3, gap: 0.1 }), I.later(0.3, () => I.kill('labHall'))),
  'lab.cue2': (I) => (I.put('labOffice', [38.4, G, 19.0], { anim: 'guard', face: [37, G, 18] }), I.walk('b3', [[37.0, G, 18.4], [37.0, G, 20.45]], { speed: 1.3, anim: 'crouchAim', face: [37, G + 1, 22.8], gait: 'aimWalk' })),
  'lab.cue3.at': (I) => I.bt > 5 && I.arrived('b3'),
  'lab.cue3': (I) => (I.walk('labOffice', [[37.05, G, 19.75]], { speed: 2.6, anim: 'guard', face: 'b3' }), I.later(0.5, () => I.strike('labOffice', 'b3', 'jab', { damage: false }))),
  'lab.cue4': (I) => (I.put('b3', [37.0, G, 20.45], { anim: 'guard', face: 'labOffice' }), I.strike('b3', 'labOffice', 'hipThrow', { power: 1.45 })),
  'lab.cue5': (I) => { const d = (I.w.furniture ?? []).find((Pc) => Pc.kind === 'desk' && Math.hypot(Pc.body.pos[0] - 37, Pc.body.pos[2] - 21.4) < 0.8); if (d) pushPiece(I.sim(), d, [0, -300, 900], [37, G + 0.74, 21.2], 0.08); for (const Pc of piecesNear(I.w, [37, G + 0.8, 21.4], 1.2, (q) => q.def.breaks === 'glass' || q.def.screen != null)) { Pc.body.vel = [0.4, 1.2, 2.6]; if (Pc.def.breaks === 'glass') I.later(0.3, () => breakPiece(I.sim(), Pc, 'knocked')); else Pc.crack = true; } },
  'lab.cue6': (I) => I.walk('b1', [[33.5, G, 16.9], [32.0, G, 15.6]], { speed: 1.4, anim: 'crouchAim', face: [32, G + 1.2, 12], gait: 'aimWalk' }),
  'lab.cue7': (I) => I.walk('b2', [[34.5, G, 17.2], [33.0, G, 16.3]], { speed: 1.4, anim: 'crouchAim', face: [32, G + 1.2, 12], gait: 'aimWalk' }),
  'lab.cue8': (I) => { I.fire('lab', 'b1', { rounds: 7, gap: 0.12, miss: true }); const g = I.man('lab'); smashAlong(I, [g.p[0], G + 1.3, g.p[2]], [32, G + 1.1, 15.6], 0.5); },
  'lab.cue9': (I) => { I.fire('b1', 'lab', { rounds: 4, gap: 0.1 }); const m = I.man('b1'); smashAlong(I, [m.p[0], G + 1.3, m.p[2]], [36.5, G + 1.0, 11.2], 0.45); },
  'lab.cue10': (I) => I.kill('lab'),
  'lab.cue11': (I) => (I.walk('b1', [[33.2, G, 14.6]], { speed: 1.2, anim: 'crouchAim', face: [37, G + 1.2, 11.6], gait: 'aimWalk' }), I.walk('b2', [[32.6, G, 15.4], [34.4, G, 15.3]], { speed: 1.2, anim: 'crouchAim', face: [37, G + 1.2, 11.6], gait: 'aimWalk' }), I.walk('b4', [[34.2, G, 17.0], [32.4, G, 16.4], [33.0, G, 13.4]], { speed: 1.3, anim: 'crouchAim', face: [37, G + 1.2, 11.6], gait: 'aimWalk' })),
  'lab.cue12': (I) => {
    const m = I.man('hood');
    m.anim = 'pickupOne';
    m.animT = I.w.time;
    m.animUntil = I.w.time + 1.2;
    I.line({ who: 'hood', name: 'The man at the hood', text: 'You want it? Then breathe it!' });
    I.lab.gasT = I.t;
    I.mark('gasReleased');
  },
  'lab.cue14': (I) => { const m = I.man('b4'); m.kit = { ...(m.kit ?? {}), mask: true }; m.maskAt = I.w.time + 2.5; I.walk('b3', [[m.p[0] + 0.6, G, m.p[2] + 0.4]], { speed: 1.8, anim: 'crouch', face: 'b4' }); I.line({ who: 'b3', name: 'Bravo three', text: 'Four! Here, take mine — the spare — breathe!' }); },
  'lab.cue15': (I) => I.walk('b1', [[39.2, G, 17.0], [41.6, OFFICE.ground, 17.2]], { speed: 2.4, anim: 'idle', face: [48, 20, 17] }),
  'lab.cue16.at': (I) => I.bt > 40 && I.arrived('b1'),
  'lab.cue16': (I) => {
    const m = I.man('b1');
    m.yaw = Math.PI / 2;
    const F = fireFlare(I.sim(), m, { kind: 'signal', colour: 'red', sq: I.squad('Bravo'), free: true, dir: [0.12, 0.99, 0] });
    I.mark('flare', { ok: !!F });
    I.line({ who: 'b1', name: 'Bravo one', text: 'Hawk, Bravo! Red star over the east door: gas in the lab, we need you down here!' });
  },
  'lab.cue17': (I) => (I.put('monitors', [25.5, G, 17.3], { anim: 'aim', face: [20, G + 1.2, 17] }), HAWK.forEach((id, k) => I.walk(id, [[24 + k * 0.4, G, 16.8 + (k % 2) * 0.6]], { speed: 1.5, anim: 'crouchAim', face: [34, G + 1.2, 17], delay: k * 0.4, gait: 'aimWalk' }))),
  'lab.cue18': (I) => (I.fire('a1', 'monitors', { rounds: 3, gap: 0.1 }), I.later(0.3, () => I.kill('monitors'))),
  'lab.cue19': (I) => HAWK.forEach((id, k) => I.walk(id, [[30 + k * 0.8, G, 16.8 + (k % 2) * 0.5]], { speed: 1.5, anim: 'crouchAim', face: [34, G + 1.2, 13], delay: k * 0.3, gait: 'aimWalk' })),
  'lab.ownStep': function (I, dt) {
    const L = I.lab;
    if (L.gasT != null && I.t - L.gasT < GAS.dur) ventGas(I, dt);
    if (L.gasT == null) return;
    const sim = I.sim();
    // how far it has spread: at the lab's far west end, in the corridor
    const far = gasAt(sim, [30.5, G + 1.5, 11.5]), hall = gasAt(sim, [33.5, G + 1.5, 17]);
    if (far > 5) I.mark('gasSpread', { mg: +far.toFixed(0), s: +(I.t - L.gasT).toFixed(1) });
    if (hall > 1) I.mark('gasInCorridor', { mg: +hall.toFixed(1) });
    // masks on (their kit: sim/gas.js), the men without choke
    for (const id of [...BRAVO, ...HAWK, 'hood', 'lab']) {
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
  },
  'lab.step': (I, dt, u) => {
    OFFICE_HOOKS['lab.ownStep'](I, dt, u);
    if (I.saw('melee:hipThrow') && !I.saw('thrownOverDesk') && overDesk(I)) {
      I.mark('thrownOverDesk', { z: +I.man('labOffice').p[2].toFixed(2) });
      // (he stays down behind the desk: winded, b3 over him, his hands tied)
      const e = I.man('labOffice'), c = I.person('labOffice');
      Object.assign(e, { knockedUntil: I.w.time + 600, stunnedUntil: I.w.time + 600, anim: 'woundedDown', animUntil: 0 });
      c.anim = 'woundedDown';
      I.walk('b3', [[37.4, G, 21.9]], { speed: 1.2, anim: 'crouchAim', face: 'labOffice', delay: 0.8 });
    }
  },
  'lab.shot1.look': (I) => I.point('b3') ?? [37, G + 1, 20],
  'lab.shot6.pos': (I) => { const m = I.man('b4'); return [m.p[0] - 1.6, G + 1.2, m.p[2] + 1.2]; },
  'lab.shot7.look': (I) => { const F = I.w.signalFlares?.at(-1); return F ? F.p : [42, 12, 17]; },
  'lab.shot8.look': (I) => I.point('a1') ?? [24, G + 1.3, 17],
  'setup': function (I, B) {
    if (B.place !== OFFICE_PLACE) return;
    castOffice(I);
    guardsAt(I, B);
  },
  'handOver': function (I) {
    const m = I.man('b1');
    const p = m && !m.dead ? [36, G, 17.2] : [36, G, 17.2];
    I.stage.handOver?.({ place: OFFICE_PLACE, p, yaw: -Math.PI / 2, kit: 'soldier', mask: true });
  },
};

/** The office's own kind of shot: a security camera's picture ({ cctv: 'Car park', look, at, … }). */
function officeShot(S) {
  if (!S.cctv) return S;
  const { cctv, ...rest } = S;
  return { ...cctvCam(cctv, rest.look), ...rest };
}

/** A film's data (a scene file's `film`: this one's, or as the editor changed it) as the director plays it. */
export const officeScript = (film = OFFICE_FILE.scene.film) => hydrateFilm(film, OFFICE_HOOKS, { shot: officeShot });
export const OFFICE_SCRIPT = officeScript();

/** Watched each step of the lab beat (the man thrown over the desk: where he came down). */
export function overDesk(I) {
  const e = I.man('labOffice');
  if (!e || e.thrown) return false;
  return e.p[2] > OFFICE.at(0, 0, OFFICE_BLOCK.desk[1])[2] + 0.4;
}
