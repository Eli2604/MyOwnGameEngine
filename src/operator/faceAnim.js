/**
 * What a face does (the rig that moves it: faceRig.js): blinks, the eyes' gaze, the brows, the
 * mouth with speech, expressions by what its owner is going through. Pure logic (no three.js).
 *
 *  - Speech: a line's text → visemes (visemesOf: mouth shapes from its letters, English spelling
 *    read roughly: vowels open or round the mouth, m/b/p close it, f/v bring the lip to the teeth,
 *    commas and full stops pause), timed over the line's duration (lipTrack), sampled per frame
 *    (mouthAt). No sound is needed, and none is analysed.
 *  - Expressions: calm, strain, fear, pain, anger, shout, dead: a pose each (EXPRESSIONS); which
 *    one from the owner's state (expressionOf: dead, hurt, shouting, suppressed / afraid, firing /
 *    straining, angry); an agent's state read off the simulation's fields (faceStateOf).
 *  - Level of detail (faceLod): 2 near the camera (everything), 1 further out (blinks only), 0
 *    beyond (nothing moves, no cost per frame). The distances come from the quality tier
 *    (render/quality.js faceNear, faceFar) and shrink with the field of view (a long lens brings
 *    a face near: a cinema close-up); a face held in a close-up is always 2.
 *  - FaceAnim: one face's state; update(dt, level) writes its pose (twelve numbers, faceRig.js).
 *
 * faceView: the camera and the tier's distances, set once a frame by the view (render/view.js);
 * every figure reads its level from it (operator/rig.js OperatorFigure.update).
 */
// (an agent's statuses, defined once: story/agentStatus.js: dead, down, asleep, alerted, fled, joined, alive;
// faceStateOf reads them there, so a sleeping or down man's face is the rig's 'asleep' / pain, as the Story counts him)
import { statusOf } from '../story/agentStatus.js';

/** Mouth shapes: jaw 0..1 open, wide -1 pursed .. 1 spread, lipUp 0..1 the upper lip raised; w how long it is held. */
export const VISEMES = {
  rest: { jaw: 0, wide: 0, lipUp: 0, w: 1 },
  AA: { jaw: 0.6, wide: 0.15, lipUp: 0.15, w: 1.15 }, // father, hat
  EH: { jaw: 0.38, wide: 0.4, lipUp: 0.2, w: 1 }, // bed
  EE: { jaw: 0.18, wide: 0.8, lipUp: 0.3, w: 1 }, // see
  IH: { jaw: 0.26, wide: 0.45, lipUp: 0.2, w: 0.9 }, // sit
  OH: { jaw: 0.5, wide: -0.55, lipUp: 0, w: 1.1 }, // go
  OO: { jaw: 0.2, wide: -1, lipUp: 0, w: 1 }, // you, w
  UH: { jaw: 0.3, wide: -0.1, lipUp: 0.05, w: 0.85 }, // but, the
  MBP: { jaw: 0, wide: -0.1, lipUp: 0, w: 0.7 }, // lips shut
  FV: { jaw: 0.07, wide: 0.15, lipUp: 0.55, w: 0.65 }, // lower lip to the teeth
  TH: { jaw: 0.16, wide: 0.2, lipUp: 0.3, w: 0.6 },
  L: { jaw: 0.28, wide: 0.15, lipUp: 0.2, w: 0.55 },
  S: { jaw: 0.06, wide: 0.5, lipUp: 0.4, w: 0.6 }, // s, z: teeth together
  CH: { jaw: 0.14, wide: -0.5, lipUp: 0.3, w: 0.6 }, // sh, ch, j
  R: { jaw: 0.18, wide: -0.35, lipUp: 0.1, w: 0.55 },
  D: { jaw: 0.16, wide: 0.12, lipUp: 0.15, w: 0.5 }, // d, t, n, k, g, h
};
const DIGRAPH = { th: 'TH', sh: 'CH', ch: 'CH', ph: 'FV', wh: 'OO', oo: 'OO', ou: 'OH', ow: 'OH', ee: 'EE', ea: 'EE', ie: 'EE', ai: 'EH', ay: 'EH', ei: 'EH', oa: 'OH', au: 'AA', aw: 'AA', oi: 'OH', oy: 'OH', ck: 'D', ng: 'D', qu: 'OO' };
const LETTER = { a: 'AA', e: 'EH', i: 'IH', o: 'OH', u: 'UH', y: 'IH', m: 'MBP', b: 'MBP', p: 'MBP', f: 'FV', v: 'FV', l: 'L', s: 'S', z: 'S', x: 'S', c: 'D', j: 'CH', r: 'R', w: 'OO', d: 'D', t: 'D', n: 'D', k: 'D', g: 'D', q: 'D', h: null };
const VOWEL = { AA: 1, EH: 1, EE: 1, IH: 1, OH: 1, OO: 1, UH: 1 };

