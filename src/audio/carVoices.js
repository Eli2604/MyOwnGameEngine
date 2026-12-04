/**
 * The cars heard (Web Audio; the parameters: audio/carSound.js carSoundParams / carSfxSound, from
 * each car's physical state). Its kind in the vehicles' one pool (audio/vehicleVoices.js: the
 * nearest, at most MAX_CAR_VOICES cars and MAX_VEHICLE_VOICES vehicles; the panner, the air, the
 * Doppler, the one-shots); each voice:
 *
 *   engine: a pulse train at the firing frequency through a low-pass (opening with the load), the
 *           crank's order under it (the exhaust's rumble, a sine), the intake's hiss (band-passed
 *           noise), a diesel's rattle, the starter's whine while it cranks
 *   tyres:  their roll (band-passed noise at the speed's pitch), the squeal (a sine with a little
 *           wobble, and a narrow band of noise), the scrub off the road
 *   wind:   low-passed noise rising with the speed;  brakes: a thin squeal;  horn: two tones
 *   motor:  an EV's / a hybrid's: its whine (a triangle at its 6th electrical order, a sine at the
 *           electrical frequency under it), the inverter's switching tone (a thin sine), the
 *           pedestrian warning (AVAS: two soft tones through a low-pass) below 30 km/h
 *   to you: a panner for the direction (its level set here), the air's low-pass, the distance's
 *           gain; every frequency times the Doppler factor, the noises' playback rate too.
 * One-shots (c.sfx: shifts, the key, stalls, crashes, a man struck, a landing) through the
 * SoundScape's place() / noiseTo().
 */
import { carSoundParams, carSfxSound } from './carSound.js';
import { engineVoice, setEngine, ENGINES } from './vehicleVoices.js';

export const MAX_CAR_VOICES = 4;

/** The cars' kind in the vehicles' pool (audio/vehicleVoices.js). */
export const CAR_VOICE = {
  max: MAX_CAR_VOICES,
  tau: 0.06,
  alive: (c) => c?.spec && (c.running || c.crank > 0 || Math.hypot(c.vx, c.vz) > 0.2 || c.horn || c.sfx?.length),
  params: (c, listener) => carSoundParams(c, listener),
  sfx: (c, e) => carSfxSound(e),
  make(B, V) {
    // the engine (audio/vehicleVoices.js: the car's petrol four), a diesel's rattle on its firing, the starter
    engineVoice(B, V, ENGINES.car);
    V.rattle = B.noise([['bandpass', 2600, 6]]);
    V.rattleAM = B.gain(0.5);
    V.rattleDepth = B.gain(0.5);
    V.fire.connect(V.rattleDepth).connect(V.rattleAM.gain);
    V.rattleG = B.gain(0);
    V.rattle.out.connect(V.rattleAM).connect(V.rattleG).connect(V.mix);
    V.starter = B.osc('sawtooth', 150);
    V.starterLp = B.filter('bandpass', 900);
    V.starterG = B.gain(0);
    V.starter.connect(V.starterLp).connect(V.starterG).connect(V.mix);
    // the tyres
    V.roll = B.noise([['bandpass', 800, 0.6]]);
    V.rollG = B.gain(0);
    V.roll.out.connect(V.rollG).connect(V.mix);
    V.squeal = B.osc('sine', 1100);
    V.wob = B.osc('sine', 7);
    V.wobDepth = B.gain(25);
    V.wob.connect(V.wobDepth).connect(V.squeal.frequency);
    V.squealN = B.noise([['bandpass', 1100, 14]]);
    V.squealG = B.gain(0);
    V.squeal.connect(V.squealG);
    V.squealN.out.connect(V.squealG);
    V.squealG.connect(V.mix);
    V.scrub = B.noise([['lowpass', 900, 0.6]]);
    V.scrubG = B.gain(0);
    V.scrub.out.connect(V.scrubG).connect(V.mix);
    // the wind, the brakes, the horn
    V.wind = B.noise([['bandpass', 500, 0.5]]);
    V.windG = B.gain(0);
    V.wind.out.connect(V.windG).connect(V.mix);
    V.brake = B.osc('sine', 2900);
    V.brakeG = B.gain(0);
    V.brake.connect(V.brakeG).connect(V.mix);
    V.hornA = B.osc('square', 420);
    V.hornB = B.osc('square', 500);
    V.hornLp = B.filter('lowpass', 2400);
    V.hornG = B.gain(0);
    V.hornA.connect(V.hornLp);
    V.hornB.connect(V.hornLp);
    V.hornLp.connect(V.hornG).connect(V.mix);
    // an electric drive
    V.whine = B.osc('triangle', 400);
    V.whineE = B.osc('sine', 70);
    V.whineG = B.gain(0);
    V.whineEG = B.gain(0);
    V.whine.connect(V.whineG).connect(V.mix);
    V.whineE.connect(V.whineEG).connect(V.mix);
    V.inv = B.osc('sine', 2500);
    V.invG = B.gain(0);
    V.inv.connect(V.invG).connect(V.mix);
    V.avasA = B.osc('triangle', 360);
    V.avasB = B.osc('triangle', 540);
    V.avasLp = B.filter('lowpass', 1600);
    V.avasG = B.gain(0);
    V.avasA.connect(V.avasLp);
    V.avasB.connect(V.avasLp);
    V.avasLp.connect(V.avasG).connect(V.mix);
  },
  set(V, P, at) {
    const E = P.engine;
    setEngine(V, E, at, ENGINES.car);
    at(V.rattleG.gain, E.rattle * 0.4);
    at(V.rattleDepth.gain, 0.5);
    at(V.starter.frequency, E.starterHz, 0.05);
    at(V.starterG.gain, E.starter * 0.25, 0.03);
    at(V.rollG.gain, P.roll * 0.45);
    at(V.roll.f[0].frequency, P.rollHz);
    at(V.squeal.frequency, P.squealHz, 0.05);
    at(V.squealN.f[0].frequency, P.squealHz, 0.05);
    at(V.squealG.gain, P.squeal * 0.18, 0.04);
    at(V.scrubG.gain, P.scrub * 0.4);
    at(V.windG.gain, P.wind * 0.4);
    at(V.wind.f[0].frequency, P.windHz);
    at(V.brake.frequency, P.brakeHz);
    at(V.brakeG.gain, P.brake * 0.08);
    at(V.hornA.frequency, P.hornHz[0], 0.02);
    at(V.hornB.frequency, P.hornHz[1], 0.02);
    at(V.hornG.gain, P.horn * 0.12, 0.02);
    const Mo = P.motor;
    if (Mo) {
      at(V.whine.frequency, Math.max(20, Math.min(12000, Mo.whineHz)), 0.03);
      at(V.whineE.frequency, Math.max(20, Mo.elecHz), 0.03);
      at(V.whineG.gain, Mo.whine * 0.12, 0.06);
      at(V.whineEG.gain, Mo.whine * 0.05, 0.06);
      at(V.inv.frequency, Mo.inverterHz, 0.1);
      at(V.invG.gain, Mo.inverter * 0.05, 0.08);
      at(V.avasA.frequency, Mo.avasHz[0], 0.08);
      at(V.avasB.frequency, Mo.avasHz[1], 0.08);
      at(V.avasG.gain, Mo.avas * 0.25, 0.15);
    }
  },
};
