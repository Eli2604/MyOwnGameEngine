import { keyLevel } from '../ui/analog.js';
import * as THREE from 'three';
import { carNear, boardCar, leaveCar, driverOf } from '../sim/cars.js';
import { rippleAt } from '../sim/launchers.js';
import { pedals, startEngine, stopEngine, carToWorld } from '../sim/carPhysics.js';
import { gateNear, gatePassable, requestGate, callsignOf } from '../sim/gates.js';
import { PlayerBoard } from '../vehicles/core/boardClip.js';
import { cursor, eventsOf } from '../sim/events.js';
import { carRot } from '../sim/carPhysics.js';
import { driverEye, mirrorWorld, adjustMirror, foldMirrors, hasMirrors, MIRROR_AIM } from '../sim/carMirrors.js';
import { makeHud, keysetLine, keyOf, remapKeys } from './rideHud.js';
import { wiperState, setWiperMode, washer, wiperBlades } from '../sim/carWipers.js';

/**
 * Driving a car yourself (one of the world's cars: sim/cars.js; the dynamics: sim/carPhysics.js).
 * Walk up to one and press E by a front door: you take the driver's seat (someone else at the
 * wheel: not this one) and turn the key. The simulation keeps stepping the car (sim/simulation.js
 * → stepCars): this only puts your hands and feet on its controls (c.input), follows it with the
 * camera and shows the instruments.
 *
 * Controls (an automatic)
 *   W / S        on / brake; held S at a standstill: into reverse (then S is on and W brakes)
 *   A / D        steer left / right (the wheel comes back when you let go)
 *   Space        the handbrake (the rear wheels lock: it slides)
 *   H            the horn;   R  the engine off / on (it cranks: a burnt engine or an empty tank won't start)
 *   G            at a closed gate (sim/gates.js: the military base's barrier): radio the base to
 *                raise it (the horn at it does too); the base answers (the radio, its words on
 *                the screen), a sentry raises it, it comes down behind you. A car not theirs (or
 *                them fighting you there): refused, and the sentries come for you
 *   mouse        look round it (the camera comes back behind it)
 *   E            get out (once it is slow); you are put down by the driver's door
 *   V            from the driver's seat (your eyes) or the chase camera behind it
 *   Z / X / C    held: a glance at the left, the right, the inside mirror (sim/carMirrors.js: what is behind
 *                you is in it, render/reflections.js); with it, I / K tilt it up / down, J / L turn it
 *   M            the door mirrors folded in, or out
 *   N            the wipers (sim/carWipers.js): auto (by the rain on the glass), off, intermittent, slow, fast, in turn
 *   T            one wipe; held: the washer's fluid on the windscreen and three wipes
 * You hear it (and every other car) from its engine, tyres and wind: audio/carSound.js. Rounds
 * hit you in it as on foot. An EV shows its charge and range (the motor's rpm, regenerating when
 * you brake or lift off); a hybrid its charge and whether its engine is running (EV / series /
 * parallel). The steering wheel in the cab turns with A / D (the steering ratio: sim/carPhysics.js)
 * and you are drawn at it, your hands on its rim (render/cars.js).
 */
const clamp = (v, a = -1, b = 1) => (v < a ? a : v > b ? b : v);

export class CarDrive {
  constructor(walk, sim, c) {
    this.walk = walk;
    this.view = walk.view;
    this.sim = sim;
    this.c = c;
    this.me = { player: true, name: 'you', mass: 85 };
    this.seat = driverOf(c) ? -1 : boardCar(c, this.me, 'drive');
    this.steer = 0;
    this.look = [0, 0];
    this.camPos = null;
    cursor(this, 'radio', { from: 'now' }).reset(eventsOf(sim.world));
    if (this.seat < 0) return;
    c.player = true;
    c.drive = null;
    if (!c.running) startEngine(c);
    this.keyset = CarDrive.keysetOf(c);
    this.hud = makeHud('car', this.keyset);
    this.indWasL = this.indWasR = this.hazWas = this.fogWas = false;
    c.indicator = c.indicator ?? null;
    c.hazard = c.hazard ?? false;
    c.fog = c.fog ?? false;
    c.fogFront = c.fogFront ?? false;
    c.fogRear = c.fogRear ?? false;
  }