/**
 * A line's mouth shapes: [{ v, w, loud }] (v a VISEMES key; w its share of time; loud: in a
 * sentence that ends in '!'). Pauses ('rest') at commas (short) and at a sentence's end (long).
 */
export function visemesOf(text) {
  const out = [];
  const s = String(text ?? '').toLowerCase();
  // (which sentences are shouted: those ending in '!')
  const loudAt = [];
  let from = 0;
  for (let i = 0; i <= s.length; i++)
    if (i === s.length || '.!?…'.includes(s[i])) {
      const loud = s[i] === '!';
      for (let k = from; k <= i; k++) loudAt[k] = loud;
      from = i + 1;
    }
  const push = (v, w, i) => {
    const last = out.at(-1);
    if (last && last.v === v) last.w += w * 0.5; // (a doubled letter: held a little, not said twice)
    else out.push({ v, w, loud: !!loudAt[i] });
  };
  const isL = (c) => c >= 'a' && c <= 'z';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (!isL(c)) {
      if (c >= '0' && c <= '9') push('EH', 1, i);
      else if (',;:—–'.includes(c)) push('rest', 1.6, i);
      else if ('.!?…'.includes(c)) push('rest', 3.2, i);
      continue;
    }
    const two = c + (s[i + 1] ?? '');
    const end = !isL(s[i + 1] ?? ' ');
    const start = i === 0 || !isL(s[i - 1]);
    if (DIGRAPH[two]) {
      push(DIGRAPH[two], VISEMES[DIGRAPH[two]].w, i);
      i++;
      continue;
    }
    // a silent e at a word's end: after a consonant, in a word with a vowel before it (make; not the, he)
    if (c === 'e' && end && !start && !'aeiou'.includes(s[i - 1])) {
      let k = i - 2, vowel = false;
      for (; k >= 0 && isL(s[k]); k--) if ('aeiouy'.includes(s[k])) vowel = true;
      if (vowel) continue;
    }
    // c before e, i, y: soft
    const v = c === 'c' && 'eiy'.includes(s[i + 1] ?? ' ') ? 'S' : c === 'y' && end && !start ? 'EE' : LETTER[c];
    if (v) push(v, VISEMES[v].w, i);
  }
  while (out.length && out.at(-1).v === 'rest') out.pop();
  return out;
}

/** How long a line takes to say (s) when no duration is given: about fourteen shapes a second. */
export function speechDuration(text) {
  const V = visemesOf(text);
  return Math.max(0.6, V.reduce((a, x) => a + x.w, 0) * 0.075);
}

/**
 * A line's track over its duration: { dur, keys: [{ t (its middle, s), v, loud }] }, the visemes'
 * shares scaled to fit; the mouth closed before the first and after the last.
 */
export function lipTrack(text, dur = null) {
  const V = visemesOf(text);
  const total = V.reduce((a, x) => a + x.w, 0);
  const D = dur ?? speechDuration(text);
  const keys = [];
  let t = 0;
  const k = total > 0 ? (D * 0.96) / total : 0;
  for (const x of V) {
    keys.push({ t: t + x.w * k * 0.5, v: x.v, loud: x.loud });
    t += x.w * k;
  }
  return { dur: D, keys, text: String(text ?? '') };
}

const smooth = (t) => t * t * (3 - 2 * t);
/** The mouth at time t of a track → out { jaw, wide, lipUp, on } (on: speaking now). */
export function mouthAt(track, t, out = {}) {
  out.jaw = out.wide = out.lipUp = 0;
  out.on = false;
  const K = track?.keys;
  if (!K || !K.length || t < 0 || t > track.dur) return out;
  out.on = true;
  // (the keys on either side of t: found from where the last call left off)
  let i = track.at ?? 0;
  if (i >= K.length || K[i].t > t) i = 0;
  while (i + 1 < K.length && K[i + 1].t <= t) i++;
  track.at = i;
  const a = K[i].t <= t ? K[i] : null, b = K[i].t <= t ? K[i + 1] ?? null : K[i];
  const A = a ? VISEMES[a.v] : VISEMES.rest, B = b ? VISEMES[b.v] : VISEMES.rest;
  const ta = a ? a.t : Math.max(0, K[0].t - 0.09), tb = b ? b.t : Math.min(track.dur, K.at(-1).t + 0.12);
  const u = tb > ta ? smooth(Math.max(0, Math.min(1, (t - ta) / (tb - ta)))) : 1;
  const la = a?.loud ? 1.3 : 1, lb = b?.loud ? 1.3 : 1;
  out.jaw = Math.min(1, A.jaw * la + (B.jaw * lb - A.jaw * la) * u);
  out.wide = A.wide + (B.wide - A.wide) * u;
  out.lipUp = A.lipUp + (B.lipUp - A.lipUp) * u;
  return out;
}

