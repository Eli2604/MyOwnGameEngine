import { sceneSound } from './sceneSound.js';
import { bed, gull, creak, thunder, broadside, krakenRoar, timberCrack, babble, pawl, noise } from './seaVoices.js';

/**
 * The intro movie's sound (PLAN3 phase BN; cinema/filmPlayer.js): its own Web Audio context
 * (the walk-through's soundscape is not running in the film), the ambience of each beat (beds
 * crossfaded at the cuts, one-shots at random intervals: INTRO_AMBIENCE), what happens in the
 * world it is filming (the running place's events: the guns, the kraken, the lightning, round
 * shot striking) and a voice's babble under each line of the dialogue. All synthesised
 * (audio/seaVoices.js).
 *
 *   const S = new IntroSound()     S.start()  (on the click that plays the film; resumed on a key or a click)
 *   S.update(dt, beatId, events)   each frame
 *   S.line(L)                      a line shown ({ who, name, text })
 *   S.stop()
 */

/** Each beat's ambience: its beds (kind → level) and its one-shots (kind → [min, max] s between). */
export const INTRO_AMBIENCE = {
  dock: { beds: { harbour: 1, wind: 0.5 }, every: { gull: [2.5, 6], creak: [2, 5], rope: [5, 10] } },
  departure: { beds: { sea: 0.9, wind: 0.8 }, every: { gull: [5, 11], creak: [2, 4], pawl: [6, 12] } },
  night: { beds: { storm: 1, gale: 1, rain: 1 }, every: { thunder: [6, 14], creak: [1.2, 3] } },
  pirates: { beds: { sea: 1, gale: 0.6, rain: 0.4 }, every: { creak: [1.5, 3.5], distantGuns: [9, 16] } },
  kraken: { beds: { storm: 1, gale: 0.8, rain: 0.7 }, every: { creak: [1, 2.5], groan: [7, 13], thunder: [10, 20] } },
  wreck: { beds: { surf: 1, wind: 0.7, rain: 0.3 }, every: { creak: [4, 9] } },
  morning: { beds: { surf: 0.8, wind: 0.35 }, every: { gull: [3, 7] } },
};

/**
 * The office movie's (its scene file's film, public/examples/scenes/officeMovie/): rain on the motorway and the car park, the hum of
 * the building inside; its events: rounds fired (a short crack), the charge and the blasts, glass.
 */
export const OFFICE_AMBIENCE = {
  motorway: { beds: { rain: 1, wind: 0.6, storm: 0.35 }, every: {} },
  arrival: { beds: { rain: 0.9, wind: 0.4 }, every: {} },
  heliCall: { beds: { rain: 0.8, wind: 0.4 }, every: {} },
  roof: { beds: { rain: 0.9, wind: 0.7 }, every: {} },
  upstairs: { beds: { rain: 0.25, harbour: 0.3 }, every: {} },
  carPark: { beds: { rain: 0.9, wind: 0.4 }, every: {} },
  lab: { beds: { harbour: 0.4, rain: 0.15 }, every: {} },
};
/** What an event of the office film sounds as. */
export function officeEventSound(e) {
  if (!e) return null;
  if (e.type === 'shot') return 'shot';
  if (e.type === 'explosion' || e.type === 'breach') return 'thunderNear';
  if (e.type === 'glass' || e.type === 'windowGo') return 'glass';
  return null;
}

/** What an event of the world being filmed sounds as: the kind of one-shot (null: nothing). */
export function introEventSound(e) {
  if (!e) return null;
  if (e.type === 'cannon') return 'gun';
  if (e.type === 'lightning' || (e.type === 'explosion' && e.name === 'lightning')) return 'thunderNear';
  if (e.type === 'roundShot') return 'crack';
  if (e.type === 'kraken') return { crack: 'crack', surfaced: 'roar', seized: 'groan', flinched: 'shriek', mastSnapped: 'crackBig', draggedUnder: 'groan', submerged: 'roar', fled: 'shriek' }[e.kind] ?? null;
  return null;
}

export class IntroSound {
  constructor({ Ctx = null, ambience = INTRO_AMBIENCE, eventSound = introEventSound } = {}) {
    this.Ctx = Ctx;
    this.ambience = ambience;
    this.eventSound = eventSound;
    this.ctx = null;
    this.beds = new Map();
    this.beat = null;
    this.next = {};
    this.made = 0;
  }

