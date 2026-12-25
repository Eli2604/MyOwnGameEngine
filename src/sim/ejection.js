/**
 * Ejection and the parachute, for any jet's pilot (the player: player/flight.js; a flight's pilots:
 * ai/flight.js; the rig: rig/vehicles.js, rig/pilot.js). Pure: plain arrays, no three.js, no
 * Math.random.
 *
 *   ejectionEnvelope({ height, sink, pitch, roll, cockpit })  // { ok, reason, need }
 *     Possible only with time for it: the seat needs height in proportion to the sink rate and
 *     more when the jet is inverted or diving steeply (it fires the pilot towards the ground); a
 *     destroyed cockpit (the pilot hit) cannot eject. A zero-zero seat: level on the ground is fine.
 *
 *   const c = new Chute({ p, v, heading, up });  // fired from the cockpit, `up`: the seat's way out
 *   c.step(dt, { left, right, flare }, wind, ground, env?)  // events: 'separate', 'open', 'land' | 'plf' | 'splashdown', 'released', 'canopyOver'
 *   c.phase   'seat' (rocket) → 'free' (man-seat separation) → 'deploy' (inflating) → 'open'
 *             → 'plf' (parachute landing fall: a roll) → 'landed' | 'afloat' (in the water, the life vest)
 *   c.pose()  what the figure does: seated, eject, tumble, hang, steerLeft, steerRight, flare, plf, stand, float
 *
 * Under the canopy (FEAT-2: sim/parachute.js, its kind from src/files/rules/chutes.json, the pilot's a steerable
 * round): no fixed fall speed; his weight, his body's drag and the canopy's pull in the air (sim/wind.js windAt
 * with its gusts, the air's density by height). Near the eye (env.eye) the canopy is a cloth net of sim/lines.js,
 * its lines and risers cords of the same net on his harness (what pulls him is their tension); far off its
 * filled shape, the same law. It opens from its pack by the air coming past him, breathes, collapses when the
 * air leaves its mouth (a downdraught, on the ground), steady at ~4.5 m/s down and ~3 m/s forward where it
 * points, plus the wind; a toggle pulled turns it (0.9 rad/s open); both (a flare) brake it: more drag and lift
 * for a moment, the sink slowed while his speed lasts. Down, the canopy still on him in the wind fills and drags
 * him ('released' once he has it off: kind.release s); in the water in a light wind it comes down over him
 * ('canopyOver'). c.canopy (its net near: .net, .drawn()), c.shoot(from, d, maxT) (a round through it),
 * c.dragged, c.attached.
 */

import { Canopy, CHUTE_AIR, CHUTE_BODY, airDensity, chuteKind, steadyGlide } from './parachute.js';
import { windAt } from './wind.js';

export const SEAT = { burn: 0.25, accel: 110, separate: 0.7, deployAt: 1.2, inflate: 1.4 };
/** The pilot's round as it flies (sea level, 100 kg; its numbers the kind's: sim/parachute.js steadyGlide): its sink and forward speed (m/s), turn (rad/s), how long a flare holds (s). */
const GL = steadyGlide('round', 100);
export const CANOPY = { sink: GL.sink, forward: GL.forward, turn: chuteKind('round').turn, flareTime: 3 };
const G = 9.81;
const _w = [0, 0, 0], _w2 = [0, 0, 0];

/** Can the pilot get out (and under a canopy) from here? */
export function ejectionEnvelope({ height = 0, sink = 0, pitch = 0, roll = 0, cockpit = 0 } = {}) {
  if (cockpit >= 1) return { ok: false, reason: 'the cockpit is destroyed: the pilot is hit', need: Infinity };
  const inverted = Math.cos(roll) * Math.cos(pitch) < 0;
  // the seat fires along the jet's "up": inverted it fires downwards, so it needs much more height
  const need = 2 + Math.max(0, sink) * 1.6 + (pitch < -0.6 ? 25 * (-pitch - 0.6) : 0) + (inverted ? 60 : Math.abs(Math.sin(roll)) * 20);
  if (height < need) return { ok: false, reason: `too low (${Math.round(height)} m, needs ${Math.round(need)} m)`, need };
  return { ok: true, reason: 'clear', need };
}

