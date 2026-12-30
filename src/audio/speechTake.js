/**
 * A speech kept with the rigged object (WP-LIPSYNC2, FEAT-213; the user's answer to 676-679, 2026-12-30: "I want lip sync,
 * with sound and text kept close to the rigged object, expression, emotion"). Pure (no DOM, no three.js): the Objects panel,
 * the world's imported models, human.html, the agents' library and node tests use it.
 *
 * A take: { dur, keys: [{ t, v, amp }], text, src, sound, mime, emotion, emotions, audio? }
 *   dur, keys      the mouth (audio/lipAudio.js lipTrackFromAudio's viseme keys, faceAnim.js mouthAt plays them)
 *   text           the spoken words: the captions and the lip reading (the recording drives the mouth when there is one)
 *   src            the recording's own file name (as picked)
 *   sound, mime    the sound kept with it: an object's, a file of its library entry (entry.files, its name soundPrefix…,
 *                  models.json carries it into the project); a person's, audio[sound] (agent.speech: a data URL in this
 *                  browser, a sounds/ file of the project once saved: files/project.js soundsToFiles walks `audio` maps)
 *   emotion        the line's one emotion (sim/faceEmotions.js's table by name), when it was given so
 *   emotions       the emotion track: the emotion keys (sim/emotionKeys.js normalizeEmotionKeys: u the phase of the line)
 *
 *   SPEECH                          the rules (src/files/rules/lipAudio.json speech)
 *   normalizeSpeechTake(T, o)       → the take cleaned, or null (no mouth keys); o.audio: its audio map kept (a person's)
 *   normalizeAgentSpeech(s)         → a person's take (with its sound as audio[sound]) or null
 *   speechSoundName(src, mime)      → the sound's file name kept with an object: speech-<slug>.<ext>
 *   isSpeechSound(name)             → whether an entry's file is a speech sound
 *   soundMime(name, mime)           → its audio mime type (by its extension when none is given)
 *   speechEmotions(a, dur)          → the emotion keys from { emotions } or { emotion, amount } (one key over the line)
 *   speechCaption(hf)               → the text shown and lip-read: the recording's text, else the speech line
 *   speechMouth(hf)                 → 'recording' | 'text' | null: what drives the mouth (the recording wins)
 *   EMOTION_MORPHS                  the ARKit names an emotion sets on a head's morph targets
 *   emotionMorphsAt(take, t, expression, speaking, out)
 *                                   → out { name: 0..1 }: the base expression's pose and the emotion track's at t (s into the
 *                                     line), the track's key winning by its weight; mouth channels × mouthShare while speaking
 */
import RULES from '../files/rules/lipAudio.json' with { type: 'json' };
import LIFE from '../files/rules/faceLife.json' with { type: 'json' };
import { normalizeEmotionKeys, emotionTrackAt } from '../sim/emotionKeys.js';
import { emotionName, emotionOf } from '../sim/faceEmotions.js';

export const SPEECH = RULES.speech;
const VISEME_NAMES = new Set(Object.keys(LIFE.visemes ?? {}).filter((k) => !k.startsWith('_')));
const MOUTH = new Set(SPEECH.mouthChannels);
const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

const EXT_OF = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/ogg': 'ogg', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/flac': 'flac', 'audio/opus': 'opus' };
const MIME_OF = { wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', webm: 'audio/webm', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', opus: 'audio/opus' };

/** Its audio mime type: the one given when it is audio, else by the name's extension (a WAV when unknown). */
export function soundMime(name, mime = null) {
  if (typeof mime === 'string' && /^audio\/[\w.+-]+$/i.test(mime)) return mime.toLowerCase();
  const ext = String(name ?? '').split('.').pop().toLowerCase();
  return MIME_OF[ext] ?? 'audio/wav';
}
/** The sound's file name kept with an object: soundPrefix + the recording's name (plain) + its extension. */
export function speechSoundName(src, mime = null) {
  const base = String(src ?? 'line').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'line';
  const m = soundMime(src, mime);
  const ext = /\.([a-z0-9]{2,5})$/i.exec(String(src ?? ''))?.[1]?.toLowerCase();
  return `${SPEECH.soundPrefix}${base}.${MIME_OF[ext] ? ext : EXT_OF[m] ?? 'wav'}`;
}
/** Whether a file of an entry is a speech sound (kept by name, not a mesh, texture or level). */
export const isSpeechSound = (name) => typeof name === 'string' && name.startsWith(SPEECH.soundPrefix);
const soundNameOk = (s) => typeof s === 'string' && /^[A-Za-z0-9_.-]{1,120}$/.test(s);

/**
 * The emotion track of a line: a.emotions (keys as a Rig clip's: { u, emotion, amount?, for?, side?, easeIn?, easeOut? }),
 * else a.emotion (a name; a.amount) as one key over the whole line (dur s). Names not in the table are kept (any valid name:
 * the emotion may come later, as a clip's keys).
 */
export function speechEmotions(a = {}, dur = 0) {
  if (Array.isArray(a?.emotions) && a.emotions.length) return normalizeEmotionKeys(a.emotions);
  const name = emotionName(a?.emotion ?? '');
  if (!name || name === 'calm') return [];
  return normalizeEmotionKeys([{ u: 0, emotion: name, ...(Number.isFinite(+a.amount) && a.amount !== null && a.amount !== '' ? { amount: +a.amount } : {}), ...(dur > 0 ? { for: dur } : {}) }]);
}

