// Text lines with text-to-speech (request 2026-12-16): the emotion of a character sets the voice
// type, tone and speed; lines are added by the pane and by the editor assistant's tools.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import {
  EMOTION_VOICES, EMOTION_SPEECH_KEYS, VOICE_TYPES, TONES, SPEECH_TRIGGER_KEYS,
  normalizeLine, resolveSpeech, speakLine, dueSpeechLines, addSpeechLine, updateSpeechLine, removeSpeechLine,
  findSpeechLine, loadSpeechLines, saveSpeechLines, speechExampleLines, lineVoiceText,
} from '../src/audio/speechLines.js';
import { mountSpeechPanel } from '../src/audio/speechPanel.js';
import { speechMethods, speechPlans } from '../src/editor/assistantSpeech.js';
import { TOOLS, toolNamed, checkArgs, TOOL_GROUPS, pickToolGroups } from '../src/editor/assistantTools.js';

installFakeDom();

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

test('emotion sets the voice type, tone and speed; a line can override them', () => {
  assert.ok(EMOTION_SPEECH_KEYS.includes('angry') && EMOTION_SPEECH_KEYS.includes('happy') && EMOTION_SPEECH_KEYS.includes('scared') && EMOTION_SPEECH_KEYS.includes('waving'));
  assert.equal(EMOTION_VOICES.angry.voiceType, 'hard');
  assert.equal(EMOTION_VOICES.sad.tone, 'low');
  assert.ok(EMOTION_VOICES.sad.speed < 1 && EMOTION_VOICES.urgent.speed > 1);
  assert.ok(VOICE_TYPES[EMOTION_VOICES.angry.voiceType] && TONES[EMOTION_VOICES.angry.tone]);
  // defaults come from the emotion
  const A = normalizeLine({ text: 'Stay back!', emotion: 'angry', speaker: 'Reed' });
  assert.equal(A.voiceType, 'hard');
  assert.equal(A.tone, 'sharp');
  assert.equal(A.speed, 1.08);
  assert.equal(A.trigger, 'none');
  // a line can override each one
  const W = normalizeLine({ text: 'Stay back!', emotion: 'angry', voiceType: 'hushed', tone: 'careful', speed: 0.8, trigger: 'press', key: 'e' });
  assert.equal(W.voiceType, 'hushed');
  assert.equal(W.tone, 'careful');
  assert.equal(W.speed, 0.8);
  assert.equal(W.key, 'E');
  // bad values fall back
  const N = normalizeLine({ text: 'Hello', emotion: 'nonsense', voiceType: 'x', tone: 'y', speed: 99 });
  assert.equal(N.emotion, 'neutral');
  assert.equal(N.voiceType, 'natural');
  assert.equal(N.tone, 'even');
  assert.equal(N.speed, 2);
});

