import * as THREE from 'three';
import { extractHolds, holdsNear, faceFrame } from '../models/climbRock.js';
import { newClimber, bestMove, settle, stepPump, contactsOf, bodyPosition, dynoTarget, LIMBS, rockFrame, climbLevel, handAllows, startHolds, nextMove } from '../ai/climb.js';
import { loadOperatorAssets, OperatorFigure } from '../operator/rig.js';
import { climbPose } from '../ai/climbAI.js';
import { climbIK } from '../render/enemies.js';
import { PhysicsWorld as RigidWorld, VoxelGridCollider } from '../physics/index.js';
import { FigureRagdoll } from '../operator/ragdoll.js';
import { ROPE, ropeCatch, anchorOf } from '../ai/topRope.js';
import { requestPlan, PLAN } from '../ai/climbPlan.js';
import { gripFor } from '../ai/climbTech.js';

/**
 * Climbing a rock face yourself (docs/plans/history/PLAN1.md 5), seen from behind over your shoulder (you drawn: the
 * operator figure with your hands and feet put on the holds, operator/rig.js setIKPose).
 *
 * The climber is ai/climb.js's, on the rock's holds (models/climbRock.js extractHolds, found the
 * first time anyone climbs it). W/A/S/D: the next move that way: the controller picks the limb
 * (going up: a hand while your hands are not far above your feet, else a foot) and the hold
 * (bestMove: in reach, holding, the least work for your arms). Hold the key to keep going.
 * Q: shake out the more pumped arm (if you can hang without it); X: let go; E: top out at the
 * top, or step off at the bottom; V: closer or further. Your forearms pump on poor holds; a
 * pumped hand lets go, and with no stance left you fall: limp, a ragdoll (physics/ragdoll.js) on
 * the rock's and the ground's voxels, pushed off the face with the swing you had, the camera
 * following you down; where you come to rest you get up, hurt by the height you fell (fallStart).
 *
 * Your route (ai/climbPlan.js, as the climbers read theirs): read from where you get on (in a worker
 * in the browser) and shown with the 🧗 Routes toggle (render/climbRoute.js: world.playerClimbPlan);
 * W goes up it, move by move (its limb, its hold and its grip), while you are on it; a move of your
 * own off it (A/D, S, a dyno, a shake-out) and the rest of it is read again from where you are. Each
 * hand takes its hold with the grip it suits (ai/climbTech.js gripFor: a crimp, an open hand, a
 * pinch, a sloper's palm), drawn so and pumping your arms by it.
 *
 * Your skills (ai/skills.js): rock climbing to start at all; crimping for crimps and pockets;
 * overhangs for a face leaning out; the dyno (Space: a jump for a hold out of reach).
 *
 * You are drawn as the climbers are (ai/climb.js overhang technique): your body on the line of
 * your torso (along an overhang, your hips held in by your core; plumb below your hands with your
 * feet off), your pelvis turned on a drop knee, your hips over first and then the hand or foot.
 */
const MOVE_T = 0.45;
const UP = [0, 1, 0];

export { rockFrame, climbLevel, handAllows, startHolds, nextMove };

/** s a fall is followed as a ragdoll at most before you get up. */
export const FALL_MAX = 6;

/**
 * Coming off the rock (pure): { from (your hips, world), start (where the limp body starts: off
 * the face by FALL_OFF, clear of its holds), v (the push off the face, a little up, with the swing
 * you had), land (the ground in front of the face below you), h (the height you fall) }.
 */
export const FALL_OFF = 0.3;
export function fallStart(cl, W, swing = null) {
  const from = W.toWorld(cl.com);
  const land = W.toWorld([cl.com[0], 0, Math.max(0.6, cl.com[1] * cl.F.t + 0.6)]);
  const N = cl.F.N;
  const start = W.toWorld(cl.com.map((v, i) => v + N[i] * FALL_OFF));
  const vl = [N[0] * 1.4 + (swing?.[0] ?? 0), N[1] * 1.4 + 0.4 + (swing?.[1] ?? 0), N[2] * 1.4 + (swing?.[2] ?? 0)];
  return { from, start, v: W.dirToWorld(vl), land, h: from[1] - 0.97 - land[1] };
}
/** What a fall of h m does to you (health): nothing to 2 m, then ~13 a metre (sim/impact.js's landing). */
export const fallHurt = (h) => Math.min(150, Math.max(0, (h - 2) * 13));

