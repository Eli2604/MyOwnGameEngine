import { G as GRAV, RHO_SEA, makeHold, holdWater, stepFlood } from '../sim/buoyancy.js';
import { SUB, subLayout, insideHull } from './subLayout.js';
import { makeSubModel, makeSubBody, stepSub, subToWorld, worldToSub, mulv, mulvT } from './subDynamics.js';

/**
 * The submarine (src/sub/subLayout.js her shape and decks; src/sub/subDynamics.js her hull in the
 * sea): her tanks, her screws, her planes and rudder, her helmsman, her tubes, her damage.
 *
 * The tanks (m³ of water in each; her frame's places: subDynamics makeSubModel):
 *  - the main ballast tanks (fore, the saddle tanks amidships, aft): open to the sea at the bottom,
 *    vents on top. Vents open, the sea comes in as the air goes out of them (as fast as the head of
 *    water over them drives it: ~20 s to flood surfaced, 12 in a crash dive); blowing, the air
 *    bank's compressed air drives the water out (its free volume × the sea's pressure there: what
 *    is 1 m³ at the surface is a tenth of that at 90 m; an emergency blow empties the bank fast);
 *    at the surface the low-pressure blower finishes the job without the bank;
 *  - the regulating tank (her trim: neutral at depth) and the trim tanks fore and aft (level), by
 *    the pumps (0.06 m³/s); the negative tank, flooded for a crash dive and blown at 25 m.
 * Each tank's water is a weight at the tank (and mass she carries).
 *
 * The screws: surfaced the diesels (1.2 MW: ~17 knots), dived the motors on the battery (0.25 MW at
 * the most: ~8 knots, the battery running down); thrust = power / speed through the water, capped.
 * Ahead and astern (throttle −1..1, the telegraph), the shafts' turning for the drawing.
 *
 * The helmsman and the planesmen (orders: order(kind, arg)):
 *  - course (rad of yaw, or degrees as the frigate's cruise: the way she goes, (cos c, sin c) in x, z):
 *    the rudder to it, the swing checked;
 *  - speed (m/s): the telegraph;
 *  - depth (her keel's, m): the stern planes to a pitch for the depth (bow down to go deeper, up to
 *    come up, ±8°), the bow planes on the depth itself, the regulating tank pumped to neutral
 *    (at a crawl, where the planes do nothing, it is what holds her: hovering), the trim tanks
 *    levelling her;
 *  - dive (to a depth): the bridge cleared, the hatches shut, the vents opened;
 *  - periscope: to 14 m (the periscope's head a metre and a half over the sea);
 *  - surface: vents shut, the tanks blown, planes to rise; at the surface the blower, the hatches open;
 *  - crash: the bridge cleared in seconds, every vent open and the negative tank flooded, full dive
 *    on both planes, ahead full; levelled off at the depth ordered (45 m), the negative tank blown;
 *  - emergencyBlow: every tank blown with the bank's air at once, full rise, ahead flank.
 *  - manual: the player's hand on the rudder, the planes, the telegraph, the vents and the blow
 *    (walk/subHelm.js): the helmsman lets go of what is set by hand.
 *
 * Her damage: past her test depth (200 m) the hull works (creaks; its soundness taken by the
 * excess), at crush depth (260 m, less for a damaged hull) it gives way and the sea floods her in
 * seconds. Holes (a torpedo, a near miss) let the sea in at Cd·A·√(2·g·depth); the pumps take
 * 0.05 m³/s; the water is a weight low in her. She goes down when it is more than she can blow.
 *
 * Her tubes: fire(id, aim) → a torpedo for the world (src/sub/torpedo.js), launched by compressed
 * air (a burst of bubbles at the muzzle); reloaded from the racks by her torpedomen (40 s a tube).
 */
export const SUB_SIM = {
  vent: 20, // s: the main ballast flooded (vents open, surfaced)
  ventCrash: 12,
  blowFree: 10, // m³/s of free air: a normal blow
  blowEmergency: 30,
  lpBlower: 1.2, // m³/s of water: the blower at the surface
  airBank: 1600, // m³ of free air in the flasks
  pump: 0.06, // m³/s
  diesel: 1.2e6, // W
  motor: 0.25e6,
  battery: 3600, // kWh
  tubeReload: 40, // s
  hatchTime: 3,
  hatchCrash: 1.2,
  rudderRate: 0.09, // rad/s
  planeRate: 0.1,
  maxRudder: 0.6,
  maxPlanes: 0.42,
  periscopeDepth: 14,
  crashDepth: 45,
  leakCd: 0.6,
  drain: 0.05,
};

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const towards = (v, to, r) => (Math.abs(to - v) <= r ? to : v + Math.sign(to - v) * r);