/** Expressions: a pose each (faceRig.js: lid < 0 wide-eyed). */
export const EXPRESSIONS = {
  calm: { jaw: 0, wide: 0, lipUp: 0, corner: 0, browIn: 0, browOut: 0, lid: 0, squint: 0 },
  strain: { jaw: 0.05, wide: 0.35, lipUp: 0.3, corner: -0.25, browIn: -0.7, browOut: -0.2, lid: 0.15, squint: 0.6 },
  fear: { jaw: 0.25, wide: 0.2, lipUp: 0.1, corner: -0.45, browIn: 0.9, browOut: 0.5, lid: -0.9, squint: 0 },
  pain: { jaw: 0.32, wide: 0.6, lipUp: 0.8, corner: -0.5, browIn: -1, browOut: -0.3, lid: 0.72, squint: 1 },
  anger: { jaw: 0.08, wide: 0.1, lipUp: 0.5, corner: -0.55, browIn: -1, browOut: 0.25, lid: 0.1, squint: 0.4 },
  shout: { jaw: 0.9, wide: 0.2, lipUp: 0.6, corner: -0.1, browIn: -0.5, browOut: 0.3, lid: -0.2, squint: 0.2 },
  dead: { jaw: 0.42, wide: 0, lipUp: 0, corner: -0.1, browIn: 0, browOut: 0, lid: 0.55, squint: 0 },
  // (asleep: the statuses' asleep (story/agentStatus.js statusOf): the lids shut, the jaw slack but shut, at rest)
  asleep: { jaw: 0.04, wide: 0, lipUp: 0, corner: 0, browIn: 0.05, browOut: 0, lid: 0.92, squint: 0.12 },
  // (PLAN3 ET, the face's muscles: joy the zygomaticus pulling the corners up and back and the orbicularis raising
  // the cheeks under the eyes (a true smile's squint); surprise the frontalis raising the brows, the lids wide, the
  // jaw dropped; disgust the levator labii raising the upper lip and wrinkling the nose, the corners down, the brows
  // drawn down; their nostrils and flush in FACE_LIFE)
  joy: { jaw: 0.12, wide: 0.55, lipUp: 0.25, corner: 1, browIn: 0.15, browOut: 0.2, lid: 0.18, squint: 0.75 },
  surprise: { jaw: 0.55, wide: -0.2, lipUp: 0.1, corner: 0, browIn: 1, browOut: 1, lid: -1, squint: 0 },
  disgust: { jaw: 0.08, wide: 0.2, lipUp: 1, corner: -0.6, browIn: -0.8, browOut: -0.3, lid: 0.25, squint: 0.7 },
  // (the great apes' and the monkeys' own: render/apeFace.js) the threat: the lips drawn back off
  // bared teeth, the brows down; the pant-hoot: the lips pushed out in a funnel; alert: brows up,
  // eyes wide; content (grooming, being groomed): the lids heavy
  threat: { jaw: 0.6, wide: 0.9, lipUp: 1, corner: -0.3, browIn: -1, browOut: -0.3, lid: -0.15, squint: 0.35 },
  hoot: { jaw: 0.35, wide: -1, lipUp: 0.1, corner: 0, browIn: 0.5, browOut: 0.4, lid: -0.1, squint: 0 },
  alert: { jaw: 0, wide: 0, lipUp: 0, corner: 0, browIn: 0.6, browOut: 0.5, lid: -0.25, squint: 0 },
  content: { jaw: 0.02, wide: 0, lipUp: 0, corner: 0.1, browIn: 0.1, browOut: 0, lid: 0.22, squint: 0.2 },
};
const EKEYS = ['jaw', 'wide', 'lipUp', 'corner', 'browIn', 'browOut', 'lid', 'squint'];

/**
 * The expression for a state { dead, asleep, hurt, shouting, suppressed, afraid, firing, straining, angry,
 * talking } (each true or 0..1): the worst first (dead, then asleep: a sleeping face shows neither pain nor
 * fear). Talking has no face of its own (the lips move
 * over whichever it is).
 */
export function expressionOf(s = {}) {
  if (s.dead) return 'dead';
  // (one the scene or a script sets: e.expression)
  if (s.expression && EXPRESSIONS[s.expression]) return s.expression;
  if (s.asleep) return 'asleep';
  if (s.hurt) return 'pain';
  if (s.shouting) return 'shout';
  if (s.suppressed || s.afraid) return 'fear';
  if (s.surprised) return 'surprise';
  if (s.disgusted) return 'disgust';
  if (s.angry) return 'anger';
  if (s.firing || s.straining) return 'strain';
  if (s.joy) return 'joy';
  return 'calm';
}

/**
 * What the face does besides its pose (PLAN3 ET): per expression the nostrils' flare (effort, anger, fear, disgust's
 * wrinkle) and the flush of the cheeks (effort, anger, a shout, joy); 0..1.
 */
