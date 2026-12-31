/**
 * What a face does (the rig that moves it: faceRig.js): blinks, the eyes' gaze, the brows, the
 * mouth with speech, expressions by what its owner is going through. Pure logic (no three.js).
 *
 *  - Speech: a line's text → visemes (visemesOf: mouth shapes from its letters, English spelling
 *    read roughly: vowels open or round the mouth, m/b/p close it, f/v bring the lip to the teeth,
 *    commas and full stops pause), timed over the line's duration (lipTrack), sampled per frame
 *    (mouthAt). No sound is needed; WP-FACELIFE: while his voice plays through WebAudio (a vocal sound, a sound file) its
 *    loudness and bands move the jaw and pick the visemes (operator/faceAnswer.js, audio/voiceTap.js), blended with the
 *    spelling's; with no sound the spelling's alone.
 *  - Expressions: calm, strain, fear, pain, anger, shout, dead, ... (faceLife.json emotions): a pose each (EXPRESSIONS); which
 *    one from the owner's state (expressionOf: dead, hurt, shouting, suppressed / afraid, firing /
 *    straining, angry, crying, sad, embarrassed, worried, frowning; WP-FACELIFE: else his answer to whom he faces, faceAnswer.json
 *    toward); an agent's state read off the simulation's fields (faceStateOf).
 *  - FEAT-347 (WP-FACEEMO): the emotions' life besides the pose: crying's tears (operator/faceTears.js runs them down his face
 *    close up), the eyes and lids reddened, blushing (E[0]: rising over seconds, fading slower, coming and going), the
 *    brows' action units lining the forehead (operator/faceWrinkles.js). For the eye's own shader (WP-EYES2) the named
 *    parameters: FaceAnim.eyeWet (the tears, 0..1) and FaceAnim.lidRed (the red, 0..1).
 *  - WP-EMOKEYS: an emotion keyed over time (sim/emotionKeys.js: a film's feel action, a Rig clip's emotion keys, a game
 *    script's feel), over the state's expression while it lasts, eased in and out by its key: faceStateOf's feel (e.feel),
 *    FaceAnim.setFeel (a clip's, each frame), FaceAnim.feel (by hand, on the face's own clock). Shown where the expression
 *    is (level 2); nothing of it further out.
 *  - Level of detail (faceLod): 2 near the camera (everything), 1 further out (blinks only), 0
 *    beyond (nothing moves, no cost per frame). The distances come from the quality tier
 *    (render/quality.js faceNear, faceFar) and shrink with the field of view (a long lens brings
 *    a face near: a cinema close-up); a face held in a close-up is always 2.
 *  - WP-TONGUESNEEZE (FEAT-457): an emotion's tongue held out (faceLife.json emotions' tongue: sticking out the tongue,
 *    teasing) by its share of the face, close up only (T, R: level 2); its head's turn (head: teasing's tilt) laid over his
 *    look (FaceAnim.head, read by operator/rig.js turnHead); a time-based emotion (once: the sneeze) played once and back
 *    (playOnce: its keys' pose, life, shapes close up, its head and his trunk's lean (FaceAnim.lean) from level 1 up; a sound
 *    as a cue, takeCue). setState, feel and a keyed emotion start it by its name; a man's state when it comes.
 *  - FaceAnim: one face's state; update(dt, level) writes its pose (twelve numbers, faceRig.js; close up four more
 *    for the tongue and the lips' funnel and press, and two for the lips rolled in: FEAT-233 T3). setCapture lays a
 *    captured face over it (ARKit blendshapes: faceFromArkit).
 *
 * faceView: the camera and the tier's distances, set once a frame by the view (render/view.js);
 * every figure reads its level from it (operator/rig.js OperatorFigure.update).
 */
// (an agent's statuses, defined once: story/agentStatus.js: dead, down, asleep, alerted, fled, joined, alive;
// faceStateOf reads them there, so a sleeping or down man's face is the rig's 'asleep' / pain, as the Story counts him)
import { statusOf } from '../story/agentStatus.js';
import { NECK_TURN } from '../sim/neckTurn.js';
import { tongueMotionAt } from '../people/body/tongueSet.js';
import { tuned } from '../rig/rigTuning.js';
import FACE_LIFE_RULES from '../files/rules/faceLife.json' with { type: 'json' };
import { EYE_SIGHT, sightValue } from '../sim/eyeSight.js';
import FACE_RULES from '../files/rules/face.json' with { type: 'json' };
import SKIN_RULES from '../files/rules/skin.json' with { type: 'json' };
import { tiredOf } from './eyeLife.js';
// (FEAT-476: close combat's marks on his face, sim/faceMarks.js: their stages, the black eye's lid)
import { faceMarksOf } from '../sim/faceMarks.js';
// (FEAT-375: the emotions edited, src/files/rules/faceEmotions.json and this browser's, merged into LIFE.emotions on import)
import { EMOTION_KEYS, onEmotionChange, easeOf, onceOf, TONGUE_RANGES, HEAD_RANGE } from '../sim/faceEmotions.js';
// (WP-EMOKEYS: an emotion keyed over time, a film's, a clip's, a game script's: sim/emotionKeys.js; its numbers emotionKeys.json)
import { FEEL, feelOf, feelDone, feelSample, agentFeelAt } from '../sim/emotionKeys.js';
// (WP-FACELIFE: the mouth from the voice's sound, the face answering whom he faces: operator/faceAnswer.js; the sound's tap)
import { FACE_ANSWER, easeSound, soundMouth, blendMouth, answerOf } from './faceAnswer.js';
import { voiceTapOf } from '../audio/voiceTap.js';

/** The face's life as data (FEAT-337): src/files/rules/faceLife.json (the blink, the visemes, the emotions; operator/faceShapes.js the shapes). */
export const LIFE = FACE_LIFE_RULES;
/** (WP-TONGUESNEEZE) a time-based emotion's play: faceLife.json once (follow, fade, the trunk's lean shares, cues). */
export const FACE_ONCE = LIFE.once ?? { follow: 25, fade: [0.15, 0.4], lean: { spine: 0.4, chest: 0.6 }, cues: 4 };

/**
 * The face at rest (FEAT-254: a calm face is still but for its blinks, the breath and a small saccade now and then):
 * human.rig.json's tuning, group 'face', edited in the Rig's Tuning. live, liveStrain, livePain: the restless wobble of
 * the jaw, brows and squint calm, strained or afraid, in pain; ear, earSurprise: the ears' twitch at rest and on a
 * surprise, earEvery + earRand s apart; glanceEvery + glanceRand s between his own glances, glanceAmp (rad) how far
 * (glanceAmpLook while he looks at something, glanceAmpFear afraid); blinkEvery + blinkRand s between blinks.
 */
export const FACE_REST = tuned('human#human', { live: 0, liveStrain: 0.06, livePain: 0.12, ear: 0, earSurprise: 0.25, earEvery: 4, earRand: 12, glanceEvery: 1.4, glanceRand: 3, glanceAmp: 0.07, glanceAmpLook: 0.03, glanceAmpFear: 0.3, blinkEvery: 2.2, blinkRand: 4.2 }, { group: 'face' });

/**
 * Mouth shapes: jaw 0..1 open, wide -1 pursed .. 1 spread, lipUp 0..1 the upper lip raised; w how long it is held. Close
 * up (FEAT-233 T3, faceRig.js T and R) also the tongue: tUp 0..1 its tip to the ridge behind the upper teeth, tOut -1
 * drawn back (k, g) .. 1 out between the teeth (th); and the lips: funnel 0..1 pushed out in a ring (oo, w, o), press
 * 0..1 pressed together (m, b, p), rollU, rollL 0..1 each lip rolled in (the lower to the upper teeth: f, v). Left out: 0.
 */
