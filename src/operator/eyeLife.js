/**
 * The eyes' life (FEAT-348, WP-EYES2): the pupil by the light and the focus, the eyes' aim (each turned in toward what he
 * looks at, a lazy eye's own offset kept through every gaze), tiredness, the iris's colour by seed. Pure logic (no
 * three.js); its numbers: src/files/rules/eyes.json. On a figure: operator/eyeAim.js (the light at his eyes, the uniforms);
 * in the shader: operator/skinA6.js (uEyA the aim, uEyP the pupil, tiredness and crying's red) and garment.js eyeSurf.
 * docs/engine/people/eyes.md.
 *
 *   pupilMm(lux, P)                 → the pupil's diameter (mm) the light asks for (Moon and Spencer)
 *   nearPupil(d, P)                 → how much (mm) a focus at d m narrows it (the near response)
 *   pupilArousal(ew, P)             → mm the emotions widen it by (WP-FACELIFE: fear, anger, pain, eyes.json pupil.emotion)
 *   pupilStep(cur, target, dt, P, aroused, slow) → the diameter after dt s (constriction faster than dilation; arousal quicker;
 *                                   slow × its time constants: a failing eye's, FEAT-460)
 *   vergence(d, A)                  → each eye's turn in (rad) toward a point d m away
 *   eyeAim(verg, lazy, A, out)      → [his left eye's yaw, pitch, his right's yaw, pitch] over the shared gaze (rad, + to his left, up)
 *   lazyOf(face)                    → { left, x, y } the sculpt's lazy eye (sim/faceSculpt.js lazyX, lazyY, lazyLeft)
 *   tiredOf(e)                      → an agent's tiredness 0..1 (an explicit fatigue, else his stamina's lack)
 *   irisOfSeed(w)                   → the seed's iris (sRGB hex, its bin's name): garment.js irisC's seed branch the same
 *   new EyeLife()                   .step(dt, { lux, focus, tired, cryRed, lazy, sight, arcus }) → this; .aim, .P (the uniforms' values)
 */
import EYES from '../files/rules/eyes.json' with { type: 'json' };
import { pupilSight } from '../sim/eyeSight.js';

export const EYE_RULES = EYES;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** The pupil's diameter (mm) for an illuminance at the eye (lux): Moon and Spencer (1944) on its luminance, within min..max. */
export function pupilMm(lux, P = EYES.pupil) {
  const L = (Math.max(lux, 1e-6) * P.reflect) / Math.PI;
  return clamp(P.a - P.b * Math.tanh(P.c * Math.log10(L)), P.min, P.max);
}
/** The near response: mm off the pupil for a focus d m away (all of near.mm at near.close or nearer, none at near.far). */
export function nearPupil(d, P = EYES.pupil) {
  const N = P.near;
  return N.mm * clamp((N.far - d) / (N.far - N.close), 0, 1);
}
/**
 * (WP-FACELIFE) The pupil widened by arousal (mm): each emotion's share of the face (faceAnim.js FaceAnim.ew: { name: 0..1.5 })
 * × its mm (eyes.json pupil.emotion.mm: fear, anger, pain, a fright…), the sum within 0..max.
 */
export function pupilArousal(ew, P = EYES.pupil) {
  const E = P.emotion;
  if (!E || !ew) return 0;
  let mm = 0;
  for (const n in ew) {
    const w = ew[n];
    if (w > 0 && E.mm[n]) mm += w * E.mm[n];
  }
  return clamp(mm, 0, E.max);
}
/**
 * The pupil after dt s on its way to target: constriction (narrower) by its own, shorter time constant; widening by
 * arousal (aroused: WP-FACELIFE) by pupil.emotion.tau when that is quicker than the light's dilate.
 */
export function pupilStep(cur, target, dt, P = EYES.pupil, aroused = false, slow = 1) {
  const tau = (target < cur ? P.constrict : aroused && P.emotion ? Math.min(P.dilate, P.emotion.tau) : P.dilate) * (slow > 0 ? slow : 1);
  return cur + (target - cur) * (1 - Math.exp(-dt / Math.max(1e-4, tau)));
}
/** Each eye's turn in (rad) toward a point d m in front: atan(ipd / 2 / d), at most A.max. */
export function vergence(d, A = EYES.aim) {
  return Math.min(A.max, Math.atan(A.ipd / 2 / Math.max(0.01, d)));
}
/**
 * Each eye's aim over the shared gaze: turned in by verg (his left eye to his right: - yaw; his right to his left: +),
 * the lazy eye's offset on its side (x + out, y + up; out on his left is + yaw, on his right - yaw). → out [yawL, pitchL, yawR, pitchR].
 */