  /** The key set of this vehicle: a tank and a rocket truck are not driven as a car. */
  static keysetOf(c) {
    return c.td ? 'tank' : c.rl ? 'rocketTruck' : 'car';
  }

  /** The car whose door you are by (sim/cars.js carNear), or null. */
  static near(w, p) {
    return carNear(w, p);
  }

  mouse(dx, dy) {
    this.look[0] = clamp(this.look[0] - dx * 0.004, -Math.PI, Math.PI);
    this.look[1] = clamp(this.look[1] - dy * 0.003, -0.5, 0.9);
    this.lookT = 0;
  }

  /** The controls from the keys (pure: the tests drive the car the same way): ahead, back 0..1, steer (+ left), handbrake, horn. */
  static controlsFrom(keys) {
    const k = (c) => keyLevel(keys, c); // (a gamepad's stick or trigger part way: ui/analog.js)
    return {
      ahead: Math.max(k('KeyW'), k('ArrowUp')),
      back: Math.max(k('KeyS'), k('ArrowDown')),
      steer: Math.max(k('KeyA'), k('ArrowLeft')) - Math.max(k('KeyD'), k('ArrowRight')),
      handbrake: !!k('Space'),
      horn: !!k('KeyH'),
    };
  }

  /** R: the engine off, or turn the key. */
  engine() {
    const c = this.c;
    if (c.running) {
      stopEngine(c, 'off');
      return this.walk.say(c.spec.single ? 'Power off' : 'Engine off', 1.5);
    }
    if (!startEngine(c)) this.walk.say(c.dead ? `It will not start: ${c.why ?? 'the engine is wrecked'}` : c.spec.single ? 'Starting up' : 'It is turning over', 2);
  }

