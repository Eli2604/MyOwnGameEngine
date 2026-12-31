import { timeOf } from './clock.js';
import { MATERIALS } from './materials.js';
import { F_BURNING } from './world.js';
import { simRandom } from './rng.js';
import { tuned } from '../rig/rigTuning.js';
import BLANK from '../files/rules/blankPerson.json' with { type: 'json' };

/**
 * The king's evening feast in the castle's great hall, and the jester's fire show (PLAN3 BT;
 * library/models/greatHall.json `feasts`, drawn by render/greatHall.js). Pure logic, no three.js.
 *
 * It starts at dusk (the sky's clock: from FEAST_FROM in the evening to FEAST_TO after midnight),
 * or by a story's edge (story/runner.js: action { feast: 'start' | 'stop' }), or setFeast(w, 'start').
 * Then the hall fills (people of the world, w.enemies: civilians, nobody's enemy, their AI held off:
 * actTask 'feast'): the king on his throne (crown, robes and ermine: FEAST_DRESS.king), four nobles at
 * the high table, guests down the benches (lords and ladies in the clothes of the age, knights in their
 * tabards), two servants bringing dishes and pouring wine (from the door to each guest in turn), two
 * minstrels by the fireplace (a lute, a tabor), the jester on the open floor before the high table.
 * The guests eat, drink and talk (the voyages' tavern clips); between them the show:
 *
 *  JESTER_ACTS, looped: his bow; juggling three lit torches (each a small real flame: a heater, its
 *  heat and smoke, moving with the torch on its arc); breathing fire twice (a jet of real flame and
 *  heat from his mouth, up and out: what it reaches that burns catches, so a tapestry too near is set
 *  alight); spinning fire poi (two flaming heads on chains round him); his bow. The guests clap and
 *  laugh after each, flinch at a great flame near them.
 *
 * F (each of w.feasts): { state 'waiting' | 'on', t (s since it started), people, jester: { act, at,
 * torches: [[x, y, z]], poi: [[x, y, z]], breath: { on, p, dir, len } } }. Events: 'feast'
 * { what: 'start' | 'stop' }, 'jesterAct' { act }, 'fireBreath', 'applause' (audio/sound.js).
 */
/**
 * Its numbers: its rig file's tuning (public/examples/rigs/feast.rig.json; PLAN3 HH, FEAT-206 WP-5), live: from and to
 * (its hours), jesterActs (the show: each act its clip and length, s), breath (the fire breath: its jet's power W,
 * its length m, its spread, the guests' flinch within reach, when in the act it burns).
 */
export const FEAST = tuned('feast#feast');
/** (the file's values as the module read them: the names they had) */
export const FEAST_FROM = FEAST.from;
export const FEAST_TO = FEAST.to;
export const JESTER_ACTS = FEAST.jesterActs;
export const BREATH = FEAST.breath;
/** The show's length (s): its acts' (the file's as it is now). */
export const showT = () => FEAST.jesterActs.reduce((a, q) => a + q.dur, 0);
export const SHOW_T = showT();

/**
 * Who wears what (plain data: operator/rig.js draws them: 'royal', 'jester', 'gentleman', 'period',
 * 'knight'). A later branch's king and knights (on the war elephant) can take these as they are.
 */