export class RockClimb {
  /** A rock face in front of you, close enough to get on: { rec, local } or null. */
  static near(w, p) {
    for (const rec of w.climbRocks ?? []) {
      const f = rockFrame(rec);
      const q = f.toLocal(p);
      const S = rec.spec;
      const F = faceFrame(S.lean);
      const out = (q[2] - q[1] * F.t) * Math.cos(S.lean);
      if (Math.abs(q[0]) < S.w / 2 - 0.3 && q[1] > -0.5 && q[1] < S.h - 1 && out > -0.1 && out < 1.4) return { rec, local: q };
    }
    return null;
  }

  constructor(walk, sim, near, { knows = () => true } = {}) {
    this.walk = walk;
    this.view = walk.view;
    this.sim = sim;
    this.rec = near.rec;
    this.frame = rockFrame(this.rec);
    this.knows = knows;
    this.look = [0, -0.1];
    this.dist = 2.6;
    this.turn = 0;
    const level = climbLevel(knows);
    if (!level) {
      this.failed = 'You have not learnt rock climbing (skill tree: Parkour › Rock climbing)';
      return;
    }
    if (this.rec.spec.lean > (10 * Math.PI) / 180 && !knows('overhangClimb')) {
      this.failed = 'Too steep for you: it leans out (skill tree: Rock climbing › Overhangs)';
      return;
    }
    // its holds: found off the main thread when it was first drawn (models/climbHolds.js); not yet: a moment
    if (!this.rec.holds && this.rec.holdsPending) {
      this.failed = 'Looking the rock over for holds: a moment';
      return;
    }
    this.rec.holds ??= extractHolds(this.rec.spec);
    this.allow = handAllows(knows);
    const start = startHolds(this.rec.holds, [near.local[0], Math.max(0, near.local[1]), 0], this.allow);
    if (!start.handL || !start.handR || !start.footL || !start.footR) {
      this.failed = 'No holds to start from here';
      return;
    }
    this.cl = newClimber(this.rec.holds, start, { level });
    if (!this.cl.body.ok) {
      this.failed = 'You cannot get on here';
      return;
    }
    // (your hands on their first holds with the grips they suit, as every hold you take after)
    for (const l of ['handL', 'handR']) if (this.cl.limbs[l]?.hold) this.cl.limbs[l].grip ??= gripFor(this.cl.limbs[l].hold, l, this.cl.com, this.cl);
    this.anim = null; // the move under way: { limb, from, to, t }
    this.level = level;
    this.readRoute();
    this.drawn = { com: this.cl.com.slice(), up: (this.cl.body.up ?? this.cl.F.U).slice(), limbs: this.limbPoints() };
    this.hud = document.createElement('div');
    this.hud.className = 'flightHud';
    Object.assign(this.hud.style, {
      position: 'fixed', left: '50%', bottom: '24px', transform: 'translateX(-50%)', padding: '8px 14px',
      font: '13px/1.4 ui-monospace, monospace', color: '#f2ead8', background: 'rgba(30,22,10,0.55)', border: '1px solid #876',
      borderRadius: '6px', pointerEvents: 'none', zIndex: 30, whiteSpace: 'pre',
    });
    document.body.appendChild(this.hud);
    loadOperatorAssets({ lod: 'game' }).then(
      (A) => {
        if (this.done) return;
        this.fig = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
        this.fig.play('idle');
        this.view.scene.add(this.fig.group);
      },
      () => {},
    );
    this.walk.say('On the rock: W/A/S/D climb (hold to keep going), Q shake out, X let go, E top out / step off, V closer', 6);
  }

