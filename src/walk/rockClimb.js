import * as THREE from 'three';
import { extractHolds, holdsNear, faceFrame } from '../models/climbRock.js';
import { newClimber, bestMove, settle, stepPump, contactsOf, bodyPosition, dynoTarget, LIMBS, rockFrame, climbLevel, handAllows, startHolds, nextMove } from '../ai/climb.js';
import { loadOperatorAssets, OperatorFigure } from '../operator/rig.js';
import { climbPose } from '../ai/climbAI.js';
import { climbIK } from '../render/enemies.js';

/**
 * Climbing a rock face yourself (docs/plans/PLAN1.md 5), seen from behind over your shoulder (you drawn: the
 * operator figure with your hands and feet put on the holds, operator/rig.js setIKPose).
 *
 * The climber is ai/climb.js's, on the rock's holds (models/climbRock.js extractHolds, found the
 * first time anyone climbs it). W/A/S/D: the next move that way: the controller picks the limb
 * (going up: a hand while your hands are not far above your feet, else a foot) and the hold
 * (bestMove: in reach, holding, the least work for your arms). Hold the key to keep going.
 * Q: shake out the more pumped arm (if you can hang without it); X: let go; E: top out at the
 * top, or step off at the bottom; V: closer or further. Your forearms pump on poor holds; a
 * pumped hand lets go, and with no stance left you fall (a landing: sim/impact.js).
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
    // its holds: found the first time anyone climbs it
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
    this.anim = null; // the move under way: { limb, from, to, t }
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
    const cl = this.cl;
    // the move under way
    if (this.anim) {
      this.anim.t += dt / MOVE_T;
      if (this.anim.t >= 1) this.anim = null;
    }
    // a shake-out: the arm back on its hold after a while
    if (this.shake && (this.shake.t -= dt) <= 0) {
      cl.limbs[this.shake.limb] = { hold: this.shake.hold };
      this.shake = null;
      settle(cl);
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
    const m = nextMove(cl, dir, this.allow, this.turn);
    if (!m) {
      this.walk.say(dir[1] > 0.5 && cl.com[1] > this.rec.spec.h - 1.4 ? 'At the top: E to top out' : 'Nothing in reach that way', 1.2);
      return;
    }
    if (dir[1] === 0) this.turn++;
    const from = (cl.limbs[m.limb]?.hold?.p ?? cl.limbs[m.limb]?.p ?? cl.com).slice();
    cl.limbs[m.limb] = { hold: m.hold };
    settle(cl);
    this.anim = { limb: m.limb, from, to: m.hold.p.slice(), t: 0 };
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

  /** Off the rock: down to the ground in front of it, landing as hard as the fall was. */
  fall() {
    const W = this.frame;
    const cl = this.cl;
    const from = W.toWorld(cl.com);
    const land = W.toWorld([cl.com[0], 0, Math.max(0.6, cl.com[1] * cl.F.t + 0.6)]);
    const h = from[1] - 0.97 - land[1];
    this.end(h > 0.8 ? `You came off from ${h.toFixed(1)} m` : 'Off the rock', land);
    if (h > 2) this.walk.hurt?.(Math.min(150, (h - 2) * 13));
  }

  end(msg, at) {
    this.dispose();
    this.walk.endFlight(msg, [at[0], at[1], at[2]]);
  }

  dispose() {
    if (this.done) return;
    this.done = true;
    this.hud?.remove();
    if (this.fig) this.view.scene.remove(this.fig.group);
    this.view.climbRocks?.chalk(this.rec, []);
  }
}
void UP;
