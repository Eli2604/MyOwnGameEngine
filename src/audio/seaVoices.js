/**
 * The sea's and the ship's voices, synthesised (Web Audio, no samples; PLAN3 phase BN): what the
 * intro movie plays (audio/introSound.js) and what the walk-through's sound plays aboard and by a
 * frigate (audio/sound.js): gulls, a hull's and a quay's timbers creaking, the wash of the sea and
 * the surf, the wind, rain, thunder, a broadside, the capstan's pawls, the crew's chanty and the
 * fiddle that keeps it, the kraken's roar and the timbers it cracks, a voice's babble under a line.
 *
 * Every voice is a function (ctx, out, t, o) that builds its nodes and schedules them from t (the
 * context's time) into `out`, and stops them itself. The beds (wind, sea, rain, surf) are loops
 * (bed(): { gain, stop() }) that the caller fades. The data the voices play are plain and testable:
 *
 *   CHANTY            the tune the crew heave to ("Drunken Sailor", traditional): [[midi, beats], ...]
 *   chantyAt(beat)    the note sounding a beat into the tune
 *   BEDS              what each kind of bed is (its noise band, level, swell)
 *   midiHz(m)
 */

export const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);

/** "What shall we do with a drunken sailor" (traditional, D dorian): [midi, beats]; 0 a rest. */
export const CHANTY = [
  [69, 1], [69, 0.5], [69, 0.5], [69, 1], [69, 0.5], [69, 0.5], [69, 1], [62, 1], [65, 1], [69, 1],
  [67, 1], [67, 0.5], [67, 0.5], [67, 1], [67, 0.5], [67, 0.5], [67, 1], [60, 1], [64, 1], [67, 1],
  [69, 1], [69, 0.5], [69, 0.5], [69, 1], [69, 0.5], [69, 0.5], [69, 1], [71, 1], [72, 1], [74, 1],
  [72, 1], [69, 1], [67, 1], [64, 1], [62, 2], [62, 2],
];
export const CHANTY_BEATS = CHANTY.reduce((s, n) => s + n[1], 0);

/** The note sounding `beat` beats into the tune (it repeats): { midi, start (the beat it began on), len, i }. */
export function chantyAt(beat) {
  const b = ((beat % CHANTY_BEATS) + CHANTY_BEATS) % CHANTY_BEATS;
  let acc = 0;
  for (let i = 0; i < CHANTY.length; i++) {
    const [m, len] = CHANTY[i];
    if (b < acc + len) return { midi: m, start: beat - (b - acc), len, i };
    acc += len;
  }
  return { midi: CHANTY[0][0], start: beat, len: CHANTY[0][1], i: 0 };
}

/** The beds: their noise band (Hz), Q, level, how slowly and how much they swell. */
export const BEDS = {
  wind: { type: 'bandpass', f: 500, q: 0.6, level: 0.25, swell: 7, depth: 0.6 },
  gale: { type: 'bandpass', f: 800, q: 0.9, level: 0.45, swell: 4, depth: 0.7 },
  sea: { type: 'lowpass', f: 700, q: 0.5, level: 0.3, swell: 9, depth: 0.5 },
  harbour: { type: 'lowpass', f: 450, q: 0.5, level: 0.16, swell: 6, depth: 0.5 },
  surf: { type: 'bandpass', f: 1100, q: 0.4, level: 0.32, swell: 8, depth: 0.85 },
  rain: { type: 'highpass', f: 2500, q: 0.5, level: 0.22, swell: 13, depth: 0.2 },
  storm: { type: 'lowpass', f: 350, q: 0.7, level: 0.42, swell: 5, depth: 0.6 },
};

const noiseOf = new WeakMap();
/** Two seconds of white noise (made once per context). */
export function noiseBuffer(ctx) {
  let b = noiseOf.get(ctx);
  if (!b) {
    const n = Math.max(8, Math.floor((ctx.sampleRate ?? 44100) * 2));
    b = ctx.createBuffer(1, n, ctx.sampleRate ?? 44100);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseOf.set(ctx, b);
  }
  return b;
}

