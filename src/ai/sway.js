/**
 * The sway of a sight picture and breath control (user, 2026-11-28: "Zooming in, keeping steady
 * breathing to have better performing shot"). Pure logic (test/sway.test.js): the player's scope
 * (player/arms.js) and the AI's marksmen (ai/soldier.js sniperReady) use the same model.
 *
 *  - The reticle wanders (milliradians: 1 mrad is 10 cm at 100 m) on a slow figure of two
 *    sines and a breathing swing, its size from the heart rate (× (hr / 70)^1.3), the stance
 *    (standing 1, kneeling 0.62, prone 0.34, rested on something 0.24, on the bipod 0.12),
 *    fatigue (× 1 + 1.4·fatigue) and the man's experience (ai/experience.js aim). Each beat of
 *    the heart twitches it a little.
 *  - Holding the breath (stepSway(..., hold)) stills the breathing swing and most of the wander
 *    (× 0.22) for holdMax seconds (4 s, a veteran 5.5, an elite 7; fitter longer). Held past it,
 *    the shake comes back stronger than before (up to × 2.4) and the heart climbs; let go, a
 *    breath recovery follows (recover s, the sway × 1.8 easing back to 1) during which it cannot
 *    be held again.
 *  - The AI (sniperReady): on target he holds his breath and fires at the first steady moment
 *    (the sway under his threshold), or before the hold runs out.
 */

/** The stances' share of the sway. */
export const STANCE_SWAY = { standing: 1, crouch: 0.62, kneeling: 0.62, prone: 0.34, rested: 0.24, bipod: 0.12 };
/** Breath control: the hold's stillness (×), its length (s, a regular's), the strain after it (× at most), the recovery (s, ×). */
export const BREATH = { steady: 0.22, holdMax: 4, strain: 2.4, strainRise: 1.6, recover: 3.2, recoverK: 1.8, rate: 0.23 };
/** The wander's size (mrad) of a regular standing at a resting pulse. */
export const BASE_MRAD = 3.2;
const HOLD_BY_SKILL = { recruit: 3, regular: 4, veteran: 5.5, elite: 7 };

/** A sway state. */
export function swayState(o = {}) {
  return { t: o.t ?? 0, breath: 'free', holdT: 0, recoverT: 0, k: 1, amp: BASE_MRAD, x: 0, y: 0, hr: 70, holdMax: o.holdMax ?? BREATH.holdMax, beat: 0 };
}

/** How long he can hold his breath on the trigger (s): his experience, his fitness (0..1, 0.5 a regular soldier's). */
export function holdMaxOf(skill = 'regular', fitness = 0.5) {
  return (HOLD_BY_SKILL[skill] ?? BREATH.holdMax) * (0.8 + 0.4 * (Number.isFinite(fitness) ? fitness : 0.5));
}

/**
 * The stance for the sway: 'bipod' (deployed: prone or rested with one fitted), 'rested' (on a
 * wall, a sill), 'prone', 'kneeling' (crouched), 'standing'.
 */
export function stanceOf({ prone = false, crouch = false, rested = false, bipod = false } = {}) {
  if (bipod && (prone || rested)) return 'bipod';
  if (rested) return 'rested';
  if (prone) return 'prone';
  if (crouch) return 'kneeling';
  return 'standing';
}

/** The heart rate (beats a minute) of a man: m.heart if set, else from his stamina, pain and fear. */
export function heartRateOf(m = {}) {
  if (Number.isFinite(m.heart)) return m.heart;
  const st = Number.isFinite(m.stamina) ? m.stamina : 1;
  let hr = 68 + 85 * (1 - st);
  if (m.painK > 1) hr += 18 * (m.painK - 1);
  if (m.shotAt && Number.isFinite(m.shotAt.time) && Number.isFinite(m.now) && m.now - m.shotAt.time < 6) hr += 25;
  return Math.min(190, hr);
}

/** The wander's size (mrad) before breath control: heart, stance, fatigue (0..1), experience (aim ×). */
export function swayAmp({ hr = 70, stance = 'standing', fatigue = 0, aimK = 1 } = {}) {
  return BASE_MRAD * Math.pow(Math.max(40, hr) / 70, 1.3) * (STANCE_SWAY[stance] ?? 1) * (1 + 1.4 * Math.max(0, Math.min(1, fatigue))) * aimK;
}