export const FACE_LIFE = {
  calm: { flare: 0, flush: 0 }, strain: { flare: 0.7, flush: 0.5 }, fear: { flare: 0.55, flush: -0.3 }, pain: { flare: 0.5, flush: 0.2 },
  anger: { flare: 0.8, flush: 0.6 }, shout: { flare: 0.6, flush: 0.5 }, dead: { flare: 0, flush: -0.5 }, joy: { flare: 0.15, flush: 0.35 },
  surprise: { flare: 0.3, flush: 0 }, disgust: { flare: 0.9, flush: 0.1 }, asleep: { flare: 0.05, flush: -0.2 },
};

/**
 * The life in a face besides its pose, off the agent (PLAN3 ET; FaceAnim.setLife): { tears (0..1: crying, tear
 * gas, smoke or grit in the eyes), red (the eyes reddened: the same, a blow to the head, strain), flush (effort and
 * heat: his body's warmth, sim/bodyWeather.js heat), blindL, blindR (an eye blind: 1 clouded, 2 scarred; his looks'
 * blindEye 'left', 'right', 'both', blindKind), freckles (his looks', 0..1), goose (0..1: fear; the cold is the
 * body's weather's: operator/rig.js) }.
 */
export function lifeOf(e, time = 0) {
  if (!e) return {};
  const recent = (t, d) => t != null && time - t >= 0 && time - t < d;
  const gas = Math.max(0, Math.min(1, ((e.gasK ?? 1) - 1) / 1.5));
  const grit = Math.max(0, Math.min(1, e.dull?.eyes ?? e.senses?.eyes ?? 0));
  const smoke = Math.max(0, Math.min(1, e.smokeEyes ?? 0));
  const crying = e.crying ? 1 : e.mood === 'sad' ? 0.6 : 0;
  const eyes = Math.max(gas, grit * 0.8, smoke * 0.7);
  const L = e.looks ?? {};
  const side = L.blindEye ?? null, kind = L.blindKind === 'scarred' ? 2 : 1;
  const heat = e.bw?.heat ?? e.weather?.heat ?? 0;
  const afraid = !!(e.suppressed || e.pinned || e.panic || e.fear || e.state === 'flee' || e.expression === 'fear');
  return {
    tears: Math.max(crying, eyes),
    red: Math.max(eyes, crying * 0.8, recent(e.lastHitT, 6) && (e.wounds?.head ?? 0) > 0 ? 0.7 : 0, e.redEyes ?? 0),
    flush: Math.max(0, Math.min(1, (heat - 0.35) * 1.6)),
    blindL: side === 'left' || side === 'both' ? kind : 0,
    blindR: side === 'right' || side === 'both' ? kind : 0,
    freckles: Math.max(0, Math.min(1, L.freckles ?? 0)),
    goose: afraid ? 0.8 : 0,
    bruises: bruisesOf(e, time),
  };
}

/** sim/wounds.js's zones as the skin's (operator/rig.js BRUISE_AT). */
const BRUISE_ZONE = { head: 'head', torso: 'torso', chest: 'torso', belly: 'torso', armL: 'armL', armR: 'armR', legL: 'legL', legR: 'legR' };
/**
 * His bruises [{ zone, age (0 fresh .. 1 yellowed), size }]: his looks' own (looks.bruises), and one where he was hurt (e.wounds
 * by zone: sim/wounds.js), fresh from his last hit, yellowing over ten minutes. The same array while nothing changed.
 */
export function bruisesOf(e, time = 0) {
  const W = e.wounds, LB = e.looks?.bruises;
  let n = LB?.length ?? 0;
  if (W) for (const z in W) n += W[z] ?? 0;
  const age = e.lastHitT != null ? Math.min(1, Math.max(0, (time - e.lastHitT) / 600)) : 0.3;
  const c = e.bruiseCache;
  if (c && c.n === n && c.LB === LB && Math.abs(c.age - age) < 0.05) return c.list;
  const list = (LB ?? []).map((b) => (typeof b === 'string' ? { zone: b, age: 0.2 } : b));
  if (W) for (const z in W) if (W[z] > 0 && BRUISE_ZONE[z]) list.push({ zone: BRUISE_ZONE[z], age, size: Math.min(1.5, 0.8 + 0.2 * W[z]) });
  e.bruiseCache = { n, LB, age, list };
  return list;
}

/**
 * A vocal sound's mouth (audio/voice.js VOCALS, the sound the synthesiser makes for him: renderVocal): its shapes as
 * a line the visemes read, and the face it goes with.
 */
export const VOCAL_FACE = {
  shout: { say: 'Haaa!', expr: 'shout' }, scream: { say: 'Aaaaah!', expr: 'fear' }, pain: { say: 'Ah! Uh.', expr: 'pain' },
  grunt: { say: 'Mm. Uh.', expr: 'strain' }, cough: { say: 'Huh. Kuh. Huh.', expr: 'strain', red: 0.4 }, pant: { say: 'Ha, ha, ha, ha, ha', expr: 'strain' },
  laugh: { say: 'Ha ha ha ha ha!', expr: 'joy' }, cry: { say: 'Uh, huh, uh, huh', expr: 'pain', tears: 1 }, whistle: { say: 'Woo, ooo', expr: 'calm' },
};

