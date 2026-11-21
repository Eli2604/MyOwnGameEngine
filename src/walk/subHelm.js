import { SUB } from '../sub/subLayout.js';
import { SUB_SIM } from '../sub/subSim.js';
import { subBoardingNear, holdHatch, subAt } from '../sub/subWorld.js';
import { intercept } from '../sub/subCaptain.js';
import { TORPEDO } from '../sub/torpedo.js';
import { bodyAt } from '../sim/walkBodies.js';

/**
 * You and a submarine (src/sub/: her simulation; walk/walk.js asks here).
 *
 *  - Aboard: from a boat alongside (E: up her side onto the casing; walk/boatRow.js), or from the
 *    quay or the water by her side (E). Her decks are a walk body: walk them, down her hatches
 *    (they open as you come to them, surfaced) and her ladders; she carries you as she goes.
 *  - The helm (E at the helmsman's station in the control room): you take her. Her captain stands
 *    by; what you set by hand her helmsman leaves alone, the rest he keeps:
 *      W / S        the telegraph (ahead / astern, by steps as you hold it)
 *      A / D        the rudder (to port / to starboard while held; amidships let go)
 *      R / F        the planes: rise / dive while held (let go: she holds the depth she is at)
 *      G / B        flood (the vents open) / blow (the bank's air) the main ballast while held
 *      1 2 3        surface / periscope depth / 60 m       C crash dive     X emergency blow
 *      Space        fire a bow tube at the nearest enemy heard or seen (straight ahead if none);
 *                   T the stern tube
 *      V            the periscope (up at periscope depth; the mouse turns it), V again: the helm
 *      E            hand her back to her captain
 *    The board: depth (her keel), the depth ordered, speed, course, the telegraph, rudder and
 *    planes, the main ballast, the air bank, the battery, the hull, her tubes, the sound room's
 *    contacts.
 *
 *   SubHelm.interact(walk, sim)   E: the helm, or aboard from by her side → true | a message | null
 *   SubHelm.hint(walk, w)         the hint where you stand (and her hatches held open for you)
 *   new SubHelm(walk, sim, S)     (a flight of the walk's: update, mouse, tryExit, dispose)
 */
export class SubHelm {
  /** The submarine whose helm is within reach of p (world): her record, or null. */
  static near(w, p) {
    for (const S of w.subs ?? []) {
      const sub = S.sub;
      if (sub.damage.sunk) continue;
      const q = sub.toShip(p);
      const h = sub.L.helm;
      if (Math.hypot(q[0] - h.at[0], q[2] - h.at[2]) < h.r && Math.abs(q[1] - h.at[1]) < 1.2) return S;
    }
    return null;
  }

  /** E: at her helm, take her; by her side (on the quay, in the water), aboard. */
  static interact(walk, sim) {
    const w = sim.world;
    const p = [walk.pos.x, walk.pos.y, walk.pos.z];
    const S = SubHelm.near(w, p);
    if (S) {
      walk.spraying = false;
      walk.arm = null;
      walk.flight = new SubHelm(walk, sim, S);
      if (walk.gun) walk.gun.visible = false;
      walk.aiming = false;
      if (walk.el?.mask) walk.el.mask.hidden = true;
      if (walk.lamp) walk.lamp.intensity = 0;
      walk.say('At the helm: W/S telegraph, A/D rudder, R/F planes, G/B flood/blow, 1 surface 2 periscope 3 deep, C crash dive, X emergency blow, Space/T fire, V periscope, E hand her back', 7);
      return true;
    }
    // (not already on her decks: by her side, aboard)
    const on = bodyAt(w, p[0], p[1], p[2]);
    if (!on?.sub) {
      const B = subBoardingNear(w, p, 3.2);
      if (B) {
        walk.pos.set(B.at[0], B.at[1], B.at[2]);
        return `Aboard ${B.S.sub.name}: her casing (the hatches open as you come to them)`;
      }
    }
    return null;
  }