export class Chute {
  /** o: { p, v, heading, up (the seat's way out), kind (chutes.json: 'round' the pilot's), mass (kg: him and his kit) }. */
  constructor({ p, v = [0, 0, 0], heading = 0, up = [0, 1, 0], kind = 'round', mass }) {
    this.p = p.slice();
    this.v = v.slice();
    this.up = up.slice();
    this.heading = heading;
    this.phase = 'seat';
    this.t = 0;
    this.flareT = 0;
    this.turn = 0;
    this.sinkAtTouch = 0;
    this.events = [];
    this.K = chuteKind(kind);
    this.mass = mass ?? this.K.payload;
    this.canopy = new Canopy(this.K, { heading });
    this.dragged = false;
    this.groundT = 0;
  }

  get open() {
    return this.phase === 'deploy' || this.phase === 'open';
  }
  get down() {
    return this.phase === 'plf' || this.phase === 'landed' || this.phase === 'afloat';
  }
  /** How open the canopy looks (0..1: the renderer's, breathing). */
  get inflate() {
    return this.canopy.shown;
  }
  set inflate(x) {
    this.canopy.fill = this.canopy.shape = x;
  }
  /** Still on his harness (not released, not cut away). */
  get attached() {
    return this.canopy.attached && this.phase !== 'seat' && this.phase !== 'free';
  }

  /** The air ([x, y, z] m/s) at q: env.windAt, the world's (sim/wind.js windAt with its gusts), or the given wind. */
  airAt(q, out, wind, env) {
    if (env.windAt) return env.windAt(q, out);
    if (env.sim) {
      const A = windAt(env.sim, q[0], q[1], q[2], _w, { gusts: true });
      out[0] = A.vx;
      out[1] = A.vy;
      out[2] = A.vz;
      return out;
    }
    out[0] = wind[0];
    out[1] = 0;
    out[2] = wind[1];
    return out;
  }

  /**
   * @param input { left, right, flare } (booleans, or 0..1)
   * @param wind [wx, wz] m/s (the weather's, when env has no air of its own)
   * @param ground (x, z) → { y, water } under the pilot
   * @param env { eye ([x, y, z]: the canopy's net near it), near (true/false: forced), sim (the world: its air, gusts),
   *   windAt(p, out), rho, solid(x, y, z), snags, capsules }
   */
  step(dt, input = {}, wind = [0, 0], ground = () => ({ y: 0, water: false }), env = {}) {
    const ev = [];
    this.t += dt;
    this._ground = ground;
    const g = ground(this.p[0], this.p[2]);
    const rho = env.rho ?? airDensity(this.p[1]);
    const B = CHUTE_BODY;
    // toggles: one turns; both (a flare) brake
    const tl = +(input.left ?? 0) || 0, tr = +(input.right ?? 0) || 0;
    const both = input.flare ? 1 : Math.min(tl, tr);
    const toggles = [Math.max(tl, both), Math.max(tr, both)];
    if (this.phase === 'seat') {
      // the rocket: out along the seat's way out
      const a = this.t < SEAT.burn ? SEAT.accel : 0;
      for (let k = 0; k < 3; k++) this.v[k] += this.up[k] * a * dt;
      this.v[1] -= G * dt;
      if (this.t > SEAT.separate) {
        this.phase = 'free';
        ev.push('separate');
      }
      this.move(dt);
    } else if (this.phase === 'free') {
      // falling free: gravity and his body's drag in the air
      this.airAt(this.p, _w, wind, env);
      this.bodyDrag(dt, rho, B.freeCdA);
      this.v[1] -= G * dt;
      this.move(dt);
      if (this.t > SEAT.deployAt) {
        // the pack opens: the canopy out behind him on its lines, into the air coming past him
        this.phase = 'deploy';
        this.deployT = this.t;
        this.canopy.axis = this.relAir(wind, env);
        ev.push('open');
      }
    } else if (this.open) {
      this.flying(dt, toggles, both, wind, env, rho);
      if (this.phase === 'deploy' && this.canopy.fill >= 0.9) this.phase = 'open';
    } else if (this.phase === 'plf' || this.phase === 'landed' || this.phase === 'afloat') {
      this.onGround(dt, g, wind, env, rho, ev);
      if (this.phase === 'plf' && this.t - this.landT > 1.2) {
        this.phase = 'landed';
        ev.push('land');
      }
      this.events.push(...ev);
      return ev;
    }
    if (this.p[1] <= g.y) {
      this.p[1] = g.y;
      this.sinkAtTouch = -this.v[1];
      this.v = [0, 0, 0];
      this.landT = this.t;
      if (g.water) {
        this.phase = 'afloat';
        ev.push('splashdown');
      } else if (this.sinkAtTouch > 2.5) {
        this.phase = 'plf';
        ev.push('plf');
      } else {
        this.phase = 'landed';
        ev.push('land');
      }
    }
    this.events.push(...ev);
    return ev;
  }