/**
 * An agent's state for his face, off the simulation's fields (ai/enemies.js, ai/squad.js,
 * sim/wounds.js, sim/physiology.js; his statuses off story/agentStatus.js statusOf, the one list the
 * Story and the groups also read): dead; asleep (anim 'sleep', asleep, cur.kind 'sleep');
 * down (wounded down, knocked out till now, thrown, crawling hurt); hurt (hit a moment ago: e.lastHitT, or wounded and in pain);
 * shouting (a shout or an order just given); suppressed (fire coming in close: a shot passed within
 * a metre and a half of him a moment ago, e.shotAt: sim/wounds.js; e.suppressed, pinned) or afraid (fleeing, in a panic, fled); firing; straining (carrying, dragging, climbing, in a
 * fight hand to hand); talking (a line of his going: e.speech).
 */
export function faceStateOf(e, time = 0) {
  if (!e) return {};
  const recent = (t, d) => t != null && time - t >= 0 && time - t < d;
  const anim = e.anim ?? '';
  const st = statusOf(e, time);
  return {
    dead: st.dead,
    asleep: st.asleep,
    down: st.down,
    alerted: st.alerted,
    fled: st.fled,
    joined: st.joined,
    hurt: recent(e.lastHitT, 1.8) || recent(e.hitAt, 1.6) || (e.physio?.pain ?? 0) > 25 || st.down || !!e.bleeding,
    shouting: recent(e.shoutAt, 1.2) || recent(e.orderAt, 1.2),
    suppressed: !!e.suppressed || !!e.pinned || (e.suppression ?? 0) > 0.5 || recent(e.shotAt?.time, 2.5),
    afraid: e.state === 'flee' || e.state === 'retreat' || !!e.fear || !!e.panic,
    firing: (e.flashUntil ?? -1) > time - 0.4,
    straining: !!e.carrying || !!e.dragging || !!e.onRock || /carry|drag|lift|climb|haul|row|push/i.test(anim),
    angry: !!e.melee || e.state === 'attack' || /stab|jab|cross|cut|thrust|guard/i.test(anim),
    talking: !!e.speech,
    // (PLAN3 ET) startled a moment ago (a bang, a flash, a man appearing: e.startleAt), disgusted (e.disgust), glad
    // (e.mood 'joy', laughing, cheering, clapping), or the face a scene sets (e.expression)
    surprised: recent(e.startleAt, 1.4),
    disgusted: !!e.disgust,
    joy: e.mood === 'joy' || /laugh|cheer|clap/i.test(anim),
    expression: e.expression ?? null,
  };
}

/**
 * The face's level of detail: 2 everything, 1 blinks only, 0 nothing. dist: metres to the
 * camera; V { near, far, zoom (how much a lens narrower than 50° magnifies) }; o.closeUp: held in
 * a close-up (always 2); o.now: its level now (hysteresis: 12 % past a boundary to change).
 */
export function faceLod(dist, V = faceView, o = {}) {
  if (o.closeUp) return 2;
  const d = dist / (V.zoom || 1);
  const now = o.now ?? -1;
  const near = V.near * (now === 2 ? 1.12 : 1), far = V.far * (now >= 1 ? 1.12 : 1);
  return d < near ? 2 : d < far ? 1 : 0;
}

/** The camera and the tier's distances for this frame (render/view.js sets it; the defaults: the 'high' tier's). */
export const faceView = { x: 0, y: 0, z: 0, near: 5, far: 9, zoom: 1, on: false, frame: 0, full: 0, blinking: 0 };
/** The view's: the camera's place (the scene's metres), the preset's distances, the field of view (degrees). */
export function setFaceView(x, y, z, preset = {}, fov = 50) {
  faceView.x = x;
  faceView.y = y;
  faceView.z = z;
  faceView.near = preset.faceNear ?? 5;
  faceView.far = preset.faceFar ?? 9;
  faceView.zoom = Math.tan((50 * Math.PI) / 360) / Math.tan((Math.min(120, Math.max(5, fov)) * Math.PI) / 360);
  faceView.on = true;
  faceView.frame++;
  faceView.full = faceView.blinking = 0;
}

const rnd = (s) => {
  // a small generator of its own per face (so faces do not blink together)
  let a = (s * 2654435761) >>> 0 || 1;
  return () => {
    a ^= a << 13;
    a >>>= 0;
    a ^= a >>> 17;
    a ^= a << 5;
    a >>>= 0;
    return a / 4294967296;
  };
};
const BLINK = { close: 0.07, shut: 0.035, open: 0.13 };