  update(dt, keys) {
    if (this.done) return;
    keys = remapKeys(this.keyset, keys);
    const c = this.c;
    const o = CarDrive.controlsFrom(keys);
    // (the wheel turns as fast as hands turn it, and comes back by itself)
    this.steer += clamp(o.steer - this.steer, -dt * 3, dt * 3);
    c.input = { ...pedals(c, o.ahead, o.back), steer: this.steer, handbrake: o.handbrake };
    // (driving up to an area not built yet: held back, braked to a stop short of its edge: main.js followBorder)
    if (c.holdEdge) c.input = { throttle: 0, brake: 1, steer: this.steer, handbrake: false };
    // a tank: its turret (J / L), its gun (I / K), Space fires; a rocket truck: its pod the same,
    // Space a ripple straight out along it (sim/tankDynamics.js, sim/launchers.js)
    const k = (code) => (keys.has(code) ? 1 : 0);
    if (c.td || c.rl) {
      if (!this.kitSaid) {
        this.kitSaid = true;
        this.walk.say(c.td ? 'Tank – W/S, A/D (on the spot too); turret J/L, gun I/K, Space: fire' : 'Rocket truck – drive as a truck; the pod J/L, I/K, Space: a ripple of six', 5);
      }
      c.input = { throttle: o.ahead, brake: o.back, steer: this.steer, handbrake: false };
      const fire = keys.has('Space') && !this.fireWas;
      this.fireWas = keys.has('Space');
      if (c.td) {
        c.td.turretIn = k('KeyJ') - k('KeyL');
        c.td.elevIn = k('KeyI') - k('KeyK');
        if (fire) {
          if (c.td.reload > 0) this.walk.say(`Loading (${c.td.reload.toFixed(0)} s)`, 1);
          else c.td.fireReq = true;
        }
      } else {
        const R = c.rl;
        if (!R.ripple) {
          R.pod += (k('KeyJ') - k('KeyL')) * 0.35 * dt;
          R.el = Math.max(0, Math.min(1.0, R.el + (k('KeyI') - k('KeyK')) * 0.18 * dt));
        }
        if (fire) {
          // (where the pod points, at the range its elevation gives)
          const yaw = c.yaw + R.pod, range = (95 * 95 * Math.sin(2 * Math.max(0.25, R.el))) / 9.81;
          if (!rippleAt(c, [c.x + Math.cos(yaw) * range, c.y, c.z - Math.sin(yaw) * range])) this.walk.say(R.rockets > 0 ? 'Firing' : 'The pod is empty: reloading', 1.5);
        }
      }
    }
    // the horn at a closed gate: as good as a call (G)
    if (o.horn && !this.hornWas) {
      const g = gateNear(this.sim.world, [c.x, c.y, c.z], 18);
      if (g && !gatePassable(g)) this.radioGate();
    }
    this.hornWas = o.horn;
    c.horn = o.horn;
    this.mirrorKeys(keys, dt);
    this.radioLines();
    this.fireRequested = this.flaresRequested = false;
    // lights: indicators, hazard, fog
    const LI = keyOf(this.keyset, 'leftIndicator'), RI = keyOf(this.keyset, 'rightIndicator'), HZ = keyOf(this.keyset, 'hazard'), FG = keyOf(this.keyset, 'fog');
    if (LI && keys.has(LI) && !this.indWasL) { c.indicator = c.indicator === 'left' ? null : 'left'; c.hazard = false; if (c.indicator === 'left') c.indicator = 'left'; }
    this.indWasL = !!(LI && keys.has(LI));
    if (RI && keys.has(RI) && !this.indWasR) { c.indicator = c.indicator === 'right' ? null : 'right'; c.hazard = false; }
    this.indWasR = !!(RI && keys.has(RI));
    if (HZ && keys.has(HZ) && !this.hazWas) { c.hazard = !c.hazard; c.indicator = c.hazard ? 'hazard' : null; }
    this.hazWas = !!(HZ && keys.has(HZ));
    if (FG && keys.has(FG) && !this.fogWas) { const on = !(c.fogFront || c.fogRear); c.fogFront = c.fogRear = c.fog = on; }
    this.fogWas = !!(FG && keys.has(FG));
    this.wiperKeys(keys, dt);
    this.lookT = (this.lookT ?? 0) + dt;
    if (this.lookT > 1.5) {
      this.look[0] *= Math.exp(-2 * dt);
      this.look[1] *= Math.exp(-2 * dt);
    }
    if (c.burning && !this.warned) {
      this.warned = true;
      this.walk.say('🔥 The car is on fire – get out (E)', 4);
    }
    this.draw(dt);
  }

  /** The wipers (FEAT-356): N the setting in turn, T one wipe (held half a second: the washer and three). */
  wiperKeys(keys, dt) {
    const c = this.c;
    if (!wiperBlades(c).length) return;
    const N = keyOf(this.keyset, 'wipers'), T = keyOf(this.keyset, 'wipeOnce');
    if (N && keys.has(N) && !this.wipWas) {
      const order = ['auto', 'off', 'int', 'slow', 'fast'];
      const next = order[(order.indexOf(wiperState(c).set) + 1) % order.length];
      setWiperMode(c, next);
      this.walk.say({ auto: 'Wipers: auto (by the rain)', off: 'Wipers: off', int: 'Wipers: intermittent', slow: 'Wipers: slow', fast: 'Wipers: fast' }[next], 1.5);
    }
    this.wipWas = !!(N && keys.has(N));
    const t = !!(T && keys.has(T));
    if (t) this.washHeld = (this.washHeld ?? 0) + dt;
    if (t && !this.onceWas) setWiperMode(c, 'once');
    if (t && this.washHeld > 0.5 && !this.washed) (this.washed = true), washer(c, 1.2);
    if (!t) (this.washHeld = 0), (this.washed = false);
    this.onceWas = t;
  }