export class Submarine {
  constructor(o = {}) {
    this.L = subLayout();
    this.H = makeSubModel();
    this.level = o.level ?? 0;
    this.name = o.name ?? 'submarine';
    this.nation = o.nation ?? 'britain';
    const depth = o.depth ?? 0;
    const surfaced = depth <= SUB.draught + 0.5;
    this.body = makeSubBody(this.H, { x: o.x ?? 0, z: o.z ?? 0, level: this.level, yaw: o.yaw ?? 0, depth });
    const T = this.H.tanks;
    this.tank = {};
    for (const [k, t] of Object.entries(T)) this.tank[k] = t.kind === 'mbt' ? (surfaced ? 0 : t.cap) : t.base ?? 0;
    this.air = SUB_SIM.airBank;
    this.battery = SUB_SIM.battery;
    this.valves = { vents: !surfaced ? false : false, blow: 0, lp: false, negFlood: false, negBlow: false, ventRate: SUB_SIM.vent };
    // what is set (the order) and where it is (the blades move at their rates)
    this.ctl = { throttle: 0, rudder: 0, bow: 0, stern: 0 };
    this.set = { throttle: 0, rudder: 0, bow: 0, stern: 0 };
    this.manual = { rudder: false, planes: false, throttle: false, ballast: false };
    this.auto = { course: o.yaw ?? null, speed: o.speed ?? 0, depth: surfaced ? null : depth };
    this.state = surfaced ? 'surfaced' : 'submerged';
    this.seq = null; // the order under way: { kind, t, ... }
    this.hatch = { bridge: surfaced ? 1 : 0, fore: 0, aft: 0 };
    this.hatchWant = { bridge: surfaced, fore: false, aft: false };
    this.damage = { hull: 1, leaks: [], flood: 0, floodX: 0, creak: 0, crushed: false, sunk: false, hits: 0 };
    this.tubes = this.L.tubes.map((t) => ({ id: t.id, def: t, loaded: true, door: 0, reload: null, fired: 0 }));
    this.racks = { fore: o.reloads?.fore ?? 8, aft: o.reloads?.aft ?? 1 };
    this.shaft = 0; // rad: the screws turned
    this.t = 0;
    this.fx = []; // what she does that is seen or heard: { kind, p, ... id }
    this.fxId = 0;
    this.log = [];
    this.trimAvg = 0;
    this.plAvg = 0;
    this.out = []; // torpedoes fired this step (the world takes them: src/sub/subWorld.js)
    this.u = 0;
  }

  // ------------------------------------------------------------------ where she is

  toWorld(p, o) {
    return subToWorld(this.H, this.body, p, o);
  }
  toShip(p, o) {
    return worldToSub(this.H, this.body, p, o);
  }
  /** Her frame's origin and rotation (for her drawing and her decks). */
  pose() {
    return { p: this.toWorld([0, 0, 0]), R: this.body.R };
  }
  /** Her keel's depth under the still level (m; ~5 surfaced). */
  depth() {
    return this.level - this.toWorld([0, SUB.AXIS - SUB.Cdown, 0])[1];
  }
  /** Her heading as a course (rad: the way she goes, (cos c, sin c) in x, z). */
  course() {
    return wrap(-this.body.yaw);
  }
  /** Her speed through the water, ahead (m/s). */
  speed() {
    return this.u;
  }
  /** Is she on the surface (her tanks blown, her deck out)? */
  surfaced() {
    return this.state === 'surfaced';
  }
  /** Is the world point p inside her dry spaces (her pressure hull, the conning tower)? */
  dryAt(p) {
    if (this.damage.sunk) return false;
    const q = this.toShip(p);
    // (flooded to above it: the water's level inside, rising from her bilge)
    if (this.damage.flood > 1 && q[1] < this.floodLevel()) return false;
    return insideHull(q, -0.05);
  }
  /** The flood water's level inside her (her frame's y). */
  floodLevel() {
    const f = this.damage.flood;
    if (f <= 0) return -Infinity;
    // (the pressure hull's volume ~1 350 m³ over its 6 m of height: roughly by the area at each level)
    return SUB.AXIS - SUB.RP + Math.min(2 * SUB.RP, (f / 1350) * 2 * SUB.RP * 1.15);
  }

  say(text) {
    this.log.push({ t: this.t, text });
    if (this.log.length > 40) this.log.shift();
    this.emit({ kind: 'say', text });
  }
  emit(e) {
    e.id = ++this.fxId;
    e.t = this.t;
    this.fx.push(e);
    if (this.fx.length > 64) this.fx.shift();
    return e;
  }

  // ------------------------------------------------------------------ orders