/** Filtered noise from t for dur s, an attack and an exponential fall (level: peak). */
export function noise(ctx, out, t, dur, type, f, q, level, attack = 0.01) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(ctx);
  s.loop = true;
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.frequency.value = f;
  fl.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t + Math.max(0.002, Math.min(attack, dur * 0.5)));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl).connect(g).connect(out);
  s.start(t, Math.random());
  s.stop(t + dur + 0.05);
  return fl;
}

/** A tone from t: osc type, f (Hz, or [[dt, f], ...] a glide), dur, level, attack, release share. */
export function tone(ctx, out, t, type, f, dur, level, attack = 0.01) {
  const o = ctx.createOscillator();
  o.type = type;
  const pts = Array.isArray(f) ? f : [[0, f]];
  o.frequency.setValueAtTime(pts[0][1], t);
  for (const [dt, fq] of pts.slice(1)) o.frequency.exponentialRampToValueAtTime(Math.max(20, fq), t + dt);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t + Math.max(0.002, attack));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
  return { o, g };
}

/**
 * A bed: looped noise through its band, its level swelling slowly (an LFO on the gain). Returns
 * { gain (fade it), stop(t) }.
 */
export function bed(ctx, out, kind, level = 1) {
  const B = BEDS[kind] ?? BEDS.wind;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(ctx);
  s.loop = true;
  s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const fl = ctx.createBiquadFilter();
  fl.type = B.type;
  fl.frequency.value = B.f;
  fl.Q.value = B.q;
  const sw = ctx.createGain();
  sw.gain.value = 1 - B.depth * 0.5;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 1 / B.swell;
  const lg = ctx.createGain();
  lg.gain.value = B.depth * 0.5;
  lfo.connect(lg).connect(sw.gain);
  // (the band wanders a little too: a gust, a wave)
  const lf2 = ctx.createGain();
  lf2.gain.value = B.f * 0.25;
  lfo.connect(lf2).connect(fl.frequency);
  const g = ctx.createGain();
  g.gain.value = 0.0001;
  s.connect(fl).connect(sw).connect(g).connect(out);
  const t = ctx.currentTime;
  s.start(t, Math.random());
  lfo.start(t);
  g.gain.setTargetAtTime(B.level * level, t, 0.8);
  return {
    kind,
    gain: g.gain,
    level: B.level * level,
    stop(at = ctx.currentTime) {
      g.gain.setTargetAtTime(0.0001, at, 0.6);
      s.stop(at + 4);
      lfo.stop(at + 4);
    },
  };
}

// ---------------------------------------------------------------- one-shots

/** A herring gull's call: a few falling, nasal "kee-aw"s. */
export function gull(ctx, out, t, level = 0.3) {
  const n = 1 + Math.floor(Math.random() * 4);
  const f0 = 1300 + Math.random() * 500;
  for (let k = 0; k < n; k++) {
    const t0 = t + k * (0.22 + Math.random() * 0.08);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f0 * 1.4;
    bp.Q.value = 3;
    bp.connect(out);
    tone(ctx, bp, t0, 'sawtooth', [[0, f0 * 1.1], [0.05, f0 * 1.25], [0.2, f0 * 0.7]], 0.24, level * (k ? 0.7 : 1), 0.02);
  }
}

/** Timber creaking (a hull working, a quay's piles, a yard): a slow scrape of stick-slip pulses. */
export function creak(ctx, out, t, level = 0.25, f = 90 + Math.random() * 80) {
  const dur = 0.5 + Math.random() * 0.9;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 600 + Math.random() * 500;
  bp.Q.value = 4;
  bp.connect(out);
  tone(ctx, bp, t, 'sawtooth', [[0, f], [dur * 0.5, f * (1.2 + Math.random() * 0.4)], [dur, f * 0.9]], dur, level, dur * 0.3);
}

