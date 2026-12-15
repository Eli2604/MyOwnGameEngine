/**
 * The editor assistant's text-and-speech tools (request 2026-12-16): the lines of text in the
 * 💬 Text & speech store (audio/speechLines.js, fireSim.textLines) — list them, read one, list the
 * emotions and their voice types/tones, add, change, remove, and speak a line with its emotion's
 * voice type, tone and speed through the browser's text-to-speech (audio/radio.js voiceSay is the
 * same browser speech, here with the emotion's pitch, rate and voice type applied).
 *
 * Speech lines are kept as an array of normalized lines; add/update/remove are library edits
 * (assistantApi.js target 'speechLines', one undo step each). speakLine is a view tool: it only
 * says the line aloud.
 */
import {
  EMOTION_VOICES, EMOTION_SPEECH_KEYS, VOICE_TYPES, VOICE_TYPE_KEYS, TONES, TONE_KEYS, SPEECH_TRIGGERS,
  loadSpeechLines, saveSpeechLines, addSpeechLine as addLineFn, updateSpeechLine as updateLineFn,
  removeSpeechLine as removeLineFn, findSpeechLine, speechExampleLines, resolveSpeech, speakLine as sayLine,
  lineVoiceText, normalizeLine,
} from '../audio/speechLines.js';

export const SPEECH_LIBRARY = { addSpeechLine: 'speechLines', updateSpeechLine: 'speechLines', removeSpeechLine: 'speechLines' };

const lineFields = (a = {}) => {
  const o = {};
  for (const k of ['name', 'text', 'speaker', 'emotion', 'voiceType', 'tone', 'speed', 'trigger', 'key', 'signal', 'lang', 'speech', 'enabled']) if (a[k] !== undefined) o[k] = a[k];
  return o;
};

export const speechMethods = {
  /** The text lines saved in this browser (optionally filtered). */
  listSpeechLines({ emotion, trigger, speaker } = {}) {
    const all = loadSpeechLines(this.o.storage);
    const lines = all.filter((l) => (!emotion || l.emotion === emotion) && (!trigger || l.trigger === trigger) && (!speaker || l.speaker.toLowerCase() === String(speaker).toLowerCase()));
    return {
      lines: lines.map((l) => ({ ...l, voice: lineVoiceText(l) })),
      count: lines.length,
      emotions: EMOTION_SPEECH_KEYS,
      voiceTypes: VOICE_TYPE_KEYS,
      tones: TONE_KEYS,
    };
  },
  /** One line (from the store or the examples) with its resolved voice settings; no line: the examples and emotions. */
  getSpeechLine({ line } = {}) {
    const all = loadSpeechLines(this.o.storage);
    const examples = speechExampleLines();
    if (!line) {
      return {
        lines: all,
        examples,
        emotions: EMOTION_SPEECH_KEYS.map((k) => ({ id: k, ...EMOTION_VOICES[k] })),
        voiceTypes: VOICE_TYPE_KEYS.map((k) => ({ id: k, ...VOICE_TYPES[k] })),
        tones: TONE_KEYS.map((k) => ({ id: k, ...TONES[k] })),
        triggers: SPEECH_TRIGGERS,
      };
    }
    const L = findSpeechLine(all, line) ?? findSpeechLine(examples, line);
    if (!L) throw new Error(`No text line “${line}” (listSpeechLines lists the saved lines; getSpeechLine shows the examples).`);
    const R = resolveSpeech(L);
    return { line: L, voiceText: lineVoiceText(L), voice: R.voice, emotionStyle: EMOTION_VOICES[L.emotion], voiceTypeStyle: VOICE_TYPES[L.voiceType], toneStyle: TONES[L.tone] };
  },
  /** The emotions, voice types and tones a line can use (what each means and its acoustic offsets). */
  listEmotionVoices() {
    return {
      emotions: EMOTION_SPEECH_KEYS.map((k) => ({ id: k, ...EMOTION_VOICES[k] })),
      voiceTypes: VOICE_TYPE_KEYS.map((k) => ({ id: k, ...VOICE_TYPES[k] })),
      tones: TONE_KEYS.map((k) => ({ id: k, ...TONES[k] })),
      triggers: SPEECH_TRIGGERS,
    };
  },
  /**
   * Say a line aloud with the browser's text-to-speech: an existing line (line: id or name), or an
   * ad-hoc line from text + emotion (+ voiceType, tone, speed, speaker). The speaker's own voice
   * (the agents library) is used when one has that name. → the voice settings and whether it spoke.
   */
  async speakLine(a = {}) {
    const all = loadSpeechLines(this.o.storage);
    const examples = speechExampleLines();
    let L;
    if (a.line !== undefined) {
      L = findSpeechLine(all, a.line) ?? findSpeechLine(examples, a.line);
      if (!L) throw new Error(`No text line “${a.line}” (listSpeechLines lists the saved lines).`);
      if (lineFields(a) && Object.keys(lineFields(a)).length) L = updateLineFn([L], L.id, lineFields(a))[0];
    } else {
      if (!a.text) throw new Error('speakLine: give a line (id or name) or its text.');
      L = normalizeLine({ ...lineFields(a), text: a.text });
    }
    let agentVoice = null;
    if (L.speaker) {
      try {
        const { ensureLibrary } = await import('../ai/agents.js');
        const ag = ensureLibrary(this.o.storage).find((x) => String(x.name).toLowerCase() === L.speaker.toLowerCase());
        agentVoice = ag?.voice ?? null;
      } catch {
        /* (no agents library here: the speaker's voice is made from the name) */
      }
    }
    const voices = globalThis.speechSynthesis?.getVoices?.() ?? [];
    const r = sayLine(L, { agentVoice, voices, now: a.now !== false });
    return { ...r, line: L, voiceText: lineVoiceText(L), note: r.spoken ? 'Spoken.' : `Not spoken here: ${r.reason ?? 'no speech synthesis'}. The pitch, rate and volume are resolved for when speech is available.` };
  },
};

export const speechPlans = {
  addSpeechLine(a, T) {
    const { lines, line } = addLineFn(T.lib, lineFields(a));
    T.lib.splice(0, T.lib.length, ...lines);
    return { summary: `Text line “${line.name}” (${line.id}) added: “${line.text}” — ${lineVoiceText(line)}.`, result: { line } };
  },
  updateSpeechLine(a, T) {
    const ref = a.line ?? a.id;
    if (!ref) throw new Error('updateSpeechLine: give the line (id or name).');
    const before = findSpeechLine(T.lib, ref);
    const next = updateLineFn(T.lib, ref, lineFields(a));
    T.lib.splice(0, T.lib.length, ...next);
    const L = (before && next.find((l) => l.id === before.id)) ?? findSpeechLine(next, ref);
    return { summary: `Text line “${L.name}” (${L.id}) changed: “${L.text}” — ${lineVoiceText(L)}.`, result: { line: L } };
  },
  removeSpeechLine(a, T) {
    const ref = a.line ?? a.id;
    if (!ref) throw new Error('removeSpeechLine: give the line (id or name).');
    const { lines, removed } = removeLineFn(T.lib, ref);
    T.lib.splice(0, T.lib.length, ...lines);
    return { summary: `Text line “${removed.name}” (${removed.id}) removed.`, result: { removed } };
  },
};

export { loadSpeechLines, saveSpeechLines };