export const FEAST_DRESS = {
  king: { id: 'royal', mix: 1, cloth: [0.42, 0.05, 0.12], gold: [0.95, 0.72, 0.25], gem: [0.7, 0.05, 0.08], cap: [0.5, 0.05, 0.1] },
  queen: { id: 'royal', mix: 1, queen: true, cloth: [0.12, 0.18, 0.45] },
  jester: { id: 'jester', mix: 1, cloth: [0.75, 0.08, 0.08], a: [0.75, 0.08, 0.08], b: [0.95, 0.75, 0.1] },
  knight: (k) => ({ id: 'knight', mix: 1, cloth: [[0.6, 0.08, 0.08], [0.1, 0.2, 0.5], [0.9, 0.88, 0.8]][k % 3], trim: [0.85, 0.7, 0.25], metal: [0.62, 0.62, 0.64] }),
  lord: (k) => ({ id: 'gentleman', mix: 1, cloth: [[0.2, 0.25, 0.45], [0.35, 0.12, 0.14], [0.18, 0.3, 0.2], [0.4, 0.3, 0.12]][k % 4], waistcoat: [[0.8, 0.65, 0.3], [0.7, 0.7, 0.66], [0.6, 0.2, 0.15], [0.3, 0.3, 0.5]][k % 4], hat: k % 3 === 1 ? 'round' : null }),
  lady: (k) => ({ id: 'period', mix: 1, cloth: [0.9, 0.86, 0.8], dress: [[0.45, 0.1, 0.2], [0.15, 0.3, 0.45], [0.25, 0.4, 0.2], [0.55, 0.4, 0.15]][k % 4], shawl: [[0.85, 0.75, 0.45], [0.75, 0.75, 0.8], [0.6, 0.5, 0.4], [0.9, 0.85, 0.7]][k % 4], hat: 'cap' }),
  servant: { id: 'period', mix: 1, cloth: [0.86, 0.83, 0.76], waistcoat: [0.3, 0.2, 0.14], apron: [0.88, 0.86, 0.8], breeches: [0.32, 0.26, 0.2] },
  minstrel: (k) => ({ id: 'period', mix: 1, cloth: [0.8, 0.76, 0.68], waistcoat: [[0.22, 0.3, 0.5], [0.5, 0.12, 0.3]][k % 2], breeches: [0.42, 0.34, 0.24], hat: 'felt' }),
};
// (a guest's: the blank person's with his IFAK and water, FEAT-274 WP-REBASE stage 2: src/files/rules/blankPerson.json everyday)
const KIT = { ...BLANK.everyday };
const SEATED = ['eatSit', 'drinkSit', 'talkSit'];

/** A feast spec of a model into the world's frame (models/voxelizer.js as it places the model). */
export function feastToWorld(f, toWorld, dirToWorld, owner) {
  const P = (q) => toWorld(q[0], q[1], q[2]);
  const PF = (q) => {
    const p = P(q);
    const d = dirToWorld([q[3] ?? 0, 0, q[4] ?? 1]);
    return [p[0], p[1], p[2], d[0], d[2]];
  };
  const c = toWorld(0, 0, 0);
  return {
    ...f,
    owner,
    origin: c,
    seats: f.seats.map((s) => ({ ...s, p: P(s.p), facing: dirToWorld(s.facing) })),
    jester: { p: P(f.jester.p), facing: dirToWorld(f.jester.facing) },
    door: P(f.door),
    aisle: P(f.aisle),
    serve: f.serve.map(PF),
    musicians: f.musicians.map(PF),
    hearth: P(f.hearth),
    // (the hall's box in the world: its four corners)
    box: [P([f.hall.x0, 0, f.hall.z0]), P([f.hall.x1, 0, f.hall.z0]), P([f.hall.x1, 0, f.hall.z1]), P([f.hall.x0, 0, f.hall.z1])],
  };
}

/** Is it the feast's time: dusk, the evening, the night's first hours? */
export const feastTime = (h) => h >= FEAST.from || h < FEAST.to;

/** Start (or 'stop') the world's feast (the first, or F). Returns its state. */
export function setFeast(w, what = 'start', F = null) {
  F ??= (w.feasts ?? [])[0];
  if (!F) return null;
  if (what === 'stop') {
    if (F.state === 'on') stopFeast(w, F);
    return F.state;
  }
  if (F.state !== 'on') startFeast(w, F);
  return F.state;
}

const person = (name, p, outfit, looks, o = {}) => ({
  p: p.slice(0, 3), yaw: 0, side: 'neutral', civilian: true, actTask: 'feast', guardCtl: true, anim: 'idle', moving: false, speed: 0,
  health: 100, name, looks, outfit, body: 'bare', kitGiven: true, kit: KIT, loadout: 'unarmed', armour: false, helmet: false, mass: 75, kitKg: 0, careful: true, feast: true, ...o,
});
const SKIN = ['light', 'tan', 'medium', 'light', 'dark'];

