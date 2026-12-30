/**
 * The face answering what it hears and whom it faces (WP-FACELIFE, AAA-1). Pure logic (no three.js, no audio at import);
 * its numbers: src/files/rules/faceAnswer.json. Read by operator/faceAnim.js (FaceAnim's mouth from the sound, faceStateOf's
 * answer); the sound's tap: audio/voiceTap.js. The pupils' answer to the emotions: operator/eyeLife.js pupilArousal.
 *
 *  - The mouth from the voice's sound: an AnalyserNode's frame (its frequencies in dB, its samples) → the loudness and
 *    four bands' shares (soundFeatures), eased from frame to frame (easeSound: quick up, slower down), → the mouth's
 *    channels and the two visemes it is between (soundMouth: each viseme weighted by how near the frame's shares are to
 *    its own), blended with a line's spelling (blendMouth: the sound's jaw mostly, its shapes a little; the spelling's
 *    alone with no sound, the sound's alone with no spelling).
 *  - Expressions toward whom he faces: whoOf(e) the one (whom he looks at, talks to, aims at, targets), answerOf(e) the
 *    first of the file's rules that holds (wounded: pain; a beast: fear; an enemy: anger or fear by his courage; one of
 *    his own down: sad; a friend: a slight smile) → { expr, amount, when } or null.
 *
 *   soundFeatures(freqDb, time, sr, R, out)  → out { loud 0..1, b: [4 shares], on }
 *   easeSound(st, raw, dt, R)                → st eased toward raw (st { loud, b })
 *   soundMouth(st, R, out)                   → out { jaw, wide, lipUp, tUp, tOut, funnel, press, rollU, rollL, va, vb, u, on, w }
 *   blendMouth(spell, sound, R, out)         → out: the spelling's mouth (mouthAt's) and the sound's blended
 *   courageOf(e, R)                          → 0..1
 *   whoOf(e)                                 → the one he faces, or null
 *   answerOf(e, time, R)                     → { expr, amount, when } or null
 */
import RULES from '../files/rules/faceAnswer.json' with { type: 'json' };
import LIFE from '../files/rules/faceLife.json' with { type: 'json' };
import { sideOf, hostile } from '../ai/sides.js';
import { nerveOf } from '../ai/experience.js';

export const FACE_ANSWER = RULES;
const VOICE = RULES.voice, TOWARD = RULES.toward;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
/** The mouth's channels (faceAnim.js MOUTH_KEYS, in its order). */
const KEYS = ['jaw', 'wide', 'lipUp', 'tUp', 'tOut', 'funnel', 'press', 'rollU', 'rollL'];
const vis = (n) => LIFE.visemes[n]?.mouth ?? {};

/**
 * One analyser frame → { loud, b, on }: freqDb the frequencies (dB, getFloatFrequencyData: bin i at i × sr / (2 × its
 * length)), time the samples (getFloatTimeDomainData, -1..1). loud: the RMS in dB from R.floor (0) to R.ceil (1); b each
 * band's share of the four bands' energy (bins under binFloor dB not counted; all 0 when silent); on: louder than the gate.
 */
export function soundFeatures(freqDb, time, sr = 48000, R = VOICE, out = { loud: 0, b: [0, 0, 0, 0], on: false }) {
  let s = 0;
  const nT = time?.length ?? 0;
  for (let i = 0; i < nT; i++) s += time[i] * time[i];
  const rms = nT ? Math.sqrt(s / nT) : 0;
  const db = rms > 1e-7 ? 20 * Math.log10(rms) : -200;
  out.loud = clamp((db - R.floor) / (R.ceil - R.floor));
  const n = freqDb?.length ?? 0, hz = n ? sr / (2 * n) : 1;
  const B = (out.b ??= [0, 0, 0, 0]);
  let tot = 0;
  for (let k = 0; k < R.bands.length; k++) {
    const [lo, hi] = R.bands[k];
    let e = 0;
    for (let i = Math.max(0, Math.floor(lo / hz)), i1 = Math.min(n - 1, Math.ceil(hi / hz)); i <= i1; i++) {
      const v = freqDb[i];
      if (v > R.binFloor) e += Math.pow(10, v / 10);
    }
    B[k] = e;
    tot += e;
  }
  for (let k = 0; k < B.length; k++) B[k] = tot > 0 ? B[k] / tot : 0;
  out.on = out.loud > R.gate;
  return out;
}

/** The features eased (st { loud, b } kept by the face): the loudness up by attack, down by release; the shares by shares (s). */
export function easeSound(st, raw, dt, R = VOICE) {
  const up = raw.loud > st.loud;
  st.loud += (raw.loud - st.loud) * (1 - Math.exp(-dt / Math.max(1e-4, up ? R.attack : R.release)));
  const k = 1 - Math.exp(-dt / Math.max(1e-4, R.shares));
  st.b ??= [0, 0, 0, 0];
  // (silence carries no shares: they are kept as they were, so the mouth closes on the last vowel's shape)
  if (raw.on) for (let i = 0; i < st.b.length; i++) st.b[i] += ((raw.b?.[i] ?? 0) - st.b[i]) * k;
  st.on = st.loud > R.gate;
  return st;
}

/**
 * The mouth from the sound's (eased) features: each viseme of R.visemes weighted by exp(-d²/sigma²) (d: how far the
 * frame's shares are from its own), the weights summed to 1; the channels the visemes' blended, the jaw by the loudness
 * (open^gamma × jawGain × (jawBase + the blended jaw)), the rest × min(1, open × shapeGain). va, vb the two weightiest
 * visemes and u the second's share of the two (operator/faceShapes.js crossfades their own shapes on the ICT head).
 */
