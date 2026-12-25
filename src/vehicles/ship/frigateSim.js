import { frigateLayout } from './frigateLayout.js';
import { makeRig, stepSail, dropNet, yardHeight, braceFor, SAIL, spread, RHO_AIR, sailColliders, sailNetTier, gridOf } from './sails.js';
import { CLOTH_TIERS } from '../../sim/lines.js';
import { makeHullModel, makeHullBody, stepHull, shipToWorld, worldToShip, pointVelocity, mulv, mulvT } from '../../physics/floating/hullDynamics.js';
import { makeAnchor, stepAnchor, makeCapstan, turnCapstan } from './anchors.js';
import * as gunsMod from './cannon.js';
import { attachLines, rigTensions } from './rigging.js';
import { rot, waveHeight } from '../../sim/buoyancy.js';

/**
 * The frigate as a ship: her hull afloat (src/physics/floating/hullDynamics.js), her sails in the wind
 * (src/vehicles/ship/sails.js), her rigging's loads (src/vehicles/ship/rigging.js), her anchors and capstan
 * (src/vehicles/ship/anchors.js), her guns (src/vehicles/ship/cannon.js). One object, stepped with the sea and the
 * wind it is in; the crew drive it through its controls, each moving at the rate they haul.
 *
 *   const ship = new Frigate({ x, z, heading, level, sails: 'set' | 'furled' });
 *   ship.step(dt, { wind: { speed, dir }, waves, t, level, floor(x, z), eye, hooks });
 *
 * env: wind { speed (m/s at 2 m over the sea, as the weather gives it), dir (degrees: where it
 * blows to, as the weather's windDir) } — over the sea it grows with height (the log profile:
 * sim/wind.js windAt, { sea: true }), ~25 % more at the yards; waves: the weather's spectrum (sim/waveSpray.js
 * seaWaves) or null; t: the waves' clock; floor(x, z): the sea bed's height; eye: the camera
 * (her sails' cloth by its distance: simulated within the tier's hangCloth.sailSim m (nets of the
 * one line simulation, sim/lines.js), laid as they fill and swaying to sailSway, none past it;
 * the force on her is the sailing model's either way); tier (the quality tier's name: high),
 * cloth ('sim' | 'sway' | 'still': her sails' cloth told, not by distance; near: true 'sim',
 * false 'still'), clothBudget ({ points }: the cloth points the fleet may still step: the world
 * shares them out, the nearest ship first), rain (0..1: it wets her canvas); gust (× the wind's speed: the
 * weather's gust on her now, sim/wind.js gustAt: its peak load on her canvas, which a gale splits, sails.js
 * sailClothLoad; her drive is the steady wind's); hooks
 * (the world: src/vehicles/ship/frigateWorld.js): { hit(p0, p1), strike(ball, hit), splash(e), sediment(e) }.
 *
 * Controls (rates: the crew's hauling; angles in radians):
 *   brace(yardId, angle, rate)       a yard braced round its mast (+ swings the port yardarm
 *                                    forward, the starboard arm aft: braced up for the wind from
 *                                    port, its lee braces hauled); braceMast(mast, angle), braceAll(angle)
 *   sheet(sailId, ease, rate)        a sheet eased (m: 0 home; a jib's clew swings that far)
 *   hoist(sailId, fraction, rate)    a yard hoisted (topsails, topgallants), a jib up its stay
 *   loose(sailId, rate) / furl(sailId, rate) / setFraction(sailId, f, rate)
 *                                    set from the clewlines, buntlines and brails (0 furled .. 1)
 *   trim()                           every yard braced for the apparent wind now (a sailor's rule)
 *   helm(angle, rate)                the rudder (rad, + to port: her bow turns to port); the wheel follows
 *   steer(heading | null)            the helmsman holding a heading (rad, as `heading`), or not
 *   letGo(anchorId, { scope })       the anchor dropped, its cable veered to scope (m) once it holds
 *   veer(anchorId, length)           more cable out (or less: then weigh)
 *   weigh(anchorId, rate, maxTorque) the capstan turned at rate (rad/s; 0 stops): the cable hauled
 *                                    in, unless it asks more torque than the men give (it stands)
 *   gun drill (guns.js): openPort, closePort, runIn, runOut, sponge, loadCartridge, loadWad,
 *                                    loadShot, ram, prime, elevate, fire(gunId, linstock)
 * State: ship.state { speed (m/s), knots, heading (rad), course, heel, pitch, leeway (rad), twa,
 * awa, aws, drive, side (N), rudder }, ship.sails[id], ship.yards[id], ship.tension[lineId],
 * ship.anchors[id], ship.capstan { angle, rate, torque, pawls, clicks }, ship.guns[id], ship.fx
 * (what happened: { id, kind, p, ... } for the drawing), ship.cost (ms a step).
 */