function startFeast(w, F) {
  F.state = 'on';
  F.t = 0;
  F.people = [];
  F.seen = 0;
  const add = (role, e, extra = {}) => {
    w.enemies.push(e);
    F.people.push({ role, e, k: F.people.length, react: null, ...extra });
    return e;
  };
  const sitAt = (e, s) => {
    s.by = e;
    e.seated = s;
    e.p = [s.p[0], s.p[1] - 0.47, s.p[2]];
    e.yaw = Math.atan2(s.facing[0], s.facing[2]);
  };
  let guest = 0;
  for (const s of F.seats) {
    s.by = null;
    let e;
    if (s.role === 'king') e = add('king', person('The king', s.p, FEAST_DRESS.king, { skin: 'light', hair: 'short', hairColour: '#6a5a4a', beard: true }));
    else {
      const k = guest++;
      const kind = s.role === 'high' ? (k % 2 ? 'lady' : 'lord') : ['lord', 'lady', 'knight', 'lady', 'lord'][k % 5];
      const dress = kind === 'knight' ? FEAST_DRESS.knight(k) : FEAST_DRESS[kind](k);
      e = add(s.role === 'high' ? 'noble' : 'guest', person(`${kind === 'knight' ? 'Sir' : kind === 'lady' ? 'Lady' : 'Lord'} ${['Aldric', 'Beatrix', 'Cedric', 'Edith', 'Godfrey', 'Isolde', 'Hugh', 'Matilda', 'Roland', 'Agnes', 'Walter', 'Rowena', 'Osric', 'Elinor'][k % 14]}`, s.p, dress, { skin: SKIN[k % 5], hair: kind === 'lady' ? 'long' : 'short', hairColour: ['#5a3a22', '#2a1c12', '#9a7040', '#3a2a1a'][k % 4] }));
    }
    sitAt(e, s);
    e.anim = s.role === 'king' ? 'kingSit' : SEATED[(F.people.length) % 3];
  }
  // the servants, at the door
  for (let k = 0; k < 2; k++) {
    const e = add('servant', person(`Servant ${k + 1}`, F.door, FEAST_DRESS.servant, { skin: SKIN[(k + 2) % 5], hair: 'short', hairColour: '#4a3020' }), { leg: 0, target: k, wait: k * 6 });
    e.carry = k ? 'jug' : 'dish';
  }
  // the minstrels by the fireplace
  F.musicians.forEach((m, k) => {
    const e = add('minstrel', person(k ? 'Drummer' : 'Lutenist', m, FEAST_DRESS.minstrel(k), { skin: SKIN[(k + 1) % 5], hair: 'short', hairColour: '#3a2a1a' }));
    e.yaw = Math.atan2(m[3], m[4]);
    e.anim = k ? 'playDrum' : 'playLute';
    e.instrument = k ? 'drum' : 'lute';
  });
  // the jester
  const J = F.jester;
  const je = add('jester', person('The jester', J.p, FEAST_DRESS.jester, { skin: 'light', hair: 'none' }));
  je.yaw = Math.atan2(J.facing[0], J.facing[2]);
  F.show = { act: -1, at: 0, torches: [], poi: [], breath: { on: false } };
  F.heaters = [];
  w.events.push({ type: 'feast', what: 'start', pos: J.p.slice(), time: w.time });
}

function stopFeast(w, F) {
  for (const P of F.people ?? []) {
    const i = w.enemies.indexOf(P.e);
    if (i >= 0) w.enemies.splice(i, 1);
    if (P.e.seated) P.e.seated.by = null;
  }
  for (const ht of F.heaters ?? []) ht.on = false;
  F.people = [];
  F.state = 'waiting';
  F.stopped = true;
  w.events.push({ type: 'feast', what: 'stop', pos: F.jester.p.slice(), time: w.time });
}

/** The jester's frame: his place, ahead (to the king), across (his left), up. */
function frameOf(J, e) {
  const f = [Math.sin(e.yaw), 0, Math.cos(e.yaw)];
  const a = [f[2], 0, -f[0]];
  return { p: e.p, f, a };
}
const at = (Fr, ahead, up, across) => [Fr.p[0] + Fr.f[0] * ahead + Fr.a[0] * across, Fr.p[1] + up, Fr.p[2] + Fr.f[2] * ahead + Fr.a[2] * across];

/** A heater of the show (made once, kept, moved; on or off). */
function flame(w, F, k, o) {
  let ht = F.heaters[k];
  if (!ht) {
    ht = { pos: [0, 0, 0], power: 1500, radius: 0.05, height: 0.3, on: false, label: 'jester fire', show: true };
    F.heaters[k] = ht;
    w.heaters.push(ht);
  }
  Object.assign(ht, o);
  return ht;
}

