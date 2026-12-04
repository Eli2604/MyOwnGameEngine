/**
 * The helicopters heard (Web Audio; the parameters: audio/heliSound.js heliSoundParams, from each
 * one's physical state). Its kind in the vehicles' one pool (audio/vehicleVoices.js: the nearest,
 * at most MAX_HELI_VOICES helicopters and MAX_VEHICLE_VOICES vehicles; the panner, the air, the
 * Doppler); each voice:
 *
 *   rotor:   a pulse train at the blade passage frequency (a periodic wave of narrow pulses) through
 *            a low-pass (more harmonics with more load and slap): the thud; turbulence noise
 *            amplitude-modulated by the same pulses (the swish of each blade going by)
 *   slap:    band-passed noise gated hard by the pulses (the crack of each blade meeting a vortex)
 *   tail:    a sawtooth at the tail rotor's blade passage (its buzz) and its swish
 *   turbine: the whine (two sines at the compressor's frequency and an inharmonic partial), the
 *            exhaust's rush; noise grit for a damaged engine. Its gain and pitch follow with the
 *            spool's lag (~1.5 s): a dead engine winds down rather than stopping.
 *   imbalance: a sine at the rotor's rev rate on the voice's gain (a blade hit: the 1/rev beat)
 *   to you: a panner for the direction (its level is set here), the air's low-pass, the
 *            distance's gain; every frequency times the Doppler factor, the noise's playback rate too.
 */
import { heliSoundParams } from './heliSound.js';

export const MAX_HELI_VOICES = 3;

/** The helicopters' kind in the vehicles' pool (audio/vehicleVoices.js). */
export const HELI_VOICE = {
  max: MAX_HELI_VOICES,
  tau: 0.08,
  levelK: 0.5,
  airQ: 0.5,
  alive: (h) => !!h?.p,
  params: (h, listener) => heliSoundParams(h, listener),
  pos: (h) => [h.p[0], h.p[1] + 3, h.p[2]],
  make(B, V) {
    // the rotor: narrow pulses (an impulse train, a pulse ~1/6 of the period wide) at the blade passage
    V.pulse = B.osc('pulse', 17, { n: 32, decay: 10, even: 1 });
    V.thumpLp = B.filter('lowpass', 120, 0.7);
    V.rotorG = B.gain(0);
    V.pulse.connect(V.thumpLp).connect(V.rotorG).connect(V.mix);
    V.swish = B.noise([['bandpass', 300, 0.6]]);
    V.swishAM = B.gain(0.5);
    V.swishDepth = B.gain(0.45);
    V.pulse.connect(V.swishDepth).connect(V.swishAM.gain);
    V.swishG = B.gain(0);
    V.swish.out.connect(V.swishAM).connect(V.swishG).connect(V.mix);
    V.slap = B.noise([['bandpass', 900, 1.1]]);
    V.slapAM = B.gain(0.05);
    V.slapDepth = B.gain(1);
    V.pulse.connect(V.slapDepth).connect(V.slapAM.gain);
    V.slapG = B.gain(0);
    V.slap.out.connect(V.slapAM).connect(V.slapG).connect(V.mix);
    // the tail rotor
    V.tail = B.osc('sawtooth', 80);
    V.tailLp = B.filter('lowpass', 500);
    V.tailG = B.gain(0);
    V.tail.connect(V.tailLp).connect(V.tailG).connect(V.mix);
    // the turbine: its whine and an inharmonic partial, the exhaust's rush, grit for a damaged one
    V.whine = B.osc('sine', 4000);
    V.whine2 = B.osc('sine', 4000 * 1.47);
    V.whineG = B.gain(0);
    V.whine2G = B.gain(0);
    V.whine.connect(V.whineG).connect(V.mix);
    V.whine2.connect(V.whine2G).connect(V.mix);
    V.exhaust = B.noise([['lowpass', 700, 0.5], ['peaking', 220, 1, 6]]);
    V.exhaustG = B.gain(0);
    V.exhaust.out.connect(V.exhaustG).connect(V.mix);
    V.grit = B.noise([['bandpass', 2500, 2]]);
    V.gritG = B.gain(0);
    V.grit.out.connect(V.gritG).connect(V.mix);
    // a blade hit: the 1/rev beat on the voice's gain
    V.imb = B.osc('sine', 4.3);
    V.imbDepth = B.gain(0);
    V.imb.connect(V.imbDepth).connect(V.mix.gain);
  },
  set(V, P, at) {
    at(V.pulse.frequency, Math.max(0.5, P.bpf));
    at(V.thumpLp.frequency, Math.min(8000, P.thumpCutoff));
    at(V.rotorG.gain, P.rotorGain * 0.9);
    at(V.swishG.gain, P.rotorGain * 0.35);
    at(V.slapG.gain, P.slapGain);
    at(V.slap.f[0].frequency, P.slapFreq);
    at(V.imbDepth.gain, P.imbalance * 0.45);
    at(V.imb.frequency, Math.max(0.2, P.revHz));
    at(V.tail.frequency, Math.max(1, P.tailBpf));
    at(V.tailLp.frequency, Math.max(150, P.tailBpf * 6));
    at(V.tailG.gain, P.tailGain * 0.5);
    // the turbine's gain and pitch follow with the spool's lag (~1.5 s): a dead engine winds down
    const spool = 1.5;
    const whineHz = P.engineOn ? P.turbineHz : 250 * P.doppler;
    at(V.whine.frequency, whineHz, spool);
    at(V.whine2.frequency, whineHz * 1.47, spool);
    at(V.whineG.gain, P.turbineGain * 0.12, P.engineOn ? 0.6 : spool);
    at(V.whine2G.gain, P.turbineGain * 0.04, P.engineOn ? 0.6 : spool);
    at(V.exhaustG.gain, P.exhaustGain * 0.6, P.engineOn ? 0.6 : spool);
    at(V.gritG.gain, P.grit * P.exhaustGain * 0.5, 0.3);
  },
};