export const LOD = { near: 320 }; // m from the camera: cloth sails, rigging loads, the drawing's lines
const GRAV = 9.81;
const Z0 = 2e-4;
const LOG2 = 1 / Math.log(2 / Z0);
/** Where her flags' wind is taken: the gaff's peak, in her frame (m). */
export const FLAG_AT = [-21.6, 21, 0];

export class Frigate {
  constructor({ x = 0, z = 0, heading = 0, level = 0, sails = 'furled', hold = null } = {}) {
    this.L = frigateLayout();
    this.H = makeHullModel();
    this.body = makeHullBody(this.H, { x, z, level, yaw: heading });
    const rig = makeRig(this.L, { set: sails === 'set' ? 1 : 0 });
    this.rig = rig;
    this.yards = rig.yards;
    this.sails = rig.sails;
    this.rudder = { angle: 0, target: 0, rate: 0.15, max: (this.L.rudder.maxAngle * Math.PI) / 180 };
    this.autopilot = null;
    this.anchors = Object.fromEntries(this.L.anchors.map((A) => [A.id, makeAnchor(A)]));
    this.capstan = makeCapstan(this.L.capstan);
    this.guns = Object.fromEntries(this.L.guns.map((G) => [G.id, gunsMod.makeGun(G)]));
    this.balls = [];
    this.fx = [];
    this.fxId = 0;
    this.tension = {};
    this.lineAttach = attachLines(this.L);
    this.t = 0;
    this.level = level;
    this.hold = hold;
    this.tow = null; // { at: ship-frame point, F: world force (N) }: her boats towing, a warp
    this.loads = []; // [{ at: ship-frame point, F: world force (N) }]: the water she has taken in (src/vehicles/ship/damage.js)
    this.near = true;
    this.cost = { sails: 0, hull: 0, rest: 0, total: 0 };
    this.state = {};
    this.wind = { speed: 0, dir: 0 };
    this._F = [0, 0, 0];
    this._T = [0, 0, 0];
    this._sF = [0, 0, 0];
    this._sM = [0, 0, 0];
    this.summarize();
  }

  // ---------------------------------------------------------------- frames

  /** A point of the ship's frame in the world. */
  toWorld(p, o) {
    return shipToWorld(this.H, this.body, p, o);
  }

  /** A world point in the ship's frame. */
  toShip(p, o) {
    return worldToShip(this.H, this.body, p, o);
  }

  /** Her frame's pose: its origin (the waterline amidships) in the world and the rotation (row-major), yaw, roll, pitch. */
  pose() {
    const b = this.body;
    const o = this.toWorld([0, 0, 0]);
    return { p: o, R: b.R, yaw: b.yaw, roll: b.roll, pitch: b.pitch };
  }

  /** The true wind over the sea at a height over it (world, m/s). */
  trueWind(yOver, o = [0, 0, 0]) {
    const U = this.wind.speed ?? 0;
    const a = ((this.wind.dir ?? 0) * Math.PI) / 180;
    const f = Math.log(Math.max(0.2, yOver) / Z0) / Math.log(2 / Z0);
    o[0] = Math.cos(a) * U * f;
    o[1] = 0;
    o[2] = Math.sin(a) * U * f;
    return o;
  }

  /**
   * Her flags' wind: the apparent wind at the gaff's peak (the ensign's head), level, in her frame: what her flags
   * stream down (render/frigate.js waveFlags' flagWind; the world's, render/frigateSail.js, and the Rig's,
   * render/rigShipWeather.js).
   */
  flagWind(o = [0, 0, 0]) {
    const a = this.apparent(FLAG_AT);
    o[0] = a[0];
    o[1] = 0;
    o[2] = a[2];
    return o;
  }

