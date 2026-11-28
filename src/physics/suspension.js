import { PhysicsWorld } from './world.js';
import { Box } from './shapes.js';
import { HingeJoint, BallJoint, DistanceJoint, SpringJoint } from './joints.js';

/**
 * The SUV's suspension as jointed arms in the shared physics engine (PLAN1 §11; the dynamics:
 * sim/suvDynamics.js). Per corner a double wishbone: a lower and an upper control arm hinged to the
 * chassis, the upright on a ball joint at each arm's outer end, a tie rod (a distance joint) holding
 * its toe, and the spring and damper (a SpringJoint: the corner's rate and damping over the motion
 * ratio squared, its preload the corner's weight, the bump and rebound stops as its limits) from the
 * lower arm to the chassis. The rear's multilink is laid out the same way.
 *
 * A rig of its own (a PhysicsWorld in the car's frame: x forward, y up from the ground under it, z to
 * its right; the chassis static at the origin; nothing collides in it), stepped with the car at 120 Hz:
 *  - **the wheels articulate**: the hub (the upright's axle) is held at the height the corner's travel
 *    puts it (the dynamics' unsprung state: a stiff rod from a target over it), so the arms swing, the
 *    upright tilts (its camber with travel, from the arms' lengths), the spring compresses; its force
 *    over the motion ratio is the wheel's spring force (springForce: the same as the dynamics' own);
 *  - **arms break off**: the arm joints are breakable (ARM_BREAK, N·s in one substep: far over a kerb's
 *    jolt). A blow on the corner (hit: a crash into the wheel, sim/suvParts.js suvImpact; a round's
 *    share) loads them through the solve; a joint past its strength breaks, and the corner is off
 *    (`off[i]`): the upright and wheel come away (onBreak: the car makes them a part of its own,
 *    sim/suvParts.js), the arm hangs from what is left of its mounts (or falls), and the dynamics
 *    drops that corner of the body onto the ground, scraping.
 *
 *   new SuspensionRig(spec)   spec: sim/suvDynamics.js suvSpec (corners, wheelR, rates, stops)
 *   step(dt, travel)          travel[i]: the hub over its design height (m, + up into the arch)
 *   hit(i, J, at?)            an impulse (N·s, the car's frame) on the corner's lower arm (at: where)
 *   breakCorner(i)            its arms off at once (a crash that broke the wheel)
 *   hub(i), camber(i), springForce(i), armAngle(i, 'lower' | 'upper'), pose(i)   what it is now
 */
export const ARM_BREAK = 1200;
export const RIG_DT = 1 / 120;
const v3 = (x, y, z) => [x, y, z];