export class FaceAnim {
  /** seed: who he is (his blinks' and glances' own rhythm); eyes: false for a face whose eyes are covered (the soldier's glasses). */
  constructor({ seed = 1, eyes = true } = {}) {
    this.rand = rnd(Number.isFinite(seed) ? Math.floor(seed) + 1 : [...String(seed)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7));
    this.eyes = eyes;
    // the pose: A (jaw, lidL, lidR, wide), B (browIn, browOut, corner, lipUp), G (gazeX, gazeY, squint, 0)
    this.A = [0, 0, 0, 0];
    this.B = [0, 0, 0, 0];
    this.G = [0, 0, 0, 0];
    // (PLAN3 ET) the life besides the pose: L (flare, ear, tears, red), M (blindL, blindR, flush, freckles) (garment.js
    // uFL, uFM); what it eases towards (setLife), a vocal sound's face over the expression (vocal), the ears' twitch
    this.L = [0, 0, 0, 0];
    this.M = [0, 0, 0, 0];
    this.life = { tears: 0, red: 0, flush: 0, blindL: 0, blindR: 0, freckles: 0 };
    this.vocalExpr = null;
    this.earAt = 3 + this.rand() * 8;
    this.earT = -1;
    this.loud = 1;
    this.level = -1;
    this.expr = 'calm';
    this.cur = { ...EXPRESSIONS.calm };
    this.t = 0;
    this.blinkAt = 0.5 + this.rand() * 4;
    this.blinkT = -1;
    this.gaze = [0, 0];
    this.glance = [0, 0];
    this.glanceAt = 0;
    this.look = null; // [yaw, pitch] to look at, in the head's frame (rad), or null: his own glances
    this.track = null;
    this.speechT = 0;
    this.mouth = {};
    this.dirty = true;
  }

  /** His state (expressionOf's) or an expression's name. */
  setState(s) {
    const e = typeof s === 'string' ? s : expressionOf(s);
    if (e !== this.expr && EXPRESSIONS[e]) {
      this.expr = e;
      this.dirty = true;
    }
    return this;
  }

  /** A line said from now: its text over dur seconds (none: by its length). An object { text, dur } is said once. */
  speak(text, dur = null, voice = null) {
    if (text && typeof text === 'object') {
      if (text === this.spoken) return this;
      this.spoken = text;
      dur = text.dur ?? null;
      voice = text.voice ?? voice;
      text = text.text;
    }
    // (his voice, audio/voice.js: its rate sets the line's pace when no length is given, its loudness the jaw's opening)
    if (dur == null && voice?.rate) dur = speechDuration(text) / Math.max(0.5, voice.rate);
    this.loud = voice?.loud ? Math.max(0.75, Math.min(1.3, voice.loud)) : 1;
    this.track = text ? lipTrack(text, dur) : null;
    this.speechT = 0;
    return this;
  }

  /**
   * A vocal sound of his (audio/voice.js VOCALS: shout, scream, pain, grunt, cough, pant, laugh, cry, whistle) over dur s:
   * its mouth (VOCAL_FACE's shapes through the visemes) and its face for as long; a cough reddens the eyes a little,
   * crying brings tears.
   */
  vocal(kind, dur = 0.8, voice = null) {
    const V = VOCAL_FACE[kind];
    if (!V) return this;
    this.track = lipTrack(V.say, Math.max(0.25, dur));
    this.speechT = 0;
    this.loud = voice?.loud ? Math.max(0.75, Math.min(1.3, voice.loud)) : 1;
    this.vocalExpr = { expr: V.expr, until: this.t + dur + 0.25, red: V.red ?? 0, tears: V.tears ?? 0 };
    this.dirty = true;
    return this;
  }

  /** The life besides the pose (lifeOf's: tears, red, flush, blindL, blindR, freckles; any left out kept). */
  setLife(s = {}) {
    for (const k in this.life) if (s[k] != null) this.life[k] = s[k];
    // (what does not move is written at once: the blind eye and the freckles at any level)
    this.M[0] = this.life.blindL;
    this.M[1] = this.life.blindR;
    this.M[3] = this.life.freckles;
    return this;
  }
  get speaking() {
    return !!this.track && this.speechT <= this.track.dur;
  }

  /** Where the eyes turn: yaw (+ to his left) and pitch (+ up) in the head's frame, or null. */
  lookAt(yaw, pitch) {
    if ((yaw == null) !== (this.look == null)) this.glanceAt = 0; // (a new glance of the size that goes with it)
    this.look = yaw == null ? null : [yaw, pitch ?? 0];
    return this;
  }

  /** The pose at rest for this level: neutral, the dead's (lids half shut, the jaw slack), or the sleeper's (lids shut): written once, no cost after. */
  still() {
    const E = this.expr === 'dead' ? EXPRESSIONS.dead : this.expr === 'asleep' ? EXPRESSIONS.asleep : EXPRESSIONS.calm;
    this.A[0] = E.jaw;
    this.A[1] = this.A[2] = E.lid;
    this.A[3] = E.wide;
    this.B[0] = E.browIn;
    this.B[1] = E.browOut;
    this.B[2] = E.corner;
    this.B[3] = E.lipUp;
    this.G[0] = this.G[1] = 0;
    this.G[2] = E.squint;
    this.G[3] = 0; // (no lashes: faceRig.js lashAt)
    Object.assign(this.cur, E);
    // (the nostrils and the ears at rest; the tears, the red, the flush as they are: colours, no cost)
    this.L[0] = this.L[1] = 0;
    this.L[2] = this.life.tears;
    this.L[3] = this.life.red;
    this.M[2] = this.life.flush;
    this.droop();
  }

