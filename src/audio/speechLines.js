/**
 * Text lines with text-to-speech (request 2026-12-16): a line has its text, who says it and the
 * character's emotion; the emotion sets the voice type, tone and speed, and the line can override
 * any of them. Lines are kept in this browser (fireSim.textLines), edited by the 💬 Text & speech
 * pane (audio/speechPanel.js) and by the editor assistant's speech tools (editor/assistantSpeech.js).
 *
 *   EMOTION_VOICES   emotion → { voiceType, tone, speed, pitch, loud, breath, rough, label }
 *   VOICE_TYPES      voice types (natural, bright, hard, soft, quick, shaky, hushed, loud, breathy, deep)
 *   TONES            tones (even, warm, sharp, low, high, open, tense, careful, friendly, carrying, airy, firm, breaking)
 *   normalizeLine(line)          one line made clean: { id, name, text, speaker, emotion, voiceType, tone, speed, trigger, key, signal, enabled }
 *   resolveSpeech(line, opts)    the voice + speech settings (pitch, rate, volume, speech voice) from the character's voice and the line's emotion
 *   speakLine(line, opts)        say it through the browser's speech synthesis (SpeechSynthesisUtterance); no speech → { spoken: false }
 *   loadSpeechLines / saveSpeechLines / addSpeechLine / updateSpeechLine / removeSpeechLine / findSpeechLine
 *   dueSpeechLines(lines, state) the lines whose trigger fires (start, press, enterArea, signal)
 *
 * Pure at import: audio/voice.js only does maths; the browser is touched when speakLine runs.
 */
import { resolveVoice, speechFor } from './voice.js';

export const SPEECH_KEY = 'fireSim.textLines';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v, d, a, b) => (Number.isFinite(+v) ? clamp(+v, a, b) : d);
const str = (v, d = '', n = 2000) => String(v ?? d).trim().slice(0, n);

/**
 * Each emotion sets how a character sounds: the voice type, the tone, and the speed (a multiplier
 * on the character's own speaking rate), with pitch (semitones), loudness, breath and roughness.
 */
export const EMOTION_VOICES = {
  neutral: { label: 'Neutral', voiceType: 'natural', tone: 'even', speed: 1, pitch: 0, loud: 1, breath: 0, rough: 0 },
  happy: { label: 'Happy', voiceType: 'bright', tone: 'warm', speed: 1.12, pitch: 2.5, loud: 1.1, breath: 0.1, rough: 0 },
  angry: { label: 'Angry', voiceType: 'hard', tone: 'sharp', speed: 1.08, pitch: -1.5, loud: 1.3, breath: 0, rough: 0.45 },
  sad: { label: 'Sad', voiceType: 'soft', tone: 'low', speed: 0.82, pitch: -2, loud: 0.8, breath: 0.28, rough: 0.08 },
  surprised: { label: 'Surprised', voiceType: 'quick', tone: 'open', speed: 1.2, pitch: 3.5, loud: 1.12, breath: 0.1, rough: 0 },
  scared: { label: 'Scared', voiceType: 'shaky', tone: 'tense', speed: 1.25, pitch: 2.5, loud: 0.95, breath: 0.32, rough: 0.18 },
  cautious: { label: 'Cautious', voiceType: 'hushed', tone: 'careful', speed: 0.88, pitch: -0.8, loud: 0.78, breath: 0.22, rough: 0.05 },
  waving: { label: 'Friendly (waving)', voiceType: 'bright', tone: 'friendly', speed: 1.08, pitch: 2, loud: 1.1, breath: 0.06, rough: 0 },
  shouting: { label: 'Shouting', voiceType: 'loud', tone: 'carrying', speed: 1.12, pitch: 1.5, loud: 1.45, breath: 0.05, rough: 0.3 },
  whispering: { label: 'Whispering', voiceType: 'breathy', tone: 'airy', speed: 0.85, pitch: 0.5, loud: 0.55, breath: 0.55, rough: 0.04 },
  urgent: { label: 'Urgent', voiceType: 'quick', tone: 'firm', speed: 1.25, pitch: 1, loud: 1.18, breath: 0.05, rough: 0.12 },
  pain: { label: 'In pain', voiceType: 'strained', tone: 'breaking', speed: 0.92, pitch: 1, loud: 1.05, breath: 0.32, rough: 0.42 },
};
export const EMOTION_SPEECH_KEYS = Object.keys(EMOTION_VOICES);