  /**
   * An order to her: 'course' (deg, as cruise), 'heading' (rad of yaw), 'speed' (m/s), 'depth' (m of
   * keel), 'dive' (m, default periscope depth), 'periscope', 'surface', 'crash' (m), 'emergencyBlow',
   * 'stop', 'hold' (stopped where she is, at her depth). Returns a word on how it is taken.
   */
  order(kind, arg = null) {
    const S = SUB_SIM;
    const A = this.auto;
    switch (kind) {
      case 'course':
        A.course = -((arg ?? 0) * Math.PI) / 180;
        this.manual.rudder = false;
        return `course ${Math.round(arg)}`;
      case 'heading':
        A.course = arg;
        this.manual.rudder = false;
        return 'heading';
      case 'speed':
        A.speed = arg;
        this.manual.throttle = false;
        return `speed ${arg}`;
      case 'stop':
        A.speed = 0;
        this.manual.throttle = false;
        return 'all stop';
      case 'depth':
        if (this.state === 'surfaced' || this.seq?.kind === 'surface') return this.order('dive', arg);
        A.depth = clamp(arg, SUB.draught + 3, 400);
        this.manual.planes = false;
        return `depth ${Math.round(A.depth)} m`;
      case 'periscope':
        return this.order(this.state === 'surfaced' || this.seq?.kind === 'surface' ? 'dive' : 'depth', S.periscopeDepth);
      case 'dive': {
        const D = clamp(arg ?? S.periscopeDepth, SUB.draught + 3, 400);
        this.seq = { kind: 'dive', t: 0, depth: D, stage: 'clear' };
        this.manual.planes = this.manual.ballast = false;
        this.say(`dive, dive: make your depth ${Math.round(D)} m`);
        return 'diving';
      }
      case 'crash': {
        const D = clamp(arg ?? S.crashDepth, 20, 400);
        this.seq = { kind: 'crash', t: 0, depth: D, stage: 'clear' };
        this.manual.planes = this.manual.ballast = this.manual.throttle = false;
        this.say(`crash dive! flood all main ballast, ${Math.round(D)} m`);
        return 'crash dive';
      }
      case 'surface':
        this.seq = { kind: 'surface', t: 0, stage: 'blow' };
        this.manual.planes = this.manual.ballast = false;
        this.say('surface: blow main ballast');
        return 'surfacing';
      case 'emergencyBlow':
        this.seq = { kind: 'emergency', t: 0, stage: 'blow' };
        this.manual.planes = this.manual.ballast = this.manual.throttle = false;
        this.say('emergency blow! all main ballast, full rise');
        return 'emergency blow';
      case 'hold':
        A.speed = 0;
        A.course = this.body.yaw;
        if (this.state !== 'surfaced') A.depth = Math.max(SUB.draught + 3, this.depth());
        return 'holding';
      default:
        throw new Error(`submarine: no such order: ${kind}`);
    }
  }

  // ------------------------------------------------------------------ one step

  /**
   * One step. env: { waves (a spectrum) | null, t, current: [vx, vz], floor(x, z) (the bed's height), eye }.
   */
  step(dt, env = {}) {
    if (!(dt > 0) || this.damage.sunk) return;
    this.t += dt;
    const b = this.body;
    const d = this.depth();
    // her way (the last step's), her depth rate
    const ub = mulvT(b.R, [b.vx - (env.current?.[0] ?? 0), b.vy, b.vz - (env.current?.[1] ?? 0)]);
    this.u = ub[0];
    const ddot = -b.vy;
    this.sequence(dt, d);
    this.helmsman(dt, d, ddot);
    this.tanks(dt, d);
    this.hatches(dt);
    this.machinery(dt, d);
    this.tubesStep(dt);
    this.hull(dt, d);
    // the blades to where they are set
    const S = SUB_SIM;
    const c = this.ctl, s = this.set;
    c.rudder = towards(c.rudder, clamp(s.rudder, -S.maxRudder, S.maxRudder), S.rudderRate * dt);
    c.bow = towards(c.bow, clamp(s.bow, -S.maxPlanes, S.maxPlanes), S.planeRate * dt);
    c.stern = towards(c.stern, clamp(s.stern, -S.maxPlanes, S.maxPlanes), S.planeRate * dt);
    c.throttle = towards(c.throttle, clamp(s.throttle, -1, 1), 0.35 * dt);
    const thrust = this.thrust();
    this.shaft += dt * c.throttle * (this.state === 'surfaced' ? 30 : 18);
    const H = this.H;
    const loads = this.loads();
    const floor = env.floor;
    const self = this;
    stepSub(H, b, dt, { level: this.level, waves: env.waves ?? null, t: env.t ?? this.t, current: env.current ?? null, rudder: c.rudder, bow: c.bow, stern: c.stern, thrust }, (bb, h) => self.external(bb, h, loads, floor));
    if (!Number.isFinite(b.X + b.Y + b.Z + b.yaw + b.roll + b.pitch + b.vx + b.vy + b.vz + b.wr + b.wy + b.wp)) this.unNaN();
    // surfaced or dived (by the tanks and where she is)
    const mbt = this.mbtShare();
    const dd = this.depth();
    if (this.state === 'surfaced' && dd > SUB.draught + 2.5) this.state = 'submerged';
    else if (this.state !== 'surfaced' && mbt < 0.08 && dd < SUB.draught + 1.2) {
      this.state = 'surfaced';
      this.say('surfaced');
      this.emit({ kind: 'surfaced', p: this.toWorld([0, 0, 0]) });
    }
  }