  /** (a scarred blind eye's lid hangs half shut over it: M[0] his left, M[1] his right, 2 scarred) */
  droop() {
    if (this.M[0] > 1.5) this.A[1] = Math.max(this.A[1], 0.5);
    if (this.M[1] > 1.5) this.A[2] = Math.max(this.A[2], 0.5);
  }

  /** (update's: the ears' small twitch now and then, a bigger one on a surprise: 0..1) */
  ear(dt) {
    if (this.earT < 0) {
      this.earAt -= dt;
      if (this.earAt > 0 && this.expr !== 'surprise') return 0;
      this.earT = 0;
      this.earAt = 4 + this.rand() * 12;
    }
    this.earT += dt;
    const u = this.earT / 0.35;
    if (u >= 1) {
      this.earT = this.expr === 'surprise' ? 0.35 : -1;
      return this.expr === 'surprise' ? 1 : 0;
    }
    return Math.sin(u * Math.PI) * (this.expr === 'surprise' ? 1 : 0.6);
  }

  blink(dt) {
    if (this.expr === 'dead' || this.expr === 'asleep' || !this.eyes) return 0;
    if (this.blinkT < 0) {
      this.blinkAt -= dt;
      if (this.blinkAt > 0) return 0;
      this.blinkT = 0;
      // (afraid or in pain: more often; now and then a double blink)
      const k = this.expr === 'fear' ? 0.5 : this.expr === 'pain' ? 0.6 : 1;
      this.blinkAt = this.rand() < 0.15 ? 0.18 : (2.2 + this.rand() * 4.2) * k;
    }
    this.blinkT += dt;
    const t = this.blinkT;
    if (t < BLINK.close) return smooth(t / BLINK.close);
    if (t < BLINK.close + BLINK.shut) return 1;
    const u = (t - BLINK.close - BLINK.shut) / BLINK.open;
    if (u >= 1) {
      this.blinkT = -1;
      return 0;
    }
    return 1 - smooth(u);
  }

