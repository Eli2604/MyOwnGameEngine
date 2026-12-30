import { applyKit } from '../ai/loadout.js';
import { startAct } from './acts.js';
import { emitSound } from '../ai/perception.js';
import { impact } from './impact.js';
import { tuned } from '../rig/rigTuning.js';

/**
 * The catapult and its crew (PLAN2 H, library/models/catapult.json), a shot after another:
 *
 *  1. wind: two men at the windlass haul the arm down (it turns back and down, the springs
 *     twisting tighter); meanwhile the loader fetches a bolt from the pile and lays it in the cup;
 *  2. light: the torch man lights his torch at the brazier and holds it to the bolt's head;
 *  3. the commander calls "Loose!", the release man cuts the cord;
 *  4. the swing: the arm driven by its springs (their torque, the arm's and the bolt's weight, its
 *     inertia), the bolt let go when the arm is at the release angle, flying on at the speed of the
 *     arm's end (a projectile: sim/explosions.js; burning, it sets what it lodges in alight); the
 *     arm slams into the padded crossbar.
 *
 * The arm's angle: from the vertical, forward positive (0 straight up; wound down it is ~-110°).
 * C: { state, theta, omega, t, shots, loaded, lit, ... } on world.catapults[k].
 */
// its numbers: public/examples/rigs/catapult.rig.json, rig catapult's tuning (PLAN3 HH, FEAT-206 WP-3; live: the Rig workbench's Tuning): armKg, boltKg, cocked (°), stop (°), overSpring (°), wind (s)
export const CATAPULT = tuned('catapult#catapult');
const D2R = Math.PI / 180;

/** A point of the catapult's frame: local (across, up, forward) from its pivot, in the world. */
function local(C, x, y, z) {
  return [C.pivot[0] + C.across[0] * x + C.fwd[0] * z, C.pivot[1] + y, C.pivot[2] + C.across[2] * x + C.fwd[2] * z];
}
/** The arm's end (the cup) at angle th (deg). */
export const cupAt = (C, th) => local(C, 0, C.arm * Math.cos(th * D2R), C.arm * Math.sin(th * D2R));

/** The spring's stiffness (N·m/rad) for its energy between wound and the stop. */
function stiffness(C) {
  const free = (CATAPULT.stop + CATAPULT.overSpring) * D2R, a = CATAPULT.cocked * D2R, b = CATAPULT.stop * D2R;
  return (2 * C.power) / ((free - a) ** 2 - (free - b) ** 2);
}

/** The crew of catapult k (by role). */
function crewOf(w, C) {
  const out = {};
  for (const e of w.enemies ?? []) if (e.catapultCrew && !e.dead && e.catapultOwner === C.owner) (out[e.catapultCrew.role] ??= []).push(e);
  return out;
}

/** Every step: each catapult's shot along; its arm. */
export function stepCatapults(sim, dt) {
  const w = sim.world;
  if (!w.catapults?.length) return;
  // (the crew: to their catapult, the nearest; their stations where they stood)
  for (const e of w.enemies ?? []) {
    if (!e.catapultCrew || e.catapultOwner != null) continue;
    let best = null, bd = Infinity;
    for (const C of w.catapults) {
      const d = Math.hypot(C.pivot[0] - e.p[0], C.pivot[2] - e.p[2]);
      if (d < bd) (bd = d), (best = C);
    }
    e.catapultOwner = best?.owner;
    if (e.kit && !e.kitGiven) applyKit(e); // (empty-handed: ai/loadout.js)
    e.station = e.p.slice();
    e.yaw = Math.atan2(best.pivot[0] - e.p[0], best.pivot[2] - e.p[2]);
  }
  const t = w.time ?? 0;
  for (const C of w.catapults) {
    C.state ??= 'rest';
    C.theta ??= CATAPULT.stop;
    C.omega ??= 0;
    C.t = (C.t ?? 0) + dt;
    const crew = crewOf(w, C);
    const one = (r) => crew[r]?.[0];
    const free = (e) => e && !e.actTask;
    switch (C.state) {
      case 'rest': {
        if (C.t < (C.shots ? C.interval : 3)) break;
        C.state = 'wind';
        C.t = 0;
        // the winders at the windlass; the loader to the pile and back with a bolt to the cup
        for (const e of crew.winder ?? []) startAct(sim, e, 'catapult', [{ anim: 'haulRope', dur: CATAPULT.wind }]);
        const L = one('loader');
        if (L) {
          const cup = cupAt(C, CATAPULT.cocked);
          const by = [cup[0] - C.fwd[0] * 0.6 + C.across[0] * 0.5, L.p[1], cup[2] - C.fwd[2] * 0.6 + C.across[2] * 0.5];
          startAct(sim, L, 'catapult', [
            { to: [C.pile[0] + C.across[0] * 0.8, L.p[1], C.pile[2] + C.across[2] * 0.8] },
            { anim: 'pickup', dur: 1.3, end: (s, m) => (m.carrying = 'bolt') },
            { to: by, face: C.fwd },
            { anim: 'placeCharge', dur: 1.6, at: 1.0, fire: (s, m) => ((m.carrying = null), (C.loaded = true)) },
            { to: L.station },
          ]);
        } else C.loaded = true;
        break;
      }
      case 'wind': {
        // the arm hauled down over the windlass's time
        const u = Math.min(1, C.t / CATAPULT.wind);
        C.theta = CATAPULT.stop + (CATAPULT.cocked - CATAPULT.stop) * u;
        if (u >= 1 && C.loaded) {
          C.state = 'light';
          C.t = 0;
          const T = one('torch');
          if (T && C.burning) {
            const cup = cupAt(C, CATAPULT.cocked);
            const by = [cup[0] - C.across[0] * 0.7, T.p[1], cup[2] - C.across[2] * 0.7];
            startAct(sim, T, 'catapult', [
              { to: [C.brazier[0] - C.across[0] * 0.5, T.p[1], C.brazier[2] - C.across[2] * 0.5] },
              { anim: 'pickup', dur: 1.3, end: (s, m) => (m.carrying = 'torch') },
              { to: by, face: C.across },
              { anim: 'placeCharge', dur: 2.2, at: 1.4, fire: () => (C.lit = true) },
              { to: T.station, end: (s, m) => (m.carrying = null) },
            ]);
          } else C.lit = !!C.burning;
        }
        break;
      }
      case 'light': {
        const T = one('torch');
        if ((C.lit || !C.burning) && (!T || free(T) || T.act?.k >= 4) && C.t > 0.5) {
          C.state = 'call';
          C.t = 0;
          const K = one('commander');
          if (K) startAct(sim, K, 'catapult', [{ anim: 'signalHalt', dur: 1.6 }]);
          w.events?.push({ type: 'shout', pos: (K ?? C).p?.slice?.() ?? C.pivot.slice(), time: t, name: 'the commander: "Loose!"' });
          emitSound(w, { pos: C.pivot, loudness_dB: 85, kind: 'shout' });
          const R = one('release');
          if (R) startAct(sim, R, 'catapult', [{ anim: 'stab', dur: 0.8 }]);
        }
        break;
      }
      case 'call': {
        if (C.t >= 1.2) {
          C.state = 'swing';
          C.t = 0;
          C.omega = 0;
          C.released = false;
        }
        break;
      }
      case 'swing': {
        swing(sim, C, dt);
        break;
      }
    }
  }
}