  move(dt) {
    for (let k = 0; k < 3; k++) this.p[k] += this.v[k] * dt;
  }

  /** His body's drag (CdA m²) for the air _w: v changed. */
  bodyDrag(dt, rho, CdA) {
    const rx = _w[0] - this.v[0], ry = _w[1] - this.v[1], rz = _w[2] - this.v[2];
    const r = Math.hypot(rx, ry, rz);
    const k = (0.5 * rho * CdA * r * dt) / this.mass;
    const f = k / (1 + k);
    this.v[0] += rx * f;
    this.v[1] += ry * f;
    this.v[2] += rz * f;
  }

  /** The air's way relative to him (unit): where a canopy pulled out of its pack goes. */
  relAir(wind, env) {
    this.airAt(this.p, _w, wind, env);
    const r = [_w[0] - this.v[0], _w[1] - this.v[1], _w[2] - this.v[2]];
    const l = Math.hypot(...r);
    return l > 0.5 ? r.map((x) => x / l) : [0, 1, 0];
  }

  /** The canopy's form by the eye: its net near, the filled shape far. */
  lodFor(env) {
    const C = this.canopy, K = this.K;
    let near = env.near;
    if (near == null) {
      const e = env.eye;
      if (!e || !(K.near > 0)) near = false;
      else {
        const d = Math.hypot(this.p[0] - e[0], this.p[1] - e[1], this.p[2] - e[2]);
        near = d < K.near * (C.net ? 1.1 : 1);
      }
    }
    // (a ram-air's net only from its opening: one that opened far off stays the filled shape: FEAT-2 left)
    if (near && !C.net && !K.farOnly && (K.shape !== 'square' || C.fill < 0.05)) C.toNear(() => ({ p: this.p, heading: this.heading, lying: this.down }));
    else if (!near && C.net) C.toFar();
  }

