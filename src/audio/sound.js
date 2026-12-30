/**
 * Procedural soundscape for the firefighter walk-through (Web Audio, no
 * sample files). Everything is synthesised from filtered noise and simple
 * oscillators:
 *  - breathing apparatus: demand-valve click + inhale hiss, exhale puff;
 *    breathing rate follows exertion and heat stress
 *  - fire: low roar plus random crackles, positioned at the fire
 *  - gas jet: high hiss at a burst pipe
 *  - hose / extinguisher spray
 *  - low-air warning whistle, heartbeat under heat stress, explosion booms
 *
 * Physically driven (audio/physics.js): the parameters come from the state of the source.
 *  - fire: per burning region of the simulation (sim/fireAudio.js: state.fireSources), the roar
 *    from its heat release and flame size (bigger: louder and lower), puffing at 1.5/√D Hz, swelling
 *    with the wind; the crackle per material from its moisture, resin and grain; the hiss of water
 *    flashing to steam; metal ticking as it heats and cools; a whoomp when a region flares up.
 *    Distant regions are merged into few voices (aggregate), with less detail the further (lodFor).
 *  - impacts (sim/impact.js events): modal synthesis of the two bodies (strike()), loud by the
 *    energy, bright by the contact time, ringing by the materials; bubbles for a splash, shards
 *    for glass, a ground boom for a big one.
 *  - wind, rain, explosions, gunshots (cartridge energy), wings (area, beat), decompression (the
 *    pressure across the breach), the gas jet (its mass flow).
 *  - propagation for every positioned sound: inverse-square, air absorption of the highs, the
 *    speed-of-sound delay, muffled through walls (state.lineOfSight) and under water.
 *  - helicopters (audio/heliSound.js, audio/heliVoices.js: state.helis): the main rotor's thud at
 *    its blade passage frequency, the blade slap, the tail rotor, the turbine, from each one's
 *    rotor speed, load, descent and damage, with the Doppler shift; its hits, blades flying off, crash.
 *  - boats (audio/boatSound.js, audio/boatVoices.js: state.boats): the outboard at its firing
 *    frequency, cavitating, racing; the hull's hiss, the bow slapping onto the waves, the oars'
 *    and paddles' catches and splashes, the mooring line creaking, water sloshing aboard, the sail
 *    flogging and the rigging humming, rounds through the hull; with the Doppler shift.
 *  - cars (audio/carSound.js, audio/carVoices.js: state.cars): the engine at its firing frequency
 *    from its revs and cylinders, its load, the gear shifts, the exhaust and intake, the starter;
 *    the tyres rolling and squealing with their slip, the wind, the brakes, the horn, crashes;
 *    with the Doppler shift.
 *  - a smithy (audio/smithSound.js: hammer impacts, state.smithies): the hammer's blows by modal
 *    synthesis of the anvil, the blade at its temperature (hot steel thuds, cold rings) and the
 *    hammer, from the blow's force and the Hertz contact; scale spattering; the quench's sizzle
 *    from the steam the water voxels give off; the bellows' whoosh from the air through the tuyere.
 *  - CPU: a voice budget (MAX_VOICES one-shots at a time; quieter ones are dropped).
 *  - the space (audio/roomReverb.js, audio/acoustics.js): the voxels around the listener probed
 *    by rays (volume, openness, the absorption of what is hit, clutter) → a reverb (a procedural
 *    impulse response, crossfaded as the space changes) and discrete echoes off big distant walls,
 *    on everything through the master bus; one-shots send more the further away they are, and are
 *    muffled by the walls between (mass law). setAcoustics() / acousticsInfo(): the Sound menu.
 */
import { HELI_VOICE } from './heliVoices.js';
import { VehicleVoices } from './vehicleVoices.js';
import { sceneSound } from './sceneSound.js';
import { swingWhoosh } from './blades.js';
import { BOAT_VOICE } from './boatVoices.js';
import { CAR_VOICE } from './carVoices.js';
import { hammerBlow, quenchSizzle, bellowsWhoosh } from './smithSound.js';
import { heliCrashSound, heliHitSound } from './heliSound.js';
import { RoomAcoustics } from './roomReverb.js';
import { footstepVoice, creakVoice } from './footsteps.js';
import { tapVoice, setVoiceTap, endVoiceTap } from './voiceTap.js';
import { FOREST_SOUNDS, forestSound } from './forestSounds.js';
import { INSECT_SOUNDS, insectSound } from './insectSounds.js';
import { waveImpactSound, cetaceanSplashSound, blowSound } from './physics.js';
import { ricochetWhine, bulletStrike, hailKnock, hailSurface } from './physics.js';
import { MATERIALS } from '../sim/materials.js';
import { hailstone } from '../sim/ballistics.js';
import { tone, chantyAt, chantyNote, pawl, krakenRoar, timberCrack, broadside } from './seaVoices.js';
import { bulletPass, impactSound, propagate, fireRoar, crackle, steamHiss, metalTick, aggregate, lodFor, windNoise, rainSound, wingBeat, gunshot, decompression, gainOf, dbOf, P_ATM } from './physics.js';
import { cursor } from '../sim/events.js';
import { VocalCache, vocalLod, vocalFor, resolveVoice, playerVoice, recipeDur, vocalRecipe, VOCAL_LEVEL } from './voice.js';

const MAX_VOICES = 28;
const FIRE_VOICES = 3;

export class SoundScape {
  constructor() {
    this.ctx = null;
    this.running = false;
    this.acoustics = { enabled: true, amount: 1, occlusion: true };
    // the boards' creak by the tier (render/quality.js creakDetail, creakVoices: setQuality)
    this.creakDetail = 2;
    this.creakVoices = 4;
    this.creakEnds = [];
    // a voice of his own (audio/voice.js): the vocal sounds rendered once and kept; how finely by the tier
    // (render/quality.js voiceDetail, voiceNear) and how many at once (vocalVoices)
    this.vocals = new VocalCache(48);
    this.voiceDetail = 3;
    this.voiceNear = 25;
    this.vocalVoices = 6;
    this.vocalEnds = [];
  }

  /** The quality tier (render/view.js setQuality): how finely the boards' creak is drawn and how many at once. */
  setQuality(P) {
    if (!P) return;
    this.creakDetail = P.creakDetail ?? this.creakDetail;
    this.creakVoices = P.creakVoices ?? this.creakVoices;
    this.voiceDetail = P.voiceDetail ?? this.voiceDetail;
    this.voiceNear = P.voiceNear ?? this.voiceNear;
    this.vocalVoices = P.vocalVoices ?? this.vocalVoices;
  }

  /** The room acoustics' settings ({ enabled, amount 0..2, occlusion }): the Sound menu. */
  /**
   * The ringing in the ears after a close bang (PLAN3 DF): a thin tone near 4 kHz, a little unsteady,
   * past the muffle (it is in the ears, not the world); made the first time, silent at 0.
   */
  ringing(t, k) {
    if (!this.ctx) return;
    if (!this.tinnitus) {
      if (!(k > 0.01)) return;
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 4100;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.7;
      const lg = this.ctx.createGain();
      lg.gain.value = 35;
      lfo.connect(lg).connect(o.frequency);
      const g = this.ctx.createGain();
      g.gain.value = 0;
      o.connect(g).connect(this.out ?? this.ctx.destination);
      o.start();
      lfo.start();
      this.tinnitus = { o, lfo, g };
    }
    this.tinnitus.g.gain.setTargetAtTime(0.05 * Math.max(0, Math.min(1, k)), t, 0.15);
  }

  /** Hyper-focus (sim/focus.js): the world's sound dulled and deepened (0..1). */
  setDull(k) {
    if (!this.ctx || !this.muffle) return;
    this.muffle.frequency.setTargetAtTime(k > 0 ? 900 : 20000, this.ctx.currentTime, 0.12);
  }

  /** The player's volumes (ui/settings.js sound): { master 0..1, effects, ambience }. */
  setVolumes(v) {
    this.vol = { ...v };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.out?.gain.setTargetAtTime((v.master ?? 0.8) / 0.8, t, 0.05);
    this.amb?.gain.setTargetAtTime(v.ambience ?? 1, t, 0.05);
    this.fx?.gain.setTargetAtTime(v.effects ?? 1, t, 0.05);
  }

  setAcoustics(s) {
    Object.assign(this.acoustics, s);
    this.room?.set(this.acoustics);
  }

  /** A line on the space measured around the listener (volume, RT60, openness, echoes). */
  acousticsInfo() {
    return this.room ? this.room.info() : this.running ? 'no reverb (no Web Audio convolver)' : 'sound off';
  }

  start() {
    if (this.running) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    // (the scene's sound: every source it starts kept, all of it ended when the scene is left: audio/sceneSound.js)
    sceneSound.context(ctx, 'soundscape', { close: true });
    sceneSound.own('soundscape', { dispose: () => this.stop() });
    this.running = true;
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    // under water everything comes through muffled (the master's low-pass)
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    // the player's volume (ui/settings.js): after everything (the master itself dips when deafened)
    this.out = ctx.createGain();
    this.out.gain.value = this.vol?.master != null ? this.vol.master / 0.8 : 1;
    this.master.connect(this.muffle).connect(this.out).connect(ctx.destination);
    // the loops (wind, rain, fire, leaves) through the ambience's gain
    this.amb = ctx.createGain();
    this.amb.gain.value = this.vol?.ambience ?? 1;
    this.amb.connect(this.master);
    // the space's reverb and echoes: a send from the master bus, back in before the muffle
    try {
      this.room = new RoomAcoustics(ctx, this.muffle, this.acoustics);
      this.master.connect(this.room.input);
    } catch {
      this.room = null;
    }
    // loud one-shots (impacts, booms) through a limiter
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -10;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 8;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.25;
    this.fx = ctx.createGain();
    this.fx.gain.value = this.vol?.effects ?? 1;
    this.limiter.connect(this.fx).connect(this.master);
    this.voiceEnds = [];
    // 2 s of white noise shared by all noise voices
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // continuous voices
    // the fire: a few roar voices (the loudest regions, the rest merged), each turbulence noise
    // through a low-pass at its cutoff and a peak at its spectrum's peak, its level puffing at the
    // flame's flicker frequency (an LFO on a gain)
    this.fireVoices = [];
    for (let k = 0; k < FIRE_VOICES; k++) {
      const v = this.loop([{ type: 'lowpass', frequency: 600, Q: 0.6 }, { type: 'peaking', frequency: 200, Q: 0.8, gain: 9 }], true);
      v.lp = v.filters[0];
      v.pk = v.filters[1];
      v.panner.rolloffFactor = 0; // (the level is set here: propagate())
      v.panner.distanceModel = 'linear';
      v.puff = ctx.createGain();
      v.puff.gain.value = 1;
      v.gain.disconnect();
      v.gain.connect(v.puff).connect(v.panner);
      v.lfo = ctx.createOscillator();
      v.lfo.frequency.value = 2;
      v.lfoDepth = ctx.createGain();
      v.lfoDepth.gain.value = 0;
      v.lfo.connect(v.lfoDepth).connect(v.puff.gain);
      v.lfo.start();
      v.hiss = this.loop([{ type: 'bandpass', frequency: 4000, Q: 0.8 }], false, v.panner); // steam, fine fuel
      v.hissF = v.hiss.filters[0];
      v.popAcc = 0;
      v.tickAcc = 0;
      this.fireVoices.push(v);
    }
    this.fire = this.fireVoices[0];
    this.wind = this.loop([{ type: 'lowpass', frequency: 400, Q: 0.5 }, { type: 'bandpass', frequency: 300, Q: 6 }], false);
    this.windTone = this.wind.filters[1];
    // the leaves rustling in the wind, the litter skittering (sim/foliage.js rustleOf)
    this.rustle = this.loop([{ type: 'highpass', frequency: 1600, Q: 0.5 }, { type: 'bandpass', frequency: 4200, Q: 0.7 }], false);
    this.rainV = this.loop([{ type: 'highpass', frequency: 1200, Q: 0.5 }, { type: 'peaking', frequency: 3000, Q: 1, gain: 6 }], false);
    this.jet =this.loop([{ type: 'highpass', frequency: 2200, Q: 0.7 }, { type: 'peaking', frequency: 6000, Q: 1, gain: 8 }], true);
    this.hose = this.loop([{ type: 'bandpass', frequency: 2800, Q: 0.5 }], false);
    this.leak = this.loop([{ type: 'highpass', frequency: 4000, Q: 0.7 }], false); // broken mask hissing
    this.burning = this.loop([{ type: 'bandpass', frequency: 600, Q: 0.5 }], false); // your gear on fire
    this.sprinkler = this.loop([{ type: 'bandpass', frequency: 4500, Q: 0.4 }], true);
    this.rush = this.loop([{ type: 'lowpass', frequency: 500, Q: 0.5 }, { type: 'peaking', frequency: 150, Q: 1, gain: 10 }], true);
    // a fountain: its jets splashing into a pond, a bright patter over a low burble (sim/castleCourt.js)
    // a feast's hall: the murmur of many voices, the clink of cups (sim/feast.js)
    this.chatter = this.loop([{ type: 'bandpass', frequency: 650, Q: 0.6 }, { type: 'peaking', frequency: 1800, Q: 1.2, gain: 5 }], true);
    this.fountain = this.loop([{ type: 'bandpass', frequency: 1900, Q: 0.35 }, { type: 'peaking', frequency: 420, Q: 0.8, gain: 7 }], true);
    this.whistle = ctx.createOscillator();
    this.whistle.frequency.value = 3150;
    this.whistleGain = ctx.createGain();
    this.whistleGain.gain.value = 0;
    this.whistle.connect(this.whistleGain).connect(this.master);
    this.whistle.start();
    // an alarm sounding (sim/alarms.js): a siren wailing up and down, or an electric bell's ring
    this.siren = ctx.createOscillator();
    this.siren.type = 'sawtooth';
    this.siren.frequency.value = 700;
    this.sirenTone = ctx.createBiquadFilter();
    this.sirenTone.type = 'lowpass';
    this.sirenTone.frequency.value = 2600;
    this.sirenGain = ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.siren.connect(this.sirenTone).connect(this.sirenGain).connect(this.master);
    this.siren.start();
    this.bell = ctx.createOscillator();
    this.bell.type = 'square';
    this.bell.frequency.value = 1750;
    this.bellGain = ctx.createGain();
    this.bellGain.gain.value = 0;
    this.bell.connect(this.bellGain).connect(this.master);
    this.bell.start();

    this.nextBreath = ctx.currentTime + 0.5;
    this.nextCrackle = ctx.currentTime;
    this.nextBeat = ctx.currentTime;
    cursor(this, 'sound').reset(); // (the next list read from its start)
    // the cars, the boats, the helicopters: one pool, one budget (audio/vehicleVoices.js)
    this.vehicleVoices = new VehicleVoices(this).kind('heli', HELI_VOICE).kind('boat', BOAT_VOICE).kind('car', CAR_VOICE);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    this.vehicleVoices?.dispose();
    this.vehicleVoices = null;
    this.room = null;
    this.smithVoices = null;
    sceneSound.disown('soundscape', this.ctx);
    this.tinnitus = null;
    this.ctx.close();
    this.ctx = null;
  }

