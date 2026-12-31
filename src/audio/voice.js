import { stature, bf } from '../sim/body.js';

/**
 * A voice of his or her own (PLAN3 EN). Every human has a voice: chosen in the Rig's Agent
 * tab (rig/agentPanel.js), saved with the agent (ai/agents.js `voice`: only what was set), and where
 * nothing is set made from the body (sex by the build, the frame by the height, the age by the looks,
 * a rough edge by a heavy build) and a stable seed (his name, his place in the group), so every man and
 * woman of a scene sounds different without anything set, and two of one squad differ too.
 *
 *   a voice (resolveVoice: every field; normalizeVoice: only those set, as kept with the agent):
 *     sex      0 female … 1 male (in between: either)
 *     pitch    semitones over the sex's and age's own (-8 … 8)
 *     frame    the vocal tract's length over the average man's (0.8 small … 1.25 large): the formants
 *     age      0 a child, 0.3 a young adult, 1 old (a tremor, a thinner or deeper voice)
 *     breath   breathiness (0 … 1); rough: roughness, a smoker's rasp (0 … 1)
 *     loud     how loud (0.4 … 1.6); rate: speaking rate (0.6 … 1.6)
 *     lang     the speech voices' language ('' English, else a BCP-47 prefix: 'en-GB', 'nl', 'fr')
 *     speech   a browser speech voice by name ('' chosen by sex, language and seed)
 *
 * Where a human makes a sound:
 *  - spoken lines (the radio, the shouts, a conversation's lines: audio/radio.js radioSay, shoutSay,
 *    voiceSay) through the browser's speech voice speechFor() picks, at his pitch, rate and loudness.
 *    (The browser's speech synthesis has no audio graph: no timbre filter, no 3D, no room; the radio's
 *    squelch frames it, the distance sets its volume.)
 *  - the vocal sounds (VOCALS: a shout, a scream, pain, a grunt of effort, a cough, panting, a laugh,
 *    crying, a whistle, a sneeze (FEAT-468)) made by a formant synthesiser (renderVocal: a glottal pulse train with jitter,
 *    shimmer, tremor and aspiration through a cascade of formant resonators, Klatt's) from the same
 *    voice, changed by his state (applyState: out of breath, hurt, afraid, through a mask or a helmet,
 *    under water, the radio's band), rendered once into a buffer and kept (a small cache), then placed
 *    in 3D and through the room by the SoundScape (audio/sound.js vocal(): place(), its voice budget,
 *    at most `vocalVoices` at once; the far ones rendered simpler: vocalLod, the quality tier's
 *    voiceDetail and voiceNear, render/quality.js).
 *
 * Pure (no audio at import): the node tests render the same samples the page plays.
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;

/** The fields of a voice (the Rig's sliders: rig/agentPanel.js; normalizeVoice's ranges). */
export const VOICE_FIELDS = {
  sex: { min: 0, max: 1, step: 0.05, label: 'Female ↔ male' },
  pitch: { min: -8, max: 8, step: 0.5, label: 'Pitch (semitones)' },
  frame: { min: 0.8, max: 1.25, step: 0.01, label: 'Timbre: the frame (small ↔ large)' },
  age: { min: 0, max: 1, step: 0.05, label: 'Age (child · young · old)' },
  breath: { min: 0, max: 1, step: 0.05, label: 'Breathiness' },
  rough: { min: 0, max: 1, step: 0.05, label: "Roughness (a smoker's rasp)" },
  loud: { min: 0.4, max: 1.6, step: 0.05, label: 'Loudness' },
  rate: { min: 0.6, max: 1.6, step: 0.05, label: 'Speaking rate' },
};
export const VOICE_KEYS = Object.keys(VOICE_FIELDS);

/** The vocal sounds the synthesiser makes. */
export const VOCALS = ['shout', 'scream', 'pain', 'grunt', 'cough', 'pant', 'laugh', 'cry', 'whistle', 'sneeze'];
/** A vocal sound's level at the source (× the voice's loudness) and its length (s, about). */
export const VOCAL_LEVEL = { shout: 1, scream: 1.2, pain: 0.85, grunt: 0.4, cough: 0.5, pant: 0.25, laugh: 0.6, cry: 0.55, whistle: 0.8, sneeze: 0.75 };