  /**
   * A frame: level (faceLod) 2 everything, 1 blinks, 0 nothing. → whether the pose changed (the
   * figure writes it to its material then).
   */
  update(dt, level = 2) {
    if (level !== this.level) {
      this.level = level;
      this.dirty = true;
    }
    if (level <= 0 || (level === 1 && (this.expr === 'dead' || this.expr === 'asleep' || !this.eyes))) {
      if (!this.dirty) return false;
      this.dirty = false;
      this.still();
      return true;
    }
    this.t += dt;
    if (level === 1) {
      const was = this.A[1];
      const moved = this.dirty;
      if (this.dirty) (this.still(), (this.dirty = false));
      const b = this.blink(dt);
      this.A[1] = this.A[2] = this.cur.lid + (1 - this.cur.lid) * b;
      this.droop();
      return moved || this.A[1] !== was;
    }
    this.dirty = false;
    // the expression eased in; a face in pain or under strain is never quite still
    // (a vocal sound's face over his own while it lasts: vocal)
    const VE = this.vocalExpr && this.t < this.vocalExpr.until && this.expr !== 'dead' && this.expr !== 'asleep' ? this.vocalExpr : null;
    if (this.vocalExpr && !VE) this.vocalExpr = null;
    const ex = VE ? VE.expr : this.expr;
    const E = EXPRESSIONS[ex], C = this.cur;
    const k = Math.min(1, dt * (ex === 'pain' || ex === 'fear' || ex === 'shout' || ex === 'surprise' ? 11 : 5));
    for (const key of EKEYS) C[key] += (E[key] - C[key]) * k;
    const live = ex === 'pain' ? 0.12 : ex === 'strain' || ex === 'fear' ? 0.06 : 0.015;
    const wob = Math.sin(this.t * 7.3) * Math.sin(this.t * 2.1 + 1.3) * live;
    // speech over it
    const M = this.mouth;
    if (this.track) {
      this.speechT += dt;
      mouthAt(this.track, this.speechT, M);
      if (this.speechT > this.track.dur + 0.2) this.track = null;
    } else M.on = false;
    const dead = this.expr === 'dead';
    const asleep = this.expr === 'asleep';
    const stillFace = dead || asleep;
    const sp = M.on && !stillFace ? 1 : 0;
    this.A[0] = Math.max(0, Math.min(1, C.jaw * (sp ? 0.35 : 1) + (sp ? M.jaw * this.loud : 0) + (stillFace ? 0 : wob * 0.5)));
    this.A[3] = Math.max(-1, Math.min(1, C.wide * (sp ? 0.5 : 1) + (sp ? M.wide : 0)));
    this.B[3] = Math.max(0, Math.min(1, C.lipUp * (sp ? 0.6 : 1) + (sp ? M.lipUp : 0)));
    this.B[2] = C.corner;
    // the brows: the expression's, and a little with the voice (up on the open vowels)
    this.B[0] = Math.max(-1, Math.min(1, C.browIn + (sp ? 0.25 * M.jaw : 0) + (stillFace ? 0 : wob)));
    this.B[1] = Math.max(-1, Math.min(1, C.browOut + (sp ? 0.2 * M.jaw : 0)));
    this.G[2] = Math.max(0, Math.min(1, C.squint + (stillFace ? 0 : wob)));
    this.G[3] = 1; // (the lashes shown: near, the face whole)
    if (this.eyes) {
      // the gaze: to what he looks at, or glances of his own (small, every second or so); a saccade
      // is quick (the eyes there in ~50 ms), and a large one takes a blink with it
      let gx, gy;
      if (stillFace) (gx = this.gaze[0]), (gy = this.gaze[1]);
      else {
        this.glanceAt -= dt;
        if (this.glanceAt <= 0) {
          const fear = this.expr === 'fear';
          this.glanceAt = fear ? 0.25 + this.rand() * 0.5 : 0.7 + this.rand() * 2.4;
          const amp = this.look ? 0.04 : fear ? 0.3 : 0.14;
          this.glance[0] = (this.rand() - 0.5) * 2 * amp;
          this.glance[1] = (this.rand() - 0.5) * amp * 0.8;
        }
        gx = Math.max(-0.6, Math.min(0.6, (this.look?.[0] ?? 0) + this.glance[0]));
        gy = Math.max(-0.4, Math.min(0.4, (this.look?.[1] ?? 0) + this.glance[1]));
        if (Math.hypot(gx - this.gaze[0], gy - this.gaze[1]) > 0.3 && this.blinkT < 0) this.blinkAt = 0;
      }
      const s = Math.min(1, dt * 30);
      this.gaze[0] += (gx - this.gaze[0]) * s;
      this.gaze[1] += (gy - this.gaze[1]) * s;
      this.G[0] = this.gaze[0];
      this.G[1] = this.gaze[1];
      // the lids: the expression's, the blink over it; the upper lid follows the gaze down and up
      const b = this.blink(dt);
      const lid = C.lid - this.gaze[1] * 0.6;
      this.A[1] = this.A[2] = Math.max(-0.3, Math.min(1, lid + (1 - lid) * b));
    }
    // (PLAN3 ET) the nostrils flared by effort, anger, fear and disgust's wrinkle, with each breath of a hard one; the
    // ears' twitch; tears and red eyes eased (a vocal sound's own on top: a cough, crying); the flush
    const FL = FACE_LIFE[ex] ?? FACE_LIFE.calm, Lf = this.life;
    const breath = FL.flare > 0.4 ? 0.15 * Math.sin(this.t * 5.5) : 0;
    const e = Math.min(1, dt * 4);
    this.L[0] += (Math.max(0, FL.flare + breath) * (stillFace ? 0 : 1) - this.L[0]) * Math.min(1, dt * 8);
    this.L[1] = stillFace ? 0 : this.ear(dt);
    this.L[2] += (Math.max(Lf.tears, VE?.tears ?? 0) - this.L[2]) * Math.min(1, dt * 0.8);
    this.L[3] += (Math.max(Lf.red, VE?.red ?? 0) - this.L[3]) * Math.min(1, dt * 0.5);
    this.M[2] += (Math.max(-0.5, Math.min(1, Lf.flush + FL.flush)) - this.M[2]) * e;
    this.droop();
    return true;
  }
}

/**
 * What he attends to, as a world point [x, y, z] his eyes (and, part of the way, his head) turn to (render/enemies.js:
 * PLAN3 ET, the gaze by perception): what he is told to look at (e.lookAt), his aim's target (e.aimAt), the one he talks
 * to (e.talkingTo: his head), where he last saw you while he hunts you (e.lastSeen, alerted), where a noise or a light
 * drew him (e.goal, investigating); else the camera while he speaks (cam), else nothing (his own glances).
 */
export function attendOf(e, cam = null, speaking = false) {
  if (!e) return null;
  if (e.lookAt) return e.lookAt;
  const head = (q) => (q?.p ? [q.p[0], q.p[1] + 1.6, q.p[2]] : Array.isArray(q) ? q : null);
  if (e.aimAt) return head(e.aimAt);
  if (e.talkingTo && typeof e.talkingTo === 'object') return head(e.talkingTo) ?? cam;
  if (e.talkingTo || speaking) return cam;
  if (e.alerted && e.lastSeen) return [e.lastSeen[0], e.lastSeen[1] + 1.5, e.lastSeen[2]];
  if (e.state === 'investigate' && e.goal) return [e.goal[0], e.goal[1] + 1.2, e.goal[2]];
  return null;
}