  /** The apparent wind at a point of her frame, in her frame (the true wind there less her motion). */
  apparent(p, o = [0, 0, 0]) {
    const b = this.body;
    const R = b.R;
    const G = this.H.G;
    // (her turning in the world's axes, the wind's way: worked out once a pose)
    if (this._apR !== R) {
      this._apR = R;
      this._om = mulv(R, [b.wr, b.wy, b.wp], this._om ?? [0, 0, 0]);
      const a = ((this.wind.dir ?? 0) * Math.PI) / 180;
      this._wd = [Math.cos(a) * (this.wind.speed ?? 0), Math.sin(a) * (this.wind.speed ?? 0)];
    }
    const lx = p[0] - G[0], ly = p[1] - G[1], lz = p[2] - G[2];
    const dx = R[0] * lx + R[1] * ly + R[2] * lz;
    const dy = R[3] * lx + R[4] * ly + R[5] * lz;
    const dz = R[6] * lx + R[7] * ly + R[8] * lz;
    const om = this._om;
    const f = Math.log(Math.max(0.2, b.Y + dy - this.level) / Z0) * LOG2;
    const wx = this._wd[0] * f - (b.vx + om[1] * dz - om[2] * dy);
    const wy = -(b.vy + om[2] * dx - om[0] * dz);
    const wz = this._wd[1] * f - (b.vz + om[0] * dy - om[1] * dx);
    o[0] = R[0] * wx + R[3] * wy + R[6] * wz;
    o[1] = R[1] * wx + R[4] * wy + R[7] * wz;
    o[2] = R[2] * wx + R[5] * wy + R[8] * wz;
    return o;
  }

  // ---------------------------------------------------------------- controls: the sails

  brace(yardId, angle, rate = 0.1) {
    const Y = this.yards[yardId];
    if (!Y) return false;
    Y.braceTarget = Math.max(-SAIL.braceMax, Math.min(SAIL.braceMax, angle));
    Y.braceRate = rate;
    return true;
  }

  braceMast(mast, angle, rate) {
    for (const Y of Object.values(this.yards)) if (Y.def.mast === mast) this.brace(Y.id, angle, rate);
  }

  braceAll(angle, rate) {
    for (const id of Object.keys(this.yards)) this.brace(id, angle, rate);
  }

  sheet(sailId, ease, rate = 0.4) {
    const s = this.sails[sailId];
    if (!s) return false;
    s.easeTarget = Math.max(0, ease);
    s.easeRate = rate;
    return true;
  }

  hoist(sailId, fraction = 1, rate = 1 / 30) {
    const s = this.sails[sailId];
    if (!s || !s.hoists) return false;
    s.hoistTarget = Math.max(0, Math.min(1, fraction));
    s.hoistRate = rate;
    return true;
  }

  setFraction(sailId, f, rate = 1 / 25) {
    const s = this.sails[sailId];
    if (!s) return false;
    s.setTarget = Math.max(0, Math.min(1, f));
    s.setRate = rate;
    if (s.kind === 'triangle') this.hoist(sailId, s.setTarget, rate);
    return true;
  }

  loose(sailId, rate) {
    return this.setFraction(sailId, 1, rate);
  }

  furl(sailId, rate) {
    return this.setFraction(sailId, 0, rate);
  }

  /** Every sail set (or furled) at once, as it is now: for a scene starting under sail. */
  setAll(f = 1) {
    for (const s of Object.values(this.sails)) {
      s.set = s.setTarget = f;
      if (s.hoists) s.hoist = s.hoistTarget = f > 0 ? 1 : 0;
      dropNet(s);
      if (s.yard && s.hoists) this.yards[s.yard].y = yardHeight(this.yards[s.yard], s.hoist);
    }
  }

  /**
   * Every yard braced for the apparent wind at the mainyard now (a sailor's rule: sharp up close-hauled, square
   * running). next: after her next step, when she has felt the wind as it is then (a ship just put somewhere, a
   * film's beat with its own weather: her state's wind is still the last step's; else she is braced aback).
   */
  trim(rate = 0.2, next = false) {
    if (next) return void (this._trimNext = rate);
    const awa = this.state.awaSigned ?? 0;
    this.braceAll(braceFor(awa), rate);
  }

  // ---------------------------------------------------------------- controls: the helm

  helm(angle, rate = 0.15) {
    this.rudder.target = Math.max(-this.rudder.max, Math.min(this.rudder.max, angle));
    this.rudder.rate = rate;
    this.autopilot = null;
  }