  /** Your route read from where you are (ai/climbPlan.js): stepped in update until it is in. */
  readRoute() {
    const cl = this.cl;
    this.plan = null;
    this.read = requestPlan(this.rec.holds, cl.limbs, { level: this.level, crimp: this.knows('crimp'), pump: { ...cl.pump }, last: cl.last ?? null });
    this.showPlan();
  }
  /** Your route for the view (render/climbRoute.js): the world's playerClimbPlan. */
  showPlan() {
    const w = this.sim?.world;
    if (w) w.playerClimbPlan = this.plan ? { rec: this.rec, res: this.plan.res, i: this.plan.i } : null;
  }
  /** Your stance (each limb's hold) is the one the route has you in now. */
  onPlan() {
    const P = this.plan;
    return !!P && LIMBS.every((l) => (P.at[l] ?? null) === (this.cl.limbs[l]?.hold ?? null));
  }
  /** W on your route: its next move (null: none, or you are off it). */
  planMove() {
    const P = this.plan;
    if (!P || !this.onPlan()) return null;
    const step = P.res.steps[P.i];
    if (!step || step.hold?.broken || !step.hold || !this.allow(step.hold, step.limb.startsWith('hand') ? 'hand' : 'foot')) return null;
    return step;
  }
  /** A hand on a hold: the grip it suits (ai/climbTech.js), a foot just on it. */
  take(limb, hold, grip = null) {
    const cl = this.cl;
    this.cl.limbs[limb] = { hold, grip: limb.startsWith('hand') ? grip ?? gripFor(hold, limb, cl.com, cl) : null };
  }

  /** Each limb's point now (local). */
  limbPoints() {
    const o = {};
    for (const l of LIMBS) o[l] = this.cl.limbs[l] ? (this.cl.limbs[l].hold?.p ?? this.cl.limbs[l].p).slice() : null;
    return o;
  }

  mouse(dx, dy) {
    this.look[0] = Math.max(-1.3, Math.min(1.3, this.look[0] - dx * 0.003));
    this.look[1] = Math.max(-0.9, Math.min(0.9, this.look[1] - dy * 0.003));
  }
  toggleView() {
    this.dist = this.dist > 3 ? 2.0 : this.dist + 1.2;
  }

  update(dt, keys) {
    if (this.done) return;
    if (this.falling) return this.stepFall(dt);
    if (this.roped) return this.stepRope(dt);
    const cl = this.cl;
    // the move under way
    if (this.anim) {
      this.anim.t += dt / MOVE_T;
      if (this.anim.t >= 1) this.anim = null;
    }
    // a shake-out: the arm back on its hold after a while
    if (this.shake && (this.shake.t -= dt) <= 0) {
      this.take(this.shake.limb, this.shake.hold);
      this.shake = null;
      settle(cl);
    }
    // your route being read (in a worker in the browser): on it once it is in and starts where you are
    if (this.read) {
      if (!this.read.done) this.read.step(PLAN.budget);
      if (this.read.done) {
        const res = this.read.result;
        this.read = null;
        if (res?.ok && LIMBS.every((l) => (res.start[l]?.hold ?? null) === (cl.limbs[l]?.hold ?? null))) {
          this.plan = { res, i: 0, at: Object.fromEntries(LIMBS.map((l) => [l, cl.limbs[l]?.hold ?? null])) };
          this.walk.say(`Your route read: ${res.steps.length} moves${res.crux >= 0 ? `, the crux at move ${res.crux + 1}` : ''} (W goes up it; 🧗 Routes shows it)`, 3);
        }
        this.showPlan();
      }
    }
    // the next move: the key held
    if (!this.anim && !cl.falling) {
      const dir = keys.has('KeyW') ? [0, 1, 0] : keys.has('KeyS') ? [0, -1, 0] : keys.has('KeyA') ? [-1, 0, 0] : keys.has('KeyD') ? [1, 0, 0] : null;
      if (dir) this.move(dir);
    }
    if (keys.has('KeyQ') && !this.shake && !this.anim) this.shakeOut();
    // Space: a dyno (the key's direction, else up)
    if (this.fireRequested) {
      this.fireRequested = false;
      if (!this.anim && !cl.falling) this.dyno(keys.has('KeyA') ? [-1, 0, 0] : keys.has('KeyD') ? [1, 0, 0] : [0, 1, 0]);
    }
    if (keys.has('KeyX')) cl.falling = true;
    // hanging on: the pump with the load the stance puts on each arm; checked anew each second
    stepPump(cl, cl.sol, dt);
    this.checkT = (this.checkT ?? 0) + dt;
    const pumped = ['handL', 'handR'].some((h) => cl.limbs[h] && cl.pump[h] >= 1);
    if (this.checkT > 1 || pumped) {
      this.checkT = 0;
      for (const h of ['handL', 'handR']) if (cl.limbs[h] && cl.pump[h] >= 1) cl.limbs[h] = null;
      const b = settle(cl);
      if (!b.ok) {
        if (b.slip && cl.limbs[b.slip]) cl.limbs[b.slip] = null;
        if (!settle(cl).ok) cl.falling = true;
      }
    }
    if (cl.falling) return this.fall();
    this.draw(dt);
  }