/** Thunder at `dist` m: the crack (near), then the long rolling rumble (low, longer the further). */
export function thunder(ctx, out, t, dist = 1500, level = 0.8) {
  const delay = Math.min(6, dist / 343);
  const near = dist < 800;
  if (near) noise(ctx, out, t + delay, 0.25, 'highpass', 1500, 0.7, level * 0.6, 0.003);
  for (let k = 0; k < 4; k++) noise(ctx, out, t + delay + k * (0.4 + Math.random() * 0.5), 2.5 + Math.random() * 2, 'lowpass', 90 + Math.random() * 90, 0.8, level * (0.7 - k * 0.12), 0.08);
}

/** A broadside: `guns` reports rippling down her side (each a boom and its crack), the smoke's rumble after. */
export function broadside(ctx, out, t, guns = 6, level = 0.9, dist = 300) {
  const far = Math.min(1, dist / 1500);
  for (let k = 0; k < guns; k++) {
    const t0 = t + k * (0.18 + Math.random() * 0.12);
    tone(ctx, out, t0, 'sine', [[0, 70], [0.4, 32]], 0.9, level * 0.9, 0.004);
    noise(ctx, out, t0, 0.6 + far, 'lowpass', 400 - 250 * far, 0.7, level * 0.8, 0.003);
    if (far < 0.6) noise(ctx, out, t0, 0.06, 'highpass', 2000, 0.7, level * 0.4 * (1 - far), 0.002);
  }
  noise(ctx, out, t + guns * 0.2, 3, 'lowpass', 120, 0.8, level * 0.3, 0.3);
}

/** A capstan's pawls: a hard wooden-iron clack (or `n` of them in a step). */
export function pawl(ctx, out, t, level = 0.35, n = 1) {
  for (let k = 0; k < Math.min(4, n); k++) {
    const t0 = t + k * 0.09;
    noise(ctx, out, t0, 0.05, 'bandpass', 1900, 2.5, level, 0.001);
    tone(ctx, out, t0, 'triangle', [[0, 620], [0.06, 540]], 0.08, level * 0.4, 0.001);
  }
}

/**
 * The kraken's roar (PLAN3 BN): a vast animal's voice, lower than anything that lives on land, a
 * growl rumbling through the water and the air: a sub-bass fundamental (25–40 Hz) sliding down,
 * its rough harmonics through a few broad formants, the breath's roar over it, the sea churning
 * under it. kind: 'roar' (surfacing, rearing), 'groan' (gripping, dragging), 'shriek' (hurt, flinching).
 */