  /** The chase camera behind it (it does not roll with it) and the instruments. */
  draw(dt) {
    const c = this.c, S = c.spec;
    const a = c.yaw + this.look[0];
    const back = new THREE.Vector3(-Math.cos(a), 0, Math.sin(a));
    const target = new THREE.Vector3(c.x, c.y + S.H * 0.8, c.z);
    const d = S.L * 1.4 + 2.5 + Math.min(4, Math.abs(c.u) * 0.08);
    const want = target.clone().addScaledVector(back, d * Math.cos(this.look[1])).add(new THREE.Vector3(0, 1.4 + d * Math.sin(this.look[1] + 0.12), 0));
    if (!this.camPos) this.camPos = want.clone();
    this.camPos.lerp(want, Math.min(1, dt * 6));
    // (not under the ground)
    const gy = this.walk.floorAt?.(this.camPos.x, this.camPos.z, this.camPos.y + 1) ?? -Infinity;
    if (Number.isFinite(gy) && this.camPos.y < gy + 0.5) this.camPos.y = gy + 0.5;
    const cam = this.view.camera;
    if (this.cockpit) this.cockpitCam(dt);
    else {
      cam.position.copy(this.camPos);
      cam.up.set(0, 1, 0);
      cam.lookAt(target.clone().add(new THREE.Vector3(Math.cos(c.yaw), 0, -Math.sin(c.yaw)).multiplyScalar(2)));
      cam.updateMatrixWorld();
    }
    const kmh = Math.round(Math.abs(c.u) * 3.6);
    const ev = S.powertrain === 'electric', hyb = S.powertrain === 'hybrid';
    const gear = c.mode === 'D' ? `D${c.gear > 0 && !S.single ? c.gear : ''}` : c.mode;
    const E = S.engine;
    const top = ev ? S.motor.rpmMax : E.redline;
    const bar = '█'.repeat(Math.round((10 * Math.min(c.rpm, top)) / top)).padEnd(10, '·');
    const warn = [];
    if (c.burning) warn.push('🔥 ON FIRE');
    if (c.dead) warn.push(`⚠ ${ev ? 'DRIVE' : 'ENGINE'} DEAD (${c.why ?? 'wrecked'})`);
    else if (!c.running && c.crank <= 0) warn.push(ev && c.soc <= 0.01 ? '⚠ BATTERY FLAT' : !ev && !hyb && (c.why === 'out of fuel' || c.fuel <= 0.05) ? '⚠ NO FUEL' : `${ev || hyb ? 'off' : 'engine off'}${c.why && c.why !== 'off' ? ` (${c.why})` : ''}: R to start`);
    if (c.crank > 0) warn.push(S.single ? 'starting…' : 'cranking…');
    if (c.damage > 0.05) warn.push(`damage ${Math.round(c.damage * 100)}%`);
    // what a crash left it (sim/suvParts.js crashDamage: wreckInput holds it to this)
    const K = c.wreck;
    if (K && !K.engine) {
      if (K.wheels.includes(2)) warn.push('⚠ WHEEL BROKEN: dragging');
      else if (K.wheels.includes(1)) warn.push('wheel bent: pulls');
      if (K.radiator) warn.push('⚠ RADIATOR HOLED');
      if (Number.isFinite(K.vmax)) warn.push(`max ${Math.round(K.vmax * 3.6)} km/h`);
    }
    if (c.skid > 0.4) warn.push('SKIDDING');
    if ((c.regenF ?? 0) > 50 && c.running) warn.push('regen');
    const drive = { fwd: 'FWD', rwd: 'RWD', awd: '4×4', '4x4': '4×4 LOCK' }[S.drive.kind];
    const energy = ev
      ? `charge ${Math.round(c.soc * 100)}%  range ${Math.round(c.range)} km`
      : hyb
      ? `charge ${Math.round(c.soc * 100)}%  fuel ${c.fuel.toFixed(1)} l  engine ${c.ice.on ? c.ice.mode : 'off'}`
      : `fuel ${c.fuel.toFixed(1)} l`;
    // instruments and key set by the kind of vehicle: car / tank / rocket truck
    let instruments;
    if (c.td) {
      const T = c.td, deg = (r) => Math.round((r * 180) / Math.PI);
      instruments = `${c.label.toUpperCase()} TRACKED  ${String(kmh).padStart(3)} km/h   turret ${deg(T.turret)}°  gun ${deg(T.gunEl)}°  ${T.reload > 0 ? `loading ${T.reload.toFixed(1)} s` : 'gun ready'}  ammo ${(T.ammo ?? ['he']).join('/')}  fuel ${(c.fuel ?? 0).toFixed(0)} l`;
    } else if (c.rl) {
      const R = c.rl, deg = (r) => Math.round((r * 180) / Math.PI);
      instruments = `${c.label.toUpperCase()} ${drive}  ${String(kmh).padStart(3)} km/h   ${gear.padEnd(3)}  ${String(Math.round(c.rpm)).padStart(5)} rpm ${bar}   pod ${deg(R.pod)}°  elev ${Math.round(R.el * 100)}%  rockets ${R.rockets}   ${energy}`;
    } else {
      instruments = `${c.label.toUpperCase()} ${drive}  ${String(kmh).padStart(3)} km/h   ${gear.padEnd(3)}  ${String(Math.round(c.rpm)).padStart(5)} rpm ${bar}   ${energy}`;
    }
    const ind = c.hazard ? '◀▶' : (c.indicator === 'left' ? '◀' : c.indicator === 'right' ? '▶' : '');
    const fog = (c.fogFront || c.fogRear) ? 'fog' : '';
    const extras = [ind, fog].filter(Boolean).join(' ');
    const keys = this.keyset === 'car' ? keysetLine('car', ...(hasMirrors(c) ? ['carMirrors'] : [])) : keysetLine(this.keyset);
    this.hud.textContent =
      `${instruments}${extras ? '  ' + extras : ''}\n` + keys +
      (this.gateHint() ? `\n${this.gateHint()}` : '') +
      (warn.length ? `\n${warn.join('   ')}` : '');
  }