  /** The next move that way (local dir). */
  move(dir) {
    const cl = this.cl;
    // up: the route's next move while you are on it
    if (dir[1] > 0.5 && dir[0] === 0) {
      const step = this.planMove();
      if (step) {
        const from = (cl.limbs[step.limb]?.hold?.p ?? cl.limbs[step.limb]?.p ?? cl.com).slice();
        const was = cl.limbs[step.limb];
        this.take(step.limb, step.hold, step.grip);
        if (settle(cl).ok) {
          const P = this.plan;
          P.at[step.limb] = step.hold;
          P.i++;
          cl.last = step.limb;
          this.showPlan();
          this.anim = { limb: step.limb, from, to: step.hold.p.slice(), t: 0 };
          return;
        }
        // (it does not hold you as planned: back, and the rest read again from here)
        cl.limbs[step.limb] = was;
        settle(cl);
        this.readRoute();
      }
    }
    const m = nextMove(cl, dir, this.allow, this.turn);
    if (!m) {
      this.walk.say(dir[1] > 0.5 && cl.com[1] > this.rec.spec.h - 1.4 ? 'At the top: E to top out' : 'Nothing in reach that way', 1.2);
      return;
    }
    if (dir[1] === 0) this.turn++;
    const from = (cl.limbs[m.limb]?.hold?.p ?? cl.limbs[m.limb]?.p ?? cl.com).slice();
    this.take(m.limb, m.hold);
    cl.last = m.limb;
    settle(cl);
    this.anim = { limb: m.limb, from, to: m.hold.p.slice(), t: 0 };
    // (off your route: the rest read again from here)
    if (this.plan && !this.onPlan()) this.readRoute();
  }

  /** Space: a jump for a hold out of reach (the dyno: your skills); caught, or off you come. */
  dyno(dir) {
    if (!this.knows('dyno')) return this.walk.say('You have not learnt the dyno (skill tree: Rock climbing › Dyno)', 2);
    const cl = this.cl;
    const d = dynoTarget(cl, dir, { allow: this.allow });
    if (!d) return this.walk.say('Nothing to jump for that way', 1.2);
    const from = (cl.limbs[d.limb]?.hold?.p ?? cl.com).slice();
    if (Math.random() > d.chance) {
      this.walk.say(`Missed the ${d.hold.kind}`, 2);
      cl.falling = true;
      return;
    }
    // (where he lands: the feet cut loose and come back on below as he swings in)
    for (const l of LIMBS) cl.limbs[l] = d.limbs[l] ?? null;
    if (!settle(cl).ok) {
      cl.falling = true;
      return;
    }
    this.anim = { limb: d.limb, from, to: d.hold.p.slice(), t: 0 };
    if (this.plan) this.readRoute();
  }

  /** Q: the more pumped arm off its hold to shake out, if you can hang without it. */
  shakeOut() {
    const cl = this.cl;
    const hand = cl.pump.handL >= cl.pump.handR ? 'handL' : 'handR';
    const at = cl.limbs[hand];
    if (!at?.hold) return;
    const without = contactsOf({ ...cl, limbs: { ...cl.limbs, [hand]: null } });
    if (!bodyPosition(without, cl.F).ok) return this.walk.say('You cannot let go with that hand here', 1.2);
    cl.limbs[hand] = null;
    settle(cl);
    this.shake = { limb: hand, hold: at.hold, t: 3 };
  }