test('resolveSpeech: the character’s voice changed by the emotion (pitch, rate, loudness, breath, roughness) and speed', () => {
  const base = { sex: 1, pitch: 0, frame: 1, age: 0.3, breath: 0, rough: 0, loud: 1, rate: 1 };
  const neutral = resolveSpeech({ text: 'Hello', emotion: 'neutral' }, { agentVoice: base, seed: 'a' });
  const happy = resolveSpeech({ text: 'Hello', emotion: 'happy' }, { agentVoice: base, seed: 'a' });
  const angry = resolveSpeech({ text: 'Hello', emotion: 'angry' }, { agentVoice: base, seed: 'a' });
  const sad = resolveSpeech({ text: 'Hello', emotion: 'sad' }, { agentVoice: base, seed: 'a' });
  const scared = resolveSpeech({ text: 'Hello', emotion: 'scared' }, { agentVoice: base, seed: 'a' });
  assert.ok(happy.voice.pitch > neutral.voice.pitch, 'happy lifts the pitch');
  assert.ok(angry.voice.pitch < neutral.voice.pitch, 'angry lowers the pitch');
  assert.ok(angry.voice.loud > neutral.voice.loud && angry.voice.rough > neutral.voice.rough, 'angry is louder and rougher');
  assert.ok(sad.voice.rate < neutral.voice.rate && sad.voice.loud < neutral.voice.loud, 'sad is slower and quieter');
  assert.ok(scared.voice.rate > neutral.voice.rate && scared.voice.breath > neutral.voice.breath, 'scared is faster and breathier');
  // the speech settings (audio/voice.js speechFor): pitch 0..2, rate, volume
  assert.ok(angry.settings.rate > neutral.settings.rate);
  assert.ok(angry.settings.volume > neutral.settings.volume);
  assert.ok(happy.settings.pitch > neutral.settings.pitch);
  assert.ok(sad.settings.rate < neutral.settings.rate);
  // speed override scales the rate; voice type and tone shift it too
  const fast = resolveSpeech({ text: 'Go!', emotion: 'neutral', speed: 1.5 }, { agentVoice: base, seed: 'a' });
  const slow = resolveSpeech({ text: 'Go…', emotion: 'neutral', speed: 0.7 }, { agentVoice: base, seed: 'a' });
  assert.ok(fast.voice.rate > slow.voice.rate && fast.settings.rate > slow.settings.rate);
  const hushed = resolveSpeech({ text: 'Shh', emotion: 'neutral', voiceType: 'hushed', tone: 'airy' }, { agentVoice: base, seed: 'a' });
  assert.ok(hushed.voice.breath > neutral.voice.breath && hushed.voice.loud < neutral.voice.loud);
  // the character's own voice stays (a woman's voice stays a woman's voice)
  const her = resolveSpeech({ text: 'Hi', emotion: 'happy' }, { agentVoice: { sex: 0 }, seed: 'b' });
  const him = resolveSpeech({ text: 'Hi', emotion: 'happy' }, { agentVoice: { sex: 1 }, seed: 'b' });
  assert.ok(her.voice.sex === 0 && him.voice.sex === 1);
  assert.ok(her.settings.pitch > him.settings.pitch, 'her voice is higher');
  assert.equal(neutral.style.label, 'Neutral');
  assert.match(lineVoiceText({ text: 'x', emotion: 'angry' }), /angry · hard · sharp tone · speed ×1\.08/);
});

test('speakLine uses the browser’s speech synthesis with the resolved pitch, rate and volume', () => {
  const spoken = [];
  let cancelled = 0;
  const ss = {
    speaking: true, pending: false,
    cancel() { cancelled++; },
    speak(u) { spoken.push(u); },
  };
  class FakeU { constructor(text) { this.text = text; } }
  const r = speakLine({ text: 'Hello there!', emotion: 'happy', speaker: 'Mira' }, { ss, Utterance: FakeU, voices: [] });
  assert.equal(r.spoken, true);
  assert.equal(cancelled, 1, 'what was speaking is cut off');
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].text, 'Hello there!');
  assert.ok(spoken[0].rate > 1, 'happy: faster');
  assert.ok(spoken[0].pitch > 0 && spoken[0].volume > 0);
  assert.equal(r.emotion, 'happy');
  assert.equal(r.voiceType, 'bright');
  assert.equal(r.tone, 'warm');
  // no:false keeps the current speech; a disabled line or no synthesis says nothing
  const r2 = speakLine({ text: 'Hi', emotion: 'sad' }, { ss, Utterance: FakeU, now: false });
  assert.equal(r2.spoken, true);
  assert.equal(cancelled, 1, 'not cut off');
  assert.ok(spoken[1].rate < 1, 'sad: slower');
  const off = speakLine({ text: 'Hi', emotion: 'happy', enabled: false }, { ss, Utterance: FakeU });
  assert.equal(off.spoken, false);
  assert.match(off.reason, /off/);
  const none = speakLine({ text: 'Hi', emotion: 'happy' }, { ss: null, Utterance: null });
  assert.equal(none.spoken, false);
  assert.match(none.reason, /not available/);
  assert.equal(none.pitch > 0, true, 'the settings are still resolved');
});