export const VISEMES = Object.fromEntries(Object.entries(LIFE.visemes).map(([k, v]) => [k, { ...v.mouth }]));
/** The mouth's channels a viseme and mouthAt carry (each viseme has all of them: 0 where it leaves one out). */
export const MOUTH_KEYS = ['jaw', 'wide', 'lipUp', 'tUp', 'tOut', 'funnel', 'press', 'rollU', 'rollL'];
// (each rebuilt with its keys in one order: one shape for all, so mouthAt's reads stay fast)
for (const n in VISEMES) VISEMES[n] = Object.fromEntries([...MOUTH_KEYS, 'w'].map((k) => [k, VISEMES[n][k] ?? 0]));
const DIGRAPH = { th: 'TH', sh: 'CH', ch: 'CH', ph: 'FV', wh: 'OO', oo: 'OO', ou: 'OH', ow: 'OH', ee: 'EE', ea: 'EE', ie: 'EE', ai: 'EH', ay: 'EH', ei: 'EH', oa: 'OH', au: 'AA', aw: 'AA', oi: 'OH', oy: 'OH', ck: 'K', ng: 'K', qu: 'OO' };
const LETTER = { a: 'AA', e: 'EH', i: 'IH', o: 'OH', u: 'UH', y: 'IH', m: 'MBP', b: 'MBP', p: 'MBP', f: 'FV', v: 'FV', l: 'L', s: 'S', z: 'S', x: 'S', c: 'K', j: 'CH', r: 'R', w: 'OO', d: 'D', t: 'D', n: 'D', k: 'K', g: 'K', q: 'K', h: null };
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
/** The mouth at time t of a track → out { jaw, wide, lipUp, tUp, tOut, funnel, press, rollU, rollL, on } (on: speaking now). */
export function mouthAt(track, t, out = {}) {
  out.jaw = out.wide = out.lipUp = out.tUp = out.tOut = out.funnel = out.press = out.rollU = out.rollL = 0;
  out.on = false;
  out.va = out.vb = 'rest';
  out.u = 0;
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
  // (a key's amp: how far its jaw opens against its viseme's own, a recording's loudness: audio/lipAudio.js; else a shout's)
  const la = a?.amp ?? (a?.loud ? 1.3 : 1), lb = b?.amp ?? (b?.loud ? 1.3 : 1);
  // (which two and how far between, for the shapes the channels do not reach: faceShapes.js)
  out.va = a ? a.v : 'rest';
  out.vb = b ? b.v : 'rest';
  out.u = u;
  out.jaw = Math.min(1, A.jaw * la + (B.jaw * lb - A.jaw * la) * u);
  out.wide = A.wide + (B.wide - A.wide) * u;
  out.lipUp = A.lipUp + (B.lipUp - A.lipUp) * u;
  // (the tongue and the lips' own channels: FEAT-233 T3)
  out.tUp = A.tUp + (B.tUp - A.tUp) * u;
  out.tOut = A.tOut + (B.tOut - A.tOut) * u;
  out.funnel = A.funnel + (B.funnel - A.funnel) * u;
  out.press = A.press + (B.press - A.press) * u;
  out.rollU = A.rollU + (B.rollU - A.rollU) * u;
  out.rollL = A.rollL + (B.rollL - A.rollL) * u;
  return out;
}

/** Expressions: a pose each (faceRig.js: lid < 0 wide-eyed; close up the lips' press and funnel, FEAT-233 T3: 0 left out). */
export const EXPRESSIONS = Object.fromEntries(Object.entries(LIFE.emotions).map(([k, e]) => [k, { ...e.pose }]));
const EKEYS = EMOTION_KEYS;
for (const n in EXPRESSIONS) EXPRESSIONS[n] = Object.fromEntries(EKEYS.map((k) => [k, EXPRESSIONS[n][k] ?? 0]));

/**
 * The expression for a state { dead, asleep, hurt, shouting, suppressed, afraid, firing, straining, angry,
 * talking } (each true or 0..1): the worst first (dead, then asleep: a sleeping face shows neither pain nor
 * fear). Talking has no face of its own (the lips move
 * over whichever it is).
 */
let byAnswer = false;
export function expressionOf(s = {}) {
  byAnswer = false;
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
  // (FEAT-347) crying before sad; embarrassed (blushing), worried, frowning (the brows' lines)
  if (s.crying) return 'crying';
  if (s.sad) return 'sad';
  if (s.embarrassed) return 'embarrassed';
  if (s.worried) return 'worried';
  if (s.frowning) return 'frown';
  // (WP-FACELIFE) his answer to whom he faces (operator/faceAnswer.js answerOf: anger or fear at an enemy by his courage,
  // a slight smile at a friend, pain at a wound, sad at a friend down), where nothing stronger holds; a mood of joy first
  if (s.joy) return 'joy';
  if (s.answer?.expr && EXPRESSIONS[s.answer.expr]) return (byAnswer = true), s.answer.expr;
  return 'calm';
}

/**
 * What the face does besides its pose (PLAN3 ET): per expression the nostrils' flare (effort, anger, fear, disgust's
 * wrinkle) and the flush of the cheeks (effort, anger, a shout, joy); 0..1. FEAT-347: tears, red, blush (crying, sad, embarrassed).
 * WP-SKINTONE: anger (the face's blood by anger: skin.json pigment.map, FaceAnim H).
 */
export const FACE_LIFE = Object.fromEntries(Object.entries(LIFE.emotions).filter(([, e]) => e.life).map(([k, e]) => [k, { flare: e.life.flare ?? 0, flush: e.life.flush ?? 0, tears: e.life.tears ?? 0, red: e.life.red ?? 0, blush: e.life.blush ?? 0, anger: e.life.anger ?? 0 }]));
// (FEAT-375: an emotion added, changed or taken away by sim/faceEmotions.js: the tables kept in step, a pose changed in place so
// a face showing it follows at once)
onEmotionChange((n, e) => {
  if (!e) return void (delete EXPRESSIONS[n], delete FACE_LIFE[n]);
  const P = (EXPRESSIONS[n] ??= {});
  for (const k of EKEYS) P[k] = e.pose?.[k] ?? 0;
  if (e.life) FACE_LIFE[n] = { flare: e.life.flare ?? 0, flush: e.life.flush ?? 0, tears: e.life.tears ?? 0, red: e.life.red ?? 0, blush: e.life.blush ?? 0, anger: e.life.anger ?? 0 };
  else delete FACE_LIFE[n];
});
/** (FEAT-354) an expression's life at an amount (setState's): each value × a, one shared copy (a = 1: the table's own). */
const _lifeA = { flare: 0, flush: 0, tears: 0, red: 0, blush: 0, anger: 0 };
export function lifeScaled(FL, a = 1) {
  if (a === 1) return FL;
  for (const k in _lifeA) _lifeA[k] = (FL[k] ?? 0) * a;
  return _lifeA;
}
/** (WP-EMOKEYS) two expressions' life by their shares (a his state's at a, b a keyed emotion's at b): one shared copy. */
const _lifeB = { flare: 0, flush: 0, tears: 0, red: 0, blush: 0, anger: 0 };
export function lifeMixed(LA, a, LB, b) {
  for (const k in _lifeB) _lifeB[k] = (LA[k] ?? 0) * a + (LB[k] ?? 0) * b;
  return _lifeB;
}
/** (WP-TONGUESNEEZE) a life (FL, × k) and a time-based emotion's (AL) at its weight a: one shared copy. */
const _lifeC = { flare: 0, flush: 0, tears: 0, red: 0, blush: 0, anger: 0 };
function lifeOver(FL, k, AL, a) {
  for (const n in _lifeC) _lifeC[n] = (FL[n] ?? 0) * k + (AL[n] ?? 0) * a;
  return _lifeC;
}
/** (WP-EMOKEYS) a keyed emotion's sample copied into the face's own (into: its last, reused), or null. */
function copyFeel(f, into) {
  if (!f || !(f.w > 0) || !f.name) return null;
  const o = into ?? {};
  o.name = f.name;
  o.amount = Number.isFinite(f.amount) ? f.amount : 1;
  o.side = f.side ?? null;
  o.flip = !!f.flip;
  o.w = Math.min(1, f.w);
  return o;
}
/** (WP-SKINTONE) the face's blood's states' timing (skin.json pigment.states: exert, cold, anger, fear; rise, fall: time constants, s). */
const BLOOD_STATES = ['exert', 'cold', 'anger', 'fear'].map((k) => SKIN_RULES.pigment.states[k]);
/** (FEAT-347) blushing's timing: face.json blush (rise, fall: time constants, s; wave, period: its coming and going). */
export const BLUSH = FACE_RULES.blush;