  /** G: radio the base to raise the gate you are at (sim/gates.js requestGate). */
  radioGate() {
    const w = this.sim.world, c = this.c;
    const g = gateNear(w, [c.x, c.y, c.z], 30);
    if (!g) return this.walk.say('No gate near enough to call', 2);
    if (g.state === 'broken') return this.walk.say(`${g.name}: smashed – drive on through`, 2);
    if (gatePassable(g)) return this.walk.say(`${g.name}: open – drive on through`, 2);
    this.gateReq = requestGate(w, g, { car: c, player: true, callsign: callsignOf(c) });
  }

  /** What the gates say on the radio (sim/gates.js), on the screen as you hear it. */
  radioLines() {
    for (const e of cursor(this, 'radio', { from: 'now' }).read(this.sim.world)) {
      if (e.type === 'radio' && e.gate && Math.hypot(e.pos[0] - this.c.x, e.pos[2] - this.c.z) < 80) this.walk.say(`📻 ${e.name}`, 4);
    }
  }

  /** X: no ejection seat (in a car with mirrors: a glance at the right one, mirrorKeys). */
  eject() {
    if (!hasMirrors(this.c)) this.walk.say('E to get out', 2);
  }

  /** V: your eyes in the driver's seat, or the chase camera. */
  toggleView() {
    this.cockpit = !this.cockpit;
    this.cockDir = null;
    this.walk.say(this.cockpit ? 'From the driver’s seat – Z / X / C: the left, right, inside mirror' : 'From behind', 2);
  }