export function eyeAim(verg, lazy, A = EYES.aim, out = [0, 0, 0, 0]) {
  out[0] = -verg;
  out[1] = 0;
  out[2] = verg;
  out[3] = 0;
  if (lazy && (lazy.x || lazy.y)) {
    const k = lazy.left ? 0 : 2;
    out[k] += (lazy.left ? 1 : -1) * lazy.x * A.lazy.x;
    out[k + 1] += lazy.y * A.lazy.y;
  }
  return out;
}
/** The sculpt's lazy eye (looks.face: lazyX -1 in .. 1 out, lazyY -1 down .. 1 up, lazyLeft ≥ 0.5 his left eye), or null. */
export function lazyOf(f) {
  const x = Number.isFinite(f?.lazyX) ? f.lazyX : 0, y = Number.isFinite(f?.lazyY) ? f.lazyY : 0;
  return x || y ? { left: (f?.lazyLeft ?? 0) >= 0.5, x: clamp(x, -1, 1), y: clamp(y, -1, 1) } : null;
}
/** An agent's tiredness 0..1: his own (fatigue, tiredEyes), else what his stamina lacks × staminaK; asleep or exhausted: 1. */
export function tiredOf(e, T = EYES.tired) {
  if (!e) return 0;
  const own = e.fatigue ?? e.tiredEyes;
  if (Number.isFinite(own)) return clamp(own, 0, 1);
  if (e.exhausted) return 1;
  return Number.isFinite(e.stamina) ? clamp((1 - e.stamina) * T.staminaK, 0, 1) : 0;
}
/** The seed's iris (w 0..1: garment.js faceOf face2.w): the palette's bin it falls in. → { name, color } (sRGB hex). */
export function irisOfSeed(w, I = EYES.iris) {
  let acc = 0;
  for (const b of I.seed) {
    acc += b.w;
    if (w < acc) return b;
  }
  return I.seed.at(-1);
}

/**
 * One face's eyes from frame to frame: the pupil (mm), the vergence eased, tiredness eased. Its values are the uniforms'
 * (operator/eyeAim.js binds them): aim (uEyA: each eye's yaw and pitch over the gaze), P (uEyP: pupil mm, tired, crying's
 * red, the cornea's probe reflection on).
 */
export class EyeLife {
  constructor() {
    this.mm = EYES.pupil.base;
    this.verg = 0;
    this.tired = 0;
    this.aim = [0, 0, 0, 0];
    this.P = [EYES.pupil.base, 0, 0, 0];
    this.lux = null;
  }
  /**
   * dt s on: lux at his eyes (null: kept), focus (m: what he looks at; null: idleFocus), tired and cryRed 0..1 (where they
   * ease to), lazy (lazyOf's), probe (the cornea's scene reflection on), scale (FEAT-355: his pupil's own size over the eye's, 1),
   * arousal (WP-FACELIFE: mm the emotions widen it by, pupilArousal's; 0 none), sight (FEAT-460, WP-SIGHT: his eyes, 1 sharp .. 0
   * blind, sim/eyeSight.js: the pupil slower and swinging less about the base), arcus (its ring's amount, 0..0.95: on the
   * uniform's w after the probe's flag, uEyP.w = probe + arcus; garment.js reads its fraction).
   */
  step(dt, { lux = null, focus = null, tired = 0, cryRed = 0, lazy = null, probe = false, scale = 1, arousal = 0, sight = 1, arcus = 0 } = {}) {
    const P = EYES.pupil, A = EYES.aim;
    // (FEAT-352: what is not a number kept out: a NaN here stays in the pupil and the aim for good, and the shader's eye with it)
    const ok = (v) => typeof v === 'number' && Number.isFinite(v);
    if (ok(lux)) this.lux = Math.max(0, lux);
    if (!(dt > 0)) dt = 0;
    const d = ok(focus) && focus > 0 ? focus : P.idleFocus;
    // (WP-FACELIFE: fear, anger, pain widen it over what the light and the focus ask for, within min..max)
    const ar = ok(arousal) && arousal > 0 ? arousal : 0;
    // (FEAT-460: a failing eye's pupil swings less about the base and slower, sim/eyeSight.js pupilSight)
    const ps = pupilSight(ok(sight) ? sight : 1);
    const raw = clamp(pupilMm(this.lux ?? 300, P) - nearPupil(d, P) + ar, P.min, P.max);
    const want = ps.swing === 1 ? raw : P.base + (raw - P.base) * ps.swing;
    this.mm = pupilStep(this.mm, want, dt, P, ar > 0, ps.tau);
    this.verg += (vergence(d, A) - this.verg) * Math.min(1, dt * A.ease);
    this.tired += (clamp(ok(tired) ? tired : 0, 0, 1) - this.tired) * Math.min(1, dt * EYES.tired.ease);
    if (!ok(this.mm)) this.mm = P.base;
    if (!ok(this.verg)) this.verg = 0;
    eyeAim(this.verg, lazy, A, this.aim);
    for (let k = 0; k < 4; k++) if (!ok(this.aim[k])) this.aim[k] = 0;
    // (FEAT-355: his own pupil's size, sim/faceSculpt.js pupilScaleOf: the shader's pupil drawn at mm × scale; mm itself as the light gives it)
    this.P[0] = this.mm * (ok(scale) && scale > 0 ? scale : 1);
    this.P[1] = this.tired;
    this.P[2] = clamp(ok(cryRed) ? cryRed : 0, 0, 1);
    // (the probe's flag, and the arcus's ring in its fraction: FEAT-460)
    this.P[3] = (probe ? 1 : 0) + (ok(arcus) ? clamp(arcus, 0, 0.95) : 0);
    return this;
  }
}
