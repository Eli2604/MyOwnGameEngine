/**
 * The insects heard (sim/insects.js 'insectBuzz', 'sting'; PLAN3 FC), synthesised, no samples, each
 * placed where it is (SoundScape.place: the distance, the walls, the air): a short burst a few
 * times a second, so that the bursts run together into a buzz that follows them.
 *  - 'bee': a honeybee going by (its wings ~230 Hz: a buzzing saw through a band, the tone
 *    wavering as it turns); 'bumble': a bumblebee's deeper, softer drone (~150 Hz);
 *  - 'hive': the colony's hum at its entrance, many wings together (detuned voices and a breath of
 *    noise), louder and higher when it is roused;
 *  - 'flies': the flies round a cow, a dung heap or the dead (~190 Hz, a restless glide up and down
 *    as they dart), by how many are in the air;
 *  - 'sting': a sharp high zip as the bee goes in.
 * Heard only close (a bee a few metres, a hive a dozen): the sim emits them for the nearest only.
 */
export const INSECT_SOUNDS = new Set(['insectBuzz', 'sting']);

/** A buzzing voice: a sawtooth at f (wavering by `wob` Hz at `rate`), through a band, its level up and down over dur. */
function voice(ss, out, t, dur, f, level, o = {}) {
  const ctx = ss.ctx;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.linearRampToValueAtTime(o.to, t + dur);
  if (o.wob) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = o.rate ?? 6;
    const lg = ctx.createGain();
    lg.gain.value = o.wob;
    lfo.connect(lg).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.02);
  }
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = o.band ?? f * 3;
  bp.Q.value = o.q ?? 0.9;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(level, t + Math.min(0.12, dur * 0.3));
  g.gain.setValueAtTime(level, t + dur * 0.7);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  osc.connect(bp).connect(g).connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** One insect event heard (ss: the SoundScape). */
export function insectSound(ss, e) {
  if (!ss.running || !e.pos) return;
  const s = e.seed ?? Math.random();
  const dur = 0.55;
  switch (e.type) {
    case 'insectBuzz': {
      if (e.kind === 'bee' || e.kind === 'bumble') {
        const pl = ss.place(e.pos, e.angry ? 0.35 : 0.2, dur, { ref: 0.5 });
        if (!pl) return;
        const f = (e.kind === 'bumble' ? 150 : 228) * (e.angry ? 1.15 : 1) * (0.96 + s * 0.08);
        voice(ss, pl.out, pl.t0, dur, f, 0.5 * pl.gain, { wob: f * 0.04, rate: 3 + s * 4, to: f * (0.97 + Math.random() * 0.06) });
        return;
      }
      if (e.kind === 'hive') {
        const n = Math.max(1, e.n ?? 20);
        const pl = ss.place(e.pos, Math.min(0.6, 0.08 * Math.sqrt(n)) * (e.angry ? 1.6 : 1), dur + 0.1, { ref: 0.6 });
        if (!pl) return;
        const f = e.angry ? 262 : 225;
        for (let k = 0; k < 3; k++) voice(ss, pl.out, pl.t0 + k * 0.03, dur + 0.05, f * (1 + (k - 1) * 0.018), 0.22 * pl.gain, { wob: 4, rate: 2 + k, band: 700, q: 0.7 });
        ss.noiseTo(pl.out, pl.t0, dur, 'bandpass', 520, 1.2, 0.1 * pl.gain);
        return;
      }
      if (e.kind === 'flies') {
        const n = Math.max(1, e.n ?? 1);
        const pl = ss.place(e.pos, Math.min(0.4, 0.07 * Math.sqrt(n)), dur, { ref: 0.6 });
        if (!pl) return;
        // (two or three of them darting: their tones glide past each other)
        for (let k = 0; k < Math.min(3, n); k++) {
          const f = 175 + ((s * 7 + k * 0.37) % 1) * 40;
          voice(ss, pl.out, pl.t0 + k * 0.07, dur - k * 0.05, f, (0.32 / (1 + k * 0.4)) * pl.gain, { to: f * (0.85 + Math.random() * 0.3), wob: 9, rate: 7 + k * 3, band: 900, q: 0.8 });
        }
        return;
      }
      return;
    }
    case 'sting': {
      const pl = ss.place(e.pos, e.player ? 0.4 : 0.25, 0.12, { ref: 0.5 });
      if (!pl) return;
      voice(ss, pl.out, pl.t0, 0.1, 420, 0.4 * pl.gain, { to: 900, band: 1800, q: 1.5 });
      return;
    }
  }
}
