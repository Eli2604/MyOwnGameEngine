import { sceneSound } from './sceneSound.js';
import { speechFor, resolveVoice, renderVocal } from './voice.js';

/**
 * Radio traffic: a squelch, the message spoken by the browser's speech synthesis (quick and a
 * little pitched, like a voice over a handset), and the squelch tail. Each in his own voice
 * (audio/voice.js speechFor: the speech voice of his sex and language, his pitch and rate); none
 * given: the caller's and the reply's two voices of old.
 * Needs a user gesture first (browser autoplay rules); silently does nothing where audio or
 * speech is not available (Node, locked-down frames).
 */
let ctx = null;
let enabled = true;
export function setRadioSound(v) {
  enabled = v;
  if (!v) globalThis.speechSynthesis?.cancel?.();
}

function squelch(t, tail) {
  const n = ctx.sampleRate * 0.2;
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1700;
  bp.Q.value = 0.9;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.25, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t + (tail ? 0.18 : 0.12));
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(t);
  src.stop(t + 0.2);
  if (!tail) {
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.frequency.value = 1150;
    og.gain.setValueAtTime(0.08, t + 0.02);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(og).connect(ctx.destination);
    o.start(t + 0.02);
    o.stop(t + 0.1);
  }
}

// (the two voices of old, the radio's caller and the other end, where no man's voice is given)
const CALLER = resolveVoice({ sex: 1, pitch: 1, rate: 1.12 }, { seed: 'caller' });
const REPLY = resolveVoice({ sex: 1, pitch: -4, rate: 1.12 }, { seed: 'reply' });

/** An utterance in a voice (audio/voice.js resolveVoice): its speech voice, pitch, rate and volume. */
function utter(text, V, o = {}) {
  const ss = window.speechSynthesis;
  const u = new SpeechSynthesisUtterance(text);
  const S = speechFor(V, ss?.getVoices?.() ?? [], o);
  u.rate = S.rate;
  u.pitch = S.pitch;
  u.volume = S.volume;
  if (S.voice) {
    u.voice = S.voice;
    u.lang = S.voice.lang;
  }
  return u;
}

/** Say a radio message. reply: the other end (a different, lower voice); voice: his own (audio/voice.js). */
export function radioSay(text, { reply = false, voice = null, volume = 0.9 } = {}) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      ctx ??= sceneSound.context(new AC(), 'radio');
      if (ctx.state === 'suspended') ctx.resume();
      squelch(ctx.currentTime, false);
    }
    const ss = window.speechSynthesis;
    if (!ss) return;
    const u = utter(text.replace(/·/g, ',').toLowerCase(), voice ?? (reply ? REPLY : CALLER), { volume, rate: voice ? 1.1 : 1 });
    u.onend = () => ctx && squelch(ctx.currentTime, true);
    sceneSound.speak(u); // (cancelled when the scene is left: audio/sceneSound.js)
  } catch {
    // no audio here
  }
}

// (the same shout not again within SHOUT_AGAIN s, and none queued behind a voice still waiting: a fight's
// "Man down!" from each of a team is one call, not a minute of them)
const SHOUT_AGAIN = 5;
const shouted = new Map();
/**
 * A shout ("Frag out!", "Medic!", "Go, go, go!"): the voice straight, no handset; in his own voice
 * (audio/voice.js), as loud as he is near (volume: speechVolumeAt his distance).
 */
export function shoutSay(text, { voice = null, volume = 1 } = {}) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const ss = window.speechSynthesis;
    if (!ss || ss.pending) return;
    const now = performance.now() / 1000;
    if (now - (shouted.get(text) ?? -Infinity) < SHOUT_AGAIN) return;
    shouted.set(text, now);
    const u = utter(text.toLowerCase(), voice ?? SHOUTER, { shout: true, rate: 1.2, volume });
    sceneSound.speak(u); // (cancelled when the scene is left: audio/sceneSound.js)
  } catch {
    // no speech here
  }
}
const SHOUTER = resolveVoice({ sex: 1, pitch: -2, rate: 1.1 }, { seed: 'shouter' });

/**
 * A line said (a conversation's: story/dialogueBox.js; the Rig's ▶ preview; a word ashore, heard near): in
 * his voice, the last line cut short (now), or only when nobody is speaking (idle).
 */
export function voiceSay(text, voice, { now = true, volume = 1, idle = false } = {}) {
  if (!enabled || typeof window === 'undefined' || !text) return false;
  try {
    const ss = window.speechSynthesis;
    if (!ss || (idle && (ss.speaking || ss.pending))) return false;
    if (now && (ss.speaking || ss.pending)) ss.cancel();
    return sceneSound.speak(utter(String(text), voice, { volume }));
  } catch {
    return false;
  }
}

/**
 * A vocal sound of a voice heard as it is (the Rig's ▶ preview): rendered by the formant synthesiser
 * (audio/voice.js renderVocal) and played straight, no place, no room. Returns its length (s) or 0.
 */
export function playVocal(kind, V, state = null) {
  if (typeof window === 'undefined') return 0;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return 0;
    ctx ??= sceneSound.context(new AC(), 'radio');
    if (ctx.state === 'suspended') ctx.resume();
    const r = renderVocal(kind, V, { state, seed: 1 + Math.floor(Math.random() * 3) });
    const buf = ctx.createBuffer(1, r.data.length, r.sr);
    buf.getChannelData(0).set(r.data);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.7 * (V.loud ?? 1);
    src.connect(g).connect(ctx.destination);
    src.start();
    return r.dur;
  } catch {
    return 0;
  }
}

/** A flashbang's bang: a short, very loud crack of noise. */
export function flashBang() {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx ??= sceneSound.context(new AC(), 'radio');
    const t = ctx.currentTime, n = ctx.sampleRate * 0.6;
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.08));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.9;
    src.connect(g).connect(ctx.destination);
    src.start(t);
  } catch {
    // no audio here
  }
}
