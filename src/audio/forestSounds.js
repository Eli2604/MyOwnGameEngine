/**
 * The forests' creatures heard (audio/sound.js: their events, synthesised, no samples), each
 * placed where it is (SoundScape.place: the distance, the walls, the air's absorption):
 *  - the giant spider (sim/giantSpider.js): a foot's tap (a tick on bark, a soft tick on silk, a
 *    dull pat on the ground: 'spiderTap'), its chitter (a burst of fast dry clicks, its fangs and
 *    palps: 'spiderChitter'), its hiss when it is frightened ('spiderHiss'), the bite (a wet crunch:
 *    'spiderBite'), the thump of its landing ('spiderLand'), its scream of a hiss hurt ('spiderHurt');
 *  - the songbirds (sim/forestLife.js 'birdSong'): a robin's warbling phrase, a great tit's
 *    "tea-cher, tea-cher", a chaffinch's descending trill with its flourish; flushed, sharp "tik"
 *    alarm calls;
 *  - the great apes (sim/apes.js 'apeCall': the hoots and the chest beat, the slap on the ground, a scream, a hoot
 *    at the water's edge; 'apeThrowLand': what was thrown landing);
 *  - the monkeys (sim/monkeys.js 'monkeyCall'): a contact coo (a soft rising hoo), the alarm (harsh
 *    barks, three or four);
 *  - the calls of the wild by the clock (sim/animalLife.js, sim/herds.js 'wildCall'): a wolf's howl
 *    (a long note rising, held with a waver, falling away: each wolf its own pitch, the pack's
 *    voices overlapping), a tawny owl's hoot (a long "hoo", a pause, a quavering "hu-hu-hooo"), a
 *    stag's roar in the rut (a deep groaning bellow, two or three).
 */
export const FOREST_SOUNDS = new Set(['spiderTap', 'spiderChitter', 'spiderHiss', 'spiderBite', 'spiderLand', 'spiderHurt', 'birdSong', 'monkeyCall', 'apeCall', 'apeThrowLand', 'wildCall']);

/**
 * A voice gliding through its notes into out: pts [[t (s from t0), Hz], …], its level held between
 * a quick rise and a fall at the end; type the oscillator's; vib a waver (Hz deep at vibHz).
 */
function glide(ss, out, t0, pts, level, type = 'sine', vib = 0, vibHz = 5) {
  const ctx = ss.ctx;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(pts[0][1], t0);
  for (const [t, f] of pts.slice(1)) o.frequency.linearRampToValueAtTime(f, t0 + t);
  const end = t0 + pts[pts.length - 1][0];
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t0 + Math.min(0.25, (end - t0) * 0.2));
  g.gain.setValueAtTime(Math.max(0.0002, level), Math.max(t0 + 0.26, end - Math.min(0.6, (end - t0) * 0.3)));
  g.gain.exponentialRampToValueAtTime(0.0001, end);
  if (vib > 0) {
    const v = ctx.createOscillator();
    v.frequency.value = vibHz;
    const vg = ctx.createGain();
    vg.gain.value = vib;
    v.connect(vg).connect(o.frequency);
    v.start(t0);
    v.stop(end + 0.02);
  }
  o.connect(g).connect(out);
  o.start(t0);
  o.stop(end + 0.02);
}