test('lines: add, change (a new emotion brings its voice type, tone and speed), remove, save and load; triggers fire lines', () => {
  const S = memStorage();
  let lines = loadSpeechLines(S);
  assert.deepEqual(lines, []);
  let r = addSpeechLine(lines, { text: 'Watch out!', speaker: 'Reed', emotion: 'angry', trigger: 'press', key: 'E' });
  lines = r.lines;
  const id = r.line.id;
  assert.equal(r.line.voiceType, 'hard');
  assert.equal(r.line.tone, 'sharp');
  assert.ok(r.line.speed > 1);
  saveSpeechLines(lines, S);
  let back = loadSpeechLines(S);
  assert.equal(back.length, 1);
  assert.equal(back[0].text, 'Watch out!');
  // changing only the emotion adopts that emotion's voice type, tone and speed
  lines = updateSpeechLine(lines, id, { emotion: 'sad' });
  const sad = findSpeechLine(lines, id);
  assert.equal(sad.emotion, 'sad');
  assert.equal(sad.voiceType, 'soft');
  assert.equal(sad.tone, 'low');
  assert.ok(sad.speed < 1);
  // an explicit override stays when the emotion changes
  lines = updateSpeechLine(lines, id, { voiceType: 'deep' });
  lines = updateSpeechLine(lines, id, { emotion: 'happy' });
  const h = findSpeechLine(lines, id);
  assert.equal(h.voiceType, 'deep');
  assert.equal(h.tone, 'warm', 'the tone follows the new emotion when it was the old emotion’s');
  saveSpeechLines([...lines, ...speechExampleLines()], S);
  back = loadSpeechLines(S);
  assert.ok(back.length >= 6);
  r = addSpeechLine(back, { id: 'line-greeting', text: 'Duplicate id line', emotion: 'cautious' });
  assert.equal(r.line.id, 'line-greeting-2', 'ids stay unique');
  assert.equal(r.lines.some((l) => l.id === 'line-greeting'), true);
  assert.throws(() => addSpeechLine(r.lines, { text: '   ' }), /needs its text/);
  assert.throws(() => updateSpeechLine(r.lines, 'nope', { text: 'x' }), /No text line/);
  const rem = removeSpeechLine(r.lines, id);
  assert.equal(rem.removed.id, id);
  assert.equal(findSpeechLine(rem.lines, id), null);
  // triggers
  const L = [
    normalizeLine({ text: 'Start!', trigger: 'start' }),
    normalizeLine({ text: 'Press E', trigger: 'press', key: 'E' }),
    normalizeLine({ text: 'Signal help', trigger: 'signal', signal: 'help' }),
    normalizeLine({ text: 'In the area', trigger: 'enterArea' }),
    normalizeLine({ text: 'Off', trigger: 'start', enabled: false }),
    normalizeLine({ text: 'By hand', trigger: 'none' }),
  ];
  assert.deepEqual(dueSpeechLines(L, { started: true }).map((l) => l.text), ['Start!']);
  assert.deepEqual(dueSpeechLines(L, { keys: ['e'] }).map((l) => l.text), ['Press E']);
  assert.deepEqual(dueSpeechLines(L, { signals: ['help'] }).map((l) => l.text), ['Signal help']);
  assert.deepEqual(dueSpeechLines(L, { inArea: () => true }).map((l) => l.text), ['In the area']);
  assert.deepEqual(dueSpeechLines(L, {}), []);
  for (const e of SPEECH_TRIGGER_KEYS) assert.ok(e in { none: 1, start: 1, press: 1, enterArea: 1, signal: 1 });
});

test('the 💬 Text & speech pane: add lines, change the emotion, speak', () => {
  const S = memStorage();
  const host = document.createElement('div');
  document.body.append(host);
  const P = mountSpeechPanel({ host, storage: S });
  P.show();
  assert.match(P.panel.textContent, /Text & speech/);
  P.loadExamples();
  assert.equal(P.lines.length, 5);
  assert.ok(loadSpeechLines(S).length === 5, 'examples saved in the browser store');
  const line = P.addLine({ text: 'Hold the line!', speaker: 'Reed', emotion: 'urgent' });
  assert.ok(line && line.id);
  assert.equal(line.voiceType, 'quick');
  assert.equal(line.tone, 'firm');
  P.updateLine(line.id, { emotion: 'angry', voiceType: VOICE_TYPES.angry ? 'hard' : 'hard', tone: 'sharp', speed: 1.08 });
  assert.equal(findSpeechLine(P.lines, line.id).emotion, 'angry');
  assert.ok(findSpeechLine(loadSpeechLines(S), line.id), 'saved after the change');
  const res = P.speak(line.id);
  assert.equal(res.spoken, false, 'the test DOM has no speech synthesis');
  assert.match(res.reason, /not available|no speech/i);
  assert.match(P.status, /Hold the line!/);
  assert.ok(findSpeechLine(P.lines, 'line-greeting'));
  P.removeLine(line.id);
  assert.equal(findSpeechLine(P.lines, line.id), null);
  assert.match(P.panel.textContent, /Text & speech/);
});