export function soundMouth(st, R = VOICE, out = {}) {
  for (const k of KEYS) out[k] = 0;
  out.va = out.vb = 'rest';
  out.u = 0;
  const open = clamp((st.loud - R.gate) / (1 - R.gate));
  out.on = open > 0;
  out.w = out.w ?? {};
  for (const n in out.w) out.w[n] = 0;
  if (!out.on) return out;
  let sum = 0;
  for (const n in R.visemes) {
    const c = R.visemes[n];
    let d = 0;
    for (let i = 0; i < c.length; i++) d += (st.b[i] - c[i]) ** 2;
    const w = Math.exp(-d / (R.sigma * R.sigma));
    out.w[n] = w;
    sum += w;
  }
  let a = null, b = null;
  for (const n in out.w) {
    out.w[n] = sum > 0 ? out.w[n] / sum : 0;
    if (!a || out.w[n] > out.w[a]) (b = a), (a = n);
    else if (!b || out.w[n] > out.w[b]) b = n;
  }
  let jaw = 0;
  for (const n in out.w) {
    const V = vis(n), w = out.w[n];
    jaw += (V.jaw ?? 0) * w;
    for (const k of KEYS) if (k !== 'jaw') out[k] += (V[k] ?? 0) * w;
  }
  const g = Math.min(1, open * R.shapeGain);
  for (const k of KEYS) if (k !== 'jaw') out[k] *= g;
  out.jaw = clamp(Math.pow(open, R.gamma) * R.jawGain * (R.jawBase + jaw));
  out.va = a ?? 'rest';
  out.vb = b ?? a ?? 'rest';
  const wa = out.w[out.va] ?? 0, wb = out.w[out.vb] ?? 0;
  out.u = out.va === out.vb || wa + wb <= 0 ? 0 : wb / (wa + wb);
  return out;
}

/**
 * The spelling's mouth (faceAnim.js mouthAt's: on, the channels, va, vb, u) and the sound's (soundMouth's) as one: both
 * going, the jaw blend.jaw the sound's and the other channels blend.shape the sound's (the visemes' names the spelling's,
 * which knows the letters); only one going, that one's. → out (on: either going).
 */
export function blendMouth(spell, sound, R = VOICE, out = {}) {
  const sp = !!spell?.on, so = !!sound?.on;
  const src = sp && !so ? spell : so && !sp ? sound : null;
  if (src || (!sp && !so)) {
    for (const k of KEYS) out[k] = src ? src[k] ?? 0 : 0;
    out.va = src ? src.va : 'rest';
    out.vb = src ? src.vb : 'rest';
    out.u = src ? src.u ?? 0 : 0;
    out.on = !!src;
    return out;
  }
  const kj = R.blend.jaw, ks = R.blend.shape;
  out.jaw = spell.jaw + (sound.jaw - spell.jaw) * kj;
  for (const k of KEYS) if (k !== 'jaw') out[k] = (spell[k] ?? 0) + ((sound[k] ?? 0) - (spell[k] ?? 0)) * ks;
  out.va = spell.va;
  out.vb = spell.vb;
  out.u = spell.u ?? 0;
  out.on = true;
  return out;
}

/** His courage 0..1: his own (e.courage), else k over his nerve (ai/experience.js nerveOf) plus his aggression's lean. */
export function courageOf(e, R = TOWARD) {
  if (Number.isFinite(e?.courage)) return clamp(e.courage);
  const ag = Number.isFinite(e?.aggression) ? clamp(e.aggression) : 0.5;
  return clamp(R.courage.k / Math.max(0.05, nerveOf(e ?? {})) + (ag - 0.5) * R.courage.aggression);
}

/** The one he faces: whom he is told to look at, talks to, aims at, or targets (an object, not gone); else null. */
export function whoOf(e) {
  if (!e) return null;
  for (const q of [e.lookAtWho, e.talkingTo, e.aimAt, e.target]) if (q && typeof q === 'object' && !Array.isArray(q) && !q.gone) return q;
  return null;
}

const woundSum = (W) => {
  let n = 0;
  if (W) for (const z in W) n += W[z] > 0 ? W[z] : 0;
  return n;
};
const downOf = (q) => !!(q.dead || q.down || q.downed || q.knockedOut || q.wounded === 'down');

/**
 * What his face answers (the file's toward rules, the first that holds), or null: { expr, amount, when }. e: an agent
 * (ai/enemies.js, ai/squad.js, a scene's person). time is not used yet (kept for faceStateOf's call).
 */
export function answerOf(e, time = 0, R = TOWARD) {
  void time;
  if (!e || e.dead) return null;
  const who = whoOf(e);
  let near = !!who;
  if (who && Array.isArray(e.p) && Array.isArray(who.p)) near = Math.hypot(who.p[0] - e.p[0], who.p[2] - e.p[2]) <= R.near;
  const holds = (w) => {
    switch (w) {
      case 'wounded':
        return woundSum(e.wounds) > 0 || !!e.bleeding || (e.physio?.pain ?? 0) > R.painMin;
      case 'beast':
        return near && sideOf(who) === 'beast';
      case 'hostile':
        return near && !downOf(who) && hostile(e, who);
      case 'friendDown':
        return near && downOf(who) && !hostile(e, who);
      case 'friend':
        return near && !downOf(who) && !hostile(e, who) && (sideOf(who) === sideOf(e) || e.talkingTo === who);
      default:
        return false;
    }
  };
  for (const r of R.rules) {
    if (!holds(r.when)) continue;
    const expr = r.when === 'hostile' && r.brave ? (courageOf(e, R) >= (r.courage ?? 0.5) ? r.brave : r.afraid) : r.expr;
    if (!expr) continue;
    return { expr, amount: r.amount ?? 1, when: r.when };
  }
  return null;
}