/** Voice types: a colour of the voice (pitch, rate, loudness, breath, roughness changes). */
export const VOICE_TYPES = {
  natural: { label: 'Natural', pitch: 0, rate: 1, loud: 1, breath: 0, rough: 0 },
  bright: { label: 'Bright', pitch: 1.5, rate: 1.04, loud: 1.06, breath: 0.04, rough: 0 },
  hard: { label: 'Hard', pitch: -1.2, rate: 1.0, loud: 1.12, breath: 0, rough: 0.22 },
  soft: { label: 'Soft', pitch: -1.2, rate: 0.95, loud: 0.9, breath: 0.14, rough: 0 },
  quick: { label: 'Quick', pitch: 0.5, rate: 1.1, loud: 1.02, breath: 0.02, rough: 0 },
  shaky: { label: 'Shaky', pitch: 0.6, rate: 1.0, loud: 0.95, breath: 0.22, rough: 0.12 },
  hushed: { label: 'Hushed', pitch: -0.5, rate: 0.95, loud: 0.8, breath: 0.24, rough: 0 },
  loud: { label: 'Loud', pitch: 0.4, rate: 1.02, loud: 1.24, breath: 0, rough: 0.12 },
  breathy: { label: 'Breathy', pitch: 0.3, rate: 0.96, loud: 0.88, breath: 0.32, rough: 0 },
  deep: { label: 'Deep', pitch: -3, rate: 0.97, loud: 1.02, breath: 0.02, rough: 0.08 },
  strained: { label: 'Strained', pitch: 0.8, rate: 0.98, loud: 1.02, breath: 0.16, rough: 0.24 },
};
export const VOICE_TYPE_KEYS = Object.keys(VOICE_TYPES);

/** Tones: the emotional colour of a line on top of the voice type. */
export const TONES = {
  even: { label: 'Even', pitch: 0, rate: 1, loud: 1, breath: 0, rough: 0 },
  warm: { label: 'Warm', pitch: 0.5, rate: 1.0, loud: 1.03, breath: 0.04, rough: 0 },
  sharp: { label: 'Sharp', pitch: 0.5, rate: 1.03, loud: 1.06, breath: 0, rough: 0.12 },
  low: { label: 'Low', pitch: -1.8, rate: 0.97, loud: 0.94, breath: 0.06, rough: 0.04 },
  high: { label: 'High', pitch: 2, rate: 1.02, loud: 1.04, breath: 0, rough: 0 },
  open: { label: 'Open', pitch: 1.4, rate: 1.03, loud: 1.06, breath: 0.04, rough: 0 },
  tense: { label: 'Tense', pitch: 0.7, rate: 1.05, loud: 0.98, breath: 0.12, rough: 0.12 },
  careful: { label: 'Careful', pitch: -0.7, rate: 0.97, loud: 0.93, breath: 0.1, rough: 0 },
  friendly: { label: 'Friendly', pitch: 1, rate: 1.02, loud: 1.04, breath: 0.02, rough: 0 },
  carrying: { label: 'Carrying', pitch: 0.5, rate: 1.02, loud: 1.16, breath: 0, rough: 0.08 },
  airy: { label: 'Airy', pitch: 0.2, rate: 0.96, loud: 0.86, breath: 0.3, rough: 0 },
  firm: { label: 'Firm', pitch: 0.3, rate: 1.04, loud: 1.08, breath: 0, rough: 0.1 },
  breaking: { label: 'Breaking', pitch: 1, rate: 0.96, loud: 0.96, breath: 0.2, rough: 0.14 },
};
export const TONE_KEYS = Object.keys(TONES);