/** The show at time ts into its loop: the act, the torches' and the poi's places, the breath. */
export function showAt(ts, Fr) {
  const T = showT();
  let t = ((ts % T) + T) % T;
  let i = 0;
  while (t >= FEAST.jesterActs[i].dur) t -= FEAST.jesterActs[i++].dur;
  const A = FEAST.jesterActs[i];
  const out = { i, act: A.act, clip: A.clip, t, torches: [], poi: [], breath: null, torchLit: 0 };
  if (A.act === 'juggle') {
    // a cascade of three: each torch thrown from one hand, crossing, caught in the other, a beat apart
    for (let k = 0; k < 3; k++) {
      const ph = (t / 0.6 + k * (2 / 3) * 1.5) % 3;
      const seg = Math.floor(ph) % 2, u = ph % 1;
      const side = seg ? 1 : -1;
      const across = side * 0.28 * (1 - 2 * u);
      out.torches.push(at(Fr, 0.35, 1.1 + 0.85 * 4 * u * (1 - u), across));
    }
    out.torchLit = 3;
  } else if (A.act === 'breathe') {
    // the torch held up in his right hand; the blow: a jet from his mouth, out and up
    const tb = t % 3;
    out.torches.push(at(Fr, 0.45, 1.45, -0.12));
    out.torchLit = 1;
    if (tb >= FEAST.breath.on[0] && tb <= FEAST.breath.on[1]) {
      const d = [Fr.f[0] * 0.78, 0.62, Fr.f[2] * 0.78];
      out.breath = { p: at(Fr, 0.3, 1.62, 0), dir: d, len: FEAST.breath.len * Math.min(1, (tb - FEAST.breath.on[0]) / 0.25) };
    }
  } else if (A.act === 'poi') {
    // two flaming heads on their chains, round in circles either side of him, the other way round each
    const w0 = Math.PI * 2 * 1.3 * t;
    for (const s of [1, -1]) {
      const c = at(Fr, 0.25, 1.25, s * 0.42);
      const a = s > 0 ? w0 : -w0 + Math.PI;
      out.poi.push([c[0] + Fr.f[0] * Math.cos(a) * 0.62, c[1] + Math.sin(a) * 0.62, c[2] + Fr.f[2] * Math.cos(a) * 0.62]);
    }
  }
  return out;
}

/** The fire breath's jet: what it reaches that burns catches (a tapestry, a banner, a table, a man's clothes). Returns how many voxels it lit. */
export function breathContact(sim, B, dt) {
  const w = sim.world;
  let lit = 0;
  const n = 8;
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    const r = FEAST.breath.r0 + (FEAST.breath.r1 - FEAST.breath.r0) * t;
    const q = [B.p[0] + B.dir[0] * B.len * t, B.p[1] + B.dir[1] * B.len * t, B.p[2] + B.dir[2] * B.len * t];
    // (flame contact: what burns within the jet catches over a fraction of a second)
    let fuel = false;
    sim.forSphere(q, r, (i) => {
      if (MATERIALS[w.mat[i]]?.combustible && !(w.flags[i] & F_BURNING)) fuel = true;
    });
    if (fuel && simRandom() < Math.min(1, dt * 6)) lit += sim.ignite(q, r * 0.7);
  }
  return lit;
}