export class SuspensionRig {
  constructor(spec, opts = {}) {
    this.spec = spec;
    this.world = new PhysicsWorld({ fixedDt: RIG_DT, substeps: 2, iterations: 10, relaxIterations: 2, timing: false, beta: 0.35, sleep: { time: 1e9 } });
    this.chassis = this.world.createBody({ type: 'static', shape: new Box(spec.L / 2 - 0.4, 0.2, spec.W / 2 - 0.45), position: [0, 0.7, 0], collideWorld: false, mask: 0, group: 0 });
    this.breakAt = opts.breakImpulse ?? ARM_BREAK;
    this.onBreak = opts.onBreak ?? null;
    this.off = [false, false, false, false];
    this.corners = spec.corners.map((q, i) => this.buildCorner(q, i));
    this.acc = 0;
    this.settle();
  }
  /**
   * Settled at its design height, each spring's preload trimmed so it carries its corner's weight
   * exactly (the joints give a few millimetres under load: the solve's own compliance).
   */
  settle() {
    // (the motion ratio as the linkage gives it: the spring's length for 3 cm of the wheel's travel)
    const at = (t) => {
      for (const C of this.corners) C.target.setPose([C.P.hub[0], C.P.hub[1] + t + 3, C.P.hub[2]]);
      for (let k = 0; k < 24; k++) this.world.stepFixed();
      return this.corners.map((C) => C.J.spring.length);
    };
    const L0 = at(0), L1 = at(0.03);
    at(0);
    for (const C of this.corners) {
      const sp = C.J.spring;
      C.MR = Math.max(0.2, (L0[C.i] - L1[C.i]) / 0.03);
      sp.k = C.q.k / (C.MR * C.MR);
      sp.c = C.q.c / (C.MR * C.MR);
      sp.rest = L0[C.i] + C.W / C.MR / sp.k;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < 24; k++) this.world.stepFixed();
      for (const C of this.corners) {
        const sp = C.J.spring;
        sp.rest += (C.W / C.MR - sp.force) / sp.k;
      }
    }
    for (let k = 0; k < 12; k++) this.world.stepFixed();
  }
  /** One corner's hardpoints (its frame: x along the car, s its side) and its bodies and joints. */
  buildCorner(q, i) {
    const S = this.spec, R0 = S.wheelR, W = this.world;
    const x = q.x, s = Math.sign(q.y) || 1, tw = Math.abs(q.y);
    const P = {
      hub: v3(x, R0, s * tw),
      // (the lower arm level, the upper shorter and rising to its ball joint: the wheel's top in as it rises)
      lbj: v3(x, R0 - 0.12, s * (tw - 0.115)),
      lip: v3(x, R0 - 0.12, s * (tw - 0.535)),
      ubj: v3(x, R0 + 0.22, s * (tw - 0.155)),
      uip: v3(x, R0 + 0.17, s * (tw - 0.435)),
      tieIn: v3(x - 0.14, R0 - 0.02, s * (tw - 0.485)),
      tieOut: v3(x - 0.14, R0 - 0.02, s * (tw - 0.135)),
      top: v3(x, R0 + 0.45, s * (tw - 0.315)),
    };
    // (the spring's seat on the lower arm: 60 % of the way out)
    const f = 0.6;
    P.seat = P.lip.map((v, k) => v + (P.lbj[k] - v) * f);
    const opt = { collideWorld: false, mask: 0, group: 0, canSleep: false, linearDamping: 0.5, angularDamping: 0.5 };
    const armBody = (a, b, mass, th) => {
      const mid = a.map((v, k) => (v + b[k]) / 2);
      const L = Math.hypot(b[1] - a[1], b[2] - a[2]);
      const ang = Math.atan2(b[1] - a[1], b[2] - a[2]); // (the arm's slope in the y–z plane: about x)
      const qx = [Math.sin(-ang / 2), 0, 0, Math.cos(-ang / 2)];
      return W.createBody({ shape: new Box(0.06, th, L / 2), mass, position: mid, quaternion: qx, ...opt });
    };
    const lower = armBody(P.lip, P.lbj, 9, 0.025);
    const upper = armBody(P.uip, P.ubj, 5, 0.018);
    const upright = W.createBody({ shape: new Box(0.05, 0.19, 0.04), mass: 14, position: v3(x, R0 + 0.03, s * (tw - 0.13)), ...opt });
    const target = W.createBody({ type: 'kinematic', shape: new Box(0.02), position: v3(x, R0 + 3, s * tw), collideWorld: false, mask: 0, group: 0 });
    const brk = { breakImpulse: this.breakAt };
    const X = [1, 0, 0];
    // the motion ratio: how far the spring moves for the wheel's travel (its seat's share of the arm, its lean)
    const sd = [P.top[0] - P.seat[0], P.top[1] - P.seat[1], P.top[2] - P.seat[2]];
    const L0 = Math.hypot(...sd);
    const MR = f * Math.abs(sd[1] / L0);
    const ks = q.k / (MR * MR), cs = q.c / (MR * MR);
    const J = {
      lowerIn: W.addJoint(new HingeJoint(this.chassis, lower, P.lip, X, { ...brk, lower: -0.7, upper: 0.7 })),
      upperIn: W.addJoint(new HingeJoint(this.chassis, upper, P.uip, X, { ...brk, lower: -0.8, upper: 0.8 })),
      lowerBall: W.addJoint(new BallJoint(lower, upright, P.lbj, brk)),
      upperBall: W.addJoint(new BallJoint(upper, upright, P.ubj, brk)),
      tie: W.addJoint(new DistanceJoint(this.chassis, upright, P.tieIn, P.tieOut, { collideConnected: false })),
      spring: W.addJoint(new SpringJoint(this.chassis, lower, P.top, P.seat, { k: ks, c: cs, rest: L0 + q.W / MR / ks, min: L0 - (S.bump + 0.07) * MR, max: L0 + (S.rebound + 0.07) * MR })),
      drive: W.addJoint(new DistanceJoint(target, upright, v3(x, R0 + 3, s * tw), P.hub, { collideConnected: false })),
    };
    return { i, s, q, W: q.W, P, lower, upper, upright, target, J, MR, L0, hubL: upright.toLocal(P.hub), lbjU: upright.toLocal(P.lbj), ubjU: upright.toLocal(P.ubj), travel: 0, gone: { upright: false, lower: false, upper: false } };
  }
  /** Advance with the dynamics (dt s): each corner's hub to its travel, fixed steps of RIG_DT. */
  step(dt, travel = [0, 0, 0, 0]) {
    this.acc += dt;
    let n = 0;
    while (this.acc >= RIG_DT - 1e-12 && n < 4) {
      for (const C of this.corners) {
        if (this.off[C.i]) continue;
        C.travel = travel[C.i] ?? 0;
        const p = C.P.hub;
        // (moved there over the step: the rod carries its speed to the hub, no lag behind a fast bump)
        C.target.setKinematicTarget([p[0], p[1] + C.travel + 3, p[2]], [0, 0, 0, 1], RIG_DT);
      }
      this.world.stepFixed();
      this.checkBreaks();
      this.acc -= RIG_DT;
      n++;
    }
    if (n === 4) this.acc = 0;
  }
  /** A corner whose arm joints broke: off (its upright free, its spring and rods let go). */
  checkBreaks() {
    for (const C of this.corners) {
      if (this.off[C.i]) continue;
      const J = C.J;
      if (J.lowerIn.broken || J.upperIn.broken || J.lowerBall.broken || J.upperBall.broken) this.letGo(C);
    }
  }
  letGo(C) {
    const J = C.J;
    this.off[C.i] = true;
    J.drive.enabled = J.tie.enabled = J.spring.enabled = false;
    // the upright and the wheel come away (the car makes them a part of its own); an arm whose inner
    // mount broke goes with them; one still on its hinge hangs from it
    const W = this.world;
    const hub = this.hub(C.i);
    W.removeBody(C.upright);
    C.gone.upright = true;
    if (J.lowerIn.broken) W.removeBody(C.lower), (C.gone.lower = true);
    if (J.upperIn.broken) W.removeBody(C.upper), (C.gone.upper = true);
    this.onBreak?.(C.i, { hub, lower: C.gone.lower, upper: C.gone.upper, v: C.upright.vel.slice() });
  }
  /** A blow on the corner (J: N·s in the car's frame) at a point (default the lower ball joint). */
  hit(i, J, at = null) {
    const C = this.corners[i];
    if (!C || this.off[i]) return false;
    C.lower.applyImpulse(J, at ?? C.P.lbj);
    // (the solve feels it in the next step: the joints take what the blow puts through them)
    this.world.stepFixed();
    this.checkBreaks();
    return this.off[i];
  }
  /** Its arms off at once (a crash that broke the knuckle or an arm: sim/suvParts.js crashDamage). */
  breakCorner(i) {
    const C = this.corners[i];
    if (!C || this.off[i]) return;
    C.J.lowerBall.broken = C.J.upperBall.broken = true;
    this.letGo(C);
  }
  /** The hub (the wheel's centre) now, the car's frame. */
  hub(i) {
    const C = this.corners[i];
    return C.upright.toWorld(C.hubL);
  }
  /** The wheel's camber now (rad; + its top out from the car): the upright's lean. */
  camber(i) {
    const C = this.corners[i];
    const a = C.upright.toWorld(C.lbjU), b = C.upright.toWorld(C.ubjU);
    const a0 = C.P.lbj, b0 = C.P.ubj;
    const now = Math.atan2(b[2] - a[2], b[1] - a[1]), rest = Math.atan2(b0[2] - a0[2], b0[1] - a0[1]);
    return (now - rest) * C.s;
  }
  /** The spring's force at the wheel (N): the spring joint's over the motion ratio. */
  springForce(i) {
    const C = this.corners[i];
    return this.off[i] ? 0 : C.J.spring.force * C.MR;
  }
  /** An arm's angle about its hinge (rad, + its outer end up) from its design pose. */
  armAngle(i, which = 'lower') {
    const C = this.corners[i];
    const J = which === 'upper' ? C.J.upperIn : C.J.lowerIn;
    return J.theta ?? J.angle();
  }
  /**
   * What to draw (the car's frame): each body's centre and quaternion (lower, upper, upright; null
   * once it is gone), the spring's two ends, the hub, the camber.
   */
  pose(i) {
    const C = this.corners[i];
    const B = (b, gone) => (gone ? null : { p: b.toWorld([0, 0, 0]), q: b.quat.slice(), size: b.shape.he.map((h) => 2 * h) });
    const off = this.off[i];
    return {
      lower: B(C.lower, C.gone.lower),
      upper: B(C.upper, C.gone.upper),
      upright: B(C.upright, C.gone.upright),
      spring: off ? null : [C.P.top.slice(), C.J.spring.world(C.lower, C.J.spring.lb)],
      hub: off ? null : this.hub(i),
      camber: off ? 0 : this.camber(i),
      off,
    };
  }
}