export const SPEECH_TRIGGERS = { none: 'Not triggered (speak by hand)', start: 'When the scene starts', press: 'A key or button press', enterArea: 'Someone enters an area', signal: 'A named event (signal)' };
export const SPEECH_TRIGGER_KEYS = Object.keys(SPEECH_TRIGGERS);

/** One text line made clean. Emotion sets voice type, tone and speed when not given. */
export function normalizeLine(l = {}, k = 0) {
  const src = l && typeof l === 'object' ? l : {};
  const text = str(src.text, '', 2000);
  const name = str(src.name, '', 60) || (text ? text.slice(0, 32) : `Line ${k + 1}`);
  const emotion = EMOTION_SPEECH_KEYS.includes(src.emotion) ? src.emotion : 'neutral';
  const E = EMOTION_VOICES[emotion];
  const voiceType = VOICE_TYPE_KEYS.includes(src.voiceType) ? src.voiceType : E.voiceType;
  const tone = TONE_KEYS.includes(src.tone) ? src.tone : E.tone;
  const trigger = SPEECH_TRIGGER_KEYS.includes(src.trigger) ? src.trigger : 'none';
  const id = str(src.id, '', 40) || `line-${k + 1}`;
  return {
    id,
    name,
    text,
    speaker: str(src.speaker, '', 60),
    emotion,
    voiceType,
    tone,
    speed: +num(src.speed, E.speed, 0.5, 2).toFixed(3),
    trigger,
    ...(trigger === 'press' ? { key: str(src.key, 'E', 16).toUpperCase() } : {}),
    ...(trigger === 'signal' ? { signal: str(src.signal, '', 60) } : {}),
    ...(src.lang ? { lang: str(src.lang, '', 12) } : {}),
    ...(src.speech ? { speech: str(src.speech, '', 80) } : {}),
    enabled: src.enabled !== false,
  };
}

export function findSpeechLine(lines, ref) {
  const w = String(ref ?? '').trim().toLowerCase();
  return (Array.isArray(lines) ? lines : []).find((l) => l.id === ref || l.name.toLowerCase() === w || l.id.toLowerCase() === w) ?? null;
}

/** Change one line's fields; keeps its id. */
export function updateSpeechLine(lines, ref, patch = {}) {
  const list = (Array.isArray(lines) ? lines : []).map((l, k) => normalizeLine(l, k));
  const k = list.findIndex((l) => l.id === ref || l.name.toLowerCase() === String(ref ?? '').trim().toLowerCase());
  if (k < 0) throw new Error(`No text line “${ref}” (lines: ${list.map((l) => l.name).join(', ') || 'none'}).`);
  const cur = list[k];
  const p = { ...patch };
  // (a new emotion brings its own voice type, tone and speed where the old emotion's were still in use)
  if (p.emotion && p.emotion !== cur.emotion) {
    const old = EMOTION_VOICES[cur.emotion] ?? EMOTION_VOICES.neutral;
    const nw = EMOTION_VOICES[p.emotion] ?? EMOTION_VOICES.neutral;
    if (p.voiceType === undefined && cur.voiceType === old.voiceType) p.voiceType = nw.voiceType;
    if (p.tone === undefined && cur.tone === old.tone) p.tone = nw.tone;
    if (p.speed === undefined && Math.abs(cur.speed - old.speed) < 1e-6) p.speed = nw.speed;
  }
  const next = normalizeLine({ ...cur, ...p, id: cur.id }, k);
  list[k] = next;
  return list;
}

/** Add a line (needs text); its id is made unique. */
export function addSpeechLine(lines, def = {}) {
  const list = (Array.isArray(lines) ? lines : []).map((l, k) => normalizeLine(l, k));
  const text = str(def.text, '', 2000);
  if (!text) throw new Error('A text line needs its text.');
  const baseId = str(def.id, '', 30).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `line-${list.length + 1}`;
  let id = baseId, n = 2;
  while (list.some((l) => l.id === id)) id = `${baseId}-${n++}`;
  const line = normalizeLine({ ...def, id }, list.length);
  if (!line.name) line.name = text.slice(0, 32);
  list.push(line);
  return { lines: list, line };
}