  start() {
    if (this.ctx) return this;
    const AC = this.Ctx ?? (typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null);
    if (!AC) return this;
    try {
      this.ctx = new AC();
      // (the scene's: stopped and let go when it is left, audio/sceneSound.js)
      sceneSound.context(this.ctx, 'intro', { close: true });
      sceneSound.own('intro', { dispose: () => this.stop() });
    } catch {
      return this;
    }
    this.out = this.ctx.createGain();
    this.out.gain.value = 0.8;
    // (a gentle limiter: a broadside and a roar on top of a gale)
    const comp = this.ctx.createDynamicsCompressor?.();
    if (comp) this.out.connect(comp).connect(this.ctx.destination);
    else this.out.connect(this.ctx.destination);
    // (a browser starts a context suspended until the page is used: the first key or click resumes it)
    if (typeof window !== 'undefined') {
      this.resume = () => this.ctx?.state === 'suspended' && this.ctx.resume?.();
      window.addEventListener('keydown', this.resume);
      window.addEventListener('pointerdown', this.resume);
    }
    return this;
  }

  /** Each frame: the beat's beds (crossfaded at a cut), its one-shots when they are due, the world's events. */
  update(dt, beatId, events = []) {
    const ctx = this.ctx;
    if (!ctx) return;
    const A = this.ambience[beatId];
    if (beatId !== this.beat) {
      this.beat = beatId;
      const want = A?.beds ?? {};
      for (const [k, b] of this.beds) if (!(k in want)) (b.stop(), this.beds.delete(k));
      for (const [k, lv] of Object.entries(want)) {
        const b = this.beds.get(k);
        if (b) b.gain.setTargetAtTime(b.level / (b.lv ?? 1) * lv, ctx.currentTime, 0.8);
        else {
          const nb = bed(ctx, this.out, k, lv);
          nb.lv = lv;
          this.beds.set(k, nb);
        }
      }
      this.next = {};
      for (const [k, [a]] of Object.entries(A?.every ?? {})) this.next[k] = a * Math.random();
    }
    if (A) {
      for (const [k, [a, b]] of Object.entries(A.every)) {
        this.next[k] -= dt;
        if (this.next[k] > 0) continue;
        this.next[k] = a + Math.random() * (b - a);
        this.play(k);
      }
    }
    for (const e of events) {
      const k = this.eventSound(e);
      if (k) this.play(k, e);
    }
  }

  /** A one-shot by its kind. */
  play(kind, e = null) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    const o = this.out;
    this.made++;
    switch (kind) {
      case 'shot':
        return noise(ctx, o, t, 0.09, 'bandpass', 1500 + Math.random() * 900, 0.8, 0.35, 0.002);
      case 'glass':
        return noise(ctx, o, t, 0.35, 'highpass', 4200, 0.7, 0.18, 0.003);
      case 'gull':
        return gull(ctx, o, t, 0.12 + Math.random() * 0.12);
      case 'creak':
        return creak(ctx, o, t, 0.08 + Math.random() * 0.1);
      case 'rope':
        return noise(ctx, o, t, 0.4, 'bandpass', 1400, 3, 0.05, 0.1);
      case 'pawl':
        return pawl(ctx, o, t, 0.12, 2 + Math.floor(Math.random() * 3));
      case 'thunder':
        return thunder(ctx, o, t, 1500 + Math.random() * 3000, 0.7);
      case 'thunderNear':
        return thunder(ctx, o, t, 300 + Math.random() * 400, 0.9);
      case 'distantGuns':
        return broadside(ctx, o, t, 3 + Math.floor(Math.random() * 4), 0.35, 2500);
      case 'gun':
        return broadside(ctx, o, t, 1, 0.7, 400);
      case 'roar':
        return krakenRoar(ctx, o, t, 'roar', 0.9);
      case 'groan':
        return krakenRoar(ctx, o, t, 'groan', 0.7);
      case 'shriek':
        return krakenRoar(ctx, o, t, 'shriek', 0.8);
      case 'crack':
        return timberCrack(ctx, o, t, 0.6);
      case 'crackBig':
        return timberCrack(ctx, o, t, 0.9, true);
    }
    void e;
  }

  /** A line of the film: a voice's babble as long as it (lower for the men, by who says it). */
  line(L) {
    if (!this.ctx || !L?.text) return;
    let h = 0;
    for (const ch of String(L.name ?? L.who ?? '')) h = (h * 31 + ch.charCodeAt(0)) | 0;
    const pitch = /captain|master|bosun|man|you/i.test(`${L.name} ${L.who}`) ? 95 + (Math.abs(h) % 40) : 110 + (Math.abs(h) % 110);
    babble(this.ctx, this.out, this.ctx.currentTime + 0.05, L.text, { pitch, level: 0.09 });
  }

  stop() {
    if (!this.ctx) return;
    for (const b of this.beds.values()) b.stop();
    this.beds.clear();
    sceneSound.disown('intro');
    if (this.resume && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.resume);
      window.removeEventListener('pointerdown', this.resume);
    }
    const ctx = this.ctx;
    this.out.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.5);
    setTimeout(() => ctx.close?.(), 3000);
    this.ctx = null;
  }
}
