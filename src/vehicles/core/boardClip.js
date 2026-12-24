import { startRun, stepRun, rigKindOf } from '../../sim/boarding.js';
import { carToWorld } from '../../sim/carPhysics.js';
import { setDoor, DOOR_OPEN, carRunOpts } from '../../sim/occupants.js';
import { toWorld as hullToWorld } from '../../sim/buoyancy.js';

/**
 * You getting in (PLAN3 DA): the vehicle's getting-in clip played on you before you take the wheel,
 * the controls or the oars (rig/rigParts.js, sim/boarding.js: the door opened, in, sat down, shut;
 * up onto the helicopter's skid; over the boat's side by its step), seen from your eyes. It stands
 * in walk.js's flight while it plays (update, mouse, tryExit); at its end what was asked for takes
 * over (walk.js boardCarNow, boardHeliNow, boardBoatNow). Before, you were put straight into the seat.
 */
export class PlayerBoard {
  /** o: { kind, at (the seat), toWorld, setPart, W, dir ('in' | 'out'), then(run) (what takes over) } */
  constructor(walk, sim, o) {
    this.walk = walk;
    this.view = walk.view;
    this.sim = sim;
    this.o = o;
    this.look = [0, 0];
    this.done = false;
    const dir = o.dir ?? 'in';
    this.run = startRun({ kind: o.kind, clip: dir, at: o.at, W: o.W, toWorld: o.toWorld, setPart: o.setPart, from: dir === 'in' ? [walk.pos.x, walk.pos.y, walk.pos.z] : null, by: { player: true }, door: o.door, sx: o.sx });
  }
  /** A vehicle of the world as walk.js boards it: the run's options, or null (no clip for it: in at once). */
  static forCar(c, dir = 'in') {
    const s = c.seats?.find((q) => q.drive);
    if (!s || (dir === 'in' && s.who) || c.bk) return null;
    // (a shaped car's door is its body's, FEAT-260: the seat's, and you stand at its opening)
    return { kind: rigKindOf(c) === 'tank' ? 'tank' : rigKindOf(c) ?? 'car', at: s.at, W: c.spec?.W, toWorld: (l) => carToWorld(c, l), setPart: (id, u) => (/^door/.test(id) ? setDoor(c, id, DOOR_OPEN * u) : ((c.rigOpen ??= {})[id] = u)), ...carRunOpts(c, s) };
  }
  static forHeli(spec) {
    const h = spec?.ai;
    const s = h?.seats?.find((q) => q.role === 'pilot');
    if (!h || !s || typeof h.toWorld !== 'function') return null;
    return { kind: 'helicopter', at: s.at, W: 2.4, toWorld: (l) => h.toWorld(l), setPart: (id, u) => ((h.rigOpen ??= {})[id] = u) };
  }
  static forBoat(f) {
    const s = f?.seats?.find((q) => (q.drive || q.role === 'rower' || q.role === 'helm') && !q.who) ?? f?.seats?.find((q) => !q.who);
    if (!s || !f.body) return null;
    return { kind: 'boat', at: [s.x, s.y, s.z], W: f.params?.beam ?? 1.45, toWorld: (l) => hullToWorld(f.body, l), setPart: (id, u) => ((f.rigOpen ??= {})[id] = u) };
  }
  get ok() {
    return !!this.run;
  }
  mouse(dx, dy) {
    this.look[0] = Math.max(-1.6, Math.min(1.6, this.look[0] - dx * 0.004));
    this.look[1] = Math.max(-0.9, Math.min(0.9, this.look[1] - dy * 0.003));
  }
  update(dt) {
    if (this.done) return;
    const R = this.run;
    const going = stepRun(R, dt);
    const w = this.walk;
    w.pos.set(R.p[0], R.p[1], R.p[2]);
    // from your eyes: standing, crouched under the frame, sitting
    const low = /Sit|sit|Drive|crouch|Hatch/.test(R.anim ?? '') ? 0.95 : 1.6;
    const cam = this.view.camera;
    // (step by step into a shaped car, FEAT-328: your eyes over your hips as they go down and in, ducked under the frame)
    if (R.ik?.hips) cam.position.set(R.ik.hips[0], R.ik.hips[1] + 0.68 * Math.cos(Math.max(0, R.ik.lean)), R.ik.hips[2]);
    else cam.position.set(R.p[0], R.p[1] + low, R.p[2]);
    cam.rotation.set(this.look[1], R.yaw + Math.PI + this.look[0], 0, 'YXZ');
    cam.updateMatrixWorld();
    if (going) return;
    this.done = true;
    if (w.flight === this) w.flight = null;
    this.o.then?.(R);
  }
  /** (E while it plays: nothing; it is quick) */
  tryExit() {}
  eject() {}
  dispose() {
    this.done = true;
  }
}