test('the editor agent’s speech tools: list, read, voices, add, change, remove, speak', async () => {
  const names = ['listSpeechLines', 'getSpeechLine', 'listEmotionVoices', 'addSpeechLine', 'updateSpeechLine', 'removeSpeechLine', 'speakLine'];
  for (const n of names) {
    const T = toolNamed(n);
    assert.ok(T, `tool ${n}`);
    assert.ok(TOOLS.some((t) => t.name === n), n);
    assert.ok(TOOL_GROUPS.speech.tools.includes(n), n);
  }
  assert.equal(pickToolGroups('add a text to speech line angry').includes('speech'), true);
  assert.equal(toolNamed('speakLine').kind, 'view');
  assert.equal(toolNamed('addSpeechLine').kind, 'edit');
  // args checked against the schema (emotion must be one of the emotions)
  assert.deepEqual(checkArgs(toolNamed('addSpeechLine').input, { text: 'Hi', emotion: 'nonsense' }).length > 0, true);
  assert.deepEqual(checkArgs(toolNamed('addSpeechLine').input, { text: 'Hi', emotion: 'angry', voiceType: 'hard', tone: 'sharp', speed: 1.1, trigger: 'press', key: 'E' }), []);
  assert.deepEqual(checkArgs(toolNamed('speakLine').input, { text: 'Hi', emotion: 'happy', speed: 1.2 }), []);

  const S = memStorage();
  const ctx = { o: { storage: S }, plans: speechPlans };
  const T = { lib: loadSpeechLines(S) };
  const r1 = speechPlans.addSpeechLine.call(ctx, { name: 'Urgent call', text: 'We need help over here, quick!', speaker: 'Medic', emotion: 'urgent', trigger: 'signal', signal: 'help' }, T);
  assert.match(r1.summary, /added/);
  assert.match(r1.summary, /urgent · quick · firm tone/);
  assert.equal(T.lib.length, 1);
  const id = T.lib[0].id;
  saveSpeechLines(T.lib, S);
  const list = speechMethods.listSpeechLines.call(ctx, {});
  assert.equal(list.lines.length, 1);
  assert.equal(list.lines[0].trigger, 'signal');
  assert.ok(list.emotions.includes('angry'));
  const one = speechMethods.getSpeechLine.call(ctx, { line: 'Urgent call' });
  assert.equal(one.line.text, 'We need help over here, quick!');
  assert.ok(one.voice.rate > 1);
  assert.match(one.voiceText, /urgent/);
  const voices = speechMethods.listEmotionVoices.call(ctx);
  assert.ok(voices.emotions.some((e) => e.id === 'angry' && e.voiceType === 'hard'));
  assert.ok(voices.voiceTypes.some((v) => v.id === 'breathy') && voices.tones.some((t) => t.id === 'sharp'));
  // speak ad hoc: no speech synthesis in node → settings resolved, spoken false, with a note
  const said = await speechMethods.speakLine.call(ctx, { text: 'Hello!', emotion: 'happy', speaker: 'Medic' });
  assert.equal(said.spoken, false);
  assert.match(said.note, /Not spoken here/);
  assert.ok(said.rate > 1 && said.pitch > 0);
  assert.match(said.voiceText, /happy · bright · warm tone/);
  // change via the plan: an emotion change adopts its voice type and tone
  const r2 = speechPlans.updateSpeechLine.call(ctx, { line: id, emotion: 'angry' }, T);
  assert.match(r2.summary, /angry · hard · sharp tone/);
  assert.equal(T.lib[0].voiceType, 'hard');
  assert.equal(T.lib[0].trigger, 'signal', 'other fields stay');
  saveSpeechLines(T.lib, S);
  // speak a saved line resolved with its own emotion
  const said2 = await speechMethods.speakLine.call(ctx, { line: id });
  assert.equal(said2.emotion, 'angry');
  assert.ok(said2.rate > 1 && said2.volume > 0);
  const r3 = speechPlans.removeSpeechLine.call(ctx, { line: id }, T);
  assert.match(r3.summary, /removed/);
  assert.equal(T.lib.length, 0);
});