export function removeSpeechLine(lines, ref) {
  const list = (Array.isArray(lines) ? lines : []).map((l, k) => normalizeLine(l, k));
  const k = list.findIndex((l) => l.id === ref || l.name.toLowerCase() === String(ref ?? '').trim().toLowerCase());
  if (k < 0) throw new Error(`No text line “${ref}”.`);
  const [removed] = list.splice(k, 1);
  return { lines: list, removed };
}

/** The lines saved in this browser. */
export function loadSpeechLines(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(SPEECH_KEY) ?? '[]');
    return (Array.isArray(raw) ? raw : []).map((l, k) => normalizeLine(l, k));
  } catch {
    return [];
  }
}
export function saveSpeechLines(lines, storage = globalThis.localStorage) {
  try {
    storage?.setItem(SPEECH_KEY, JSON.stringify((Array.isArray(lines) ? lines : []).map((l, k) => normalizeLine(l, k))));
    return true;
  } catch {
    return false;
  }
}

/** Example lines, one for each kind of emotion (the ◌ buttons in the pane and getSpeechLine's examples). */
export function speechExampleLines() {
  return [
    { id: 'line-greeting', name: 'Greeting', text: 'Hello there! Good to see you.', speaker: 'Mira', emotion: 'waving', trigger: 'start' },
    { id: 'line-stop', name: 'Angry warning', text: 'I told you to stay back! Drop it, now!', speaker: 'Captain Reed', emotion: 'angry', trigger: 'press', key: 'E' },
    { id: 'line-help', name: 'Urgent call', text: 'We need help over here, quick!', speaker: 'Medic', emotion: 'urgent', trigger: 'signal', signal: 'help' },
    { id: 'line-scared', name: 'Scared whisper', text: 'Is… is anyone there? Please…', speaker: 'Jonas', emotion: 'scared', voiceType: 'hushed', tone: 'tense', speed: 0.95 },
    { id: 'line-sorry', name: 'Sad apology', text: 'I am sorry. I should have been faster.', speaker: 'Elena', emotion: 'sad', speed: 0.8 },
  ].map((l, k) => normalizeLine(l, k));
}

/**
 * The voice and the speech settings for a line. The character's own voice (agentVoice: the agent's
 * saved voice, audio/voice.js) is changed by the emotion's voice type, tone and speed (and the
 * line's own overrides). → { text, emotion, voiceType, tone, speed, voice (audio/voice.js fields),
 * settings (speechFor: { voice, pitch, rate, volume }), style }.
 * opts: { agentVoice, seed, voices, volume }
 */
export function resolveSpeech(line, opts = {}) {
  const L = normalizeLine(line);
  const E = EMOTION_VOICES[L.emotion];
  const V = VOICE_TYPES[L.voiceType] ?? VOICE_TYPES[E.voiceType] ?? VOICE_TYPES.natural;
  const T = TONES[L.tone] ?? TONES[E.tone] ?? TONES.even;
  const own = { ...(opts.agentVoice && typeof opts.agentVoice === 'object' ? opts.agentVoice : {}), ...(L.lang ? { lang: L.lang } : {}), ...(L.speech ? { speech: L.speech } : {}) };
  const base = resolveVoice(own, { seed: opts.seed ?? (L.speaker || L.name || 'speaker') });
  const voice = {
    ...base,
    pitch: +clamp(base.pitch + (E.pitch ?? 0) + V.pitch + T.pitch, -8, 8).toFixed(3),
    rate: +clamp(base.rate * L.speed * V.rate * T.rate, 0.6, 1.6).toFixed(3),
    loud: +clamp(base.loud * (E.loud ?? 1) * V.loud * T.loud, 0.4, 1.6).toFixed(3),
    breath: +clamp(base.breath + (E.breath ?? 0) + V.breath + T.breath, 0, 1).toFixed(3),
    rough: +clamp(base.rough + (E.rough ?? 0) + V.rough + T.rough, 0, 1).toFixed(3),
  };
  const settings = speechFor(voice, opts.voices ?? [], { volume: opts.volume ?? SPEECH_VOLUME });
  return { text: L.text, emotion: L.emotion, voiceType: L.voiceType, tone: L.tone, speed: L.speed, voice, settings, style: { label: E.label, voiceLabel: V.label, toneLabel: T.label } };
}