  /** The hint where you stand; her hatches held open while you are at them. */
  static hint(walk, w) {
    const p = [walk.pos.x, walk.pos.y, walk.pos.z];
    holdHatch(w, p);
    if (SubHelm.near(w, p)) return 'E: take the helm';
    const on = bodyAt(w, p[0], p[1], p[2]);
    if (!on?.sub && subBoardingNear(w, p, 3.2)) return 'E: aboard the submarine';
    return null;
  }

  constructor(walk, sim, S) {
    this.walk = walk;
    this.view = walk.view;
    this.sim = sim;
    this.S = S;
    this.sub = S.sub;
    this.prevMode = S.ai?.mode;
    if (S.ai) S.ai.mode = 'player';
    this.look = [0, -0.05];
    this.scope = false;
    this.prevKeys = new Set();
    this.hud = typeof document !== 'undefined' ? document.createElement('div') : null;
    if (this.hud) {
      this.hud.className = 'flightHud';
      Object.assign(this.hud.style, {
        position: 'fixed', left: '12px', bottom: '16px', padding: '8px 12px', font: '12px/1.45 ui-monospace, monospace', color: '#ffd2c8', background: 'rgba(20,4,2,0.62)', border: '1px solid #844', borderRadius: '6px', pointerEvents: 'none', zIndex: 30, whiteSpace: 'pre',
      });
      document.body.appendChild(this.hud);
      this.mask = document.createElement('div');
      Object.assign(this.mask.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: 29, display: 'none', background: 'radial-gradient(circle at 50% 50%, transparent 0 34vh, #000 34.4vh)' });
      const cross = document.createElement('div');
      Object.assign(cross.style, { position: 'absolute', left: '50%', top: '50%', width: '50vh', height: '50vh', transform: 'translate(-50%,-50%)', background: 'linear-gradient(#0009,#0009) center/100% 1px no-repeat, linear-gradient(#0009,#0009) center/1px 100% no-repeat' });
      this.mask.appendChild(cross);
      document.body.appendChild(this.mask);
    }
  }

  mouse(dx, dy) {
    this.look[0] -= dx * 0.003;
    if (!this.scope) this.look[0] = Math.max(-2.6, Math.min(2.6, this.look[0]));
    this.look[1] = Math.max(-1.1, Math.min(0.9, this.look[1] - dy * 0.003));
  }

  /** The keys: what is held sets the blades, the telegraph and the valves; what is tapped gives an order. */
  update(dt, keys) {
    if (this.done) return;
    const sub = this.sub;
    const tap = (k) => keys.has(k) && !this.prevKeys.has(k);
    const S = SUB_SIM;
    const M = sub.manual;
    // the telegraph (stays where it is put)
    if (keys.has('KeyW') || keys.has('KeyS')) {
      M.throttle = true;
      sub.set.throttle = Math.max(-1, Math.min(1, sub.set.throttle + (keys.has('KeyW') ? 1 : -1) * 0.5 * dt));
      if (Math.abs(sub.set.throttle) < 0.03) sub.set.throttle = 0;
    }
    // the rudder (while held)
    const rd = (keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0);
    if (rd) {
      M.rudder = true;
      sub.set.rudder = rd * S.maxRudder * 0.8;
    } else if (M.rudder) {
      sub.set.rudder = 0;
      sub.auto.course = sub.body.yaw;
      M.rudder = false;
    }
    // the planes (while held; let go: the depth she is at held)
    const pl = (keys.has('KeyR') ? 1 : 0) - (keys.has('KeyF') ? 1 : 0);
    if (pl && sub.state !== 'surfaced') {
      M.planes = true;
      sub.set.bow = pl * 0.3;
      sub.set.stern = pl * 0.25;
    } else if (M.planes) {
      M.planes = false;
      sub.auto.depth = Math.max(SUB.draught + 3, sub.depth());
    }
    // the main ballast by hand: flood (the vents) / blow (the air)
    if (keys.has('KeyG')) {
      M.ballast = true;
      sub.valves.vents = true;
      sub.valves.blow = 0;
      if (sub.state === 'surfaced') {
        sub.hatchWant.bridge = sub.hatchWant.fore = sub.hatchWant.aft = false;
        sub.clearing = sub.clearing ?? 'dive';
      }
    } else if (keys.has('KeyB')) {
      M.ballast = true;
      sub.valves.vents = false;
      sub.valves.blow = 1;
    } else if (M.ballast) {
      M.ballast = false;
      sub.valves.vents = false;
      sub.valves.blow = 0;
      if (sub.clearing === 'dive' && !sub.seq) sub.clearing = null;
      if (sub.state !== 'surfaced') sub.auto.depth = Math.max(SUB.draught + 3, sub.depth());
    }
    if (tap('Digit1')) this.say(sub.order('surface'));
    if (tap('Digit2')) this.say(sub.order('periscope'));
    if (tap('Digit3')) this.say(sub.order(sub.state === 'surfaced' ? 'dive' : 'depth', 60));
    if (this.fireRequested) this.fire('bow');
    this.fireRequested = this.flaresRequested = this.clickRequested = false;
    this.prevKeys = new Set(keys);
    if (sub.damage.sunk) return this.end('She is lost: you get out as the sea comes in');
    this.draw();
  }

  say(t) {
    if (t) this.walk.say(t, 2.5);
  }

  /** C: crash dive (the walk's 'castOff' key). */
  castOff() {
    this.say(this.sub.order('crash'));
  }
  /** X: emergency blow (the walk's 'eject' key). */
  eject() {
    this.say(this.sub.order('emergencyBlow'));
  }
  /** T: the stern tube (the walk's 'missile' key). */
  missile() {
    this.fire('stern');
  }

  /** A tube at the nearest enemy (the sound room's or the periscope's), or straight ahead. */
  fire(end) {
    const sub = this.sub;
    const ids = sub.ready(end);
    if (!ids.length) return this.say(`no ${end} tube loaded`);
    const me = sub.toWorld([0, -2, 0]);
    const foe = (this.S.contacts ?? []).filter((c) => c.hostile && !c.torpedo).sort((a, b) => a.range - b.range)[0];
    let aim = { course: sub.body.yaw + (end === 'stern' ? Math.PI : 0), depth: 3.5 };
    if (foe) {
      const dived = foe.kind === 'submarine' && foe.o.state !== 'surfaced';
      const sol = intercept(me, foe.p, foe.v, TORPEDO.speed * 0.93);
      aim = { course: sol ? sol.yaw : -foe.brg, depth: dived ? foe.depth : foe.kind === 'boat' ? 1 : 3.5, homing: dived, at: !dived && sol ? sol.at : null, target: foe.o };
    }
    const r = sub.fire(ids[0], aim);
    this.say(r ? `${ids[0]} fired${foe ? ` at the ${foe.kind}, ${Math.round(foe.range)} m` : ''}` : sub.why);
  }

  /** V: the periscope, or back to the helm. */
  toggleView() {
    const sub = this.sub;
    if (!this.scope && sub.depth() > SUB_SIM.periscopeDepth + 4) return this.say('Too deep for the periscope: periscope depth first (2)');
    this.scope = !this.scope;
    sub.scopeUp = this.scope ? true : undefined;
    this.look = [0, 0];
    if (this.mask) this.mask.style.display = this.scope ? 'block' : 'none';
    this.say(this.scope ? 'Up periscope (the mouse turns it; V down)' : 'Down periscope');
  }

  /** Your eyes: at the helm (her motion yours), or at the periscope's head. */
  draw() {
    const sub = this.sub;
    const cam = this.view?.camera;
    if (!cam) return;
    const b = sub.body;
    let eye;
    if (this.scope) {
      const P = SUB.periscopes[0];
      eye = sub.toWorld([P.x, SUB.sail.top + 1.45 + 4.2 + 0.3, P.z]);
      if (sub.depth() > SUB_SIM.periscopeDepth + 4 && sub.state !== 'surfaced') this.toggleView();
    } else {
      const h = sub.L.helm.at;
      eye = sub.toWorld([h[0] - 0.35, h[1] + 1.62, h[2]]);
    }
    cam.position.set(eye[0], eye[1], eye[2]);
    cam.up.set(0, 1, 0);
    cam.rotation.set(this.look[1] + (this.scope ? 0 : b.pitch), b.yaw - Math.PI / 2 + this.look[0], this.scope ? 0 : -b.roll * 0.6, 'YXZ');
    cam.updateMatrixWorld();
    if (!this.hud) return;
    const d = sub.depth();
    const deg = (r) => Math.round(((((r * 180) / Math.PI) % 360) + 360) % 360);
    const kn = (v) => (v * 1.944).toFixed(1);
    const D = sub.damage;
    const tel = sub.ctl.throttle;
    const telS = Math.abs(tel) < 0.03 ? 'STOP' : `${tel > 0 ? 'AHEAD' : 'ASTERN'} ${Math.round(Math.abs(tel) * 100)}%`;
    const tubes = sub.tubes.map((t) => `${t.id}:${t.loaded ? 'READY' : t.reload ? `${Math.round((t.reload.t / t.reload.T) * 100)}%` : 'empty'}`).join(' ');
    const con = (this.S.contacts ?? []).slice(0, 5).map((c) => `${c.torpedo ? '!! TORPEDO' : c.kind} ${Math.round(c.bearing)}° ${Math.round(c.range)} m${c.hostile && !c.torpedo ? ' (enemy)' : ''}${c.seen ? ' seen' : ''}`).join('\n  ');
    this.hud.textContent =
      `${sub.name.toUpperCase()}  ${sub.state.toUpperCase()}${sub.seq ? ` · ${sub.seq.kind.toUpperCase()}` : ''}   DEPTH ${d.toFixed(1)} m${sub.auto.depth != null ? ` (ordered ${Math.round(sub.auto.depth)})` : ''}   ${kn(sub.u)} kn   COURSE ${deg(-b.yaw)}°\n` +
      `TELEGRAPH ${telS}   RUDDER ${Math.round((sub.ctl.rudder * 180) / Math.PI)}°   PLANES bow ${Math.round((sub.ctl.bow * 180) / Math.PI)}° stern ${Math.round((sub.ctl.stern * 180) / Math.PI)}°   PITCH ${((b.pitch * 180) / Math.PI).toFixed(1)}°\n` +
      `MAIN BALLAST ${Math.round(sub.mbtShare() * 100)}%${sub.valves.vents ? ' VENTS OPEN' : ''}${sub.valves.blow ? ' BLOWING' : ''}   AIR ${Math.round((sub.air / SUB_SIM.airBank) * 100)}%   BATTERY ${Math.round((sub.battery / SUB_SIM.battery) * 100)}%   HULL ${Math.round(D.hull * 100)}%${D.flood > 0.5 ? `   FLOODING ${Math.round(D.flood)} m³` : ''}${d > SUB.testDepth ? '   PAST TEST DEPTH' : ''}\n` +
      `TUBES ${tubes}   reloads fwd ${sub.racks.fore} aft ${sub.racks.aft}\n` +
      `SONAR ${con ? '\n  ' + con : 'nothing heard'}`;
  }

  tryExit() {
    this.end(null);
  }

  end(msg) {
    const sub = this.sub;
    const h = sub.L.helm.at;
    const at = sub.toWorld([h[0] - 0.9, h[1] + 0.05, h[2]]);
    this.dispose();
    this.walk.endFlight(msg ?? `You hand ${sub.name} back to her captain`, at);
  }

  dispose() {
    if (this.done) return;
    this.done = true;
    this.hud?.remove();
    this.mask?.remove();
    const sub = this.sub;
    for (const k of Object.keys(sub.manual)) sub.manual[k] = false;
    sub.scopeUp = undefined;
    if (this.S.ai) this.S.ai.mode = this.prevMode ?? 'hold';
    // (her helmsman keeps her as she is: her course, her depth)
    sub.auto.course = sub.body.yaw;
    if (sub.state !== 'surfaced' && !sub.seq) sub.auto.depth = Math.max(SUB.draught + 3, sub.depth());
  }
}

export { subAt };