  /** The helmsman holds a heading (rad, as `heading`), or lets go (null). */
  steer(heading, gain = 2.2) {
    this.autopilot = heading == null ? null : { heading, gain };
  }

  /** The wheel's angle for the rudder's now (rad; three and a half turns from hard over to hard over). */
  get wheel() {
    return (this.rudder.angle / this.rudder.max) * this.L.wheel.turnsLockToLock * Math.PI;
  }

  // ---------------------------------------------------------------- controls: the anchors

  letGo(anchorId, { scope = null } = {}) {
    const a = this.anchors[anchorId];
    if (!a || a.state !== 'stowed') return { ok: false, reason: a ? `the anchor is ${a.state}` : 'no such anchor' };
    a.state = 'falling';
    a.p = this.toWorld(a.def.anchor.ring);
    a.v = pointVelocity(this.H, this.body, a.def.anchor.ring);
    a.scope = scope ?? 0;
    a.autoScope = scope == null;
    a.hauling = 0;
    a.dug = 0;
    this.capstan.pawls = false;
    this.capstan.bars = false;
    this.emit('letGo', a.p, { anchor: anchorId });
    return { ok: true };
  }

  veer(anchorId, length) {
    const a = this.anchors[anchorId];
    if (!a) return false;
    a.scope = Math.min(a.def.cable.length, Math.max(0, length));
    a.autoScope = false;
    return true;
  }

  /** The capstan turned at rate (rad/s, the men at its bars): the anchor's cable hauled in. 0: stop (the pawls hold it). */
  weigh(anchorId, rate, maxTorque = Infinity) {
    const a = this.anchors[anchorId];
    if (!a) return false;
    a.hauling = Math.max(0, rate);
    a.maxTorque = maxTorque;
    this.capstan.pawls = true;
    this.capstan.bars = true;
    if (rate > 0) a.scope = 0;
    return true;
  }

  // ---------------------------------------------------------------- controls: the guns

  gunStep(fn, id, ...args) {
    const g = this.guns[id];
    if (!g) return { ok: false, reason: 'no such gun' };
    return gunsMod[fn](g, ...args);
  }
  openPort(id, rate) { return this.gunStep('openPort', id, rate); }
  closePort(id, rate) { return this.gunStep('closePort', id, rate); }
  runIn(id, rate) { return this.gunStep('runIn', id, rate); }
  runOut(id, rate) { return this.gunStep('runOut', id, rate); }
  sponge(id) { return this.gunStep('sponge', id); }
  loadCartridge(id) { return this.gunStep('loadCartridge', id); }
  loadWad(id) { return this.gunStep('loadWad', id); }
  loadShot(id) { return this.gunStep('loadShot', id); }
  ram(id) { return this.gunStep('ram', id); }
  prime(id) { return this.gunStep('prime', id); }
  elevate(id, rad) { return this.gunStep('elevate', id, rad); }
  fire(id, linstock) {
    const r = this.gunStep('fire', id, linstock);
    // (the priming flashes at the vent: a puff of smoke up out of the touch-hole)
    if (r.ok) this.emit('vent', this.toWorld(gunsMod.ventOf(this.guns[id])), { gun: id });
    return r;
  }
  /** The vent (touch-hole) of a gun, ship frame: where the match goes. */
  vent(id) { return this.guns[id] ? gunsMod.ventOf(this.guns[id]) : null; }

  /**
   * A gun cleared for action at once, loaded, run out and primed (no crew: for a scene, a test).
   * The crew do it step by step through the drill instead.
   */
  readyGun(id) {
    const g = this.guns[id];
    if (!g) return false;
    g.lid = g.lidTarget = 1;
    g.x = g.def.recoil;
    g.v = 0;
    for (const k of ['sponge', 'loadCartridge', 'loadWad', 'loadShot', 'ram']) gunsMod[k](g);
    g.x = 0;
    g.runTarget = null;
    gunsMod.prime(g);
    return true;
  }

  // ---------------------------------------------------------------- what happened

  emit(kind, p, more = {}) {
    const e = { id: ++this.fxId, kind, p: p ? p.slice() : null, t: this.t, ...more };
    this.fx.push(e);
    if (this.fx.length > 300) this.fx.splice(0, this.fx.length - 300);
    return e;
  }

  // ---------------------------------------------------------------- the step