/**
 * The sway moved on by dt. ctx: { hr, stance, fatigue, aimK }; hold: the breath held (wanted).
 * Updates s.k (the breath's factor), s.amp (mrad now), s.x, s.y (the reticle's offset, mrad: +x
 * right, +y up) and s.breath ('free' | 'hold' | 'strain' | 'recover'). Returns s.
 */
export function stepSway(s, dt, ctx = {}, hold = false) {
  s.t += dt;
  // the breath
  if (s.breath === 'free' && hold) {
    s.breath = 'hold';
    s.holdT = 0;
  }
  if (s.breath === 'hold' || s.breath === 'strain') {
    if (!hold) {
      // let go: a breath recovery, longer the longer it was held
      s.breath = 'recover';
      s.recoverT = BREATH.recover * Math.min(1.4, 0.5 + s.holdT / s.holdMax);
      s.recoverMax = s.recoverT;
    } else {
      s.holdT += dt;
      if (s.holdT > s.holdMax) s.breath = 'strain';
    }
  }
  if (s.breath === 'recover') {
    s.recoverT -= dt;
    if (s.recoverT <= 0) {
      s.recoverT = 0;
      s.breath = 'free';
    }
  }
  let k = 1;
  if (s.breath === 'hold') k = BREATH.steady + (s.holdT < 0.4 ? (1 - BREATH.steady) * (1 - s.holdT / 0.4) : 0);
  else if (s.breath === 'strain') k = Math.min(BREATH.strain, BREATH.steady + BREATH.strainRise * (s.holdT - s.holdMax));
  else if (s.breath === 'recover') k = 1 + (BREATH.recoverK - 1) * (s.recoverT / (s.recoverMax || 1));
  s.k = k;
  // the heart climbs while straining, eases while free
  const hr0 = ctx.hr ?? 70;
  s.hr = s.breath === 'strain' ? Math.min(hr0 + 35, (s.hr ?? hr0) + 6 * dt) : (s.hr ?? hr0) + (hr0 - (s.hr ?? hr0)) * Math.min(1, dt * 0.5);
  const base = swayAmp({ ...ctx, hr: s.hr });
  s.amp = base * k;
  // the wander: two slow sines each way, the breathing swing (still while held), the pulse's twitch
  const t = s.t;
  const breathe = s.breath === 'hold' || s.breath === 'strain' ? 0 : s.breath === 'recover' ? 1.5 : 1;
  s.beat = (s.beat + dt * (s.hr / 60)) % 1;
  const twitch = s.beat < 0.08 ? 0.18 * Math.sin((s.beat / 0.08) * Math.PI) : 0;
  const shake = s.breath === 'strain' ? 0.35 * Math.sin(t * 37) * (k / BREATH.strain) : 0;
  s.x = base * (k * (0.62 * Math.sin(t * 1.13) + 0.38 * Math.sin(t * 2.71 + 1.3)) + shake);
  s.y = base * (k * (0.5 * Math.sin(t * 0.87 + 0.6) + 0.3 * Math.sin(t * 2.2 + 2.1)) + breathe * 0.7 * Math.sin(t * Math.PI * 2 * BREATH.rate) + twitch + shake * 0.6);
  return s;
}

/**
 * The AI marksman's trigger (ai/soldier.js): on target he holds his breath; true when the moment
 * is steady (the sway under threshold mrad), or the hold is about to run out (he takes the shot
 * rather than strain), or he has waited maxWait s. Keeps its own clock on s (s.waitT).
 */
export function sniperReady(s, dt, ctx = {}, { threshold = 0.9, maxWait = 9 } = {}) {
  s.waitT = (s.waitT ?? 0) + dt;
  const hold = s.breath !== 'recover';
  stepSway(s, dt, ctx, hold);
  const steady = s.breath === 'hold' && s.holdT > 0.5 && (s.amp <= threshold || s.holdT > s.holdMax * 0.85);
  if (steady || s.waitT > maxWait) {
    s.waitT = 0;
    return true;
  }
  return false;
}
/** After his shot: he breathes out (the recovery). */
export function afterShot(s) {
  if (s.breath === 'hold' || s.breath === 'strain') {
    s.breath = 'recover';
    s.recoverT = BREATH.recover * Math.min(1.4, 0.5 + s.holdT / s.holdMax);
    s.recoverMax = s.recoverT;
  }
}
