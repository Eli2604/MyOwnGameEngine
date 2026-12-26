/**
 * A blowpipe's darts (FEAT-239): their flight and what their tips do to the body they prick. The dart is the blowpipe
 * rig file's munition (public/examples/rigs/blowpipe.rig.json `munitions.dart`: mass, v0, drag, tip; ai/blowpipe.js
 * dartMunition), flown the one way bodies fly (sim/projectiles.js stepProjectile: gravity and its fluff tail's drag,
 * k = ρ·C_d·A / 2m), hitting a man whose body its segment passes (a column 0.25 m round him, his feet to 1.8 m up).
 *
 * Nearly silent: the puff at the lips (PIPE.puffDb, ~32 dB at 1 m: heard ~10 m off at most) and its prick (~25 dB);
 * no alarm like a gunshot's (ai/perception.js hears: a guard 15 m off does not hear it).
 *
 * The tip's effect (the munition's `tip`: { effect, dose, onset (s), duration (s) }), kept on the man (h.tips) and
 * stepped each frame (stepTips):
 *   sedative   its level rises over onset s to dose × (80 kg / his kg); at ≥ 1 he is asleep (h.asleep, held where he is:
 *              h.stunnedUntil, the guard AI and the squads leave him be; drawn lying: render/enemies.js statusOf) for
 *              duration s, then wakes; under 1 it slows him (h.tipSlow: 1 − 0.6 × level)
 *   poison     after onset s, dose × 100 health over duration s (sim.ai.damage, in 5-point bites)
 *   paralytic  after onset, slowed to 1 − 0.8 × dose (h.tipSlow) for duration s
 *   slowed     (FEAT-240) his walk and run × h.tipSlow (ai/enemies.js, ai/squad.js, player/walk.js: tipPace), and
 *              now and then a stumble (h.stumbleUntil: his step × TIP.stumblePace a moment; an event 'stumble'), the
 *              more often the more it has taken (TIP.stumbleRate × (1 − slow) a second; ai/blowpipe.js TIP, its rig file's tip.*)
 *   none       a prick
 *
 * The player darted (FEAT-240): sim.ai.player is made again each frame, so his tips are kept on the world's
 * w.playerDart (playerBody: { kg, tips, tipSlow, asleep, healthOwed }); player/darted.js reads it (his pace, the fade to
 * black while asleep and back, the HUD's line; a poison's bites taken from his health).
 *
 * Where a dart is (render/darts.js draws them): in flight w.darts; stuck w.dartsDone (d.stuck: where it stopped; d.hit:
 * { at, who, off (from his feet), time }, d.dir its heading).
 *
 *   blowDart(sim, from, v, o)   a dart from `from` at v (m/s) (o: { by, munition }) → the dart
 *   stepDarts(sim, dt)          their flight; a hit: applyTip, an event; spent on the ground or a wall
 *   dartDrag(M)                 its dragK spec (sim/projectiles.js)
 *   applyTip(h, tip, now)       a tip into a man (h.tips; h.darted the time)
 *   tipState(h, now)            { sedation, asleep, slow, poisonRate (health/s) }
 *   stepTips(sim, h, dt, now)   the effect applied to him this frame
 *   tipPace(h, now)             his pace's share now (the tip's slow, a stumble)
 *   playerBody(w)               the player's darted state (w.playerDart)
 *
 * Pure but for the sim's world it is given.
 */
import { stepProjectile } from './projectiles.js';
import { emitSound } from '../ai/perception.js';
import { dartMunition, PIPE, TIP } from '../ai/blowpipe.js';
import { simRandom } from './rng.js';

/** The man's body for a dart: a column of this radius from his feet to this height. */
export const BODY = { r: 0.25, h: 1.8 };
/** Its prick's sound (dB at 1 m). */
export const PRICK_DB = 25;

/** The dart's drag (a dragK spec: its mass, its tail's frontal area, its C_d). */
export const dartDrag = (M = dartMunition()) => ({ m: M.mass ?? 0.0015, A: M.drag?.area ?? Math.PI * ((M.calibre ?? 0.011) / 2) ** 2, law: M.drag?.cd ?? 0.9 });