  /** Where your body and limbs are drawn (the move eased in, the limb lifted off the rock). */
  draw(dt) {
    const cl = this.cl;
    const D = this.drawn;
    // (your hips over quickly, first; the limb after them)
    const k = Math.min(1, dt * 9);
    const upT = cl.body?.up ?? cl.F.U;
    for (let i = 0; i < 3; i++) {
      D.com[i] += (cl.com[i] - D.com[i]) * k;
      D.up[i] += (upT[i] - D.up[i]) * k;
    }
    const ul = Math.hypot(...D.up) || 1;
    for (let i = 0; i < 3; i++) D.up[i] /= ul;
    const pts = this.limbPoints();
    if (this.anim) {
      const t = Math.max(0, (this.anim.t - 0.35) / 0.65), e = t * t * (3 - 2 * t);
      const N = cl.F.N;
      const lift = Math.sin(Math.PI * t) * 0.1;
      pts[this.anim.limb] = this.anim.from.map((v, i) => v + (this.anim.to[i] - v) * e + N[i] * lift);
    }
    if (this.shake) {
      // the arm down by his side, shaking
      const s = this.shake.limb === 'handL' ? -1 : 1;
      pts[this.shake.limb] = [D.com[0] + s * 0.3, D.com[1] - 0.15 + Math.sin(performance.now() / 60) * 0.03, D.com[2] + 0.1];
    }
    D.limbs = pts;
    const W = this.frame;
    const comW = W.toWorld(D.com);
    // (tied in to a top rope: drawn from your harness to the anchor over you, render/climbRock.js)
    if (this.rec.spec.topRope) this.rec.playerRope = { hips: comW, anchor: anchorOf(this.rec.spec, this.ropeX ??= cl.com[0]) };
    // the camera: behind you over your shoulder, further out under an overhang
    const out = W.dirToWorld(cl.F.N);
    const up = [0, 1, 0];
    const yaw0 = Math.atan2(out[0], out[2]) + this.look[0];
    const d = this.dist + Math.max(0, cl.F.t) * 1.5;
    const cam = this.view.camera;
    cam.position.set(comW[0] + Math.sin(yaw0) * d, comW[1] + 0.6 + this.look[1] * -1.6 + up[1] * 0, comW[2] + Math.cos(yaw0) * d);
    cam.up.set(0, 1, 0);
    cam.lookAt(comW[0], comW[1] + 0.45, comW[2]);
    cam.updateMatrixWorld();
    // you: facing the rock, hips at the CoM, your body along your torso, hands and feet on the holds
    if (this.fig) {
      const P = climbPose(cl, W, D.com, D.up, pts);
      const g = this.fig.group;
      g.rotation.set(0, P.yaw, 0);
      g.position.set(comW[0], comW[1] - 0.97, comW[2]);
      this.fig.setIKPose(climbIK(P));
      this.fig.update(dt);
    }
    // chalk on the holds in reach
    this.chalkT = (this.chalkT ?? 0) - dt;
    if (this.chalkT <= 0) {
      this.chalkT = 0.4;
      this.view.climbRocks?.chalk(this.rec, holdsNear(cl.H, cl.com, 1.6, (h) => this.allow(h, 'hand')).slice(0, 40));
    }
    const bar = (x) => '█'.repeat(Math.round(x * 10)).padEnd(10, '·');
    const kind = (l) => cl.limbs[l]?.hold?.kind ?? (cl.limbs[l] ? 'smear' : '—');
    this.hud.textContent =
      `CLIMBING  ${(cl.com[1]).toFixed(1)} m up the face   ${cl.F.t > 0.05 ? 'overhang' : cl.F.t < -0.05 ? 'slab' : 'vertical'}   hips ${(cl.d ?? 0).toFixed(2)} m out\n` +
      `pump  L ${bar(cl.pump.handL)}  R ${bar(cl.pump.handR)}   hands ${kind('handL')} / ${kind('handR')}   feet ${kind('footL')} / ${kind('footR')}\n` +
      'W/A/S/D climb   Space dyno   Q shake out   X let go   E top out / step off   V closer';
  }