/**
 * A take cleaned: { dur, keys, text?, src?, sound?, mime?, emotion?, emotions?, audio? } with known visemes, times in order
 * within its length, at most lipAudio.json maxKeys keys; null when it has none. o.audio: its audio map kept ({ [sound]: a
 * data URL or a project path }, a person's: at most agentMaxBytes of sound).
 */
export function normalizeSpeechTake(T, o = {}) {
  if (!T || typeof T !== 'object' || !Array.isArray(T.keys)) return null;
  const dur = Math.min(RULES.maxSeconds, Math.max(0, +T.dur || 0));
  if (!(dur > 0)) return null;
  const keys = [];
  for (const k of T.keys) {
    const t = +k?.t, v = String(k?.v ?? '');
    if (!Number.isFinite(t) || t < 0 || t > dur || !VISEME_NAMES.has(v)) continue;
    const amp = Number.isFinite(+k.amp) ? Math.max(0, Math.min(2, +k.amp)) : 1;
    keys.push({ t: r3(t), v, amp: r3(amp) });
    if (keys.length >= RULES.maxKeys) break;
  }
  if (!keys.length) return null;
  keys.sort((a, b) => a.t - b.t);
  const out = { dur: r3(dur), keys };
  const text = typeof T.text === 'string' ? T.text.slice(0, 2000) : '';
  const src = typeof T.src === 'string' ? T.src.slice(0, 200) : '';
  if (text) out.text = text;
  if (src) out.src = src;
  if (soundNameOk(T.sound)) {
    out.sound = T.sound;
    out.mime = soundMime(T.sound, T.mime);
  }
  const emotion = emotionName(T.emotion ?? '');
  if (emotion) out.emotion = emotion;
  const emotions = Array.isArray(T.emotions) ? normalizeEmotionKeys(T.emotions) : [];
  if (emotions.length) out.emotions = emotions;
  if (o.audio && out.sound) {
    const v = T.audio?.[out.sound];
    const max = Math.ceil(SPEECH.agentMaxBytes * 4 / 3) + 64;
    if (typeof v === 'string' && ((/^data:audio\/[\w.+-]+;base64,/i.test(v) && v.length <= max) || /^sounds\/[A-Za-z0-9_.-]+$/.test(v))) out.audio = { [out.sound]: v };
  }
  return out;
}

/** A person's speech (agent.speech: WP-LIPSYNC2, human.html's 🗣 Speech): the take with its sound as audio[sound], or null. */
export function normalizeAgentSpeech(s) {
  return normalizeSpeechTake(s, { audio: true });
}

/** The text a head's speech shows and is lip-read by: the recording's words, else the speech line ('' none). */
export function speechCaption(hf) {
  const A = hf?.audioTrack;
  return (typeof A?.text === 'string' && A.text.trim()) || (typeof hf?.speech === 'string' ? hf.speech.trim() : '') || '';
}
/** What drives a head's mouth: its recording ('recording') when it has one, else its speech line ('text'), else null. */
export function speechMouth(hf) {
  if (Array.isArray(hf?.audioTrack?.keys) && hf.audioTrack.keys.length) return 'recording';
  return typeof hf?.speech === 'string' && hf.speech.trim() ? 'text' : null;
}

/** The ARKit names an emotion sets on morph targets (the rules' morphs). */
export const EMOTION_MORPHS = [...new Set(Object.values(SPEECH.morphs).flat(2))];

/** (a pose × k added into out by the rules' morphs; flip: its sides swapped; speaking: the mouth's channels × mouthShare) */
function addPose(pose, k, flip, speaking, out) {
  if (!pose || !(k > 0)) return;
  for (const key in pose) {
    const v0 = pose[key];
    if (typeof v0 !== 'number' || !v0) continue;
    let ch = key, side = 0;
    if (!SPEECH.morphs[key]) {
      const m = /^(.+)([LR])$/.exec(key);
      if (!m || !SPEECH.morphs[m[1]]) continue;
      ch = m[1];
      side = (m[2] === 'L' ? 1 : -1) * (flip ? -1 : 1);
    }
    let v = v0 * k;
    if (speaking && MOUTH.has(ch)) v *= SPEECH.mouthShare;
    const M = SPEECH.morphs[ch];
    for (const n of v > 0 ? M[0] : M[1]) {
      if (side > 0 && n.endsWith('Right')) continue;
      if (side < 0 && n.endsWith('Left')) continue;
      out[n] += Math.abs(v);
    }
  }
}
const KEY = {};
/**
 * The emotion on a head's morph targets at t s into its line: the base expression (a name of the table; calm: none) under
 * the emotion track's key at t (sim/emotionKeys.js emotionTrackAt: eased in and out), the key winning by its weight. out:
 * every EMOTION_MORPHS name set, 0..1 (reused: nothing allocated).
 */
export function emotionMorphsAt(take, t, expression = null, speaking = false, out = {}) {
  for (const n of EMOTION_MORPHS) out[n] = 0;
  const K = take?.emotions?.length ? emotionTrackAt(take.emotions, t, Math.max(0.01, +take.dur || 0.01), KEY) : null;
  const kw = K ? clamp01(K.w) : 0;
  const base = expression && expression !== 'calm' ? emotionOf(expression) : null;
  if (base && kw < 1) addPose(base.pose, 1 - kw, false, speaking, out);
  if (K) addPose(emotionOf(K.name)?.pose, (K.amount ?? 1) * K.w, K.flip, speaking, out);
  for (const n of EMOTION_MORPHS) out[n] = clamp01(out[n]);
  return out;
}