/** A dart in flight from `from` at v (m/s). o: { by (who blew it), munition }. */
export function blowDart(sim, from, v, o = {}) {
  const w = sim.world;
  const M = o.munition ?? dartMunition();
  const d = { type: 'dart', p: from.slice(), v: v.slice(), from: from.slice(), age: 0, by: o.by ?? null, munition: M, gone: false };
  (w.darts ??= []).push(d);
  emitSound(w, { pos: from, loudness_dB: PIPE.puffDb, kind: 'puff', source: o.by ?? null });
  return d;
}

/** Where the segment a→b passes within the column of man h (the first point), or null. */
export function hitBody(a, b, h) {
  const p = h.p;
  if (!p) return null;
  // (sampled finer than his body is wide: a long step, the simulation's coarse one, does not pass through him)
  const n = Math.max(8, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (BODY.r * 0.5)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
    if (y < p[1] || y > p[1] + BODY.h * (h.crouch ? 0.65 : 1)) continue;
    if (Math.hypot(x - p[0], z - p[2]) <= BODY.r) return [x, y, z];
  }
  return null;
}

/** The darts' flight this step: a man hit takes its tip; the ground or a wall stops it. */
export function stepDarts(sim, dt) {
  const w = sim.world;
  const L = w.darts;
  if (!L?.length) return;
  const now = w.time ?? 0;
  for (const d of L) {
    if (d.gone) continue;
    d.age += dt;
    const drag = dartDrag(d.munition);
    const prev = stepProjectile(d, dt, { drag, mid: true });
    // a man (not the one who blew it)
    const men = [...(w.enemies ?? []), ...(sim.ai?.player ? [sim.ai.player] : [])];
    let hit = null, who = null;
    for (const h of men) {
      if (!h || h === d.by || h.dead) continue;
      const q = hitBody(prev, d.p, h);
      if (q) {
        hit = q;
        who = h;
        break;
      }
    }
    if (who) {
      d.gone = true;
      const pl = who === sim.ai?.player;
      d.dir = unit(d.v);
      d.hit = { at: hit, who: pl ? 'player' : who, off: [hit[0] - who.p[0], hit[1] - who.p[1], hit[2] - who.p[2]], time: now, speed: Math.hypot(...d.v) };
      applyTip(pl ? playerBody(w) : who, d.munition.tip, now);
      who.lastHitT = now;
      emitSound(w, { pos: hit, loudness_dB: PRICK_DB, kind: 'dart', source: d.by });
      (w.events ??= []).push({ type: 'dart', pos: hit, time: now, by: d.by?.unit ?? null, effect: d.munition.tip?.effect ?? 'none' });
      continue;
    }
    // the ground, a wall (the voxels), or spent
    const i = w.voxelAt ? w.voxelAt(d.p[0], d.p[1], d.p[2]) : -1;
    const solid = i >= 0 && !!w.mat?.[i];
    if (d.p[1] <= 0 || solid || d.age > 6) {
      d.gone = true;
      d.stuck = d.p.slice();
      d.dir = unit(d.v);
    }
  }
  w.darts = L.filter((d) => !d.gone);
  // (the last ones kept for whoever reads them: tests, the renderer)
  w.dartsDone = (w.dartsDone ?? []).concat(L.filter((d) => d.gone)).slice(-16);
}

const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/* ------------------------------------------------------------------ the tip */
/** The player's darted state on the world (his own object is made again each frame): { player, kg, tips, tipSlow, asleep, healthOwed }. */
export const playerBody = (w) => (w.playerDart ??= { player: true, kg: 80, p: [0, 0, 0] });
/** His pace's share at time now: the tip's slow, and a stumble's (TIP.stumblePace) while it lasts. */
export const tipPace = (h, now) => (h?.tipSlow ?? 1) * ((h?.stumbleUntil ?? -Infinity) > now ? TIP.stumblePace : 1);
/** A tip into man h at time now. */
export function applyTip(h, tip, now) {
  if (!h) return;
  h.darted = now;
  if (!tip || tip.effect === 'none') return;
  (h.tips ??= []).push({ effect: tip.effect, dose: tip.dose ?? 1, onset: tip.onset ?? 3, duration: tip.duration ?? 30, at: now });
}