  step(dt, env = {}) {
    if (!(dt > 0)) return this;
    const t0 = now();
    this.t += dt;
    if (env.wind) this.wind = env.wind;
    // (the weather's gust on her now, × the wind's speed: its peak load on her canvas, sails.js gustTear; not on her drive)
    this.gust = env.gust ?? null;
    if (env.level != null) this.level = env.level;
    const b = this.body;
    b.R = rot(b.yaw, b.roll, b.pitch);
    this.controls(dt);
    // near the camera or not
    const eye = env.eye;
    const eyeD = eye ? Math.hypot(eye[0] - b.X, eye[2] - b.Z) : 0;
    this.near = env.near ?? (eye ? eyeD < LOD.near : true);
    // the sails: their cloth simulated near, swaying farther off, none far off (the force on her the same)
    const ta = now();
    const wind = (p, o) => this.apparent(p, o);
    const g = mulvT(b.R, [0, -GRAV, 0]);
    const sF = this._sF.fill(0), sM = this._sM.fill(0);
    const CT = CLOTH_TIERS[env.tier] ?? CLOTH_TIERS.high;
    const lod = env.cloth ?? (env.near === true ? 'sim' : env.near === false ? 'still' : !eye || eyeD < CT.sailSim ? 'sim' : eyeD < CT.sailSway ? 'sway' : 'still');
    const budget = env.clothBudget ?? null;
    // (her sails' nets by the tier: src/files/rules/sailNet.json, FEAT-100)
    const gridWant = sailNetTier(env.tier).grid;
    // (rain on her canvas: wet in a few minutes, heavier; dry again in the wind)
    const rain = env.rain ?? 0;
    this.clothLod = lod;
    // (her masts, yards and hull as her sails' cloth meets them: FEAT-241)
    let colliders = lod === 'sim';
    if (colliders) sailColliders(this);
    // (a torn sail simulated farther, its rags and pieces meeting her rig and hull at mid distance too: SAIL.tornSim,
    // the rig file's, FEAT-247 (4))
    const tornSim = lod === 'sway' && env.cloth == null && env.near == null && eye ? Math.min(SAIL.tornSim ?? 0, CT.sailSway) : 0;
    for (const s of Object.values(this.sails)) {
      if (rain > 0 || s.wet > 0) s.wet = Math.max(0, Math.min(0.5, (s.wet ?? 0) + (rain > 0 ? rain / 120 : -(1 + this.wind.speed / 8) / 900) * dt));
      let sl = lod;
      if (eyeD < tornSim && !s.lost && ((s.torn ?? 0) > 0 || (s.rent ?? 0) > 0 || (s.net?.tornTo ?? 0) > 0)) {
        sl = 'sim';
        if (!colliders) (sailColliders(this), (colliders = true));
      }
      s.gridWant = gridWant;
      if (sl === 'sim' && budget && spread(s) >= 0.03 && !s.lost) {
        const NN = (s.net ? gridOf(s) : gridWant) ** 2;
        if (budget.points < NN) sl = 'sway';
        else budget.points -= NN;
      }
      stepSail(s, this.rig, dt, wind, g, this.t, sl, CT.sub, this.gust);
      // (shot through: a torn sail draws less, src/vehicles/ship/damage.js)
      // (and piece by piece, src/vehicles/ship/parts.js: s.keep, a sheet parted (flogging), a brace gone, burning)
      // (and as its net is torn, src/vehicles/ship/sails.js s.rent: what no longer hangs between its head and its clews, PLAN3 GD)
      if (s.torn > 0 || s.rent > 0 || s.keep < 1) {
        const keep = Math.max(0, 1 - Math.max(s.torn ?? 0, s.rent ?? 0)) * (s.keep ?? 1);
        for (let k = 0; k < 3; k++) (s.F[k] *= keep), (s.M[k] *= keep);
      }
      for (let k = 0; k < 3; k++) {
        sF[k] += s.F[k];
        sM[k] += s.M[k];
      }
    }
    // the spanker's gaff and boom where the sail has swung them
    const tb = now();
    // the anchors: their pull at the hawse
    const floor = env.floor ?? (() => this.level - 30);
    const anchorF = [];
    for (const a of Object.values(this.anchors)) {
      const hawse = this.toWorld(a.def.hawse.out);
      const F = stepAnchor(a, dt, { hawse, hawseV: pointVelocity(this.H, b, a.def.hawse.out), cathead: this.toWorld(a.def.anchor.ring), floor, level: this.level, cap: this.capstan });
      this.anchorStep(a, dt, floor);
      if (F[0] || F[1] || F[2]) anchorF.push([hawse, F]);
    }
    // the hull under it all
    const G = this.H.G;
    const sMG = [sM[0] - (G[1] * sF[2] - G[2] * sF[1]), sM[1] - (G[2] * sF[0] - G[0] * sF[2]), sM[2] - (G[0] * sF[1] - G[1] * sF[0])];
    const hullEnv = { level: this.level, waves: env.waves ?? null, t: env.t ?? this.t, rudder: this.rudder.angle, swell: env.swell ?? null };
    const Wd = this.H.D.windage;
    const ext = (body, h) => {
      const F = this._F.fill(0), T = this._T.fill(0);
      const Fw = mulv(body.R, sF), Tw = mulv(body.R, sMG);
      for (let k = 0; k < 3; k++) {
        F[k] += Fw[k];
        T[k] += Tw[k];
      }
      // the wind on her hull and rig (furled sails, spars, rigging)
      // a tow (her boats, a warp): a force at a point of her
      if (this.tow) addAt(body, this.H, this.tow.at, this.tow.F, F, T);
      for (const ld of this.loads) addAt(body, this.H, ld.at, ld.F, F, T);
      // (ropes and a fouled stem to another ship: src/ai/commanders/naval.js stepLinks)
      for (const ld of this.extra ?? []) addAt(body, this.H, ld.at, ld.F, F, T);
      // (her gear and load over what she was built for, wreckage alongside on its rigging: src/vehicles/ship/parts.js)
      for (const ld of this.partLoads ?? []) addAt(body, this.H, ld.at, ld.F, F, T);
      const pw = [Wd.x, Wd.y, 0];
      const va = this.apparent(pw);
      const half = 0.5 * RHO_AIR * Wd.cd;
      const fs = [half * Wd.front * va[0] * Math.abs(va[0]), 0, half * Wd.side * va[2] * Math.abs(va[2])];
      addAt(body, this.H, pw, mulv(body.R, fs), F, T);
      for (const [hw, af] of anchorF) addWorldAt(body, hw, af, F, T);
      if (this.hold) {
        // held where her voxels are (moored fore and aft): a soft spring on her place and heading
        const hd = this.hold;
        const o = this.toWorld([0, 0, 0]);
        const M = this.H.M;
        const k = M * (2 * Math.PI / (hd.period ?? 25)) ** 2;
        const c = 2 * 0.9 * Math.sqrt(k * M * 1.4);
        F[0] += -k * (o[0] - hd.x) - c * body.vx;
        F[2] += -k * (o[2] - hd.z) - c * body.vz;
        const I = this.H.mass.yaw;
        const ky = I * (2 * Math.PI / (hd.period ?? 25)) ** 2;
        let dy = body.yaw - hd.yaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        T[1] += -ky * dy - 2 * 0.9 * Math.sqrt(ky * I) * body.wy;
      }
      return { F, T };
    };
    stepHull(this.H, b, dt, hullEnv, ext);
    const tc = now();
    // the guns and their shot
    for (const gg of Object.values(this.guns)) {
      const r = gunsMod.stepGun(gg, dt);
      if (r) {
        const pW = this.toWorld(r.shot.p);
        const dW = mulv(b.R, r.shot.dir);
        this.emit('muzzle', pW, { gun: gg.id, dir: dW, side: gg.def.side });
        this.balls.push(gunsMod.makeBall(r.shot, pW, dW, pointVelocity(this.H, b, r.shot.p), gg.id));
        // the recoil's reaction on the ship, at the trunnions, along the bore backwards
        const J = mulv(b.R, r.shot.dir).map((x) => -x * r.impulse);
        this.impulse(this.toWorld(gg.def.trunnion), J);
      }
    }
    this.stepBalls(dt, env);
    this.tension = this.near ? rigTensions(this.L, this.rig, this.tension) : this.tension;
    this.summarize(sF);
    const t1 = now();
    this.cost = { sails: tb - ta, hull: tc - tb, rest: t1 - tc + (ta - t0), total: t1 - t0 };
    return this;
  }