  /** The main ballast's share flooded (0 blown, 1 full). */
  mbtShare() {
    const T = this.H.tanks;
    return (this.tank.mbtFore + this.tank.mbtMid + this.tank.mbtAft) / (T.mbtFore.cap + T.mbtMid.cap + T.mbtAft.cap);
  }

  /** The order under way: its stages. */
  sequence(dt, d) {
    const q = this.seq;
    if (!q) return;
    const S = SUB_SIM;
    const V = this.valves;
    const A = this.auto;
    q.t += dt;
    if (q.kind === 'dive' || q.kind === 'crash') {
      const crash = q.kind === 'crash';
      if (q.stage === 'clear') {
        // clear the bridge: the hatches shut (men below first: src/sub/subCrew.js)
        for (const k of Object.keys(this.hatchWant)) this.hatchWant[k] = false;
        this.clearing = crash ? 'crash' : 'dive';
        const shut = Object.values(this.hatch).every((h) => h <= 0.01) && !this.crewTopside;
        if (shut || q.t > (crash ? 6 : 20)) {
          if (!shut) for (const k of Object.keys(this.hatch)) this.hatch[k] = 0;
          q.stage = 'flood';
          this.clearing = null;
          V.vents = true;
          V.ventRate = crash ? S.ventCrash : S.vent;
          V.blow = 0;
          V.lp = false;
          if (crash) V.negFlood = true;
          this.say(crash ? 'vents open, negative flooded, full dive' : 'open main vents');
        }
      }
      if (q.stage === 'flood' || q.stage === 'level') {
        A.depth = q.depth;
        if (crash) {
          this.set.throttle = 1;
          A.speed = null;
        } else if (A.speed == null || A.speed < 2.5) A.speed = Math.max(A.speed ?? 0, 3);
        if (this.mbtShare() > 0.999) V.vents = false;
        if (crash && d > 25 && this.tank.negative > 0.2) {
          V.negFlood = false;
          V.negBlow = true;
          if (q.stage !== 'level') this.say('blow negative to the mark');
          q.stage = 'level';
        }
        if (!crash && this.mbtShare() > 0.999) q.stage = 'level';
        if (q.stage === 'level' && Math.abs(d - q.depth) < 3 && Math.abs(this.body.vy) < 0.25 && !V.vents && this.tank.negative < 0.2) {
          V.negBlow = false;
          this.seq = null;
          if (crash) A.speed = 2.5;
          this.say(`at ${Math.round(q.depth)} m`);
        }
      }
    } else if (q.kind === 'surface' || q.kind === 'emergency') {
      const em = q.kind === 'emergency';
      V.vents = false;
      V.negFlood = false;
      A.depth = 0;
      if (em) {
        this.set.throttle = 1;
        A.speed = null;
      }
      const near = d < SUB.draught + 3;
      if (!near) {
        V.blow = this.air > 1 ? (em ? 2 : 1) : 0;
        V.lp = false;
        if (this.tank.negative > 0.05) V.negBlow = true;
      } else {
        // at the surface: the blower finishes it (no air spent)
        V.blow = em && this.mbtShare() > 0.5 ? 2 : 0;
        V.lp = true;
      }
      if (this.state === 'surfaced' && this.mbtShare() < 0.03) {
        V.lp = false;
        V.blow = 0;
        V.negBlow = false;
        this.seq = null;
        A.depth = null;
        if (em) A.speed = 3;
        this.hatchWant.bridge = true;
      }
    }
  }