const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** Its effect on him at time now: { sedation (0..), asleep, slow (his pace's share), poisonRate (health/s) }. */
export function tipState(h, now) {
  const out = { sedation: 0, asleep: false, slow: 1, poisonRate: 0 };
  const kgK = 80 / (h?.kg ?? 80);
  for (const T of h?.tips ?? []) {
    const s = now - T.at;
    if (s < 0) continue;
    const end = T.onset + T.duration;
    if (T.effect === 'sedative') {
      // (rises over the onset, holds, then wears off over a fifth of its duration)
      const on = sm(s / Math.max(0.05, T.onset));
      const off = s <= end ? 1 : 1 - sm((s - end) / Math.max(0.05, T.duration * 0.2));
      out.sedation += T.dose * kgK * on * off;
    } else if (T.effect === 'poison') {
      if (s >= T.onset && s < end) out.poisonRate += (T.dose * 100) / Math.max(0.05, T.duration);
    } else if (T.effect === 'paralytic') {
      if (s >= T.onset && s < end) out.slow = Math.min(out.slow, Math.max(0, 1 - 0.8 * T.dose * kgK));
    }
  }
  out.asleep = out.sedation >= 1 - 1e-9;
  if (!out.asleep && out.sedation > 0) out.slow = Math.min(out.slow, 1 - 0.6 * out.sedation);
  return out;
}
/** Has every tip in him worn off (at now)? */
const spent = (h, now) => (h.tips ?? []).every((T) => now - T.at > T.onset + T.duration * 1.2 + 0.1);

/** The tips' effect on man h this frame: asleep and held, slowed, poisoned. */
export function stepTips(sim, h, dt, now) {
  if (!h?.tips?.length || h.dead) return;
  const S = tipState(h, now);
  if (S.asleep) {
    if (!h.asleep) h.sleptAt = now;
    h.asleep = h.tipAsleep = true;
    h.stunnedUntil = Math.max(h.stunnedUntil ?? 0, now + 0.5);
    h.moving = h.aiming = false;
  } else if (h.tipAsleep) {
    h.asleep = h.tipAsleep = false;
    h.wokeAt = now;
  }
  h.tipSlow = S.slow;
  h.sedation = S.sedation;
  // (slowed: a stumble now and then as he goes, the more often the more it has taken)
  if (!S.asleep && S.slow < 1 && (h.moving || h.player) && (h.stumbleUntil ?? -Infinity) <= now && simRandom() < TIP.stumbleRate * (1 - S.slow) * dt) {
    h.stumbleUntil = now + TIP.stumbleFor;
    if (sim.world) (sim.world.events ??= []).push({ type: 'stumble', pos: (h.p ?? [0, 0, 0]).slice(), time: now, name: h.player ? 'you' : h.name ?? 'a man', cause: 'dart' });
  }
  if (S.poisonRate > 0) {
    h.poisonOwed = (h.poisonOwed ?? 0) + S.poisonRate * dt;
    h.poisoned = true;
    if (h.poisonOwed >= 5) {
      const bite = Math.floor(h.poisonOwed);
      h.poisonOwed -= bite;
      // (the player's health is his own: player/darted.js takes it)
      if (h.player) h.healthOwed = (h.healthOwed ?? 0) + bite;
      else if (sim.ai?.damage && h !== sim.ai.player) sim.ai.damage(h, bite);
      else h.health = (h.health ?? 100) - bite;
    }
  } else h.poisoned = false;
  if (spent(h, now)) {
    h.tips = null;
    h.tipSlow = 1;
    h.sedation = 0;
    h.poisoned = false;
  }
}

/** Every man's tips this frame (the simulation's step). */
export function stepAllTips(sim, dt) {
  const w = sim.world;
  const now = w.time ?? 0;
  for (const h of w.enemies ?? []) if (h.tips) stepTips(sim, h, dt, now);
  // (the player's: kept on the world, where he is now)
  const P = w.playerDart;
  if (P?.tips) {
    if (sim.ai?.player?.p) P.p = sim.ai.player.p.slice();
    stepTips(sim, P, dt, now);
  }
}