  /** An impulse J (N·s, world) on her at world point p. */
  impulse(p, J) {
    const b = this.body;
    const H = this.H;
    const jb = mulvT(b.R, J);
    const dv = mulv(b.R, [jb[0] / H.mass.surge, jb[1] / H.mass.heave, jb[2] / H.mass.sway]);
    b.vx += dv[0];
    b.vy += dv[1];
    b.vz += dv[2];
    const r = [p[0] - b.X, p[1] - b.Y, p[2] - b.Z];
    const L = [r[1] * J[2] - r[2] * J[1], r[2] * J[0] - r[0] * J[2], r[0] * J[1] - r[1] * J[0]];
    const lb = mulvT(b.R, L);
    b.wr += lb[0] / H.mass.roll;
    b.wy += lb[1] / H.mass.yaw;
    b.wp += lb[2] / H.mass.pitch;
  }

  /** The anchor's cable at the capstan: veering (backwards, pawls off) or heaving in (the pawls clicking). */
  anchorStep(a, dt, floor) {
    for (const e of a.events) {
      if (e.kind === 'bottom') {
        this.emit('sediment', e.p, { anchor: a.id, v: e.v });
        // (let go without a scope asked: veer three times the depth and the hawse's height, the usual)
        if (a.autoScope) {
          const hw = this.toWorld(a.def.hawse.out);
          a.scope = Math.min(a.def.cable.length, 3.2 * (hw[1] - floor(a.p[0], a.p[2])) + 6);
        }
      } else this.emit(e.kind, a.p, { anchor: a.id });
    }
    const cap = this.capstan;
    if (a.hauling > 0 && a.state !== 'stowed') {
      // heaving in: the capstan's rate; the cable in by the drum's girth a turn
      // (the men at the bars push only so hard: past what they can give, the capstan stands, held by its pawls)
      const need = a.tension * (cap.def.drum.radius + 0.085);
      const dIn = need > (a.maxTorque ?? Infinity) ? 0 : Math.min(a.out, ((a.hauling * cap.def.haulPerTurn) / (2 * Math.PI)) * dt);
      cap.stalled = dIn === 0 && a.out > 0;
      a.out -= dIn;
      a.haulSpeed = dIn / dt;
      turnCapstan(cap, dIn, dt, a.tension);
      for (const e of cap.events) this.emit('pawl', this.toWorld(cap.def.at), { n: e.n });
      if (a.state === 'stowed') {
        a.hauling = 0;
        cap.rate = 0;
      }
      return;
    }
    a.haulSpeed = 0;
    if (a.payRate > 0) {
      // veering: the cable running out turns the capstan backwards, its pawls off
      cap.pawls = false;
      turnCapstan(cap, -a.payRate * dt, dt, 0);
    } else if (!Object.values(this.anchors).some((q) => q.hauling > 0 || q.payRate > 0)) {
      cap.rate = 0;
      cap.torque = 0;
    }
  }