  /** The helmsman and the planesmen: course, speed, depth (what is not set by hand). */
  helmsman(dt, d, ddot) {
    const S = SUB_SIM;
    const A = this.auto;
    const b = this.body;
    const s = this.set;
    // the rudder to her course, the swing checked
    if (!this.manual.rudder && A.course != null) {
      const e = wrap(A.course - b.yaw);
      s.rudder = clamp(2.2 * e - 14 * b.wy, -S.maxRudder, S.maxRudder);
    }
    // the telegraph for her speed (a feed-forward and a correction, kept)
    if (!this.manual.throttle && A.speed != null) {
      const vmax = this.state === 'surfaced' ? 8.8 : 4.3;
      const ff = Math.sign(A.speed) * Math.min(1, (Math.abs(A.speed) / vmax) ** 2.2);
      this.spI = clamp((this.spI ?? 0) + (A.speed - this.u) * 0.06 * dt, -0.5, 0.5);
      if (A.speed === 0) this.spI = 0;
      s.throttle = clamp(ff + 0.35 * (A.speed - this.u) + this.spI, -1, 1);
      if (A.speed === 0 && Math.abs(this.u) < 0.15) s.throttle = 0;
    }
    // depth: the planes (and at a crawl the regulating tank)
    const q = this.seq;
    const crash = q?.kind === 'crash' && q.stage !== 'level';
    const up = q?.kind === 'surface' || q?.kind === 'emergency';
    if (!this.manual.planes) {
      if (crash && d < q.depth - 8) {
        s.bow = -S.maxPlanes;
        s.stern = clamp(1.6 * (-0.2 - b.pitch) - 8 * b.wp, -S.maxPlanes, S.maxPlanes);
      } else if (up) {
        const em = q.kind === 'emergency';
        const th = em ? 0.2 : 0.07;
        s.bow = this.state === 'surfaced' ? 0 : em ? S.maxPlanes : 0.25;
        s.stern = this.state === 'surfaced' ? 0 : clamp(2.0 * (th - b.pitch) - 8 * b.wp, -S.maxPlanes, S.maxPlanes);
      } else if (A.depth != null && this.state !== 'surfaced') {
        const err = d - A.depth;
        const thMax = 0.15;
        // (the rate she should be going down at for where she is; the pitch that gives it)
        const rWant = clamp(-0.045 * err, -0.9, 0.9);
        const th = clamp(-0.3 * (rWant - ddot), -thMax, thMax);
        this.thStar = th;
        // (the planes' effect falls with the square of her way: more of them at a crawl)
        const g = clamp(2.2 / Math.max(0.8, Math.abs(this.u)), 0.5, 2.5);
        s.stern = clamp(g * (4.0 * (th - b.pitch) - 16 * b.wp), -S.maxPlanes, S.maxPlanes);
        s.bow = clamp(g * 0.9 * -(rWant - ddot), -S.maxPlanes, S.maxPlanes);
      } else {
        s.bow = 0;
        s.stern = 0;
      }
    }
    this.ddot = ddot;
  }

  /** The tanks for dt: vents, blowing, the blower, the pumps. */
  tanks(dt, d) {
    const S = SUB_SIM;
    const V = this.valves;
    const T = this.H.tanks;
    const tk = this.tank;
    for (const k of ['mbtFore', 'mbtMid', 'mbtAft']) {
      const cap = T[k].cap;
      const p = this.toWorld(T[k].at);
      // the head of sea over the tank's middle: what drives the water in when the vents are open, and what the air must push against
      const head = this.level - p[1];
      if (V.vents && head > 0 && !this.manual.blowing) tk[k] = Math.min(cap, tk[k] + (cap / V.ventRate) * Math.min(1.4, Math.sqrt(Math.max(0, head) / 2)) * dt);
      if (V.blow > 0 && this.air > 0) {
        const free = (V.blow > 1 ? S.blowEmergency : S.blowFree) * (cap / this.mbtCap()) * dt;
        const atm = 1 + Math.max(0, head) / 10.1;
        const water = Math.min(tk[k], free / atm);
        tk[k] -= water;
        this.air = Math.max(0, this.air - water * atm);
      }
      if (V.lp && head < 3.5) tk[k] = Math.max(0, tk[k] - S.lpBlower * (cap / this.mbtCap()) * dt);
      // (out of the sea, an open vent: what is in it drains out of the floods)
      if (head < -0.5 && !V.vents) tk[k] = Math.max(0, tk[k] - 0.5 * dt);
    }
    // the negative tank: flooded fast through its big valve, blown with HP air
    {
      const p = this.toWorld(T.negative.at);
      const head = this.level - p[1];
      if (V.negFlood && head > 0) tk.negative = Math.min(T.negative.cap, tk.negative + 1.6 * dt);
      if (V.negBlow && this.air > 0) {
        const atm = 1 + Math.max(0, head) / 10.1;
        const water = Math.min(tk.negative, (4 / atm) * dt);
        tk.negative -= water;
        this.air = Math.max(0, this.air - water * atm);
        if (tk.negative <= 0.001) V.negBlow = false;
      }
    }
    // the pumps: the regulating tank to neutral, the trim tanks to level her (submerged, depth-keeping)
    const dived = this.state !== 'surfaced' && (!this.seq || (this.seq.stage === 'level' && !this.valves.vents));
    if (dived && !this.manual.ballast && this.auto.depth != null) {
      // her trim: neutral by what she weighs and what she displaces (the trim officer's sums)
      const net = this.netBuoyancy(); // m³: + light
      const err = d - this.auto.depth;
      const slow = Math.abs(this.u) < 1.6 ? 1 : 0.25;
      const hov = slow * clamp(-0.012 * err - 0.25 * (this.ddot ?? 0), -0.05, 0.05);
      const rate = clamp(net / 6 + hov, -S.pump, S.pump);
      tk.regulating = clamp(tk.regulating + rate * dt, 0, T.regulating.cap);
      // level: the stern planes' work over time (a steady rise wanted: water aft), and her pitch at a crawl
      this.trimAvg += (this.ctl.stern - this.trimAvg) * Math.min(1, dt / 40);
      const steady = Math.abs(err) < 2.5 ? 1 : 0;
      const want = (slow > 0.5 ? clamp(-1.5 * (this.body.pitch - (this.thStar ?? 0)), -1, 1) * 0.04 : 0) + steady * clamp(this.trimAvg * 0.08, -0.012, 0.012);
      const r = clamp(want, -S.pump, S.pump) * dt;
      // (+: water forward to aft)
      const m = clamp(r, -tk.trimAft, tk.trimFore);
      const m2 = clamp(m, tk.trimAft - T.trimAft.cap, T.trimFore.cap - tk.trimFore);
      tk.trimFore -= m2;
      tk.trimAft += m2;
    }
    // the bank charged again at the surface by the compressors
    if (this.state === 'surfaced') this.air = Math.min(S.airBank, this.air + 1.5 * dt);
  }
  mbtCap() {
    const T = this.H.tanks;
    return T.mbtFore.cap + T.mbtMid.cap + T.mbtAft.cap;
  }

