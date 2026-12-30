/**
 * A phone call and a text (FEAT-458 WP-PHONECALL; docs/engine/people/humans-and-archetypes.md#a-phone-call-and-a-text):
 * the cellphone (the 📦 library's kit/tools/cellphone) taken from his right trouser pocket and looked at, held to his ear
 * while he talks (his free hand making its point, his lips on a murmur close up) or held in both hands while he writes
 * (both thumbs on its screen, his head down), and put away. The rig clips (phoneTake, phoneToEar, phoneCall, phoneFromEar,
 * phoneText, phoneStow) keep their object (src/files/rules/clipObjects.json: type phone, its track held); where the hand
 * takes it and how he stands, src/files/rules/phoneCalls.json. Pure: no three.js.
 *
 *   PHONE_RULES                  the rules file
 *   PHONE_CLIPS                  the clips' names; PHONE_LOOPS the looped ones (the call, the text)
 *   phonePlace(id)               a place of the rules' ({ at, dir, edge, pole, head, spine, left, leftW, poleL }; 'rest':
 *                                the hand at his side, no phone in it: dir null)
 *   phonePlaceAt(name, t)        the clip's place at t (its key places eased between): { at, dir, edge, kW, pole, head,
 *                                spine, left, leftW, poleL }; kW how much the hand is turned to the phone's way (0 at rest)
 *   phoneSteps(kind, s)          a call ('call') or a text ('text') of s s: the clips in turn [{ anim, dur }] (the take, to
 *                                the ear, the call, from the ear, the stow; the take, the text, the stow)
 *   phoneAnimAt(steps, since)    the step at since s from its start: { anim, i, t, done }
 *   phoneHandPose(name, clock)   the hands' poses on the phone now (the rig file's poses: { R, L? }), or null
 *   murmurLine(clock)            what his lips say on the call now
 *   residentPhone(e, now, o)     a city resident's calls (src/world/life/life.js): the clip to show (e.anim) or null;
 *                                o: { standing (at a place, idle), left (s he stays there), id, age }
 *   actorPhone(kind)             an actor's act (sim/acts.js: library/models/actor.json's phone, phoneText): its steps
 */
import RULES from '../files/rules/phoneCalls.json' with { type: 'json' };
import { clipLength } from './clipObjects.js';

export const PHONE_RULES = RULES;
export const PHONE_CLIPS = Object.keys(RULES.clips ?? {});
export const PHONE_LOOPS = { phoneCall: 1, phoneText: 1 };

const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const lerp = (a, b, k) => a.map((v, i) => v + ((b?.[i] ?? v) - v) * k);
const norm = (v) => {
  const L = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / L, v[1] / L, v[2] / L];
};

/** A place of the rules': the hand at his side ('rest': no phone in it) or one of places. */
export function phonePlace(id) {
  const R = RULES.rest;
  if (id === 'rest' || !RULES.places?.[id]) return { at: R.R.slice(), dir: null, edge: null, pole: R.poleR.slice(), head: [0, 0, 0], spine: 0, left: R.L.slice(), leftW: 0, poleL: R.poleL.slice() };
  const P = RULES.places[id];
  return {
    at: P.at.slice(), dir: norm(P.dir), edge: norm(P.edge), pole: (P.pole ?? R.poleR).slice(), head: (P.head ?? [0, 0, 0]).slice(), spine: P.spine ?? 0,
    left: (P.left ?? R.L).slice(), leftW: P.left ? P.leftW ?? 1 : 0, poleL: (P.poleL ?? R.poleL).slice(),
  };
}

/** Two places blended (k 0 a .. 1 b): the phone's way from the one that has it where the other is at rest. */
function blend(a, b, k) {
  const dir = a.dir && b.dir ? norm(lerp(a.dir, b.dir, k)) : (a.dir ?? b.dir)?.slice() ?? null;
  const edge = a.edge && b.edge ? norm(lerp(a.edge, b.edge, k)) : (a.edge ?? b.edge)?.slice() ?? null;
  const kW = (a.dir ? 1 - k : 0) + (b.dir ? k : 0);
  return {
    at: lerp(a.at, b.at, k), dir, edge, kW, pole: lerp(a.pole, b.pole, k), head: lerp(a.head, b.head, k), spine: a.spine + (b.spine - a.spine) * k,
    left: lerp(a.left, b.left, k), leftW: a.leftW + (b.leftW - a.leftW) * k, poleL: lerp(a.poleL, b.poleL, k),
  };
}

/** The clip's place at t: its key places ([t, place]) eased (smoothstep) between, held before the first and past the last. */
export function phonePlaceAt(name, t) {
  const K = RULES.clips?.[name];
  if (!K?.length) return null;
  if (t <= K[0][0] || K.length === 1) return blend(phonePlace(K[0][1]), phonePlace(K[0][1]), 0);
  for (let i = 1; i < K.length; i++) {
    if (t <= K[i][0]) {
      const [t0, a] = K[i - 1], [t1, b] = K[i];
      return blend(phonePlace(a), phonePlace(b), sm((t - t0) / (t1 - t0 || 1)));
    }
  }
  const last = K[K.length - 1][1];
  return blend(phonePlace(last), phonePlace(last), 0);
}

