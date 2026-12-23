/**
 * The cues' sounds (audio/cues.js CUE_SOUNDS) made over a SoundScape (audio/sound.js): synthesised
 * from its noise and oscillators as its own one-shots are (a door's latch and swing, a hinge's
 * creak, a slam, a sliding door on its rails, a hatch's clang, an engine's starter, steps on the
 * ground and on steel, a ladder's rung, a splash), short music beds (tension, march, calm), and a
 * clip's imported audio files (decoded once, played at their volume, looped for as long as asked).
 *
 *   setCueSink(cueSinkFor(soundScape, { listener: () => [x, y, z] }))   (rig/stage.js, player/walk.js)
 *
 * Heard by how far the cue is from the listener (the camera): full within a few metres, fading to
 * nothing at 80 m (a guard's footstep cue across the map is not heard); no position: as is.
 */
import { CUE_SOUNDS } from './cues.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** One sound at time t into out, at level v (dur: how long a loop or a bed lasts). */
const SYN = {
  doorOpen(S, out, t, v) {
    S.noiseTo(out, t, 0.05, 'bandpass', 2600, 5, 0.6 * v); // the latch
    S.ring(out, t + 0.01, 1900, 0.06, 0.12 * v, 'square');
    S.noiseTo(out, t + 0.07, 0.4, 'lowpass', 520, 0.7, 0.3 * v); // the swing's air and seal
  },
  doorCreak(S, out, t, v) {
    const bp = S.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 6;
    bp.connect(out);
    for (let k = 0; k < 3; k++) S.ring(bp, t + k * 0.22, 150 + k * 25, 0.3, 0.35 * v, 'sawtooth', 210 + k * 30);
  },
  doorSlam(S, out, t, v) {
    S.noiseTo(out, t, 0.12, 'lowpass', 900, 0.8, 0.9 * v);
    S.ring(out, t, 85, 0.25, 0.7 * v, 'sine', 45);
    S.noiseTo(out, t + 0.01, 0.05, 'bandpass', 3200, 4, 0.25 * v); // the latch catching
  },
  slideRun(S, out, t, v) {
    S.noiseTo(out, t, 0.7, 'bandpass', 700, 1.5, 0.35 * v);
    for (let k = 0; k < 5; k++) S.noiseTo(out, t + k * 0.13, 0.04, 'bandpass', 1500, 6, 0.15 * v); // the rollers over the rail's joints
  },
  slideThud(S, out, t, v) {
    S.noiseTo(out, t, 0.1, 'lowpass', 600, 0.7, 0.8 * v);
    S.ring(out, t, 110, 0.2, 0.5 * v, 'sine', 60);
    S.noiseTo(out, t + 0.02, 0.05, 'bandpass', 2800, 5, 0.3 * v);
  },
  hatchClang(S, out, t, v) {
    for (const [f, d, l] of [[310, 0.9, 0.35], [523, 0.7, 0.22], [847, 0.5, 0.15], [1290, 0.3, 0.1]]) S.ring(out, t, f, d, l * v, 'triangle');
    S.noiseTo(out, t, 0.06, 'highpass', 2000, 0.7, 0.5 * v);
  },
  gateMotor(S, out, t, v, dur = 2.4) {
    const o = S.ctx.createOscillator(), g = S.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(95, t);
    o.frequency.linearRampToValueAtTime(120, t + dur * 0.2);
    o.frequency.linearRampToValueAtTime(110, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08 * v, t + 0.15);
    g.gain.setValueAtTime(0.08 * v, t + dur - 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lp = S.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    o.connect(lp).connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
    S.noiseTo(out, t + dur - 0.1, 0.12, 'lowpass', 500, 0.7, 0.4 * v);
  },
  engineStart(S, out, t, v) {
    // the starter's whine and the cranking pulses, then it catches and idles down
    S.ring(out, t, 300, 0.7, 0.12 * v, 'sawtooth', 420);
    for (let k = 0; k < 6; k++) S.noiseTo(out, t + k * 0.11, 0.07, 'lowpass', 260, 1.2, 0.35 * v);
    SYN.engineIdle(S, out, t + 0.7, v, 1.4, true);
  },
  engineIdle(S, out, t, v, dur = 1, revUp = false) {
    const o = S.ctx.createOscillator(), g = S.ctx.createGain(), lp = S.ctx.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(revUp ? 70 : 32, t);
    if (revUp) o.frequency.exponentialRampToValueAtTime(32, t + 0.8);
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * v, t + 0.08);
    g.gain.setValueAtTime(0.22 * v, t + Math.max(0.1, dur - 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  },
  seatCreak(S, out, t, v) {
    S.noiseTo(out, t, 0.3, 'bandpass', 380, 3, 0.25 * v);
    S.ring(out, t + 0.05, 240, 0.2, 0.06 * v, 'sawtooth', 200);
  },
  hullSlap(S, out, t, v) {
    S.noiseTo(out, t, 0.25, 'lowpass', 420, 0.9, 0.6 * v);
    S.noiseTo(out, t + 0.05, 0.4, 'bandpass', 1400, 1.2, 0.2 * v);
  },
  footstep(S, out, t, v) {
    S.noiseTo(out, t, 0.08, 'lowpass', 700, 0.8, 0.7 * v);
    S.noiseTo(out, t + 0.03, 0.15, 'bandpass', 2400, 1, 0.2 * v); // the grit
  },
  footstepMetal(S, out, t, v) {
    S.noiseTo(out, t, 0.06, 'lowpass', 900, 0.8, 0.6 * v);
    for (const [f, d, l] of [[420, 0.35, 0.18], [910, 0.25, 0.1], [1530, 0.15, 0.06]]) S.ring(out, t, f, d, l * v, 'triangle');
  },
  ladderRung(S, out, t, v) {
    S.noiseTo(out, t, 0.04, 'highpass', 1500, 0.7, 0.4 * v);
    S.ring(out, t, 760, 0.3, 0.15 * v, 'triangle');
    S.ring(out, t, 1630, 0.18, 0.07 * v, 'triangle');
  },
  woodKnock(S, out, t, v) {
    S.ring(out, t, 210, 0.12, 0.5 * v, 'triangle', 180);
    S.noiseTo(out, t, 0.05, 'bandpass', 900, 3, 0.3 * v);
  },
  splash(S, out, t, v) {
    S.noiseTo(out, t, 0.6, 'lowpass', 1800, 0.6, 0.7 * v);
    for (let k = 0; k < 4; k++) S.ring(out, t + 0.05 + k * 0.07, 600 + k * 230, 0.08, 0.05 * v, 'sine', 1400 + k * 300); // bubbles
  },
  whoosh(S, out, t, v) {
    S.noiseTo(out, t, 0.55, 'lowpass', 300, 0.6, 0.7 * v);
    S.noiseTo(out, t + 0.05, 0.35, 'bandpass', 800, 0.8, 0.2 * v);
  },
  thump(S, out, t, v) {
    S.ring(out, t, 70, 0.22, 0.9 * v, 'sine', 40);
  },
  glass(S, out, t, v) {
    S.noiseTo(out, t, 0.2, 'highpass', 3000, 0.7, 0.6 * v);
    for (let k = 0; k < 8; k++) S.ring(out, t + 0.03 + k * 0.06, 2500 + ((k * 977) % 3000), 0.12, 0.05 * v, 'sine');
  },
  gunshot(S, out, t, v) {
    S.noiseTo(out, t, 0.04, 'highpass', 800, 0.7, 1.2 * v);
    S.noiseTo(out, t, 0.5, 'lowpass', 400, 0.7, 0.9 * v);
  },
  // the music beds: chords under a slow swell (or a march's drum), as long as asked (dur)
  musicTension(S, out, t, v, dur = 8) {
    bed(S, out, t, v, dur, [55, 82.4, 116.5, 77.8], 'sawtooth', 500);
  },
  musicCalm(S, out, t, v, dur = 8) {
    bed(S, out, t, v, dur, [130.8, 196, 261.6, 329.6], 'sine', 2000);
  },
  musicMarch(S, out, t, v, dur = 8) {
    bed(S, out, t, v * 0.7, dur, [98, 146.8, 196, 246.9], 'square', 900);
    for (let b = 0; b < Math.min(120, dur / 0.5); b++) S.noiseTo(out, t + b * 0.5, b % 2 ? 0.08 : 0.15, b % 2 ? 'bandpass' : 'lowpass', b % 2 ? 1800 : 160, 1, (b % 2 ? 0.25 : 0.6) * v);
  },
};
function bed(S, out, t, v, dur, notes, type, cut) {
  const lp = S.ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = cut;
  const g = S.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.06 * v, t + Math.min(1.5, dur * 0.25));
  g.gain.setValueAtTime(0.06 * v, t + Math.max(0.2, dur - 1));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lp.connect(g).connect(out);
  for (const f of notes) {
    const o = S.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = (Math.random() - 0.5) * 12;
    o.connect(lp);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}

/** The imported files, decoded once per data URL. */
const DECODED = new Map();
function decode(ctx, url) {
  let p = DECODED.get(url);
  if (!p) {
    const b64 = url.slice(url.indexOf(',') + 1);
    const bin = globalThis.atob(b64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    p = ctx.decodeAudioData(buf.buffer).catch(() => null);
    DECODED.set(url, p);
  }
  return p;
}

/**
 * The sink (audio/cues.js setCueSink) for a SoundScape: each cue played on its effects (or music)
 * bus. o.listener(): where the listener is (the camera), for the cues' distance; o.gain: overall.
 */
export function cueSinkFor(S, o = {}) {
  return ({ cue, clip, dur, at }) => {
    if (!S?.running || !S.ctx) return false;
    const ctx = S.ctx;
    const lp = at ? o.listener?.() : null;
    const d = lp && at ? Math.hypot(at[0] - lp[0], at[1] - lp[1], at[2] - lp[2]) : 0;
    if (d > 80) return false;
    const v = clamp(cue.volume ?? 1, 0, 2) * (o.gain ?? 1) * clamp(6 / Math.max(6, d), 0, 1);
    if (v < 0.01) return false;
    // its own bus: the music on one (made the first time), the rest on the effects'
    let out = S.fx ?? S.master;
    if (cue.music) {
      if (!S.musicBus) {
        S.musicBus = ctx.createGain();
        S.musicBus.gain.value = 0.8;
        S.musicBus.connect(S.master);
      }
      out = S.musicBus;
    }
    const t = ctx.currentTime + 0.005;
    if (cue.file) {
      const url = clip?.audio?.[cue.file];
      if (!url) return false;
      decode(ctx, url).then((buf) => {
        if (!buf) return;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = !!cue.loop;
        const g = ctx.createGain();
        g.gain.value = v;
        src.connect(g).connect(out);
        src.start();
        const len = dur ?? (cue.loop ? null : buf.duration);
        if (len) src.stop(ctx.currentTime + len);
      });
      return true;
    }
    const f = SYN[cue.sound];
    if (!f) return false;
    const own = CUE_SOUNDS[cue.sound]?.dur ?? 0.5;
    if (CUE_SOUNDS[cue.sound]?.music || cue.sound === 'gateMotor' || cue.sound === 'engineIdle') {
      f(S, out, t, v, Math.min(120, dur ?? own));
      return true;
    }
    // a loop: again every its own length, for as long as it may (to the clip's end, or its dur)
    const n = cue.loop ? Math.max(1, Math.min(40, Math.floor((dur ?? own) / own))) : 1;
    for (let k = 0; k < n; k++) f(S, out, t + k * own, v);
    return true;
  };
}
/** (tests) the synthesised sounds by name. */
export const CUE_SYNTHS = SYN;