  /** What she would weigh less what she displaces dived (m³ of sea: + light), her planes apart. */
  netBuoyancy() {
    const H = this.H;
    let water = 0;
    for (const v of Object.values(this.tank)) water += v;
    return H.Ve - H.Mdry / RHO_SEA - water - this.damage.flood;
  }

  /** The hatches open and shut as wanted (none open with the sea over them). */
  hatches(dt) {
    const S = SUB_SIM;
    for (const k of Object.keys(this.hatch)) {
      const H = this.L.hatches.find((h) => h.id === k);
      const top = this.toWorld(H.at)[1];
      const held = (this.hatchHold?.[k] ?? -1) > this.t;
      const want = (this.hatchWant[k] || held) && top > this.level + 0.4 && !this.clearing;
      const rate = 1 / (this.clearing === 'crash' ? S.hatchCrash : S.hatchTime);
      this.hatch[k] = towards(this.hatch[k], want ? 1 : 0, rate * dt);
      // (an open hatch under the sea: it floods her)
      if (this.hatch[k] > 0.2 && top < this.level - 0.2) {
        this.damage.flood += 0.8 * this.hatch[k] * dt;
        this.damage.floodX = H.at[0];
      }
    }
  }

  /** The screws' thrust (N) by the telegraph and what drives them; the battery. */
  thrust() {
    const S = SUB_SIM;
    const c = this.ctl.throttle;
    if (Math.abs(c) < 0.01) return 0;
    const diesel = this.state === 'surfaced' && this.depth() < SUB.draught + 1.5;
    const P = (diesel ? S.diesel : this.battery > 1 ? S.motor : 0) * Math.abs(c) * (c < 0 ? 0.6 : 1);
    const T = P / Math.max(Math.abs(this.u), 1.2);
    return Math.sign(c) * Math.min(T, (diesel ? S.diesel : S.motor) / 1.2) * 0.7;
  }

  machinery(dt) {
    const S = SUB_SIM;
    const c = Math.abs(this.ctl.throttle);
    if (this.state === 'surfaced') this.battery = Math.min(S.battery, this.battery + (60 * dt) / 3600 * 10);
    else this.battery = Math.max(0, this.battery - (S.motor * c * 0.001 * dt) / 3600);
  }

  /** The tubes: their doors, the reloads. */
  tubesStep(dt) {
    for (const tb of this.tubes) {
      tb.door = towards(tb.door, tb.doorWant ? 1 : 0, dt / 1.5);
      if (tb.doorT != null && (tb.doorT -= dt) <= 0) {
        tb.doorWant = false;
        tb.doorT = null;
      }
      if (tb.reload) {
        // (her torpedomen at the chain falls: as fast as there are men at it)
        const men = this.crewAt?.(tb.def.rack === 'aft' ? 'torpedoAft' : 'torpedoFore') ?? 4;
        tb.reload.t += dt * Math.min(1, 0.25 + men / 4);
        if (tb.reload.t >= tb.reload.T) {
          tb.reload = null;
          tb.loaded = true;
          this.say(`tube ${tb.id} reloaded`);
        }
      } else if (!tb.loaded && this.racks[tb.def.rack] > 0 && tb.door < 0.05) {
        this.racks[tb.def.rack]--;
        tb.reload = { t: 0, T: SUB_SIM.tubeReload, slot: this.racks[tb.def.rack] };
      }
    }
  }

