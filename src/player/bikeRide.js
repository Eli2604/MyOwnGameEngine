import * as THREE from 'three';
import { CarDrive } from './carDrive.js';
import { pedals, startEngine, stopEngine } from '../sim/carPhysics.js';
import { MOUNT_T, rightBike, bikeToWorld, rideAct } from '../sim/bikeDynamics.js';
import { rideSpread } from '../ai/riding.js';
import { knows } from '../ai/skills.js';
import { shoot } from '../sim/wounds.js';
import { KEYSETS, keysetLine, makeHud, remapKeys } from './rideHud.js';

/**
 * Riding a motorcycle or a bicycle yourself (PLAN3 AE; sim/bikeDynamics.js). Walk up to one and E
 * by it: you pick it up if it is down, swing a leg over and ride (player/walk.js boardCar; a car's
 * player/carDrive.js is what this extends: the world steps it, this puts your hands and feet on it).
 *
 *   W / S        throttle (pedal) / both brakes; S held at a standstill: walk it back with your feet
 *   A / D        steer: it leans into the turn (the counter-steer is the bike's own: tan φ = v²/gR)
 *   Space        a tap: a hop (a jump, off a ramp's lip higher); held on the throttle: a wheelie
 *   click        with a weapon (the rifle out): fire one-handed, the left hand on the bars (its
 *                spread: ai/riding.js rideSpread: wider the faster, in the air)
 *   R            the engine (a motorcycle);   E  get off (slow), on its stand
 * Slower than a walk your foot goes down; too far over, a hard or crooked landing, a crash: you
 * come off it. Without the skill (ai/skills.js 'vehicles') you may ride, but it wobbles.
 */
const clamp = (v, a = -1, b = 1) => (v < a ? a : v > b ? b : v);

export class BikeRide extends CarDrive {
  constructor(walk, sim, c) {
    super(walk, sim, c);
    if (this.seat < 0) return;
    this.me.skills = walk.me?.skills;
    // (down: picked up; a leg over)
    if (c.bk.fallen) rightBike(c);
    c.bk.stand = false;
    c.bk.mountT = MOUNT_T;
    c.bk.vaulted = false;
    this.spaceT = 0;
    if (c.spec.bicycle) c.running = true;
    else if (!c.running) startEngine(c);
    const unskilled = !knows(this.me, rideAct(c));
    this.keyset = c.spec.bicycle ? 'bicycle' : 'motorcycle';
    this.hud?.remove?.();
    this.hud = makeHud('car', this.keyset);
    walk.say(`${c.spec.bicycle ? 'Bicycle' : 'Motorcycle'} – ${keysetLine(this.keyset)}${unskilled ? ' – you have not learnt this: it will wobble' : ''}`, 5);
  }

  /** R: a motorcycle's engine off, or started. */
  engine() {
    const c = this.c;
    if (c.spec.bicycle) return this.walk.say('No engine: pedal (W)', 1.5);
    if (c.running) {
      stopEngine(c, 'off');
      return this.walk.say('Engine off', 1.5);
    }
    if (!startEngine(c)) this.walk.say(c.dead ? `It will not start: ${c.why ?? 'wrecked'}` : 'It is turning over', 2);
  }

  update(dt, keys) {
    if (this.done) return;
    keys = remapKeys(this.keyset, keys);
    const c = this.c, K = c.bk;
    // thrown off it (sim/bikeDynamics.js): down on the ground where you came off
    if (K.playerOff || !c.seats.some((s) => s.who === this.me)) {
      const why = K.playerOff ?? 'off the bike';
      K.playerOff = null;
      const p = bikeToWorld(c, [0, 0, -0.9]);
      this.walk.hurt?.(Math.min(60, 4 + Math.abs(c.u) * 2.5));
      this.seat = -1; // (already off it)
      c.player = false;
      c.input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
      return this.end(`You come off it: ${why}`, [p[0], c.y, p[2]]);
    }
    const o = CarDrive.controlsFrom(keys);
    this.steer += clamp(o.steer - this.steer, -dt * 3, dt * 3);
    // Space: a tap hops it, held it is a wheelie (on the throttle)
    const space = keys.has('Space');
    this.spaceT = space ? this.spaceT + dt : 0;
    const hop = this.fireRequested && !this.clickRequested && !c.air;
    c.input = { ...pedals(c, o.ahead, o.back), steer: this.steer, handbrake: false, wheelie: space && this.spaceT > 0.25, hop };
    // a click with a weapon out: fire one-handed from the saddle
    K.firing = Math.max(0, K.firing - dt);
    this.aimT = Math.max(0, (this.aimT ?? 0) - dt);
    if (this.clickRequested) this.fire();
    K.aim = this.aimT > 0;
    this.fireRequested = this.clickRequested = this.flaresRequested = false;
    c.horn = o.horn;
    this.lookT = (this.lookT ?? 0) + dt;
    if (this.lookT > 1.5) {
      this.look[0] *= Math.exp(-2 * dt);
      this.look[1] *= Math.exp(-2 * dt);
    }
    this.draw(dt);
  }