  /** Under the canopy: his weight, his body's drag, the canopy's pull (its net's risers, or the law), the toggles. */
  flying(dt, toggles, brake, wind, env, rho) {
    const C = this.canopy, K = this.K;
    this.lodFor(env);
    const flaring = brake > 0.5;
    this.flareT = flaring ? this.flareT + dt : 0;
    this.turn = toggles[0] - toggles[1];
    if (Math.abs(this.turn) < 0.2) this.turn = 0;
    // the heading: one toggle turns it, as far as it is open
    this.heading += Math.sign(this.turn) * Math.min(1, Math.abs(this.turn)) * K.turn * Math.min(1, C.fill) * dt;
    const n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n;
    const Fn = C.net ? C.F.slice() : null;
    // (its net just made from the filled shape: the shape's pull handed over to the net's)
    const hand = C.net && C.blend < 1 ? 1 - C.blend : 0;
    const q = [0, 0, 0];
    for (let s = 0; s < n; s++) {
      this.airAt(this.p, _w, wind, env);
      this.bodyDrag(h, rho, CHUTE_BODY.CdA);
      let F = Fn;
      if (!F || hand > 0) {
        // the filled shape: the law at the canopy (up its lines), for the air there relative to him
        const L = K.lineLen + K.riser;
        for (let k = 0; k < 3; k++) q[k] = this.p[k] + C.axis[k] * L;
        this.airAt(q, _w2, wind, env);
        const V = [_w2[0] - this.v[0], _w2[1] - this.v[1], _w2[2] - this.v[2]];
        F = !C.attached ? [0, 0, 0] : Fn ? C.farForce(V, rho, this.heading, brake) : C.stepFar(h, V, rho, this.heading, brake);
        // (its pull no more than stops him against the air in the small step)
        const fl = Math.hypot(...F), vl = Math.hypot(...V);
        const lim = (this.mass * vl) / h;
        if (fl > lim) for (let k = 0; k < 3; k++) F[k] *= lim / fl;
        if (Fn) F = F.map((u, k) => u * hand + Fn[k] * (1 - hand));
      }
      for (let k = 0; k < 3; k++) this.v[k] += (F[k] / this.mass) * h;
      this.v[1] -= G * h;
      this.move(h);
    }
    if (C.net) {
      const capsules = [{ a: [this.p[0], this.p[1] - 0.9, this.p[2]], b: [this.p[0], this.p[1] + 0.3, this.p[2]], r: 0.25 }];
      C.stepNear(dt, this.nearCtx(env, rho, toggles, wind, capsules));
    }
  }

  nearCtx(env, rho, toggles, wind, capsules) {
    const gr = env.netGround;
    return {
      windAt: (p, out) => this.airAt(p, out, wind, env),
      rho,
      v: this.v,
      toggles,
      ground: gr ?? ((x, z) => {
        const G = this._ground?.(x, z);
        if (!G) return -Infinity;
        // (in the water: the soaked canopy sinks a little under it)
        return G.water ? G.y - Math.min(1.2, 0.08 * this.groundT) : G.y;
      }),
      solid: env.solid ?? null,
      snags: env.snags ?? [],
      capsules: (env.capsules ?? []).concat(capsules),
      t: this.t,
      // (a pull past CHUTE_AIR.maxG on him: its step has gone wrong; the filled shape takes over)
      maxPull: CHUTE_AIR.maxG * this.mass * G,
    };
  }