  /**
   * Fire a tube. aim: { course (rad of yaw for the gyro) | bearing (deg as cruise), depth (m),
   * speed (m/s), homing (true: it searches for a target ahead of it), target (its owner: for the
   * log) }. Returns the torpedo's spec (the world launches it), or null with a reason in this.why.
   */
  fire(id, aim = {}) {
    const tb = typeof id === 'number' ? this.tubes[id] : this.tubes.find((t) => t.id === id);
    if (!tb) return (this.why = 'no such tube'), null;
    if (!tb.loaded) return (this.why = `tube ${tb.id} not loaded`), null;
    if (this.depth() > 120) return (this.why = 'too deep to fire'), null;
    tb.loaded = false;
    tb.fired++;
    tb.doorWant = true;
    tb.doorT = 3;
    const muzzle = this.toWorld(tb.def.muzzle);
    const dirS = tb.def.dir;
    const dir = mulv(this.body.R, dirS);
    const v0 = 11; // m/s: the air's push out of the tube
    const b = this.body;
    const course = aim.course != null ? aim.course : aim.bearing != null ? -((aim.bearing * Math.PI) / 180) : b.yaw + (dirS[0] < 0 ? Math.PI : 0);
    const spec = {
      p: muzzle,
      v: [b.vx + dir[0] * v0, b.vy + dir[1] * v0, b.vz + dir[2] * v0],
      yaw: b.yaw + (dirS[0] < 0 ? Math.PI : 0),
      course,
      depth: aim.depth ?? 4,
      speed: aim.speed ?? 20,
      homing: !!aim.homing,
      at: aim.at ?? null,
      target: aim.target ?? null,
      from: this,
      tube: tb.id,
    };
    this.out.push(spec);
    // the compressed air's burst at the muzzle (and a kick back on her)
    this.emit({ kind: 'launch', p: muzzle, dir, tube: tb.id });
    const J = 1500 * v0;
    b.vx -= (dir[0] * J) / this.H.Mfull;
    b.vz -= (dir[2] * J) / this.H.Mfull;
    this.say(`fire ${tb.id}!`);
    return spec;
  }

  /** The tubes ready: their ids (forward or aft: 'bow' | 'stern' | null both). */
  ready(end = null) {
    return this.tubes.filter((t) => t.loaded && (!end || t.id.startsWith(end))).map((t) => t.id);
  }

  /** Her hull at depth and its holes: the water coming in, the pumps, crush depth. */
  hull(dt, d) {
    const D = this.damage;
    const S = SUB_SIM;
    const test = SUB.testDepth, crush = SUB.crushDepth * (0.55 + 0.45 * D.hull);
    if (d > test && !D.crushed) {
      const x = (d - test) / Math.max(1, crush - test);
      D.hull = Math.max(0, D.hull - 0.012 * x * x * dt);
      D.creak += dt * (0.5 + 2 * x);
      if (D.creak > 4) {
        D.creak = 0;
        this.emit({ kind: 'creak', p: this.toWorld([0, SUB.AXIS, 0]), depth: d });
      }
    }
    if (d > crush && !D.crushed) {
      D.crushed = true;
      D.hull = 0;
      D.leaks.push({ q: [4, SUB.AXIS, 0], A: 2.5 }, { q: [-12, SUB.AXIS, 0], A: 2.0 });
      this.say(`the hull gives way at ${Math.round(d)} m`);
      this.emit({ kind: 'implosion', p: this.toWorld([0, SUB.AXIS, 0]), depth: d });
    }
    // the sea through the holes: the engine's flooding (sim/buoyancy.js stepFlood: her leaks as
    // holes, Torricelli by the sea's head over each, the water lying in her pressure hull as she
    // lies, her pumps against it)
    if (!D.leaks.length && !(D.flood > 0)) return void (D.inflow = 0);
    const h = this.floodHold();
    holdWater(h, D.flood);
    const pump = D.flood > 0 && !D.crushed && D.hull > 0.15 ? S.drain : 0;
    stepFlood(h, dt, {
      toWorld: (q) => this.toWorld(q),
      R: this.body.R,
      surface: () => this.level,
      holes: D.leaks.map((Lk) => ({ p: Lk.q, area: (Lk.A * S.leakCd) / 0.62 })),
      pump,
    });
    D.flood = h.total;
    if (D.flood > 0) D.floodX = h.at[0];
    D.inflow = h.inflow;
  }

  /** Her pressure hull as the engine's hold (sim/buoyancy.js makeHold): her cells inside it, ~1 350 m³ open. */
  floodHold() {
    if (this._hold) return this._hold;
    const c = this.H.cells;
    const q = [0, 0, 0];
    let inV = 0;
    for (let i = 0; i < c.n; i++) {
      q[0] = c.x[i];
      q[1] = c.y[i];
      q[2] = c.z[i];
      if (insideHull(q, 0)) inV += c.v[i];
    }
    // (what is open of it: her machinery, tanks, stores and the men's spaces take the rest)
    const share = Math.min(1, 1350 / Math.max(1, inV));
    this._hold = makeHold(c, { open: (x, y, z) => ((q[0] = x), (q[1] = y), (q[2] = z), insideHull(q, 0) ? share : 0), dx: this.H.D.dx ?? 1, dy: this.H.D.dy ?? 0.5, dz: 1 });
    return this._hold;
  }

