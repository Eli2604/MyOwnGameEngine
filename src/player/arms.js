/**
 * Your weapon handling in the walk-through (player/walk.js), in one place that does not know how you
 * are seen: first person or third person (user, 2026-11-28: "both should be working with same logic
 * in terms of weapon handling, gear handling"). Pure logic (no three.js; test/arms.test.js runs the
 * same inputs in both views and gets the same results). The walker feeds it the controls and your
 * stance each step and acts on what it returns; only the camera and what is drawn differ.
 *
 *  - The gun is a weapon state (ai/weaponState.js), the same rules as the soldiers': the magazine
 *    empties round by round, each round's case comes out ('case' events: sim/brass.js), R reloads
 *    in phases (a tactical reload: a part-used magazine goes back in the pouch; an empty one drops
 *    out: 'magOut'), firing is held back until it is done, the time is the weapon's × your
 *    experience × what is fitted.
 *  - Attachments (ai/attachments.js): the optic's zoom levels (the wheel steps through them while
 *    aiming), the scope's overlay, the suppressor (the report quieter, the flash small, the round a
 *    little slower), the foregrip (less rise), the bipod (deployed prone or rested: the sway much
 *    less, the rise too), the launcher ('7' again: to it and back; its own rounds and reload;
 *    'gl' events with the arc's range for the leaf sight).
 *  - The sway (ai/sway.js): aiming, the sight wanders by your heart rate (it climbs while you run,
 *    eases while you stand), your stance and how tired you are; Shift while aiming holds your
 *    breath. Rounds go where the sight is: the shot's offset is the sway's.
 *  - The bullet cam (cinema/followCam.js): armed (F7), the next round you fire is followed.
 */
import { newGun, fireRound, beginReload, stepGun, cancelReload, pickUpMag, fireGL, reloadGL, whyNotFire, roundsOf, GUN, gunKey } from '../ai/weaponState.js';
import { swayState, stepSway, stanceOf, holdMaxOf } from '../ai/sway.js';
import { recoilSpec, riseFor, shotReaction, VIEW_SHARE } from '../ai/recoil.js';
import { GL } from '../ai/attachments.js';
import { EXPERIENCE } from '../ai/experience.js';
import { SIDEARM } from '../ai/loadout.js';

/** Hip-fire spread (rad, ~gaussian sd) and aimed spread (the gun's own, without the sway). */
export const SPREAD = { hip: 0.011, aimed: 0.0009 };
/** Single-shot guns (one round a pull). */
const SEMI = new Set(['marksman', 'pistol', 'shotgun']);

/** How far a 40 mm round goes fired at pitch (rad, up +) from h m over the ground where it lands (flat, no drag). */
export function glRange(pitch, h = 0, v = GL.v, g = 9.81) {
  const vx = v * Math.cos(pitch), vy = v * Math.sin(pitch);
  const t = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, h))) / g;
  return vx * t;
}
/** The pitch (rad, the low arc) that puts a 40 mm round at range m (null: out of reach). */
export function glPitchFor(range, v = GL.v, g = 9.81) {
  const s = (g * range) / (v * v);
  if (s > 1) return null;
  return 0.5 * Math.asin(s);
}

