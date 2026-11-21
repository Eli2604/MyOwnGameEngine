import { canMount, mountHorse, dismountHorse, rideHorse, HORSE_GEARS } from '../ai/riding.js';
import { knows } from '../ai/skills.js';
import { loudNoise } from '../sim/animals.js';
import { fireNear } from '../sim/fear.js';
import { SPECIES } from '../models/animal.js';

/**
 * Riding a horse yourself (PLAN3 Z; ai/riding.js, a saddled horse: models/animal.js tack). Walk up
 * to one and E by it: you swing up into the saddle.
 *
 *   W / S    on up a gait / back down one (halt, walk, trot, canter, gallop)
 *   A / D    the reins: it turns (tighter the slower; at a halt on the spot)
 *   mouse    look round from the saddle;   V  your eyes / from behind it
 *   E        get down (on its near side)
 * The horse goes where the ground lets it (it steps up what it can, refuses what it cannot). A
 * shot, a blast or a fire close by spooks it: it rears and bolts a moment; if you have not learnt
 * to ride (ai/skills.js 'rideHorse') it may throw you.
 */
export class HorseRide {
  constructor(walk, sim, a) {
    this.walk = walk;
    this.view = walk.view;
    this.sim = sim;
    this.a = a;
    this.me = { player: true, name: 'you', skills: walk.me?.skills, p: [walk.pos.x, walk.pos.y, walk.pos.z] };
    this.seat = mountHorse(a, this.me) ? 0 : -1;
    this.look = [0, -0.1];
    this.gear = 0;
    this.prev = new Set();
    this.bob = 0;
    if (typeof document === 'undefined') return;
    this.hud = document.createElement('div');
    this.hud.className = 'flightHud';
    Object.assign(this.hud.style, {
      position: 'fixed', left: '50%', bottom: '24px', transform: 'translateX(-50%)', padding: '8px 14px',
      font: '13px/1.4 ui-monospace, monospace', color: '#f2e8d8', background: 'rgba(30,18,8,0.55)', border: '1px solid #864',
      borderRadius: '6px', pointerEvents: 'none', zIndex: 30, whiteSpace: 'pre',
    });
    document.body.appendChild(this.hud);
    const unskilled = !knows(this.me, 'rideHorse');
    walk.say(`In the saddle – W/S a gait up / down, A/D the reins, E get down${unskilled ? ' – you have not learnt to ride: hold on' : ''}`, 5);
  }

  /** A saddled horse within reach of p (nobody on it), or null. */
  static near(w, p) {
    let best = null;
    for (const a of w.animals ?? []) {
      if (!SPECIES[a.species]?.rideable || !canMount(a, { player: true, p }, 2.6)) continue;
      const d = Math.hypot(a.p[0] - p[0], a.p[2] - p[2]);
      if (!best || d < best.d) best = { a, d };
    }
    return best?.a ?? null;
  }

  mouse(dx, dy) {
    this.look[0] = Math.max(-2.4, Math.min(2.4, this.look[0] - dx * 0.003));
    this.look[1] = Math.max(-1.1, Math.min(0.9, this.look[1] - dy * 0.003));
  }

  /** Your orders from the keys: a gait up or down at each press of W / S, the reins held with A / D. */
  ordersFrom(keys) {
    const pressed = (c) => keys.has(c) && !this.prev.has(c);
    if (pressed('KeyW')) this.gear = Math.min(4, this.gear + 1);
    if (pressed('KeyS')) this.gear = Math.max(0, this.gear - 1);
    this.prev = new Set(keys);
    return { gear: this.gear, turn: (keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0) };
  }

  update(dt, keys) {
    if (this.done) return;
    const a = this.a;
    const sim = this.sim;
    if (a.dead) return this.end('Your horse is down', dismountHorse(a));
    const boom = loudNoise(sim, a);
    const fire = fireNear(sim, a.p, 6);
    const spook = boom && Math.hypot(boom.p[0] - a.p[0], boom.p[2] - a.p[2]) < 40 ? { from: boom.p } : fire ? { from: fire.p } : null;
    const r = rideHorse(sim, a, this.ordersFrom(keys), dt, spook);
    if (r.thrown) return this.end(r.thrown, dismountHorse(a));
    if (a.ride?.spook && (sim.world.time ?? 0) < a.ride.spook.until) this.gear = Math.max(this.gear, 0);
    this.draw(dt);
  }

  toggleView() {
    this.outside = !this.outside;
    this.walk.say(this.outside ? 'From behind it (V: your eyes)' : 'Your eyes (V: from behind it)', 1.5);
  }

  draw(dt) {
    const a = this.a;
    const s = SPECIES[a.species].shoulder * (a.size ?? 1);
    const cam = this.view.camera;
    const v = a.speed ?? 0;
    this.bob += dt * (v < 0.1 ? 0 : 2 + v * 0.6);
    const bob = Math.sin(this.bob * Math.PI * 2) * Math.min(0.06, 0.01 + v * 0.006);
    const yaw = a.yaw ?? 0;
    if (this.outside) {
      const d = 5 + s * 2, ang = yaw + Math.PI + this.look[0];
      cam.position.set(a.p[0] + Math.sin(ang) * d, a.p[1] + s * 1.6 + 1.2 * (0.5 - this.look[1]), a.p[2] + Math.cos(ang) * d);
      cam.up.set(0, 1, 0);
      cam.lookAt(a.p[0], a.p[1] + s, a.p[2]);
    } else {
      // (your eyes over the saddle, a little behind the withers)
      cam.position.set(a.p[0] - Math.sin(yaw) * 0.12 * s, a.p[1] + s + 0.82 + bob, a.p[2] - Math.cos(yaw) * 0.12 * s);
      cam.up.set(0, 1, 0);
      cam.rotation.set(this.look[1], yaw + Math.PI + this.look[0], 0, 'YXZ');
    }
    cam.updateMatrixWorld();
    this.me.p = a.p.slice();
    if (this.hud) this.hud.textContent = `${HORSE_GEARS[this.gear].toUpperCase()}  ${v.toFixed(1)} m/s${a.ride?.spook && (this.sim.world.time ?? 0) < a.ride.spook.until ? '   SPOOKED!' : ''}\nW/S gait up / down   A/D reins   E get down   V view`;
  }

  eject() {
    this.walk.say('E to get down', 1.5);
  }

  tryExit() {
    this.end(null, dismountHorse(this.a));
  }

  end(msg, at) {
    this.dispose();
    this.walk.endFlight(msg, [at[0], at[1], at[2]]);
  }

  dispose() {
    if (this.done) return;
    this.done = true;
    this.hud?.remove();
    if (this.a.rider === this.me) dismountHorse(this.a);
  }
}
