/**
 * The boats heard (Web Audio; the parameters: audio/boatSound.js boatSoundParams / boatSfxSound,
 * from each boat's physical state). Its kind in the vehicles' one pool (audio/vehicleVoices.js: the
 * nearest, at most MAX_BOAT_VOICES boats and MAX_VEHICLE_VOICES vehicles; the panner, the air, the
 * Doppler, the one-shots); each voice:
 *
 *   motor:  a pulse train at the firing frequency through a low-pass (brighter with load and out
 *           of the water), the gears' whine (a sine), the cavitation's hiss (band-passed noise)
 *   water:  the hull's hiss (band-passed noise at its speed's pitch), the prop's wash (low noise),
 *           water aboard sloshing (low noise, swaying at ~1 Hz), grinding on the bottom
 *   line:   the mooring line's creak (a narrow band of noise at its tension's pitch)
 *   sail:   flogging (noise gated by a square wave at the flutter rate), the rush of a full sail,
 *           the shrouds' hum (a sine at the Aeolian tone)
 *   to you: a panner for the direction (its level set here), the air's low-pass, the distance's
 *           gain; every frequency times the Doppler factor, the noise's playback rate too.
 * One-shots (f.sfx: slaps, oar catches and releases, gybes, the cord, a stall, rounds through the
 * hull) go through the SoundScape's place() / noiseTo() / impact().
 */
import { boatSoundParams, boatSfxSound } from './boatSound.js';
import { engineVoice, setEngine, ENGINES } from './vehicleVoices.js';

export const MAX_BOAT_VOICES = 3;

/** The boats' kind in the vehicles' pool (audio/vehicleVoices.js). */
export const BOAT_VOICE = {
  max: MAX_BOAT_VOICES,
  tau: 0.08,
  alive: (f) => !!f?.body?.pose,
  params: (f, listener) => boatSoundParams(f, listener),
  sfx: (f, e) => boatSfxSound({ ...e, material: f.body?.material }, f.body?.M),
  make(B, V) {
    // the motor (audio/vehicleVoices.js: the outboard), the gears' whine, the cavitation
    engineVoice(B, V, ENGINES.outboard);
    V.whine = B.osc('sine', 1000);
    V.whineG = B.gain(0);
    V.whine.connect(V.whineG).connect(V.mix);
    V.cav = B.noise([['bandpass', 3500, 0.9]]);
    V.cavG = B.gain(0);
    V.cav.out.connect(V.cavG).connect(V.mix);
    // the water
    V.hiss = B.noise([['bandpass', 1500, 0.7]]);
    V.hissG = B.gain(0);
    V.hiss.out.connect(V.hissG).connect(V.mix);
    V.wash = B.noise([['lowpass', 700, 0.6]]);
    V.washG = B.gain(0);
    V.wash.out.connect(V.washG).connect(V.mix);
    V.slosh = B.noise([['lowpass', 380, 0.8], ['peaking', 180, 1, 6]]);
    V.sloshAM = B.gain(0.5);
    V.sway = B.osc('sine', 0.9);
    V.swayDepth = B.gain(0.45);
    V.sway.connect(V.swayDepth).connect(V.sloshAM.gain);
    V.sloshG = B.gain(0);
    V.slosh.out.connect(V.sloshAM).connect(V.sloshG).connect(V.mix);
    V.scrape = B.noise([['bandpass', 1100, 0.6]]);
    V.scrapeG = B.gain(0);
    V.scrape.out.connect(V.scrapeG).connect(V.mix);
    // the line
    V.creak = B.noise([['bandpass', 520, 9]]);
    V.creakG = B.gain(0);
    V.creak.out.connect(V.creakG).connect(V.mix);
    // the sail
    V.flap = B.noise([['lowpass', 1400, 0.6]]);
    V.flapAM = B.gain(0.1);
    V.flog = B.osc('square', 3);
    V.flogDepth = B.gain(0.5);
    V.flog.connect(V.flogDepth).connect(V.flapAM.gain);
    V.flapG = B.gain(0);
    V.flap.out.connect(V.flapAM).connect(V.flapG).connect(V.mix);
    V.rush = B.noise([['lowpass', 450, 0.5]]);
    V.rushG = B.gain(0);
    V.rush.out.connect(V.rushG).connect(V.mix);
    V.hum = B.osc('sine', 300);
    V.humG = B.gain(0);
    V.hum.connect(V.humG).connect(V.mix);
  },
  set(V, P, at) {
    const M = P.motor;
    setEngine(V, M, at, ENGINES.outboard);
    at(V.whine.frequency, Math.max(20, M?.whineHz ?? 20));
    at(V.whineG.gain, M?.whine ?? 0);
    at(V.cavG.gain, (M?.cav ?? 0) * 0.4 + (M?.racing ? 0.15 : 0));
    at(V.hissG.gain, P.hiss * 0.5);
    at(V.hiss.f[0].frequency, P.hissHz);
    at(V.washG.gain, P.wash * 0.6);
    at(V.sloshG.gain, P.slosh * 0.5);
    at(V.scrapeG.gain, P.scrape * 0.6);
    at(V.creakG.gain, P.creak * 0.25);
    at(V.creak.f[0].frequency, P.creakHz);
    const S = P.sail;
    at(V.flapG.gain, (S?.flap ?? 0) * 0.5);
    at(V.flog.frequency, Math.max(0.5, S?.flapHz ?? 1));
    at(V.rushG.gain, (S?.rush ?? 0) * 0.5);
    at(V.hum.frequency, Math.min(4000, Math.max(30, S?.humHz ?? 300)));
    at(V.humG.gain, (S?.hum ?? 0) * 0.08);
  },
};