  /** The mirrors from the driver's seat: a glance (Z / X / C held), adjusted (I / K, J / L), folded (M). */
  mirrorKeys(keys, dt) {
    const c = this.c;
    if (!hasMirrors(c)) return (this.glance = null);
    const k = (code) => (keys.has(code) ? 1 : 0);
    this.glance = keys.has('KeyZ') ? 'L' : keys.has('KeyX') ? 'R' : keys.has('KeyC') ? 'I' : null;
    if (this.glance && !c.td && !c.rl) adjustMirror(c, this.glance, (k('KeyJ') - k('KeyL')) * MIRROR_AIM.rate * dt, (k('KeyI') - k('KeyK')) * MIRROR_AIM.rate * dt);
    if (keys.has('KeyM') && !this.foldWas) this.walk.say(foldMirrors(c) ? 'Mirrors folding in' : 'Mirrors folding out', 1.5);
    this.foldWas = keys.has('KeyM');
  }

  /** Your eyes in the driver's seat (V), looking where you look, or at the mirror you glance at. */
  cockpitCam(dt) {
    const c = this.c;
    const R = carRot(c.yaw ?? 0, c.pitch ?? 0, c.roll ?? 0);
    const eye = carToWorld(c, driverEye(c), R);
    const P = this.glance ? mirrorWorld(c, this.glance, R) : null;
    let d;
    if (P) d = new THREE.Vector3(P.centre[0] - eye[0], P.centre[1] - eye[1], P.centre[2] - eye[2]).normalize();
    else {
      const a = (c.yaw ?? 0) + this.look[0], p = this.look[1] * 0.6 - 0.06;
      d = new THREE.Vector3(Math.cos(a) * Math.cos(p), Math.sin(p), -Math.sin(a) * Math.cos(p));
    }
    this.cockDir = this.cockDir ? this.cockDir.lerp(d, Math.min(1, dt * 9)).normalize() : d;
    const cam = this.view.camera;
    cam.position.set(eye[0], eye[1], eye[2]);
    cam.up.set(R[1], R[4], R[7]);
    cam.lookAt(eye[0] + this.cockDir.x, eye[1] + this.cockDir.y, eye[2] + this.cockDir.z);
    cam.updateMatrixWorld();
  }

  /** The gate you are at, in a word (the instruments' line). */
  gateHint() {
    const c = this.c;
    const g = gateNear(this.sim.world, [c.x, c.y, c.z], 30);
    if (!g) return '';
    if (g.state === 'closed') return this.gateReq && !this.gateReq.done && this.gateReq.answer !== 'denied' ? `${g.name}: waiting for ${g.callsign}` : `${g.name} closed: G (or the horn) to radio ${g.callsign}`;
    return `${g.name}: ${g.state}`;
  }

  /** E: out by the driver's door (or the other, if that side is blocked), once it is slow. */
  tryExit(force = false) {
    const c = this.c;
    if (!force && Math.abs(c.u) > 2.5) return this.walk.say('Slow down first', 1.5);
    const sx = c.seats[this.seat]?.at[0] ?? 0;
    const sides = [-1, 1].map((s) => carToWorld(c, [sx, 0.2, s * (c.spec.W / 2 + 0.7)]));
    const free = sides.find((p) => !this.walk.blocked?.(p[0], p[2], c.y, 1.6)) ?? sides[0];
    // stopped, by your own door: out by the getting-out clip (vehicles/core/boardClip.js), then on your feet where it leaves you
    const o = !force && Math.abs(c.u) < 0.5 && free === sides[0] ? PlayerBoard.forCar(c, 'out') : null;
    if (o && this.walk.boardByClip) {
      this.dispose();
      this.walk.flight = null;
      if (this.walk.boardByClip({ ...o, dir: 'out' }, (R) => this.walk.endFlight(null, [R.p[0], c.y, R.p[2]]))) return;
    }
    this.end(force && Math.abs(c.u) > 2.5 ? 'You throw yourself out' : null, [free[0], c.y, free[2]]);
  }

  end(msg, at) {
    this.dispose();
    this.walk.endFlight(msg, [at[0], at[1], at[2]]);
  }

  dispose() {
    if (this.done) return;
    this.done = true;
    this.hud?.remove();
    const c = this.c;
    if (this.seat >= 0) {
      leaveCar(c, this.me);
      c.player = false;
      c.horn = false;
      c.input = { throttle: 0, brake: 1, steer: 0, handbrake: true };
    }
  }
}