export class PlayerArms {
  /**
   * kit: your loadout (ai/loadout.js: primary, mags, attach); o.skill: your experience
   * (ai/experience.js level); o.fitness.
   */
  constructor(kit = {}, o = {}) {
    this.skill = o.skill ?? 'regular';
    this.fitness = o.fitness ?? 0.8;
    this.view = o.view ?? 'first'; // (not read by the logic: only the walker's camera)
    this.setKit(kit);
    this.aimK = 0;
    this.zoomI = 0;
    this.mode = 'gun'; // 'gun' | 'gl'
    this.exert = 0;
    this.sway = swayState({ holdMax: holdMaxOf(this.skill, this.fitness) });
    this.trigWas = false;
    this.shotCd = 0;
    this.bulletCam = false;
    this.climb = 0;
    this.time = 0;
  }
  /**
   * Your kit changed (a scene's loadout, the Rig's attachments): a new gun with its magazines, and
   * your sidearm's (ai/loadout.js SIDEARM: a pistol, the compact carbine) with its own. Each keeps
   * its rounds, magazines and reload while the other is in your hands (select; FEAT-225).
   */
  setKit(kit = {}) {
    const primary = kit.primary && GUN[gunKey(kit.primary)] && kit.primary !== 'flamer' && kit.primary !== 'none' ? kit.primary : 'rifle';
    const side = SIDEARM[kit.sidearm]?.arms ?? null;
    this.kitKey = JSON.stringify([primary, kit.mags, kit.attach ?? null, side, side ? kit.sideMags ?? null : null]);
    this.primary = primary;
    const K = EXPERIENCE[this.skill] ?? EXPERIENCE.regular;
    this.guns = {
      primary: newGun(primary, { mags: kit.mags ?? 4, attach: kit.attach, skillK: K.reload }),
      sidearm: side ? newGun(side, { mags: kit.sideMags ?? SIDEARM[kit.sidearm].mags, skillK: K.reload }) : null,
    };
    this.slot = 'primary';
    this.gun = this.guns.primary;
    this.R = recoilSpec(primary === 'carbine' ? 'rifle' : primary);
    this.aimSkill = K.aim;
    this.zoomI = 0;
    this.mode = 'gun';
  }
  /** The gun in your hands and what is fitted to it (the first-person view is fitted again when it changes). */
  get viewKey() {
    return `${this.kitKey}|${this.slot}`;
  }
  /**
   * To the gun of a slot ('primary' | 'sidearm'): the one in your hands put away (a reload under way
   * broken off), its rounds kept. False: no gun in that slot.
   */
  select(slot) {
    const g = this.guns?.[slot];
    if (!g) return false;
    if (slot === this.slot) return true;
    this.holster();
    this.slot = slot;
    this.gun = g;
    // (the compact 9 mm secondary kicks as itself: ai/recoil.js GUNS carbine, WP-SIDEARM)
    this.R = recoilSpec(slot === 'primary' ? (this.primary === 'carbine' ? 'rifle' : this.primary) : g.kind === 'secondary' ? 'carbine' : g.kind);
    this.zoomI = 0;
    this.mode = 'gun';
    this.trigWas = false;
    return true;
  }
  get fx() {
    return this.gun.fx;
  }
  /** The optic's zoom now (× ; 1 with iron sights) and its overlay ('scope' | 'reddot' | null). */
  zoomNow() {
    const Z = this.fx.zoom;
    return Z[Math.min(this.zoomI, Z.length - 1)];
  }
  /** Step through the zoom levels (the wheel while aiming). */
  zoomStep(d = 1) {
    const n = this.fx.zoom.length;
    this.zoomI = Math.max(0, Math.min(n - 1, this.zoomI + Math.sign(d)));
    return this.zoomNow();
  }
  /** '7' again: the launcher and back (with one fitted). */
  toggleGL() {
    if (!this.gun.gl) return { type: 'say', text: 'No launcher on this weapon' };
    this.mode = this.mode === 'gl' ? 'gun' : 'gl';
    return { type: 'say', text: this.mode === 'gl' ? `Under-barrel launcher (40 mm): ${this.gun.gl.loaded ? 'loaded' : 'empty'}, ${this.gun.gl.rounds} more` : 'Rifle' };
  }
  /** The stance for the sway now. */
  stanceNow(st = {}) {
    return stanceOf({ prone: !!st.prone, crouch: !!st.crouch, rested: !!st.rested, bipod: this.fx.bipod });
  }
  /** Is the bipod down (fitted, aiming, prone or rested)? */
  bipodDown(st = {}) {
    return this.fx.bipod && this.aimK > 0.5 && (!!st.prone || !!st.rested);
  }
  /** Your heart rate (beats a minute) from how hard you have been going. */
  heartRate() {
    return 68 + 92 * this.exert;
  }