function stepFeastOn(sim, F, dt) {
  const w = sim.world;
  F.t += dt;
  // the jester: his acts in turn, the torches and poi lit as they fly, the breath
  const je = F.people.find((P) => P.role === 'jester')?.e;
  if (je && !je.dead) {
    const Fr = frameOf(F.jester, je);
    const S = showAt(F.t, Fr);
    if (S.i !== F.show.act) {
      const prev = FEAST.jesterActs[F.show.act];
      F.show.act = S.i;
      w.events.push({ type: 'jesterAct', act: S.act, pos: je.p.slice(), time: w.time });
      // after an act, the hall claps and laughs
      if (prev?.applause) {
        w.events.push({ type: 'applause', pos: je.p.slice(), time: w.time });
        for (const P of F.people) if (P.e.seated) P.react = { anim: (P.k * 7) % 5 === 0 ? 'laughSit' : 'applaudSit', until: F.t + 2.6 + (P.k % 3) * 0.3 };
      }
    }
    je.anim = S.clip;
    je.moving = false;
    F.show.torches = S.torches;
    F.show.poi = S.poi;
    F.show.torchLit = S.torchLit;
    F.show.act_ = S.act;
    for (let k = 0; k < 3; k++) flame(w, F, k, { on: k < S.torchLit && !!S.torches[k], pos: S.torches[k] ? [S.torches[k][0], S.torches[k][1] + 0.12, S.torches[k][2]] : [0, -50, 0], power: 1500, radius: 0.05, height: 0.3 });
    for (let k = 0; k < 2; k++) flame(w, F, 3 + k, { on: !!S.poi[k], pos: S.poi[k] ?? [0, -50, 0], power: 1200, radius: 0.05, height: 0.25 });
    const B = S.breath;
    const was = F.show.breath?.on;
    F.show.breath = B ? { on: true, ...B } : { on: false };
    flame(w, F, 5, B ? { on: true, pos: B.p.slice(), dir: B.dir.slice(), jet: true, power: FEAST.breath.power, radius: FEAST.breath.r0 * 1.4, height: B.len } : { on: false });
    if (B) {
      if (!was) {
        w.events.push({ type: 'fireBreath', pos: B.p.slice(), dir: B.dir.slice(), time: w.time });
        w.noises?.push({ p: B.p.slice(), loud: 10, time: w.time, kind: 'fire' });
        // those near flinch from it
        for (const P of F.people)
          if (P.e.seated && Math.hypot(P.e.p[0] - B.p[0], P.e.p[2] - B.p[2]) < FEAST.breath.flinch) {
            P.react = { anim: 'flinchSit', until: F.t + 1.2 };
            F.flinches = (F.flinches ?? 0) + 1;
          }
      }
      F.lit = (F.lit ?? 0) + breathContact(sim, B, dt);
    }
  }
  // the guests: eating, drinking, talking (each his own pace), reacting to the show
  for (const P of F.people) {
    const e = P.e;
    if (e.dead) continue;
    e.actTask = 'feast';
    if (P.role === 'king') {
      e.anim = P.react && P.react.until > F.t ? (P.react.anim === 'flinchSit' ? 'flinchSit' : 'applaudSit') : 'kingSit';
      continue;
    }
    if (P.role === 'guest' || P.role === 'noble') {
      if (P.react && P.react.until > F.t) e.anim = P.react.anim;
      else e.anim = SEATED[Math.floor((F.t + P.k * 3.7) / 9) % 3];
      continue;
    }
    if (P.role === 'servant') stepServant(F, P, dt);
  }
}

/** A servant: from the door down the aisle to a guest, pours (a jug) or sets down a dish, back to the door for more. */
function stepServant(F, P, dt) {
  const e = P.e;
  if (!F.serve.length) return;
  P.mode ??= 'out';
  if (P.wait > 0) {
    P.wait -= dt;
    e.moving = false;
    e.anim = P.mode === 'pour' ? 'pourWine' : 'idle';
    return;
  }
  const s = F.serve[P.target % F.serve.length];
  if (P.mode === 'pour') {
    P.mode = 'back';
    P.i = 0;
  }
  if (!P.route || P.i == null) {
    const out = [F.door, F.aisle, [s[0], F.aisle[1], F.aisle[2]], [s[0], s[1], s[2]]];
    P.route = P.mode === 'back' ? out.slice().reverse() : out;
    P.i = 0;
  }
  const q = P.route[P.i + 1];
  const dx = q[0] - e.p[0], dz = q[2] - e.p[2];
  const d = Math.hypot(dx, dz);
  const v = 1.1;
  if (d <= v * dt + 0.02) {
    e.p = [q[0], e.p[1], q[2]];
    P.i++;
    if (P.i >= P.route.length - 1) {
      P.route = null;
      P.i = null;
      if (P.mode === 'out') {
        // at the table: turned to it, pouring or setting the dish down
        P.mode = 'pour';
        P.wait = 2.6;
        e.yaw = Math.atan2(s[3], s[4]);
      } else {
        P.mode = 'out';
        P.target += 2;
        P.wait = 1.5;
      }
    }
    return;
  }
  e.p = [e.p[0] + (dx / d) * v * dt, e.p[1], e.p[2] + (dz / d) * v * dt];
  e.yaw = Math.atan2(dx, dz);
  e.moving = true;
  e.speed = v;
  e.anim = 'carryDish';
}

/** Each step (sim/simulation.js motionStep): the feasts: started at dusk, the hall's people, the show. */
export function stepFeasts(sim, dt) {
  const w = sim.world;
  for (const F of w.feasts ?? []) {
    F.state ??= 'waiting';
    if (F.state === 'waiting' && !F.stopped && feastTime(timeOf(sim).hour)) startFeast(w, F);
    if (F.state === 'on') stepFeastOn(sim, F, dt);
  }
}