/** The arm's swing: the springs drive it, it lets the bolt go at the release angle, the stop. */
function swing(sim, C, dt) {
  const w = sim.world;
  const k = stiffness(C);
  const free = (CATAPULT.stop + CATAPULT.overSpring) * D2R;
  const L = C.arm;
  const mb = C.released ? 0 : CATAPULT.boltKg;
  const I = (CATAPULT.armKg * L * L) / 3 + mb * L * L;
  const steps = Math.ceil(dt / 0.001);
  const h = dt / steps;
  const rel = -(C.release ?? 45) * D2R;
  for (let s = 0; s < steps; s++) {
    const th = C.theta * D2R;
    // the springs' torque, and the weight of the arm (its middle) and of the bolt (its end): their
    // pull round the axle (sin θ: forward of the vertical it pulls the arm on down)
    const tau = k * (free - th) + 9.81 * (CATAPULT.armKg * L * 0.5 + mb * L) * Math.sin(th);
    C.omega += (tau / I) * h;
    C.theta += (C.omega * h) / D2R;
    if (!C.released && C.theta * D2R >= rel) {
      C.released = true;
      launch(sim, C);
    }
    if (C.theta >= CATAPULT.stop) {
      // into the padded crossbar: a thud
      impact(sim, { pos: local(C, 0, L * 0.4, 0.9), mass: CATAPULT.armKg / 3, velocity: [0, 0, -C.omega * L * 0.4], materials: ['oak', 'oak'], kind: 'strike', name: 'the catapult arm', effects: { crush: false, damage: false, knock: false, shockwave: false } });
      C.theta = CATAPULT.stop;
      C.omega = 0;
      C.state = 'rest';
      C.t = 0;
      C.loaded = false;
      C.lit = false;
      C.shots = (C.shots ?? 0) + 1;
      return;
    }
  }
}

/** The bolt off the arm: at the speed of its end, along its path there (the tangent). */
function launch(sim, C) {
  const w = sim.world;
  const th = C.theta * D2R;
  const v = C.omega * C.arm;
  const p = cupAt(C, C.theta);
  // the tangent of the arm's end (local: up -sin θ, forward cos θ)
  const up = -Math.sin(th), fw = Math.cos(th);
  const vel = [C.fwd[0] * fw * v, up * v, C.fwd[2] * fw * v];
  (w.projectiles ??= []).push({ type: 'arrow', p, v: vel, resting: false, bolt: true, burning: !!C.lit, burnLeft: C.lit ? 40 : 0, mass: CATAPULT.boltKg });
  C.lastShot = { p: p.slice(), v: vel.slice(), speed: v, time: w.time };
  w.events?.push({ type: 'catapult', pos: p.slice(), time: w.time, name: `the catapult looses (${v.toFixed(0)} m/s${C.lit ? ', burning' : ''})` });
  emitSound(w, { pos: C.pivot, loudness_dB: 100, kind: 'catapult' });
}
