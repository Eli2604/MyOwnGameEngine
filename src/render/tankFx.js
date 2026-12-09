import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { Puffs } from './flights.js';
import { MATERIALS } from '../sim/materials.js';
import { RigPointLight } from './lightRig.js';

/**
 * What a tank's gun does in the air (sim/tankGun.js): its rounds' tracers, the blast at its muzzle,
 * where its rounds strike. (The blast itself, its fireball's flash and sparks, the debris and the
 * chips are the simulation's and drawn as theirs: render/view.js, render/debris.js.)
 *
 *  - the tracer (w.tankShots): the round's glowing base flying with it (its head where the round is
 *    now, along its path as the sim flies it: the arc and all), a streak behind it as long as the
 *    eye holds it (STREAK s of its flight: tracerStreak), then, once it has struck, the streak
 *    running into the point of impact and fading;
 *  - the muzzle blast (w.muzzleBlasts): the flash (a light, the fireball out of the muzzle), the
 *    ring of smoke round the muzzle, the gun smoke drifting off, the dust kicked up off the ground
 *    in front of the tank;
 *  - the impact (w.tankImpacts): an HE round's dark smoke rising over the burst and the dust of
 *    what it struck (grey concrete, brown earth); a rod's sparks where it strikes, its spall's dust
 *    out of the back of what it went through, the earth thrown up where it digs in.
 * All of it the one particle system's (render/particles.js, through Puffs): the fire its 'fireball', the
 * smoke 'smoke', the dust off the ground and of what it struck 'dust' (lit, carried by the wind), the
 * rod's sparks streaking 'spark's.
 */
const TRACER = 0.35; // s the streak fades over after it struck
const STREAK = 0.05; // s of the flight behind the head the eye sees as a streak

/**
 * The tracer's streak along a shot's path (sim/tankGun.js shot.path: the points it has flown
 * through, its head the last): { head, tail } the streak's ends — the tail `len` m back along the
 * path from the head (never behind the muzzle). Pure (test/armourRange.test.js).
 */