export function krakenRoar(ctx, out, t, kind = 'roar', level = 1) {
  const dur = kind === 'groan' ? 4.5 : kind === 'shriek' ? 1.6 : 3.2;
  const f0 = kind === 'shriek' ? 90 : kind === 'groan' ? 28 : 38;
  const glide = [[0, f0 * 0.9], [dur * 0.25, f0 * 1.15], [dur, f0 * 0.6]];
  // the voice: a sawtooth's harmonics through its formants, wavering (the growl: an LFO on its pitch)
  const mix = ctx.createGain();
  mix.gain.value = 1;
  mix.connect(out);
  for (const [fq, q, g] of kind === 'shriek' ? [[700, 4, 0.5], [1500, 5, 0.35], [300, 2, 0.4]] : [[180, 3, 0.55], [420, 4, 0.35], [900, 5, 0.18]]) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(fq, t);
    bp.frequency.linearRampToValueAtTime(fq * 0.8, t + dur);
    bp.Q.value = q;
    const gg = ctx.createGain();
    gg.gain.value = g;
    bp.connect(gg).connect(mix);
    const v = tone(ctx, bp, t, 'sawtooth', glide, dur, level * 0.9, dur * 0.15);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 6 + Math.random() * 6;
    const lg = ctx.createGain();
    lg.gain.value = f0 * 0.12;
    lfo.connect(lg).connect(v.o.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
  // the felt part: the sub-bass under it
  tone(ctx, mix, t, 'sine', glide, dur, level * 0.8, dur * 0.2);
  // its breath, and the sea churning
  noise(ctx, mix, t, dur, 'bandpass', kind === 'shriek' ? 1200 : 350, 0.8, level * 0.35, dur * 0.2);
  noise(ctx, mix, t + 0.2, dur + 1, 'lowpass', 250, 0.6, level * 0.3, 0.5);
}

/** Timbers cracking (the kraken's grip on her, a mast going): a splintering crack and its groan. */
export function timberCrack(ctx, out, t, level = 0.8, big = false) {
  noise(ctx, out, t, 0.08, 'highpass', 1200, 0.7, level, 0.002);
  for (let k = 0; k < (big ? 7 : 4); k++) noise(ctx, out, t + 0.03 + Math.random() * (big ? 0.6 : 0.3), 0.04, 'bandpass', 900 + Math.random() * 1600, 2, level * 0.5, 0.002);
  noise(ctx, out, t + 0.02, big ? 1.4 : 0.6, 'lowpass', 300, 0.8, level * 0.6, 0.02);
  creak(ctx, out, t + 0.05, level * 0.5, 60 + Math.random() * 30);
}

/**
 * A voice under a line of the film (no recorded speech: a babble of syllables at the speaker's
 * pitch, through the vowels' formants, as long as the line). who: a seed for the pitch; low for a
 * man, higher for a woman or a boy.
 */
export function babble(ctx, out, t, text, { pitch = 120, level = 0.18, rate = 13 } = {}) {
  const syll = Math.max(2, Math.min(40, Math.round((text?.length ?? 20) / 3.2)));
  const VOW = [[730, 1090], [270, 2290], [300, 870], [530, 1840], [640, 1190]];
  let tt = t;
  for (let k = 0; k < syll; k++) {
    const d = (0.6 + Math.random() * 0.8) / rate;
    const [f1, f2] = VOW[Math.floor(Math.random() * VOW.length)];
    const p = pitch * (1 + 0.12 * Math.sin(k * 0.7) - (k / syll) * 0.12);
    for (const [f, a] of [[f1, 1], [f2, 0.45]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = 7;
      bp.connect(out);
      tone(ctx, bp, tt, 'sawtooth', [[0, p], [d, p * 0.96]], d, level * a, d * 0.25);
    }
    tt += d + (k % 5 === 4 ? 0.12 : 0.01);
  }
  return tt - t;
}

/**
 * The chanty and the fiddle (the crew at the capstan, a fiddler on its head): one note of the tune
 * from t. Voices: the men's unison an octave down (a few detuned saws through an "ah"'s
 * formants), the fiddle as written (a bowed saw with vibrato through the body's resonances).
 */
export function chantyNote(ctx, out, t, midi, dur, { voices = true, fiddle = true, level = 0.3 } = {}) {
  if (!midi) return;
  if (voices) {
    const f = midiHz(midi - 12);
    for (const [fq, q, a] of [[700, 5, 1], [1150, 6, 0.5]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = fq;
      bp.Q.value = q;
      bp.connect(out);
      for (const det of [-0.012, 0, 0.009]) tone(ctx, bp, t, 'sawtooth', f * (1 + det), dur * 0.95, level * 0.5 * a, 0.06);
    }
  }
  if (fiddle) {
    const f = midiHz(midi);
    const bp = ctx.createBiquadFilter();
    bp.type = 'peaking';
    bp.frequency.value = 2800;
    bp.Q.value = 1.5;
    bp.gain.value = 6;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5000;
    bp.connect(lp).connect(out);
    const v = tone(ctx, bp, t, 'sawtooth', f, dur * 0.9, level * 0.35, 0.03);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const lg = ctx.createGain();
    lg.gain.value = f * 0.006;
    lfo.connect(lg).connect(v.o.frequency);
    lfo.start(t + 0.12);
    lfo.stop(t + dur);
  }
}