/** A string's stable seed (FNV-1a). */
export function seedOf(s) {
  let h = 2166136261;
  const t = String(s ?? '');
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** A small seeded random (mulberry32): () → [0, 1). */
export function rngOf(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A voice as kept (the agent's `voice`, a scene file's, the player's settings): only the fields set,
 * each in its range; lang and speech as short strings. Nothing set: null.
 */
export function normalizeVoice(v) {
  if (!v || typeof v !== 'object') return null;
  const o = {};
  for (const k of VOICE_KEYS) {
    const F = VOICE_FIELDS[k];
    if (Number.isFinite(v[k])) o[k] = +clamp(v[k], F.min, F.max).toFixed(3);
  }
  if (typeof v.lang === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(v.lang)) o.lang = v.lang;
  if (typeof v.speech === 'string' && v.speech.trim()) o.speech = v.speech.trim().slice(0, 80);
  return Object.keys(o).length ? o : null;
}

/**
 * The voice his body gives (nothing set): { body (sim/body.js), looks (ai/agents.js LOOKS: age,
 * beard), seed }. Sex from the build (the hips over the shoulders: the Woman preset's 1.23, a man's 1;
 * a full beard: a man), the frame from the height and the neck, the age from the looks, a rough edge
 * from a heavy build and age; the seed spreads the pitch, breath, rasp and rate.
 */
export function voiceFromBody({ body = null, looks = null, seed = 0 } = {}) {
  const R = rngOf(typeof seed === 'number' ? seed : seedOf(seed));
  const r = bf(body, 'hips') / bf(body, 'shoulders');
  let sex = body?.preset === 'woman' ? 0 : clamp(1 - (r - 1) / 0.2, 0, 1);
  if (looks?.beard === 'full' || looks?.beard === 'short' || looks?.beard === 'moustache') sex = 1;
  const h = stature(body) / 1.8;
  // (PLAN3 FH: a thick-muscled neck the larger frame; a body without its layers as it was)
  const neck = bf(body, 'neckW') * (1 + 0.12 * (body?.layers?.muscle?.neck?.v ?? 0));
  const frame = clamp(Math.pow(h, 0.9) * Math.pow(neck, 0.15) * (1 - 0.12 * (1 - sex)), 0.8, 1.25);
  const age = clamp(Number.isFinite(looks?.age) ? looks.age : body?.preset === 'teen' ? 0.15 : 0.3, 0, 1);
  // (a heavy build by his bones' width, or by his body fat where it is designed: the rough edge)
  const heavy = Math.max(clamp((bf(body, 'torsoW') - 1) / 0.3, 0, 1), clamp(((body?.layers?.fat?.total ?? 0) - 0.24) / 0.14, 0, 1));
  return {
    sex: +sex.toFixed(3),
    pitch: +((R() - 0.5) * 4).toFixed(2),
    frame: +frame.toFixed(3),
    age,
    breath: +(R() * 0.25 + (1 - sex) * 0.1).toFixed(3),
    rough: +clamp(R() * 0.18 + heavy * 0.15 + Math.max(0, age - 0.5) * 0.3, 0, 1).toFixed(3),
    loud: +(0.9 + R() * 0.2).toFixed(3),
    rate: +(0.94 + R() * 0.14).toFixed(3),
    lang: '',
    speech: '',
    seed: typeof seed === 'number' ? seed >>> 0 : seedOf(seed),
  };
}

/**
 * A whole voice: what was set (own: normalizeVoice's) over what the body gives; `vary` (0 … 1) a little of
 * each member's own on top of a voice set for the agent (a squad of one agent: not one voice ten times).
 */
export function resolveVoice(own = null, { body = null, looks = null, seed = 0, vary = 0 } = {}) {
  const base = voiceFromBody({ body, looks, seed });
  const set = normalizeVoice(own) ?? {};
  const V = { ...base, ...set };
  if (vary > 0 && Object.keys(set).length) {
    const R = rngOf(base.seed ^ 0x9e3779b9);
    V.pitch = clamp(V.pitch + (R() - 0.5) * 2 * vary, -8, 8);
    V.rate = clamp(V.rate * (1 + (R() - 0.5) * 0.08 * vary), 0.6, 1.6);
    V.frame = clamp(V.frame * (1 + (R() - 0.5) * 0.04 * vary), 0.8, 1.25);
  }
  return V;
}

/** A voice's key (the synthesiser's cache): its sound, not its name. */
export function voiceKey(V) {
  return VOICE_KEYS.map((k) => Math.round((V[k] ?? 0) * 40)).join(',');
}

/**
 * What a voice is in numbers: { f0 (Hz), fScale (formants over the average man's), oq (open quotient),
 * jitter, shimmer, aspir (breath noise), sub (subharmonic: the rasp), tremor { rate, depth }, loud, rate }.
 * A man ~115 Hz, a woman ~210, a child ~270; a shorter tract (a woman's, a child's, a small frame):
 * higher formants. Old: a tremor, a man's voice a little higher, a woman's lower, rougher, breathier.
 */
export function voiceParams(V) {
  const sex = clamp(V.sex ?? 1, 0, 1);
  const age = clamp(V.age ?? 0.3, 0, 1);
  const child = clamp((0.2 - age) / 0.2, 0, 1);
  const old = clamp((age - 0.55) / 0.45, 0, 1);
  let f0 = 210 * Math.pow(115 / 210, sex);
  f0 *= 1 + old * (sex > 0.5 ? 0.1 : -0.1);
  f0 = lerp(f0, 275, child);
  f0 *= Math.pow(2, (V.pitch ?? 0) / 12);
  f0 *= Math.pow(V.frame ?? 1, -0.5);
  const fScale = lerp(lerp(1.17, 1, sex), 1.28, child) / Math.pow(V.frame ?? 1, 0.85);
  const breath = clamp((V.breath ?? 0) + old * 0.15, 0, 1);
  const rough = clamp((V.rough ?? 0) + old * 0.15, 0, 1);
  return {
    f0,
    fScale,
    oq: 0.5 + 0.3 * breath,
    jitter: 0.004 + rough * 0.03,
    shimmer: 0.03 + rough * 0.25,
    aspir: 0.03 + breath * 0.45,
    sub: rough * 0.6,
    tremor: { rate: 5.5, depth: old * 0.045 },
    loud: V.loud ?? 1,
    rate: (V.rate ?? 1) * (1 - old * 0.1),
  };
}

/**
 * His state on a vocal sound (a SoundScape event's `vs`, vocalState(e)): { breath (out of breath 0…1),
 * hurt 0…1, fear 0…1, mask: 'mask' | 'helmet' | '', underwater, radio }. → the params changed, and the
 * filter after (post: mask, helmet, water, radio).
 */
export function applyState(P, s = null) {
  if (!s) return { P, post: '' };
  const Q = { ...P, tremor: { ...P.tremor } };
  const hurt = clamp(s.hurt ?? 0, 0, 1), fear = clamp(s.fear ?? 0, 0, 1), out = clamp(s.breath ?? 0, 0, 1);
  Q.f0 *= 1 + hurt * 0.12 + fear * 0.2 + out * 0.05;
  Q.jitter += hurt * 0.02;
  Q.shimmer += hurt * 0.15;
  Q.sub = Math.min(1, Q.sub + hurt * 0.3);
  Q.aspir = Math.min(1, Q.aspir + out * 0.4);
  Q.oq = Math.min(0.85, Q.oq + out * 0.1);
  if (fear > 0) (Q.tremor.rate = 7), (Q.tremor.depth = Math.max(Q.tremor.depth, fear * 0.05));
  const post = s.underwater ? 'water' : s.radio ? 'radio' : s.mask === 'mask' || s.mask === 'helmet' ? s.mask : '';
  return { P: Q, post };
}
/** A state's key (the cache), coarse: a few steps of each. */
export const stateKey = (s) => (s ? `${Math.round((s.breath ?? 0) * 3)}${Math.round((s.hurt ?? 0) * 3)}${Math.round((s.fear ?? 0) * 3)}${s.mask ?? ''}${s.underwater ? 'w' : ''}${s.radio ? 'r' : ''}` : '');

/**
 * A man's state for his voice, from what the sim keeps on him (ai/enemies.js, sim/gas.js, sim/wounds.js):
 * hurt by his health, afraid when he runs or breaks, out of breath by his fatigue, his mask on.
 */
export function vocalState(e) {
  if (!e) return null;
  const s = {};
  if (Number.isFinite(e.health) && e.health < 70) s.hurt = +clamp((70 - e.health) / 70, 0, 1).toFixed(2);
  if (e.state === 'flee' || e.broken || e.panic) s.fear = 1;
  const f = e.fatigue ?? e.exertion;
  if (Number.isFinite(f) && f > 0.3) s.breath = +clamp(f, 0, 1).toFixed(2);
  if (e.maskOn) s.mask = 'mask';
  if (e.submerged || (e.headDepth ?? 0) > 0.1) s.underwater = true;
  return Object.keys(s).length ? s : null;
}

/* ---------------- the formant synthesiser ---------------- */

/** The vowels' formants (Hz) and bandwidths for the average man (Peterson & Barney); F4 ~3300. */
export const VOWELS = {
  a: [730, 1090, 2440, 3300],
  ae: [660, 1720, 2410, 3300],
  e: [530, 1840, 2480, 3350],
  i: [270, 2290, 3010, 3500],
  o: [570, 840, 2410, 3200],
  u: [300, 870, 2240, 3200],
  uh: [640, 1190, 2390, 3300],
  h: [700, 1300, 2500, 3400],
};
const BW = [80, 100, 140, 200];

/**
 * A vocal sound as segments: [{ t, dur, f0: [start, middle, end] × his f0, v0, v1 (vowels), voiced 0…1,
 * noise 0…1, level, att, rel }]; rnd: the take (a laugh's syllables, a cough's bursts). Whistle: tone.
 */
export function vocalRecipe(kind, rnd = Math.random) {
  const S = [];
  const seg = (t, dur, f0, v0, v1, voiced, noise, level, att = 0.03, rel = 0.08) => S.push({ t, dur, f0, v0, v1, voiced, noise, level, att, rel });
  switch (kind) {
    case 'shout': // "hey!"
      seg(0, 0.05, [1.5, 1.5, 1.5], 'h', 'h', 0, 0.8, 0.5, 0.01, 0.02);
      seg(0.04, 0.36, [1.6, 1.95, 1.35], 'e', 'i', 1, 0.12, 1, 0.03, 0.12);
      break;
    case 'scream': {
      const d = 0.8 + rnd() * 0.4;
      seg(0, d, [2.3, 3.0, 2.1], 'a', 'ae', 1, 0.25, 1, 0.05, 0.25);
      break;
    }
    case 'pain': // "agh!"
      seg(0, 0.42 + rnd() * 0.15, [1.55, 1.75, 1.05], 'a', 'uh', 1, 0.3, 1, 0.015, 0.18);
      break;
    case 'grunt':
      seg(0, 0.16 + rnd() * 0.08, [0.95, 1.0, 0.8], 'uh', 'uh', 0.8, 0.4, 1, 0.01, 0.07);
      break;
    case 'cough': {
      const n = 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) {
        const t = k * (0.26 + rnd() * 0.1);
        seg(t, 0.06, [1.2, 1.2, 1.2], 'h', 'h', 0.1, 1, 1, 0.004, 0.03);
        seg(t + 0.04, 0.13, [1.15, 1.1, 0.9], 'uh', 'a', 0.45, 0.8, 0.8, 0.01, 0.08);
      }
      break;
    }
    case 'pant':
      for (let k = 0; k < 4; k++) {
        const t = k * 0.42;
        seg(t, 0.18, [1, 1, 1], 'a', 'a', 0.08, 1, 1, 0.03, 0.08); // out
        seg(t + 0.21, 0.16, [1, 1, 1], 'uh', 'uh', 0.02, 0.7, 0.7, 0.03, 0.08); // in
      }
      break;
    case 'laugh': {
      const n = 4 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) {
        const t = k * (0.17 + rnd() * 0.03);
        const f = 1.55 - k * 0.06;
        seg(t, 0.04, [f, f, f], 'h', 'h', 0, 0.9, 0.5, 0.005, 0.02);
        seg(t + 0.03, 0.1, [f, f * 1.05, f * 0.92], 'a', 'a', 1, 0.2, 1 - k * 0.08, 0.01, 0.05);
      }
      break;
    }
    case 'cry': // sobs: a rising wail breaking, a gasp in between
      for (let k = 0; k < 3; k++) {
        const t = k * 0.75;
        seg(t, 0.45, [1.6, 1.95, 1.35], 'uh', 'a', 1, 0.35, 0.9 - k * 0.1, 0.04, 0.15);
        seg(t + 0.5, 0.18, [1, 1, 1], 'i', 'i', 0, 0.8, 0.45, 0.01, 0.06);
      }
      break;
    case 'sneeze': {
      // (FEAT-468, WP-PEOPLEREAL: a sneeze of its own, not the cough's) "ah… ah… tchoo!": two catching breaths in, each
      // higher (the build-up), then the burst: a sharp hiss through the teeth and a short voiced "oo" falling away
      seg(0, 0.16, [1.3, 1.45, 1.5], 'h', 'a', 0.35, 0.6, 0.35, 0.03, 0.06);
      seg(0.26, 0.2, [1.5, 1.7, 1.85], 'h', 'a', 0.5, 0.5, 0.45, 0.03, 0.05);
      const b = 0.55 + rnd() * 0.04;
      seg(b, 0.07, [1.6, 1.6, 1.6], 'i', 'i', 0, 1, 1, 0.003, 0.03);
      seg(b + 0.05, 0.22, [1.7, 1.4, 0.95], 'u', 'uh', 0.55, 0.55, 0.85, 0.01, 0.12);
      break;
    }
    case 'whistle': // two notes, up and down (the wolf whistle), or one long
      seg(0, 0.32, [1800, 2600, 2700], '', '', 1, 0.08, 1, 0.02, 0.05);
      seg(0.42, 0.55, [2600, 2400, 1500], '', '', 1, 0.08, 0.9, 0.02, 0.15);
      break;
    default:
      return vocalRecipe('shout', rnd);
  }
  return S;
}

/** The length (s) of a recipe. */
export const recipeDur = (S) => S.reduce((m, s) => Math.max(m, s.t + s.dur), 0);

/** Klatt's resonator coefficients for a formant f, bandwidth b at sample rate sr. */
function reson(f, b, sr) {
  const T = 1 / sr;
  const C = -Math.exp(-2 * Math.PI * b * T);
  const B = 2 * Math.exp(-Math.PI * b * T) * Math.cos(2 * Math.PI * Math.min(f, sr * 0.45) * T);
  return [1 - B - C, B, C];
}

/**
 * A vocal sound in samples: { data: Float32Array, sr, dur, ms (the time it took) }.
 * o: { sr (22050), formants (1…4: the far ones fewer), state (applyState's), seed (the take) }.
 */
export function renderVocal(kind, V, o = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const sr = o.sr ?? 22050;
  const nf = clamp(o.formants ?? 3, 1, 4) | 0;
  const rnd = rngOf((o.seed ?? 1) * 7919 + seedOf(kind) + (V.seed ?? 0));
  const { P, post } = applyState(voiceParams(V), o.state);
  const S = vocalRecipe(kind, rnd);
  const dur = recipeDur(S) + 0.05;
  const N = Math.ceil(dur * sr);
  const out = new Float32Array(N);
  const whistle = kind === 'whistle';
  for (const s of S) {
    const n0 = Math.floor(s.t * sr), n1 = Math.min(N, Math.floor((s.t + s.dur) * sr));
    const len = Math.max(1, n1 - n0);
    const A = VOWELS[s.v0] ?? VOWELS.uh, Bv = VOWELS[s.v1] ?? A;
    // the resonators' state (cascade), coefficients updated every 32 samples
    const y1 = new Float64Array(nf), y2 = new Float64Array(nf);
    let co = [];
    let phase = rnd(), prevG = 0, period = 0, pulseAmp = 1, pre = 0;
    for (let n = n0; n < n1; n++) {
      const i = n - n0, k = i / len, tt = i / sr;
      // the pitch contour: start → middle → end
      const fk = k < 0.5 ? lerp(s.f0[0], s.f0[1], k * 2) : lerp(s.f0[1], s.f0[2], (k - 0.5) * 2);
      const trem = 1 + P.tremor.depth * Math.sin(2 * Math.PI * P.tremor.rate * tt);
      // the envelope: attack, hold, release
      const env = s.level * Math.min(1, tt / s.att, (s.dur - tt) / s.rel);
      if (env <= 0) continue;
      let x;
      if (whistle) {
        const f = fk * trem;
        phase += f / sr;
        x = Math.sin(2 * Math.PI * phase) * s.voiced + (rnd() * 2 - 1) * s.noise;
        out[n] += x * env * 0.6;
        continue;
      }
      const f0 = P.f0 * fk * trem;
      // the glottal pulse (Rosenberg's: opening as a raised cosine, closing sharply: the closure gives the
      // voice its highs), its derivative (the lips' radiation)
      phase += (f0 * (1 + (rnd() - 0.5) * 2 * P.jitter)) / sr;
      if (phase >= 1) {
        phase -= 1;
        period++;
        // shimmer, and the rasp: every other pulse weaker (a subharmonic)
        pulseAmp = 1 - P.shimmer * rnd() - (period & 1 ? P.sub * 0.5 : 0);
      }
      const tp = P.oq * 0.7, tn = P.oq * 0.3;
      const g = phase < tp ? 0.5 * (1 - Math.cos((Math.PI * phase) / tp)) : phase < tp + tn ? Math.cos((Math.PI * (phase - tp)) / (2 * tn)) : 0;
      const voice = (g - prevG) * pulseAmp * (sr / (P.f0 * 4)) * s.voiced;
      prevG = g;
      // aspiration: noise, louder while the glottis is open
      const nz = (rnd() * 2 - 1) * (s.noise + P.aspir * s.voiced) * (0.4 + g * 0.6) * 0.35;
      x = voice + nz;
      // the vocal tract: the formants (his frame's), gliding from one vowel to the next
      if ((i & 31) === 0 || !co.length) {
        co = [];
        for (let j = 0; j < nf; j++) co.push(reson(lerp(A[j], Bv[j], k) * P.fScale * (j === 0 && kind === 'shout' ? 1.1 : 1), BW[j] * (1 + P.aspir), sr));
      }
      for (let j = 0; j < nf; j++) {
        const c = co[j];
        const y = c[0] * x + c[1] * y1[j] + c[2] * y2[j];
        y2[j] = y1[j];
        y1[j] = y;
        x = y;
      }
      // the lips' radiation once more (a first difference): the cascade's own roll-off
      // leaves the voice dull without it
      const y = x - 0.9 * pre;
      pre = x;
      out[n] += y * env;
    }
  }
  postFilter(out, sr, post);
  // to a peak of the loudest segment's level
  let peak = 0;
  for (let n = 0; n < N; n++) peak = Math.max(peak, Math.abs(out[n]));
  const top = Math.max(...S.map((s) => s.level));
  if (peak > 0) for (let n = 0; n < N; n++) out[n] *= (0.9 * top) / peak;
  const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  return { data: out, sr, dur, ms, post };
}

/** The filter of his state after the voice: a mask, a helmet, the water, a radio's band. */
function postFilter(x, sr, post) {
  if (!post) return;
  const N = x.length;
  const onePole = (fc) => 1 - Math.exp((-2 * Math.PI * fc) / sr);
  if (post === 'mask') {
    // a respirator: the highs gone, a boxy resonance near 1 kHz
    const a = onePole(1400);
    const c = reson(1000, 250, sr);
    let l = 0, y1 = 0, y2 = 0;
    for (let n = 0; n < N; n++) {
      l += a * (x[n] - l);
      const y = c[0] * l + c[1] * y1 + c[2] * y2;
      y2 = y1;
      y1 = y;
      x[n] = l * 0.6 + y * 0.8;
    }
  } else if (post === 'helmet') {
    // a closed helmet: a short comb (its shell) and the highs dulled
    const d = Math.max(1, Math.round(0.0012 * sr));
    const a = onePole(3200);
    const buf = new Float32Array(N);
    let l = 0;
    for (let n = 0; n < N; n++) {
      buf[n] = x[n] + 0.45 * (n >= d ? buf[n - d] : 0);
      l += a * (buf[n] - l);
      x[n] = l;
    }
  } else if (post === 'water') {
    const a = onePole(380);
    let l = 0, l2 = 0;
    for (let n = 0; n < N; n++) {
      l += a * (x[n] - l);
      l2 += a * (l - l2);
      x[n] = l2 * 0.5;
    }
  } else if (post === 'radio') {
    // the band (300 Hz … 3 kHz) and the handset's clipping
    const hp = onePole(300), lp = onePole(3000);
    let h = 0, l = 0, l2 = 0;
    for (let n = 0; n < N; n++) {
      h += hp * (x[n] - h);
      const b = x[n] - h;
      l += lp * (b - l);
      l2 += lp * (l - l2);
      x[n] = Math.tanh(l2 * 4) / Math.tanh(4);
    }
  }
}

/**
 * How finely a vocal sound is made at a distance d (m), by the quality tier's voiceDetail (formants
 * near: 1…4) and voiceNear (m): near all of them at 16 kHz (the formants are under 5 kHz); past voiceNear two at 11 kHz; past 3×
 * one at 8 kHz (a far voice is a murmur: the air takes its highs anyway).
 */
export function vocalLod(d, detail = 3, near = 25) {
  if (d <= near) return { formants: detail, sr: 16000 };
  if (d <= near * 3) return { formants: Math.min(detail, 2), sr: 11025 };
  return { formants: 1, sr: 8000 };
}

/** Rendered vocal sounds kept (LRU): key → { data, sr, dur }. */
export class VocalCache {
  constructor(max = 48) {
    this.max = max;
    this.map = new Map();
    this.hits = 0;
    this.misses = 0;
    this.ms = 0;
  }
  get(kind, V, o = {}) {
    const key = `${kind}|${voiceKey(V)}|${stateKey(o.state)}|${o.formants ?? 3}|${o.sr ?? 22050}|${o.seed ?? 1}`;
    let r = this.map.get(key);
    if (r) {
      this.hits++;
      this.map.delete(key);
      this.map.set(key, r);
      return r;
    }
    this.misses++;
    r = renderVocal(kind, V, o);
    this.ms += r.ms;
    this.map.set(key, r);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
    return r;
  }
}

/* ---------------- whose voice ---------------- */

const resolved = new WeakMap(); // the man → { sig, V }
/**
 * A human's whole voice (the sim's man, a squad's member, an agent): his own `voice` (as set in the Rig) over
 * what his body and looks give; his seed his name and his place in the group (two of one agent: two voices).
 */
export function voiceOf(e) {
  if (!e || typeof e !== 'object') return resolveVoice(null, { seed: 'anyone' });
  if (e.isPlayer || e === PLAYER.who) return playerVoice();
  const seed = e.voiceSeed ?? `${e.name ?? ''}|${e.unit ?? ''}|${e.squad ?? e.id ?? ''}`;
  const sig = `${seed}|${JSON.stringify(e.voice ?? null)}|${e.looks?.age}|${e.looks?.beard}|${e.body ? JSON.stringify(e.body).length : 0}`;
  const c = resolved.get(e);
  if (c && c.sig === sig) return c.V;
  const V = resolveVoice(e.voice, { body: e.body ?? null, looks: e.looks ?? null, seed, vary: e.squad || e.unit ? 0.6 : 0 });
  resolved.set(e, { sig, V });
  return V;
}

/** The player's own voice (ui/settings.js `voice`: set from the Rig, 🎮 My voice; none: a man's, his own seed). */
const PLAYER = { own: null, V: null, who: null };
export function setPlayerVoice(v) {
  PLAYER.own = normalizeVoice(v);
  PLAYER.V = null;
}
export function playerVoice() {
  return (PLAYER.V ??= resolveVoice(PLAYER.own, { seed: 'you', looks: { age: 0.3 } }));
}

/* ---------------- the speech voices ---------------- */

const FEMALE = /female|woman|zira|hazel|susan|samantha|victoria|karen|moira|tessa|fiona|veena|serena|allison|\bava\b|kate|libby|sonia|aria|jenny|michelle|emma|amy|linda|heera|catherine|natasha|clara|elsa|helena|laura|hortense|julie|denise|ellen|colette|paulina|monica|luciana|alice|anna|sara|ioana|zuzana|kyoko|yuna|mei-jia|ting-ting|sin-ji/i;
const MALE = /\bmale\b|\bman\b|david|mark|george|james|daniel|alex\b|fred|ryan|guy|thomas|ravi|richard|paul|rishi|aaron|arthur|oliver|eddy|reed|rocko|jorge|diego|juan|luca|xander|maged|yuri|frank|stefan|hans|bart|pablo/i;
/** A speech voice's sex as its name tells it: 'f', 'm' or ''. */
export function voiceSex(sv) {
  const n = `${sv?.name ?? ''}`;
  return FEMALE.test(n) ? 'f' : MALE.test(n) ? 'm' : '';
}

/**
 * How a voice speaks through the browser's speech (audio/radio.js): { voice (a SpeechSynthesisVoice of
 * `voices`, or null), pitch (0…2), rate, volume }. The voice: the one named (speech), else one of his
 * language (lang, else English) and sex, picked by his seed; the pitch his f0 over the voice's own.
 */
export function speechFor(V, voices = [], o = {}) {
  const lang = V.lang || 'en';
  const P = voiceParams(V);
  let sv = V.speech ? voices.find((v) => v.name === V.speech) ?? null : null;
  if (!sv && voices.length) {
    const inLang = voices.filter((v) => String(v.lang ?? '').toLowerCase().startsWith(lang.toLowerCase()));
    const pool0 = inLang.length ? inLang : voices.filter((v) => /^en/i.test(v.lang ?? ''));
    const pool = pool0.length ? pool0 : voices;
    const want = V.sex < 0.5 || (V.age ?? 0.3) < 0.12 ? 'f' : 'm';
    const same = pool.filter((v) => voiceSex(v) === want);
    const from = same.length ? same : pool;
    sv = from[(V.seed ?? 0) % from.length];
  }
  const ref = sv && voiceSex(sv) === 'f' ? 210 : sv && voiceSex(sv) === 'm' ? 115 : 160;
  const pitch = clamp(Math.pow(P.f0 / ref, 0.9) * (o.shout ? 1.1 : 1), 0.1, 2);
  const rate = clamp(P.rate * (o.rate ?? 1), 0.5, 2.2);
  const volume = clamp((V.loud ?? 1) * (o.volume ?? 1), 0, 1);
  return { voice: sv, pitch: +pitch.toFixed(3), rate: +rate.toFixed(3), volume: +volume.toFixed(3) };
}

/** The volume of a voice heard d metres away (the speech has no 3D: its loudness by the inverse distance). */
export const speechVolumeAt = (d, ref = 3) => clamp(ref / Math.max(ref, d ?? 0), 0.05, 1);

/** The vocal sound for an event the sim pushes (audio/sound.js update): a type and its name → a vocal kind, or null. */
export function vocalFor(e) {
  if (e.vocal && VOCALS.includes(e.vocal)) return e.vocal;
  if (e.type === 'shout' || e.type === 'lightSeen') return 'shout';
  if (e.type === 'cough') return 'cough';
  if (e.type === 'enemyHit' && e.voice) return 'pain';
  if (e.type === 'enemyDown' && e.voice) return 'scream';
  return null;
}