  /** E: over the top (a hand near it), or off at the bottom (feet near the ground). */
  tryExit() {
    const cl = this.cl;
    const S = this.rec.spec;
    const top = Math.max(...['handL', 'handR'].map((l) => cl.limbs[l]?.hold?.p[1] ?? -1));
    const foot = Math.min(...['footL', 'footR'].map((l) => cl.limbs[l]?.hold?.p[1] ?? cl.limbs[l]?.p?.[1] ?? 9));
    if (top > S.h - 0.6) {
      const y = S.h;
      return this.end('Over the top (a mantle)', this.frame.toWorld([cl.com[0], y + 0.05, y * cl.F.t - 0.35]));
    }
    if (foot < 0.7) return this.end(null, this.frame.toWorld([cl.com[0], 0, 0.6]));
    this.walk.say('Climb to the top (E: over it), or down to the ground (E: step off); X lets go', 2.5);
  }
  eject() {
    this.cl.falling = true;
  }

  /**
   * Off the rock: limp, a ragdoll pushed off the face (fallStart) on the voxels of the rock and the
   * ground, the camera following; at rest (or after FALL_MAX s) you get up where you lie, hurt by
   * the height you fell. Your figure not loaded yet (or a fall of less than a metre): straight to
   * the ground in front of it, as before.
   */
  fall() {
    const W = this.frame;
    // tied in to a top rope: it catches you (ai/topRope.js)
    const S = this.rec.spec;
    if (S.topRope) {
      const cl = this.cl;
      const R = ropeCatch(anchorOf(S, this.ropeX ?? cl.com[0]), cl.com, { height: S.h, faceAt: (y) => y * Math.tan(S.lean) });
      if (R.hang[1] - 0.97 > 0.05) {
        this.roped = { t: 0, R, at: cl.com.slice(), v: 0, caught: false };
        this.anim = null;
        this.shake = null;
        return;
      }
    }
    const F = fallStart(this.cl, W, this.drawn?.swing);
    const w = this.sim?.world;
    if (!this.fig || F.h < 1 || !w?.mat) {
      this.end(F.h > 0.8 ? `You came off from ${F.h.toFixed(1)} m` : 'Off the rock', F.land);
      if (F.h > 2) this.walk.hurt?.(fallHurt(F.h));
      return;
    }
    try {
      this.rag = new RigidWorld({ collider: VoxelGridCollider.fromWorld(w, { floors: true }), substeps: 3 });
      // (the body off the face, clear of the holds it would catch on)
      this.fig.group.position.set(F.start[0], F.start[1] - 0.97, F.start[2]);
      this.fig.group.updateMatrixWorld(true);
      this.fig.ragdoll = new FigureRagdoll(this.fig, this.rag, { velocity: F.v, blend: 0.1 });
    } catch {
      this.end(`You came off from ${F.h.toFixed(1)} m`, F.land);
      if (F.h > 2) this.walk.hurt?.(fallHurt(F.h));
      return;
    }
    this.falling = { t: 0, F, top: F.from[1] };
    this.walk.say(`Off! (${F.h.toFixed(1)} m up)`, 2);
  }