  /**
   * Down (on the ground, in the water): the canopy still on him in the wind falls in on itself, or fills
   * and drags him (along the ground against his friction, across the water against its drag) until he gets it
   * off (kind.release s); in the water in a light wind it comes down over him.
   */
  onGround(dt, g, wind, env, rho, ev) {
    const C = this.canopy, K = this.K, B = CHUTE_BODY;
    this.groundT += dt;
    if (C.attached && this.groundT > K.release) {
      C.release();
      ev.push('released');
    }
    // (let go of: its net lies a while, then the filled shape's record only; the filled shape falls in)
    if (!C.attached && C.net && this.groundT > K.release + 20) C.toFar();
    if (!C.attached && !C.net) {
      C.fill = C.shape = C.fill * Math.max(0, 1 - dt);
      this.dragged = false;
      if (this.phase === 'afloat') {
        this.p[0] += wind[0] * 0.05 * dt;
        this.p[2] += wind[1] * 0.05 * dt;
      }
      return;
    }
    this.lodFor(env);
    let F = [0, 0, 0];
    if (C.net) {
      const lying = [{ a: [this.p[0] - 0.6, this.p[1] + 0.2, this.p[2]], b: [this.p[0] + 0.6, this.p[1] + 0.2, this.p[2]], r: 0.25 }];
      F = C.stepNear(dt, this.nearCtx(env, rho, [0, 0], wind, lying));
      if (!C.attached) F = [0, 0, 0];
    } else if (C.attached) {
      const L = K.lineLen + K.riser;
      const q = [this.p[0] + C.axis[0] * L, this.p[1] + C.axis[1] * L, this.p[2] + C.axis[2] * L];
      this.airAt(q, _w2, wind, env);
      const V = [_w2[0] - this.v[0], _w2[1] - this.v[1], _w2[2] - this.v[2]];
      F = C.stepFar(dt, V, rho, this.heading, 0);
      // (on the ground its axis lies down: it cannot hang over him without the air holding it)
      if (C.axis[1] > 0 && C.fill < 0.5) C.axis = [C.axis[0], C.axis[1] * (1 - Math.min(1, dt)), C.axis[2]].map((x, k, a) => x / (Math.hypot(...a) || 1));
    }
    // the canopy over him in the water (a light wind: it falls back on him)
    if (this.phase === 'afloat' && !this.over && this.groundT > 1.5 && Math.hypot(wind[0], wind[1]) < B.overWind && (!C.net || this.canopyOverHim())) {
      this.over = true;
      ev.push('canopyOver');
    }
    const Fh = Math.hypot(F[0], F[2]);
    if (this.phase === 'afloat') {
      // (across the water: its drag on him, ½ρCdA: F = c·v²)
      const v = Fh > 1 ? Math.sqrt(Fh / B.water) : 0;
      this.v = [Fh > 1 ? (F[0] / Fh) * v : 0, 0, Fh > 1 ? (F[2] / Fh) * v : 0];
      this.dragged = v > 0.3;
    } else {
      const N = Math.max(0, this.mass * G - F[1]);
      const hv = Math.hypot(this.v[0], this.v[2]);
      if (Fh > B.mu * N || (hv > 0.05 && Fh > B.muSlide * N)) {
        // (dragged: the pull less his sliding friction)
        const fr = B.muSlide * N;
        const ux = hv > 0.05 ? this.v[0] / hv : F[0] / Fh, uz = hv > 0.05 ? this.v[2] / hv : F[2] / Fh;
        this.v[0] += ((F[0] - fr * ux) / this.mass) * dt;
        this.v[2] += ((F[2] - fr * uz) / this.mass) * dt;
        if (Math.hypot(this.v[0], this.v[2]) < 0.05 && Fh <= B.mu * N) this.v[0] = this.v[2] = 0;
        this.dragged = true;
      } else {
        this.v[0] = this.v[2] = 0;
        this.dragged = false;
      }
    }
    this.p[0] += this.v[0] * dt;
    this.p[2] += this.v[2] * dt;
    this.p[1] = g.y;
  }

  /** Its net's cloth over his head (near). */
  canopyOverHim() {
    const D = this.canopy.drawn();
    if (!D) return false;
    for (let q = 0; q < D.quads.length; q++) {
      const k = D.quads[q] * 3;
      if (Math.hypot(D.x[k] - this.p[0], D.x[k + 2] - this.p[2]) < 1.2 && D.x[k + 1] < this.p[1] + 1.2) return true;
    }
    return false;
  }

  /** A round through the canopy (from, unit d, maxT m): its cloth holed (near) or a share of it gone (far). */
  shoot(from, d, maxT) {
    return this.canopy.shoot(from, d, maxT);
  }

  /** What the pilot's figure does now. */
  pose() {
    switch (this.phase) {
      case 'seat':
        return 'eject';
      case 'free':
        return 'tumble';
      case 'deploy':
        return 'hang';
      case 'plf':
        return 'plf';
      case 'landed':
        return this.dragged ? 'plf' : 'stand';
      case 'afloat':
        return 'float';
    }
    if (this.flareT > 0 && this.flareT < CANOPY.flareTime) return 'flare';
    return this.turn > 0 ? 'steerLeft' : this.turn < 0 ? 'steerRight' : 'hang';
  }
}

/**
 * An AI pilot's hands on the toggles: towards `goal` ([x, z], or none: into the wind), and a
 * flare a few metres above the ground.
 */
export function chuteInput(c, height, goal = null, wind = [0, 0]) {
  if (!c.open) return {};
  if (height < 6) return { flare: true };
  let want;
  if (goal) want = Math.atan2(-(goal[1] - c.p[2]), goal[0] - c.p[0]);
  else if (Math.hypot(...wind) > 0.5) want = Math.atan2(wind[1], -wind[0]); // facing into the wind
  else return {};
  const e = Math.atan2(Math.sin(want - c.heading), Math.cos(want - c.heading));
  return { left: e > 0.15, right: e < -0.15 };
}