export function tracerStreak(path, len) {
  const head = path[path.length - 1];
  let left = len;
  for (let i = path.length - 1; i > 0; i--) {
    const a = path[i - 1], b = path[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (d >= left) {
      const f = left / (d || 1);
      return { head, tail: [b[0] + (a[0] - b[0]) * f, b[1] + (a[1] - b[1]) * f, b[2] + (a[2] - b[2]) * f] };
    }
    left -= d;
  }
  return { head, tail: path[0] };
}
export class TankFx {
  constructor(parent) {
    this.root = new THREE.Group();
    parent.add(this.root);
    this.fx = new Puffs(this.root, 500);
    // the tracers: a stretched glowing box each (GL lines are one pixel), a pool
    this.tracers = Array.from({ length: 6 }, () => {
      const g = new THREE.Group();
      const core = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      const glow = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      g.add(core, glow, head);
      g.visible = false;
      for (const m of [core, glow, head]) cullDynamic(m);
      this.root.add(g);
      return { g, core, glow, head, shot: null, t0: 0 };
    });
    // the impacts' light (one, made now: a light added later would recompile every material)
    this.light = new RigPointLight(0xffa860, 0, 60, 2);
    this.root.add(this.light);
    this.lightT = 1e9;
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this.world = null;
  }

  setWorld(world) {
    this.world = world;
    // (what is already there is not played again)
    this.seen = { shots: new Set(world?.tankShots ?? []), blasts: new Set(world?.muzzleBlasts ?? []), hits: new Set(world?.tankImpacts ?? []) };
    for (const t of this.tracers) (t.g.visible = false), (t.shot = null);
    this.fx.clear();
  }

  update(dt) {
    const w = this.world;
    if (!w) return;
    dt = Math.min(0.1, Math.max(0, dt ?? 0.016));
    const now = performance.now() / 1000;
    this.seen ??= { shots: new Set(), blasts: new Set(), hits: new Set() };
    for (const s of w.tankShots ?? []) {
      // (a shot is drawn from the muzzle on, as it flies: its path grows step by step)
      if (this.seen.shots.has(s)) continue;
      this.seen.shots.add(s);
      const t = this.tracers.find((q) => !q.shot) ?? this.tracers.reduce((a, b) => (a.t0 < b.t0 ? a : b));
      t.shot = s;
      t.t0 = now;
      t.struck = null;
    }
    for (const b of w.muzzleBlasts ?? []) {
      if (this.seen.blasts.has(b)) continue;
      this.seen.blasts.add(b);
      this.muzzleBlast(b);
    }
    for (const q of w.tankImpacts ?? []) {
      if (this.seen.hits.has(q)) continue;
      this.seen.hits.add(q);
      this.impact(q);
    }
    for (const t of this.tracers) this.drawTracer(t, now);
    // the light of the last blast, dying away
    this.lightT += dt;
    this.light.intensity = this.lightT < 0.25 ? this.lightPower * (1 - this.lightT / 0.25) : 0;
    this.fx.update(dt);
  }

  /** A tracer: its head where the round is now, the streak behind it; once struck, run in and faded. */
  drawTracer(t, now) {
    const s = t.shot;
    if (!s) return;
    if (s.hitAt && t.struck == null) t.struck = now;
    const after = t.struck == null ? 0 : now - t.struck;
    if (after > TRACER || s.path.length < 1) {
      t.shot = null;
      t.g.visible = false;
      return;
    }
    // (the streak: STREAK s of flight at its muzzle velocity, shrinking into the point of impact once it struck)
    const v = s.kind === 'apfsds' ? 1700 : 1050;
    const { head, tail } = tracerStreak(s.path, Math.max(0.5, v * STREAK * (1 - after / TRACER)));
    const fade = t.struck == null ? 1 : 1 - after / TRACER;
    const u = t.struck == null ? 0 : 1;
    const l = Math.max(0.3, Math.hypot(head[0] - tail[0], head[1] - tail[1], head[2] - tail[2]));
    this._v.set(...tail);
    this._w.set(...head);
    const mid = this._v.clone().add(this._w).multiplyScalar(0.5);
    t.g.position.copy(mid);
    t.g.lookAt(this._w);
    t.core.scale.set(0.07, 0.07, l);
    t.glow.scale.set(0.3, 0.3, l);
    t.head.position.set(0, 0, l / 2);
    t.core.material.opacity = 0.95 * fade;
    t.glow.material.opacity = 0.35 * fade;
    t.head.material.opacity = u < 1 ? 1 : fade;
    t.g.visible = true;
  }

  /** The blast at the muzzle: flash, fireball, smoke ring, gun smoke, dust off the ground. */
  muzzleBlast(b) {
    const P = (p) => new THREE.Vector3(p[0], p[1], p[2]);
    const d = b.dir;
    const m = P(b.p);
    this.flashAt(b.p, 40);
    // the fireball out of the muzzle, along the gun
    for (let k = 0; k < 6; k++) {
      const s = 4 + k * 5;
      this.fx.emit(m.clone().addScaledVector(P(d), 0.4 + k * 0.5), 'fire', 1.6 + k * 0.4, P(d).multiplyScalar(s), 0.22);
    }
    // the ring of smoke round the muzzle (the gases out sideways) and the gun smoke drifting off
    const side = new THREE.Vector3(-d[2], 0, d[0]).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const r = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      this.puff(m.clone().addScaledVector(r, 0.4), 'smoke', 1.4, r.multiplyScalar(6).addScaledVector(P(d), 3), 3.5, '#b9b4ab');
    }
    for (let k = 0; k < 6; k++) this.puff(m.clone().addScaledVector(P(d), 1 + k * 1.5), 'smoke', 2.2, P(d).multiplyScalar(4 - k * 0.5).add(new THREE.Vector3(0, 0.6, 0)), 5, '#a8a39b');
    // the dust off the ground in front of the tank, blown out and up
    const g0 = (b.ground ?? b.p[1] - 2) + 0.3;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const q = new THREE.Vector3(b.p[0] - d[0] * 2 + Math.cos(a) * 1.5, g0, b.p[2] - d[2] * 2 + Math.sin(a) * 1.5);
      const v = new THREE.Vector3(Math.cos(a) * 5 + d[0] * 4, 0.8 + Math.random() * 1.2, Math.sin(a) * 5 + d[2] * 4);
      this.puff(q, 'dust', 1.8 + Math.random() * 1.4, v, 3 + Math.random() * 2, '#a08a68');
    }
  }

  /** Where a round struck: smoke, dust, sparks (the fireball and the debris are the simulation's). */
  impact(q) {
    const P = (p) => new THREE.Vector3(p[0], p[1], p[2]);
    const at = P(q.p);
    const n = P(q.n).normalize();
    const M = MATERIALS[q.mat];
    const ground = q.ground || /soil|sand|grass|mud|gravel/.test(M?.name ?? '');
    const dust = ground ? '#7d6a52' : `#${new THREE.Color(...(M?.color ?? [0.6, 0.6, 0.6]).map((c) => Math.min(1, c * 1.05))).getHexString()}`;
    if (q.kind === 'he') {
      this.flashAt(q.p, 60);
      // the burst's fire out of the face, the dark smoke rising over it, the dust of what it broke
      for (let k = 0; k < 10; k++) this.fx.emit(at.clone().addScaledVector(n, 0.5 + Math.random()), 'fire', 2.5 + Math.random() * 2, this.rand(n, 6, 3), 0.35);
      for (let k = 0; k < 10; k++) this.puff(at.clone().addScaledVector(n, 1 + Math.random() * 1.5), 'smoke', 3 + Math.random() * 2, this.rand(n, 2.5, 2).add(new THREE.Vector3(0, 2 + Math.random() * 2, 0)), 7 + Math.random() * 3, '#2e2b28');
      for (let k = 0; k < 14; k++) this.puff(at.clone().addScaledVector(n, 0.8), 'dust', 2 + Math.random() * 2, this.rand(n, 9, 5), 4 + Math.random() * 2, dust);
    } else if (q.kind === 'apfsds') {
      this.flashAt(q.p, 40);
      // the rod's strike: sparks (tungsten burns as it erodes), the dust of what it struck
      for (let k = 0; k < 14; k++) this.fx.emit(at.clone().addScaledVector(n, 0.2), 'fire', 0.35 + Math.random() * 0.3, this.rand(n, 25, 18), 0.25);
      for (let k = 0; k < 40; k++) this.fx.emit(at.clone().addScaledVector(n, 0.2), 'spark', 0.03, this.rand(n, 22, 20), 0.3 + Math.random() * 0.5);
      for (let k = 0; k < (ground ? 14 : 8); k++) this.puff(at.clone().addScaledVector(n, 0.5), 'dust', ground ? 2.5 : 1.6, this.rand(ground ? new THREE.Vector3(0, 1, 0) : n, ground ? 7 : 5, 4), 4, dust);
    } else if (q.kind === 'exit') {
      // out of the back: the spall's dust cone, a few sparks
      for (let k = 0; k < 12; k++) this.puff(at.clone(), 'dust', 1.4 + Math.random(), this.rand(n, 14, 6), 3, dust);
      for (let k = 0; k < 8; k++) this.fx.emit(at.clone(), 'fire', 0.3, this.rand(n, 30, 10), 0.2);
      for (let k = 0; k < 24; k++) this.fx.emit(at.clone(), 'spark', 0.03, this.rand(n, 30, 14), 0.25 + Math.random() * 0.4);
    }
  }

  /** A velocity mostly along n (speed s), spread by `spread`. */
  rand(n, s, spread) {
    return new THREE.Vector3(n.x * s + (Math.random() - 0.5) * spread, n.y * s + (Math.random() - 0.5) * spread + 0.5, n.z * s + (Math.random() - 0.5) * spread);
  }

  /** A puff of the given colour (Puffs colours its kinds itself: smoke dark grey). */
  puff(p, kind, size, v, life, color) {
    this.fx.emit(p, kind, size, v, life, { color: new THREE.Color(color).toArray() });
  }

  flashAt(p, power) {
    this.light.position.set(p[0], p[1] + 0.5, p[2]);
    this.lightPower = power;
    this.lightT = 0;
  }
}