  /** The balls in flight: the sea, the world in their way. */
  stepBalls(dt, env) {
    if (!this.balls.length) return;
    const hooks = env.hooks ?? {};
    const spec = env.waves?.waves?.length && env.waves.Hs > 0 ? env.waves : null;
    const tw = env.t ?? this.t;
    const level = this.level;
    const water = spec ? (x, z) => level + waveHeight(spec, x, z, tw) : () => level;
    const ev = [];
    for (const ball of this.balls) {
      ev.length = 0;
      gunsMod.stepBall(ball, dt, { water, hit: hooks.hit ?? null, strike: hooks.strike ?? null }, ev);
      for (const e of ev) {
        const fx = this.emit(e.kind, e.p, { gun: ball.from, v: e.v, E: e.E, n: e.n, broke: e.broke, graze: e.graze, mat: e.mat });
        if ((e.kind === 'splash' || e.kind === 'ricochet') && hooks.splash) hooks.splash(fx);
      }
    }
    this.balls = this.balls.filter((q) => !q.done);
  }

  /** The yards, sails, rudder, guns moving to what the crew are hauling them to. */
  controls(dt) {
    const toward = (v, t, r) => (Math.abs(t - v) <= r * dt ? t : v + Math.sign(t - v) * r * dt);
    for (const Y of Object.values(this.yards)) Y.brace = toward(Y.brace, Y.braceTarget, Y.braceRate);
    for (const s of Object.values(this.sails)) {
      // (its mast or yard shot away: gone over the side, it cannot be set)
      if (s.lost) s.setTarget = 0;
      s.set = toward(s.set, s.setTarget, s.setRate);
      s.hoist = toward(s.hoist, s.hoistTarget, s.hoistRate);
      s.ease = toward(s.ease, s.easeTarget, s.easeRate);
      if (s.yard && s.hoists) this.yards[s.yard].y = yardHeight(this.yards[s.yard], s.hoist);
    }
    if (this.autopilot) {
      // the helmsman: the rudder against the heading's error and the swing
      let e = this.autopilot.heading - this.body.yaw;
      e = Math.atan2(Math.sin(e), Math.cos(e));
      // (+ yaw turns her bow to starboard... the rudder + to port turns it to port: yaw falls)
      const want = -this.autopilot.gain * e + 6 * this.body.wy;
      this.rudder.target = Math.max(-this.rudder.max, Math.min(this.rudder.max, want));
      // (as quick as her helmsman is: ai/crewSkills.js shipPosts, 1 unrated)
      this.rudder.rate = 0.2 * (this.helmK ?? 1);
    }
    // (her rudder shot through or its head sprung: it goes over only so far, none if it is gone: src/vehicles/ship/parts.js)
    const rk = this.rudderK ?? 1;
    const t = rk < 1 ? Math.max(-this.rudder.max * rk, Math.min(this.rudder.max * rk, this.rudder.target)) : this.rudder.target;
    this.rudder.angle = toward(this.rudder.angle, t, this.rudder.rate);
  }