/**
 * Say a line through the browser's speech synthesis, in the resolved voice.
 * opts: { agentVoice, voices, volume, now (cancel what is speaking first), ss, Utterance }
 * → { spoken, text, emotion, voiceType, tone, speed, settings, reason? }.
 */
export function speakLine(line, opts = {}) {
  const L = normalizeLine(line);
  const R = resolveSpeech(L, opts);
  const out = { spoken: false, text: R.text, emotion: R.emotion, voiceType: R.voiceType, tone: R.tone, speed: R.speed, pitch: R.settings.pitch, rate: R.settings.rate, volume: R.settings.volume };
  if (!L.enabled) return { ...out, reason: 'the line is off' };
  if (!L.text) return { ...out, reason: 'the line has no text' };
  const win = typeof window !== 'undefined' ? window : globalThis;
  const ss = opts.ss ?? win?.speechSynthesis;
  const U = opts.Utterance ?? globalThis.SpeechSynthesisUtterance ?? win?.SpeechSynthesisUtterance;
  if (!ss || !U) return { ...out, reason: 'speech synthesis is not available here' };
  try {
    const u = new U(L.text);
    u.rate = R.settings.rate;
    u.pitch = R.settings.pitch;
    u.volume = R.settings.volume;
    if (R.settings.voice) {
      u.voice = R.settings.voice;
      if (R.settings.voice.lang) u.lang = R.settings.voice.lang;
    }
    if (opts.now !== false && ss.speaking) ss.cancel?.();
    if (typeof ss.speak === 'function') ss.speak(u);
    else if (typeof ss.speak === 'object' && ss.speak) ss.speak(u);
    return { ...out, spoken: true };
  } catch (e) {
    return { ...out, reason: String(e?.message ?? e) };
  }
}

/**
 * The lines that should be said now for a state: { started, keys: [..], signals: [..], inArea:
 * (line) => true | true }. Each line's trigger: start, press (key), signal (name), enterArea.
 * → the matching enabled lines, in order.
 */
export function dueSpeechLines(lines, state = {}) {
  const keys = new Set((state.keys ?? []).map((k) => String(k).toUpperCase()));
  const signals = new Set((state.signals ?? []).map((s) => String(s)));
  return (Array.isArray(lines) ? lines : [])
    .map((l, k) => normalizeLine(l, k))
    .filter((l) => {
      if (!l.enabled || !l.text) return false;
      if (l.trigger === 'start') return !!state.started;
      if (l.trigger === 'press') return keys.has(String(l.key ?? 'E').toUpperCase());
      if (l.trigger === 'signal') return !!l.signal && signals.has(l.signal);
      if (l.trigger === 'enterArea') return typeof state.inArea === 'function' ? !!state.inArea(l) : !!state.inArea;
      return false;
    });
}

/** A short read-out of a line's voice: "angry · hard · sharp · speed 1.08". */
/**
 * The speech's volume for a voice at its own loudness (loud 1): under the speech engine's ceiling (its
 * volume 0..1), so an emotion that is louder (angry, urgent) is heard louder, not clipped at 1 as a calm one is.
 */
export const SPEECH_VOLUME = 0.8;

export function lineVoiceText(line) {
  const L = normalizeLine(line);
  const E = EMOTION_VOICES[L.emotion];
  // (in a sentence: every label in lower case, as the emotion's)
  return `${E.label.toLowerCase()} · ${String(VOICE_TYPES[L.voiceType]?.label ?? L.voiceType).toLowerCase()} · ${String(TONES[L.tone]?.label ?? L.tone).toLowerCase()} tone · speed ×${(+L.speed).toFixed(2)}`;
}