/** A tone into out at t: from f0 to f1 Hz over dur, its envelope quick in, out; a vibrato. */
function tone(ss, out, t, dur, f0, f1, level, type = 'sine', vib = 0, vibHz = 30) {
  const ctx = ss.ctx;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t + Math.min(0.012, dur * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  if (vib > 0) {
    const v = ctx.createOscillator();
    v.frequency.value = vibHz;
    const vg = ctx.createGain();
    vg.gain.value = vib;
    v.connect(vg).connect(o.frequency);
    v.start(t);
    v.stop(t + dur + 0.02);
  }
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const rnd = (seed) => {
  let s = Math.floor((seed ?? Math.random()) * 1e6) || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};

/** One forest event heard (ss: the SoundScape). */
export function forestSound(ss, e) {
  if (!ss.running || !e.pos) return;
  const size = e.size ?? 1;
  switch (e.type) {
    case 'spiderTap': {
      const pl = ss.place(e.pos, 0.18 * size, 0.08, { ref: 2 });
      if (!pl) return;
      const f = e.on === 'bark' ? 2600 : e.on === 'silk' ? 4200 : 700;
      ss.noiseTo(pl.out, pl.t0, e.on === 'soil' ? 0.06 : 0.025, 'bandpass', f * (0.85 + Math.random() * 0.3), e.on === 'soil' ? 1.5 : 6, (e.on === 'silk' ? 0.25 : 0.6) * pl.gain);
      return;
    }
    case 'spiderChitter': {
      const n = 9 + Math.floor(Math.random() * 8);
      const pl = ss.place(e.pos, 0.35 * (e.level ?? 1), 0.6, { ref: 3 });
      if (!pl) return;
      for (let i = 0; i < n; i++) {
        const t = pl.t0 + i * (0.028 + Math.random() * 0.02);
        ss.noiseTo(pl.out, t, 0.012, 'bandpass', 3000 + Math.random() * 2500, 8, 0.7 * pl.gain);
      }
      // (under it a dry rasp)
      ss.noiseTo(pl.out, pl.t0, n * 0.035, 'bandpass', 1400, 3, 0.12 * pl.gain);
      return;
    }
    case 'spiderHiss':
    case 'spiderHurt': {
      const pl = ss.place(e.pos, e.type === 'spiderHurt' ? 0.6 : 0.45, 0.8, { ref: 3 });
      if (!pl) return;
      ss.noiseTo(pl.out, pl.t0, 0.7, 'bandpass', 2200, 1.2, 0.6 * pl.gain);
      ss.noiseTo(pl.out, pl.t0 + 0.05, 0.5, 'highpass', 5000, 0.7, 0.25 * pl.gain);
      return;
    }
    case 'spiderBite': {
      const pl = ss.place(e.pos, 0.6, 0.4, { ref: 3 });
      if (!pl) return;
      ss.noiseTo(pl.out, pl.t0, 0.05, 'bandpass', 3500, 4, 0.8 * pl.gain);
      ss.noiseTo(pl.out, pl.t0 + 0.02, 0.25, 'lowpass', 600, 1, 0.5 * pl.gain);
      return;
    }
    case 'spiderLand': {
      const pl = ss.place(e.pos, 0.4 * size, 0.3, { ref: 3 });
      if (!pl) return;
      ss.noiseTo(pl.out, pl.t0, 0.2, 'lowpass', 220, 0.8, 0.8 * pl.gain);
      return;
    }
    case 'birdSong': {
      const R = rnd(e.seed);
      if (e.call === 'alarm') {
        const pl = ss.place(e.pos, 0.25, 0.5, { ref: 2 });
        if (!pl) return;
        for (let i = 0; i < 3; i++) tone(ss, pl.out, pl.t0 + i * 0.11, 0.035, 5200, 4400, 0.5 * pl.gain);
        return;
      }
      const pl = ss.place(e.pos, 0.3, 2.2, { ref: 2 });
      if (!pl) return;
      const g = 0.32 * pl.gain;
      let t = pl.t0;
      if (e.coat === 'greatTit') {
        // "tea-cher, tea-cher, tea-cher"
        const hi = 5200 + R() * 600, lo = 3300 + R() * 400;
        for (let i = 0; i < 3 + Math.floor(R() * 2); i++) {
          tone(ss, pl.out, t, 0.11, hi, hi * 0.97, g);
          tone(ss, pl.out, t + 0.14, 0.12, lo, lo * 0.95, g * 0.9);
          t += 0.36;
        }
      } else if (e.coat === 'chaffinch') {
        // a descending trill, then the flourish
        const n = 10 + Math.floor(R() * 5);
        for (let i = 0; i < n; i++) {
          const f = 6200 - i * 180 + R() * 200;
          tone(ss, pl.out, t, 0.045, f, f * 0.8, g * (0.7 + 0.3 * (i / n)));
          t += 0.065 - i * 0.002;
        }
        tone(ss, pl.out, t + 0.02, 0.18, 3200, 5600, g, 'sine', 300, 40);
      } else {
        // a robin: a warbling phrase, notes high and low, quick
        const n = 6 + Math.floor(R() * 6);
        for (let i = 0; i < n; i++) {
          const f0 = 2600 + R() * 4200, f1 = f0 * (0.7 + R() * 0.7);
          const d = 0.05 + R() * 0.12;
          tone(ss, pl.out, t, d, f0, f1, g * (0.6 + 0.4 * R()), 'sine', R() < 0.4 ? 200 + R() * 400 : 0, 35 + R() * 30);
          t += d + 0.02 + R() * 0.05;
        }
      }
      return;
    }
    case 'wildCall': {
      const R = rnd(e.seed);
      if (e.call === 'howl') {
        // a wolf's howl: rising, held with a waver, falling away (its own pitch)
        const f = 330 + 160 * (e.voice ?? R()), dur = 3.2 + R() * 1.6;
        const pl = ss.place(e.pos, 0.55, dur, { ref: 6 });
        if (!pl) return;
        const pts = [[0, f * 0.72], [0.55, f], [dur * 0.7, f * (1.02 + 0.04 * R())], [dur, f * 0.68]];
        glide(ss, pl.out, pl.t0, pts, 0.3 * pl.gain, 'sine', 6 + 6 * R(), 4.5 + R() * 2);
        glide(ss, pl.out, pl.t0, pts.map(([t, x]) => [t, x * 2]), 0.06 * pl.gain, 'triangle', 12, 5);
        return;
      }
      if (e.call === 'hoot') {
        // a tawny owl: "hoo-oo" … "hu-hu-hu-hooo"
        const pl = ss.place(e.pos, 0.4, 2.6, { ref: 4 });
        if (!pl) return;
        const f = 560 + 60 * R();
        glide(ss, pl.out, pl.t0, [[0, f * 0.96], [0.1, f], [0.55, f * 0.97]], 0.3 * pl.gain);
        let t = pl.t0 + 1.1;
        for (let i = 0; i < 3; i++) (glide(ss, pl.out, t, [[0, f * 0.95], [0.1, f]], 0.2 * pl.gain), (t += 0.14));
        glide(ss, pl.out, t, [[0, f * 0.97], [0.15, f], [0.75, f * 0.94]], 0.28 * pl.gain, 'sine', 14, 18);
        return;
      }
      if (e.call === 'roar') {
        // a stag in the rut: a deep groaning bellow, two or three
        const n = 2 + Math.floor(R() * 2);
        const pl = ss.place(e.pos, 0.7, n * 1.6, { ref: 6 });
        if (!pl) return;
        for (let i = 0; i < n; i++) {
          const t = pl.t0 + i * 1.5, f = 95 + 25 * R();
          glide(ss, pl.out, t, [[0, f * 0.85], [0.35, f * 1.15], [1.2, f * 0.8]], 0.35 * pl.gain, 'sawtooth', 4, 9);
          ss.noiseTo(pl.out, t, 1.2, 'bandpass', 420 + 120 * R(), 2, 0.18 * pl.gain);
        }
      }
      return;
    }
    case 'monkeyCall': {
      const alarm = e.call === 'alarm';
      const pl = ss.place(e.pos, alarm ? 0.7 : 0.3, alarm ? 1.4 : 0.8, { ref: 4 });
      if (!pl) return;
      const pitch = e.species === 'capuchin' ? 1.5 : e.species === 'langur' ? 0.8 : 1;
      if (alarm) {
        // harsh barks: a buzz through a formant, three or four
        for (let i = 0; i < 3 + Math.floor(Math.random() * 2); i++) {
          const t = pl.t0 + i * 0.22;
          tone(ss, pl.out, t, 0.12, 650 * pitch, 480 * pitch, 0.35 * pl.gain, 'sawtooth');
          ss.noiseTo(pl.out, t, 0.1, 'bandpass', 1500 * pitch, 2, 0.25 * pl.gain);
        }
      } else {
        // a coo: a soft hoo rising and falling
        tone(ss, pl.out, pl.t0, 0.45, 420 * pitch, 640 * pitch, 0.3 * pl.gain, 'triangle', 12, 6);
      }
      return;
    }
    case 'apeCall': {
      // the great apes (sim/apes.js): a hoot series rising into the chest beat (cupped hands on the
      // chest: quick hollow pops, ten a second), the slap of the hands on the ground, a scream, a hoot at the water's edge
      const chimp = e.species === 'chimpanzee' ? 1.6 : 1;
      if (e.call === 'chestbeat') {
        const pl = ss.place(e.pos, 0.9, 2.2, { ref: 6 });
        if (!pl) return;
        for (let i = 0; i < 7; i++) tone(ss, pl.out, pl.t0 + i * 0.13 * (1 - i * 0.05), 0.11, (230 + i * 22) * chimp, (300 + i * 30) * chimp, (0.12 + 0.03 * i) * pl.gain, 'triangle', 8, 9);
        for (let i = 0; i < 17; i++) {
          const t = pl.t0 + 0.75 + i * 0.098;
          ss.noiseTo(pl.out, t, 0.045, 'bandpass', 210 + (i % 2) * 40, 2.2, 0.55 * pl.gain);
          tone(ss, pl.out, t, 0.05, 190, 120, 0.3 * pl.gain, 'sine');
        }
        return;
      }
      if (e.call === 'slap') {
        const pl = ss.place(e.pos, 0.7, 0.5, { ref: 4 });
        if (!pl) return;
        for (let i = 0; i < 3; i++) (ss.noiseTo(pl.out, pl.t0 + i * 0.24, 0.07, 'lowpass', 420, 0.8, 0.6 * pl.gain), tone(ss, pl.out, pl.t0 + i * 0.24, 0.09, 110, 60, 0.4 * pl.gain, 'sine'));
        return;
      }
      if (e.call === 'scream') {
        const pl = ss.place(e.pos, 0.8, 1.0, { ref: 5 });
        if (!pl) return;
        for (let i = 0; i < 3; i++) {
          const t = pl.t0 + i * 0.3;
          tone(ss, pl.out, t, 0.24, 900 * chimp, 1300 * chimp, 0.3 * pl.gain, 'sawtooth', 120, 28);
          ss.noiseTo(pl.out, t, 0.22, 'bandpass', 2200 * chimp, 1.5, 0.2 * pl.gain);
        }
        return;
      }
      // a hoot: low, rounded, two or three
      const pl = ss.place(e.pos, 0.45, 1.0, { ref: 4 });
      if (!pl) return;
      for (let i = 0; i < 3; i++) tone(ss, pl.out, pl.t0 + i * 0.32, 0.22, 250 * chimp, 330 * chimp, 0.28 * pl.gain, 'triangle', 6, 7);
      return;
    }
    case 'apeThrowLand': {
      const pl = ss.place(e.pos, 0.5, 0.3, { ref: 3 });
      if (!pl) return;
      ss.noiseTo(pl.out, pl.t0, 0.09, 'bandpass', e.what === 'rock' ? 500 : 1400, 1.2, 0.5 * pl.gain);
      return;
    }
  }
}