  /**
   * On the top rope: down its slack and stretch, caught (its force said), swung in under the
   * anchor; after a moment back on the rock where you hang, or, too pumped, lowered to the ground.
   */
  stepRope(dt) {
    const T = this.roped, R = T.R, cl = this.cl;
    if (!T.caught) {
      T.v += 9.81 * dt;
      T.at[1] -= T.v * dt;
      if (T.at[1] <= R.hang[1]) {
        T.at[1] = R.hang[1];
        T.caught = true;
        this.walk.say(`The rope caught you: ${R.drop.toFixed(1)} m down, ${(R.force / 1000).toFixed(1)} kN on your harness`, 3);
      }
    } else if (T.lowering) {
      T.at[1] -= ROPE.lower * dt;
      if (T.at[1] - 0.97 <= 0) return this.end('Lowered to the ground', this.frame.toWorld([T.at[0], 0, 0.6]));
    } else {
      T.t += dt;
      const k = Math.min(1, dt * 2.5);
      for (let i = 0; i < 3; i += 2) T.at[i] += (R.hang[i] - T.at[i]) * k;
      for (const h of ['handL', 'handR']) cl.pump[h] = Math.max(0, cl.pump[h] - 0.12 * dt);
      if (T.t > ROPE.hang) {
        const st = Math.max(cl.pump.handL, cl.pump.handR) < ROPE.backOn ? startHolds(this.rec.holds, [T.at[0], T.at[1] - 0.97, 0], this.allow) : {};
        const c2 = st.handL && st.handR && st.footL && st.footR ? newClimber(this.rec.holds, st, { level: cl.level }) : null;
        if (c2?.body.ok) {
          c2.pump = { ...cl.pump };
          this.cl = c2;
          this.roped = null;
          this.drawn = { com: T.at.slice(), up: [0, 1, 0], limbs: this.limbPoints() };
          this.walk.say('Back on the rock', 1.5);
          return;
        }
        T.lowering = true;
        this.walk.say('Too pumped: your belayer lowers you', 2);
      }
    }
    // drawn hanging: your hands on the rope over you, your feet on the face
    const h = T.at, t = Math.tan(this.rec.spec.lean);
    const pts = {
      handL: [h[0] - 0.06, h[1] + 0.55, h[2] - 0.05], handR: [h[0] + 0.06, h[1] + 0.45, h[2] - 0.05],
      footL: [h[0] - 0.18, h[1] - 0.8, (h[1] - 0.8) * t], footR: [h[0] + 0.18, h[1] - 0.75, (h[1] - 0.75) * t],
    };
    const W = this.frame;
    const comW = W.toWorld(h);
    this.rec.playerRope = { hips: comW, anchor: anchorOf(this.rec.spec, R.hang[0]) };
    const out = W.dirToWorld(cl.F.N);
    const cam = this.view.camera;
    cam.position.set(comW[0] + out[0] * (this.dist + 1), comW[1] + 0.8, comW[2] + out[2] * (this.dist + 1));
    cam.lookAt(comW[0], comW[1] + 0.3, comW[2]);
    cam.updateMatrixWorld();
    if (this.fig) {
      const P = climbPose(cl, W, h, [0, 1, 0], pts);
      this.fig.group.rotation.set(0, P.yaw, 0);
      this.fig.group.position.set(comW[0], comW[1] - 0.97, comW[2]);
      this.fig.setIKPose(climbIK(P));
      this.fig.update(dt);
    }
  }

  /** Falling and tumbling limp; then up where you lie. */
  stepFall(dt) {
    const S = this.falling;
    S.t += dt;
    this.rag.step(Math.min(dt, 1 / 30));
    this.fig.update(dt);
    this.fig.ragdoll.apply(dt);
    const B = this.fig.ragdoll.rd.bones();
    const hips = B.get('hips')?.position ?? B.values().next().value?.position ?? S.F.land;
    const cam = this.view.camera;
    const out = this.frame.dirToWorld(this.cl.F.N);
    cam.position.set(hips[0] + out[0] * 4.5, hips[1] + 2.2, hips[2] + out[2] * 4.5);
    cam.lookAt(hips[0], hips[1], hips[2]);
    cam.updateMatrixWorld();
    if ((S.t > 1.2 && this.fig.ragdoll.rd.atRest()) || S.t > FALL_MAX) {
      const h = S.F.h;
      const at = [hips[0], hips[1] - 0.2, hips[2]];
      this.fig.ragdoll.dispose();
      this.fig.ragdoll = null;
      this.end(h > 0.8 ? `You came off from ${h.toFixed(1)} m` : 'Off the rock', at);
      if (h > 2) this.walk.hurt?.(fallHurt(h));
    }
  }

  end(msg, at) {
    this.dispose();
    this.walk.endFlight(msg, [at[0], at[1], at[2]]);
  }

  dispose() {
    if (this.done) return;
    this.done = true;
    this.fig?.ragdoll?.dispose?.();
    this.rec.playerRope = null;
    if (this.sim?.world) this.sim.world.playerClimbPlan = null;
    if (this.fig) this.fig.ragdoll = null;
    this.hud?.remove();
    if (this.fig) this.view.scene.remove(this.fig.group);
    this.view.climbRocks?.chalk(this.rec, []);
  }
}
void UP;