/** A clip's length (s): its held track's (clipObjects.json). */
export const phoneClipLength = (name) => clipLength(name) || 1;

/** A call ('call') or a text ('text') of s s: the clips in turn, each its length (the loop's: s). */
export function phoneSteps(kind = 'call', s = 20) {
  const L = phoneClipLength;
  const mid = kind === 'text' ? [{ anim: 'phoneText', dur: s }] : [{ anim: 'phoneToEar', dur: L('phoneToEar') }, { anim: 'phoneCall', dur: s }, { anim: 'phoneFromEar', dur: L('phoneFromEar') }];
  return [{ anim: 'phoneTake', dur: L('phoneTake') }, ...mid, { anim: 'phoneStow', dur: L('phoneStow') }];
}
/** How long the steps take (s). */
export const stepsLength = (steps) => steps.reduce((a, s) => a + s.dur, 0);

/** The step at since s from the start: { anim, i, t (into it), done } (done: past the last). */
export function phoneAnimAt(steps, since) {
  let t = Math.max(0, since);
  for (let i = 0; i < steps.length; i++) {
    if (t < steps[i].dur) return { anim: steps[i].anim, i, t, done: false };
    t -= steps[i].dur;
  }
  return { anim: null, i: steps.length, t, done: true };
}

/**
 * The hands' poses on the phone in clip name at the figure's clock (the rig file's poses; operator/figureDetail.js
 * handPoseOf: seen on the close rungs only): the call hand's grip round it; writing, a thumb over the screen each, one
 * pressing it in turn (handPose.tapEvery s). null: not a phone clip.
 */
export function phoneHandPose(name, clock = 0) {
  if (!RULES.clips?.[name]) return null;
  const H = RULES.handPose;
  if (name !== 'phoneText') return { R: H.hold };
  const k = Math.floor(clock / (H.tapEvery || 0.3)) % 2;
  return { R: k ? H.thumb : H.tap, L: k ? H.tap : H.thumb };
}

/** What his lips say on the call now (a line every murmur.lineEvery s). */
export function murmurLine(clock = 0, seed = 0) {
  const M = RULES.murmur;
  const n = M.lines?.length ?? 0;
  return n ? M.lines[(Math.floor(clock / (M.lineEvery || 3)) + seed) % n] : '';
}

/** A number in [0, 1) from two (a resident and a time's tick): the same every time, nothing drawn from a stream. */
export function hash01(a, b) {
  let h = (Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const idNum = (id) => {
  if (Number.isFinite(+id)) return +id;
  let h = 7;
  for (const c of String(id ?? '')) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return h;
};

/**
 * A city resident's calls (src/world/life/life.js updateRecs, the near ones'): standing about at a place (o.standing),
 * each city.tick s a chance of tick / every × his age's share that he takes a call or writes a text (text of them texts),
 * only if he stays there long enough for all of it (o.left s); its clips in turn while it lasts. Off his place (o.standing
 * false: his plan moves him on, a danger) the phone is gone at once. → the clip to show, or null (his own).
 */
export function residentPhone(e, now, o = {}) {
  const C = RULES.city;
  const P = e.phone;
  if (P) {
    const at = phoneAnimAt(P.steps, now - P.t0);
    if (!o.standing || at.done) {
      e.phone = null;
      e.phoneTick = Math.floor(now / C.tick);
      return null;
    }
    return at.anim;
  }
  if (!o.standing) return null;
  const tick = Math.floor(now / C.tick);
  if (e.phoneTick === tick) return null;
  e.phoneTick = tick;
  const id = idNum(o.id ?? e.resident);
  const share = (C.ages?.[o.age] ?? 1) * (C.tick / C.every);
  if (!(hash01(id, tick) < share)) return null;
  const r = hash01(id + 1, tick);
  const kind = r < C.text ? 'text' : 'call';
  const span = kind === 'text' ? C.textFor : C.callFor;
  const s = span[0] + (span[1] - span[0]) * hash01(id + 2, tick);
  const steps = phoneSteps(kind, s);
  if (!(stepsLength(steps) < (o.left ?? Infinity))) return null;
  e.phone = { kind, steps, t0: now };
  return steps[0].anim;
}

/** An actor's phone act (sim/acts.js: library/models/actor.json's phone, phoneText): its steps, the talk the rules' actor's. */
export function actorPhone(kind = 'call') {
  const A = RULES.actor;
  return phoneSteps(kind, (kind === 'text' ? A.textFor : A.callFor)[0]);
}