  /** Her state for the crew and the screen. */
  summarize(sF = this._sF) {
    const b = this.body;
    const R = b.R ?? rot(b.yaw, b.roll, b.pitch);
    const ub = mulvT(R, [b.vx, b.vy, b.vz]);
    const speed = Math.hypot(b.vx, b.vz);
    const tw = this.trueWind(10);
    const twb = mulvT(R, tw);
    // the angle off the bow the wind comes from (+ from starboard, −z)
    const from = (vx, vz) => Math.atan2(vz, -vx);
    const aw = this.apparent([this.H.G[0], 18, 0]);
    const S = this.state;
    S.speed = speed;
    S.knots = speed * 1.9438;
    S.surge = ub[0];
    S.sway = ub[2];
    S.heading = b.yaw;
    S.course = Math.atan2(-b.vz, b.vx);
    S.heel = b.roll;
    S.pitch = b.pitch;
    S.leeway = Math.atan2(ub[2], Math.max(0.05, Math.abs(ub[0])));
    S.twa = Math.abs(from(twb[0], twb[2]));
    S.twaSigned = from(twb[0], twb[2]);
    S.awa = Math.abs(from(aw[0], aw[2]));
    S.awaSigned = from(aw[0], aw[2]);
    if (this._trimNext != null) {
      const r = this._trimNext;
      this._trimNext = null;
      this.trim(r);
    }
    S.aws = Math.hypot(aw[0], aw[2]);
    S.drive = sF[0];
    S.side = sF[2];
    S.rudder = this.rudder.angle;
    S.wheel = this.wheel;
    S.position = this.toWorld([0, 0, 0]);
    S.sailsSet = Object.values(this.sails).filter((s) => spread(s) > 0.5).length;
    return S;
  }
}

function addAt(body, H, pShip, Fw, F, T) {
  const r = mulv(body.R, [pShip[0] - H.G[0], pShip[1] - H.G[1], pShip[2] - H.G[2]]);
  F[0] += Fw[0];
  F[1] += Fw[1];
  F[2] += Fw[2];
  T[0] += r[1] * Fw[2] - r[2] * Fw[1];
  T[1] += r[2] * Fw[0] - r[0] * Fw[2];
  T[2] += r[0] * Fw[1] - r[1] * Fw[0];
}

function addWorldAt(body, pW, Fw, F, T) {
  const r = [pW[0] - body.X, pW[1] - body.Y, pW[2] - body.Z];
  F[0] += Fw[0];
  F[1] += Fw[1];
  F[2] += Fw[2];
  T[0] += r[1] * Fw[2] - r[2] * Fw[1];
  T[1] += r[2] * Fw[0] - r[0] * Fw[2];
  T[2] += r[0] * Fw[1] - r[1] * Fw[0];
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