  /** The water she carries as weights: [{ at (her frame), m (kg) }]. */
  loads() {
    const T = this.H.tanks;
    const out = [];
    for (const [k, v] of Object.entries(this.tank)) if (v > 1e-4) out.push({ at: T[k].at, m: v * RHO_SEA });
    const D = this.damage;
    // (where it lies in her: the engine's hold, stepFlood)
    if (D.flood > 0) out.push({ at: this._hold?.total > 0 ? this._hold.at.slice() : [clamp(D.floodX * 0.6, -24, 24), SUB.AXIS - 2.0 + Math.min(2, D.flood / 600), 0], m: D.flood * RHO_SEA });
    return out;
  }

  /** The weights' forces and moments (world, about G), the bottom under her, a blow on her. */
  external(b, h, loads, floor) {
    const H = this.H;
    const F = [0, 0, 0], T = [0, 0, 0];
    let mW = 0;
    const R = b.R;
    for (const L of loads) {
      const lx = L.at[0] - H.G[0], ly = L.at[1] - H.G[1], lz = L.at[2] - H.G[2];
      const wx = R[0] * lx + R[1] * ly + R[2] * lz, wz = R[6] * lx + R[7] * ly + R[8] * lz;
      const f = -L.m * GRAV;
      F[1] += f;
      // r × (0, f, 0) = (−z·f, 0, x·f)
      T[0] += -wz * f;
      T[2] += wx * f;
      mW += L.m;
    }
    // the bottom: her keel and the sail's top where they meet it (a spring and a drag; sliding friction)
    if (floor) {
      const pts = [[-26, -3.0], [-10, -5.0], [10, -5.0], [24, -3.8]];
      for (const [x, y] of pts) {
        const p = subToWorld(H, b, [x, y, 0]);
        const f0 = floor(p[0], p[2]);
        const pen = f0 - p[1];
        if (pen <= 0) continue;
        const k = (H.Mfull * GRAV) / 0.6 / 2;
        const vy = b.vy;
        const fy = Math.max(0, k * pen - 0.6 * Math.sqrt(k * H.Mfull) * vy * 0.5);
        const fh = Math.min(fy * 0.4, Math.hypot(b.vx, b.vz) * H.Mfull * 0.5);
        const vl = Math.hypot(b.vx, b.vz) || 1;
        const f = [-(b.vx / vl) * fh, fy, -(b.vz / vl) * fh];
        const r = [p[0] - b.X, p[1] - b.Y, p[2] - b.Z];
        for (let k2 = 0; k2 < 3; k2++) F[k2] += f[k2];
        T[0] += r[1] * f[2] - r[2] * f[1];
        T[1] += r[2] * f[0] - r[0] * f[2];
        T[2] += r[0] * f[1] - r[1] * f[0];
        this.grounded = this.t;
      }
    }
    return { F, T, mWater: mW };
  }

  /** A blow on her (an explosion): an impulse J (N·s, world) at p (world). */
  impulse(p, J) {
    const b = this.body;
    const H = this.H;
    b.vx += J[0] / H.mass.surge;
    b.vy += J[1] / H.mass.heave;
    b.vz += J[2] / H.mass.sway;
    const r = [p[0] - b.X, p[1] - b.Y, p[2] - b.Z];
    const t = [r[1] * J[2] - r[2] * J[1], r[2] * J[0] - r[0] * J[2], r[0] * J[1] - r[1] * J[0]];
    const tb = mulvT(b.R, t);
    b.wr += tb[0] / H.mass.roll;
    b.wy += tb[1] / H.mass.yaw;
    b.wp += tb[2] / H.mass.pitch;
  }

  /** Struck (a torpedo's warhead at p (world), E J): her hull holed there, soundness lost. */
  struck(p, E, near = 0) {
    const D = this.damage;
    const q = this.toShip(p);
    const k = Math.max(0, 1 - near / 18);
    D.hits++;
    D.hull = Math.max(0, D.hull - 0.9 * k);
    const A = 1.6 * k * k + 0.02;
    D.leaks.push({ q: [clamp(q[0], -26, 26), SUB.AXIS - 0.5, 0], A });
    this.say(near > 1 ? `a near miss: ${A.toFixed(2)} m² of holes` : 'torpedo hit!');
    this.emit({ kind: 'struck', p, A });
    const d = [this.body.X - p[0], this.body.Y - p[1], this.body.Z - p[2]];
    const l = Math.hypot(...d) || 1;
    const J = (E / 1.2e9) * 2.0e6 * k;
    this.impulse(p, d.map((v) => (v / l) * J));
  }

  unNaN() {
    const b = this.body;
    for (const k of ['vx', 'vy', 'vz', 'wr', 'wy', 'wp']) if (!Number.isFinite(b[k])) b[k] = 0;
    for (const k of ['roll', 'pitch']) if (!Number.isFinite(b[k])) b[k] = 0;
    if (!Number.isFinite(b.yaw)) b.yaw = 0;
    if (!Number.isFinite(b.X + b.Y + b.Z)) {
      b.X = b.X || 0;
      b.Y = Number.isFinite(b.Y) ? b.Y : this.level;
      b.Z = b.Z || 0;
    }
    this.nanResets = (this.nanResets ?? 0) + 1;
  }
}