  /** One round where you look, from the hip one-handed (the walk's rifle and its magazine). */
  fire() {
    const W = this.walk, c = this.c;
    if (W.tool !== 'rifle') return W.say('No weapon out (1: the rifle)', 1.5);
    if ((W.ammo ?? 30) <= 0) return W.say('Magazine empty – get off to reload', 2);
    W.ammo = (W.ammo ?? 30) - 1;
    const cam = this.view.camera;
    const d = cam.getWorldDirection(new THREE.Vector3());
    const head = bikeToWorld(c, [c.spec.B.seatX, c.spec.B.seatH + 0.75, 0]);
    const muzzle = [head[0] + d.x * 0.6, head[1] - 0.15 + d.y * 0.6, head[2] + d.z * 0.6];
    const s = 0.012 * rideSpread(this.me, c);
    const r = () => (Math.random() - 0.5) * s;
    shoot(this.sim, muzzle, [d.x + r(), d.y + r(), d.z + r()], { player: true });
    c.bk.firing = 0.15;
    this.aimT = 1.5;
    W.sound?.shot?.();
  }

  /** The chase camera (it does not lean with it) and the instruments. */
  draw(dt) {
    const c = this.c, S = c.spec, K = c.bk;
    const a = c.yaw + this.look[0];
    const back = new THREE.Vector3(-Math.cos(a), 0, Math.sin(a));
    const target = new THREE.Vector3(c.x, c.y + 1.3, c.z);
    const d = 3.6 + Math.min(3, Math.abs(c.u) * 0.08);
    const want = target.clone().addScaledVector(back, d * Math.cos(this.look[1])).add(new THREE.Vector3(0, 0.6 + d * Math.sin(this.look[1] + 0.12), 0));
    if (!this.camPos) this.camPos = want.clone();
    this.camPos.lerp(want, Math.min(1, dt * 6));
    const gy = this.walk.floorAt?.(this.camPos.x, this.camPos.z, this.camPos.y + 1) ?? -Infinity;
    if (Number.isFinite(gy) && this.camPos.y < gy + 0.5) this.camPos.y = gy + 0.5;
    const cam = this.view.camera;
    cam.position.copy(this.camPos);
    cam.up.set(0, 1, 0);
    cam.lookAt(target.clone().add(new THREE.Vector3(Math.cos(c.yaw), 0, -Math.sin(c.yaw)).multiplyScalar(3)));
    cam.updateMatrixWorld();
    if (!this.hud) return;
    const kmh = Math.round(Math.abs(c.u) * 3.6);
    const lean = Math.round((Math.abs(c.roll) * 180) / Math.PI);
    const warn = [];
    if (c.burning) warn.push('🔥 ON FIRE');
    if (!S.bicycle && !c.running && c.crank <= 0) warn.push(c.fuel <= 0.05 ? '⚠ NO FUEL' : 'engine off: R to start');
    if (K.wobble) warn.push('wobbling: not trained to ride this');
    if (K.wheelie > 0.12) warn.push('WHEELIE');
    if (c.air) warn.push('AIRBORNE');
    if (c.damage > 0.05) warn.push(`damage ${Math.round(c.damage * 100)}%`);
    this.hud.textContent =
      `${c.label.toUpperCase()}  ${String(kmh).padStart(3)} km/h   lean ${String(lean).padStart(2)}°` + (S.bicycle ? '' : `   gear ${c.gear}  ${String(Math.round(c.rpm)).padStart(5)} rpm   fuel ${c.fuel.toFixed(1)} l`) + '\n' +
      keysetLine(this.keyset ?? (S.bicycle ? 'bicycle' : 'motorcycle')) +
      (warn.length ? `\n${warn.join('   ')}` : '');
  }

  /** E: off on its left (once it is slow), the bike on its stand. */
  tryExit(force = false) {
    const c = this.c;
    if (!force && Math.abs(c.u) > 2.5) return this.walk.say('Slow down first', 1.5);
    const sides = [-1, 1].map((s) => bikeToWorld(c, [c.spec.B.seatX, 0.2, s * 0.85]));
    const free = sides.find((p) => !this.walk.blocked?.(p[0], p[2], c.y, 1.6)) ?? sides[0];
    this.end(force && Math.abs(c.u) > 2.5 ? 'You throw yourself off' : null, [free[0], c.y, free[2]]);
  }

  dispose() {
    if (this.done) return;
    const c = this.c;
    super.dispose();
    c.bk.aim = false;
    c.bk.firing = 0;
    if (c.spec.bicycle) c.running = false;
  }
}