/**
 * The life in a face besides its pose, off the agent (PLAN3 ET; FaceAnim.setLife): { tears (0..1: crying, tear
 * gas, smoke or grit in the eyes), red (the eyes reddened: the same, a blow to the head, strain), flush (effort and
 * heat: his body's warmth, sim/bodyWeather.js heat), blindL, blindR (an eye blind: 1 clouded, 2 scarred; his looks'
 * blindEye 'left', 'right', 'both', blindKind), freckles (his looks', 0..1), goose (0..1: fear; the cold is the
 * body's weather's: operator/rig.js), blush (0..1, FEAT-347: embarrassed or ashamed: e.embarrassed, e.mood 'embarrassed',
 * e.blush), ageWrinkles (his looks', 0..1: the static age-wrinkle amount, WP-FACESHAPE's age), sight (FEAT-460: the agent's own,
 * e.sight 0..1, when he has one: over his looks'; operator/rig.js setLife), faceMarks (FEAT-476: his marks of close combat now,
 * sim/faceMarks.js faceMarksOf: a nosebleed, a split lip, a black eye; operator/rig.js setLife draws them) }.
 */
export function lifeOf(e, time = 0) {
  if (!e) return {};
  const recent = (t, d) => t != null && time - t >= 0 && time - t < d;
  const gas = Math.max(0, Math.min(1, ((e.gasK ?? 1) - 1) / 1.5));
  const grit = Math.max(0, Math.min(1, e.dull?.eyes ?? e.senses?.eyes ?? 0));
  const smoke = Math.max(0, Math.min(1, e.smokeEyes ?? 0));
  const crying = e.crying || e.mood === 'crying' ? 1 : e.mood === 'sad' ? 0.6 : 0;
  const eyes = Math.max(gas, grit * 0.8, smoke * 0.7);
  const L = e.looks ?? {};
  const side = L.blindEye ?? null, kind = L.blindKind === 'scarred' ? 2 : 1;
  const heat = e.bw?.heat ?? e.weather?.heat ?? 0;
  const afraid = !!(e.suppressed || e.pinned || e.panic || e.fear || e.state === 'flee' || e.expression === 'fear');
  return {
    tears: Math.max(crying, eyes),
    red: Math.max(eyes, crying * 0.8, recent(e.lastHitT, 6) && (e.wounds?.head ?? 0) > 0 ? 0.7 : 0, e.redEyes ?? 0),
    flush: Math.max(0, Math.min(1, (heat - 0.35) * 1.6)),
    // (WP-SKINTONE: his effort by his stamina's lack, his cold by his body's chill: the face's blood, FaceAnim H; skin.json pigment.states)
    exert: Math.max(0, Math.min(1, ((e.stamina != null ? 1 - e.stamina : 0) - 0.3) * 1.4)),
    cold: Math.max(0, Math.min(1, ((e.bw?.chill ?? e.weather?.chill ?? 0) - 0.25) / 0.45)),
    fear: afraid ? 0.5 : 0,
    blindL: side === 'left' || side === 'both' ? kind : 0,
    blindR: side === 'right' || side === 'both' ? kind : 0,
    freckles: Math.max(0, Math.min(1, L.freckles ?? 0)),
    goose: afraid ? 0.8 : 0,
    blush: Math.max(e.embarrassed || e.mood === 'embarrassed' ? 1 : 0, Math.min(1, Math.max(0, e.blush ?? 0))),
    ageWrinkles: Math.max(0, Math.min(1, L.ageWrinkles ?? 0)),
    bruises: bruisesOf(e, time),
    faceMarks: faceMarksOf(e, time),
    // (FEAT-348: his eyes' tiredness, operator/eyeLife.js tiredOf: his fatigue or his stamina's lack; rig.js setLife)
    tired: tiredOf(e),
    // (FEAT-460, WP-SIGHT: his own sight where the agent has one, sim/eyeSight.js; else his looks' drawn: rig.js setLooks)
    ...(sightValue(e.sight) !== undefined ? { sight: sightValue(e.sight) } : {}),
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
  // (FEAT-468: a sneeze's own sound; its face is the sneeze emotion's, faceLife.json once)
  sneeze: { say: 'Ah, ah, choo!', expr: 'strain', red: 0.3 },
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
    // (FEAT-347) crying (e.crying, a sob: anim 'cry', e.mood 'crying'), sad, embarrassed, worried, frowning (e.mood or a flag)
    crying: !!e.crying || e.mood === 'crying' || /\bcry|sob/i.test(anim),
    sad: e.mood === 'sad' || !!e.sad,
    embarrassed: !!e.embarrassed || e.mood === 'embarrassed',
    worried: !!e.worried || e.mood === 'worried',
    frowning: !!e.frowning || e.mood === 'frown',
    expression: e.expression ?? null,
    // (WP-FACELIFE) his face's answer to whom he faces (faceAnswer.json toward), or null
    answer: answerOf(e, time),
    // (WP-EMOKEYS) an emotion keyed on him (e.feel: a film's feel, a game script's) at this time, or null: FaceAnim.setState
    // shows it over the rest while it lasts (sim/emotionKeys.js agentFeelAt; one eased out taken off him)
    feel: e.feel ? agentFeelAt(e, time, (e.feelNow ??= {})) : null,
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

/**
 * A captured face's ARKit blendshapes (by name, 0..1: MediaPipe Face Landmarker's, editor/assistantLipsync.js's tracks;
 * Left and Right his own) → the rig's pose by name (faceRig.js; FEAT-233 T3): { jaw, wide, lipUp, corner, browIn, browOut,
 * lidL, lidR, squint, gazeX, gazeY, tUp, tOut, funnel, press, rollU, rollL }. jawOpen opens the jaw; mouthFunnel the
 * funnel; mouthPucker purses (wide < 0), mouthStretch and the smile spread it; mouthPress and mouthClose (the lips shut
 * whatever the jaw) the press; mouthRollUpper / Lower each lip rolled in; tongueOut the tongue (MediaPipe never gives it:
 * 0). Nothing gives tongueUp (0). Names left out are 0.
 */
export function faceFromArkit(bs, o = {}) {
  const g = (k) => {
    const v = bs?.[k];
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
  };
  const cl = (v, a = -1, b = 1) => Math.max(a, Math.min(b, v));
  const avg = (k) => 0.5 * (g(k + 'Left') + g(k + 'Right'));
  const smile = avg('mouthSmile'), down = avg('browDown');
  o.jaw = g('jawOpen');
  o.wide = cl(avg('mouthStretch') + 0.5 * smile - g('mouthPucker'));
  o.lipUp = avg('mouthUpperUp');
  o.corner = cl(smile - avg('mouthFrown'));
  o.browIn = cl(g('browInnerUp') - down);
  o.browOut = cl(avg('browOuterUp') - 0.5 * down);
  o.lidL = cl(g('eyeBlinkLeft') - 0.3 * g('eyeWideLeft'), -0.3, 1);
  o.lidR = cl(g('eyeBlinkRight') - 0.3 * g('eyeWideRight'), -0.3, 1);
  o.squint = Math.max(avg('eyeSquint'), avg('cheekSquint'));
  // (the gaze, + to his left and up: his left eye looks out to his left, his right eye in)
  o.gazeX = 0.3 * (g('eyeLookOutLeft') - g('eyeLookInLeft') + g('eyeLookInRight') - g('eyeLookOutRight'));
  o.gazeY = 0.2 * (g('eyeLookUpLeft') + g('eyeLookUpRight') - g('eyeLookDownLeft') - g('eyeLookDownRight'));
  o.tUp = 0;
  o.tOut = g('tongueOut');
  o.funnel = g('mouthFunnel');
  o.press = Math.max(avg('mouthPress'), g('mouthClose'));
  o.rollU = g('mouthRollUpper');
  o.rollL = g('mouthRollLower');
  return o;
}

/**
 * A captured track's blendshapes at time t (s from its first frame): frames [{ t, blendshapes }] (editor/assistantLipsync.js,
 * rig/faceMocapRun.js trackFaceVideo), the two frames about t blended. o.at: where the last call left off (kept on o).
 */
export function arkitAt(frames, t, o = {}) {
  const bs = (o.bs ??= {});
  for (const k in bs) bs[k] = 0;
  if (!frames?.length) return bs;
  const t0 = frames[0].t ?? 0, tt = t0 + t;
  let i = o.at ?? 0;
  if (i >= frames.length || (frames[i].t ?? 0) > tt) i = 0;
  while (i + 1 < frames.length && frames[i + 1].t <= tt) i++;
  o.at = i;
  const a = frames[i], b = frames[Math.min(i + 1, frames.length - 1)];
  const u = b.t > a.t ? Math.max(0, Math.min(1, (tt - a.t) / (b.t - a.t))) : 0;
  const A = a.blendshapes ?? {}, B = b.blendshapes ?? {};
  for (const k in A) bs[k] = A[k] + ((B[k] ?? A[k]) - A[k]) * u;
  return bs;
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
/** The blink's timing (s) and its doubles: faceLife.json blink. */
const BLINK = LIFE.blink;

export class FaceAnim {
  /** seed: who he is (his blinks' and glances' own rhythm); eyes: false for a face whose eyes are covered (the soldier's glasses). */
  constructor({ seed = 1, eyes = true } = {}) {
    this.rand = rnd(Number.isFinite(seed) ? Math.floor(seed) + 1 : [...String(seed)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7));
    this.eyes = eyes;
    this.seed = Number.isFinite(seed) ? Math.floor(seed) : 1; // (his tears' own rhythm too: faceTears.js)
    // the pose: A (jaw, lidL, lidR, wide), B (browIn, browOut, corner, lipUp), G (gazeX, gazeY, squint, 0)
    this.A = [0, 0, 0, 0];
    this.B = [0, 0, 0, 0];
    this.G = [0, 0, 0, 0];
    // close up (FEAT-233 T3, faceRig.js; garment.js uFT, uFR): T (tongueUp, tongueOut, funnel, press), R (rollUpper,
    // rollLower, the tongue's side and its tip's flicker: T9's motions); 0 below level 2. cap: a captured face's pose (setCapture, faceFromArkit) over his own, or null
    this.T = [0, 0, 0, 0];
    this.R = [0, 0, 0, 0];
    // (FEAT-233 T9) a tongue motion playing (tongueMotion: its name, set, time, loop) or null; R[2], R[3] its side and flicker
    this.tm = null;
    this.tmo = { out: 0, up: 0, side: 0, flicker: 0, jaw: 0, done: false };
    this.cap = null;
    this.capTrack = null;
    // (FEAT-240) the cheeks blown out 0..1 (a blowpipe's puff: operator/blowpipeRig.js), close up: faceLife.json puff
    this.puff = 0;
    // (PLAN3 ET) the life besides the pose: L (flare, ear, tears, red), M (blindL, blindR, flush, freckles) (garment.js
    // uFL, uFM); what it eases towards (setLife), a vocal sound's face over the expression (vocal), the ears' twitch
    this.L = [0, 0, 0, 0];
    this.M = [0, 0, 0, 0];
    // (FEAT-347) E (blush, ageWrinkles: the static age-wrinkle amount, 0, 0): garment.js uFE
    this.E = [0, 0, 0, 0];
    // (FEAT-460, WP-SIGHT: haze, his lens's clouding by his sight, sim/eyeSight.js eyeLookOf: on uFM.x, uFM.y where no blind eye is)
    this.life = { tears: 0, red: 0, flush: 0, blindL: 0, blindR: 0, freckles: 0, blush: 0, ageWrinkles: 0, haze: 0, exert: 0, cold: 0, anger: 0, fear: 0 };
    // (WP-SKINTONE) H: the face's blood by state (exert, cold, anger, fear: 0..1 each), eased (bloodStep; skin.json pigment.states):
    // operator/rig.js makes it a view of his pigments' uniform (uHb[2], skinA6.js A6_VERT); chill his body's (rig.js updateFace)
    this.H = [0, 0, 0, 0];
    this.chill = 0;
    this.vocalExpr = null;
    this.earAt = 3 + this.rand() * 8;
    this.earT = -1;
    this.loud = 1;
    this.level = -1;
    this.expr = 'calm';
    // (FEAT-354) how strongly the expression shows (setState's amount; 1 as written)
    this.amount = 1;
    this.cur = { ...EXPRESSIONS.calm };
    // (FEAT-337) each expression's share of the face now, eased as cur is (the shapes the pose does not reach: faceShapes.js); the blink's height
    this.ew = { calm: 1 };
    this.blinkV = 0;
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
    // (WP-FACELIFE) the spelling's mouth (mouthAt's), the sound's (faceAnswer.js soundMouth's), its features raw and eased;
    // his voice (speak's, vocal's: its tap found by it, audio/voiceTap.js) or a tap given (hear); whether the expression is
    // his answer to whom he faces (setState: eased by faceAnswer.json toward.ease, and back to calm by it)
    this.spell = {};
    this.sndM = {};
    this.sndRaw = { loud: 0, b: [0, 0, 0, 0], on: false };
    this.snd = { loud: 0, b: [0, 0, 0, 0], on: false };
    this.sndT = -1;
    this.voice = null;
    this.tap = null;
    this.fromAnswer = false;
    this.wasAnswer = false;
    // (WP-EMOKEYS) an emotion keyed over his state's face, eased in and out (sim/emotionKeys.js): feelS his state's (setState's
    // s.feel: e.feel on a man, a film's, a game script's), feelC set from outside each frame (setFeel: a clip's emotion keys),
    // feelOwn one of his own face's clock (feel); the one shown (feelNow) the first of feelC, feelOwn, feelS. ewFlip: the
    // emotions shown mirrored (a smirk on his right: operator/faceShapes.js sidedOf)
    this.feelS = null;
    this.feelC = null;
    this.feelOwn = null;
    this.feelO = {};
    this.ewFlip = {};
    // (WP-TONGUESNEEZE) a time-based emotion playing (playOnce: { name, t, O its once, amount, cued }) or null; its pose, life
    // and shapes now (actP, actL, actS) and its weight (actW); the head's turn over his look (head: [yaw, pitch, roll] rad, an
    // emotion's and the act's) and his trunk's lean (rad, + forward), read by operator/rig.js turnHead; the cues waiting
    // (a sound: takeCue); the last names that started one (a state's, a clip's, a man's feel: each starts it as it comes)
    this.act = null;
    this.actP = Object.fromEntries(EKEYS.map((k) => [k, 0]));
    this.actL = { flare: 0, flush: 0, tears: 0, red: 0, blush: 0, anger: 0 };
    this.actS = {};
    this.actW = 0;
    this.actH = [0, 0, 0];
    this.actLean = 0;
    this.head = [0, 0, 0];
    this.lean = 0;
    this.cues = [];
    this.onceFrom = null;
    this.onceC = null;
    this.onceS = null;
    this.dirty = true;
  }

  /**
   * (WP-TONGUESNEEZE) A time-based emotion (faceLife.json emotions' once: the sneeze) played from now, once, over whatever
   * his face shows, which it goes back to; amount (0..1.5) how strongly. One playing already is left to finish unless again
   * is true. null (or a name with no once): stopped.
   */
  playOnce(name, amount = 1, again = true) {
    const O = name ? onceOf(name) : null;
    if (!O) {
      this.act = null;
      this.actW = 0;
      return this;
    }
    if (this.act && !again) return this;
    const a = Math.max(0, Math.min(1.5, Number.isFinite(+amount) ? +amount : 1));
    this.act = { name, t: 0, O, amount: a, cued: false, dur: O.dur ?? O.keys.at(-1).t ?? 0 };
    this.dirty = true;
    return this;
  }
  /** (WP-TONGUESNEEZE) The time-based emotion playing (its name) or null. */
  get acting() {
    return this.act?.name ?? null;
  }
  /** (WP-TONGUESNEEZE) The next cue of a time-based emotion ({ vocal, name }: a sound to play, its emotion's name) or null. */
  takeCue() {
    return this.cues.shift() ?? null;
  }
  /**
   * (WP-TONGUESNEEZE, update's) the time-based emotion dt on: its keys eased (smoothstep) from one to the next into actP,
   * actL, actS, actH, actLean; its sound handed out as a cue when it comes. → its weight now (eased in and out by
   * FACE_ONCE.fade, × its amount), 0 when none or done.
   */
  actStep(dt) {
    const A = this.act;
    if (!A) return (this.actW = 0);
    A.t += dt;
    if (A.t >= A.dur) {
      this.act = null;
      return (this.actW = 0);
    }
    const O = A.O, K = O.keys;
    if (O.sound?.vocal && !A.cued && A.t >= (O.sound.at ?? 0)) {
      A.cued = true;
      this.cues.push({ vocal: O.sound.vocal, name: A.name });
      while (this.cues.length > (FACE_ONCE.cues ?? 4)) this.cues.shift();
    }
    let i = 0;
    while (i + 1 < K.length && K[i + 1].t <= A.t) i++;
    const a = K[i], b = K[Math.min(i + 1, K.length - 1)];
    const u = b.t > a.t ? smooth(Math.max(0, Math.min(1, (A.t - a.t) / (b.t - a.t)))) : 0;
    const P = this.actP, L = this.actL, S = this.actS, H = this.actH;
    for (const k of EKEYS) P[k] = (a.pose?.[k] ?? 0) * (1 - u) + (b.pose?.[k] ?? 0) * u;
    for (const k in L) L[k] = (a.life?.[k] ?? 0) * (1 - u) + (b.life?.[k] ?? 0) * u;
    for (const n in S) delete S[n];
    for (const n in a.shapes) S[n] = a.shapes[n] * (1 - u);
    for (const n in b.shapes) S[n] = (S[n] ?? 0) + b.shapes[n] * u;
    for (let j = 0; j < 3; j++) H[j] = (a.head?.[j] ?? 0) * (1 - u) + (b.head?.[j] ?? 0) * u;
    this.actLean = (a.lean ?? 0) * (1 - u) + (b.lean ?? 0) * u;
    const F = O.fade ?? FACE_ONCE.fade;
    return (this.actW = A.amount * smooth(Math.min(1, A.t / Math.max(1e-3, F[0]))) * smooth(Math.min(1, (A.dur - A.t) / Math.max(1e-3, F[1]))));
  }
  /**
   * (WP-TONGUESNEEZE, update's) the head's turn over his look and his trunk's lean: the emotions' own heads by their share
   * of the face (near only: withEmotions), the time-based one's by its weight aw.
   */
  bodyStep(aw, withEmotions) {
    const H = this.head;
    H[0] = H[1] = H[2] = 0;
    if (withEmotions)
      for (const n in this.ew) {
        const h = LIFE.emotions[n]?.head;
        if (h) for (let j = 0; j < 3; j++) H[j] += h[j] * this.ew[n];
      }
    if (aw > 0) for (let j = 0; j < 3; j++) H[j] += this.actH[j] * aw;
    for (let j = 0; j < 3; j++) H[j] = Math.max(HEAD_RANGE[0], Math.min(HEAD_RANGE[1], H[j]));
    this.lean = aw > 0 ? this.actLean * aw : 0;
  }

  /**
   * His state (expressionOf's) or an expression's name; amount (FEAT-354: the Rig's face test) how strongly it shows,
   * 0..1.5 (1 the expression as faceLife.json has it; its pose, shapes and life scaled from calm's).
   */
  setState(s, amount = 1) {
    const e = typeof s === 'string' ? s : expressionOf(s);
    // (WP-TONGUESNEEZE) a time-based one (the sneeze) played once over what he shows: by its name when none of it plays,
    // from his state as it comes; his expression stays what it was
    if (onceOf(e)) {
      if (this.onceFrom !== e || (typeof s === 'string' && this.act?.name !== e)) this.playOnce(e, amount, typeof s !== 'string');
      this.onceFrom = e;
      this.feelS = copyFeel(typeof s !== 'string' ? s?.feel : null, this.feelS);
      return this;
    }
    this.onceFrom = null;
    // (WP-FACELIFE: his answer to whom he faces shows at its own amount)
    const ans = typeof s !== 'string' && byAnswer && EXPRESSIONS[e] ? s.answer : null;
    if (ans) amount = (Number.isFinite(+amount) ? +amount : 1) * (ans.amount ?? 1);
    const a = Math.max(0, Math.min(1.5, Number.isFinite(+amount) ? +amount : 1));
    if (a !== this.amount) (this.amount = a), (this.dirty = true);
    if (e !== this.expr && EXPRESSIONS[e]) {
      // (an answer let go eases back to calm as slowly as it came; anything else at its own ease)
      this.wasAnswer = this.fromAnswer && e === 'calm';
      this.expr = e;
      this.dirty = true;
    }
    this.fromAnswer = !!ans;
    // (WP-EMOKEYS: an emotion keyed on him, faceStateOf's feel; a name given: none)
    this.feelS = copyFeel(typeof s !== 'string' ? s?.feel : null, this.feelS);
    return this;
  }

  /**
   * (WP-EMOKEYS) An emotion keyed over his state's face, as it is this frame (sim/emotionKeys.js feelSample's, emotionTrackAt's:
   * { name, amount, side, flip, w }: w its weight now, eased by the key), or null: none. A Rig clip's emotion keys set it each
   * frame (operator/rig.js clipEvents). It wins over feel's and his state's while its w is above 0.
   */
  setFeel(f) {
    this.feelC = copyFeel(f, this.feelC);
    return this;
  }
  /**
   * (WP-EMOKEYS) An emotion shown for a while by hand (the Rig's face test, a figure with no world): name, amount (0..1.5),
   * o { for (s), easeIn, easeOut, side: 'left' | 'right' } (emotionKeys.json's where left out), on his face's own clock
   * (which runs while his face is seen: level 1 and up). null: none.
   */
  feel(name, amount = null, o = {}) {
    // (WP-TONGUESNEEZE: a time-based one played once)
    if (name && onceOf(name)) return this.playOnce(name, amount ?? 1);
    this.feelOwn = name ? feelOf({ ...o, emotion: name, amount }, this.t) : null;
    return this;
  }
  /** (WP-EMOKEYS) The keyed emotion shown now ({ name, amount, side, flip, w }) or null: setFeel's, feel's, then his state's. */
  feelNow() {
    // (WP-TONGUESNEEZE) a time-based one keyed (a clip's, a man's feel) played once as its key comes, not held
    let C = this.feelC;
    if (C && C.w > 0 && onceOf(C.name)) {
      if (this.onceC !== C.name) this.playOnce(C.name, C.amount);
      this.onceC = C.name;
      C = null;
    } else this.onceC = null;
    let S0 = this.feelS;
    if (S0 && S0.w > 0 && onceOf(S0.name)) {
      if (this.onceS !== S0.name) this.playOnce(S0.name, S0.amount);
      this.onceS = S0.name;
      S0 = null;
    } else this.onceS = null;
    if (C && C.w > 0 && EXPRESSIONS[C.name]) return C;
    const O = this.feelOwn;
    if (O) {
      if (feelDone(O, this.t)) this.feelOwn = null;
      else {
        const S = feelSample(O, this.t, this.feelO);
        if (S && EXPRESSIONS[S.name]) return S;
      }
    }
    return S0 && S0.w > 0 && EXPRESSIONS[S0.name] ? S0 : null;
  }

  /**
   * (WP-FACELIFE) His voice's sound heard from now: a tap (audio/voiceTap.js tapVoice's: { live, read(out) }) whose loudness
   * and bands move his mouth while it is live (blended with a line's spelling, if one is said); null: none (his voice's own
   * tap, found by the voice speak or vocal was given, still counts).
   */
  hear(tap) {
    this.tap = tap ?? null;
    return this;
  }

  /**
   * A line said from now: its text over dur seconds (none: by its length). An object { text, dur } is said once. A track
   * { dur, keys } (a recorded line's: audio/lipAudio.js lipTrackFromAudio, FEAT-213) is played as it is, once.
   */
  speak(text, dur = null, voice = null) {
    if (text && typeof text === 'object' && Array.isArray(text.keys)) {
      if (text === this.spoken) return this;
      this.spoken = text;
      voice = text.voice ?? voice;
      this.loud = voice?.loud ? Math.max(0.75, Math.min(1.3, voice.loud)) : 1;
      if (voice && typeof voice === 'object') this.voice = voice;
      this.track = { dur: Math.max(0.01, +text.dur || (text.keys.at(-1)?.t ?? 0) + 0.2), keys: text.keys, text: String(text.text ?? '') };
      this.speechT = 0;
      return this;
    }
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
    if (voice && typeof voice === 'object') this.voice = voice;
    this.track = text ? lipTrack(text, dur) : null;
    this.speechT = 0;
    return this;
  }

  /**
   * A vocal sound of his (audio/voice.js VOCALS: shout, scream, pain, grunt, cough, pant, laugh, cry, whistle, sneeze) over dur s:
   * its mouth (VOCAL_FACE's shapes through the visemes) and its face for as long; a cough reddens the eyes a little,
   * crying brings tears.
   */
  vocal(kind, dur = 0.8, voice = null) {
    const V = VOCAL_FACE[kind];
    if (!V) return this;
    this.track = lipTrack(V.say, Math.max(0.25, dur));
    this.speechT = 0;
    this.loud = voice?.loud ? Math.max(0.75, Math.min(1.3, voice.loud)) : 1;
    if (voice && typeof voice === 'object') this.voice = voice;
    this.vocalExpr = { expr: V.expr, until: this.t + dur + 0.25, red: V.red ?? 0, tears: V.tears ?? 0 };
    this.dirty = true;
    return this;
  }

  /** The life besides the pose (lifeOf's: tears, red, flush, blindL, blindR, freckles, blush, ageWrinkles, haze; any left out kept). */
  setLife(s = {}) {
    for (const k in this.life) if (s[k] != null) this.life[k] = s[k];
    this.E[1] = Math.max(0, Math.min(1, this.life.ageWrinkles));
    // (what does not move is written at once: the blind eye and the freckles at any level)
    this.eyesM();
    this.M[3] = this.life.freckles;
    return this;
  }
  /**
   * (FEAT-460, WP-SIGHT) each eye's state on uFM.x (his left), uFM.y (his right): a blind eye's (1 clouded, 2 scarred), else
   * his lens's haze (0..1: garment.js and render/tslFace.js draw it over the pupil, spreading over the iris; 1 the clouded
   * blind eye's milky white). Detail by distance (eyeSight.json lod): graded at the close level only; further out only a
   * haze of farHaze or more (the painted eye's milky look), none below it.
   */
  eyesM() {
    const D = EYE_SIGHT.lod, h = Math.max(0, Math.min(1, +this.life.haze || 0));
    const hz = this.level >= D.close || h >= D.farHaze ? h : 0;
    this.M[0] = this.life.blindL > 0 ? this.life.blindL : hz;
    this.M[1] = this.life.blindR > 0 ? this.life.blindR : hz;
  }
  /**
   * A captured face for this frame (ARKit's blendshapes by name, 0..1: MediaPipe's, a lip-sync track's frame), or null:
   * his own again. Near (level 2) it is his face: mouth, tongue, brows, lids and gaze (faceFromArkit); further out it
   * waits, as speech does.
   */
  setCapture(bs) {
    this.cap = bs ? faceFromArkit(bs, this.cap ?? {}) : null;
    return this;
  }
  /** A captured track played on his face (frames [{ t, blendshapes }]: a lip-sync track's), looped or once; null: stopped. Sampled only near (level 2). */
  playCapture(frames, { loop = true } = {}) {
    this.capTrack = frames?.length ? { frames, loop, t: 0, dur: Math.max(0.01, (frames.at(-1).t ?? 0) - (frames[0].t ?? 0)) } : null;
    if (!this.capTrack) this.cap = null;
    return this;
  }
  /**
   * A tongue motion played (FEAT-233 T9, people/body/tongueSet.js: flick, pant, lick, shot, curl) with his tongue set's timing
   * (set: resolved; null: the motion's defaults), once or looped (pant always loops) until another or null. Close up only
   * (level 2): further out it waits, as speech does. The tongue out over speech's, the jaw open at least as it needs.
   */
  tongueMotion(name, set = null, { loop = false } = {}) {
    this.tm = name ? { name, set, t: 0, loop: loop || name === 'pant' } : null;
    return this;
  }
  get speaking() {
    return (!!this.track && this.speechT <= this.track.dur) || this.snd.on;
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
    this.T[0] = this.T[1] = this.T[2] = this.T[3] = this.R[0] = this.R[1] = this.R[2] = this.R[3] = 0; // (the tongue and the lips' own: close up only)
    Object.assign(this.cur, E);
    // (the nostrils and the ears at rest; the tears, the red, the flush as they are: colours, no cost)
    this.L[0] = this.L[1] = 0;
    const FL = FACE_LIFE[this.expr] ?? FACE_LIFE.calm;
    this.L[2] = Math.max(this.life.tears, FL.tears);
    this.L[3] = Math.max(this.life.red, FL.red);
    this.M[2] = this.life.flush;
    this.E[0] = Math.max(this.life.blush, FL.blush);
    this.bloodStep(Infinity, FL);
    this.droop();
  }
  /**
   * (WP-SKINTONE) The face's blood by state (H: exert, cold, anger, fear), each eased to its target over skin.json pigment.states'
   * rise and fall (dt Infinity: at once): exert from effort and heat (the life's flush and an emotion's above 0, the life's exert),
   * cold from his life's or his body's chill, anger from an emotion's anger and his life's, fear from an emotion's flush below 0 (× 2)
   * and his life's fear. Blushing is E[0] (its own timing).
   */
  bloodStep(dt, FL = null) {
    const L = this.life, fl = (L.flush ?? 0) + (FL?.flush ?? 0), c01 = (v) => Math.max(0, Math.min(1, v));
    const T = [c01((L.exert ?? 0) + Math.max(fl, 0)), c01(Math.max(L.cold ?? 0, this.chill ?? 0)), c01((L.anger ?? 0) + (FL?.anger ?? 0)), c01((L.fear ?? 0) + Math.max(-fl, 0) * 2)];
    for (let i = 0; i < 4; i++) {
      const S = BLOOD_STATES[i], h = this.H[i];
      this.H[i] = dt === Infinity ? T[i] : h + (T[i] - h) * Math.min(1, dt / (T[i] > h ? S.rise : S.fall));
    }
  }
  /** (WP-TONGUESNEEZE) nothing of a time-based emotion or of an emotion's head far off: let go, the head and the trunk back. */
  letGo() {
    this.act = null;
    this.actW = this.lean = 0;
    this.head[0] = this.head[1] = this.head[2] = 0;
  }
  /** (FEAT-347) the eye's wetness (the tears, 0..1): a named parameter for the eye's own shader (WP-EYES2's). */
  get eyeWet() {
    return this.L[2];
  }
  /** (FEAT-347) the eyes and lids reddened (0..1): a named parameter for the eye's own shader (WP-EYES2's). */
  get lidRed() {
    return this.L[3];
  }

  /**
   * (a scarred blind eye's lid hangs half shut over it: M[0] his left, M[1] his right, 2 scarred; FEAT-476: a black eye's
   * swelling shuts its lid partly, lidSwell [his left, his right]: setSwellLids)
   */
  droop() {
    if (this.M[0] > 1.5) this.A[1] = Math.max(this.A[1], 0.5);
    if (this.M[1] > 1.5) this.A[2] = Math.max(this.A[2], 0.5);
    const S = this.lidSwell;
    if (S) (this.A[1] = Math.max(this.A[1], S[0])), (this.A[2] = Math.max(this.A[2], S[1]));
  }
  /** (FEAT-476) his marks' lids (sim/faceMarks.js markStage: a black eye's lid shut by its swelling), [his left, his right] or null. */
  setSwellLids(L = 0, R = 0) {
    const was = this.lidSwell;
    this.lidSwell = L > 0 || R > 0 ? [L, R] : null;
    if ((was?.[0] ?? 0) !== L || (was?.[1] ?? 0) !== R) this.dirty = true;
    return this;
  }

  /** (update's, level 2: a captured face (setCapture) laid over the pose) */
  captured() {
    const P = this.cap, A = this.A, B = this.B, G = this.G, T = this.T, R = this.R;
    A[0] = P.jaw;
    A[3] = P.wide;
    B[0] = P.browIn;
    B[1] = P.browOut;
    B[2] = P.corner;
    B[3] = P.lipUp;
    G[2] = P.squint;
    if (this.eyes) (A[1] = P.lidL), (A[2] = P.lidR), (G[0] = P.gazeX), (G[1] = P.gazeY);
    T[0] = P.tUp;
    T[1] = P.tOut;
    T[2] = P.funnel;
    T[3] = P.press;
    R[0] = P.rollU;
    R[1] = P.rollL;
  }

  /** (update's: the ears' small twitch now and then, a bigger one on a surprise: 0..1) */
  ear(dt) {
    if (this.earT < 0) {
      this.earAt -= dt;
      if (this.earAt > 0 && this.expr !== 'surprise') return 0;
      this.earT = 0;
      this.earAt = FACE_REST.earEvery + this.rand() * FACE_REST.earRand;
    }
    this.earT += dt;
    const u = this.earT / 0.35;
    if (u >= 1) {
      this.earT = this.expr === 'surprise' ? 0.35 : -1;
      return this.expr === 'surprise' ? FACE_REST.earSurprise : 0;
    }
    return Math.sin(u * Math.PI) * (this.expr === 'surprise' ? FACE_REST.earSurprise : FACE_REST.ear);
  }

  blink(dt) {
    return (this.blinkV = this.blinkStep(dt));
  }
  blinkStep(dt) {
    if (this.expr === 'dead' || this.expr === 'asleep' || !this.eyes) return 0;
    if (this.blinkT < 0) {
      this.blinkAt -= dt;
      if (this.blinkAt > 0) return 0;
      this.blinkT = 0;
      // (afraid or in pain: more often; now and then a double blink)
      const k = BLINK.often?.[this.expr] ?? 1;
      this.blinkAt = this.rand() < BLINK.double ? BLINK.doubleGap : (FACE_REST.blinkEvery + this.rand() * FACE_REST.blinkRand) * k;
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

  /** (WP-FACELIFE, update's at level 2) his voice's tap read and eased, its mouth made (sndM); silence past stale: shut. */
  listen(dt) {
    const tap = this.tap?.live ? this.tap : voiceTapOf(this.voice);
    if (this.tap && !this.tap.live) this.tap = null;
    const R = FACE_ANSWER.voice, S = this.snd;
    const raw = tap ? tap.read(this.sndRaw) : null;
    if (raw) this.sndT = this.t;
    else if (S.loud > 0 && this.t - this.sndT > R.stale) S.loud = 0;
    if (!raw && S.loud <= 0) return void ((S.on = false), (this.sndM.on = false));
    easeSound(S, raw ?? (this.sndRaw.loud = 0, (this.sndRaw.on = false), this.sndRaw), dt, R);
    soundMouth(S, R, this.sndM);
  }

  /**
   * A frame: level (faceLod) 2 everything, 1 blinks, 0 nothing. → whether the pose changed (the
   * figure writes it to its material then).
   */
  update(dt, level = 2) {
    if (level !== this.level) {
      this.level = level;
      this.dirty = true;
      this.eyesM();
    }
    if (level <= 0 || (level === 1 && (this.expr === 'dead' || this.expr === 'asleep' || !this.eyes))) {
      if (this.act || this.lean || this.head[0] || this.head[1] || this.head[2]) this.letGo();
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
      // (WP-TONGUESNEEZE: a time-based one's head and lean from here; its face close up only)
      if (this.act || this.lean) this.bodyStep(this.actStep(dt), false);
      else if (this.head[0] || this.head[1] || this.head[2]) this.bodyStep(0, false);
      const b = this.blink(dt);
      this.A[1] = this.A[2] = this.cur.lid + (1 - this.cur.lid) * b;
      this.droop();
      return moved || this.A[1] !== was;
    }
    this.dirty = false;
    // (a captured track playing: its frame now, as setCapture's)
    const CT = this.capTrack;
    if (CT) {
      CT.t += dt;
      if (CT.t > CT.dur && !CT.loop) (this.capTrack = null), (this.cap = null);
      else this.cap = faceFromArkit(arkitAt(CT.frames, CT.loop ? CT.t % CT.dur : CT.t, CT), this.cap ?? {});
    }
    // the expression eased in; a face in pain or under strain is never quite still
    // (a vocal sound's face over his own while it lasts: vocal)
    const VE = this.vocalExpr && this.t < this.vocalExpr.until && this.expr !== 'dead' && this.expr !== 'asleep' ? this.vocalExpr : null;
    if (this.vocalExpr && !VE) this.vocalExpr = null;
    const exS = VE ? VE.expr : this.expr;
    // (WP-EMOKEYS) an emotion keyed over it (a film's, a clip's, a game script's: feelNow), at its weight w now, eased by its
    // key: the pose and the shares between his state's and it; a dead or sleeping face as it is
    const FK = VE || this.expr === 'dead' || this.expr === 'asleep' ? null : this.feelNow();
    const w = FK ? FK.w : 0;
    // (the one that leads: the wobble, the life, the ears' surprise)
    const ex = w >= 0.5 ? FK.name : exS;
    const E = EXPRESSIONS[exS] ?? EXPRESSIONS.calm, C = this.cur;
    // (how fast: the emotion's ease, faceEmotions.json life.ease; WP-EMOTE2: edited in the ✎ Emotions editor)
    // (WP-FACELIFE: his answer to whom he faces, and the calm after it, by faceAnswer.json toward.ease)
    // (WP-EMOKEYS: under a keyed emotion its own ease, the pose following it at emotionKeys.json follow)
    const k = Math.min(1, dt * (FK ? FEEL.follow : !VE && (this.fromAnswer || (this.wasAnswer && exS === 'calm')) ? FACE_ANSWER.toward.ease : easeOf(exS)));
    // (FEAT-354: its amount, the face test's; calm's pose is all 0, so the pose scales from it; a vocal sound's in full)
    const amt = VE ? 1 : this.amount;
    // (WP-TONGUESNEEZE) a time-based one over it all at its weight aw now (its keys followed fast: FACE_ONCE.follow); none on
    // a dead or sleeping face
    if (this.act && (this.expr === 'dead' || this.expr === 'asleep')) this.act = null;
    const aw = this.act ? this.actStep(dt) : (this.actW = 0), aw1 = 1 - Math.min(1, aw), AP = this.actP;
    const kA = aw > 0 ? Math.min(1, dt * FACE_ONCE.follow) : k;
    const sA = amt * (1 - w) * aw1, EF = FK ? EXPRESSIONS[FK.name] : null, fA = FK ? FK.amount * w * aw1 : 0;
    for (const key of EKEYS) C[key] += (E[key] * sA + (EF ? EF[key] * fA : 0) + AP[key] * aw - C[key]) * kA;
    const EW = this.ew;
    EW[exS] ??= 0;
    if (FK) EW[FK.name] ??= 0;
    for (const n in EW) {
      const to = (n === exS ? sA : 0) + (FK && n === FK.name ? fA : 0);
      EW[n] += (to - EW[n]) * kA;
      if (n !== exS && (!FK || n !== FK.name) && EW[n] < 1e-3) delete EW[n];
    }
    // (a sided emotion shown on its other side: mirrored, faceShapes.js)
    const XF = this.ewFlip;
    for (const n in XF) if (!FK || n !== FK.name || !FK.flip) delete XF[n];
    if (FK?.flip) XF[FK.name] = 1;
    const live = ex === 'pain' ? FACE_REST.livePain : ex === 'strain' || ex === 'fear' || ex === 'crying' ? FACE_REST.liveStrain : FACE_REST.live;
    const wob = Math.sin(this.t * 7.3) * Math.sin(this.t * 2.1 + 1.3) * live;
    // speech over it
    const M = this.mouth, SP = this.spell;
    if (this.track) {
      this.speechT += dt;
      mouthAt(this.track, this.speechT, SP);
      if (this.speechT > this.track.dur + 0.2) this.track = null;
    } else SP.on = false;
    // (WP-FACELIFE) his voice's sound, while it plays through WebAudio: its loudness and bands (audio/voiceTap.js), eased,
    // → a mouth of its own (faceAnswer.js soundMouth), blended with the spelling's; none: the spelling's alone
    this.listen(dt);
    blendMouth(SP, this.snd.on ? this.sndM : null, FACE_ANSWER.voice, M);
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
    // (FEAT-233 T3) the tongue with the speech; the lips' funnel and press the expression's (less while he speaks) and the
    // speech's, each lip rolled in by the speech
    const T = this.T, R = this.R;
    T[0] = sp ? M.tUp : 0;
    T[1] = sp ? M.tOut : 0;
    T[2] = Math.max(0, Math.min(1, C.funnel * (sp ? 0.5 : 1) + (sp ? M.funnel : 0)));
    T[3] = Math.max(0, Math.min(1, C.press * (sp ? 0.3 : 1) + (sp ? M.press : 0)));
    R[0] = sp ? M.rollU : 0;
    R[1] = sp ? M.rollL : 0;
    // (FEAT-240) the cheeks blown out (a blowpipe's puff): the jaw shut, the lips pursed and pressed by it (faceLife.json puff.pose)
    const pf = stillFace ? 0 : Math.max(0, Math.min(1, this.puff || 0));
    if (pf > 0) {
      const P = LIFE.puff?.pose ?? {};
      this.A[0] += ((P.jaw ?? 0) - this.A[0]) * pf;
      this.A[3] += ((P.wide ?? 0) - this.A[3]) * pf;
      T[3] = Math.max(T[3], (P.press ?? 0) * pf);
    }
    // (FEAT-233 T9) his tongue's own motion over it: out past speech's, its tip up or down, to the side, a forked tip's
    // flicker; the jaw open as it needs
    R[2] = R[3] = 0;
    const tm = this.tm;
    if (tm && !stillFace) {
      tm.t += dt;
      const o = tongueMotionAt(tm.set, tm.name, tm.t, this.tmo);
      if (o.done) {
        if (tm.loop) tm.t = 0;
        else this.tm = null;
      } else {
        T[1] = Math.max(T[1], o.out);
        T[0] = Math.max(-1, Math.min(1, T[0] + o.up));
        R[2] = o.side;
        R[3] = o.flicker;
        if (o.jaw > this.A[0]) this.A[0] = o.jaw;
      }
    }
    // (WP-TONGUESNEEZE) the tongue an emotion holds out (sticking out the tongue, teasing) by its share of the face: out past
    // speech's and the motion's, its tip down or up, to the side (faceEmotions.json tongue's ranges)
    if (!stillFace) {
      let to = 0, tu = 0, ts = 0;
      for (const n in EW) {
        const g = LIFE.emotions[n]?.tongue;
        if (g) (to += (g.out ?? 0) * EW[n]), (tu += (g.up ?? 0) * EW[n]), (ts += (g.side ?? 0) * EW[n]);
      }
      if (to || tu || ts) {
        T[1] = Math.max(T[1], Math.min(TONGUE_RANGES.out[1], to));
        T[0] = Math.max(-1, Math.min(1, T[0] + tu));
        R[2] = Math.max(-1, Math.min(1, R[2] + ts));
      }
    }
    // (WP-TONGUESNEEZE) the head's turn of the emotions shown and of a time-based one, his trunk's lean
    this.bodyStep(stillFace ? 0 : aw, !stillFace);
    if (this.eyes) {
      // the gaze: to what he looks at, or glances of his own (small, every second or so); a saccade
      // is quick (the eyes there in ~50 ms), and a large one takes a blink with it
      let gx, gy;
      if (stillFace) (gx = this.gaze[0]), (gy = this.gaze[1]);
      else {
        this.glanceAt -= dt;
        if (this.glanceAt <= 0) {
          const fear = this.expr === 'fear';
          this.glanceAt = fear ? 0.25 + this.rand() * 0.5 : FACE_REST.glanceEvery + this.rand() * FACE_REST.glanceRand;
          const amp = this.look ? FACE_REST.glanceAmpLook : fear ? FACE_REST.glanceAmpFear : FACE_REST.glanceAmp;
          this.glance[0] = (this.rand() - 0.5) * 2 * amp;
          this.glance[1] = (this.rand() - 0.5) * amp * 0.8;
        }
        gx = Math.max(-0.6, Math.min(0.6, (this.look?.[0] ?? 0) + this.glance[0]));
        gy = Math.max(-0.4, Math.min(0.4, (this.look?.[1] ?? 0) + this.glance[1] + C.lookY));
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
    // (WP-EMOKEYS: under a keyed emotion its life and his state's by their shares)
    // (WP-TONGUESNEEZE: a time-based one's life over it by its weight)
    const FL0 = FK ? lifeMixed(FACE_LIFE[exS] ?? FACE_LIFE.calm, sA, FACE_LIFE[FK.name] ?? FACE_LIFE.calm, fA) : lifeScaled(FACE_LIFE[exS] ?? FACE_LIFE.calm, amt), Lf = this.life;
    // (the keyed mix's shares have the act's weight in them already; his state's own life not)
    const FL = aw > 0 ? lifeOver(FL0, FK ? 1 : aw1, this.actL, aw) : FL0;
    const breath = FL.flare > 0.4 ? 0.15 * Math.sin(this.t * 5.5) : 0;
    const e = Math.min(1, dt * 4);
    this.L[0] += (Math.max(0, FL.flare + breath) * (stillFace ? 0 : 1) - this.L[0]) * Math.min(1, dt * 8);
    this.L[1] = stillFace ? 0 : this.ear(dt);
    this.L[2] += (Math.max(Lf.tears, VE?.tears ?? 0, FL.tears) - this.L[2]) * Math.min(1, dt * 0.8);
    this.L[3] += (Math.max(Lf.red, VE?.red ?? 0, FL.red) - this.L[3]) * Math.min(1, dt * 0.5);
    this.M[2] += (Math.max(-0.5, Math.min(1, Lf.flush + FL.flush)) - this.M[2]) * e;
    this.bloodStep(dt, FL);
    // (FEAT-347) blushing: up over rise s, down over fall s, coming and going by wave while it lasts
    const bt = Math.max(0, Math.min(1, Math.max(Lf.blush, FL.blush))) * (1 - BLUSH.wave + BLUSH.wave * Math.cos((this.t * 2 * Math.PI) / BLUSH.period));
    this.E[0] += (bt - this.E[0]) * Math.min(1, dt / (bt > this.E[0] ? BLUSH.rise : BLUSH.fall));
    if (this.cap && !stillFace) this.captured();
    this.droop();
    return true;
  }
}

/**
 * What he attends to, as a world point [x, y, z] his eyes (and, part of the way, his head) turn to (render/enemies.js:
 * PLAN3 ET, the gaze by perception): what he is told to look at (e.lookAt), his aim's target (e.aimAt), the one he talks
 * to (e.talkingTo: his head), where he last saw you while he hunts you (e.lastSeen, alerted), where a noise or a light
 * drew him (e.goal, investigating); else the camera while he speaks (cam); FEAT-355: one he is told to look at and follow
 * (e.lookAtWho: a person, his head; a thing, its point; the assistant's lookAt), where he walks to (e.goal, within
 * neckTurn.json look.walk.within m: its point at look.walk.height); else nothing (his own glances).
 */
export function attendOf(e, cam = null, speaking = false) {
  if (!e) return null;
  if (e.lookAt) return e.lookAt;
  const head = (q) => (q?.p ? [q.p[0], q.p[1] + (q.eyeH ?? 1.6), q.p[2]] : Array.isArray(q) ? q : null);
  if (e.lookAtWho && !e.lookAtWho.gone) return head(e.lookAtWho);
  if (e.lookAtCam) return cam;
  if (e.aimAt) return head(e.aimAt);
  if (e.talkingTo && typeof e.talkingTo === 'object') return head(e.talkingTo) ?? cam;
  if (e.talkingTo || speaking) return cam;
  if (e.alerted && e.lastSeen) return [e.lastSeen[0], e.lastSeen[1] + 1.5, e.lastSeen[2]];
  if (e.state === 'investigate' && e.goal) return [e.goal[0], e.goal[1] + 1.2, e.goal[2]];
  const W = NECK_TURN.look.walk, g = e.goal;
  if (Array.isArray(g) && Array.isArray(e.p) && !e.dead && Math.hypot(g[0] - e.p[0], g[2] - e.p[2]) <= W.within) return [g[0], g[1] + W.height, g[2]];
  return null;
}