  /**
   * One step. input: { trigger (held), aim (held), reload (pressed), holdBreath (held), canFire
   * (the gun in hand, not downed or in a vehicle), stance: { prone, crouch, rested, moving,
   * running } }. now: the world's time. Returns the events: 'shot' ({ offset: [yaw, pitch] rad from
   * the line of sight, weapon, velK, suppressed, flashK, kick (rad up), case, bulletCam }), 'gl'
   * ({ v, energy, pitch }), 'magOut' ({ rounds, kept }), 'magIn', 'bolt', 'reloadStart' ({ total,
   * tactical }), 'reloaded', 'glLoaded', 'dry', 'say' ({ text }).
   */
  step(dt, now, input = {}, rand = Math.random) {
    this.time = now;
    const ev = [];
    const st = input.stance ?? {};
    // how hard you have been going: your heart and your wind
    const target = st.running ? 1 : st.moving ? 0.35 : 0;
    this.exert += (target - this.exert) * Math.min(1, dt * (target > this.exert ? 0.16 : 0.07));
    // the reload (and the launcher's) moved on
    for (const e of stepGun(this.gun, now)) {
      if (e.type === 'done') ev.push({ type: 'reloaded', rounds: this.gun.mag });
      else ev.push(e);
    }
    // aiming: not while reloading
    const wantAim = !!input.aim && !this.gun.reload && input.canFire !== false;
    this.aimK += ((wantAim ? 1 : 0) - this.aimK) * Math.min(1, dt * 9);
    // the sway (while aiming; the breath held with Shift)
    const hold = !!input.holdBreath && this.aimK > 0.5;
    stepSway(this.sway, dt, { hr: this.heartRate(), stance: this.bipodDown(st) ? 'bipod' : this.stanceNow(st), fatigue: this.exert * 0.6, aimK: this.aimSkill }, hold);
    this.climb *= Math.exp(-dt / Math.max(0.05, this.R.recovery));
    this.shotCd = Math.max(0, this.shotCd - dt);
    // R: reload (the launcher's own in its mode)
    if (input.reload) {
      if (this.mode === 'gl') {
        const T = reloadGL(this.gun, now);
        ev.push(T ? { type: 'say', text: `Loading the launcher… (${T.toFixed(1)} s)` } : { type: 'say', text: this.gun.gl?.loaded ? 'The launcher is loaded' : 'No 40 mm rounds left' });
      } else {
        const plan = beginReload(this.gun, now, { tactical: true });
        if (plan) ev.push({ type: 'reloadStart', total: plan.total, tactical: plan.tactical });
        else if (!this.gun.reload) ev.push({ type: 'say', text: this.gun.mag >= this.gun.size ? 'Magazine full' : 'No magazines left' });
      }
    }
    const trig = !!input.trigger && input.canFire !== false;
    const pulled = trig && !this.trigWas;
    this.trigWas = trig;
    if (trig && this.mode === 'gl') {
      if (pulled) {
        const r = fireGL(this.gun);
        if (r.ok) ev.push({ type: 'gl', v: r.v, energy: r.energy, offset: this.offset(rand), suppressed: false });
        else ev.push({ type: 'say', text: r.why === 'reloading' ? 'Loading…' : r.why === 'out' ? 'No 40 mm rounds left' : 'Launcher empty – R to load' });
      }
    } else if (trig && this.shotCd <= 0 && (pulled || !SEMI.has(this.gun.kind))) {
      const why = whyNotFire(this.gun);
      if (why === 'empty') {
        if (pulled) ev.push({ type: 'dry' }, { type: 'say', text: this.gun.spares.length ? 'Magazine empty – R to reload' : 'Out of ammunition' });
      } else if (!why) {
        const r = fireRound(this.gun);
        const G = GUN[this.gun.kind];
        this.shotCd = Math.max(G.gap, this.R.gap ?? 0);
        const fx = this.fx;
        const bip = this.bipodDown(st);
        // (the same rise as the AI's climb, by how it is held: ai/recoil.js riseFor; the view takes its share)
        const hold = { hip: this.aimK <= 0.5, bipod: bip };
        const kick = VIEW_SHARE * riseFor(this.R, hold) * fx.recoilK;
        // the round's momentum back into your shoulder (sim/reaction.js: Newton's third law)
        this.push = shotReaction(this.R.kind, hold);
        ev.push({ type: 'shot', push: this.push.shoulderV, offset: this.offset(rand), weapon: this.gun.kind, velK: fx.velK, suppressed: fx.suppressed, dB: fx.dB, flashK: fx.flashK, kick, case: r.case, bulletCam: this.bulletCam, climb: this.climb });
        this.climb += kick;
        if (this.bulletCam) this.bulletCam = false;
        if (this.gun.mag === 0) ev.push({ type: 'say', text: this.gun.spares.length ? 'Magazine empty – R to reload' : 'Out of ammunition' });
      }
    }
    return ev;
  }
  /** Where a round goes off the line of sight (rad: yaw right +, pitch up +): the sway aimed, the spread at the hip. */
  offset(rand = Math.random) {
    const g = () => (rand() + rand() + rand() - 1.5) * 1.15;
    const a = this.aimK;
    const sp = SPREAD.hip * (1 - a) + SPREAD.aimed * a;
    const sx = a > 0.5 ? this.sway.x * 1e-3 : 0, sy = a > 0.5 ? this.sway.y * 1e-3 : 0;
    return [sx + g() * sp, sy + g() * sp];
  }
  /** A magazine picked up off the ground. */
  pickUp(rounds) {
    return pickUpMag(this.gun, rounds);
  }
  /** Put away (a switch, a vehicle): a reload under way is broken off. */
  holster() {
    cancelReload(this.gun);
    this.aimK = 0;
  }
  /** What the HUD says of it. */
  hud() {
    const g = this.gun;
    const R = g.reload ? ' · reloading' : '';
    const gl = g.gl ? ` · 40mm ${g.gl.loaded ? 1 : 0}+${g.gl.rounds}${this.mode === 'gl' ? ' [LAUNCHER]' : ''}` : '';
    const z = this.aimK > 0.5 && this.zoomNow() > 1 ? ` · ${this.zoomNow()}×` : '';
    const b = this.sway.breath === 'hold' ? ' · holding breath' : this.sway.breath === 'strain' ? ' · straining' : this.sway.breath === 'recover' ? ' · breathing' : '';
    return `${g.mag}/${g.size} · ${g.spares.length} mags${R}${gl}${z}${b}`;
  }
  /** The state that the views share (the test compares it): rounds, spares, reload, aim, zoom, breath. */
  snapshot() {
    const g = this.gun;
    return { mag: g.mag, spares: g.spares.slice(), reloading: !!g.reload, gl: g.gl ? { ...g.gl } : null, aimK: +this.aimK.toFixed(6), zoom: this.zoomNow(), mode: this.mode, breath: this.sway.breath, shots: g.shots, rounds: roundsOf(g) };
  }
}