  /** A looping noise voice through filters, optionally positioned in 3D. */
  loop(filters, positional, sharedPanner) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.loopStart = Math.random();
    let node = src;
    const made = [];
    for (const f of filters) {
      const b = ctx.createBiquadFilter();
      b.type = f.type;
      b.frequency.value = f.frequency;
      b.Q.value = f.Q ?? 1;
      if (f.gain !== undefined) b.gain.value = f.gain;
      node.connect(b);
      node = b;
      made.push(b);
    }
    const gain = ctx.createGain();
    gain.gain.value = 0;
    node.connect(gain);
    let panner = sharedPanner ?? null;
    if (positional && !panner) {
      panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.5;
      panner.rolloffFactor = 1.2;
      panner.connect(this.amb ?? this.master);
    }
    gain.connect(panner ?? this.amb ?? this.master);
    src.start();
    return { src, gain, panner, filters: made };
  }

  /** One-shot filtered noise burst. */
  burst(t, dur, filter, freq, q, level, panner) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const k = this.pitch ?? 1;
    if (k !== 1) src.playbackRate.value = k;
    const b = ctx.createBiquadFilter();
    b.type = filter;
    b.frequency.value = freq * k;
    b.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(b).connect(g).connect(panner ?? this.master);
    src.start(t, Math.random() * 1.5, dur + 0.05);
    return g;
  }

  breathe(t, rate, effort) {
    const ctx = this.ctx;
    const cycle = 60 / rate;
    const inhale = cycle * 0.4;
    const exhale = cycle * 0.45;
    // demand valve opening click
    this.burst(t, 0.03, 'highpass', 3500, 0.7, 0.25);
    // inhale: hiss through the regulator
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1700 + effort * 600;
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    const lvl = 0.22 + effort * 0.18;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(lvl, t + inhale * 0.25);
    g.gain.setValueAtTime(lvl, t + inhale * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + inhale);
    src.connect(bp).connect(g).connect(this.master);
    src.start(t, Math.random(), inhale + 0.1);
    // exhale: puff through the exhalation valve, a little flutter
    const t2 = t + inhale + cycle * 0.05;
    const src2 = ctx.createBufferSource();
    src2.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = 700;
    lp.Q.value = 0.6;
    const g2 = ctx.createGain();
    const l2 = 0.16 + effort * 0.14;
    g2.gain.setValueAtTime(0.0001, t2);
    g2.gain.exponentialRampToValueAtTime(l2, t2 + exhale * 0.15);
    for (let k = 1; k < 6; k++) g2.gain.setValueAtTime(l2 * (k % 2 ? 0.7 : 1), t2 + exhale * (0.15 + k * 0.1));
    g2.gain.exponentialRampToValueAtTime(0.0001, t2 + exhale);
    src2.connect(lp).connect(g2).connect(this.master);
    src2.start(t2, Math.random(), exhale + 0.1);
  }

  /**
   * Per frame. state: { listener: {pos, forward, up}, fire: {pos, hrr, dist},
   * jet: {pos, power} | null, spraying, effort 0..1, heat 0..1, airFraction 0..1, events, world }
   */
  update(state) {
    if (!this.running) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const L = ctx.listener;
    const { pos, forward, up } = state.listener;
    if (L.positionX) {
      L.positionX.setTargetAtTime(pos[0], t, 0.05);
      L.positionY.setTargetAtTime(pos[1], t, 0.05);
      L.positionZ.setTargetAtTime(pos[2], t, 0.05);
      L.forwardX.setTargetAtTime(forward[0], t, 0.05);
      L.forwardY.setTargetAtTime(forward[1], t, 0.05);
      L.forwardZ.setTargetAtTime(forward[2], t, 0.05);
      L.upX.setTargetAtTime(up[0], t, 0.05);
      L.upY.setTargetAtTime(up[1], t, 0.05);
      L.upZ.setTargetAtTime(up[2], t, 0.05);
    } else {
      L.setPosition(...pos);
      L.setOrientation(...forward, ...up);
    }
    const setPos = (p, v) => {
      if (p.positionX) {
        p.positionX.setTargetAtTime(v[0], t, 0.1);
        p.positionY.setTargetAtTime(v[1], t, 0.1);
        p.positionZ.setTargetAtTime(v[2], t, 0.1);
      } else p.setPosition(...v);
    };

    const dtF = Math.min(0.1, Math.max(0, t - (this.lastT ?? t)));
    this.lastT = t;
    this.state = state;
    // (under water everything muffled; deafened by a bang, PLAN3 DF sim/senses.js: the world dulled, a high
    // ringing over it fading as the ears come back; state.deaf { k 0..1, ring 0..1 })
    const deafK = state.deaf?.k ?? 0;
    this.muffle.frequency.setTargetAtTime(state.underwater ? 450 : deafK > 0.01 ? 20000 * Math.pow(400 / 20000, Math.min(1, deafK)) : 20000, t, 0.1);
    this.ringing(t, state.deaf?.ring ?? 0);
    // the space around the listener: probe a little more, reverb and echoes (audio/roomReverb.js)
    this.room?.update(state.world, state.listener, !!state.underwater);
    // the fire: roar, crackle, hiss, ticks, per region (physics: audio/physics.js)
    this.updateFire(state, t, dtF, setPos);
    // wind and rain (the weather's own numbers)
    const wn = windNoise(state.wind?.speed ?? 0);
    this.wind.gain.gain.setTargetAtTime(state.indoors ? wn.gain * 0.15 : wn.gain, t, 0.5);
    this.wind.filters[0].frequency.setTargetAtTime(state.indoors ? Math.min(250, wn.cutoff) : wn.cutoff, t, 0.5);
    this.windTone.frequency.setTargetAtTime(wn.tone * (0.9 + 0.2 * Math.sin(t * 0.7)), t, 0.3);
    // the leaves: a breathy hiss swelling and fading with the gusts; drier (autumn) brighter; the litter's skitter
    const ru = state.rustle;
    if (ru && this.rustle) {
      const flutter = 0.65 + 0.35 * Math.sin(t * 2.3) * Math.sin(t * 0.9 + 1.3);
      this.rustle.gain.gain.setTargetAtTime((state.indoors ? 0.2 : 1) * (0.16 * ru.leaves * flutter + 0.07 * ru.skitter), t, 0.25);
      this.rustle.filters[1].frequency.setTargetAtTime(3600 + 1800 * (ru.autumn ?? 0), t, 0.5);
    }
    // the alarms sounding: the nearest siren (its wail: up over a second and a half, down), a bell's ring
    if (this.siren) {
      let sv = 0, bv = 0;
      for (const A of state.alarms ?? []) {
        const L = state.listener?.pos ?? [0, 0, 0];
        const d = Math.hypot(A.p[0] - L[0], A.p[1] - L[1], A.p[2] - L[2]);
        const v = Math.min(0.5, 6 / (6 + d * d * 0.05)) * (state.indoors ? 0.5 : 1);
        if (A.sound === 'bell') bv = Math.max(bv, v);
        else sv = Math.max(sv, v);
      }
      const ph = (t % 3) / 3;
      this.siren.frequency.setTargetAtTime(600 + 700 * (ph < 0.5 ? ph * 2 : 2 - ph * 2), t, 0.05);
      this.sirenGain.gain.setTargetAtTime(sv * 0.22, t, 0.1);
      this.bellGain.gain.setTargetAtTime(bv * 0.12 * (Math.floor(t * 22) % 2), t, 0.004);
    }
    const rn = rainSound(state.rain ?? 0, !!state.onWater);
    this.rainV.gain.gain.setTargetAtTime(state.indoors ? rn.gain * 0.25 : rn.gain, t, 0.5);
    this.rainV.filters[1].frequency.setTargetAtTime(rn.bubble, t, 0.5);
    // gas jet hiss: the gas leaving the burst pipe (its mass flow from the power: ~46 MJ/kg), sonic
    const j = state.jet;
    if (j) setPos(this.jet.panner, j.pos);
    const jd = j ? decompression({ dP: 3e5, area: j.power / 46e6 / (1.8 * 343) }) : null;
    this.jet.gain.gain.setTargetAtTime(jd ? Math.min(1, jd.gain) * 0.7 : 0, t, 0.2);
    if (jd) this.jet.filters[1].frequency.setTargetAtTime(Math.min(9000, jd.whistle), t, 0.2);
    // hose / extinguisher
    this.hose.gain.gain.setTargetAtTime(state.spraying ? 0.35 : 0, t, 0.08);
    this.leak.gain.gain.setTargetAtTime(state.maskLeak ? 0.25 : 0, t, 0.1);
    this.burning.gain.gain.setTargetAtTime(state.onFire ? 0.5 : 0, t, 0.1);
    if (state.sprinkler) setPos(this.sprinkler.panner, state.sprinkler);
    this.sprinkler.gain.gain.setTargetAtTime(state.sprinkler ? 0.4 : 0, t, 0.2);
    // the feast: its chatter swelling and falling, and the minstrels' lute and tabor
    const fe = state.feast;
    if (fe?.pos) setPos(this.chatter.panner, fe.pos);
    // (or a climbing gym's: its people's voices, louder the fuller it is; music from its speakers: sim/climbGym.js)
    const gy = !fe?.pos ? state.gym : null;
    if (gy?.pos) setPos(this.chatter.panner, gy.pos);
    // (or a street's, a market's: the people round you, audio/ambience.js crowd; from just in front of you)
    const am = state.ambience;
    const crowdK = !fe?.pos && !gy?.pos && am?.crowd > 2 ? Math.min(0.24, 0.02 + 0.012 * am.crowd) : 0;
    if (crowdK) setPos(this.chatter.panner, [pos[0] + (forward?.[0] ?? 0) * 4, pos[1], pos[2] + (forward?.[2] ?? 0) * 4]);
    this.chatter.gain.gain.setTargetAtTime(fe?.pos ? 0.22 * (0.75 + 0.25 * Math.sin(t * 0.6) * Math.sin(t * 1.7)) : gy?.pos ? Math.min(0.26, 0.05 + 0.009 * gy.n) * (0.8 + 0.2 * Math.sin(t * 0.5) * Math.sin(t * 1.3)) : crowdK * (0.8 + 0.2 * Math.sin(t * 0.5) * Math.sin(t * 1.3)), t, 0.4);
    // birds outdoors by day where something grows and nothing has fired for a while (audio/ambience.js
    // birds): a song now and then from somewhere round you, the forest's songbirds' (audio/forestSounds.js)
    if (am?.birds && t >= (this.nextBird ?? 0)) {
      this.nextBird = t + 3 + Math.random() * 7;
      const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 20;
      forestSound(this, { type: 'birdSong', call: 'song', pos: [pos[0] + Math.cos(a) * r, pos[1] + 3 + Math.random() * 4, pos[2] + Math.sin(a) * r], seed: Math.random(), coat: ['robin', 'greatTit', 'chaffinch'][Math.floor(Math.random() * 3)] });
    } else if (!am?.birds) this.nextBird = Math.max(this.nextBird ?? 0, t + 2);
    if (fe?.music) this.feastMusic(t, fe.music);
    if (gy?.music) this.gymMusic(t, gy.music);
    if (state.fountain?.pos) setPos(this.fountain.panner, state.fountain.pos);
    this.fountain.gain.gain.setTargetAtTime(state.fountain?.pos ? Math.min(0.5, 0.12 + state.fountain.rate * 0.12) * (0.92 + 0.08 * Math.sin(t * 3.1)) : 0, t, 0.3);
    if (state.inflow?.pos) setPos(this.rush.panner, state.inflow.pos);
    this.rush.gain.gain.setTargetAtTime(state.inflow?.pos ? Math.min(1.2, 0.3 + state.inflow.rate / 20) : 0, t, 0.3);
    if (state.onFire && Math.random() < 0.3) this.burst(t, 0.02, 'bandpass', 2000 + Math.random() * 3000, 2, 0.4);
    // footsteps of enemies nearby
    for (const en of state.enemies ?? []) {
      if (en.dead || !en.moving) continue;
      const d = Math.hypot(en.p[0] - pos[0], en.p[2] - pos[2]);
      if (d > 15 && !(en.lastStep && d < 60)) continue;
      // a soldier's footfall (ai/squad.js footfall: his pace, the ground, his kit's rattle)
      if (en.lastStep) {
        if (en.lastStep.t !== en.heardStep) {
          en.heardStep = en.lastStep.t;
          this.footstep(en.p, en.lastStep);
        }
        continue;
      }
      en.stepT = (en.stepT ?? 0) - 1 / 60;
      if (en.stepT <= 0) {
        en.stepT = en.state === 'flee' || en.state === 'retreat' ? 0.3 : 0.5;
        this.burst(t, 0.05, 'lowpass', 700, 0.8, 0.5 / Math.max(1, d / 2));
      }
    }
    // the dragon: its feet coming down (heavier the faster it goes, all four when it lands) and its wingbeats
    for (const d of state.dragons ?? []) {
      for (const f of d.footfalls ?? []) {
        if (f.t <= (d.heardStep ?? -1)) continue;
        d.heardStep = f.t;
        this.stomp(f.p, f.weight ?? 1, f.material);
      }
      if ((d.beats ?? 0) > (d.heardBeat ?? 0)) {
        d.heardBeat = d.beats;
        const k = d.k ?? 1;
        this.whoosh(d.chest ?? d.p, wingBeat({ area: 40 * k * k, span: 15 * k, flapHz: 1.2 / Math.sqrt(k), amplitude: 0.6 + 0.5 * (d.flapAmp ?? 1) }));
      }
    }
    // the phoenix: soft wingbeats, and the hiss of the fire it is made of when close
    for (const f of state.phoenixes ?? []) {
      if (!f.pos || f.state === 'free' || f.state === 'ashes') continue;
      const beats = Math.floor((f.flap ?? 0) / (Math.PI * 2));
      if (beats > (f.heardBeat ?? 0)) {
        f.heardBeat = beats;
        if (f.wing > 0.3) this.whoosh(f.pos, wingBeat({ area: 1.2 * f.wing, span: 2.4, flapHz: 2.5, amplitude: 1 }));
      }
    }
    // the helicopters (each one's rotor, tail rotor and turbine from its state: audio/heliSound.js)
    if (state.helis) this.updateHelis(state.helis);
    // the boats (motor, hull, oars, sail, from each one's state: audio/boatSound.js)
    if (state.boats) this.updateBoats(state.boats);
    // the cars (engine, tyres, wind, horn from each one's state: audio/carSound.js)
    if (state.cars) this.updateCars(state.cars);
    // the smithies: the quench's sizzle and the bellows' whoosh from their physics (audio/smithSound.js)
    if (state.smithies?.length) this.updateSmithies(state.smithies, t, setPos);
    // the frigates' crews (the chanty and the fiddle at the capstan) and the kraken's groans (audio/seaVoices.js)
    if (state.world?.frigates?.length || state.world?.krakens?.length) this.updateSea(state.world, t);
    // hail drumming on the roofs, the cars and the ground round you (sim/hail.js w.hailNow)
    if (state.world?.hailNow) this.updateHail(state.world, t);
    // breathing (not at the controls of a helicopter: no breathing set on)
    if (state.flying) this.nextBreath = t + 1;
    else if (t >= this.nextBreath - 0.05) {
      const effort = Math.min(1, state.effort + state.heat * 0.5 + (state.airFraction < 0.15 ? 0.3 : 0));
      const rate = 13 + effort * 15;
      if (state.maskOff) this.breatheFree(Math.max(t, this.nextBreath), rate, effort);
      else this.breathe(Math.max(t, this.nextBreath), rate, effort);
      this.nextBreath = Math.max(t, this.nextBreath) + 60 / rate;
    }
    // low air warning whistle (real sets whistle at ~55 bar of 300)
    const low = state.airFraction < 55 / 300 && !state.maskOff && !state.flying;
    this.whistleGain.gain.setTargetAtTime(low ? 0.06 * (0.6 + 0.4 * Math.sin(t * 18)) : 0, t, 0.02);
    // heartbeat under heat stress
    if (state.heat > 0.3 && !state.flying && t >= this.nextBeat) {
      const bpm = 90 + state.heat * 70;
      this.thump(t, 0.5 * state.heat);
      this.thump(t + 0.22, 0.35 * state.heat);
      this.nextBeat = t + 60 / bpm;
    }
    // explosions / pipe burst
    const ev = state.events ?? [];
    for (const e of cursor(this, 'sound').read(ev)) {
      // (from inside a time zone, sim/timeZones.js e.rate: pitched down in a slow one, up in a fast one)
      this.pitch = e.rate === undefined ? 1 : Math.max(0.25, Math.min(3, e.rate));
      if (e.type === 'explosion' && e.name === 'lightning') {
        // (its sound is the thunder: below)
      } else if (e.type === 'lightning') {
        // thunder: the crack of the strike, then the rumble rolling on for seconds; it comes as
        // far behind the flash as sound takes to get here (~3 s a kilometre), duller and longer
        // from further (the air takes the high notes)
        const lp = state.listener?.pos;
        const d = lp ? Math.hypot(e.pos[0] - lp[0], e.pos[1] - lp[1], e.pos[2] - lp[2]) : 0;
        const td = t + d / 343;
        const far = Math.min(1, d / 1500);
        const g = Math.max(0.35, 1 - far * 0.6);
        if (far < 0.3) this.burst(td, 0.18, 'highpass', 1800, 0.7, 1.1 * (1 - far * 3));
        this.thump(td + 0.05, 1.2 * g);
        this.burst(td + 0.2, 4.5 + 3 * far, 'lowpass', 110 - 50 * far, 0.7, 1.5 * g);
      } else if (e.type === 'explosion') {
        this.blast(e, state.listener?.pos);
      } else if (e.type === 'applause') {
        this.applause(e, state.listener?.pos);
      } else if (e.type === 'matLand') {
        // a body onto a crash mat: a deep soft thud, the foam's whump (sim/climbGym.js)
        const pan = this.at(e.pos, 4);
        const g = Math.min(1, 0.35 + 0.15 * (e.h ?? 1));
        this.burst(t, 0.28, 'lowpass', 140, 0.7, 1.1 * g, pan);
        this.burst(t + 0.01, 0.12, 'bandpass', 420, 0.8, 0.35 * g, pan);
      } else if (e.type === 'ropeClip') {
        // a quickdraw's gate snapping shut on the rope
        const pan = this.at(e.pos, 3);
        this.burst(t, 0.02, 'highpass', 4200, 1.5, 0.35, pan);
        this.burst(t + 0.03, 0.015, 'bandpass', 2600, 4, 0.25, pan);
      } else if (e.type === 'coffeeMachine') {
        // the grinder, the tamp, then the steam wand's hiss and the milk's rumble
        const pan = this.at(e.pos, 3);
        this.burst(t, 1.6, 'bandpass', 900, 1.2, 0.18, pan);
        this.burst(t + 2.2, 0.05, 'lowpass', 300, 1, 0.3, pan);
        if ((e.dur ?? 0) > 10) this.burst(t + 5, 5, 'highpass', 3000, 0.6, 0.12, pan), this.burst(t + 5.2, 4.6, 'lowpass', 260, 1.4, 0.12, pan);
      } else if (e.type === 'beerTap' || e.type === 'glassWash' || e.type === 'glassClink') {
        const pan = this.at(e.pos, 3);
        if (e.type === 'glassClink') this.burst(t, 0.05, 'bandpass', 3200, 8, 0.25, pan);
        else this.burst(t, e.type === 'beerTap' ? 5 : 3, 'bandpass', e.type === 'beerTap' ? 1400 : 2200, 0.7, 0.08, pan);
      } else if (e.type === 'fireBreath') {
        this.whoosh(e.pos, 2.5);
        this.burst(t, 1.0, 'lowpass', 300, 0.7, 0.6);
      } else if (e.type === 'drawbridge') {
        this.drawbridge(e, state.listener?.pos);
      } else if (e.type === 'pipeBurst' || e.type === 'waterBurst') {
        this.burst(t, 0.4, 'bandpass', 900, 0.8, 0.8);
      } else if (e.type === 'decompression') {
        // the roar of air rushing out (Lighthill, from the pressure across the breach and its
        // size), a whistle at the edge tone, then (in the vacuum) silence
        const dc = decompression({ dP: e.dP ?? P_ATM, area: e.area ?? 0.05 });
        this.burst(this.ctx.currentTime, 3, 'lowpass', Math.min(900, dc.cutoff / 6), 0.5, 1.2 * dc.gain);
        this.burst(this.ctx.currentTime, 1.5, 'bandpass', dc.whistle, 4, 0.5 * dc.gain);
      } else if (e.type === 'doorClose' && e.slam) {
        // a pressure door slamming shut on its own
        this.thump(t, 1.0);
        this.burst(t, 0.3, 'lowpass', 300, 0.7, 0.8);
      } else if (e.type === 'plugged' || e.type === 'doorHeld') {
        // something stuck in the hole (the whistle of the air past it); a door's valve hissing
        this.thump(t, e.type === 'plugged' ? 0.8 : 0.2);
        this.burst(t, e.type === 'plugged' ? 2 : 3, 'bandpass', 3200, 6, 0.25);
      } else if (e.type === 'blownOut') {
        this.thump(t, 0.9);
      } else if (e.type === 'creak') {
        this.creak(e); // a board under a foot (sim/boards.js)
      } else if (e.type === 'impact') {
        // sim/impact.js (and fragments landing: sim/vessels.js): the two bodies, struck
        if (!e.silent) this.impact(e);
      } else if (e.type === 'swing' && e.pos) {
        this.swish(e); // a blade through the air (ai/soldier.js swordFight, the knife: audio/blades.js)
        // (his grunt of effort with a heavy blow, now and then: audio/voice.js)
        if (e.voice && (e.move === 'overhead' || Math.random() < 0.35)) this.vocal('grunt', [e.pos[0], e.pos[1] + 0.3, e.pos[2]], e.voice, e.vs, { delay: Math.max(0, (e.delay ?? 0) - 0.05) });
      } else if (e.type === 'treeFall') {
        this.impact({ pos: e.pos, materials: ['oak', 'soil'], energy: 4e4, mass: 800, speed: 10, size: 6, radius: 0.4, delay: 2.2 });
      } else if (e.type === 'flashover' || e.type === 'vaporIgnition') {
        this.whoomp(e.pos, e.energy ?? 5e5);
      } else if (e.type === 'roar') {
        this.roar(e.pos);
      } else if (e.type === 'trumpet') {
        this.trumpet(e.pos); // an elephant (sim/herds.js, sim/mounts.js)
      } else if (e.type === 'gulp' || e.type === 'dragonSnap') {
        // the jaws snapping shut: teeth on teeth (bone, a ~0.1 m tooth row)
        this.impact({ pos: e.pos, materials: ['bone', 'bone'], energy: 300, mass: 40, speed: 4, size: 0.3, sizeA: 0.3, radius: 0.02 });
      } else if (e.type === 'iceBreak') {
        this.iceBreak(false, e.pos);
      } else if (e.type === 'dragonStamp') {
        // its weight coming down on a roof: the thud (an impact event: sim/impact.js), what breaks under it
        if (e.broke) {
          const out = this.at(e.pos, 6);
          this.noiseTo(out, t, 0.9, 'lowpass', 900, 0.7, Math.min(1.4, 0.5 + e.broke * 0.05));
          for (let n = 0; n < Math.min(14, e.broke); n++) this.noiseTo(out, t + 0.05 + Math.random() * 0.9, 0.05, 'bandpass', 1200 + Math.random() * 3000, 3, 0.3);
        }
      } else if (e.type === 'dragonDown' || e.type === 'dragonCrash') {
        // (the thud and the boom are its impact event: sim/impact.js, from its mass and speed)
      } else if (['phoenixCry', 'phoenixCalls', 'phoenixFreed', 'phoenixReborn', 'phoenixEscape', 'phoenixFree', 'phoenixHurt'].includes(e.type)) {
        this.cry(e.pos, e.type === 'phoenixHurt' ? 0.7 : 1);
      } else if (e.type === 'phoenixBurns') {
        // a rush of flame, and its cry going up in it
        const out = this.at(e.pos, 4);
        this.noiseTo(out, t, 2.2, 'lowpass', 900, 0.7, 0.8);
        this.noiseTo(out, t + 0.1, 1.4, 'bandpass', 2400, 0.8, 0.25);
        this.cry(e.pos, 1.2);
      } else if (e.type === 'shout' || e.type === 'lightSeen' || e.type === 'vocal') {
        this.vocal(vocalFor(e) ?? 'shout', e.pos, e.voice, e.vs); // "who's there?", in his own voice (audio/voice.js)
      } else if (e.type === 'shot') {
        // a round fired: its report from the muzzle (not your own: the walk-through plays that), and
        // what you hear of the round itself if it goes past you (the crack, a whizz, a ricochet's whine)
        if (e.by === 'ai') this.gunReport(e);
        this.bulletBy(e);
      } else if (e.type === 'canister') {
        // a gas or smoke canister going off: the pop of its fuse, then the hiss of its burn
        const pl = this.place(e.pos, 0.6, 3, { ref: 2 });
        if (pl) {
          this.noiseTo(pl.out, pl.t0, 0.08, 'bandpass', 900, 1, 0.6 * pl.gain);
          this.noiseTo(pl.out, pl.t0 + 0.05, 3, 'highpass', 4500, 0.7, 0.35 * pl.gain);
        }
      } else if (e.type === 'radioHit') {
        // a round through a radio: the crack of its case, the set's last burst of static
        const pl = this.place(e.pos, 0.5, 0.8, { ref: 2 });
        if (pl) {
          this.noiseTo(pl.out, pl.t0, 0.03, 'highpass', 3000, 0.7, 0.8 * pl.gain);
          this.noiseTo(pl.out, pl.t0 + 0.03, 0.6, 'bandpass', 2200, 0.6, 0.35 * pl.gain);
        }
      } else if (e.type === 'cough') {
        // a man in the gas, the dust: his own cough (audio/voice.js)
        this.vocal('cough', e.pos, e.voice, e.vs);
      } else if (e.type === 'capstanPawl' && e.pos) {
        // the capstan's pawls clicking over its rim as the men heave
        const pl = this.place(e.pos, 0.6, 0.3, { ref: 2 });
        if (pl) pawl(this.ctx, pl.out, pl.t0, 0.5 * pl.gain, e.n ?? 1);
      } else if (e.type === 'cannon' && e.pos) {
        // a great gun: its boom and the smoke's rumble
        const pl = this.place(e.pos, 1.4, 3, { ref: 10 });
        if (pl) broadside(this.ctx, pl.out, pl.t0, 1, pl.gain, pl.dist);
      } else if (e.type === 'kraken' && e.pos) {
        this.krakenEvent(e);
      } else if (e.type === 'hailImpact' && e.pos) {
        this.hailImpact(e);
      } else if (e.type === 'bulletImpact') {
        this.bulletImpact(e);
      } else if (e.type === 'brassTick' && e.pos) {
        // a spent case or a dropped magazine landing (sim/brass.js): brass (a steel magazine) on what it hit
        const mag = e.kind === 'mag';
        this.impact({ pos: e.pos, materials: [mag ? 'steel' : 'brass', e.surface ?? 'concrete'], energy: (mag ? 0.2 : 0.004) * e.speed * e.speed, mass: mag ? 0.4 : 0.007, speed: e.speed, radius: mag ? 0.02 : 0.005, size: mag ? 0.15 : 0.05, sizeA: mag ? 0.15 : 0.04 });
      } else if (e.type === 'enemyDown' && e.voice) {
        this.vocal('scream', e.pos, e.voice, { hurt: 1 }); // his last cry
      } else if (e.type === 'enemyHit' && e.pos) {
        // a round into a man: a dull smack, and his cry of pain (his own voice: audio/voice.js)
        if (e.voice) this.vocal('pain', e.pos, e.voice, e.vs, { delay: 0.06 });
        this.impact({ pos: e.pos, materials: ['steel', 'flesh'], energy: 60, mass: 0.01, speed: 300, radius: 0.004, size: 0.3, sizeA: 0.01 });
      } else if (e.type === 'armourHit' && e.pos) {
        // a round stopped by a plate: a hard knock and a ring
        this.impact({ pos: e.pos, materials: ['steel', 'ceramic'], energy: 150, mass: 0.01, speed: 500, radius: 0.004, size: 0.3, sizeA: 0.25 });
      } else if (e.type === 'glass') {
        // a pane breaking (heat, a blow, a round): glass struck past its strength: shards
        this.impact({ pos: e.pos, materials: ['glass', 'glass'], energy: 40, mass: 2, speed: 6, size: 0.8, sizeA: 0.05, radius: 0.01 });
        this.shardsLanding(e.pos);
      } else if (e.type === 'heliHit' || e.type === 'heliShed' || e.type === 'heliCrash') {
        this.heliEvent(e);
      } else if (e.type === 'spall') {
        this.burst(t, 0.06, 'bandpass', 2500, 1.5, 0.4);
      } else if (e.type === 'quench') {
        // hot steel into the slack tub (sim/smithy.js): the first sharp hiss as it goes in (the
        // seething after it is the smithy's sizzle voice: updateSmithies, from the steam the
        // water voxels give off)
        const pl = this.place(e.pos, 0.9, 1.5);
        if (pl) this.noiseTo(pl.out, pl.t0, 1.2, 'highpass', 3500, 0.7, 0.7 * pl.gain);
      } else if (e.type === 'bellows') {
        // a stroke of the forge's bellows: the leather and the valve flap (the air's whoosh is
        // the smithy's bellows voice: updateSmithies, from the air through the tuyere)
        const pl = this.place(e.pos, 0.3, 0.3);
        if (pl) this.noiseTo(pl.out, pl.t0, 0.12, 'bandpass', 700, 1.5, 0.5 * pl.gain);
      } else if (e.type === 'grind') {
        // steel on the turning grindstone
        const pl = this.place(e.pos, 0.35, 0.5);
        if (pl) this.noiseTo(pl.out, pl.t0, 0.4, 'bandpass', 4200, 2, 0.5 * pl.gain);
      } else if (FOREST_SOUNDS.has(e.type)) forestSound(this, e); // the giant spider, the songbirds, the monkeys (audio/forestSounds.js)
      else if (INSECT_SOUNDS.has(e.type)) insectSound(this, e); // the bees, a hive's hum, the flies, a sting (audio/insectSounds.js)
    }
    this.pitch = 1;
  }

  /**
   * The helicopters heard from where the listener is (state.listener, or `listener` { pos, vel? }):
   * audio/heliVoices.js. The listener's velocity (the Doppler) from how it moved since the last call.
   */
  updateHelis(helis, listener = null) {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    const pos = listener?.pos ?? this.state?.listener?.pos;
    let vel = listener?.vel;
    if (pos && !vel) {
      const dt = t - (this.lastLT ?? t);
      if (this.lastLP && dt > 1e-3 && dt < 0.5) {
        const raw = [0, 1, 2].map((i) => (pos[i] - this.lastLP[i]) / dt);
        const k = Math.min(1, dt * 6); // (smoothed: a camera's jitter is not a speed)
        this.lVel = (this.lVel ?? raw).map((v, i) => v + (raw[i] - v) * k);
      }
      if (dt > 1e-3 || !this.lastLP) {
        this.lastLP = pos.slice();
        this.lastLT = t;
      }
      vel = this.lVel ?? [0, 0, 0];
    }
    this.vehicleVoices?.update('heli', helis, { pos, vel, underwater: !!this.state?.underwater });
  }

  /** The boats heard from where the listener is (its velocity: as updateHelis found it). */
  updateBoats(boats, listener = null) {
    if (!this.running) return;
    const pos = listener?.pos ?? this.state?.listener?.pos;
    this.vehicleVoices?.update('boat', boats, { pos, vel: listener?.vel ?? this.lVel ?? [0, 0, 0], underwater: !!this.state?.underwater });
  }

  /** The cars heard from where the listener is (its velocity: as updateHelis found it). */
  /**
   * The smithies heard (sim/smithy.js): positional loops for each, the quench's sizzle (the steam
   * the trough's water voxels give off now: its hiss, the crackle of nucleate boiling) and the
   * bellows' whoosh (the air through the tuyere: its jet noise).
   */
  updateSmithies(list, t, setPos) {
    this.smithVoices ??= [];
    list.forEach((S, k) => {
      if (!S?.ready) return;
      let v = this.smithVoices[k];
      if (!v) {
        v = this.smithVoices[k] = {
          sizzle: this.loop([{ type: 'bandpass', frequency: 4000, Q: 0.7 }], true),
          crackle: this.loop([{ type: 'bandpass', frequency: 1800, Q: 1.5 }], true),
          bellows: this.loop([{ type: 'lowpass', frequency: 400, Q: 0.6 }, { type: 'peaking', frequency: 120, Q: 1, gain: 8 }], true),
        };
      }
      const w = S.stations?.trough?.water;
      if (w) {
        setPos(v.sizzle.panner, w);
        setPos(v.crackle.panner, w);
      }
      const q = quenchSizzle(S.water?.steamRate ?? 0, S.blade?.place === 'water' ? S.blade.Tpeak ?? S.blade.T : 20);
      v.sizzle.gain.gain.setTargetAtTime(Math.min(1.2, q.gain), t, 0.08);
      v.sizzle.filters[0].frequency.setTargetAtTime(q.band, t, 0.2);
      v.crackle.gain.gain.setTargetAtTime(Math.min(0.8, q.gain * q.crackle * (0.6 + 0.4 * Math.random())), t, 0.03);
      if (S.bellowsBox) setPos(v.bellows.panner, S.bellowsBox);
      const b = bellowsWhoosh(S.forge?.air ?? 0);
      v.bellows.gain.gain.setTargetAtTime(Math.min(1, b.gain), t, 0.12);
      v.bellows.filters[0].frequency.setTargetAtTime(b.cutoff, t, 0.2);
      v.bellows.filters[1].frequency.setTargetAtTime(b.peak, t, 0.2);
    });
  }

  updateCars(cars, listener = null) {
    if (!this.running) return;
    const pos = listener?.pos ?? this.state?.listener?.pos;
    this.vehicleVoices?.update('car', cars, { pos, vel: listener?.vel ?? this.lVel ?? [0, 0, 0], underwater: !!this.state?.underwater });
  }

  /** A helicopter's event (ai/helicopter.js): a round through its skin, its blades flying off, its crash. */
  heliEvent(e) {
    if (!this.running) return;
    if (e.type === 'heliHit') {
      this.impact({ pos: e.at ?? e.pos, ...heliHitSound({ damage: e.damage, part: e.zone }) });
    } else if (e.type === 'heliShed') {
      // a blade (or the tail rotor) torn off at speed: the crack, the debris whirring away
      const pl = this.place(e.pos, 1.4, 1.5, { ref: 6 });
      if (!pl) return;
      this.noiseTo(pl.out, pl.t0, 0.25, 'bandpass', 1800, 0.8, 1.2 * pl.gain);
      this.noiseTo(pl.out, pl.t0 + 0.05, 1.3, 'bandpass', 700, 3, 0.5 * pl.gain);
    } else if (e.type === 'heliCrash') {
      // (the blow itself is sim/impact.js's event): the metal grinding, the blades striking the ground
      const C = heliCrashSound({ severity: e.severity, energy: e.energy, omega: e.omega, blades: e.blades });
      const pl = this.place(e.pos, C.gain, C.grind + 0.5, { ref: 6 });
      if (!pl) return;
      this.noiseTo(pl.out, pl.t0, C.grind, 'bandpass', 900, 0.7, 0.6 * pl.gain);
      this.noiseTo(pl.out, pl.t0, C.grind * 0.6, 'lowpass', C.boom * 3, 0.7, 0.8 * pl.gain);
      for (let i = 0; i < C.strikes; i++) this.noiseTo(pl.out, pl.t0 + 0.05 + i * C.interval, 0.09, 'bandpass', 1400 + 300 * Math.random(), 1.2, Math.max(0.1, 0.9 - i * 0.08) * pl.gain);
    }
  }

  /** Heli events from a world's list of its own (the rig stage, which has no update(state)). */
  heliEvents(events) {
    if (!this.running || !events) return;
    for (const e of cursor(this, 'heli', { from: 'now' }).read(events)) {
      if (e.type === 'heliHit' || e.type === 'heliShed' || e.type === 'heliCrash') this.heliEvent(e);
      else if (e.type === 'impact' && /helicopter|touchdown/.test(e.name ?? '')) this.impact(e);
    }
  }

  /** A door swinging open / shut. */
  door() {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.25, 'lowpass', 400, 0.7, 0.5);
    this.thump(t + 0.05, 0.4);
  }

  /**
   * The drawbridge (sim/castleCourt.js): moving, the windlass's pawl clacking and the hinge's
   * creaks over the chains' rattle for the time it takes; at the top or down, the thud of oak on
   * stone and the chains going slack.
   */
  drawbridge(e, lp) {
    if (!this.running || !e.pos) return;
    const t = this.ctx.currentTime;
    const d = lp ? Math.hypot(e.pos[0] - lp[0], e.pos[1] - lp[1], e.pos[2] - lp[2]) : 5;
    const g = Math.min(1, 6 / (3 + d));
    if (g < 0.02) return;
    const pan = this.at(e.pos, 3);
    if (e.what === 'raising' || e.what === 'lowering') {
      const dur = 9;
      for (let k = 0; k < dur * 2.6; k++) this.burst(t + k / 2.6 + Math.random() * 0.05, 0.04, 'bandpass', 2600 + Math.random() * 700, 3, 0.35 * g, pan); // the pawl on its ratchet
      for (let k = 0; k < dur * 6; k++) this.burst(t + k / 6 + Math.random() * 0.1, 0.06, 'highpass', 3500 + Math.random() * 2500, 1.5, 0.12 * g, pan); // the chain's links over the sheave
      // the hinge's creak: a slow wavering groan, now and then
      for (let k = 0; k < 4; k++) {
        const t0 = t + 0.6 + k * 2.1 + Math.random() * 0.6;
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        const f0 = 70 + Math.random() * 50;
        o.frequency.setValueAtTime(f0, t0);
        o.frequency.linearRampToValueAtTime(f0 * (1.4 + Math.random() * 0.5), t0 + 0.5);
        o.frequency.linearRampToValueAtTime(f0 * 0.9, t0 + 1.0);
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 520;
        bp.Q.value = 2.5;
        const gg = this.ctx.createGain();
        gg.gain.setValueAtTime(0, t0);
        gg.gain.linearRampToValueAtTime(0.18 * g, t0 + 0.15);
        gg.gain.linearRampToValueAtTime(0.0001, t0 + 1.05);
        o.connect(bp).connect(gg).connect(pan);
        o.start(t0);
        o.stop(t0 + 1.1);
      }
    } else if (e.what === 'up' || e.what === 'down') {
      this.burst(t, 0.5, 'lowpass', 180, 0.7, 1.0 * g, pan);
      this.burst(t + 0.02, 0.15, 'bandpass', 900, 1, 0.4 * g, pan);
      for (let k = 0; k < 8; k++) this.burst(t + 0.1 + k * 0.05, 0.05, 'highpass', 3000 + Math.random() * 2000, 1.5, 0.2 * g, pan);
    }
  }

  /** A hall clapping (sim/feast.js): many hands, each its own pace, fading; a cheer under it. */
  applause(e, lp) {
    if (!this.running || !e.pos) return;
    const t = this.ctx.currentTime;
    const d = lp ? Math.hypot(e.pos[0] - lp[0], e.pos[1] - lp[1], e.pos[2] - lp[2]) : 5;
    const g = Math.min(1, 8 / (4 + d));
    if (g < 0.03) return;
    const pan = this.at(e.pos, 4);
    for (let k = 0; k < 70; k++) this.burst(t + Math.random() * 2.6, 0.03, 'bandpass', 1400 + Math.random() * 1800, 1.2, 0.25 * g * (1 - k / 90), pan);
    this.burst(t + 0.1, 1.6, 'bandpass', 700, 0.8, 0.25 * g, pan);
  }

  /** The feast's minstrels (m: { pos }): a lute's plucked notes on a tune of the age, a tabor's beat. */
  feastMusic(t, m) {
    if ((this.musicT ?? 0) > t) return;
    const lp = this.state?.listener?.pos ?? [0, 0, 0];
    const d = Math.hypot(m.pos[0] - lp[0], m.pos[1] - lp[1], m.pos[2] - lp[2]);
    const g = Math.min(0.5, 3 / (2 + d));
    this.musicT = t + 0.34;
    this.musicK = (this.musicK ?? 0) + 1;
    if (g < 0.02) return;
    // (a dorian tune, in eighths, the tabor on the beat)
    const TUNE = [0, 2, 3, 5, 7, 5, 3, 2, 0, 3, 7, 10, 9, 7, 5, 3];
    const n = TUNE[this.musicK % TUNE.length];
    const f = 196 * 2 ** (n / 12);
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f, t);
    const gg = this.ctx.createGain();
    gg.gain.setValueAtTime(0.0001, t);
    gg.gain.exponentialRampToValueAtTime(0.18 * g, t + 0.01);
    gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    const pan = this.at(m.pos, 3);
    o.connect(gg).connect(pan);
    o.start(t);
    o.stop(t + 0.65);
    if (this.musicK % 2 === 0) this.burst(t, 0.08, 'lowpass', 180, 0.8, 0.5 * g, pan);
  }

  /**
   * A climbing gym's music from its speakers (m: { pos }): a four-on-the-floor beat (a kick, the
   * hats), a bass line and a few chords over it, quiet under the voices.
   */
  gymMusic(t, m) {
    if ((this.gymT ?? 0) > t) return;
    const lp = this.state?.listener?.pos ?? [0, 0, 0];
    const d = Math.hypot(m.pos[0] - lp[0], m.pos[1] - lp[1], m.pos[2] - lp[2]);
    const g = Math.min(0.32, 6 / (6 + d));
    const beat = 60 / 118 / 2;
    this.gymT = t + beat;
    const k = (this.gymK = (this.gymK ?? 0) + 1);
    const pan = this.at(m.pos, 6);
    if (k % 2 === 0) {
      const o = this.ctx.createOscillator();
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      const gg = this.ctx.createGain();
      gg.gain.setValueAtTime(0.5 * g, t);
      gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(gg).connect(pan);
      o.start(t);
      o.stop(t + 0.2);
    }
    this.burst(t + (k % 2 ? 0 : 0.01), 0.04, 'highpass', 7000, 0.7, (k % 2 ? 0.12 : 0.06) * g, pan);
    const BASS = [0, 0, 7, 0, 5, 5, 3, 5];
    const n = BASS[Math.floor(k / 2) % BASS.length] + (Math.floor(k / 16) % 2 ? -2 : 0);
    const b = this.ctx.createOscillator();
    b.type = 'sawtooth';
    b.frequency.setValueAtTime(55 * 2 ** (n / 12), t);
    const bf = this.ctx.createBiquadFilter();
    bf.type = 'lowpass';
    bf.frequency.value = 420;
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.exponentialRampToValueAtTime(0.16 * g, t + 0.02);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + beat * 0.9);
    b.connect(bf).connect(bg).connect(pan);
    b.start(t);
    b.stop(t + beat);
  }

  /** The bow string releasing. */
  bow() {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.12);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.4, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.16);
    this.burst(t, 0.3, 'bandpass', 1500, 1, 0.2);
  }

  /** A panner at p (in the listener's space), for the dragon's sounds. */
  at(p, ref = 3) {
    const pan = this.ctx.createPanner();
    pan.panningModel = 'HRTF';
    pan.distanceModel = 'inverse';
    pan.refDistance = ref;
    if (pan.positionX && p) {
      pan.positionX.value = p[0];
      pan.positionY.value = p[1];
      pan.positionZ.value = p[2];
    }
    pan.connect(this.master);
    return pan;
  }

  /** A shaped noise burst into `out`. */
  noiseTo(out, t, dur, type, freq, Q, level) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const k = this.pitch ?? 1;
    src.playbackRate.value = (0.6 + Math.random() * 0.3) * k;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq * k;
    f.Q.value = Q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + Math.min(0.04, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  /**
   * A dragon's foot coming down (footfall weight ~0.5-2 × k²): a foot of ~a quarter of its mass
   * meeting the ground at ~1-2 m/s, as an impact of scales on what is there (soil by default).
   */
  /**
   * A footfall (audio/footsteps.js): the heel on the ground there (its surface), the ground's own
   * noise, the kit's rattle; at p (a soldier's) or your own (p null: o.own, at your feet, quieter
   * to you than to the guards). o: { surface, pace, step, rattle } (ai/perception.js stepNoise).
   */
  footstep(p, o = {}) {
    if (!this.running) return;
    const lp = this.state?.listener?.pos;
    const at = p ?? (lp ? [lp[0], lp[1] - 1.5, lp[2]] : null);
    const layers = footstepVoice(o);
    const pl = this.place(at, o.own ? 0.35 : 1, 0.45, { noDelay: !!o.own });
    if (!pl) return;
    for (const L of layers) this.noiseTo(pl.out, pl.t0 + L.delay, L.dur, L.filter, L.freq, L.q, Math.max(0.0002, L.level * pl.gain));
  }

  /**
   * A board creaking under a step (sim/boards.js stepOnBoard event: { pos, voice }): the layers of
   * audio/footsteps.js creakVoice at the tier's detail; at most creakVoices at once (a squad on a
   * deck: the first ones heard, the rest dropped), and through the one-shot budget (place).
   */
  creak(e) {
    if (!this.running || !e?.voice) return;
    const now = this.ctx.currentTime;
    this.creakEnds = this.creakEnds.filter((x) => x > now);
    if (this.creakEnds.length >= this.creakVoices) return;
    const layers = creakVoice(e.voice, this.creakDetail);
    let dur = 0.1;
    for (const L of layers) dur = Math.max(dur, L.delay + L.dur);
    const pl = this.place(e.pos, 1, dur + 0.1, { ref: 2 });
    if (!pl) return;
    this.creakEnds.push(now + dur);
    for (const L of layers) {
      const lv = Math.max(0.0002, L.level * pl.gain);
      if (L.kind === 'noise') this.noiseTo(pl.out, pl.t0 + L.delay, L.dur, L.filter, L.freq, L.q, lv);
      else {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = L.band;
        bp.Q.value = L.q;
        bp.connect(pl.out);
        tone(this.ctx, bp, pl.t0 + L.delay, L.type, L.pts, L.dur, lv, Math.min(0.03, L.dur * 0.3));
      }
    }
  }

  stomp(p, weight = 1, material = 'soil') {
    if (!this.running) return;
    const w = Math.max(0.1, weight);
    const mass = 750 * Math.max(1, w / 2) ** 1.5;
    const speed = 0.8 + 0.7 * Math.min(2, w);
    this.impact({ pos: p, materials: ['scales', material], energy: 0.5 * mass * speed * speed, mass, speed, radius: 0.35, size: 2, sizeA: 0.8 });
  }

  /** A downstroke of the wings: a whoosh of air (audio/physics.js wingBeat: its level, pitch, length; or a level 0..1). */
  whoosh(p, wb = 1) {
    if (!this.running) return;
    const W = typeof wb === 'number' ? { gain: wb, peak: 260, dur: 0.55 } : wb;
    const pl = this.place(p, W.gain, W.dur + 0.1);
    if (!pl) return;
    this.noiseTo(pl.out, pl.t0, W.dur, 'lowpass', W.peak, 0.6, 0.8 * pl.gain);
    this.noiseTo(pl.out, pl.t0 + 0.05, W.dur * 0.65, 'bandpass', W.peak * 2.6, 0.8, 0.18 * pl.gain);
  }

  /**
   * Where a one-shot sound at p goes: a panner (direction only) behind a low-pass and a gain set
   * by propagate() (inverse square, air absorption, the speed of sound, a wall between: state.
   * lineOfSight, under water: state.underwater), into the limiter. Returns { out, t0, gain,
   * dist } or null when it is not worth a voice (too quiet, or the budget is full of louder ones).
   */
  place(p, level = 1, dur = 1, o = {}) {
    if (!this.running) return null;
    const ctx = this.ctx;
    const st = this.state ?? {};
    const lp = st.listener?.pos;
    const d = lp && p ? Math.hypot(p[0] - lp[0], p[1] - lp[1], p[2] - lp[2]) : 3;
    // the walls between, through the voxels (audio/acoustics.js occlusion), else the line of sight
    const occ = st.underwater ? null : this.room?.occlusion(lp, p, d);
    const occluded = !occ && !!(lp && p && st.lineOfSight && d > 2 && d < 120 && !st.lineOfSight(lp, p));
    const pr = propagate(d, { ref: o.ref ?? 3, occluded, underwater: !!st.underwater && !o.underwater, bothUnderwater: !!st.underwater && !!o.underwater });
    const gain = level * pr.gain * (occ?.gain ?? 1);
    if (gain < 0.004 || !this.budget(gain, dur + pr.delay)) return null;
    const pan = ctx.createPanner();
    pan.panningModel = d < 40 ? 'HRTF' : 'equalpower';
    pan.distanceModel = 'linear';
    pan.rolloffFactor = 0;
    if (pan.positionX && p) {
      pan.positionX.value = p[0];
      pan.positionY.value = p[1];
      pan.positionZ.value = p[2];
    }
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = Math.min(pr.cutoff, occ?.cutoff ?? 20000);
    lpf.Q.value = 0.5;
    pan.connect(lpf).connect(this.limiter);
    this.room?.send(lpf, d); // the further, the more of it is the room's
    return { out: pan, t0: ctx.currentTime + (o.noDelay ? 0 : pr.delay), gain, dist: d, cutoff: pr.cutoff };
  }

  /** The voice budget: at most MAX_VOICES one-shots at a time; a quiet one is dropped when it is full. */
  budget(gain, dur) {
    const now = this.ctx.currentTime;
    this.voiceEnds = this.voiceEnds.filter((v) => v.end > now);
    if (this.voiceEnds.length >= MAX_VOICES) {
      let q = 0;
      for (let i = 1; i < this.voiceEnds.length; i++) if (this.voiceEnds[i].gain < this.voiceEnds[q].gain) q = i;
      if (this.voiceEnds[q].gain >= gain) return false;
      this.voiceEnds.splice(q, 1);
    }
    this.voiceEnds.push({ end: now + Math.min(dur, 8), gain });
    return true;
  }

  /**
   * An impact (a sim/impact.js event, or the same fields): { pos, materials: [striker, struck],
   * energy (J), mass, speed, radius, size, sizeA, footprint, delay }: synthesised from the physics
   * (audio/physics.js impactSound): modes of both bodies, the contact noise, bubbles, shards, boom.
   */
  /**
   * The plants (sim/undergrowth.js, their physics: audio/physics.js): the rustle of the leaves you
   * push through (a patter of high, soft scrapes), a twig's snap (a click and its ring at the
   * broken piece's pitch: a short sharp crack dry, a longer lower creak green), a branch's swish
   * back (a breath of noise round its Aeolian tone), the machete's chop (a struck blade). At pos,
   * or at your own body (none).
   */
  plant(s) {
    if (!this.running || !s) return;
    if (s.kind === 'wave') return this.wave(s);
    if (s.kind === 'splash' || s.kind === 'whump') return this.cetSplash(s);
    if (s.kind === 'blow') return this.cetBlow(s);
    const lp = this.state?.listener?.pos;
    const at = s.pos ?? (lp ? [lp[0], lp[1] - 0.8, lp[2]] : null);
    if (s.kind === 'chop') return s.partials ? this.strike(s, at) : null;
    const pl = this.place(at, Math.min(1.5, s.gain ?? 0.3), (s.dur ?? 0.35) + 0.15, { noDelay: !s.pos });
    if (!pl) return;
    if (s.kind === 'rustle') {
      for (let k = 0; k < 6; k++) this.noiseTo(pl.out, pl.t0 + k * 0.055 + Math.random() * 0.03, 0.06 + Math.random() * 0.05, 'bandpass', (s.centre ?? 3500) * (0.8 + Math.random() * 0.4), 1.2, Math.max(0.0002, 0.5 * pl.gain));
    } else if (s.kind === 'snap') {
      this.noiseTo(pl.out, pl.t0, Math.max(0.004, s.dur * 0.6), 'highpass', 2500 + 3000 * (s.dry ?? 0.5), 0.7, Math.max(0.0002, pl.gain));
      this.noiseTo(pl.out, pl.t0 + 0.002, Math.max(0.02, s.dur * 2), 'bandpass', s.pitch ?? 800, 6 + 10 * (s.dry ?? 0.5), Math.max(0.0002, 0.8 * pl.gain));
      // (a green one tears on a little: a second, softer give)
      if ((s.dry ?? 1) < 0.5) this.noiseTo(pl.out, pl.t0 + s.dur * 0.7, s.dur, 'bandpass', (s.pitch ?? 500) * 0.8, 4, Math.max(0.0002, 0.4 * pl.gain));
    } else if (s.kind === 'slosh') {
      // water pushed aside: a low wash and a splash on top, longer the faster
      const d = 0.18 + 0.12 * Math.min(2, s.speed ?? 1);
      this.noiseTo(pl.out, pl.t0, d, 'lowpass', 600 + 300 * Math.min(2, s.speed ?? 1), 0.8, Math.max(0.0002, pl.gain));
      this.noiseTo(pl.out, pl.t0 + 0.03, d * 0.6, 'bandpass', 2400, 1.2, Math.max(0.0002, 0.4 * pl.gain));
    } else if (s.kind === 'swish') {
      this.noiseTo(pl.out, pl.t0, s.dur ?? 0.25, 'bandpass', s.tone ?? 900, 1.4, Math.max(0.0002, pl.gain));
    } else if (s.kind === 'boom') {
      // a sonic boom (sim/shake.js): the N-wave's two cracks a tenth of a second apart, low and hard,
      // and the windows rattling after them
      for (const dt of [0, 0.11]) this.noiseTo(pl.out, pl.t0 + dt, 0.09, 'lowpass', 180, 0.9, Math.max(0.0002, pl.gain));
      for (let k = 0; k < 8; k++) this.noiseTo(pl.out, pl.t0 + 0.15 + k * 0.045 + Math.random() * 0.02, 0.03, 'bandpass', 2200 + Math.random() * 1500, 3, Math.max(0.0002, 0.15 * pl.gain * (1 - k / 8)));
    }
  }

  /**
   * A dolphin or a whale going into the sea, or out (sim/cetaceans.js splashAt; its physics:
   * audio/physics.js cetaceanSplashSound): the thump or the whump of the body and the air it drags
   * down, the crash of the sheet, the drops hissing back, the bubbles ringing.
   */
  cetSplash(e) {
    if (!this.running || !e?.pos) return;
    const flat = e.S && e.speed && e.size ? Math.max(1, e.S / (e.speed * e.size ** 0.75)) : 1;
    const W = cetaceanSplashSound({ v: e.speed ?? 5, L: e.size ?? 2.5, flat });
    const pl = this.place(e.pos, Math.max(W.boom.gain, W.crash.gain), W.hiss.delay + W.hiss.dur + 0.3, { ref: e.size > 5 ? 8 : 3 });
    if (!pl) return W;
    const G = pl.gain / Math.max(1e-3, Math.max(W.boom.gain, W.crash.gain));
    const t = pl.t0;
    this.noiseTo(pl.out, t, W.boom.dur, 'lowpass', W.boom.cutoff, 1.1, Math.max(0.0002, W.boom.gain * G));
    this.noiseTo(pl.out, t + 0.01, W.crash.dur, 'bandpass', W.crash.band, 0.7, Math.max(0.0002, 0.8 * W.crash.gain * G));
    if (pl.dist < 200) for (let k = 0; k < 3; k++) this.noiseTo(pl.out, t + W.hiss.delay + k * W.hiss.dur * 0.25, W.hiss.dur * 0.55, 'highpass', W.hiss.band * (0.75 + 0.15 * k), 0.6, Math.max(0.0002, 0.45 * W.hiss.gain * G));
    if (pl.dist < 80) for (let k = 0; k < W.bubbles.n; k++) this.noiseTo(pl.out, t + 0.05 + Math.random() * W.bubbles.spread, 0.04 + Math.random() * 0.05, 'bandpass', W.bubbles.fLo + Math.random() * (W.bubbles.fHi - W.bubbles.fLo), 18, Math.max(0.0002, 0.25 * W.crash.gain * G));
    return W;
  }

  /** A blow (sim/cetaceans.js blowAt; audio/physics.js blowSound): the breath forced out, then the breath in. */
  cetBlow(e) {
    if (!this.running || !e?.pos) return;
    const B = blowSound({ L: e.size ?? 2.5, h: e.h ?? 1 });
    const pl = this.place(e.pos, B.out.gain, B.in.delay + B.in.dur + 0.2, { ref: e.size > 5 ? 6 : 2 });
    if (!pl) return B;
    const G = pl.gain / Math.max(1e-3, B.out.gain);
    const t = pl.t0;
    this.noiseTo(pl.out, t, B.out.dur, 'bandpass', B.out.band, B.out.Q, Math.max(0.0002, B.out.gain * G));
    if (B.out.low) this.noiseTo(pl.out, t, B.out.dur * 1.1, 'lowpass', B.out.low, 0.8, Math.max(0.0002, 0.8 * B.out.gain * G));
    this.noiseTo(pl.out, t + B.in.delay, B.in.dur, 'bandpass', B.in.band, 1.2, Math.max(0.0002, B.in.gain * G));
    return B;
  }

  /**
   * A wave breaking on a face (sim/waveSpray.js; its physics: audio/physics.js waveImpactSound): the
   * boom of the slam (low, by its energy; far off only it is heard, late by the speed of sound), the
   * hiss of the spray as it falls back, the wash running off the face.
   */
  wave(e) {
    if (!this.running || !e?.pos) return;
    const W = waveImpactSound(e);
    const pl = this.place(e.pos, W.boom.gain, W.wash.delay + W.wash.dur + 0.2, { ref: 8 });
    if (!pl) return W;
    const G = pl.gain / Math.max(1e-3, W.boom.gain);
    const t = pl.t0;
    this.noiseTo(pl.out, t, W.boom.dur, 'lowpass', W.boom.cutoff, 0.9, Math.max(0.0002, 0.9 * W.boom.gain * G));
    this.noiseTo(pl.out, t + 0.02, W.boom.dur * 0.5, 'bandpass', W.boom.cutoff * 2.2, 0.7, Math.max(0.0002, 0.4 * W.boom.gain * G));
    if (W.hiss.gain > 0 && pl.dist < 250) for (let k = 0; k < 3; k++) this.noiseTo(pl.out, t + W.hiss.delay + k * W.hiss.dur * 0.25, W.hiss.dur * 0.6, 'highpass', W.hiss.band * (0.7 + 0.2 * k), 0.6, Math.max(0.0002, 0.5 * W.hiss.gain * G));
    for (let k = 0; k < 2; k++) this.noiseTo(pl.out, t + W.wash.delay + k * W.wash.dur * 0.35, W.wash.dur * 0.7, 'lowpass', W.wash.cutoff, 0.7, Math.max(0.0002, 0.6 * W.wash.gain * G));
    return W;
  }

  impact(e) {
    if (!this.running) return;
    // a smith's hammer (sim/smithy.js): the anvil, the blade at its temperature, the hammer's head
    // (audio/smithSound.js), and the scale spattering off hot steel
    if (e.kind === 'hammer') {
      const S = hammerBlow({ mass: e.mass, speed: e.speed, bare: e.bare, bladeT: e.bladeT ?? e.temps?.[1], anvilT: e.bare ? e.temps?.[1] : undefined, blade: e.blade, radius: e.radius });
      this.strike(S, e.pos, e.delay ?? 0);
      if (S.scale) {
        const pl = this.place(e.pos, S.gain * S.scale.amp, S.scale.spread + 0.05);
        if (pl) for (let n = 0; n < S.scale.n; n++) this.noiseTo(pl.out, pl.t0 + Math.random() * S.scale.spread, 0.012, 'bandpass', S.scale.band * (0.7 + Math.random() * 0.6), 3, 0.6 * pl.gain);
      }
      return S;
    }
    // (the shapes, the thickness shares and the damping when the event knows them: a blade, a plate on its padding: audio/blades.js)
    const S = impactSound({ materials: e.materials, energy: (e.dissipated ?? e.energy ?? 1) + 0.1 * (e.energy ?? 0), mass: e.mass, speed: e.speed, radius: e.radius, size: e.size, sizeA: e.sizeA, footprint: e.footprint, temps: e.temps, shapes: e.shapes, thick: e.thick, damp: e.damp });
    this.strike(S, e.pos, e.delay ?? 0, e.underwater);
    if (e.scrape) this.scrape(e.pos, e.scrape, (e.delay ?? 0) + 0.04); // (the blades sliding in the bind after it)
    return S;
  }

  /** A blade swung through the air (audio/blades.js swingWhoosh): a band of noise at its Strouhal frequency, swept up as it speeds and down. */
  swish(e) {
    if (!this.running) return;
    const W = swingWhoosh({ blade: e.blade, speed: e.speed, move: e.move });
    const pl = this.place(e.pos, W.gain, W.dur + 0.05, { ref: 2 });
    if (!pl) return;
    const ctx = this.ctx, t0 = pl.t0 + (e.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = W.q;
    bp.frequency.setValueAtTime(W.lo, t0);
    bp.frequency.exponentialRampToValueAtTime(W.f, t0 + W.rise);
    bp.frequency.exponentialRampToValueAtTime(W.lo, t0 + W.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.9 * pl.gain), t0 + W.rise);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + W.dur);
    src.connect(bp).connect(g).connect(pl.out);
    src.start(t0, Math.random() * 1.5, W.dur + 0.05);
  }

  /** Blade along blade (audio/blades.js bladeScrape): a rough band of noise as long as the slide, and the blades' ring under it. */
  scrape(p, S, delay = 0) {
    if (!this.running || !S) return;
    const pl = this.place(p, S.gain, S.dur + 0.4, { ref: 2 });
    if (!pl) return;
    const t0 = pl.t0 + delay;
    this.noiseTo(pl.out, t0, S.dur, 'bandpass', S.band, S.q, 0.7 * pl.gain);
    this.noiseTo(pl.out, t0, S.dur * 0.8, 'highpass', S.band * 1.6, 0.7, 0.3 * pl.gain);
    for (const q of S.partials) if (q.f > 200) this.ring(pl.out, t0, q.f, Math.min(0.4, q.tau), 0.08 * q.amp * pl.gain, 'sine');
  }

  /** Modal synthesis of an impactSound() result at p. */
  strike(S, p, delay = 0, underwater = false) {
    const ctx = this.ctx;
    // (a big one is heard from further: its reference distance grows with it)
    const pl = this.place(p, S.gain, S.dur, { ref: S.boom ? 6 : 2, underwater });
    if (!pl) return;
    const t0 = pl.t0 + delay;
    const out = pl.out;
    const G = pl.gain;
    const far = lodFor(pl.dist, S.gain);
    // the ringing modes: decaying sines
    if (far !== 'far' && far !== 'off')
      for (const m of S.partials.slice(0, far === 'mid' ? 3 : 8)) {
        if (m.f > pl.cutoff * 1.5) continue;
        const o = ctx.createOscillator();
        o.frequency.value = m.f * (0.995 + Math.random() * 0.01);
        const g = ctx.createGain();
        const dur = Math.min(6, m.tau * 5);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.5 * G * m.amp), t0 + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g).connect(out);
        o.start(t0);
        o.stop(t0 + dur + 0.05);
      }
    // the contact: a burst as long and as bright as the contact
    this.noiseTo(out, t0, S.noise.dur, 'lowpass', Math.min(S.noise.cutoff, pl.cutoff), 0.7, Math.max(0.001, G * S.noise.amp));
    // a splash: bubbles ringing at their Minnaert frequency, rising as they reach the surface
    if (S.bubbles && far !== 'off')
      for (let n = 0; n < Math.min(far === 'near' ? S.bubbles.n : 4, 20); n++) {
        const tb = t0 + Math.random() * S.bubbles.spread;
        const f = S.bubbles.f * (0.6 + Math.random() * 0.9);
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(f, tb);
        o.frequency.exponentialRampToValueAtTime(f * 1.6, tb + 0.06);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, tb);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.25 * G), tb + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, tb + 0.07);
        o.connect(g).connect(out);
        o.start(tb);
        o.stop(tb + 0.08);
      }
    // glass: the shards, each a small high ringing piece landing
    if (S.shards && far !== 'far' && far !== 'off') {
      this.noiseTo(out, t0, 0.12, 'highpass', 3000, 0.7, G);
      for (let n = 0; n < S.shards.n; n++) {
        const ts = t0 + 0.03 + Math.random() * S.shards.spread;
        const o = ctx.createOscillator();
        o.frequency.value = Math.min(16000, S.shards.f * (0.4 + Math.random() * 1.2));
        const g = ctx.createGain();
        const dur = Math.min(0.4, S.shards.tau * 3);
        g.gain.setValueAtTime(0.0001, ts);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, (0.08 + Math.random() * 0.12) * G), ts + 0.001);
        g.gain.exponentialRampToValueAtTime(0.0001, ts + dur);
        o.connect(g).connect(out);
        o.start(ts);
        o.stop(ts + dur + 0.02);
      }
    }
    // the ground boom of a very big one: felt more than heard
    if (S.boom) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(S.boom.f * 1.4, t0);
      o.frequency.exponentialRampToValueAtTime(Math.max(12, S.boom.f * 0.6), t0 + S.boom.dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.9 * G * S.boom.amp), t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + S.boom.dur);
      o.connect(g).connect(out);
      o.start(t0);
      o.stop(t0 + S.boom.dur + 0.05);
      this.noiseTo(out, t0 + 0.05, S.boom.dur * 1.5, 'lowpass', S.boom.f * 4, 0.7, 0.6 * G * S.boom.amp);
    }
  }

  /** Fuel vapour or hot smoke igniting all at once: a deep whoomp of the gas expanding. */
  whoomp(p, energy = 5e5) {
    const g = gainOf(dbOf(1e-5 * energy), 112, 2);
    const pl = this.place(p, g, 1.5);
    if (!pl) return;
    const f = Math.max(25, 90 * (1e6 / Math.max(1e4, energy)) ** (1 / 3));
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(f * 0.6, pl.t0);
    o.frequency.exponentialRampToValueAtTime(f * 1.3, pl.t0 + 0.25);
    o.frequency.exponentialRampToValueAtTime(f * 0.5, pl.t0 + 1.2);
    const gg = this.ctx.createGain();
    gg.gain.setValueAtTime(0.0001, pl.t0);
    gg.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.8 * pl.gain), pl.t0 + 0.12);
    gg.gain.exponentialRampToValueAtTime(0.0001, pl.t0 + 1.3);
    o.connect(gg).connect(pl.out);
    o.start(pl.t0);
    o.stop(pl.t0 + 1.4);
    this.noiseTo(pl.out, pl.t0, 1.4, 'lowpass', f * 8, 0.6, 0.9 * pl.gain);
  }

  /**
   * The fire, per frame: state.fireSources (sim/fireAudio.js regions) or the one state.fire
   * ({ pos, hrr }); merged into FIRE_VOICES voices by how loud they are here.
   */
  updateFire(state, t, dt, setPos) {
    const lp = state.listener.pos;
    let src = state.fireSources;
    if (!src?.length) src = state.fire && state.fire.hrr > 0 ? [{ pos: state.fire.pos, hrr: state.fire.hrr, count: Math.max(1, state.fire.hrr / 2e4), mats: [{ name: state.fire.material ?? 'wood', count: Math.max(1, state.fire.hrr / 2e4), moisture: 0.12, temp: 700 }], steam: state.fire.steam ?? 0, metal: null, power: fireRoar({ hrr: state.fire.hrr }).power }] : [];
    // a region flaring up between two looks (fuel vapour, hot smoke igniting): the whoomp
    if (state.fireSources && this.fireSeen !== state.fireVersion) {
      const before = this.fireHrr ?? new Map();
      const now = new Map();
      for (const s of src) {
        const key = s.pos.map((v) => Math.round(v / 3)).join(',');
        now.set(key, s.hrr);
        const was = before.get(key) ?? 0;
        if (this.fireSeen !== undefined && s.hrr > 2e5 && s.hrr > 4 * was + 1.5e5) this.whoomp(s.pos, (s.hrr - was) * 0.5);
      }
      this.fireHrr = now;
      this.fireSeen = state.fireVersion;
    }
    const voices = aggregate(src.filter((s) => s.power > 0 || s.steam > 0), lp, FIRE_VOICES);
    const wind = state.wind?.speed ?? 0;
    for (let k = 0; k < FIRE_VOICES; k++) {
      const v = this.fireVoices[k];
      const s = voices[k];
      if (!s) {
        v.gain.gain.setTargetAtTime(0, t, 0.4);
        v.hiss.gain.gain.setTargetAtTime(0, t, 0.3);
        v.lfoDepth.gain.setTargetAtTime(0, t, 0.3);
        continue;
      }
      setPos(v.panner, s.pos);
      const d = Math.hypot(s.pos[0] - lp[0], s.pos[1] - lp[1], s.pos[2] - lp[2]);
      // (whether a wall is between: looked up now and then, not every frame)
      if (state.lineOfSight && (!v.losT || t - v.losT > 0.5)) {
        v.losT = t;
        v.occluded = d > 2 && d < 120 && !state.lineOfSight(lp, s.pos);
      }
      const R = fireRoar({ hrr: s.hrr, diameter: s.diameter, wind });
      const pr = propagate(d, { ref: Math.max(1.5, s.diameter ?? 1), occluded: v.occluded, underwater: state.underwater });
      const lod = lodFor(d, R.gain);
      v.gain.gain.setTargetAtTime(R.gain * pr.gain * 0.9, t, 0.3);
      v.lp.frequency.setTargetAtTime(Math.min(R.cutoff, pr.cutoff), t, 0.3);
      v.pk.frequency.setTargetAtTime(R.peak, t, 0.3);
      v.lfo.frequency.setTargetAtTime(R.flicker * (0.9 + 0.2 * Math.random()), t, 0.5);
      v.lfoDepth.gain.setTargetAtTime(lod === 'off' ? 0 : 0.3, t, 0.5);
      // the crackle: each material its own pulse train
      let hiss = 0;
      let band = 4000;
      if (lod === 'near' || lod === 'mid')
        for (const m of (s.mats ?? []).slice(0, 3)) {
          const C = crackle({ material: m.name, moisture: m.moisture, count: m.count, temp: m.temp });
          hiss = Math.max(hiss, C.hiss);
          v.popAcc += Math.min(lod === 'mid' ? 15 : 60, C.rate) * dt * (0.4 + Math.random() * 1.2);
          while (v.popAcc >= 1) {
            v.popAcc -= 1;
            const at = t + Math.random() * Math.max(dt, 0.016);
            const amp = C.amp * (0.3 + Math.random() * 0.9) * pr.gain * Math.min(1.5, 0.4 + R.gain);
            if (amp < 0.004) continue;
            if (C.kind === 'flutter') this.burst(at, 0.06, 'bandpass', 600 + Math.random() * 600, 0.8, amp * 0.6, v.panner);
            else this.burst(at, 0.004 + Math.random() * 0.02 * Math.sqrt(C.amp), 'bandpass', Math.min(pr.cutoff, C.band * (0.6 + Math.random() * 0.8)), 2, amp, v.panner);
          }
          band = C.band;
        }
      // water on hot surfaces: the steam's hiss; fine fuel's own hiss
      const H = steamHiss(s.steam ?? 0);
      v.hiss.gain.gain.setTargetAtTime((H.gain + hiss * R.gain * 0.5) * pr.gain, t, 0.15);
      v.hissF.frequency.setTargetAtTime(Math.min(pr.cutoff, H.gain > hiss * R.gain ? H.band : band), t, 0.2);
      // metal heating or cooling: ticks and pings at its modes
      if (s.metal && lod === 'near') {
        const T = metalTick({ material: s.metal.material, dTdt: s.metal.dTdt, count: s.metal.count });
        v.tickAcc += T.rate * dt * (0.5 + Math.random());
        while (v.tickAcc >= 1 && T.f.length) {
          v.tickAcc -= 1;
          const at = t + Math.random() * Math.max(dt, 0.016);
          const f = T.f[Math.floor(Math.random() * T.f.length)] * (2 + Math.random() * 4);
          const o = this.ctx.createOscillator();
          o.frequency.value = Math.min(12000, f);
          const g = this.ctx.createGain();
          const dur = Math.min(0.6, T.tau[0]);
          g.gain.setValueAtTime(0.0001, at);
          g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.05 * pr.gain), at + 0.001);
          g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
          o.connect(g).connect(v.panner);
          o.start(at);
          o.stop(at + dur + 0.02);
        }
      }
    }
  }

  /**
   * The phoenix's cry: the clear, ringing scream of a big raptor (an eagle's
   * "kee-ee-arr"): two falling, slightly rough notes with a quick vibrato.
   */
  /** An elephant's trumpet: a brassy blare rising and breaking, rough with its vibrato. */
  trumpet(p) {
    if (!this.running) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const out = this.at(p, 6);
    const dur = 1.3;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.7, t + 0.08);
    env.gain.setValueAtTime(0.6, t + dur * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 0.9;
    const vib = ctx.createOscillator();
    vib.frequency.value = 17;
    const vg = ctx.createGain();
    vg.gain.value = 22;
    for (const [mul, type, g0] of [[1, 'sawtooth', 0.45], [2, 'square', 0.12], [0.5, 'sawtooth', 0.2]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(420 * mul, t);
      o.frequency.exponentialRampToValueAtTime(720 * mul, t + 0.35);
      o.frequency.exponentialRampToValueAtTime(560 * mul, t + dur);
      vib.connect(vg).connect(o.frequency);
      const g = ctx.createGain();
      g.gain.value = g0;
      o.connect(g).connect(bp);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
    bp.connect(env).connect(out);
    vib.start(t);
    vib.stop(t + dur + 0.02);
  }

  cry(p, level = 1) {
    if (!this.running) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const out = this.at(p, 4);
    for (const [dt, dur, f0, f1, lvl] of [[0, 0.32, 2300, 1900, 0.5], [0.36, 0.7, 2100, 1300, 0.42]]) {
      const t = t0 + dt;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(lvl * level, t + 0.03);
      env.gain.setValueAtTime(lvl * level * 0.8, t + dur * 0.6);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const vib = ctx.createOscillator();
      vib.frequency.value = 28;
      const vg = ctx.createGain();
      vg.gain.value = 60;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2400;
      bp.Q.value = 1.4;
      for (const [mul, type, g0] of [[1, 'sawtooth', 0.35], [1.5, 'sine', 0.25], [0.5, 'triangle', 0.3]]) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(f0 * mul, t);
        o.frequency.exponentialRampToValueAtTime(f1 * mul, t + dur);
        vib.connect(vg).connect(o.frequency);
        const g = ctx.createGain();
        g.gain.value = g0;
        o.connect(g).connect(bp);
        o.start(t);
        o.stop(t + dur + 0.02);
      }
      bp.connect(env).connect(out);
      vib.start(t);
      vib.stop(t + dur + 0.02);
    }
  }

  /** The dragon's roar: a growl from deep in the chest rising to a rasping bellow. */
  roar(p) {
    if (!this.running) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const out = this.at(p, 8);
    const dur = 2.2;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.9, t + 0.35);
    env.gain.setValueAtTime(0.9, t + 1.3);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    // a rough throat: the voice tremor modulates the level
    const trem = ctx.createOscillator();
    trem.frequency.value = 23;
    const tg = ctx.createGain();
    tg.gain.value = 0.35;
    trem.connect(tg).connect(env.gain);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(1400, t + 0.8);
    lp.frequency.linearRampToValueAtTime(600, t + dur);
    lp.Q.value = 3;
    for (const [f0, f1, type, lvl] of [[48, 74, 'sawtooth', 0.5], [97, 140, 'sawtooth', 0.3], [36, 52, 'square', 0.25]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.linearRampToValueAtTime(f1, t + 0.9);
      o.frequency.linearRampToValueAtTime(f0 * 0.85, t + dur);
      const g = ctx.createGain();
      g.gain.value = lvl;
      o.connect(g).connect(lp);
      o.start(t);
      o.stop(t + dur);
    }
    trem.start(t);
    trem.stop(t + dur);
    lp.connect(env).connect(out);
    this.noiseTo(out, t + 0.1, dur - 0.2, 'bandpass', 900, 0.9, 0.35); // the breath in it
  }

  /** A short voiced shout ("hey!") from p (V: his voice; none: one the place gives). */
  shout(p, V = null, vs = null) {
    return this.vocal('shout', p, V, vs);
  }

  /**
   * A vocal sound in his own voice (audio/voice.js: a shout, a scream, pain, a grunt, a cough, panting,
   * a laugh, crying, a whistle): rendered by the formant synthesiser (once per voice, state and take:
   * the cache), placed at p (null: your own, in your head) through place() (the distance, the walls, the
   * room, the voice budget), at most vocalVoices at once (a quieter one is dropped); the far ones simpler
   * (vocalLod). V: his voice (resolveVoice; none: a stranger's by where he is). vs: his state (applyState).
   * Returns { dur, gain } or null.
   */
  vocal(kind, p, V = null, vs = null, o = {}) {
    if (!this.running) return null;
    const ctx = this.ctx;
    V ??= p ? resolveVoice(null, { seed: `${Math.round(p[0] / 4)},${Math.round(p[2] / 4)}` }) : playerVoice();
    const level = (VOCAL_LEVEL[kind] ?? 0.8) * (V.loud ?? 1);
    const now = ctx.currentTime;
    this.vocalEnds = this.vocalEnds.filter((v) => v.end > now);
    const dur0 = recipeDur(vocalRecipe(kind, () => 0.5)) + 0.1;
    let out, t0, gain, dist;
    if (p) {
      const pl = this.place(p, level, dur0, { ref: 2 });
      if (!pl) return null;
      ({ out, t0, gain, dist } = pl);
    } else {
      // your own voice: no distance, no direction
      out = this.limiter;
      t0 = now;
      gain = level * 0.6;
      dist = 0;
    }
    // (your own voice always has its place: the quietest other gives way)
    const prio = p ? gain : Infinity;
    if (this.vocalEnds.length >= this.vocalVoices) {
      let q = 0;
      for (let i = 1; i < this.vocalEnds.length; i++) if (this.vocalEnds[i].gain < this.vocalEnds[q].gain) q = i;
      if (this.vocalEnds[q].gain >= prio) return null;
      this.vocalEnds.splice(q, 1);
    }
    const lod = vocalLod(dist, this.voiceDetail, this.voiceNear);
    const take = 1 + Math.floor(Math.random() * 3);
    const r = this.vocals.get(kind, V, { ...lod, state: vs ?? null, seed: take });
    const buf = ctx.createBuffer(1, r.data.length, r.sr);
    if (buf.copyToChannel) buf.copyToChannel(r.data, 0);
    else buf.getChannelData(0).set(r.data);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = this.pitch ?? 1;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(out);
    src.start(t0 + (o.delay ?? 0));
    // (WP-FACELIFE: his voice tapped for his face, before the distance's gain: his mouth by its loudness and its bands,
    // audio/voiceTap.js, read by his face while it is close: operator/faceAnim.js)
    if (V && typeof V === 'object' && typeof ctx.createAnalyser === 'function') {
      const tap = tapVoice(ctx, src);
      setVoiceTap(V, tap);
      src.onended = () => endVoiceTap(V, tap);
    }
    this.vocalEnds.push({ end: now + r.dur + (o.delay ?? 0), gain: prio });
    return { dur: r.dur, gain };
  }

  /** Breaking glass: a sharp crash and tinkling shards. */
  glass(pos) {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.15, 'highpass', 3000, 0.7, 1.0);
    for (let k = 0; k < 10; k++) this.burst(t + 0.05 + Math.random() * 0.6, 0.03, 'bandpass', 4000 + Math.random() * 5000, 6, 0.25 + Math.random() * 0.3);
    void pos;
  }

  /** The visor cracking. */
  crack() {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.12, 'highpass', 2500, 0.7, 0.9);
    this.burst(t + 0.03, 0.25, 'bandpass', 5500, 3, 0.4);
  }

  /**
   * An explosion (a grenade, a rocket, a tank bursting): the sharp crack of the shock, the
   * bang, a deep boom you feel more than hear, the rumble rolling off and its echoes, and
   * what it threw coming down. It comes as late as sound takes to get here and duller from
   * far off (the air takes the high notes). Close by it is deafening: your ears ring and
   * the rest goes quiet for a moment. Through a limiter, so it can be loud without clipping.
   */
  blast(e, lp) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (!this.boomBus) {
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = -8;
      c.knee.value = 4;
      c.ratio.value = 10;
      c.attack.value = 0.002;
      c.release.value = 0.3;
      c.connect(this.master);
      this.boomBus = c;
    }
    const d = lp ? Math.max(1, Math.hypot(e.pos[0] - lp[0], e.pos[1] - lp[1], e.pos[2] - lp[2])) : 10;
    // (through walls, under water: muffled; the air takes the highs: propagate())
    const st = this.state ?? {};
    const pr = propagate(d, { occluded: !!(lp && st.lineOfSight && d < 120 && !st.lineOfSight(lp, e.pos)), underwater: !!st.underwater });
    const size = Math.max(0.4, Math.min(3, Math.cbrt((e.energy ?? 8e5) / 8e5)));
    const k = Math.min(2.2, size * (1.6 / (1 + d / 18)));
    const far = Math.min(1, d / 400);
    const t0 = t + d / 343;
    const pan = ctx.createPanner();
    pan.panningModel = 'HRTF';
    pan.distanceModel = 'linear';
    pan.maxDistance = 1e5;
    pan.rolloffFactor = 0; // (the level is set here: k)
    if (pan.positionX) {
      pan.positionX.value = e.pos[0];
      pan.positionY.value = e.pos[1];
      pan.positionZ.value = e.pos[2];
    }
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = pr.cutoff;
    pan.connect(lpf);
    const att = ctx.createGain();
    att.gain.value = pr.lossDb > 0 ? Math.min(1, pr.gain * d) : 1; // (only the wall / water loss: k has the distance)
    lpf.connect(att).connect(this.boomBus);
    // the crack of the shock front (gone at a distance)
    if (far < 0.5) {
      this.noiseTo(pan, t0, 0.09, 'highpass', 1400, 0.7, 2.2 * k * (1 - far * 2));
      this.noiseTo(pan, t0 + 0.005, 0.45, 'bandpass', 1600 - 900 * far, 0.6, 1.6 * k);
    }
    // the body of the bang, and the boom under it
    this.noiseTo(pan, t0, 1.2 + 0.8 * size, 'lowpass', 900 - 600 * far, 0.7, 1.8 * k);
    for (const [f0, f1, lvl, dur] of [[62, 26, 2.4, 0.9], [110, 45, 1.2, 0.5]]) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(f0 * (1.1 - 0.2 * Math.min(1, size)), t0);
      o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.001, lvl * k), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * (1 + size * 0.5));
      o.connect(g).connect(pan);
      o.start(t0);
      o.stop(t0 + dur * (1 + size * 0.5) + 0.05);
    }
    // the rumble rolling off, and its echoes off walls and hills
    this.noiseTo(pan, t0 + 0.15, 2.5 + 2 * far + size, 'lowpass', 220 - 100 * far, 0.7, 1.0 * k);
    for (let n = 0; n < 3; n++) this.noiseTo(pan, t0 + 0.25 + n * 0.32 + Math.random() * 0.15, 0.5, 'bandpass', 500 - 80 * n, 0.8, 0.45 * k * 0.6 ** n);
    // what it threw coming down: grit, stones, splinters
    if (d < 60)
      for (let n = 0; n < 16; n++) this.noiseTo(pan, t0 + 0.35 + Math.random() * 1.6, 0.03 + Math.random() * 0.05, 'bandpass', 1500 + Math.random() * 4500, 3, (0.15 + Math.random() * 0.35) * k);
    // close: deafened for a moment, a ringing in the ears
    if (d < 12) {
      const deaf = Math.min(1, (12 - d) / 9) * Math.min(1, size);
      const m = this.master.gain;
      m.cancelScheduledValues(t0 + 0.05);
      m.setValueAtTime(m.value, t0 + 0.05);
      m.linearRampToValueAtTime(0.8 * (1 - 0.7 * deaf), t0 + 0.35);
      m.linearRampToValueAtTime(0.8, t0 + 0.35 + 3 * deaf);
      const o = ctx.createOscillator();
      o.frequency.value = 3600 + Math.random() * 900;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0 + 0.1);
      g.gain.exponentialRampToValueAtTime(0.06 * deaf, t0 + 0.3);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3 + 4 * deaf);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + 0.1);
      o.stop(t0 + 0.4 + 4 * deaf);
    }
  }

  /** Breathing without the mask: your own breath, no regulator (quieter, softer). */
  breatheFree(t, rate, effort) {
    const cycle = 60 / rate;
    this.burst(t, cycle * 0.35, 'bandpass', 900 + effort * 400, 0.5, 0.04 + effort * 0.08);
    this.burst(t + cycle * 0.45, cycle * 0.4, 'lowpass', 600, 0.5, 0.05 + effort * 0.09);
  }

  /**
   * The mask coming off or going on: the head harness straps (a rubbery slither), the seal of
   * the face piece against your face, the demand valve: off, the air stops with a last hiss;
   * on, a click as it connects and a breath of air as it kicks in.
   */
  maskSwap(on) {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    // straps
    this.burst(t, 0.35, 'bandpass', 2400, 2.5, 0.18);
    this.burst(t + 0.18, 0.3, 'bandpass', 3100, 2.5, 0.14);
    if (on) {
      this.thump(t + 0.5, 0.25); // the face piece onto your face
      this.burst(t + 0.55, 0.06, 'highpass', 3000, 0.7, 0.4); // the valve clicks in
      this.burst(t + 0.62, 0.7, 'bandpass', 1900, 0.9, 0.35); // the first rush of air
    } else {
      this.burst(t + 0.05, 0.05, 'highpass', 3000, 0.7, 0.35); // the valve off
      this.burst(t + 0.08, 0.9, 'bandpass', 1700, 0.9, 0.3); // the air in it hissing out
      this.burst(t + 0.4, 0.15, 'lowpass', 700, 0.8, 0.2); // the seal letting go
    }
    this.nextBreath = t + 1.1;
  }

  /** Ice giving way: a sharp crack running off, the sheet breaking up, the splash. */
  iceBreak(underYou = false, pos = null) {
    if (!this.running) return;
    if (underYou && this.iceBrokeAt && this.ctx.currentTime - this.iceBrokeAt < 0.5) return;
    this.iceBrokeAt = this.ctx.currentTime;
    const t = this.ctx.currentTime;
    const out = pos ? this.at(pos, 5) : this.master;
    this.noiseTo(out, t, 0.08, 'highpass', 3000, 0.7, 0.9);
    for (let n = 0; n < 6; n++) this.noiseTo(out, t + 0.03 + n * 0.04 + Math.random() * 0.03, 0.05, 'bandpass', 2500 + Math.random() * 3000, 4, 0.4);
    this.noiseTo(out, t + 0.15, 0.7, 'lowpass', 700, 0.7, 0.8); // the splash
  }

  /** Ice creaking and cracking under a weight: a twang that runs off through the sheet. */
  iceCreak() {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1800 + Math.random() * 1200, t);
    o.frequency.exponentialRampToValueAtTime(200 + Math.random() * 200, t + 0.35);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.45);
    this.burst(t, 0.04, 'highpass', 3500, 0.7, 0.25);
  }

  /** A cough (smoke without the mask): your own (audio/voice.js playerVoice). */
  cough() {
    return this.vocal('cough', null, playerVoice(), null);
  }

  /** Raising the rifle to the eye, or bringing it down. */
  aim(up) {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.12, 'bandpass', up ? 1300 : 1000, 2, 0.12);
    this.burst(t + 0.05, 0.04, 'highpass', 2600, 0.7, 0.1);
  }

  /**
   * A shot: the muzzle blast from the cartridge's energy (J: 5.56 mm ~1700, 7.62 ~3500, pistol
   * ~500), the supersonic crack when the round is faster than sound, the report off the walls.
   */
  shot(energy = 1700, velocity = 900, suppressed = false) {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    const G = gunshot({ energy, velocity });
    // (a suppressor, ai/attachments.js: the blast ~27 dB down, a dull cough; a supersonic round still cracks)
    const k = (G.gain / 1.6) * (suppressed ? 0.12 : 1);
    if (suppressed) this.burst(t, 0.03, 'bandpass', 1400, 0.9, 0.5 * (G.gain / 1.6));
    if (G.crack) this.burst(t, 0.05, 'highpass', 2500, 0.7, 1.1 * k);
    this.burst(t, 0.14, 'bandpass', G.cutoff / 2, 1.0, 1.0 * k);
    this.thump(t, 0.5 * k);
    this.burst(t + 0.06, 0.5, 'lowpass', 600, 0.7, 0.3 * k);
  }

  /** A gun fired by someone else, at e.pos: its report (sim/wounds.js BALLISTICS: the round's energy and speed). */
  gunReport(e) {
    const G = gunshot({ energy: e.energy ?? 1700, velocity: e.speed ?? 900 });
    // (suppressed: the report ~27 dB down, heard much less far: ai/attachments.js)
    const pl = this.place(e.pos, G.gain * 1.3 * (e.suppressed ? 0.045 : 1), 1.2, { ref: 3 });
    if (!pl) return;
    const k = pl.gain;
    // the muzzle blast: a sharp broadband crack near, a duller boom far (the air takes the highs: place's lowpass)
    this.noiseTo(pl.out, pl.t0, 0.035, 'highpass', 2000, 0.7, 0.9 * k);
    this.noiseTo(pl.out, pl.t0, 0.16, 'bandpass', G.cutoff / 2, 0.9, 1.0 * k);
    this.noiseTo(pl.out, pl.t0 + 0.01, 0.45, 'lowpass', G.boom * 5, 0.7, 0.55 * k);
  }

  /** A round going past the listener (audio/physics.js bulletPass): the crack, a whizz, a ricochet's whine. */
  bulletBy(e) {
    const lp = this.state?.listener?.pos;
    if (!lp || e.by === 'player') return;
    if (e.by === 'ricochet') return this.whine(e, lp);
    const B = bulletPass({ from: e.pos, end: e.end, speed: e.speed ?? 900, listener: lp });
    if (!B) return;
    const pl = this.place(B.at, B.gain, 0.6, { ref: 60, noDelay: true });
    if (!pl) return;
    const t0 = this.ctx.currentTime;
    if (B.supersonic) {
      // the shock wave: a snap, sharper the nearer, and the air rushing after it
      this.noiseTo(pl.out, t0 + B.tCrack, 0.01, 'highpass', 3500, 0.7, 1.2 * pl.gain);
      this.noiseTo(pl.out, t0 + B.tCrack + 0.004, 0.03, 'bandpass', 1400, 1.2, 0.5 * pl.gain);
      if (B.dmin < 1.5) this.noiseTo(pl.out, t0 + B.tCrack, 0.12, 'lowpass', 900, 0.7, 0.4 * pl.gain);
    } else {
      // a subsonic round: a whizz, higher as it comes, lower as it goes
      this.noiseTo(pl.out, t0 + B.tWhizz - 0.06, 0.08, 'bandpass', 1800, 5, 0.6 * pl.gain);
      this.noiseTo(pl.out, t0 + B.tWhizz + 0.02, 0.12, 'bandpass', 1000, 5, 0.6 * pl.gain);
    }
  }

  /**
   * A ricochet going off (audio/physics.js ricochetWhine): the tumbling round's tone, its pitch
   * through the Doppler curve of its way past you (up as it comes, sliding down as it passes),
   * a sawtooth through a resonant band-pass that follows it, with a breathy noise under it.
   */
  whine(e, lp) {
    const W = ricochetWhine({ from: e.pos, end: e.end, speed: e.speed ?? 500, listener: lp });
    if (!W) return;
    const pl = this.place(W.at, W.gain, W.dur + 0.1, { ref: 30, noDelay: true });
    if (!pl) return;
    const ctx = this.ctx;
    const at = ctx.currentTime + W.t0;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 6;
    const [, f0] = W.curve[0];
    o.frequency.setValueAtTime(f0, at);
    bp.frequency.setValueAtTime(f0, at);
    for (const [t, f] of W.curve.slice(1)) {
      o.frequency.exponentialRampToValueAtTime(Math.max(60, f), at + Math.max(0.005, t));
      bp.frequency.exponentialRampToValueAtTime(Math.max(60, f), at + Math.max(0.005, t));
    }
    // (a wobble at the tumble's rate)
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 35 + Math.random() * 30;
    const lg = ctx.createGain();
    lg.gain.value = f0 * 0.02;
    lfo.connect(lg).connect(o.frequency);
    const g = ctx.createGain();
    const end = at + W.dur + 0.15;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.002, 0.35 * pl.gain), at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    o.connect(bp).connect(g).connect(pl.out);
    o.start(at);
    o.stop(end + 0.05);
    lfo.start(at);
    lfo.stop(end + 0.05);
    this.noiseTo(pl.out, at, W.dur + 0.1, 'bandpass', f0, 3, 0.12 * pl.gain);
  }

  /**
   * A round striking something (sim/wounds.js bulletHole; audio/physics.js bulletStrike): steel
   * pings and clangs (a ricochet rings higher), concrete cracks and patters, wood thuds, earth
   * thumps, water plops, glass shatters.
   */
  bulletImpact(e) {
    const cls = e.cls ?? (e.surface === 'metal' ? 'steel' : e.surface === 'stone' ? 'concrete' : e.surface === 'wood' ? 'wood' : e.surface === 'glass' ? 'glass' : 'earth');
    const S = bulletStrike(cls, e.energy ?? 1700, e.outcome ?? (e.ricochet ? 'ricochet' : 'embed'));
    const pl = this.place(e.pos, 0.8, S.ping ? S.ping.decay + 0.2 : 0.4, { ref: 2 });
    if (!pl) return S;
    const k = pl.gain;
    const t = pl.t0;
    for (const m of [S.ping, S.clang]) if (m) this.ring(pl.out, t, m.f, m.decay, m.level * k);
    if (S.crack) this.noiseTo(pl.out, t, S.crack.dur, 'bandpass', S.crack.f, 1.2, S.crack.level * k);
    if (S.thud) this.ring(pl.out, t, S.thud.f, S.thud.dur, S.thud.level * k, 'sine');
    if (S.plop) {
      this.ring(pl.out, t, S.plop.f, S.plop.dur, S.plop.level * k, 'sine', S.plop.f * 1.8);
      this.noiseTo(pl.out, t + 0.01, 0.25, 'highpass', 2500, 0.7, 0.2 * k);
    }
    for (let n = 0; n < S.patter; n++) this.noiseTo(pl.out, t + 0.05 + Math.random() * 0.4, 0.015, 'bandpass', 2500 + Math.random() * 3000, 4, (0.08 + Math.random() * 0.08) * k);
    if (S.shatter) this.shardsLanding(e.pos);
    return S;
  }

  /** A struck mode: a tone at f Hz dying away over `decay` s (glide: where its pitch goes, a drop's rising plop). */
  ring(out, t, f, decay, level, type = 'triangle', glide = null) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + decay + 0.05);
  }

  /** Shards of glass landing after a pane breaks: a tinkle over a second or so. */
  shardsLanding(p) {
    const pl = this.place(p, 0.5, 1.6, { ref: 2 });
    if (!pl) return;
    for (let n = 0; n < 14; n++) this.noiseTo(pl.out, pl.t0 + 0.25 + Math.random() * 1.2, 0.02 + Math.random() * 0.03, 'bandpass', 3500 + Math.random() * 4500, 8, (0.15 + Math.random() * 0.25) * pl.gain);
  }

  /**
   * Aboard and by a frigate (PLAN3 BN): while her men heave at the capstan with the fiddler on its
   * head (src/ai/crews/crew.js), the chanty sung to his fiddle, a note at a time at the capstan, at the
   * heave's tempo (faster as the capstan turns faster); a kraken gripping a ship groans now and then.
   */
  updateSea(w, t) {
    for (const F of w.frigates ?? []) {
      const cap = F.ship?.capstan;
      const fid = F.crew?.tasks?.some?.((T) => T.fiddler && !T.done);
      if (!cap || !fid || Math.abs(cap.rate ?? 0) < 0.02) {
        if (F._chanty) F._chanty = null;
        continue;
      }
      const S = (F._chanty ??= { beat: 0, last: t, i: -1 });
      // (a beat ~0.5 s: two heaves a bar; the tune keeps to the men)
      const bps = Math.min(2.6, 1.6 + Math.abs(cap.rate) * 1.5);
      S.beat += Math.max(0, Math.min(0.2, t - S.last)) * bps;
      S.last = t;
      const N = chantyAt(S.beat);
      if (N.i === S.i && N.start === S.start) continue;
      S.i = N.i;
      S.start = N.start;
      const at = cap.def?.at && F.ship.toWorld ? F.ship.toWorld(cap.def.at) : null;
      const pl = at ? this.place([at[0], at[1] + 1.5, at[2]], 0.9, N.len / bps + 0.2, { ref: 6 }) : null;
      if (pl) chantyNote(this.ctx, pl.out, pl.t0, N.midi, N.len / bps, { level: 0.35 * pl.gain });
    }
    for (const K of w.krakens ?? []) {
      if (!(K.state === 'seize' || K.state === 'crush' || K.state === 'drag' || K.state === 'surfaced')) continue;
      K._groanT = (K._groanT ?? t + 4);
      if (t < K._groanT) continue;
      K._groanT = t + 6 + Math.random() * 8;
      this.krakenEvent({ pos: K.p, kind: K.state === 'surfaced' ? 'surfaced' : 'seized' });
    }
  }

  /** The kraken (sim/kraken.js events): its roar breaking the surface, its groan as it grips and drags, its shriek hurt, the timbers it cracks. */
  krakenEvent(e) {
    const voice = { surfaced: 'roar', submerged: 'roar', seized: 'groan', draggedUnder: 'groan', flinched: 'shriek', fled: 'shriek' }[e.kind];
    const crack = e.kind === 'mastSnapped' || e.kind === 'crack';
    if (!voice && !crack) return;
    const pl = this.place(e.pos, voice ? 2.2 : 1.4, voice ? 5 : 2, { ref: 25 });
    if (!pl) return;
    if (voice) krakenRoar(this.ctx, pl.out, pl.t0, voice, pl.gain);
    if (crack || e.kind === 'draggedUnder') timberCrack(this.ctx, pl.out, pl.t0 + (crack ? 0 : 0.8), 0.8 * pl.gain, true);
  }

  /**
   * Hail (PLAN3 BQ): the stones striking round you, as many a second as fall within ~7 m (at most
   * ~90 heard), each a knock of what it strikes there (audio/physics.js hailKnock: sheet metal
   * pings, tiles click, glass tinks, turf thuds): a drumming that is the roof over you when you
   * are under one.
   */
  updateHail(w, t) {
    const H = w.hailNow;
    const lp = this.state?.listener?.pos;
    if (!H || !(H.rate > 0) || !lp) return;
    const st = H.stone ?? hailstone(H.size);
    const flux = H.rate / 3600 / st.m;
    const per = Math.min(90, flux * Math.PI * 49);
    const dt = Math.min(0.1, Math.max(0, t - (this.hailT ?? t)));
    this.hailT = t;
    this.hailAcc = (this.hailAcc ?? 0) + per * dt;
    const h = w.h;
    while (this.hailAcc >= 1) {
      this.hailAcc -= 1;
      const a = Math.random() * Math.PI * 2, d = 0.5 + 6.5 * Math.sqrt(Math.random());
      const x = lp[0] + Math.cos(a) * d, z = lp[2] + Math.sin(a) * d;
      const cx = Math.floor(x / h), cz = Math.floor(z / h);
      let y = 0, name = null, dens = 1000;
      if (cx >= 0 && cz >= 0 && cx < w.nx && cz < w.nz) {
        const top = w.colTop?.[cx + w.nx * cz] ?? -1;
        if (top >= 0) {
          const M = MATERIALS[w.mat[w.idx(cx, top, cz)]];
          name = M?.name;
          dens = M?.density ?? 1000;
          y = (top + 1) * h;
        }
      }
      const K = hailKnock(hailSurface(name, dens), st.E * (0.4 + 1.2 * Math.random()), st.D);
      const pl = this.place([x, y, z], K.level, K.ring ? K.ring.decay + 0.05 : K.dur + 0.05, { ref: 2, noDelay: true });
      if (!pl) continue;
      const t0 = pl.t0 + Math.random() * 0.03;
      this.noiseTo(pl.out, t0, K.dur, 'bandpass', K.f, 1.5, pl.gain);
      if (K.ring) this.ring(pl.out, t0, K.ring.f * (0.9 + 0.2 * Math.random()), K.ring.decay, pl.gain * 0.5);
    }
  }

  /** A hailstone that did something (sim/hail.js 'hailImpact'): a pane breaking, a tile cracking, a dent, ice bursting. */
  hailImpact(e) {
    if (e.outcome === 'break' || e.outcome === 'burst' || e.outcome === 'shattered') {
      // as a strike that breaks it (the glass's shatter, the tile's crack)
      return this.bulletImpact({ ...e, energy: Math.max(300, e.energy * 40), outcome: e.cls === 'glass' ? 'shatter' : 'embed' });
    }
    const K = hailKnock(hailSurface(e.material, e.cls === 'steel' || e.cls === 'metal' ? 7800 : 1000), e.energy, e.size ?? 0.05);
    const pl = this.place(e.pos, K.level * 1.5, K.ring ? K.ring.decay + 0.05 : 0.1, { ref: 2 });
    if (!pl) return;
    this.noiseTo(pl.out, pl.t0, K.dur * 1.5, 'bandpass', K.f, 1.2, pl.gain);
    if (K.ring) this.ring(pl.out, pl.t0, K.ring.f, K.ring.decay * 1.4, pl.gain * 0.7);
  }

  thump(t, level) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, level), t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.25);
  }
}
